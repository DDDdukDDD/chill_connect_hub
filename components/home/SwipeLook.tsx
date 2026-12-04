'use client';

import React, { useEffect, useRef, useState } from 'react';
import { GalleryVertical, LayoutGrid } from 'lucide-react';
import { SwipePill } from '@/components/SwipePill';
import { isStoreApp } from '@/lib/appClient';
import { fingerSpeed, sidewaysScroller, SWIPE_AT, SWIPE_EDGE, SWIPE_LOCK, swipeDone } from '@/lib/swipe';

/**
 * A finger going right across `area` turns สำหรับคุณ from the feed to the grid and back (phones and tablets; to the left
 * is SwipeToChat's). The pill names the look it goes to, as on the other pages (PageSwipe). It keeps its own state, so
 * the feed is not drawn again with every move of the finger. Most of a feed is photos, and a thumb sets off from the left
 * edge on a slant (owner 2026-12-04: it often did not catch): a post's photos give the swipe up while the first one shows,
 * for a full swipe and not a flick; the iPhone app has no back of its own at the edge, so there the edge counts; and a
 * slanted start waits to see where it goes. `area` needs `touch-pan-y touch-pinch-zoom`, or the browser
 * takes the sideways finger for itself.
 */
export function SwipeLook({ area, isGrid, onSwipe }: { area: React.RefObject<HTMLElement | null>; isGrid: boolean; onSwipe: () => void }) {
  const [far, setFar] = useState<number | null>(null);
  const latest = useRef(onSwipe);
  useEffect(() => {
    latest.current = onSwipe;
  }, [onSwipe]);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    let start: { x: number; y: number; inRow: boolean; sideways?: true } | null = null;
    const speed = fingerSpeed();
    const drop = () => {
      start = null;
      setFar(null);
    };
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      const row = sidewaysScroller(e.target);
      const atEdge = t.clientX < SWIPE_EDGE && !isStoreApp();
      if (e.touches.length !== 1 || atEdge || row === 'field' || (row && row.scrollLeft > 2) || document.querySelector('[role="dialog"], [data-dialog-shell]')) return drop();
      start = { x: t.clientX, y: t.clientY, inRow: Boolean(row) };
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
        if (dx <= dy) return drop();
        if (dx <= dy * 1.2) return;
        start.sideways = true;
      }
      setFar(Math.max(0, dx));
    };
    const onEnd = (e: TouchEvent) => {
      const s = start;
      drop();
      if (!s?.sideways || e.type !== 'touchend') return;
      const far = e.changedTouches[0].clientX - s.x;
      if (swipeDone(far, speed.at(e).x) && (!s.inRow || far > SWIPE_AT)) latest.current();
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
  }, [area]);

  if (far === null) return null;
  return <SwipePill label={isGrid ? 'ดูแบบฟีด' : 'ดูแบบตาราง'} Icon={isGrid ? GalleryVertical : LayoutGrid} side="left" far={far} />;
}
