/**
 * How a memory is cut into frames for the player (components/trips/TripPlayer.tsx), kept apart from the drawing so it can
 * be tested without a browser.
 *
 * Owner 2026-12-07 (BE-542): the story felt slow and the same all the way through (3/10). Since then:
 * - No title frames between days and cities. The first photo of a city or a day carries its name (`opener`); a short
 *   map frame (`move`) marks each move from one city to the next, in place of one long route frame at the start.
 * - Photos taken close together are shown together: a quick run of shots plays as a flip book (`burst`), and two or
 *   three photos from the same moment share one frame (`stack`, `trio`). Never two shared frames in a row, so the story
 *   keeps a rhythm of single photos and groups.
 * - A long story speeds itself up to about STORY_TARGET_MS; clips play their first CLIP_STORY_MS unless the reader asks
 *   for the whole clip.
 */

import { daysBetween, thaiShortDate, timeOf, TRIP_PACES, type TripChapter, type TripItemView, type TripPace, type TripPart } from '@/lib/trips/story';

/** What a frame says over its first photo when it opens a city or a day */
export interface Opener {
  /** "ฮ่องกง" or "วันที่ 4" */
  title: string;
  /** "วันที่ 3 · 6 ธ.ค." */
  sub: string;
  note?: string;
}

export type Frame =
  | { kind: 'cover'; chapterKey: string }
  | { kind: 'move'; from: TripPart; to: TripPart; hop: number; chapterKey: string; chapter: TripChapter }
  | { kind: 'item'; item: TripItemView; chapter: TripChapter; chapterKey: string; opener?: Opener }
  | { kind: 'stack' | 'trio' | 'burst'; items: TripItemView[]; chapter: TripChapter; chapterKey: string; opener?: Opener }
  | { kind: 'end'; chapterKey: string };

export type GroupFrame = Extract<Frame, { kind: 'stack' | 'trio' | 'burst' }>;

/** Photos this close in time are one moment and may share a frame */
const SAME_MOMENT_MS = 20 * 60 * 1000;
/** Shots this close are a run taken in one go: a flip book */
const BURST_GAP_MS = 90 * 1000;
const BURST_MIN = 3;
const BURST_MAX = 6;
/** Square or wider: two of them fit one tall screen, one above the other */
const STACKS_FROM_RATIO = 0.9;

export const CLIP_STORY_MS = 8000;
export const MAX_CLIP_MS = 30_000;
/** A story longer than this at its pace is sped up, never below MIN_SPEED of it */
export const STORY_TARGET_MS = 90_000;
const MIN_SPEED = 0.6;

const COVER_MS = 2800;
const COVER_WITH_INTRO_MS = 3800;
const MOVE_MS = 2600;
const NOTE_EXTRA_MS = 1400;
const OPENER_EXTRA_MS = 600;
const STACK_MS = 2800;
const TRIO_MS = 3200;
const BURST_STEP_MS = 520;

const msOf = (takenLocal: string) => Date.parse(`${takenLocal}:00Z`);
const groupable = (item: TripItemView, coverId?: string) => item.kind === 'photo' && !item.caption.trim() && item.id !== coverId;

/**
 * How long a photo stays (owner 2026-11-28, was 3.5 s): at the normal pace a bare photo moves on in 2 s so a long trip
 * keeps going; a caption adds time to read it, up to the pace's most, so nobody has to hold the screen to finish a line
 */
export function photoMs(caption: string, pace: TripPace = 'normal'): number {
  const { bareMs, maxMs } = TRIP_PACES[pace];
  const length = caption.trim().length;
  if (!length) return bareMs;
  return Math.min(maxMs, Math.max(bareMs + 1000, bareMs + length * 30));
}

/** One chapter's photos and clips as frames: singles, and groups of photos from one moment */
function chapterFrames(chapter: TripChapter, chapterKey: string, coverId: string | undefined, opener: Opener | undefined): Frame[] {
  const items = chapter.items.filter((item) => item.id !== coverId);
  const frames: Frame[] = [];
  let lastWasGroup = false;
  let i = 0;
  while (i < items.length) {
    const item = items[i];
    // The run of photos from this moment that may share a frame
    const run = [item];
    if (groupable(item, coverId)) {
      for (let j = i + 1; j < items.length && groupable(items[j], coverId) && msOf(items[j].takenLocal) - msOf(items[j - 1].takenLocal) <= SAME_MOMENT_MS; j++) run.push(items[j]);
    }
    let burst = 1;
    while (burst < Math.min(run.length, BURST_MAX) && msOf(run[burst].takenLocal) - msOf(run[burst - 1].takenLocal) <= BURST_GAP_MS) burst++;
    const withOpener = frames.length === 0 ? opener : undefined;
    let group: GroupFrame | null = null;
    if (burst >= BURST_MIN) group = { kind: 'burst', items: run.slice(0, burst), chapter, chapterKey };
    else if (!lastWasGroup && run.length >= 3) group = { kind: 'trio', items: run.slice(0, 3), chapter, chapterKey };
    else if (!lastWasGroup && run.length >= 2 && run.slice(0, 2).every((p) => (p.ratio ?? 0) >= STACKS_FROM_RATIO)) group = { kind: 'stack', items: run.slice(0, 2), chapter, chapterKey };
    if (group) {
      frames.push(withOpener ? { ...group, opener: withOpener } : group);
      i += group.items.length;
      // A flip book is over in a moment, so a shared frame may follow it
      lastWasGroup = group.kind !== 'burst';
    } else {
      frames.push({ kind: 'item', item, chapter, chapterKey, ...(withOpener ? { opener: withOpener } : {}) });
      i += 1;
      lastWasGroup = false;
    }
  }
  return frames;
}

