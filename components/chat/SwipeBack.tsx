'use client';

import React, { useEffect, useRef, useState } from 'react';
import { isStoreApp } from '@/lib/appClient';
import { fingerSpeed, scrollsSideways, SWIPE_EDGE, SWIPE_LOCK, swipeDone } from '@/lib/swipe';

/** In step with duration-200 below */
const SLIDE_MS = 200;
/** If going back leads nowhere, the screen comes back rather than staying empty */
const GIVE_UP_MS = 2000;

/**
 * A full-screen chat room that a finger to the right slides away, as in LINE and IG; `onBack` runs once it is off the
 * screen. The message box, anything that scrolls sideways, an open sheet and the phone's own edge keep their swipe.
 */
export function SwipeBack({ onBack, className = '', children }: { onBack: () => void; className?: string; children: React.ReactNode }) {
  const [drag, setDrag] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (!leaving) return;
    const go = setTimeout(() => latest.current(), SLIDE_MS);
    const giveUp = setTimeout(() => setLeaving(false), GIVE_UP_MS);
    return () => {
      clearTimeout(go);
      clearTimeout(giveUp);
    };
  }, [leaving]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let start: { x: number; y: number; sideways?: true } | null = null;
    const speed = fingerSpeed();
    const drop = () => {
      start = null;
      setDrag(null);
    };
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      // The iPhone app has no back of its own at the edge, so there the edge counts
      const atEdge = t.clientX < SWIPE_EDGE && !isStoreApp();
      if (e.touches.length !== 1 || atEdge || scrollsSideways(e.target) || document.querySelector('[data-dialog-shell]')) return drop();
      start = { x: t.clientX, y: t.clientY };
      speed.add(e);
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      if (e.touches.length !== 1) return drop();
      speed.add(e);
      const dx = e.touches[0].clientX - start.x;
      const dy = Math.abs(e.touches[0].clientY - start.y);
      if (!start.sideways) {
        if (Math.max(Math.abs(dx), dy) <= SWIPE_LOCK) return;
        if (dx <= dy * 1.5) return drop();
        start.sideways = true;
      }
      setDrag(Math.max(0, dx));
    };
    const onEnd = (e: TouchEvent) => {
      const s = start;
      drop();
      if (s?.sideways && e.type === 'touchend' && swipeDone(e.changedTouches[0].clientX - s.x, speed.at(e).x)) setLeaving(true);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  // Reduced motion asked for: the room fades as far as the finger went instead of moving (as PageSwipe does).
  // Only read while a finger is down or it is leaving, so the server's HTML and the first render agree
  const fade = (leaving || !!drag) && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const width = typeof window === 'undefined' ? 1 : window.innerWidth;
  return (
    <div
      ref={box}
      style={
        fade
          ? { opacity: leaving ? 0 : 1 - (drag ?? 0) / width }
          : leaving ? { transform: 'translateX(100%)' } : drag ? { transform: `translateX(${drag}px)` } : undefined
      }
      className={`${className} touch-pan-y touch-pinch-zoom ${drag === null ? 'transition-[transform,opacity] duration-200 ease-out' : 'shadow-2xl'} ${leaving ? 'pointer-events-none' : ''}`}
    >
      {children}
    </div>
  );
}
