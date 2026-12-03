'use client';

import React from 'react';
import Link from 'next/link';
import { CalendarCheck, MapPin, Ticket, Users, type LucideIcon } from 'lucide-react';
import { PageSwipe, SWIPE_HOME } from '@/components/PageSwipe';
import { ALL_PROVINCES, ONLINE, discoverHref, type DiscoverCounts, type DiscoverKind } from '@/lib/discoverMatch';

type Look = { label: string; hint: string; Icon: LucideIcon; tint: string; text: string; ring: string };

const WEEK: Look = { label: 'สัปดาห์นี้', hint: 'มีอะไรบ้าง', Icon: CalendarCheck, tint: 'bg-slate-100', text: 'text-slate-900', ring: 'ring-slate-900' };
/** The three ค้นพบ pages, in tab order, with their pillar colors (DESIGN_SYSTEM.md) */
const KINDS: (Look & { kind: DiscoverKind })[] = [
  { kind: 'meetups', label: 'ตี้', hint: 'หาเพื่อนไปด้วย', Icon: Users, tint: 'bg-[#FFF4EE]', text: 'text-[#C2410C]', ring: 'ring-[#F26430]' },
  { kind: 'fairs', label: 'อีเวนต์', hint: 'คอนเสิร์ต งานวิ่ง', Icon: Ticket, tint: 'bg-[#EEF4FA]', text: 'text-[#1F3D5C]', ring: 'ring-[#2B527A]' },
  { kind: 'spots', label: 'ที่เที่ยว', hint: 'คาเฟ่ ทะเล ภูเขา', Icon: MapPin, tint: 'bg-[#EBF3ED]', text: 'text-[#2D5A3C]', ring: 'ring-[#4A7C59]' },
];

/**
 * The กิจกรรม tabs: "สัปดาห์นี้" first (owner 2026-11-19), then the three ค้นพบ pages. Four tinted buttons that say what is
 * inside (owner 2026-12-04: grey words with a dot did not look like something to open); while searching, how many each
 * finds. Shared by DiscoverHeader and /this-week. Swiping the page goes through them.
 */
export function PillarTabs({ current, counts, query = '', province = '', prefetchOthers }: {
  current: DiscoverKind | 'week';
  counts?: Partial<DiscoverCounts> | null;
  query?: string;
  province?: string;
  /** Prefetch the other tabs (DiscoverHeader passes false while the search word is still changing) */
  prefetchOthers?: boolean;
}) {
  const tabs = [
    { key: 'week' as const, ...WEEK, href: province && province !== ALL_PROVINCES && province !== ONLINE ? `/this-week?province=${encodeURIComponent(province)}` : '/this-week', count: undefined },
    ...KINDS.map((item) => ({ key: item.kind, ...item, href: discoverHref(item.kind, query, province), count: query.trim() ? counts?.[item.kind] : undefined })),
  ];
  const at = tabs.findIndex((tab) => tab.key === current);
  return (
    <>
    <PageSwipe prev={tabs[at - 1] ?? SWIPE_HOME} next={tabs[at + 1]} />
    <nav aria-label="ประเภท" className="flex-1 min-w-0 flex gap-1.5 sm:gap-2.5">
      {tabs.map(({ key, label, hint, Icon, tint, text, ring, href, count }) => {
        const isHere = key === current;
        return (
          <Link
            key={key}
            href={href}
            prefetch={isHere ? false : prefetchOthers === false ? undefined : true}
            aria-current={isHere ? 'page' : undefined}
            className={`flex min-w-0 flex-auto flex-col items-center rounded-2xl px-1 pt-2 pb-1.5 transition-[filter,transform] active:scale-[0.97] hover:brightness-[0.97] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB] sm:w-36 sm:flex-none ${tint} ${isHere ? `ring-2 ring-inset ${ring}` : ''}`}
          >
            <Icon className={`h-[22px] w-[22px] ${text}`} aria-hidden="true" />
            <span className={`mt-0.5 whitespace-nowrap text-sm font-bold leading-5 ${text}`}>{label}</span>
            <span className="max-w-full truncate text-[11px] leading-4 text-slate-600 tabular-nums">{count === undefined ? hint : `พบ ${count.toLocaleString()}`}</span>
          </Link>
        );
      })}
    </nav>
    </>
  );
}
