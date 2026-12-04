import { randomBytes } from 'node:crypto';
import type { ChallengeQuest } from '@/data/mockData';
import { questCategoryId } from '@/data/masterHub';
import { getMasterData } from '../masterDataStore';
import type { LifestyleSpotItem } from '@/data/spotsData';
import { isThaiCoordinate } from '../contentQuality';
import { formatThaiDateBE } from '../dateUtils';
import { ALL_CHALLENGE_COVER_URLS } from '../eventImageResolver';
import { db } from '../db';
import { getQuestDateError } from '../questLifecycle';
import { isGoogleMapsUrl, resolveMapCoordinates } from '../mapLinks';
import { coordinatesMapUrl, defaultSpotCategoryLabel, SPOT_CATEGORY_OPTIONS } from '../spotCategories';
import { guardMemberText } from '../social/textRules';
import { MemberAuthError } from './accounts';
import { joinQuest } from '../social/questJoins';
import { organizerNeeds, trustLevel, verifyFirstMessage } from './trust';
import type { Member } from './types';

/**
 * What members send in for staff to review: a place for the Spots pillar and an idea for a challenge.
 * Both are saved as drafts (hidden from the site) and published by staff from the admin console.
 * Points, badges' artwork and partner rewards are never set by a member.
 */
const MAX_WAITING = 5;
// Challenges use the community categories (owner 2026-10-16)
const isQuestCategory = (id: string) => getMasterData().communityCategories.some((category) => category.active && category.id === id);
const SPOT_CATEGORIES = new Set<string>(SPOT_CATEGORY_OPTIONS.map((option) => option.id));
const ISO_DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const plain = (html: string): string => html.replace(/<[^<>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const list = (value: unknown, maxItems: number, maxLength: number): string[] =>
  (Array.isArray(value) ? value : []).map((item) => text(item, maxLength)).filter(Boolean).slice(0, maxItems);

// The covers the challenge form offers are files of the site itself
const CHALLENGE_COVERS = new Set<string>(ALL_CHALLENGE_COVER_URLS);

function image(value: unknown): string {
  const url = text(value, 500);
  if (!url || CHALLENGE_COVERS.has(url)) return url;
  if (url.startsWith('/uploads/') || url.startsWith('https://')) return url;
  throw new MemberAuthError('รูปต้องเป็นรูปที่อัปโหลดหรือลิงก์ https', 400);
}

/** Only verified accounts create content; the same rule as chat and meet-up groups */
export function guardCreator(member: Member): void {
  if (member.status !== 'active') throw new MemberAuthError('บัญชีนี้ยังใช้งานส่วนนี้ไม่ได้', 403);
  if (trustLevel(member) === 'new') throw new MemberAuthError(verifyFirstMessage(member), 403);
}

/** Opening a ตี้, a challenge, a trip or a group inside an อีเวนต์ brings people out to meet, so it asks for more than posting does (owner 2026-11-02) */
export function guardOrganizer(member: Member): void {
  guardCreator(member);
  const needs = organizerNeeds(member);
  if (needs === 'phone') throw new MemberAuthError('ยืนยันเบอร์โทรก่อนนะ แล้วจะสร้างตี้ ชาเลนจ์ ทริป และกลุ่มในอีเวนต์ได้ (ดูที่หน้าโปรไฟล์)', 403);
  if (needs === 'email') throw new MemberAuthError(member.ownerId ? 'บัญชีหลักต้องยืนยันอีเมลก่อนนะ แล้วจะสร้างตี้ ชาเลนจ์ ทริป และกลุ่มในอีเวนต์ได้' : 'ยืนยันอีเมลก่อนนะ แล้วจะสร้างตี้ ชาเลนจ์ ทริป และกลุ่มในอีเวนต์ได้ (ดูที่หน้าตั้งค่าบัญชี)', 403);
}

async function allSpots(): Promise<LifestyleSpotItem[]> {
  const first = await db.findSpots({ page: 1, limit: 100, includeDrafts: true });
  const spots = [...first.items];
  for (let page = 2; page <= first.totalPages; page += 1) spots.push(...(await db.findSpots({ page, limit: 100, includeDrafts: true })).items);
  return spots;
}

export async function spotsSuggestedBy(memberId: string): Promise<LifestyleSpotItem[]> {
  return (await db.findSpots({ page: 1, limit: 500, suggestedBy: memberId })).items;
}

export async function questsProposedBy(memberId: string): Promise<ChallengeQuest[]> {
  const result = await db.findQuests({ page: 1, limit: 100, includeDrafts: true, status: 'all' });
  return result.items.filter((quest) => quest.createdByMemberId === memberId);
}

export async function suggestSpot(member: Member, input: Record<string, unknown>): Promise<LifestyleSpotItem> {
  guardCreator(member);
  const title = text(input.title, 120);
  const province = text(input.province, 60);
  const description = text(input.description, 4000);
  const openHours = text(input.openHours, 120);
  const category = text(input.category, 30);
  if (title.length < 5) throw new MemberAuthError('ชื่อสถานที่ต้องมีอย่างน้อย 5 ตัวอักษร', 400);
  if (!province) throw new MemberAuthError('กรุณาเลือกจังหวัด', 400);
  if (!SPOT_CATEGORIES.has(category)) throw new MemberAuthError('กรุณาเลือกประเภทสถานที่', 400);
  if (plain(description).length < 15) throw new MemberAuthError('เล่าเกี่ยวกับสถานที่อย่างน้อย 15 ตัวอักษร', 400);
  if (!openHours) throw new MemberAuthError('กรุณาระบุเวลาเปิด', 400);
  const googleMapsUrl = text(input.googleMapsUrl, 500);
  if (googleMapsUrl && !isGoogleMapsUrl(googleMapsUrl)) throw new MemberAuthError('ลิงก์แผนที่ต้องเป็นลิงก์ Google Maps', 400);
  // The pin the member set on the map; a link that carries coordinates is the fallback
  const pinned = { latitude: Number(input.latitude), longitude: Number(input.longitude) };
  const coordinates = isThaiCoordinate(pinned.latitude, pinned.longitude)
    ? pinned
    : googleMapsUrl ? await resolveMapCoordinates(googleMapsUrl) : null;
  if (!coordinates) throw new MemberAuthError('ปักหมุดตำแหน่งของสถานที่บนแผนที่ก่อนส่ง', 400);
  await guardMemberText(member, `${title} ${plain(description)}`, 'แนะนำสถานที่');

  const mine = await spotsSuggestedBy(member.id);
  if (mine.filter((spot) => spot.publicationStatus === 'draft' && !spot.reviewRejectedAt).length >= MAX_WAITING) {
    throw new MemberAuthError(`มีสถานที่รอทีมงานตรวจอยู่ ${MAX_WAITING} แห่งแล้ว รอผลก่อนแล้วค่อยส่งเพิ่มนะ`, 429);
  }
  const key = title.replace(/\s+/g, '').toLowerCase();
  if ((await allSpots()).some((spot) => spot.province === province && spot.title.replace(/\s+/g, '').toLowerCase() === key)) {
    throw new MemberAuthError('มีสถานที่ชื่อนี้ในจังหวัดนี้อยู่แล้ว', 409);
  }

  return db.createSpot({
    title,
    category: category as LifestyleSpotItem['category'],
    categoryLabel: defaultSpotCategoryLabel(category),
    province,
    district: text(input.district, 80),
    image: image(input.image),
    openHours,
    price: text(input.price, 60) || 'ไม่ระบุ',
    bestTime: text(input.bestTime, 80),
    vibeTags: [],
    description,
    highlights: list(input.highlights, 6, 80),
    facilities: [],
    googleMapsUrl: googleMapsUrl || coordinatesMapUrl(coordinates.latitude, coordinates.longitude),
    rating: 0,
    reviewsCount: 0,
    latitude: Number(coordinates.latitude.toFixed(6)),
    longitude: Number(coordinates.longitude.toFixed(6)),
    publicationStatus: 'draft',
    sourceName: `สมาชิกแนะนำ: ${member.displayName}`,
    suggestedByMemberId: member.id,
    suggestedAt: new Date().toISOString(),
  });
}

/** How many private challenges (only me or a friend group) one member may run at once */
const MAX_PRIVATE_RUNNING = 10;

/**
 * A member's challenge (owner 2026-11-26): `audience` public goes to staff review as before (staff set XP and the
 * counting rule); `me` and `friends` start at once, unlisted and without XP, and count posts made from the
 * challenge's own page. Those can be shared only by link, so the id is random instead of a time.
 */
export async function proposeQuest(member: Member, input: Record<string, unknown>): Promise<ChallengeQuest> {
  const audience = input.audience === 'me' || input.audience === 'friends' ? input.audience : null;
  if (audience) guardCreator(member);
  else guardOrganizer(member);
  const title = text(input.title, 100);
  const objective = text(input.objective, 600);
  const badgeLabel = text(input.badgeLabel, 40);
  const steps = list(input.steps, 8, 160);
  const total = Math.floor(Number(input.total));
  const category = questCategoryId(text(input.category, 40));
  if (title.length < 5) throw new MemberAuthError('ชื่อชาเลนจ์ต้องมีอย่างน้อย 5 ตัวอักษร', 400);
  if (!isQuestCategory(category)) throw new MemberAuthError('กรุณาเลือกหมวดของชาเลนจ์', 400);
  if (objective.length < 15) throw new MemberAuthError('อธิบายเป้าหมายอย่างน้อย 15 ตัวอักษร', 400);
  if (steps.length === 0) throw new MemberAuthError('ใส่ขั้นตอนอย่างน้อย 1 ข้อ', 400);
  if (!Number.isFinite(total) || total < 1 || total > 100) throw new MemberAuthError('จำนวนครั้งที่ต้องทำต้องอยู่ระหว่าง 1 ถึง 100', 400);
  if (!badgeLabel) throw new MemberAuthError('ตั้งชื่อเหรียญที่จะได้รับ', 400);
  const startIso = text(input.startDate, 10);
  const endIso = text(input.endDate, 10);
  if (!ISO_DAY.test(startIso) || !ISO_DAY.test(endIso)) throw new MemberAuthError('กรุณาเลือกวันเริ่มและวันสิ้นสุด', 400);
  const dateError = getQuestDateError(startIso, endIso);
  if (dateError) throw new MemberAuthError(dateError, 400);
  await guardMemberText(member, `${title} ${objective} ${steps.join(' ')}`, 'เสนอชาเลนจ์');

  if (audience) {
    const running = (await questsProposedBy(member.id)).filter((quest) => quest.visibility === 'private' && quest.status !== 'ended');
    if (running.length >= MAX_PRIVATE_RUNNING) throw new MemberAuthError(`มีชาเลนจ์ส่วนตัวที่ยังไม่จบ ${MAX_PRIVATE_RUNNING} รายการแล้ว รอให้จบก่อนแล้วค่อยสร้างเพิ่มนะ`, 429);
    const quest = await db.createQuest({
      id: `my-${randomBytes(9).toString('base64url')}`,
      title,
      category: category as ChallengeQuest['category'],
      iconName: 'Zap',
      badgeLabel,
      targetGoal: objective,
      objective,
      steps,
      total: String(total),
      current: '0',
      progressPercent: 0,
      completedCountInfo: `0/${total}`,
      visibility: 'private',
      audience,
      status: 'active',
      rule: { targetTypes: [], count: total, posts: { tagged: true } },
      creatorName: member.displayName,
      creatorAvatar: member.avatarUrl,
      participantsCount: 0,
      rewardPoints: 0,
      isOfficial: false,
      startDate: formatThaiDateBE(startIso),
      endDate: formatThaiDateBE(endIso),
      image: image(input.image) || undefined,
      createdByMemberId: member.id,
    });
    // The maker takes part in their own challenge from the start
    await joinQuest(member.id, quest.id).catch(() => undefined);
    return quest;
  }

  const mine = await questsProposedBy(member.id);
  if (mine.filter((quest) => quest.status === 'draft' && !quest.reviewRejectedAt).length >= MAX_WAITING) {
    throw new MemberAuthError(`มีชาเลนจ์รอทีมงานตรวจอยู่ ${MAX_WAITING} รายการแล้ว รอผลก่อนแล้วค่อยส่งเพิ่มนะ`, 429);
  }

  return db.createQuest({
    title,
    category: category as ChallengeQuest['category'],
    iconName: 'Zap',
    badgeLabel,
    targetGoal: objective,
    objective,
    steps,
    verificationMethod: text(input.verificationMethod, 200) || undefined,
    total: String(total),
    current: '0',
    progressPercent: 0,
    completedCountInfo: `0/${total}`,
    visibility: 'public',
    status: 'draft',
    creatorName: member.displayName,
    creatorAvatar: member.avatarUrl,
    participantsCount: 0,
    rewardPoints: 0,
    isOfficial: false,
    startDate: formatThaiDateBE(startIso),
    endDate: formatThaiDateBE(endIso),
    image: image(input.image) || undefined,
    createdByMemberId: member.id,
  });
}
