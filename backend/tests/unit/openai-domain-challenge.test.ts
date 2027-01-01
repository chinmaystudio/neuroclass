import { afterEach, expect, it, vi } from 'vitest';
import { GET } from '../../app/.well-known/openai-apps-challenge/route';

afterEach(() => vi.unstubAllEnvs());

it('serves only a configured plain-text OpenAI domain verification value', async () => {
  for (const value of ['', 'one\ntwo', 'x'.repeat(2049)]) {
    vi.stubEnv('NEUROCLASS_OPENAI_DOMAIN_CHALLENGE', value);
    expect(GET().status).toBe(404);
  }
  vi.stubEnv('NEUROCLASS_OPENAI_DOMAIN_CHALLENGE', 'proof_example-123');
  const response = GET();
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toContain('text/plain');
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.text()).toBe('proof_example-123');
});
