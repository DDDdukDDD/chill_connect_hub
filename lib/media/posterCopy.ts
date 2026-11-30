import { createHash, X509Certificate } from 'node:crypto';
import https from 'node:https';
import tls from 'node:tls';
import { OWN_MEDIA_HOSTS, smallCopyKeys } from './ownMedia';
import { r2Config, r2Fetch, r2ObjectUrl, R2_CACHE_CONTROL, type R2Config } from './r2';

/**
 * Our own copy of an อีเวนต์ poster on R2 (owner 2026-11-23, BE-459). Posters used to load from the organiser's site
 * through Vercel's image resizer, whose 5,000 monthly resizes ran out (every poster answered 402); some sites also
 * refuse other sites' pages (ThaiTicketMajor: 403) or delete old posters. A copy kept as `posters/<hash>.o.webp`
 * (at most 1600 px) with a small copy `.s.webp` (800 px) is served from media.chillwaa.com: no resize quota, no
 * egress charge, and lib/optimizedImage.ts gives 640 px-or-less screens the small copy.
 * The name is a hash of the source link, so the same poster is stored once however often it is imported.
 */

const FOLDER = 'posters';
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 20_000;
const ORIGINAL_LONG_SIDE = 1600;
const SMALL_LONG_SIDE = 800;

export const isOwnMedia = (url: string) => {
  try {
    return (OWN_MEDIA_HOSTS as readonly string[]).includes(new URL(url).hostname);
  } catch {
    return false;
  }
};

/**
 * Bigger versions of a link to try before the link itself: Visit Bangkok (Strapi) feeds link a 156 px `thumbnail_`
 * file, and the same name without the prefix is the full poster. The copy's name stays the hash of `src`.
 */
function fullSizeFirst(src: string): string[] {
  const full = src.replace(/^(https:\/\/cms-visit\.bangkok\.go\.th\/uploads\/)thumbnail_/, '$1');
  return full === src ? [src] : [full, src];
}

const downloadHeaders = (url: URL) => ({ 'User-Agent': 'Mozilla/5.0 (compatible; ChillwaaBot/1.0)', Accept: 'image/avif,image/webp,image/*,*/*;q=0.8', Referer: `${url.origin}/` });

