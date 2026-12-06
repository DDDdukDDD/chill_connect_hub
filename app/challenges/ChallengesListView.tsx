'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { PageSwipe, SWIPE_HOME } from '@/components/PageSwipe';
import { skeletonFor } from '@/components/PageSkeletons';
import { useRouter } from 'next/navigation';
import { ChevronRight, Plus, Search, Zap } from 'lucide-react';
import { useAuth } from '@/lib/useAuth';
import { Navbar } from '@/components/Navbar';
import { SiteFooter } from '@/components/SiteFooter';
import { MobileNav } from '@/components/MobileNav';
import { AuthModal, LogoutConfirmModal } from '@/components/AuthModal';
import { getQuestBrandReward, isFirstStep, isFunActivity } from '@/lib/questDisplay';
import { matchesQuery, questSearchText } from '@/lib/discoverMatch';
import { ChallengeTile, prizeReasons } from '@/components/ChallengeTile';
import { SponsoredBadge } from '@/components/SponsoredBadge';
import { withSponsored } from '@/lib/sponsored/types';
import { ShowMoreButton } from '@/components/discover/ShowMoreButton';
import { useShownBatches } from '@/lib/useShownBatches';
import { useCampaigns } from '@/components/campaigns/useCampaigns';
import type { CampaignView } from '@/lib/campaigns/types';
import { ChallengeList } from '@/components/ChallengeList';
import { ActiveChip, ChoiceGroup, FilterButton, FilterSheet, QuickChip } from '@/components/discover/FilterControls';
import { COMMUNITY_LIFESTYLE_CATEGORIES } from '@/components/CommunityCategoryRail';
import { DiscoverCategoryTabs } from '@/components/discover/DiscoverCategoryTabs';
import { ViewModeToggle } from '@/components/ViewModeToggle';
import { ChallengeSearch } from '@/components/ChallengeSearch';
import { CreateEventModal } from '@/components/LazyCreateEventModal';
import { useResponsiveItemsPerPage } from '@/lib/useResponsiveItemsPerPage';
import { ChallengeQuest } from '@/data/mockData';
import { syncMyChallenges, useMyRewards, withRealProgress } from '@/lib/useMyRewards';
import { fetchAllContentPages } from '@/lib/contentClient';
import { useMyInterests } from '@/lib/useMyInterests';
import { Toast } from '@/components/Toast';

// Extended Quest Interface with Date, Duration & Image
export interface QuestWithDuration extends ChallengeQuest {
  startDate: string;
  endDate: string;
  daysRemaining: number;
  image?: string;
  status?: 'draft' | 'active' | 'ended';
  brandReward?: any;
}



// Tiles per "แสดงเพิ่มเติม": whole rows of the 2 / 3 / 4 / 6 column grid
// (4 rows on a wide screen, owner 2026-10-27)
const TILE_BATCH = { mobile: 12, sm: 12, md: 16, lg: 24, xl2: 24, defaultItems: 24 };

type WhenFilter ='open' | 'running' | 'upcoming' | 'ended';
// A challenge has ended, has not started yet (visits before its start do not count), or runs now
const whenOf = (quest: ChallengeQuest): Exclude<WhenFilter, 'open'> =>
  quest.status === 'ended' || (quest.daysRemaining !== undefined && quest.daysRemaining <= 0) ? 'ended' : quest.startsInDays ? 'upcoming' : 'running';

const WHEN_ORDER = { running: 0, upcoming: 1, ended: 2 } as const;

/** A catalog challenge as this page lists it */
const toListQuest = (quest: ChallengeQuest): QuestWithDuration => ({
  ...quest,
  startDate: quest.startDate || '',
  endDate: quest.endDate || '',
  daysRemaining: quest.daysRemaining ?? 0,
  image: quest.badgeCoverImg || quest.image });

/** `initialQuests` comes from the server page, so the list is in the HTML search engines read; the browser refreshes it. */
const WHEN_LABELS = { open: 'เปิดอยู่ทั้งหมด', running: 'ทำได้เลยตอนนี้', upcoming: 'เริ่มเร็วๆ นี้', ended: 'จบไปแล้ว' } as const;
const BY_LABELS = { all: 'ทุกแบบ', spot: 'ไปที่เที่ยว', community: 'ร่วมตี้', fair: 'ไปอีเวนต์' } as const;

