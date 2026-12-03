'use client';

import React, { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { isStoreApp } from '@/lib/appClient';
import { scrollsSideways, SWIPE_AT, SWIPE_EDGE, SWIPE_LOCK } from '@/lib/useSwipeRight';

/** Where a swipe goes: another page, or a tab inside this one */
export type SwipeTo = { label: string; href: string } | { label: string; go: () => void };

/** A swipe to the right on a page's first tab, or on a page without tabs (owner 2026-12-03) */
export const SWIPE_HOME: SwipeTo = { label: 'หน้าหลัก', href: '/' };

type Sides = { prev?: SwipeTo; next?: SwipeTo };

/**
 * Swipe sideways on a main page (phones and tablets, owner 2026-12-03): one meaning everywhere, the tab beside this one.
 * Right is `prev` (home on the first tab), left is `next`. A pill comes in from the side the finger pulls from and says
 * where it goes; it turns dark once letting go will go there, so a swipe can still be taken back.
 * `inside`: a swipe starting in that part of the page goes by its own sides (the tabs lower down on a profile).
 * Anything that scrolls sideways itself, an open dialog and the phone's own edges are left alone. Home has its own swipes
 * (SwipeToChat, HomeMomentFeed).
 */
export function PageSwipe({ prev, next, inside }: Sides & { inside?: Sides & { selector: string } }) {
  const router = useRouter();
  const [pull, setPull] = useState<{ to: SwipeTo; side: 'prev' | 'next'; far: number } | null>(null);
  const [going, startGoing] = useTransition();
  const latest = useRef({ prev, next, inside });
  useEffect(() => {
    latest.current = { prev, next, inside };
  });

  // Up and down stays the browser's; without this it takes the sideways finger too and cancels the touch. A row made to
  // scroll that has nothing to scroll ignores touch-action, and there Chrome went back a page by itself: no overscroll.
  useEffect(() => {
    const root = document.documentElement;
    document.body.style.touchAction = 'pan-y pinch-zoom';
    root.style.overscrollBehaviorX = 'none';
    return () => {
      document.body.style.touchAction = '';
      root.style.overscrollBehaviorX = '';
    };
  }, []);

  useEffect(() => {
    let start: { x: number; y: number; sides: Sides; to?: SwipeTo; side?: 'prev' | 'next' } | null = null;
    const drop = () => {
      start = null;
      setPull(null);
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return drop();
      const t = e.touches[0];
      // The iPhone app has no back of its own at the edge, so there the edge counts
      const atEdge = !isStoreApp() && (t.clientX < SWIPE_EDGE || t.clientX > window.innerWidth - SWIPE_EDGE);
      if (atEdge || scrollsSideways(e.target) || document.querySelector('[role="dialog"], [data-dialog-shell]')) return drop();
      const { inside: part, ...page } = latest.current;
      start = { x: t.clientX, y: t.clientY, sides: part && e.target instanceof Element && e.target.closest(part.selector) ? part : page };
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      if (e.touches.length !== 1) return drop();
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (!start.side) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) <= SWIPE_LOCK) return;
        const side = dx > 0 ? 'prev' : 'next';
        const to = start.sides[side];
        if (Math.abs(dx) <= Math.abs(dy) * 1.5 || !to) return drop();
        start.side = side;
        start.to = to;
      }
      setPull({ to: start.to!, side: start.side, far: Math.max(0, start.side === 'prev' ? dx : -dx) });
    };
    const onEnd = (e: TouchEvent) => {
      const s = start;
      drop();
      if (!s?.to || e.type !== 'touchend') return;
      const dx = e.changedTouches[0].clientX - s.x;
      if ((s.side === 'prev' ? dx : -dx) <= SWIPE_AT) return;
      const to = s.to;
      if ('go' in to) return to.go();
      // The pill stays until the page is there
      setPull({ to, side: s.side!, far: SWIPE_AT + 1 });
      startGoing(() => {
        router.push(to.href);
        setPull(null);
      });
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [router]);

  if (!pull) return null;
  const ready = pull.far > SWIPE_AT;
  const isPrev = pull.side === 'prev';
  // In from off the screen to 12px inside it, in step with the finger
  const shown = Math.min(1, pull.far / SWIPE_AT);
  const Arrow = isPrev ? ArrowLeft : ArrowRight;
  return (
    <div
      aria-hidden="true"
      style={{ transform: `translate(${(isPrev ? -1 : 1) * (1 - shown) * 110}%, -50%)` }}
      className={`fixed top-1/2 z-50 pointer-events-none inline-flex items-center gap-1.5 h-11 px-4 rounded-full border text-sm font-semibold shadow-md transition-colors ${isPrev ? 'left-3' : 'right-3 flex-row-reverse'} ${
        ready ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700'
      } ${going ? 'animate-pulse' : ''}`}
    >
      <Arrow className="w-4 h-4" />
      {pull.to.label}
    </div>
  );
}
