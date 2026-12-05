'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { PageSwipe } from '@/components/PageSwipe';
import { TilesSkeleton } from '@/components/discover/DiscoverSkeleton';
import { openedFrom } from '@/lib/backFromHome';

/** Pages the link names when the reader came from them; the section's own list keeps the label it was given */
const BACK_TO: Record<string, string> = { '/': 'กลับหน้าหลัก', '/this-week': 'กลับสัปดาห์นี้' };
const TILE_LISTS = ['/this-week', '/community', '/events', '/spots'];

/**
 * The back link at the top of a detail page: to the section's list, or to หน้าหลัก or สัปดาห์นี้ when the page was opened
 * from there (lib/backFromHome.ts). Back uses the browser's history, so the list or feed is where the reader left it.
 * The server renders the section link; where the reader came from is known only in the browser.
 * A finger to the right slides the page away and goes back too, to whatever page opened this one (owner 2026-12-05).
 */
export function DetailBackLink({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [from, setFrom] = useState<string | null>(null);
  useEffect(() => {
    // Read once the page is in the browser; the note lives in this tab's storage
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFrom(openedFrom(pathname));
  }, [pathname]);
  const named = from === null ? undefined : BACK_TO[from];
  const goBack = () => (from !== null && window.history.length > 1 ? router.back() : router.push(href));
  return (
    <>
      <PageSwipe slide="under" prev={{ label: named ?? label, go: goBack, panel: TILE_LISTS.includes(from ?? href) ? <TilesSkeleton dated={from === '/this-week'} /> : null }} />
      <Link
        href={named ? from! : href}
        onClick={(event) => {
          if ((!named && from !== href) || window.history.length < 2 || event.metaKey || event.ctrlKey || event.shiftKey) return;
          event.preventDefault();
          router.back();
        }}
        className="inline-flex items-center gap-1.5 min-h-10 text-sm font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        {named ?? label}
      </Link>
    </>
  );
}
