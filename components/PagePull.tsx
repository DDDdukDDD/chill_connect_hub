'use client';

import React, { Fragment, useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { PullToRefresh } from '@/components/home/PullToRefresh';
import { activityActions } from '@/lib/useMyActivity';

/**
 * Pull down at the top of a main page to load it again (owner 2026-12-03), as on Home. The page stays as it is until the
 * server has answered; then it is drawn anew, so the lists it reads in the browser are asked again too. The address keeps
 * the search and the filters that live there.
 */
export function PagePull({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [round, setRound] = useState(0);
  const [isLoading, startLoading] = useTransition();
  const done = useRef<(() => void) | null>(null);
  const refresh = useCallback(async () => {
    const page = new Promise<void>((resolve) => {
      done.current = resolve;
      startLoading(() => {
        router.refresh();
        setRound((n) => n + 1);
      });
    });
    await Promise.all([page, activityActions.refresh()]);
  }, [router]);
  useEffect(() => {
    if (isLoading) return;
    done.current?.();
    done.current = null;
  }, [isLoading, round]);
  return (
    <>
      <PullToRefresh onRefresh={refresh} />
      <Fragment key={round}>{children}</Fragment>
    </>
  );
}
