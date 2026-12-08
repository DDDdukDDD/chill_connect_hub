/**
 * What goes into the 9:16 highlight video (components/trips/storyVideo.ts) and for how long, kept apart from the drawing
 * so it can be tested without a browser.
 *
 * Owner 2026-12-08 (BE-544): the video used to take 8 photos spread evenly through the trip, with its own frames. Now:
 * - It tells the trip the way the player does (storyFrames.ts buildFrames): the cover, a short map frame for each move
 *   to a new city, the first photo of a city or day carrying its name, photos from one moment sharing a frame.
 * - The photos are picked, not spread. What the author chose counts first (a caption, a photo posted as a moment, a
 *   clip), then each sub-trip and day gets its share, and the browser's look at each picture (PhotoLook) drops the
 *   blurry, the too dark or too bright, and near copies of a photo already in. A machine cannot tell which photo means
 *   the most, so it does not try: it keeps the bad ones out and lets the author's choices lead.
 * - A few picked photos bring one or two others from the same moment, so frames of two or three photos break up the
 *   single ones; then as many photos as fit VIDEO_MAX_MS.
 */

import { tripCover, tripParts, visibleItems, type TripItemView, type TripView } from '@/lib/trips/story';
import { buildFrames, type Frame } from '@/components/trips/storyFrames';

/** What the browser saw in a picture's small copy (videoDraw.ts measurePhoto) */
export interface PhotoLook {
  /** Fine detail kept: edges at 256 px over edges at 64 px. Under BLURRY a photo is blurred or shaken, whatever it shows */
  sharp: number;
  /** Mean brightness 0–255 */
  light: number;
  /** 64 bits as "0"/"1": photos a few bits apart look the same */
  hash: string;
}

type VideoTrip = Pick<TripView, 'items' | 'startsOn' | 'legs' | 'coverItemId' | 'hideTimes'>;

/** The apps the video is made for show 15–30 s clips best */
export const VIDEO_MAX_MS = 30_000;
const VIDEO_TARGET_MS = 28_000;
const MIN_PICKS = 4;
const MAX_PICKS = 14;
/** Small copies looked at before picking: twice what the video needs, at most this many, and the moments around them */
export const MAX_CANDIDATES = 28;
const MAX_NEIGHBOURS = 8;
/** Picked photos that bring others from their moment */
const MAX_GROUPS = 2;

const COVER_MS = 2600;
const MOVE_MS = 1500;
const PHOTO_MS = 1700;
const OPENER_EXTRA_MS = 500;
const STACK_MS = 2300;
const TRIO_MS = 2600;
const BURST_STEP_MS = 260;
const END_MS = 3400;
/** A photo takes about this long on average, groups and names included; the count is then fitted to VIDEO_MAX_MS */
const AVERAGE_PHOTO_MS = 1800;

/** Same picture, near enough: an aHash this few bits apart, taken this close in time */
const SAME_PICTURE_BITS = 10;
const SAME_PICTURE_MS = 30 * 60 * 1000;
/** Picked photos this close in time are one moment: the next pick prefers another */
const ONE_MOMENT_MS = 10 * 60 * 1000;
/** Photos this close may share a frame (storyFrames.ts groups them the same way) */
const SAME_MOMENT_MS = 20 * 60 * 1000;
/** Square or wider: two of them fit one tall frame (storyFrames.ts STACKS_FROM_RATIO) */
const STACKS_FROM_RATIO = 0.9;

const msOf = (item: TripItemView) => Date.parse(`${item.takenLocal}:00Z`);
const hasPicture = (item: TripItemView) => item.kind === 'photo' || Boolean(item.posterUrl);
const groupable = (item: TripItemView) => item.kind === 'photo' && !item.caption.trim();
const byTime = (a: TripItemView, b: TripItemView) => a.takenLocal.localeCompare(b.takenLocal);

/** The trip's photos and clips the video may show: visible, with a picture, not the cover (it has its own frame) */
export function videoPool(trip: Pick<TripView, 'items' | 'coverItemId'>): TripItemView[] {
  const coverId = tripCover(trip)?.id;
  return visibleItems(trip).filter((item) => item.id !== coverId && hasPicture(item));
}

/** A first guess at how many photos fit: fewer with more cities, since each move has its own frame */
export function videoPickCount(poolSize: number, partCount: number): number {
  const fixed = COVER_MS + END_MS + Math.max(0, partCount - 1) * MOVE_MS;
  const fits = Math.round((VIDEO_TARGET_MS - fixed) / AVERAGE_PHOTO_MS);
  return Math.min(poolSize, Math.max(MIN_PICKS, Math.min(MAX_PICKS, fits)));
}

const bitsApart = (a: string, b: string) => {
  let n = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) n++;
  return n;
};

/** PhotoLook.sharp under these: blurred (5 px blur on 16 test photos gave 0.05–0.09), soft (2 px gave 0.12–0.34) */
const BLURRY = 0.1;
const SOFT = 0.16;

