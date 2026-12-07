import type { EventItem } from '@/data/mockData';
import { containsContactInfo, containsPrivateContact } from '../contactInfo';
import { isThaiCoordinate } from '../contentQuality';
import { meetupTimes } from '../dateUtils';
import { db } from '../db';
import { getMasterData } from '../masterDataStore';
import { MemberAuthError } from '../members/accounts';
import { areaAt, type PlaceArea } from '../placeArea';
import { bangkokDay } from './questPlan';
import { fairDatesProblem, fairDateText, fairDescription, fairLinkProblem, fairOrganizerProblem, fairPriceText, fairProblems, fairTitleProblem, fairVenueTag, readFairDetails } from '../fairForm';
import { ownUploadFolder } from '../media/ownMedia';
import { readTeeDetails, TEE_LIMITS, teeDescription, teeExtraProblem, teeMeetingPointProblem, teeMissingAnswer, teeOverviewProblem, teeTitleProblem } from '../teeForm';

/**
 * The server's side of the ตี้ standard (lib/teeForm.ts): a member's ตี้ that does not meet it is refused with the reason,
 * never saved for staff to finish (owner 2026-12-04). Spot Buddy trips have their own form and rules (spotTrips.ts).
 */
// ield names the form field the reason belongs to (the create form's own keys), so the form opens that step and
// shows it beside the field (FLOW_REVIEW 9.2)
const refuse = (message: string, field?: string): never => {
  throw new MemberAuthError(message, 400, field);
};
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const SUITS = ['isSoloFriendly', 'isBeginnerFriendly', 'isIntrovertFriendly', 'canBringFriend', 'isEnglishFriendly', 'isPetFriendly', 'isKidFriendly'] as const;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Every text a visitor reads on the page, kept apart so two numbers side by side do not read as a phone number,
 * each with the create form's field it was typed in
 */
function textsOf(event: Partial<EventItem>): [string, unknown][] {
  const fair = event.eventType === 'public_venue';
  return [
    ['title', event.title],
    ['description', (event.description ?? '').replace(/<[^<>]+>/g, ' | ')],
    ['locationName', event.location],
    ['meetingPoint', event.meetingPoint],
    ['transportation', event.transportation],
    [fair ? 'ticketMode' : 'costMode', event.price],
    ['district', event.zone],
    ...(Array.isArray(event.whatToBring) ? event.whatToBring : []).map((item): [string, unknown] => ['whatToBring', item]),
    ...(Array.isArray(event.itinerary) ? event.itinerary : []).map((row): [string, unknown] => ['itinerary', row?.title]),
  ];
}

/** Phone numbers and LINE ids are refused in both; links only in a ตี้ (an อีเวนต์ may name its official pages in the text) */
export function refuseContactInfo(event: Partial<EventItem>): void {
  const has = event.eventType === 'public_venue' ? containsPrivateContact : containsContactInfo;
  const found = textsOf(event).find(([, value]) => typeof value === 'string' && has(value));
  if (found) {
    refuse(event.eventType === 'public_venue' ? 'เอาเบอร์มือถือหรือไอดีไลน์ออกก่อนนะ ใส่ลิงก์ทางการของงานแทนได้' : 'เอาเบอร์โทร ไลน์ หรือลิงก์ออกก่อนนะ คุยกันในแชตกลุ่มของตี้ได้เลย', found[0]);
  }
}

