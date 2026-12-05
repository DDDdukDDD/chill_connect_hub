'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Compass } from 'lucide-react';
import { fairCategoryIcon, meetupCategoryIcon, spotCategoryIcon, type CategoryIconComponent } from '@/components/icons/CategoryIcons';
import type { DiscoverKind } from '@/lib/discoverMatch';

type Category = { id: string; name: string; icon: CategoryIconComponent; colorScheme: { iconColor: string } };

type Props = {
  /** The ค้นพบ pages, and /challenges (same tabs, violet) */
  kind: DiscoverKind | 'challenges';
  categories: Category[];
  /** How many each category holds under the other filters; an empty one is left out unless it is picked */
  counts: Record<string, number>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** The member's own สาย (from onboarding): shown first, with a small dot */
  mineIds?: string[];
};

/** The picked tab: the pillar's dark text over a line in the pillar color (DESIGN_SYSTEM.md, selected state) */
const PICKED: Record<Props['kind'], string> = {
  meetups: 'border-[#F26430] text-[#C2410C]',
  fairs: 'border-[#2B527A] text-[#1F3D5C]',
  spots: 'border-[#4A7C59] text-[#2D5A3C]',
  challenges: 'border-[#7C3AED] text-[#5B21B6]',
};

/**
 * The count sticker of the picked tab, in the pillar color. The others stay light grey (owner 2026-11-06): a strong
 * sticker on every tab made the row a dozen focus points next to the page's one orange button
 */
const STICKER: Record<Props['kind'], string> = {
  meetups: 'bg-[#C2410C] text-white',
  fairs: 'bg-[#2B527A] text-white',
  spots: 'bg-[#4A7C59] text-white',
  challenges: 'bg-[#7C3AED] text-white',
};

/**
 * The categories of a ค้นพบ page as one quiet row of icon tabs (Meetup's Find page): an icon over a short name,
 * a line under the picked one, no boxes. Scrolls sideways; wide screens get arrows when there is more.
 */
export function DiscoverCategoryTabs({ kind, categories, counts, selectedId, onSelect, mineIds = [] }: Props) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    setEdges({ left: row.scrollLeft > 4, right: row.scrollLeft + row.clientWidth < row.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    measure();
    const row = rowRef.current;
    if (!row) return;
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [measure, categories, counts]);

  const scrollBy = (direction: 1 | -1) => rowRef.current?.scrollBy({ left: direction * 320, behavior: 'smooth' });

  // Every pillar's categories use the drawn icon pack, in its own colors and larger, 36 px (owner 2026-10-28).
  // Some ids repeat across pillars (travel_outdoor), hence one map per kind; /challenges uses the ตี้ categories
  const drawn = (id: string) =>
    kind === 'spots' ? spotCategoryIcon(id) : kind === 'fairs' ? fairCategoryIcon(id) : meetupCategoryIcon(id);
  const tabs = [
    { id: null, name: 'ทั้งหมด', Icon: drawn('all') ?? Compass, iconColor: 'text-slate-700', count: counts.all, isDrawn: Boolean(drawn('all')) },
    ...categories
      .filter((cat) => (counts[cat.id] ?? 0) > 0 || cat.id === selectedId)
      .sort((a, b) => Number(mineIds.includes(b.id)) - Number(mineIds.includes(a.id)))
      .map((cat) => ({ id: cat.id, name: cat.name, Icon: drawn(cat.id) ?? cat.icon, iconColor: cat.colorScheme.iconColor, count: counts[cat.id] ?? 0, isDrawn: Boolean(drawn(cat.id)) })),
  ];

  // "ทั้งหมด" alone is nothing to choose from (an empty list): no row at all (2026-11-30)
  if (tabs.length === 1) return null;

  const arrow = 'hidden sm:flex absolute top-1/2 -translate-y-1/2 z-10 w-9 h-9 items-center justify-center rounded-full bg-white border border-slate-200 shadow-sm text-slate-700 hover:bg-slate-50 cursor-pointer';

  return (
    <div className="relative border-b border-slate-200">
      {/* relative: the sr-only "สายของคุณ" labels are absolute; without it they escape the scroll row and widen the page on phones */}
      <div ref={rowRef} onScroll={measure} role="tablist" aria-label="หมวด" className="relative flex gap-1 sm:gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 pt-2">
        {tabs.map(({ id, name, Icon, iconColor, count, isDrawn }) => {
          const isPicked = id === selectedId;
          const isMine = id !== null && mineIds.includes(id);
          return (
            <button
              key={id ?? 'all'}
              type="button"
              role="tab"
              aria-selected={isPicked}
              onClick={() => onSelect(isPicked ? null : id)}
              title={`${name}${count !== undefined ? ` (${count.toLocaleString()})` : ''}${isMine ? ' · สายของคุณ' : ''}`}
              className={`group shrink-0 min-w-[72px] flex flex-col items-center gap-1.5 px-2.5 pt-1 pb-2.5 border-b-2 -mb-px text-xs whitespace-nowrap transition-colors cursor-pointer ${
                isPicked ? `${PICKED[kind]} font-bold` : 'border-transparent text-slate-600 font-medium hover:text-slate-900 hover:border-slate-300'
              }`}
            >
              <span className="relative">
                <Icon className={`${isDrawn ? 'w-9 h-9' : 'w-6 h-6'} transition-transform group-hover:-translate-y-0.5 ${iconColor}`} strokeWidth={1.75} aria-hidden="true" />
                {/* The member's own สาย: a dot on the left, the count sticker keeps the right corner */}
                {isMine && <span className="absolute -top-0.5 -left-1.5 w-2 h-2 rounded-full bg-[#F26430] ring-2 ring-white" aria-hidden="true" />}
                {/* How many the tab holds, on the corner (owner 2026-11-01): quiet grey, the picked tab's in its color.
                    Not on ชาเลนจ์ (owner 2026-12-04): the numbers did not help choosing */}
                {kind !== 'challenges' && count !== undefined && count > 0 && (
                  <span
                    className={`absolute -top-2 -right-3 min-w-5 h-5 px-1 rounded-full border-2 border-white text-[11px] font-semibold flex items-center justify-center tabular-nums transition-colors ${
                      !isPicked ? 'bg-slate-100 text-slate-600' : id === null ? 'bg-slate-600 text-white' : STICKER[kind]
                    }`}
                    aria-hidden="true"
                  >
                    {count >= 1000 ? `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k` : count}
                  </span>
                )}
              </span>
              <span>{name}{count !== undefined && count > 0 && <span className="sr-only"> {count.toLocaleString()} รายการ</span>}{isMine && <span className="sr-only"> สายของคุณ</span>}</span>
            </button>
          );
        })}
      </div>
      {edges.left && (
        <button type="button" onClick={() => scrollBy(-1)} aria-label="หมวดก่อนหน้า" className={`${arrow} -left-4`}>
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
      {edges.right && (
        <button type="button" onClick={() => scrollBy(1)} aria-label="หมวดถัดไป" className={`${arrow} -right-4`}>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
