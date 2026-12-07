'use client';
/* eslint-disable @next/next/no-img-element -- member photos load their phone-made small copy through optimizedImage, not the paid image optimizer */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Compass, Footprints, Loader2, Music, Plane, RotateCcw, Share2, Volume2, VolumeX, X } from 'lucide-react';
import { buildFrames, CLIP_STORY_MS, frameDurations, frameItems, frameOfItem, MAX_CLIP_MS, partDays, type Frame, type GroupFrame, type Opener } from './storyFrames';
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
  tripCover,
  tripLength,
  tripPlaces,
  tripStops,
  tripTag,
  visibleItems,
  type TripTheme,
  type TripItemView,
  type TripStop,
  type TripView,
} from '@/lib/trips/story';

/**
 * The trip story player (docs/TRIPS_PLAN.md): full-screen cinematic frames, cut by components/trips/storyFrames.ts:
 * cover → each city's photos, single or grouped, with a short map frame at each move → end. Supports 3 visual themes
 * (classic, film, magazine), varied Ken Burns motion and transitions, smooth music ducking/fading, and a day jumper.
 * A photo frame starts its time only once its picture is on screen (BE-542): the phone's small copy shows first and the
 * sharp one fades in over it, and the next frames' pictures load ahead.
 */

interface ChapterTarget {
  key: string;
  frameIndex: number;
  label: string;
  sublabel: string;
  city: string;
  count: number;
  thumb: string;
}

const HOLD_MS = 180;
const STAGE_SIZES = 1080;
/** The phone's small copy (lib/media/uploadPhoto.ts): what a frame waits for before its time runs */
const QUICK_SIZE = 640;
/** One frame melts into the next (owner 2026-11-27) instead of a hard cut */
const FADE_MS = 420;
const LONG_TRIP_BAR_LIMIT = 24;
/** Frames whose pictures load ahead */
const LOAD_AHEAD = 3;
/** A frame whose picture has not come stops waiting after this, so a dead link never holds the story */
const WAIT_AT_MOST_MS = 8000;
/** Only after this does a waiting frame show it is loading */
const SPINNER_AFTER_MS = 400;

/**
 * Not close to the tall screen's shape: shown whole on its own blurred copy (or framed in Film/Magazine), not cropped.
 */
const isWide = (ratio: number | undefined) => typeof ratio === 'number' && ratio > 0.7;

/** The pictures a frame shows, in the order they appear */
const picturesOf = (frame: Frame | undefined, coverSrc: string): string[] => {
  if (!frame) return [];
  if (frame.kind === 'cover' || frame.kind === 'end') return coverSrc ? [coverSrc] : [];
  if (frame.kind === 'move') {
    const first = frame.to.chapters[0]?.items[0];
    return first ? [itemPicture(first)] : [];
  }
  return frameItems(frame).map(itemPicture);
};