/**
 * cover → for each city: a short map frame from the city before (from the second city on) → its days' photos, the
 * first photo of each city and day carrying its name → end
 */
export function buildFrames(parts: TripPart[], coverId: string | undefined, options: { hideTimes: boolean }): Frame[] {
  const frames: Frame[] = [{ kind: 'cover', chapterKey: 'intro' }];
  const days = new Set(parts.flatMap((p) => p.chapters.map((c) => c.day))).size;
  parts.forEach((part, p) => {
    const before = parts[p - 1];
    // Its stop on the route (lib/trips/story.ts tripStops: one per sub-trip that has a city)
    const hop = parts.slice(0, p + 1).filter((x) => x.city).length - 1;
    part.chapters.forEach((chapter, c) => {
      const key = `day:${chapter.key}`;
      const firstOfPart = c === 0;
      // The day the city starts on: with its time when it shares that day with the city before
      const startTime = firstOfPart && before && chapter.day === before.to && !options.hideTimes ? ` · ${timeOf(chapter.items[0].takenLocal)} น.` : '';
      const sub = `${chapter.label} · ${thaiShortDate(chapter.day)}${startTime}`;
      let opener: Opener | undefined;
      if (firstOfPart && before) {
        frames.push({ kind: 'move', from: before, to: part, hop, chapterKey: key, chapter });
      } else if (firstOfPart && parts.length > 1) {
        opener = { title: part.city || chapter.title, sub, ...(part.note ? { note: part.note } : {}) };
      } else if (days > 1 && (firstOfPart || chapter.day !== part.chapters[c - 1].day)) {
        opener = { title: chapter.label, sub: `${chapter.title ? `${chapter.title} · ` : ''}${thaiShortDate(chapter.day)}` };
      }
      frames.push(...chapterFrames(chapter, key, coverId, opener));
    });
  });
  frames.push({ kind: 'end', chapterKey: 'end' });
  return frames;
}

/** The photos and clips a frame shows */
export const frameItems = (frame: Frame | undefined): TripItemView[] =>
  !frame ? [] : frame.kind === 'item' ? [frame.item] : frame.kind === 'stack' || frame.kind === 'trio' || frame.kind === 'burst' ? frame.items : [];

/** The frame that shows this photo or clip, or -1 */
export const frameOfItem = (frames: Frame[], itemId: string) => frames.findIndex((f) => frameItems(f).some((i) => i.id === itemId));

/**
 * Each frame's time at the trip's pace. Clips are timed by the player while they play (0 here); the end waits for the
 * reader (0). A story longer than STORY_TARGET_MS has its photo frames sped up together.
 */
export function frameDurations(frames: Frame[], pace: TripPace, hasIntro: boolean): number[] {
  const paceShare = TRIP_PACES[pace].bareMs / TRIP_PACES.normal.bareMs;
  const base = frames.map((frame) => {
    switch (frame.kind) {
      case 'cover':
        return hasIntro ? COVER_WITH_INTRO_MS : COVER_MS;
      case 'move':
        return MOVE_MS + (frame.to.note ? NOTE_EXTRA_MS : 0);
      case 'item':
        if (frame.item.kind === 'video') return 0;
        return photoMs(frame.item.caption, pace) + (frame.opener ? OPENER_EXTRA_MS + (frame.opener.note ? NOTE_EXTRA_MS : 0) : 0);
      case 'stack':
      case 'trio':
        return (frame.kind === 'stack' ? STACK_MS : TRIO_MS) * paceShare + (frame.opener ? OPENER_EXTRA_MS + (frame.opener.note ? NOTE_EXTRA_MS : 0) : 0);
      case 'burst':
        return Math.max(1800, frame.items.length * BURST_STEP_MS) + (frame.opener ? OPENER_EXTRA_MS : 0);
      case 'end':
        return 0;
    }
  });
  // Clips count at their story length; only photo frames are sped up
  const clips = frames.filter((f) => f.kind === 'item' && f.item.kind === 'video').length * CLIP_STORY_MS;
  const photos = base.reduce((sum, ms, i) => sum + (frames[i].kind === 'item' || frames[i].kind === 'stack' || frames[i].kind === 'trio' ? ms : 0), 0);
  const fixed = base.reduce((sum, ms) => sum + ms, 0) - photos;
  const room = STORY_TARGET_MS - fixed - clips;
  const speed = photos > room && photos > 0 ? Math.max(MIN_SPEED, room / photos) : 1;
  return base.map((ms, i) => {
    const kind = frames[i].kind;
    if (speed === 1 || !(kind === 'item' || kind === 'stack' || kind === 'trio')) return ms;
    // A caption still gets time to be read
    const frame = frames[i];
    const floor = frame.kind === 'item' && frame.item.caption.trim() ? 2400 : 1000;
    return Math.max(floor, Math.round(ms * speed));
  });
}

/** How many days a sub-trip spans, for its map frame ("3 วัน") */
export const partDays = (part: TripPart) => daysBetween(part.from, part.to) + 1;
