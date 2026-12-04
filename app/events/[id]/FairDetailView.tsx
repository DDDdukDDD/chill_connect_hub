'use client';

import { optimizedImage } from '@/lib/optimizedImage';
import { DetailBackLink } from '@/components/detail/DetailBackLink';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useOutboundTracking } from '@/lib/social/trackClient';
import { useParams, useRouter } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { MobileNav } from '@/components/MobileNav';
import { AuthModal, LogoutConfirmModal } from '@/components/AuthModal';
import { CreateEventModal } from '@/components/LazyCreateEventModal';
import { ReportSafetyModal } from '@/components/ReportSafetyModal';
import { InvitePill } from '@/components/invites/InvitePill';
import { InviteNudge } from '@/components/invites/InviteNudge';
import { PhoneActionBar } from '@/components/detail/PhoneActionBar';
import { InviteBanner } from '@/components/invites/InviteBanner';
import { useAuth } from '@/lib/useAuth';
import { useMemberSession } from '@/lib/useMemberSession';
import { OrganizerGateDialog } from '@/components/auth/OrganizerGateDialog';
import { VisitPanel } from '@/components/VisitPanel';
import { activityActions, useMyActivity } from '@/lib/useMyActivity';
// Type only: the server page sends bundled sample events too, so the ~200 KB of them stay off the browser (2026-10-28)
import type { EventItem } from '@/data/mockData';
import { getFairEventCategory } from '@/data/masterHub';
import { eventOrigin } from '@/lib/contentOrigin';
import { fairPlace } from '@/lib/placeName';
import { formatEventDateRange, isEventEnded, parseEventDateToTimestamp } from '@/lib/dateUtils';
import { resolveEventGallery } from '@/lib/eventImageResolver';
import { parseEventPrice } from '@/lib/priceUtils';
import { renderDescriptionContent } from '@/components/RichTextEditor';
import type { ExpoMeetupPassData } from '@/components/ExpoMeetupPassModal';
import { RequireMembershipModal } from '@/components/RequireMembershipModal';
import { RelatedFairTiles } from '@/components/detail/RelatedTiles';
import { DetailHero, DetailTable, ItineraryList, heroButton } from '@/components/detail/DetailHero';
import { VisitReviews } from '@/components/detail/VisitReviews';
import { Toast } from '@/components/Toast';
import dynamic from 'next/dynamic';

// Dialogs most visits never open: their code loads on the first open, not with the page (2026-10-28)
const FairGroupDialog = dynamic(() => import('@/components/detail/FairGroupDialog').then((m) => m.FairGroupDialog), { ssr: false });
import type { FairGroupInput } from '@/components/detail/FairGroupDialog';
const ExpoMeetupPassModal = dynamic(() => import('@/components/ExpoMeetupPassModal').then((m) => m.ExpoMeetupPassModal), { ssr: false });
const GroupChatModal = dynamic(() => import('@/components/GroupChatModal').then((m) => m.GroupChatModal), { ssr: false });

export interface FairSubActivityItem {
  id: string;
  title: string;
  creatorName: string;
  creatorAvatar: string;
  meetupPoint: string;
  /** "ส. 22 พ.ย." (BE-386); none on groups made before */
  dateLabel?: string;
  time: string;
  currentMembers: number;
  maxMembers: number;
  note: string;
  contactChannel?: string;
}
import {
  MapPin,
  Clock,
  Calendar,
  Heart,
  BookMarked,
  Star,
  Share2,
  Check,
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  ExternalLink,
  Users,
  ShieldCheck,
  Navigation,
  Flag,
  Globe,
  Camera,
  X,
  ChevronLeft,
  ChevronRight,
  Building2,
  Layers,
  Plus,
  Compass,
  CalendarPlus,
  Ticket,
  Footprints,
  CalendarDays
} from 'lucide-react';
import { avatarImage } from '@/lib/optimizedImage';

// Helper to strip rogue emojis for clean, editorial typography
const cleanText = (str?: string): string => {
  if (!str) return '';
  return str
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\u200d\uFE0F\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
};

/** The page itself: `initialEvent` comes from the server page, so the content is in the HTML search engines read. */
const TICKET_ASKED_KEY = 'chillwaa:ticket-asked';
function ticketAsked(id: string): boolean {
  try {
    return (JSON.parse(localStorage.getItem(TICKET_ASKED_KEY) || '[]') as string[]).includes(id);
  } catch {
    return false;
  }
}
function markTicketAsked(id: string) {
  try {
    const list = (JSON.parse(localStorage.getItem(TICKET_ASKED_KEY) || '[]') as string[]).filter((x) => x !== id);
    localStorage.setItem(TICKET_ASKED_KEY, JSON.stringify([...list, id].slice(-200)));
  } catch {
    // Storage blocked: it may ask again next time, nothing else
  }
}

