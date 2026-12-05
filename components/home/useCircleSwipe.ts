'use client';

import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { fingerSpeed, scrollsSideways, SWIPE_LOCK, swipeDone } from '@/lib/swipe';

const OUT_MS = 130;
const IN_MS = 200;
/** No Circle further that way: it still moves with the finger, less and less, up to about this far */
const BOUNCE_PX = 70;

/**
 * An opened Circle under a finger (owner 2026-12-03): it moves along sideways and the next one comes in from the other
 * side; down from its top it follows and closes. The moves are written straight to the panel, which stays the same
 * element from Circle to Circle.
 */
export function useCircleSwipe(panel: React.RefObject<HTMLElement | null>, actions: { has: (step: 1 | -1) => boolean; go: (step: 1 | -1) => void; close: () => void }) {
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });

  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const speed = fingerSpeed();
    let finger: { x: number; y: number; atTop: boolean; axis?: 'x' | 'down' | 'none' } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    /** A Circle on its way out, not swapped yet */
    let going: (() => void) | null = null;
    let closing = false;

    const put = (x: number, y: number, ms = 0) => {
      el.style.transition = ms && !isStill ? `transform ${ms}ms ease-out` : 'none';
      el.style.transform = x || y ? `translate3d(${x}px, ${y}px, 0)` : '';
    };
    const onStart = (e: TouchEvent) => {
      if (closing) return;
      // A quick second swipe: the first one lands at once
      clearTimeout(timer);
      going?.();
      put(0, 0);
      finger = null;
      if (e.touches.length !== 1 || scrollsSideways(e.target)) return;
      finger = { x: e.touches[0].clientX, y: e.touches[0].clientY, atTop: el.scrollTop <= 0 };
      speed.add(e);
    };
    const onMove = (e: TouchEvent) => {
      if (!finger) return;
      speed.add(e);
      const dx = e.touches[0].clientX - finger.x;
      const dy = e.touches[0].clientY - finger.y;
      if (!finger.axis) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) <= SWIPE_LOCK) return;
        finger.axis = Math.abs(dx) > Math.abs(dy) * 1.5 ? 'x' : dy > Math.abs(dx) * 1.5 && finger.atTop ? 'down' : 'none';
      }
      if (finger.axis === 'x') put(latest.current.has(dx < 0 ? 1 : -1) ? dx : Math.sign(dx) * BOUNCE_PX * (1 - Math.exp(-Math.abs(dx) / (BOUNCE_PX * 2))), 0);
      if (finger.axis === 'down') put(0, Math.max(0, dy));
    };
    const onEnd = (e: TouchEvent) => {
      const f = finger;
      finger = null;
      if (!f?.axis || f.axis === 'none') return;
      const dx = e.changedTouches[0].clientX - f.x;
      const dy = e.changedTouches[0].clientY - f.y;
      const v = speed.at(e);
      const letGo = e.type === 'touchend';
      if (letGo && f.axis === 'down' && swipeDone(dy, v.y)) {
        closing = true;
        put(0, el.clientHeight, IN_MS);
        timer = setTimeout(() => latest.current.close(), isStill ? 0 : IN_MS);
        return;
      }
      const step = dx < 0 ? 1 : -1;
      if (letGo && f.axis === 'x' && swipeDone(Math.abs(dx), -step * v.x) && latest.current.has(step)) {
        put(-step * el.clientWidth, 0, OUT_MS);
        going = () => {
          going = null;
          flushSync(() => latest.current.go(step));
          el.scrollTop = 0;
        };
        timer = setTimeout(
          () => {
            going?.();
            put(step * el.clientWidth * 0.5, 0);
            void el.offsetWidth; // the new Circle starts from the other side, then slides in
            put(0, 0, IN_MS);
          },
          isStill ? 0 : OUT_MS
        );
        return;
      }
      put(0, 0, IN_MS);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      clearTimeout(timer);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [panel]);
}
