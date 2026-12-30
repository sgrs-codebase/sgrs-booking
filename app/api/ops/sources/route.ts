import { NextResponse } from 'next/server';
import { getCurrentOpsSession, isOpsPortalEnabled } from '@/lib/ops-auth';
import { getOpsSourceHealth } from '@/lib/ops-source-health';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isOpsPortalEnabled()) {
    return new NextResponse('Not found', { status: 404 });
  }
  const session = await getCurrentOpsSession();
  if (!session) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

  const health = await getOpsSourceHealth();
  return NextResponse.json(health, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
