import { NextResponse } from 'next/server';
import { getSessionMember, isSameOrigin } from '@/lib/members/session';
import { addMomentsToTrip, tripMomentChoices } from '@/lib/trips/momentPicks';
import { FORBIDDEN, NO_STORE, SIGN_IN, tripFailure } from '@/lib/trips/http';

/**
 * The author's own moments posted on the trip's days and in no trip yet (a moment shared before the trip was made):
 * GET → { moments: [{ id, cover, isClip, caption, place, local }] }; POST { ids } → { added } puts the picked ones in.
 */
export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const member = await getSessionMember(request);
  if (!member) return SIGN_IN();
  const { id } = await params;
  try {
    return NextResponse.json({ success: true, moments: await tripMomentChoices(member, id) }, { headers: NO_STORE });
  } catch (error) {
    return tripFailure(error, 'moment choices');
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return FORBIDDEN();
  const member = await getSessionMember(request);
  if (!member) return SIGN_IN();
  const { id } = await params;
  try {
    const body = (await request.json().catch(() => ({}))) as { ids?: unknown };
    return NextResponse.json({ success: true, added: await addMomentsToTrip(member, id, body.ids) }, { status: 201 });
  } catch (error) {
    return tripFailure(error, 'add moments');
  }
}
