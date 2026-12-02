'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, ArrowDown } from 'lucide-react';

const TRIGGER = 72;
const MAX_PULL = 110;

/**
 * Pull down at the top of the member home to load the newest posts (owner 2026-11-28, as IG and TikTok). Touch only;
 * the page's own pull-to-reload is turned off while this is on screen, so the two never fire together. The circle
 * follows the finger, turns into a spinner past the line, and the feed stays as it is until the new posts arrive.
 */
export function PullToRefresh({ onRefresh }: { onRefresh: () => Promise<unknown> }) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef<{ y: number; x: number } | null>(null);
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
      if (running || window.scrollY > 0 || e.touches.length !== 1 || (e.target as Element | null)?.closest('[role="dialog"]')) return;
      start.current = { y: e.touches[0].clientY, x: e.touches[0].clientX };
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const dy = e.touches[0].clientY - start.current.y;
      const dx = Math.abs(e.touches[0].clientX - start.current.x);
      if (dy <= 0 || dx > dy || window.scrollY > 0) {
        start.current = null;
        set(0);
        return;
      }
      // Resists more the further it goes, as a native pull does
      set(Math.min(MAX_PULL, dy * 0.5));
    };
    const onEnd = async () => {
      if (!start.current) return;
      start.current = null;
      if (pullRef.current < TRIGGER) return set(0);
      running = true;
      setBusy(true);
      set(TRIGGER * 0.7);
      await refresh.current().catch(() => undefined);
      running = false;
      setBusy(false);
      set(0);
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

  if (!pull && !busy) return null;
  const ready = pull >= TRIGGER;
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[max(4.5rem,calc(env(safe-area-inset-top)+3.5rem))] z-50 flex justify-center" style={{ transform: `translateY(${pull - 40}px)`, opacity: Math.min(1, pull / 40) }}>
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
