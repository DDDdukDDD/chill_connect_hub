// Clips whose cover came out black (BE-545: Safari drew the still before it had a picture, three clips by 2026-12-08).
// Makes a new still from each clip with ffmpeg, stores it under a new name (covers are cached for a year as immutable,
// so the old name cannot be reused), points the post and any trip item at it, then deletes the black files.
//
//   node db/fix-black-clip-covers.mjs                    list the clips with a black cover, change nothing
//   node db/fix-black-clip-covers.mjs --apply            repair them
//   node db/fix-black-clip-covers.mjs --try <clip url>   only make the stills into a folder, to look at them
//
// Database: POSTGRES_URL_NON_POOLING (.env.local = live). Files: the R2_* settings; refuses a cover on another host than
// R2_PUBLIC_URL, so the dev bucket's settings cannot touch live posts.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { adminConnection, readEnv } from './env.mjs';

const require = createRequire(import.meta.url);
const ffmpeg = require('ffmpeg-static');

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const tryUrl = args.includes('--try') ? args[args.indexOf('--try') + 1] : null;

/** All 64 grey points at or under this: nothing on the picture */
const BLANK = 6;
/** Where in the clip to take the still: the phone's moment first (lib/media/clip.ts), later for a clip that opens on black */
const MOMENTS_S = [0.5, 1.5, 3];
/** Same as lib/media/r2.ts R2_CACHE_CONTROL */
const CACHE_CONTROL = 'public, max-age=31536000, immutable';

const ff = (...a) => execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: ['ignore', 'pipe', 'pipe'] });
const long = (n) => `scale='if(gt(iw,ih),min(${n},iw),-2)':'if(gt(iw,ih),-2,min(${n},ih))'`;

/** The brightest of 64 grey points of a picture */
function brightest(file) {
  const raw = ff('-i', file, '-vf', 'scale=8:8,format=gray', '-frames:v', '1', '-f', 'rawvideo', 'pipe:1');
  return raw.length ? Math.max(...raw) : 0;
}

async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${res.status}: ${url}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

/** A still with something on it, long side 1080 px as the phone makes it, and its 800 px small copy; null if none */
function makeStills(clip, dir) {
  for (const at of MOMENTS_S) {
    const big = join(dir, `still-${at}.jpg`);
    try {
      ff('-ss', String(at), '-i', clip, '-frames:v', '1', '-vf', long(1080), '-q:v', '3', big);
    } catch {
      continue;
    }
    if (!existsSync(big) || brightest(big) <= BLANK) continue;
    const small = join(dir, `still-${at}.small.jpg`);
    ff('-i', big, '-vf', long(800), '-q:v', '4', small);
    return { big, small, at };
  }
  return null;
}

const work = mkdtempSync(join(tmpdir(), 'chillwaa-covers-'));

if (tryUrl) {
  await download(tryUrl, join(work, 'clip.mp4'));
  const stills = makeStills(join(work, 'clip.mp4'), work);
  console.log(stills ? `still at ${stills.at}s: ${stills.big} (${readFileSync(stills.big).length} bytes), small ${stills.small}` : 'no picture found in the clip');
  process.exit(0);
}

const env = readEnv();
const store = { accountId: env.R2_ACCOUNT_ID, bucket: env.R2_BUCKET, publicUrl: (env.R2_PUBLIC_URL || '').replace(/\/+$/, '') };
if (apply && !(store.accountId && store.bucket && store.publicUrl && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY)) throw new Error('R2_* settings are missing (.env.local or environment)');
const { AwsClient } = require('aws4fetch');
const aws = apply ? new AwsClient({ accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, service: 's3', region: 'auto' }) : null;
const objectUrl = (key) => `https://${store.accountId}.r2.cloudflarestorage.com/${store.bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
/** Signed, then sent with the body itself (lib/media/r2.ts r2Fetch: R2 wants Content-Length) */
async function r2(method, key, body, type) {
  const init = { method, ...(body ? { body, headers: { 'content-type': type, 'cache-control': CACHE_CONTROL } } : {}) };
  const signed = await aws.sign(objectUrl(key), init);
  const res = await fetch(signed.url, { method: signed.method, headers: signed.headers, body: init.body });
  if (!res.ok) throw new Error(`R2 ${method} ${key}: ${res.status}`);
}
const keyOf = (url) => decodeURIComponent(url.slice(store.publicUrl.length + 1));

const sql = adminConnection();
try {
  const rows = await sql`
    select m.id, m.slug, m.created_at, m.video_url, i.url as cover
    from app.moments m join app.moment_images i on i.moment_id = m.id and i.position = 0
    where m.video_url is not null
    order by m.created_at desc`;
  const black = [];
  for (const row of rows) {
    const file = join(work, `${row.slug}-cover.jpg`);
    try {
      await download(row.cover, file);
      if (brightest(file) <= BLANK) black.push(row);
    } catch (error) {
      console.log(`${row.slug}: cover not read (${error.message})`);
    }
  }
  console.log(`${rows.length} clip(s), ${black.length} with a black cover${apply ? '' : ' (dry run: add --apply to repair them)'}`);
  for (const row of black) console.log(`  ${row.slug}  ${row.created_at.toISOString().slice(0, 16)}  ${row.cover}`);

  if (apply) {
    for (const row of black) {
      const smallOld = row.cover.replace(/\.o\.(jpg|webp|png)$/i, '.s.$1');
      if (!row.cover.startsWith(`${store.publicUrl}/`)) {
        console.log(`${row.slug}: cover is not on ${store.publicUrl}, skipped (wrong R2 settings?)`);
        continue;
      }
      const clip = join(work, `${row.slug}.mp4`);
      await download(row.video_url, clip);
      const dir = mkdtempSync(join(work, `${row.slug}-`));
      const stills = makeStills(clip, dir);
      if (!stills) {
        console.log(`${row.slug}: no picture in the clip at ${MOMENTS_S.join(', ')} s, skipped`);
        continue;
      }
      const base = `moments/photo-${Date.now().toString(36)}${randomBytes(9).toString('base64url')}`;
      const keys = { original: `${base}.o.jpg`, small: `${base}.s.jpg` };
      await r2('PUT', keys.small, readFileSync(stills.small), 'image/jpeg');
      await r2('PUT', keys.original, readFileSync(stills.big), 'image/jpeg');
      const url = `${store.publicUrl}/${keys.original}`;
      // Only if nobody changed the post meanwhile
      const moved = await sql.begin(async (tx) => {
        const done = await tx`update app.moment_images set url = ${url} where moment_id = ${row.id} and position = 0 and url = ${row.cover} returning moment_id`;
        if (!done.length) return 0;
        const trips = await tx`update app.trip_items set poster_url = ${url} where poster_url = ${row.cover} returning id`;
        return 1 + trips.length;
      });
      if (!moved) {
        await r2('DELETE', keys.small);
        await r2('DELETE', keys.original);
        console.log(`${row.slug}: post changed meanwhile, new files removed, old kept`);
        continue;
      }
      await r2('DELETE', keyOf(row.cover)).catch((e) => console.log(`  old cover not deleted: ${e.message}`));
      if (smallOld !== row.cover) await r2('DELETE', keyOf(smallOld)).catch((e) => console.log(`  old small copy not deleted: ${e.message}`));
      console.log(`${row.slug}: new cover from ${stills.at}s → ${url}${moved > 1 ? ` (and ${moved - 1} trip item(s))` : ''}`);
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
  await sql.end();
}