/** How a frame comes in: a burst cuts straight in, groups slide, single photos alternate a fade and a soft zoom */
function entranceOf(frame: Frame, index: number): string {
  if (frame.kind === 'burst') return 'none';
  if (frame.kind === 'stack' || frame.kind === 'trio') return `trip-slide ${FADE_MS}ms ease-out both`;
  if (frame.kind === 'item' && index % 3 === 2) return `trip-zoom-fade ${FADE_MS + 80}ms ease-out both`;
  return `trip-fade ${FADE_MS}ms ease-out both`;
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
    return buildFrames(parts, cover && cover.kind !== 'video' && others ? cover.id : undefined, { hideTimes: trip.hideTimes });
  }, [cover, parts, trip.hideTimes]);
  const durations = useMemo(() => frameDurations(frames, trip.pace, Boolean(trip.intro)), [frames, trip.pace, trip.intro]);
  const coverSrc = cover ? itemPicture(cover) : '';

  // Jumpable days / cities for long trips (e.g. a 10-day multi-city journey)
  const chapterTargets = useMemo<ChapterTarget[]>(() => {
    const out: ChapterTarget[] = [];
    const seen = new Set<string>();
    frames.forEach((f, idx) => {
      if (f.kind === 'cover' || f.kind === 'end' || seen.has(f.chapterKey)) return;
      seen.add(f.chapterKey);
      const ch = f.chapter;
      const firstItem = ch.items[0];
      out.push({
        key: f.chapterKey,
        frameIndex: idx,
        label: ch.label,
        sublabel: thaiShortDate(ch.day),
        city: ch.title,
        count: ch.items.length,
        thumb: firstItem ? itemPicture(firstItem) : coverSrc,
      });
    });
    return out;
  }, [frames, coverSrc]);

  const [index, setIndex] = useState(() => (startItemId ? Math.max(0, frameOfItem(frames, startItemId)) : 0));
  const [elapsed, setElapsed] = useState(0);
  const [clipMs, setClipMs] = useState<number | null>(null);
  // The reader asked for the whole clip, not only its first CLIP_STORY_MS
  const [fullClip, setFullClip] = useState(false);
  const [clipLengthMs, setClipLengthMs] = useState(0);
  const clipDoneAt = useRef(-1);
  // The frame whose pictures are on screen (its small copies at least), and whether it has waited long enough to say so
  const [readyAt, setReadyAt] = useState(-1);
  const [slowAt, setSlowAt] = useState(-1);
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
  const duration = isClip ? (clipMs ?? MAX_CLIP_MS) : durations[index];
  // Photo frames wait for their pictures; the map frame and the end need none
  const needsPictures = frame.kind === 'cover' || frame.kind === 'stack' || frame.kind === 'trio' || frame.kind === 'burst' || (frame.kind === 'item' && !isClip);
  const framePictures = picturesOf(frame, coverSrc);
  const pictureKey = needsPictures ? framePictures.join('|') : '';
  const waiting = Boolean(pictureKey) && readyAt !== index;
  const paused = held || hidden || jumpOpen || duration === 0 || waiting;
  const chapterOf = frame.kind === 'cover' || frame.kind === 'end' ? null : frame.chapter;
  const partOf = frame.kind === 'move' ? frame.to : null;

  const last = frames.length - 1;
  const restart = useCallback(() => {
    elapsedRef.current = 0;
    setElapsed(0);
    setClipMs(null);
    setFullClip(false);
    setClipLengthMs(0);
  }, []);
  const jumpTo = useCallback((nextIndex: number) => {
    setIndex(Math.min(last, Math.max(0, nextIndex)));
    restart();
  }, [last, restart]);

  const go = useCallback(
    (step: number) => {
      setIndex((i) => Math.min(last, Math.max(0, i + step)));
      restart();
    },
    [last, restart],
  );

  // The frame's pictures (their small copies, which come quickly) must be there before its time runs; a frame still
  // waiting after SPINNER_AFTER_MS says it is loading, and one that never loads goes on after WAIT_AT_MOST_MS
  useEffect(() => {
    if (!pictureKey) return;
    let live = true;
    const done = () => live && setReadyAt(index);
    const spinner = window.setTimeout(() => live && setSlowAt(index), SPINNER_AFTER_MS);
    const giveUp = window.setTimeout(done, WAIT_AT_MOST_MS);
    Promise.all(
      pictureKey.split('|').map(
        (src) =>
          new Promise<void>((resolve) => {
            const img = new window.Image();
            img.onload = () => resolve();
            img.onerror = () => resolve();
            img.src = optimizedImage(src, QUICK_SIZE);
          }),
      ),
    ).then(done);
    return () => {
      live = false;
      window.clearTimeout(spinner);
      window.clearTimeout(giveUp);
    };
  }, [pictureKey, index]);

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
      // Paused again before it began (a quick hold, the day list): not a refusal, so the song stays on
      if (error instanceof DOMException && error.name === 'AbortError') return;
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

  const picture = framePictures[0] ?? coverSrc;
  // The next frames' pictures, sharp and small, load while this one plays
  const ahead = [...new Set(frames.slice(index + 1, index + 1 + LOAD_AHEAD).flatMap((f) => picturesOf(f, coverSrc)))].filter((src) => !framePictures.includes(src));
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
  const activeDayNumber = chapterOf ? chapterTargets.findIndex((c) => c.key === frame.chapterKey) + 1 : 0;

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
        @keyframes trip-travel { from { stroke-dashoffset: 0 } to { stroke-dashoffset: -1 } }
        @keyframes trip-fade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes trip-slide { from { opacity: 0; transform: translateX(7%) } to { opacity: 1; transform: none } }
        @keyframes trip-zoom-fade { from { opacity: 0; transform: scale(1.06) } to { opacity: 1; transform: none } }
        @keyframes trip-spin { to { transform: rotate(360deg) } }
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
          <div key={index} className="trip-motion absolute inset-0" style={{ animation: entranceOf(frame, index) }}>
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
              elapsed={elapsed}
              videoRef={videoRef}
              muted={muted}
              onClipTime={(current, total) => {
                // A clip plays its first CLIP_STORY_MS in the story, unless the reader asked for all of it
                const ms = Math.min(fullClip ? MAX_CLIP_MS : CLIP_STORY_MS, total * 1000);
                setClipMs(ms);
                setClipLengthMs(total * 1000);
                setElapsed(Math.min(ms, current * 1000));
                if (total > 0 && current * 1000 >= ms && clipDoneAt.current !== index) {
                  clipDoneAt.current = index;
                  go(1);
                }
              }}
              onClipEnd={() => {
                if (clipDoneAt.current === index) return;
                clipDoneAt.current = index;
                go(1);
              }}
            />
          </div>
          {waiting && slowAt === index && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center" role="status" aria-label="กำลังโหลดรูป">
              <Loader2 className="size-8 text-white/85 drop-shadow" style={{ animation: 'trip-spin 0.9s linear infinite' }} aria-hidden />
            </div>
          )}
          {isClip && !fullClip && clipLengthMs > CLIP_STORY_MS + 500 && (
            <button
              type="button"
              onClick={() => {
                setFullClip(true);
                setClipMs(Math.min(MAX_CLIP_MS, clipLengthMs));
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              className="absolute bottom-[max(28px,env(safe-area-inset-bottom))] right-4 z-10 inline-flex min-h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-white/20 px-4 text-sm font-medium text-white backdrop-blur transition hover:bg-white/30"
            >
              ดูทั้งคลิป
            </button>
          )}
          {theme === 'film' && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{ boxShadow: 'inset 0 0 90px rgba(20, 12, 6, 0.55)' }}
            />
          )}
        </div>
        {ahead.map((src) => (
          <span key={src} aria-hidden>
            <img src={optimizedImage(src, QUICK_SIZE)} alt="" className="pointer-events-none absolute size-px opacity-0" />
            <img src={optimizedImage(src, STAGE_SIZES)} alt="" className="pointer-events-none absolute size-px opacity-0" />
          </span>
        ))}

        {/* Before the top bar, so the bar and its X stay on top: the end screen covered the X (2026-11-29) */}
        {frame.kind === 'end' && (
          <EndActions
            trip={trip}
            distanceKm={distanceKm}
            actions={actions}
            onReplay={() => jumpTo(0)}
            onJump={(itemId) => {
              const target = frameOfItem(frames, itemId);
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
                  className="pointer-events-auto relative -ml-1 mt-0.5 inline-flex after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] max-w-full cursor-pointer items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur transition hover:bg-white/25"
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
                <button type="button" onClick={() => setJumpOpen(false)} aria-label="ปิดรายการวัน" className="flex size-11 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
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
                      <span className="block truncate text-sm font-semibold">ปกของทริป</span>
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

/** The colour grade a theme gives every picture */
const gradeOf = (theme: TripTheme): React.CSSProperties | undefined =>
  theme === 'film' ? { filter: 'sepia(0.14) contrast(1.06) saturate(1.08)' } : theme === 'magazine' ? { filter: 'contrast(1.05) saturate(0.95)' } : undefined;

/**
 * A picture filling its box: the phone's small copy at once, the sharp one fading in over it when it has loaded (BE-542),
 * so a slow network shows a softer photo instead of nothing
 */
function Sharp({ src, alt = '', style, onLoad }: { src: string; alt?: string; style?: React.CSSProperties; onLoad?: (e: React.SyntheticEvent<HTMLImageElement>) => void }) {
  const quick = optimizedImage(src, QUICK_SIZE);
  const sharp = optimizedImage(src, STAGE_SIZES);
  const [loaded, setLoaded] = useState(false);
  if (quick === sharp) return <img src={sharp} alt={alt} onLoad={onLoad} style={style} className="absolute inset-0 size-full object-cover" />;
  return (
    <>
      <img src={quick} alt="" aria-hidden style={style} className="absolute inset-0 size-full object-cover" />
      <img
        src={sharp}
        alt={alt}
        onLoad={(e) => {
          setLoaded(true);
          onLoad?.(e);
        }}
        style={style}
        className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </>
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
  const grade = gradeOf(theme);

  if (!wide) {
    return (
      <div className={motion ? 'trip-motion absolute inset-0' : 'absolute inset-0'} style={motion}>
        <Sharp src={src} alt={alt} onLoad={measure} style={grade} />
      </div>
    );
  }

  if (theme === 'film') {
    const tilt = frameIndex % 2 === 0 ? '-rotate-[0.7deg]' : 'rotate-[0.7deg]';
    return (
      <>
        <img src={optimizedImage(src, QUICK_SIZE)} alt="" aria-hidden style={grade} className="absolute inset-0 size-full scale-110 object-cover opacity-45 blur-2xl" />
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
        <img src={optimizedImage(src, QUICK_SIZE)} alt="" aria-hidden style={grade} className="absolute inset-0 size-full scale-110 object-cover opacity-35 blur-2xl" />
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
      <img src={optimizedImage(src, QUICK_SIZE)} alt="" aria-hidden className="absolute inset-0 size-full scale-110 object-cover opacity-60 blur-2xl" />
      <div className="absolute inset-0 bg-black/35" />
      <div className="absolute inset-x-0 top-[44%] -translate-y-1/2">
        <div className={motion ? 'trip-motion' : ''} style={motion}>
          <img src={optimizedImage(src, STAGE_SIZES)} alt={alt} onLoad={measure} className="w-full shadow-2xl" />
        </div>
      </div>
    </>
  );
}

type Rise = (delay?: number) => React.CSSProperties;

/** A city's or a day's name over the first photo that opens it, in place of a title frame of its own (BE-542) */
function OpenerText({ opener, theme, rise }: { opener: Opener; theme: TripTheme; rise: Rise }) {
  return (
    <div className={`mb-3 ${theme === 'magazine' ? 'border-b border-white/25 pb-3' : ''}`}>
      <p className={`trip-motion text-3xl font-bold leading-tight tracking-tight ${theme === 'film' ? 'text-[#FAF7F2]' : 'text-white'}`} style={rise()}>
        {opener.title}
      </p>
      <p className="trip-motion mt-1 text-sm tabular-nums text-white/80" style={rise(80)}>
        {opener.sub}
      </p>
      {opener.note && (
        <p className="trip-motion mt-2 max-w-sm text-base leading-relaxed text-white" style={rise(160)}>
          {opener.note}
        </p>
      )}
    </div>
  );
}

/** The day and time under a photo; with an opener above, the day is already said */
function whenLine(chapterLabel: string, takenLocal: string, hideTimes: boolean, opened: boolean): string {
  if (opened) return hideTimes ? '' : `${timeOf(takenLocal)} น.`;
  return hideTimes ? chapterLabel : `${chapterLabel} · ${timeOf(takenLocal)}`;
}

/**
 * Photos from one moment in one frame: two square or wide ones one above the other, three as one large and two small,
 * or a quick run of shots as a flip book that moves with the frame's time (so holding the screen holds it too)
 */
function GroupView({ frame, theme, elapsed, duration, playState, hideTimes, rise }: { frame: GroupFrame; theme: TripTheme; elapsed: number; duration: number; playState: React.CSSProperties; hideTimes: boolean; rise: Rise }) {
  const { items } = frame;
  const grade = gradeOf(theme);
  const gaps = theme === 'film' ? 'gap-2.5 bg-[#FAF7F2] p-2.5' : theme === 'magazine' ? 'gap-3 bg-[#111318] p-3' : 'gap-1 bg-black';
  const tileShape = theme === 'film' ? 'rounded-md' : theme === 'magazine' ? 'rounded-lg ring-1 ring-white/20' : '';
  const motion = (i: number): React.CSSProperties => ({ animation: `${FULL_MOTIONS[(i + 1) % FULL_MOTIONS.length]} ${duration + 600}ms ease-out both`, ...playState });
  const tile = (item: TripItemView, i: number, span = '') => (
    <div key={item.id} className={`relative min-h-0 overflow-hidden ${tileShape} ${span}`}>
      <div className="trip-motion absolute inset-0" style={motion(i)}>
        <Sharp src={itemPicture(item)} alt={item.caption || frame.chapter.title} style={grade} />
      </div>
    </div>
  );

  let body: React.ReactNode;
  if (frame.kind === 'burst') {
    const shown = Math.min(items.length - 1, Math.floor(elapsed / Math.max(1, duration / items.length)));
    body = (
      <div className="trip-motion absolute inset-0" style={{ animation: `trip-zoom-in ${duration + 600}ms linear both`, ...playState }}>
        {items.map((item, i) => (
          <div key={item.id} className={`absolute inset-0 ${i === shown ? 'opacity-100' : 'opacity-0'}`} aria-hidden={i !== shown}>
            <Sharp src={itemPicture(item)} alt={i === shown ? item.caption || frame.chapter.title : ''} style={grade} />
          </div>
        ))}
      </div>
    );
  } else if (frame.kind === 'stack') {
    body = <div className={`absolute inset-0 grid grid-rows-2 ${gaps}`}>{items.map((item, i) => tile(item, i))}</div>;
  } else {
    body = (
      <div className={`absolute inset-0 grid grid-cols-2 grid-rows-[58fr_42fr] ${gaps}`}>
        {tile(items[0], 0, 'col-span-2')}
        {tile(items[1], 1)}
        {tile(items[2], 2)}
      </div>
    );
  }

  const city = items[0].city || frame.chapter.title;
  const when = whenLine(frame.chapter.label, items[0].takenLocal, hideTimes, Boolean(frame.opener));
  return (
    <div className="absolute inset-0">
      {body}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-5 pb-[max(32px,env(safe-area-inset-bottom))] pt-24 text-white">
        {frame.opener && <OpenerText opener={frame.opener} theme={theme} rise={rise} />}
        {city && frame.opener?.title !== city && (
          <div className="trip-motion" style={rise()}>
            <PlacePill name={city} theme={theme} />
          </div>
        )}
        {frame.kind === 'burst' && (
          <div className="mt-2 flex gap-1" aria-hidden>
            {items.map((item, i) => (
              <span key={item.id} className={`h-1 w-4 rounded-full ${i <= Math.min(items.length - 1, Math.floor(elapsed / Math.max(1, duration / items.length))) ? 'bg-white' : 'bg-white/30'}`} />
            ))}
          </div>
        )}
        {when && <p className="trip-motion mt-1.5 text-xs tabular-nums text-white/75" style={rise(140)}>{when}</p>}
      </div>
    </div>
  );
}

/**
 * The move from one city to the next (BE-542, in place of one long route frame at the start): the whole route faint,
 * the way so far drawn, and this leg drawing itself as the traveller goes along it
 */
function MoveView({ frame, trip, theme, stops, picture, playState, rise }: { frame: Extract<Frame, { kind: 'move' }>; trip: TripView; theme: TripTheme; stops: TripStop[]; picture: string; playState: React.CSSProperties; rise: Rise }) {
  const { from, to, hop, chapter } = frame;
  const drawMs = 1800;
  const hasLeg = hop >= 1 && Boolean(stops[hop]) && Boolean(stops[hop - 1]);
  const full = routePath(stops);
  const travelled = hop >= 2 ? routePath(stops.slice(0, hop)) : '';
  const leg = hasLeg ? routePath([stops[hop - 1], stops[hop]]) : '';
  const accent = theme === 'film' ? '#FDE68A' : 'white';
  // The day it moved on: with the time, when the city before had part of the same day
  const time = chapter.day === from.to && !trip.hideTimes ? ` · ${timeOf(chapter.items[0].takenLocal)} น.` : '';
  return (
    <div className="absolute inset-0">
      {picture && <img src={optimizedImage(picture, QUICK_SIZE)} alt="" className="absolute inset-0 size-full scale-110 object-cover blur-md" />}
      <div className={`absolute inset-0 ${theme === 'film' ? 'bg-[#1A1410]/78' : 'bg-slate-950/75'}`} />
      <div className="absolute inset-x-0 top-24 px-6 text-white">
        <p className="trip-motion flex items-center gap-2 text-sm font-semibold text-white/75" style={rise()}>
          <span className="truncate">{from.city || 'ระหว่างทาง'}</span>
          <Plane className="size-4 shrink-0" aria-hidden />
        </p>
        <p className={`trip-motion mt-1 text-4xl font-bold leading-tight tracking-tight ${theme === 'film' ? 'text-[#FAF7F2]' : 'text-white'}`} style={rise(80)}>
          {to.city || 'ระหว่างทาง'}
        </p>
        <p className="trip-motion mt-2 text-sm tabular-nums text-white/75" style={rise(160)}>
          {chapter.label} · {thaiShortDate(chapter.day)}
          {time} · {partDays(to)} วัน
        </p>
      </div>
      {hasLeg && (
        <svg viewBox="-12 -12 124 124" className="absolute inset-x-5 top-1/2 aspect-square -translate-y-[34%]" aria-hidden>
          <path d={full} fill="none" stroke="white" strokeOpacity={0.18} strokeWidth={0.9} strokeDasharray="1.8 2.4" />
          {travelled && <path d={travelled} fill="none" stroke={accent} strokeOpacity={0.55} strokeWidth={1.2} strokeLinecap="round" />}
          <path
            className="trip-motion"
            d={leg}
            pathLength={1}
            fill="none"
            stroke={accent}
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeDasharray={1}
            style={{ strokeDashoffset: 0, animation: `trip-draw ${drawMs}ms ease-in-out both`, ...playState }}
          />
          {stops.map((p, i) => {
            const named = i === hop - 1 || i === hop;
            const labelLeft = p.x > 60;
            return (
              <g key={`${p.name}-${i}`} opacity={i <= hop ? 1 : 0.35}>
                <circle cx={p.x} cy={p.y} r={named ? 2.8 : 1.8} fill="white" />
                {named && <circle cx={p.x} cy={p.y} r={1.3} fill={theme === 'film' ? '#B45309' : '#4A7C59'} />}
                {named && (
                  <text x={labelLeft ? p.x - 4.8 : p.x + 4.8} y={p.y + 1.6} textAnchor={labelLeft ? 'end' : 'start'} fontSize={5.2} fontWeight={700} fill="white">
                    {p.name}
                  </text>
                )}
              </g>
            );
          })}
          <path
            className="trip-motion"
            d={leg}
            pathLength={1}
            fill="none"
            stroke={theme === 'film' ? '#FDE68A' : '#60A5FA'}
            strokeWidth={4.4}
            strokeLinecap="round"
            strokeDasharray="0 2"
            style={{ strokeDashoffset: -1, animation: `trip-travel ${drawMs}ms ease-in-out both`, ...playState }}
          />
        </svg>
      )}
      {to.note && (
        <p className="trip-motion absolute inset-x-6 bottom-[max(48px,env(safe-area-inset-bottom))] max-w-sm text-lg leading-relaxed text-white" style={rise(300)}>
          {to.note}
        </p>
      )}
    </div>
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
  elapsed,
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
  elapsed: number;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  muted: boolean;
  onClipTime: (current: number, total: number) => void;
  onClipEnd: () => void;
}) {
  const rise: Rise = (delay = 0) => ({ animation: `trip-rise 360ms ease-out ${delay}ms both`, ...playState });

  if (frame.kind === 'move') return <MoveView frame={frame} trip={trip} theme={theme} stops={stops} picture={picture} playState={playState} rise={rise} />;

  if (frame.kind === 'end') {
    return (
      <div className="absolute inset-0">
        {picture && <img src={optimizedImage(picture, QUICK_SIZE)} alt="" className="absolute inset-0 size-full scale-110 object-cover blur-md" />}
        <div className={`absolute inset-0 ${theme === 'film' ? 'bg-[#191512]/78' : 'bg-black/72'}`} />
      </div>
    );
  }

  if (frame.kind === 'stack' || frame.kind === 'trio' || frame.kind === 'burst') {
    return <GroupView frame={frame} theme={theme} elapsed={elapsed} duration={duration} playState={playState} hideTimes={trip.hideTimes} rise={rise} />;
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
          {stops.length > 1 && (
            <p className="trip-motion mt-2 flex items-start gap-1.5 text-sm text-white/85" style={rise(170)}>
              <Footprints className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>{stops.map((s) => s.name).join(' → ')}</span>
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

      {frame.kind === 'item' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-5 pb-[max(32px,env(safe-area-inset-bottom))] pt-28 text-white">
          {frame.opener && <OpenerText opener={frame.opener} theme={theme} rise={rise} />}
          {(frame.item.city || frame.chapter.title) && frame.opener?.title !== (frame.item.city || frame.chapter.title) && !(theme === 'film' && wide) && (
            <div className="trip-motion" style={rise()}>
              <PlacePill name={frame.item.city || frame.chapter.title} theme={theme} />
            </div>
          )}
          {frame.item.caption && (
            <p className={`trip-motion mt-3 line-clamp-4 max-w-prose text-base leading-relaxed ${theme === 'film' ? 'text-[#FAF7F2]' : 'text-white'}`} style={rise(80)}>
              {frame.item.caption}
            </p>
          )}
          {!(theme === 'film' && wide) && whenLine(frame.chapter.label, frame.item.takenLocal, trip.hideTimes, Boolean(frame.opener)) && (
            <p className={`trip-motion mt-1.5 text-xs tabular-nums text-white/75 ${theme === 'magazine' ? 'border-t border-white/20 pt-2' : ''}`} style={rise(140)}>
              {whenLine(frame.chapter.label, frame.item.takenLocal, trip.hideTimes, Boolean(frame.opener))}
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
