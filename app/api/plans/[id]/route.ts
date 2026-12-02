import { NextResponse } from 'next/server';
import { MemberAuthError } from '@/lib/members/accounts';
import { getSessionMember, isSameOrigin } from '@/lib/members/session';
import { answerJoinAsk, leavePlan, setFreeDays, setPlanDate } from '@/lib/social/friendPlans';
import { isRateLimited } from '@/lib/rateLimit';

/**
 * PATCH { date: 'YYYY-MM-DD' | null } → { plan } sets or clears the day (from the plan's chat);
 * PATCH { freeDays: ['YYYY-MM-DD'] } → { plan } replaces the days the member is free ("วันไหนว่าง");
 * PATCH { action: 'leave', reason? } → { success, result: 'cancelled' | 'left' } (reason: one of PLAN_LEAVE_REASONS): the host calls the plan off for everyone, a
 * friend leaves it (or turns an invitation down). Only people in the plan.
 * PATCH { action: 'let-in' | 'turn-away', memberId } → { plan }: the host answers someone waiting ("ขอไปด้วย", 0076).
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  const member = await getSessionMember(request);
  if (!member) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 });
  if (await isRateLimited(`plan-edit:${member.id}`, 30, 60 * 60 * 1000)) return NextResponse.json({ success: false, message: 'เปลี่ยนบ่อยเกินไป ลองใหม่อีกสักครู่นะ' }, { status: 429 });
  const { id } = await params;
  try {
    const body = (await request.json().catch(() => ({}))) as { date?: unknown; action?: unknown; freeDays?: unknown; reason?: unknown };
    if (body.action === 'leave' || body.action === 'cancel') {
      return NextResponse.json({ success: true, result: await leavePlan(member, id, body.reason) });
    }
    if (body.action === 'let-in' || body.action === 'turn-away') {
      return NextResponse.json({ success: true, plan: await answerJoinAsk(member, id, (body as { memberId?: unknown }).memberId, body.action === 'let-in') });
    }
    if ('freeDays' in body) return NextResponse.json({ success: true, plan: await setFreeDays(member, id, body.freeDays) });
    if (!('date' in body)) return NextResponse.json({ success: false, message: 'Invalid request' }, { status: 400 });
    // `time` ("HH:MM", '' or null clears) is optional; left out, the plan keeps its time
    return NextResponse.json({ success: true, plan: await setPlanDate(member, id, body.date, 'time' in body ? body.time : undefined) });
  } catch (error) {
    if (error instanceof MemberAuthError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    console.error('[plans] update failed', error);
    return NextResponse.json({ success: false, message: 'บันทึกไม่สำเร็จ ลองอีกครั้งนะ' }, { status: 500 });
  }
}
