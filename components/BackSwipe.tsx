'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { PageSwipe, type SwipeTo } from '@/components/PageSwipe';
import { skeletonFor } from '@/components/PageSkeletons';
import { openedFrom } from '@/lib/backFromHome';

/**
 * Back the way the reader came (owner 2026-12-05): through the browser's history to the page that opened this one
 * (lib/backFromHome.ts), or to `fallback` when it was opened from outside. That page comes into sight in grey as this
 * one slides off (PageSkeletons). `from` is that page, null when there is none.
 * `key` is the page's note key when the path alone does not name it (`pageKey`: a profile).
 */
export function useBackSwipe(fallback: string, label: string, key?: string): { to: SwipeTo & { go: () => void }; from: string | null } {
  const pathname = usePathname();
  const router = useRouter();
  const page = key ?? pathname;
  const [from, setFrom] = useState<string | null>(null);
  useEffect(() => {
    // Read once the page is in the browser; the note lives in this tab's storage
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFrom(openedFrom(page));
  }, [page]);
  const go = () => (from !== null && window.history.length > 1 ? router.back() : router.push(fallback));
  return { from, to: { label, go, panel: skeletonFor(from ?? fallback) } };
}

/** A finger to the right slides the page away and goes back (useBackSwipe), as on a detail page */
export function BackSwipe({ fallback, label }: { fallback: string; label: string }) {
  const { to } = useBackSwipe(fallback, label);
  return <PageSwipe slide="under" prev={to} />;
}

/**
 * The same way back as a button at the top of the page. A swipe is a shortcut, never the only way out: the iPhone app has
 * no back button of its own (owner 2026-12-05).
 */
export function BackButton({ to, className = '' }: { to: { label: string; go: () => void }; className?: string }) {
  return (
    <button type="button" onClick={to.go} className={`inline-flex items-center gap-1.5 min-h-10 text-sm font-bold text-slate-600 hover:text-slate-900 cursor-pointer ${className}`}>
      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
      {to.label}
    </button>
  );
}
