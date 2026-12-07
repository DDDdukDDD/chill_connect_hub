import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { tidyDisplayName, withoutSampleHandle } from '../displayName';
import { momentRepository } from '../moments';
import { MemberAuthError } from './accounts';
import { memberRepository } from './index';
import { sendSms, smsReady } from './sms';
import {
  NEW_ACCOUNT_DAYS, NEW_ACCOUNT_LIMITS, PLEDGE_VERSION, accountAgeDays, containsContactInfo, hasConfirmedIdentity, hasOpenRisk, isDisposableEmail, makeFlag, phoneCheckIsOn, riskTermsIn, trustLevel, trustOf, verifyFirstMessage,
} from './trust';
import {
  PROFILE_FIELD_KEYS, PROFILE_HIDDEN_BY_DEFAULT, PROFILE_TEXT_FIELDS,
  toPublicMember, type HostApplication, type Member, type MemberProfile, type ProfileFieldKey, type RiskFlag,
} from './types';

/**
 * Server-side trust and safety actions for members: sign-up checks, the community pledge, email
 * verification, profile details, host applications, reports and blocks, and the rules that hold back
 * new accounts. The rules themselves (levels, limits, word lists) live in trust.ts.
 */
export const EMAIL_VERIFY_HOURS = 48;
const DAY = 24 * 60 * 60 * 1000;
const hashToken = (secret: string) => createHash('sha256').update(secret).digest('hex');

export async function addRiskFlags(memberId: string, flags: RiskFlag[]): Promise<void> {
  if (!flags.length) return;
  const member = await memberRepository.findById(memberId);
  if (!member) return;
  // One flag per code and detail per day is enough for staff
  const seen = new Set((member.riskFlags ?? []).map((f) => `${f.code}|${f.detail}|${f.at.slice(0, 10)}`));
  const fresh = flags.filter((f) => !seen.has(`${f.code}|${f.detail}|${f.at.slice(0, 10)}`));
  if (fresh.length) await memberRepository.update(memberId, { riskFlags: [...(member.riskFlags ?? []), ...fresh].slice(-50) });
}

/** Run once right after an account is created */
export async function applySignupChecks(member: Member): Promise<Member> {
  const flags: RiskFlag[] = [];
  if (isDisposableEmail(member.email)) flags.push(makeFlag('disposable_email', member.email?.split('@')[1] ?? ''));
  const nameTerms = riskTermsIn(member.displayName);
  if (nameTerms.length || containsContactInfo(member.displayName)) flags.push(makeFlag('risky_name', nameTerms.join(', ') || 'มีช่องทางติดต่อในชื่อ'));
  // Several accounts from one place are allowed (owner 2026-10-25): the rule is one account per email
  if (!flags.length) return member;
  return memberRepository.update(member.id, { riskFlags: flags });
}

/* ---------- Pledge ---------- */

export async function acceptPledge(member: Member): Promise<Member> {
  if (member.pledgeAcceptedAt && member.pledgeVersion === PLEDGE_VERSION) return member;
  return memberRepository.update(member.id, { pledgeAcceptedAt: new Date().toISOString(), pledgeVersion: PLEDGE_VERSION });
}

/* ---------- Email verification ---------- */

/**
 * Prototype switch: SKIP_EMAIL_VERIFICATION=true marks emails as verified without sending a link,
 * so a deployment without a mailer (Vercel preview) can still join meetups and post. Turn off before launch.
 */
export function isEmailVerificationSkipped(): boolean {
  return process.env.SKIP_EMAIL_VERIFICATION === 'true';
}

export async function autoVerifyEmail(member: Member): Promise<Member> {
  if (!member.email || member.emailVerified) return member;
  return memberRepository.update(member.id, { emailVerified: true, emailVerification: undefined });
}

/** Returns the one-time token to email, or null when there is nothing to verify */
export async function createEmailVerification(member: Member): Promise<string | null> {
  if (!member.email || member.emailVerified) return null;
  const secret = randomBytes(32).toString('base64url');
  await memberRepository.update(member.id, { emailVerification: { tokenHash: hashToken(secret), expiresAt: new Date(Date.now() + EMAIL_VERIFY_HOURS * 60 * 60 * 1000).toISOString() } });
  return `${member.id}.${secret}`;
}

