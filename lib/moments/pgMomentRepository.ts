import type { PendingQuery, Row as PgRow } from 'postgres';
import { sql, type Sql } from '../db/postgres/client';
import { iso, toDate, uuidV7 } from '../db/postgres/rows.mjs';
import { NOT_A_PLACE } from './feedRules';
import { POPULAR_WEIGHTS } from './forYou';
import type { Moment, MomentComment, MomentFeedQuery, MomentQuery, MomentReport, MomentRepository, MomentStatus } from './types';

/**
 * Moments in Postgres (docs/DATABASE_DESIGN.md §4.6). The app keeps its own ids: moments.slug is Moment.id,
 * moment_comments.slug is MomentComment.id, members are their legacy_id. One Moment is spread over the moment
 * tables; reads gather it in one query, writes only rewrite what changed.
 */

type Row = Record<string, unknown>;
type Fragment = PendingQuery<PgRow[]>;

const hydrate = (tx: Sql, where: Fragment) => tx`
  select m.*, a.legacy_id as author_legacy, a.display_name as author_display_name, a.avatar_url as author_avatar_url,
    array(select i.url from app.moment_images i where i.moment_id = m.id order by i.position) as images,
    array(select x.legacy_id from app.moment_likes l join app.members x on x.id = l.member_id where l.moment_id = m.id order by l.created_at) as liked_by,
    array(select x.legacy_id from app.moment_saves s join app.members x on x.id = s.member_id where s.moment_id = m.id order by s.created_at) as saved_by,
    array(select x.legacy_id from app.moment_tags g join app.members x on x.id = g.member_id where g.moment_id = m.id order by g.created_at) as tagged_ids,
    (select coalesce(json_agg(json_build_object('id', coalesce(c.slug, c.id::text), 'author_id', x.legacy_id, 'author_name', coalesce(x.display_name, c.author_name),
        'author_avatar', coalesce(x.avatar_url, c.author_avatar), 'body', c.body, 'hidden', c.hidden, 'created_at', c.created_at, 'parent_id', coalesce(p.slug, p.id::text), 'mentions', c.mentions,
        'liked_by', array(select y.legacy_id from app.moment_comment_likes k join app.members y on y.id = k.member_id where k.comment_id = c.id order by k.created_at)) order by c.created_at, c.id), '[]')
       from app.moment_comments c left join app.members x on x.id = c.author_id left join app.moment_comments p on p.id = c.parent_id where c.moment_id = m.id) as comments,
    (select coalesce(json_agg(json_build_object('member_id', x.legacy_id, 'reason', r.reason, 'created_at', r.created_at) order by r.created_at), '[]')
       from app.moment_reports r join app.members x on x.id = r.member_id where r.moment_id = m.id) as reports
  from app.moments m
  left join app.members a on a.id = m.author_id
  where ${where}`;

const orUndefined = <T>(value: T | null | undefined): T | undefined => value ?? undefined;

function rowToMoment(r: PgRow): Moment {
  return {
    id: r.slug,
    authorId: r.author_legacy ?? null,
    authorName: r.author_display_name ?? r.author_name ?? '',
    authorAvatar: orUndefined(r.author_avatar_url ?? r.author_avatar),
    authorBadge: orUndefined(r.author_badge),
    caption: r.caption,
    images: r.images,
    imageRatio: orUndefined(r.image_ratio),
    // Read only when migration 0040 has added the column
    ...(r.achievement ? { achievement: r.achievement } : {}),
    video: r.video_url
      ? {
          url: r.video_url,
          durationS: r.video_duration_s,
          ...(r.video_start_s > 0 ? { startS: r.video_start_s } : {}),
          ...(r.video_preview_url ? { previewUrl: r.video_preview_url } : {}),
          // Read only when migration 0067 has added the column
          ...(r.video_music_id ? { musicId: r.video_music_id } : {}),
        }
      : undefined,
    ...(r.comments_off ? { commentsOff: true } : {}),
    ...(r.likes_off ? { likesOff: true } : {}),
    ...(r.shares_off ? { sharesOff: true } : {}),
    location: r.location_text,
    ...(r.tagged_ids?.length ? { taggedIds: r.tagged_ids } : {}),
    category: orUndefined(r.category),
    targetType: r.target_type,
    targetId: orUndefined(r.target_ref),
    targetTitle: orUndefined(r.target_title),
    likedBy: r.liked_by,
    savedBy: r.saved_by,
    sharesCount: Number(r.share_count ?? 0),
    invitesCount: Number(r.invite_count ?? 0),
    sampleLikes: r.sample_likes,
    comments: (r.comments as Row[]).map((c) => ({
      id: c.id as string,
      authorId: (c.author_id as string | null) ?? null,
      authorName: (c.author_name as string | null) ?? '',
      authorAvatar: orUndefined(c.author_avatar as string | null),
      text: c.body as string,
      createdAt: iso(c.created_at) as string,
      ...(c.hidden ? { hidden: true } : {}),
      ...(c.parent_id ? { parentId: c.parent_id as string } : {}),
      likedBy: (c.liked_by as string[] | null) ?? [],
      ...(Array.isArray(c.mentions) && c.mentions.length ? { mentions: c.mentions as { id: string; name: string }[] } : {}),
    })),
    reports: (r.reports as Row[]).map((x) => ({ memberId: x.member_id as string, reason: x.reason as string, createdAt: iso(x.created_at) as string })),
    status: r.status,
    hiddenBy: orUndefined(r.hidden_by),
    moderationNote: orUndefined(r.moderation_note),
    evidenceRejected: r.evidence_rejected_at ? { at: iso(r.evidence_rejected_at) as string, note: r.evidence_note ?? '' } : undefined,
    evidence: r.evidence_status
      ? { status: r.evidence_status, at: iso(r.evidence_at) as string, distanceM: orUndefined(r.evidence_distance_m), reason: orUndefined(r.evidence_reason) }
      : undefined,
    isSample: r.is_sample,
    createdAt: iso(r.created_at) as string,
    updatedAt: iso(r.edited_at),
  };
}

