import { NextResponse } from 'next/server';
import { getSessionMember } from '@/lib/members/session';
import { OWN_MEDIA_HOSTS, smallCopyOf } from '@/lib/media/ownMedia';
import { getTrip } from '@/lib/trips/service';
import { itemPicture, tripCover } from '@/lib/trips/story';
import { tripFailure } from '@/lib/trips/http';

/**
 * GET → a trip's cover picture (or a specific visible item via `?item=<id>`) from our own address, so the browser may
 * draw it onto a canvas for the 9:16 share card (storyCard.ts) and highlight video (storyVideo.ts) without CORS taint.
 * Our own media hosts only, gated by the viewer's trip permission.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const itemId = query.get('item');
  try {
    const trip = await getTrip(id, await getSessionMember(request));
    if (!trip) return new NextResponse(null, { status: 404 });
    const target = itemId ? trip.items.find((i) => i.id === itemId && !i.hidden) : tripCover(trip);
    if (!target) return new NextResponse(null, { status: 404 });
    const src = itemPicture(target);
    // The full picture (trip photos are made 1600 px on the phone): the small copy is too soft for a 1080 px card.
    // `small=1` asks for the 800 px copy where there is one: the video looks at many photos before choosing (BE-544)
    const url = new URL((query.get('small') === '1' && smallCopyOf(src)) || src);
    if (url.protocol !== 'https:' || !(OWN_MEDIA_HOSTS as readonly string[]).includes(url.hostname)) return new NextResponse(null, { status: 404 });
    const picture = await fetch(url, { cache: 'no-store' });
    // Pictures only: a clip saved without its still would send the whole clip through here
    if (!picture.ok || !picture.body || !picture.headers.get('content-type')?.startsWith('image/')) return new NextResponse(null, { status: 404 });
    return new NextResponse(picture.body, { headers: { 'Content-Type': picture.headers.get('content-type') ?? 'image/jpeg', 'Cache-Control': 'private, max-age=300' } });
  } catch (error) {
    return tripFailure(error, 'cover');
  }
}