/** How the photos are judged: the author's choices, the picture's look, near copies */
function judge(looks: Map<string, PhotoLook>) {
  /** Bad pictures sink: blurred or shaken, too dark, too bright */
  const lookScore = (item: TripItemView) => {
    const look = looks.get(item.id);
    if (!look) return 0;
    let score = 0;
    if (look.sharp < BLURRY) score -= 4;
    else if (look.sharp < SOFT) score -= 1.5;
    if (look.light < 40 || look.light > 228) score -= 2.5;
    else if (look.light < 65 || look.light > 205) score -= 0.8;
    return score;
  };
  const authorScore = (item: TripItemView) => (item.caption.trim() ? 3 : 0) + (item.momentId ? 2 : 0) + (item.kind === 'video' ? 1.5 : 0);
  return {
    worth: (item: TripItemView) => authorScore(item) + lookScore(item),
    looksFine: (item: TripItemView) => lookScore(item) > -1,
    samePicture: (a: TripItemView, b: TripItemView) => {
      const la = looks.get(a.id);
      const lb = looks.get(b.id);
      return Boolean(la && lb) && Math.abs(msOf(a) - msOf(b)) <= SAME_PICTURE_MS && bitsApart(la!.hash, lb!.hash) <= SAME_PICTURE_BITS;
    },
  };
}

/** Seats per sub-trip, by how many photos each has; every sub-trip gets one when there are seats enough */
function shares(sizes: number[], seats: number): number[] {
  const total = sizes.reduce((s, n) => s + n, 0);
  if (!total || !seats) return sizes.map(() => 0);
  const out = sizes.map(() => 0);
  let left = seats;
  if (seats >= sizes.filter((n) => n > 0).length) {
    sizes.forEach((n, i) => {
      if (n > 0) {
        out[i] = 1;
        left -= 1;
      }
    });
  }
  const exact = sizes.map((n) => (left * n) / total);
  exact.forEach((x, i) => (out[i] += Math.floor(x)));
  let rest = seats - out.reduce((s, n) => s + n, 0);
  const order = exact.map((x, i) => ({ i, r: x - Math.floor(x), n: sizes[i] })).sort((a, b) => b.r - a.r || b.n - a.n);
  for (const { i } of order) {
    if (rest <= 0) break;
    if (out[i] < sizes[i]) {
      out[i] += 1;
      rest -= 1;
    }
  }
  return out.map((n, i) => Math.min(n, sizes[i]));
}

/**
 * `count` photos, in time order. Each sub-trip gets its share; inside it, the best by the author's choices and the
 * picture's look, preferring a day and a moment not yet in. A near copy of a photo already in is never taken.
 */
export function pickVideoItems(trip: Pick<TripView, 'items' | 'startsOn' | 'legs' | 'coverItemId'>, count: number, looks: Map<string, PhotoLook> = new Map()): TripItemView[] {
  const pool = videoPool(trip);
  const { worth, samePicture } = judge(looks);
  const picked: TripItemView[] = [];

  /** Takes up to `seats` more from `items` */
  const fill = (items: TripItemView[], seats: number) => {
    for (let s = 0; s < seats; s++) {
      let best: TripItemView | null = null;
      let bestValue = -Infinity;
      for (const item of items) {
        if (picked.includes(item) || picked.some((p) => samePicture(p, item))) continue;
        const day = item.takenLocal.slice(0, 10);
        const sameDay = picked.filter((p) => p.takenLocal.startsWith(day)).length;
        const t = msOf(item);
        const nearest = picked.reduce((gap, p) => Math.min(gap, Math.abs(msOf(p) - t)), Infinity);
        const value =
          worth(item) -
          sameDay * 1.2 -
          (nearest < ONE_MOMENT_MS ? 1.5 : 0) +
          // Ties go to the photo farthest in time from those already in, so the video spreads through the days
          Math.min(1, (nearest === Infinity ? 24 : nearest / 3_600_000) / 6) * 0.5;
        if (value > bestValue) {
          bestValue = value;
          best = item;
        }
      }
      if (!best) return;
      picked.push(best);
    }
  };

  const target = Math.min(count, pool.length);
  const parts = tripParts({ items: pool, startsOn: trip.startsOn, legs: trip.legs });
  const partItems = parts.map((part) => part.chapters.flatMap((c) => c.items));
  shares(partItems.map((items) => items.length), target).forEach((seats, i) => fill(partItems[i], seats));
  // Seats a sub-trip could not fill (near copies) go to the best left anywhere
  if (picked.length < target) fill(pool, target - picked.length);
  return picked.sort(byTime);
}

/** Other photos from the moment of `item`, within SAME_MOMENT_MS, best first */
function momentOf(item: TripItemView, pool: TripItemView[], skip: TripItemView[], rank: (i: TripItemView) => number) {
  const t = msOf(item);
  return pool.filter((other) => !skip.includes(other) && groupable(other) && Math.abs(msOf(other) - t) <= SAME_MOMENT_MS).sort((a, b) => rank(b) - rank(a) || Math.abs(msOf(a) - t) - Math.abs(msOf(b) - t));
}

