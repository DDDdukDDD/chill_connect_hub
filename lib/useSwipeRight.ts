'use client';

import { useEffect, useRef } from 'react';

/** How far a swipe must travel, and how sideways it must be, before it counts */
export const SWIPE_AT = 80;
export const SWIPE_LOCK = 12;
/** A swipe starting this close to the left edge is the phone's own "back" */
export const SWIPE_EDGE = 24;

/** Something under the finger that scrolls sideways itself (Circles, rows of cards, a post's photos) keeps the swipe */
export function scrollsSideways(target: EventTarget | null): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (el.closest('[data-no-swipe], input, textarea, select, [contenteditable="true"]')) return true;
    if (el.scrollWidth > el.clientWidth + 4) {
      const overflow = getComputedStyle(el).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
    }
  }
  return false;
}

/**
 * Calls `onSwipe` when a finger goes right across `ref` (phones and tablets; a swipe to the left is SwipeToChat's). The
 * element leans a little with the finger, so the swipe is felt, and comes back by itself. The element needs
 * `touch-pan-y touch-pinch-zoom`, or the browser takes the sideways finger for itself.
 */
export function useSwipeRight(ref: React.RefObject<HTMLElement | null>, onSwipe: () => void, enabled: boolean) {
  const latest = useRef(onSwipe);
  useEffect(() => {
    latest.current = onSwipe;
  }, [onSwipe]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let start: { x: number; y: number; axis?: 'x' | 'y' } | null = null;
    const lean = (px: number, settle: boolean) => {
      el.style.transition = settle ? 'transform 180ms ease-out' : '';
      el.style.transform = px ? `translateX(${px}px)` : '';
    };
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      const skip = e.touches.length !== 1 || t.clientX < SWIPE_EDGE || scrollsSideways(e.target) || Boolean(document.querySelector('[role="dialog"], [data-dialog-shell]'));
      start = skip ? null : { x: t.clientX, y: t.clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      if (e.touches.length !== 1) {
        if (start.axis === 'x') lean(0, true);
        start = null;
        return;
      }
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (!start.axis && Math.max(Math.abs(dx), Math.abs(dy)) > SWIPE_LOCK) start.axis = dx > Math.abs(dy) * 1.5 ? 'x' : 'y';
      if (start.axis === 'x') lean(Math.min(56, Math.max(0, dx) * 0.35), false);
    };
    const onEnd = (e: TouchEvent) => {
      const s = start;
      start = null;
      if (s?.axis !== 'x') return;
      lean(0, true);
      if (e.type === 'touchend' && e.changedTouches[0].clientX - s.x > SWIPE_AT) latest.current();
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      lean(0, false);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [ref, enabled]);
}
