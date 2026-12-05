'use client';

import React, { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { isStoreApp } from '@/lib/appClient';
import { SwipePill } from '@/components/SwipePill';
import { fingerSpeed, sidewaysScroller, SWIPE_AT, SWIPE_EDGE, SWIPE_LOCK, swipeDone } from '@/lib/swipe';

/** Where a swipe goes: another page, or a tab inside this one */
export type SwipeTo = { label: string; href: string } | { label: string; go: () => void };

/** A swipe to the right on a page's first tab, or on a page without tabs (owner 2026-12-03) */
export const SWIPE_HOME: SwipeTo = { label: 'หน้าหลัก', href: '/' };

/** The tab a swipe went to comes in from the side it was pulled from */
const LAND_MS = 220;
let landing: { side: 'prev' | 'next'; at: number } | null = null;
function land(el: Element | null, side: 'prev' | 'next') {
  if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate([{ transform: `translateX(${side === 'prev' ? -32 : 32}px)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: LAND_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
}

type Sides = { prev?: SwipeTo; next?: SwipeTo };

/**
 * Swipe sideways on a main page (phones and tablets, owner 2026-12-03): one meaning everywhere, the tab beside this one.
 * Right is `prev` (home on the first tab), left is `next`. A pill comes in from the side the finger pulls from and says
 * where it goes; it turns dark once letting go will go there, so a swipe can still be taken back.
 * `inside`: a swipe starting in that part of the page goes by its own sides (the tabs lower down on a profile).
 * A row of cards keeps its swipe until it is at its end that way (owner 2026-12-03: they fill much of สัปดาห์นี้); from
 * there it takes a full swipe, not a flick. Text boxes, an open dialog and the phone's own edges are left alone. Home has its own swipes
 * (SwipeToChat, SwipeLook).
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
    // Long after the swipe, it was not that swipe that opened this page
    if (landing && Date.now() - landing.at < 8000) land(document.querySelector('main'), landing.side);
    landing = null;
  }, []);

  useEffect(() => {
    let start: { x: number; y: number; sides: Sides; row?: { left: number; right: number }; part?: Element; to?: SwipeTo; side?: 'prev' | 'next' } | null = null;
    const speed = fingerSpeed();
    const drop = () => {
      start = null;
      setPull(null);
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return drop();
      const t = e.touches[0];
      // The iPhone app has no back of its own at the edge, so there the edge counts
      const atEdge = !isStoreApp() && (t.clientX < SWIPE_EDGE || t.clientX > window.innerWidth - SWIPE_EDGE);
      const row = sidewaysScroller(e.target);
      if (atEdge || row === 'field' || document.querySelector('[role="dialog"], [data-dialog-shell]')) return drop();
      const { inside: part, ...page } = latest.current;
      const inPart = (part && e.target instanceof Element && e.target.closest(part.selector)) || undefined;
      start = {
        x: t.clientX,
        y: t.clientY,
        sides: part && inPart ? part : page,
        part: inPart,
        // How far the row can still go each way, as the finger came down
        row: row ? { left: row.scrollLeft, right: row.scrollWidth - row.clientWidth - row.scrollLeft } : undefined,
      };
      speed.add(e);
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      if (e.touches.length !== 1) return drop();
      speed.add(e);
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (!start.side) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) <= SWIPE_LOCK) return;
        const side = dx > 0 ? 'prev' : 'next';
        const to = start.sides[side];
        if (Math.abs(dx) <= Math.abs(dy) * 1.5 || !to) return drop();
        if (start.row && start.row[side === 'prev' ? 'left' : 'right'] > 2) return drop();
        start.side = side;
        start.to = to;
      }
      setPull({ to: start.to!, side: start.side, far: Math.max(0, start.side === 'prev' ? dx : -dx) });
    };
    const onEnd = (e: TouchEvent) => {
      const s = start;
      drop();
      if (!s?.to || e.type !== 'touchend') return;
      const way = s.side === 'prev' ? 1 : -1;
      const far = way * (e.changedTouches[0].clientX - s.x);
      if (!swipeDone(far, way * speed.at(e).x) || (s.row && far <= SWIPE_AT)) return;
      const to = s.to;
      if ('go' in to) {
        to.go();
        return land(s.part ?? null, s.side!);
      }
      landing = { side: s.side!, at: Date.now() };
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
  const isPrev = pull.side === 'prev';
  return <SwipePill label={pull.to.label} Icon={isPrev ? ArrowLeft : ArrowRight} side={isPrev ? 'left' : 'right'} far={pull.far} going={going} />;
}
