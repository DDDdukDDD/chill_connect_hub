import { NextResponse } from 'next/server';
import { defaultEventImage } from '@/lib/eventImageResolver';
import { createAdminEvent } from '@/lib/eventsStore';
import { db } from '@/lib/db';
import { hasAdminCredentials } from '@/lib/adminApiAuth';
import { joinEvent, nightlifeAgeBlock } from '@/lib/members/activity';
import { getSessionMember, isSameOrigin } from '@/lib/members/session';
import { isRateLimited } from '@/lib/rateLimit';
import { traceAction } from '@/lib/social/actionLog';
import { refreshEventPage } from '@/lib/pageCache';
import { MemberAuthError } from '@/lib/members/accounts';
import { guardOrganizer } from '@/lib/members/submissions';
import { BANNED_KEYWORDS, editTee } from '@/lib/social/editTee';
import { prepareSpotTrip } from '@/lib/social/spotTrips';
import { hostGenderBlock, targetGenderOf } from '@/lib/members/genderRule';
import { prepareFair, prepareTee, refuseContactInfo } from '@/lib/social/teeCheck';
import { withNextDate } from '@/lib/social/recurring';
import type { EventItem } from '@/data/mockData';
import { checkedEventCategories } from '@/lib/eventCategories';
import { isValidTimeRange } from '@/lib/dateUtils';

/** At most this many events per ?ids= request */
const MAX_IDS = 60;

function parsePositiveInteger(value: string | null, fallback: number, max?: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return max ? Math.min(parsed, max) : parsed;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);

    // Events a member created. ?mine=1 → the signed-in member's own, any approval status (for My Hub).
    // ?host=<memberId> → that member's approved events (for the public profile).
    const hostId = searchParams.get('host');
    if (searchParams.get('mine') === '1' || hostId) {
      const viewer = hostId ? null : await getSessionMember(request);
      const ownerId = hostId || viewer?.id;
      const created = ownerId
        ? (await db.listAllEvents()).filter((ev) => (ev as { createdByMemberId?: string }).createdByMemberId === ownerId && (!hostId || ev.approvalStatus === 'approved'))
        : [];
      return NextResponse.json(
        { success: true, events: created, total: created.length, ...(!ownerId && { requiresLogin: true }) },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Events created by someone the viewer blocked are left out, so the answer depends on the session and the CDN must
    // not keep it. (It used to say s-maxage with Vary: Cookie, but Vercel then caches nothing, checked 2026-11-09; the
    // list itself is cached on the server by table version, so each call costs one small query.)
    const blocked = new Set((await getSessionMember(request))?.blockedIds ?? []);
    const withoutBlocked = <T extends object>(items: T[]): T[] =>
      blocked.size ? items.filter((ev) => !blocked.has((ev as { createdByMemberId?: string }).createdByMemberId ?? '')) : items;
    const listHeaders = { 'Cache-Control': 'private, no-store' };

    // ?ids=a,b,c → those approved events (ended ones included), in the order asked; for lists of saved events
    const ids = searchParams.get('ids');
    if (ids !== null) {
      const wanted = ids.split(',').map((id) => id.trim()).filter(Boolean).slice(0, MAX_IDS);
      const byId = new Map((await db.listAllEvents()).filter((ev) => ev.approvalStatus === 'approved').map((ev) => [ev.id, ev]));
      const events = withoutBlocked(wanted.map((id) => byId.get(id)).filter((ev): ev is NonNullable<typeof ev> => Boolean(ev)));
      return NextResponse.json({ success: true, events, total: events.length }, { headers: listHeaders });
    }

    const hasFilterParams = [
      'page', 'limit', 'province', 'type', 'category', 'q', 'zone',
      'venueTag', 'status', 'includeEnded', 'sortBy', 'spotId', 'placeId', 'lifestyleCategory', 'fairCategory',
    ].some((param) => searchParams.has(param));

    if (hasFilterParams) {
      const page = parsePositiveInteger(searchParams.get('page'), 1);
      const limit = parsePositiveInteger(searchParams.get('limit'), 50, 100);
      const eventType = searchParams.get('type') as 'community' | 'public_venue' | 'all' | null;
      const category = searchParams.get('category');
      const province = searchParams.get('province');
      const zone = searchParams.get('zone');
      const venueTag = searchParams.get('venueTag');
      const searchQuery = searchParams.get('q');
      const status = searchParams.get('status') as 'recruiting' | 'full' | 'ended' | null;
      const sortBy = searchParams.get('sortBy') as 'newest' | 'oldest' | 'popular' | 'date' | 'rating' | null;
      const includeEnded = searchParams.get('includeEnded') === 'true' || status === 'ended';

      const result = await db.findEvents({
        page,
        limit,
        eventType: eventType || 'all',
        category,
        province,
        zone,
        venueTag,
        lifestyleCategory: searchParams.get('lifestyleCategory'),
        fairCategory: searchParams.get('fairCategory'),
        spotId: searchParams.get('spotId'),
        placeId: searchParams.get('placeId'),
        searchQuery,
        status: status || 'all',
        sortBy: sortBy || 'newest',
        includeEnded,
        approvalStatus: 'approved',
      });

      return NextResponse.json(
        {
          success: true,
          events: withoutBlocked(result.items).map(withNextDate),
          total: result.totalCount,
          pagination: {
            totalCount: result.totalCount,
            page: result.page,
            limit: result.limit,
            totalPages: result.totalPages,
            hasNextPage: result.hasNextPage,
            hasPrevPage: result.hasPrevPage,
            nextCursor: result.nextCursor,
          },
        },
        { headers: listHeaders }
      );
    }

    // Default backward-compatible fallback
    const events = await db.listAllEvents();
    // One date of a recurring ตี้ is reached through its series (lib/social/recurring.ts)
    const approved = withoutBlocked(events.filter((ev) => ev.approvalStatus === 'approved' && !ev.seriesId));
    return NextResponse.json(
      {
        success: true,
        total: approved.length,
        events: approved,
        pagination: {
          totalCount: approved.length,
          page: 1,
          limit: approved.length,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      },
      { headers: listHeaders }
    );
  } catch (error) {
    console.error('Error in /api/events GET:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการดึงข้อมูลกิจกรรม' },
      { status: 500 }
    );
  }
}