export default function ChallengesDiscoveryPage({ initialQuests, initialQuery = '', campaigns = [], sponsoredId = null }: { initialQuests?: ChallengeQuest[]; initialQuery?: string; campaigns?: CampaignView[]; sponsoredId?: string | null }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('challenges');
  // Filters folded into pills: when it runs, how it is done, what it gives, and only the member's own
  const [whenFilter, setWhenFilter] = useState<WhenFilter>('open');
  const [byFilter, setByFilter] = useState<'all' | 'spot' | 'community' | 'fair'>('all');
  const [rewardFilter, setRewardFilter] = useState<'all' | 'partner' | 'hub'>('all');
  const [mineOnly, setMineOnly] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  // Phones: a dated list by default (like the schedule in My Hub). Wide screens: cards (2026-11-30: the list's rows
  // were mostly empty space at desktop width). The choice is remembered either way
  const [viewMode, setViewMode] = useState<'list' | 'cards'>('list');
  useEffect(() => {
    try {
      const saved = localStorage.getItem('cch_challenges_view');
      if (saved === 'cards' || (saved !== 'list' && window.matchMedia('(min-width: 768px)').matches)) setViewMode('cards');
    } catch {}
  }, []);
  // The top bar box (computers) and the box on the page (phones) both search challenges here
  const changeSearch = (q: string) => {
    setSearchQuery(q);
    setCurrentPage(1);
  };

  const chooseView = (mode: 'list' | 'cards') => {
    setViewMode(mode);
    try {
      localStorage.setItem('cch_challenges_view', mode);
    } catch {}
  };
  // ?q= comes from the ค้นพบ search ("ชาเลนจ์ที่ตรงกับ…")
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  // What a challenge is about: the same categories as community meetups (owner 2026-10-16)
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  
  // Auth state
  const { isLoggedIn, isAuthReady, handleSetIsLoggedIn, userProfile } = useAuth();
  // The member's สาย from onboarding: their tabs come first, marked (owner 2026-10-23)
  const myInterests = useMyInterests(isLoggedIn);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [currentPage, setCurrentPage] = useShownBatches();
  // Whole rows at every width of the tile grid (2, 3, 4 and 6 columns)
  const itemsPerPage = useResponsiveItemsPerPage(TILE_BATCH);
  const [storedQuestList, setQuestList] = useState<QuestWithDuration[]>(() => (initialQuests ?? []).map(toListQuest));
  // Points and the progress of challenges that count visits come from the account (GET /api/rewards)
  const myRewards = useMyRewards(isLoggedIn);
  const userXp = myRewards.balance;
  const allQuests = useMemo(() => withRealProgress(storedQuestList, myRewards.quests), [storedQuestList, myRewards.quests]);
  // Only real challenges here (owner 2026-11-29): กิจกรรมสนุกๆ live on กิจกรรม (/this-week), first steps in onboarding
  // and My Hub. "ที่ฉันทำอยู่" still shows everything the member joined.
  const questList = useMemo(() => (mineOnly ? allQuests : allQuests.filter((quest) => !isFunActivity(quest) && !isFirstStep(quest))), [allQuests, mineOnly]);

  useEffect(() => {
    if (initialQuests) return;
    let isActive = true;
    fetchAllContentPages<ChallengeQuest>('/api/quests', 'quests')
      .then((quests) => {
        if (!isActive) return;
        // Every challenge on this page comes from the catalog (GET /api/quests)
        setQuestList(quests.map(toListQuest));
      })
      .catch((error) => console.warn('Could not load challenges:', error));

    return () => {
      isActive = false;
    };
  }, [initialQuests]);

  // Which challenges the member joined comes from the account; the browser copy only keeps progress noted by hand
  const joinedQuestIds = myRewards.joinedQuestIds;
  // Joined, running and not finished: a finished, ended or not yet started challenge is not being done now
  const doingCount = joinedQuestIds.filter((id) => {
    const quest = storedQuestList.find((item) => item.id === id);
    if (quest && ((quest.startsInDays ?? 0) > 0 || quest.status === 'ended' || quest.daysRemaining <= 0)) return false;
    return !myRewards.quests.some((progress) => progress.questId === id && progress.completed);
  }).length;
  // Joined, running and not finished, for the card view's order
  const doingIds = useMemo(() => new Set(storedQuestList.filter((quest) => joinedQuestIds.includes(quest.id) && whenOf(quest) === 'running' && !myRewards.quests.some((p) => p.questId === quest.id && p.completed)).map((quest) => quest.id)), [storedQuestList, joinedQuestIds, myRewards.quests]);
  // "ที่ฉันทำอยู่" only when the member joined something (or the filter is on), so it never leads to an empty list
  const hasMine = isLoggedIn && (joinedQuestIds.length > 0 || mineOnly);
  const toggleMine = () => {
    setMineOnly(!mineOnly);
    setCurrentPage(1);
  };

  useEffect(() => {
    if (isLoggedIn && myRewards.isLoaded && storedQuestList.length > 0) syncMyChallenges(myRewards.joinedQuestIds, storedQuestList);
  }, [isLoggedIn, myRewards.isLoaded, myRewards.joinedQuestIds, storedQuestList]);

  const [toast, setToast] = useState<{ message: string; at: number } | null>(null);
  const [isProposeOpen, setIsProposeOpen] = useState(false);

  // Links from before the challenge page existed (/challenges?quest=id) go to that page
  useEffect(() => {
    const questId = new URLSearchParams(window.location.search).get('quest');
    if (questId) router.replace(`/challenges/${encodeURIComponent(questId)}`);
  }, [router]);


  const showToast = (message: string) => setToast({ message, at: Date.now() });
  const myCampaigns = useCampaigns({ campaigns, isLoggedIn, isAuthReady, rewards: myRewards, onLoggedIn: () => handleSetIsLoggedIn(true), onToast: showToast });
  // Each new message gets its own full three seconds, even when one comes right after another
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  // How many challenges each choice of "ช่วงเวลา" holds
  const whenCounts = useMemo(() => {
    const counts = { open: 0, running: 0, upcoming: 0, ended: 0 };
    for (const quest of questList) {
      const when = whenOf(quest);
      counts[when] += 1;
      if (when !== 'ended') counts.open += 1;
    }
    return counts;
  }, [questList]);

  // Everything but the topic and the search: the topic row counts from this
  const relevantQuests = useMemo(() => {
    return questList.filter((quest) => {
      const when = whenOf(quest);
      if (whenFilter === 'open' ? when === 'ended' : when !== whenFilter) return false;
      if (byFilter !== 'all' && !quest.rule?.targetTypes.includes(byFilter)) return false;
      if (rewardFilter !== 'all' && (getQuestBrandReward(quest).type === 'brand_partner') !== (rewardFilter === 'partner')) return false;
      if (mineOnly && !joinedQuestIds.includes(quest.id)) return false;
      return true;
    });
  }, [questList, whenFilter, byFilter, rewardFilter, mineOnly, joinedQuestIds]);

  // Filtered Quests, in the list view's order so the card view starts with what can be done today (owner 2026-10-27):
  // running ones by closing day, then those starting soon by starting day, then ended ones
  const filteredQuests = useMemo(() => {
    return relevantQuests
      .filter((quest) => {
        if (selectedCategory && quest.category !== selectedCategory) return false;
        // The same match as the ค้นพบ search, so its "ชาเลนจ์ที่ตรงกับ…" count is what this list shows
        return matchesQuery(questSearchText(quest), searchQuery);
      })
      .sort((a, b) => {
        // What the member is doing now comes first, as the list view's "ที่คุณทำอยู่" (2026-11-30)
        const da = Number(doingIds.has(a.id));
        const db = Number(doingIds.has(b.id));
        if (da !== db) return db - da;
        const wa = WHEN_ORDER[whenOf(a)];
        const wb = WHEN_ORDER[whenOf(b)];
        if (wa !== wb) return wa - wb;
        if (wa === 0) return (a.daysRemaining ?? Infinity) - (b.daysRemaining ?? Infinity);
        if (wa === 1) return (a.startsInDays ?? 0) - (b.startsInDays ?? 0);
        return 0;
      });
  }, [relevantQuests, selectedCategory, searchQuery, doingIds]);
  const filterCount = [whenFilter !== 'open', byFilter !== 'all', rewardFilter !== 'all'].filter(Boolean).length;
  const clearFilters = () => {
    setWhenFilter('open');
    setByFilter('all');
    setRewardFilter('all');
    setMineOnly(false);
    setSelectedCategory(null);
    setSearchQuery('');
    setCurrentPage(1);
  };

  // "แสดงเพิ่มเติม" grows the grid: currentPage = how many batches are on screen
  // A sponsored challenge that fits the filters takes the third card (lib/sponsored)
  const shownQuests = useMemo(
    () => withSponsored(filteredQuests, filteredQuests.find((quest) => quest.id === sponsoredId)).slice(0, currentPage * itemsPerPage),
    [filteredQuests, sponsoredId, currentPage, itemsPerPage]
  );
  const tileReasons = useMemo(() => prizeReasons(filteredQuests), [filteredQuests]);

  return (
    <div className="min-h-screen bg-white text-[#1E293B] flex flex-col font-sans selection:bg-purple-600 selection:text-white">
      
      {/* 1. Header Navbar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isLoggedIn={isLoggedIn}
        isAuthReady={isAuthReady}
        setIsLoggedIn={handleSetIsLoggedIn}
        onOpenLogin={() => setIsAuthModalOpen(true)}
        onOpenLogout={() => setIsLogoutModalOpen(true)}
        searchSlot={<ChallengeSearch idPrefix="challenge-top" query={searchQuery} onQueryChange={changeSearch} />}
      />

      {/* Toast Notification */}
      <Toast message={toast?.message ?? null} />
      {myCampaigns.dialog}

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl 2xl:max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-28 sm:pt-4 xl:pb-12 space-y-4 sm:space-y-5 w-full">
        

        {/* 1. What this page is, with the side actions. No box: the cards below carry the weight */}
        {/* The side actions stay on the title's row at every width, so nothing takes a row of its own on a phone (owner 2026-10-27) */}
        <header className="flex items-end justify-between gap-3 pt-1 sm:pt-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-tight">ชาเลนจ์ชวนออกไปใช้ชีวิต</h1>
            <p className="mt-1 text-sm font-medium text-slate-600">
              ไปให้ครบ แล้วรับ XP กับของรางวัลกลับมา
              {/* The rewards are a link in the sentence that promises them, for guests and members alike */}
              <Link href="/rewards" className="relative after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] ml-1.5 inline-flex items-center gap-0.5 font-medium text-[#2563EB] hover:text-[#1D4ED8] hover:underline whitespace-nowrap">
                ดูของรางวัล
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </p>
          </div>
          {isLoggedIn && (
            <div className="flex items-center gap-2 shrink-0">
              {/* "ที่ฉันทำอยู่" is in the filter row on every screen since 2026-11-07, so the XP pill shows on phones again */}
              <Link
                href={joinedQuestIds.length > 0 ? '/myhub?tab=quests_rewards' : '/rewards'}
                className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 sm:px-4 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold whitespace-nowrap transition-colors cursor-pointer`}
              >
                <Zap className="w-4 h-4 text-[#7C3AED]" aria-hidden="true" />
                <span className="tabular-nums">{userXp.toLocaleString()} XP</span>
                {doingCount > 0 && <span className="hidden sm:inline text-slate-500 tabular-nums">· กำลังทำ {doingCount}</span>}
              </Link>
              {/* Members only (owner 2026-10-25); just the + on a phone */}
              <button
                type="button"
                onClick={() => setIsProposeOpen(true)}
                aria-label="เสนอชาเลนจ์"
                className="inline-flex items-center justify-center gap-1.5 min-h-10 min-w-10 sm:px-4 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-bold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">เสนอชาเลนจ์</span>
              </button>
            </div>
          )}
        </header>

        {/* No campaign/rewards strip here (owner 2026-11-14): campaigns live on home, /rewards and My Hub; this page is for choosing a challenge.
            ?campaign= links still open the campaign popup (useCampaigns) */}

        {/* 2. Choosing, laid out like the ค้นพบ pages: filters on the left, what is mine and how to view on the right,
            then the category tabs right above the list (owner 2026-10-19) */}
        <section className="space-y-4 sm:space-y-5">
          <div className="space-y-3">
            {/* Searches challenges in place; computers have the same box in the top bar */}
            {/* Below md the view switch sits beside the box, so it does not take a row of its own (owner 2026-10-27) */}
            {/* Phones (UX walk 2026-12-02): ตัวกรอง sits in this row too, so the first challenge is two rows down, not three */}
            <div className="flex items-center gap-2 md:hidden">
              <ChallengeSearch idPrefix="challenge-phone" query={searchQuery} onQueryChange={changeSearch} className="flex-1 min-w-0" />
              <FilterButton kind="challenges" count={filterCount} onClick={() => setIsFilterOpen(true)} />
              <ViewModeToggle viewMode={viewMode === 'cards' ? 'grid' : 'list'} onChange={(mode) => chooseView(mode === 'grid' ? 'cards' : 'list')} />
            </div>
            {/* ตัวกรอง, the filters people use most, then a chip for each filter set in the sheet (owner 2026-11-07); one row that scrolls on phones */}
            {/* On phones this row shows only while a filter is on (its chips clear it); "ทำได้เลยตอนนี้" is the list's first
                group now, so it left the quick chips (UX walk 2026-12-02) and stays in the sheet */}
            <div className={`items-center gap-2 max-sm:overflow-x-auto no-scrollbar max-sm:-mx-4 max-sm:px-4 sm:flex-wrap ${filterCount || mineOnly ? 'flex' : 'hidden md:flex'}`}>
              <span className="hidden md:contents">
                <FilterButton kind="challenges" count={filterCount} onClick={() => setIsFilterOpen(true)} />
              </span>
              <span className={rewardFilter === 'partner' ? 'contents' : 'hidden md:contents'}>
                <QuickChip kind="challenges" on={rewardFilter === 'partner'} onToggle={() => { setRewardFilter(rewardFilter === 'partner' ? 'all' : 'partner'); setCurrentPage(1); }}>ของรางวัลแบรนด์</QuickChip>
              </span>
              {/* What I am doing, only when there is something of mine to show */}
              {hasMine && (
                <span className={mineOnly ? 'contents' : 'hidden md:contents'}>
                  <QuickChip kind="challenges" on={mineOnly} onToggle={toggleMine}>ที่ฉันทำอยู่</QuickChip>
                </span>
              )}
              {whenFilter !== 'open' && <ActiveChip kind="challenges" label={WHEN_LABELS[whenFilter]} onClear={() => { setWhenFilter('open'); setCurrentPage(1); }} />}
              {byFilter !== 'all' && <ActiveChip kind="challenges" label={BY_LABELS[byFilter]} onClear={() => { setByFilter('all'); setCurrentPage(1); }} />}
              {rewardFilter === 'hub' && <ActiveChip kind="challenges" label="XP และเหรียญจาก Hub" onClear={() => { setRewardFilter('all'); setCurrentPage(1); }} />}
              <div className="hidden md:flex ml-auto">
                <ViewModeToggle viewMode={viewMode === 'cards' ? 'grid' : 'list'} onChange={(mode) => chooseView(mode === 'grid' ? 'cards' : 'list')} />
              </div>
            </div>
            {isFilterOpen && (
              <FilterSheet
                onClose={() => setIsFilterOpen(false)}
                onReset={() => { setWhenFilter('open'); setByFilter('all'); setRewardFilter('all'); setCurrentPage(1); }}
                canReset={whenFilter !== 'open' || byFilter !== 'all' || rewardFilter !== 'all'}
                resultLabel={`ดู ${filteredQuests.length.toLocaleString()} ชาเลนจ์`}
              >
                <ChoiceGroup
                  kind="challenges"
                  title="ช่วงเวลา"
                  options={(['open', 'running', 'upcoming', 'ended'] as const).map((value) => [`${WHEN_LABELS[value]} (${whenCounts[value]})`, value] as [string, WhenFilter])}
                  value={whenFilter}
                  onChange={(value) => { setWhenFilter(value); setCurrentPage(1); }}
                />
                <ChoiceGroup kind="challenges" title="ทำอย่างไร" options={(Object.keys(BY_LABELS) as (keyof typeof BY_LABELS)[]).map((value) => [BY_LABELS[value], value])} value={byFilter} onChange={(value) => { setByFilter(value); setCurrentPage(1); }} />
                <ChoiceGroup kind="challenges" title="ของรางวัล" options={[['ทุกแบบ', 'all'], ['ของรางวัลจากร้านหรือแบรนด์', 'partner'], ['XP และเหรียญจาก Hub', 'hub']]} value={rewardFilter} onChange={(value) => { setRewardFilter(value); setCurrentPage(1); }} />
              </FilterSheet>
            )}

            {/* The ค้นพบ category tabs, violet; only categories that have challenges */}
            <DiscoverCategoryTabs
              kind="challenges"
              categories={COMMUNITY_LIFESTYLE_CATEGORIES}
              mineIds={myInterests.communityCategories}
              counts={{
                all: relevantQuests.length,
                ...Object.fromEntries(COMMUNITY_LIFESTYLE_CATEGORIES.map((category) => [category.id, relevantQuests.filter((quest) => quest.category === category.id).length])),
              }}
              selectedId={selectedCategory}
              onSelect={(id) => {
                setSelectedCategory(id);
                setCurrentPage(1);
              }}
            />
          </div>

          <div id="catalog-section" className="space-y-4">
              {filteredQuests.length === 0 ? (
                <div className="w-full bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-dashed border-slate-200/90 flex flex-col sm:flex-row items-center justify-between gap-3 text-left">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200/80 text-slate-500 flex items-center justify-center shrink-0 shadow-2xs">
                      <Search className="w-4 h-4 text-slate-500" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-xs sm:text-sm text-slate-800 tracking-tight truncate">
                        ไม่พบชาเลนจ์ที่ตรงกับเงื่อนไข
                      </h3>
                      <p className="text-[11px] text-slate-500 font-medium">
                        ลองเปลี่ยนหมวดหมู่หรือคำค้นหาดูใหม่อีกครั้ง
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    // Every filter, so the button always brings challenges back (a filter pill alone can empty the list)
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200 text-xs font-bold shadow-2xs transition-all cursor-pointer shrink-0 self-end sm:self-center active:scale-95"
                  >
                    <span>ดูชาเลนจ์ทั้งหมด</span>
                  </button>
                </div>
              ) : (
                viewMode === 'list' ? (
                  <ChallengeList
                    // A new choice starts again from the first rows
                    key={`${whenFilter}|${byFilter}|${rewardFilter}|${mineOnly}|${selectedCategory}|${searchQuery}`}
                    pageSize={10}
                    mineFirst
                    quests={filteredQuests}
                    joinedIds={joinedQuestIds}
                    progress={myRewards.quests}
                    onBrowseAllSoon={() => {
                      setWhenFilter('upcoming');
                      setCurrentPage(1);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  />
                ) : (
                <>
                  {/* The landing's tiles at the landing's widths, so moving between the pages feels the same (owner 2026-10-27) */}
                  <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 sm:gap-x-6 gap-y-6 sm:gap-y-8 pt-4">
                  {shownQuests.map((quest, i) => {
                    const isJoined = joinedQuestIds.includes(quest.id);
                    const mine = isJoined ? myRewards.quests.find((progress) => progress.questId === quest.id) : undefined;
                    return (
                      <li key={quest.id}>
                        <ChallengeTile quest={quest} index={i} reason={tileReasons.get(quest.id)} mine={mine} isJoined={isJoined} showDates sponsored={quest.id === sponsoredId} />
                      </li>
                    );
                  })}
                </ul>

                {/* The grid grows in place, like the other ค้นพบ pages */}
                <ShowMoreButton shown={shownQuests.length} total={filteredQuests.length} onClick={() => setCurrentPage(currentPage + 1)} />
              </>
                )
            )}
          </div>

        </section>

      </main>

      {/* Footer */}
      <SiteFooter className="bg-white mt-12 mb-24 xl:mb-0" />


      {/* Mobile Bottom Navigation */}
      <MobileNav activeTab={activeTab} setActiveTab={setActiveTab} />
      <PageSwipe prev={SWIPE_HOME} next={{ label: 'แลกของรางวัล', href: '/rewards', panel: skeletonFor('/rewards'), slide: 'beside' }} />

      {/* A member proposes a challenge */}
      <CreateEventModal
        isOpen={isProposeOpen}
        onClose={() => setIsProposeOpen(false)}
        initialType="challenge"
        onCreateSuccess={() => undefined}
      />

      {/* Auth Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onLoginSuccess={() => {
          handleSetIsLoggedIn(true);
          showToast('เข้าสู่ระบบสำเร็จ! สามารถร่วมชาเลนจ์และสะสม XP ได้แล้ว ');
        }}
      />

      {/* Logout Modal */}
      <LogoutConfirmModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirmLogout={() => {
          handleSetIsLoggedIn(false);
          setIsLogoutModalOpen(false);
          showToast('ออกจากระบบเรียบร้อยแล้ว');
        }}
      />

    </div>
  );
}
