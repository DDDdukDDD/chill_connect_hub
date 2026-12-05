'use client';

import React, { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { isStoreApp } from '@/lib/appClient';
import { SwipePill } from '@/components/SwipePill';
import { fingerSpeed, sidewaysScroller, SWIPE_AT, SWIPE_EDGE, SWIPE_LOCK, swipeDone } from '@/lib/swipe';

/**
 * Where a swipe goes: another page, or a tab inside this one. With `panel` (null: plain grey) the page itself follows the
 * finger, as Home's chats do, and the panel is what comes into sight; `slide` on PageSwipe says how.
 */
export type SwipeTo = { label: string; href: string } | { label: string; go: () => void; panel?: React.ReactNode };

/** How far a sliding page is, 0 to 1, for what moves along with it (the ring on the กิจกรรม tabs) */
export type SwipeFollow = { side: 'prev' | 'next'; share: number; settling: boolean };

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

/** In step with duration-200 on the panels */
const SLIDE_MS = 200;
/** If going there leads nowhere, the page comes back rather than staying away */
const GIVE_UP_MS = 3000;
type Slide = { els: HTMLElement[]; top: number; phase: 'drag' | 'back' | 'leave'; pill: boolean };

/** The bottom edge of the top bar, which stays still */
const barBottom = () => Math.max(0, document.querySelector('header')?.getBoundingClientRect().bottom ?? 0);

/** What follows the finger: 'beside', all that lies under the [data-swipe-bar] row in <main>; 'under', the whole page between the two bars */
function startSlide(how: 'beside' | 'under'): Slide | null {
  const main = document.querySelector('main');
  const top = barBottom();
  if (!main) return null;
  if (how === 'under') return { els: [...(main.parentElement?.querySelectorAll<HTMLElement>(':scope > main, :scope > footer') ?? [])], top, phase: 'drag', pill: false };
  const bar = main.querySelector('[data-swipe-bar]');
  if (!bar) return null;
  const els: HTMLElement[] = [];
  for (let el = bar.parentElement; el && el !== main; el = el.parentElement) {
    for (let next = el.nextElementSibling; next; next = next.nextElementSibling) if (next instanceof HTMLElement) els.push(next);
  }
  const under = bar.getBoundingClientRect().bottom;
  // Scrolled down, the tabs are out of sight: the pill says where it goes
  return { els, top: Math.max(top, under), phase: 'drag', pill: under <= top };
}

/**
 * Swipe sideways on a main page (phones and tablets, owner 2026-12-03): one meaning everywhere, the tab beside this one.
 * Right is `prev` (home on the first tab), left is `next`. A pill comes in from the side the finger pulls from and says
 * where it goes; it turns dark once letting go will go there, so a swipe can still be taken back.
 * `inside`: a swipe starting in that part of the page goes by its own sides (the tabs lower down on a profile).
 * A row of cards keeps its swipe until it is at its end that way (owner 2026-12-03: they fill much of สัปดาห์นี้); from
 * there it takes a full swipe, not a flick. Text boxes, an open dialog and the phone's own edges are left alone. Home has its own swipes
 * (SwipeToChat, SwipeLook).
 * Where the target has a `panel` the page moves instead of the pill (owner 2026-12-05): `slide="beside"` brings the next
 * tab in next to the content, `slide="under"` slides the page off what it came from. Other pages can have it the same way.
 */
export function PageSwipe({ prev, next, inside, slide: how, onFollow }: Sides & {
  inside?: Sides & { selector: string };
  slide?: 'beside' | 'under';
  /** Must keep its identity (a state setter) */
  onFollow?: (follow: SwipeFollow | null) => void;
}) {
  const router = useRouter();
  const [pull, setPull] = useState<{ to: SwipeTo; side: 'prev' | 'next'; far: number; slide?: Slide } | null>(null);
  /** Sliding away: no new swipe until it is there */
  const leaving = useRef(false);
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

  const slide = pull?.slide;
  const phase = slide?.phase;
  const els = slide?.els;
  useLayoutEffect(() => {
    if (!pull || !slide) return;
    const width = window.innerWidth;
    const far = slide.phase === 'leave' ? width : slide.phase === 'back' ? 0 : Math.min(width, pull.far);
    for (const el of slide.els) {
      Object.assign(el.style, {
        transition: slide.phase === 'drag' ? 'none' : `transform ${SLIDE_MS}ms ease-out`,
        transform: `translateX(${pull.side === 'prev' ? far : -far}px)`,
      });
      // Over the panel it slides off
      if (how === 'under') Object.assign(el.style, { position: 'relative', zIndex: '1' });
    }
    onFollow?.({ side: pull.side, share: far / width, settling: slide.phase !== 'drag' });
  }, [pull, slide, how, onFollow]);
  // Back in place, or the page is gone
  useLayoutEffect(() => {
    if (!els) return;
    return () => {
      for (const el of els) Object.assign(el.style, { transition: '', transform: '', position: '', zIndex: '' });
      onFollow?.(null);
    };
  }, [els, onFollow]);
  useEffect(() => {
    if (phase !== 'back') return;
    const timer = setTimeout(() => setPull(null), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [phase]);
  // A slow page keeps its grey tiles; a "back" that went nowhere brings this page back
  useEffect(() => {
    if (phase !== 'leave' || going) return;
    const timer = setTimeout(() => {
      leaving.current = false;
      setPull(null);
    }, SLIDE_MS + GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [phase, going]);

  useEffect(() => {
    let start: { x: number; y: number; sides: Sides; row?: { left: number; right: number }; part?: Element; to?: SwipeTo; side?: 'prev' | 'next'; slide?: Slide } | null = null;
    const speed = fingerSpeed();
    const drop = () => {
      start = null;
      // A page on its way out goes on; one that was let go slides back into place
      if (!leaving.current) setPull((p) => (p?.slide ? { ...p, slide: { ...p.slide, phase: 'back' } } : null));
    };
    const onStart = (e: TouchEvent) => {
      if (leaving.current) return;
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
        if (Math.abs(dx) <= Math.abs(dy) || !to) return drop();
        // A thumb sets off on a slant: wait to see where it goes (as on Home, SwipeLook)
        if (Math.abs(dx) <= Math.abs(dy) * 1.2) return;
        if (start.row && start.row[side === 'prev' ? 'left' : 'right'] > 2) return drop();
        start.side = side;
        start.to = to;
        if (how && 'panel' in to) start.slide = startSlide(how) ?? undefined;
      }
      setPull({ to: start.to!, side: start.side, far: Math.max(0, start.side === 'prev' ? dx : -dx), slide: start.slide });
    };
    const onEnd = (e: TouchEvent) => {
      const s = start;
      if (!s?.to || e.type !== 'touchend') return drop();
      const way = s.side === 'prev' ? 1 : -1;
      const far = way * (e.changedTouches[0].clientX - s.x);
      if (!swipeDone(far, way * speed.at(e).x) || (s.row && far <= SWIPE_AT)) return drop();
      const to = s.to;
      if (s.slide) {
        start = null;
        leaving.current = true;
        // Not tied to this page being drawn: a loading screen may give way to the real page in the middle of the slide
        if ('go' in to) setTimeout(() => startGoing(to.go), SLIDE_MS);
        return setPull({ to, side: s.side!, far, slide: { ...s.slide, phase: 'leave' } });
      }
      drop();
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
  }, [router, how]);

  if (!pull) return null;
  const isPrev = pull.side === 'prev';
  const pill = <SwipePill label={pull.to.label} Icon={isPrev ? ArrowLeft : ArrowRight} side={isPrev ? 'left' : 'right'} far={pull.far} going={going} />;
  if (!slide) return pill;
  const panel = 'panel' in pull.to ? pull.to.panel : null;
  const far = phase === 'leave' ? '100vw' : phase === 'back' ? '0px' : `${pull.far}px`;
  const ease = phase === 'drag' ? '' : 'transition-transform duration-200 ease-out';
  // In the body: <main> moves, and what is fixed inside it would move along
  return createPortal(
    how === 'under' ? (
      <>
        <div aria-hidden="true" className="fixed inset-0 z-0 overflow-hidden bg-slate-50 pointer-events-none">
          {panel && (
            <div style={{ paddingTop: slide.top + 16, transform: `translateX(calc(-25vw + ${far} * 0.25))` }} className={`h-full bg-white px-4 sm:px-6 lg:px-8 ${ease}`}>
              {panel}
            </div>
          )}
        </div>
        {/* The page's own white, under its content: <main> and the footer are see-through and shorter than the screen */}
        <div aria-hidden="true" style={{ transform: `translateX(${far})` }} className={`fixed inset-0 z-0 bg-white shadow-2xl pointer-events-none ${ease}`} />
      </>
    ) : (
      <>
        <div aria-hidden="true" style={{ top: slide.top, transform: `translateX(calc(${isPrev ? '-100vw' : '100vw'} ${isPrev ? '+' : '-'} ${far}))` }} className={`fixed inset-x-0 bottom-0 z-30 overflow-hidden bg-white px-4 pt-3 sm:px-6 sm:pt-4 lg:px-8 pointer-events-none ${ease}`}>
          {panel}
        </div>
        {slide.pill && phase !== 'back' && pill}
      </>
    ),
    document.body
  );
}
