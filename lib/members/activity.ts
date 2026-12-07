import type { EventItem } from '@/data/mockData';
import { db } from '../db';
import { isEventEnded, parseEventDateToTimestamp } from '../dateUtils';
import { myFairGroups } from '../social/fairGroups';
import { addReview, hasReviewed, MAX_REVIEW_LENGTH, reviewedEventIdsOf } from '../social/reviews';
import { MemberAuthError } from './accounts';
import { guardPosting } from './safety';
import { memberRepository } from './index';
import { hasConfirmedIdentity, trustLevel } from './trust';
import { tidyDisplayName } from '../displayName';
import { joinersOf } from '../social/questJoins';
import type { Member } from './types';
import { getCommunityEventCategory } from '@/data/masterHub';
import { nightlifeAgeMessage, NIGHTLIFE_CATEGORY } from './nightlife';
import { genderBlock } from './genderRule';
import { ensureInstance, isSeries, nextDatesOf } from '../social/recurring';
import { heldSeats, leftLineByJoining, moveQueue } from '../social/waitlist';
import { attendanceOf } from '../social/attendance';
import { notifyFriendsGoing, notifyJoined, notifyTeeInviteYes } from '../social/notifications';
import { notificationStore } from '../social/notificationStore';
import { traceAction } from '../social/actionLog';
import { pendingJoinsOf, settlePendingJoins } from '../social/pendingJoins';
import { FAMILY_ALREADY_IN_MESSAGE, familyAlreadyIn } from './subAccounts';

/**
 * What a member does with events and places: join, cancel, save for later.
 * The server is the only source of truth; My Hub and every "join" button read and write through here.
 */
const MAX_SAVED = 500;
const MAX_CANCELLED_HISTORY = 100;

export type JoinStatus = 'joined' | 'already_joined' | 'event_full' | 'event_ended' | 'not_found' | 'not_allowed';

const isCommunity = (event: EventItem) => event.eventType !== 'public_venue';

export function nightlifeAgeBlock(member: Member, event: Pick<EventItem, 'eventType' | 'lifestyleCategory' | 'category' | 'title' | 'tag'>): string | null {
  if (event.eventType === 'public_venue' || getCommunityEventCategory(event as Parameters<typeof getCommunityEventCategory>[0]) !== NIGHTLIFE_CATEGORY) return null;
  return nightlifeAgeMessage(member.preferences?.birthYear);
}
const hostOf = (event: EventItem) => (event as { createdByMemberId?: string }).createdByMemberId;

/**
 * Who may join this ตี้ at all, before seats are looked at: old enough for nightlife, and of the gender a ตี้ for one
 * gender is open to (FLOW_REVIEW 9.1). Also for a sign-up waiting for its email (app/api/auth/member/activity).
 */
export function joinBlock(member: Member, event: EventItem): { message: string; needsGender?: boolean } | null {
  const ageBlock = nightlifeAgeBlock(member, event);
  if (ageBlock) return { message: ageBlock };
  if (!isCommunity(event) || hostOf(event) === member.id) return null;
  return genderBlock(member.preferences?.gender, event.targetGender);
}

