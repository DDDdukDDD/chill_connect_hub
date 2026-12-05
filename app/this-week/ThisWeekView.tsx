'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, Plus } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { MobileNav } from '@/components/MobileNav';
import { AuthModal, LogoutConfirmModal } from '@/components/AuthModal';
import { Toast } from '@/components/Toast';
import { MeetupTile } from '@/components/MeetupTile';
import { FairTile } from '@/components/FairTile';
import { ChallengeTile } from '@/components/ChallengeTile';
import { ScrollRow } from '@/components/ScrollRow';
import { PillarTabs } from '@/components/discover/PillarTabs';
import { DiscoverSearch } from '@/components/discover/DiscoverSearch';
import { FILTER_PILL } from '@/components/discover/DiscoverHeader';
import { useAuth } from '@/lib/useAuth';
import { useMyRewards } from '@/lib/useMyRewards';
import { activityActions, useMyActivity } from '@/lib/useMyActivity';
import { useKeptProvince } from '@/lib/useOwnProvince';
import { useFiltersInUrl } from '@/lib/useFiltersInUrl';
import { useShownBatches } from '@/lib/useShownBatches';
import { ALL_PROVINCES, ONLINE, eventInProvince } from '@/lib/discoverMatch';
import { parseEventDateToTimestamp, parseEventEndDateToTimestamp } from '@/lib/dateUtils';
import type { ChallengeQuest, EventItem } from '@/data/mockData';
import type { WeekDay, WeekItem } from '@/lib/thisWeek';
import { LATER_SHOWN, THIN_WEEK_ITEMS } from '@/lib/thisWeekRules';
import type { WeekFriendItem } from '@/lib/thisWeekFriends';

/** `chip`: the day it starts, or 'on' when it already runs. `when`: the day beside its kind */
type Shown = WeekItem & { chip: string; when: string };

const ON = 'on';
const ALL_DAYS = 'all';
const GRID = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 sm:gap-x-6 gap-y-6 sm:gap-y-8';
/** Whole rows before "ดูทั้งหมด": 8 tiles in two columns, 12 in three, four or six */
const FIRST_PHONE = 8;
const FIRST_WIDE = 12;
/** Room above and to the sides for the XP sticker over the photo's corner (the row clips what sticks out) */
const QUEST_ROW = 'flex gap-4 sm:gap-6 overflow-x-auto no-scrollbar snap-x -mx-4 px-4 scroll-px-4 sm:-mx-3 sm:px-3 sm:scroll-px-3 pt-4 pb-3';
const QUEST_TILE = 'w-[44%] sm:w-[30%] md:w-[23%] lg:w-[calc((100%-5*24px)/6)] shrink-0 snap-start';
const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const WEEKDAYS_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

const isoOf = (at: Date) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
const dateOf = (at: Date) => `${at.getDate()} ${THAI_MONTHS[at.getMonth()]}`;
/** "ส. 5 ธ.ค.", from the event's own date */
const startLabel = (event: EventItem) => {
  const at = new Date(parseEventDateToTimestamp(event.date));
  return `${WEEKDAYS_SHORT[at.getDay()]} ${dateOf(at)}`;
};
/** "แพร ไปด้วย", "แพร ต้น และอีก 2 คน ไปด้วย" */
const friendsLine = (item: WeekFriendItem) => `${item.people.map((p) => p.name).join(' ')}${item.more > 0 ? ` และอีก ${item.more} คน` : ''} ไปด้วย`;

/**
 * สัปดาห์นี้ answers one thing: what is there to go to in the next 7 days (owner 2026-12-04: friends found the page hard to
 * understand; it had up to ten rows). Two parts: one grid of ตี้ and อีเวนต์ with a chip per day that has something, and
 * กิจกรรมสนุกๆ for someone who found nothing. The same in every province. Places, challenges and the member's own plans
 * have their own tabs; friends who go are said on the tile, and their ตี้ come first.
 */
