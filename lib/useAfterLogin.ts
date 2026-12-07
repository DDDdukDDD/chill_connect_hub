'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** The URL flag that carries what a visitor tapped through sign-up (LINE, onboarding, the email link) */
const PARAM = 'after';

export interface AfterLogin {
  /** Names what the visitor tapped, when the page asks for an account */
  ask: (action: string) => void;
  /** The membership popup handed over to the login popup: keep what was asked */
  keep: () => void;
  /** A popup closed without signing in */
  cancel: () => void;
  /** In AuthModal's onLoginSuccess */
  resume: () => void;
  /** For RequireMembershipModal and AuthModal: sign-up that leaves the page comes back with `?after=<action>` */
  returnTo: string | undefined;
  /** The action to do now (signed in), until `clearDue` */
  due: string | null;
  clearDue: () => void;
}

/**
 * Finishes what a visitor tapped before signing in, so they do not have to find the button again (FLOW_REVIEW 5.3,
 * 6.11, 7.3). After an in-page login, or back from a sign-up that left the page, `run(action)` is called once the page
 * has rendered signed in, so the handler sees the signed-in state, not the old one.
 *
 * Wiring: `ask(action)` when opening the membership popup; `returnTo` on that popup and on AuthModal; `keep()` when
 * the popup hands over to the login popup; `cancel()` when either closes; `resume()` in onLoginSuccess.
 * A page whose handlers are declared after the ones that call `ask` passes no `run` here and calls
 * `useRunAfterLogin(after, run)` below them.
 */
export function useAfterLogin(signedIn: boolean, run?: (action: string) => void): AfterLogin {
  const [pending, setPending] = useState<string | null>(null);
  const [queued, setQueued] = useState<string | null>(null);
  const [due, setDue] = useState<string | null>(null);
  const asked = useRef<string | null>(null);
  // `pending` read in the same tap that changes it (the popup closes, then the login popup opens)
  const pendingNow = useRef<string | null>(null);

  // Marked due here and run on the next render's effect, which sees the signed-in page
  useEffect(() => {
    if (!signedIn) return;
    if (queued) {
      setQueued(null);
      setDue(queued);
      return;
    }
    const url = new URL(window.location.href);
    const action = url.searchParams.get(PARAM);
    if (!action) return;
    // Dropped first, so a reload does not do it again
    url.searchParams.delete(PARAM);
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    setDue(action);
  }, [signedIn, queued]);

  const set = useCallback((action: string | null) => {
    pendingNow.current = action;
    setPending(action);
  }, []);
  const ask = useCallback((action: string) => {
    asked.current = action;
    set(action);
  }, [set]);
  const keep = useCallback(() => set(asked.current), [set]);
  // The membership popup closes itself before it opens the login popup, in the same tap: what was asked is
  // forgotten only after that tap, so keep() can still bring it back, and a later popup for something else
  // (opened without ask) does not inherit it
  const cancel = useCallback(() => {
    set(null);
    queueMicrotask(() => {
      if (pendingNow.current === null) asked.current = null;
    });
  }, [set]);
  // Only what is still pending: a login from the navbar after closing the popup does nothing extra
  const resume = useCallback(() => setQueued(pendingNow.current), []);
  const clearDue = useCallback(() => setDue(null), []);

  let returnTo: string | undefined;
  if (pending && typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set(PARAM, pending);
    returnTo = url.pathname + url.search;
  }
  const after: AfterLogin = { ask, keep, cancel, resume, returnTo, due, clearDue };
  useRunAfterLogin(after, run);
  return after;
}

/** Runs what is due with the handler of the current render; without `run` it waits for the page's own call */
export function useRunAfterLogin(after: Pick<AfterLogin, 'due' | 'clearDue'>, run: ((action: string) => void) | undefined) {
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });
  const { due, clearDue } = after;
  useEffect(() => {
    if (!due || !runRef.current) return;
    clearDue();
    runRef.current(due);
  }, [due, clearDue]);
}
