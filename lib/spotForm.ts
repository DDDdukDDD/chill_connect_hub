import type { DayOfWeek } from '@/data/mockData';
import { bullets, cleanAmount, lineProblem, lines, linesProblem, listOf, paragraphs, section, storyProblem, textOf, titleProblem } from './formText';

/**
 * What a place must say before a member can send it (BE-532, owner 2026-12-04: the system holds the standard, staff do not
 * look for photos or finish the text). The form and `POST /api/spots` use the same rules, and the server writes the opening
 * hours, the price and the description from the answers, in the words the rest of the site reads.
 */
export interface SpotHoursRow {
  days: DayOfWeek[];
  open: string;
  close: string;
}
export interface SpotDetails {
  /** What the place is like, in the sender's words */
  story: string;
  /** What to see, do or order there */
  highlights: string[];
  goodFor: string[];
  knowBefore: string;
  allDay: boolean;
  hours: SpotHoursRow[];
  priceMode: '' | 'free' | 'entry' | 'spend';
  priceAmount: string;
  bestTime: string[];
  facilities: string[];
  transitInfo: string;
}

export const SPOT_LIMITS = { titleMax: 80, storyMin: 80, storyMax: 1200, highlightsMin: 2, highlightsMax: 6, highlightMax: 80, extraMax: 300, photosMax: 5, hoursMax: 4 };

export const SPOT_GOOD_FOR = ['มาคนเดียว', 'มากับเพื่อน', 'มากับแฟน', 'มากับครอบครัว', 'พาเด็กมา', 'พาผู้ใหญ่มา', 'มาถ่ายรูป', 'นั่งทำงาน อ่านหนังสือ', 'พักใจ อยู่เงียบๆ', 'ออกกำลังกาย'];
export const SPOT_BEST_TIMES = ['เช้าตรู่', 'ช่วงสาย', 'ช่วงบ่าย', 'ช่วงเย็น', 'ตอนกลางคืน', 'วันธรรมดา คนน้อยกว่า', 'หน้าหนาว', 'หน้าฝน'];
/** Names `visitorFacilities` (lib/spotFacilities.ts) shows as they are */
export const SPOT_FACILITIES = ['ห้องน้ำ', 'ที่จอดรถ', 'Wi-Fi', 'ปลั๊กไฟ', 'ร้านอาหาร', 'ร้านกาแฟ', 'รองรับวีลแชร์', 'พาสัตว์เลี้ยงเข้าได้'];

export const WEEK: Array<{ id: DayOfWeek; label: string }> = [
  { id: 'MO', label: 'จ.' }, { id: 'TU', label: 'อ.' }, { id: 'WE', label: 'พ.' }, { id: 'TH', label: 'พฤ.' },
  { id: 'FR', label: 'ศ.' }, { id: 'SA', label: 'ส.' }, { id: 'SU', label: 'อา.' },
];
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** [MO, TU, WE, SA] → "จ. - พ., ส." */
function daysText(days: DayOfWeek[]): string {
  if (days.length === 7) return 'ทุกวัน';
  const runs: string[][] = [];
  WEEK.forEach((day, i) => {
    if (!days.includes(day.id)) return;
    if (i > 0 && days.includes(WEEK[i - 1].id)) runs[runs.length - 1].push(day.label);
    else runs.push([day.label]);
  });
  return runs.map((run) => (run.length < 3 ? run.join(', ') : `${run[0]} - ${run[run.length - 1]}`)).join(', ');
}

/** The opening hours as one line `parseSpotOpenStatus` (lib/openHours.ts) reads: "จ. - ศ. 08:00 - 17:00 น. · ส., อา. 09:00 - 18:00 น." */
export function spotHoursText({ allDay, hours }: Pick<SpotDetails, 'allDay' | 'hours'>): string {
  if (allDay) return 'เปิดตลอด 24 ชั่วโมง';
  // Days with the same times are one part
  const parts = new Map<string, DayOfWeek[]>();
  for (const row of hours) {
    const times = `${row.open} - ${row.close} น.`;
    parts.set(times, [...new Set([...(parts.get(times) ?? []), ...row.days])]);
  }
  return [...parts].map(([times, days]) => `${daysText(days)} ${times}`).join(' · ');
}

