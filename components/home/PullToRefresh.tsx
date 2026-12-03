'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, ArrowDown } from 'lucide-react';

const TRIGGER = 72;
const MAX_PULL = 110;
/** Larger is heavier: the circle passes TRIGGER after about 145 px of finger */
const PULL_WEIGHT = 135;
/** Which way the finger goes is known only after this far, so a slightly slanted start still pulls */
const LOCK = 10;
const BACK_MS = 200;

/** A box scrolled down inside the page, or something dragged by hand (a date range), keeps the finger */
function keepsPull(target: EventTarget | null): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (el.scrollTop > 0 || getComputedStyle(el).touchAction === 'none') return true;
  }
  return false;
}

/**
 * Pull down at the top of a main page to load the newest (owner 2026-11-28 for Home, as IG and TikTok; every tab since
 * 2026-12-03, PagePull). Touch only;
 * the page's own pull-to-reload is turned off while this is on screen, so the two never fire together. The circle
 * follows the finger, turns into a spinner past the line, and the feed stays as it is until the new posts arrive. Let go
 * or done, it slides back up.
 */
export function PullToRefresh({ onRefresh }: { onRefresh: () => Promise<unknown> }) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const [held, setHeld] = useState(false);
  const start = useRef<{ y: number; x: number; down?: true } | null>(null);
  const pullRef = useRef(0);
  const refresh = useRef(onRefresh);
  useEffect(() => {
    refresh.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = 'contain';
    let running = false;
    const set = (value: number) => {
      pullRef.current = value;
      setPull(value);
    };
    const onStart = (e: TouchEvent) => {
      // Only from the very top, with one finger, and not from inside a sheet or a scrolling box
      if (running || window.scrollY > 0 || e.touches.length !== 1 || document.querySelector('[role="dialog"], [data-dialog-shell]') || keepsPull(e.target)) return;
      start.current = { y: e.touches[0].clientY, x: e.touches[0].clientX };
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const dy = e.touches[0].clientY - start.current.y;
      const dx = Math.abs(e.touches[0].clientX - start.current.x);
      const drop = () => {
        start.current = null;
        setHeld(false);
        set(0);
      };
      if (window.scrollY > 0) return drop();
      if (!start.current.down) {
        if (Math.max(Math.abs(dy), dx) < LOCK) return;
        if (dy <= dx) return drop();
        start.current.down = true;
        setHeld(true);
      }
      // Resists more the further it goes, as a native pull does
      set(MAX_PULL * (1 - Math.exp(-Math.max(0, dy - LOCK) / PULL_WEIGHT)));
    };
    const onEnd = async () => {
      if (!start.current) return;
      start.current = null;
      setHeld(false);
      if (pullRef.current < TRIGGER) return set(0);
      running = true;
      setBusy(true);
      set(TRIGGER * 0.7);
      await refresh.current().catch(() => undefined);
      running = false;
      set(0);
      // Still the spinner while it slides away
      setTimeout(() => setBusy(false), BACK_MS);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      root.style.overscrollBehaviorY = before;
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  const ready = pull >= TRIGGER;
  return (
    <div aria-live="polite" className={`pointer-events-none fixed inset-x-0 top-[max(4.5rem,calc(env(safe-area-inset-top)+3.5rem))] z-50 flex justify-center ${held ? '' : 'transition-[transform,opacity] duration-200 ease-out'}`} style={{ transform: `translateY(${pull - 40}px)`, opacity: Math.min(1, pull / 40) }}>
      <span className="flex size-10 items-center justify-center rounded-full bg-white text-slate-700 shadow-md ring-1 ring-slate-200">
        {busy ? (
          <Loader2 className="size-5 animate-spin" aria-label="กำลังโหลดโพสต์ใหม่" />
        ) : (
          <ArrowDown className={`size-5 transition-transform duration-150 ${ready ? 'rotate-180 text-[#2563EB]' : ''}`} aria-hidden />
        )}
      </span>
    </div>
  );
}
