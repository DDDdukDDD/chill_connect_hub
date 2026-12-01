import { NextResponse } from 'next/server';
import { getSessionMember } from '@/lib/members/session';
import { pairRoomWith } from '@/lib/social/chat';

// The two-person room with another member, when they may talk (follow each other, or "อยากเจออีก" both ways): a
// friend's "ส่งข้อความ" opens it. 403 for anyone else, so strangers have no way in (friend chat, owner 2026-12-01)
export async function GET(request: Request, context: { params: Promise<{ memberId: string }> }) {
  const member = await getSessionMember(request);
  if (!member) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  const room = await pairRoomWith(member, (await context.params).memberId);
  if (!room) return NextResponse.json({ success: false, message: 'แชตได้กับเพื่อนที่ติดตามกันทั้งสองฝ่าย หรือกดอยากเจออีกให้กัน' }, { status: 403 });
  return NextResponse.json({ success: true, roomId: room.roomId }, { headers: { 'Cache-Control': 'no-store' } });
}
