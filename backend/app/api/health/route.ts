import { NextResponse } from 'next/server';
import { withCors, handleOptions } from '../../../lib/cors';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const response = NextResponse.json({
    status: "online",
    service: "NeuroClass AI Backend",
    version: "1.0.0",
    timestamp: new Date().toISOString()
  });
  
  response.headers.set('Cache-Control', 'no-store');
  return withCors(response, request.headers.get('origin'));
}

export async function OPTIONS(request: Request) {
  return handleOptions(request);
}