export async function joinEvent(member: Member, eventId: string, date?: string): Promise<{ status: JoinStatus; message: string; event?: EventItem; needsGender?: boolean }> {
  const event = await db.findEventById(eventId);
  const block = event ? joinBlock(member, event) : null;
  if (block) return { status: 'not_allowed', message: block.message, ...(block.needsGender && { needsGender: true }) };
  if (!event || event.approvalStatus !== 'approved') return { status: 'not_found', message: 'ไม่พบตี้นี้ หรือตี้ยังไม่เปิดให้เข้าร่วม' };
  // A recurring ตี้ is joined one date at a time: the date's own event is created on first join (lib/social/recurring.ts)
  if (isSeries(event)) {
    if (!date || !nextDatesOf(event).includes(date)) return { status: 'not_allowed', message: 'เลือกวันที่จะไปก่อนนะ' };
    if (isCommunity(event) && trustLevel(member) === 'new') {
      return { status: 'not_allowed', message: hasConfirmedIdentity(member) ? 'รับคำมั่นของคอมมูนิตี้ก่อนนะ แล้วจะเข้าร่วมตี้ได้ (ดูที่หน้าโปรไฟล์)' : 'ยืนยันอีเมลก่อนนะ แล้วจะเข้าร่วมตี้ได้ (ดูที่หน้าโปรไฟล์)' };
    }
    const instance = await ensureInstance(event, date);
    return joinEvent(member, instance.id);
  }
  // Someone else holds an offered seat from the waiting list: the last seats wait for them (lib/social/waitlist.ts)
  const held = await heldSeats(eventId, member.id);
  if (held > 0 && (event.participantsCount ?? 0) + held >= (event.maxParticipants ?? 0)) {
    return { status: 'event_full', message: 'ที่ว่างนี้กันไว้ให้คนในรายชื่อสำรองอยู่ ต่อคิวไว้ได้นะ' };
  }
  // Meeting strangers in person needs a verified account; saving a public fair to one's plan does not
  if (isCommunity(event) && trustLevel(member) === 'new') {
    return {
      status: 'not_allowed',
      message: hasConfirmedIdentity(member) ? 'รับคำมั่นของคอมมูนิตี้ก่อนนะ แล้วจะเข้าร่วมตี้ได้ (ดูที่หน้าโปรไฟล์)' : 'ยืนยันอีเมลก่อนนะ แล้วจะเข้าร่วมตี้ได้ (ดูที่หน้าโปรไฟล์)',
    };
  }
  // Two accounts of one person never sit in the same ตี้ or trip (BE-393): the 3-person minimum must be 3 people
  if (isCommunity(event)) {
    const people = [...(await db.listParticipants(eventId)).map((p) => p.userId), ...(hostOf(event) ? [hostOf(event)!] : [])];
    if (await familyAlreadyIn(member, people)) return { status: 'not_allowed', message: FAMILY_ALREADY_IN_MESSAGE };
  }
  const result = await db.atomicJoinEvent(eventId, { userId: member.id, userName: member.displayName, userAvatar: member.avatarUrl });
  if (result.success || result.status === 'already_joined') {
    await leftLineByJoining(eventId, member.id);
    // Joining again clears the "cancelled" mark
    if (member.cancelledEvents?.some((c) => c.eventId === eventId)) {
      await memberRepository.update(member.id, { cancelledEvents: member.cancelledEvents.filter((c) => c.eventId !== eventId) });
    }
  }
  const host = hostOf(event);
  if (result.success && result.status !== 'already_joined' && host) await notifyJoined(host, member, eventId, event.title);
  // Friends hear about a ตี้, the thing that takes people out (not a fair saved to a plan)
  if (result.success && result.status !== 'already_joined' && isCommunity(event)) {
    const inviters = await tellInviters(member, event, host);
    notifyFriendsGoing(member, eventId, event.title, [...(host ? [host] : []), ...inviters]);
  }
  return { status: (result.status ?? (result.success ? 'joined' : 'not_found')) as JoinStatus, message: result.message, event: result.updatedEvent ?? event };
}

/**
 * "ชวนไป" for a ตี้ (2026-11-16): everyone who invited the member (their invite notices, in the app or kept from a LINE
 * link) hears that they signed up, and gets the credit (docs/TRACEABILITY.md). The host already has 'joined'. A date of
 * a recurring ตี้ counts invitations to the ตี้ itself. Returns who was told, so they are not also sent friend_going.
 */
async function tellInviters(member: Member, event: EventItem, host: string | undefined): Promise<string[]> {
  try {
    const refs = [event.id, ...(event.seriesId ? [event.seriesId] : [])];
    const ids = new Set<string>();
    for (const ref of refs) for (const id of await notificationStore.actorsOf({ memberId: member.id, types: ['invite'], eventId: ref })) ids.add(id);
    ids.delete(member.id);
    if (host) ids.delete(host);
    const people = await memberRepository.findByIds([...ids]);
    const told: string[] = [];
    for (const inviter of people.values()) {
      if (inviter.status !== 'active' || inviter.blockedIds?.includes(member.id) || member.blockedIds?.includes(inviter.id)) continue;
      await notifyTeeInviteYes(inviter.id, member, event.seriesId ?? event.id, event.title);
      await traceAction(member, 'invite_yes', { type: 'community', ref: event.seriesId ?? event.id }, { type: 'invite', ref: event.seriesId ?? event.id, creditedId: inviter.id });
      told.push(inviter.id);
    }
    return told;
  } catch (error) {
    // Telling the inviter never undoes the seat
    console.error('[join] inviters not told', error);
    return [];
  }
}