const memberIdsOf = async (tx: Sql, legacyIds: string[]) => {
  if (legacyIds.length === 0) return new Map<string, string>();
  const rows = await tx`select id, legacy_id from app.members where legacy_id in ${tx(legacyIds)}`;
  return new Map(rows.map((r) => [r.legacy_id as string, r.id as string]));
};

/** The foreign key of the moment's target; a target that does not resolve stays only as target_type + target_ref */
async function targetColumns(tx: Sql, moment: Moment) {
  const columns = { place_id: null as string | null, event_id: null as string | null, quest_id: null as string | null };
  if (!moment.targetId) return columns;
  if (moment.targetType === 'spot') columns.place_id = (await tx`select id from app.places where slug = ${moment.targetId}`)[0]?.id ?? null;
  else if (moment.targetType === 'community' || moment.targetType === 'fair') columns.event_id = (await tx`select id from app.events where slug = ${moment.targetId}`)[0]?.id ?? null;
  else if (moment.targetType === 'challenge') columns.quest_id = (await tx`select id from app.quests where slug = ${moment.targetId}`)[0]?.id ?? null;
  return columns;
}

/** The columns of app.moments that come straight from the Moment */
const momentColumns = (m: Moment) => ({
  author_badge: m.authorBadge ?? null,
  caption: m.caption,
  location_text: m.location,
  category: m.category ?? null,
  target_type: m.targetType,
  target_ref: m.targetId ?? null,
  target_title: m.targetTitle ?? null,
  status: m.status,
  hidden_by: m.hiddenBy ?? null,
  moderation_note: m.moderationNote ?? null,
  evidence_status: m.evidence?.status ?? null,
  evidence_at: toDate(m.evidence?.at),
  evidence_distance_m: m.evidence?.distanceM === undefined ? null : Math.round(m.evidence.distanceM),
  evidence_reason: m.evidence?.reason ?? null,
  evidence_rejected_at: toDate(m.evidenceRejected?.at),
  evidence_note: m.evidenceRejected?.note ?? null,
  image_ratio: m.imageRatio ?? null,
  video_url: m.video?.url ?? null,
  video_duration_s: m.video?.durationS ?? null,
  video_start_s: m.video?.startS ?? 0,
  // Written only when there is one, so posts keep saving on a database that has not run migration 0028 yet
  ...(m.video?.previewUrl ? { video_preview_url: m.video.previewUrl } : {}),
  // The same for the song under a clip (migration 0067): posts without one save on any database
  ...(m.video?.musicId ? { video_music_id: m.video.musicId } : {}),
  comments_off: Boolean(m.commentsOff),
  likes_off: Boolean(m.likesOff),
  shares_off: Boolean(m.sharesOff),
  like_count: m.likedBy.length,
  comment_count: m.comments.length,
  save_count: m.savedBy.length,
  sample_likes: m.sampleLikes,
  edited_at: toDate(m.updatedAt),
});

async function insertImages(tx: Sql, momentId: string, images: string[]) {
  if (images.length) await tx`insert into app.moment_images ${tx(images.map((url, position) => ({ moment_id: momentId, position, url })))}`;
}

async function insertComments(tx: Sql, momentId: string, comments: MomentComment[]) {
  if (comments.length === 0) return;
  const members = await memberIdsOf(tx, comments.flatMap((c) => (c.authorId ? [c.authorId] : [])));
  const parentRefs = [...new Set(comments.flatMap((c) => (c.parentId ? [c.parentId] : [])))];
  const parents = parentRefs.length
    ? new Map((await tx`select id, coalesce(slug, id::text) as ref from app.moment_comments where moment_id = ${momentId} and coalesce(slug, id::text) in ${tx(parentRefs)}`).map((r) => [r.ref as string, r.id as string]))
    : new Map<string, string>();
  const rows = comments.map((c) => {
    const authorId = c.authorId ? members.get(c.authorId) ?? null : null;
    return {
      id: uuidV7(c.createdAt), slug: c.id, moment_id: momentId, author_id: authorId, author_name: authorId ? null : c.authorName, author_avatar: authorId ? null : c.authorAvatar ?? null,
      body: c.text, hidden: Boolean(c.hidden), created_at: toDate(c.createdAt) as Date, parent_id: c.parentId ? parents.get(c.parentId) ?? null : null,
      mentions: c.mentions?.length ? tx.json(c.mentions) : null,
    };
  });
  await tx`insert into app.moment_comments ${tx(rows)}`;
}

/** Brings a likes or saves table in line with the moment's list */
async function syncPeople(tx: Sql, table: 'moment_likes' | 'moment_saves' | 'moment_tags', momentId: string, before: string[], after: string[]) {
  const added = after.filter((id) => !before.includes(id));
  const removed = before.filter((id) => !after.includes(id));
  const members = await memberIdsOf(tx, [...added, ...removed]);
  const addedRows = added.flatMap((id) => (members.has(id) ? [{ moment_id: momentId, member_id: members.get(id) as string }] : []));
  const removedIds = removed.flatMap((id) => (members.has(id) ? [members.get(id) as string] : []));
  if (addedRows.length) await tx`insert into ${tx(`app.${table}`)} ${tx(addedRows)} on conflict do nothing`;
  if (removedIds.length) await tx`delete from ${tx(`app.${table}`)} where moment_id = ${momentId} and member_id in ${tx(removedIds)}`;
}

