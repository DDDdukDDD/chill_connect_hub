import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { MemberAuthError } from '@/lib/members/accounts';
import { getSessionMember, isSameOrigin } from '@/lib/members/session';
import { isRateLimited } from '@/lib/rateLimit';
import { spotsSuggestedBy, suggestSpot } from '@/lib/members/submissions';
import type { LifestyleSpotItem } from '@/data/spotsData';
import { effectiveTier } from '@/lib/spotCuration';
import { homeSpotsFor } from '@/lib/homeSpots';

/** The public list carries the tier and score only; the reasons and staff notes stay in the admin console */
const publicSpot = (spot: LifestyleSpotItem): LifestyleSpotItem =>
  spot.curation ? { ...spot, curation: { score: spot.curation.score, tier: effectiveTier(spot), reasons: [], computedAt: spot.curation.computedAt } } : spot;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);

    // ?mine=1 → what the signed-in member sent in, any review state (for My Hub)
    if (searchParams.get('mine') === '1') {
      const viewer = await getSessionMember(request);
      const spots = viewer ? await spotsSuggestedBy(viewer.id) : [];
      return NextResponse.json({ success: true, spots }, { headers: { 'Cache-Control': 'no-store' } });
    }
    // ?home=1 → the places the member home shows (best-ranked, best of each vibe, the member's saved and visited ones)
    if (searchParams.get('home') === '1') {
      const viewer = await getSessionMember(request);
      return NextResponse.json({ success: true, spots: (await homeSpotsFor(viewer)).map(publicSpot) }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    // ?ids=a,b,c (≤ 30) → those published places, in the order asked; unknown and draft ids are left out
    const ids = searchParams.get('ids');
    if (ids !== null) {
      const wanted = Array.from(new Set(ids.split(',').map((id) => id.trim()).filter(Boolean))).slice(0, 30);
      const found = await Promise.all(wanted.map((id) => db.findSpotById(id)));
      return NextResponse.json(
        { success: true, spots: found.filter((spot): spot is LifestyleSpotItem => Boolean(spot) && spot!.publicationStatus !== 'draft').map(publicSpot) },
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '12', 10);
    const province = searchParams.get('province');
    const category = searchParams.get('category');
    const vibeTag = searchParams.get('vibe');
    const searchQuery = searchParams.get('q');
    const hasImageOnly = searchParams.get('hasImageOnly') === 'true';
    // Where the member is, with a search (the moment place picker): rounded to about a kilometre, so the cache keeps
    // one answer per area rather than per step
    const lat = Number(searchParams.get('lat'));
    const lng = Number(searchParams.get('lng'));
    const near = searchQuery && searchParams.has('lat') && Number.isFinite(lat) && Number.isFinite(lng) ? { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 } : null;

    const result = await db.findSpots({
      page,
      limit,
      province,
      category,
      vibeTag,
      searchQuery,
      near,
      hasImageOnly,
      // Chain branches come up only when searched for, as meeting points and moment tags (BE-424); left out before
      // paging, so pages stay full and totalCount does not count them (TR-032)
      excludeChains: !searchQuery,
    });

    return NextResponse.json(
      {
        success: true,
        spots: result.items.map(publicSpot),
        pagination: {
          totalCount: result.totalCount,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
          hasNextPage: result.hasNextPage,
          hasPrevPage: result.hasPrevPage,
          nextCursor: result.nextCursor,
        },
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      }
    );
  } catch (error) {
    console.error('Error in /api/spots GET:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการดึงข้อมูลพิกัดสถานที่' },
      { status: 500 }
    );
  }
}

/**
 * A signed-in, verified member suggests a place. It is saved as a draft and published by staff after review.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  try {
    const member = await getSessionMember(request);
    if (!member) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 });
    if (await isRateLimited(`member-spot-try:${member.id}`, 60, 60 * 60 * 1000)) return NextResponse.json({ success: false, message: 'ลองบ่อยเกินไป พักสักครู่แล้วลองใหม่นะ' }, { status: 429 });
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return NextResponse.json({ success: false, message: 'ข้อมูลไม่ถูกต้อง' }, { status: 400 });
    const spot = await suggestSpot(member, body as Record<string, unknown>);
    return NextResponse.json({ success: true, spot, message: 'ส่งให้ทีมงานตรวจแล้ว' }, { status: 201 });
  } catch (error) {
    if (error instanceof MemberAuthError) return NextResponse.json({ success: false, message: error.message, field: error.field }, { status: error.status });
    console.error('Error in member submission POST:', error);
    return NextResponse.json({ success: false, message: 'บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง' }, { status: 500 });
  }
}
