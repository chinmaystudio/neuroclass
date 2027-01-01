// OpenAI supplies a public domain ownership proof in the plugin dashboard.
// Only deployment configuration can set the proof. Never reflect a request parameter.
export const dynamic = 'force-dynamic';

export function GET() {
  const proof = process.env.NEUROCLASS_OPENAI_DOMAIN_CHALLENGE?.trim();
  const headers = {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (!proof || !/^[!-~]{1,2048}$/.test(proof)) {
    return new Response(null, { status: 404, headers });
  }
  return new Response(proof, { headers });
}
