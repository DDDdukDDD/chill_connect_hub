import { NextResponse } from 'next/server';
import { getAdminActor } from '@/lib/adminApiAuth';
import { isThaiCoordinate } from '@/lib/contentQuality';
import { getSessionMember } from '@/lib/members/session';
import { areaAt } from '@/lib/placeArea';
import { clientIp, isRateLimited } from '@/lib/rateLimit';

// ?lat=&lng= → { success, area: { province, district } | null }
// The province and district a pin stands in, so the form fills them in. null: no land of ours there.
export async function GET(request: Request) {
  const member = await getSessionMember(request);
  if (!member && !await getAdminActor(request)) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 });
  if (await isRateLimited(`place-area:${member?.id ?? clientIp(request)}`, 60, 10 * 60 * 1000)) {
    return NextResponse.json({ success: false, message: 'ขยับหมุดหลายครั้งเกินไป รอสักครู่แล้วลองใหม่' }, { status: 429 });
  }
  const params = new URL(request.url).searchParams;
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  if (!isThaiCoordinate(lat, lng)) return NextResponse.json({ success: true, area: null });
  try {
    return NextResponse.json({ success: true, area: await areaAt(lat, lng) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.warn('[places/area] failed:', error);
    return NextResponse.json({ success: false, message: 'อ่านจังหวัดจากหมุดไม่ได้ในตอนนี้ ลองอีกครั้งนะ' }, { status: 502 });
  }
}