/** A pin on land in Thailand, with the province it is in. Also for places and อีเวนต์ */
export async function checkedPin(input: { latitude?: unknown; longitude?: unknown; province?: unknown }): Promise<{ latitude: number; longitude: number; province: string }> {
  const latitude = Number(input.latitude);
  const longitude = Number(input.longitude);
  if (!isThaiCoordinate(latitude, longitude)) return refuse('เลือกสถานที่จากรายการ หรือปักหมุดบนแผนที่ก่อนนะ', 'locationName');
  let area: PlaceArea | null = null;
  try {
    area = await areaAt(latitude, longitude);
    if (!area) refuse('หมุดไม่ได้อยู่บนพื้นที่ในไทย ขยับหมุดให้ตรงกับสถานที่ก่อนนะ', 'locationName');
  } catch (error) {
    if (error instanceof MemberAuthError) throw error;
    // The map service is down: the pin is inside Thailand, so the province the form read from it stands
    console.warn('[tee] pin area not checked:', error);
  }
  const province = area?.province ?? text(input.province, 60);
  if (!province) refuse('อ่านจังหวัดจากหมุดไม่ได้ ลองอีกครั้งนะ', 'locationName');
  return { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)), province };
}

/** Where a ตี้ meets: a place of ours brings its own pin; any other needs a pin on land, and its province comes from the pin */
export async function checkedTeePlace(input: { placeId?: unknown; latitude?: unknown; longitude?: unknown; province?: unknown }): Promise<Pick<EventItem, 'placeId' | 'placeTitle' | 'latitude' | 'longitude' | 'province'>> {
  const placeId = text(input.placeId, 80);
  const place = placeId ? await db.findSpotById(placeId) : null;
  const ours = place && place.publicationStatus !== 'draft' ? place : null;
  if (ours && isThaiCoordinate(Number(ours.latitude), Number(ours.longitude))) {
    return { placeId: ours.id, placeTitle: ours.title, latitude: ours.latitude, longitude: ours.longitude, province: ours.province };
  }
  const pin = await checkedPin(input);
  return { placeId: ours?.id, placeTitle: ours?.title, ...pin, province: ours?.province ?? pin.province };
}

/** Checks a new ตี้ from a member and returns the fields the server writes itself */
export async function prepareTee(event: Record<string, unknown>): Promise<Partial<EventItem>> {
  const stop = (problem: string | null | undefined, field: string) => { if (problem) refuse(problem, field); };
  const details = readTeeDetails(event.teeDetails);
  // A page opened before this version sends none
  if (!details) return refuse('ฟอร์มตั้งตี้มีเวอร์ชันใหม่แล้ว โหลดหน้านี้ใหม่แล้วลองอีกครั้งนะ');
  const category = text(event.lifestyleCategory, 60);
  if (!category) refuse('เลือกหมวดตี้ก่อนนะ', 'lifestyleCategory');
  stop(teeTitleProblem(text(event.title, 200)), 'title');
  stop(teeOverviewProblem(details.overview), 'description');
  const missing = teeMissingAnswer(category, details.answers);
  if (missing) refuse(`ตอบคำถาม "${missing.ask}" ก่อนนะ`, 'answers');
  stop(teeExtraProblem(details.takeaway), 'takeaway');
  stop(teeExtraProblem(details.goodFor), 'goodFor');
  stop(teeExtraProblem(details.knowBefore), 'knowBefore');
  stop(teeExtraProblem(text(event.transportation, 120)), 'transportation');
  if (!SUITS.some((key) => event[key] === true)) refuse('เลือกว่าตี้นี้เหมาะกับใครอย่างน้อย 1 ข้อ', 'isSoloFriendly');
  if (!text(event.price, 60)) refuse('บอกค่าใช้จ่ายก่อนนะ', 'costMode');

  const people = Number(event.maxParticipants);
  if (!Number.isInteger(people) || people < 2 || people > 15) refuse('รับได้ 2 ถึง 15 คนนะ', 'maxParticipants');

  if (event.scheduleType !== 'recurring') {
    const times = meetupTimes({ eventType: 'community', date: text(event.date, 40), time: text(event.time, 40) });
    if (!times || times.start <= Date.now()) refuse('เลือกวันและเวลาที่ยังมาไม่ถึงนะ', 'date');
    else if (times.start > Date.now() + (TEE_LIMITS.daysAhead + 1) * 24 * 60 * 60 * 1000) refuse('เลือกวันภายใน 6 เดือนนี้นะ', 'date');
  }

  const itinerary = (Array.isArray(event.itinerary) ? event.itinerary : [])
    .map((row: { time?: unknown; title?: unknown } | null) => ({ time: text(row?.time, 5), title: text(row?.title, 80) }))
    .filter((row) => CLOCK.test(row.time) && row.title)
    .slice(0, 8);
  const whatToBring = (Array.isArray(event.whatToBring) ? event.whatToBring : []).map((item) => text(item, 60)).filter(Boolean).slice(0, 8);
  const written = { description: teeDescription(details, category), itinerary, whatToBring };

  if (event.locationType === 'online') return { ...written, latitude: undefined, longitude: undefined, placeId: undefined, placeTitle: undefined };
  const place = await checkedTeePlace(event);
  stop(teeMeetingPointProblem(text(event.meetingPoint, 100), place.placeTitle ?? text(event.location, 200).split('(จุดนัดพบ:')[0].trim()), 'meetingPoint');
  return { ...written, ...place, meetingPoint: text(event.meetingPoint, 100) };
}

