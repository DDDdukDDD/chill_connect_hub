'use client';

import { useEffect } from 'react';

/**
 * Which page a detail page was opened from, in this tab only: its back link and the swipe to the right (DetailBackLink,
 * BackSwipe) return there through the browser's history, so the reader is where they left off. Home first (owner
 * 2026-11-16), every page since 2026-12-05. A page opened from outside has no note and goes to its section's list.
 * Posts have their own return (components/moments/momentsReturn.ts).
 */
const KEY = 'back:from';
/** A note older than this is stale: the reader has moved on */
const FRESH_MS = 30 * 60 * 1000;
const MOST = 30;

type Notes = Record<string, { from: string; at: number }>;

function read(): Notes {
  try {
    return (JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Notes | null) ?? {};
  } catch {
    return {};
  }
}

function remember(path: string, from: string) {
  const others = Object.entries(read()).filter(([key]) => key !== path).sort((a, b) => b[1].at - a[1].at).slice(0, MOST - 1);
  try {
    sessionStorage.setItem(KEY, JSON.stringify(Object.fromEntries([[path, { from, at: Date.now() }], ...others])));
  } catch {
    // Storage blocked: the back link keeps its usual place
  }
}

/** Which page a note is for: its path, and on /profile also whose (?id=), so one profile opened from another has its own */
export function pageKey(pathname: string, search = ''): string {
  return pathname === '/profile' ? `/profile?id=${new URLSearchParams(search).get('id') || 'me'}` : pathname;
}

/** The path the page with this key (`pageKey`) was opened from in this tab, a moment ago; null when nobody here opened it */
export function openedFrom(key: string): string | null {
  const note = read()[key];
  return note && Date.now() - note.at < FRESH_MS ? note.from : null;
}

/** Notes that this page opens `href`: links do it by themselves (useExitNotes), a swipe that goes to a page calls it */
export function noteOpening(href: string) {
  const url = new URL(href, window.location.href);
  const to = pageKey(url.pathname, url.search);
  if (url.origin !== window.location.origin || to === pageKey(window.location.pathname, window.location.search)) return;
  remember(to, window.location.pathname);
}

/** In the top bar, so on every page: each link followed (from dialogs on top of it too) is noted */
export function useExitNotes() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      // A new tab leaves this one where it is
      if (!link || link.target === '_blank' || event.metaKey || event.ctrlKey || event.shiftKey) return;
      noteOpening(link.href);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
}
