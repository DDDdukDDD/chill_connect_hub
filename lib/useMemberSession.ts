'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { turnPushOff } from './appClient';
import { forgetAll } from './clientMemory';
import { canSignInNatively, signInNatively } from './nativeAuth';
import type { AccountChoice, HostApplication, LoginMethod, MemberPreferences, MemberProfile, OAuthProvider, PublicMember } from './members/types';

/**
 * Member session for the public site. The server decides who is signed in via an httpOnly cookie;
 * this module keeps one shared copy of that answer for every component on the page (lib/useAuth.ts
 * reads the same store), and drives login, sign-up and logout.
 */
interface SessionState {
  isLoaded: boolean;
  member: PublicMember | null;
  /** Which login buttons work right now (social ones need provider credentials on the server) */
  providers: Record<LoginMethod, boolean>;
}

const EMPTY_PROVIDERS: Record<LoginMethod, boolean> = { email: true, google: false, facebook: false, apple: false, line: false };
const INITIAL: SessionState = { isLoaded: false, member: null, providers: EMPTY_PROVIDERS };

let state: SessionState = INITIAL;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function setState(next: Partial<SessionState>) {
  const before = state.member?.id;
  state = { ...state, ...next };
  // Signed out or another member signed in: what the pages remember was loaded for someone else
  if (state.isLoaded && (state.member?.id ?? null) !== (before ?? null)) forgetAll();
  // Legacy pages still read this flag directly; keep it in step with the real session
  try {
    if (state.isLoaded) localStorage.setItem('isLoggedIn', state.member ? 'true' : 'false');
  } catch {
    /* storage unavailable */
  }
  notifyListeners();
}

/** Subscribers re-read `state`; one that already holds it does not re-render */
function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export type SessionSeed = Pick<SessionState, 'member' | 'providers'>;

/**
 * The session a server page already read (the home page), given before the first render: the page knows the member
 * the moment it hydrates and skips GET /api/auth/member. Fills an empty store only; a later login or logout wins.
 * No listeners are told: components still hydrate with the server snapshot and pick this up right after.
 */
export function seedMemberSession(seed: SessionSeed) {
  if (state.isLoaded || inflight) return;
  state = { ...state, ...seed, isLoaded: true };
  try {
    localStorage.setItem('isLoggedIn', seed.member ? 'true' : 'false');
  } catch {
    /* storage unavailable */
  }
}

