// Publishes the tester's photo packs (db/content/trip-packs, owner 2026-11-29) as memories of the official account,
// marked as Chillwaa travel ideas with illustration photos (owner: the photos are made, so nobody may read them as a
// real staff trip). Each pack: its photos uploaded to R2, one trip with sub-trips, captions, cover and song.
//
//   node db/import-trip-packs.mjs                  dev: list what would be made, touch nothing
//   node db/import-trip-packs.mjs --apply          dev: upload and write
//   node db/import-trip-packs.mjs --live           live: list only
//   node db/import-trip-packs.mjs --live --apply   live: upload and write
//
// Dev: database and R2 from .env.development.local. Live: database from .env.local, R2 from .env.vercel
// (`npx vercel env pull .env.vercel --environment=production`, delete it afterwards).
//   add --tat for the packs with TAT's real photos (db/content/tat-trip-packs), which carry their own credit line
//   add --skip=08,13 to leave out packs by the number their folder starts with
//
// A pack whose title the account already has is skipped, so a second run adds nothing.
// Times and places come from each photo's EXIF (local time, GPS); the file name (day2-1330) when a photo has none.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { AwsClient } from 'aws4fetch';
import { postgres } from './env.mjs';

const live = process.argv.includes('--live');
const apply = process.argv.includes('--apply');
const DEV_REF = 'womkobbjdlzefyrxspxh';
const tat = process.argv.includes('--tat');
const ROOT = new URL(tat ? './content/tat-trip-packs/' : './content/trip-packs/', import.meta.url);

const readEnvFile = (name) => {
  const file = new URL(`../${name}`, import.meta.url);
  if (!existsSync(file)) return {};
  return Object.fromEntries(readFileSync(file, 'utf8').split(/\r?\n/)
    .filter((line) => /^[A-Z0-9_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]));
};
const dbEnv = readEnvFile(live ? '.env.local' : '.env.development.local');
const r2Env = readEnvFile(live ? '.env.vercel' : '.env.development.local');
const dbUrl = dbEnv.POSTGRES_URL_NON_POOLING;
if (!dbUrl) throw new Error('POSTGRES_URL_NON_POOLING missing');
if (live === dbUrl.includes(DEV_REF)) throw new Error(live ? '.env.local points at the development database' : '.env.development.local does not point at the development database');
const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL } = r2Env;
if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !R2_PUBLIC_URL) throw new Error(`R2_* settings missing (${live ? '.env.vercel' : '.env.development.local'})`);
// `vercel env pull` writes "[SENSITIVE]" for secret values, so check the keys are real before a dry run says yes
if (!/^https:\/\//.test(R2_PUBLIC_URL) || [R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY].some((v) => v.includes('SENSITIVE'))) {
  throw new Error('R2_* values are placeholders (Vercel hides sensitive values): put the real R2 keys for the live bucket in .env.vercel');
}
if (live === R2_PUBLIC_URL.includes('media-dev')) throw new Error('R2 bucket does not match the target');

const sql = postgres(dbUrl, { max: 1, ssl: 'require', onnotice: () => {} });
const r2 = new AwsClient({ accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY, service: 's3', region: 'auto' });
const publicBase = R2_PUBLIC_URL.replace(/\/+$/, '');

/** The marking every pack's intro starts with (owner 2026-11-29); a TAT pack says whose photos they are (`introPrefix`) */
const IDEA = 'ไอเดียเที่ยวจาก Chillwaa (ภาพประกอบ)';

// ---- EXIF: DateTimeOriginal and GPS from a JPEG's APP1 block -------------------------------------------------------
function readExif(buf) {
  if (buf.readUInt16BE(0) !== 0xffd8) return {};
  let at = 2;
  while (at < buf.length - 4) {
    const marker = buf.readUInt16BE(at);
    const size = buf.readUInt16BE(at + 2);
    if (marker === 0xffe1 && buf.toString('latin1', at + 4, at + 10) === 'Exif\0\0') return parseTiff(buf, at + 10);
    if ((marker & 0xff00) !== 0xff00) break;
    at += 2 + size;
  }
  return {};
}
function parseTiff(buf, base) {
  const le = buf.toString('latin1', base, base + 2) === 'II';
  const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
  const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  const entries = (ifd) => {
    const out = {};
    const n = u16(base + ifd);
    for (let i = 0; i < n; i++) {
      const e = base + ifd + 2 + i * 12;
      out[u16(e)] = { type: u16(e + 2), count: u32(e + 4), value: e + 8 };
    }
    return out;
  };
  const ascii = (t) => { const off = t.count > 4 ? base + u32(t.value) : t.value; return buf.toString('latin1', off, off + t.count - 1); };
  const rationals = (t) => { const off = base + u32(t.value); return Array.from({ length: t.count }, (_, i) => u32(off + i * 8) / (u32(off + i * 8 + 4) || 1)); };
  const ifd0 = entries(u32(base + 4));
  const out = {};
  if (ifd0[0x8769]) {
    const exif = entries(u32(ifd0[0x8769].value));
    const raw = exif[0x9003] ? ascii(exif[0x9003]) : '';
    const m = raw.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/);
    if (m) out.taken = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
  }
  if (ifd0[0x8825]) {
    const gps = entries(u32(ifd0[0x8825].value));
    const deg = (t) => { const [d, m, s] = rationals(t); return d + m / 60 + s / 3600; };
    if (gps[2] && gps[4]) {
      const ref = (tag) => buf.toString('latin1', gps[tag].value, gps[tag].value + 1);
      out.lat = deg(gps[2]) * (gps[1] && ref(1) === 'S' ? -1 : 1);
      out.lng = deg(gps[4]) * (gps[3] && ref(3) === 'W' ? -1 : 1);
    }
  }
  return out;
}

