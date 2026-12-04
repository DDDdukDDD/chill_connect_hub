import type { ChallengeQuest, QuestRule } from '@/data/mockData';
import { parseQuestDate } from './questLifecycle';
import { planNeeded } from './social/questPlan';

const THAI_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const shortYear = (d: Date) => String((d.getFullYear() + 543) % 100).padStart(2, '0');
const dayMonth = (d: Date) => `${d.getDate()} ${THAI_MONTHS_SHORT[d.getMonth()]}`;

/** "1 พ.ย. – 6 ธ.ค. 69", or "1 พ.ย. 69 – 31 ม.ค. 70" across a new year; empty without both dates */
/** A กิจกรรมสนุกๆ: one outing and one post, not a challenge (owner 2026-11-29) */
export const isFunActivity = (quest: Pick<ChallengeQuest, 'kind'>): boolean => quest.kind === 'fun';

/** The word for one item: กิจกรรม for a กิจกรรมสนุกๆ (a Circle's quest carries `fun`), else ชาเลนจ์ */
export const questWord = (quest: { kind?: string; fun?: boolean } | null | undefined): 'กิจกรรม' | 'ชาเลนจ์' =>
  quest?.fun || quest?.kind === 'fun' ? 'กิจกรรม' : 'ชาเลนจ์';

/** For a group of items: one word when they agree, none when they mix (ชาเลนจ์ + กิจกรรม) */
export const groupWord = (quests: { kind?: string; fun?: boolean }[]): string => {
  const words = new Set(quests.map(questWord));
  return words.size === 1 ? [...words][0] : '';
};

/** A new member's first step (like, follow, save, join): shown in onboarding and My Hub, not in the challenge list */
export const isFirstStep = (quest: Pick<ChallengeQuest, 'rule'>): boolean => Boolean(quest.rule?.actions);

export function questDateRange(quest: Pick<ChallengeQuest, 'startDate' | 'endDate'>): string {
  const from = parseQuestDate(quest.startDate, false);
  const to = parseQuestDate(quest.endDate, true);
  if (from === null || to === null) return '';
  const a = new Date(from);
  const b = new Date(to);
  // The month is said once when both days share it: "16–22 พ.ย. 69"; a one-day challenge is just that day
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return a.getDate() === b.getDate() ? `${dayMonth(b)} ${shortYear(b)}` : `${a.getDate()}–${dayMonth(b)} ${shortYear(b)}`;
  }
  // A dash between two dates with spaces in them gets a space on both sides ("16 พ.ย. – 31 ธ.ค. 69"), as across years
  return a.getFullYear() === b.getFullYear() ? `${dayMonth(a)} – ${dayMonth(b)} ${shortYear(b)}` : `${dayMonth(a)} ${shortYear(a)} – ${dayMonth(b)} ${shortYear(b)}`;
}

/** One challenge date as "28 ก.พ. 70", whichever way it was stored; the stored text when it cannot be read */
export function questDay(value: string | undefined): string {
  const ts = parseQuestDate(value, false);
  if (ts === null) return value ?? '';
  const d = new Date(ts);
  return `${dayMonth(d)} ${shortYear(d)}`;
}

/**
 * What the screens need to present a challenge: its reward, the answer of GET /api/quests/[id],
 * and its rules put into words. Everything said here follows how the server really counts a challenge
 * (lib/social/questProgress.ts), so a screen never promises a check the product does not do.
 */
export interface QuestRewardProfile {
  type: 'brand_partner' | 'hub_central';
  title: string;
  shortTitle?: string;
  partnerName: string;
  voucherCodePrefix?: string;
  exclusiveNotice?: string;
  terms?: string;
  hubRewardNote?: string;
}

export type BrandVoucherReward = QuestRewardProfile;

/** The most characters a short prize label may have, so it fits the strip on a challenge card */
export const PRIZE_LABEL_MAX = 24;

/** Characters as people count them: a Thai letter with its vowel and tone marks is one */
export function prizeLabelLength(text: string): number {
  return [...new Intl.Segmenter('th', { granularity: 'grapheme' }).segment(text)].length;
}