export async function verifyEmailWithToken(tokenInput: unknown): Promise<Member> {
  const invalid = new MemberAuthError('ลิงก์ยืนยันอีเมลไม่ถูกต้องหรือหมดอายุแล้ว กรุณาขอลิงก์ใหม่', 400);
  const token = typeof tokenInput === 'string' ? tokenInput : '';
  const dot = token.lastIndexOf('.');
  if (dot <= 0) throw invalid;
  const member = await memberRepository.findById(token.slice(0, dot));
  if (member?.emailVerified) return member; // opening the link twice is fine
  const pending = member?.emailVerification;
  // No email left (released to the person who proved it, accounts.ts releaseEmail): nothing to confirm
  if (!member || !member.email || !pending || new Date(pending.expiresAt).getTime() < Date.now()) throw invalid;
  const given = Buffer.from(hashToken(token.slice(dot + 1)));
  const stored = Buffer.from(pending.tokenHash);
  if (given.length !== stored.length || !timingSafeEqual(given, stored)) throw invalid;
  return memberRepository.update(member.id, { emailVerified: true, emailVerification: undefined });
}

/* ---------- Phone check ---------- */

const PHONE_CODE_MINUTES = 10;
const PHONE_RESEND_SECONDS = 60;
const PHONE_CODE_TRIES = 5;

const hashPhoneCode = (memberId: string, phone: string, code: string) => hashToken(`${memberId}:${phone}:${code}`);

/** A Thai mobile number as 0XXXXXXXXX, or null */
function normalizePhone(input: unknown): string | null {
  const digits = typeof input === 'string' ? input.replace(/[\s()-]/g, '').replace(/^\+?66/, '0') : '';
  return /^0[689]\d{8}$/.test(digits) ? digits : null;
}

/** Sends a code. `devCode` comes back only on a local server, which has no SMS to send it with */
export async function requestPhoneCode(member: Member, phoneInput: unknown): Promise<{ devCode?: string }> {
  const phone = normalizePhone(phoneInput);
  if (!phone) throw new MemberAuthError('ใส่เบอร์มือถือไทย 10 หลัก เช่น 0812345678');
  if (!phoneCheckIsOn()) throw new MemberAuthError('ระบบส่ง SMS ยังไม่พร้อม ลองใหม่ภายหลังนะ', 503);
  const owner = await memberRepository.findByVerifiedPhone(phone);
  if (owner) throw new MemberAuthError(owner.id === member.id ? 'เบอร์นี้ยืนยันแล้ว' : 'เบอร์นี้ใช้ยืนยันกับบัญชีอื่นแล้ว', 409);
  const last = member.phoneVerification?.sentAt;
  if (last && Date.now() - new Date(last).getTime() < PHONE_RESEND_SECONDS * 1000) throw new MemberAuthError('เพิ่งส่งรหัสไป รอสักครู่แล้วลองใหม่นะ', 429);
  const code = String(randomInt(100000, 1000000));
  if (smsReady()) await sendSms(phone, `รหัสยืนยัน Chillwaa ของคุณคือ ${code} (ใช้ได้ ${PHONE_CODE_MINUTES} นาที)`);
  const now = Date.now();
  await memberRepository.update(member.id, {
    phoneVerification: { phone, codeHash: hashPhoneCode(member.id, phone, code), expiresAt: new Date(now + PHONE_CODE_MINUTES * 60 * 1000).toISOString(), sentAt: new Date(now).toISOString(), attempts: 0 },
  });
  return smsReady() ? {} : { devCode: code };
}

export async function confirmPhoneCode(member: Member, codeInput: unknown): Promise<Member> {
  const pending = member.phoneVerification;
  if (!pending || new Date(pending.expiresAt).getTime() < Date.now() || pending.attempts >= PHONE_CODE_TRIES) {
    throw new MemberAuthError('รหัสหมดอายุแล้ว ขอรหัสใหม่อีกครั้งนะ');
  }
  const given = Buffer.from(hashPhoneCode(member.id, pending.phone, typeof codeInput === 'string' ? codeInput.trim() : ''));
  const stored = Buffer.from(pending.codeHash);
  if (given.length !== stored.length || !timingSafeEqual(given, stored)) {
    await memberRepository.update(member.id, { phoneVerification: { ...pending, attempts: pending.attempts + 1 } });
    throw new MemberAuthError('รหัสไม่ถูกต้อง ลองอีกครั้งนะ');
  }
  const owner = await memberRepository.findByVerifiedPhone(pending.phone);
  if (owner && owner.id !== member.id) throw new MemberAuthError('เบอร์นี้ใช้ยืนยันกับบัญชีอื่นแล้ว', 409);
  return memberRepository.update(member.id, { phone: pending.phone, phoneVerifiedAt: new Date().toISOString(), phoneVerification: undefined });
}