/**
 * Up to MAX_GROUPS picked photos, the best first, bring one or two good photos from their own moment (a picked photo
 * with another pick in its moment already makes a group). Two come as a frame of three; one only when both are square
 * or wider, as a frame of two (storyFrames.ts).
 */
function withCompanions(picks: TripItemView[], pool: TripItemView[], looks: Map<string, PhotoLook>): TripItemView[] {
  const { worth, looksFine, samePicture } = judge(looks);
  const out = [...picks];
  let groups = 0;
  for (const pick of [...picks].sort((a, b) => worth(b) - worth(a))) {
    if (groups >= MAX_GROUPS) break;
    if (!groupable(pick) || picks.some((p) => p !== pick && Math.abs(msOf(p) - msOf(pick)) <= SAME_MOMENT_MS)) continue;
    const near = momentOf(pick, pool, out, worth).filter((i) => looksFine(i) && !out.some((p) => samePicture(p, i)));
    const two = near.filter((i, k) => !near.slice(0, k).some((j) => samePicture(i, j))).slice(0, 2);
    const take = two.length === 2 ? two : two.length === 1 && [pick, two[0]].every((i) => (i.ratio ?? 0) >= STACKS_FROM_RATIO) ? two : [];
    if (!take.length) continue;
    out.push(...take);
    groups += 1;
  }
  return out.sort(byTime);
}

/** The photos the video shows, in time order: picked, joined by a few from the same moment, as many as fit VIDEO_MAX_MS */
export function chooseVideoItems(trip: VideoTrip, looks: Map<string, PhotoLook> = new Map()): TripItemView[] {
  const pool = videoPool(trip);
  const parts = tripParts({ items: pool, startsOn: trip.startsOn, legs: trip.legs }).length;
  for (let count = videoPickCount(pool.length, parts); ; count--) {
    const picks = withCompanions(pickVideoItems(trip, count, looks), pool, looks);
    if (count <= MIN_PICKS || videoTimeline(videoDurations(videoFrames(trip, picks))).total <= VIDEO_MAX_MS) return picks;
  }
}

/**
 * The photos whose small copies are worth looking at: all when there are few, else a first choice without looking at
 * twice what the video needs, and the photos of their moments (the companions come from there)
 */
export function videoCandidates(trip: VideoTrip): TripItemView[] {
  const pool = videoPool(trip);
  if (pool.length <= MAX_CANDIDATES) return pool;
  const parts = tripParts({ items: pool, startsOn: trip.startsOn, legs: trip.legs }).length;
  const first = pickVideoItems(trip, Math.min(MAX_CANDIDATES, videoPickCount(pool.length, parts) * 2));
  const more: TripItemView[] = [];
  for (const pick of first) {
    for (const other of momentOf(pick, pool, [...first, ...more], () => 0).slice(0, 2)) {
      if (more.length < MAX_NEIGHBOURS) more.push(other);
    }
  }
  return [...first, ...more].sort(byTime);
}

/** The video's frames, told like the player's story from the chosen photos */
export function videoFrames(trip: Pick<TripView, 'startsOn' | 'legs' | 'hideTimes'>, picks: TripItemView[]): Frame[] {
  return buildFrames(tripParts({ items: picks, startsOn: trip.startsOn, legs: trip.legs }), undefined, { hideTimes: trip.hideTimes });
}

/** Each frame's time in the video */
export function videoDurations(frames: Frame[]): number[] {
  return frames.map((frame) => {
    const opener = 'opener' in frame && frame.opener ? OPENER_EXTRA_MS : 0;
    switch (frame.kind) {
      case 'cover':
        return COVER_MS;
      case 'move':
        return MOVE_MS;
      case 'item': {
        // A caption gets time to be read, within reason: the video is short
        const caption = frame.item.caption.trim().length;
        return PHOTO_MS + opener + (caption ? Math.min(1600, 600 + caption * 20) : 0);
      }
      case 'stack':
        return STACK_MS + opener;
      case 'trio':
        return TRIO_MS + opener;
      case 'burst':
        return Math.max(1400, frame.items.length * BURST_STEP_MS) + opener;
      case 'end':
        return END_MS;
    }
  });
}

/** When each frame starts, and the whole length */
export function videoTimeline(durations: number[]): { starts: number[]; total: number } {
  const starts: number[] = [];
  let at = 0;
  for (const ms of durations) {
    starts.push(at);
    at += ms;
  }
  return { starts, total: at };
}

/** The frame showing at `ms`, and how far into it */
export function frameAt(starts: number[], durations: number[], ms: number): { index: number; local: number } {
  let index = starts.length - 1;
  for (let i = 0; i < starts.length; i++) {
    if (ms < starts[i] + durations[i]) {
      index = i;
      break;
    }
  }
  return { index, local: Math.max(0, Math.min(durations[index], ms - starts[index])) };
}