async function syncComments(tx: Sql, momentId: string, before: MomentComment[], after: MomentComment[]) {
  const afterIds = new Set(after.map((c) => c.id));
  const beforeById = new Map(before.map((c) => [c.id, c]));
  const removed = before.filter((c) => !afterIds.has(c.id)).map((c) => c.id);
  if (removed.length) await tx`delete from app.moment_comments where moment_id = ${momentId} and coalesce(slug, id::text) in ${tx(removed)}`;
  for (const comment of after) {
    const old = beforeById.get(comment.id);
    if (old && (old.text !== comment.text || Boolean(old.hidden) !== Boolean(comment.hidden))) {
      await tx`update app.moment_comments set body = ${comment.text}, hidden = ${Boolean(comment.hidden)} where moment_id = ${momentId} and coalesce(slug, id::text) = ${comment.id}`;
    }
  }
  await insertComments(tx, momentId, after.filter((c) => !beforeById.has(c.id)));
  for (const comment of after) {
    const had = beforeById.get(comment.id)?.likedBy ?? [];
    const has = comment.likedBy ?? [];
    const added = has.filter((id) => !had.includes(id));
    const taken = had.filter((id) => !has.includes(id));
    if (added.length === 0 && taken.length === 0) continue;
    const members = await memberIdsOf(tx, [...added, ...taken]);
    const [row] = await tx`select id from app.moment_comments where moment_id = ${momentId} and coalesce(slug, id::text) = ${comment.id}`;
    const addedRows = added.flatMap((id) => (members.has(id) ? [{ comment_id: row.id as string, member_id: members.get(id) as string }] : []));
    const takenIds = taken.flatMap((id) => (members.has(id) ? [members.get(id) as string] : []));
    if (addedRows.length) await tx`insert into app.moment_comment_likes ${tx(addedRows)} on conflict do nothing`;
    if (takenIds.length) await tx`delete from app.moment_comment_likes where comment_id = ${row.id} and member_id in ${tx(takenIds)}`;
  }
}

async function syncReports(tx: Sql, momentId: string, before: MomentReport[], after: MomentReport[]) {
  const afterIds = new Set(after.map((r) => r.memberId));
  const beforeIds = new Set(before.map((r) => r.memberId));
  const added = after.filter((r) => !beforeIds.has(r.memberId));
  const removed = before.filter((r) => !afterIds.has(r.memberId)).map((r) => r.memberId);
  const members = await memberIdsOf(tx, [...added.map((r) => r.memberId), ...removed]);
  const rows = added.flatMap((r) => (members.has(r.memberId) ? [{ moment_id: momentId, member_id: members.get(r.memberId) as string, reason: r.reason, created_at: toDate(r.createdAt) as Date }] : []));
  const removedIds = removed.flatMap((id) => (members.has(id) ? [members.get(id) as string] : []));
  if (rows.length) await tx`insert into app.moment_reports ${tx(rows)} on conflict do nothing`;
  if (removedIds.length) await tx`delete from app.moment_reports where moment_id = ${momentId} and member_id in ${tx(removedIds)}`;
}

/** Counters follow the likes, saves and comments after rows were removed across many moments */
async function recountMoments(tx: Sql, ids: string[]) {
  if (ids.length === 0) return;
  await tx`update app.moments m set
      like_count = (select count(*) from app.moment_likes l where l.moment_id = m.id),
      save_count = (select count(*) from app.moment_saves s where s.moment_id = m.id),
      comment_count = (select count(*) from app.moment_comments c where c.moment_id = m.id)
    where m.id in ${tx(ids)}`;
}

const contains = (value: string) => `%${value.replace(/[\\%_]/g, '\\$&')}%`;

/** What cannot be part of a tag ends it, as HASHTAG in hashtags.ts: Thai is named because [:alnum:] depends on the database's locale */
const TAG_END = `($|[^[:alnum:]_฀-๿])`;
const hashtagPattern = (tag: string) => `#${tag.replace(/^#/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${TAG_END}`;
/** Each hashtag in a caption, as HASHTAG finds them; regexp_matches gives back the part after the # */
const TAG_CAPTURE = '#([[:alnum:]_฀-๿]+)';

const placeRule = (tx: Sql) => tx`(m.target_type = 'spot' or (m.target_type = 'general' and btrim(m.location_text) <> '' and m.location_text <> all(${tx.array(NOT_A_PLACE)}::text[])))`;

/** A published post anyone may see: staff have not hidden it and its author is not banned (isPubliclyVisible) */
const publicRule = (tx: Sql) => tx`m.status = 'published' and (m.author_id is null or a.status <> 'banned')`;

function feedFilters(tx: Sql, query: MomentFeedQuery): Fragment {
  const q = query.q?.trim();
  const location = query.location?.trim();
  const blocked = query.blockedIds ?? [];
  return tx`${publicRule(tx)}
    ${blocked.length ? tx`and (a.legacy_id is null or a.legacy_id <> all(${tx.array(blocked)}::text[]))` : tx``}
    ${query.authorIds ? tx`and a.legacy_id = any(${tx.array(query.authorIds)}::text[])` : tx``}
    ${query.authorId ? tx`and a.legacy_id = ${query.authorId}` : tx``}
    ${query.savedBy ? tx`and exists (select 1 from app.moment_saves s join app.members x on x.id = s.member_id where s.moment_id = m.id and x.legacy_id = ${query.savedBy})` : tx``}
    ${query.targetType ? tx`and m.target_type = ${query.targetType}` : tx``}
    ${query.targetId ? tx`and m.target_ref = ${query.targetId}` : tx``}
    ${query.category ? tx`and m.category = ${query.category}` : tx``}
    ${query.placesOnly ? tx`and ${placeRule(tx)}` : tx``}
    ${query.tag ? tx`and m.caption ~* ${hashtagPattern(query.tag)}` : tx``}
    ${query.clipsOnly ? tx`and m.video_url is not null` : tx``}
    ${query.musicId ? tx`and m.video_music_id = ${query.musicId}` : tx``}
    ${location ? tx`and (m.location_text ilike ${contains(location)} or m.target_title ilike ${contains(location)})` : tx``}
    ${q ? tx`and (m.caption ilike ${contains(q)} or coalesce(a.display_name, m.author_name) ilike ${contains(q)} or m.location_text ilike ${contains(q)} or m.target_title ilike ${contains(q)})` : tx``}` as unknown as Fragment;
}