/* ---------- Posting rules ---------- */

/**
 * Called before a member posts a moment or a comment.
 * - Must be at least "verified" (identity confirmed and pledge accepted).
 * - Until trusted: a daily comment limit, and no contact details (links, phone numbers, LINE ids). Moments have no daily limit.
 * - Sales, investment and loan words are allowed through but flag the account for staff.
 */
export async function guardPosting(member: Member, kind: 'moment' | 'comment', text: string): Promise<void> {
  const level = trustLevel(member);
  if (level === 'new') {
    if (!hasConfirmedIdentity(member)) throw new MemberAuthError('ยืนยันอีเมลก่อนนะ แล้วจะโพสต์และคอมเมนต์ได้ (ดูที่หน้าโปรไฟล์)', 403);
    throw new MemberAuthError('รับคำมั่นของคอมมูนิตี้ก่อนนะ แล้วจะโพสต์และคอมเมนต์ได้ (ดูที่หน้าโปรไฟล์)', 403);
  }
  if (level !== 'trusted') {
    if (containsContactInfo(text)) {
      await addRiskFlags(member.id, [makeFlag('contact_info', text.slice(0, 80))]);
      throw new MemberAuthError(`บัญชีใหม่ยังใส่ลิงก์ เบอร์โทร หรือไอดีไลน์ไม่ได้ในช่วง ${NEW_ACCOUNT_DAYS} วันแรก`, 400);
    }
    if (kind === 'comment') {
      const since = Date.now() - DAY;
      const { items } = await momentRepository.query({ statuses: ['published', 'hidden'], sort: 'newest', page: 1, limit: 10_000 });
      const used = items.reduce((n, m) => n + m.comments.filter((c) => c.authorId === member.id && new Date(c.createdAt).getTime() > since).length, 0);
      if (used >= NEW_ACCOUNT_LIMITS.commentsPerDay) throw new MemberAuthError(`บัญชีใหม่คอมเมนต์ได้วันละ ${NEW_ACCOUNT_LIMITS.commentsPerDay} ครั้ง`, 429);
    }
  }
  const terms = riskTermsIn(text);
  if (terms.length) await addRiskFlags(member.id, [makeFlag('risky_text', `${kind === 'moment' ? 'โมเมนต์' : 'คอมเมนต์'}: ${terms.join(', ')}`)]);
}

/* ---------- Profile details ---------- */

const PROFILE_MAX: Record<(typeof PROFILE_TEXT_FIELDS)[number], number> = {
  bio: 240, occupation: 60, workplace: 80, education: 80, hometown: 40, livingArea: 60, relationshipStatus: 30, connectGoal: 120,
};

export async function updateProfileDetails(member: Member, input: unknown): Promise<Member> {
  if (!input || typeof input !== 'object') throw new MemberAuthError('ข้อมูลไม่ถูกต้อง');
  const raw = input as Record<string, unknown>;
  const current: MemberProfile = member.profile ?? { hidden: [...PROFILE_HIDDEN_BY_DEFAULT] };
  const next: MemberProfile = { ...current };
  const trusted = trustLevel(member) === 'trusted';
  const flags: RiskFlag[] = [];

  for (const key of PROFILE_TEXT_FIELDS) {
    if (raw[key] === undefined) continue;
    const value = typeof raw[key] === 'string' ? tidyDisplayName(raw[key] as string).trim().slice(0, PROFILE_MAX[key]) : '';
    if (value && !trusted && containsContactInfo(value)) {
      await addRiskFlags(member.id, [makeFlag('contact_info', `โปรไฟล์: ${value.slice(0, 60)}`)]);
      throw new MemberAuthError(`บัญชีใหม่ยังใส่ลิงก์ เบอร์โทร หรือไอดีไลน์ในโปรไฟล์ไม่ได้ในช่วง ${NEW_ACCOUNT_DAYS} วันแรก`, 400, key);
    }
    const terms = riskTermsIn(value);
    if (terms.length) flags.push(makeFlag('risky_text', `โปรไฟล์: ${terms.join(', ')}`));
    next[key] = value || undefined;
  }
  if (Array.isArray(raw.hidden)) {
    next.hidden = raw.hidden.filter((k): k is ProfileFieldKey => typeof k === 'string' && (PROFILE_FIELD_KEYS as readonly string[]).includes(k));
  }
  const updated = await memberRepository.update(member.id, { profile: next });
  await addRiskFlags(member.id, flags);
  return updated;
}