/** Re-reads the session from the server (deduplicated while a request is in flight) */
export function refreshMemberSession(): Promise<void> {
  if (!inflight) {
    inflight = fetch('/api/auth/member', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => setState({ isLoaded: true, member: json.member ?? null, providers: json.providers ?? EMPTY_PROVIDERS }))
      .catch(() => setState({ isLoaded: true }))
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

async function postJson(url: string, body: unknown, method = 'POST') {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new MemberActionError(json.message || 'ทำรายการไม่สำเร็จ', typeof json.field === 'string' ? json.field : undefined);
  return json;
}

/** A refused member action; ield names the form field the reason is about, when the server says */
export class MemberActionError extends Error {
  constructor(message: string, readonly field?: string) {
    super(message);
  }
}

export const memberActions = {
  /** Throws Error(message in Thai) on failure */
  register: async (input: { displayName?: string; email: string; password: string; consent: boolean; ageConfirmed: boolean; returnTo?: string }) => {
    const json = await postJson('/api/auth/member/register', input);
    setState({ isLoaded: true, member: json.member });
    // In development (no mailer) the server returns the verification link instead of emailing it
    try {
      if (json.verification?.devVerifyUrl) sessionStorage.setItem('cch_dev_verify_url', json.verification.devVerifyUrl);
    } catch {
      /* storage unavailable */
    }
    return json.member as PublicMember;
  },
  login: async (email: string, password: string) => {
    const json = await postJson('/api/auth/member/login', { email, password });
    setState({ isLoaded: true, member: json.member });
    return json.member as PublicMember;
  },
  logout: async () => {
    await turnPushOff().catch(() => undefined);
    await fetch('/api/auth/member', { method: 'DELETE' }).catch(() => undefined);
    setState({ member: null });
  },
  /** Full-page redirect to the provider; comes back to `returnTo` (new members via /onboarding) */
  /** Pass `consented: true` only when the member ticked the age and terms boxes on the sign-up screen */
  /** Returns a promise only in the store app; it resolves `false` when the member closed the sheet (the caller re-enables its buttons) */
  loginWith: (provider: OAuthProvider, returnTo: string = window.location.pathname + window.location.search, consented = false): Promise<boolean> | void => {
    // The store app: the system sign-in sheet, then a full load of where to go so every part sees the new session
    // (lib/nativeAuth.ts). A failure lands on /login with its message, like the web flow; closing the sheet does nothing
    if (canSignInNatively()) {
      return signInNatively(provider, returnTo, consented)
        .then((next) => {
          if (!next) return false;
          window.location.assign(next);
          return true;
        })
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่';
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load, as the web flow's redirect
          window.location.assign(`/login?auth_error=${encodeURIComponent(message)}&returnTo=${encodeURIComponent(returnTo)}`);
          return true;
        });
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- API route that redirects off-site
    window.location.href = `/api/auth/member/oauth/${provider}?returnTo=${encodeURIComponent(returnTo)}${consented ? '&consent=1' : ''}`;
  },
  /** Emails a reset link; resolves with devResetUrl when the server has no mailer (development) */
  requestPasswordReset: async (email: string) => {
    const json = await postJson('/api/auth/member/password-reset', { email });
    return { minutes: json.minutes as number, devResetUrl: json.devResetUrl as string | undefined };
  },
  confirmPasswordReset: async (token: string, password: string) => {
    const json = await postJson('/api/auth/member/password-reset/confirm', { token, password });
    setState({ isLoaded: true, member: json.member });
    return json.member as PublicMember;
  },
  /** Saves onboarding answers to the account; ids not in master data are dropped by the server */
  savePreferences: async (preferences: Omit<MemberPreferences, 'updatedAt'>) => {
    const json = await postJson('/api/auth/member/preferences', preferences, 'PUT');
    setState({ member: json.member });
    return json.preferences as MemberPreferences;
  },
  /** Records that the member accepted the community pledge */
  acceptPledge: async () => {
    const json = await postJson('/api/auth/member/pledge', { accept: true });
    setState({ member: json.member });
    return json.member as PublicMember;
  },
  /**
   * Sends the "confirm your email" link again; resolves with devVerifyUrl when the server has no mailer.
   * `returnTo` is where the "verified" screen sends the member back (e.g. the ตี้ they were joining).
   */
  sendEmailVerification: async (returnTo?: string) => {
    const json = await postJson('/api/auth/member/verify-email', returnTo ? { returnTo } : {});
    return { sent: Boolean(json.sent), alreadyVerified: Boolean(json.alreadyVerified), devVerifyUrl: json.devVerifyUrl as string | undefined };
  },
  /** Puts an email on an account without a password (LINE) and sends the link that confirms it */
  addEmail: async (email: string, returnTo?: string) => {
    const json = await postJson('/api/auth/member/email', { email, ...(returnTo && { returnTo }) });
    if (state.member && json.member && state.member.id === json.member.id) setState({ member: json.member });
    return { sent: Boolean(json.sent), devVerifyUrl: json.devVerifyUrl as string | undefined };
  },
  sendPhoneCode: async (phone: string) => {
    const json = await postJson('/api/auth/member/phone', { phone });
    return { devCode: json.devCode as string | undefined };
  },
  confirmPhoneCode: async (code: string) => {
    const json = await postJson('/api/auth/member/phone/confirm', { code });
    if (state.member && state.member.id === json.member.id) setState({ member: json.member });
    return json.member as PublicMember;
  },
  confirmEmailVerification: async (token: string) => {
    const json = await postJson('/api/auth/member/verify-email/confirm', { token });
    if (state.member && state.member.id === json.member.id) setState({ member: json.member });
    return { member: json.member as PublicMember, settled: (json.settled ?? []) as { eventId: string; title: string; outcome: 'joined' | 'waitlist' | 'closed' }[] };
  },
  submitHostApplication: async (input: { kind: HostApplication['kind']; about: string; link?: string }) => {
    const json = await postJson('/api/auth/member/host-application', input);
    setState({ member: json.member });
    return json.application as HostApplication;
  },
  /** Name, photo and the optional "about me" details, with the list of fields to hide */
  saveProfile: async (changes: { displayName?: string; avatarUrl?: string } & Partial<MemberProfile>) => {
    const json = await postJson('/api/auth/member/profile', changes, 'PATCH');
    setState({ member: json.member });
    return json.details as MemberProfile;
  },
  updateProfile: async (changes: { displayName?: string; avatarUrl?: string }) => {
    const json = await postJson('/api/auth/member/profile', changes, 'PATCH');
    setState({ member: json.member });
    return json.member as PublicMember;
  },
  changePassword: (currentPassword: string, newPassword: string) => postJson('/api/auth/member/password', { currentPassword, newPassword }),
  /** Deleting a sub-account leaves the browser signed in as its owner (BE-393); deleting an owner signs out */
  deleteAccount: async () => {
    const json = await postJson('/api/auth/member/account', { confirm: 'DELETE' }, 'DELETE');
    if (!json.member) await turnPushOff().catch(() => undefined);
    setState({ member: json.member ?? null });
  },
  /** The owner and sub-accounts this member can switch between (BE-393) */
  listAccounts: async () => {
    const res = await fetch('/api/auth/member/accounts', { cache: 'no-store' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) throw new Error(json.message || 'โหลดรายชื่อบัญชีไม่สำเร็จ');
    return json as { accounts: AccountChoice[]; canCreate: boolean; max: number };
  },
  /** The session moves to that account; the caller reloads the page so nothing of the last account stays on screen */
  switchAccount: async (memberId: string) => {
    const json = await postJson('/api/auth/member/switch', { memberId });
    setState({ isLoaded: true, member: json.member });
    return json.member as PublicMember;
  },
  /** Makes a sub-account and switches to it */
  createSubAccount: async (input: { displayName: string; consent: boolean }) => {
    const json = await postJson('/api/auth/member/accounts', input);
    setState({ isLoaded: true, member: json.member });
    return json.member as PublicMember;
  },
};

// Long enough for a page that brings its own session (the home page) or its top bar to come first
const BACKGROUND_WAIT_MS = 1500;

/**
 * `background`: for the parts of the root layout (AppSetup, OnboardingResume). They hydrate before the page, so asking
 * at once sent GET /api/auth/member even when the home page was about to hand over the session it read on the server.
 */
export function useMemberSession(options?: { background?: boolean }) {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => INITIAL);
  const background = options?.background ?? false;

  useEffect(() => {
    // A seed (seedMemberSession) tells no one, so a part that hydrated before it still holds the empty snapshot:
    // nudge the subscribers once hydration is over. Without this OnboardingResume never saw the member on the home page
    if (state.isLoaded) {
      notifyListeners();
      return;
    }
    if (!background) {
      void refreshMemberSession();
      return;
    }
    const timer = setTimeout(() => {
      if (state.isLoaded) notifyListeners();
      else void refreshMemberSession();
    }, BACKGROUND_WAIT_MS);
    return () => clearTimeout(timer);
  }, [background]);

  return {
    ...snapshot,
    isLoggedIn: Boolean(snapshot.member),
    refresh: refreshMemberSession,
    ...memberActions,
  };
}
