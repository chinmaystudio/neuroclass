import { ApiError, badRequest } from '../modules/core/http';

/** Read request bytes with a hard cap, including bodies sent without Content-Length. */
export async function readBoundedJson(request: Request, maxBytes: number, signal?: AbortSignal): Promise<unknown> {
  const declared = request.headers.get('content-length');
  if (declared !== null) {
    if (!/^\d+$/.test(declared)) throw badRequest('Invalid request size.');
    if (!Number.isSafeInteger(Number(declared)) || Number(declared) > maxBytes) {
      throw new ApiError(413, 'Request body is too large.', 'payload_too_large');
    }
  }
  if (!request.body) throw badRequest('A JSON request body is required.');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const abort = () => { void reader.cancel().catch(() => undefined); };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    signal?.throwIfAborted();
    for (;;) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw new ApiError(413, 'Request body is too large.', 'payload_too_large');
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw badRequest('Request body could not be read.');
  } finally {
    signal?.removeEventListener('abort', abort);
    reader.releaseLock();
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(combined));
  } catch {
    throw badRequest('Request body must be valid JSON.');
  }
}

export async function readBoundedObject(request: Request, maxBytes: number): Promise<Record<string, any>> {
  const result = await readBoundedJson(request, maxBytes);
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw badRequest('A JSON object request body is required.');
  }
  return result as Record<string, any>;
}