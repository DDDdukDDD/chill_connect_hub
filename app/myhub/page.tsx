'use client';

import { groupWord, questWord } from '@/lib/questDisplay';
import React, { useState, useMemo, useEffect, useRef, Suspense } from 'react';
import Link from 'next/link';
import { PagePull } from '@/components/PagePull';
import { PageSwipe, SWIPE_HOME } from '@/components/PageSwipe';
import { useRouter, useSearchParams } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { SiteFooter } from '@/components/SiteFooter';
import { MobileNav } from '@/components/MobileNav';
import { AuthModal, LogoutConfirmModal } from '@/components/AuthModal';
import { CreateEventModal } from '@/components/LazyCreateEventModal';
import { MySubmissions } from '@/components/MySubmissions';
import { MyMonthSection } from '@/components/myhub/MyMonthSection';
import { MyCampaignsSection } from '@/components/myhub/MyCampaignsSection';
import { PromoBoard } from '@/components/campaigns/PromoBoard';
import { useCampaigns } from '@/components/campaigns/useCampaigns';
import { MomentComposer, CountedQuestNotice, type CountedQuest, type MomentComposerInitial } from '@/components/moments/MomentComposer';
import { TodayPlans } from '@/components/myhub/TodayPlans';
import { MyTrips } from '@/components/myhub/MyTrips';
import { ChallengeList } from '@/components/ChallengeList';
import { useAuth } from '@/lib/useAuth';
import { ETicketModal } from '@/components/ETicketModal';
import { CancelTicketModal } from '@/components/CancelTicketModal';
import { GroupChatModal } from '@/components/GroupChatModal';
import { FriendPlans } from '@/components/myhub/FriendPlans';
import { FinishProfileNudge } from '@/components/myhub/FinishProfileNudge';
import { InvitePill } from '@/components/invites/InvitePill';
import type { InviteTarget } from '@/components/invites/InviteSheet';
import { TipHostModal } from '@/components/TipHostModal';
import { SpotBuddyGatheringModal, SpotBuddyPostItem } from '@/components/SpotBuddyGatheringModal';
import { ChallengeQuest, EventItem } from '@/data/mockData';
import { isEventEnded, parseEventDateToTimestamp, parseEventEndDateToTimestamp } from '@/lib/dateUtils';
import { activityActions, useMyActivity } from '@/lib/useMyActivity';
import { syncMyChallenges, useMyRewards, withRealProgress } from '@/lib/useMyRewards';
import { parseQuestDate } from '@/lib/questLifecycle';
import { fetchAllContentPages } from '@/lib/contentClient';
import { useMemberSession } from '@/lib/useMemberSession';
import { nameInitial, tidyDisplayName } from '@/lib/displayName';
import { DialogShell, dialogButton } from '@/components/auth/DialogShell';
import { LifestyleSpotItem } from '@/data/spotsData';
import { resolveSpotImage } from '@/lib/spotImageResolver';
import { Toast } from '@/components/Toast';
import {
  Bookmark,
  Users,
  Trophy,
  Gift,
  Calendar,
  MapPin,
  MessageCircle,
  Clock,
  ArrowRight,
  ArrowLeft,
  Crown,
  AlertTriangle,
  Flame,
  Coffee,
  Footprints,
  Medal,
  QrCode,
  CalendarDays,
  Check,
  Tag,
  Star,
  Compass,
  Trash2,
  Sparkles,
  ChevronLeft,
  Loader2,
  ChevronRight,
  PlusCircle,
  CheckCircle2,
  ListFilter,
  Award,
  Zap,
  MoreHorizontal,
  Copy,
  ExternalLink,
  ShieldCheck,
  User,
  Share2,
  Ticket,
  Layers,
  Camera,
  AlertCircle, MailCheck, Plus } from 'lucide-react';

const THAI_MONTH_NAMES = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
];

const THAI_MONTH_SHORT = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
];

import { useRewardCatalog } from '@/lib/useRewardCatalog';
import { avatarImage, optimizedImage } from '@/lib/optimizedImage';
import { defaultEventImage } from '@/lib/eventImageResolver';

// A date saved as "2026-10-12" reads like the rest of the page: "12 ต.ค. 2569"
function thaiShortDate(date?: string): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  if (!iso) return date ?? '';
  return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Sources write "ไม่ระบุเวลา" or "(ดูสถานที่ในรายละเอียด)" where they have nothing; show nothing instead
function knownTime(time?: string): string {
  return time && !/ไม่ระบุ/.test(time) ? time : '';
}

function placeLabel(location?: string): string {
  return (location || '').replace(/\s*\(ดูสถานที่[^)]*\)/, '').trim();
}

/** A section reached from a home page link lights up for a moment, so it is clear where you landed */
const SECTION_ARRIVED = ['ring-2', 'ring-[#2563EB]/40', 'ring-offset-4', 'rounded-2xl', 'transition-shadow'];