export async function leaveEvent(member: Member, eventId: string): Promise<{ event: EventItem | null }> {
  const event = await db.findEventById(eventId);
  if (event && hostOf(event) === member.id) throw new MemberAuthError('คุณเป็นคนจัดตี้นี้ จึงยกเลิกการเข้าร่วมไม่ได้ ถ้าจะยกเลิกตี้ ให้แจ้งทีมงาน', 409);
  const result = await db.atomicLeaveEvent(eventId, member.id);
  if (!result.success) throw new MemberAuthError(result.message, 404);
  const history = [{ eventId, at: new Date().toISOString() }, ...(member.cancelledEvents ?? []).filter((c) => c.eventId !== eventId)].slice(0, MAX_CANCELLED_HISTORY);
  await memberRepository.update(member.id, { cancelledEvents: history });
  // The freed seat goes to the first person on the waiting list
  await moveQueue(eventId);
  return { event: await db.findEventById(eventId) };
}

/** Removes a cancelled event from the member's history */
export async function forgetCancelled(member: Member, eventId: string): Promise<void> {
  await memberRepository.update(member.id, { cancelledEvents: (member.cancelledEvents ?? []).filter((c) => c.eventId !== eventId) });
}

/**
 * The member says they went (missed false) or did not go (missed true) to an ended event they joined.
 * Only for events without a host check-in; where a member host runs it, their check-in decides.
 */
export async function markMissed(member: Member, eventId: string, missed: boolean): Promise<void> {
  const event = await db.findEventById(eventId);
  if (!event) throw new MemberAuthError('ไม่พบกิจกรรมนี้', 404);
  if (hostOf(event)) throw new MemberAuthError('ตี้นี้คนจัดเป็นคนเช็กชื่อ จึงแก้สถานะเองไม่ได้', 409);
  if (!isEventEnded(event)) throw new MemberAuthError('กิจกรรมยังไม่จบ บอกได้หลังจบนะ', 409);
  if (!(await db.setMissed(eventId, member.id, missed))) throw new MemberAuthError('คุณไม่ได้อยู่ในรายชื่อของกิจกรรมนี้', 404);
}

export async function setSaved(member: Member, kind: 'spot' | 'event', id: string, saved: boolean): Promise<Member> {
  const cleanId = id.trim().slice(0, 120);
  if (!cleanId) throw new MemberAuthError('ไม่พบรายการ');
  const key = kind === 'spot' ? 'savedSpotIds' : 'savedEventIds';
  const current = new Set(member[key] ?? []);
  if (saved) current.add(cleanId);
  else current.delete(cleanId);
  return memberRepository.update(member.id, { [key]: [...current].slice(-MAX_SAVED) });
}

/** Everything My Hub shows about one member */
export async function activityOf(member: Member) {
  // Sign-ups made before the email was confirmed (BE-392): settled here too, for a member who confirmed some other
  // way (social sign-in) or accepted the pledge after the email
  await settlePendingJoins(member, joinEvent);
  const pending = (await pendingJoinsOf(member.id)).map(({ entry, event }) => ({ ...event, pendingAt: entry.at, pendingDate: entry.date }));
  const [participations, all] = await Promise.all([db.listParticipations(member.id), db.listAllEvents()]);
  const byId = new Map(all.map((e) => [e.id, e]));
  const joined = [];
  for (const p of participations) {
    const event = byId.get(p.eventId);
    if (!event) continue;
    // hasHostCheckIn: the event is run by a member, so attendance is confirmed by their check-in
    joined.push({ ...event, joinedAt: p.joinedAt, isHost: hostOf(event) === member.id, checkedInAt: p.checkedInAt, missedAt: p.missedAt, hasHostCheckIn: Boolean(hostOf(event)) });
  }
  const joinedIds = new Set(joined.map((e) => e.id));
  // Events the member created that are still waiting for review are theirs too, even before anyone can join
  const hosted = all.filter((e) => hostOf(e) === member.id).map((e) => ({ ...e, isHost: true }));
  const cancelled = (member.cancelledEvents ?? [])
    .filter((c) => !joinedIds.has(c.eventId) && byId.has(c.eventId))
    .map((c) => ({ ...byId.get(c.eventId)!, cancelledAt: c.at }));
  return {
    joined,
    hosted,
    cancelled,
    /** ตี้ waiting for the email confirmation: no seat yet */
    pending,
    pendingIds: pending.map((e) => e.id),
    joinedIds: [...joinedIds],
    savedSpotIds: member.savedSpotIds ?? [],
    savedEventIds: member.savedEventIds ?? [],
    reviewedEventIds: await reviewedEventIdsOf(member.id),
    fairGroups: await myFairGroups(member.id),
  };
}

