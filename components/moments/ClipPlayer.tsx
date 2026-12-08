'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Play, Heart, Volume2, VolumeX } from 'lucide-react';
import { SongBadge } from './SongBadge';

/**
 * A moment's clip, played the way Instagram plays one (owner 2026-11-02): it starts by itself once it is on screen,
 * silent and looping, and stops when it scrolls away. A tap pauses, a double tap likes, the speaker turns the sound on.
 * Only the topmost clip on screen plays, so a page of clips spends the data of one, and nothing loads before it plays.
 * On a computer the clip under the mouse plays instead (owner 2026-11-02), and the topmost takes over when the mouse leaves.
 *
 * Feeds and grids play the clip itself, whole and sharp (BE-540, 2026-12-07). From 2026-11-07 they played a 360 px
 * silent loop to save Vercel Blob transfer; clips are on Cloudflare R2 now, which charges nothing per download, and the
 * file is the 720 px clip made on the poster's phone with its index up front, so it starts before it has all loaded.
 * `preload="none"` and one clip at a time keep a page of clips to the data of the one being watched.
 */

/** How much of a clip must be on screen before it plays */
const VISIBLE_SHARE = 0.6;
/** A second tap within this time is a double tap */
const DOUBLE_TAP_MS = 260;
const SAME_ROW_PX = 24;
const AUTOPLAY_REFUSED = 'clip-autoplay-refused';

const onScreen = new Set<HTMLVideoElement>();
const pausedByReader = new WeakSet<HTMLVideoElement>();
/** Clips under a page that covers them: on screen for the browser, not for the reader */
const covered = new WeakSet<HTMLVideoElement>();
let playing: HTMLVideoElement | null = null;
let hovered: HTMLVideoElement | null = null;

// The sound stays as the reader left it from clip to clip
let soundOn = false;
const soundListeners = new Set<() => void>();
const subscribeSound = (listener: () => void) => {
  soundListeners.add(listener);
  return () => soundListeners.delete(listener);
};
function setSound(on: boolean) {
  soundOn = on;
  if (playing) playing.muted = !on;
  soundListeners.forEach((listener) => listener());
}

/**
 * The Reel opens with the sound on (owner 2026-11-26); leaving it puts the sound back as it was, so feed clips stay
 * silent. Swiping from clip to clip inside the Reel keeps whatever the reader chose there. If the browser refuses
 * sound without a fresh tap, `start` falls back to silent and the speaker button shows it.
 */
let reelDepth = 0;
let soundBeforeReel = false;
let leaveReelTimer: ReturnType<typeof setTimeout> | null = null;
function enterReel() {
  reelDepth += 1;
  if (leaveReelTimer) {
    // Still the same Reel (the next clip mounted as the last one left): keep the reader's choice
    clearTimeout(leaveReelTimer);
    leaveReelTimer = null;
    return;
  }
  if (reelDepth > 1) return;
  soundBeforeReel = soundOn;
  setSound(true);
  // A clip already playing silently may be paused by the browser when its sound comes on: start it again (silent if refused)
  const el = playing;
  if (el) setTimeout(() => el.paused && !pausedByReader.has(el) && start(el), 60);
}
function leaveReel() {
  reelDepth = Math.max(0, reelDepth - 1);
  if (reelDepth > 0) return;
  leaveReelTimer = setTimeout(() => {
    leaveReelTimer = null;
    setSound(soundBeforeReel);
  }, 800);
}

/** A reader on a data saver, or who asked for less motion, starts clips with a tap */
function mayAutoplay(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !connection?.saveData && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function start(el: HTMLVideoElement) {
  el.muted = !soundOn;
  el.play().catch((err: DOMException) => {
    // A browser may refuse sound before the first tap on this page; silent is always allowed
    if (err.name !== 'NotAllowedError') return;
    // Refused even silent (a phone in low power mode): the player then shows its play button
    if (el.muted) return void el.dispatchEvent(new Event(AUTOPLAY_REFUSED));
    setSound(false);
    el.play().catch(() => undefined);
  });
}

/**
 * Forms that cover the whole page (the post composer) hold every clip still while open, and so does a hidden page
 * (the phone's photo picker over it). Since BE-540 a feed clip is the whole file, and on the iPhone app one kept playing
 * under the composer while the picked photos were read in, which froze the app after "ตกลง" (owner 2026-12-08).
 */
let holds = 0;
export function holdClips(): () => void {
  holds += 1;
  settle();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
    settle();
  };
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => settle());

function settle() {
  const held = holds > 0 || (typeof document !== 'undefined' && document.visibilityState === 'hidden');
  const next = held ? null : (hovered && !covered.has(hovered) ? hovered : null) ?? [...onScreen].filter((el) => !covered.has(el)).sort((a, b) => {
    const [boxA, boxB] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
    // Tiles in one row are not quite level while a hovered one still leans, so the row counts first, then the leftmost
    return Math.abs(boxA.top - boxB.top) > SAME_ROW_PX ? boxA.top - boxB.top : boxA.left - boxB.left;
  })[0] ?? null;
  if (playing && playing !== next) playing.pause();
  playing = next;
  if (next && next.paused && !pausedByReader.has(next) && mayAutoplay()) start(next);
}