/**
 * The prize as the challenge card shows it: the host's short label, else the full title without its
 * "(มูลค่า ...)" part and a trailing "+ N XP" (the XP sticker says that). Empty when the challenge gives XP only.
 */
export function questPrizeLabel(quest: Pick<ChallengeQuest, 'brandReward'>): string {
  const reward = quest.brandReward;
  if (!reward) return '';
  // A short label that only repeats the XP ("+400 XP", which the XP sticker says) gives way to the title
  const short = reward.shortTitle?.trim();
  const label = (short && !/^\+?\s*[\d,]+\s*XP$/i.test(short) ? short : '') || reward.title.replace(/\s*\(มูลค่า[^)]*\)/g, '').replace(/\s*\+\s*[\d,]+\s*XP\s*$/i, '').trim();
  return label.startsWith('สะสม XP') ? '' : label;
}

/** The terms of a challenge that names no reward; the challenge page leaves this note out (it says the same) */
export const GENERIC_HUB_TERMS = 'นำ XP ไปเลือกของรางวัลที่ต้องการได้ตลอดเวลา';

export function getQuestBrandReward(quest: Pick<ChallengeQuest, 'brandReward'> | null | undefined): QuestRewardProfile {
  if (quest?.brandReward) return quest.brandReward as QuestRewardProfile;

  // A challenge that names no reward is a platform challenge: XP, spent on any reward
  return {
    type: 'hub_central',
    title: 'สะสม XP แลกของรางวัลที่ชอบ',
    partnerName: 'Chillwaa',
    hubRewardNote: 'ชาเลนจ์กิจกรรมกลางของระบบ รับแต้มสะสมอิสระเพื่อนำไปเลือกแลกของรางวัลในหน้า /rewards',
    terms: GENERIC_HUB_TERMS,
  };
}

type Evidence = NonNullable<QuestRule['minEvidence']>;

/** GET /api/quests/[id]: where to go for the challenge and what the server counted for the signed-in member */
export interface QuestDetail {
  tracked: boolean;
  minEvidence: Evidence | null;
  targets: { targetType: string; id: string; title: string; image?: string; detail?: string; href: string; visited: boolean }[];
  targetsTotal: number;
  browseHref: string | null;
  quest?: ChallengeQuest;
  mine: {
    joined: boolean;
    current: number;
    total: number | null;
    completed: boolean;
    voucherCode: string | null;
    voucherUsedAt?: string | null;
    /** Set once the challenge is finished */
    finishedAt?: string | null;
    /** The places the member went for a finished challenge, oldest first, with their own photo when they shared one */
    memories?: { targetType: string; id: string; title: string; image?: string; ownPhoto: boolean; href: string; at: string }[];
  } | null;
  /** After finishing: one running challenge the member has not joined */
  next?: { id: string; title: string; image: string | null; rewardPoints: number; rewardTitle: string | null } | null;
  /** A few more open challenges, the same category first */
  /** Open challenges to go on to, whole (drawn as /challenges tiles); `period` is the date range text */
  related?: (ChallengeQuest & { period: string })[];
}

/** Said beside the places, to a member who is doing the challenge */
export const EVIDENCE_HINTS: Record<Evidence, string> = {
  marked: 'ไปถึงแล้วเปิดหน้าสถานที่ กด "มาที่นี่แล้ว" ระบบจะนับให้ทันที',
  moment: 'ไปถึงแล้วแชร์โมเมนต์พร้อมรูปจากที่นั่น ระบบจะนับให้ทันที',
  checkin: 'ไปร่วมตี้แล้วให้โฮสต์เช็กอินให้ ระบบจะนับให้ทันที',
};

/** How each visit is confirmed, in the wording of the rules */
const PROOF_LINES: Record<Evidence, string> = {
  marked: 'กดยืนยัน "มาที่นี่แล้ว" ด้วยตนเองในหน้าของสถานที่นั้น',
  moment: 'โพสต์โมเมนต์พร้อมรูปถ่ายจากสถานที่นั้น',
  checkin: 'โฮสต์ผู้จัดตี้เช็กอินให้ ณ จุดนัดพบ',
};