const AGE_BANDS: [number, string][] = [[25, '18–24'], [35, '25–34'], [45, '35–44'], [55, '45–54'], [200, '55+']];

/** What anyone may see of a member: only fields that are filled in and not hidden, and badges that were really checked */
export function publicProfileOf(member: Member, viewer: Member | null) {
  const profile = member.profile ?? { hidden: [...PROFILE_HIDDEN_BY_DEFAULT] };
  const isMe = viewer?.id === member.id;
  const show = (key: ProfileFieldKey) => !profile.hidden.includes(key);
  const prefs = member.preferences;
  const age = prefs?.birthYear ? new Date().getFullYear() - prefs.birthYear : undefined;
  const trust = trustOf(member);
  const about: Partial<Record<ProfileFieldKey, string>> = {};
  for (const key of PROFILE_TEXT_FIELDS) if (profile[key] && show(key)) about[key] = profile[key];
  return {
    id: member.id,
    // Sample accounts drop their English handle in brackets, as toPublicMember does (TR-003)
    displayName: ((name: string) => (member.email?.endsWith('@sample.invalid') ? withoutSampleHandle(name) : name))(tidyDisplayName(member.displayName).trim() || member.displayName),
    avatarUrl: member.avatarUrl,
    memberSince: member.createdAt,
    about,
    gender: prefs?.gender && show('gender') ? prefs.gender : undefined,
    ageBand: age !== undefined && show('age') ? AGE_BANDS.find(([max]) => age < max)?.[1] : undefined,
    province: prefs?.province && show('province') ? prefs.province : undefined,
    interests: prefs && show('interests') ? prefs.interests : undefined,
    // Badges: each one is a fact the server checked
    badges: {
      emailVerified: trust.emailVerified,
      // Own badges: a sign-in is not a confirmed email
      // A sub-account stands on its owner's identity (BE-393): it gets no badge of its own for that
      socialSignIn: !trust.emailVerified && member.providers.length > 0,
      phoneVerified: trust.phoneVerified,
      pledged: trust.pledged,
      trusted: trust.level === 'trusted',
      approvedHost: trust.hostStatus === 'approved',
      hostKind: trust.hostStatus === 'approved' ? member.hostApplication?.kind : undefined,
    },
    isMe,
    /** Development sample account: the profile says so */
    isSampleAccount: Boolean(member.isSample),
    viewer: viewer && !isMe
      ? { isFollowing: Boolean(viewer.followingIds?.includes(member.id)), hasBlocked: Boolean(viewer.blockedIds?.includes(member.id)), hasReported: Boolean(member.reportsReceived?.some((r) => r.byId === viewer.id)) }
      : undefined,
  };
}

/* ---------- Host applications ---------- */

export async function submitHostApplication(member: Member, input: unknown): Promise<Member> {
  if (trustLevel(member) === 'new') throw new MemberAuthError(verifyFirstMessage(member), 403);
  if (member.hostApplication?.status === 'approved') throw new MemberAuthError('คุณได้รับอนุมัติแล้ว');
  if (member.hostApplication?.status === 'pending') throw new MemberAuthError('คำขอของคุณกำลังรอทีมงานตรวจ');
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const kind = (['host', 'venue', 'organizer'] as const).find((k) => k === raw.kind);
  if (!kind) throw new MemberAuthError('กรุณาเลือกประเภท');
  const about = typeof raw.about === 'string' ? raw.about.replace(/\s+/g, ' ').trim().slice(0, 600) : '';
  if (about.length < 30) throw new MemberAuthError('เล่าให้ทีมงานฟังอีกนิด อย่างน้อย 30 ตัวอักษร ว่าอยากจัดอะไรและเคยทำอะไรมาบ้าง');
  let link: string | undefined;
  if (typeof raw.link === 'string' && raw.link.trim()) {
    link = raw.link.trim().slice(0, 200);
    if (!/^https:\/\/[^\s]+\.[^\s]+$/i.test(link)) throw new MemberAuthError('ลิงก์ต้องขึ้นต้นด้วย https://');
  }
  const application: HostApplication = { kind, about, link, status: 'pending', submittedAt: new Date().toISOString() };
  const terms = riskTermsIn(about);
  const updated = await memberRepository.update(member.id, { hostApplication: application });
  if (terms.length) await addRiskFlags(member.id, [makeFlag('risky_text', `คำขอโฮสต์: ${terms.join(', ')}`)]);
  return updated;
}