export default function ThisWeekView({ days, label, byDay, ongoing, funActivities, later, initialProvince }: {
  days: WeekDay[];
  label: string;
  byDay: Record<string, WeekItem[]>;
  ongoing: EventItem[];
  /** กิจกรรมสนุกๆ (owner 2026-11-29): one outing and one post, done alone on any free day; all of them, they are few */
  funActivities: ChallengeQuest[];
  /** ตี้ and อีเวนต์ after the 7 days, soonest first: they fill a week with little in it */
  later: WeekItem[];
  /** From the address (the other กิจกรรม tabs carry it here) */
  initialProvince: string | null;
}) {
  const { isLoggedIn, isAuthReady, handleSetIsLoggedIn } = useAuth();
  const rewards = useMyRewards(isLoggedIn);
  const doing = useMemo(() => new Set(rewards.quests.filter((q) => q.joined && !q.completed).map((q) => q.questId)), [rewards.quests]);
  const [activeNavTab, setActiveNavTab] = useState('explore');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  // The browser's clock for "วันนี้" on the tiles; none in the server HTML, as the tiles ask
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  // The province picked on any กิจกรรม tab; else the member's own, when it has something this week
  const [province, setProvince] = useState(initialProvince ?? ALL_PROVINCES);
  const hasSomething = (name: string) => [...Object.values(byDay).flat().map((item) => item.event), ...ongoing].some((event) => eventInProvince(event, name));
  useKeptProvince(initialProvince, province, setProvince, hasSomething);
  useFiltersInUrl({ province });
  // Two batches: the first rows, then "ดูทั้งหมด" for the list it was tapped on. Kept with the place on the page for a tab or back
  const [batches, setBatches] = useShownBatches();
  const isOpen = batches > 1;
  const pickProvince = (name: string) => {
    setProvince(name);
    setBatches(1);
  };

  const router = useRouter();
  const [query, setQuery] = useState('');
  // The page mixes ตี้ and อีเวนต์ and has no word filter: a word opens the site search
  const search = () => {
    if (query.trim()) router.push(`/search?q=${encodeURIComponent(query.trim())}`);
  };
  const searchBox = (idPrefix: string, compact: boolean, className = '') => (
    <DiscoverSearch idPrefix={idPrefix} kind="meetups" query={query} onQueryChange={setQuery} province={province} onProvinceChange={pickProvince} onSubmit={search} compact={compact} placeholder="ค้นหาตี้ อีเวนต์ ที่เที่ยว" className={className} />
  );

  const [friends, setFriends] = useState<WeekFriendItem[]>([]);
  useEffect(() => {
    if (!isLoggedIn) return;
    let active = true;
    fetch('/api/this-week/friends', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => active && setFriends(Array.isArray(json?.items) ? json.items : []))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isLoggedIn]);
  const friendsOf = useMemo(() => new Map(isLoggedIn ? friends.map((item) => [item.id, friendsLine(item)]) : []), [isLoggedIn, friends]);

  /**
   * The whole week in one list: ตี้ friends go to, then day by day. An อีเวนต์ already running sits on its last day, as a
   * last chance; one that runs past the week comes at the end.
   */
  const week = useMemo(() => {
    const running = ongoing.filter((event) => eventInProvince(event, province)).map((event) => {
      const end = new Date(parseEventEndDateToTimestamp(event.endDate || event.date));
      const endIso = isoOf(end);
      return { kind: 'fair' as const, event, chip: ON, endIso, when: endIso === days[0].iso ? 'วันสุดท้าย' : `ถึง ${dateOf(end)}` };
    });
    const inWeek = new Set(days.map((day) => day.iso));
    const list: Shown[] = days.flatMap((day, i) => [
      ...byDay[day.iso].filter((item) => eventInProvince(item.event, province)).map((item) => ({ ...item, chip: day.iso, when: i < 2 ? day.name : startLabel(item.event) })),
      ...running.filter((item) => item.endIso === day.iso),
    ]);
    list.push(...running.filter((item) => !inWeek.has(item.endIso)));
    return [...list.filter((item) => friendsOf.has(item.event.id)), ...list.filter((item) => !friendsOf.has(item.event.id))];
  }, [days, byDay, ongoing, province, friendsOf]);

  // What the member goes to, runs or saved, from the account (lib/useMyActivity.ts), marked on the tiles (BE-449)
  const activity = useMyActivity();
  const joinedIds = useMemo(() => new Set(isLoggedIn ? activity.joinedIds : []), [isLoggedIn, activity.joinedIds]);
  const hostedIds = useMemo(() => new Set(isLoggedIn ? activity.hosted.map((event) => event.id) : []), [isLoggedIn, activity.hosted]);
  const savedIds = useMemo(() => new Set(isLoggedIn ? activity.savedEventIds : []), [isLoggedIn, activity.savedEventIds]);
  const toggleSave = (eventId: string) => {
    if (!isLoggedIn) return setIsAuthModalOpen(true);
    void activityActions.setSaved('event', eventId, !savedIds.has(eventId));
  };

  // A chip per day that has something, then "กำลังจัด"; one chip alone would filter nothing
  const chips = useMemo(
    () =>
      [...days.map((day) => ({ id: day.iso, label: day.short, weekend: day.weekend })), { id: ON, label: 'กำลังจัด', weekend: false }]
        .map((chip) => ({ ...chip, items: week.filter((item) => item.chip === chip.id) }))
        .filter((chip) => chip.items.length > 0),
    [days, week]
  );
  const [pickedChip, setPickedChip] = useState(ALL_DAYS);
  // Another province may have nothing on the picked day
  const chip = chips.length > 1 && chips.some((c) => c.id === pickedChip) ? pickedChip : ALL_DAYS;
  const shown = chip === ALL_DAYS ? week : week.filter((item) => item.chip === chip);

  const next = useMemo(() => later.filter((item) => eventInProvince(item.event, province)).slice(0, LATER_SHOWN), [later, province]);
  const showNext = chip === ALL_DAYS && week.length < THIN_WEEK_ITEMS && next.length > 0;
  const where = province === ALL_PROVINCES ? '' : province === ONLINE ? 'แบบออนไลน์' : `ใน${province}`;

  /** One tile with its kind and day over it: the photo keeps the heart and the price (DESIGN_SYSTEM: no category badge on a photo) */
  const tile = (item: WeekItem & { when: string }, className = '') => {
    const id = item.event.id;
    const isTee = item.kind === 'tee';
    return (
      <li key={id} className={`min-w-0 ${className}`}>
        <span className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-700">
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold leading-4 text-white ${isTee ? 'bg-[#C2410C]' : 'bg-[#2B527A]'}`}>{isTee ? 'ตี้' : 'อีเวนต์'}</span>
          <span className="truncate">{item.when}</span>
        </span>
        {isTee ? (
          <MeetupTile event={item.event} now={now} reason={friendsOf.get(id)} isJoined={joinedIds.has(id) && !hostedIds.has(id)} badge={hostedIds.has(id) ? 'คุณจัด' : undefined} isSaved={savedIds.has(id)} onToggleSave={toggleSave} />
        ) : (
          <FairTile event={item.event} now={now} isSaved={savedIds.has(id)} onToggleSave={toggleSave} />
        )}
      </li>
    );
  };

  const chipButton = (id: string, text: string, count: number, options: { weekend?: boolean; mine?: boolean } = {}) => {
    const on = chip === id;
    return (
      <button
        key={id}
        type="button"
        aria-pressed={on}
        onClick={() => {
          setPickedChip(id);
          setBatches(1);
        }}
        className={`relative after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] ${FILTER_PILL} ${on ? 'border-[#2563EB] bg-blue-50 font-semibold text-[#1D4ED8]' : `border-slate-200 bg-white hover:border-slate-300 ${options.weekend ? 'text-[#C2410C]' : 'text-slate-700'}`}`}
      >
        {text}
        <span className={`text-xs tabular-nums ${on ? '' : 'text-slate-500'}`}>{count}</span>
        {/* A day the member already goes to something (BE-449) */}
        {options.mine && (
          <>
            <span className="absolute -top-0.5 right-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#F26430]" aria-hidden="true" />
            <span className="sr-only">มีที่คุณไปด้วย</span>
          </>
        )}
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-white text-[#1E293B] flex flex-col font-sans">
      <Navbar
        activeTab={activeNavTab}
        setActiveTab={setActiveNavTab}
        isLoggedIn={isLoggedIn}
        isAuthReady={isAuthReady}
        setIsLoggedIn={handleSetIsLoggedIn}
        onOpenLogin={() => setIsAuthModalOpen(true)}
        onOpenLogout={() => setIsLogoutModalOpen(true)}
        searchSlot={searchBox('week-top', false)}
      />

      <main className="flex-1 max-w-7xl 2xl:max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-28 xl:pb-12">
        {searchBox('week-phone', true, 'md:hidden mb-3')}
        <div className="flex items-center gap-3">
          <PillarTabs current="week" province={province} />
        </div>
        {/* Not drawn on phones, where the tab above already says it */}
        <div className="max-sm:sr-only sm:mt-5">
          <h1 className="text-3xl font-bold tracking-tight leading-tight text-slate-900">สัปดาห์นี้มีอะไรบ้าง{where && ` ${where}`}</h1>
          <p className="mt-1 text-base text-slate-600">{label}</p>
        </div>

        {chips.length > 1 && (
          <div role="group" aria-label="เลือกวัน" className="mt-2 flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 py-1 sm:mt-4 sm:mx-0 sm:px-0 sm:flex-wrap">
            {chipButton(ALL_DAYS, 'ทั้งหมด', week.length)}
            {chips.map((c) => chipButton(c.id, c.label, c.items.length, { weekend: c.weekend, mine: c.items.some((item) => joinedIds.has(item.event.id) || hostedIds.has(item.event.id)) }))}
          </div>
        )}

        {shown.length > 0 ? (
          <>
            {/* Every tile is in the server HTML for search; the ones past the first rows wait behind the button */}
            <ul className={`mt-4 sm:mt-6 ${GRID}`} aria-label="ตี้และอีเวนต์สัปดาห์นี้">
              {shown.map((item, i) => tile(item, isOpen || i < FIRST_PHONE ? '' : i < FIRST_WIDE ? 'max-sm:hidden' : 'hidden'))}
            </ul>
            {!isOpen && shown.length > FIRST_PHONE && (
              <div className={`mt-6 flex justify-center ${shown.length > FIRST_WIDE ? '' : 'sm:hidden'}`}>
                <button type="button" onClick={() => setBatches(2)} className="inline-flex items-center gap-1.5 h-11 px-6 rounded-full border border-slate-300 bg-white text-sm font-semibold text-slate-900 hover:border-slate-900 cursor-pointer">
                  ดูทั้งหมด {shown.length} รายการ
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        ) : (
          <section className="mt-5 space-y-3">
            <p className="text-base font-semibold text-slate-900">{where}ยังไม่มีตี้หรืออีเวนต์สัปดาห์นี้</p>
            <div className="flex flex-wrap gap-2.5">
              <Link href={`/community?create=1${where && province !== ONLINE ? `&province=${encodeURIComponent(province)}` : ''}`} className="inline-flex items-center gap-1.5 h-11 px-5 rounded-full bg-[#F26430] hover:bg-[#E2551F] text-white text-sm font-bold shadow-sm">
                <Plus className="w-4 h-4" aria-hidden="true" />
                ตั้งตี้เอง
              </Link>
              {where && (
                <button type="button" onClick={() => pickProvince(ALL_PROVINCES)} className="inline-flex items-center h-11 px-5 rounded-full bg-white border border-slate-200 hover:border-slate-300 text-slate-900 text-sm font-semibold cursor-pointer">
                  ดูทั่วประเทศ
                </button>
              )}
            </div>
          </section>
        )}

        {showNext && (
          <section aria-labelledby="this-week-next" className="mt-8">
            <h2 id="this-week-next" className="text-base font-bold text-slate-900">ถัดจากสัปดาห์นี้</h2>
            <ul className={`mt-3 ${GRID}`}>{next.map((item) => tile({ ...item, when: startLabel(item.event) }))}</ul>
          </section>
        )}

        {funActivities.length > 0 && (
          <section aria-labelledby="this-week-fun" className="mt-10 space-y-1">
            <h2 id="this-week-fun" className="text-lg sm:text-xl font-bold text-slate-900">กิจกรรมสนุกๆ</h2>
            <p className="text-sm text-slate-500">วันว่างไม่มีนัด ลองอันนี้ ไปคนเดียวก็ได้ โพสต์โมเมนต์ก็ได้ XP</p>
            <ScrollRow as="ul" className={QUEST_ROW} label="กิจกรรมสนุกๆ">
              {funActivities.map((quest, index) => (
                <li key={quest.id} className={QUEST_TILE}>
                  <ChallengeTile quest={quest} index={index} isJoined={doing.has(quest.id)} />
                </li>
              ))}
            </ScrollRow>
          </section>
        )}
      </main>

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onLoginSuccess={(name) => {
          handleSetIsLoggedIn(true);
          setIsAuthModalOpen(false);
          setToast(`ยินดีต้อนรับ ${name}`);
        }}
      />
      <LogoutConfirmModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirmLogout={() => {
          handleSetIsLoggedIn(false);
          setIsLogoutModalOpen(false);
        }}
      />
      <MobileNav activeTab={activeNavTab} setActiveTab={setActiveNavTab} />
      <Toast message={toast} />
    </div>
  );
}
