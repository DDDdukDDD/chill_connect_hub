'use client';
/* eslint-disable @next/next/no-img-element -- member photos load their phone-made small copy through optimizedImage, not the paid image optimizer */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Clapperboard, Compass, Footprints, Music, RotateCcw, Share2, Volume2, VolumeX, X } from 'lucide-react';
import { DEFAULT_MUSIC_VOLUME, findTrack } from '@/lib/media/musicLibrary';
import { TripLikeButton } from '@/components/trips/TripSocial';
import { optimizedImage, safeImageSrc } from '@/lib/optimizedImage';
import {
  cleanTheme,
  itemPicture,
  thaiDateRange,
  timeOf,
  tripDistanceKm,
  tripParts,
  thaiShortDate,
  daysBetween,
  tripCover,
  tripLength,
  tripPlaces,
  tripStops,
  tripTag,
  TRIP_PACES,
  visibleItems,
  type TripPace,
  type TripTheme,
  type TripChapter,
  type TripPart,
  type TripItemView,
  type TripStop,
  type TripView,
} from '@/lib/trips/story';

/**
 * The trip story player (docs/TRIPS_PLAN.md): full-screen cinematic frames, cover → route → each day's chapter and
 * its photos and clips → end. Supports 3 visual themes (classic, film, magazine), varied Ken Burns motion, smooth
 * music ducking/fading, animated route with distance, and a chapter jumper for multi-day trips.
 */

type Frame =
  | { kind: 'cover'; chapterKey: string }
  | { kind: 'route'; chapterKey: string }
  | { kind: 'part'; part: TripPart; of: number; chapterKey: string }
  | { kind: 'chapter'; chapter: TripChapter; inPart: boolean; chapterKey: string }
  | { kind: 'item'; item: TripItemView; chapter: TripChapter; chapterKey: string }
  | { kind: 'end'; chapterKey: string };

interface ChapterTarget {
  key: string;
  frameIndex: number;
  label: string;
  sublabel: string;
  city: string;
  count: number;
  thumb: string;
}

const DURATION = { cover: 4000, route: 5200, part: 3200, chapter: 2600, item: 5000, end: 0 } as const;
const MAX_CLIP_MS = 30_000;
const HOLD_MS = 180;
const STAGE_SIZES = 1080;
/** One frame melts into the next (owner 2026-11-27) instead of a hard cut */
const FADE_MS = 420;
const LONG_TRIP_BAR_LIMIT = 24;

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

/**
 * Not close to the tall screen's shape: shown whole on its own blurred copy (or framed in Film/Magazine), not cropped.
 */
const isWide = (ratio: number | undefined) => typeof ratio === 'number' && ratio > 0.7;

/**
 * cover → route → each sub-trip's opening (when there are several) → each day's opening (when its sub-trip, or the
 * trip, has several days) → the day's photos and clips → end
 */
function buildFrames(stops: TripStop[], parts: TripPart[], coverId?: string): Frame[] {
  const frames: Frame[] = [{ kind: 'cover', chapterKey: 'intro' }];
  if (stops.length >= 2) frames.push({ kind: 'route', chapterKey: 'intro' });
  const days = parts.reduce((n, p) => n + p.chapters.length, 0);
  for (const part of parts) {
    if (parts.length > 1) frames.push({ kind: 'part', part, of: parts.length, chapterKey: `part:${part.id}` });
    for (const chapter of part.chapters) {
      const key = `day:${chapter.day}`;
      if (parts.length > 1 ? part.chapters.length > 1 : days > 1) frames.push({ kind: 'chapter', chapter, inPart: parts.length > 1, chapterKey: key });
      // The cover photo already opened the story, so it is not shown again inside (owner 2026-11-28); a cover clip still plays
      for (const item of chapter.items) if (item.id !== coverId) frames.push({ kind: 'item', item, chapter, chapterKey: key });
    }
  }
  frames.push({ kind: 'end', chapterKey: 'end' });
  return frames;
}

/** One gentle arc per leg, like a flight route, so the line never swings past a stop */
function routePath(points: TripStop[]): string {
  if (points.length < 2) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const bend = 0.18;
    d += ` Q ${(a.x + b.x) / 2 - (b.y - a.y) * bend} ${(a.y + b.y) / 2 + (b.x - a.x) * bend}, ${b.x} ${b.y}`;
  }
  return d;
}

/** Deterministic Ken Burns animation name per frame index so consecutive photos feel like an edited travel film */
const FULL_MOTIONS = ['trip-zoom-in', 'trip-pan-right', 'trip-zoom-out', 'trip-pan-left'] as const;
const WIDE_MOTIONS = ['trip-settle-in', 'trip-settle-out'] as const;

function Avatar({ src, name, size }: { src?: string; name: string; size: number }) {
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-200 text-xs font-semibold text-slate-600 ring-2 ring-black/30" style={{ width: size, height: size }}>
      {src ? <img src={optimizedImage(src, 96)} alt={name} className="absolute inset-0 size-full object-cover" /> : name.slice(0, 1)}
    </span>
  );
}

function PlacePill({ name, theme }: { name: string; theme: TripTheme }) {
  if (theme === 'film') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF7F2]/95 px-3 py-1 text-xs font-semibold text-[#2C241E] shadow-xs">
        <span className="size-1.5 rounded-full bg-[#B45309]" aria-hidden />
        {name}
      </span>
    );
  }
  if (theme === 'magazine') {
    return (
      <span className="inline-flex items-center gap-2 border-l-2 border-white pl-2.5 text-xs font-bold tracking-wide text-white">
        {name}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-slate-900 backdrop-blur">
      <span className="size-1.5 rounded-full bg-[#4A7C59]" aria-hidden />
      {name}
    </span>
  );
}