export function spotHoursProblem({ allDay, hours }: Pick<SpotDetails, 'allDay' | 'hours'>): string | null {
  if (allDay) return null;
  if (hours.length === 0 || hours.some((row) => row.days.length === 0)) return 'เลือกวันที่เปิด';
  if (hours.some((row) => !CLOCK.test(row.open) || !CLOCK.test(row.close))) return 'ใส่เวลาเปิดและปิดให้ครบ';
  if (hours.some((row) => row.open === row.close)) return 'เวลาเปิดกับปิดตรงกัน ถ้าเปิดทั้งวันให้เลือก "เปิดตลอด 24 ชั่วโมง"';
  // A day may be in two rows (lunch and dinner), but not with times that overlap
  for (const day of WEEK) {
    const shifts = hours.filter((row) => row.days.includes(day.id)).map((row) => [row.open, row.close <= row.open ? '99:99' : row.close]).sort();
    if (shifts.some((shift, i) => i > 0 && shift[0] < shifts[i - 1][1])) return `เวลาของวัน ${day.label} ซ้อนกัน ลองดูอีกครั้งนะ`;
  }
  return null;
}

export function spotPriceText({ priceMode, priceAmount }: Pick<SpotDetails, 'priceMode' | 'priceAmount'>): string {
  const amount = cleanAmount(priceAmount);
  if (priceMode === 'free') return 'เข้าฟรี';
  return priceMode === 'entry' ? `ค่าเข้า ${amount} บาท` : `ประมาณ ${amount} บาทต่อคน`;
}

export const spotTitleProblem = (title: string) => titleProblem(title, { max: SPOT_LIMITS.titleMax, example: 'ใช้ชื่อที่ร้านหรือสถานที่ใช้จริง เช่น ไร่ชาลุงเดช' });
export const spotPhotosProblem = (photos: string[]) => (photos.length === 0 ? 'ใส่รูปที่คุณถ่ายเองอย่างน้อย 1 รูป คนจะได้เห็นที่จริงก่อนไป' : null);

/** The first problem of each part, by the part's name */
export function spotProblems(d: SpotDetails): Partial<Record<keyof SpotDetails, string | null>> {
  return {
    story: storyProblem(d.story, { min: SPOT_LIMITS.storyMin, ask: 'เล่าให้ฟังหน่อยว่าที่นี่เป็นแบบไหน', more: 'บรรยากาศ คนเยอะไหม อะไรทำให้อยากกลับไปอีก' }),
    highlights: linesProblem(d.highlights, { min: SPOT_LIMITS.highlightsMin, ask: `บอกสิ่งที่ไม่ควรพลาดอย่างน้อย ${SPOT_LIMITS.highlightsMin} อย่าง` }),
    goodFor: d.goodFor.length === 0 ? 'เลือกอย่างน้อย 1 ข้อ' : null,
    knowBefore: lineProblem(d.knowBefore),
    hours: spotHoursProblem(d),
    priceMode: !d.priceMode ? 'เลือกว่ามีค่าใช้จ่ายไหม' : d.priceMode !== 'free' && !cleanAmount(d.priceAmount) ? 'ใส่จำนวนเงิน เช่น 50 หรือ 80-150' : null,
    transitInfo: lineProblem(d.transitInfo),
  };
}

/** The highlights, price and hours have their own place on the page, so they are not said again here */
export const spotDescription = (d: SpotDetails): string =>
  [paragraphs(d.story), section('เหมาะกับใคร', bullets(d.goodFor)), section('ข้อควรรู้', bullets(lines(d.knowBefore)))].join('');

/** What the request sent as `details`, cut to the known fields; null when it is not there */
export function readSpotDetails(value: unknown): SpotDetails | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  const picked = (key: string, options: string[]) => listOf(input[key], options.length, 60).filter((item) => options.includes(item));
  const mode = input.priceMode;
  return {
    story: textOf(input.story, SPOT_LIMITS.storyMax),
    highlights: listOf(input.highlights, SPOT_LIMITS.highlightsMax, SPOT_LIMITS.highlightMax),
    goodFor: picked('goodFor', SPOT_GOOD_FOR),
    knowBefore: textOf(input.knowBefore, SPOT_LIMITS.extraMax),
    allDay: input.allDay === true,
    hours: (Array.isArray(input.hours) ? input.hours : []).slice(0, SPOT_LIMITS.hoursMax).map((row: { days?: unknown; open?: unknown; close?: unknown } | null) => ({
      days: WEEK.map((day) => day.id).filter((day) => Array.isArray(row?.days) && row.days.includes(day)),
      open: textOf(row?.open, 5),
      close: textOf(row?.close, 5),
    })),
    priceMode: mode === 'free' || mode === 'entry' || mode === 'spend' ? mode : '',
    priceAmount: textOf(input.priceAmount, 15),
    bestTime: picked('bestTime', SPOT_BEST_TIMES).slice(0, 3),
    facilities: picked('facilities', SPOT_FACILITIES),
    transitInfo: textOf(input.transitInfo, 120),
  };
}
