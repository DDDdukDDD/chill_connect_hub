import { randomBytes } from 'node:crypto';
import type { ChallengeQuest } from '@/data/mockData';
import { questCategoryId } from '@/data/masterHub';
import { getMasterData } from '../masterDataStore';
import type { LifestyleSpotItem } from '@/data/spotsData';
import { formatThaiDateBE } from '../dateUtils';
import { ALL_CHALLENGE_COVER_URLS } from '../eventImageResolver';
import { containsContactInfo } from '../contactInfo';
import { db } from '../db';
import { isRateLimited } from '../rateLimit';
import { coordinatesMapUrl, defaultSpotCategoryLabel, SPOT_CATEGORY_OPTIONS } from '../spotCategories';
import { checkedPin } from '../social/teeCheck';
import { bangkokDay } from '../social/questPlan';
import { guardMemberText } from '../social/textRules';
import { ownUploadFolder } from '../media/ownMedia';
import { squeezed } from '../formText';
import { QUEST_LIMITS, questProblems } from '../questForm';
import { readSpotDetails, SPOT_LIMITS, spotDescription, spotHoursText, spotPhotosProblem, spotPriceText, spotProblems, spotTitleProblem } from '../spotForm';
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

const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const refuse = (message: string): never => {
  throw new MemberAuthError(message, 400);
};
const list = (value: unknown, maxItems: number, maxLength: number): string[] =>
  (Array.isArray(value) ? value : []).map((item) => text(item, maxLength)).filter(Boolean).slice(0, maxItems);

// The covers the challenge form offers are files of the site itself
const CHALLENGE_COVERS = new Set<string>(ALL_CHALLENGE_COVER_URLS);

/** Our own cover for challenges, or a picture the member uploaded; a link to another site can change or go away */
function questImage(value: unknown): string {
  const url = text(value, 500);
  if (!CHALLENGE_COVERS.has(url) && !ownUploadFolder(url)) refuse('เลือกรูปปกจากในฟอร์ม หรืออัปโหลดรูปของคุณก่อนนะ');
  return url;
}

