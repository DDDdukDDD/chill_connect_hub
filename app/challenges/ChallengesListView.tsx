'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { PageSwipe, SWIPE_HOME } from '@/components/PageSwipe';
import { useRouter } from 'next/navigation';
import { ChevronRight, Plus, Search, SlidersHorizontal, Zap } from 'lucide-react';
import { useAuth } from '@/lib/useAuth';
import { Navbar } from '@/components/Navbar';
import { SiteFooter } from '@/components/SiteFooter';
import { MobileNav } from '@/components/MobileNav';
import { AuthModal, LogoutConfirmModal } from '@/components/AuthModal';
import { getQuestBrandReward, isFirstStep, isFunActivity } from '@/lib/questDisplay';
import { matchesQuery, questSearchText } from '@/lib/discoverMatch';
import { ChallengeTile } from '@/components/ChallengeTile';
import { CHALLENGE_ROWS, ChallengeHowTo, ChallengePickRow, DoingChallenges } from '@/components/ChallengeRows';
import { withSponsored } from '@/lib/sponsored/types';
import { ShowMoreButton } from '@/components/discover/ShowMoreButton';
import { useShownBatches } from '@/lib/useShownBatches';
import { useCampaigns } from '@/components/campaigns/useCampaigns';
import type { CampaignView } from '@/lib/campaigns/types';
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

/** How many of "เริ่มเร็วๆ นี้" show while others can be done now */
const SOON_SHOWN = 4;

const ICON_BUTTON = 'w-11 h-11 rounded-full border flex items-center justify-center transition-colors cursor-pointer';
const ICON_OFF = 'bg-white border-slate-200 text-slate-700';
const ICON_ON = 'bg-[#F5F3FF] border-[#7C3AED] text-[#5B21B6]';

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

