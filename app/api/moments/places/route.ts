import { NextResponse } from 'next/server';
import { getSessionMember } from '@/lib/members/session';
import { whereToGo, whereToGoPlace } from '@/lib/moments/whereToGo';

/**
 * Home's "ไปไหนดี" tab: moments gathered by place. Without ?key= the tiles (and places nobody has posted from yet while
 * there are few); with ?key=<a tile's key> that place and its moments. People the reader blocked are left out.
 */
export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get('key');
  try {
    const viewer = await getSessionMember(request);
    if (key === null) return NextResponse.json({ success: true, ...(await whereToGo(viewer)) }, { headers: { 'Cache-Control': 'no-store' } });
    const found = await whereToGoPlace(viewer, key.slice(0, 300));
    if (!found) return NextResponse.json({ success: false, message: 'ไม่พบโมเมนต์จากที่นี่แล้ว' }, { status: 404 });
    return NextResponse.json({ success: true, ...found }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[moments] places failed', error);
    return NextResponse.json({ success: false, message: 'โหลดไม่สำเร็จ ลองใหม่อีกครั้งนะ' }, { status: 500 });
  }
}
