import type { LifestyleSpotItem } from '@/data/spotsData';
import { cacheManager } from '../cache';
import { db } from '../db';
import { MASTER_77_PROVINCES } from '@/data/masterHub';
import { tidyDisplayName } from '../displayName';
import type { Member } from '../members/types';
import { placeKey, placeNames } from '../placeMatch';
import { resolveSpotImage } from '../spotImageResolver';
import { momentRepository } from './index';
import { realPlace } from './feedRules';
import { feedItemsByIds, type FeedItem } from './service';
import type { PlacePost } from './types';

/**
 * Home's "ไปไหนดี" tab (owner 2026-12-03, BE-521): the same moments as the feed, gathered by where they were, so it
 * answers "where do people go" and not "who posted". One tile is one place. A ตี้ or อีเวนต์ counts for the place it was
 * at, so a tile is always somewhere one can still go. Only places of the catalog become tiles (owner 2026-12-08); posts
 * without one, or with a name typed by hand that is no catalog place, stay in the feed only. Pins for places members add
 * themselves are the next step (docs/LAUNCH_CHECKLIST.md, "Places members add").
 */

export const WHERE_RULES = {
  /** The newest posts with a place that are gathered */
  pool: 600,
  tiles: 60,
  /** Photos on a tile: three when the place has them, otherwise one */
  photos: 3,
  /** Moments shown on a place's page */
  moments: 30,
  /** With fewer tiles than this, places nobody has posted from yet follow ("เป็นคนแรกไหม") */
  fillBelow: 12,
  fill: 6,
  /** Ranking: someone the reader follows, each person who went, and how fresh the newest post is (halves in 3 weeks) */
  followed: 4,
  person: 1,
  fresh: 3,
  freshHalfDays: 21,
} as const;

/** What "ชวนไป" sends: a place with its own page, or the newest shareable post from a place typed by hand */
export type WhereInvite = { type: 'spot' | 'moment'; id: string };

export interface WhereTile {
  key: string;
  name: string;
  /** "สวนสาธารณะ · คลองเตย"; empty for a place typed by hand */
  sub: string;
  images: string[];
  /** "มายด์และอีก 3 คนไปมา" */
  who: string;
  people: number;
  faces: { name: string; avatar: string }[];
  /** People the reader follows who went, for the line on the place's page */
  friends: string[];
  spotId?: string;
  invite?: WhereInvite;
}

/** A published place nobody has posted from yet */
export interface FreshPlace {
  id: string;
  name: string;
  sub: string;
  image: string;
}

export interface WhereFeed {
  tiles: WhereTile[];
  fresh: FreshPlace[];
  /** The reader's own province, when `fresh` comes from there */
  near?: string;
}

type CatalogPlace = { id: string; name: string; sub: string };

const PROVINCES = new Set([...MASTER_77_PROVINCES, 'กรุงเทพฯ', 'กรุงเทพ', 'ประเทศไทย']);

