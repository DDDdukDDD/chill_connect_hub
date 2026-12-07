'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Building, Check, ChevronRight, Globe, Loader2, Lock, MapPin, Target, Upload, Users } from 'lucide-react';
import { DayOfWeek, EventItem } from '@/data/mockData';
// From masterHub, not spotsData: importing spotsData ships its ~400 KB of sample places to the browser
import { getCommunityEventCategory, MASTER_77_PROVINCES as ALL_THAI_PROVINCES } from '@/data/masterHub';
import { formatThaiDateBE } from '@/lib/dateUtils';
import {
  ALL_CHALLENGE_COVER_URLS,
  ALL_COMMUNITY_COVER_URLS,
  CHALLENGE_CATEGORY_COVERS,
  COMMUNITY_CATEGORY_COVERS,
  DEFAULT_CHALLENGE_COVER,
  DEFAULT_COMMUNITY_COVERS,
  challengeCategoryCover,
  communityCategoryCover,
  communityCategoryCovers,
} from '@/lib/eventImageResolver';
import { FAIR_LIMITS, fairDateText, fairDescription, fairPriceText, fairVenueTag, isoAfter } from '@/lib/fairForm';
import { spotDescription, spotHoursText, spotPriceText, type SpotHoursRow } from '@/lib/spotForm';
import { coordinatesMapUrl } from '@/lib/spotCategories';
import { SPOT_CATEGORY_OPTIONS } from '@/lib/spotCategories';
import { useAuth } from '@/lib/useAuth';
import { useMemberSession } from '@/lib/useMemberSession';
import { NIGHTLIFE_CATEGORY, nightlifeAgeMessage } from '@/lib/members/nightlife';
import { TEE_LIMITS, teeDescription } from '@/lib/teeForm';
import type { MemberGender } from '@/lib/members/genderRule';
import { activityActions } from '@/lib/useMyActivity';
import { DialogShell, dialogButton } from './auth/DialogShell';
import { OrganizerGateDialog } from './auth/OrganizerGateDialog';
import { useMasterData } from '@/lib/useMasterData';
import { Field, inputClass } from './create/fields';
import { fairDetailsOf, fairStepErrors, questStepErrors, spotDetailsOf, spotStepErrors } from './create/createState';
import { FairReview, FairStory, FairWhat, FairWhereWhen } from './create/FairSteps';
import type { FormPhoto } from './create/PhotosField';
import { QuestReview, QuestWhat } from './create/QuestSteps';
import { SpotPractical, SpotReview, SpotStory, SpotWhere } from './create/SpotSteps';
import { uploadCover } from './create/uploadCover';
import { CANCEL_OPTIONS, TeeReview, TeeStory, TeeWhereWhen } from './create/TeeSteps';
import { costOfIdea, minutesBetween, teeDetailsOf, teePrice, teeStepErrors, type CostMode } from './create/teeState';
import type { Pin } from './LocationPinPicker';
import { SUBMISSION_SENT_EVENT } from './MySubmissions';
import { CreateStepGuide } from './CreateStepGuide';
import { CoverPreview } from './CoverPreview';
import { teeIdeaCover, type TeeIdea } from '@/data/teeIdeas';
import { CHALLENGE_IDEAS, type ChallengeIdea } from '@/data/challengeIdeas';
import { CategoryIconComponent, fairCategoryIcon, meetupCategoryIcon, placeTypeIcon } from './icons/CategoryIcons';

/**
 * The one create dialog of the public site: a community event, a fair, a place suggestion or a challenge idea.
 * Each type is a short wizard that ends with the page others will see (components/create/). What does not meet the
 * standard of its type cannot be sent (lib/teeForm.ts, spotForm.ts, fairForm.ts, questForm.ts; the server checks again).
 * What happens after sending is decided by the server: approved hosts publish ตี้ at once, the rest waits for staff.
 */
export type CreationEntityType = 'community' | 'fair' | 'spot' | 'challenge';
type Category = 'move' | 'heal' | 'chill' | 'learn';

const CATEGORIES: Array<{ id: Category; label: string; hint: string; tag: string }> = [
  { id: 'chill', label: 'นัดชิลล์', hint: 'คาเฟ่ กินข้าว บอร์ดเกม', tag: 'นัดชิลล์' },
  { id: 'move', label: 'ขยับร่างกาย', hint: 'วิ่ง เดิน ปั่น กีฬา', tag: 'ออกกำลังกาย' },
  { id: 'heal', label: 'ฮีลใจ', hint: 'ธรรมชาติ โยคะ สมาธิ', tag: 'ฮีลใจ' },
  { id: 'learn', label: 'เรียนรู้', hint: 'เวิร์กช็อป งานคราฟต์ เสวนา', tag: 'เวิร์กช็อป' },
];

const DAYS: Array<{ id: DayOfWeek; label: string }> = [
  { id: 'MO', label: 'จ.' }, { id: 'TU', label: 'อ.' }, { id: 'WE', label: 'พ.' }, { id: 'TH', label: 'พฤ.' },
  { id: 'FR', label: 'ศ.' }, { id: 'SA', label: 'ส.' }, { id: 'SU', label: 'อา.' },
];

const PLATFORMS = [
  { id: 'zoom', label: 'Zoom' }, { id: 'google_meet', label: 'Google Meet' }, { id: 'discord', label: 'Discord' },
  { id: 'teams', label: 'Microsoft Teams' }, { id: 'other', label: 'แพลตฟอร์มอื่น' },
];

const COMMUNITY_PRESET_URL_SET = new Set<string>(ALL_COMMUNITY_COVER_URLS);
const CHALLENGE_PRESET_URL_SET = new Set<string>(ALL_CHALLENGE_COVER_URLS);
// Places and อีเวนต์ have none: theirs are the sender's own pictures
const PRESET_IMAGES: Record<'community' | 'challenge', Array<{ label: string; url: string }>> = {
  community: [
    { label: 'คาเฟ่', url: COMMUNITY_CATEGORY_COVERS.cafe_social },
    { label: 'ตะลุยกิน', url: COMMUNITY_CATEGORY_COVERS.food_hunt },
    { label: 'วิ่ง', url: COMMUNITY_CATEGORY_COVERS.running_fitness },
    { label: 'ท่องเที่ยว', url: COMMUNITY_CATEGORY_COVERS.travel_outdoor },
    { label: 'เวิร์กช็อป', url: COMMUNITY_CATEGORY_COVERS.arts_crafts },
    { label: 'ปิกนิกในสวน', url: DEFAULT_COMMUNITY_COVERS[1] },
  ],
  challenge: [
    { label: 'ออกไปใช้ชีวิต', url: DEFAULT_CHALLENGE_COVER },
    { label: 'ชวนวิ่ง', url: CHALLENGE_CATEGORY_COVERS.running_fitness },
    { label: 'ท่องเที่ยว', url: CHALLENGE_CATEGORY_COVERS.travel_outdoor },
    { label: 'คาเฟ่', url: CHALLENGE_CATEGORY_COVERS.cafe_social },
    { label: 'ฮีลใจ', url: CHALLENGE_CATEGORY_COVERS.wellness_mind },
    { label: 'งานคราฟต์', url: CHALLENGE_CATEGORY_COVERS.arts_crafts },
  ],
};