interface ClipPlayerProps {
  url: string;
  /** The part of the file to play and loop, when the member picked one from a longer clip */
  startS?: number;
  durationS?: number;
  /** Left out where a photo already sits behind the clip */
  poster?: string;
  label?: string;
  fit?: 'contain' | 'cover';
  /** False on a grid tile: no buttons, and a tap goes to whatever the tile links to */
  interactive?: boolean;
  /** What a tap does instead of pausing: opens the clip full screen */
  onTap?: () => void;
  onDoubleTap?: () => void;
  /** A thin time bar along the bottom that can be dragged to any part of the clip (the Reel, FEED_PLAN step 3) */
  showTime?: boolean;
  /** The clip fills the screen (the Reel): the sound button keeps clear of the iPhone status bar */
  fullScreen?: boolean;
  /** Another page lies over the clip: it waits, and goes on from there afterwards */
  isCovered?: boolean;
  /** The library song under the clip: its name in the corner, opening the song (BE-446) */
  musicId?: string;
  className?: string;
}

/** How long the part that plays is: the chosen part, or the file after its start */
const partLength = (el: HTMLVideoElement, startS: number, durationS?: number) => durationS || (Number.isFinite(el.duration) ? el.duration - startS : 0);

/**
 * The Reel's time bar: a native range input, so a finger, a mouse and the keyboard all work. It follows the clip
 * every frame without re-rendering the player.
 */
