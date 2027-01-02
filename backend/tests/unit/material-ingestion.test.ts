import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Entirely synthetic Supabase/storage fake; no live credentials, networking,
// database writes or third-party parsers are used in these tests.
const db = vi.hoisted(() => ({
  materials: [] as any[],
  chunks: [] as any[],
  beforeUpdate: null as null | ((values: any) => void),
  download: vi.fn(),
  deleteChunks: vi.fn(),
}));
vi.mock('../../database/supabase', () => {
  const read = (row: any, column: string) => {
    const [field, key] = column.split('->>');
    return key ? row[field]?.[key] ?? null : row[field];
  };
  class Query {
    filters: Array<(row: any) => boolean> = [];
    op = 'select';
    values: any;
    limitN = Infinity;
    countOnly = false;
    single = false;
    constructor(readonly table: string) {}
    select(_fields: string, opts?: { count?: string; head?: boolean }) {
      this.countOnly = Boolean(opts?.head);
      return this;
    }
    update(values: any) { this.op = 'update'; this.values = values; return this; }
    delete() { this.op = 'delete'; return this; }
    insert(values: any) { this.op = 'insert'; this.values = values; return this; }
    eq(column: string, value: unknown) {
      this.filters.push(row => column === 'metadata' ? JSON.stringify(row.metadata) === value : read(row, column) === value);
      return this;
    }
    is(column: string, value: unknown) { this.filters.push(row => read(row, column) === value); return this; }
    in(column: string, values: unknown[]) { this.filters.push(row => values.includes(read(row, column))); return this; }
    lte(column: string, value: string) {
      this.filters.push(row => typeof read(row, column) === 'string' && read(row, column) <= value);
      return this;
    }
    or(filter: string) {
      const prefix = 'metadata->>next_retry_at.is.null,metadata->>next_retry_at.lte.';
      if (!filter.startsWith(prefix)) throw new Error('Unexpected test filter');
      const cutoff = filter.slice(prefix.length);
      this.filters.push(row => !row.metadata?.next_retry_at || row.metadata.next_retry_at <= cutoff);
      return this;
    }
    order() { return this; }
    limit(n: number) { this.limitN = n; return this; }
    maybeSingle() { this.single = true; return this; }
    then(resolve: (result: any) => void, reject: (error: any) => void) {
      return Promise.resolve().then(() => {
        if (this.op === 'update') db.beforeUpdate?.(this.values);
        const rows = this.table === 'classroom_materials' ? db.materials : db.chunks;
        const matched = rows.filter(r => this.filters.every(f => f(r))).slice(0, this.limitN);
        if (this.op === 'update') matched.forEach(row => Object.assign(row, structuredClone(this.values)));
        if (this.op === 'delete') {
          db.deleteChunks();
          db.chunks = db.chunks.filter(row => !matched.includes(row));
        }
        if (this.op === 'insert') db.chunks.push(...structuredClone(this.values));
        return { data: this.single ? (matched[0] ? structuredClone(matched[0]) : null) : structuredClone(matched),
          count: this.countOnly ? matched.length : null, error: null };
      }).then(resolve, reject);
    }
  }
  return { supabase: { from: (table: string) => new Query(table),
    storage: { from: () => ({ download: db.download }) } } };
});
import { runMaterialIngestion } from '../../services/materialIngestion';

