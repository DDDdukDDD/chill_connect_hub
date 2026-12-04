'use client';

import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { isStoreApp } from '@/lib/appClient';
import { fingerSpeed, SWIPE_EDGE, SWIPE_LOCK, swipeDone } from '@/lib/swipe';

const SLIDE_MS = 220;
/** If going back leads nowhere, the clip comes back rather than leaving an empty screen */
const GIVE_UP_MS = 2500;
/** How many clips each way have their cover in place: a second quick swipe can start before the first has landed */
export const REEL_COVERS = 2;
/** Nothing further that way: the clip still moves with the finger, less and less, up to about this far */
const BOUNCE_PX = 90;

interface ReelSwipe {
  /** Whether there is a clip this many places on (negative: before) */
  has: (by: number) => boolean;
  step: (by: number) => void;
  /** A swipe to the right, once the clip is off the screen. False: nothing to go back to, the clip's page is underneath */
  leave: () => boolean;
  /** To the left, when there is something there: `near` as the finger sets off, `open` once `page` fills the screen */
  aside?: { page: React.RefObject<HTMLElement | null>; near: () => void; open: () => void };
}

/**
 * The Reel under a finger, as on TikTok and IG (owner 2026-12-03): the clip moves with it, with the cover of the next
 * one coming in behind, and lands on the next clip or back on this one. `box` holds the clip on screen and the covers
 * above and below it; the next clip really starts (`step`) when its cover has landed. To the right closes the Reel.
 * To the left brings in the page beside the Reel (the member's clips), which rests just off the screen.
 * The time bar and an opened caption keep their own drag. The moves are written straight to the element: drawing the
 * page again with every move would not keep up.
 */
export function useReelSwipe(box: React.RefObject<HTMLElement | null>, enabled: boolean, actions: ReelSwipe) {
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });

  useEffect(() => {
    const el = box.current;
    if (!el || !enabled) return;
    const ms = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SLIDE_MS;
    const speed = fingerSpeed();
    let finger: { x: number; y: number; from: number; axis?: 'x' | 'y' | 'aside' | 'none' } | null = null;
    /** Clips already swiped past while their slide is still running */
    let passed = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let leaving = false;

    const put = (x: number, y: number, slide: boolean) => {
      el.style.transition = slide ? `transform ${ms}ms cubic-bezier(0.2, 0.8, 0.2, 1)` : 'none';
      el.style.transform = x || y ? `translate3d(${x}px, ${y}px, 0)` : '';
    };
    const land = (by: number) => {
      passed = by;
      put(0, -by * el.clientHeight, true);
      clearTimeout(timer);
      // At once: a finger coming down while React still had the swap to do would land on the clip being taken away
      timer = setTimeout(() => passed && flushSync(() => latest.current.step(passed)), ms);
    };
    /** The page beside the Reel: `dx` px in from the right edge, all the way in, or back out */
    const putAside = (dx: number | 'in' | 'out', slide: boolean) => {
      const page = latest.current.aside?.page.current;
      if (!page) return;
      page.style.visibility = 'visible';
      page.style.transition = slide ? `transform ${ms}ms cubic-bezier(0.2, 0.8, 0.2, 1)` : 'none';
      page.style.transform = dx === 'in' ? 'translateX(0%)' : dx === 'out' ? 'translateX(100%)' : `translateX(calc(100% + ${dx}px))`;
    };
    const canGo = (by: number) => Math.abs(by) <= REEL_COVERS && latest.current.has(by);

    const onStart = (e: TouchEvent) => {
      if (leaving) return;
      if (e.touches.length !== 1) {
        if (finger) land(passed);
        finger = null;
        return;
      }
      if ((e.target as Element).closest('input, [data-own-scroll]')) return;
      // Caught in the middle of a slide: it goes on from where it is
      clearTimeout(timer);
      const from = new DOMMatrix(getComputedStyle(el).transform).m42;
      put(0, from, false);
      finger = { x: e.touches[0].clientX, y: e.touches[0].clientY, from };
      speed.add(e);
    };
    const onMove = (e: TouchEvent) => {
      if (!finger) return;
      speed.add(e);
      const { clientX, clientY } = e.touches[0];
      let dx = clientX - finger.x;
      let dy = clientY - finger.y;
      if (!finger.axis) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) <= SWIPE_LOCK) return;
        const atEdge = finger.x < SWIPE_EDGE && !isStoreApp();
        const atRightEdge = finger.x > window.innerWidth - SWIPE_EDGE && !isStoreApp();
        const isSideways = Math.abs(dx) > Math.abs(dy) * 1.5 && !passed;
        finger.axis = Math.abs(dy) > Math.abs(dx) ? 'y' : !isSideways ? 'none' : dx > 0 ? (atEdge ? 'none' : 'x') : latest.current.aside && !atRightEdge ? 'aside' : 'none';
        if (finger.axis === 'aside') {
          finger.x -= SWIPE_LOCK;
          latest.current.aside?.near();
        }
        // From here on 1:1, without a jump over the distance it took to tell
        if (finger.axis === 'x') finger.x += SWIPE_LOCK;
        if (finger.axis === 'y') finger.y += Math.sign(dy) * SWIPE_LOCK;
        dx = clientX - finger.x;
        dy = clientY - finger.y;
      }
      if (finger.axis === 'x') put(Math.max(0, dx), 0, false);
      if (finger.axis === 'aside') putAside(Math.min(0, dx), false);
      if (finger.axis === 'y') {
        const rest = -passed * el.clientHeight;
        let off = finger.from + dy - rest;
        if (!canGo(passed + (off < 0 ? 1 : -1))) off = Math.sign(off) * BOUNCE_PX * (1 - Math.exp(-Math.abs(off) / (BOUNCE_PX * 2)));
        put(0, rest + off, false);
      }
    };
    const onEnd = (e: TouchEvent) => {
      const f = finger;
      finger = null;
      if (!f) return;
      const letGo = e.type === 'touchend';
      const v = speed.at(e);
      if (letGo && f.axis === 'x' && swipeDone(e.changedTouches[0].clientX - f.x, v.x)) {
        leaving = true;
        put(el.clientWidth, 0, true);
        timer = setTimeout(() => {
          const isGoing = latest.current.leave();
          timer = setTimeout(
            () => {
              leaving = false;
              put(0, 0, false);
            },
            isGoing ? GIVE_UP_MS : 0
          );
        }, ms);
        return;
      }
      if (f.axis === 'aside') {
        const isIn = letGo && swipeDone(f.x - e.changedTouches[0].clientX, -v.x);
        putAside(isIn ? 'in' : 'out', true);
        leaving = isIn;
        timer = setTimeout(() => {
          leaving = false;
          if (isIn) latest.current.aside?.open();
          else if (latest.current.aside?.page.current) latest.current.aside.page.current.style.visibility = 'hidden';
        }, ms);
        return;
      }
      if (letGo && f.axis === 'y') {
        const dy = e.changedTouches[0].clientY - f.y;
        const by = dy < 0 ? 1 : -1;
        if (swipeDone(Math.abs(dy), -by * v.y) && canGo(passed + by)) return land(passed + by);
      }
      land(passed);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      clearTimeout(timer);
      el.style.transition = '';
      el.style.transform = '';
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [box, enabled]);
}