/** "02-day2-1330-x.jpg" → day 2 at 13:30; "03-1210-x.jpg" (a one-day pack) → day 1 */
function fromName(file, startsOn) {
  const m = file.match(/^\d+-(?:day(\d+)-)?(\d{2})(\d{2})-/);
  if (!m) return null;
  const day = new Date(`${startsOn}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + Number(m[1] ?? 1) - 1);
  return `${day.toISOString().slice(0, 10)}T${m[2]}:${m[3]}`;
}

/** Rounded to about 1 km, as the app keeps trip places */
const round = (n) => Math.round(n * 100) / 100;

const skip = (process.argv.find((a) => a.startsWith('--skip='))?.slice(7) ?? '').split(',').filter(Boolean);
const packs = JSON.parse(readFileSync(new URL('packs.json', ROOT), 'utf8')).filter((pack) => !skip.includes(pack.folder.slice(0, 2)));

// The official account: the one staff ตี้ use on live (Admin_Official); dev falls back to the sample account
const [author] = await sql`
  select id, legacy_id, display_name from app.members
  where status = 'active' and display_name in ('Admin_Official', 'Chillwaa')
  order by (display_name = 'Admin_Official') desc limit 1`;
if (!author) throw new Error('No Admin_Official (or Chillwaa) account');
console.log(`${live ? 'LIVE' : 'dev'} · author ${author.display_name} · ${apply ? 'APPLY' : 'dry run'}\n`);

for (const pack of packs) {
  const [existing] = await sql`select id from app.trips where author_id = ${author.id} and title = ${pack.title} and status <> 'removed'`;
  if (existing) {
    console.log(`skip  ${pack.title} (already there: ${existing.id})`);
    continue;
  }
  const folder = new URL(`${pack.folder}/`, ROOT);
  const files = readdirSync(folder).filter((f) => f.endsWith('.jpg')).sort();
  const tripId = randomUUID();
  const legs = pack.legs.map((leg) => ({ id: Math.random().toString(36).slice(2, 10).padEnd(8, '0'), ...leg }));
  const cityOn = (date) => legs.find((leg) => leg.from <= date && date <= leg.to)?.city ?? pack.city ?? '';

  const items = files.map((file) => {
    const bytes = readFileSync(new URL(file, folder));
    const exif = readExif(bytes);
    const taken = exif.taken ?? fromName(file, pack.startsOn);
    if (!taken) throw new Error(`${pack.folder}/${file}: no time`);
    return {
      id: randomUUID(),
      file,
      bytes,
      taken,
      caption: pack.captions[file] ?? '',
      city: pack.cities?.[file] ?? cityOn(taken.slice(0, 10)),
      ratio: pack.ratios?.[file] ?? 840 / 1260,
      ...(typeof exif.lat === 'number' ? { lat: round(exif.lat), lng: round(exif.lng) } : {}),
      key: `trips/${tat ? 'tat' : 'ideas'}/${pack.folder}/${file}`,
    };
  });
  const out = items.filter((i) => i.taken.slice(0, 10) < pack.startsOn || i.taken.slice(0, 10) > pack.endsOn);
  if (out.length) throw new Error(`${pack.folder}: photos outside the trip's days: ${out.map((i) => `${i.file} ${i.taken}`).join(', ')}`);
  const cover = items.find((i) => i.file === pack.cover);
  const intro = `${pack.introPrefix ?? IDEA} ${pack.intro}`.slice(0, 300);

  console.log(`make  ${pack.title}`);
  console.log(`      ${pack.startsOn} → ${pack.endsOn} · ${items.length} photos · ${legs.map((l) => l.city).join(' → ') || pack.city} · song ${pack.music ?? 'none'} · GPS ${items.filter((i) => i.lat).length}/${items.length}`);
  if (!apply) continue;

  for (const item of items) {
    const put = await r2.fetch(`https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}/${item.key.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'PUT',
      body: item.bytes,
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' },
    });
    if (!put.ok) throw new Error(`R2 upload ${item.key}: ${put.status}`);
  }
  const now = new Date().toISOString();
  await sql.begin(async (tx) => {
    await tx`
      insert into app.trips (id, author_id, title, intro, starts_on, ends_on, visibility, followers_until_back, tagged_ids, legs, music_id, status, published_at, created_at, updated_at)
      values (${tripId}, ${author.id}, ${pack.title}, ${intro}, ${pack.startsOn}, ${pack.endsOn}, 'public', false, '{}', ${tx.json(legs)}, ${pack.music ?? null}, 'published', ${now}, ${now}, ${now})`;
    for (const item of items) {
      await tx`
        insert into app.trip_items (id, trip_id, kind, media_url, ratio, caption, taken_local, city, country, country_code, lat, lng, created_at)
        values (${item.id}, ${tripId}, 'photo', ${`${publicBase}/${item.key}`}, ${item.ratio}, ${item.caption}, ${item.taken.replace('T', ' ')}::text::timestamp,
          ${item.city || null}, ${pack.country ?? 'ไทย'}, ${pack.countryCode ?? 'TH'}, ${item.lat ?? null}, ${item.lng ?? null}, ${now})`;
    }
    await tx`update app.trips set cover_item_id = ${cover?.id ?? null} where id = ${tripId}`;
  });
  console.log(`      done: /trips/${tripId}`);
}
await sql.end();