/* ---------- Reports and blocks ---------- */

export const MEMBER_REPORT_REASONS = ['ชวนลงทุน ขายของ หรือขายประกัน', 'โปรไฟล์ปลอมหรือแอบอ้าง', 'คุกคามหรือพูดจาไม่เหมาะสม', 'ขอเงินหรือข้อมูลส่วนตัว', 'อื่นๆ'] as const;

export async function reportMember(reporter: Member, targetId: string, reasonInput: unknown): Promise<void> {
  if (reporter.id === targetId) throw new MemberAuthError('รายงานตัวเองไม่ได้');
  if (trustLevel(reporter) === 'new') throw new MemberAuthError(verifyFirstMessage(reporter), 403);
  const target = await memberRepository.findById(targetId);
  if (!target) throw new MemberAuthError('ไม่พบสมาชิก', 404);
  if (target.reportsReceived?.some((r) => r.byId === reporter.id)) throw new MemberAuthError('คุณรายงานสมาชิกคนนี้ไปแล้ว ทีมงานกำลังตรวจสอบ', 409);
  const reason = typeof reasonInput === 'string' ? reasonInput.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  if (reason.length < 3) throw new MemberAuthError('กรุณาเลือกเหตุผล');
  const reports = [...(target.reportsReceived ?? []), { byId: reporter.id, reason, at: new Date().toISOString() }];
  await memberRepository.update(target.id, { reportsReceived: reports });
  await addRiskFlags(target.id, [makeFlag('reported', `${reports.length} คนรายงาน · ล่าสุด: ${reason}`)]);
}

export async function setBlocked(member: Member, targetId: string, blocked: boolean): Promise<Member> {
  if (member.id === targetId) throw new MemberAuthError('บล็อกตัวเองไม่ได้');
  const current = new Set(member.blockedIds ?? []);
  if (blocked) current.add(targetId);
  else current.delete(targetId);
  // Blocking someone also stops following them
  const following = blocked ? (member.followingIds ?? []).filter((id) => id !== targetId) : member.followingIds;
  return memberRepository.update(member.id, { blockedIds: [...current].slice(0, 500), ...(following && { followingIds: following }) });
}

/* ---------- Following ---------- */

export async function setFollowing(member: Member, targetId: string, follow: boolean): Promise<Member> {
  if (member.id === targetId) throw new MemberAuthError('ติดตามตัวเองไม่ได้');
  const current = new Set(member.followingIds ?? []);
  if (follow) {
    const target = await memberRepository.findById(targetId);
    if (!target || target.status !== 'active') throw new MemberAuthError('ไม่พบสมาชิก', 404);
    if (member.blockedIds?.includes(targetId)) throw new MemberAuthError('เลิกบล็อกสมาชิกคนนี้ก่อน จึงจะติดตามได้');
    current.add(targetId);
  } else current.delete(targetId);
  return memberRepository.update(member.id, { followingIds: [...current].slice(0, 2000) });
}

/** How many active members follow this member */
export async function followerCount(memberId: string): Promise<number> {
  return memberRepository.countFollowers(memberId);
}

/**
 * The member's own followers and following, for the lists on their profile. Only active members, and nobody either
 * side has blocked, so the lists can come out shorter than the counts for a while.
 */