/** The member's own ticket for an event they joined */
export async function ticketOf(member: Member, eventId: string) {
  const [event, record] = await Promise.all([db.findEventById(eventId), db.getParticipant(eventId, member.id)]);
  if (!event || !record) throw new MemberAuthError('คุณยังไม่ได้เข้าร่วมตี้นี้', 404);
  return {
    code: record.ticketCode ?? '',
    joinedAt: record.joinedAt,
    checkedInAt: record.checkedInAt,
    isHost: hostOf(event) === member.id,
    /** False for official and sample events: nobody checks tickets there */
    hasHostCheckIn: Boolean(hostOf(event)),
  };
}

/**
 * Who is going, for anyone who opens a meetup (owner 2026-10-16: open to everyone, nobody can hide).
 * Only name, photo and a checked badge leave the server; profile fields stay behind the profile's own rules.
 * `total` is the event's count, which can be larger than the list for sample events without join records.
 */
export async function attendeesOf(eventId: string, viewer: Member | null) {
  const event = await db.findEventById(eventId);
  if (!event || event.eventType === 'public_venue') return null;
  const records = await db.listParticipants(eventId);
  const people = await publicPeople(records.map((p) => ({ userId: p.userId, userName: p.userName, userAvatar: p.userAvatar, joinedAt: p.joinedAt })), viewer, hostOf(event));
  // Who has arrived is shown only to the people in the ตี้ (on the day it says where someone is right now)
  const viewerIsIn = Boolean(viewer && (hostOf(event) === viewer.id || records.some((r) => r.userId === viewer.id)));
  const arrived = new Set(records.filter((r) => r.checkedInAt).map((r) => r.userId));
  const attendees = await Promise.all(
    people.map(async (person) => ({ ...person, attendance: hostOf(event) ? await attendanceOf(person.id) : undefined, arrived: viewerIsIn ? arrived.has(person.id) || person.isHost : undefined }))
  );
  // The host is in the list but not in the count (owner 2026-11-08)
  return { total: Math.max(event.participantsCount ?? 0, attendees.filter((a) => !a.isHost).length), attendees };
}

/**
 * The first few faces of many ตี้ at once, for the tiles on list pages: two database reads whatever the number of tiles
 * (one request per tile made a page of 24 tiles cost 24 requests and ~100 reads). People the viewer blocked are left out.
 */
export async function faceStacksOf(eventIds: string[], viewer: Member | null, perEvent = 3) {
  const byEvent = await db.listParticipantsByEvent(eventIds);
  const records = eventIds.map((id) => (byEvent.get(id) ?? []).filter((r) => !viewer?.blockedIds?.includes(r.userId)));
  const members = await memberRepository.findByIds([...new Set(records.flat().map((r) => r.userId))]);
  return Object.fromEntries(
    eventIds.map((id, i) => {
      const people = records[i].filter((r) => members.has(r.userId) || r.userName).sort((a, b) => (a.joinedAt ?? '').localeCompare(b.joinedAt ?? ''));
      const faces = people.slice(0, perEvent).map((r) => {
        const member = members.get(r.userId);
        return { id: r.userId, name: tidyDisplayName(member?.displayName ?? r.userName ?? '').trim() || r.userName || 'สมาชิก', avatar: member?.avatarUrl ?? r.userAvatar ?? '' };
      });
      return [id, { faces, listed: people.length }];
    })
  );
}

/** The same open list for a challenge: who joined it (owner 2026-10-16) */
export async function questMembersOf(questId: string, viewer: Member | null) {
  const quest = await db.findQuestById(questId);
  if (!quest) return null;
  const people = await publicPeople((await joinersOf(questId)).map((join) => ({ userId: join.memberId, joinedAt: join.joinedAt })), viewer);
  // Sample challenges carry a starting count on top of real joins, as the list page shows
  return { total: (quest.participantsCount ?? 0) + people.length, attendees: people };
}

