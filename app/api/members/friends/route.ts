import { NextResponse } from 'next/server';
import { tidyDisplayName } from '@/lib/displayName';
import { getSessionMember } from '@/lib/members/session';
import { taggableFriends } from '@/lib/moments/service';
import { rankedFriends } from '@/lib/social/friendRank';

// People the signed-in member follows who follow back: the people they can tag in a moment, ask with "ชวนไป" and chat
// with. ?rank=1 (friend chat, 2026-12-01) puts a few suggested friends first with a reason, then everyone from ก to ฮ;
// &type=spot|fair|community&id= lets "บันทึกที่นี่ไว้" count for what is being shared
export async function GET(request: Request) {
  const member = await getSessionMember(request);
  if (!member) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  const params = new URL(request.url).searchParams;
  if (params.get('rank') === '1') {
    const friends = await rankedFriends(member, { type: params.get('type'), id: params.get('id') });
    return NextResponse.json({ success: true, friends }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
  const friends = (await taggableFriends(member)).map((friend) => ({
    id: friend.id,
    name: tidyDisplayName(friend.displayName).trim() || friend.displayName,
    avatar: friend.avatarUrl ?? '',
  }));
  return NextResponse.json({ success: true, friends }, { headers: { 'Cache-Control': 'private, no-store' } });
}
