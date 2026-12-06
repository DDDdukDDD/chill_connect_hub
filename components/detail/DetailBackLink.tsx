'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { PageSwipe } from '@/components/PageSwipe';
import { useBackSwipe } from '@/components/BackSwipe';

/** Pages the link names when the reader came from them; the section's own list keeps the label it was given */
const BACK_TO: Record<string, string> = { '/': 'กลับหน้าหลัก', '/this-week': 'กลับสัปดาห์นี้' };

/**
 * The back link at the top of a detail page: to the section's list, or to หน้าหลัก or สัปดาห์นี้ when the page was opened
 * from there (lib/backFromHome.ts). Back uses the browser's history, so the list or feed is where the reader left it.
 * The server renders the section link; where the reader came from is known only in the browser.
 * A finger to the right slides the page away and goes back too, to whatever page opened this one (owner 2026-12-05).
 */
export function DetailBackLink({ href, label }: { href: string; label: string }) {
  const router = useRouter();
  const { to, from } = useBackSwipe(href, label);
  const named = from === null ? undefined : BACK_TO[from];
  return (
    <>
      <PageSwipe slide="under" prev={{ ...to, label: named ?? label }} />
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