export const SELF_NOTED_HINT = 'ชาเลนจ์นี้ยังไม่มีระบบตรวจให้ คุณบันทึกเองได้เพื่อเตือนตัวเองว่าทำไปถึงไหนแล้ว การบันทึกเองยังไม่ได้ XP หรือของรางวัล';

const KINDS = {
  spot: { noun: 'สถานที่', unit: 'แห่ง' },
  community: { noun: 'ตี้', unit: 'ครั้ง' },
  fair: { noun: 'อีเวนต์', unit: 'งาน' },
} as const;

// A rule names categories by id; these are the words a visitor knows them by
const CATEGORY_WORDS: Record<string, string> = {
  cafe: 'คาเฟ่',
  park: 'สวนสาธารณะ',
  art: 'แกลเลอรีและหอศิลป์',
  museum: 'พิพิธภัณฑ์',
  temple: 'วัด',
  nature: 'แหล่งธรรมชาติ',
  market: 'ตลาด',
  beach: 'ชายหาด',
  viewpoint: 'จุดชมวิว',
  oldtown: 'ย่านเมืองเก่า',
  heal: 'สายฮีลใจ',
  move: 'สายขยับตัว',
  chill: 'สายชิลล์',
  learn: 'สายเรียนรู้',
};

export interface QuestRulesText {
  /** 'แห่ง', 'ครั้ง' or 'งาน' */
  unit: string;
  /** What counts, e.g. "คาเฟ่ที่อยู่ในระบบ" or "กิจกรรมคอมมูนิตี้ที่ชื่อมีคำว่า HYROX" */
  scope: string;
  /** How one visit is confirmed */
  proof: string;
  /** false: the go step already says how it counts, so the join steps leave the proof line out (it stays in the rules) */
  proofIsStep?: boolean;
  /** Why going to the same one twice adds nothing */
  onceEach: string;
  /** The step that says where to go and how many, with {n} for the number */
  goStep: string;
  /** Who may take part, when the rule narrows it (a welcome challenge for new members) */
  eligible?: string;
}

/** Where a first-step challenge (QuestRule.actions) is done, and the button's words */
export function questActionLink(rule: QuestRule | undefined): { href: string; label: string } | null {
  const action = rule?.actions;
  if (!action) return null;
  if (action.kind === 'like' || action.kind === 'follow') return { href: '/moments', label: 'ไปดูโมเมนต์' };
  if (action.kind === 'join') return { href: '/community', label: 'ไปดูตี้' };
  if (action.targetType === 'fair') return { href: '/events', label: 'ไปดูอีเวนต์' };
  if (action.targetType === 'spot') return { href: '/spots', label: 'ไปดูที่เที่ยว' };
  return { href: '/community', label: 'ไปดูตี้' };
}

const ACTION_WORDS: Record<string, { unit: string; scope: string; goStep: string }> = {
  like: { unit: 'โมเมนต์', scope: 'โมเมนต์ของเพื่อนๆ ที่คุณกดใจ', goStep: 'กดใจโมเมนต์ที่ชอบ ให้ครบ {n} โมเมนต์' },
  follow: { unit: 'คน', scope: 'เพื่อนที่คุณกดติดตาม', goStep: 'กดติดตามเพื่อนที่ชอบโมเมนต์ของเขา ให้ครบ {n} คน' },
  join: { unit: 'ตี้', scope: 'ตี้ที่คุณลงชื่อเข้าร่วม', goStep: 'ลงชื่อเข้าร่วมตี้ที่สนใจ ให้ครบ {n} ตี้' },
  'save:community': { unit: 'ตี้', scope: 'ตี้ที่คุณกดบันทึก', goStep: 'กดบันทึกตี้ที่สนใจ ให้ครบ {n} ตี้' },
  'save:fair': { unit: 'งาน', scope: 'อีเวนต์ที่คุณกดบันทึก', goStep: 'กดบันทึกอีเวนต์ที่สนใจ ให้ครบ {n} งาน' },
  'save:spot': { unit: 'แห่ง', scope: 'ที่เที่ยวที่คุณกดบันทึก', goStep: 'กดบันทึกที่เที่ยวที่สนใจ ให้ครบ {n} แห่ง' },
  save: { unit: 'รายการ', scope: 'สิ่งที่คุณกดบันทึก', goStep: 'กดบันทึกสิ่งที่สนใจ ให้ครบ {n} รายการ' },
};