/** Set by the server or staff only. A member's request never brings these, even when a ตี้ goes live without review */
const SERVER_OWNED_EVENT_FIELDS = ['hostId', 'hostBadge', 'isTrending', 'isHost', 'rating', 'reviewsCount', 'hostHostedCount', 'hostRating', 'hostReviewsCount', 'hostBadgeTier', 'reviews', 'buddyCount', 'source', 'sourceUrl', 'status', 'seriesId', 'rejectionReason', 'moderatedAt'];
/** Links a visitor opens: https only, so a request cannot plant a javascript: or data: link */
const MEMBER_LINK_FIELDS = ['externalUrl', 'link', 'onlineJoinUrl'];

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  try {
    const body = await req.json();

    // ── Action: Atomic Join Event (High-Concurrency Safe) ──
    if (body.action === 'join') {
      // Who joins comes from the session, never from the request body (same rules as /api/auth/member/activity)
      const joiner = await getSessionMember(req);
      if (!joiner) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 });
      if (typeof body.eventId !== 'string' || !body.eventId) {
        return NextResponse.json({ success: false, message: 'ข้อมูลไม่ครบถ้วน (ต้องการ eventId)' }, { status: 400 });
      }
      const joinResult = await joinEvent(joiner, body.eventId);
      const joined = joinResult.status === 'joined' || joinResult.status === 'already_joined';
      if (joinResult.status === 'joined') {
        await traceAction(joiner, 'join', { type: joinResult.event?.eventType === 'community' ? 'community' : 'fair', ref: body.eventId });
        refreshEventPage(body.eventId);
      }
      return NextResponse.json({ success: joined, ...joinResult, updatedEvent: joinResult.event }, { status: joined ? 200 : joinResult.status === 'not_allowed' ? 403 : 409 });
    }

    // ── Action: The host moves the date, time or place of their own ตี้ ──
    if (body.action === 'edit_tee') {
      const host = await getSessionMember(req);
      if (!host) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 });
      if (await isRateLimited(`tee-edit:${host.id}`, 30, 60 * 60 * 1000)) return NextResponse.json({ success: false, message: 'แก้บ่อยเกินไป ลองใหม่อีกสักครู่นะ' }, { status: 429 });
      if (typeof body.eventId !== 'string' || !body.eventId || !body.edit || typeof body.edit !== 'object') {
        return NextResponse.json({ success: false, message: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
      }
      try {
        const edited = await editTee(host, body.eventId, body.edit);
        refreshEventPage(body.eventId);
        return NextResponse.json({ success: true, ...edited });
      } catch (error) {
        if (error instanceof MemberAuthError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
        throw error;
      }
    }

    // ── Action: Create Event ──
    const { eventData } = body;

    if (!eventData || !eventData.title || !eventData.location) {
      return NextResponse.json(
        { success: false, message: 'ข้อมูลไม่ครบถ้วน กรุณากรอกชื่อกิจกรรมและสถานที่' },
        { status: 400 }
      );
    }
    // Every screen reads `time` ("14:00 - 17:00 น."); a ตี้ without it broke the member home (E2E walk 2026-10-25)
    if (typeof eventData.time !== 'string' || !eventData.time.trim()) {
      if (eventData.eventType !== 'public_venue') {
        return NextResponse.json({ success: false, message: 'กรุณาระบุเวลาเริ่มและเวลาจบของตี้' }, { status: 400 });
      }
      eventData.time = 'ดูเวลาที่หน้างาน';
    }
    const [startTime, endTime] = eventData.time.split(/\s*-\s*/);
    if (eventData.eventType !== 'public_venue' && startTime && endTime && !isValidTimeRange(startTime, endTime)) {
      return NextResponse.json({ success: false, message: 'เวลาเลิกต้องไม่ตรงกับเวลาเริ่ม' }, { status: 400 });
    }

    // Every ตี้ names its area: list tiles show it next to the day (owner 2026-10-27). Online ตี้ send 'online'.
    if (eventData.eventType !== 'public_venue') {
      eventData.zone = typeof eventData.zone === 'string' ? eventData.zone.trim().slice(0, 40) : '';
      if (eventData.zone.length < 2) {
        return NextResponse.json({ success: false, message: 'กรุณาระบุย่านหรือเขตของตี้ เช่น อารีย์ หรือ คลองเตย' }, { status: 400 });
      }
    }

    // Safety Content Screening
    const contentToCheck = `${eventData.title} ${eventData.description || ''} ${eventData.location || ''}`.toLowerCase();
    const hasBannedKeyword = BANNED_KEYWORDS.some((word) => contentToCheck.includes(word));

    if (hasBannedKeyword) {
      return NextResponse.json(
        { success: false, message: 'ขออภัย ตรวจพบข้อความที่ไม่สอดคล้องกับข้อกำหนดความปลอดภัยของคอมมูนิตี้' },
        { status: 400 }
      );
    }

    // Role comes only from a server-verified admin session / token, never from the request body
    const isAdmin = await hasAdminCredentials(req);
    const isPublicVenue = eventData.eventType === 'public_venue';

    // Who may publish without review: staff, and members whose host application was approved (community events only).
    // Everything else waits in the admin review queue, so a new account cannot put a meetup in front of people.
    const member = isAdmin ? null : await getSessionMember(req);
    if (!isAdmin) {
      if (!member) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 });
      if (await isRateLimited(`event-create-try:${member.id}`, 60, 60 * 60 * 1000)) return NextResponse.json({ success: false, message: 'ลองบ่อยเกินไป พักสักครู่แล้วลองใหม่นะ' }, { status: 429 });
      try {
        guardOrganizer(member);
      } catch (error) {
        if (error instanceof MemberAuthError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
        throw error;
      }
      // A ตี้ in the nightlife category is hosted by someone old enough for it too
      const hostAgeBlock = nightlifeAgeBlock(member, eventData);
      if (hostAgeBlock) return NextResponse.json({ success: false, message: hostAgeBlock, field: 'lifestyleCategory' }, { status: 403 });
      // A ตี้ or trip for one gender is opened by a member of that gender, and joining is checked too (FLOW_REVIEW 9.1)
      if (!isPublicVenue) {
        eventData.targetGender = targetGenderOf(eventData.targetGender);
        const hostGender = hostGenderBlock(member.preferences?.gender, eventData.targetGender);
        if (hostGender) return NextResponse.json({ success: false, message: hostGender, field: 'targetGender' }, { status: 403 });
      }
      // Fairs come from approved organizers and venues only
      if (isPublicVenue && !(member.hostApplication?.status === 'approved' && ['organizer', 'venue'].includes(member.hostApplication.kind))) {
        return NextResponse.json({ success: false, message: 'อีเวนต์สร้างได้เฉพาะผู้จัดงานหรือเจ้าของพื้นที่ที่ทีมงานอนุมัติแล้ว' }, { status: 403 });
      }
    }
    const isApprovedHost = member?.hostApplication?.status === 'approved' && member.status === 'active';
    // A Spot Buddy trip from a member always waits for staff, approved hosts included
    const approvalStatus = isAdmin || (!isPublicVenue && isApprovedHost && !eventData.spotId) ? 'approved' : 'pending';

    // Members' events carry no private contact channel: people talk in the event's group chat
    if (!isAdmin) {
      delete eventData.contactChannel;
      for (const field of SERVER_OWNED_EVENT_FIELDS) delete eventData[field];
      for (const field of MEMBER_LINK_FIELDS) {
        if (eventData[field] !== undefined && !(typeof eventData[field] === 'string' && /^https:\/\//.test(eventData[field]))) delete eventData[field];
      }
    }

    // Spot Buddy trip: the place must be open for meet-ups and the server sets where, when and how many.
    // Without a spotId these fields are dropped, so a free-form event cannot pose as a trip to a place.
    let tripFields: Partial<EventItem> = { spotId: undefined, spotTitle: undefined, minParticipants: undefined };
    if (eventData.spotId) {
      try {
        tripFields = await prepareSpotTrip(member, eventData);
      } catch (error) {
        if (error instanceof MemberAuthError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
        throw error;
      }
    }

    // A member's ตี้ or อีเวนต์ meets the standard of the form or is not saved (owner 2026-12-04); the server writes its description
    // and reads its province from the pin. Phone numbers and LINE ids are refused in อีเวนต์ and trips too
    let teeFields: Partial<EventItem> = {};
    if (!isAdmin) {
      try {
        if (isPublicVenue) teeFields = await prepareFair(eventData);
        else if (!eventData.spotId) teeFields = await prepareTee(eventData);
        if (BANNED_KEYWORDS.some((word) => (teeFields.description ?? '').toLowerCase().includes(word))) throw new MemberAuthError('ขออภัย ตรวจพบข้อความที่ไม่สอดคล้องกับข้อกำหนดความปลอดภัยของคอมมูนิตี้', 400, 'description');
        refuseContactInfo({ ...eventData, ...teeFields });
      } catch (error) {
        // ield: the form shows the reason beside that field, on its own step (FLOW_REVIEW 9.2)
        if (error instanceof MemberAuthError) return NextResponse.json({ success: false, message: error.message, field: error.field }, { status: error.status });
        throw error;
      }
    }
    delete eventData.teeDetails;
    delete eventData.fairDetails;
    // At most 10 ตี้/อีเวนต์ a day (API audit round 2, 2026-11-12). Counted here, so one sent back to be fixed is not one of the ten
    if (member) {
      if (await isRateLimited(`event-create:${member.id}`, 10, 24 * 60 * 60 * 1000)) return NextResponse.json({ success: false, message: 'สร้างได้วันละ 10 รายการ ลองใหม่พรุ่งนี้นะ' }, { status: 429 });
    }

    // Staff: a ตี้'s place from our catalog (not a trip) is kept only when it is a published spot; the title comes from the record
    let placeFields: Partial<EventItem> = { placeId: undefined, placeTitle: undefined };
    if (isAdmin && !eventData.spotId && typeof eventData.placeId === 'string' && eventData.placeId) {
      const place = await db.findSpotById(eventData.placeId);
      if (place && place.publicationStatus !== 'draft') placeFields = { placeId: place.id, placeTitle: place.title };
    }

    const savedEvent = await createAdminEvent({
      ...eventData,
      ...tripFields,
      ...placeFields,
      ...teeFields,
      // Only a real, active group is kept; a meetup's mood follows its category
      ...checkedEventCategories(eventData),
      // The client's id is only a suggestion: it must look like one of ours, and a taken one is changed when saved
      id: (typeof eventData.id === 'string' && /^[a-z][a-z-]*-\d{10,}$/.test(eventData.id) && eventData.id) || `user-event-${Date.now()}`,
      approvalStatus,
      source: isAdmin ? 'Chill & Connect Official' : 'Community Member',
      // Server-verified creator, for staff reviewing the queue (the client cannot set this)
      // The count starts empty: the creator is added just below, and the client's number is not trusted
      ...(member && { createdByMemberId: member.id, participantsCount: 0 }),
      // Every screen shows the host's name and face; a request without them gets the member's own (a ตี้ without
      // hostName crashed the member home, 2026-10-25)
      // A ตี้ is always hosted under the member's own name and face; an อีเวนต์ names its organizer, which staff review
      ...(member && (!isPublicVenue || !(typeof eventData.hostName === 'string' && eventData.hostName.trim())) && { hostName: member.displayName }),
      ...(member && (!isPublicVenue || !eventData.hostAvatar) && { hostAvatar: member.avatarUrl }),
      // Every card and page shows a cover; without one the ตี้ page showed a broken image (E2E walk 2026-10-25)
      ...(!(typeof eventData.image === 'string' && eventData.image.trim()) && { image: defaultEventImage(eventData.category, isPublicVenue) }),
      createdAt: new Date().toISOString(),
    });

    // The creator is the first participant of their own event
    const hostJoin = member
      ? await db.atomicJoinEvent(savedEvent.id, { userId: member.id, userName: member.displayName, userAvatar: member.avatarUrl, note: 'host' }).catch(() => undefined)
      : undefined;

    return NextResponse.json({
      success: true,
      message: approvalStatus === 'approved'
        ? 'สร้างกิจกรรมสำเร็จและเผยแพร่บนหน้าหลักเรียบร้อยแล้ว!'
        : 'ส่งคำขอสร้างกิจกรรมเรียบร้อยแล้ว! ข้อมูลจะแสดงผลหลังผ่านการตรวจสอบจากทีมงาน',
      event: hostJoin?.updatedEvent ?? savedEvent,
    });
  } catch (error) {
    console.error('Error in /api/events POST:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง' },
      { status: 500 }
    );
  }
}