const TYPE_INFO: Record<CreationEntityType, { title: string; text: string; steps: string[]; icon: React.ElementType }> = {
  community: { title: 'ตี้', text: 'นัดกลุ่มเล็ก เช่น วิ่งเช้า บอร์ดเกม เวิร์กช็อป', steps: ['ชวนไปทำอะไร', 'ที่ไหน เมื่อไหร่', 'เล่าให้คนอยากไป', 'คนอื่นจะเห็นแบบนี้'], icon: Users },
  fair: { title: 'อีเวนต์', text: 'งานจัดแสดง นิทรรศการ เอ็กซ์โป งานวิ่ง', steps: ['งานอะไร', 'ที่ไหน เมื่อไหร่', 'เล่าให้คนอยากไป', 'คนอื่นจะเห็นแบบนี้'], icon: Building },
  spot: { title: 'แนะนำสถานที่', text: 'ที่เที่ยว คาเฟ่ หรือมุมพักใจที่อยากให้คนอื่นรู้จัก', steps: ['ที่ไหน', 'รูปและเรื่องเล่า', 'เปิดเมื่อไหร่ มีอะไรบ้าง', 'คนอื่นจะเห็นแบบนี้'], icon: MapPin },
  challenge: { title: 'ชาเลนจ์', text: 'ชวนกันออกไปทำอะไรให้ครบ คนเดียวหรือกับเพื่อนก็ได้', steps: ['ชวนทำอะไร', 'หน้าชาเลนจ์จะเป็นแบบนี้'], icon: Target },
};

const isoDay = (daysAhead: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function recurrenceText(days: DayOfWeek[], frequency: 'weekly' | 'biweekly' | 'monthly'): string {
  const sorted = DAYS.filter((day) => days.includes(day.id));
  const weekdays = ['MO', 'TU', 'WE', 'TH', 'FR'];
  const names = sorted.length === 7 ? 'ทุกวัน'
    : sorted.length === 5 && sorted.every((day) => weekdays.includes(day.id)) ? 'ทุกวันจันทร์ - ศุกร์'
    : sorted.length === 2 && days.includes('SA') && days.includes('SU') ? 'ทุกวันเสาร์ - อาทิตย์'
    : `ทุกวัน${sorted.map((day) => day.label).join(' ')}`;
  return `${names}${frequency === 'biweekly' ? ' (เว้นสัปดาห์)' : frequency === 'monthly' ? ' (เดือนละครั้ง)' : ''}`;
}

export type PlacePick = { placeId?: string; name: string; province?: string; district?: string; pin?: Pin };
type Seed = { title?: string; location?: string; category?: Category; image?: string; place?: PlacePick; itinerary?: Array<{ time: string; title: string }>; date?: string; province?: string; idea?: TeeIdea };

// A ไอเดียตี้ (data/teeIdeas.ts) fills what it knows; the day, place and meeting point stay for the member
const initialForm = (type: CreationEntityType, seed: Seed) => ({
  title: seed.title ?? seed.idea?.title ?? '',
  category: seed.category ?? seed.idea?.mood ?? ('chill' as Category),
  image:
    seed.image ||
    (type === 'community'
      ? seed.idea ? teeIdeaCover(seed.idea) : communityCategoryCover(undefined, seed.category)
      : type === 'challenge'
        ? challengeCategoryCover(seed.category)
        : ''),
  // The sender's own pictures of a place or an อีเวนต์
  photos: [] as FormPhoto[],
  // The sender's own words: what we will do (ตี้), what the place is like, what the อีเวนต์ is
  description: seed.idea?.overview ?? '',
  answers: {} as Record<string, string>,
  takeaway: seed.idea?.takeaway ?? '',
  goodFor: seed.idea?.goodFor.join('\n') ?? '',
  knowBefore: seed.idea?.knowBefore ?? '',
  ...(costOfIdea(seed.idea) as { costMode: CostMode; costAmount: string; costFor: string }),
  province: seed.place?.province && ALL_THAI_PROVINCES.includes(seed.place.province) ? seed.place.province : seed.province && ALL_THAI_PROVINCES.includes(seed.province) ? seed.province : 'กรุงเทพฯ',
  district: seed.place?.district ?? '',
  locationName: seed.location ?? seed.place?.name ?? '',
  itinerary: seed.itinerary ?? seed.idea?.itinerary.map((row) => ({ ...row })) ?? ([] as Array<{ time: string; title: string }>),
  // community
  scheduleType: 'single' as 'single' | 'recurring',
  // A day picked on สัปดาห์นี้ ("ตั้งตี้วันนั้น", BE-450), as YYYY-MM-DD
  date: seed.date && /^\d{4}-\d{2}-\d{2}$/.test(seed.date) ? seed.date : '',
  startTime: seed.idea?.startTime ?? '',
  endTime: seed.idea?.endTime ?? '',
  frequency: 'weekly' as 'weekly' | 'biweekly' | 'monthly',
  days: [] as DayOfWeek[],
  repeatUntil: '',
  locationType: (seed.idea?.online ? 'online' : 'physical') as 'physical' | 'online',
  meetingPoint: '',
  // A place picked from the suggestions (our catalog); typing the name again unlinks it
  placeId: seed.place?.placeId ?? '',
  placeImage: '',
  onlinePlatform: (seed.idea?.online ?? 'zoom') as string,
  onlineJoinUrl: '',
  maxParticipants: seed.idea?.maxParticipants ?? 8,
  targetGender: 'all' as 'all' | 'female_only' | 'male_only',
  targetAge: '',
  whatToBring: (seed.idea?.whatToBring ?? []) as string[],
  transportation: '',
  isSoloFriendly: Boolean(seed.idea && !seed.idea.online),
  isBeginnerFriendly: seed.idea?.beginnerFriendly ?? false,
  isPetFriendly: seed.idea?.petFriendly ?? false,
  isIntrovertFriendly: seed.idea?.introvertFriendly ?? false,
  canBringFriend: false,
  isEnglishFriendly: false,
  isKidFriendly: false,
  cancellationPolicy: (seed.idea?.cancellationPolicy ?? 'free_24h') as (typeof CANCEL_OPTIONS)[number]['id'],
  // fair
  organizer: '',
  // The group on the ค้นพบ tabs: a meetup category (its mood follows) or a fair group
  lifestyleCategory: seed.idea?.category ?? '',
  // Which idea this draft started from, so a draft of another idea (or none) is not brought back over it
  ideaId: seed.idea?.id ?? '',
  fairCategory: '',
  startDate: '',
  endDate: '',
  hall: '',
  ticketMode: '' as '' | 'free' | 'register' | 'paid',
  tickets: [{ name: '', amount: '' }],
  ticketUrl: '',
  // spot
  spotCategory: '',
  allDay: false,
  hours: [{ days: [], open: '', close: '' }] as SpotHoursRow[],
  spotPrice: '' as '' | 'free' | 'entry' | 'spend',
  priceAmount: '',
  bestTimes: [] as string[],
  facilities: [] as string[],
  // place and อีเวนต์
  pin: (seed.place?.pin ?? null) as Pin | null,
  highlights: ['', ''],
  goodForPicks: [] as string[],
  // challenge
  objective: '',
  steps: ['', ''],
  total: 3,
  withPlace: false,
  badgeLabel: '',
  rewardPoints: 100,
  questRuleMode: 'posts_with_place' as 'posts_with_place' | 'posts_any' | 'visits',
  // Who a member's challenge is for (owner 2026-11-26): only me and a friend group start at once, public waits for staff
  audience: 'friends' as 'me' | 'friends' | 'public',
});
export type Form = ReturnType<typeof initialForm>;
type Errors = Partial<Record<keyof Form, string>>;

/**
 * The step each field is on (the step checks in teeState/createState), so a reason the server sends with a ield
 * opens that step and shows beside the field (FLOW_REVIEW 9.2). A field not listed is on step 2.
 */
const FIELD_STEPS: Partial<Record<CreationEntityType, Partial<Record<keyof Form, number>>>> = {
  community: { title: 0, lifestyleCategory: 0, onlineJoinUrl: 1, locationName: 1, district: 1, meetingPoint: 1, transportation: 1, date: 1, days: 1, startTime: 1, endTime: 1 },
  fair: { photos: 0, title: 0, fairCategory: 0, organizer: 0, locationName: 1, hall: 1, startDate: 1, endDate: 1, startTime: 1, endTime: 1 },
  spot: { locationName: 0, title: 0, district: 0, spotCategory: 0, photos: 1, description: 1, highlights: 1, goodForPicks: 1, knowBefore: 1 },
};

/** What must be filled in on each step; the server checks again */
function validate(type: CreationEntityType, step: number, f: Form, minDate: string, maxDate: string, publishesNow = false, host?: { birthYear?: number; gender?: MemberGender } | null, daysBeforeFair: number = FAIR_LIMITS.daysBefore): Errors {
  if (type === 'community') return teeStepErrors(step, f, minDate, maxDate, publishesNow, host);
  if (type === 'spot') return spotStepErrors(step, f);
  return type === 'fair' ? fairStepErrors(step, f, isoDay(0), daysBeforeFair) : questStepErrors(step, f, isoDay(0));
}

interface CreateEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Open straight on this type's form; without it the dialog starts with the type chooser */
  initialType?: CreationEntityType;
  /** What the type chooser offers; all four without it */
  kinds?: CreationEntityType[];
  initialCategory?: Category;
  initialLocation?: string;
  initialTitle?: string;
  initialImage?: string;
  /** A catalog place the ตี้ meets at (linked by placeId) */
  initialPlace?: PlacePick;
  /** A schedule to start from, e.g. the Smart Plan's stops */
  initialItinerary?: Array<{ time: string; title: string }>;
  /** A ตี้'s day to start from, YYYY-MM-DD ("ตั้งตี้วันนั้น" on สัปดาห์นี้) */
  initialDate?: string;
  /** The province to start from when no place is given */
  initialProvince?: string;
  /** A ไอเดียตี้ to start the ตี้ from */
  initialIdea?: TeeIdea;
  /** When opened from /admin, bypasses member gates and publishes via admin APIs */
  adminMode?: boolean;
  onAdminCreated?: (message: string) => void;
  onCreateSuccess: (newEvent: EventItem) => void;
}

