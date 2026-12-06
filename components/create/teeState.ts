import type { Form } from '@/components/CreateEventModal';
import { TEE_IDEAS, type TeeIdea } from '@/data/teeIdeas';
import { isValidTimeRange } from '@/lib/dateUtils';
import { NIGHTLIFE_CATEGORY, nightlifeAgeMessage } from '@/lib/members/nightlife';
import { teeExtraProblem, teeMeetingPointProblem, teeMissingAnswer, teeOverviewProblem, teeTitleProblem, type TeeDetails } from '@/lib/teeForm';
import { hostGenderBlock, type MemberGender } from '@/lib/members/genderRule';

/** What the ตี้ steps read and check; the rules themselves are in lib/teeForm.ts, shared with the server */
export type CostMode = '' | 'free' | 'own' | 'split' | 'fixed';
export type TeeErrors = Partial<Record<keyof Form, string>>;

export const COST_MODES: Array<{ id: Exclude<CostMode, ''>; label: string }> = [
  { id: 'free', label: 'ฟรี' },
  { id: 'own', label: 'ต่างคนต่างจ่าย' },
  { id: 'split', label: 'หารกัน' },
  { id: 'fixed', label: 'มีค่าเข้าร่วม' },
];
const AMOUNT = /^\d{1,3}(,?\d{3})*(\s*-\s*\d{1,3}(,?\d{3})*)?$/;

export function teePrice(form: Pick<Form, 'costMode' | 'costAmount' | 'costFor'>): string {
  const amount = form.costAmount.replace(/\s*-\s*/, '-').trim();
  if (form.costMode === 'free') return 'ฟรี';
  if (form.costMode === 'own') return `ต่างคนต่างจ่าย ประมาณ ${amount} บาท`;
  if (form.costMode === 'split') return `หารกัน ประมาณ ${amount} บาท`;
  // Slashes and commas would read as several ticket prices (lib/priceUtils.ts)
  return form.costMode === 'fixed' ? `${amount} บาท (${form.costFor.replace(/[/,()]/g, ' ').replace(/\s+/g, ' ').trim()})` : '';
}

/** An idea's "หารค่าคอร์ตและลูก ประมาณ 100-150 บาท" as the form's choices */
export function costOfIdea(idea: TeeIdea | undefined): { costMode: CostMode; costAmount: string; costFor: string } {
  if (!idea) return { costMode: '', costAmount: '', costFor: '' };
  if (!idea.priceText) return { costMode: 'free', costAmount: '', costFor: '' };
  return { costMode: idea.priceText.startsWith('หาร') ? 'split' : 'own', costAmount: idea.priceText.match(/\d[\d,]*(-\d[\d,]*)?/)?.[0] ?? '', costFor: '' };
}

export const teeDetailsOf = (form: Form): TeeDetails => ({ overview: form.description, answers: form.answers, takeaway: form.takeaway, goodFor: form.goodFor, knowBefore: form.knowBefore });

/** The ideas are written to the standard a good ตี้ reaches, so they are the examples of their category */
export const exampleOf = (category: string): TeeIdea | undefined => TEE_IDEAS.find((idea) => idea.category === category);

const toMinutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const toClock = (minutes: number) => {
  const inDay = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`;
};
export const addMinutes = (clock: string, minutes: number) => toClock(toMinutes(clock) + minutes);
/** Minutes from start to end; an earlier end is the next day */
export const minutesBetween = (start: string, end: string) => (start && end ? (toMinutes(end) - toMinutes(start) + 1440) % 1440 : 0);

// A race has its own hour (04:15) and its own things (BIB); they are not what other ตี้ of the category use
const ideasOf = (category: string) => TEE_IDEAS.filter((idea) => idea.category === category && /:[03]0$/.test(idea.startTime));

const START_TIMES: Record<Form['category'], string[]> = {
  move: ['06:00', '06:30', '17:30', '18:30'],
  chill: ['11:00', '13:00', '17:00', '18:30'],
  heal: ['07:00', '09:00', '13:00', '17:00'],
  learn: ['10:00', '13:00', '14:00', '18:30'],
};
/** Start times people pick for this kind of ตี้ */
export function startTimes(category: string, mood: Form['category']): string[] {
  const ofIdeas = ideasOf(category).map((idea) => idea.startTime);
  return [...new Set([...(START_TIMES[mood] ?? START_TIMES.chill), ...ofIdeas])].slice(0, 5).sort();
}

/**
 * Times to fill in, from the category's example moved to this ตี้'s own start and end. Only the first and last line are
 * written (they are true of any ตี้); the rest are blank, so nobody sends someone else's plan by tapping on.
 */
export function scheduleFrame(category: string, start: string, end: string): Array<{ time: string; title: string }> {
  const length = minutesBetween(start, end);
  const example = exampleOf(category);
  const exampleLength = example ? minutesBetween(example.startTime, example.endTime) : 0;
  const steps = (example?.itinerary ?? [])
    .map((row) => minutesBetween(example!.startTime, row.time))
    .filter((at) => at > 0 && at < exampleLength)
    .map((at) => Math.round(((at / exampleLength) * length) / 15) * 15)
    .filter((at, i, all) => at > 0 && at < length && all.indexOf(at) === i)
    .slice(0, 3);
  return [{ time: start, title: 'เจอกันที่จุดนัด' }, ...steps.map((at) => ({ time: addMinutes(start, at), title: '' })), { time: end, title: 'แยกย้าย' }];
}

/** What people bring to this kind of ตี้, from the examples, then what suits most */
export function bringOptions(category: string): string[] {
  const ofIdeas = ideasOf(category).flatMap((idea) => idea.whatToBring);
  return [...new Set([...ofIdeas, 'น้ำดื่ม', 'เงินสดเล็กน้อย', 'ครีมกันแดด'])].slice(0, 7);
}

/** The "เหมาะกับ" choices as the detail page lists them */
export function suitsOf(form: Form): string[] {
  const inPerson = form.locationType === 'physical';
  return [
    inPerson && form.isSoloFriendly && 'มาคนเดียวได้',
    form.isBeginnerFriendly && 'มือใหม่มาได้',
    form.isIntrovertFriendly && 'สายอินโทรเวิร์ตมาได้',
    form.canBringFriend && 'พาเพื่อนมาได้',
    form.isEnglishFriendly && 'ใช้ภาษาอังกฤษได้',
    inPerson && form.isPetFriendly && 'พาสัตว์เลี้ยงมาได้',
    inPerson && form.isKidFriendly && 'พาเด็กมาได้',
  ].filter((text): text is string => Boolean(text));
}

/** What is missing on a step. Nothing here is "fill in later": a ตี้ that does not pass is not sent */
/** host: the member opening it (null for staff, who are not held to the host rules) */
export function teeStepErrors(step: number, f: Form, minDate: string, maxDate: string, publishesNow: boolean, host?: { birthYear?: number; gender?: MemberGender } | null): TeeErrors {
  const e: TeeErrors = {};
  const need = (key: keyof Form, problem: string | null | false | undefined) => {
    if (problem && !e[key]) e[key] = problem;
  };
  if (step === 0) {
    need('title', teeTitleProblem(f.title));
    need('lifestyleCategory', !f.lifestyleCategory && 'เลือกหมวดตี้');
    // Said here, not after all four steps (the server decides in the end)
    need('lifestyleCategory', Boolean(host) && f.lifestyleCategory === NIGHTLIFE_CATEGORY && nightlifeAgeMessage(host?.birthYear));
  }
  if (step === 1) {
    if (f.locationType === 'online') {
      need('onlineJoinUrl', Boolean(f.onlineJoinUrl.trim()) && !f.onlineJoinUrl.trim().startsWith('https://') && 'ลิงก์ต้องขึ้นต้นด้วย https://');
    } else if (!f.pin) {
      need('locationName', 'ค้นหาแล้วเลือกสถานที่จากรายการ หรือปักหมุดเอง');
    } else {
      // The tile shows the day and this area in one line, so every ตี้ names one (owner 2026-10-27)
      need('district', f.district.trim().length < 2 && 'บอกย่านหรือเขต เช่น อารีย์ หรือ คลองเตย');
      need('meetingPoint', teeMeetingPointProblem(f.meetingPoint, f.locationName));
      need('transportation', teeExtraProblem(f.transportation));
    }
    if (f.scheduleType === 'single') {
      need('date', !f.date && 'เลือกวันที่');
      need('date', f.date < minDate && (publishesNow ? 'เลือกวันตั้งแต่พรุ่งนี้ เพื่อให้คนมีเวลาเห็นและสมัคร' : 'เลือกวันล่วงหน้าอย่างน้อย 3 วัน เพื่อให้ทีมงานตรวจทัน'));
      need('date', f.date > maxDate && 'เลือกวันภายใน 6 เดือนนี้');
    } else {
      need('days', f.days.length === 0 && 'เลือกอย่างน้อย 1 วัน');
    }
    need('startTime', !f.startTime && 'เลือกเวลาเริ่ม');
    need('endTime', Boolean(f.startTime) && !f.endTime && 'เลือกว่านานแค่ไหน');
    need('endTime', Boolean(f.startTime && f.endTime) && !isValidTimeRange(f.startTime, f.endTime) && 'เวลาเลิกต้องไม่ตรงกับเวลาเริ่ม');
  }
  if (step === 2) {
    need('description', teeOverviewProblem(f.description));
    const missing = teeMissingAnswer(f.lifestyleCategory, f.answers);
    need('answers', missing && `เลือกคำตอบของ "${missing.ask}"`);
    need('isSoloFriendly', suitsOf(f).length === 0 && 'เลือกอย่างน้อย 1 ข้อ');
    need('itinerary', f.itinerary.some((row) => row.title.trim() && !row.time) && 'ใส่เวลาให้ครบทุกช่วงที่เขียนไว้');
    need('itinerary', f.itinerary.map((row) => teeExtraProblem(row.title)).find(Boolean));
    need('whatToBring', f.whatToBring.map(teeExtraProblem).find(Boolean));
    need('maxParticipants', (f.maxParticipants < 2 || f.maxParticipants > 15) && 'รับได้ 2 ถึง 15 คน');
    need('costMode', !f.costMode && 'เลือกค่าใช้จ่าย');
    need('costMode', f.costMode !== '' && f.costMode !== 'free' && !AMOUNT.test(f.costAmount.trim()) && 'ใส่จำนวนเงินต่อคน เช่น 150 หรือ 150-200');
    need('costMode', f.costMode === 'fixed' && (f.costFor.trim().length < 4 ? 'บอกว่าเป็นค่าอะไร เช่น ค่าอุปกรณ์และสถานที่' : teeExtraProblem(f.costFor)));
    need('takeaway', teeExtraProblem(f.takeaway));
    need('goodFor', teeExtraProblem(f.goodFor));
    need('knowBefore', teeExtraProblem(f.knowBefore));
    // A ตี้ for one gender is opened by a member of that gender; joining is checked too (FLOW_REVIEW 9.1)
    need('targetGender', host && hostGenderBlock(host.gender, f.targetGender));
  }
  return e;
}
