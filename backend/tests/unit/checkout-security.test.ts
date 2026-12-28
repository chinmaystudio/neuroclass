import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { create, requireGatewayAuth } = vi.hoisted(() => ({
  create: vi.fn(async (_params: unknown) => ({ id: 'cs_fixture', url: 'https://checkout.fixture.invalid' })),
  requireGatewayAuth: vi.fn(async () => ({})),
}));
vi.mock('stripe', () => ({ default: class { checkout = { sessions: { create } }; } }));
vi.mock('../../lib/aiGateway', () => ({
  GatewayError: class extends Error { constructor(message: string, public status: number) { super(message); } },
  requireGatewayAuth,
}));
import { POST } from '../../app/api/stripe/create-checkout-session/route';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('PAYMENTS_ENABLED', 'false');
  vi.stubEnv('STRIPE_SECRET_KEY', '');
  vi.stubEnv('STRIPE_CHECKOUT_PRICE_ID', '');
  vi.stubEnv('APP_URL', 'https://neuroclass.pages.dev');
});
afterEach(() => vi.unstubAllEnvs());
const malicious = () => new Request('https://fixture.invalid/checkout', {
  method: 'POST', headers: { Origin: 'https://neuroclass.pages.dev' },
  body: JSON.stringify({ amount: 1, productName: 'Untrusted', successUrl: 'https://untrusted.invalid', cancelUrl: 'https://untrusted.invalid' }),
});
describe('checkout remains safely disabled and server-priced', () => {
  it('does not perform auth or contact Stripe while disabled', async () => {
    expect((await POST(malicious())).status).toBe(503);
    expect(requireGatewayAuth).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
  it('never returns a fake checkout with missing configuration', async () => {
    vi.stubEnv('PAYMENTS_ENABLED', 'true');
    expect((await POST(malicious())).status).toBe(503);
    expect(create).not.toHaveBeenCalled();
  });
  it('uses only configured server price and redirect URLs', async () => {
    vi.stubEnv('PAYMENTS_ENABLED', 'true');
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fixture');
    vi.stubEnv('STRIPE_CHECKOUT_PRICE_ID', 'price_fixture');
    const response = await POST(malicious());
    expect(response.status).toBe(200);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      line_items: [{ price: 'price_fixture', quantity: 1 }],
      success_url: 'https://neuroclass.pages.dev/?checkout=success',
      cancel_url: 'https://neuroclass.pages.dev/?checkout=cancelled',
    }));
    expect(JSON.stringify(create.mock.calls)).not.toContain('untrusted.invalid');
  });
  it('fails closed if configured redirect is malformed or insecure', async () => {
    vi.stubEnv('PAYMENTS_ENABLED', 'true');
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fixture');
    vi.stubEnv('STRIPE_CHECKOUT_PRICE_ID', 'price_fixture');
    vi.stubEnv('APP_URL', 'http://insecure.invalid');
    expect((await POST(malicious())).status).toBe(503);
    vi.stubEnv('APP_URL', 'not a URL');
    expect((await POST(malicious())).status).toBe(503);
    expect(create).not.toHaveBeenCalled();
  });
});