/** The rule of a counted challenge in words; null for a challenge the server does not count */
export function describeQuestRule(rule: QuestRule | undefined, evidence: Evidence | null): QuestRulesText | null {
  if (!rule) return null;
  const eligible = rule.newMemberDays
    ? `สมาชิกใหม่ นับเฉพาะการไปภายใน ${rule.newMemberDays} วันแรกหลังสมัคร`
    : undefined;
  // A first step on the onboarding summary (owner 2026-11-14): a like, a follow, a save or a ตี้ signed up for
  if (rule.actions) {
    const words = ACTION_WORDS[rule.actions.kind === 'save' && rule.actions.targetType ? `save:${rule.actions.targetType}` : rule.actions.kind];
    return {
      unit: words.unit,
      scope: words.scope,
      proof: 'ทำในแอปแล้วนับทันที',
      proofIsStep: false,
      onceEach: 'ทำสำเร็จได้ครั้งเดียว',
      goStep: words.goStep,
      eligible: rule.newMemberDays ? `สมาชิกใหม่ ภายใน ${rule.newMemberDays} วันแรกหลังสมัคร` : undefined,
    };
  }
  // A starter challenge (owner 2026-11-11): one post from the phone, counted at once
  if (rule.posts?.tagged) {
    // Only posts made from the challenge (owner 2026-11-20): a running challenge was finished by a food post
    return {
      unit: 'โพสต์',
      scope: rule.posts.withPlace ? 'โมเมนต์ที่โพสต์จากหน้าชาเลนจ์นี้ และใส่ชื่อสถานที่' : 'โมเมนต์ที่โพสต์จากหน้าชาเลนจ์นี้',
      proof: 'นับทันทีที่โพสต์ เฉพาะโพสต์ที่เปิดจากปุ่ม "โพสต์โมเมนต์" ในหน้านี้ ระบบจะติดชื่อชาเลนจ์ไว้ที่โพสต์ให้',
      proofIsStep: false,
      onceEach: 'ทำสำเร็จได้ครั้งเดียว',
      goStep: rule.posts.withPlace ? 'กด "โพสต์โมเมนต์" ในหน้าชาเลนจ์นี้ แล้วใส่ชื่อสถานที่ ให้ครบ {n} โพสต์' : 'กด "โพสต์โมเมนต์" ในหน้าชาเลนจ์นี้ ให้ครบ {n} โพสต์',
      eligible,
    };
  }
  if (rule.posts) {
    return {
      unit: 'โพสต์',
      scope: rule.posts.withPlace ? 'โมเมนต์ที่ใส่ชื่อสถานที่' : 'โมเมนต์จากรูปในเครื่อง',
      proof: 'โพสต์แล้วนับทันที ไม่ต้องอยู่ที่นั่นตอนโพสต์',
      proofIsStep: false,
      onceEach: 'ทำสำเร็จได้ครั้งเดียว',
      goStep: rule.posts.withPlace ? 'โพสต์ร้านหรือมุมโปรดของคุณ แล้วใส่ชื่อสถานที่ ให้ครบ {n} โพสต์' : 'เลือกรูปที่ทำให้คุณยิ้มได้ แล้วโพสต์ ให้ครบ {n} โพสต์',
      eligible,
    };
  }
  if (rule.asHost) {
    return {
      unit: 'ตี้',
      scope: `ตี้ที่คุณเปิดเองเป็นโฮสต์ และมีเพื่อนมาเช็กอินอย่างน้อย ${rule.asHost} คน`,
      proof: `คุณเช็กอินเพื่อนที่มาถึงจุดนัดในหน้าตี้ของคุณ ครบ ${rule.asHost} คน`,
      onceEach: 'ตี้เดียวกันนับได้ 1 ครั้ง',
      goStep: `เปิดตี้ของคุณเอง แล้วมีเพื่อนมาเช็กอินอย่างน้อย ${rule.asHost} คน ให้ครบ {n} ตี้`,
      eligible,
    };
  }
  if (rule.withFriends) {
    const friend = rule.friendsVia === 'invite' ? 'เพื่อนที่คุณชวนมา หรือเพื่อนที่ชวนคุณมา' : 'เพื่อน (คนที่ชวนกันมา หรือติดตามกันและกัน)';
    const who = rule.withFriends > 1 ? `${friend} อย่างน้อย ${rule.withFriends} คน` : friend;
    return {
      unit: 'ตี้',
      scope: `ตี้ที่คุณไปพร้อม${who}`,
      proof: 'โฮสต์เช็กอินให้ทั้งคุณและเพื่อนที่จุดนัดพบ',
      onceEach: 'ตี้เดียวกันนับได้ 1 ครั้ง',
      goStep: `ชวน${rule.friendsVia === 'invite' ? 'เพื่อนสมัครผ่านลิงก์ชวนเพื่อนของคุณ' : 'เพื่อน'} แล้วไปตี้เดียวกัน ให้ครบ {n} ตี้`,
      eligible,
    };
  }
  const kind = KINDS[rule.targetTypes[0]] ?? KINDS.spot;
  const isEvent = rule.targetTypes[0] !== 'spot';
  const categories = (rule.categories ?? []).map((id) => CATEGORY_WORDS[id] ?? id);

  let scope: string;
  let goStep = '';
  if (rule.targetIds?.length) {
    goStep = `ไป${kind.noun}ที่ระบุไว้ในหน้านี้ให้ครบทั้ง {n} ${kind.unit}`;
    scope = `${kind.noun} ${rule.targetIds.length} ${kind.unit}ที่ระบุไว้ในหน้านี้`;
  } else {
    const what = categories.length ? (isEvent ? `${kind.noun}${categories.join(' หรือ')}` : categories.join(' หรือ')) : kind.noun;
    // A name word the kind already says ("ตลาด" for markets) is left out: "ตลาดที่ชื่อมีคำว่า "ตลาด"" read as the
    // system's rule, not a sentence (UX walk 2026-12-02); a word that narrows it (HYROX) still shows
    const words = (rule.keywords ?? []).filter((word) => !what.includes(word));
    const named = words.length ? `ที่ชื่อมีคำว่า ${words.map((word) => `"${word}"`).join(' หรือ ')}` : rule.keywords?.length ? '' : 'ที่อยู่ในระบบ';
    const where = rule.provinces?.length ? ` ในจังหวัด${rule.provinces.join(' หรือ ')}` : '';
    scope = `${what}${named}${where}`;
  }
  return {
    unit: kind.unit,
    scope,
    proof: PROOF_LINES[evidence ?? rule.minEvidence ?? 'marked'],
    onceEach: `${kind.noun}เดียวกันนับได้ 1 ครั้ง ไปซ้ำที่เดิมไม่นับเพิ่ม`,
    goStep: goStep || `ไป${scope} ให้ครบ {n} ${kind.unit}`,
    eligible,
    // A weekend challenge counts weekends, not places
    ...(rule.perWeekend && {
      unit: 'สุดสัปดาห์',
      scope: `${scope} ในวันเสาร์หรืออาทิตย์`,
      onceEach: 'สุดสัปดาห์เดียวกันนับ 1 ครั้ง ไม่ว่าจะไปกี่ที่',
      goStep: `ออกไป${scope} ทุกสุดสัปดาห์ ให้ครบ {n} สุดสัปดาห์`,
    }),
  };
}