/**
 * The moments of one feed page, without the lists a feed never shows whole: who liked or saved each post and its
 * reports become counts and the viewer's own answer, and of the comments only the newest comes.
 */
const hydrateFeed = (tx: Sql, ids: string[], query: MomentFeedQuery) => {
  const me = query.viewerId;
  const blocked = query.blockedIds ?? [];
  const mine = (table: string) => (me ? tx`exists (select 1 from ${tx(`app.${table}`)} t where t.moment_id = m.id and t.member_id = (select id from app.members where legacy_id = ${me}))` : tx`false`);
  const noBlock = (who: 'x' | 'px') => (blocked.length ? tx`and ${tx(who)}.legacy_id <> all(${tx.array(blocked)}::text[])` : tx``);
  // A reply goes with its comment: one staff hid, or one by someone banned or blocked, takes its replies along
  const commentJoins = tx`left join app.members x on x.id = c.author_id left join app.moment_comments pc on pc.id = c.parent_id left join app.members px on px.id = pc.author_id`;
  const shownComment = tx`not c.hidden and (c.author_id is null or (x.status <> 'banned' ${noBlock('x')}))
    and (c.parent_id is null or (not pc.hidden and (pc.author_id is null or (px.status <> 'banned' ${noBlock('px')}))))`;
  return tx`
    select m.*, a.legacy_id as author_legacy, a.display_name as author_display_name, a.avatar_url as author_avatar_url,
      array(select i.url from app.moment_images i where i.moment_id = m.id order by i.position) as images,
      '{}'::text[] as liked_by, '{}'::text[] as saved_by,
      array(select x.legacy_id from app.moment_tags g join app.members x on x.id = g.member_id where g.moment_id = m.id order by g.created_at) as tagged_ids,
      (select coalesce(json_agg(newest), '[]') from (
        select coalesce(c.slug, c.id::text) as id, x.legacy_id as author_id, coalesce(x.display_name, c.author_name) as author_name, coalesce(x.avatar_url, c.author_avatar) as author_avatar,
          c.body, c.hidden, c.created_at, null::text as parent_id, c.mentions,
          array(select y.legacy_id from app.moment_comment_likes k join app.members y on y.id = k.member_id where k.comment_id = c.id) as liked_by
        from app.moment_comments c ${commentJoins}
        where c.moment_id = m.id and c.parent_id is null and ${shownComment} order by c.created_at desc, c.id desc limit 1) newest) as comments,
      '[]'::json as reports,
      (select count(*) from app.moment_comments c ${commentJoins} where c.moment_id = m.id and ${shownComment}) as shown_comments,
      ${mine('moment_likes')} as viewer_liked, ${mine('moment_saves')} as viewer_saved, ${mine('moment_reports')} as viewer_reported,
      ${me ? tx`(select json_build_object('id', x.legacy_id, 'name', coalesce(x.display_name, '')) from app.moment_likes l join app.members x on x.id = l.member_id
          join app.follows f on f.followee_id = l.member_id and f.follower_id = (select id from app.members where legacy_id = ${me})
          where l.moment_id = m.id and x.status <> 'banned' ${noBlock('x')} order by l.created_at desc limit 1)` : tx`null`} as friend_like
    from app.moments m
    left join app.members a on a.id = m.author_id
    where m.id in ${tx(ids)}`;
};

/** Feed posts for these moment ids (uuids), in the same order */
async function feedMoments(db: Sql, ids: string[], query: Pick<MomentFeedQuery, 'viewerId' | 'blockedIds'>): Promise<Moment[]> {
  if (ids.length === 0) return [];
  const rows = await hydrateFeed(db, ids, query as MomentFeedQuery);
  const byId = new Map(rows.map((r) => [r.id as string, r]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    return [{
      ...rowToMoment(row),
      feedFacts: { likes: row.like_count, comments: Number(row.shown_comments), liked: row.viewer_liked, saved: row.viewer_saved, reported: row.viewer_reported, ...(row.friend_like ? { friendLike: row.friend_like } : {}) },
    }];
  });
}

// The database's own text for the time keeps its microseconds, which a JavaScript date would lose
const CURSOR = /^(\d{4}-\d{2}-\d{2} [\d:.]+[+-]\d{2}(?::\d{2})?)\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

function filters(tx: Sql, query: MomentQuery): Fragment {
  const q = query.q?.trim();
  const location = query.location?.trim();
  return tx`m.status in ${tx(query.statuses)}
    ${query.authorId ? tx`and a.legacy_id = ${query.authorId}` : tx``}
    ${query.savedBy ? tx`and exists (select 1 from app.moment_saves s join app.members x on x.id = s.member_id where s.moment_id = m.id and x.legacy_id = ${query.savedBy})` : tx``}
    ${query.likedBy ? tx`and exists (select 1 from app.moment_likes l join app.members x on x.id = l.member_id where l.moment_id = m.id and x.legacy_id = ${query.likedBy})` : tx``}
    ${query.targetType ? tx`and m.target_type = ${query.targetType}` : tx``}
    ${query.targetId ? tx`and m.target_ref = ${query.targetId}` : tx``}
    ${location ? tx`and (m.location_text ilike ${contains(location)} or m.target_title ilike ${contains(location)})` : tx``}
    ${query.reportedOnly ? tx`and exists (select 1 from app.moment_reports r where r.moment_id = m.id)` : tx``}
    ${q ? tx`and (m.caption ilike ${contains(q)} or coalesce(a.display_name, m.author_name) ilike ${contains(q)} or m.location_text ilike ${contains(q)})` : tx``}` as unknown as Fragment;
}