export default function FairDetailPage({
  initialEvent = null,
  initialRelated = null,
}: {
  initialEvent?: EventItem | null;
  /** "อีเวนต์อื่นที่น่าไป" picked on the server, so the tiles come with the page (no fetch of 60 อีเวนต์ after it) */
  initialRelated?: EventItem[] | null;
}) {
  const params = useParams();
  // Taps on the map, website, tickets or LINE are counted for the place and its sponsor (docs/TRACEABILITY.md)
  useOutboundTracking('fair', typeof params?.id === 'string' ? params.id : undefined);
  const router = useRouter();
  const rawId = params?.id as string;
  const decodedId = rawId ? decodeURIComponent(rawId) : '';

  const [activeNavTab, setActiveNavTab] = useState('explore');
  const [openedAt] = useState(() => Date.now());
  const { isLoggedIn, isAuthReady, handleSetIsLoggedIn, member: authMember } = useAuth();
  const { member } = useMemberSession();
  const organizerGate = member?.trust?.organizerNeeds;
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isCreateEventModalOpen, setIsCreateEventModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isRequireMembershipOpen, setIsRequireMembershipOpen] = useState(false);
  const [membershipActionTitle, setMembershipActionTitle] = useState('เพื่อดำเนินการต่อ');
  const [pendingAction, setPendingAction] = useState<string | null>(null);

  // Favorites state
  const [isCopied, setIsCopied] = useState(false);
  const [isSavedToCalendar, setIsSavedToCalendar] = useState(false);
  // Just saved this อีเวนต์: ask once whether a friend comes too (owner 2026-11-11)
  const [justSaved, setJustSaved] = useState(false);
  const [nudgeText, setNudgeText] = useState('บันทึกแล้ว ชวนเพื่อนไปด้วยไหม?');
  // A round trip, not a way out (owner 2026-11-14): "ซื้อบัตร" saves the งาน first, and coming back to this tab asks
  // "ได้บัตรแล้วไหม?" so the trip ends with inviting a friend here
  const awayForTicket = useRef<{ autoSaved: boolean } | null>(null);
  // "why": "ยังเลย" was tapped, and the bar asks why in place (owner 2026-11-15)
  const [ticketCheck, setTicketCheck] = useState<{ autoSaved: boolean; why?: boolean } | null>(null);
  const ticketCheckRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !awayForTicket.current) return;
      setTicketCheck(awayForTicket.current);
      awayForTicket.current = null;
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  // Coming back scrolled away from the buttons, the question still comes into view
  const isAskingTicket = Boolean(ticketCheck);
  useEffect(() => {
    if (isAskingTicket) ticketCheckRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [isAskingTicket]);

  // Lightbox State
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

  // Dynamic Event State (Immediate sync for SSR & mock events)
  const [eventData, setEventData] = useState<EventItem | null>(() => {
    return initialEvent ?? null;
  });
  const [isLoading, setIsLoading] = useState(() => {
    return !initialEvent && Boolean(decodedId);
  });

  // Fair Expo Buddy Gathering Modal
  const [isFairBuddyModalOpen, setIsFairBuddyModalOpen] = useState(false);

  // Sub-activities for this Fair
  // Meet-up groups members opened inside this fair, from the server
  const [fairSubActivities, setFairSubActivities] = useState<FairSubActivityItem[]>([]);
  const [chatGroup, setChatGroup] = useState<{ id: string; title: string } | null>(null);

  const [joinedSubIds, setJoinedSubIds] = useState<string[]>([]);
  const [joinedEventIds, setJoinedEventIds] = useState<string[]>([]);
  const [selectedPassData, setSelectedPassData] = useState<ExpoMeetupPassData | null>(null);
  const [isPassModalOpen, setIsPassModalOpen] = useState(false);

  type ServerGroup = { id: string; title: string; meetupPoint: string; dateLabel?: string; time: string; note: string; maxMembers: number; currentMembers: number; creator: { displayName: string; avatarUrl: string }; isJoined: boolean };
  const applyGroups = (groups: ServerGroup[]) => {
    setFairSubActivities(
      groups.map((g) => ({ id: g.id, title: g.title, creatorName: g.creator.displayName, creatorAvatar: g.creator.avatarUrl, meetupPoint: g.meetupPoint, dateLabel: g.dateLabel, time: g.time, currentMembers: g.currentMembers, maxMembers: g.maxMembers, note: g.note }))
    );
    setJoinedSubIds(groups.filter((g) => g.isJoined).map((g) => g.id));
  };
  const groupRequest = async (method: 'GET' | 'POST', body?: Record<string, unknown>) => {
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(decodedId)}/groups`, { method, cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
      const json = await res.json().catch(() => null);
      if (json?.groups) applyGroups(json.groups);
      return { ok: res.ok && json?.success !== false, message: (json?.message as string) || 'ทำรายการไม่สำเร็จ ลองอีกครั้งนะ', json };
    } catch {
      return { ok: false, message: 'เชื่อมต่อไม่ได้ ลองอีกครั้งนะ', json: null };
    }
  };

  // Groups reload when the member signs in or out; what the member joined comes from the account
  const myActivity = useMyActivity();
  const favorites = isLoggedIn ? myActivity.savedEventIds : [];
  useEffect(() => {
    void groupRequest('GET');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- groupRequest only depends on the fair id
  }, [decodedId, isLoggedIn]);
  useEffect(() => {
    if (myActivity.isLoaded) setJoinedEventIds(myActivity.joinedIds);
  }, [myActivity.isLoaded, myActivity.joinedIds]);

  // Retrieve event from mock and live API
  useEffect(() => {
    // The server already sent this event
    if (initialEvent) return;
    if (!decodedId) {
      setIsLoading(false);
      return;
    }

    fetch('/api/events')
      .then((res) => res.json())
      .then((data) => {
        if (data?.events && Array.isArray(data.events)) {
          const apiFound = data.events.find(
            (e: EventItem) =>
              e.id === decodedId ||
              encodeURIComponent(e.id) === decodedId ||
              e.title === decodedId ||
              (e.title && decodedId.includes(e.title))
          );
          if (apiFound) {
            setEventData(apiFound);
          }
        }
      })
      .catch((err) => console.error('Error fetching live fair events:', err))
      .finally(() => setIsLoading(false));
  }, [decodedId, initialEvent]);

  // Gallery Photos (5-6 atmospheric Expo / Hall images)
  const galleryImages: string[] = useMemo(() => {
    if (!eventData) return [];
    return resolveEventGallery(eventData);
  }, [eventData]);

  // Editorial Price & Ticket Tier Breakdown
  const parsedPrice = useMemo(() => {
    return parseEventPrice(eventData?.price, 'เข้าชมฟรี');
  }, [eventData?.price]);


  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const toggleFavorite = (eventId: string) => {
    if (!isLoggedIn) {
      setMembershipActionTitle('เพื่อบันทึกงานนี้ลงมายฮับ');
      setPendingAction(`favorite:${eventId}`);
      setIsRequireMembershipOpen(true);
      return;
    }
    // Hearts are saved on the account, the same list My Hub shows under "ที่บันทึก"
    const wasSaved = favorites.includes(eventId);
    void activityActions.setSaved('event', eventId, !wasSaved).then((ok) => {
      if (!ok) return showToast('บันทึกไม่สำเร็จ ลองอีกครั้งนะ');
      const isTargetEnded = eventId === eventData?.id ? isEnded : false;
      if (eventId === eventData?.id) {
        setNudgeText('บันทึกแล้ว ชวนเพื่อนไปด้วยไหม?');
        setJustSaved(!wasSaved && !isTargetEnded);
      }
      showToast(wasSaved ? 'ลบออกจากรายการบันทึกแล้ว' : isTargetEnded ? 'เพิ่มเข้าคลังเพื่อติดตามรอบถัดไปเรียบร้อย' : 'บันทึกอีเวนต์นี้ใน MyHub เรียบร้อย');
    });
  };

  // "บันทึกงานนี้": the same saved list as the heart on the tile, so both say the same thing. A fair put on the schedule
  // before 2026-11-03 still counts as saved here, and the button takes it off
  const toggleInHub = () => {
    if (!eventData) return;
    if (!isLoggedIn) {
      setMembershipActionTitle('เพื่อบันทึกงานนี้ลงมายฮับ');
      setPendingAction(`hub:${eventData.id}`);
      setIsRequireMembershipOpen(true);
      return;
    }
    const id = eventData.id;
    if (isEnded || !joinedEventIds.includes(id)) return toggleFavorite(id);
    void activityActions.leave(id).then((result) => {
      if (!result.ok) return showToast(result.message);
      if (favorites.includes(id)) void activityActions.setSaved('event', id, false);
      showToast('เอาออกจากมายฮับแล้ว');
    });
  };

  const handleShare = async () => {
    if (typeof window === 'undefined' || !eventData) return;
    const url = window.location.href;
    const shareData = {
      title: `${eventData.title} | Chillwaa`,
      text: `ชวนไปอีเวนต์นี้: ${eventData.title} (${formatEventDateRange(eventData)} @ ${eventData.location})`,
      url: url };

    if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        showToast('แชร์งานเรียบร้อย');
        return;
      } catch {}
    }

    try {
      await navigator.clipboard.writeText(url);
      setIsCopied(true);
      showToast('คัดลอกลิงก์อีเวนต์เรียบร้อย');
      setTimeout(() => setIsCopied(false), 2500);
    } catch {
      showToast('คัดลอกลิงก์เรียบร้อย');
    }
  };

  const handleSaveToCalendar = () => {
    if (!eventData) return;
    const googleCalendarUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
      eventData.title
    )}&dates=20260328T030000Z/20260328T120000Z&details=${encodeURIComponent(
      `อีเวนต์: ${eventData.title}\nสถานที่: ${eventData.location}\nข้อมูลเพิ่มเติม: ${typeof window !== 'undefined' ? window.location.href : ''}`
    )}&location=${encodeURIComponent(eventData.location)}`;

    window.open(googleCalendarUrl, '_blank');
    setIsSavedToCalendar(true);
    showToast('เปิดบันทึกลง Google Calendar เรียบร้อย');
  };

  const handleJoinSubActivity = async (sub: FairSubActivityItem) => {
    if (!isLoggedIn) {
      setMembershipActionTitle('เพื่อขอร่วมกลุ่มเดินชมงานนี้');
      setPendingAction(`join_sub:${sub.id}`);
      setIsRequireMembershipOpen(true);
      return;
    }

    const isJoined = joinedSubIds.includes(sub.id);

    if (isJoined) {
      // Re-open existing pass
      setSelectedPassData({
        id: sub.id,
        fairTitle: cleanText(eventData?.title) || 'อีเวนต์',
        fairLocation: cleanText(eventData?.location) || 'ศูนย์นิทรรศการ',
        fairDate: sub.dateLabel || cleanText(eventData?.date) || 'วันจัดแสดง',
        groupTitle: sub.title,
        meetupPoint: sub.meetupPoint,
        time: sub.time,
        creatorName: sub.creatorName,
        creatorAvatar: sub.creatorAvatar,
        contactChannel: sub.contactChannel,
        note: sub.note,
        currentMembers: sub.currentMembers,
        maxMembers: sub.maxMembers
      });
      setIsPassModalOpen(true);
    } else {
      if (sub.currentMembers >= sub.maxMembers) {
        showToast('กลุ่มนี้มีผู้เข้าร่วมครบจำนวนแล้ว');
        return;
      }

      // The server checks the seats and the member's account
      const joined = await groupRequest('POST', { action: 'join', groupId: sub.id });
      if (!joined.ok) {
        showToast(joined.message);
        return;
      }
      const updatedCount = sub.currentMembers + 1;

      setSelectedPassData({
        id: sub.id,
        fairTitle: cleanText(eventData?.title) || 'อีเวนต์',
        fairLocation: cleanText(eventData?.location) || 'ศูนย์นิทรรศการ',
        fairDate: sub.dateLabel || cleanText(eventData?.date) || 'วันจัดแสดง',
        groupTitle: sub.title,
        meetupPoint: sub.meetupPoint,
        time: sub.time,
        creatorName: sub.creatorName,
        creatorAvatar: sub.creatorAvatar,
        contactChannel: sub.contactChannel,
        note: sub.note,
        currentMembers: updatedCount,
        maxMembers: sub.maxMembers
      });
      setIsPassModalOpen(true);
      showToast(`ขอแจมกลุ่ม "${sub.title}" สำเร็จ เปิดตั๋วนัดพบแล้ว`);
    }
  };

  const handleCancelJoinSubActivity = async (groupId: string) => {
    const left = await groupRequest('POST', { action: 'leave', groupId });
    if (!left.ok) {
      showToast(left.message);
      return;
    }

    setIsPassModalOpen(false);
    showToast(`ยกเลิกการเข้าร่วมกลุ่ม${groupWord}แล้ว`);
  };

  const createGroup = async (input: FairGroupInput) => {
    const created = await groupRequest('POST', { action: 'create', ...input });
    if (created.ok) showToast(`เปิดกลุ่ม "${input.title}" แล้ว`);
    return { ok: created.ok, message: created.message };
  };

  // Keyboard navigation for lightbox
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isLightboxOpen) return;
      if (e.key === 'Escape') setIsLightboxOpen(false);
      if (e.key === 'ArrowRight') {
        setActivePhotoIndex((prev) => (prev + 1) % galleryImages.length);
      }
      if (e.key === 'ArrowLeft') {
        setActivePhotoIndex((prev) => (prev - 1 + galleryImages.length) % galleryImages.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLightboxOpen, galleryImages.length]);

  // member = an organizer posted it here, source = imported from an official website, sample = seed data.
  // Placeholder text is for seed data only.
  const origin = eventData ? eventOrigin(eventData) : 'sample';
  const isSample = origin === 'sample';

  // The organizer's pin when there is one (BE-532); a name alone can open another place
  const mapQuery = eventData?.latitude != null && eventData.longitude != null ? `${eventData.latitude},${eventData.longitude}` : encodeURIComponent(eventData?.location ?? '');

  // Hall & Transit breakdown
  const { publicTransitText, parkingText, venueOrganizerName, officialWebsiteUrl } = useMemo(() => {
    if (!eventData) return { publicTransitText: '', parkingText: '', venueOrganizerName: '', officialWebsiteUrl: null };
    const loc = eventData.location || '';
    
    // Staff and seed อีเวนต์ still store the old name in `source` (lib/contentOrigin.ts reads it), so the page says the public one
    let organizer = !eventData.source || /^Chill & Connect/.test(eventData.source) ? 'Chillwaa' : eventData.source;
    let website = eventData.externalUrl || eventData.sourceUrl || null;
    // Facts about the four known halls are kept for every event held there; the generic lines are filler
    let transit = isSample ? 'เดินทางสะดวกด้วยรถไฟฟ้า BTS / MRT และรถประจำทาง' : '';
    let parking = isSample ? 'มีอาคารจอดรถรองรับผู้เข้าร่วมงาน พร้อมสิ่งอำนวยความสะดวกครบครัน' : '';

    if (loc.includes('สิริกิติ์') || loc.includes('QSNCC')) {
      organizer = 'ศูนย์การประชุมแห่งชาติสิริกิติ์ (QSNCC)';
      website = website || 'https://www.qsncc.com/en/whats-on/event-calendar';
      transit = 'รถไฟฟ้า MRT สถานีศูนย์การประชุมแห่งชาติสิริกิติ์ ทางออก 3 เดินเชื่อมเข้าสู่อาคารโดยตรง';
      parking = 'อาคารจอดรถใต้ดินรองรับมากกว่า 3,000 คัน พร้อมจุดชาร์จรถยนต์ไฟฟ้า EV ชั้น B1 และ B2';
    } else if (loc.includes('ไบเทค') || loc.includes('BITEC')) {
      organizer = 'ศูนย์นิทรรศการและการประชุมไบเทค บางนา';
      website = website || 'https://www.bitec.co.th/events';
      transit = 'รถไฟฟ้า BTS สถานีบางนา ทางออก 1 เดินผ่าน Skywalk เชื่อมเข้าสู่อาคารนิทรรศการไบเทค';
      parking = 'ลานจอดรถในร่มและกลางแจ้งรองรับมากกว่า 5,000 คัน มีจุดจอดรถบัสและ EV Charger';
    } else if (loc.includes('อิมแพ็ค') || loc.includes('IMPACT')) {
      organizer = 'อิมแพ็ค เมืองทองธานี';
      website = website || 'https://www.impact.co.th';
      transit = 'รถไฟฟ้า MRT สายสีชมพู สถานีอิมแพ็ค เมืองทองธานี / รถตู้สาธารณะและรถโดยสารปรับอากาศ';
      parking = 'อาคารจอดรถ P1, P2, P3 และลานจอดรอบอาคารชาเลนเจอร์ รองรับมากกว่า 10,000 คัน';
    } else if (loc.includes('พารากอน') || loc.includes('Paragon')) {
      organizer = 'รอยัล พารากอน ฮอลล์ (สยามพารากอน)';
      website = website || 'https://www.royalparagonhall.com';
      transit = 'รถไฟฟ้า BTS สถานีสยาม ทางออก 3 และ 5 เดินเชื่อมเข้าสู่ศูนย์การค้าสยามพารากอน ชั้น 5';
      parking = 'อาคารจอดรถสยามพารากอนและสยามเซ็นเตอร์';
    }

    // An organizer who posted the fair is named as they wrote it; an imported fair names where it was read from
    if (origin === 'member') organizer = eventData.hostName || organizer;
    else if (origin === 'source') organizer = eventData.source || organizer;

    return { publicTransitText: transit, parkingText: parking, venueOrganizerName: organizer, officialWebsiteUrl: website };
  }, [eventData, origin, isSample]);

  // Related Fairs
  // Other อีเวนต์ still to come, from live data: the same group first, then the same province
  // (it used to read the bundled samples only, matched by the old meetup mood)
  const [liveFairs, setLiveFairs] = useState<EventItem[]>([]);
  const fairGroup = eventData ? getFairEventCategory(eventData) : '';
  useEffect(() => {
    if (!fairGroup || initialRelated) return;
    let active = true;
    const read = (url: string) => fetch(url).then((res) => (res.ok ? res.json() : null)).then((data) => (Array.isArray(data?.events) ? (data.events as EventItem[]) : [])).catch(() => [] as EventItem[]);
    // The same group asked for by name (it may be a small one), then a wider list to fill up with
    Promise.all([read(`/api/events?type=public_venue&fairCategory=${encodeURIComponent(fairGroup)}&limit=12`), read('/api/events?type=public_venue&limit=60')]).then(([same, wide]) => {
      if (active) setLiveFairs([...same, ...wide.filter((e) => !same.some((x) => x.id === e.id))]);
    });
    return () => {
      active = false;
    };
  }, [fairGroup, initialRelated]);
  // What the organizer's site is for: a run takes sign-ups, a ticketed show sells tickets, the rest is just the site
  const isRun = eventData ? getFairEventCategory(eventData) === 'marathon_sports' : false;
  const priceUnknown = !parsedPrice.displayPrice || parsedPrice.displayPrice.startsWith('ไม่ระบุ');
  // A run's groups meet before the start; other อีเวนต์ walk the halls together
  const groupWord = isRun ? 'ไปวิ่ง' : 'เดินงาน';
  // Only a link that gets people what they came for sits in the header (owner 2026-11-14): sign-ups and tickets. The
  // site of a free or unpriced งาน is information, so it stays in the organizer box below
  // Staff or the import marked sign-ups closed (owner 2026-11-24): no sign-up button, a line under the title says so;
  // unknown (most อีเวนต์) shows nothing, as nobody can say
  const registrationClosed = eventData?.registrationOpen === false;
  const ticketLabel = !officialWebsiteUrl || registrationClosed ? null : isRun ? 'สมัครวิ่ง' : parsedPrice.isFree || priceUnknown ? null : 'ซื้อบัตร';
  const relatedFairs = useMemo(() => {
    if (initialRelated) return initialRelated.filter((e) => !isEventEnded(e));
    if (!eventData) return [];
    const group = getFairEventCategory(eventData);
    const near = (e: EventItem) => (getFairEventCategory(e) === group ? 0 : 2) + (e.province === eventData.province ? 0 : 1);
    return liveFairs
      .filter((e) => e.id !== eventData.id && e.eventType === 'public_venue' && !isEventEnded(e))
      .sort((x, y) => near(x) - near(y))
      .slice(0, 6);
  }, [eventData, liveFairs, initialRelated]);

  if (isLoading) {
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
          onOpenCreateEvent={() => setIsCreateEventModalOpen(true)}
        />
        <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <div className="h-6 w-48 bg-slate-100 animate-pulse rounded-lg" />
          <div className="h-56 sm:h-72 md:h-[320px] bg-slate-100 animate-pulse rounded-3xl" />
        </main>
      </div>
    );
  }

  if (!eventData) {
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
          onOpenCreateEvent={() => setIsCreateEventModalOpen(true)}
        />
        <main className="flex-1 max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
          <div className="w-16 h-16 bg-sky-50 text-sky-600 rounded-2xl flex items-center justify-center mx-auto">
            <Building2 className="w-8 h-8 text-[#2B527A]" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">ไม่พบข้อมูลงานอีเวนต์หรือนิทรรศการนี้</h1>
          <p className="text-sm text-slate-600">งานนี้อาจสิ้นสุดลงแล้วหรือถูกย้ายออกจากระบบ</p>
          <Link
            href="/events"
            className="inline-flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-6 py-2.5 rounded-full font-bold text-xs sm:text-sm shadow-sm transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>กลับสู่หน้าอีเวนต์</span>
          </Link>
        </main>
      </div>
    );
  }

  const isEnded = isEventEnded(eventData);
  // In My Hub: on the schedule while the fair is ahead, kept to follow once it has ended
  const isFav = favorites.includes(eventData.id) || (!isEnded && joinedEventIds.includes(eventData.id));
  // Started and not ended: "กำลังจัดอยู่" (the landing's fair list uses the same rule)
  const isOngoing = !isEnded && parseEventDateToTimestamp(eventData.date) <= openedAt;

  // "ซื้อบัตร" / "สมัครวิ่ง": save the งาน on the way out (members), then ask on the way back (see awayForTicket)
  const onTicketClick = () => {
    if (!isLoggedIn) return;
    const autoSaved = !isFav;
    // Asked once per งาน (owner 2026-11-15): answered or closed, it does not ask again; "รอตัดสินใจอีกที" asks next trip
    if (!ticketAsked(eventData.id)) awayForTicket.current = { autoSaved };
    if (autoSaved) void activityActions.setSaved('event', eventData.id, true);
  };
  const closeTicketCheck = () => {
    setTicketCheck(null);
    markTicketAsked(eventData.id);
  };
  // Why not yet: a link that does not open, or sign-up closed / sold out, goes to staff as "ข้อมูลไม่ถูกต้อง" (the same
  // queue as แจ้งข้อมูลผิด), so the next person is not sent to a dead end
  const answerTicketWhy = (why: 'broken' | 'closed' | 'later' | 'other') => {
    setTicketCheck(null);
    if (why === 'later') return showToast(isRun ? 'ไว้กลับมาสมัครได้ทุกเมื่อ งานนี้อยู่ในมายฮับแล้ว' : 'ไว้กลับมาซื้อได้ทุกเมื่อ งานนี้อยู่ในมายฮับแล้ว');
    markTicketAsked(eventData.id);
    if (why === 'other') return showToast('ไม่เป็นไรนะ งานนี้อยู่ในมายฮับแล้ว กลับมาดูได้ทุกเมื่อ');
    const details = why === 'broken' ? `เข้าเว็บ${isRun ? 'สมัคร' : 'ซื้อบัตร'}ไม่ได้` : isRun ? 'ปิดรับสมัครแล้ว' : 'บัตรหมดแล้ว';
    void fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetType: 'fair', targetId: eventData.id, targetTitle: eventData.title, reason: 'wrong_info', details: `[ตอบหลังกดลิงก์${isRun ? 'สมัคร' : 'ซื้อบัตร'}] ${details}` }),
    }).catch(() => null);
    showToast(why === 'broken' ? 'ขอบคุณที่บอกนะ ทีมงานจะเช็กลิงก์ให้' : 'ขอบคุณที่บอกนะ เดี๋ยวทีมงานอัปเดตให้คนอื่นรู้ด้วย');
  };
  const answerTicketCheck = (gotIt: boolean) => {
    if (!gotIt) return setTicketCheck((now) => (now ? { ...now, why: true } : now));
    setTicketCheck(null);
    markTicketAsked(eventData.id);
    if (!favorites.includes(eventData.id) && !joinedEventIds.includes(eventData.id)) void activityActions.setSaved('event', eventData.id, true);
    setNudgeText(isRun ? 'สมัครแล้ว ชวนเพื่อนไปวิ่งด้วยไหม?' : 'ได้บัตรแล้ว ชวนเพื่อนไปด้วยไหม?');
    setJustSaved(true);
  };

  return (
    <div className="min-h-screen bg-white text-[#1E293B] flex flex-col font-sans selection:bg-[#2B527A] selection:text-white">
      
      {/* 1. Header Navbar */}
      <Navbar
        activeTab={activeNavTab}
        setActiveTab={setActiveNavTab}
        isLoggedIn={isLoggedIn}
        isAuthReady={isAuthReady}
        setIsLoggedIn={handleSetIsLoggedIn}
        onOpenLogin={() => setIsAuthModalOpen(true)}
        onOpenLogout={() => setIsLogoutModalOpen(true)}
        onOpenCreateEvent={() => setIsCreateEventModalOpen(true)}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-28 xl:pb-16">
        <DetailBackLink href="/events" label="อีเวนต์ทั้งหมด" />

        {/* Header, drawn like the challenge page (components/detail/DetailHero.tsx). Fairs show no head count. */}
        {/* Opened from a friend's "ชวนไป" (owner 2026-11-11) */}
        <InviteBanner className="mt-2 mb-2" isLoggedIn={isLoggedIn} myId={authMember?.id} onMessage={showToast} />
        <DetailHero
          pillar="fair"
          image={galleryImages[0] || eventData.image}
          imageAlt={`${cleanText(eventData.title)} บรรยากาศงาน`}
          photoCount={galleryImages.length}
          onOpenPhotos={() => {
            setActivePhotoIndex(0);
            setIsLightboxOpen(true);
          }}
          highlight={isEnded ? { icon: CalendarCheck, text: 'งานจบแล้ว', tone: 'closed' } : registrationClosed ? { icon: CalendarCheck, text: 'ปิดรับสมัครแล้ว', tone: 'closed' } : isOngoing ? { icon: CalendarCheck, text: 'กำลังจัดอยู่ตอนนี้', tone: 'open' } : undefined}
          title={cleanText(eventData.title)}
          facts={[
            // "ไม่ระบุ…" is not a fact: leave it out rather than print it
            { icon: Calendar, text: [cleanText(formatEventDateRange(eventData)), cleanText(eventData.time)].filter((part) => part && !part.startsWith('ไม่ระบุ')).join(' · ') },
            { icon: MapPin, text: cleanText(fairPlace(eventData.location)) },
            // Always said, as the tile says it: an unknown price is "ราคาตามผู้จัด", which the organizer's link answers
            { icon: Ticket, text: priceUnknown ? 'ราคาตามผู้จัด' : parsedPrice.displayPrice },
          ]}
          actions={
            <>
              <button type="button" onClick={toggleInHub} aria-pressed={isFav} className={`${isFav ? heroButton.done : heroButton.primary} max-sm:px-4`}>
                {isFav ? <Check className="w-5 h-5" aria-hidden="true" /> : <BookMarked className="w-5 h-5" aria-hidden="true" />}
                {isFav ? 'บันทึกแล้ว' : isEnded ? 'ติดตามงานรอบหน้า' : 'บันทึกงานนี้'}
              </button>
              {officialWebsiteUrl && ticketLabel && !isEnded && (
                <a href={officialWebsiteUrl} target="_blank" rel="noopener noreferrer" data-out-kind="ticket" onClick={onTicketClick} className={`${heroButton.quiet} max-sm:px-3`}>
                  {ticketLabel}
                  <ExternalLink className="w-4 h-4 max-sm:hidden" aria-hidden="true" />
                </a>
              )}
              {!isEnded && <InvitePill target={{ type: 'fair', id: eventData.id }} place={eventData.title} isLoggedIn={isLoggedIn} onRequireLogin={() => { setMembershipActionTitle('เพื่อชวนเพื่อนไปงานนี้ด้วยกัน'); setIsRequireMembershipOpen(true); }} onMessage={showToast} className={heroButton.quiet} />}
              {/* Icon only on phones, so it stays on the row with the main button */}
              <button type="button" onClick={handleShare} aria-label={isCopied ? 'คัดลอกลิงก์แล้ว' : 'แชร์'} className={`${heroButton.quiet} max-sm:w-12 max-sm:px-0 lg:max-xl:w-12 lg:max-xl:px-0`}>
                {isCopied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Share2 className="w-4 h-4" aria-hidden="true" />}
                <span className="max-sm:sr-only lg:max-xl:sr-only">{isCopied ? 'คัดลอกลิงก์แล้ว' : 'แชร์'}</span>
              </button>
            </>
          }
          // No reminder to promise once the งาน has begun
          note={!isEnded && !isFav ? (isOngoing ? 'บันทึกไว้ กลับมาเปิดดูได้ตลอดช่วงงาน' : 'บันทึกไว้ แล้วเราจะเตือนก่อนวันงาน') : undefined}
        />

        {ticketCheck && !isEnded && (
          // "We noticed" (owner 2026-11-15): it rises in with a short glow, says we saw the trip to the sign-up page, and
          // stays one quiet line; "ยังเลย" turns it into why, in place
          <div ref={ticketCheckRef} role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 relative rounded-2xl bg-white border border-blue-100 shadow-sm pl-3 pr-12 py-2.5 scroll-mt-24 motion-safe:animate-notice-in">
            <span className="w-10 h-10 shrink-0 rounded-full bg-blue-50 text-[#2563EB] flex items-center justify-center" aria-hidden="true">
              {isRun ? <Footprints className="w-5 h-5" /> : <Ticket className="w-5 h-5" />}
            </span>
            {ticketCheck.why ? (
              <>
                <p className="flex-1 min-w-[10rem] text-sm font-semibold text-slate-900">{isRun ? 'ยังไม่ได้สมัคร ติดอะไรเหรอ?' : 'ยังไม่ได้บัตร ติดอะไรเหรอ?'}</p>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="เหตุผล">
                  {([['broken', 'เข้าเว็บไม่ได้'], ['closed', isRun ? 'ปิดรับสมัครแล้ว' : 'บัตรหมดแล้ว'], ['later', 'รอตัดสินใจอีกที'], ['other', 'อื่นๆ']] as const).map(([id, label]) => (
                    <button key={id} type="button" onClick={() => answerTicketWhy(id)} className="h-9 px-3.5 rounded-full bg-slate-100 hover:bg-slate-200 text-[13px] font-semibold text-slate-800 cursor-pointer whitespace-nowrap">
                      {label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="flex-1 min-w-[10rem]">
                  <p className="text-sm font-semibold text-slate-900">{isRun ? 'สมัครเรียบร้อยไหม?' : 'ได้บัตรแล้วไหม?'}</p>
                  <p className="text-[13px] text-slate-600">
                    {isRun ? 'เห็นว่าเพิ่งไปหน้าสมัครมา' : 'เห็นว่าเพิ่งไปหน้าซื้อบัตรมา'}
                    {ticketCheck.autoSaved && ' · บันทึกงานนี้ไว้ในมายฮับให้แล้ว'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => answerTicketCheck(true)} className="h-9 px-4 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-bold text-white cursor-pointer whitespace-nowrap">
                    {isRun ? 'สมัครเรียบร้อย' : 'ได้บัตรแล้ว'}
                  </button>
                  <button type="button" onClick={() => answerTicketCheck(false)} className="h-9 px-3 rounded-full text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap">
                    ยังเลย
                  </button>
                </div>
              </>
            )}
            <button type="button" onClick={closeTicketCheck} aria-label="ปิด" className="absolute right-2 top-2 sm:top-1/2 sm:-translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer">
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {justSaved && !isEnded && (
          <InviteNudge className="mt-4" target={{ type: 'fair', id: eventData.id }} place={eventData.title} text={nudgeText} onMessage={showToast} onClose={() => setJustSaved(false)} />
        )}

        {/* Like the challenge page: the story, the details as a plain table and the way there on the left; on the
            right the one thing the header does not say, who runs it, then moments and the challenge it counts toward */}
        <div className="mt-10 sm:mt-14 grid gap-10 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10 lg:items-start">
          <aside className="lg:order-2 max-lg:contents lg:space-y-6 lg:sticky lg:top-24">
            <section className="p-5 sm:p-6 rounded-3xl bg-[#EEF4FA] border border-slate-200 space-y-3">
              {/* An imported อีเวนต์ names the site we read it from (a venue or a calendar such as ThaiRun), not its organizer */}
              <h2 className="text-sm sm:text-base font-bold text-slate-900">{origin === 'source' ? 'ข้อมูลจาก' : 'ผู้จัดงาน'}</h2>
              <p className="text-sm sm:text-base font-bold text-slate-900">{venueOrganizerName}</p>
              <p className="text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">
                {origin === 'member'
                  ? 'ผู้จัดงานลงประกาศเอง ทีมงานตรวจก่อนเผยแพร่'
                  : origin === 'source'
                    ? 'ทีมงานรวบรวมจากเว็บไซต์ทางการ เช็กรายละเอียดล่าสุดที่เว็บไซต์งานก่อนเดินทาง'
                    : 'อีเวนต์ที่ทีมงานคัดและตรวจข้อมูล'}
              </p>
              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold">
                {officialWebsiteUrl ? (
                  <a href={officialWebsiteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] hover:text-[#1D4ED8] hover:underline">
                    เว็บไซต์งาน
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                ) : (
                  <span />
                )}
                <button type="button" onClick={() => setIsReportModalOpen(true)} className="min-h-11 inline-flex items-center gap-1 text-slate-600 hover:text-slate-800 cursor-pointer">
                  <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                  แจ้งข้อมูลผิด
                </button>
              </div>
            </section>

            {/* Moments from members here, and the challenge this counts toward (said once, here). On phones and
                tablets the aside opens up into the grid and this goes after the details, just above the related tiles */}
            <div className="max-lg:order-1 empty:hidden">
              <VisitPanel
                targetType="fair"
                markOpensAt={parseEventDateToTimestamp(eventData.date)}
                targetId={eventData.id}
                title={eventData.title}
                location={eventData.location}
                isLoggedIn={isLoggedIn}
                onRequireLogin={() => {
                  setMembershipActionTitle('เพื่อบันทึกว่าคุณไปงานนี้มาแล้ว');
                  setIsRequireMembershipOpen(true);
                }}
                onShowToast={showToast}
              />
            </div>
          </aside>

          <div className="lg:order-1 min-w-0 space-y-10">
            <section className="space-y-3">
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">เกี่ยวกับงาน</h2>
              {renderDescriptionContent(eventData.description, { linkify: true })}
            </section>

            {/* The schedule the organizer filled in ("กำหนดการ" in the form) */}
            <ItineraryList items={eventData.itinerary} />

            <DetailTable
              title="สิ่งที่ควรทราบ"
              rows={[
                // Runs: what a runner decides on, from the race calendar (owner 2026-10-25)
                { label: 'ระยะ', value: eventData.raceDistances?.length ? `${eventData.raceDistances.join(' / ')} กม.` : '' },
                { label: 'ค่าสมัคร', value: isRun && !priceUnknown ? `${parsedPrice.displayPrice} ตามระยะและแบบบัตร` : '' },
                {
                  label: 'การรับสมัคร',
                  value: eventData.registrationOpen == null ? '' : eventData.registrationOpen ? 'เปิดรับสมัครอยู่ สมัครที่เว็บไซต์ผู้จัด' : 'ปิดรับสมัครแล้ว',
                },
                {
                  label: 'บัตร',
                  value: parsedPrice.hasMultipleTiers
                    ? parsedPrice.tiers.map((t) => `${t.label || (t.isOnline ? 'ออนไลน์' : 'บัตรเข้าชม')}: ${t.price}`).join(' · ')
                    : '',
                },
                { label: 'รถไฟฟ้า / รถสาธารณะ', value: publicTransitText ? cleanText(publicTransitText) : '' },
                { label: 'ที่จอดรถ', value: parkingText ? cleanText(parkingText) : '' },
              ]}
            />

            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">สถานที่จัดงาน</h2>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline shrink-0"
                >
                  เปิดใน Google Maps
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
              <div className="relative w-full h-60 sm:h-72 rounded-3xl overflow-hidden bg-slate-100">
                <iframe
                  title={`Google Map - ${cleanText(eventData.title)}`}
                  src={`https://maps.google.com/maps?q=${mapQuery}&hl=th&z=15&output=embed`}
                  className="w-full h-full border-0"
                  loading="lazy"
                  allowFullScreen
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            </section>

            {/* Ratings and tips from people who went: only once the fair has started, so nothing reads "ยังไม่มีรีวิว" ahead of it */}
            {(isOngoing || isEnded) && <VisitReviews targetType="fair" targetId={eventData.id} isLoggedIn={isLoggedIn} />}

            {/* Groups walking the fair together; after it ends, only when there were some */}
            {(!isEnded || fairSubActivities.length > 0) && (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{isRun ? 'นัดไปวิ่งด้วยกัน' : 'นัดเดินงานด้วยกัน'}</h2>
                  <p className="mt-1 text-sm font-medium text-slate-600">{isRun ? 'ไปคนเดียวก็ไม่เหงา ขอแจมกลุ่มที่มีอยู่ หรือตั้งกลุ่มนัดเจอกันก่อนปล่อยตัว' : 'ไปคนเดียวก็ไม่เหงา ขอแจมกลุ่มที่มีอยู่ หรือตั้งกลุ่มชวนเพื่อนเดินโซนที่ชอบ'}</p>
                </div>
                {!isEnded && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!isLoggedIn) {
                        setMembershipActionTitle(`เพื่อสร้างกลุ่มนัด${groupWord}`);
                        setPendingAction('create_sub_trip');
                        setIsRequireMembershipOpen(true);
                      } else {
                        setIsFairBuddyModalOpen(true);
                      }
                    }}
                    // A small chip beside the heading (owner 2026-11-15: the full hero button was too big here)
                    className="self-start sm:self-auto shrink-0 h-9 px-3.5 inline-flex items-center gap-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-[13px] font-semibold text-slate-800 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    ตั้งกลุ่ม{groupWord}
                  </button>
                )}
              </div>

              {fairSubActivities.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                {fairSubActivities.map((sub) => {
                  const isJoined = joinedSubIds.includes(sub.id);
                  const isFull = sub.currentMembers >= sub.maxMembers;
                  const availableSlots = Math.max(0, sub.maxMembers - sub.currentMembers);

                  return (
                    <div
                      key={sub.id}
                      className={`p-4 rounded-2xl border transition-all space-y-3 flex flex-col justify-between ${
                        isJoined
                          ? 'border-sky-400 ring-2 ring-sky-300/50 shadow-md bg-sky-50/30'
                          : 'bg-white border-slate-200/90 shadow-2xs hover:border-sky-300 hover:shadow-xs'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1 font-bold text-sky-800 bg-sky-50 px-2.5 py-0.5 rounded-full border border-sky-200 truncate">
                            <MapPin className="w-3 h-3 text-sky-700 shrink-0" />
                            <span>{sub.meetupPoint}</span>
                          </span>
                          <span className={`font-bold shrink-0 px-2 py-0.5 rounded-full text-[11px] ${
                            isFull
                              ? 'bg-slate-100 text-slate-500'
                              : isJoined
                              ? 'bg-emerald-50 text-emerald-700 font-bold border border-emerald-200'
                              : 'bg-sky-50 text-sky-700'
                          }`}>
                            {sub.currentMembers}/{sub.maxMembers} คน {isFull ? '(เต็มแล้ว)' : `(ว่าง ${availableSlots})`}
                          </span>
                        </div>

                        <h4 className="font-bold text-sm text-slate-900 leading-snug">
                          {sub.title}
                        </h4>
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 tabular-nums">
                          <CalendarDays className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                          {sub.dateLabel ? `${sub.dateLabel} · ${sub.time}` : sub.time}
                        </p>

                        <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                          {sub.note}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={avatarImage(sub.creatorAvatar)}
                            alt={sub.creatorName}
                            className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-slate-800 block truncate">{sub.creatorName}</span>
                            <span className="text-[11px] text-slate-500 block">เปิดกลุ่ม</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleJoinSubActivity(sub)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer active:scale-95 flex items-center gap-1.5 ${
                            isJoined
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100'
                              : isEnded
                              ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                              : isFull
                              ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                              : 'bg-slate-900 hover:bg-slate-800 text-white shadow-2xs'
                          }`}
                          disabled={(isFull && !isJoined) || (isEnded && !isJoined)}
                        >
                          {isJoined ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>{isEnded ? 'ประวัติเข้าร่วม (ดูตั๋ว)' : 'เข้าร่วมแล้ว (ดูตั๋ว)'}</span>
                            </>
                          ) : isEnded ? (
                            <span>สิ้นสุดกิจกรรม</span>
                          ) : isFull ? (
                            <span>เต็มแล้ว</span>
                          ) : (
                            <>
                              <span>ขอแจมกลุ่ม</span>
                              <ArrowRight className="w-3 h-3" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </section>
            )}
          </div>
        </div>

        <RelatedFairTiles title="อีเวนต์อื่นที่น่าไป" allHref="/events" events={relatedFairs} />

      </main>

      {/* Fullscreen Lightbox Modal */}
      {isLightboxOpen && galleryImages.length > 0 && (
        <div role="dialog" aria-modal="true" aria-label="ดูรูปเต็มจอ" className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6 animate-in fade-in duration-200">
          <div className="flex items-center justify-between text-white pb-3 border-b border-white/10">
            <div className="flex items-center gap-3">
              <span className="text-sm sm:text-base font-bold truncate max-w-md">
                {cleanText(eventData.title)}
              </span>
              <span className="text-xs text-slate-500 bg-white/10 px-2.5 py-0.5 rounded-full">
                {activePhotoIndex + 1} / {galleryImages.length}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsLightboxOpen(false)}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="relative flex-1 flex items-center justify-center py-4 select-none">
            <img
              src={optimizedImage(galleryImages[activePhotoIndex], 1080)}
              alt={`${eventData.title} รูปที่ ${activePhotoIndex + 1}`}
              className="max-h-[75vh] max-w-full object-contain rounded-2xl shadow-2xl transition-all duration-300"
            />

            <button
              type="button"
              onClick={() =>
                setActivePhotoIndex((prev) => (prev - 1 + galleryImages.length) % galleryImages.length)
              }
              className="absolute left-2 sm:left-6 p-3 rounded-full bg-black/50 hover:bg-black/80 text-white border border-white/20 backdrop-blur-sm transition-all cursor-pointer hover:scale-105 active:scale-95"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            <button
              type="button"
              onClick={() =>
                setActivePhotoIndex((prev) => (prev + 1) % galleryImages.length)
              }
              className="absolute right-2 sm:right-6 p-3 rounded-full bg-black/50 hover:bg-black/80 text-white border border-white/20 backdrop-blur-sm transition-all cursor-pointer hover:scale-105 active:scale-95"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>

          <div className="flex items-center justify-center gap-2 overflow-x-auto py-2">
            {galleryImages.map((imgUrl, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setActivePhotoIndex(idx)}
                className={`relative w-16 h-12 rounded-lg overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                  activePhotoIndex === idx ? 'border-sky-400 scale-105 opacity-100' : 'border-transparent opacity-50 hover:opacity-80'
                }`}
              >
                <img src={optimizedImage(imgUrl, 128)} alt="" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Floating Bottom Toast */}
      <Toast message={toastMessage} />

      {/* Modals */}
      <RequireMembershipModal
        photo={galleryImages[0] || eventData.image}
        isOpen={isRequireMembershipOpen}
        onClose={() => {
          setIsRequireMembershipOpen(false);
          setPendingAction(null);
        }}
        onOpenLogin={() => {
          setIsRequireMembershipOpen(false);
          setIsAuthModalOpen(true);
        }}
        actionTitle={membershipActionTitle}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => {
          setIsAuthModalOpen(false);
          setPendingAction(null);
        }}
        onLoginSuccess={(name) => {
          handleSetIsLoggedIn(true);
          showToast(`ยินดีต้อนรับ ${name}! เข้าสู่ระบบเรียบร้อย`);
          if (pendingAction === 'create_sub_trip') {
            setIsFairBuddyModalOpen(true);
          } else if (pendingAction && pendingAction.startsWith('hub:')) {
            toggleInHub();
          } else if (pendingAction && pendingAction.startsWith('favorite:')) {
            const targetId = pendingAction.split(':')[1];
            if (targetId) toggleFavorite(targetId);
          } else if (pendingAction && pendingAction.startsWith('join_sub:')) {
            const subId = pendingAction.split(':')[1];
            const subObj = fairSubActivities.find((s) => s.id === subId);
            if (subObj) handleJoinSubActivity(subObj);
          }
          setPendingAction(null);
        }}
      />

      <LogoutConfirmModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirmLogout={() => {
          handleSetIsLoggedIn(false);
          setIsLogoutModalOpen(false);
          setIsFairBuddyModalOpen(false);
          showToast('ออกจากระบบเรียบร้อยแล้ว');
        }}
      />

      <CreateEventModal
        isOpen={isCreateEventModalOpen}
        onClose={() => setIsCreateEventModalOpen(false)}
        onCreateSuccess={(newEvent) => {
          if (newEvent.approvalStatus === 'pending') {
            showToast(`ส่งข้อมูลงาน "${newEvent.title}" เรียบร้อยแล้ว (รอตรวจสอบและอนุมัติโดยทีมงาน)`);
          } else {
            showToast(`สร้างงาน "${newEvent.title}" สำเร็จแล้ว`);
          }
          setIsCreateEventModalOpen(false);
        }}
      />
      {eventData && (
        <>
          {/* A group brings people out to meet, so it asks for the same check as a ตี้, before any typing goes to waste; the form opens once it passes */}
          {isFairBuddyModalOpen && organizerGate && <OrganizerGateDialog need={organizerGate} member={member} onClose={() => setIsFairBuddyModalOpen(false)} />}
          {isFairBuddyModalOpen && !organizerGate && (
            <FairGroupDialog event={{ title: cleanText(eventData.title), date: eventData.date, endDate: eventData.endDate }} isRun={isRun} onClose={() => setIsFairBuddyModalOpen(false)} onCreate={createGroup} />
          )}
          <ReportSafetyModal
            isOpen={isReportModalOpen}
            onClose={() => setIsReportModalOpen(false)}
            targetType="fair"
            targetId={eventData.id}
            targetTitle={eventData.title}
          />
          {selectedPassData && isPassModalOpen && (
            <ExpoMeetupPassModal
              isOpen={isPassModalOpen}
              onClose={() => setIsPassModalOpen(false)}
              passData={selectedPassData}
              onCancelJoin={handleCancelJoinSubActivity}
              onOpenChat={(groupId) => setChatGroup({ id: groupId, title: selectedPassData.groupTitle })}
            />
          )}
        </>
      )}

      {chatGroup && <GroupChatModal isOpen onClose={() => setChatGroup(null)} event={eventData} roomId={chatGroup.id} roomTitle={chatGroup.title} />}

      {/* Phones and tablets: when, ชวนไป and บันทึก stay in reach once the header scrolls away (owner 2026-11-12) */}
      <MobileNav
        activeTab={activeNavTab}
        setActiveTab={setActiveNavTab}
        actionBar={eventData ? (
          <PhoneActionBar
            title={cleanText(formatEventDateRange(eventData)) || cleanText(eventData.title)}
            status={isEnded ? { text: 'งานจบแล้ว', tone: 'closed' } : isOngoing ? { text: 'กำลังจัดอยู่ตอนนี้', tone: 'open' } : { text: cleanText(fairPlace(eventData.location)), tone: 'plain' }}
            invite={isEnded ? undefined : { target: { type: 'fair', id: eventData.id }, place: eventData.title, isLoggedIn, onRequireLogin: () => { setMembershipActionTitle('เพื่อชวนเพื่อนไปงานนี้ด้วยกัน'); setIsRequireMembershipOpen(true); }, onMessage: showToast }}
            primary={{ label: isFav ? 'บันทึกแล้ว' : isEnded ? 'ติดตามรอบหน้า' : 'บันทึกงานนี้', onClick: toggleInHub, done: isFav }}
          />
        ) : undefined}
      />
    </div>
  );
}
