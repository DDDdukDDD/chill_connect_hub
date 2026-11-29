import { NextResponse } from 'next/server';
import { POSTER_PICTURE_HOSTS } from '@/lib/media/posterHosts';
import { clientIp, isRateLimited } from '@/lib/rateLimit';

/**
 * GET ?src=<our own media URL> → that picture from our own address, so the browser may draw it into a share poster
 * (components/invites/storyPoster.ts): a canvas cannot save a picture read from another address. Only the fixed hosts in
 * POSTER_PICTURE_HOSTS (our media, sign-in profile pictures), so no other address can be fetched through it.
 */
export async function GET(request: Request) {
  const src = new URL(request.url).searchParams.get('src') ?? '';
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  if (url.protocol !== 'https:' || !POSTER_PICTURE_HOSTS.includes(url.hostname)) return new NextResponse(null, { status: 404 });
  // A poster draws at most five pictures; this only stops a loop
  if (await isRateLimited(`media-card:${clientIp(request)}`, 300, 60 * 60 * 1000)) return new NextResponse(null, { status: 429 });
  const picture = await fetch(url, { cache: 'no-store' }).catch(() => null);
  if (!picture?.ok || !picture.body) return new NextResponse(null, { status: 404 });
  const type = picture.headers.get('content-type') ?? '';
  if (!type.startsWith('image/')) return new NextResponse(null, { status: 404 });
  return new NextResponse(picture.body, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' } });
}