/** A new moment with all its rows, in one transaction */
async function insertMoment(moment: Moment) {
  await sql().begin(async (tx) => {
    const id = uuidV7(moment.createdAt);
    const authorId = moment.authorId ? (await memberIdsOf(tx, [moment.authorId])).get(moment.authorId) ?? null : null;
    const row = {
      id, slug: moment.id, author_id: authorId, author_name: authorId ? null : moment.authorName, author_avatar: authorId ? null : moment.authorAvatar ?? null,
      is_sample: moment.isSample, created_at: toDate(moment.createdAt) as Date, ...momentColumns(moment), ...(await targetColumns(tx, moment)),
    };
    await tx`insert into app.moments ${tx(row)}`;
    await insertImages(tx, id, moment.images);
    await syncPeople(tx, 'moment_likes', id, [], moment.likedBy);
    await syncPeople(tx, 'moment_saves', id, [], moment.savedBy);
    await syncPeople(tx, 'moment_tags', id, [], moment.taggedIds ?? []);
    await insertComments(tx, id, moment.comments);
    await syncReports(tx, id, [], moment.reports);
  });
}

export const pgMomentRepository: MomentRepository = {
  async feed(query) {
    const db = sql();
    const usesCursor = query.sort === 'newest' && Boolean(query.cursor);
    const cursor = usesCursor ? CURSOR.exec(query.cursor as string) : null;
    if (usesCursor && !cursor) return { items: [], hasNext: false };
    const P = POPULAR_WEIGHTS;
    const hot = db`((m.like_count + m.sample_likes) * ${P.like} + m.comment_count * ${P.comment} + m.save_count * ${P.save})::float8
      / power(extract(epoch from (now() - m.created_at)) / 3600 + ${P.offsetH}, ${P.gravity})`;
    const order = query.sort === 'popular' ? db`${hot} desc, m.created_at desc, m.id desc` : db`m.created_at desc, m.id desc`;
    // One more than the page: whether it exists says if there is a next page
    const found = await db`
      select m.id, m.created_at::text as at ${usesCursor ? db`` : db`, count(*) over () as total`}
      from app.moments m left join app.members a on a.id = m.author_id
      where ${feedFilters(db, query)} ${cursor ? db`and (m.created_at, m.id) < (${cursor[1]}::timestamptz, ${cursor[2]}::uuid)` : db``}
      order by ${order} limit ${query.limit + 1} ${usesCursor ? db`` : db`offset ${(query.page - 1) * query.limit}`}`;
    const onPage = found.slice(0, query.limit);
    const totalCount = usesCursor ? undefined : Number(found[0]?.total ?? 0);
    if (onPage.length === 0) return { items: [], totalCount, hasNext: false };
    const items = await feedMoments(db, onPage.map((r) => r.id as string), query);
    const last = onPage[onPage.length - 1];
    const hasNext = found.length > query.limit;
    return { items, totalCount, hasNext, ...(hasNext && query.sort === 'newest' ? { nextCursor: `${last.at}|${last.id}` } : {}) };
  },
  async forYouPool(query) {
    const db = sql();
    const read = (withSeen: boolean) => db`
      select m.slug, a.legacy_id as author_legacy, m.created_at, m.created_at::text as at, m.id,
        m.like_count + m.sample_likes as likes, m.save_count, m.comment_count, m.video_url is not null as is_clip, m.category,
        array_remove(array[e.category, p.category] || coalesce(p.vibe_tags, '{}'), null) as target_categories,
        coalesce(e.province_code, p.province_code) as target_province,
        ${placeRule(db)} as is_place,
        coalesce((e.event_type = 'community' and e.approval_status = 'approved' and e.registration_open and e.starts_at > ${query.asOf}
            and coalesce(e.details->>'status', 'recruiting') not in ('full', 'cancelled', 'ended')
            and (e.max_participants is null or e.participants_count < e.max_participants))
          or (e.event_type = 'public_venue' and e.approval_status = 'approved' and e.ends_at > ${query.asOf})
          or (q.status = 'active' and (q.ends_at is null or q.ends_at > ${query.asOf})), false) as joinable,
        ${withSeen && query.viewerId
          ? db`exists (select 1 from app.moment_seen s where s.moment_id = m.id and s.seen_at <= ${query.asOf} and s.seen_at > ${query.asOf}::timestamptz - interval '30 days'
              and s.member_id = (select id from app.members where legacy_id = ${query.viewerId}))`
          : db`false`} as seen
      from app.moments m
      left join app.members a on a.id = m.author_id
      left join app.events e on e.id = m.event_id
      left join app.places p on p.id = m.place_id
      left join app.quests q on q.id = m.quest_id
      where ${feedFilters(db, { blockedIds: query.blockedIds, sort: 'newest', page: 1, limit: query.limit })} and m.created_at <= ${query.asOf}
      order by m.created_at desc, m.id desc limit ${query.limit}`;
    // Before migration 0039 the seen table is missing: the feed still works, it just cannot tell what was seen
    const rows = await read(true).catch((error) => (error?.code === '42P01' ? read(false) : Promise.reject(error)));
    return rows.map((r) => ({
      id: r.slug,
      authorId: r.author_legacy ?? null,
      createdAt: iso(r.created_at) as string,
      likes: Number(r.likes),
      saves: Number(r.save_count),
      comments: Number(r.comment_count),
      isClip: r.is_clip,
      category: orUndefined(r.category),
      targetCategories: r.target_categories ?? [],
      targetProvince: orUndefined(r.target_province),
      joinable: r.joinable,
      isPlace: r.is_place,
      seen: r.seen,
      cursorAt: `${r.at}|${r.id}`,
    }));
  },
  async placePosts(limit) {
    const db = sql();
    const rows = await db`
      select m.slug, a.legacy_id as author_legacy, coalesce(a.display_name, m.author_name) as author_name, coalesce(a.avatar_url, m.author_avatar, '') as author_avatar,
        m.created_at, i.url as image, p.slug as spot, m.shares_off,
        case when e.id is not null then coalesce(nullif(btrim(e.location_name), ''), m.location_text) else coalesce(nullif(btrim(m.location_text), ''), case when m.target_type = 'spot' then m.target_title end) end as place_text
      from app.moments m
      left join app.members a on a.id = m.author_id
      left join app.events e on e.id = m.event_id
      left join app.places p on p.id = coalesce(m.place_id, e.place_id)
      join lateral (select url from app.moment_images where moment_id = m.id order by position limit 1) i on true
      where ${publicRule(db)} and coalesce(e.location_type, 'physical') <> 'online'
        and (p.id is not null or btrim(coalesce(e.location_name, '')) <> '' or btrim(coalesce(m.location_text, '')) <> '')
      order by m.created_at desc, m.id desc limit ${limit}`;
    return rows.map((r) => ({
      id: r.slug,
      authorId: r.author_legacy ?? null,
      authorName: r.author_name ?? '',
      authorAvatar: r.author_avatar ?? '',
      createdAt: iso(r.created_at) as string,
      image: r.image,
      spotId: orUndefined(r.spot),
      placeText: r.place_text ?? '',
      sharesOff: Boolean(r.shares_off),
    }));
  },
  async targetFacts(targets) {
    const db = sql();
    const refs = (types: string[]) => [...new Set(targets.filter((t) => types.includes(t.type)).map((t) => t.ref))];
    const events = refs(['community', 'fair']);
    const quests = refs(['challenge']);
    const places = refs(['spot']);
    const [eventRows, questRows, placeRows] = await Promise.all([
      events.length
        ? db`select slug, event_type, starts_at, ends_at, max_participants, participants_count from app.events
            where slug in ${db(events)} and approval_status = 'approved' and (
              (event_type = 'community' and registration_open and starts_at > now()
                and coalesce(details->>'status', 'recruiting') not in ('full', 'cancelled', 'ended')
                and (max_participants is null or participants_count < max_participants))
              or (event_type = 'public_venue' and ends_at > now()))`
        : [],
      quests.length ? db`select slug, reward_points from app.quests where slug in ${db(quests)} and status = 'active' and (ends_at is null or ends_at > now())` : [],
      places.length ? db`select slug, open_hours from app.places where slug in ${db(places)} and publication_status = 'published' and coalesce(open_hours, '') <> ''` : [],
    ]);
    return [
      ...eventRows.map((r) =>
        r.event_type === 'community'
          ? { type: 'community' as const, ref: r.slug, startsAt: iso(r.starts_at) as string, seatsLeft: r.max_participants === null ? null : r.max_participants - r.participants_count }
          : { type: 'fair' as const, ref: r.slug, startsAt: iso(r.starts_at) as string, endsAt: iso(r.ends_at) as string }
      ),
      ...questRows.map((r) => ({ type: 'challenge' as const, ref: r.slug, xp: Number(r.reward_points) })),
      ...placeRows.map((r) => ({ type: 'spot' as const, ref: r.slug, openHours: r.open_hours as string })),
    ];
  },
  async readerAffinity(viewerId) {
    const db = sql();
    const rows = await db`
      with me as (select id from app.members where legacy_id = ${viewerId})
      select a.legacy_id, count(*)::int as n from (
        select m.author_id from app.moment_likes l join app.moments m on m.id = l.moment_id
          where l.member_id = (select id from me) and l.created_at > now() - interval '90 days'
        union all
        select m.author_id from app.moment_comments c join app.moments m on m.id = c.moment_id
          where c.author_id = (select id from me) and c.created_at > now() - interval '90 days'
      ) t join app.members a on a.id = t.author_id
      group by a.legacy_id`;
    return new Map(rows.map((r) => [r.legacy_id as string, r.n as number]));
  },
  async feedByIds(slugs, query) {
    if (slugs.length === 0) return [];
    const db = sql();
    const found = await db`
      select m.id, m.slug from app.moments m left join app.members a on a.id = m.author_id
      where ${feedFilters(db, { blockedIds: query.blockedIds, sort: 'newest', page: 1, limit: slugs.length })} and m.slug in ${db(slugs)}`;
    const idOf = new Map(found.map((r) => [r.slug as string, r.id as string]));
    return feedMoments(db, slugs.flatMap((slug) => (idOf.has(slug) ? [idOf.get(slug) as string] : [])), query);
  },
  async setAchievement(id, achievement) {
    const db = sql();
    await db`update app.moments set achievement = ${db.json(achievement as never)} where slug = ${id}`;
  },
  async recentAchievements(since, limit, authorIds) {
    const db = sql();
    const rows = await db`
      select m.slug, a.legacy_id as author, m.achievement, m.created_at
      from app.moments m join app.members a on a.id = m.author_id
      where ${publicRule(db)} and m.achievement is not null and m.created_at >= ${since}
        ${authorIds ? db`and a.legacy_id = any(${db.array(authorIds)}::text[])` : db``}
      order by m.created_at desc limit ${limit}`;
    return rows.map((r) => ({ momentId: String(r.slug), authorId: String(r.author), achievement: r.achievement, createdAt: new Date(r.created_at).toISOString() }));
  },
  async lastLikedBefore(memberId, before) {
    const db = sql();
    const rows = await db`
      select m.slug from app.moment_likes l
      join app.members x on x.id = l.member_id
      join app.moments m on m.id = l.moment_id
      left join app.members a on a.id = m.author_id
      where x.legacy_id = ${memberId} and l.created_at <= ${before} and ${publicRule(db)}
      order by l.created_at desc limit 1`;
    return rows[0] ? String(rows[0].slug) : null;
  },
  async markSeen(viewerId, slugs) {
    if (slugs.length === 0) return;
    const db = sql();
    try {
      // The member's first sighting of a post today (Bangkok) also adds one to its daily viewers (migration 0053); the
      // author's own sightings never count. One statement: every part reads the rows as they were before the upsert.
      await db`
        with targets as (
          select x.id as member_id, m.id as moment_id, m.author_id
          from app.members x join app.moments m on m.slug in ${db(slugs)} where x.legacy_id = ${viewerId}
        ), counted as (
          select t.moment_id from targets t left join app.moment_seen s on s.member_id = t.member_id and s.moment_id = t.moment_id
          where t.author_id is distinct from t.member_id
            and (s.seen_at is null or s.seen_at < date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok')
        ), up as (
          insert into app.moment_seen (member_id, moment_id, seen_at)
          select member_id, moment_id, now() from targets
          on conflict (member_id, moment_id) do update set seen_at = excluded.seen_at
        )
        insert into app.moment_daily_views (moment_id, day, viewers)
        select moment_id, (now() at time zone 'Asia/Bangkok')::date, 1 from counted
        on conflict (moment_id, day) do update set viewers = app.moment_daily_views.viewers + 1`;
    } catch (error) {
      // 42P01: migration 0053 not run yet; keep noting the sighting the old way
      if ((error as { code?: string }).code !== '42P01') throw error;
      await db`
        insert into app.moment_seen (member_id, moment_id, seen_at)
        select x.id, m.id, now() from app.members x join app.moments m on m.slug in ${db(slugs)}
        where x.legacy_id = ${viewerId}
        on conflict (member_id, moment_id) do update set seen_at = excluded.seen_at`;
    }
    // Rows are kept 30 days; about one batch in fifty clears the older ones (the seen_at index makes it quick)
    if (Math.random() < 0.02) await db`delete from app.moment_seen where seen_at < now() - interval '30 days'`;
  },
  async viewsOf(slug) {
    const db = sql();
    try {
      const [row] = await db`
        select coalesce(sum(v.viewers), 0)::int as total,
          coalesce(sum(v.viewers) filter (where v.day > (now() at time zone 'Asia/Bangkok')::date - 7), 0)::int as week
        from app.moment_daily_views v join app.moments m on m.id = v.moment_id where m.slug = ${slug}`;
      return { total: row.total, week: row.week };
    } catch {
      return { total: 0, week: 0 };
    }
  },
  async hashtagUses() {
    const db = sql();
    // One row per post and tag, so a tag repeated in one caption counts once; only captions with a # are read
    const rows = await db`
      with uses as (
        select distinct m.id, lower(t[1]) as tag, m.created_at, coalesce(m.author_id::text, m.author_name) as author
        from app.moments m left join app.members a on a.id = m.author_id
        cross join lateral regexp_matches(m.caption, ${TAG_CAPTURE}, 'g') as t
        where ${publicRule(db)} and m.caption like '%#%'
      )
      select tag, count(*) as total, count(distinct author) as authors,
        count(*) filter (where created_at >= now() - interval '7 days') as week,
        count(*) filter (where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days') as week_before,
        count(distinct author) filter (where created_at >= now() - interval '7 days') as week_authors
      from uses group by tag order by total desc, tag limit 500`;
    return rows.map((r) => ({ tag: String(r.tag), total: Number(r.total), authors: Number(r.authors), week: Number(r.week), weekBefore: Number(r.week_before), weekAuthors: Number(r.week_authors) }));
  },
  async musicUses() {
    const db = sql();
    try {
      const rows = await db`
        select m.video_music_id as id, count(*)::int as clips
        from app.moments m left join app.members a on a.id = m.author_id
        where ${publicRule(db)} and m.video_music_id is not null group by 1`;
      return Object.fromEntries(rows.map((r) => [String(r.id), Number(r.clips)]));
    } catch (error) {
      // 42703: migration 0067 not run yet, so no clip has a song on record
      if ((error as { code?: string }).code !== '42703') throw error;
      return {};
    }
  },
  async relatedHashtags(tag, limit) {
    const db = sql();
    const own = tag.trim().replace(/^#/, '').toLowerCase();
    const rows = await db`
      select lower(t[1]) as tag, count(distinct m.id) as posts
      from app.moments m left join app.members a on a.id = m.author_id
      cross join lateral regexp_matches(m.caption, ${TAG_CAPTURE}, 'g') as t
      where ${publicRule(db)} and m.caption ~* ${hashtagPattern(own)} and lower(t[1]) <> ${own}
      group by 1 order by posts desc, 1 limit ${limit}`;
    return rows.map((r) => ({ tag: String(r.tag), posts: Number(r.posts) }));
  },
  async typeCounts() {
    const db = sql();
    const [row] = await db`
      select count(*) as all, count(*) filter (where ${placeRule(db)}) as spot, count(*) filter (where m.target_type = 'community') as community,
        count(*) filter (where m.target_type = 'fair') as fair, count(*) filter (where m.target_type = 'challenge') as challenge
      from app.moments m left join app.members a on a.id = m.author_id where ${publicRule(db)}`;
    return { all: Number(row.all), spot: Number(row.spot), community: Number(row.community), fair: Number(row.fair), challenge: Number(row.challenge) };
  },
  async findById(id) {
    const db = sql();
    const [row] = await hydrate(db, db`m.slug = ${id}` as unknown as Fragment);
    return row ? rowToMoment(row) : null;
  },
  async addShare(id, memberId) {
    const db = sql();
    try {
      await db`
        with added as (
          insert into app.moment_shares (moment_id, member_id)
          select m.id, x.id from app.moments m join app.members x on x.legacy_id = ${memberId} where m.slug = ${id}
          on conflict do nothing returning moment_id)
        update app.moments set share_count = share_count + 1 where id in (select moment_id from added)`;
    } catch (error) {
      // 42P01: migration 0050 not run yet; the share itself still goes through
      if ((error as { code?: string }).code !== '42P01') throw error;
    }
  },
  async addInvite(id, memberId) {
    const db = sql();
    try {
      await db`
        with added as (
          insert into app.moment_invites (moment_id, member_id)
          select m.id, x.id from app.moments m join app.members x on x.legacy_id = ${memberId} where m.slug = ${id}
          on conflict do nothing returning moment_id)
        update app.moments set invite_count = invite_count + 1 where id in (select moment_id from added)`;
    } catch (error) {
      // 42P01: migration 0056 not run yet; the invitation itself still goes through
      if ((error as { code?: string }).code !== '42P01') throw error;
    }
  },
  async create(moment) {
    try {
      await insertMoment(moment);
    } catch (error) {
      // 42703: migration 0067 not run yet; the clip already has the song mixed in, so it posts without naming it
      if ((error as { code?: string }).code !== '42703' || !moment.video?.musicId) throw error;
      const video = { ...moment.video };
      delete video.musicId;
      await insertMoment({ ...moment, video });
      return { ...moment, video };
    }
    return moment;
  },
  async mutate(id, change) {
    return sql().begin(async (tx) => {
      // The row lock is what makes the change atomic across servers
      const [locked] = await tx`select id from app.moments where slug = ${id} for update`;
      if (!locked) throw new Error('ไม่พบโมเมนต์');
      const [row] = await hydrate(tx, tx`m.id = ${locked.id}` as unknown as Fragment);
      const before = rowToMoment(row);
      const after = change(structuredClone(before));
      await tx`update app.moments set ${tx({ ...momentColumns(after), ...(await targetColumns(tx, after)) })} where id = ${locked.id}`;
      if (before.images.join('\n') !== after.images.join('\n')) {
        await tx`delete from app.moment_images where moment_id = ${locked.id}`;
        await insertImages(tx, locked.id, after.images);
      }
      await syncPeople(tx, 'moment_likes', locked.id, before.likedBy, after.likedBy);
      await syncPeople(tx, 'moment_saves', locked.id, before.savedBy, after.savedBy);
      await syncPeople(tx, 'moment_tags', locked.id, before.taggedIds ?? [], after.taggedIds ?? []);
      await syncComments(tx, locked.id, before.comments, after.comments);
      await syncReports(tx, locked.id, before.reports, after.reports);
      return after;
    }) as Promise<Moment>;
  },
  async remove(id) {
    const result = await sql()`delete from app.moments where slug = ${id}`;
    return result.count > 0;
  },
  async removeByAuthor(authorId) {
    const result = await sql()`delete from app.moments m using app.members a where a.id = m.author_id and a.legacy_id = ${authorId}`;
    return result.count;
  },
  async removeCommentsByAuthor(authorId) {
    return sql().begin(async (tx) => {
      const member = (await memberIdsOf(tx, [authorId])).get(authorId);
      if (!member) return 0;
      const comments = await tx`delete from app.moment_comments where author_id = ${member} returning moment_id`;
      // Their likes, saves and reports go too
      const likes = await tx`delete from app.moment_likes where member_id = ${member} returning moment_id`;
      const saves = await tx`delete from app.moment_saves where member_id = ${member} returning moment_id`;
      await tx`delete from app.moment_comment_likes where member_id = ${member}`;
      await tx`delete from app.moment_reports where member_id = ${member}`;
      await recountMoments(tx, [...new Set([...comments, ...likes, ...saves].map((r) => r.moment_id as string))]);
      return comments.length;
    }) as Promise<number>;
  },
  async query(query) {
    const db = sql();
    const order = query.sort === 'popular' ? db`m.like_count + m.sample_likes + m.comment_count desc, m.created_at desc` : db`m.created_at desc`;
    const page = await db`
      select m.id, count(*) over () as total from app.moments m left join app.members a on a.id = m.author_id
      where ${filters(db, query)} order by ${order} limit ${query.limit} offset ${(query.page - 1) * query.limit}`;
    if (page.length === 0) {
      if (query.page <= 1) return { items: [], totalCount: 0 };
      const [{ total }] = await db`select count(*) as total from app.moments m left join app.members a on a.id = m.author_id where ${filters(db, query)}`;
      return { items: [], totalCount: Number(total) };
    }
    const rows = await hydrate(db, db`m.id in ${db(page.map((r) => r.id as string))}` as unknown as Fragment);
    const byId = new Map(rows.map((r) => [r.id as string, r]));
    return { items: page.flatMap((r) => (byId.has(r.id) ? [rowToMoment(byId.get(r.id) as PgRow)] : [])), totalCount: Number(page[0].total) };
  },
  async counts() {
    const [row] = await sql()`
      select count(*) filter (where status = 'published') as published, count(*) filter (where status = 'hidden') as hidden, count(*) filter (where status = 'removed') as removed,
        count(*) filter (where is_sample) as samples,
        count(*) filter (where status <> 'removed' and exists (select 1 from app.moment_reports r where r.moment_id = m.id)) as reported
      from app.moments m`;
    return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value)])) as Record<MomentStatus | 'reported' | 'samples', number>;
  },
};