/** Checks a new อีเวนต์ from an approved organizer (lib/fairForm.ts) and returns the fields the server writes itself */
export async function prepareFair(event: Record<string, unknown>): Promise<Partial<EventItem>> {
  const stop = (problem: string | null | undefined, field: string) => { if (problem) refuse(problem, field); };
  const details = readFairDetails(event.fairDetails);
  if (!details) return refuse('ฟอร์มลงอีเวนต์มีเวอร์ชันใหม่แล้ว โหลดหน้านี้ใหม่แล้วลองอีกครั้งนะ');
  const link = text(event.externalUrl, 300);
  const image = text(event.image, 500);
  stop(fairTitleProblem(text(event.title, 200)), 'title');
  const category = text(event.fairCategory, 60);
  if (!getMasterData().fairCategories.some((item) => item.active && item.id === category)) refuse('เลือกประเภทงานก่อนนะ', 'fairCategory');
  stop(fairOrganizerProblem(text(event.hostName, 80)), 'organizer');
  // A stock picture says nothing about this อีเวนต์, and a picture on another site can change or go away
  if (!ownUploadFolder(image)) refuse('อัปโหลดโปสเตอร์หรือรูปของงานก่อนนะ', 'photos');
  const dates = fairDatesProblem(details.startDate, details.endDate, bangkokDay());
  stop(dates.startDate, 'startDate');
  stop(dates.endDate, 'endDate');
  // fairDetails' names to the form's
  const formField: Record<string, string> = { openTime: 'startTime', closeTime: 'endTime', hall: 'hall', story: 'description', highlights: 'highlights', goodFor: 'goodForPicks', entryInfo: 'knowBefore', tickets: 'ticketMode' };
  Object.entries(fairProblems(details)).forEach(([key, problem]) => stop(problem, formField[key] ?? key));
  stop(fairLinkProblem(link), 'ticketUrl');
  const place = text(event.location, 100);
  if (place.length < 3) refuse('เลือกสถานที่จัดงานก่อนนะ', 'locationName');
  const { latitude, longitude, province } = await checkedPin(event);
  const itinerary = (Array.isArray(event.itinerary) ? event.itinerary : [])
    .map((row: { time?: unknown; title?: unknown } | null) => ({ time: text(row?.time, 5), title: text(row?.title, 80) }))
    .filter((row) => CLOCK.test(row.time) && row.title)
    .slice(0, 8);
  return {
    description: fairDescription(details),
    price: fairPriceText(details),
    date: fairDateText(details.startDate, details.endDate),
    time: `${details.openTime} - ${details.closeTime} น.`,
    location: [place, details.hall].filter(Boolean).join(' · '),
    venueTag: fairVenueTag(place),
    externalUrl: link,
    itinerary, latitude, longitude, province,
  };
}