function MyHubContent() {
  const searchParams = useSearchParams();
  const [activeNavTab, setActiveNavTab] = useState('myhub');

  // 4 Core Lifestyle Tabs aligned with Platform Architecture
  const [activeSubTab, setActiveSubTab] = useState<'community' | 'trips' | 'fairs' | 'quests_rewards'>('community');

  const { isLoggedIn, isAuthReady, handleSetIsLoggedIn } = useAuth();
  // My Hub is members only: a guest signs in and comes back. Someone who just logged out here goes home instead
  const router = useRouter();
  const justLoggedOut = useRef(false);
  useEffect(() => {
    if (!isAuthReady || isLoggedIn) return;
    if (justLoggedOut.current) router.replace('/');
    else router.replace(`/login?returnTo=${encodeURIComponent(window.location.pathname + window.location.search + window.location.hash)}`);
  }, [isAuthReady, isLoggedIn, router]);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [storedChallenges, setMyChallenges] = useState<ChallengeQuest[]>([]);
  // Points, redeemed rewards and the progress of challenges that count visits come from the account (GET /api/rewards)
  const myRewards = useMyRewards(isLoggedIn);
  const rewardCatalog = useRewardCatalog();
  const userXp = myRewards.balance;
  const redeemedRewardIds = myRewards.redeemedRewardIds;
  const myChallenges = useMemo(() => withRealProgress(storedChallenges, myRewards.quests), [storedChallenges, myRewards.quests]);
  // The list is the challenges joined on the account, with the catalog's current details (GET /api/quests)
  const [questCatalog, setQuestCatalog] = useState<ChallengeQuest[] | null>(null);
  // Joined, still running and not finished: shown at the top so the member lands on what is left to do
  const doingChallenges = useMemo(
    () =>
      myRewards.quests.flatMap((progress) => {
        const quest = questCatalog?.find((entry) => entry.id === progress.questId);
        // Not started yet is not under way: it waits in the schedule on its first day
        const isRunning = quest && !quest.startsInDays && quest.status !== 'ended' && (quest.daysRemaining === undefined || quest.daysRemaining > 0);
        // A challenge done by plan counts stamps, on the member's own weeks, so it has no days left to show here
        return progress.joined && !progress.completed && isRunning ? [{ ...progress, isPlan: Boolean(quest.plan), daysRemaining: quest.plan ? undefined : quest.daysRemaining, kind: quest.kind }] : [];
      }),
    [myRewards.quests, questCatalog]
  );
  const questRowProgress = (ev: EventItem) => {
    const progress = myRewards.quests.find((q) => q.questId === ev.id.replace('quest-', ''));
    const isPlan = Boolean(questCatalog?.find((entry) => entry.id === progress?.questId)?.plan);
    return progress && progress.total ? `${isPlan ? 'stamp แล้ว' : 'ไปแล้ว'} ${progress.current} จาก ${progress.total}` : '';
  };
  useEffect(() => {
    let isActive = true;
    fetchAllContentPages<ChallengeQuest>('/api/quests', 'quests')
      .then((quests) => {
        if (isActive) setQuestCatalog(quests);
      })
      .catch((error) => {
        console.warn('Could not load challenges:', error);
        if (isActive) setQuestCatalog([]);
      });
    return () => {
      isActive = false;
    };
  }, []);
  useEffect(() => {
    if (!isLoggedIn) setMyChallenges([]);
    else if (myRewards.isLoaded && questCatalog) setMyChallenges(syncMyChallenges(myRewards.joinedQuestIds, questCatalog));
  }, [isLoggedIn, myRewards.isLoaded, myRewards.joinedQuestIds, questCatalog]);
  // The joined challenges count as plans: until they arrive, an empty schedule is not yet "nothing" (walk 2026-11-29)
  const challengesReady = !isLoggedIn || (myRewards.isLoaded && (questCatalog !== null || myRewards.joinedQuestIds.length === 0));
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  // "แชร์โมเมนต์" on an attended event opens the share form here, tied to that event
  const [shareInitial, setShareInitial] = useState<MomentComposerInitial | null>(null);
  // The phone bar's ＋ here: which ended activity the moment is from
  const [isMomentPickOpen, setIsMomentPickOpen] = useState(false);
  const [countedQuest, setCountedQuest] = useState<CountedQuest | null>(null);

  // Travel Scrapbook state & quick filters
  const [savedSpotIds, setSavedSpotIds] = useState<string[]>([]);
  const [savedFilter, setSavedFilter] = useState<'all' | 'community' | 'fairs' | 'spots'>('all');


  // Joined Events & Sub-activities
  const [joinedEventIds, setJoinedEventIds] = useState<string[]>([]);
  const [joinedSubActivities, setJoinedSubActivities] = useState<Record<string, any>>({});

  // Main Dual Mode: Master Calendar by default as requested
  // 'calendar' is the member's schedule (list or month); 'categories' holds the saved places and the challenges views
  const [hubMainMode, setHubMainMode] = useState<'categories' | 'calendar' | 'hosting'>('calendar');
  const [scheduleWhen, setScheduleWhen] = useState<'upcoming' | 'past' | 'saved'>('upcoming');
  // The schedule opens on the list; the month grid is the other way to look at it
  const [scheduleView, setScheduleView] = useState<'list' | 'month'>('list');
  // A "ไปกัน" plan means the hub is not empty, even with no ตี้ yet (the empty-state words change)
  const [hasFriendPlans, setHasFriendPlans] = useState(false);
  const [openedAt] = useState(() => Date.now());
  // User Created Events (Host)
  const [userCreatedEvents, setUserCreatedEvents] = useState<EventItem[]>([]);
  // Master Calendar Category Layer Filter
  const [tripCount, setTripCount] = useState(0);
  const [calendarCategoryFilter, setCalendarCategoryFilter] = useState<'all' | 'community' | 'fairs' | 'spots' | 'quests'>('all');
  // Past Events Tracking Lists: cancelled, missed, reviewed
  const [cancelledEventIds, setCancelledEventIds] = useState<string[]>([]);
  const [reviewedEventIds, setReviewedEventIds] = useState<string[]>([]);

  // Calendar Navigation State
  // The month view opens on this month (it was fixed on October 2026)
  const [calYear, setCalYear] = useState<number>(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState<number>(() => new Date().getMonth()); // 0 = Jan
  const [selectedCalDay, setSelectedCalDay] = useState<number | null>(null);
  const [calendarTimeScope, setCalendarTimeScope] = useState<'month' | 'all'>('month');

  // Modals State
  const [favorites, setFavorites] = useState<string[]>([]);
  const [isETicketModalOpen, setIsETicketModalOpen] = useState(false);
  const [selectedTicketEvent, setSelectedTicketEvent] = useState<EventItem | null>(null);
  const [isChatModalOpen, setIsChatModalOpen] = useState(false);
  const [chatTargetEvent, setChatTargetEvent] = useState<EventItem | null>(null);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [cancelTargetEvent, setCancelTargetEvent] = useState<EventItem | null>(null);
  const [cancelTargetTicketId, setCancelTargetTicketId] = useState<string>('');
  const [isTipModalOpen, setIsTipModalOpen] = useState(false);
  const [tipTargetEvent, setTipTargetEvent] = useState<EventItem | null>(null);
  const [isCreateEventModalOpen, setIsCreateEventModalOpen] = useState(false);
  const [questStatusFilter, setQuestStatusFilter] = useState<'all' | 'in_progress' | 'completed' | 'expired'>('all');

  // Spot Buddy Gathering Modal from Scrapbook
  const [isSpotBuddyModalOpen, setIsSpotBuddyModalOpen] = useState(false);
  const [selectedSpotForBuddy, setSelectedSpotForBuddy] = useState<LifestyleSpotItem | null>(null);

  // Card Context Menu Active ID
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  // Sync data from localStorage on mount & deep-linking
  useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      // Joined, hosted, cancelled and saved items come from the account (see the effect below).
      // "ไม่ได้ไป" marks follow the account since BE-295 (activity.joined[].missedAt); the effect below moves old browser marks over.
      const storedReviewed: string[] = JSON.parse(localStorage.getItem('myhub_reviewed_event_ids') || '[]');
      if (Array.isArray(storedReviewed)) setReviewedEventIds(storedReviewed);
      // Fair meet-up groups moved to the account; the old browser copy is dropped
      localStorage.removeItem('joinedSubActivities');
      localStorage.removeItem('joined_fair_sub_ids');



    } catch (e) {
      console.error('Error syncing localStorage in MyHub:', e);
    }
  }, []);

  // The account is the source of truth for what the member joined, hosts, cancelled and saved
  const activity = useMyActivity();
  const missedEventIds = useMemo(() => activity.joined.filter((e) => e.missedAt).map((e) => e.id), [activity.joined]);
  // Marks made before BE-295 were kept in this browser: send them to the account once, then drop the copy
  useEffect(() => {
    if (!activity.isLoaded) return;
    try {
      const stored: unknown = JSON.parse(localStorage.getItem('myhub_missed_event_ids') || '[]');
      localStorage.removeItem('myhub_missed_event_ids');
      if (!Array.isArray(stored)) return;
      for (const id of stored.slice(0, 50)) {
        const ev = activity.joined.find((e) => e.id === id);
        if (ev && !ev.missedAt && !ev.hasHostCheckIn && isEventEnded(ev)) void activityActions.setMissed(id, true);
      }
    } catch {
      /* storage unavailable */
    }
  }, [activity.isLoaded, activity.joined]);
  const hubMember = useMemberSession().member;
  const hubName = tidyDisplayName(hubMember?.displayName ?? '');
  useEffect(() => {
    setJoinedEventIds([...activity.joinedIds, ...activity.cancelled.map((e) => e.id)]);
    setCancelledEventIds(activity.cancelled.map((e) => e.id));
    setUserCreatedEvents(activity.hosted);
    setSavedSpotIds(activity.savedSpotIds);
    setFavorites(activity.savedEventIds);
    setReviewedEventIds((prev) => Array.from(new Set([...prev, ...((activity as { reviewedEventIds?: string[] }).reviewedEventIds ?? [])])));
  }, [activity]);

  // Host check-in: the people who joined one of the member's events
  type HostParticipant = { userId: string; userName: string; userAvatar: string; checkedInAt?: string; isHost: boolean };
  const [checkInEvent, setCheckInEvent] = useState<EventItem | null>(null);
  const [checkInList, setCheckInList] = useState<HostParticipant[] | null>(null);
  const [checkInCode, setCheckInCode] = useState('');
  const [checkInNote, setCheckInNote] = useState<{ ok: boolean; text: string } | null>(null);
  const loadCheckInList = async (eventId: string) => {
    const json = await fetch(`/api/events/${encodeURIComponent(eventId)}/participants`, { cache: 'no-store' }).then((res) => res.json()).catch(() => null);
    setCheckInList(json?.participants ?? []);
  };
  const openCheckIn = (ev: EventItem) => {
    setCheckInEvent(ev);
    setCheckInList(null);
    setCheckInCode('');
    setCheckInNote(null);
    void loadCheckInList(ev.id);
  };
  // The row being checked in or undone, so its button says so and is not tapped twice at the meeting point (FLOW_REVIEW 8.2)
  const [checkInBusy, setCheckInBusy] = useState<string | null>(null);
  const sendCheckIn = async (body: { action: 'check_in' | 'undo'; code?: string; userId?: string }) => {
    if (!checkInEvent) return;
    setCheckInBusy(body.userId ?? 'code');
    const res = await fetch(`/api/events/${encodeURIComponent(checkInEvent.id)}/participants`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => null);
    setCheckInBusy(null);
    if (!res.ok || !json?.success) return setCheckInNote({ ok: false, text: json?.message || 'ทำรายการไม่สำเร็จ ลองอีกครั้งนะ' });
    setCheckInNote({ ok: true, text: body.action === 'undo' ? `ยกเลิกเช็กอินของ ${json.participant.userName} แล้ว` : `เช็กอิน ${json.participant.userName} แล้ว` });
    setCheckInCode('');
    void loadCheckInList(checkInEvent.id);
  };

  // 5. Reactive synchronization with URL Query Params (?tab=..., ?type=..., ?chatSubId=...)
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    // Old links keep working: the list tabs they named are now filters of the one schedule
    if (tabParam === 'calendar') {
      setHubMainMode('calendar');
      setScheduleView('month');
    } else if (tabParam === 'community' || tabParam === 'fairs') {
      setHubMainMode('calendar');
      setCalendarCategoryFilter(tabParam);
    } else if (tabParam === 'scrapbook') {
      setHubMainMode('calendar');
      setScheduleWhen('saved');
    } else if (tabParam === 'quests_rewards') {
      setHubMainMode('categories');
      setActiveSubTab(tabParam);
    } else if (tabParam === 'quests' || tabParam === 'rewards') {
      setHubMainMode('categories');
      setActiveSubTab('quests_rewards');
    }

    const typeParam = searchParams.get('type');
    if (typeParam === 'public_venue' || typeParam === 'community') {
      setHubMainMode('calendar');
      setCalendarCategoryFilter(typeParam === 'community' ? 'community' : 'fairs');
    }

    // Auto open chat if deep-linked
    const chatSubId = searchParams.get('chatSubId');
    const eventId = searchParams.get('eventId');
    if (chatSubId && eventId) {
      setTimeout(() => {
        const matched = [...activity.joined, ...activity.hosted].find((e) => e.id === eventId);
        if (matched) {
          setChatTargetEvent(matched);
          setIsChatModalOpen(true);
        }
      }, 350);
    }
  }, [searchParams]);

  // The home page's "ของฉัน" links name a section (#my-schedule, #my-saved). Those sections arrive after
  // the member's data, so the browser's own jump misses them: wait for the section, scroll to it and light it up briefly
  useEffect(() => {
    let frame = 0;
    let timer = 0;
    const goToHash = () => {
      const id = window.location.hash.slice(1);
      if (!id.startsWith('my-')) return;
      // Saved items are a tab of the schedule: open it, and the section below appears
      if (id === 'my-saved') {
        setHubMainMode('calendar');
        setScheduleView('list');
        setScheduleWhen('saved');
      }
      const started = Date.now();
      cancelAnimationFrame(frame);
      const look = () => {
        const section = document.getElementById(id);
        if (!section) {
          if (Date.now() - started < 6000) frame = requestAnimationFrame(look);
          return;
        }
        section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        section.classList.add(...SECTION_ARRIVED);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => section.classList.remove(...SECTION_ARRIVED), 1600);
      };
      look();
    };
    goToHash();
    window.addEventListener('hashchange', goToHash);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener('hashchange', goToHash);
    };
  }, []);

  // Close context menu on outside click
  useEffect(() => {
    const handleOutsideClick = () => setActiveMenuId(null);
    if (activeMenuId) {
      window.addEventListener('click', handleOutsideClick);
      return () => window.removeEventListener('click', handleOutsideClick);
    }
  }, [activeMenuId]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };
  const myCampaigns = useCampaigns({ campaigns: [], isLoggedIn, isAuthReady, rewards: myRewards, onLoggedIn: () => handleSetIsLoggedIn(true), onToast: showToast });
  const hasMyCampaigns = myCampaigns.mine.length > 0;

  // Build resolved list of joined events
  const allJoinedEvents: EventItem[] = useMemo(() => {
    const list: EventItem[] = [];
    const addedIds = new Set<string>();

    // 0. From userCreatedEvents (Events created by current user as Host)
    userCreatedEvents.forEach((e) => {
      if (!addedIds.has(e.id)) {
        list.push({
          ...e,
          isHost: true as any,
          badgeText: e.badgeText || 'เปิดรับสมัคร',
        });
        addedIds.add(e.id);
      }
    });

    // 1. Events the member joined (and ones they cancelled, kept as history), from the account
    [...activity.joined, ...activity.cancelled].forEach((e) => {
      if (!addedIds.has(e.id)) {
        list.push(e);
        addedIds.add(e.id);
      }
    });

    // 2. Fair sub-groups and buddy trips, still kept in this browser (plain event joins come from the account)
    Object.values(joinedSubActivities).forEach((sub: any) => {
      if (sub.id !== sub.eventId && !addedIds.has(sub.eventId)) {
        list.push({
          id: sub.eventId,
          title: sub.eventTitle || 'กิจกรรมที่คุณเข้าร่วม',
          category: sub.category || (sub.eventType === 'community' ? 'heal' : 'chill'),
          tag: sub.tag || (sub.eventType === 'community' ? 'ตี้' : 'งานมหกรรม & ชวนเพื่อน'),
          date: sub.eventDate || '28 มี.ค. 2569',
          time: sub.eventTime || '10:00 - 20:00 น.',
          location: sub.eventLocation || 'ศูนย์การประชุมแห่งชาติสิริกิติ์',
          image: sub.eventImage || 'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=600&q=80',
          price: sub.eventPrice || 'เข้าชมฟรี!',
          description: sub.description || `กิจกรรมที่คุณลงทะเบียนเข้าร่วม: ${sub.subTitle || sub.eventTitle}`,
          hostName: sub.creatorName || 'โฮสต์ผู้จัด',
          hostAvatar: sub.creatorAvatar || '',
          eventType: sub.eventType || 'public_venue',
          participantsCount: sub.participantsCount || 4,
          maxParticipants: sub.maxParticipants || 10,
          createdAtTimestamp: 1726000000000,
        });
        addedIds.add(sub.eventId);
      }
    });

    // 3. From active quests / challenges (Gamified Lifestyle Quests)
    // A challenge sits on its own dates; one without an end date has no place on a calendar
    myChallenges.forEach((q) => {
      const questId = `quest-${q.id}`;
      // Challenge dates are Thai ("31 ธ.ค. 2569") or ISO from the admin console ("2026-12-31")
      const questEndTs = parseQuestDate(q.endDate, true) ?? 0;
      if (!addedIds.has(questId) && Number.isFinite(questEndTs) && questEndTs > 0) {
        const questStartTs = parseQuestDate(q.startDate, false) ?? 0;
        const questRangeDate = q.startDate ? `${q.startDate} - ${q.endDate}` : `ถึง ${q.endDate}`;

        list.push({
          id: questId,
          title: q.title || 'ชาเลนจ์กิจกรรม',
          category: q.category || 'chill',
          tag: q.badgeLabel || questWord(q),
          funActivity: questWord(q) === 'กิจกรรม',
          date: questRangeDate,
          time: 'ตลอดวัน (ชาเลนจ์ต่อเนื่อง)',
          location: q.targetGoal || 'เช็คอินตามพิกัดเป้าหมาย',
          image: q.badgeCoverImg || q.image || 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=600&q=80',
          price: q.rewardPoints ? `+${q.rewardPoints} XP` : `เหรียญ ${q.badgeLabel}`,
          description: q.objective || q.targetGoal || 'รายละเอียดชาเลนจ์ประจำเดือน',
          hostName: 'ระบบชาเลนจ์ทางการ',
          hostAvatar: '/brand-logo.svg',
          eventType: 'challenge' as any,
          participantsCount: q.participantsCount || 300,
          maxParticipants: 1000,
          createdAtTimestamp: 1788278059344,
          questStartTs,
          questEndTs,
          deadlineDate: q.endDate,
        } as any);
        addedIds.add(questId);
      }
    });

    return list;
  }, [activity.joined, activity.cancelled, joinedSubActivities, myChallenges, userCreatedEvents]);

  // Events the member runs live under "งานที่จัด"; the lists and the numbers are about what they go to as a guest
  const hostedIdSet = useMemo(() => new Set(userCreatedEvents.map((e) => e.id)), [userCreatedEvents]);
  const guestEvents = useMemo(() => allJoinedEvents.filter((e) => !hostedIdSet.has(e.id)), [allJoinedEvents, hostedIdSet]);
  const emptySchedule = activity.isLoaded && guestEvents.length === 0;
  // Nothing coming up, also for someone who has been out before: that is when a way to something new helps most
  // A challenge under way is not a plan to go out, so it does not hide that way (2026-11-15)
  const needsSuggestions = activity.isLoaded && !guestEvents.some((e) => (e as { eventType?: string }).eventType !== 'challenge' && !e.id.startsWith('quest-') && !isEventEnded(e));
  // A host with nothing to go to as a guest but a ตี้ of their own coming up opens on "งานที่จัด" (once, without ?tab)
  const hasUpcomingHosted = activity.hosted.some((ev) => !isEventEnded(ev));
  const [openedOnHosting, setOpenedOnHosting] = useState(false);
  if (emptySchedule && hasUpcomingHosted && !openedOnHosting && !searchParams.get('tab')) {
    setOpenedOnHosting(true);
    setHubMainMode('hosting');
  }
  // Events the member saved but has not joined: they had no place on this page before
  const [savedEventItems, setSavedEventItems] = useState<EventItem[]>([]);
  const savedEventKey = favorites.join(',');
  useEffect(() => {
    if (!savedEventKey) return;
    let isActive = true;
    fetch(`/api/events?ids=${encodeURIComponent(savedEventKey)}`)
      .then((res) => res.json())
      .then((json: { events?: EventItem[] }) => {
        if (!isActive) return;
        setSavedEventItems((json.events ?? []).filter((e) => !isEventEnded(e)).sort((a, b) => parseEventDateToTimestamp(a.date) - parseEventDateToTimestamp(b.date)));
      })
      .catch(() => undefined);
    return () => {
      isActive = false;
    };
  }, [savedEventKey]);
  const savedNotJoined = savedEventKey ? savedEventItems.filter((e) => !allJoinedEvents.some((joined) => joined.id === e.id)) : [];

  // A buddy trip is an event tied to a place: told from the data, never from words in its title
  const isTripEvent = (e: EventItem) => Boolean(e.spotId || joinedSubActivities[e.id]?.subTitle || e.id.startsWith('spot-'));


  // Attendance Status Resolver: 'upcoming' | 'attended' | 'cancelled' | 'missed'
  const getEventAttendanceStatus = (ev: EventItem): 'upcoming' | 'attended' | 'cancelled' | 'missed' => {
    if (cancelledEventIds.includes(ev.id)) return 'cancelled';
    const ended = isEventEnded(ev);
    if (!ended) return 'upcoming';
    const record = ev as EventItem & { checkedInAt?: string; hasHostCheckIn?: boolean; isHost?: boolean };
    if (record.hasHostCheckIn && !record.isHost) return record.checkedInAt ? 'attended' : 'missed';
    if (missedEventIds.includes(ev.id)) return 'missed';
    return 'attended';
  };

  // The share form tied to an event the member went to ("แชร์โมเมนต์" on a past row, and the phone bar's ＋)
  const momentFromEvent = (ev: EventItem): MomentComposerInitial => ({
    target: { type: ev.eventType === 'public_venue' ? 'fair' : 'community', id: ev.id, title: ev.title, location: ev.location },
    location: ev.location,
    caption: ev.eventType === 'public_venue' ? `ไปมาแล้ว "${ev.title}"\n` : `แชร์ความประทับใจจากตี้ "${ev.title}"\n`,
  });
  // ＋ on My Hub (owner 2026-11-26): the activities that ended, newest first, the ones gone to and the ones run
  const MOMENT_PICKS = 8;
  const endedToShare = () =>
    [
      ...guestEvents.filter((ev) => !isQuestEntry(ev) && getEventAttendanceStatus(ev) === 'attended'),
      ...activity.hosted.filter((ev) => isEventEnded(ev) && !cancelledEventIds.includes(ev.id)),
    ]
      .filter((ev, i, all) => all.findIndex((other) => other.id === ev.id) === i)
      .sort((a, b) => parseEventEndDateToTimestamp(b.date) - parseEventEndDateToTimestamp(a.date))
      .slice(0, MOMENT_PICKS);

  // The box at the top is for events still to run, nearest first; a finished one lives in the past list
  const hostedUpcoming = useMemo(
    () => activity.hosted.filter((e) => !isEventEnded(e)).sort((a, b) => parseEventDateToTimestamp(a.date) - parseEventDateToTimestamp(b.date)),
    [activity.hosted],
  );

  // Saved places are asked for by id (30 at a time), not found in a whole catalog; a member with none asks for nothing
  const [extraSavedSpots, setExtraSavedSpots] = useState<LifestyleSpotItem[]>([]);
  const askedSpotIds = useRef(new Set<string>());
  useEffect(() => {
    const missing = savedSpotIds.filter((id) => !askedSpotIds.current.has(id)).slice(0, 30);
    if (missing.length === 0) return;
    missing.forEach((id) => askedSpotIds.current.add(id));
    fetch(`/api/spots?ids=${encodeURIComponent(missing.join(','))}`)
      .then((res) => res.json())
      .then((json: { spots?: LifestyleSpotItem[] }) => setExtraSavedSpots((prev) => [...prev, ...(json.spots ?? [])]))
      .catch(() => missing.forEach((id) => askedSpotIds.current.delete(id)));
  }, [savedSpotIds, extraSavedSpots]);
  const savedSpotsList: LifestyleSpotItem[] = useMemo(() => {
    const byId = new Map(extraSavedSpots.map((s) => [s.id, s]));
    return savedSpotIds.flatMap((id) => byId.get(id) ?? []);
  }, [savedSpotIds, extraSavedSpots]);

  const removeSaved = async (kind: 'spot' | 'event', id: string, title: string) => {
    if (!(await activityActions.setSaved(kind, id, false))) return showToast('นำออกไม่สำเร็จ ลองอีกครั้งนะ');
    showToast(`นำ "${title}" ออกจากที่บันทึกแล้ว`);
  };

  // Calendar calculations
  const daysInMonth = useMemo(() => {
    return new Date(calYear, calMonth + 1, 0).getDate();
  }, [calYear, calMonth]);

  const startDayOffset = useMemo(() => {
    const day = new Date(calYear, calMonth, 1).getDay();
    return (day + 6) % 7;
  }, [calYear, calMonth]);

  const totalGridCells = useMemo(() => {
    const total = startDayOffset + daysInMonth;
    return total > 35 ? 42 : 35;
  }, [startDayOffset, daysInMonth]);

  const endDayOffset = useMemo(() => {
    return totalGridCells - (startDayOffset + daysInMonth);
  }, [totalGridCells, startDayOffset, daysInMonth]);

  const isQuestEntry = (ev: EventItem) => (ev as any).eventType === 'challenge' || ev.id.startsWith('quest-');
  // The days of one month a challenge runs through, and its last day when that falls in the month
  const questSpanInMonth = (ev: EventItem, monthIdx: number, year: number): { start: number; end: number; deadline: number | null } | null => {
    const { questStartTs = 0, questEndTs = 0 } = ev as EventItem & { questStartTs?: number; questEndTs?: number };
    const monthStart = new Date(year, monthIdx, 1).getTime();
    const lastDay = new Date(year, monthIdx + 1, 0).getDate();
    const monthEnd = new Date(year, monthIdx, lastDay, 23, 59, 59).getTime();
    if (!questEndTs || questEndTs < monthStart || questStartTs > monthEnd) return null;
    const endsHere = questEndTs <= monthEnd;
    return {
      start: questStartTs > monthStart ? new Date(questStartTs).getDate() : 1,
      end: endsHere ? new Date(questEndTs).getDate() : lastDay,
      deadline: endsHere ? new Date(questEndTs).getDate() : null,
    };
  };

  const isEventInCalMonth = (ev: EventItem, monthIdx: number, year: number) => {
    if (isQuestEntry(ev)) return questSpanInMonth(ev, monthIdx, year) !== null;
    // The event's days overlap the month, year included (2026-11-15: matching the month's name and falling back to when
    // the row was created put December งาน under October)
    if (!ev.date || !/[0-9]/.test(ev.date)) return false;
    const start = parseEventDateToTimestamp(ev.date);
    const end = parseEventEndDateToTimestamp(ev.endDate || ev.date);
    if (!start || !end) return false;
    return start <= new Date(year, monthIdx + 1, 0, 23, 59, 59).getTime() && end >= new Date(year, monthIdx, 1).getTime();
  };

  // Cancel Event (Marks as cancelled in history rather than wiping out)
  const handleConfirmCancel = async () => {
    if (!cancelTargetEvent) return;
    const result = await activityActions.leave(cancelTargetEvent.id);
    if (!result.ok) {
      showToast(result.message);
      setIsCancelModalOpen(false);
      return;
    }

    showToast(
      cancelTargetEvent.eventType === 'public_venue'
        ? `ยกเลิกการเข้าร่วม "${cancelTargetEvent.title}" เรียบร้อย (ย้ายไปยังประวัติที่ยกเลิก)`
        : `ยกเลิกการเข้าร่วม "${cancelTargetEvent.title}" สำเร็จ (คืนที่นั่งให้เพื่อนสมาชิกแล้ว)`
    );
    setIsCancelModalOpen(false);
  };

  // Permanent Remove from history
  const handlePermanentRemove = async (eventId: string, title: string) => {
    // A past event still on the list is left first, then taken out of the history
    if (activity.joinedIds.includes(eventId)) {
      const left = await activityActions.leave(eventId);
      if (!left.ok) return showToast(left.message);
    }
    await activityActions.forgetCancelled(eventId);
    showToast(`ลบ "${title}" ออกจากประวัติเรียบร้อยแล้ว`);
  };

  // Mark as Missed (User did not attend)
  const handleMarkMissed = async (eventId: string, title: string) => {
    const result = await activityActions.setMissed(eventId, true);
    showToast(result.ok ? `บันทึกสถานะว่าไม่ได้ไปร่วม "${title}" แล้ว` : result.message!);
  };

  // Mark as Attended (User did attend)
  const handleMarkAttended = async (eventId: string, title: string) => {
    if (missedEventIds.includes(eventId)) {
      const result = await activityActions.setMissed(eventId, false);
      if (!result.ok) return showToast(result.message!);
    }
    setCancelledEventIds((prev) => {
      const updated = prev.filter((id) => id !== eventId);
      if (typeof window !== 'undefined') {
        localStorage.setItem('myhub_cancelled_event_ids', JSON.stringify(updated));
      }
      return updated;
    });
    showToast(`บันทึกสถานะว่าได้เข้าร่วม "${title}" สำเร็จแล้ว`);
  };

  // Helper to persist and update Challenges/Quests
  const updateChallenges = (updater: (prev: ChallengeQuest[]) => ChallengeQuest[]) => {
    setMyChallenges((prev) => {
      const updated = updater(prev);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('cch_my_challenges', JSON.stringify(updated));
        } catch (e) {
          console.error('Error saving challenges to localStorage:', e);
        }
      }
      return updated;
    });
  };



  const handleCopyVoucher = (code: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code);
      showToast(`คัดลอกรหัส "${code}" เรียบร้อยแล้ว!`);
    }
  };

  // Helper to categorize event pillar and styling
  const getEventPillarMeta = (ev: EventItem) => {
    if (ev.eventType === 'public_venue') {
      return {
        pillar: 'fairs' as const,
        label: 'อีเวนต์',
        dotColor: 'bg-[#2B527A]',
        badgeBg: 'bg-[#EEF4FA]',
        badgeText: 'text-[#2B527A]',
        badgeBorder: 'border-[#B8D1E8]',
        cardHover: 'hover:border-[#B8D1E8]',
        titleHover: 'group-hover:text-[#2B527A]',
        btnBg: 'bg-slate-900',
        btnHover: 'hover:bg-slate-800',
        btnText: 'text-white',
        btnBorder: 'border-slate-900',
        passLabel: 'Expo Pass',
      };
    }
    if ((ev as any).eventType === 'challenge' || ev.id.startsWith('quest-')) {
      return {
        pillar: 'quests' as const,
        label: (ev as any).funActivity ? 'กิจกรรม' : 'ชาเลนจ์',
        dotColor: 'bg-[#7C3AED]',
        badgeBg: 'bg-purple-50',
        badgeText: 'text-purple-700',
        badgeBorder: 'border-purple-200',
        cardHover: 'hover:border-purple-300',
        titleHover: 'group-hover:text-purple-700',
        btnBg: 'bg-slate-900',
        btnHover: 'hover:bg-slate-800',
        btnText: 'text-white',
        btnBorder: 'border-slate-900',
        passLabel: 'Quest Pass',
      };
    }
    if (isTripEvent(ev)) {
      return {
        pillar: 'spots' as const,
        label: 'ทริปชวนเพื่อน',
        dotColor: 'bg-[#F26430]',
        badgeBg: 'bg-[#FEF3EE]',
        badgeText: 'text-[#C2410C]',
        badgeBorder: 'border-[#FCD5C5]',
        cardHover: 'hover:border-[#FCD5C5]',
        titleHover: 'group-hover:text-[#C2410C]',
        btnBg: 'bg-slate-900',
        btnHover: 'hover:bg-slate-800',
        btnText: 'text-white',
        btnBorder: 'border-slate-900',
        passLabel: 'Buddy Pass',
      };
    }
    return {
      pillar: 'community' as const,
      label: 'ตี้',
      dotColor: 'bg-[#2D5A3C]',
      badgeBg: 'bg-[#EBF3ED]',
      badgeText: 'text-[#2D5A3C]',
      badgeBorder: 'border-[#A3CEB0]',
      cardHover: 'hover:border-[#A3CEB0]',
      titleHover: 'group-hover:text-[#2D5A3C]',
      btnBg: 'bg-slate-900',
      btnHover: 'hover:bg-slate-800',
      btnText: 'text-white',
      btnBorder: 'border-slate-900',
      passLabel: 'E-Ticket',
    };
  };

  // On the calendar an event the member runs is its own group, whatever kind of event it is
  const calGroupOf = (ev: EventItem) => (hostedIdSet.has(ev.id) ? ('hosting' as const) : getEventPillarMeta(ev).pillar);
  const startTimeOf = (ev: EventItem) => /\d{1,2}[:.]\d{2}/.exec(ev.time ?? '')?.[0].replace('.', ':').padStart(5, '0') ?? '';

  const THAI_DAY_NAMES = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

  const getDayOfWeekName = (year: number, monthIdx: number, day: number) => {
    const d = new Date(year, monthIdx, day);
    return THAI_DAY_NAMES[d.getDay()];
  };

  const isEventOnDay = (ev: EventItem, day: number, monthIdx: number, year: number, filterMode: string = 'all'): boolean => {
    if (!isEventInCalMonth(ev, monthIdx, year)) return false;

    // Quests Span Handling for Option C (Filter-Activated Span)
    if (isQuestEntry(ev)) {
      const span = questSpanInMonth(ev, monthIdx, year);
      if (!span) return false;
      // When user explicitly inspects Quests, highlight all days within the span
      if (filterMode === 'quests') return day >= span.start && day <= span.end;
      // In all other modes (e.g. 'all'), ONLY show on the deadline day to prevent calendar clutter
      return day === span.deadline;
    }

    // The day is inside the event when it falls between the event's first and last date
    // (the old check matched any digit of the date text, so "18 ต.ค. 2569" also showed on the 1st, 2nd, 6th and 8th)
    if (!ev.date || !/[0-9]/.test(ev.date)) return false;
    const dayStart = new Date(year, monthIdx, day, 0, 0, 0).getTime();
    const dayEnd = new Date(year, monthIdx, day, 23, 59, 59).getTime();
    return parseEventDateToTimestamp(ev.date) <= dayEnd && parseEventEndDateToTimestamp(ev.endDate || ev.date) >= dayStart;
  };

  // Active scope events for current calendar view (either selected day, or the current month, or all-time)
  const scopedCalendarEvents = useMemo(() => {
    if (calendarTimeScope === 'all') {
      return guestEvents;
    }
    if (selectedCalDay !== null) {
      return guestEvents.filter((ev) => isEventOnDay(ev, selectedCalDay, calMonth, calYear, 'all'));
    }
    return guestEvents.filter((ev) => isEventInCalMonth(ev, calMonth, calYear));
  }, [guestEvents, calendarTimeScope, selectedCalDay, calMonth, calYear]);

  // Master Category Counts strictly matching the active calendar scope
  const masterCategoryCounts = useMemo(() => {
    let community = 0;
    let fairs = 0;
    let spots = 0;
    let quests = 0;
    let hosting = 0;
    scopedCalendarEvents.forEach((ev) => {
      const group = calGroupOf(ev);
      if (group === 'hosting') hosting++;
      else if (group === 'fairs') fairs++;
      else if (group === 'spots') spots++;
      else if (group === 'quests') quests++;
      else community++;
    });
    return { all: scopedCalendarEvents.length - quests, community, fairs, spots, quests, hosting };
  }, [scopedCalendarEvents, hostedIdSet]);

  // Master Calendar filtered dataset (used for calendar day cells and dots)
  const filteredMasterEvents = useMemo(() => {
    if (calendarCategoryFilter === 'all') return guestEvents;
    return guestEvents.filter((ev) => calGroupOf(ev) === calendarCategoryFilter);
  }, [guestEvents, calendarCategoryFilter, hostedIdSet]);

  // Find ongoing quests for selected day when in 'all' view
  const ongoingQuestsForSelectedDay = useMemo(() => {
    if (selectedCalDay === null || calendarCategoryFilter !== 'all') return [];
    return guestEvents.filter((ev) => {
      if (!isQuestEntry(ev)) return false;
      const span = questSpanInMonth(ev, calMonth, calYear);
      return span !== null && selectedCalDay >= span.start && selectedCalDay <= span.end && selectedCalDay !== span.deadline;
    });
  }, [guestEvents, selectedCalDay, calendarCategoryFilter, calMonth, calYear]);

  // Daily agenda events: exactly equals scopedCalendarEvents filtered by category
  const dailyAgendaEvents = useMemo(() => {
    // "ทั้งหมด" leaves challenges out: "กำลังทำอยู่" already lists them, and their chip still shows them
    if (calendarCategoryFilter === 'all') return scopedCalendarEvents.filter((ev) => calGroupOf(ev) !== 'quests');
    return scopedCalendarEvents.filter((ev) => calGroupOf(ev) === calendarCategoryFilter);
  }, [scopedCalendarEvents, calendarCategoryFilter, hostedIdSet]);

  // Helper to render Master Schedule Calendar (Unified Multi-Category Life Calendar)
  // The schedule: everything with a date that the member goes to as a guest, shown as one list or as a month
  const THAI_DAY_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  // A challenge that has not started is placed on its first day (visits before it do not count); one under way, on its last day
  const questDates = (ev: EventItem) => ev as EventItem & { questStartTs?: number; questEndTs?: number };
  const isQuestNotStarted = (ev: EventItem) => isQuestEntry(ev) && (questDates(ev).questStartTs ?? 0) > openedAt;
  // Dates alone tie on a shared day, so the time decides which comes first (a 07:30 before an 08:00 on the same day)
  const startMinutes = (ev: EventItem) => {
    const start = /(\d{1,2})[:.](\d{2})/.exec(ev.time ?? '');
    return start ? Number(start[1]) * 60 + Number(start[2]) : 0;
  };
  const scheduleTs = (ev: EventItem) =>
    isQuestEntry(ev) ? (isQuestNotStarted(ev) ? questDates(ev).questStartTs ?? 0 : questDates(ev).questEndTs ?? 0) : parseEventDateToTimestamp(ev.date) + startMinutes(ev) * 60_000;
  const isUpcomingItem = (ev: EventItem) => (isQuestEntry(ev) ? scheduleTs(ev) >= openedAt : getEventAttendanceStatus(ev) === 'upcoming');
  // The one thing at the top of the page: the next event the member goes to
  const nextEvent = guestEvents.filter((ev) => !isQuestEntry(ev) && isUpcomingItem(ev)).sort((a, b) => scheduleTs(a) - scheduleTs(b))[0];
  // The list leaves out what is already shown above it: the next event (in "ถัดไปของคุณ"), and a challenge under way
  // (in "กำลังทำอยู่", which says its days left; UX walk 2026-12-02: the last-7-days reminder showed it twice on one
  // screen). A challenge not started yet waits here on its first day. The month view still shows everything
  const isQuestUnderWay = (ev: EventItem) => isQuestEntry(ev) && !isQuestNotStarted(ev);
  const listItems = guestEvents.filter((ev) => !isQuestUnderWay(ev) && ev.id !== nextEvent?.id);
  const upcomingTotal = listItems.filter(isUpcomingItem).length;
  const whenCounts = { upcoming: upcomingTotal, past: listItems.length - upcomingTotal };
  // Opens on the first tab that has something (owner 2026-11-16: it always opened on an empty "กำลังจะมาถึง"):
  // upcoming, then saved, then past. Once per visit, after the account answered; a ?tab= link keeps its own tab
  const pickedScheduleTab = useRef(false);
  const savedTotal = activity.savedEventIds.filter((id) => !activity.joinedIds.includes(id)).length + activity.savedSpotIds.length;
  useEffect(() => {
    if (pickedScheduleTab.current || !activity.isLoaded) return;
    pickedScheduleTab.current = true;
    if (searchParams.get('tab') || whenCounts.upcoming > 0) return;
    if (savedTotal > 0) setScheduleWhen('saved');
    else if (whenCounts.past > 0) setScheduleWhen('past');
  }, [activity.isLoaded, searchParams, whenCounts.upcoming, whenCounts.past, savedTotal]);
  const listPool = listItems.filter((ev) => isUpcomingItem(ev) === (scheduleWhen === 'upcoming'));
  // Counts are the rows in the list: what is shown above ("กำลังทำอยู่", "ถัดไปของคุณ") is not counted again.
  // A type with no rows has no chip (owner 2026-11-03: "ชาเลนจ์ (0)" read as a wrong count beside the month's 2)
  const hasJoinedQuests = guestEvents.some(isQuestEntry);
  const listRows = listPool
    .filter((ev) => calendarCategoryFilter === 'all' || calGroupOf(ev) === calendarCategoryFilter)
    .sort((a, b) => (scheduleWhen === 'upcoming' ? scheduleTs(a) - scheduleTs(b) : scheduleTs(b) - scheduleTs(a)));
  // Two views, list and month (owner 2026-10-30: a week view as well made three, too many). Under the month grid
  // the rows run in date order, like the list
  const scheduleRows = scheduleView === 'month' ? [...dailyAgendaEvents].sort((a, b) => scheduleTs(a) - scheduleTs(b)) : listRows;
  const countIn = (pool: EventItem[], group: string) => pool.filter((ev) => calGroupOf(ev) === group).length;
  const countsOf = (pool: EventItem[]) => ({ all: pool.length, community: countIn(pool, 'community'), fairs: countIn(pool, 'fairs'), spots: countIn(pool, 'spots'), quests: countIn(pool, 'quests') });
  const chipCounts = scheduleView === 'month' ? masterCategoryCounts : countsOf(listPool);
  // ชาเลนจ์ and กิจกรรมสนุกๆ share the purple chip: it says the word they agree on, both when they mix (BE-511)
  const questChipWord =
    groupWord(
      (scheduleView === 'month' ? scopedCalendarEvents : listPool)
        .filter((ev) => calGroupOf(ev) === 'quests')
        .map((ev) => ({ fun: Boolean((ev as { funActivity?: boolean }).funActivity) }))
    ) || 'ชาเลนจ์ · กิจกรรม';
  // The type chips show only when there is a choice: with one type ("ทั้งหมด (2)" next to "ตี้ (2)") they said it twice
  const chipGroups = [chipCounts.community, chipCounts.fairs, chipCounts.spots].filter((n) => n > 0).length + (chipCounts.quests > 0 ? 1 : 0);

  // The host's side of My Hub: what is still to run (who is coming, check-in, team chat) and what has been run
  const renderHostingView = () => {
    const pastHosted = activity.hosted.filter((e) => isEventEnded(e)).sort((a, b) => parseEventDateToTimestamp(b.date) - parseEventDateToTimestamp(a.date));
    const quietButton = 'inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap';
    const row = (ev: EventItem, ended: boolean) => (
      <li key={ev.id} className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center gap-x-4 gap-y-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={optimizedImage(ev.image, 128)} alt="" className={`w-14 h-14 rounded-xl object-cover bg-slate-100 shrink-0`} />
        <div className="min-w-0 flex-1 basis-40">
          <Link href={`/community/${encodeURIComponent(ev.id)}`} className="block text-sm font-bold text-slate-900 truncate hover:underline">{ev.title}</Link>
          <p className="text-xs font-medium text-slate-600 mt-0.5 truncate tabular-nums">{[thaiShortDate(ev.date), ev.time].filter(Boolean).join(' · ')}</p>
          <p className="text-xs font-medium text-slate-500 truncate">{ev.location}</p>
        </div>
        <p className="shrink-0 text-xs font-semibold text-slate-600 tabular-nums">
          <span className="text-sm font-bold text-slate-900">{ev.participantsCount ?? 0}</span>/{ev.maxParticipants ?? 0} คน
        </p>
        <div className="flex items-center gap-2 shrink-0">
          {ev.approvalStatus !== 'approved' ? (
            <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold whitespace-nowrap">
              {ev.approvalStatus === 'rejected' ? 'ไม่ผ่านการตรวจ' : 'รอทีมงานตรวจ'}
            </span>
          ) : ended ? (
            <button type="button" onClick={() => openCheckIn(ev)} className={quietButton}>
              <Users className="w-4 h-4" aria-hidden="true" />
              รายชื่อคนที่มา
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setChatTargetEvent(ev);
                  setIsChatModalOpen(true);
                }}
                className={quietButton}
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                แชตลูกทีม
              </button>
              <button type="button" onClick={() => openCheckIn(ev)} className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap">
                <Users className="w-4 h-4" aria-hidden="true" />
                รายชื่อและเช็กอิน
              </button>
            </>
          )}
        </div>
      </li>
    );
    return (
      <div className="space-y-5">
        <section aria-label="งานที่กำลังจะถึง" className="border-t border-slate-200/70 pt-5 lg:border-t-0 lg:pt-0">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              งานที่กำลังจะถึง <span className="text-slate-500 font-bold tabular-nums">({hostedUpcoming.length})</span>
            </h2>
            <button type="button" onClick={() => setIsCreateEventModalOpen(true)} className="shrink-0 inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#F26430] hover:bg-[#E25520] text-white text-sm font-semibold shadow-sm cursor-pointer transition-colors">
              <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
              ตั้งตี้ใหม่
            </button>
          </div>
          {hostedUpcoming.length > 0 ? (
            <ul className="mt-3 divide-y divide-slate-100">{hostedUpcoming.map((ev) => row(ev, false))}</ul>
          ) : (
            <p className="mt-2 text-sm font-medium text-slate-600">ตอนนี้ยังไม่มีงานที่รอจัด</p>
          )}
        </section>
        {pastHosted.length > 0 && (
          <section aria-label="งานที่จัดไปแล้ว" className="border-t border-slate-200/70 pt-5">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              งานที่จัดไปแล้ว <span className="text-slate-500 font-bold tabular-nums">({pastHosted.length})</span>
            </h2>
            <ul className="mt-3 divide-y divide-slate-100">{pastHosted.map((ev) => row(ev, true))}</ul>
          </section>
        )}
      </div>
    );
  };

  const openMyChallenges = () => {
    setHubMainMode('categories');
    setActiveSubTab('quests_rewards');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // What has no date: the places the member saved, and their challenges and XP. Each card opens its own view
  // My Hub gathers what the member is doing and what they are interested in. "กำลังทำอยู่" comes first:
  // the challenges under way, one row each, with the XP they have. Without one, a short card shows the XP and the way in
  const renderDoingNow = () => {
    // Without a challenge under way there is nothing here: the XP and the way to the challenges are under the page title
    if (doingChallenges.length === 0) return null;
    return (
      <section aria-label="กำลังทำอยู่" className={hasMyCampaigns || isLoggedIn ? 'border-t border-slate-200/70 pt-5 mt-5' : 'border-t border-slate-200/70 pt-5 lg:border-t-0 lg:pt-0'}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">กำลังทำอยู่</h2>
          {/* The way into all of the member's challenges, whenever there is one (was only past two) */}
          {doingChallenges.length > 0 && (
            <button type="button" onClick={openMyChallenges} className="py-2 -my-2 text-xs font-bold text-[#2563EB] hover:text-[#1D4ED8] hover:underline cursor-pointer whitespace-nowrap tabular-nums">
              {doingChallenges.length > 2 ? `ดูทั้งหมด ${doingChallenges.length}` : 'ดูทั้งหมด'}
            </button>
          )}
        </div>
        <ul className="mt-1 divide-y divide-slate-100">
          {doingChallenges.slice(0, 2).map((challenge) => (
            <li key={challenge.questId}>
              <Link href={`/challenges/${encodeURIComponent(challenge.questId)}`} className="py-2.5 flex items-center gap-3 group">
                {(() => {
                  const entry = questCatalog?.find((q) => q.id === challenge.questId);
                  const cover = entry?.badgeCoverImg || entry?.image;
                  return cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={optimizedImage(cover, 128)} alt="" className="w-14 h-14 rounded-xl object-cover bg-[#F5F3FF] shrink-0" />
                  ) : (
                    <span className="w-14 h-14 rounded-xl bg-[#F5F3FF] text-[#7C3AED] flex items-center justify-center shrink-0" aria-hidden="true">
                      <Trophy className="w-6 h-6" />
                    </span>
                  );
                })()}
                <span className="min-w-0 flex-1 space-y-1.5">
                  <span className="block text-[11px] font-bold text-[#6D28D9]">
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#7C3AED] mr-1.5 align-middle" aria-hidden="true" />
                    {questWord(challenge)}
                  </span>
                  <span className="block text-sm font-bold text-slate-900 truncate group-hover:underline">{challenge.title}</span>
                  <span className="flex items-center gap-3">
                    <span className="h-1.5 flex-1 max-w-48 rounded-full bg-[#F5F3FF] overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={challenge.total} aria-valuenow={challenge.current}>
                      <span className="block h-full rounded-full bg-[#7C3AED]" style={{ width: `${Math.round((challenge.current / challenge.total) * 100)}%` }} />
                    </span>
                    <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
                      {challenge.isPlan ? 'stamp แล้ว' : 'ไปแล้ว'} {challenge.current} จาก {challenge.total}
                      {challenge.daysRemaining !== undefined && challenge.daysRemaining <= 90 ? ` · เหลือ ${challenge.daysRemaining} วัน` : ''}
                    </span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  };

  /**
   * Nothing coming up: one way to what is on, the สัปดาห์นี้ page. My Hub used to list four open ตี้ of its own, the
   * same ones that page shows by day; since BE-449 My Hub is only what the member is doing (owner 2026-11-21).
   */
  const renderWeekLink = () =>
    needsSuggestions && (
      <Link href="/this-week" className="group mt-4 flex items-center gap-3 rounded-2xl border border-slate-200 p-4 hover:border-slate-300 hover:bg-slate-50/70 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB]">
        <span className="w-10 h-10 shrink-0 rounded-xl bg-[#FFF4EE] text-[#C2410C] flex items-center justify-center" aria-hidden="true">
          <CalendarDays className="w-5 h-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm sm:text-base font-bold text-slate-900 group-hover:underline">สัปดาห์นี้มีอะไรบ้าง</span>
          <span className="block mt-0.5 text-xs sm:text-sm font-medium text-slate-600">ตี้และอีเวนต์ 7 วันข้างหน้า เรียงตามวัน และดูว่าเพื่อนจะไปไหน</span>
        </span>
        <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" aria-hidden="true" />
      </Link>
    );

  const renderFirstSteps = (underTabs = false) => {
    // A member with plans already has something here (UX walk 2026-12-02: four big cards took the page under them):
    // one quiet line to find more
    if (hasFriendPlans) {
      return (
        <p className={`${underTabs ? '' : scheduleDivider} text-sm text-slate-600`}>
          อยากไปที่อื่นอีก?{' '}
          <Link href="/this-week" className="font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline">ดูกิจกรรมสัปดาห์นี้</Link>
        </p>
      );
    }
    const steps = [
      { href: '/community', Icon: Users, tint: 'bg-[#EBF3ED] text-[#2D5A3C]', title: 'ไปตี้กับเพื่อนใหม่', text: 'วิ่ง บอร์ดเกม เวิร์กช็อป หรือจิบกาแฟ กลุ่มเล็กๆ ไม่กดดัน', cta: 'หาตี้' },
      { href: '/events', Icon: Calendar, tint: 'bg-[#EEF4FA] text-[#2B527A]', title: 'ปักหมุดอีเวนต์', text: 'งานหนังสือ งานกาแฟ นิทรรศการที่กำลังจะมา', cta: 'ดูอีเวนต์' },
      { href: '/challenges', Icon: Trophy, tint: 'bg-[#F5F3FF] text-[#7C3AED]', title: 'เริ่มชาเลนจ์แรก', text: 'ไปให้ครบตามเป้า แล้วรับ XP กับของรางวัล', cta: 'ดูชาเลนจ์' },
    ];
    return (
      <section aria-label="เริ่มที่ไหนดี" className={underTabs ? undefined : scheduleDivider}>
        <h2 className="text-base sm:text-lg font-bold text-slate-900">เริ่มที่ไหนดี</h2>
        <p className="mt-1 text-sm font-medium text-slate-600">มายฮับของคุณยังว่างอยู่ เลือกสักอย่างที่อยากลอง แล้วนัดจะมารออยู่ตรงนี้</p>

        {renderWeekLink()}

        {needsSuggestions && <h3 className="mt-3 text-xs font-bold text-slate-500">หรือเลือกดูเอง</h3>}
        <div className={`grid grid-cols-1 sm:grid-cols-3 gap-3 ${needsSuggestions ? 'mt-2' : 'mt-4'}`}>
          {steps.map(({ href, Icon, tint, title, text, cta }) => (
            <Link key={href} href={href} className="group flex flex-col rounded-2xl border border-slate-200 p-4 hover:border-slate-300 hover:bg-slate-50/70 transition-colors">
              <span className={`w-10 h-10 rounded-xl flex items-center justify-center ${tint}`}>
                <Icon className="w-5 h-5" aria-hidden="true" />
              </span>
              <span className="mt-3 block text-sm sm:text-base font-bold text-slate-900">{title}</span>
              <span className="mt-1 block text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">{text}</span>
              <span className="mt-auto pt-3 inline-flex items-center gap-1 text-sm font-bold text-[#2563EB] group-hover:underline">
                {cta}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>
    );
  };

  // Sections are open, split by a thin line like the member home (owner 2026-10-30: no white boxes); on a wide
  // screen the first thing in the right column has no line over it
  const scheduleDivider = `border-t border-slate-200/70 pt-5${doingChallenges.length === 0 && !nextEvent && !hasMyCampaigns ? ' lg:border-t-0 lg:pt-0' : ''}`;
  // What the member has their eye on, in one list: saved ตี้ and อีเวนต์ they have not joined, then saved places
  const renderSaved = () => {
    const rows = [
      ...savedNotJoined.map((ev) => {
        const isFair = ev.eventType === 'public_venue';
        return {
          key: `event-${ev.id}`,
          group: isFair ? ('fairs' as const) : ('community' as const),
          label: isFair ? 'อีเวนต์' : 'ตี้',
          dot: isFair ? 'bg-[#2B527A]' : 'bg-[#2D5A3C]',
          ink: isFair ? 'text-[#1F3D5C]' : 'text-[#2D5A3C]',
          href: `${isFair ? '/events' : '/community'}/${encodeURIComponent(ev.id)}`,
          image: ev.image,
          title: ev.title,
          detail: isEventEnded(ev) ? 'จบแล้ว' : [thaiShortDate(ev.date), ev.time].filter(Boolean).join(' · '),
          // ชวนไป right from the list (owner 2026-11-12); nothing to invite to once it has ended
          invite: isEventEnded(ev) ? undefined : ({ type: isFair ? 'fair' : 'community', id: ev.id } as InviteTarget),
          remove: () => removeSaved('event', ev.id, ev.title),
        };
      }),
      ...savedSpotsList.map((spot) => ({
        key: `spot-${spot.id}`,
        group: 'spots' as const,
        label: 'ที่เที่ยว',
        dot: 'bg-[#4A7C59]',
        ink: 'text-[#2D5A3C]',
        href: `/spots/${encodeURIComponent(spot.id)}`,
        image: resolveSpotImage(spot),
        title: spot.title,
        detail: [spot.district, spot.province].filter(Boolean).join(', '),
        invite: { type: 'spot', id: spot.id } as InviteTarget,
        remove: () => removeSaved('spot', spot.id, spot.title),
      })),
    ];
    const chips = (['community', 'fairs', 'spots'] as const)
      .map((group) => ({ group, count: rows.filter((row) => row.group === group).length, first: rows.find((row) => row.group === group) }))
      .filter((chip) => chip.count > 0);
    // A filter whose last item was just removed falls back to everything
    const filter = chips.some((chip) => chip.group === savedFilter) ? savedFilter : 'all';
    const shown = filter === 'all' ? rows : rows.filter((row) => row.group === filter);
    const chipClass = (active: boolean) =>
      `px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${active ? 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] shadow-2xs' : 'bg-slate-100/90 text-slate-600 hover:bg-slate-200'}`;

    return (
      <section id="my-saved" aria-label="ที่บันทึกไว้" className="scroll-mt-24">
        {rows.length === 0 ? (
          <p className="py-6 text-sm font-medium text-slate-600 leading-relaxed">
            ยังไม่ได้บันทึกอะไรไว้เลย เจออันไหนถูกใจก็กดบันทึกไว้ดูทีหลังได้นะ ลองดู{' '}
            <Link href="/community" className="font-bold text-[#2563EB] hover:underline">ตี้</Link>,{' '}
            <Link href="/events" className="font-bold text-[#2563EB] hover:underline">อีเวนต์</Link> หรือ{' '}
            <Link href="/spots" className="font-bold text-[#2563EB] hover:underline">ที่เที่ยว</Link>
          </p>
        ) : (
          <>
            {chips.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 mb-1">
                <button type="button" aria-pressed={filter === 'all'} onClick={() => setSavedFilter('all')} className={chipClass(filter === 'all')}>ทั้งหมด ({rows.length})</button>
                {chips.map(({ group, count, first }) => (
                  <button key={group} type="button" aria-pressed={filter === group} onClick={() => setSavedFilter(group)} className={chipClass(filter === group)}>
                    <span className={`w-2 h-2 rounded-full ${first?.dot}`} aria-hidden="true" />
                    {first?.label} ({count})
                  </button>
                ))}
              </div>
            )}
            <ul className="divide-y divide-slate-100">
              {shown.map((row) => (
                <li key={row.key} className="py-3 flex items-center gap-3">
                  <Link href={row.href} className="flex flex-1 min-w-0 items-center gap-3 group">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={optimizedImage(row.image, 128) || undefined} alt="" loading="lazy" className="w-14 h-14 rounded-xl object-cover bg-slate-100 shrink-0" />
                    <span className="min-w-0">
                      <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${row.ink}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${row.dot}`} aria-hidden="true" />
                        {row.label}
                      </span>
                      <span className="block text-sm font-bold text-slate-900 leading-snug line-clamp-2 break-words group-hover:underline">{row.title}</span>
                      <span className="block text-xs font-medium text-slate-500 truncate tabular-nums">{row.detail}</span>
                    </span>
                  </Link>
                  {row.invite && (
                    <InvitePill
                      target={row.invite}
                      place={row.title}
                      isLoggedIn
                      onRequireLogin={() => undefined}
                      onMessage={showToast}
                      iconOnly
                      // A soft pill like the feed's, so the wide icon reads as a button next to the bookmark (placement pass 2026-11-12)
                      className="shrink-0 h-9 px-2.5 rounded-full inline-flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                    />
                  )}
                  <button
                    type="button"
                    onClick={row.remove}
                    aria-label={`เอา ${row.title} ออกจากที่บันทึก`}
                    title="เอาออกจากที่บันทึก"
                    className="shrink-0 w-11 h-11 rounded-full inline-flex items-center justify-center text-[#2563EB] hover:bg-slate-100 cursor-pointer"
                  >
                    <Bookmark className="w-5 h-5 fill-current" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    );
  };

  const renderMasterCalendarView = () => {
    // Before the account has answered, an empty schedule means nothing yet, not a new member
    if (!activity.isLoaded || !challengesReady) return <ScheduleLoading />;
    const savedCount = savedNotJoined.length + savedSpotsList.length;
    // Nothing anywhere yet: the first steps alone, no tabs full of zeros. A link to the saved tab still opens it
    // Goes by the account's saved ids: this page's own copies and the details of what was saved arrive a moment later
    if (guestEvents.length === 0 && activity.savedSpotIds.length === 0 && activity.savedEventIds.length === 0 && scheduleWhen !== 'saved') return renderFirstSteps();
    const activeRing = 'ring-2 ring-slate-900 bg-slate-50/80';
    const showingSaved = scheduleWhen === 'saved';

    // One line of tabs, like the profile. The list and the month show the same events through the same filters; the month has no
    // upcoming or past, so no tab is lit there and a tab returns to the list
    const tabs = (
      <div className="flex items-end justify-between gap-x-3 border-b border-slate-200">
        <h2 className="sr-only">กำหนดการและที่บันทึกไว้</h2>
        <div className="flex items-center gap-4 sm:gap-5 min-w-0" role="group" aria-label="แสดง">
          {([
            { id: 'upcoming', label: 'กำลังจะมาถึง', count: whenCounts.upcoming },
            { id: 'saved', label: 'ที่บันทึก', count: savedCount },
            { id: 'past', label: 'ที่ผ่านมา', count: whenCounts.past },
          ] as const).map((tab) => {
            const active = scheduleView === 'list' && scheduleWhen === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setScheduleWhen(tab.id);
                  setScheduleView('list');
                  setSelectedCalDay(null);
                }}
                className={`-mb-px py-2 border-b-2 text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${active ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900'}`}
              >
                {tab.label} <span className="tabular-nums">{tab.count}</span>
              </button>
            );
          })}
        </div>
        {!showingSaved && guestEvents.length > 0 && (
          <div className="shrink-0 mb-1.5 inline-flex items-center p-1 bg-slate-100 rounded-full" role="group" aria-label="วิธีมอง">
            {([
              { id: 'list', label: 'รายการ', Icon: Layers },
              { id: 'month', label: 'เดือน', Icon: CalendarDays },
            ] as const).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={scheduleView === id}
                aria-label={label}
                onClick={() => {
                  setScheduleView(id);
                  setSelectedCalDay(null);
                }}
                className={`flex items-center gap-1.5 h-8 px-2.5 sm:px-3.5 rounded-full text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${scheduleView === id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
              >
                <Icon className={`w-4 h-4 ${scheduleView === id ? 'text-slate-900' : 'text-slate-400'}`} aria-hidden="true" />
                <span className="max-sm:sr-only">{label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );

    if (showingSaved) return <div className={`${scheduleDivider} space-y-4`}>{tabs}{renderSaved()}</div>;
    if (guestEvents.length === 0) return <div className={`${scheduleDivider} space-y-4`}>{tabs}{renderFirstSteps(true)}</div>;

    return (
      <div className={`${scheduleDivider} space-y-4`}>
        <div className="space-y-4">
          {tabs}

          {/* Header Controls: Month Navigator & Category Filter Chips */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Month & Year Navigator */}
            <div className={`items-center gap-2 flex-wrap ${scheduleView === 'month' ? 'flex' : 'hidden'}`}>
              <div className="flex items-center gap-1 bg-slate-100/90 p-1 rounded-2xl border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 0) {
                      setCalMonth(11);
                      setCalYear((p) => p - 1);
                    } else {
                      setCalMonth((p) => p - 1);
                    }
                    setSelectedCalDay(null);
                    setCalendarTimeScope('month');
                  }}
                  className="w-10 h-10 flex items-center justify-center rounded-xl hover:bg-white text-slate-700 transition-colors cursor-pointer"
                  aria-label="เดือนก่อนหน้า"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <div className="px-3 py-1 text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-slate-600" />
                  <span>
                    {THAI_MONTH_NAMES[calMonth]} {calYear + 543}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 11) {
                      setCalMonth(0);
                      setCalYear((p) => p + 1);
                    } else {
                      setCalMonth((p) => p + 1);
                    }
                    setSelectedCalDay(null);
                    setCalendarTimeScope('month');
                  }}
                  className="w-10 h-10 flex items-center justify-center rounded-xl hover:bg-white text-slate-700 transition-colors cursor-pointer"
                  aria-label="เดือนถัดไป"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Today Reset Button */}
              <button
                type="button"
                onClick={() => {
                  const today = new Date();
                  setCalYear(today.getFullYear());
                  setCalMonth(today.getMonth());
                  setSelectedCalDay(today.getDate());
                  setCalendarTimeScope('month');
                }}
                className="min-h-10 text-xs font-bold text-slate-600 hover:text-slate-900 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200/70 transition-all cursor-pointer"
              >
                วันนี้
              </button>


              {selectedCalDay !== null && (
                <button
                  type="button"
                  onClick={() => setSelectedCalDay(null)}
                  className="min-h-10 text-xs font-bold text-slate-500 hover:text-slate-900 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 transition-all cursor-pointer inline-flex items-center gap-1.5"
                >
                  <span>แสดงทุกวันในเดือนนี้</span>
                </button>
              )}
            </div>

            {/* Category Filter Chips (Pill Toggles); only when there are two types or more to pick between */}
            <div className={`items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 ${chipGroups < 2 && calendarCategoryFilter === 'all' ? 'hidden' : 'flex'}`}>
              <button
                type="button"
                onClick={() => setCalendarCategoryFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                  calendarCategoryFilter === 'all'
                    ? 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] shadow-2xs'
                    : 'bg-slate-100/90 text-slate-600 hover:bg-slate-200'
                }`}
              >
                ทั้งหมด ({chipCounts.all})
              </button>

              {/* A group with nothing in it is left out, unless it is the one picked */}
              {(chipCounts.community > 0 || calendarCategoryFilter === 'community') && (
                <button
                  type="button"
                  onClick={() => setCalendarCategoryFilter('community')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                    calendarCategoryFilter === 'community'
                      ? 'bg-[#EBF3ED] text-[#2D5A3C] border border-[#A3CEB0] shadow-2xs'
                      : 'bg-slate-100/90 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-[#2D5A3C]" />
                  <span>ตี้ ({chipCounts.community})</span>
                </button>
                )}

              {(chipCounts.fairs > 0 || calendarCategoryFilter === 'fairs') && (
                <button
                  type="button"
                  onClick={() => setCalendarCategoryFilter('fairs')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                    calendarCategoryFilter === 'fairs'
                      ? 'bg-[#EEF4FA] text-[#2B527A] border border-[#B8D1E8] shadow-2xs'
                      : 'bg-slate-100/90 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-[#2B527A]" />
                  <span>อีเวนต์ ({chipCounts.fairs})</span>
                </button>
                )}

              {(chipCounts.spots > 0 || calendarCategoryFilter === 'spots') && (
                <button
                  type="button"
                  onClick={() => setCalendarCategoryFilter('spots')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                    calendarCategoryFilter === 'spots'
                      ? 'bg-[#FEF3EE] text-[#C2410C] border border-[#FCD5C5] shadow-2xs'
                      : 'bg-slate-100/90 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-[#F26430]" />
                  <span>ทริปชวนเพื่อน ({chipCounts.spots})</span>
                </button>
                )}

              {(chipCounts.quests > 0 || calendarCategoryFilter === 'quests') && (
                <button
                  type="button"
                  onClick={() => setCalendarCategoryFilter('quests')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                    calendarCategoryFilter === 'quests'
                      ? 'bg-purple-50 text-purple-700 border border-purple-200 shadow-2xs'
                      : 'bg-slate-100/90 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-[#7C3AED]" />
                  <span>{questChipWord} ({chipCounts.quests})</span>
                </button>
                )}
            </div>
          </div>

          {/* Quest Span Mode Informational Banner */}
          {scheduleView === 'month' && calendarCategoryFilter === 'quests' && (
            <div className="bg-[#F5F3FF] border border-purple-200/90 rounded-2xl p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-purple-950 animate-fade-in shadow-2xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0 border border-purple-200">
                  <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <span className="font-bold block">
                    ช่วงเวลาของชาเลนจ์ที่คุณทำอยู่
                  </span>
                  <span className="text-[11.5px] text-purple-800/80 block truncate">
                    แถบสีม่วงคือวันที่ชาเลนจ์ยังเปิดอยู่ จุดสีม่วงเข้มคือวันสุดท้าย
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCalendarCategoryFilter('all')}
                className="text-xs font-bold text-slate-700 hover:text-slate-950 bg-white hover:bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 shadow-2xs shrink-0 cursor-pointer transition-all self-start sm:self-auto inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>มุมมองรวมทั้งหมด</span>
              </button>
            </div>
          )}

          {/* Weekday Header */}
          <div className={`border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs ${scheduleView === 'month' ? '' : 'hidden'}`}>
            <div className="grid grid-cols-7 bg-slate-50 text-center text-[11px] sm:text-xs font-bold text-slate-600 border-b border-slate-200/90 py-2.5">
              <span>จันทร์</span>
              <span>อังคาร</span>
              <span>พุธ</span>
              <span>พฤหัสฯ</span>
              <span>ศุกร์</span>
              <span className="text-slate-800 font-bold">เสาร์</span>
              <span className="text-slate-800 font-bold">อาทิตย์</span>
            </div>

            {/* Day Cells Grid */}
            <div className="grid grid-cols-7 bg-slate-100 gap-px">
              {[...Array(startDayOffset)].map((_, i) => (
                <div key={`empty-start-${i}`} className="bg-slate-50/60 min-h-[64px] sm:min-h-[70px] p-1 opacity-40" />
              ))}

              {[...Array(daysInMonth)].map((_, idx) => {
                const day = idx + 1;
                const todayDate = new Date();
                const isToday = calMonth === todayDate.getMonth() && calYear === todayDate.getFullYear() && day === todayDate.getDate();
                const isSelected = selectedCalDay === day;
                const eventsOnDay = filteredMasterEvents.filter((ev) => isEventOnDay(ev, day, calMonth, calYear, calendarCategoryFilter));

                const hasCommunity = eventsOnDay.some((ev) => calGroupOf(ev) === 'community');
                const hasFairs = eventsOnDay.some((ev) => calGroupOf(ev) === 'fairs');
                const hasSpots = eventsOnDay.some((ev) => calGroupOf(ev) === 'spots');
                const hasQuests = eventsOnDay.some((ev) => calGroupOf(ev) === 'quests');
                const isQuestMode = calendarCategoryFilter === 'quests';
                const isQuestDeadlineDay = eventsOnDay.some((ev) => questSpanInMonth(ev, calMonth, calYear)?.deadline === day);
                const isQuestSpan = isQuestMode && hasQuests;
                // Earliest first; a challenge has no hour, so it comes last
                const dayEvents = [...eventsOnDay].sort((a, b) => (startTimeOf(a) || '99').localeCompare(startTimeOf(b) || '99'));

                return (
                  <div
                    key={`day-${day}`}
                    // A day is picked by keyboard too, and read out with what is on it (FLOW_REVIEW 8.3)
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    aria-label={`วันที่ ${day} ${THAI_MONTH_NAMES[calMonth]}${isToday ? ' (วันนี้)' : ''} ${eventsOnDay.length ? `มี ${eventsOnDay.length} รายการ` : 'ไม่มีรายการ'}`}
                    onClick={() => setSelectedCalDay(isSelected ? null : day)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' && e.key !== ' ') return;
                      e.preventDefault();
                      setSelectedCalDay(isSelected ? null : day);
                    }}
                    className={`min-h-[64px] sm:min-h-[70px] p-1.5 sm:p-2 flex flex-col transition-all cursor-pointer hover:bg-slate-50/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB] ${
                      isSelected
                        ? activeRing
                        : isToday
                        ? 'ring-2 ring-emerald-500/50 bg-emerald-50/20'
                        : isQuestSpan
                        ? isQuestDeadlineDay
                          ? 'bg-purple-100/60 border-b-2 border-purple-500'
                          : 'bg-purple-50/40 border-b-2 border-purple-200'
                        : 'bg-white'
                    }`}
                  >
                    {/* Day Number and Multi-category Dots */}
                    <div className="flex items-center justify-between">
                      <span className={`text-[11px] sm:text-xs font-bold px-1.5 py-0.5 rounded-full ${
                        // No black date boxes (owner 2026-10-14): the picked day is blue, today a blue ring, a deadline purple
                        isSelected
                          ? 'bg-[#2563EB] text-white shadow-2xs'
                          : isToday
                          ? 'text-[#1D4ED8] ring-1 ring-[#2563EB]'
                          : isQuestDeadlineDay && isQuestMode
                          ? 'bg-[#7C3AED] text-white shadow-2xs'
                          : eventsOnDay.length > 0
                          ? 'text-slate-900 font-bold'
                          : 'text-slate-500'
                      }`}>
                        {day}
                      </span>

                      {/* Multi-category Dots */}
                      <div className="flex items-center gap-1">
                        {hasCommunity && <span className="w-1.5 h-1.5 rounded-full bg-[#2D5A3C]" title="ตี้" />}
                        {hasFairs && <span className="w-1.5 h-1.5 rounded-full bg-[#2B527A]" title="อีเวนต์" />}
                        {hasSpots && <span className="w-1.5 h-1.5 rounded-full bg-[#F26430]" title="ทริปชวนเพื่อน" />}
                        {hasQuests && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isQuestDeadlineDay
                                ? 'bg-[#7C3AED] ring-1 ring-purple-600'
                                : isQuestMode
                                ? 'bg-purple-400'
                                : 'bg-[#7C3AED]'
                            }`}
                            title={isQuestDeadlineDay ? 'กำหนดส่งชาเลนจ์วันสุดท้าย' : 'ช่วงทำชาเลนจ์'}
                          />
                        )}
                        {/* On a phone there is no room for names, so a busy day says how many */}
                        {eventsOnDay.length > 1 && <span className="sm:hidden text-[11px] font-bold text-slate-700 tabular-nums leading-none">{eventsOnDay.length}</span>}
                      </div>
                    </div>

                    {/* Up to four events show in full, in time order, and the week grows to fit them; a fuller day shows three and how many more */}
                    <div className="space-y-0.5 mt-1 hidden sm:block">
                      {(dayEvents.length > 4 ? dayEvents.slice(0, 3) : dayEvents).map((ev) => {
                        const meta = getEventPillarMeta(ev);
                        const isQuest = meta.pillar === 'quests';
                        const isHosting = calGroupOf(ev) === 'hosting';
                        const isDeadline = questSpanInMonth(ev, calMonth, calYear)?.deadline === day;
                        return (
                          <div
                            key={ev.id}
                            className={`flex items-center gap-1 text-[11px] font-semibold leading-[18px] px-1.5 rounded-md border ${
                              isHosting
                                ? 'bg-amber-50 text-amber-900 border-amber-200'
                                : isQuest && isDeadline
                                ? 'bg-purple-100 text-purple-900 border-purple-300 font-bold'
                                : isQuest
                                ? 'bg-purple-50 text-purple-700 border-purple-200'
                                : `${meta.badgeBg} ${meta.badgeText} ${meta.badgeBorder}`
                            }`}
                            title={[startTimeOf(ev), ev.title].filter(Boolean).join(' ')}
                          >
                            {isHosting && <Crown className="w-3 h-3 shrink-0 text-amber-500" aria-hidden="true" />}
                            {!isQuest && startTimeOf(ev) && <span className="shrink-0 font-bold tabular-nums">{startTimeOf(ev)}</span>}
                            <span className="min-w-0 truncate">{isQuest && isDeadline ? `วันสุดท้าย: ${ev.title}` : ev.title}</span>
                          </div>
                        );
                      })}
                      {dayEvents.length > 4 && (
                        <span className="block px-1.5 text-[11px] font-bold text-slate-600 leading-[18px]">
                          อีก {dayEvents.length - 3} รายการ
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {[...Array(endDayOffset)].map((_, i) => (
                <div key={`empty-end-${i}`} className="bg-slate-50/60 min-h-[64px] sm:min-h-[70px] p-1 opacity-40" />
              ))}
            </div>
          </div>
        </div>

        {/* Interactive Daily Agenda Sheet (Full Canvas Width matching Category view) */}
        <div className="space-y-3">
          <div className={`items-center justify-between gap-3 flex-wrap ${scheduleView === 'month' ? 'flex' : 'hidden'}`}>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-[#2D5A3C]" />
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  {calendarTimeScope === 'all'
                    ? 'กำหนดการทั้งหมดตลอดทั้งปี'
                    : selectedCalDay !== null
                    ? `กำหนดการวัน${getDayOfWeekName(calYear, calMonth, selectedCalDay)}ที่ ${selectedCalDay} ${THAI_MONTH_NAMES[calMonth]} ${calYear + 543}`
                    : `กำหนดการทั้งหมดในเดือน${THAI_MONTH_NAMES[calMonth]} ${calYear + 543}`}
                </h3>
                <span className="shrink-0 whitespace-nowrap text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                  {dailyAgendaEvents.length} กิจกรรม
                </span>
              </div>

              {selectedCalDay !== null && (
                <button
                  type="button"
                  onClick={() => setSelectedCalDay(null)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-900 px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 transition-all cursor-pointer"
                >
                  แสดงทุกวันในเดือนนี้
                </button>
              )}
            </div>

            {/* Ongoing Quests Notification Banner in 'all' view when day selected */}
            {scheduleView === 'month' && calendarCategoryFilter === 'all' && ongoingQuestsForSelectedDay.length > 0 && (
              <div className="p-3.5 bg-[#F5F3FF] rounded-2xl border border-purple-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs animate-fade-in shadow-2xs">
                <div className="flex items-center gap-2.5 text-purple-900 font-bold min-w-0">
                  <div className="w-7 h-7 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0 border border-purple-200">
                    <Zap className="w-3.5 h-3.5 text-purple-600 fill-purple-600" />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <span className="block truncate">
                      วันนี้อยู่ในช่วงชาเลนจ์ {ongoingQuestsForSelectedDay.length} ชาเลนจ์ ({ongoingQuestsForSelectedDay.map((q) => q.title).join(', ')})
                    </span>
                    <span className="text-[11px] text-purple-700 font-medium block">
                      ยังไม่ถึงกำหนดส่งวันสุดท้าย สามารถทำชาเลนจ์และส่งหลักฐานล่วงหน้าได้
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCalendarCategoryFilter('quests')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold shrink-0 cursor-pointer transition-all active:scale-95"
                >
                  <span>เปิดดูตารางชาเลนจ์</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {scheduleRows.length === 0 ? (
              <>
              <div className="bg-slate-50/80 rounded-2xl p-6 sm:p-8 border border-dashed border-slate-200 text-center space-y-3 max-w-lg mx-auto">
                <div className="w-10 h-10 rounded-xl bg-white text-slate-500 flex items-center justify-center mx-auto border border-slate-200 shadow-2xs">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs sm:text-sm font-bold text-slate-800">
                    {scheduleView === 'list'
                      ? scheduleWhen === 'past' ? 'ยังไม่มีรายการที่ผ่านมา' : calendarCategoryFilter === 'quests' && hasJoinedQuests ? 'ชาเลนจ์ที่ทำอยู่แสดงอยู่ใน "กำลังทำอยู่" ด้านบน' : nextEvent && calendarCategoryFilter === 'all' ? 'ยังไม่มีนัดอื่นหลังจากนี้' : 'ยังไม่มีนัดที่กำลังจะมาถึง'
                      : selectedCalDay !== null ? 'ไม่มีกำหนดการในวันที่เลือก' : 'ยังไม่มีกำหนดการในเดือนนี้'}
                  </p>
                  <p className="text-[11px] sm:text-xs text-slate-500">
                    {scheduleView === 'list' && scheduleWhen === 'past'
                      ? 'งานที่ไปร่วมแล้วจะมาอยู่ตรงนี้ พร้อมปุ่มแชร์โมเมนต์และรีวิว'
                      : calendarCategoryFilter === 'quests' && hasJoinedQuests
                      ? 'แต่ละชาเลนจ์จะมาอยู่ในกำหนดการในวันเริ่ม และช่วง 7 วันสุดท้ายก่อนปิด'
                      : 'ลองหาตี้ที่ชอบ หรืออีเวนต์ที่อยากไป แล้วนัดจะมาอยู่ตรงนี้'}
                  </p>
                </div>
                <div className={`flex items-center justify-center gap-2 pt-1 ${calendarCategoryFilter === 'quests' ? 'hidden' : ''}`}>
                  <Link
                    href="/community"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 transition-all"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>หาตี้</span>
                  </Link>
                  <Link
                    href="/events"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 transition-all"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>ดูอีเวนต์</span>
                  </Link>
                </div>
              </div>
              {scheduleView === 'list' && scheduleWhen === 'upcoming' && calendarCategoryFilter !== 'quests' && renderWeekLink()}
              </>
            ) : (
              <div>
                {scheduleRows.map((ev, idx) => {
                  const meta = getEventPillarMeta(ev);
                  const ticketId = ev.id;
                  const fallbackImg = 'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=600&q=80';
                  const status = getEventAttendanceStatus(ev);
                  const isCancelled = status === 'cancelled';
                  const isMissed = status === 'missed';
                  const isAttended = status === 'attended';
                  // Where a member host checks people in, their check-in decides; the member cannot change it
                  const canSelfReport = !(ev as { hasHostCheckIn?: boolean }).hasHostCheckIn;
                  const isReviewed = reviewedEventIds.includes(ev.id);
                  const isHost = Boolean(ev.isHost || userCreatedEvents.some((u) => u.id === ev.id));
                  const isMenuOpen = activeMenuId === `cal-${ev.id}`;
                  const rowBtn = 'h-8 px-3 rounded-full bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap';
                  const isQuest = meta.pillar === 'quests';
                  // Without a button the row keeps only ⋯, which stays on the same line on a phone
                  const hasRowAction = !(isQuest || isCancelled || isMissed) && (isAttended || isHost || ev.eventType !== 'public_venue');
                  // Only a worded button (แชร์โมเมนต์, จัดการตี้) takes a line of its own on a phone; the ticket is an icon in the row
                  const actionWraps = hasRowAction && (isAttended || isHost);
                  const ts = scheduleTs(ev);
                  const when = Number.isFinite(ts) && ts > 0 ? new Date(ts) : null;
                  const monthOf = (item?: EventItem) => {
                    const t = item ? scheduleTs(item) : 0;
                    return Number.isFinite(t) && t > 0 ? `${THAI_MONTH_NAMES[new Date(t).getMonth()]} ${new Date(t).getFullYear() + 543}` : '';
                  };
                  // In the list each month is named once, above its first row
                  const monthLabel = scheduleView === 'list' && monthOf(scheduleRows[idx - 1]) !== monthOf(ev) ? monthOf(ev) : '';
                  const detailHref = isQuest
                    ? `/challenges/${encodeURIComponent(ev.id.replace('quest-', ''))}`
                    : ev.eventType === 'public_venue' || meta.pillar === 'fairs'
                    ? `/events/${encodeURIComponent(ev.id)}`
                    : `/community/${encodeURIComponent(ev.id)}`;
                  const isDeadlineToday = isQuest && scheduleView === 'month' && selectedCalDay !== null && questSpanInMonth(ev, calMonth, calYear)?.deadline === selectedCalDay;

                  return (
                    <div key={ev.id}>
                      {monthLabel && <p className={`pb-1 text-xs font-bold text-slate-500 ${idx === 0 ? '' : 'pt-4'}`}>{monthLabel}</p>}
                      <div className={`py-3 flex flex-wrap items-center gap-x-3 gap-y-2.5 ${monthLabel || idx === 0 ? '' : 'border-t border-slate-100'} ${isCancelled ? 'opacity-80' : ''}`}>
                        {/* The day, a small photo to know the event by, then what it is */}
                        <div className="w-10 shrink-0 text-center">
                          <span className="block text-lg font-bold text-slate-900 leading-tight tabular-nums">{when ? when.getDate() : '-'}</span>
                          {/* In the month view a day of another month (a challenge's last day) says its month, not its weekday */}
                          <span className="block text-[11px] font-semibold text-slate-500">
                            {when ? (scheduleView === 'month' && (when.getMonth() !== calMonth || when.getFullYear() !== calYear) ? THAI_MONTH_SHORT[when.getMonth()] : THAI_DAY_SHORT[when.getDay()]) : ''}
                          </span>
                        </div>
                        <Link href={detailHref} className="shrink-0" title={`ดูรายละเอียด ${ev.title}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={ev.image || fallbackImg}
                            alt=""
                            className={`w-14 h-14 rounded-xl object-cover bg-slate-100 ${isCancelled || isMissed ? 'grayscale-[0.6] opacity-85' : ''}`}
                          />
                        </Link>
                        <div className={`min-w-0 flex-1 ${actionWraps ? 'basis-44' : 'basis-28'}`}>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${meta.badgeText}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${meta.dotColor}`} aria-hidden="true" />
                              {meta.pillar === 'fairs' ? 'อีเวนต์' : meta.label}
                            </span>
                            {!isQuest && isCancelled && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">ยกเลิก</span>}
                            {!isQuest && isMissed && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">ไม่ได้ไป</span>}
                            {!isQuest && isAttended && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">ไปร่วมแล้ว</span>}
                            {isDeadlineToday && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-600 text-white">วันสุดท้าย</span>}
                          </div>
                          <Link href={detailHref} className="block mt-1">
                            <h3 className="text-sm font-bold text-slate-900 truncate hover:underline" title={ev.title}>{ev.title}</h3>
                          </Link>
                          {isQuest ? (
                            /* A challenge sits here on its last day; what it is about is on the card on the left */
                            <p className="text-xs font-semibold text-[#6D28D9] truncate tabular-nums mt-0.5">
                              {(isQuestNotStarted(ev) ? [`วันเริ่ม${meta.label}`, 'นับตั้งแต่วันนี้'] : [`วันสุดท้ายของ${meta.label}`, questRowProgress(ev)]).filter(Boolean).join(' · ')}
                            </p>
                          ) : (
                            <p className="text-xs font-medium text-slate-600 truncate tabular-nums mt-0.5" title={placeLabel(ev.location)}>
                              {[knownTime(ev.time), placeLabel(ev.location)].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>

                        {/* Actions: at most one small white button; the photo and title open the event, the rest is under ⋯.
                            Solid black is kept for the ticket in "ถัดไปของคุณ" on the day, so this list stays quiet */}
                        <div className={`flex items-center justify-end gap-1.5 sm:pl-0 sm:w-auto sm:shrink-0 ml-auto ${actionWraps ? 'w-full pl-[52px]' : ''}`}>
                          {isQuest || isCancelled || isMissed ? null : isAttended ? (
                            <button
                              type="button"
                              onClick={() => setShareInitial(momentFromEvent(ev))}
                              className={`${rowBtn} cursor-pointer`}
                            >
                              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                              แชร์โมเมนต์
                            </button>
                          ) : isHost ? (
                            <Link href={`/community/${encodeURIComponent(ev.id)}`} className={rowBtn}>
                              <Crown className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                              จัดการตี้
                            </Link>
                          ) : ev.eventType === 'public_venue' ? null : (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTicketEvent(ev);
                                setIsETicketModalOpen(true);
                              }}
                              aria-label="ดูบัตร"
                              className={`${rowBtn} max-sm:px-2.5`}
                            >
                              <Ticket className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="max-sm:sr-only">ดูบัตร</span>
                            </button>
                          )}

                          {/* A challenge has no more-menu; the empty slot keeps its buttons in line with the other rows */}
                          {meta.pillar === 'quests' && <span className="w-8 shrink-0" aria-hidden="true" />}
                          {/* Context Menu Button for Calendar Cards */}
                          {meta.pillar !== 'quests' && (
                            <div className="relative shrink-0 w-8 flex justify-center">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveMenuId(isMenuOpen ? null : `cal-${ev.id}`);
                                }}
                                className="p-1.5 sm:p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                                title="ตัวเลือกเพิ่มเติม"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>

                              {isMenuOpen && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute right-0 bottom-full mb-1.5 w-48 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-30 animate-fade-in text-slate-700"
                                >
                                  <Link
                                    href={
                                      ev.eventType === 'public_venue' || meta.pillar === 'fairs'
                                        ? `/events/${encodeURIComponent(ev.id)}`
                                        : `/community/${encodeURIComponent(ev.id)}`
                                    }
                                    onClick={() => setActiveMenuId(null)}
                                    className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                                    <span>ดูรายละเอียดงาน</span>
                                  </Link>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveMenuId(null);
                                      showToast(`คัดลอกลิงก์กิจกรรม ${ev.title} แล้ว!`);
                                    }}
                                    className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                  >
                                    <Share2 className="w-3.5 h-3.5 text-slate-500" />
                                    <span>แชร์นัดหมาย</span>
                                  </button>
                                  {/* Moved here from the row: chat before the day, the host's list and the review after it */}
                                  {ev.eventType !== 'public_venue' && !isAttended && !isMissed && !isCancelled && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveMenuId(null);
                                        setChatTargetEvent(ev);
                                        setIsChatModalOpen(true);
                                      }}
                                      className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                    >
                                      <MessageCircle className="w-3.5 h-3.5 text-slate-400" />
                                      <span>{isHost ? 'แชตลูกทีม' : 'แชต'}</span>
                                    </button>
                                  )}
                                  {isAttended && isHost && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveMenuId(null);
                                        openCheckIn(ev);
                                      }}
                                      className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Users className="w-3.5 h-3.5 text-slate-400" />
                                      <span>รายชื่อคนที่มา</span>
                                    </button>
                                  )}
                                  {isAttended && !isHost && ev.eventType !== 'public_venue' && (
                                    <button
                                      type="button"
                                      disabled={isReviewed}
                                      onClick={() => {
                                        setActiveMenuId(null);
                                        setTipTargetEvent(ev);
                                        setIsTipModalOpen(true);
                                      }}
                                      className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:text-slate-400 disabled:hover:bg-transparent disabled:cursor-default flex items-center gap-2 cursor-pointer"
                                    >
                                      <Star className="w-3.5 h-3.5 text-amber-500" />
                                      <span>{isReviewed ? 'รีวิวโฮสต์แล้ว' : 'รีวิวโฮสต์'}</span>
                                    </button>
                                  )}

                                  <div className="my-1 border-t border-slate-100" />

                                  {isAttended && canSelfReport ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveMenuId(null);
                                          handleMarkMissed(ev.id, ev.title);
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs font-semibold text-amber-700 hover:bg-amber-50 flex items-center gap-2 cursor-pointer"
                                      >
                                        <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                                        <span>แจ้งว่าไม่ได้ไปร่วมจริง</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveMenuId(null);
                                          handlePermanentRemove(ev.id, ev.title);
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5 text-slate-500" />
                                        <span>ลบออกจากประวัติ</span>
                                      </button>
                                    </>
                                  ) : isMissed && canSelfReport ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveMenuId(null);
                                          handleMarkAttended(ev.id, ev.title);
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 cursor-pointer"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                        <span>เปลี่ยนเป็นเข้าร่วมสำเร็จ</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveMenuId(null);
                                          handlePermanentRemove(ev.id, ev.title);
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5 text-slate-500" />
                                        <span>ลบออกจากประวัติ</span>
                                      </button>
                                    </>
                                  ) : isCancelled ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveMenuId(null);
                                          handleMarkAttended(ev.id, ev.title);
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 cursor-pointer"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                        <span>กู้คืนเป็นไปร่วมงาน</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveMenuId(null);
                                          handlePermanentRemove(ev.id, ev.title);
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                        <span>ลบออกจากประวัติถาวร</span>
                                      </button>
                                    </>
                                  ) : isHost ? (
                                    <Link
                                      href={`/community/${encodeURIComponent(ev.id)}`}
                                      onClick={() => setActiveMenuId(null)}
                                      className="w-full px-3 py-2 text-left text-xs font-semibold text-amber-700 hover:bg-amber-50 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Crown className="w-3.5 h-3.5 text-amber-500" />
                                      <span>จัดการและปิดรับสมัคร</span>
                                    </Link>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveMenuId(null);
                                        setCancelTargetEvent(ev);
                                        setCancelTargetTicketId(ticketId);
                                        setIsCancelModalOpen(true);
                                      }}
                                      className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                      <span>ยกเลิกการเข้าร่วม</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
    );
  };

  return (
    <div className="min-h-screen bg-white text-[#1E293B] font-sans pb-24 xl:pb-16 flex flex-col justify-between">
      <div>
        {/* Navigation Bar */}
        <Navbar
          activeTab={activeNavTab}
          setActiveTab={setActiveNavTab}
          isLoggedIn={isLoggedIn}
          isAuthReady={isAuthReady}
          setIsLoggedIn={handleSetIsLoggedIn}
          onOpenLogin={() => setIsAuthModalOpen(true)}
          onOpenLogout={() => setIsLogoutModalOpen(true)}
          onOpenCreateEvent={() => {
            if (!isLoggedIn) {
              setIsAuthModalOpen(true);
              showToast('กรุณาเข้าสู่ระบบก่อนตั้งตี้ใหม่');
            } else {
              setIsCreateEventModalOpen(true);
            }
          }}
        />

        {isMomentPickOpen && (
          <MomentFromEndedDialog
            events={endedToShare()}
            onPick={(ev) => {
              setIsMomentPickOpen(false);
              setShareInitial(ev ? momentFromEvent(ev) : {});
            }}
            onClose={() => setIsMomentPickOpen(false)}
          />
        )}
        {shareInitial && (
          <MomentComposer
            initial={shareInitial}
            onClose={() => setShareInitial(null)}
            onToast={showToast}
            onPosted={(_moment, counted) => {
              setShareInitial(null);
              // The progress card says โพสต์แล้ว
              if (counted) setCountedQuest(counted);
            }}
          />
        )}
        {countedQuest && <CountedQuestNotice counted={countedQuest} onClose={() => setCountedQuest(null)} />}

        {/* Toast Notification */}
        <Toast message={toastMessage} />
        {myCampaigns.dialog}

        {/* Until the session is known nobody counts as a guest: a member refreshing the page saw the sign-up invitation first.
            A guest sees this only for the moment before going to the sign-in page */}
        {!isAuthReady || !isLoggedIn ? (
          <HubLoading />
        ) : (
          <>
            {/* ========================================================================= */}
            {/* 1. MEMBER KEYCARD PASSPORT (Clean Minimal White Header)                   */}
            {/* ========================================================================= */}
            <div className="w-full max-w-7xl 2xl:max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 grid grid-cols-1 gap-5 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-x-12 lg:items-start">
              {/* Left on a wide screen: who I am and what I keep. On a phone every piece falls into one column, in the order of the numbers */}
              <aside className="contents lg:flex lg:flex-col lg:gap-5 lg:sticky lg:top-24">
                <div className="order-1 lg:order-none">
                {/* Who this hub belongs to, and three real numbers from the account (levels and points return with the challenges work) */}
                {/* Whose hub this is. A member who runs events also gets the switch to their host side; a guest sees no switch at all */}
                <div className="space-y-3 text-slate-900">
                  <div className="flex items-start gap-3.5 min-w-0">
                    {/* The photo opens the member's own profile, as on Instagram; "โปรไฟล์" sits under it (owner 2026-11-16:
                        the photo was too small beside the name, and the link read as part of the XP line) */}
                    <Link href="/profile?id=me" className="group shrink-0 flex flex-col items-center gap-1 rounded-2xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB]">
                      {hubMember?.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- member avatars come from uploads or providers
                        <img src={avatarImage(hubMember.avatarUrl)} alt="" className="w-16 h-16 rounded-full object-cover border border-slate-200" />
                      ) : (
                        <span className="w-16 h-16 rounded-full bg-slate-100 text-slate-600 text-xl font-bold flex items-center justify-center" aria-hidden="true">
                          {nameInitial(hubName)}
                        </span>
                      )}
                      <span className="text-xs font-bold text-slate-600 group-hover:text-slate-900 group-hover:underline">โปรไฟล์ ›</span>
                    </Link>
                    <div className="min-w-0 min-h-16 flex flex-col justify-center">
                      <h1 className="text-xl sm:text-2xl lg:text-xl font-bold tracking-tight text-slate-900 truncate">มายฮับของ{hubName ? ` ${hubName}` : 'คุณ'}</h1>
                      {/* The XP and what it buys, one line under the name (owner 2026-11-15: it said "ชาเลนจ์ของฉัน" and opened
                          the same view as "กำลังทำอยู่ › ดูทั้งหมด"; each link now has one job) */}
                      <Link href="/rewards" className="self-start inline-flex items-center min-h-11 text-sm font-bold text-[#6D28D9] hover:text-[#5B21B6] hover:underline tabular-nums">
                        {myRewards.isLoaded ? `${userXp.toLocaleString()} XP · ` : ''}แลกของรางวัล ›
                      </Link>
                    </div>
                  </div>

                  {/* Only for someone who has hosted (owner 2026-11-15; it used to show to everyone, so they could find
                      "ตั้งตี้ใหม่", which the ตี้ pages and the + button offer anyway) */}
                  {activity.isLoaded && (activity.hosted.length > 0 || hubMainMode === 'hosting') && (
                    <div className="flex items-center gap-5" role="group" aria-label="บทบาท">
                      {([
                        { mode: 'calendar', label: 'ของฉัน', Icon: Users },
                        { mode: 'hosting', label: 'งานที่จัด', Icon: Crown },
                      ] as const).map(({ mode, label, Icon }) => {
                        const isOn = mode === 'hosting' ? hubMainMode === 'hosting' : hubMainMode !== 'hosting';
                        return (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={isOn}
                            onClick={() => setHubMainMode(mode)}
                            className={`-mb-px flex items-center gap-1.5 py-2 border-b-2 text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${isOn ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900'}`}
                          >
                            <Icon className={`w-4 h-4 ${isOn ? 'text-slate-900' : 'text-slate-400'}`} aria-hidden="true" />
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                </div>
                {/* Trips start here (owner 2026-11-26, docs/TRIPS_PLAN.md): the one going on or coming up, drafts, a new one.
                    Left column on a wide screen; on a phone near the top once there is a trip, under the schedule while it is
                    only the example (BE-511: the example pushed "กำลังทำอยู่" down) */}
                {isLoggedIn && hubMainMode === 'calendar' && (
                  <div className={`${tripCount ? 'order-2' : 'order-5'} lg:order-none`}>
                    <MyTrips onCount={setTripCount} />
                  </div>
                )}
                {/* What "ตี้ · ที่เที่ยว" on the home page opens: the month behind the numbers. Its empty "หาตี้" line stays
                    away while "เริ่มที่ไหนดี" shows (an empty schedule), which already offers the ตี้ (BE-511) */}
                {isLoggedIn && (
                  <div className="order-4 lg:order-none empty:hidden border-t border-slate-200/70 pt-5">
                    <MyMonthSection isLoggedIn={isLoggedIn} onToast={showToast} showEmptyInvite={activity.isLoaded && !nextEvent && guestEvents.length > 0} />
                  </div>
                )}
                <div className="order-6 lg:order-none">
                {/* Places and challenge ideas sent to staff */}
                <MySubmissions />

                </div>
              </aside>

              {/* Right: what the member is doing. The challenges under way, the next event, then the schedule (or the host side, or a view opened from the left) */}
              <main id="hub-content-section" className="contents lg:flex lg:flex-col lg:gap-5 lg:min-w-0">
                <div className="order-2 lg:order-none empty:hidden">
                {/* The challenges view opens away from the schedule; this is the way back */}
                {hubMainMode === 'categories' && (
                  <button type="button" onClick={() => setHubMainMode('calendar')} className="mb-3 inline-flex items-center gap-1.5 text-sm font-bold text-[#2563EB] hover:text-[#1D4ED8] hover:underline cursor-pointer">
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    กลับไปกำหนดการ
                  </button>
                )}

                    {hubMainMode === 'calendar' && hasMyCampaigns && (
                      <div className="border-t border-slate-200/70 pt-5 lg:border-t-0 lg:pt-0">
                        <MyCampaignsSection campaigns={myCampaigns.mine} rewards={myRewards} onOpen={myCampaigns.open} />
                      </div>
                    )}
                    {/* ตี้ signed up for before the email was confirmed (BE-392): kept here, no seat yet */}
                    {hubMainMode === 'calendar' && activity.pending.length > 0 && (
                      <section aria-label="รอยืนยันอีเมล" className="border-t border-slate-200/70 pt-5 lg:border-t-0 lg:pt-0">
                        <h2 className="text-base font-bold text-slate-900">รอยืนยันอีเมล</h2>
                        <p className="mt-0.5 text-xs font-medium text-slate-500">กดลิงก์ในอีเมลแล้วได้ที่นั่งทันที ถ้ายังว่างอยู่</p>
                        <ul className="mt-1 divide-y divide-slate-100">
                          {activity.pending.map((event) => (
                            <li key={event.id}>
                              <Link href={`/community/${encodeURIComponent(event.id)}`} className="py-2.5 flex items-center gap-3 group">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={optimizedImage(event.image || defaultEventImage(event.category), 128)} alt="" className="w-14 h-14 rounded-xl object-cover bg-slate-100 shrink-0" />
                                <span className="min-w-0 flex-1">
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                                    <MailCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                    รอยืนยันอีเมล
                                  </span>
                                  <span className="block text-sm font-bold text-slate-900 line-clamp-1 group-hover:underline">{event.title}</span>
                                  <span className="block text-xs text-slate-500 truncate">{event.pendingDate ?? event.date}{event.time ? ` · ${event.time}` : ''}</span>
                                </span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                    {/* Challenges done by plan: today's task and its stamp, first thing in the schedule (owner 2026-11-07) */}
                    {hubMainMode === 'calendar' && isLoggedIn && <TodayPlans onToast={showToast} />}
                    {hubMainMode === 'calendar' && renderDoingNow()}
                    {hubMainMode === 'calendar' && nextEvent && (() => {
                      const when = new Date(scheduleTs(nextEvent));
                      const isFair = nextEvent.eventType === 'public_venue';
                      return (
                        <section aria-label="ถัดไปของคุณ" className={doingChallenges.length > 0 || hasMyCampaigns || isLoggedIn ? 'border-t border-slate-200/70 pt-5 mt-5' : 'border-t border-slate-200/70 pt-5 lg:border-t-0 lg:pt-0'}>
                          <h2 className="text-base font-bold text-slate-900">ถัดไปของคุณ</h2>
                          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2.5">
                            <Link href={`${isFair ? '/events' : '/community'}/${encodeURIComponent(nextEvent.id)}`} className="group flex flex-1 basis-60 min-w-0 items-center gap-3">
                              <span className="block w-12 shrink-0 text-center rounded-xl bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] py-1.5">
                                <span className="block text-lg font-bold leading-tight tabular-nums">{when.getDate()}</span>
                                <span className="block text-[11px] font-semibold text-[#1D4ED8]">{THAI_MONTH_SHORT[when.getMonth()]}</span>
                              </span>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={optimizedImage(nextEvent.image, 128) || undefined} alt="" className="w-14 h-14 rounded-xl object-cover bg-slate-100 shrink-0" />
                              <span className="block min-w-0 flex-1">
                                <span className="block text-sm sm:text-base font-bold text-slate-900 truncate group-hover:underline">{nextEvent.title}</span>
                                <span className="block text-xs font-medium text-slate-600 truncate tabular-nums mt-0.5">
                                  {[THAI_DAY_SHORT[when.getDay()], knownTime(nextEvent.time), placeLabel(nextEvent.location)].filter(Boolean).join(' · ')}
                                </span>
                              </span>
                              {isFair && <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" aria-hidden="true" />}
                            </Link>
                            {!isFair && (
                              <div className="flex items-center gap-1.5 w-full sm:w-auto sm:ml-auto">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChatTargetEvent(nextEvent);
                                    setIsChatModalOpen(true);
                                  }}
                                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap"
                                >
                                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                                  แชต
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedTicketEvent(nextEvent);
                                    setIsETicketModalOpen(true);
                                  }}
                                  className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap ${when.toDateString() === new Date(openedAt).toDateString() ? 'bg-slate-900 hover:bg-slate-800 text-white' : 'bg-white hover:bg-slate-50 border border-slate-300 text-slate-800'}`}
                                >
                                  <Ticket className="w-4 h-4" aria-hidden="true" />
                                  ดูบัตร
                                </button>
                              </div>
                            )}
                          </div>
                        </section>
                      );
                    })()}

                </div>
                <div id="my-schedule" className={`${hubMainMode === 'calendar' ? 'order-3' : 'order-2'} lg:order-none min-w-0 space-y-6 scroll-mt-24`}>
              {/* "ไปกัน" plans with friends sit above whatever the column shows (owner 2026-11-10); nothing when there are none */}
              <FinishProfileNudge />
              <FriendPlans onCount={(n) => setHasFriendPlans(n > 0)} />
              {hubMainMode === 'calendar' ? (
                renderMasterCalendarView()
              ) : hubMainMode === 'hosting' ? (
                renderHostingView()
              ) : (
                <>

              {/* ============================================================= */}
              {/* TAB 4: ⚡ QUESTS & REWARDS (Gamified Lifestyle Locker)       */}
              {/* ============================================================= */}
              {activeSubTab === 'quests_rewards' && (
                <div className="space-y-8">
                  {/* Section 1: Active Quests Header Bar */}
                  {(() => {
                    const inProgressQuests = myChallenges.filter((q) => q.progressPercent < 100 && (q as any).status !== 'ended' && ((q as any).daysRemaining === undefined || (q as any).daysRemaining > 0));
                    const completedQuests = myChallenges.filter((q) => q.progressPercent >= 100);
                    const expiredQuests = myChallenges.filter((q) => q.progressPercent < 100 && ((q as any).status === 'ended' || ((q as any).daysRemaining !== undefined && (q as any).daysRemaining <= 0)));

                    const filteredMyChallenges = myChallenges.filter((q) => {
                      const isDone = q.progressPercent >= 100;
                      const isEnded = (q as any).status === 'ended' || ((q as any).daysRemaining !== undefined && (q as any).daysRemaining <= 0);
                      if (questStatusFilter === 'in_progress') return !isDone && !isEnded;
                      if (questStatusFilter === 'completed') return isDone;
                      if (questStatusFilter === 'expired') return !isDone && isEnded;
                      return true;
                    });

                    return (
                      <>
                        {myRewards.finished.length > 0 && (
                          <section className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3" aria-labelledby="my-badges-title">
                            <h4 id="my-badges-title" className="text-sm sm:text-base font-bold text-slate-900">
                              เหรียญของคุณ <span className="tabular-nums">({myRewards.finished.length})</span>
                            </h4>
                            <ul className="space-y-2">
                              {myRewards.finished.map((done) => (
                                <li key={done.questId}>
                                  <Link href={`/challenges/${encodeURIComponent(done.questId)}`} className="flex items-center gap-3 p-3 rounded-2xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer">
                                    <span className="w-10 h-10 rounded-full bg-[#F5F3FF] text-[#7C3AED] flex items-center justify-center shrink-0">
                                      <Award className="w-5 h-5" aria-hidden="true" />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                      <span className="block text-sm font-bold text-slate-900 truncate">{done.badgeLabel}</span>
                                      <span className="block text-[11px] sm:text-xs font-semibold text-slate-500 truncate">{done.title}</span>
                                      {done.voucherCode && (
                                        <span className="block mt-1 text-xs sm:text-sm font-bold text-slate-800 tabular-nums break-all">
                                          รหัสรางวัล {done.voucherCode} {done.voucherUsedAt ? '(ใช้แล้ว)' : ''}
                                        </span>
                                      )}
                                    </span>
                                    <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </section>
                        )}

                        <div className="flex items-center justify-between gap-3 flex-wrap bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center border border-purple-200 shrink-0">
                              <Trophy className="w-4 h-4 text-purple-600" />
                            </div>
                            <div>
                              <h4 className="font-bold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                                <span>ชาเลนจ์ของฉัน</span>
                                <span className="text-xs text-purple-700 bg-purple-50 px-2.5 py-0.5 rounded-full font-bold border border-purple-200/80">
                                  {myChallenges.length} ชาเลนจ์
                                </span>
                              </h4>
                              <p className="text-xs text-slate-500">
                                สะสม XP และเหรียญที่จะไปอยู่บนโปรไฟล์ของคุณ
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            {/* Filter Chips */}
                            <div className="flex items-center gap-1 bg-slate-100/80 p-1 rounded-xl">
                              <button
                                type="button"
                                onClick={() => setQuestStatusFilter('all')}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                  questStatusFilter === 'all'
                                    ? 'bg-white text-slate-900 shadow-2xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                ทั้งหมด ({myChallenges.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => setQuestStatusFilter('in_progress')}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                  questStatusFilter === 'in_progress'
                                    ? 'bg-white text-purple-700 shadow-2xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                กำลังทำ ({inProgressQuests.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => setQuestStatusFilter('completed')}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                  questStatusFilter === 'completed'
                                    ? 'bg-white text-emerald-700 shadow-2xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                ทำครบแล้ว ({completedQuests.length})
                              </button>
                              {expiredQuests.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setQuestStatusFilter('expired')}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                    questStatusFilter === 'expired'
                                      ? 'bg-white text-slate-700 shadow-2xs'
                                      : 'text-slate-500 hover:text-slate-800'
                                  }`}
                                >
                                  หมดเวลา ({expiredQuests.length})
                                </button>
                              )}
                            </div>

                            <Link
                              href="/challenges"
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all cursor-pointer"
                            >
                              <Compass className="w-3.5 h-3.5 text-slate-500" />
                              <span>สำรวจเพิ่ม</span>
                            </Link>
                          </div>
                        </div>

                        {/* The same dated list as on /challenges, with the member's progress from the account */}
                        {filteredMyChallenges.length === 0 ? (
                          <div className="bg-slate-50/80 rounded-2xl p-8 border border-dashed border-slate-200 text-center text-xs text-slate-500 font-medium">
                            ไม่มีชาเลนจ์ในหมวดหมู่นี้
                          </div>
                        ) : (
                          <ChallengeList quests={filteredMyChallenges} joinedIds={filteredMyChallenges.map((quest) => quest.id)} progress={myRewards.quests} />
                        )}
                      </>
                    );
                  })()}

                  {/* Section 2: Rewards Catalog Gateway & Active Voucher Locker */}
                  <div className="space-y-5 pt-4">
                    {/* What the XP can buy, the ones it covers first (owner 2026-11-04) */}
                    <section aria-labelledby="my-rewards-title" className="space-y-2.5">
                      <h4 id="my-rewards-title" className="font-bold text-sm sm:text-base text-slate-900 tabular-nums">
                        แลกอะไรดี <span className="font-medium text-slate-500">· คุณมี {userXp.toLocaleString()} XP</span>
                      </h4>
                      <PromoBoard campaigns={[]} redeemedRewardIds={redeemedRewardIds} balance={userXp} rewardsOnPhone />
                    </section>

                    {/* Active Vouchers Locker */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                        <div className="flex items-center gap-2">
                          <Ticket className="w-4 h-4 text-[#2D5A3C]" />
                          <h4 className="font-bold text-sm sm:text-base text-slate-900">
                            คลังคูปองที่แลกแล้วของคุณ ({redeemedRewardIds.length} ใบ)
                          </h4>
                        </div>
                        <Link
                          href="/rewards?tab=my_vouchers"
                          className="text-xs font-bold text-[#2D5A3C] hover:underline flex items-center gap-1"
                        >
                          <span>จัดการคูปองทั้งหมด</span>
                          <ChevronRight className="w-3 h-3" />
                        </Link>
                      </div>

                      {redeemedRewardIds.length === 0 ? (
                        <div className="bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-dashed border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
                          <p className="text-xs text-slate-500">
                            ยังไม่มีคูปองที่แลกไว้ นำ {userXp} XP ไปแลกรับส่วนลดคาเฟ่หรือตั๋วบอร์ดเกมได้ทันที
                          </p>
                          <Link
                            href="/rewards"
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all shadow-2xs shrink-0"
                          >
                            <span>ดูของรางวัล</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-3 sm:gap-4">
                          {rewardCatalog.filter((item) => redeemedRewardIds.includes(item.id)).map((item) => (
                            <div
                              key={item.id}
                              className="w-full sm:w-auto sm:max-w-[270px] min-h-[105px] bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-3.5 flex flex-col justify-between gap-2.5"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[11px] font-bold text-[#C2410C] bg-[#FEF3EE] px-2 py-0.5 rounded-md border border-[#FCD5C5]/70">
                                    {item.discountValue}
                                  </span>
                                  <span className="text-[11px] text-slate-500 font-medium">
                                    ถึง {item.validUntil}
                                  </span>
                                </div>
                                <h5 className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                                  {item.title}
                                </h5>
                                <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 font-semibold">
                                  <span className="flex items-center gap-1 truncate">
                                    <Tag className="w-3 h-3 text-slate-400 shrink-0" />
                                    <span className="truncate">{item.partner}</span>
                                  </span>
                                  <Link
                                    href={item.category === 'cafe' ? '/spots?vibe=cafe_slowbar' : '/community?category=chill'}
                                    className="text-[11px] font-bold text-[#2D5A3C] hover:underline flex items-center gap-0.5 shrink-0"
                                    title="ดูพิกัดร้านที่ร่วมรายการ"
                                  >
                                    <span>ดูที่เที่ยว</span>
                                    <ArrowRight className="w-2.5 h-2.5" />
                                  </Link>
                                </div>
                              </div>

                              <div className="bg-slate-50 rounded-xl border border-dashed border-slate-200 p-2 flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-bold text-slate-900 tracking-wider">
                                  {item.voucherCode}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyVoucher(item.voucherCode)}
                                  className="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-2xs"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>คัดลอก</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

                </>
              )}
                </div>
              </main>
            </div>
          </>
        )}
      </div>

      {/* Footer */}
      <SiteFooter className="bg-white mt-12" />

      {/* Mobile Floating Nav Bar */}
      <PageSwipe prev={SWIPE_HOME} />
      <MobileNav
        activeTab={activeNavTab}
        setActiveTab={setActiveNavTab}
        compose={{ label: 'แชร์โมเมนต์จากกิจกรรมที่ไปมา', word: 'แชร์โมเมนต์', onOpen: () => setIsMomentPickOpen(true) }}
      />

      {/* ============================================================= */}
      {/* MODALS                                                        */}
      {/* ============================================================= */}

      {/* 1. E-Ticket Modal */}
      <ETicketModal
        isOpen={isETicketModalOpen}
        onClose={() => setIsETicketModalOpen(false)}
        event={selectedTicketEvent}
        onOpenCancel={(ev, tId) => {
          setCancelTargetEvent(ev);
          setCancelTargetTicketId(tId);
          setIsCancelModalOpen(true);
        }}
        onOpenChat={(ev) => {
          setChatTargetEvent(ev);
          setIsChatModalOpen(true);
        }}
      />

      {/* 2. Group Chat Modal */}
      <GroupChatModal
        isOpen={isChatModalOpen}
        onClose={() => setIsChatModalOpen(false)}
        event={chatTargetEvent}
      />

      {/* 3. Cancel Ticket Modal */}
      <CancelTicketModal
        isOpen={isCancelModalOpen}
        onClose={() => setIsCancelModalOpen(false)}
        event={cancelTargetEvent}
        ticketId={cancelTargetTicketId}
        onConfirmCancel={handleConfirmCancel}
      />

      {checkInEvent && (
        <DialogShell onClose={() => setCheckInEvent(null)} title="รายชื่อและเช็กอิน" subtitle={checkInEvent.title} size="md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (checkInCode.trim()) void sendCheckIn({ action: 'check_in', code: checkInCode });
            }}
            className="flex items-center gap-2"
          >
            <label htmlFor="check-in-code" className="sr-only">รหัสบัตรของผู้เข้าร่วม</label>
            <input
              id="check-in-code"
              value={checkInCode}
              onChange={(e) => setCheckInCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
              placeholder="รหัสบัตร 6 ตัว"
              autoComplete="off"
              className="flex-1 min-w-0 bg-white border border-slate-300 rounded-2xl px-4 py-3 font-mono text-base tracking-widest text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500"
            />
            <button type="submit" disabled={checkInCode.trim().length < 6} className={dialogButton.primary}>เช็กอิน</button>
          </form>
          {checkInNote && (
            <p role="status" className={`mt-3 p-3 rounded-2xl border text-sm font-bold ${checkInNote.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>{checkInNote.text}</p>
          )}
          <div className="mt-5">
            <p className="text-xs font-bold text-slate-500">
              {checkInList === null ? 'กำลังโหลดรายชื่อ…' : `ผู้เข้าร่วม ${checkInList.length} คน · เช็กอินแล้ว ${checkInList.filter((p) => p.checkedInAt).length} คน`}
            </p>
            <ul className="mt-2 divide-y divide-slate-100 max-h-[45vh] overflow-y-auto">
              {(checkInList ?? []).map((p) => (
                <li key={p.userId} className="py-2.5 flex items-center justify-between gap-3">
                  <Link href={`/profile?id=${p.userId}`} className="flex items-center gap-2.5 min-w-0">
                    {p.userAvatar ? (
                      <img src={avatarImage(p.userAvatar)} alt="" className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0" />
                    ) : (
                      <span className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 text-sm font-bold flex items-center justify-center shrink-0" aria-hidden="true">{nameInitial(p.userName)}</span>
                    )}
                    <span className="text-sm font-semibold text-slate-900 truncate">{tidyDisplayName(p.userName)}{p.isHost ? ' (คุณ)' : ''}</span>
                  </Link>
                  {p.isHost ? (
                    <span className="text-xs font-bold text-slate-500 whitespace-nowrap">คนจัด</span>
                  ) : checkInBusy === p.userId ? (
                    <span role="status" className="shrink-0 min-h-10 px-3 inline-flex items-center gap-1.5 text-sm font-bold text-slate-500 whitespace-nowrap">
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      {p.checkedInAt ? 'กำลังยกเลิก…' : 'กำลังเช็กอิน…'}
                    </span>
                  ) : p.checkedInAt ? (
                    // Done is a label; undoing is its own button anyone can see (a title does not show on a phone)
                    <span className="shrink-0 flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-sm font-bold text-emerald-700 whitespace-nowrap">
                        <Check className="w-4 h-4" aria-hidden="true" />
                        เช็กอินแล้ว
                      </span>
                      <button type="button" onClick={() => void sendCheckIn({ action: 'undo', userId: p.userId })} aria-label={`ยกเลิกเช็กอินของ ${tidyDisplayName(p.userName)}`} className="min-h-10 px-3 rounded-full text-sm font-bold text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap">
                        ยกเลิก
                      </button>
                    </span>
                  ) : (
                    <button type="button" disabled={checkInBusy !== null} onClick={() => void sendCheckIn({ action: 'check_in', userId: p.userId })} className="shrink-0 min-h-10 px-4 rounded-full bg-slate-100 hover:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-slate-800 text-sm font-bold cursor-pointer whitespace-nowrap">
                      เช็กอิน
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </DialogShell>
      )}

      {/* 4. Tip Host Modal */}
      <TipHostModal
        isOpen={isTipModalOpen}
        onClose={() => setIsTipModalOpen(false)}
        event={tipTargetEvent}
        onTipSubmit={() => {
          if (tipTargetEvent) {
            setReviewedEventIds((prev) => {
              const updated = Array.from(new Set([...prev, tipTargetEvent.id]));
              if (typeof window !== 'undefined') {
                localStorage.setItem('myhub_reviewed_event_ids', JSON.stringify(updated));
              }
              return updated;
            });
          }
          void activityActions.refresh();
          // A review gives no XP and there are no tips (FLOW_REVIEW 8.1): say only what happened
          showToast(`ส่งรีวิวให้ ${tipTargetEvent?.hostName ?? 'โฮสต์'} แล้ว ขอบคุณนะ`);
          setIsTipModalOpen(false);
        }}
      />



      {/* 8. Create Event Modal */}
      <CreateEventModal
        isOpen={isCreateEventModalOpen}
        initialType="community"
        onClose={() => setIsCreateEventModalOpen(false)}
        onCreateSuccess={(newEvent) => {
          setUserCreatedEvents((prev) => [newEvent, ...prev]);
          setJoinedEventIds((prev) => [newEvent.id, ...prev]);
          if (newEvent.approvalStatus === 'pending') {
            showToast(`ส่งข้อมูล "${newEvent.title}" เรียบร้อยแล้ว (รอตรวจสอบและอนุมัติโดยทีมงาน)`);
          } else {
            showToast(`สร้างกิจกรรม "${newEvent.title}" สำเร็จ`);
          }
        }}
      />

      {/* 9. Spot Buddy Gathering Modal (Integrated from Scrapbook) */}
      <SpotBuddyGatheringModal
        isOpen={isSpotBuddyModalOpen}
        onClose={() => {
          setIsSpotBuddyModalOpen(false);
          setSelectedSpotForBuddy(null);
        }}
        spotTitle={selectedSpotForBuddy?.title || ''}
        spotLocation={selectedSpotForBuddy ? `${selectedSpotForBuddy.district}, ${selectedSpotForBuddy.province}` : ''}
        spotImage={selectedSpotForBuddy ? resolveSpotImage(selectedSpotForBuddy) : ''}
        spotId={selectedSpotForBuddy?.id}
        spotProvince={selectedSpotForBuddy?.province}
        spotDistrict={selectedSpotForBuddy?.district}
        onSuccess={(newTrip: SpotBuddyPostItem) => {
          const newEventId = newTrip.id;
          const updatedSubs = {
            ...joinedSubActivities,
            [newEventId]: {
              eventId: newEventId,
              eventTitle: newTrip.title,
              eventDate: newTrip.date,
              eventTime: newTrip.time,
              eventLocation: newTrip.meetingPoint,
              eventImage: newTrip.image,
              eventPrice: newTrip.price,
              creatorName: newTrip.hostName,
              creatorAvatar: newTrip.hostAvatar,
              subTitle: newTrip.title,
              meetupPoint: newTrip.meetingPoint,
              eventType: 'community',
              category: 'heal',
              participantsCount: 0,
              maxParticipants: newTrip.maxParticipants,
            },
          };
          setJoinedSubActivities(updatedSubs);
          setJoinedEventIds((prev) => [newEventId, ...prev]);

          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('joined_event_ids', JSON.stringify([newEventId, ...joinedEventIds]));
              localStorage.setItem('joinedSubActivities', JSON.stringify(updatedSubs));
            } catch (e) {
              console.error(e);
            }
          }

          setIsSpotBuddyModalOpen(false);
          setSelectedSpotForBuddy(null);
          setActiveSubTab('community');
          showToast(`เปิดตี้ชวนเพื่อนไป "${newTrip.title}" เรียบร้อยแล้ว`);
        }}
      />

      {/* 10. Auth Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onLoginSuccess={() => {
          handleSetIsLoggedIn(true);
          showToast('เข้าสู่ระบบสำเร็จ ยินดีต้อนรับกลับครับ!');
        }}
      />

      {/* 11. Logout Modal */}
      <LogoutConfirmModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirmLogout={() => {
          justLoggedOut.current = true;
          handleSetIsLoggedIn(false);
          setIsLogoutModalOpen(false);
          showToast('ออกจากระบบเรียบร้อยแล้ว');
        }}
      />
    </div>
  );
}

function ScheduleLoading() {
  return (
    <div className="space-y-4" aria-hidden="true">
      <div className="h-6 w-64 max-w-full rounded-full bg-slate-100 animate-pulse" />
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex items-center gap-3">
          <div className="w-14 h-14 rounded-xl bg-slate-100 animate-pulse shrink-0" />
          <div className="flex-1 min-w-0 space-y-2">
            <div className="h-4 w-3/4 rounded-full bg-slate-100 animate-pulse" />
            <div className="h-3 w-1/2 rounded-full bg-slate-100 animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}

function HubLoading() {
  return (
    <div role="status" aria-label="กำลังโหลดมายฮับ" className="w-full max-w-7xl mx-auto min-h-[60vh] px-4 sm:px-6 lg:px-8 py-6 grid gap-8 lg:grid-cols-[400px_minmax(0,1fr)]">
      <div className="flex items-center gap-3" aria-hidden="true">
        <div className="w-12 h-12 rounded-full bg-slate-100 animate-pulse shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-5 w-40 rounded-full bg-slate-100 animate-pulse" />
          <div className="h-4 w-28 rounded-full bg-slate-100 animate-pulse" />
        </div>
      </div>
      <ScheduleLoading />
    </div>
  );
}

/**
 * The phone bar's ＋ on My Hub (owner 2026-11-26): pick the ended activity the moment is from, so the post is tied to
 * it (and counts where a challenge asks for it). A moment from somewhere else stays one tap away.
 */
function MomentFromEndedDialog({ events, onPick, onClose }: { events: EventItem[]; onPick: (ev: EventItem | null) => void; onClose: () => void }) {
  return (
    <DialogShell onClose={onClose} title="แชร์โมเมนต์" subtitle="เลือกกิจกรรมที่ไปมา แล้วเล่าให้เพื่อนๆ ฟัง" size="sm" focusField={false}>
      {events.length === 0 ? (
        <p className="bg-slate-50/80 rounded-2xl p-4 border border-dashed border-slate-200 text-center text-sm text-slate-600">ยังไม่มีกิจกรรมที่จบไปแล้ว</p>
      ) : (
        <ul className="-mx-2">
          {events.map((ev) => (
            <li key={ev.id}>
              <button type="button" onClick={() => onPick(ev)} className="w-full flex items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-slate-50 cursor-pointer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ev.image || 'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=600&q=80'} alt="" className="w-12 h-12 shrink-0 rounded-xl object-cover bg-slate-100" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900 truncate">{ev.title}</span>
                  <span className="block text-xs text-slate-500 truncate">{[ev.eventType === 'public_venue' ? 'อีเวนต์' : 'ตี้', thaiShortDate(ev.date)].filter(Boolean).join(' · ')}</span>
                </span>
                <Camera className="w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 flex justify-center">
        <button type="button" onClick={() => onPick(null)} className={dialogButton.quiet}>
          โพสต์โมเมนต์อื่น
        </button>
      </div>
    </DialogShell>
  );
}

export default function MyHubPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="w-8 h-8 border-3 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <PagePull>
        <MyHubContent />
      </PagePull>
    </Suspense>
  );
}
