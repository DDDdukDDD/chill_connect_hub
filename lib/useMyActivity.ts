'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { EventItem } from '@/data/mockData';
import { useMemberSession } from './useMemberSession';
import { offerInstall } from './installOffer';

/**
 * The signed-in member's events and saved places, read from the account (GET /api/auth/member/activity).
 * One store for the whole app: My Hub renders from it and every "join" button writes through it.
 *
 * Bridge for older pages: the lists are mirrored into the localStorage keys those pages read
 * (`joined_event_ids`, `favorites`, `favorite_spots`), and hearts toggled there are sent to the account.
 * Pages should move to `useMyActivity()` over time and stop touching localStorage.
 */
export type ActivityEvent = EventItem & { joinedAt?: string; cancelledAt?: string; isHost?: boolean; checkedInAt?: string; missedAt?: string; hasHostCheckIn?: boolean; pendingAt?: string; pendingDate?: string };

interface ActivityState {
  isLoaded: boolean;
  joined: ActivityEvent[];
  hosted: ActivityEvent[];
  cancelled: ActivityEvent[];
  /** ตี้ signed up for before the email was confirmed (BE-392): no seat yet */
  pending: ActivityEvent[];
  joinedIds: string[];
  pendingIds: string[];
  savedSpotIds: string[];
  savedEventIds: string[];
  /** ตี้ the member already reviewed (one review per ตี้) */
  reviewedEventIds: string[];
}

const EMPTY: ActivityState = { isLoaded: false, joined: [], hosted: [], cancelled: [], pending: [], joinedIds: [], pendingIds: [], savedSpotIds: [], savedEventIds: [], reviewedEventIds: [] };
const MIRROR = { joined: 'joined_event_ids', events: 'favorites', spots: 'favorite_spots' } as const;

// Whose saved lists the browser copy holds. Without it, the lists of the member who used this browser before
// were taken for hearts made while signed out and added to the next member's account
const SAVED_OWNER_KEY = 'cch_saved_owner';

/** Empties the browser copy of the saved lists when it belongs to an account other than the one now signed in */
function dropSavedListsOfAnotherAccount() {
  try {
    const owner = localStorage.getItem(SAVED_OWNER_KEY);
    if (!owner || owner === memberId) return;
    localStorage.setItem(MIRROR.events, '[]');
    localStorage.setItem(MIRROR.spots, '[]');
    localStorage.removeItem(SAVED_OWNER_KEY);
  } catch {
    /* storage unavailable */
  }
}

let state: ActivityState = EMPTY;
let memberId: string | null = null;
const listeners = new Set<() => void>();

