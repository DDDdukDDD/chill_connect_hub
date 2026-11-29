import { sql, type Sql } from '../db/postgres/client';
import type { Member } from '../members/types';
import { addMomentToTrip, ownTrip, TripError } from './service';
import { MAX_TRIP_ITEMS } from './story';

/**
 * A member's own moments that a trip can take (walk 2026-11-29): a story made after the day out picks up what they
 * already shared on its days, shown in the editor as "โมเมนต์ของคุณในช่วงนี้" (components/trips/TripMomentPicker.tsx).
 */

interface MomentRow {
  slug: string;
  caption: string;
  image_ratio: number | null;
  video_url: string | null;
  images: string[];
  place: string | null;
  local: string;
}

const memberRow = (db: Sql, id: string) => db`(select id from app.members where legacy_id = ${id})`;

/** Moments carry no coordinates: places in Thailand name their province as the city */
export async function nameMomentCities(tripId: string): Promise<void> {
  const db = sql();
  await db`
    update app.trip_items ti set city = coalesce(p.province_code, e.province_code), country = 'ไทย', country_code = 'TH'
    from app.moments m left join app.places p on p.id = m.place_id left join app.events e on e.id = m.event_id
    where ti.trip_id = ${tripId} and ti.moment_id = m.id and ti.city is null and coalesce(p.province_code, e.province_code) is not null`;
}

/** One of the member's own moments that a trip can take */
export interface TripMomentChoice {
  id: string;
  cover: string;
  isClip: boolean;
  caption: string;
  place: string | null;
  /** "YYYY-MM-DDTHH:MM", Bangkok time it was posted */
  local: string;
}

/** The member's moments posted on the trip's days (Bangkok) and in no trip yet: what they already shared there */
async function momentsOnTripDays(member: Member, tripId: string): Promise<MomentRow[]> {
  const row = await ownTrip(member, tripId);
  const db = sql();
  return db<MomentRow[]>`
    select m.slug, m.caption, m.image_ratio, m.video_url,
      array(select i.url from app.moment_images i where i.moment_id = m.id order by i.position) as images,
      coalesce(p.title, e.title, nullif(m.target_title, ''), nullif(trim(m.location_text), '')) as place,
      to_char(m.created_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD"T"HH24:MI') as local
    from app.moments m
      left join app.places p on p.id = m.place_id
      left join app.events e on e.id = m.event_id
    where m.author_id = ${memberRow(db, member.id)} and m.status = 'published'
      and (m.created_at at time zone 'Asia/Bangkok')::date between ${row.starts as string}::date and ${row.ends as string}::date
      and not exists (select 1 from app.trip_items ti where ti.moment_id = m.id)
    order by m.created_at
    limit 60`;
}

/** What the editor offers under "โมเมนต์ของคุณในช่วงนี้" */
export async function tripMomentChoices(member: Member, tripId: string): Promise<TripMomentChoice[]> {
  const rows = await momentsOnTripDays(member, tripId);
  return rows
    .filter((m) => m.images.length || m.video_url)
    .map((m) => ({ id: m.slug, cover: m.images[0] ?? '', isClip: Boolean(m.video_url), caption: m.caption, place: m.place, local: m.local }));
}

/** Puts the picked moments into the trip: only the member's own, on the trip's days, not in a trip yet. Returns how many */
export async function addMomentsToTrip(member: Member, tripId: string, ids: unknown): Promise<number> {
  const wanted = new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string').slice(0, 60) : []);
  if (!wanted.size) throw new TripError('ยังไม่ได้เลือกโมเมนต์');
  const picked = (await momentsOnTripDays(member, tripId)).filter((m) => wanted.has(m.slug) && (m.images.length || m.video_url));
  const db = sql();
  const [{ count }] = await db<{ count: number }[]>`select count(*)::int as count from app.trip_items where trip_id = ${tripId}`;
  const adding = picked.reduce((sum, m) => sum + (m.video_url ? 1 : m.images.length), 0);
  if (count + adding > MAX_TRIP_ITEMS) throw new TripError(`ทริปหนึ่งมีได้ไม่เกิน ${MAX_TRIP_ITEMS} รูป`);
  for (const m of picked) {
    await addMomentToTrip(
      member,
      tripId,
      { id: m.slug, images: m.images, caption: m.caption, ...(m.image_ratio ? { imageRatio: m.image_ratio } : {}), ...(m.video_url ? { video: { url: m.video_url } } : {}) },
      { takenLocal: m.local },
    );
  }
  if (picked.length) await nameMomentCities(tripId);
  return picked.length;
}