function TimeBar({ videoRef, startS, durationS }: { videoRef: React.RefObject<HTMLVideoElement | null>; startS: number; durationS?: number }) {
  const bar = useRef<HTMLInputElement>(null);
  const dragging = useRef(false);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const el = videoRef.current;
      const len = el ? partLength(el, startS, durationS) : 0;
      if (el && bar.current && len > 0 && !dragging.current) {
        const share = Math.min(1, Math.max(0, (el.currentTime - startS) / len));
        bar.current.value = String(share * 1000);
        bar.current.style.setProperty('--share', `${share * 100}%`);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [videoRef, startS, durationS]);
  const seek = (value: number) => {
    const el = videoRef.current;
    const len = el ? partLength(el, startS, durationS) : 0;
    if (!el || len <= 0) return;
    el.currentTime = startS + (value / 1000) * len;
    bar.current?.style.setProperty('--share', `${value / 10}%`);
  };
  return (
    <input
      ref={bar}
      type="range"
      min={0}
      max={1000}
      step={1}
      defaultValue={0}
      aria-label="เลื่อนดูช่วงในคลิป"
      onPointerDown={() => {
        dragging.current = true;
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      onInput={(e) => seek(Number(e.currentTarget.value))}
      className="clip-time absolute inset-x-0 bottom-[env(safe-area-inset-bottom)] z-20 w-full"
    />
  );
}

export function ClipPlayer({ url, startS = 0, durationS, poster, label, fit = 'contain', interactive = true, onTap: onSingleTap, onDoubleTap, showTime = false, fullScreen = false, isCovered = false, musicId, className = '' }: ClipPlayerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isPaused, setIsPaused] = useState(true);
  // The big play button only when a tap is what it takes; a clip about to start by itself just shows its cover
  const [needsTap, setNeedsTap] = useState(false);
  const [hearts, setHearts] = useState(0);
  // The video has painted a frame; until then the cover picture shows instead of black
  const [hasFrame, setHasFrame] = useState(false);
  const sound = useSyncExternalStore(subscribeSound, () => soundOn, () => false);

  // Full screen is the Reel: sound on while it is open
  useEffect(() => {
    if (!fullScreen) return;
    enterReel();
    return leaveReel;
  }, [fullScreen]);

  useEffect(() => {
    const el = video.current;
    if (!isCovered || !el) return;
    covered.add(el);
    settle();
    return () => {
      covered.delete(el);
      settle();
    };
  }, [isCovered]);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.intersectionRatio >= VISIBLE_SHARE) {
          onScreen.add(el);
        } else {
          onScreen.delete(el);
          // Paused, scrolled away and back: it plays again
          pausedByReader.delete(el);
        }
        settle();
      },
      { threshold: [0, VISIBLE_SHARE] }
    );
    observer.observe(el);
    const onRefused = () => setNeedsTap(true);
    el.addEventListener(AUTOPLAY_REFUSED, onRefused);
    // Data saver and reduced motion start clips with a tap
    if (!mayAutoplay()) queueMicrotask(onRefused);
    // A grid tile's player lets the pointer through to its link, so there the mouse is watched on the tile
    const wrapper = el.parentElement;
    const host = interactive ? wrapper : wrapper?.parentElement;
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      hovered = el;
      settle();
    };
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || hovered !== el) return;
      hovered = null;
      settle();
    };
    host?.addEventListener('pointerenter', onEnter);
    host?.addEventListener('pointerleave', onLeave);
    return () => {
      observer.disconnect();
      el.removeEventListener(AUTOPLAY_REFUSED, onRefused);
      host?.removeEventListener('pointerenter', onEnter);
      host?.removeEventListener('pointerleave', onLeave);
      onScreen.delete(el);
      el.pause();
      if (hovered === el) hovered = null;
      if (playing === el) playing = null;
      settle();
    };
  }, [interactive]);

  useEffect(() => () => {
    if (tapTimer.current) clearTimeout(tapTimer.current);
  }, []);

  // Stays inside the chosen part. A shrunk clip is exactly that part and just loops; an original file that could not be
  // shrunk may run on past the chosen end (the end can be pulled in since 2026-11-09), so the end is held too
  const keepInPart = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    if (!durationS) return;
    const el = e.currentTarget;
    if (el.currentTime < startS - 0.25 || el.currentTime >= startS + durationS + 0.1) el.currentTime = startS;
  };

  const togglePlay = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused) {
      pausedByReader.delete(el);
      if (playing && playing !== el) playing.pause();
      playing = el;
      start(el);
    } else {
      pausedByReader.add(el);
      setNeedsTap(true);
      el.pause();
    }
  };

  const onTap = () => {
    if (tapTimer.current) {
      clearTimeout(tapTimer.current);
      tapTimer.current = null;
      if (onDoubleTap) {
        onDoubleTap();
        setHearts((n) => n + 1);
      }
      return;
    }
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      if (onSingleTap) onSingleTap();
      else togglePlay();
    }, onDoubleTap ? DOUBLE_TAP_MS : 0);
  };

  return (
    <div className={`${className} ${interactive ? '' : 'pointer-events-none'}`}>
      <video
        ref={video}
        src={url}
        poster={poster}
        muted
        loop
        playsInline
        preload="none"
        aria-label={label}
        onLoadedMetadata={keepInPart}
        onTimeUpdate={keepInPart}
        onPlay={() => setIsPaused(false)}
        onPause={() => setIsPaused(true)}
        onPlaying={() => setHasFrame(true)}
        onEmptied={() => setHasFrame(false)}
        className={`absolute inset-0 w-full h-full ${fit === 'cover' ? 'object-cover' : 'object-contain'}`}
      />
      {/*
        The cover as a real picture until the clip shows its first frame: phones paint a video's poster late or not at
        all, so a swipe in the Reel (or the switch from the preview loop to the full file) showed black (owner 2026-11-10)
      */}
      {poster && (
        // eslint-disable-next-line @next/next/no-img-element -- the same address the Reel warms ahead, so it is already cached
        <img
          src={poster}
          alt=""
          aria-hidden="true"
          decoding="async"
          className={`absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-200 ${fit === 'cover' ? 'object-cover' : 'object-contain'} ${hasFrame ? 'opacity-0' : 'opacity-100'}`}
        />
      )}
      {interactive && (
        <>
          <button
            type="button"
            onClick={onTap}
            aria-label={onSingleTap ? 'ดูคลิปเต็มจอ' : isPaused ? 'เล่นคลิป' : 'หยุดคลิป'}
            className="absolute inset-0 flex items-center justify-center cursor-pointer select-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
          >
            {isPaused && needsTap && (
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/50 text-white" aria-hidden="true">
                <Play className="h-6 w-6 fill-current" />
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setSound(!sound);
              // A clip the browser would not start by itself starts with its sound
              const el = video.current;
              if (el?.paused && !sound) {
                pausedByReader.delete(el);
                if (playing && playing !== el) playing.pause();
                playing = el;
                start(el);
              }
            }}
            aria-label={sound ? 'ปิดเสียง' : 'เปิดเสียง'}
            aria-pressed={sound}
            // Full screen: below the iPhone status bar, as the close button is (the battery icon sat on it, owner 2026-11-20)
            className={`absolute z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-white ${fullScreen ? 'top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))]' : 'top-3 right-3'}`}
          >
            {sound ? <Volume2 className="h-5 w-5" aria-hidden="true" /> : <VolumeX className="h-5 w-5" aria-hidden="true" />}
          </button>
          {musicId && <SongBadge musicId={musicId} />}
          {showTime && <TimeBar videoRef={video} startS={startS} durationS={durationS} />}
          {hearts > 0 && (
            <span key={hearts} className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
              <Heart className="w-24 h-24 text-white fill-white drop-shadow-lg motion-safe:animate-heart-pop motion-reduce:opacity-0" />
            </span>
          )}
        </>
      )}
    </div>
  );
}
