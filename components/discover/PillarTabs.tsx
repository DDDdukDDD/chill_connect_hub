'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarCheck, MapPin, Ticket, Users, type LucideIcon } from 'lucide-react';
import { PageSwipe, SWIPE_HOME, type SwipeFollow, type SwipeTo } from '@/components/PageSwipe';
import { DiscoverSkeleton } from '@/components/discover/DiscoverSkeleton';
import { ALL_PROVINCES, ONLINE, discoverHref, type DiscoverCounts, type DiscoverKind } from '@/lib/discoverMatch';
import { comeByTab } from '@/lib/useShownBatches';

type TabKey = DiscoverKind | 'week';
type Look = { label: string; hint: string; Icon: LucideIcon; tint: string; text: string; ring: string };

const WEEK: Look = { label: 'สัปดาห์นี้', hint: 'มีอะไรบ้าง', Icon: CalendarCheck, tint: 'bg-slate-100', text: 'text-slate-900', ring: 'ring-slate-900' };
/** The three ค้นพบ pages, in tab order, with their pillar colors (DESIGN_SYSTEM.md) */
const KINDS: (Look & { kind: DiscoverKind })[] = [
  { kind: 'meetups', label: 'ตี้', hint: 'หาเพื่อนไปด้วย', Icon: Users, tint: 'bg-[#FFF4EE]', text: 'text-[#C2410C]', ring: 'ring-[#F26430]' },
  { kind: 'fairs', label: 'อีเวนต์', hint: 'คอนเสิร์ต งานวิ่ง', Icon: Ticket, tint: 'bg-[#EEF4FA]', text: 'text-[#1F3D5C]', ring: 'ring-[#2B527A]' },
  { kind: 'spots', label: 'ที่เที่ยว', hint: 'คาเฟ่ ทะเล ภูเขา', Icon: MapPin, tint: 'bg-[#EBF3ED]', text: 'text-[#2D5A3C]', ring: 'ring-[#4A7C59]' },
];

const NAV = 'flex-1 min-w-0 flex gap-1.5 sm:gap-2.5';
const TAB = 'relative flex min-w-0 flex-auto flex-col items-center rounded-2xl px-1 pt-2 pb-1.5 sm:w-36 sm:flex-none';

/** `on`: how much of the ring shows, so it passes from tab to tab with the finger */
function TabFace({ look, hint, on, settling = false }: { look: Look; hint: string; on: number; settling?: boolean }) {
  const { label, Icon, text, ring } = look;
  return (
    <>
      <span aria-hidden="true" style={{ opacity: on }} className={`absolute inset-0 rounded-2xl ring-2 ring-inset pointer-events-none ${ring} ${settling ? 'transition-opacity duration-200' : ''}`} />
      <Icon className={`h-[22px] w-[22px] ${text}`} aria-hidden="true" />
      <span className={`mt-0.5 whitespace-nowrap text-sm font-bold leading-5 ${text}`}>{label}</span>
      <span className="max-w-full truncate text-[11px] leading-4 text-slate-600 tabular-nums">{hint}</span>
    </>
  );
}

/** The same row while a tab's page loads (DiscoverLoading): nothing to tap yet */
export function StillPillarTabs({ current }: { current: TabKey }) {
  return (
    <div className={NAV} aria-hidden="true">
      {[{ key: 'week' as TabKey, look: WEEK }, ...KINDS.map((look) => ({ key: look.kind as TabKey, look }))].map(({ key, look }) => (
        <span key={key} className={`${TAB} ${look.tint}`}>
          <TabFace look={look} hint={look.hint} on={key === current ? 1 : 0} />
        </span>
      ))}
    </div>
  );
}

/**
 * The กิจกรรม tabs: "สัปดาห์นี้" first (owner 2026-11-19), then the three ค้นพบ pages. Four tinted buttons that say what is
 * inside (owner 2026-12-04: grey words with a dot did not look like something to open); while searching, how many each
 * finds. Shared by DiscoverHeader and /this-week. Swiping goes through them: what lies under this row follows the finger
 * and the next tab comes in beside it (owner 2026-12-05). A tab opens where it was left (lib/useShownBatches.ts).
 */
export function PillarTabs({ current, counts, query = '', province = '', prefetchOthers }: {
  current: TabKey;
  counts?: Partial<DiscoverCounts> | null;
  query?: string;
  province?: string;
  /** Prefetch the other tabs (DiscoverHeader passes false while the search word is still changing) */
  prefetchOthers?: boolean;
}) {
  const router = useRouter();
  const [follow, setFollow] = useState<SwipeFollow | null>(null);
  const tabs: { key: TabKey; look: Look; href: string; count?: number }[] = [
    { key: 'week', look: WEEK, href: province && province !== ALL_PROVINCES && province !== ONLINE ? `/this-week?province=${encodeURIComponent(province)}` : '/this-week' },
    ...KINDS.map((look) => ({ key: look.kind, look, href: discoverHref(look.kind, query, province), count: query.trim() ? counts?.[look.kind] : undefined })),
  ];
  const at = tabs.findIndex((tab) => tab.key === current);
  const swipeTo = (tab: (typeof tabs)[number] | undefined): SwipeTo | undefined =>
    tab && {
      label: tab.look.label,
      go: () => {
        comeByTab();
        router.push(tab.href);
      },
      panel: <DiscoverSkeleton kind={tab.key} />,
    };
  const nextAt = follow ? at + (follow.side === 'next' ? 1 : -1) : -1;
  return (
    <>
    <PageSwipe prev={swipeTo(tabs[at - 1]) ?? SWIPE_HOME} next={swipeTo(tabs[at + 1])} slide="beside" onFollow={setFollow} />
    <nav aria-label="ประเภท" data-swipe-bar className={NAV}>
      {tabs.map(({ key, look, href, count }, i) => {
        const isHere = key === current;
        const share = follow?.share ?? 0;
        return (
          <Link
            key={key}
            href={href}
            prefetch={isHere ? false : prefetchOthers === false ? undefined : true}
            onClick={(event) => {
              if (!isHere && !event.metaKey && !event.ctrlKey && !event.shiftKey) comeByTab();
            }}
            aria-current={isHere ? 'page' : undefined}
            className={`${TAB} transition-[filter,transform] active:scale-[0.97] hover:brightness-[0.97] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB] ${look.tint}`}
          >
            <TabFace look={look} hint={count === undefined ? look.hint : `พบ ${count.toLocaleString()}`} on={isHere ? 1 - share : i === nextAt ? share : 0} settling={follow?.settling} />
          </Link>
        );
      })}
    </nav>
    </>
  );
}