/** At most 10 a day. Counted after the checks, so one sent back to be fixed is not one of the ten */
async function countToday(member: Member, kind: 'spot' | 'quest', message: string): Promise<void> {
  if (await isRateLimited(`member-${kind}:${member.id}`, 10, 24 * 60 * 60 * 1000)) throw new MemberAuthError(message, 429);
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
  // lib/spotForm.ts holds the standard: a place that does not meet it is refused with the reason (BE-532)
  const details = readSpotDetails(input.details);
  if (!details) return refuse('ฟอร์มแนะนำสถานที่มีเวอร์ชันใหม่แล้ว โหลดหน้านี้ใหม่แล้วลองอีกครั้งนะ');
  const stop = (problem: string | null | undefined) => { if (problem) refuse(problem); };
  const title = squeezed(text(input.title, 120));
  const category = text(input.category, 30);
  stop(spotTitleProblem(title));
  if (!SPOT_CATEGORIES.has(category)) refuse('เลือกประเภทสถานที่ก่อนนะ');
  // Photos the member uploaded here; a stock picture would show people a place that is not this one
  const photos = [...new Set(list(input.photos, 20, 500))].filter((url) => ownUploadFolder(url) === 'spot').slice(0, SPOT_LIMITS.photosMax);
  stop(spotPhotosProblem(photos));
  Object.values(spotProblems(details)).forEach(stop);
  const { latitude, longitude, province } = await checkedPin(input);
  const district = squeezed(text(input.district, 40));
  if (district.length < 2) refuse('บอกย่าน เขต หรืออำเภอก่อนนะ');
  if (containsContactInfo(district)) refuse('ห้ามใส่เบอร์โทร ไลน์ หรือลิงก์ในช่องย่าน');
  const description = spotDescription(details);
  await guardMemberText(member, [title, details.story, ...details.highlights, details.knowBefore, details.transitInfo].join(' '), 'แนะนำสถานที่');

  const mine = await spotsSuggestedBy(member.id);
  if (mine.filter((spot) => spot.publicationStatus === 'draft' && !spot.reviewRejectedAt).length >= MAX_WAITING) {
    throw new MemberAuthError(`มีสถานที่รอทีมงานตรวจอยู่ ${MAX_WAITING} แห่งแล้ว รอผลก่อนแล้วค่อยส่งเพิ่มนะ`, 429);
  }
  const nameKey = (name: string) => name.replace(/\s+/g, '').toLowerCase();
  const key = nameKey(title);
  // The same name in the province, or one name inside the other within about 100 metres ("ไร่ชาลุงเดช" and "ไร่ชาลุงเดช แม่แตง")
  const isSame = (spot: LifestyleSpotItem) => {
    const other = nameKey(spot.title);
    if (spot.province === province && other === key) return true;
    const isNear = Math.abs(Number(spot.latitude) - latitude) < 0.001 && Math.abs(Number(spot.longitude) - longitude) < 0.001;
    return isNear && other.length >= 4 && (other.includes(key) || key.includes(other));
  };
  const same = (await allSpots()).find(isSame);
  if (same) throw new MemberAuthError(same.suggestedByMemberId === member.id ? 'คุณส่งสถานที่นี้มาแล้ว' : `มี "${same.title}" อยู่แล้ว ลองค้นหาในหน้าที่เที่ยวดูนะ`, 409);

  await countToday(member, 'spot', 'ส่งสถานที่ได้วันละ 10 แห่ง ลองใหม่พรุ่งนี้นะ');
  return db.createSpot({
    title,
    category: category as LifestyleSpotItem['category'],
    categoryLabel: defaultSpotCategoryLabel(category),
    province,
    district,
    image: photos[0],
    galleryImages: photos,
    openHours: spotHoursText(details),
    price: spotPriceText(details),
    bestTime: details.bestTime.join(' · '),
    vibeTags: [],
    description,
    highlights: details.highlights,
    facilities: details.facilities,
    transitInfo: details.transitInfo || undefined,
    googleMapsUrl: coordinatesMapUrl(latitude, longitude),
    rating: 0,
    reviewsCount: 0,
    latitude,
    longitude,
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
 * XP); `me` and `friends` start at once, unlisted and without XP. All of them count posts made from the challenge's own
 * page (BE-532: a public one used to arrive with nothing to count, so staff had to finish it). Those can be shared only by link, so the id is random instead of a time.
 */
export async function proposeQuest(member: Member, input: Record<string, unknown>): Promise<ChallengeQuest> {
  const audience = input.audience === 'me' || input.audience === 'friends' ? input.audience : null;
  if (audience) guardCreator(member);
  else guardOrganizer(member);
  const title = squeezed(text(input.title, 100));
  const objective = text(input.objective, QUEST_LIMITS.objectiveMax);
  const badgeLabel = squeezed(text(input.badgeLabel, 40));
  const steps = list(input.steps, QUEST_LIMITS.stepsMax, QUEST_LIMITS.stepMax);
  const total = Number(input.total);
  const category = questCategoryId(text(input.category, 40));
  if (!isQuestCategory(category)) throw new MemberAuthError('เลือกหมวดของชาเลนจ์ก่อนนะ', 400);
  const startIso = text(input.startDate, 10);
  const endIso = text(input.endDate, 10);
  for (const problem of Object.values(questProblems({ title, objective, steps, total, badgeLabel, startDate: startIso, endDate: endIso }, audience ?? 'public', bangkokDay()))) if (problem) refuse(problem);
  const image = questImage(input.image);
  const rule: ChallengeQuest['rule'] = { targetTypes: [], count: total, posts: { tagged: true, ...(input.withPlace === true && { withPlace: true }) } };
  await guardMemberText(member, `${title} ${objective} ${steps.join(' ')} ${badgeLabel}`, 'เสนอชาเลนจ์');

  if (audience) {
    const running = (await questsProposedBy(member.id)).filter((quest) => quest.visibility === 'private' && quest.status !== 'ended');
    if (running.length >= MAX_PRIVATE_RUNNING) throw new MemberAuthError(`มีชาเลนจ์ส่วนตัวที่ยังไม่จบ ${MAX_PRIVATE_RUNNING} รายการแล้ว รอให้จบก่อนแล้วค่อยสร้างเพิ่มนะ`, 429);
    await countToday(member, 'quest', 'สร้างชาเลนจ์ได้วันละ 10 รายการ ลองใหม่พรุ่งนี้นะ');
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
      rule,
      creatorName: member.displayName,
      creatorAvatar: member.avatarUrl,
      participantsCount: 0,
      rewardPoints: 0,
      isOfficial: false,
      startDate: formatThaiDateBE(startIso),
      endDate: formatThaiDateBE(endIso),
      image,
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

  if (mine.some((quest) => quest.visibility !== 'private' && quest.status !== 'ended' && !quest.reviewRejectedAt && squeezed(quest.title) === title)) throw new MemberAuthError('คุณส่งชาเลนจ์ชื่อนี้มาแล้ว', 409);
  await countToday(member, 'quest', 'เสนอชาเลนจ์ได้วันละ 10 รายการ ลองใหม่พรุ่งนี้นะ');
  return db.createQuest({
    title,
    category: category as ChallengeQuest['category'],
    iconName: 'Zap',
    badgeLabel,
    targetGoal: objective,
    objective,
    steps,
    rule,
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
    image,
    createdByMemberId: member.id,
  });
}