const readList = (key: string): string[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
};
const writeList = (key: string, value: string[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
};

function setState(next: Partial<ActivityState>, mirrorSaved = true) {
  state = { ...state, ...next };
  if (typeof window !== 'undefined') {
    writeList(MIRROR.joined, state.joinedIds);
    if (mirrorSaved && memberId) {
      writeList(MIRROR.events, state.savedEventIds);
      writeList(MIRROR.spots, state.savedSpotIds);
      try {
        localStorage.setItem(SAVED_OWNER_KEY, memberId);
      } catch {
        /* storage unavailable */
      }
    }
  }
  listeners.forEach((l) => l());
}

async function post(body: Record<string, unknown>) {
  try {
    const res = await fetch('/api/auth/member/activity', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => null);
    return { ok: res.ok && json?.success !== false, status: res.status, json };
  } catch {
    return { ok: false, status: 0, json: null };
  }
}

export const activityActions = {
  refresh: async () => {
    // Signed out, or a different member than last time: the saved lists left in this browser are not theirs
    dropSavedListsOfAnotherAccount();
    if (!memberId) return setState({ ...EMPTY, isLoaded: true }, false);
    const forMember = memberId;
    const json = await fetch('/api/auth/member/activity', { cache: 'no-store' }).then((res) => res.json()).catch(() => null);
    if (!json || forMember !== memberId) return;
    // First visit after this change: hearts kept only in this browser are added to the account once
    const mergedKey = `cch_activity_merged_${forMember}`;
    let savedEventIds: string[] = json.savedEventIds ?? [];
    let savedSpotIds: string[] = json.savedSpotIds ?? [];
    if (!localStorage.getItem(mergedKey)) {
      for (const [kind, key, known] of [['event', MIRROR.events, savedEventIds], ['spot', MIRROR.spots, savedSpotIds]] as const) {
        for (const id of readList(key).filter((x) => !known.includes(x)).slice(0, 100)) {
          const res = await post({ action: 'save', kind, id });
          if (res.ok) {
            savedEventIds = res.json.savedEventIds;
            savedSpotIds = res.json.savedSpotIds;
          }
        }
      }
      try {
        localStorage.setItem(mergedKey, '1');
      } catch {
        /* storage unavailable */
      }
    }
    setState({ isLoaded: true, joined: json.joined ?? [], hosted: json.hosted ?? [], cancelled: json.cancelled ?? [], pending: json.pending ?? [], joinedIds: json.joinedIds ?? [], pendingIds: json.pendingIds ?? [], savedEventIds, savedSpotIds, reviewedEventIds: json.reviewedEventIds ?? [] });
  },

  /** Joins an event. `ok` is false with a message to show when the server refuses (full, ended, account not verified, signed out). */
  /** `date` (YYYY-MM-DD) picks one date of a recurring ตี้; the result's event is that date's own event */
  /** `status: 'pending'`: the email is not confirmed yet, so the ตี้ waits in My Hub and the link was sent (`devVerifyUrl` locally) */
  /** `invite`: the ตี้ invitation link the member came through, so the friend who asked hears they signed up */
  join: async (eventId: string, date?: string, invite?: string): Promise<{ ok: boolean; message: string; status?: string; event?: EventItem; devVerifyUrl?: string; needsGender?: boolean }> => {
    const res = await post({ action: 'join', eventId, ...(date ? { date } : {}), ...(invite ? { invite } : {}) });
    // needsGender: a ตี้ for one gender, and the member has not said theirs (lib/members/genderRule.ts): ask, then join again
    if (!res.ok) return { ok: false, message: res.json?.message || (res.status === 401 ? 'กรุณาเข้าสู่ระบบก่อน' : 'เข้าร่วมไม่สำเร็จ ลองอีกครั้งนะ'), status: res.json?.status, needsGender: res.json?.needsGender === true };
    await activityActions.refresh();
    // A notice now has a reason to arrive (ตี้ changes, chat), so suggest the home screen (lib/installOffer.ts)
    offerInstall('join');
    return { ok: true, message: res.json.message, status: res.json.status, event: res.json.event, devVerifyUrl: res.json.devVerifyUrl };
  },

  leave: async (eventId: string): Promise<{ ok: boolean; message: string; event?: EventItem }> => {
    const res = await post({ action: 'leave', eventId });
    if (!res.ok) {
      // Already not on the list (left in another tab or device): show what the account says instead of a stuck button
      if (res.status === 404) {
        await activityActions.refresh();
        return { ok: true, message: 'ยกเลิกการเข้าร่วมแล้ว' };
      }
      return { ok: false, message: res.json?.message || 'ยกเลิกไม่สำเร็จ ลองอีกครั้งนะ' };
    }
    await activityActions.refresh();
    return { ok: true, message: 'ยกเลิกการเข้าร่วมแล้ว', event: res.json.event ?? undefined };
  },

  /** "ไม่ได้ไป" (missed) or "ไปแล้ว" on an ended event without a host check-in; kept on the account */
  setMissed: async (eventId: string, missed: boolean): Promise<{ ok: boolean; message?: string }> => {
    const res = await post({ action: 'missed', eventId, missed });
    if (!res.ok) return { ok: false, message: res.json?.message || 'บันทึกไม่สำเร็จ ลองอีกครั้งนะ' };
    const missedAt = missed ? new Date().toISOString() : undefined;
    setState({ joined: state.joined.map((e) => (e.id === eventId ? { ...e, missedAt } : e)) });
    return { ok: true };
  },

  forgetCancelled: async (eventId: string) => {
    const res = await post({ action: 'forget_cancelled', eventId });
    if (res.ok) setState({ cancelled: state.cancelled.filter((e) => e.id !== eventId) });
    return res.ok;
  },

  setSaved: async (kind: 'spot' | 'event', id: string, saved: boolean) => {
    const res = await post({ action: saved ? 'save' : 'unsave', kind, id });
    if (res.ok) setState({ savedEventIds: res.json.savedEventIds, savedSpotIds: res.json.savedSpotIds });
    return res.ok;
  },
};

/** Hearts toggled by older pages land in localStorage; this sends the difference to the account */
async function pushLocalHearts() {
  if (!memberId || !state.isLoaded) return;
  // Hearts on the home page and ตี้ pages stayed in this key until 2026-11-03 and never reached the account: bring them over once
  const stranded = readList('favorite_events').filter((id) => !state.savedEventIds.includes(id));
  try {
    localStorage.removeItem('favorite_events');
  } catch {
    /* storage unavailable */
  }
  for (const id of stranded.slice(0, 50)) await activityActions.setSaved('event', id, true);
  for (const [kind, key, known] of [['event', MIRROR.events, state.savedEventIds], ['spot', MIRROR.spots, state.savedSpotIds]] as const) {
    const local = readList(key);
    const added = local.filter((id) => !known.includes(id));
    const removed = known.filter((id) => !local.includes(id));
    for (const id of added.slice(0, 20)) await activityActions.setSaved(kind, id, true);
    for (const id of removed.slice(0, 20)) await activityActions.setSaved(kind, id, false);
  }
}

/** Mount once per page (the Navbar does): keeps the store in step with the signed-in member */
const SYNC_FRESH_MS = 60_000;
let lastSync: { id: string | null; at: number } = { id: null, at: 0 };

export function useActivitySync() {
  const session = useMemberSession();
  const id = session.member?.id ?? null;
  useEffect(() => {
    if (!session.isLoaded) return;
    memberId = id;
    // The top bar is drawn anew on each page: a change here updates this state at once, so moving between pages need not ask again
    const stillFresh = id && lastSync.id === id && state.isLoaded && Date.now() - lastSync.at < SYNC_FRESH_MS;
    if (!stillFresh) {
      lastSync = { id, at: Date.now() };
      void activityActions.refresh();
    }
    if (!id) return;
    const timer = setInterval(() => void pushLocalHearts(), 2500);
    return () => clearInterval(timer);
  }, [session.isLoaded, id]);
}

export function useMyActivity(): ActivityState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => EMPTY
  );
}
