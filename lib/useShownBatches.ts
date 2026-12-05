'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const STORE_KEY = 'list-places';
/** Lists kept, the latest last */
const MOST = 12;
// How long to keep trying to reach the old place while the restored batches arrive
const RESTORE_MS = 4000;
// A page drawn this soon after the back button is what it brought back (it may wait for the network first)
const BACK_WINDOW_MS = 5000;
// Drawn and gone this fast: nothing was read, so what is stored stays
const JUST_DRAWN_MS = 1000;

// Set by the browser's back and forward buttons; a list opened from a link starts at its top
let cameBackAt = 0;
let restoringUntil = 0;
// Set by the กิจกรรม tabs: a tab opens where it was left (owner 2026-12-05), one opened from the menu at its top
let cameByTabAt = 0;
export const comeByTab = () => {
  cameByTabAt = Date.now();
};
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    cameBackAt = Date.now();
  });
}

const here = () => `${window.location.pathname}${window.location.search}`;

type Place = { where: string; batches: number; y: number };

function readAll(): Place[] {
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORE_KEY) || '[]');
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}
const readStored = () => readAll().find((place) => place.where === here());

function writeStored(value: Place) {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify([...readAll().filter((place) => place.where !== value.where), value].slice(-MOST)));
  } catch {
    // Private mode: back just returns to the first batch
  }
}

/** Follows the page down until it has grown enough to reach `y`; any touch or wheel leaves the reader in charge */
function scrollBackTo(y: number) {
  const stopAt = Date.now() + RESTORE_MS;
  let stopped = false;
  const stop = () => {
    stopped = true;
    restoringUntil = 0;
    window.removeEventListener('wheel', stop);
    window.removeEventListener('touchstart', stop);
  };
  window.addEventListener('wheel', stop, { passive: true });
  window.addEventListener('touchstart', stop, { passive: true });
  const step = () => {
    if (stopped) return;
    // Instant: the site scrolls smoothly by default, which would never arrive while this repeats
    window.scrollTo({ top: y, behavior: 'instant' });
    if (Math.abs(window.scrollY - y) < 2 || Date.now() > stopAt) return stop();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * How many batches a ค้นพบ list has on screen. Leaving for a detail page and pressing back returns to the same length
 * and place, even though the page is drawn anew; so does going to another กิจกรรม tab and back (comeByTab). Filters still
 * reset it with setBatches(1).
 */
export function useShownBatches() {
  const [batches, setBatches] = useState(1);
  const latest = useRef<Place>({ where: '', batches: 1, y: 0 });

  // By a tab: before the first paint, so the top of the list does not flash by
  useLayoutEffect(() => {
    if (Date.now() - cameByTabAt > BACK_WINDOW_MS) return;
    // Used once, after React's second run in development
    const used = setTimeout(() => {
      cameByTabAt = 0;
    }, 0);
    const stored = readStored();
    if (stored && (stored.y > 0 || stored.batches > 1)) {
      restoringUntil = Date.now() + RESTORE_MS;
      setBatches(stored.batches);
      scrollBackTo(stored.y);
    }
    return () => clearTimeout(used);
  }, []);
  useEffect(() => {
    const drawnAt = Date.now();
    const path = window.location.pathname;
    // A moment later: the router draws the page before the browser's back event reaches the listener above
    const afterDraw = setTimeout(() => {
      if (Date.now() - cameBackAt > BACK_WINDOW_MS) return;
      const stored = readStored();
      // One batch: the browser puts the page back by itself
      if (!stored || stored.batches <= 1) return;
      restoringUntil = Date.now() + RESTORE_MS;
      setBatches(stored.batches);
      scrollBackTo(stored.y);
    }, 0);
    const onScroll = () => {
      // The next page scrolling to its top
      if (window.location.pathname !== path) return;
      latest.current = { where: here(), batches: latest.current.batches, y: window.scrollY };
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(afterDraw);
      window.removeEventListener('scroll', onScroll);
      if (Date.now() - drawnAt < JUST_DRAWN_MS || Date.now() < restoringUntil) return;
      // The address has already changed by now, so this keeps the one seen last while on the list
      if (latest.current.where) writeStored(latest.current);
    };
  }, []);

  useEffect(() => {
    latest.current = { where: here(), batches, y: window.scrollY };
  }, [batches]);

  return [batches, setBatches] as const;
}