/** "สวนลุมพินี (จุดนัดพบ: ประตู 4)" → "สวนลุมพินี"; a whole province or the form's old filler words name no place */
export function placeName(text: string | undefined): string {
  const name = (realPlace(text?.trim()) || '').replace(/\s*[(（].*$/, '').replace(/\s+/g, ' ').trim();
  return name.length < 2 || PROVINCES.has(name) ? '' : name;
}

const shortLabel = (label: string | undefined) => (label ?? '').split(/\s*[&/]\s*/)[0].trim();
const placeSub = (spot: Pick<LifestyleSpotItem, 'categoryLabel' | 'district' | 'province'>) => [shortLabel(spot.categoryLabel), spot.district || spot.province].filter(Boolean).join(' · ');

/** Published places by id and by name, for naming a tile and joining a name typed by hand to its place */
const catalog = () =>
  cacheManager.getOrSet(
    'moments:where-catalog',
    async () => {
      const byId = new Map<string, CatalogPlace>();
      const byName = new Map<string, string>();
      let page = 1;
      for (let more = true; more; page += 1) {
        const found = await db.findSpots({ page, limit: 100 });
        for (const spot of found.items) {
          byId.set(spot.id, { id: spot.id, name: spot.title, sub: placeSub(spot) });
          // Every name it goes by, without the kind word ("ถนนเยาวราช" is found by "เยาวราช"; lib/placeMatch.ts).
          // Most popular first: of two places with one name, the better known keeps it
          for (const name of placeNames(spot)) {
            const key = placeKey(name);
            if (key.length >= 2 && !byName.has(key)) byName.set(key, spot.id);
          }
        }
        more = page < found.totalPages;
      }
      return { byId, byName };
    },
    { ttlMs: 10 * 60_000, tags: ['spots'] }
  );

/** The newest posts with a place, the same for everyone; blocked people are taken out per reader */
const pool = () => cacheManager.getOrSet('moments:where-pool', () => momentRepository.placePosts(WHERE_RULES.pool), { ttlMs: 30_000, tags: ['moments-guest'] });

interface Group {
  key: string;
  name: string;
  sub: string;
  spotId?: string;
  posts: PlacePost[];
}

async function groupsFor(viewer: Member | null): Promise<Group[]> {
  const [posts, places] = await Promise.all([pool(), catalog()]);
  const blocked = new Set(viewer?.blockedIds ?? []);
  const groups = new Map<string, Group>();
  for (const post of posts) {
    if (post.authorId && blocked.has(post.authorId)) continue;
    const typed = placeName(post.placeText);
    const spotId = post.spotId && places.byId.has(post.spotId) ? post.spotId : typed ? places.byName.get(placeKey(typed)) : undefined;
    const spot = spotId ? places.byId.get(spotId) : undefined;
    // Places of the catalog only (owner 2026-12-08): a name typed by hand could be an office, a whole town or a place
    // abroad, with nothing to show about it and no page. Those posts stay in the feed; a name that is a catalog
    // place joins it above
    if (!spot) continue;
    const key = `spot:${spot.id}`;
    const group = groups.get(key);
    if (group) group.posts.push(post);
    else groups.set(key, { key, name: spot.name, sub: spot.sub, spotId: spot.id, posts: [post] });
  }
  return [...groups.values()];
}

function toTile(group: Group, viewer: Member | null): WhereTile {
  const following = new Set(viewer?.followingIds ?? []);
  const people = new Map<string, { id: string | null; name: string; avatar: string }>();
  for (const post of group.posts) {
    const id = post.authorId ?? `name:${post.authorName}`;
    if (!people.has(id)) people.set(id, { id: post.authorId, name: tidyDisplayName(post.authorName).trim() || post.authorName, avatar: post.authorAvatar });
  }
  const isMe = (p: { id: string | null }) => Boolean(viewer && p.id === viewer.id);
  const isFriend = (p: { id: string | null }) => Boolean(p.id && following.has(p.id));
  // People the reader follows are named first, then others; the reader last
  const order = [...people.values()].sort((a, b) => Number(isFriend(b)) - Number(isFriend(a)) || Number(isMe(a)) - Number(isMe(b)));
  const first = order[0];
  const others = order.length - 1;
  const named = isFriend(first) || others === 0;
  // A name in Latin letters keeps a space before the Thai that follows
  const name = isMe(first) ? 'คุณ' : /[A-Za-z0-9_.]$/.test(first.name) ? `${first.name} ` : first.name;
  // One photo per person first, so a tile shows different people's eyes on the place
  const seen = new Set<string>();
  const firsts = group.posts.filter((post) => {
    const id = post.authorId ?? post.authorName;
    return !seen.has(id) && Boolean(seen.add(id));
  });
  const images = [...new Set([...firsts, ...group.posts].map((post) => post.image))];
  const shareable = group.posts.find((post) => !post.sharesOff);
  return {
    key: group.key,
    name: group.name,
    sub: group.sub,
    images: images.length >= WHERE_RULES.photos ? images.slice(0, WHERE_RULES.photos) : images.slice(0, 1),
    who: !named ? `${order.length.toLocaleString()} คนไปมา` : others > 0 ? `${name}และอีก ${others.toLocaleString()} คนไปมา` : `${name}ไปมา`,
    people: order.length,
    faces: order.slice(0, 3).map((p) => ({ name: p.name, avatar: p.avatar })),
    friends: order.filter(isFriend).map((p) => p.name),
    ...(group.spotId ? { spotId: group.spotId, invite: { type: 'spot' as const, id: group.spotId } } : shareable ? { invite: { type: 'moment' as const, id: shareable.id } } : {}),
  };
}

function score(group: Group, tile: WhereTile, now: number): number {
  const days = Math.max(0, (now - Date.parse(group.posts[0].createdAt)) / 86_400_000);
  return (tile.friends.length > 0 ? WHERE_RULES.followed : 0) + Math.sqrt(tile.people) * WHERE_RULES.person + WHERE_RULES.fresh * 0.5 ** (days / WHERE_RULES.freshHalfDays);
}

/** Kinds of places offered to be the first at, turned a little each day so no kind is always left out */
const FRESH_KINDS = ['park', 'cafe', 'art', 'market', 'viewpoint', 'museum', 'oldtown', 'nature', 'beach', 'restaurant'] as const;

/** Places to be the first at: the reader's province (else the whole country), well known first, one of each kind, a new set each day */
async function freshPlaces(viewer: Member | null, taken: Set<string>): Promise<Pick<WhereFeed, 'fresh' | 'near'>> {
  const near = viewer?.preferences?.province || undefined;
  const day = Math.floor((Date.now() + 7 * 3_600_000) / 86_400_000);
  const perKind = await Promise.all(
    FRESH_KINDS.map((category) => db.findSpots({ page: 1, limit: 20, category, hasImageOnly: true, excludeChains: true, ...(near ? { province: near } : {}) }).then(({ items }) => items.filter((spot) => !taken.has(spot.id))))
  );
  const turn = day % FRESH_KINDS.length;
  const kinds = [...perKind.slice(turn), ...perKind.slice(0, turn)].filter((items) => items.length > 0);
  const picked: LifestyleSpotItem[] = [];
  // One of each kind, then a second round when the province has few kinds
  for (let round = 0; picked.length < WHERE_RULES.fill && round < 3; round += 1) {
    for (const items of kinds) if (picked.length < WHERE_RULES.fill && round < items.length) picked.push(items[(day + round) % items.length]);
  }
  const fresh = picked.map((spot) => ({ id: spot.id, name: spot.title, sub: placeSub(spot), image: resolveSpotImage(spot) }));
  return { fresh, ...(near && fresh.length ? { near } : {}) };
}

export async function whereToGo(viewer: Member | null): Promise<WhereFeed> {
  const groups = await groupsFor(viewer);
  const now = Date.now();
  const tiles = groups
    .map((group) => ({ group, tile: toTile(group, viewer) }))
    .sort((a, b) => score(b.group, b.tile, now) - score(a.group, a.tile, now))
    .slice(0, WHERE_RULES.tiles)
    .map(({ tile }) => tile);
  if (tiles.length >= WHERE_RULES.fillBelow) return { tiles, fresh: [] };
  return { tiles, ...(await freshPlaces(viewer, new Set(groups.flatMap((g) => (g.spotId ? [g.spotId] : []))))) };
}

/** One place with the moments from there, newest first; null when nothing the reader may see is left */
export async function whereToGoPlace(viewer: Member | null, key: string): Promise<{ place: WhereTile; moments: FeedItem[] } | null> {
  const group = (await groupsFor(viewer)).find((g) => g.key === key);
  if (!group) return null;
  const moments = await feedItemsByIds(viewer, group.posts.slice(0, WHERE_RULES.moments).map((post) => post.id));
  return moments.length ? { place: toTile(group, viewer), moments } : null;
}