export interface TripPlayerActions {
  /** "ไปตามรอยทริปนี้"; missing = the button is not shown */
  onFollow?: () => void;
  onShare?: () => void;
  /** "บันทึกคลิปสั้น"; opens the highlight video exporter */
  onVideo?: () => void;
  /** The owner's draft preview: publish from the end screen, where the choice is made */
  onPublish?: () => void;
  /** The example story (components/trips/ExampleTrip.tsx): on to making one's own */
  onStart?: () => void;
  /** A heart on the end screen of a published trip (2026-11-29): readers who just watched could not answer it */
  like?: { isLoggedIn: boolean; requireLogin: (reason: string) => void; onChange?: (liked: boolean, count: number) => void };
}

export function TripPlayer({ trip, onClose, actions = {}, startItemId }: { trip: TripView; onClose: () => void; actions?: TripPlayerActions; /** Open at this photo instead of the cover */ startItemId?: string }) {
  const theme = cleanTheme(trip.theme);
  const parts = useMemo(() => tripParts(trip), [trip]);
  const stops = useMemo(() => tripStops(trip), [trip]);
  const distanceKm = useMemo(() => tripDistanceKm(trip), [trip]);
  const cover = useMemo(() => tripCover(trip), [trip]);
  // Left out only when it is a photo and others remain to tell the story
  const frames = useMemo(() => {
    const others = parts.some((p) => p.chapters.some((c) => c.items.some((i) => i.id !== cover?.id)));
    return buildFrames(stops, parts, cover && cover.kind !== 'video' && others ? cover.id : undefined);
  }, [cover, stops, parts]);
  const coverSrc = cover ? itemPicture(cover) : '';

  // Jumpable days / cities for long trips (e.g. a 10-day multi-city journey)
  const chapterTargets = useMemo<ChapterTarget[]>(() => {
    const out: ChapterTarget[] = [];
    const seen = new Set<string>();
    frames.forEach((f, idx) => {
      if (f.kind === 'chapter' || (f.kind === 'item' && !seen.has(`day:${f.chapter.day}`))) {
        const ch = f.chapter;
        const key = `day:${ch.day}`;
        if (seen.has(key)) return;
        seen.add(key);
        const firstItem = ch.items[0];
        out.push({
          key,
          frameIndex: idx,
          label: ch.label,
          sublabel: thaiShortDate(ch.day),
          city: ch.title,
          count: ch.items.length,
          thumb: firstItem ? itemPicture(firstItem) : coverSrc,
        });
      }
    });
    return out;
  }, [frames, coverSrc]);

  const [index, setIndex] = useState(() => (startItemId ? Math.max(0, frames.findIndex((f) => f.kind === 'item' && f.item.id === startItemId)) : 0));
  const [elapsed, setElapsed] = useState(0);
  const [clipMs, setClipMs] = useState<number | null>(null);
  const [held, setHeld] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [muted, setMuted] = useState(true);
  // The trip's song (owner 2026-11-27): on from the tap that opened the story; off when the browser refuses or the reader turns it off
  const track = findTrack(trip.musicId);
  const [musicOn, setMusicOn] = useState(true);
  const audioRef = useRef<HTMLAudioElement>(null);
  const volumeRafRef = useRef<number>(0);
  // Sound refused without a fresh tap (iPhone, opened after a fetch): the next tap on the story starts it
  const musicBlocked = useRef(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const holdTimer = useRef<number | null>(null);
  const wasHold = useRef(false);
  const elapsedRef = useRef(0);

  const frame = frames[index];
  const isClip = frame.kind === 'item' && frame.item.kind === 'video';
  // A sub-trip with the author's line stays longer, so the line can be read
  const duration = isClip
    ? (clipMs ?? MAX_CLIP_MS)
    : frame.kind === 'part' && frame.part.note
      ? 5000
      : frame.kind === 'item'
        ? photoMs(frame.item.caption, trip.pace)
        : DURATION[frame.kind];
  const paused = held || hidden || jumpOpen || duration === 0;
  const chapterOf = frame.kind === 'item' || frame.kind === 'chapter' ? frame.chapter : null;
  const partOf = frame.kind === 'part' ? frame.part : null;

  const last = frames.length - 1;
  const jumpTo = useCallback((nextIndex: number) => {
    setIndex(Math.min(last, Math.max(0, nextIndex)));
    elapsedRef.current = 0;
    setElapsed(0);
    setClipMs(null);
  }, [last]);

  const go = useCallback(
    (step: number) => {
      setIndex((i) => Math.min(last, Math.max(0, i + step)));
      elapsedRef.current = 0;
      setElapsed(0);
      setClipMs(null);
    },
    [last],
  );

  // Photos and title frames run on a timer; a clip runs on its own time
  useEffect(() => {
    if (paused || isClip) return;
    let raf = 0;
    let lastTick = performance.now();
    const tick = (now: number) => {
      elapsedRef.current += now - lastTick;
      lastTick = now;
      if (elapsedRef.current >= duration) {
        go(1);
        return;
      }
      setElapsed(elapsedRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, isClip, index, duration, go]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (paused) video.pause();
    else video.play().catch(() => undefined);
  }, [paused, index]);

  // Smooth volume ramp for music: gentle fade-in, smooth ducking under clips with sound, and soft wind-down on the end screen
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    cancelAnimationFrame(volumeRafRef.current);
    if (held || hidden || jumpOpen || !musicOn) {
      audio.pause();
      return;
    }
    const target = isClip && !muted ? 0.12 : frame.kind === 'end' ? DEFAULT_MUSIC_VOLUME * 0.45 : DEFAULT_MUSIC_VOLUME;
    const startVol = audio.paused ? 0.02 : audio.volume;
    if (audio.paused) audio.volume = startVol;
    const ramp = () => {
      const begin = performance.now();
      const rampMs = 380;
      const step = (now: number) => {
        const t = Math.min(1, (now - begin) / rampMs);
        audio.volume = Math.max(0, Math.min(1, startVol + (target - startVol) * t));
        if (t < 1) volumeRafRef.current = requestAnimationFrame(step);
      };
      volumeRafRef.current = requestAnimationFrame(step);
    };
    audio.play().then(ramp).catch((error: unknown) => {
      // Opened after a fetch (a Circle), iPhone Safari may refuse sound without a fresh tap: the next tap on the story starts it
      if (error instanceof DOMException && error.name === 'NotAllowedError') musicBlocked.current = true;
      setMusicOn(false);
    });
    return () => cancelAnimationFrame(volumeRafRef.current);
  }, [held, hidden, jumpOpen, musicOn, isClip, muted, frame.kind]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (jumpOpen) setJumpOpen(false);
        else onClose();
      } else if (jumpOpen) return;
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === ' ') {
        e.preventDefault();
        setHeld((h) => !h);
      }
    };
    const onVisibility = () => setHidden(document.hidden);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVisibility);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [go, onClose, jumpOpen]);

  const onPointerDown = () => {
    if (jumpOpen) return;
    if (musicBlocked.current && audioRef.current) {
      musicBlocked.current = false;
      void audioRef.current.play().then(() => setMusicOn(true)).catch(() => undefined);
    }
    wasHold.current = false;
    holdTimer.current = window.setTimeout(() => {
      wasHold.current = true;
      setHeld(true);
    }, HOLD_MS);
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (jumpOpen) return;
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    if (wasHold.current) {
      setHeld(false);
      return;
    }
    if (frame.kind === 'end') return;
    const box = e.currentTarget.getBoundingClientRect();
    go(e.clientX - box.left < box.width * 0.3 ? -1 : 1);
  };
  const onPointerLeave = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    if (wasHold.current) setHeld(false);
  };

  const pictureOf = (f: Frame | undefined): string => {
    if (!f) return '';
    if (f.kind === 'item') return itemPicture(f.item);
    if (f.kind === 'chapter') return f.chapter.items[0] ? itemPicture(f.chapter.items[0]) : coverSrc;
    if (f.kind === 'part') {
      const first = f.part.chapters[0]?.items[0];
      return first ? itemPicture(first) : coverSrc;
    }
    return coverSrc;
  };
  const picture = pictureOf(frame);
  const nextPicture = pictureOf(frames[index + 1]);
  // Photos saved without a size are measured when they load
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const savedRatio = useMemo(() => new Map(trip.items.flatMap((i) => (i.ratio ? [[itemPicture(i), i.ratio] as const] : []))), [trip.items]);
  const ratioOf = (_f: Frame | undefined, src: string) => savedRatio.get(src) ?? measured[src];
  const wide = isWide(ratioOf(frame, picture));

  // Crossfade: the frame that was showing stays underneath while the new one fades in over it
  const plain = (frame.kind === 'item' && !isClip) || frame.kind === 'cover';
  const shownRef = useRef({ src: picture, wide, plain });
  const [under, setUnder] = useState<{ src: string; wide: boolean } | null>(null);
  useLayoutEffect(() => {
    const before = shownRef.current;
    shownRef.current = { src: picture, wide, plain };
    if (!before.src || !before.plain || before.src === picture) return;
    setUnder({ src: before.src, wide: before.wide });
    const timer = window.setTimeout(() => setUnder(null), FADE_MS + 50);
    return () => window.clearTimeout(timer);
    // only when the frame changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  const playState = { animationPlayState: paused ? 'paused' : 'running' } as const;
  const progress = duration ? Math.min(100, (elapsed / duration) * 100) : 100;

  // For long trips (> 24 frames), scope the top progress bars to the current chapter so segments stay thick and legible
  const scopedBars = useMemo(() => {
    if (frames.length <= LONG_TRIP_BAR_LIMIT) {
      return { start: 0, count: frames.length, activeOffset: index };
    }
    const key = frame.chapterKey;
    const start = frames.findIndex((f) => f.chapterKey === key);
    let end = start;
    while (end + 1 < frames.length && frames[end + 1].chapterKey === key) end += 1;
    return { start, count: end - start + 1, activeOffset: index - start };
  }, [frames, frame.chapterKey, index]);

  const stageBg = theme === 'film' ? 'bg-[#191512]' : theme === 'magazine' ? 'bg-[#111318]' : 'bg-slate-900';
  const activeDayNumber = chapterOf ? chapterTargets.findIndex((c) => c.key === `day:${chapterOf.day}`) + 1 : 0;

  return (
    <div role="dialog" aria-modal="true" aria-label={`เรื่องเล่า: ${trip.title}`} className="fixed inset-0 z-[100] flex items-center justify-center bg-black">
      {track && <audio ref={audioRef} src={track.src} loop preload="auto" />}
      <style>{`
        @keyframes trip-zoom-in { from { transform: scale(1) } to { transform: scale(1.09) } }
        @keyframes trip-zoom-out { from { transform: scale(1.09) } to { transform: scale(1.01) } }
        @keyframes trip-pan-right { from { transform: scale(1.1) translateX(-2.2%) } to { transform: scale(1.1) translateX(2.2%) } }
        @keyframes trip-pan-left { from { transform: scale(1.1) translateX(2.2%) } to { transform: scale(1.1) translateX(-2.2%) } }
        @keyframes trip-settle-in { from { transform: scale(0.95) } to { transform: scale(1.01) } }
        @keyframes trip-settle-out { from { transform: scale(1.01) } to { transform: scale(0.96) } }
        @keyframes trip-rise { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: none } }
        @keyframes trip-draw { from { stroke-dashoffset: 1 } to { stroke-dashoffset: 0 } }
        @keyframes trip-fade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes trip-pulse { 0%, 100% { opacity: 0.45; transform: scale(1) } 50% { opacity: 0.1; transform: scale(1.9) } }
        @media (prefers-reduced-motion: reduce) { .trip-motion { animation: none !important } }
      `}</style>

      {picture && (
        <div className="absolute inset-0 hidden overflow-hidden sm:block" aria-hidden>
          <img src={optimizedImage(picture, 640)} alt="" className="size-full scale-110 object-cover opacity-40 blur-2xl" />
        </div>
      )}

      <button
        type="button"
        onClick={() => go(-1)}
        disabled={index === 0}
        aria-label="ก่อนหน้า"
        className="relative mr-4 hidden size-11 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25 disabled:invisible sm:flex"
      >
        <ChevronLeft className="size-5" />
      </button>

      <div className={`relative h-dvh w-full overflow-hidden ${stageBg} sm:aspect-[9/16] sm:h-[min(calc(100dvh-48px),860px)] sm:w-auto sm:rounded-3xl`}>
        <div className="absolute inset-0 select-none" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerLeave={onPointerLeave} onContextMenu={(e) => e.preventDefault()}>
          {under && (
            <div className="absolute inset-0" aria-hidden>
              <Picture src={under.src} wide={under.wide} theme={theme} frameIndex={Math.max(0, index - 1)} />
            </div>
          )}
          <div key={index} className="trip-motion absolute inset-0" style={{ animation: `trip-fade ${FADE_MS}ms ease-out both` }}>
            <FrameView
              trip={trip}
              theme={theme}
              frame={frame}
              frameIndex={index}
              picture={picture}
              wide={wide}
              onMeasure={(ratio) => picture && !(picture in measured) && setMeasured((m) => ({ ...m, [picture]: ratio }))}
              stops={stops}
              distanceKm={distanceKm}
              playState={playState}
              duration={duration}
              videoRef={videoRef}
              muted={muted}
              onClipTime={(current, total) => {
                const ms = Math.min(MAX_CLIP_MS, total * 1000);
                setClipMs(ms);
                setElapsed(Math.min(ms, current * 1000));
              }}
              onClipEnd={() => go(1)}
            />
          </div>
          {theme === 'film' && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{ boxShadow: 'inset 0 0 90px rgba(20, 12, 6, 0.55)' }}
            />
          )}
        </div>
        {nextPicture && nextPicture !== picture && (
          <img src={optimizedImage(nextPicture, STAGE_SIZES)} alt="" aria-hidden className="pointer-events-none absolute size-px opacity-0" />
        )}

        {/* Before the top bar, so the bar and its X stay on top: the end screen covered the X (2026-11-29) */}
        {frame.kind === 'end' && (
          <EndActions
            trip={trip}
            distanceKm={distanceKm}
            actions={actions}
            onReplay={() => jumpTo(0)}
            onJump={(itemId) => {
              const target = frames.findIndex((f) => f.kind === 'item' && f.item.id === itemId);
              if (target >= 0) jumpTo(target);
            }}
          />
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/65 to-transparent px-3 pb-8 pt-[max(12px,env(safe-area-inset-top))]">
          <div className="flex gap-1">
            {Array.from({ length: scopedBars.count }, (_, i) => (
              <span key={`${scopedBars.start}-${i}`} className="h-0.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/30">
                <span
                  className="block h-full bg-white"
                  style={{ width: i < scopedBars.activeOffset ? '100%' : i > scopedBars.activeOffset ? '0%' : `${progress}%` }}
                />
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2.5">
            <Avatar src={trip.author.avatar} name={trip.author.name} size={32} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{trip.author.name}</p>
              {chapterTargets.length > 1 ? (
                <button
                  type="button"
                  onClick={() => setJumpOpen((open) => !open)}
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  aria-expanded={jumpOpen}
                  className="pointer-events-auto -ml-1 mt-0.5 inline-flex max-w-full cursor-pointer items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur transition hover:bg-white/25"
                >
                  <span className="truncate">
                    {chapterOf
                      ? `${chapterOf.label}${chapterOf.title ? ` · ${chapterOf.title}` : ''}`
                      : partOf
                        ? partOf.city
                        : tripTag(trip)}
                  </span>
                  {frames.length > LONG_TRIP_BAR_LIMIT && activeDayNumber > 0 && (
                    <span className="shrink-0 tabular-nums text-white/75">({activeDayNumber}/{chapterTargets.length})</span>
                  )}
                  <ChevronDown className={`size-3.5 shrink-0 transition ${jumpOpen ? 'rotate-180' : ''}`} aria-hidden />
                </button>
              ) : (
                <p className="truncate text-xs text-white/80">
                  {chapterOf ? `${chapterOf.label}${chapterOf.title ? ` · ${chapterOf.title}` : ''}` : partOf ? partOf.city : tripTag(trip)}
                </p>
              )}
            </div>
            {held && <span className="text-xs text-white/75">หยุดไว้</span>}
            {track && !isClip && (
              <button
                type="button"
                onClick={() => setMusicOn((on) => !on)}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                aria-label={musicOn ? 'ปิดเพลง' : 'เปิดเพลง'}
                className="pointer-events-auto flex size-11 cursor-pointer items-center justify-center rounded-full text-white transition hover:bg-white/15"
              >
                {musicOn ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
              </button>
            )}
            {isClip && (
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                aria-label={muted ? 'เปิดเสียง' : 'ปิดเสียง'}
                className="pointer-events-auto flex size-11 cursor-pointer items-center justify-center rounded-full text-white transition hover:bg-white/15"
              >
                {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
              </button>
            )}
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              aria-label="ปิด"
              className="pointer-events-auto flex size-11 cursor-pointer items-center justify-center rounded-full text-white transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {/* Chapter / City jump drawer for multi-day trips */}
        {jumpOpen && (
          <div
            className="absolute inset-0 z-20 flex flex-col justify-end bg-black/55 backdrop-blur-xs"
            onClick={() => setJumpOpen(false)}
          >
            <div
              className="max-h-[70%] overflow-y-auto rounded-t-3xl bg-white p-4 pb-[max(20px,env(safe-area-inset-bottom))] text-slate-900 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-1 pb-3">
                <p className="text-base font-bold text-slate-900">ข้ามไปยังวันในทริป</p>
                <button type="button" onClick={() => setJumpOpen(false)} aria-label="ปิดรายการวัน" className="flex size-9 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
                  <X className="size-4" />
                </button>
              </div>
              <ul className="space-y-1.5">
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setJumpOpen(false);
                      jumpTo(0);
                    }}
                    className={`flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${frame.chapterKey === 'intro' ? 'bg-blue-50 text-[#1D4ED8]' : 'hover:bg-slate-50'}`}
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                      <Compass className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">ปกและเส้นทางของทริป</span>
                      <span className="block text-xs text-slate-500">{thaiDateRange(trip.startsOn, trip.endsOn)}</span>
                    </span>
                  </button>
                </li>
                {chapterTargets.map((target) => {
                  const active = frame.chapterKey === target.key;
                  return (
                    <li key={target.key}>
                      <button
                        type="button"
                        onClick={() => {
                          setJumpOpen(false);
                          jumpTo(target.frameIndex);
                        }}
                        className={`flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${active ? 'bg-blue-50 text-[#1D4ED8]' : 'hover:bg-slate-50'}`}
                      >
                        <span className="relative size-10 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                          {target.thumb && <img src={optimizedImage(target.thumb, 128)} alt="" className="size-full object-cover" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">
                            {target.label}
                            {target.city ? ` · ${target.city}` : ''}
                          </span>
                          <span className="block text-xs text-slate-500">
                            {target.sublabel} · {target.count} โมเมนต์
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => go(1)}
        disabled={index === frames.length - 1}
        aria-label="ถัดไป"
        className="relative ml-4 hidden size-11 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25 disabled:invisible sm:flex"
      >
        <ChevronRight className="size-5" />
      </button>
    </div>
  );
}

/** A photo filling the screen, or a wide one shown whole on its own blurred copy (or framed in Film / Magazine) */
function Picture({
  src,
  wide,
  theme,
  frameIndex,
  alt = '',
  onMeasure,
  motion,
  polaroidFooter,
}: {
  src: string;
  wide: boolean;
  theme: TripTheme;
  frameIndex: number;
  alt?: string;
  onMeasure?: (ratio: number) => void;
  motion?: React.CSSProperties;
  polaroidFooter?: string;
}) {
  const measure = onMeasure
    ? (e: React.SyntheticEvent<HTMLImageElement>) => {
        const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
        if (w && h) onMeasure(w / h);
      }
    : undefined;
  const grade = theme === 'film' ? { filter: 'sepia(0.14) contrast(1.06) saturate(1.08)' } : theme === 'magazine' ? { filter: 'contrast(1.05) saturate(0.95)' } : undefined;

  if (!wide) {
    return (
      <div className={motion ? 'trip-motion absolute inset-0' : 'absolute inset-0'} style={motion}>
        <img src={optimizedImage(src, STAGE_SIZES)} alt={alt} onLoad={measure} style={grade} className="size-full object-cover" />
      </div>
    );
  }

  if (theme === 'film') {
    const tilt = frameIndex % 2 === 0 ? '-rotate-[0.7deg]' : 'rotate-[0.7deg]';
    return (
      <>
        <img src={optimizedImage(src, 640)} alt="" aria-hidden style={grade} className="absolute inset-0 size-full scale-110 object-cover opacity-45 blur-2xl" />
        <div className="absolute inset-0 bg-[#191512]/55" />
        <div className="absolute inset-x-4 top-[44%] -translate-y-1/2">
          <div className={`trip-motion ${tilt}`} style={motion}>
            <div className="rounded-xl bg-[#FAF7F2] p-2.5 pb-6 shadow-2xl">
              <img src={optimizedImage(src, STAGE_SIZES)} alt={alt} onLoad={measure} style={grade} className="w-full rounded-md" />
              {polaroidFooter && (
                <p className="mt-2.5 truncate text-center text-xs font-medium tracking-wide text-[#5C4E42]">{polaroidFooter}</p>
              )}
            </div>
          </div>
        </div>
      </>
    );
  }

  if (theme === 'magazine') {
    return (
      <>
        <img src={optimizedImage(src, 640)} alt="" aria-hidden style={grade} className="absolute inset-0 size-full scale-110 object-cover opacity-35 blur-2xl" />
        <div className="absolute inset-0 bg-[#111318]/65" />
        <div className="absolute inset-x-3 top-[44%] -translate-y-1/2">
          <div className={motion ? 'trip-motion' : ''} style={motion}>
            <img src={optimizedImage(src, STAGE_SIZES)} alt={alt} onLoad={measure} style={grade} className="w-full rounded-lg ring-1 ring-white/25 shadow-2xl" />
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <img src={optimizedImage(src, 640)} alt="" aria-hidden className="absolute inset-0 size-full scale-110 object-cover opacity-60 blur-2xl" />
      <div className="absolute inset-0 bg-black/35" />
      <div className={motion ? 'trip-motion absolute inset-x-0 top-[44%] -translate-y-1/2' : 'absolute inset-x-0 top-[44%] -translate-y-1/2'}>
        <div style={motion}>
          <img src={optimizedImage(src, STAGE_SIZES)} alt={alt} onLoad={measure} className="w-full shadow-2xl" />
        </div>
      </div>
    </>
  );
}

function FrameView({
  trip,
  theme,
  frame,
  frameIndex,
  picture,
  wide,
  onMeasure,
  stops,
  distanceKm,
  playState,
  duration,
  videoRef,
  muted,
  onClipTime,
  onClipEnd,
}: {
  trip: TripView;
  theme: TripTheme;
  frame: Frame;
  frameIndex: number;
  picture: string;
  wide: boolean;
  onMeasure: (ratio: number) => void;
  stops: TripStop[];
  distanceKm: number;
  playState: React.CSSProperties;
  duration: number;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  muted: boolean;
  onClipTime: (current: number, total: number) => void;
  onClipEnd: () => void;
}) {
  const rise = (delay = 0): React.CSSProperties => ({ animation: `trip-rise 360ms ease-out ${delay}ms both`, ...playState });
  const blurred = picture ? <img src={optimizedImage(picture, 640)} alt="" className="absolute inset-0 size-full scale-110 object-cover blur-md" /> : null;

  if (frame.kind === 'route') {
    const drawMs = 3200;
    const d = routePath(stops);
    return (
      <div className="absolute inset-0">
        {blurred}
        <div className={`absolute inset-0 ${theme === 'film' ? 'bg-[#1A1410]/78' : 'bg-slate-950/75'}`} />
        <div className="absolute inset-x-0 top-24 px-6 text-white">
          <p className="trip-motion text-xs font-semibold tracking-wider text-white/70" style={rise()}>
            เส้นทางของทริป{distanceKm > 0 ? ` · ราว ${distanceKm.toLocaleString()} กม.` : ''}
          </p>
          <p className="trip-motion mt-1.5 text-2xl font-bold leading-snug" style={rise(80)}>
            {stops.map((p) => p.name).join(' → ')}
          </p>
        </div>
        <svg viewBox="-12 -12 124 124" className="absolute inset-x-5 top-1/2 aspect-square -translate-y-[38%]" aria-hidden>
          {/* Subtle travel-map graticule lines */}
          {[20, 50, 80].map((v) => (
            <g key={v} stroke="white" strokeOpacity={0.07} strokeWidth={0.4}>
              <line x1={-6} y1={v} x2={106} y2={v} />
              <line x1={v} y1={-6} x2={v} y2={106} />
            </g>
          ))}
          <path d={d} fill="none" stroke="white" strokeOpacity={0.22} strokeWidth={0.9} strokeDasharray="1.8 2.4" />
          <path
            className="trip-motion"
            d={d}
            pathLength={1}
            fill="none"
            stroke={theme === 'film' ? '#FDE68A' : 'white'}
            strokeWidth={1.4}
            strokeLinecap="round"
            strokeDasharray={1}
            style={{ strokeDashoffset: 0, animation: `trip-draw ${drawMs}ms ease-in-out both`, ...playState }}
          />
          {stops.map((p, i) => {
            const delay = (drawMs / Math.max(1, stops.length - 1)) * i;
            const labelLeft = p.x > 60;
            return (
              <g key={`${p.name}-${i}`} className="trip-motion" style={{ animation: `trip-fade 300ms ease-out ${delay}ms both`, ...playState }}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={4.2}
                  fill={theme === 'film' ? '#FDE68A' : 'white'}
                  opacity={0.25}
                />
                <circle cx={p.x} cy={p.y} r={2.8} fill="white" />
                <circle cx={p.x} cy={p.y} r={1.3} fill={theme === 'film' ? '#B45309' : '#4A7C59'} />
                <text x={labelLeft ? p.x - 4.8 : p.x + 4.8} y={p.y + 1.6} textAnchor={labelLeft ? 'end' : 'start'} fontSize={5.2} fontWeight={700} fill="white">
                  {i + 1}. {p.name}
                </text>
              </g>
            );
          })}
          {/* Animated traveler beacon gliding smoothly along the exact route path */}
          {d && (
            <circle r={2.2} fill={theme === 'film' ? '#FDE68A' : '#60A5FA'}>
              <animateMotion dur={`${drawMs}ms`} fill="freeze" path={d} />
            </circle>
          )}
        </svg>
        <div className="absolute inset-x-6 bottom-[max(36px,env(safe-area-inset-bottom))] flex items-center justify-between border-t border-white/15 pt-4 text-xs text-white/75">
          <span>{stops.length} เมือง</span>
          <span>{thaiDateRange(trip.startsOn, trip.endsOn)}</span>
        </div>
      </div>
    );
  }

  if (frame.kind === 'end') {
    return (
      <div className="absolute inset-0">
        {blurred}
        <div className={`absolute inset-0 ${theme === 'film' ? 'bg-[#191512]/78' : 'bg-black/72'}`} />
      </div>
    );
  }

  const motionName = wide ? WIDE_MOTIONS[frameIndex % WIDE_MOTIONS.length] : FULL_MOTIONS[frameIndex % FULL_MOTIONS.length];
  const zoom: React.CSSProperties = { animation: `${motionName} ${duration + 600}ms ease-out both`, ...playState };
  const item = frame.kind === 'item' ? frame.item : null;
  const polaroidFooter =
    frame.kind === 'item'
      ? [frame.item.city || frame.chapter.title, trip.hideTimes ? frame.chapter.label : `${frame.chapter.label} · ${timeOf(frame.item.takenLocal)}`].filter(Boolean).join(' · ')
      : undefined;

  return (
    <div className="absolute inset-0">
      {item?.kind === 'video' ? (
        <video
          ref={videoRef}
          src={safeImageSrc(item.mediaUrl)}
          poster={item.posterUrl ? optimizedImage(item.posterUrl, STAGE_SIZES) : undefined}
          className="absolute inset-0 size-full object-cover"
          autoPlay
          playsInline
          muted={muted}
          onTimeUpdate={(e) => onClipTime(e.currentTarget.currentTime, e.currentTarget.duration || 0)}
          onEnded={onClipEnd}
          onError={onClipEnd}
        />
      ) : (
        picture && (
          <Picture
            src={picture}
            wide={wide}
            theme={theme}
            frameIndex={frameIndex}
            alt={item?.caption || trip.title}
            onMeasure={onMeasure}
            motion={zoom}
            polaroidFooter={polaroidFooter}
          />
        )
      )}

      {frame.kind === 'cover' && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/88 via-black/55 to-transparent px-6 pb-[max(40px,env(safe-area-inset-bottom))] pt-36 text-white">
          {theme === 'magazine' ? (
            <div className="trip-motion mb-3 flex items-center gap-3 text-xs font-semibold tracking-wider text-white/80" style={rise()}>
              <span>{tripTag(trip)}</span>
              <span className="h-px flex-1 bg-white/30" aria-hidden />
              <span>{thaiDateRange(trip.startsOn, trip.endsOn)}</span>
            </div>
          ) : (
            <span
              className={`trip-motion inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${theme === 'film' ? 'bg-[#FAF7F2] text-[#2C241E]' : 'bg-white text-slate-900'}`}
              style={rise()}
            >
              <span className={`size-1.5 rounded-full ${theme === 'film' ? 'bg-[#B45309]' : 'bg-[#E11D48]'}`} aria-hidden />
              {tripTag(trip)}
            </span>
          )}
          <h2 className={`trip-motion mt-3 font-bold leading-tight tracking-tight ${theme === 'magazine' ? 'text-4xl' : 'text-3xl'} ${theme === 'film' ? 'text-[#FAF7F2]' : 'text-white'}`} style={rise(80)}>
            {trip.title}
          </h2>
          {theme !== 'magazine' && (
            <p className="trip-motion mt-2 text-sm text-white/80" style={rise(160)}>
              {thaiDateRange(trip.startsOn, trip.endsOn)}
              {distanceKm > 0 ? ` · ${distanceKm.toLocaleString()} กม.` : ''}
            </p>
          )}
          {findTrack(trip.musicId) && (
            <p className="trip-motion mt-2 flex items-center gap-1.5 text-xs text-white/75" style={rise(180)}>
              <Music className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{findTrack(trip.musicId)!.title} · {findTrack(trip.musicId)!.artist}</span>
            </p>
          )}
          {trip.intro && <p className="trip-motion mt-3 max-w-prose text-sm leading-relaxed text-white/90" style={rise(200)}>{trip.intro}</p>}
          {trip.withPeople.length > 0 && (
            <div className="trip-motion mt-5 flex items-center gap-3" style={rise(240)}>
              <div className="flex -space-x-2">
                {[trip.author, ...trip.withPeople].slice(0, 6).map((p) => <Avatar key={p.id} src={p.avatar} name={p.name} size={28} />)}
              </div>
              <p className="min-w-0 truncate text-sm text-white/90">
                {trip.author.name} กับ {trip.withPeople.map((p) => p.name).join(' ')}
              </p>
            </div>
          )}
        </div>
      )}

      {frame.kind === 'part' && (
        <div className={`absolute inset-0 flex flex-col items-center justify-center px-6 text-center text-white ${theme === 'film' ? 'bg-[#191512]/65' : 'bg-black/58'}`}>
          <p className="trip-motion text-xs font-semibold tracking-wider text-white/75" style={rise()}>
            {theme === 'magazine' ? `PART 0${frame.part.number} / 0${frame.of}` : `ทริปย่อย ${frame.part.number} จาก ${frame.of}`}
          </p>
          <p className={`trip-motion mt-2 text-4xl font-bold tracking-tight ${theme === 'film' ? 'text-[#FAF7F2]' : 'text-white'}`} style={rise(80)}>
            {frame.part.city || 'ระหว่างทาง'}
          </p>
          <p className="trip-motion mt-2 text-sm tabular-nums text-white/75" style={rise(160)}>
            {daysBetween(frame.part.from, frame.part.to) + 1} วัน · {frame.part.from === frame.part.to ? thaiShortDate(frame.part.from) : `${thaiShortDate(frame.part.from)} – ${thaiShortDate(frame.part.to)}`}
          </p>
          {frame.part.note && <p className="trip-motion mt-5 max-w-sm text-lg leading-relaxed text-white" style={rise(260)}>{frame.part.note}</p>}
        </div>
      )}

      {frame.kind === 'chapter' && (
        <div className={`absolute inset-0 flex flex-col items-center justify-center px-6 text-center text-white ${theme === 'film' ? 'bg-[#191512]/65' : 'bg-black/58'}`}>
          {theme === 'magazine' ? (
            <>
              <p className="trip-motion text-xs font-semibold tracking-widest text-white/70" style={rise()}>
                {thaiShortDate(frame.chapter.day)} · {frame.chapter.items.length} โมเมนต์
              </p>
              <p className="trip-motion mt-2 text-5xl font-bold tabular-nums tracking-tight" style={rise(80)}>
                {frame.chapter.label}
              </p>
              {frame.chapter.title && (
                <p className="trip-motion mt-2 border-t border-white/25 pt-2 text-lg font-semibold text-white/90" style={rise(150)}>
                  {frame.chapter.title}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="trip-motion text-sm text-white/80" style={rise()}>{frame.inPart ? frame.chapter.title : frame.chapter.label}</p>
              <p className={`trip-motion mt-1 text-4xl font-bold tracking-tight ${theme === 'film' ? 'text-[#FAF7F2]' : 'text-white'}`} style={rise(80)}>
                {frame.inPart ? frame.chapter.label : frame.chapter.title || thaiShortDate(frame.chapter.day)}
              </p>
              <p className="trip-motion mt-2 text-sm text-white/75" style={rise(160)}>
                {frame.inPart ? `${thaiShortDate(frame.chapter.day)} · ` : ''}{frame.chapter.items.length} โมเมนต์
              </p>
            </>
          )}
        </div>
      )}

      {frame.kind === 'item' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-5 pb-[max(32px,env(safe-area-inset-bottom))] pt-28 text-white">
          {(frame.item.city || frame.chapter.title) && !(theme === 'film' && wide) && (
            <div className="trip-motion" style={rise()}>
              <PlacePill name={frame.item.city || frame.chapter.title} theme={theme} />
            </div>
          )}
          {frame.item.caption && (
            <p className={`trip-motion mt-3 line-clamp-4 max-w-prose text-base leading-relaxed ${theme === 'film' ? 'text-[#FAF7F2]' : 'text-white'}`} style={rise(80)}>
              {frame.item.caption}
            </p>
          )}
          {!(theme === 'film' && wide) && (
            <p className={`trip-motion mt-1.5 text-xs tabular-nums text-white/75 ${theme === 'magazine' ? 'border-t border-white/20 pt-2' : ''}`} style={rise(140)}>
              {trip.hideTimes ? frame.chapter.label : `${frame.chapter.label} · ${timeOf(frame.item.takenLocal)}`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const MOSAIC_MAX = 30;

function EndActions({ trip, distanceKm, actions, onReplay, onJump }: { trip: TripView; distanceKm: number; actions: TripPlayerActions; onReplay: () => void; onJump: (itemId: string) => void }) {
  const { cities, countries } = tripPlaces(trip);
  const days = tripLength(trip);
  const stats = [
    days > 1 ? { value: days.toLocaleString(), label: 'วัน' } : null,
    countries.length > 1 ? { value: countries.length.toLocaleString(), label: 'ประเทศ' } : null,
    cities.length ? { value: cities.length.toLocaleString(), label: 'เมือง' } : null,
    distanceKm > 0 ? { value: distanceKm.toLocaleString(), label: 'กม.' } : null,
    { value: visibleItems(trip).length.toLocaleString(), label: 'โมเมนต์' },
    trip.withPeople.length ? { value: trip.withPeople.length.toLocaleString(), label: 'เพื่อนที่ไปด้วย' } : null,
  ].filter((s): s is { value: string; label: string } => s !== null).slice(0, 4);
  const stop = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onPointerUp: (e: React.PointerEvent) => e.stopPropagation() };
  const anim = (delay: number) => ({ animation: `trip-rise 350ms ease-out ${delay}ms both` });

  // The whole trip at a glance (owner 2026-11-26): every moment as a small picture, a long trip sampled evenly
  const items = visibleItems(trip);
  const shown = items.length <= MOSAIC_MAX ? items : Array.from({ length: MOSAIC_MAX }, (_, i) => items[Math.round((i * (items.length - 1)) / (MOSAIC_MAX - 1))]);
  const more = items.length - shown.length;
  const columns = shown.length <= 4 ? 2 : shown.length <= 9 ? 3 : shown.length <= 16 ? 4 : 5;
  const like = trip.status === 'published' ? actions.like : undefined;
  const [note, setNote] = useState<string | null>(null);

  return (
    <div className="absolute inset-0 flex flex-col px-5 pb-[max(28px,env(safe-area-inset-bottom))] pt-24 text-white" {...stop}>
      <ul className="grid min-h-0 flex-1 content-end gap-1 overflow-hidden" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {shown.map((item, i) => (
          <li key={item.id} className="trip-motion" style={{ animation: `trip-fade 300ms ease-out ${Math.min(i * 40, 1200)}ms both` }}>
            <button type="button" onClick={() => onJump(item.id)} aria-label={`ดูรูป${item.caption ? ` ${item.caption}` : ''}`} className="relative block aspect-square w-full cursor-pointer overflow-hidden rounded-lg bg-white/10">
              <img src={optimizedImage(itemPicture(item), 256)} alt="" className="size-full object-cover transition duration-300 hover:scale-105" />
              {more > 0 && i === shown.length - 1 && <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-sm font-semibold tabular-nums">+{more}</span>}
            </button>
          </li>
        ))}
      </ul>

      <p className="trip-motion mt-5 text-sm text-white/75" style={anim(200)}>จบเรื่องนี้แล้ว</p>
      <h2 className="trip-motion mt-1 text-2xl font-bold leading-tight" style={anim(260)}>{trip.title}</h2>

      <dl className="trip-motion mt-3 flex flex-wrap gap-x-5 gap-y-1" style={anim(320)}>
        {stats.map((s) => (
          <div key={s.label} className="flex items-baseline gap-1.5">
            <dd className="text-xl font-bold tabular-nums">{s.value}</dd>
            <dt className="text-sm text-white/75">{s.label}</dt>
          </div>
        ))}
      </dl>

      {cities.length > 1 && (
        <p className="trip-motion mt-3 flex items-start gap-2 text-sm text-white/90" style={anim(380)}>
          <Footprints className="mt-0.5 size-4 shrink-0 text-white/80" aria-hidden />
          <span>{cities.join(' → ')}</span>
        </p>
      )}

      {actions.onPublish && (
        <button
          type="button"
          onClick={actions.onPublish}
          className="trip-motion mt-5 w-full cursor-pointer whitespace-nowrap rounded-full bg-[#2563EB] py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8] active:scale-[0.98]"
          style={anim(440)}
        >
          เผยแพร่เลย
        </button>
      )}
      {actions.onFollow && (
        <button
          type="button"
          onClick={actions.onFollow}
          className="mt-5 w-full cursor-pointer whitespace-nowrap rounded-full bg-[#2563EB] py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8] active:scale-[0.98]"
        >
          {days > 1 ? 'ไปตามรอยทริปนี้' : 'ชวนเพื่อนไปแบบนี้บ้าง'}
        </button>
      )}
      {actions.onStart && (
        <button
          type="button"
          onClick={actions.onStart}
          className="trip-motion mt-5 w-full cursor-pointer whitespace-nowrap rounded-full bg-[#2563EB] py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8] active:scale-[0.98]"
          style={anim(440)}
        >
          เล่าความทรงจำของฉัน
        </button>
      )}
      {note && <p className="mt-3 text-center text-sm text-white/85" role="status">{note}</p>}
      <div className={`flex flex-wrap gap-2.5 ${actions.onFollow || actions.onPublish || actions.onStart ? 'mt-3' : 'mt-5'}`}>
        {like && (
          <TripLikeButton
            trip={trip}
            dark
            onChange={like.onChange}
            chrome={{ isLoggedIn: like.isLoggedIn, requireLogin: like.requireLogin, showToast: setNote }}
          />
        )}
        {actions.onVideo && (
          <button type="button" onClick={actions.onVideo} className="flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white/15 px-3 py-3 text-sm font-medium text-white backdrop-blur transition hover:bg-white/25">
            <Clapperboard className="size-4 shrink-0" aria-hidden /> คลิปสั้น
          </button>
        )}
        {actions.onShare && (
          <button type="button" onClick={actions.onShare} className="flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white/15 px-3 py-3 text-sm font-medium text-white backdrop-blur transition hover:bg-white/25">
            <Share2 className="size-4 shrink-0" aria-hidden /> แชร์
          </button>
        )}
        <button type="button" onClick={onReplay} className="flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white/15 px-3 py-3 text-sm font-medium text-white backdrop-blur transition hover:bg-white/25">
          <RotateCcw className="size-4 shrink-0" aria-hidden /> ดูอีกครั้ง
        </button>
      </div>
    </div>
  );
}
