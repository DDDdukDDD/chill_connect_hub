import { NextResponse } from 'next/server';
import { POSTER_PICTURE_HOSTS } from '@/lib/media/posterHosts';
import { clientIp, isRateLimited } from '@/lib/rateLimit';

/**
 * GET ?src=<picture URL> → that picture from our own address, so the browser may draw it into a share poster
 * (components/invites/storyPoster.ts): a canvas cannot save a picture read from another address. Only the fixed hosts in
 * POSTER_PICTURE_HOSTS (our media, sign-in profile pictures), so no other address can be fetched through it.
 */

/** Path and query of a picture link: plain URL characters only, no going up a folder */
const SAFE_REST = /^\/[A-Za-z0-9\-._~%/=&?+,:@]*$/;

/**
 * The address to ask, built from our own list: the host is the list's entry (never the caller's text) and the checked
 * path follows a fixed slash, so the request cannot be pointed anywhere else (CodeQL js/request-forgery).
 */
function safeAddress(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = POSTER_PICTURE_HOSTS.find((allowed) => allowed === url.hostname);
  const rest = `${url.pathname}${url.search}`;
  if (!host || !SAFE_REST.test(rest) || rest.includes('..')) return null;
  return `https://${host}/${rest.slice(1)}`;
}

export async function GET(request: Request) {
  const address = safeAddress(new URL(request.url).searchParams.get('src') ?? '');
  if (!address) return new NextResponse(null, { status: 404 });
  // A poster draws at most five pictures; this only stops a loop
  if (await isRateLimited(`media-card:${clientIp(request)}`, 300, 60 * 60 * 1000)) return new NextResponse(null, { status: 429 });
  // No redirects: an allowed host must not be able to send the server anywhere else (a picture that redirects falls
  // back to the poster's initial)
  const picture = await fetch(address, { cache: 'no-store', redirect: 'error' }).catch(() => null);
  if (!picture?.ok || !picture.body) return new NextResponse(null, { status: 404 });
  const type = picture.headers.get('content-type') ?? '';
  if (!type.startsWith('image/')) return new NextResponse(null, { status: 404 });
  return new NextResponse(picture.body, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' } });
}