/**
 * What to do, short enough for a card: "ไปตลาด 3 แห่ง". With `done`, what is left: "ไปตลาดอีก 1 แห่ง".
 * It says what the server counts, so a card never asks for something else than the challenge's page.
 */
export function questTodo(quest: Pick<ChallengeQuest, 'rule' | 'plan' | 'targetGoal' | 'objective' | 'total'>, done = 0): string {
  const { rule, plan } = quest;
  const left = (total: number) => `${done > 0 ? 'อีก ' : ''}${Math.max(1, total - done)}`;
  // "ไปตลาด 3 แห่ง" but "ไปตลาดอีก 1 แห่ง"
  const times = (what: string, total: number, unit: string) => `${what}${done > 0 && !/[a-z0-9]$/i.test(what) ? '' : ' '}${left(total)} ${unit}`;
  if (plan) return times('ทำตามแผน', planNeeded(plan), 'ครั้ง');
  if (!rule) return quest.targetGoal || quest.objective || `ทำให้ครบ ${quest.total} ครั้ง`;
  if (rule.actions) return describeQuestRule(rule, null)!.goStep.replace('{n}', left(rule.count));
  if (rule.posts) return times(rule.posts.withPlace ? 'ออกไปแล้วโพสต์' : 'โพสต์โมเมนต์', rule.count, 'ครั้ง');
  if (rule.count === 1 && rule.asHost) return `เปิดตี้ให้เพื่อนมาครบ ${rule.asHost} คน`;
  if (rule.count === 1 && rule.withFriends) return rule.withFriends > 1 ? `ไปตี้กับเพื่อน ${rule.withFriends} คน` : 'ไปตี้กับเพื่อนที่ชวนกันมา';
  if (rule.asHost) return times(`เปิดตี้ให้เพื่อนมาครบ ${rule.asHost} คน`, rule.count, 'ครั้ง');
  if (rule.withFriends) return times(rule.withFriends > 1 ? `ไปตี้กับเพื่อน ${rule.withFriends} คน` : 'ไปตี้กับเพื่อน', rule.count, 'ครั้ง');
  if (rule.perWeekend) return times('ออกไปเที่ยว', rule.count, 'สุดสัปดาห์');
  if (rule.targetTypes.length > 1) return times('ออกไปเที่ยว', rule.count, 'ครั้ง');
  const type = rule.targetTypes[0] ?? 'spot';
  const kind = type === 'spot' ? { noun: 'ที่เที่ยว', unit: 'แห่ง' } : KINDS[type];
  if (rule.targetIds?.length) return times(`ไป${kind.noun}ที่กำหนด`, rule.count, kind.unit);
  const categories = (rule.categories ?? []).map((id) => (id === 'art' ? 'แกลเลอรี' : CATEGORY_WORDS[id] ?? id)).join('หรือ');
  const what = type === 'spot' ? categories || kind.noun : `${kind.noun}${categories}`;
  // Two words are enough on a card; the challenge's page has them all
  const words = (rule.keywords ?? []).filter((word) => !what.includes(word)).slice(0, 2);
  return `${times(`ไป${what}${words.length ? ` ${words.join(' หรือ ')}` : ''}`, rule.count, kind.unit)}${rule.provinces?.length ? ` ใน${rule.provinces.join(' หรือ ')}` : ''}`;
}

