'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, X, Zap } from 'lucide-react';
import { ALL_PROVINCES, ONLINE, type DiscoverCounts, type DiscoverKind } from '@/lib/discoverMatch';
import { useDiscoverCounts } from '@/lib/useDiscoverCounts';
import { DiscoverSearch } from '@/components/discover/DiscoverSearch';
import { PillarTabs } from '@/components/discover/PillarTabs';

/** A picked filter wears its pillar's soft tint, border and dark text (DESIGN_SYSTEM.md, filters inside a pillar page) */
const PICKED: Record<DiscoverKind, string> = {
  meetups: 'bg-[#FFF4EE] border-[#F26430] text-[#C2410C]',
  fairs: 'bg-[#EEF4FA] border-[#2B527A] text-[#1F3D5C]',
  spots: 'bg-[#EBF3ED] border-[#4A7C59] text-[#2D5A3C]',
};

/** The shape of every filter pill (the four list pages, components/discover/FilterControls.tsx) */
export const FILTER_PILL =
  'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full border text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer';

/** Classes for a filter pill on a ค้นพบ page */
export const filterPillClass = (kind: DiscoverKind, picked: boolean) =>
  `${FILTER_PILL} ${picked ? `${PICKED[kind]} font-semibold` : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:text-slate-900'}`;

/** The page heading in a friend's voice, saying where (like Meetup's "Events near Bangkok"); each page names itself for search */
const titleOf = (kind: DiscoverKind, province: string) => {
  const base = kind === 'meetups' ? 'ตี้ชวนออกไปใช้ชีวิต' : kind === 'fairs' ? 'เอ็กซ์โป งานวิ่ง คอนเสิร์ต' : 'ที่เที่ยว ที่ชิล';
  if (province === ONLINE && kind === 'meetups') return 'ตี้ออนไลน์';
  return province && province !== ALL_PROVINCES && province !== ONLINE ? `${base} ใน ${province}` : `${base} ทั่วไทย`;
};

type Props = {
  kind: DiscoverKind;
  query: string;
  onQueryChange: (query: string) => void;
  province: string;
  onProvinceChange: (province: string) => void;
  /** The counts the server page made for the address it was opened with */
  initialCounts?: { query: string; province: string; counts: DiscoverCounts };
  /** The page's "create" button, at the end of the tabs row (e.g. "ตั้งตี้เอง") */
  action?: React.ReactNode;
  /** Saved ones, and how the list is shown (card or list) */
  tools?: React.ReactNode;
  /** A row right under the heading, before the filters (the destination circles on /spots) */
  lead?: React.ReactNode;
  /** How many the page shows ("พบ 57 ตี้"), a quiet line under the title */
  summary?: React.ReactNode;
  /** The page's own filter pills */
  children?: React.ReactNode;
};

/**
 * The top of the ค้นพบ pages (/community, /events, /spots): the search on phones, the three kinds as pills with
 * how many the search finds, the title, the search word, matching challenges, then the page's filters.
 * Wide screens get the search in the top bar instead (Navbar `searchSlot`).
 */
export function DiscoverHeader({ kind, query, onQueryChange, province, onProvinceChange, initialCounts, action, tools, lead, summary, children }: Props) {
  const counts = useDiscoverCounts(initialCounts, query, province);
  const word = query.trim();
  // The other two tabs are fetched whole ahead of the tap, so switching opens the page at once instead of the grey
  // loading screen and a slow first render (2026-10-29). Only once typing pauses: every key would be a server render.
  const [settledQuery, setSettledQuery] = React.useState(query);
  React.useEffect(() => {
    const timer = setTimeout(() => setSettledQuery(query), 800);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div className="space-y-3 sm:space-y-4">
      <DiscoverSearch
        idPrefix="discover-phone"
        kind={kind}
        query={query}
        onQueryChange={onQueryChange}
        province={province}
        onProvinceChange={onProvinceChange}
        compact
        className="md:hidden"
      />

      <div className="flex items-center gap-3">
        <PillarTabs current={kind} counts={counts} query={query} province={province} prefetchOthers={settledQuery === query} />
        {/* On phones the three tabs need the whole row, so the button moves to the row under them */}
        {action && <div className="hidden sm:block shrink-0">{action}</div>}
      </div>

      {/* Not drawn on phones, where the tab above says it (owner 2026-12-04: the first card started halfway down the screen) */}
      <h1 className="max-sm:sr-only text-3xl font-bold text-slate-900 tracking-tight leading-tight">{titleOf(kind, province)}</h1>

      {word && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm font-medium text-slate-600">
          <span className="inline-flex items-center gap-1 h-8 pl-3 pr-1 rounded-full bg-slate-100 text-slate-800 font-semibold">
            “{word}”
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="ล้างคำค้นหา"
              className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </span>
          {(counts?.challenges ?? 0) > 0 && (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <Zap className="w-4 h-4 text-[#7C3AED]" aria-hidden="true" />
              <span>
                ชาเลนจ์ที่ตรงกับ “{word}” {counts!.challenges} อัน
              </span>
              <Link href={`/challenges?q=${encodeURIComponent(word)}`} className="inline-flex items-center gap-1 font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline">
                ดูชาเลนจ์<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </span>
          )}
        </div>
      )}

      {lead}

      {summary && <div className="sm:hidden min-w-0 text-sm text-slate-500 font-medium truncate">{summary}</div>}

      {/* Filters on the left; how many and how they are shown on the right (wide screens) */}
      <div className="flex items-start gap-2 sm:gap-4">
        {/* Phones: one row that scrolls, so the first tiles sit higher: the create button, then the filters (ตัวกรอง first).
            Saved and how they are shown stay put at its right (they were off the screen, owner 2026-12-04) */}
        <div className="flex-1 min-w-0 max-sm:flex max-sm:items-center max-sm:gap-2 max-sm:overflow-x-auto no-scrollbar max-sm:-ml-4 max-sm:pl-4 max-sm:[&>div]:contents max-sm:[&_button]:shrink-0">
          {action && <div className="sm:hidden">{action}</div>}
          {children}
        </div>
        {tools && <div className="sm:hidden shrink-0 flex items-center gap-1.5">{tools}</div>}
        {(summary || tools) && (
          <div className="hidden sm:flex shrink-0 items-center gap-3 min-h-9">
            {summary && <div className="text-sm text-slate-500 font-medium whitespace-nowrap">{summary}</div>}
            {tools}
          </div>
        )}
      </div>
    </div>
  );
}