/** The organiser's file, as a browser on their own site would ask for it (some sites check the Referer) */
async function download(src: string): Promise<Buffer | null> {
  const url = new URL(src);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  let response: Response;
  try {
    response = await fetch(url, { headers: downloadHeaders(url), redirect: 'follow', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch (error) {
    // A server that leaves out its intermediate certificate (Thailand Tourism Directory): fetch it and ask again
    const code = (error as { cause?: { code?: string } })?.cause?.code;
    if (url.protocol === 'https:' && code && CHAIN_ERRORS.has(code)) return downloadWithChain(url);
    throw error;
  }
  if (!response.ok || !(response.headers.get('content-type') ?? '').startsWith('image/')) return null;
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > MAX_SOURCE_BYTES) return null;
  const body = Buffer.from(await response.arrayBuffer());
  return body.byteLength > 0 && body.byteLength <= MAX_SOURCE_BYTES ? body : null;
}

const CHAIN_ERRORS = new Set(['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY']);
const chains = new Map<string, Promise<string[] | null>>();
let roots: X509Certificate[] | null = null;

/**
 * The intermediate certificates a server forgot to send, fetched from each certificate's "CA Issuers" link (what
 * browsers do). Each one must be signed by the next, ending at a root Node already trusts, or none are used, so a
 * forged certificate from a tampered link can never become trusted. Only the checked intermediates are returned.
 */
function missingChain(host: string): Promise<string[] | null> {
  if (!chains.has(host)) {
    chains.set(host, (async () => {
      roots ??= tls.rootCertificates.map((pem) => new X509Certificate(pem));
      const peer = await new Promise<tls.PeerCertificate>((resolve, reject) => {
        // Only reads the certificate the server shows; nothing is sent or trusted over this connection
        const socket = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false, timeout: FETCH_TIMEOUT_MS }, () => {
          resolve(socket.getPeerCertificate());
          socket.end();
        });
        socket.on('error', reject);
        socket.on('timeout', () => socket.destroy(new Error('timeout')));
      });
      let link = peer.infoAccess?.['CA Issuers - URI']?.[0];
      let child = new X509Certificate(peer.raw);
      const found: string[] = [];
      for (let hop = 0; hop < 4; hop++) {
        const trusted = roots.find((root) => root.subject === child.issuer && child.verify(root.publicKey));
        if (trusted) return found;
        if (!link || !/^https?:\/\//.test(link)) return null;
        const response = await fetch(link, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
        const der = Buffer.from(await response.arrayBuffer());
        if (!response.ok || der.byteLength > 16_384) return null;
        const issuer = new X509Certificate(der);
        if (!issuer.ca || issuer.subject !== child.issuer || !child.verify(issuer.publicKey)) return null;
        found.push(issuer.toString());
        link = issuer.infoAccess?.match(/CA Issuers - URI:(\S+)/)?.[1];
        child = issuer;
      }
      return null;
    })().catch(() => null));
  }
  return chains.get(host)!;
}

/** download() for a server with a broken chain: the same checks, with the missing intermediates added; no redirects */
async function downloadWithChain(url: URL): Promise<Buffer | null> {
  const chain = await missingChain(url.hostname);
  if (!chain?.length) return null;
  return new Promise((resolve) => {
    const request = https.get(url, { headers: downloadHeaders(url), ca: [...tls.rootCertificates, ...chain], timeout: FETCH_TIMEOUT_MS }, (response) => {
      const type = String(response.headers['content-type'] ?? '');
      if (response.statusCode !== 200 || !type.startsWith('image/') || Number(response.headers['content-length'] ?? 0) > MAX_SOURCE_BYTES) {
        response.resume();
        return resolve(null);
      }
      const parts: Buffer[] = [];
      let size = 0;
      response.on('data', (part: Buffer) => {
        size += part.byteLength;
        if (size > MAX_SOURCE_BYTES) {
          request.destroy();
          resolve(null);
        } else parts.push(part);
      });
      response.on('end', () => resolve(size > 0 ? Buffer.concat(parts) : null));
      response.on('error', () => resolve(null));
    });
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(null));
  });
}

async function put(config: R2Config, key: string, body: Buffer): Promise<boolean> {
  const response = await r2Fetch(config, r2ObjectUrl(config, key), {
    method: 'PUT',
    body: new Uint8Array(body),
    headers: { 'content-type': 'image/webp', 'content-length': String(body.byteLength), 'cache-control': R2_CACHE_CONTROL },
  });
  return response.ok;
}

/**
 * The link of our copy of `src` (made now if it is not stored yet), `src` itself when it is already ours, or null when
 * the poster cannot be copied (no R2 settings, the site refuses, not an image). Never throws. Place photos use the same
 * copy in their own `folder` (lib/media/placePhotoBackfill.ts).
 */
export async function copyPosterToOwnMedia(src: string | undefined, folder = FOLDER): Promise<string | null> {
  if (!src) return null;
  if (isOwnMedia(src)) return src;
  const config = r2Config();
  if (!config) return null;
  try {
    const { original, small } = smallCopyKeys(`${folder}/${createHash('sha256').update(src).digest('hex').slice(0, 32)}.webp`);
    const publicUrl = `${config.publicUrl}/${original}`;
    // Already copied by an earlier import: nothing to download
    const head = await r2Fetch(config, r2ObjectUrl(config, original), { method: 'HEAD' });
    if (head.ok) return publicUrl;
    let source: Buffer | null = null;
    for (const candidate of fullSizeFirst(src)) {
      source = await download(candidate).catch(() => null);
      if (source) break;
    }
    if (!source) return null;
    const { default: sharp } = await import('sharp');
    const image = sharp(source, { failOn: 'error', limitInputPixels: 80_000_000 }).rotate();
    const [big, little] = await Promise.all([
      image.clone().resize({ width: ORIGINAL_LONG_SIDE, height: ORIGINAL_LONG_SIDE, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(),
      image.clone().resize({ width: SMALL_LONG_SIDE, height: SMALL_LONG_SIDE, fit: 'inside', withoutEnlargement: true }).webp({ quality: 75 }).toBuffer(),
    ]);
    // The small copy first: a stored original always has its copy (lib/media/ownMedia.ts smallCopyOf)
    if (!(await put(config, small, little))) return null;
    if (!(await put(config, original, big))) return null;
    return publicUrl;
  } catch (error) {
    console.error('[posters] copy failed', src, error);
    return null;
  }
}

/** Runs `job` over `items` with at most `limit` at a time */
export async function eachLimited<T>(items: T[], limit: number, job: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await job(items[next++]);
  }));
}
