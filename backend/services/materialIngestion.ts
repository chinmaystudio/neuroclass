import { randomUUID } from 'node:crypto';
import { supabase } from '../database/supabase';

type PendingMaterial = {
  id: string;
  classroom_id: string;
  name: string;
  storage_path: string;
  mime_type: string;
  extraction_status: string;
  metadata: Record<string, unknown> | null;
};

type WorkerSummary = {
  requested: number;
  claimed: number;
  processed: number;
  failed: number;
  remaining: number;
};

const MAX_BATCH = 10;
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 5 * 60_000;
// Exceeds the hosted worker runtime; do not recover a still-live claim.
const LEASE_STALE_MS = 30 * 60_000;
const MAX_TEXT_BYTES = 2_000_000;
const CHUNK_SIZE = 1_800;
const bucket = () => process.env.CLASSROOM_MATERIALS_BUCKET || 'classroom-materials';

function cleanText(value: string): string {
  return value.replace(/\u0000/g, '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_TEXT_BYTES);
}

function chunkText(text: string): string[] {
  const chunks: string[] = [];
  for (let index = 0; index < text.length; index += CHUNK_SIZE) {
    const chunk = text.slice(index, index + CHUNK_SIZE).trim();
    if (chunk) chunks.push(chunk);
  }
  return chunks;
}

async function extractText(material: PendingMaterial, bytes: Buffer): Promise<string> {
  const extension = material.name.toLowerCase().split('.').pop() || '';
  if (material.mime_type.startsWith('text/') || ['json', 'md', 'csv', 'txt'].includes(extension)) {
    return cleanText(bytes.toString('utf8'));
  }
  if (material.mime_type === 'application/pdf' || extension === 'pdf') {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: bytes });
    try {
      const parsed = await parser.getText();
      return cleanText(parsed.text || '');
    } finally {
      await parser.destroy();
    }
  }
  if (material.mime_type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || extension === 'docx') {
    const { default: mammoth } = await import('mammoth');
    const parsed = await mammoth.extractRawText({ buffer: bytes });
    return cleanText(parsed.value || '');
  }
  throw new Error('Unsupported material type for ingestion.');
}

type Claim = { id: string; attempt: number; startedAt: number; metadata: Record<string, unknown> };
type Outcome = { claimed: boolean; processed: boolean; failed: boolean };