const t0 = Date.parse('2027-01-02T06:00:00.000Z');
function material(id: string, metadata: Record<string, unknown> = {}, extraction_status = 'pending') {
  return { id, name: id + '.txt', classroom_id: 'synthetic-class', storage_path: id,
    mime_type: 'text/plain', extraction_status, metadata, created_at: new Date(t0).toISOString() };
}
describe('material worker bounded retry and lease recovery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(t0);
    db.materials = [];
    db.chunks = [];
    db.beforeUpdate = null;
    db.download.mockReset().mockResolvedValue({ data: null, error: { message: 'synthetic failure' } });
    db.deleteChunks.mockClear();
  });
  afterEach(() => { vi.useRealTimers(); });

  it('persists the claimed attempt, waits five minutes, and fails permanently on attempt three', async () => {
    db.materials.push(material('m', { marker: 'preserve' }));
    expect(await runMaterialIngestion(1)).toEqual({ requested: 1, claimed: 1, processed: 0, failed: 1, remaining: 1 });
    expect(db.materials[0]).toMatchObject({ extraction_status: 'pending', metadata: {
      marker: 'preserve', ingestion_attempts: 1, next_retry_at: new Date(t0 + 300_000).toISOString(),
    } });
    expect(await runMaterialIngestion(1)).toMatchObject({ claimed: 0, failed: 0, remaining: 1 });
    expect(db.download).toHaveBeenCalledTimes(1);
    vi.setSystemTime(t0 + 300_000);
    expect(await runMaterialIngestion(1)).toMatchObject({ claimed: 1, failed: 1 });
    expect(db.materials[0].metadata.ingestion_attempts).toBe(2);
    vi.setSystemTime(t0 + 600_000);
    expect(await runMaterialIngestion(1)).toMatchObject({ claimed: 1, failed: 1, remaining: 0 });
    expect(db.materials[0]).toMatchObject({ extraction_status: 'failed', metadata: { ingestion_attempts: 3, next_retry_at: null } });
    vi.setSystemTime(t0 + 900_000);
    expect(await runMaterialIngestion(1)).toMatchObject({ claimed: 0 });
    expect(db.download).toHaveBeenCalledTimes(3);
  });

  it('does not let a deferred item block a later due item or count an unclaimed one as processed', async () => {
    db.materials.push(material('deferred', { next_retry_at: new Date(t0 + 300_000).toISOString() }), material('due'));
    db.beforeUpdate = values => {
      if (values.extraction_status === 'processing') db.materials[1].metadata = { newer: true };
    };
    expect(await runMaterialIngestion(1)).toMatchObject({ claimed: 0, processed: 0, failed: 0, remaining: 2 });
    expect(db.download).not.toHaveBeenCalled();
    expect(db.materials[1].metadata).toEqual({ newer: true });
  });

  it('reclaims an old lease but leaves a fresh processing row alone', async () => {
    db.materials.push(
      material('fresh', { ingestion_attempts: 1, processing_started_at: new Date(t0 - 60_000).toISOString() }, 'processing'),
      material('stale', { ingestion_attempts: 1, processing_started_at: new Date(t0 - 31 * 60_000).toISOString() }, 'processing'),
    );
    db.download.mockResolvedValue({ data: new Blob(['synthetic text']), error: null });
    expect(await runMaterialIngestion(5)).toMatchObject({ claimed: 1, processed: 1, failed: 0, remaining: 1 });
    expect(db.materials[0]).toMatchObject({ extraction_status: 'processing', metadata: { ingestion_attempts: 1 } });
    expect(db.materials[1]).toMatchObject({ extraction_status: 'ready', extracted_text: 'synthetic text',
      metadata: { ingestion_attempts: 2, ingestion_lease_id: null, next_retry_at: null } });
    expect(db.chunks).toHaveLength(1);
    expect(db.chunks[0].material_id).toBe('stale');
  });

  it('marks stale exhausted jobs failed without re-downloading or resetting attempts', async () => {
    db.materials.push(material('stale', { ingestion_attempts: 3, processing_started_at: new Date(t0 - 31 * 60_000).toISOString() }, 'processing'));
    expect(await runMaterialIngestion(1)).toMatchObject({ claimed: 1, failed: 1, processed: 0, remaining: 0 });
    expect(db.materials[0].metadata.ingestion_attempts).toBe(3);
    expect(db.materials[0].extraction_status).toBe('failed');
    expect(db.download).not.toHaveBeenCalled();
  });

  it('does not mutate chunks or overwrite a replaced lease after extraction', async () => {
    db.materials.push(material('m'));
    db.download.mockImplementation(async () => {
      db.materials[0].metadata = { ingestion_lease_id: 'replacement', ingestion_attempts: 2 };
      return { data: new Blob(['synthetic text']), error: null };
    });
    expect(await runMaterialIngestion(1)).toMatchObject({ claimed: 1, processed: 0, failed: 0, remaining: 1 });
    expect(db.deleteChunks).not.toHaveBeenCalled();
    expect(db.materials[0].metadata.ingestion_lease_id).toBe('replacement');
  });
});