/** Name, photo and a checked badge of each person; host first, then in the order they joined; people the viewer blocked left out */
async function publicPeople(records: { userId: string; userName?: string; userAvatar?: string; joinedAt?: string }[], viewer: Member | null, hostId?: string) {
  const members = await Promise.all(records.map((p) => memberRepository.findById(p.userId)));
  return records
    .map((record, i) => ({ record, member: members[i] }))
    .filter(({ record, member }) => (member || record.userName) && !viewer?.blockedIds?.includes(record.userId))
    .sort((a, b) => Number(b.record.userId === hostId) - Number(a.record.userId === hostId) || (a.record.joinedAt ?? '').localeCompare(b.record.joinedAt ?? ''))
    .map(({ record, member }) => ({
      id: record.userId,
      name: tidyDisplayName(member?.displayName ?? record.userName ?? '').trim() || record.userName || 'สมาชิก',
      avatar: member?.avatarUrl ?? record.userAvatar ?? '',
      verified: Boolean(member && hasConfirmedIdentity(member) && member.pledgeAcceptedAt),
      isHost: Boolean(hostId) && record.userId === hostId,
      isMe: record.userId === viewer?.id,
    }));
}

async function requireHost(member: Member, eventId: string) {
  const event = await db.findEventById(eventId);
  if (!event) throw new MemberAuthError('ไม่พบตี้', 404);
  if (hostOf(event) !== member.id) throw new MemberAuthError('เฉพาะคนจัดตี้นี้เท่านั้น', 403);
  return event;
}

/** Who joined, for the host. Ticket codes are never listed: the participant shows theirs. */
export async function participantsForHost(member: Member, eventId: string) {
  const event = await requireHost(member, eventId);
  const list = await db.listParticipants(eventId);
  return {
    event: { id: event.id, title: event.title, date: event.date, time: event.time, participantsCount: event.participantsCount, maxParticipants: event.maxParticipants },
    participants: await Promise.all(list.map(async (p) => ({ userId: p.userId, userName: p.userName, userAvatar: p.userAvatar ?? '', joinedAt: p.joinedAt, checkedInAt: p.checkedInAt, isHost: p.userId === member.id, attendance: await attendanceOf(p.userId) }))),
  };
}

/** Hours before the start date's midnight that check-in opens: covers the server's time zone (UTC on Vercel) */
const CHECK_IN_EARLY_HOURS = 12;

export async function checkInByHost(member: Member, eventId: string, target: { code?: string; userId?: string }, checkedIn: boolean) {
  const event = await requireHost(member, eventId);
  // A check-in means "was there": it gives XP and counts for challenges with real rewards, so it cannot happen weeks
  // before the ตี้ (E2E 2026-10-26). Dates without a day number (a series) are left to their dated sessions.
  if (checkedIn && /\d/.test(event.date ?? '') && parseEventDateToTimestamp(event.date) - CHECK_IN_EARLY_HOURS * 3_600_000 > Date.now()) {
    throw new MemberAuthError('เช็กอินได้ตั้งแต่วันที่ตี้เริ่ม', 409);
  }
  const record = await db.setCheckIn(eventId, target, checkedIn);
  if (!record) throw new MemberAuthError(target.code ? 'ไม่พบรหัสบัตรนี้ในตี้ ลองตรวจตัวอักษรอีกครั้ง' : 'ไม่พบผู้เข้าร่วมคนนี้', 404);
  return { userId: record.userId, userName: record.userName, checkedInAt: record.checkedInAt };
}

/** One review per participant per event, after the event (or after being checked in) */
export async function reviewEvent(member: Member, eventId: string, input: Record<string, unknown>) {
  const [event, record] = await Promise.all([db.findEventById(eventId), db.getParticipant(eventId, member.id)]);
  if (!event || !record) throw new MemberAuthError('รีวิวได้เฉพาะตี้ที่คุณเข้าร่วม', 403);
  if (hostOf(event) === member.id) throw new MemberAuthError('รีวิวตี้ของตัวเองไม่ได้');
  if (!record.checkedInAt && !isEventEnded(event)) throw new MemberAuthError('รีวิวได้หลังตี้จบ หรือหลังเช็กอินแล้ว');
  if (hostOf(event) && !record.checkedInAt) throw new MemberAuthError('รีวิวได้เฉพาะคนที่โฮสต์เช็กอินให้แล้ว', 403);
  if (await hasReviewed(member.id, eventId)) throw new MemberAuthError('คุณรีวิวตี้นี้ไปแล้ว', 409);
  const rating = Math.round(Number(input.rating));
  if (!(rating >= 1 && rating <= 5)) throw new MemberAuthError('ให้คะแนน 1 ถึง 5 ดาว');
  const text = typeof input.text === 'string' ? input.text.replace(/\s+/g, ' ').trim().slice(0, MAX_REVIEW_LENGTH) : '';
  if (text) await guardPosting(member, 'comment', text);
  return addReview({ eventId, eventTitle: event.title, hostId: hostOf(event), authorId: member.id, rating, text });
}
