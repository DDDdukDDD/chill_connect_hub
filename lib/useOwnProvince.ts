'use client';

import { useEffect, useRef } from 'react';
import { ALL_PROVINCES, ONLINE } from '@/lib/discoverMatch';
import { useAuth } from '@/lib/useAuth';

const KEY = 'this-week-province';
const kept = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // no storage: start from the default below
  }
};

/**
 * The province on the four กิจกรรม tabs (/this-week, /community, /events, /spots). One in the link wins; then the one last
 * picked on any of them, ทั่วประเทศ too (owner 2026-12-04: it was lost between the tabs); then a signed-in member's own,
 * like the top bar search (owner 2026-11-01), if `startsIn` agrees. Only once, and only while nothing else is picked. The
 * server page still renders ทั่วประเทศ, so search engines read the whole list.
 */
export function useKeptProvince(urlProvince: string | null, current: string, apply: (province: string) => void, startsIn?: (province: string) => boolean) {
  const own = useAuth().member?.province;
  const done = useRef(false);
  /** The last province that is not a new pick: what the page opened with, or what was applied here */
  const known = useRef(current);
  useEffect(() => {
    if (current === known.current) return;
    known.current = current;
    done.current = true;
    if (current === ONLINE) return; // ตี้ only
    try {
      localStorage.setItem(KEY, current);
    } catch {
      // Kept in the links between the tabs only
    }
  }, [current]);
  useEffect(() => {
    if (done.current || urlProvince) return;
    const start = kept() ?? own;
    if (!start) return;
    done.current = true;
    if (current !== ALL_PROVINCES || start === ALL_PROVINCES || (!kept() && startsIn && !startsIn(start))) return;
    known.current = start;
    apply(start);
  }, [own, urlProvince, current, apply, startsIn]);
}
