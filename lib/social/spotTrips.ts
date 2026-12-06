import type { EventItem } from '@/data/mockData';
import type { LifestyleSpotItem } from '@/data/spotsData';
import { db } from '../db';
import { formatThaiDateBE, isEventEnded } from '../dateUtils';
import { MemberAuthError } from '../members/accounts';
import { hasOpenRisk } from '../members/trust';
import type { Member } from '../members/types';
import {
  MAX_OPEN_SPOT_TRIPS, SPOT_TRIP_MEETING_POINTS, SPOT_TRIP_MIN_PEOPLE, SPOT_TRIP_TRANSPORT, spotTripProblems,
} from '../spotTripRules';
import { bangkokDay } from './questPlan';
import { visitsOf } from './visits';

/**
 * Spot Buddy trips: a member invites others to a place from the Spots pillar.
 * Meeting strangers away from a public event is the riskiest thing the platform allows,
 * so the rules live here and the server applies them; the form only mirrors them.
 */
const TIME_RANGE = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/;

const hostOf = (event: EventItem) => (event as { createdByMemberId?: string }).createdByMemberId;

/** Staff opened the place for meet-ups; nightlife venues and hidden drafts never qualify */
export function spotAllowsMeetups(spot: Pick<LifestyleSpotItem, 'meetupAllowed' | 'category' | 'publicationStatus'>): boolean {
  return spot.meetupAllowed === true && spot.category !== 'bar' && spot.publicationStatus !== 'draft';
}

async function openTripsOf(memberId: string): Promise<number> {
  return (await db.listAllEvents()).filter((ev) => ev.spotId && hostOf(ev) === memberId && ev.approvalStatus !== 'rejected' && !isEventEnded(ev)).length;
}

/**
 * Has the member really been to a ตี้ or an อีเวนต์ before: a host checked them in at someone else's ตี้, or staff
 * passed a photo moment they posted at a ตี้ or อีเวนต์. A plan for an อีเวนต์ that is over, a meet-up group or a
 * "ไปแล้ว" mark proves nothing, so none of them counts (launch checklist, 2026-11-07).
 */
async function hasAttendedBefore(member: Member): Promise<boolean> {
  for (const visit of await visitsOf(member.id)) {
    if (visit.targetType === 'spot' || visit.pending) continue;
    if (visit.evidence === 'moment') return true;
    if (visit.evidence === 'checkin') {
      const event = await db.findEventById(visit.targetId);
      if (event && hostOf(event) !== member.id) return true;
    }
  }
  return false;
}

/** Whether this member may open a trip right now, with the reason shown to them when they may not */
export async function spotTripHostStatus(member: Member): Promise<{ canHost: boolean; reason?: string }> {
  if (hasOpenRisk(member)) return { canHost: false, reason: 'สิทธิ์ชวนเพื่อนถูกพักไว้ระหว่างที่ทีมงานตรวจสอบบัญชีนี้' };
  if ((await openTripsOf(member.id)) >= MAX_OPEN_SPOT_TRIPS) return { canHost: false, reason: `เปิดทริปค้างไว้ได้ไม่เกิน ${MAX_OPEN_SPOT_TRIPS} ทริป รอให้ทริปเดิมจบก่อนนะ` };
  // Hosts the team approved are already vetted; everyone else joins something first
  if (member.hostApplication?.status !== 'approved' && !(await hasAttendedBefore(member))) {
    return { canHost: false, reason: 'ไปร่วมตี้สักครั้งให้คนจัดเช็กอิน หรือแชร์โมเมนต์จากตี้หรืออีเวนต์ที่ไปมาก่อนนะ แล้วจะชวนเพื่อนไปที่ต่างๆ ได้' };
  }
  return { canHost: true };
}

/**
 * Checks a trip request and returns the fields the server sets itself.
 * The place, meeting point, travel and group size come from here, not from what the form sent.
 */
export async function prepareSpotTrip(member: Member | null, eventData: Record<string, unknown>): Promise<Partial<EventItem>> {
  const spot = typeof eventData.spotId === 'string' ? await db.findSpotById(eventData.spotId) : null;
  if (!spot || spot.publicationStatus === 'draft') throw new MemberAuthError('ไม่พบสถานที่นี้', 404);
  if (!spotAllowsMeetups(spot)) throw new MemberAuthError('สถานที่นี้ยังไม่เปิดให้นัดเจอ', 403);

  if (member) {
    const host = await spotTripHostStatus(member);
    if (!host.canHost) throw new MemberAuthError(host.reason ?? 'ยังชวนเพื่อนไม่ได้', 403);
  }

  // The same standard the form shows field by field (lib/spotTripRules.ts spotTripProblems, FLOW_REVIEW 6.3)
  const date = typeof eventData.date === 'string' ? eventData.date : '';
  const range = TIME_RANGE.exec(typeof eventData.time === 'string' ? eventData.time : '');
  const clock = (h?: string, m?: string) => (h && m ? `${h.padStart(2, '0')}:${m}` : '');
  const input = {
    title: typeof eventData.title === 'string' ? eventData.title : '',
    date,
    startTime: clock(range?.[1], range?.[2]),
    endTime: clock(range?.[3], range?.[4]),
    story: typeof eventData.description === 'string' ? eventData.description.replace(/<[^<>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ') : '',
    maxParticipants: Number(eventData.maxParticipants),
  };
  const problems = spotTripProblems(input, bangkokDay());
  const first = Object.entries(problems)[0];
  if (first) throw new MemberAuthError(first[1] as string);
  const maxParticipants = input.maxParticipants;

  const meetingPoint = SPOT_TRIP_MEETING_POINTS.find((point) => point === eventData.meetingSpot) ?? SPOT_TRIP_MEETING_POINTS[0];

  return {
    eventType: 'community',
    locationType: 'physical',
    scheduleType: 'single',
    // Stored like every other ตี้ ("12 ต.ค. 2569"); the form sends the date input value "2026-10-12"
    date: formatThaiDateBE(date),
    endDate: undefined,
    spotId: spot.id,
    spotTitle: spot.title,
    location: `${spot.title}, ${[spot.district, spot.province].filter(Boolean).join(', ')}`,
    province: spot.province,
    meetingPoint: `${meetingPoint} ${spot.title}`,
    latitude: spot.latitude,
    longitude: spot.longitude,
    transportation: SPOT_TRIP_TRANSPORT,
    contactChannel: undefined,
    maxParticipants,
    minParticipants: SPOT_TRIP_MIN_PEOPLE,
  };
}