function attempts(metadata: PendingMaterial['metadata']): number {
  const n = Number(metadata?.ingestion_attempts ?? 0);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function snapshotFilter(material: PendingMaterial, updates: Record<string, unknown>) {
  const query = supabase.from('classroom_materials').update(updates)
    .eq('id', material.id).eq('extraction_status', material.extraction_status);
  // Compare the complete JSONB snapshot to prevent a stale selected row from
  // overwriting a newer retry counter or processing lease. Null is distinct.
  return material.metadata === null ? query.is('metadata', null) : query.eq('metadata', JSON.stringify(material.metadata));
}

async function claimMaterial(material: PendingMaterial): Promise<Claim | 'exhausted' | null> {
  const previous = attempts(material.metadata);
  const startedAt = Date.now();
  if (previous >= MAX_ATTEMPTS) {
    const metadata = { ...(material.metadata || {}), ingestion: 'worker-failed', ingestion_attempts: previous,
      ingestion_lease_id: null, failed_at: new Date(startedAt).toISOString(), next_retry_at: null };
    const { data, error } = await snapshotFilter(material, {
      extraction_status: 'failed', extraction_error: 'Material ingestion exceeded its retry limit.', metadata,
    }).select('id').maybeSingle();
    if (error) throw error;
    return data ? 'exhausted' : null;
  }
  const attempt = previous + 1;
  const id = randomUUID();
  const metadata = { ...(material.metadata || {}), ingestion: 'worker-processing', ingestion_attempts: attempt,
    ingestion_lease_id: id, processing_started_at: new Date(startedAt).toISOString(), next_retry_at: null };
  const { data, error } = await snapshotFilter(material, {
    extraction_status: 'processing', extraction_error: null, metadata,
  }).select('id').maybeSingle();
  if (error) throw error;
  return data ? { id, attempt, startedAt, metadata } : null;
}

function withinLease(claim: Claim): boolean {
  return Date.now() - claim.startedAt < LEASE_STALE_MS;
}

async function stillOwnsLease(material: PendingMaterial, claim: Claim): Promise<boolean> {
  if (!withinLease(claim)) return false;
  const { data, error } = await supabase.from('classroom_materials').select('id')
    .eq('id', material.id).eq('extraction_status', 'processing')
    .eq('metadata->>ingestion_lease_id', claim.id).maybeSingle();
  if (error) throw error;
  return Boolean(data) && withinLease(claim);
}

async function completeClaim(material: PendingMaterial, claim: Claim, updates: Record<string, unknown>): Promise<boolean> {
  if (!withinLease(claim)) return false;
  const { data, error } = await supabase.from('classroom_materials').update(updates)
    .eq('id', material.id).eq('extraction_status', 'processing')
    .eq('metadata->>ingestion_lease_id', claim.id).select('id').maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

async function processMaterial(material: PendingMaterial): Promise<Outcome> {
  const claim = await claimMaterial(material);
  if (!claim) return { claimed: false, processed: false, failed: false };
  if (claim === 'exhausted') return { claimed: true, processed: false, failed: true };
  // An expired/replaced claim must not publish a result or mark a newer job as failed.
  const lost: Outcome = { claimed: true, processed: false, failed: false };
  try {
    const { data: file, error: downloadError } = await supabase.storage.from(bucket()).download(material.storage_path);
    if (downloadError || !file) throw new Error(downloadError?.message || 'Material file could not be downloaded.');
    const bytes = Buffer.from(await file.arrayBuffer());
    const text = await extractText(material, bytes);
    if (!text) throw new Error('No readable text was found in this material.');
    const chunks = chunkText(text);
    // Hosted recovery waits longer than the maximum invocation lifetime.
    // Also recheck ownership before each separate chunk mutation. Atomic
    // replacement of chunks and material metadata needs a future database RPC.
    if (!await stillOwnsLease(material, claim)) return lost;
    const { error: deleteError } = await supabase.from('classroom_material_chunks').delete().eq('material_id', material.id);
    if (deleteError) throw deleteError;
    if (chunks.length) {
      if (!await stillOwnsLease(material, claim)) return lost;
      const { error: chunkError } = await supabase.from('classroom_material_chunks').insert(chunks.map((content, index) => ({
        material_id: material.id, classroom_id: material.classroom_id, chunk_index: index,
        content, token_count: Math.ceil(content.length / 4),
      })));
      if (chunkError) throw chunkError;
    }
    const processed = await completeClaim(material, claim, {
      extracted_text: text, extraction_status: 'ready', extraction_error: null,
      chunk_count: chunks.length, processed_at: new Date().toISOString(),
      metadata: { ...claim.metadata, ingestion: 'worker', worker_version: '2027-01-02',
        ingestion_lease_id: null, next_retry_at: null },
    });
    return { claimed: true, processed, failed: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Material ingestion failed.';
    const retryable = claim.attempt < MAX_ATTEMPTS;
    const failed = await completeClaim(material, claim, {
      extraction_status: retryable ? 'pending' : 'failed', extraction_error: message.slice(0, 500),
      // Persist the claimed attempt (not the stale pre-claim snapshot).
      metadata: { ...claim.metadata, ingestion: retryable ? 'worker-retry' : 'worker-failed',
        ingestion_lease_id: null, failed_at: new Date().toISOString(),
        next_retry_at: retryable ? new Date(Date.now() + RETRY_DELAY_MS).toISOString() : null },
    });
    return { claimed: true, processed: false, failed };
  }
}

const materialFields = 'id,classroom_id,name,storage_path,mime_type,extraction_status,metadata';

export async function runMaterialIngestion(requested = 5): Promise<WorkerSummary> {
  const limit = Math.max(1, Math.min(Number.isFinite(requested) ? Math.trunc(requested) : 5, MAX_BATCH));
  const now = Date.now();
  const staleBefore = new Date(now - LEASE_STALE_MS).toISOString();
  // Existing timestamps are canonical ISO UTC strings. Apply due/lease filters
  // before LIMIT so deferred jobs do not starve eligible jobs.
  const { data: stale, error: staleError } = await supabase.from('classroom_materials')
    .select(materialFields).eq('extraction_status', 'processing')
    .lte('metadata->>processing_started_at', staleBefore).order('created_at', { ascending: true }).limit(limit);
  if (staleError) throw staleError;
  const materials = (stale || []) as PendingMaterial[];
  if (materials.length < limit) {
    const { data, error } = await supabase.from('classroom_materials').select(materialFields)
      .eq('extraction_status', 'pending')
      .or('metadata->>next_retry_at.is.null,metadata->>next_retry_at.lte.' + new Date(now).toISOString())
      .order('created_at', { ascending: true }).limit(limit - materials.length);
    if (error) throw error;
    materials.push(...((data || []) as PendingMaterial[]));
  }
  let claimed = 0;
  let processed = 0;
  let failed = 0;
  for (const material of materials) {
    const result = await processMaterial(material);
    if (result.claimed) claimed += 1;
    if (result.processed) processed += 1;
    if (result.failed) failed += 1;
  }
  const { count, error: countError } = await supabase.from('classroom_materials').select('id', { count: 'exact', head: true })
    .in('extraction_status', ['pending', 'processing']);
  if (countError) throw countError;
  return { requested: limit, claimed, processed, failed, remaining: count || 0 };
}