export const CreateEventModal: React.FC<CreateEventModalProps> = (props) => (props.isOpen ? <CreateDialog {...props} /> : null);

function CreateDialog({ onClose, initialType, kinds, initialCategory, initialLocation, initialTitle, initialImage, initialPlace, initialItinerary, initialDate, initialProvince, initialIdea, adminMode = false, onAdminCreated, onCreateSuccess }: CreateEventModalProps) {
  const { userProfile, isOrganizer, isVenueOwner, isHost } = useAuth();
  const { member, isLoaded } = useMemberSession();
  const titleId = useId();
  const uid = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const seed = useMemo<Seed>(
    () => ({ title: initialTitle, location: initialLocation, category: initialCategory, image: initialImage, place: initialPlace, itinerary: initialItinerary, date: initialDate, province: initialProvince, idea: initialIdea }),
    [initialTitle, initialLocation, initialCategory, initialImage, initialPlace, initialItinerary, initialDate, initialProvince, initialIdea],
  );

  const canCreate = adminMode || (Boolean(member) && member?.trust?.level !== 'new');
  const canCreateFair = adminMode || isOrganizer || isVenueOwner;
  const startType = initialType && (initialType !== 'fair' || canCreateFair) ? initialType : null;

  const [type, setType] = useState<CreationEntityType | null>(startType);
  const [step, setStep] = useState(0);
  // Challenges from the public site ask who they are for before the form (owner 2026-11-26)
  const [audiencePicked, setAudiencePicked] = useState(adminMode);
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => initialForm(startType ?? 'community', seed));
  const [errors, setErrors] = useState<Errors>({});
  const [restored, setRestored] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  /** Set when ส่ง was pressed without the agreement ticked; the box turns red and scrolls into view */
  const [agreeMissed, setAgreeMissed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [allCategories, setAllCategories] = useState(false);
  const [sent, setSent] = useState<{ title: string; notifies?: boolean } | null>(null);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  };
  const patch = (next: Partial<Form>) => {
    setForm((prev) => ({ ...prev, ...next }));
    setErrors((prev) => ({ ...prev, ...Object.fromEntries(Object.keys(next).map((key) => [key, undefined])) }));
  };
  const id = (name: string) => `${uid}-${name}`;
  // v3: descriptions became plain answers
  const draftKey = (t: CreationEntityType) => `chill_draft_v3_${t}`;

  const openType = (next: CreationEntityType) => {
    let nextForm = initialForm(next, seed);
    let fromDraft = false;
    try {
      const saved = sessionStorage.getItem(draftKey(next));
      const draft = saved ? (JSON.parse(saved) as Partial<Form>) : null;
      // Tapping an idea starts from that idea; only a draft of the same idea comes back over it
      if (draft && (!seed.idea || draft.ideaId === seed.idea.id)) {
        nextForm = { ...nextForm, ...draft };
        // A plan the page hands over wins over an older draft's schedule
        if (seed.itinerary?.length) nextForm.itinerary = seed.itinerary;
        fromDraft = true;
      }
    } catch {
      // No draft to bring back
    }
    setForm(nextForm);
    setRestored(fromDraft);
    setType(next);
    setStep(0);
    setErrors({});
    setServerError(null);
    setAccepted(false);
    setAgreeMissed(false);
  };

  // A type given by the page opens with its saved draft, like one picked in the chooser
  useEffect(() => {
    if (startType) openType(startType);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // What has been typed survives closing the dialog by accident
  useEffect(() => {
    if (!type || sent) return;
    try {
      const typed = JSON.stringify(form);
      // An untouched form is not a draft
      if (typed === JSON.stringify(initialForm(type, seed))) sessionStorage.removeItem(draftKey(type));
      else sessionStorage.setItem(draftKey(type), typed);
    } catch {
      // Storage is unavailable; the form still works
    }
  }, [form, type, sent, seed]);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [step, type]);

  const info = type ? TYPE_INFO[type] : null;
  const lastStep = info ? info.steps.length - 1 : 0;
  // The server publishes a ตี้ of anyone staff approved, as host, organizer or venue
  const isApprovedHost = isHost || member?.trust?.hostStatus === 'approved';
  const publishesNow = adminMode || (type === 'community' && isApprovedHost);
  // ส่วนตัว and กลุ่มเพื่อน challenges start at once and never reach staff
  const startsNow = type === 'challenge' && !adminMode && form.audience !== 'public';
  // An approved host's ตี้ goes live at once, so it needs no time for the team's check
  const minDate = adminMode ? isoDay(0) : isoDay(type === 'fair' ? FAIR_LIMITS.daysBefore : publishesNow ? 1 : 3);
  const maxDate = isoDay(TEE_LIMITS.daysAhead);
  const dateText = form.scheduleType === 'recurring' ? recurrenceText(form.days, form.frequency) : form.date ? formatThaiDateBE(form.date) : '';
  const timeText = form.startTime && form.endTime ? `${form.startTime} - ${form.endTime} น.` : '';
  // Everybody's challenge starts after the team's check
  const questStart = isoDay(form.audience === 'public' && !adminMode ? 3 : 0);

  const goNext = () => {
    if (!type) return;
    const found = validate(type, step, form, minDate, maxDate, publishesNow, adminMode ? null : { birthYear: member?.birthYear, gender: member?.gender }, adminMode ? 0 : undefined);
    setErrors(found);
    if (Object.values(found).some(Boolean)) {
      requestAnimationFrame(() => bodyRef.current?.querySelector('[data-field-error]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      return;
    }
    setStep((current) => Math.min(current + 1, lastStep));
  };

  const goBack = () => {
    setServerError(null);
    if (step > 0) setStep(step - 1);
    else if (!startType) setType(null);
    else onClose();
  };

  const startOver = () => {
    if (!type) return;
    try {
      sessionStorage.removeItem(draftKey(type));
    } catch {
      // Nothing stored
    }
    setForm(initialForm(type, seed));
    setRestored(false);
    setStep(0);
    setErrors({});
  };

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setUploadError(null);
    if (!file || !type) return;
    setIsUploading(true);
    const result = await uploadCover(file, type);
    setIsUploading(false);
    if ('url' in result) set('image', result.url);
    else setUploadError(result.problem);
  };

  // A ตี้ past midnight: 00:30 comes after 22:00
  const afterStart = (time: string) => minutesBetween(form.startTime, time);
  const eventPayload = (): EventItem => {
    const base = {
      title: form.title.trim(),
      itinerary: form.itinerary.filter((row) => row.title.trim()).sort((a, b) => (type === 'community' && a.time && b.time ? afterStart(a.time) - afterStart(b.time) : 0)),
      hostAvatar: userProfile.avatar || (adminMode ? '/icons/icon-192.png' : ''),
      isNew: true,
      createdAtTimestamp: Date.now(),
    };
    if (type === 'fair') {
      // Sent again as `fairDetails`, from which the server writes these for members; staff's go as they are
      const details = fairDetailsOf(form);
      return {
        ...base,
        id: `fair-user-${Date.now()}`,
        category: 'chill',
        eventType: 'public_venue',
        badgeText: 'ศูนย์จัดแสดง',
        tag: 'งานมหกรรม',
        image: form.photos[0]?.url ?? '',
        description: fairDescription(details),
        price: fairPriceText(details),
        date: fairDateText(form.startDate, form.endDate),
        time: timeText,
        province: form.province,
        location: adminMode ? [form.locationName.trim(), details.hall].filter(Boolean).join(' · ') : form.locationName.trim(),
        latitude: form.pin?.latitude,
        longitude: form.pin?.longitude,
        venueTag: fairVenueTag(form.locationName),
        fairCategory: form.fairCategory || undefined,
        hostName: form.organizer.trim(),
        participantsCount: 0,
        maxParticipants: 9999,
        externalUrl: form.ticketUrl.trim(),
      };
    }
    const online = form.locationType === 'online';
    const recurring = form.scheduleType === 'recurring';
    const category = CATEGORIES.find((item) => item.id === form.category) ?? CATEGORIES[0];
    return {
      ...base,
      image: form.image,
      price: teePrice(form) || 'ฟรี',
      description: teeDescription(teeDetailsOf(form), form.lifestyleCategory),
      latitude: online ? undefined : form.pin?.latitude,
      longitude: online ? undefined : form.pin?.longitude,
      id: `comm-user-${Date.now()}`,
      category: form.category,
      lifestyleCategory: form.lifestyleCategory || undefined,
      eventType: 'community',
      badgeText: 'เปิดรับสมัคร',
      tag: category.tag,
      date: dateText,
      time: timeText,
      province: online ? 'ออนไลน์' : form.province,
      zone: online ? 'online' : form.district.trim() || undefined,
      location: online ? `ออนไลน์ (${PLATFORMS.find((item) => item.id === form.onlinePlatform)?.label})` : `${form.locationName.trim()} (จุดนัดพบ: ${form.meetingPoint.trim()})`,
      meetingPoint: online ? undefined : form.meetingPoint.trim(),
      placeId: online ? undefined : form.placeId || undefined,
      venueTag: 'park',
      scheduleType: form.scheduleType,
      recurrence: recurring ? {
        frequency: form.frequency,
        daysOfWeek: form.days,
        endType: form.repeatUntil ? 'on_date' : 'never',
        endDate: form.repeatUntil || undefined,
        customSummary: `${dateText} • ${timeText}`,
      } : undefined,
      locationType: form.locationType,
      onlinePlatform: online ? form.onlinePlatform : undefined,
      onlineJoinUrl: online && form.onlineJoinUrl.trim() ? form.onlineJoinUrl.trim() : undefined,
      hostName: adminMode && (!userProfile.name || userProfile.name === 'ผู้ใช้งาน') ? 'ทีม Chillwaa' : userProfile.name,
      participantsCount: 0,
      maxParticipants: form.maxParticipants,
      targetGender: form.targetGender,
      targetAge: form.targetAge.trim() || 'ไม่จำกัดอายุ',
      energyLevel: 'chill',
      whatToBring: form.whatToBring,
      transportation: form.transportation.trim() || undefined,
      isSoloFriendly: form.isSoloFriendly,
      isBeginnerFriendly: form.isBeginnerFriendly,
      isIntrovertFriendly: form.isIntrovertFriendly,
      canBringFriend: form.canBringFriend,
      isEnglishFriendly: form.isEnglishFriendly,
      isKidFriendly: online ? false : form.isKidFriendly,
      isPetFriendly: online ? false : form.isPetFriendly,
      cancellationPolicy: form.cancellationPolicy,
    };
  };

  const submit = async () => {
    if (!type || isSubmitting) return;
    if (!accepted) {
      setAgreeMissed(true);
      // After the warning line renders, so the box and the line under it both come into view
      requestAnimationFrame(() => bodyRef.current?.querySelector('[data-agreement]')?.scrollIntoView({ block: 'end', behavior: 'smooth' }));
      return;
    }
    setServerError(null);
    setIsSubmitting(true);
    try {
      const spotDetails = spotDetailsOf(form);
      const spotBody = { title: form.title.trim(), category: form.spotCategory, province: form.province, district: form.district.trim(), latitude: form.pin?.latitude, longitude: form.pin?.longitude };
      const photos = form.photos.map((photo) => photo.url);
      const questSteps = form.steps.map((item) => item.trim()).filter(Boolean);
      const questTarget = form.objective.trim();
      const questBadge = form.badgeLabel.trim() || form.title.trim().slice(0, 24);
      const questCount = Math.max(1, Math.floor(Number(form.total) || 1));
      const questXp = Math.max(0, Math.floor(Number(form.rewardPoints) || 0));
      const questRule = form.questRuleMode === 'posts_with_place'
        ? { targetTypes: [], count: questCount, posts: { withPlace: true } }
        : form.questRuleMode === 'posts_any'
          ? { targetTypes: [], count: questCount, posts: {} }
          : { targetTypes: ['spot', 'community', 'fair'], count: questCount };
      const request = adminMode
        ? type === 'spot'
          ? { url: '/api/admin/spots', body: { action: 'create', newSpot: { ...spotBody, image: photos[0], galleryImages: photos, openHours: spotHoursText(spotDetails), price: spotPriceText(spotDetails), bestTime: spotDetails.bestTime.join(' · '), description: spotDescription(spotDetails), highlights: spotDetails.highlights, facilities: spotDetails.facilities, transitInfo: spotDetails.transitInfo, googleMapsUrl: form.pin ? coordinatesMapUrl(form.pin.latitude, form.pin.longitude) : '', publicationStatus: 'published' } } }
          : type === 'challenge'
            ? {
                url: '/api/admin/quests',
                body: {
                  action: 'create',
                  quest: {
                    title: form.title.trim(),
                    badgeLabel: questBadge,
                    targetGoal: questTarget,
                    objective: questTarget,
                    category: form.category,
                    image: form.image,
                    total: questCount,
                    steps: questSteps,
                    startDate: form.startDate,
                    endDate: form.endDate,
                    rewardPoints: questXp,
                    rewardsText: `+${questXp} XP และเหรียญ ${questBadge}`,
                    brandReward: { type: 'hub_central', title: questBadge, shortTitle: `+${questXp} XP`, hubRewardNote: 'เหรียญขึ้นในโปรไฟล์ทันทีที่ทำสำเร็จ' },
                    rule: questRule,
                  },
                },
              }
            : { url: '/api/admin/events', body: { action: 'create', eventData: { ...eventPayload(), approvalStatus: 'approved' } } }
        : type === 'spot'
          ? { url: '/api/spots', body: { ...spotBody, photos, details: spotDetails } }
          : type === 'challenge'
            ? { url: '/api/quests', body: { title: form.title, category: form.category, image: form.image, objective: form.objective, steps: questSteps, total: form.total, withPlace: form.audience === 'public' && form.withPlace, startDate: form.startDate, endDate: form.endDate, badgeLabel: form.badgeLabel, audience: form.audience } }
            : { url: '/api/events', body: { eventData: { ...eventPayload(), ...(type === 'community' ? { teeDetails: teeDetailsOf(form) } : { fairDetails: fairDetailsOf(form) }) } } };
      const res = await fetch(request.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request.body) });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        const message = adminMode && res.status === 401 ? 'เซสชันแอดมินหมดอายุ กรุณาเข้าสู่ระบบใหม่' : (data?.message || data?.error || 'ส่งไม่สำเร็จ ลองใหม่อีกครั้ง');
        // A reason about one field goes back to that field's step and stands beside it (owner 2026-12-04)
        const field = typeof data?.field === 'string' && data.field in form ? (data.field as keyof Form) : null;
        const fieldStep = field && FIELD_STEPS[type] ? FIELD_STEPS[type]?.[field] ?? 2 : null;
        if (field && fieldStep !== null) {
          setErrors({ [field]: message });
          setStep(fieldStep);
          requestAnimationFrame(() => requestAnimationFrame(() => bodyRef.current?.querySelector('[data-field-error]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })));
          return;
        }
        setServerError(message);
        return;
      }
      try {
        sessionStorage.removeItem(draftKey(type));
      } catch {
        // Nothing stored
      }
      if (adminMode) {
        onAdminCreated?.(type === 'challenge' ? `สร้างแบบร่าง "${form.title.trim()}" แล้ว` : `สร้าง "${form.title.trim()}" และเผยแพร่แล้ว`);
        onClose();
        return;
      }
      // A challenge for me or a friend group starts at once: go to its page, where it is shared and posted from
      if (type === 'challenge' && data.quest && data.quest.status !== 'draft') {
        window.dispatchEvent(new Event(SUBMISSION_SENT_EVENT));
        onClose();
        router.push(`/challenges/${encodeURIComponent(data.quest.id)}`);
        return;
      }
      // Waiting for staff: its page is not public yet, so the form says so instead of handing the page a link that 404s
      if (data.event && (data.event as EventItem).approvalStatus === 'pending') {
        void activityActions.refresh();
        window.dispatchEvent(new Event(SUBMISSION_SENT_EVENT));
        setSent({ title: form.title.trim(), notifies: true });
      } else if (data.event) {
        const saved = data.event as EventItem;
        try {
          // Older pages still look here to recognise events this browser created
          const created = JSON.parse(localStorage.getItem('user_created_events') || '[]');
          localStorage.setItem('user_created_events', JSON.stringify([saved, ...created]));
        } catch {
          // Storage is unavailable
        }
        void activityActions.refresh();
        onCreateSuccess(saved);
        onClose();
      } else {
        window.dispatchEvent(new Event(SUBMISSION_SENT_EVENT));
        setSent({ title: form.title.trim() });
      }
    } catch {
      setServerError('เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง');
    } finally {
      setIsSubmitting(false);
    }
  };

  /* ---------- pieces shared by the forms ---------- */
  const titleField = (label: string, placeholder: string) => (
    <Field label={label} htmlFor={id('title')} error={errors.title}>
      <input id={id('title')} data-autofocus value={form.title} maxLength={100} onChange={(e) => set('title', e.target.value)} placeholder={placeholder} className={inputClass(Boolean(errors.title))} />
    </Field>
  );

  const { communityCategories: questCategories, fairCategories } = useMasterData();
  // Categories as icon tiles (the owner's drawn icons, as on the list pages' category tabs): easier to scan than a wall of pills
  const categoryTiles = <T extends { id: string; name: string; desc?: string }>(items: T[], selectedId: string, iconOf: (id: string) => CategoryIconComponent | undefined, onPick: (item: T) => void) => (
    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
      {items.map((item) => {
        const selected = selectedId === item.id;
        const Icon = iconOf(item.id);
        return (
          <button key={item.id} type="button" aria-pressed={selected} title={item.desc} onClick={() => onPick(item)}
            className={`relative flex flex-col items-center justify-start gap-1.5 px-1.5 pt-3 pb-2.5 rounded-2xl border text-center cursor-pointer transition-colors ${selected ? 'border-[#2563EB] bg-[#EFF6FF] ring-1 ring-[#2563EB]' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'}`}>
            {Icon ? <Icon className="w-9 h-9" aria-hidden="true" /> : <span className="w-9 h-9" aria-hidden="true" />}
            <span className={`text-xs leading-snug ${selected ? 'font-bold text-[#1D4ED8]' : 'font-semibold text-slate-700'}`}>{item.name}</span>
            {selected && (
              <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#2563EB] text-white flex items-center justify-center" aria-hidden="true">
                <Check className="w-3 h-3" strokeWidth={3} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  const questCategoryField = (
    <Field label="หมวด">
      {categoryTiles(questCategories, form.category as string, meetupCategoryIcon, (item) => {
        set('category', item.id as Category);
        if (CHALLENGE_PRESET_URL_SET.has(form.image)) {
          set('image', challengeCategoryCover(item.id));
        }
      })}
    </Field>
  );
  const spotCategoryField = (
    <Field label="ประเภทสถานที่" error={errors.spotCategory}>
      {categoryTiles(SPOT_CATEGORY_OPTIONS.map((option) => ({ id: option.id as string, name: option.label })), form.spotCategory, placeTypeIcon, (item) => set('spotCategory', item.id))}
    </Field>
  );

  // A meetup picks one of the categories, most popular first; the mood behind it is set from it but not shown
  // (owner 2026-10-25: kept for grouping later, not a choice members make)
  // What the name is about comes first and the rest wait behind "ดูทั้งหมด"; the member still taps one
  const guessed = form.title.trim().length >= 3 ? getCommunityEventCategory({ title: form.title }) : '';
  const inFront = (item: { id: string }) => (item.id === form.lifestyleCategory ? 2 : item.id === guessed ? 1 : 0);
  const shownTeeCategories = allCategories ? questCategories : [...questCategories].sort((a, b) => inFront(b) - inFront(a)).slice(0, 6);
  const categoryField = (
    <Field label="หมวด" hint="คนที่ชอบแบบเดียวกันจะเจอตี้ของคุณจากหมวดนี้" error={errors.lifestyleCategory ?? (form.lifestyleCategory === NIGHTLIFE_CATEGORY ? nightlifeAgeMessage(member?.birthYear) ?? undefined : undefined)}>
      {categoryTiles(shownTeeCategories, form.lifestyleCategory, meetupCategoryIcon, (item) => {
        // The questions of step 3 belong to the category
        patch({ lifestyleCategory: item.id, category: item.coreMood, ...(item.id !== form.lifestyleCategory && { answers: {} }) });
        // While the cover is still a system default, switch it to match the chosen meetup category
        if (COMMUNITY_PRESET_URL_SET.has(form.image)) {
          set('image', communityCategoryCover(item.id, item.coreMood));
        }
      })}
      {shownTeeCategories.length < questCategories.length && (
        <button type="button" onClick={() => setAllCategories(true)} className="mt-1 min-h-11 text-sm font-bold text-[#2563EB] hover:underline cursor-pointer">ดูทั้งหมด {questCategories.length} หมวด</button>
      )}
    </Field>
  );
  const fairCategoryField = (
    <Field label="ประเภทงาน" error={errors.fairCategory}>
      {categoryTiles(fairCategories, form.fairCategory, fairCategoryIcon, (item) => set('fairCategory', item.id))}
    </Field>
  );

  const visiblePresets = (() => {
    if (type !== 'community' && type !== 'challenge') return [];
    const base = PRESET_IMAGES[type];
    if (type === 'challenge') {
      const catId = form.category as string;
      const catUrl = CHALLENGE_CATEGORY_COVERS[catId];
      if (!catUrl) return base;
      const catName = questCategories.find((item) => item.id === catId)?.name ?? 'ประจำหมวด';
      const extras = base.filter((p) => p.url !== catUrl);
      return [{ label: catName, url: catUrl }, ...extras].slice(0, 6);
    }
    if (type !== 'community' || !form.lifestyleCategory) return base;
    const catUrls = communityCategoryCovers(form.lifestyleCategory);
    const catName = questCategories.find((item) => item.id === form.lifestyleCategory)?.name ?? 'ประจำหมวด';
    const catItems = catUrls.map((url, idx) => ({ label: idx === 0 ? catName : `${catName} (แบบที่ ${idx + 1})`, url }));
    const extras = base.filter((p) => !catUrls.includes(p.url));
    return [...catItems, ...extras].slice(0, 6);
  })();

  const imageField = type && (
    <Field label="รูปปก" error={uploadError ?? undefined}>
      <div className="space-y-4">
        {/* Your own picture first, the samples beside it on one row */}
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="inline-flex items-center gap-2 h-12 px-4 mr-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold cursor-pointer whitespace-nowrap">
            <Upload className="w-4 h-4" aria-hidden="true" />
            {isUploading ? 'กำลังอัปโหลด…' : 'อัปโหลดรูป'}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" disabled={isUploading} onChange={handleUpload} />
          </label>
          {visiblePresets.map((preset) => (
            <button key={preset.url} type="button" aria-pressed={form.image === preset.url} aria-label={`ใช้รูป${preset.label}`} onClick={() => set('image', preset.url)}
              className={`w-12 aspect-square rounded-xl overflow-hidden border-2 cursor-pointer ${form.image === preset.url ? 'border-[#2563EB]' : 'border-transparent hover:border-slate-300'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preset.url} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
        <CoverPreview type={type} image={form.image} title={form.title} busy={isUploading} />
      </div>
    </Field>
  );

  /** Fills the challenge form from an idea; the member still picks who sees it and can change everything */
  const pickChallengeIdea = (idea: ChallengeIdea) => {
    setForm((prev) => ({
      ...prev,
      title: idea.title,
      category: idea.category as Category,
      image: CHALLENGE_PRESET_URL_SET.has(prev.image) ? challengeCategoryCover(idea.category) : prev.image,
      objective: idea.objective,
      steps: [...idea.steps],
      total: idea.total,
      badgeLabel: idea.badgeLabel,
      startDate: questStart,
      endDate: isoAfter(questStart, idea.days - 1),
    }));
    setErrors({});
  };
  const challengeIdeaRow = (
    <section aria-labelledby={id('challenge-ideas')}>
      <h3 id={id('challenge-ideas')} className="text-sm font-bold text-slate-900">ไม่รู้จะตั้งชาเลนจ์อะไร เริ่มจากไอเดียนี้ได้เลย</h3>
      <p className="mt-0.5 text-xs text-slate-600">กดไอเดียที่ชอบ ฟอร์มจะกรอกไว้ให้ แก้ได้ทุกช่อง</p>
      <ul className="mt-2 flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1">
        {CHALLENGE_IDEAS.map((idea) => (
          <li key={idea.id} className="shrink-0 w-[168px]">
            <button
              type="button"
              onClick={() => pickChallengeIdea(idea)}
              aria-pressed={form.title === idea.title}
              className={`w-full h-full text-left rounded-2xl p-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${form.title === idea.title ? 'bg-[#FFE9DC] ring-1 ring-[#F26430]' : 'bg-[#FFF4EE] hover:bg-[#FFE9DC]'}`}
            >
              <span className="block text-sm font-bold leading-snug text-slate-900 line-clamp-2">{idea.title}</span>
              <span className="mt-1 block text-xs text-slate-600 tabular-nums">{idea.hint}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
  const AUDIENCES: { id: Form['audience']; label: string; note: string }[] = [
    { id: 'me', label: 'ส่วนตัว', note: 'เห็นเฉพาะคุณ เริ่มได้ทันที' },
    { id: 'friends', label: 'กลุ่มเพื่อน', note: 'ชวนเพื่อนด้วยลิงก์ เริ่มได้ทันที' },
    { id: 'public', label: 'สาธารณะ', note: 'ทุกคนเห็น ทีมงานตรวจก่อนขึ้น' },
  ];
  const audienceField = (
    <Field label="ใครเห็นชาเลนจ์นี้" htmlFor={id('audience-friends')}>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="ใครเห็นชาเลนจ์นี้">
        {AUDIENCES.map((option) => (
          <button
            key={option.id}
            id={id(`audience-${option.id}`)}
            type="button"
            role="radio"
            aria-checked={form.audience === option.id}
            onClick={() => set('audience', option.id)}
            className={`min-h-16 rounded-2xl border p-2.5 text-left cursor-pointer transition-colors ${form.audience === option.id ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
          >
            <span className="block text-sm font-bold text-slate-900">{option.label}</span>
            <span className="mt-0.5 block text-[11px] leading-snug text-slate-600">{option.note}</span>
          </button>
        ))}
      </div>
    </Field>
  );

  const staffQuestFields = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <Field label="คะแนน XP ที่ได้รับ" htmlFor={id('rewardPoints')}>
        <input id={id('rewardPoints')} type="number" inputMode="numeric" min={0} max={5000} value={form.rewardPoints} onChange={(e) => set('rewardPoints', Number(e.target.value))} className={inputClass()} />
      </Field>
      <Field label="วิธีนับผลอัตโนมัติ" htmlFor={id('questRuleMode')}>
        <select id={id('questRuleMode')} value={form.questRuleMode} onChange={(e) => set('questRuleMode', e.target.value as Form['questRuleMode'])} className={inputClass()}>
          <option value="posts_with_place">โพสต์โมเมนต์ที่ปักชื่อสถานที่</option>
          <option value="posts_any">โพสต์โมเมนต์ทั่วไป</option>
          <option value="visits">เช็กอินที่สถานที่ / ตี้ / อีเวนต์</option>
        </select>
      </Field>
    </div>
  );

  /* ---------- the steps of each type ---------- */
  const renderStep = () => {
    if (!type) return null;
    if (type === 'spot' && step === 0) return <SpotWhere form={form} patch={patch} errors={errors}>{spotCategoryField}</SpotWhere>;
    if (type === 'spot' && step === 1) return <SpotStory form={form} patch={patch} errors={errors} onBusy={setIsUploading} />;
    if (type === 'spot' && step === 2) return <SpotPractical form={form} patch={patch} errors={errors} />;
    if (type === 'fair' && step === 0) return <FairWhat form={form} patch={patch} errors={errors} onBusy={setIsUploading}>{fairCategoryField}</FairWhat>;
    if (type === 'fair' && step === 1) return <FairWhereWhen form={form} patch={patch} errors={errors} minDate={minDate} />;
    if (type === 'fair' && step === 2) return <FairStory form={form} patch={patch} errors={errors} />;
    if (type === 'challenge' && step === 0) {
      return (
        <QuestWhat form={form} patch={patch} errors={errors} firstDay={questStart} ideas={!adminMode && challengeIdeaRow} category={questCategoryField} cover={<>{imageField}{!adminMode && audienceField}</>} staff={adminMode && staffQuestFields} />
      );
    }
    if (step === 0) {
      return (
        <>
          {titleField('ชื่อตี้', 'เช่น วิ่งเช้าสวนเบญจกิติ')}
          {categoryField}
          {imageField}
        </>
      );
    }

    if (step === 1 && type === 'community') return <TeeWhereWhen form={form} patch={patch} errors={errors} minDate={minDate} maxDate={maxDate} platforms={PLATFORMS} />;

    if (step === 2 && type === 'community') return <TeeStory form={form} patch={patch} errors={errors} />;

    /* ---------- review ---------- */
    return (
      <>
        {type === 'community' && (
          <TeeReview form={form} dateText={`${dateText}${form.scheduleType === 'recurring' && form.repeatUntil ? ` ถึง ${formatThaiDateBE(form.repeatUntil)}` : ''}`} hostName={adminMode ? 'ทีม Chillwaa' : userProfile.name} platform={PLATFORMS.find((item) => item.id === form.onlinePlatform)?.label ?? ''} isOwnPhoto={!COMMUNITY_PRESET_URL_SET.has(form.image) && !(seed.idea && form.image === teeIdeaCover(seed.idea))} goTo={setStep} />
        )}
        {type === 'spot' && <SpotReview form={form} goTo={setStep} />}
        {type === 'fair' && <FairReview form={form} goTo={setStep} />}
        {type === 'challenge' && <QuestReview form={form} isOwnPhoto={!CHALLENGE_PRESET_URL_SET.has(form.image)} creator={adminMode ? 'ทีม Chillwaa' : userProfile.name} points={adminMode ? form.rewardPoints : 0} goTo={setStep} />}

        <div data-agreement>
          <label className={`flex items-start gap-3 p-4 rounded-2xl border cursor-pointer ${agreeMissed ? 'border-rose-400 bg-rose-50/40' : 'border-slate-200'}`}>
            <input type="checkbox" checked={accepted} onChange={(e) => { setAccepted(e.target.checked); setAgreeMissed(false); setServerError(null); }} className="mt-0.5 w-5 h-5 shrink-0 accent-[#2563EB]" />
            <span className="text-sm font-medium text-slate-700 leading-relaxed">
              {type === 'spot'
                ? 'ฉันเคยไปที่นี่จริง รูปทั้งหมดฉันถ่ายเองและให้ Chillwaa ใช้แสดงได้ และไม่ใช่การโฆษณาแอบแฝง'
                : type === 'fair'
                  ? 'ข้อมูลนี้เป็นความจริง ฉันเป็นผู้จัดงานหรือได้รับอนุญาตให้ลงประกาศ และราคากับลิงก์ตรงกับของผู้จัดงาน'
                  : type === 'challenge'
                    ? 'ชาเลนจ์นี้ทำได้จริงและปลอดภัย ไม่ขายของ ไม่ชวนลงทุน และเป็นไปตามคำมั่นของคอมมูนิตี้'
                    : 'ข้อมูลนี้เป็นความจริง ตี้นัดในที่สาธารณะ ไม่ขายของ ไม่ชวนลงทุน และเป็นไปตามคำมั่นของคอมมูนิตี้'}
            </span>
          </label>
          {agreeMissed && <p role="alert" className="mt-2 text-sm font-bold text-rose-600">ติ๊กยอมรับข้อตกลงก่อนส่งนะ</p>}
        </div>
      </>
    );
  };

  /* ---------- screens ---------- */
  if (sent) {
    return (
      <DialogShell onClose={onClose} size="sm" title="ส่งให้ทีมงานแล้ว" subtitle={`"${sent.title}" จะขึ้นบนเว็บเมื่อทีมงานตรวจผ่าน โดยปกติใช้เวลา 1-3 วัน${sent.notifies ? ' ตรวจเสร็จแล้วจะแจ้งที่กระดิ่งนะ' : ''}`}>
        <div className="flex justify-center">
          <button type="button" data-autofocus onClick={onClose} className={dialogButton.primary}>เข้าใจแล้ว</button>
        </div>
      </DialogShell>
    );
  }

  // Everything but a place suggestion waits for the organizer check, before any typing goes to waste
  const organizerGate = isLoaded && type !== 'spot' && member?.trust?.organizerNeeds;
  if (type && organizerGate) {
    // A ตี้ comes back to /community?create=1, which opens this form again after the email link
    return <OrganizerGateDialog need={organizerGate} member={member} onClose={onClose} returnTo={type === 'community' ? '/community?create=1' : undefined} />;
  }

  if (!type || !info) {
    const options: Array<{ id: CreationEntityType; note: string; locked?: boolean }> = [
      { id: 'community', note: isApprovedHost ? 'เผยแพร่ทันที' : 'ทีมงานตรวจก่อนเผยแพร่' },
      { id: 'fair', note: canCreateFair ? 'ทีมงานตรวจก่อนเผยแพร่' : 'สำหรับผู้จัดงานและเจ้าของพื้นที่ที่อนุมัติแล้ว', locked: !canCreateFair },
      { id: 'spot', note: 'ทีมงานตรวจก่อนเผยแพร่' },
      { id: 'challenge', note: 'ส่วนตัวหรือกับเพื่อนเริ่มได้ทันที สาธารณะทีมงานตรวจก่อน' },
    ];
    return (
      <DialogShell onClose={onClose} size="md" bare labelledBy={titleId}>
        <header className="px-5 sm:px-8 pt-6 sm:pt-8 pb-4 shrink-0">
          <h2 id={titleId} className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 pr-12">อยากสร้างอะไร</h2>
          <p className="mt-1 text-sm font-medium text-slate-500">เลือกหนึ่งอย่าง แล้วกรอกทีละขั้นสั้นๆ</p>
        </header>
        <div className="px-5 sm:px-8 pb-6 sm:pb-8 overflow-y-auto flex-1 space-y-2.5">
          {isLoaded && !canCreate && (
            <div role="alert" className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm font-medium text-amber-900 leading-relaxed">
              {member ? `${member.trust.identityConfirmed ? 'รับคำมั่นของคอมมูนิตี้' : 'ยืนยันอีเมลและรับคำมั่นของคอมมูนิตี้'}ก่อน จึงจะสร้างได้ ` : 'เข้าสู่ระบบก่อน จึงจะสร้างได้ '}
              <a href={member ? '/profile/settings#trust' : '/login'} className="font-bold underline whitespace-nowrap">{member ? 'ไปที่ตั้งค่าบัญชี' : 'เข้าสู่ระบบ'}</a>
            </div>
          )}
          {options.filter((option) => !kinds || kinds.includes(option.id)).map((option) => {
            const item = TYPE_INFO[option.id];
            const Icon = item.icon;
            const disabled = option.locked || !canCreate;
            return (
              <button key={option.id} type="button" disabled={disabled} onClick={() => openType(option.id)}
                className={`w-full flex items-center gap-3.5 p-4 rounded-2xl border text-left transition-colors ${disabled ? 'border-slate-200 bg-slate-50 cursor-not-allowed' : 'border-slate-300 hover:border-[#2563EB] hover:bg-blue-50/40 cursor-pointer'}`}>
                <span className={`w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center ${disabled ? 'bg-slate-100 text-slate-400' : 'bg-blue-50 text-[#2563EB]'}`}>
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-base font-bold ${disabled ? 'text-slate-500' : 'text-slate-900'}`}>{item.title}</span>
                  <span className="block text-sm font-medium text-slate-500 leading-snug">{item.text}</span>
                  <span className="block mt-1 text-xs font-bold text-slate-500">{option.note}</span>
                </span>
                {option.locked ? <Lock className="w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" /> : <ChevronRight className="w-5 h-5 shrink-0 text-slate-400" aria-hidden="true" />}
              </button>
            );
          })}
          {canCreate && (!isHost || !canCreateFair) && (
            <p className="pt-2 text-sm font-medium text-slate-500 leading-relaxed">
              {!isHost && !canCreateFair ? 'อยากให้ตี้เผยแพร่ทันที หรืออยากลงอีเวนต์ ' : 'อยากลงอีเวนต์ '}
              <a href="/profile/settings#host" className="font-bold text-[#2563EB] hover:underline whitespace-nowrap">ส่งคำขอที่ตั้งค่าบัญชี</a>
            </p>
          )}
        </div>
      </DialogShell>
    );
  }

  // A member's challenge starts with who it is for (owner 2026-11-26): ส่วนตัว, ทำกับเพื่อน or สาธารณะ, then the form
  if (type === 'challenge' && !adminMode && !audiencePicked) {
    const choices: { id: Form['audience']; label: string; note: string; Icon: typeof Lock }[] = [
      { id: 'me', label: 'ส่วนตัว', note: 'ทำคนเดียว เห็นเฉพาะคุณ เริ่มได้ทันที', Icon: Lock },
      { id: 'friends', label: 'ทำกับเพื่อน', note: 'ชวนเพื่อนด้วยลิงก์ เริ่มได้ทันที', Icon: Users },
      { id: 'public', label: 'สาธารณะ', note: 'ทุกคนเห็นและร่วมได้ ทีมงานตรวจก่อนขึ้น', Icon: Globe },
    ];
    return (
      <DialogShell onClose={onClose} title="สร้างชาเลนจ์แบบไหน" size="sm" focusField={false}>
        <p className="-mt-2 text-sm text-slate-500">เลือกก่อนว่าใครทำด้วย แล้วค่อยกรอกรายละเอียด เปลี่ยนทีหลังได้ในฟอร์ม</p>
        <ul className="mt-4 space-y-2.5">
          {choices.map(({ id: choice, label, note, Icon }) => (
            <li key={choice}>
              <button
                type="button"
                onClick={() => {
                  set('audience', choice);
                  setAudiencePicked(true);
                }}
                className="w-full flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 text-left cursor-pointer transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#F3EEFF] text-[#7C3AED]">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-bold text-slate-900">{label}</span>
                  <span className="mt-0.5 block text-sm text-slate-500">{note}</span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </DialogShell>
    );
  }

  const isReview = step === lastStep;
  return (
    <DialogShell onClose={onClose} size="lg" bare labelledBy={titleId}>
      <header className="px-5 sm:px-8 pt-6 sm:pt-7 pb-4 border-b border-slate-100 shrink-0">
        <p className="text-xs font-bold text-slate-500">{info.title} · ขั้นที่ {step + 1} จาก {info.steps.length}</p>
        <h2 id={titleId} className="mt-0.5 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 pr-12">{info.steps[step]}</h2>
        <div className="mt-3 flex gap-1.5" aria-hidden="true">
          {info.steps.map((label, index) => <span key={label} className={`h-1.5 flex-1 rounded-full ${index <= step ? 'bg-[#2563EB]' : 'bg-slate-200'}`} />)}
        </div>
      </header>

      <div ref={bodyRef} className="px-5 sm:px-8 py-5 overflow-y-auto flex-1 space-y-5">
        {seed.idea && !restored && step === 0 && (
          <p className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-700 leading-relaxed">
            เริ่มจากไอเดีย &ldquo;{seed.idea.title}&rdquo; แล้ว แก้ได้ทุกช่อง เหลือเลือกวันกับที่นัด
          </p>
        )}
        {restored && step === 0 && (
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
            <p className="text-sm font-medium text-slate-700">นำข้อมูลที่กรอกค้างไว้กลับมาให้แล้ว</p>
            <button type="button" onClick={startOver} className="text-sm font-bold text-[#2563EB] hover:underline cursor-pointer whitespace-nowrap">เริ่มใหม่</button>
          </div>
        )}
        {isReview && (
          <p className="text-sm font-medium text-slate-600 leading-relaxed">
            {startsNow ? 'ดูอีกครั้ง กดแล้วชาเลนจ์เริ่มได้ทันที' : publishesNow ? 'ดูอีกครั้ง กดเผยแพร่แล้วจะขึ้นบนเว็บทันที' : 'ตรวจอีกครั้งก่อนส่ง ทีมงานจะตรวจแล้วจึงเผยแพร่ โดยปกติใช้เวลา 1-3 วัน'}
          </p>
        )}
        {type === 'community' && step < 2 && <CreateStepGuide step={step} open={guideOpen} onToggle={setGuideOpen} />}
        {renderStep()}
        {serverError && <div role="alert" className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-sm font-bold text-rose-700">{serverError}</div>}
      </div>

      <footer className="px-5 sm:px-8 py-4 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
        <button type="button" onClick={goBack} className={`${dialogButton.quiet} !px-5`}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> {step === 0 && startType ? 'ยกเลิก' : 'ย้อนกลับ'}
        </button>
        {isReview ? (
          <button type="button" onClick={submit} disabled={isSubmitting} className={dialogButton.primary}>
            {isSubmitting ? <><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> กำลังส่ง…</> : startsNow ? 'เริ่มชาเลนจ์' : publishesNow ? 'เผยแพร่' : 'ส่งให้ทีมงานตรวจ'}
          </button>
        ) : (
          <button type="button" onClick={goNext} disabled={isUploading} className={dialogButton.primary}>
            ถัดไป <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </footer>
    </DialogShell>
  );
}
