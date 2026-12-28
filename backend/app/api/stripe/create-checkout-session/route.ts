import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { GatewayError, requireGatewayAuth } from '../../../../lib/aiGateway';
import { withCors } from '../../../../lib/cors';
import { paymentsEnabled } from '../../../../lib/features';

export const runtime = 'nodejs';

export async function OPTIONS(request: Request) {
  return withCors(new NextResponse(null, { status: 204 }), request.headers.get('origin'));
}

export async function POST(request: Request) {
  // Payments remain disabled until the operator configures trusted checkout settings.
  if (!paymentsEnabled()) {
    return withCors(NextResponse.json({ error: 'Payments are temporarily disabled.', code: 'payments_disabled' }, { status: 503 }), request.headers.get('origin'));
  }
  try {
    await requireGatewayAuth(request);
    // Checkout is disabled by default. If enabled, the server alone controls the price and redirect destinations.
    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
    const priceId = process.env.STRIPE_CHECKOUT_PRICE_ID?.trim();
    const configuredOrigin = process.env.APP_URL || 'https://neuroclass.pages.dev';
    if (!stripeKey || stripeKey.startsWith('sk_test_mock') || !priceId || !/^price_[a-zA-Z0-9]+$/.test(priceId)) {
      return withCors(NextResponse.json({ error: 'Checkout is not configured.' }, { status: 503 }), request.headers.get('origin'));
    }
    let origin: URL;
    try { origin = new URL(configuredOrigin); } catch {
      return withCors(NextResponse.json({ error: 'Checkout is not configured.' }, { status: 503 }), request.headers.get('origin'));
    }
    if (origin.protocol !== 'https:' || origin.username || origin.password) {
      return withCors(NextResponse.json({ error: 'Checkout is not configured.' }, { status: 503 }), request.headers.get('origin'));
    }
    const stripe = new Stripe(stripeKey);
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [{ price: priceId, quantity: 1 }],
      mode: 'payment',
      success_url: new URL('/?checkout=success', origin).href,
      cancel_url: new URL('/?checkout=cancelled', origin).href,
    });
    
    return withCors(NextResponse.json({
      sessionId: session.id,
      url: session.url
    }), request.headers.get('origin'));
    
  } catch (error: any) {
    if (error instanceof GatewayError && error.status === 401) return withCors(NextResponse.json({ error: 'Authentication is required.' }, { status: 401 }), request.headers.get('origin'));
    console.warn('[stripe] checkout failed');
    return withCors(NextResponse.json({ error: 'Unable to start checkout.' }, { status: 500 }), request.headers.get('origin'));
  }
}