export default function ChallengesDiscoveryPage({ initialQuests, initialQuery = '', campaigns = [], sponsoredId = null, hasSession = false }: { initialQuests?: ChallengeQuest[]; initialQuery?: string; campaigns?: CampaignView[]; sponsoredId?: string | null; /** The request came with a member cookie: no "how to" that goes away a moment later */ hasSession?: boolean }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('challenges');
  // Filters folded into pills: when it runs, how it is done, what it gives
  const [whenFilter, setWhenFilter] = useState<WhenFilter>('open');
  const [byFilter, setByFilter] = useState<'all' | 'spot' | 'community' | 'fair'>('all');
  const [rewardFilter, setRewardFilter] = useState<'all' | 'partner' | 'hub'>('all');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  // Cards by default, as on อีเวนต์ and ที่เที่ยว (owner 2026-12-04); the choice is remembered
  const [viewMode, setViewMode] = useState<'list' | 'cards'>('cards');
  // Phones: the search box opens from its icon; ?q= arrives with it open
  const [isSearchOpen, setIsSearchOpen] = useState(Boolean(initialQuery));
  useEffect(() => {
    try {
      if (localStorage.getItem('cch_challenges_view') === 'list') setViewMode('list');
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
  const { isLoggedIn, isAuthReady, handleSetIsLoggedIn, member } = useAuth();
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
  // and My Hub.
  const questList = useMemo(() => allQuests.filter((quest) => !isFunActivity(quest) && !isFirstStep(quest)), [allQuests]);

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
  // What the member is doing now, the soonest to close first: on top of the page, whatever the filters say
  const doing = useMemo(
    () =>
      questList
        .filter((quest) => joinedQuestIds.includes(quest.id) && whenOf(quest) === 'running' && !myRewards.quests.some((p) => p.questId === quest.id && p.completed))
        .sort((a, b) => a.daysRemaining - b.daysRemaining),
    [questList, joinedQuestIds, myRewards.quests]
  );
  // Not a member, or a member who has not started any: how it works and one easy challenge come first
  const isLoadingMine = isAuthReady ? isLoggedIn && !myRewards.isLoaded : hasSession;
  const isNew = !isLoadingMine && joinedQuestIds.length === 0;
  // From the ค้นพบ search ("ชาเลนจ์ที่ตรงกับ…"): what was searched for comes first
  const cameSearching = Boolean(initialQuery) && searchQuery === initialQuery;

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
      return true;
    });
  }, [questList, whenFilter, byFilter, rewardFilter]);

  const filteredQuests = useMemo(
    () =>
      relevantQuests.filter((quest) => {
        if (selectedCategory && quest.category !== selectedCategory) return false;
        // The same match as the ค้นพบ search, so its "ชาเลนจ์ที่ตรงกับ…" count is what this list shows
        return matchesQuery(questSearchText(quest), searchQuery);
      }),
    [relevantQuests, selectedCategory, searchQuery]
  );
  const filterCount = [whenFilter !== 'open', byFilter !== 'all', rewardFilter !== 'all'].filter(Boolean).length;
  const clearFilters = () => {
    setWhenFilter('open');
    setByFilter('all');
    setRewardFilter('all');
    setSelectedCategory(null);
    setSearchQuery('');
    setCurrentPage(1);
  };

  const isFiltered = filterCount > 0 || Boolean(selectedCategory) || Boolean(searchQuery.trim());

  // "เริ่มจากอันนี้": one that is done in one go, for someone who has not started any. The welcome ones come first while they still count
  const [openedAt] = useState(() => Date.now());
  const starter = useMemo(() => {
    if (!isNew || isFiltered) return undefined;
    const ageDays = member ? (openedAt - Date.parse(member.createdAt)) / 86_400_000 : 0;
    const score = (quest: ChallengeQuest) => Number(Boolean(quest.rule?.newMemberDays)) * 2 + Number(Boolean(quest.rule?.targetTypes.includes('spot')));
    return questList
      .filter((quest) => whenOf(quest) === 'running' && quest.isOfficial !== false && quest.rule?.count === 1 && !quest.rule.asHost && !quest.rule.withFriends && quest.rule.minEvidence !== 'checkin')
      .filter((quest) => !quest.rule?.newMemberDays || ageDays < quest.rule.newMemberDays)
      .sort((a, b) => score(b) - score(a) || (b.rewardPoints ?? 0) - (a.rewardPoints ?? 0))[0];
  }, [isNew, isFiltered, member, openedAt, questList]);

  // The list in groups a newcomer can read at once; "แสดงเพิ่มเติม" grows it across them: currentPage = how many batches are on screen
  const { groups, total } = useMemo(() => {
    const doneIds = new Set(myRewards.quests.filter((p) => p.joined && p.completed).map((p) => p.questId));
    // What already stands on top is not repeated, except when looking for something: a search must find it
    const above = new Set(isFiltered ? [] : [...doing.map((quest) => quest.id), starter?.id]);
    const rest = filteredQuests.filter((quest) => !above.has(quest.id));
    const open = rest.filter((quest) => whenOf(quest) !== 'ended' && !doneIds.has(quest.id));
    const running = open.filter((quest) => whenOf(quest) === 'running').sort((a, b) => a.daysRemaining - b.daysRemaining);
    const upcoming = open.filter((quest) => whenOf(quest) === 'upcoming').sort((a, b) => (a.startsInDays ?? 0) - (b.startsInDays ?? 0));
    const all = [
      // One flow, the soonest to close first: the card says the time left, a heading of its own broke the rows (owner 2026-12-04)
      { key: 'running', title: 'ทำได้เลยตอนนี้', items: running },
      // A few to look forward to while others can be done now; "ดูทั้งหมด" shows the rest
      { key: 'upcoming', title: 'เริ่มเร็วๆ นี้', items: running.length > 0 ? upcoming.slice(0, SOON_SHOWN) : upcoming, hidden: running.length > 0 ? Math.max(0, upcoming.length - SOON_SHOWN) : 0 },
      { key: 'done', title: 'ทำครบแล้ว', items: rest.filter((quest) => doneIds.has(quest.id) && whenOf(quest) !== 'ended') },
      { key: 'ended', title: 'จบไปแล้ว', items: rest.filter((quest) => whenOf(quest) === 'ended') },
    ].filter((group) => group.items.length > 0);
    // A sponsored challenge that fits the filters takes the third place of the first group (lib/sponsored)
    const sponsored = open.find((quest) => quest.id === sponsoredId);
    let budget = currentPage * itemsPerPage;
    const shown = all.flatMap((group, i) => {
      const items = !sponsored ? group.items : i === 0 ? withSponsored(group.items, sponsored) : group.items.filter((quest) => quest.id !== sponsored.id);
      const visible = items.slice(0, Math.max(0, budget));
      budget -= visible.length;
      return visible.length > 0 ? [{ ...group, items: visible, isWhole: visible.length === items.length }] : [];
    });
    return { groups: shown, total: all.reduce((n, group) => n + group.items.length, 0) };
  }, [filteredQuests, isFiltered, doing, starter, myRewards.quests, sponsoredId, currentPage, itemsPerPage]);
  const shownCount = groups.reduce((n, group) => n + group.items.length, 0);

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
        

        {/* 1. What this page is, and the way to the rewards */}
        <header className="flex items-center justify-between gap-3 pt-1 sm:pt-3">
          <h1 className="min-w-0 text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-tight">ชาเลนจ์ชวนออกไปใช้ชีวิต</h1>
          <div className="flex items-center gap-2 shrink-0">
            {/* Nothing earned yet: "0 XP" says nothing, the rewards do */}
            <Link
              href={userXp > 0 && joinedQuestIds.length > 0 ? '/myhub?tab=quests_rewards' : '/rewards'}
              className="inline-flex items-center gap-1 min-h-11 pl-3.5 pr-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold whitespace-nowrap transition-colors"
            >
              {userXp > 0 ? (
                <>
                  <Zap className="w-4 h-4 text-[#7C3AED]" aria-hidden="true" />
                  <span className="tabular-nums">{userXp.toLocaleString()} XP</span>
                </>
              ) : 'ดูของรางวัล'}
              <ChevronRight className="w-4 h-4 text-slate-500" aria-hidden="true" />
            </Link>
            {/* Members only (owner 2026-10-25). On a phone the ＋ in the bottom bar opens the same form, and the list ends with a link to it */}
            {isLoggedIn && (
              <button
                type="button"
                onClick={() => setIsProposeOpen(true)}
                className="hidden sm:inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-bold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                เสนอชาเลนจ์
              </button>
            )}
          </div>
        </header>

        {/* 2. Mine first; for someone who has not started any, how it works and one easy challenge */}
        {cameSearching ? null : isLoadingMine ? (
          <div className="space-y-3 pt-1" aria-hidden="true">
            {[0, 1, 2].map((i) => <div key={i} className={`h-20 rounded-2xl bg-slate-100 animate-pulse ${i > 0 ? 'sm:hidden' : ''}`} />)}
          </div>
        ) : doing.length > 0 ? (
          <DoingChallenges quests={doing} progress={myRewards.quests} />
        ) : isNew ? (
          <>
            <ChallengeHowTo />
            {starter && (
              <section aria-labelledby="challenges-start">
                <h2 id="challenges-start" className="pb-2 text-lg font-bold text-slate-900">เริ่มจากอันนี้</h2>
                <div className="max-w-xl"><ChallengePickRow quest={starter} note="ครั้งเดียวจบ" /></div>
              </section>
            )}
          </>
        ) : null}

        {/* No campaign/rewards strip here (owner 2026-11-14): campaigns live on home, /rewards and My Hub; this page is for choosing a challenge.
            ?campaign= links still open the campaign popup (useCampaigns) */}

        {/* 3. Choosing: search and ตัวกรอง stay on the heading's row on a phone, so the categories never push them off the screen */}
        <section aria-labelledby="challenges-all" className="space-y-4 sm:space-y-5 pt-1">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id="challenges-all" className="scroll-mt-24 text-lg font-bold text-slate-900">{doing.length > 0 ? 'หาอันใหม่' : 'เลือกชาเลนจ์'}</h2>
              <div className="flex items-center gap-2 md:hidden">
                <button
                  type="button"
                  onClick={() => {
                    if (isSearchOpen) changeSearch('');
                    // The results come under the box, so the box goes to the top
                    else document.getElementById('challenges-all')?.scrollIntoView({ block: 'start' });
                    setIsSearchOpen(!isSearchOpen);
                  }}
                  aria-expanded={isSearchOpen}
                  aria-label={isSearchOpen ? 'ปิดการค้นหา' : 'ค้นหาชาเลนจ์'}
                  className={`${ICON_BUTTON} ${isSearchOpen ? ICON_ON : ICON_OFF}`}
                >
                  <Search className="w-5 h-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsFilterOpen(true)}
                  aria-haspopup="dialog"
                  aria-label={filterCount > 0 ? `ตัวกรอง (ใช้อยู่ ${filterCount})` : 'ตัวกรอง'}
                  className={`${ICON_BUTTON} ${filterCount > 0 ? ICON_ON : ICON_OFF}`}
                >
                  <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>
            {/* Searches challenges in place; computers have the same box in the top bar */}
            {isSearchOpen && <ChallengeSearch idPrefix="challenge-phone" query={searchQuery} onQueryChange={changeSearch} autoFocus={!initialQuery} className="md:hidden" />}
            {/* ตัวกรอง, the filters people use most, then a chip for each filter set in the sheet (owner 2026-11-07); one row that scrolls on phones */}
            {/* On phones this row shows only while a filter is on; its chips clear it */}
            <div className={`items-center gap-2 max-sm:overflow-x-auto no-scrollbar max-sm:-mx-4 max-sm:px-4 sm:flex-wrap ${filterCount ? 'flex' : 'hidden md:flex'}`}>
              <span className="hidden md:contents">
                <FilterButton kind="challenges" count={filterCount} onClick={() => setIsFilterOpen(true)} />
              </span>
              <span className={rewardFilter === 'partner' ? 'contents' : 'hidden md:contents'}>
                <QuickChip kind="challenges" on={rewardFilter === 'partner'} onToggle={() => { setRewardFilter(rewardFilter === 'partner' ? 'all' : 'partner'); setCurrentPage(1); }}>ของรางวัลแบรนด์</QuickChip>
              </span>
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
                {/* Computers have the switch beside the filters */}
                <div className="md:hidden">
                  <ChoiceGroup kind="challenges" title="แสดงแบบ" options={[['การ์ด', 'cards'], ['รายการ', 'list']]} value={viewMode} onChange={chooseView} />
                </div>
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

          <div id="catalog-section" className="space-y-7 sm:space-y-9">
              {total === 0 ? (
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
                <>
                  {groups.map((group) => (
                    <section key={group.key} aria-labelledby={`challenges-${group.key}`}>
                      <div className="flex items-center justify-between gap-3 min-h-8">
                        <h3 id={`challenges-${group.key}`} className="text-base sm:text-lg font-bold text-slate-900">{group.title}</h3>
                        {group.isWhole && Boolean(group.hidden) && (
                          <button
                            type="button"
                            onClick={() => {
                              setWhenFilter('upcoming');
                              setCurrentPage(1);
                              document.getElementById('challenges-all')?.scrollIntoView({ block: 'start' });
                            }}
                            className="min-h-11 -my-2 text-sm font-bold text-[#2563EB] hover:text-[#1D4ED8] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            ดูทั้งหมด
                          </button>
                        )}
                      </div>
                      {viewMode === 'list' ? (
                        <ul className={`mt-1 ${CHALLENGE_ROWS}`}>
                          {group.items.map((quest) => (
                            <li key={quest.id}>
                              <ChallengePickRow
                                quest={quest}
                                note={doing.includes(quest) ? 'กำลังทำอยู่' : group.key === 'done' ? 'ครบแล้ว' : group.key === 'ended' ? 'จบแล้ว' : quest.startsInDays && joinedQuestIds.includes(quest.id) ? `ร่วมแล้ว · อีก ${quest.startsInDays} วันเริ่ม` : undefined}
                                sponsored={quest.id === sponsoredId}
                              />
                            </li>
                          ))}
                        </ul>
                      ) : (
                        // The landing's tiles at the landing's widths, so moving between the pages feels the same (owner 2026-10-27)
                        <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 sm:gap-x-6 gap-y-6 sm:gap-y-8 pt-4">
                          {group.items.map((quest, i) => {
                            const isJoined = joinedQuestIds.includes(quest.id);
                            return (
                              <li key={quest.id}>
                                <ChallengeTile quest={quest} index={i} plain isJoined={isJoined} mine={isJoined ? myRewards.quests.find((p) => p.questId === quest.id) : undefined} sponsored={quest.id === sponsoredId} />
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                  ))}

                  {/* The list grows in place, like the other ค้นพบ pages */}
                  <ShowMoreButton shown={shownCount} total={total} onClick={() => setCurrentPage(currentPage + 1)} />
                  {isLoggedIn && (
                    <p className="sm:hidden text-center text-sm text-slate-600">
                      มีไอเดียสนุกๆ ไหม
                      <button type="button" onClick={() => setIsProposeOpen(true)} className="min-h-11 px-2 font-bold text-[#2563EB] cursor-pointer">เสนอชาเลนจ์</button>
                    </p>
                  )}
                </>
              )}
          </div>

        </section>

      </main>

      {/* Footer */}
      <SiteFooter className="bg-white mt-12 mb-24 xl:mb-0" />


      {/* Mobile Bottom Navigation */}
      <MobileNav activeTab={activeTab} setActiveTab={setActiveTab} />
      <PageSwipe prev={SWIPE_HOME} next={{ label: 'แลกของรางวัล', href: '/rewards' }} />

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
