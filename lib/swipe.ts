/** What the app's swipes share: how far, how fast, and where a finger is left alone. Browser only. */

/** How far a swipe must travel, and how far before it is known to go sideways or up and down */
export const SWIPE_AT = 80;
export const SWIPE_LOCK = 12;
/** A swipe starting this close to the left edge is the phone's own "back" */
export const SWIPE_EDGE = 24;
/** A flick: shorter than SWIPE_AT, but the finger was still moving this fast (px per ms) when it let go */
const FLICK_AT = 30;
const FLICK_SPEED = 0.35;
/** Speed is measured over at least this long before letting go; a finger still for REST_MS has none */
const SPEED_MS = 40;
const REST_MS = 80;

/** Something under the finger that scrolls sideways itself (Circles, rows of cards, a post's photos) keeps the swipe */
export const scrollsSideways = (target: EventTarget | null): boolean => Boolean(sidewaysScroller(target));

/** The row under the finger that scrolls sideways; 'field' for a text box or a part that takes no swipe at all */
export function sidewaysScroller(target: EventTarget | null): Element | 'field' | null {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (el.closest('[data-no-swipe], input, textarea, select, [contenteditable="true"]')) return 'field';
    if (el.scrollWidth > el.clientWidth + 4) {
      const overflow = getComputedStyle(el).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return el;
    }
  }
  return null;
}

/** Follows one finger: `add` on every start and move, `at` when it lets go gives px per ms each way (0 after a rest) */
export function fingerSpeed() {
  let points: { x: number; y: number; t: number }[] = [];
  return {
    add(e: TouchEvent) {
      if (e.type === 'touchstart') points = [];
      points.push({ x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp });
      if (points.length > 20) points.shift();
    },
    at(e: TouchEvent): { x: number; y: number } {
      const last = points[points.length - 1];
      if (!last || e.timeStamp - last.t > REST_MS) return { x: 0, y: 0 };
      // A busy phone sends few moves, so this may reach back to the touch itself
      const first = points.findLast((p) => p.t <= last.t - SPEED_MS) ?? points[0];
      const ms = Math.max(8, last.t - first.t);
      return { x: (last.x - first.x) / ms, y: (last.y - first.y) / ms };
    },
  };
}

/**
 * Whether letting go here finishes the swipe. `far` and `speed` count in the swipe's own direction: far enough, or a
 * short quick flick; never when the finger was on its way back.
 */
export function swipeDone(far: number, speed: number): boolean {
  if (speed < -FLICK_SPEED) return false;
  return far > SWIPE_AT || (far > FLICK_AT && speed > FLICK_SPEED);
}
