import { NextResponse } from 'next/server';
import { MemberAuthError } from '@/lib/members/accounts';
import { getSessionMember, isSameOrigin } from '@/lib/members/session';
import { isRateLimited } from '@/lib/rateLimit';
import { chatMessages, clearChat, deleteChatMessage, muteChat, sendChatMessage } from '@/lib/social/chat';
import { withCardViews } from '@/lib/social/chatCards';

type Context = { params: Promise<{ roomId: string }> };

// Messages of a room the member belongs to, with how far the others have read. ?after=<ISO time> returns only newer ones (for polling).
export async function GET(request: Request, context: Context) {
  const member = await getSessionMember(request);
  if (!member) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  try {
    const after = new URL(request.url).searchParams.get('after') || undefined;
    const read = await chatMessages(member, (await context.params).roomId, after);
    // Cards (a ชวนไป plan, a shared ตี้ or place) are read fresh for this reader: "ไปด้วย" or "ไปด้วยแล้ว"
    return NextResponse.json({ success: true, ...read, messages: await withCardViews(member, read.messages) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof MemberAuthError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    // Not the member's doing (e.g. a migration not yet run): say so plainly and leave the cause in the server log
    console.error('[chat] could not read room', error);
    return NextResponse.json({ success: false, message: 'เปิดแชตไม่ได้ตอนนี้ ลองใหม่อีกครั้งนะ' }, { status: 500 });
  }
}

// { text, replyTo?, images? } sends a message (replyTo: an earlier message in the room it answers; images: up to 4 photos
// uploaded to the chat folder) · { action: 'delete', id } removes one's own message
export async function POST(request: Request, context: Context) {
  if (!isSameOrigin(request)) return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  const member = await getSessionMember(request);
  if (!member) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  try {
    if (body.action === 'delete') {
      await deleteChatMessage(member, String(body.id ?? ''));
      return NextResponse.json({ success: true });
    }
    if (await isRateLimited(`chat:${member.id}`, 30, 60 * 1000)) return NextResponse.json({ success: false, message: 'ส่งข้อความเร็วเกินไป รอสักครู่นะ' }, { status: 429 });
    // Photos (0075): 20 messages with photos an hour, on top of the upload's own limit
    const hasPhotos = Array.isArray(body.images) && body.images.length > 0;
    if (hasPhotos && (await isRateLimited(`chat-photo:${member.id}`, 20, 60 * 60 * 1000))) return NextResponse.json({ success: false, message: 'ส่งรูปบ่อยเกินไป รอสักพักแล้วส่งใหม่นะ' }, { status: 429 });
    const message = await sendChatMessage(member, (await context.params).roomId, body.text, { replyTo: body.replyTo, images: body.images, ...(body.sticker !== undefined ? { sticker: body.sticker } : {}) });
    return NextResponse.json({ success: true, message: { id: message.id, createdAt: message.createdAt } }, { status: 201 });
  } catch (error) {
    if (error instanceof MemberAuthError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    return NextResponse.json({ success: false, message: 'ทำรายการไม่สำเร็จ' }, { status: 400 });
  }
}

// ?upTo=<time of the last message the list showed> deletes the chat from the member's own list (the others keep theirs)
export async function DELETE(request: Request, context: Context) {
  if (!isSameOrigin(request)) return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  const member = await getSessionMember(request);
  if (!member) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  try {
    if (await isRateLimited(`chat-clear:${member.id}`, 60, 60 * 60 * 1000)) return NextResponse.json({ success: false, message: 'ทำรายการบ่อยเกินไป รอสักครู่นะ' }, { status: 429 });
    await clearChat(member, (await context.params).roomId, new URL(request.url).searchParams.get('upTo'));
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof MemberAuthError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    console.error('[chat] could not delete a chat from the list', error);
    return NextResponse.json({ success: false, message: 'ลบแชตไม่สำเร็จ ลองอีกครั้งนะ' }, { status: 500 });
  }
}

// { muted: boolean } turns the room's phone notifications off or on for the member
export async function PATCH(request: Request, context: Context) {
  if (!isSameOrigin(request)) return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  const member = await getSessionMember(request);
  if (!member) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  if (typeof body.muted !== 'boolean') return NextResponse.json({ success: false, message: 'ข้อมูลไม่ถูกต้อง' }, { status: 400 });
  try {
    if (await isRateLimited(`chat-mute:${member.id}`, 30, 60 * 60 * 1000)) return NextResponse.json({ success: false, message: 'ทำรายการบ่อยเกินไป รอสักครู่นะ' }, { status: 429 });
    await muteChat(member, (await context.params).roomId, body.muted);
    return NextResponse.json({ success: true, muted: body.muted });
  } catch (error) {
    if (error instanceof MemberAuthError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    return NextResponse.json({ success: false, message: 'ทำรายการไม่สำเร็จ' }, { status: 400 });
  }
}