/** Days left that make a challenge "ใกล้ปิดแล้ว" */
const CLOSING_DAYS = 30;

/** When to do it, for a card: the days left when they are few, else the last day, else no hurry */
export function questClosing(quest: Pick<ChallengeQuest, 'startsInDays' | 'daysRemaining' | 'endDate'>): { text: string; tone: 'urgent' | 'soon' | 'plain' } {
  if (quest.startsInDays) return { text: `อีก ${quest.startsInDays} วันเริ่ม`, tone: 'soon' };
  const days = quest.daysRemaining;
  if (days !== undefined && days <= 0) return { text: 'จบแล้ว', tone: 'plain' };
  if (days === undefined || days > 90) return { text: 'ไม่ต้องรีบ', tone: 'plain' };
  if (days > CLOSING_DAYS) return { text: `ถึง ${questDay(quest.endDate)}`, tone: 'plain' };
  return { text: days <= 1 ? 'วันสุดท้าย' : `เหลือ ${days} วัน`, tone: days <= 5 ? 'urgent' : 'plain' };
}

/** Progress a member notes for themselves on a challenge the server does not count, kept in this browser */
export const NOTES_KEY = 'cch_quest_notes';
export function readNotes(): Record<string, number> {
  try {
    const parsed = JSON.parse(localStorage.getItem(NOTES_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}