export async function followLists(member: Member) {
  // Only the people on either list, not every member (it read them all until 2026-11-08)
  const following = new Set(member.followingIds ?? []);
  const people = await memberRepository.findByIds([...new Set([...following, ...(await memberRepository.followerIds(member.id))])]);
  const visible = [...people.values()]
    .filter((m) => m.status === 'active' && m.id !== member.id && !member.blockedIds?.includes(m.id) && !m.blockedIds?.includes(member.id))
    .map((m) => ({
      id: m.id,
      name: tidyDisplayName(m.displayName).trim() || m.displayName,
      avatar: m.avatarUrl ?? '',
      isFollowing: following.has(m.id),
      followsMe: Boolean(m.followingIds?.includes(member.id)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'th'));
  return { followers: visible.filter((p) => p.followsMe), following: visible.filter((p) => p.isFollowing) };
}

/** Longest search word read; a name is at most about 40 letters */
export const SEARCH_WORD_MAX = 40;

/**
 * Members found by name for the site's search (TR-012, BE-440), for a signed-in viewer only. Leaves out the viewer,
 * anyone either side has blocked, and members with open risk flags. People the viewer follows or who follow them
 * come first, then names that start with the word.
 */
export async function searchMembers(viewer: Member, word: string, limit = 6) {
  const text = word.replace(/\s+/g, ' ').trim().slice(0, SEARCH_WORD_MAX);
  if (!text) return [];
  const ids = await memberRepository.searchByName(text, 40);
  const byId = await memberRepository.findByIds(ids);
  const following = new Set(viewer.followingIds ?? []);
  const lower = text.toLowerCase();
  return ids
    .map((id) => byId.get(id))
    .filter((m): m is Member => Boolean(m) && m!.status === 'active' && m!.id !== viewer.id && !viewer.blockedIds?.includes(m!.id) && !m!.blockedIds?.includes(viewer.id) && !hasOpenRisk(m!))
    .map((m, at) => {
      const name = toPublicMember(m).displayName;
      const followsMe = Boolean(m.followingIds?.includes(viewer.id));
      return { person: { id: m.id, name, avatar: m.avatarUrl ?? '', isFollowing: following.has(m.id), followsMe }, rank: (following.has(m.id) || followsMe ? 2 : 0) + (name.toLowerCase().startsWith(lower) ? 1 : 0), at };
    })
    .sort((a, b) => b.rank - a.rank || a.at - b.at)
    .slice(0, limit)
    .map(({ person }) => person);
}

/**
 * Members worth following: active, verified, with published moments, most recent posters first.
 * Leaves out the viewer, members they already follow or blocked, and members with open risk flags.
 */
export async function suggestedMembers(viewer: Member | null, limit = 5) {
  const { items: moments } = await momentRepository.query({ statuses: ['published'], sort: 'newest', page: 1, limit: 300 });
  const skip = new Set([viewer?.id, ...(viewer?.followingIds ?? []), ...(viewer?.blockedIds ?? [])]);
  // Only the people who posted, in one read
  const byId = await memberRepository.findByIds(moments.map((m) => m.authorId).filter((id): id is string => Boolean(id)));
  const posts = new Map<string, { count: number; image?: string }>();
  for (const moment of moments) {
    if (!moment.authorId) continue;
    const entry = posts.get(moment.authorId) ?? { count: 0, image: moment.images[0] };
    entry.count += 1;
    posts.set(moment.authorId, entry);
  }
  // People who like the same สาย come first (FEED_PLAN step 3.5); the answer never says why, since interests are private
  const interestsOf = (member?: Member | null) => {
    const i = member?.preferences?.interests;
    return new Set([...(i?.communityCategories ?? []), ...(i?.spotVibes ?? []), ...(i?.fairCategories ?? [])]);
  };
  const mine = interestsOf(viewer);
  const shared = (member: Member) => (mine.size ? [...interestsOf(member)].filter((x) => mine.has(x)).length : 0);
  const picks: { id: string; displayName: string; avatarUrl?: string; momentCount: number; trusted: boolean; approvedHost: boolean; isSample: boolean; match: number }[] = [];
  for (const [id, entry] of posts) {
    const member = byId.get(id);
    if (!member || member.status !== 'active' || skip.has(id) || trustLevel(member) === 'new' || hasOpenRisk(member)) continue;
    const trust = trustOf(member);
    picks.push({
      id,
      // Sample accounts lose their "(Kee_Explorer)" handle, as everywhere else (toPublicMember, TR-003)
      displayName: toPublicMember(member).displayName,
      avatarUrl: member.avatarUrl,
      momentCount: entry.count,
      trusted: trust.level === 'trusted',
      approvedHost: trust.hostStatus === 'approved',
      isSample: Boolean(member.isSample),
      match: shared(member),
    });
  }
  // Same สาย first, then the people who post most; the order before was newest poster first, kept as the last tie-break
  return picks
    .map((pick, at) => ({ pick, at }))
    .sort((a, b) => b.pick.match - a.pick.match || b.pick.momentCount - a.pick.momentCount || a.at - b.at)
    .slice(0, limit)
    .map(({ pick }) => ({ ...pick, match: undefined }));
}

export { accountAgeDays };

/**
 * How many active members picked at least one of these สาย (communityCategories) in onboarding. A number only:
 * never who they are, since interests are private answers. Used by the onboarding "บอกสิ่งที่ชอบ" side panel.
 */
export async function interestPeopleCount(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  return memberRepository.countCommunityInterest(ids);
}
