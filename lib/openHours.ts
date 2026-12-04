/**
 * Opening hours as people read them. The Tourism Directory import lists every day (or day pair) on its own:
 * "จ. 16:30-23:00 น. · จ.-อ. 16:30-23:00 น. · … · อา. 16:30-23:00 น.". When every part has the same times and the
 * week runs from จ. to อา., that is "ทุกวัน 16:30-23:00 น."; anything else is returned as it came.
 */
export function tidyOpenHours(text?: string): string {
  const clean = (text || '').trim();
  const parts = clean.split(/\s*[·;]\s*/).filter(Boolean);
  if (parts.length < 2) return clean;
  const times = parts.map((part) => part.match(/\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}(\s*น\.)?/)?.[0]);
  if (times.some((time) => !time) || new Set(times.map((time) => time!.replace(/\s/g, ''))).size > 1) return clean;
  const days = parts.join(' ');
  if (!/(^|\s)จ\./.test(days) || !/อา\./.test(days)) return clean;
  return `ทุกวัน ${times[0]}`;
}

export interface SpotOpenStatus {
  isOpen: boolean;
  statusText: string;
  subText?: string;
  badgeVariant: 'open' | 'closed' | 'unspecified';
}

const THAI_DAY_NAME = ['วันอาทิตย์', 'วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสฯ', 'วันศุกร์', 'วันเสาร์'];
const THAI_DAY_INDEX: Record<string, number> = { 'อา': 0, 'จ': 1, 'อ': 2, 'พ': 3, 'พฤ': 4, 'ศ': 5, 'ส': 6 };
// Longer ones first so "พฤ." is not read as "พ." and "อา." not as "อ."
const DAY = '(?:อา|พฤ|จ|อ|พ|ศ|ส)\\.';
const DAY_LIST = `${DAY}(?:\\s*(?:[-–,/]|และ)\\s*${DAY})*`;
const CLOCK_RANGE = '(\\d{1,2})[:.](\\d{2})\\s*(?:น\\.)?\\s*[-–]\\s*(\\d{1,2})[:.](\\d{2})';

/** Full day names as their short forms, and month short forms ("พ.ย.") out, which would read as days */
const shortDays = (text: string) =>
  text
    // "เปิด" holds the word "ปิด"
    .replace(/เปิด/g, ' ')
    .replace(/(ม\.ค|ก\.พ|มี\.ค|เม\.ย|พ\.ค|มิ\.ย|ก\.ค|ส\.ค|ก\.ย|ต\.ค|พ\.ย|ธ\.ค)\./g, ' ')
    // "the last Thursday of the month" is not every Thursday
    .replace(/(วัน)?(จันทร์|อังคาร|พุธ|พฤหัส(บดี|ฯ)?|ศุกร์|เสาร์|อาทิตย์)\s*(สุดท้าย|แรก|ที่)/g, ' ')
    .replace(/(วัน)?พฤหัส(บดี|ฯ)?/g, 'พฤ.').replace(/(วัน)?จันทร์/g, 'จ.').replace(/(วัน)?อังคาร/g, 'อ.').replace(/(วัน)?พุธ/g, 'พ.')
    .replace(/(วัน)?ศุกร์/g, 'ศ.').replace(/(วัน)?เสาร์/g, 'ส.').replace(/(วัน)?อาทิตย์/g, 'อา.')
    .replace(/(\.)\s*(ถึง)\s*/g, '$1-');

/** "จ., พ.-ศ." → the days it names */
function daysIn(list: string): Set<number> {
  const days = new Set<number>();
  for (const [, first, last] of list.matchAll(/(อา|พฤ|จ|อ|พ|ศ|ส)\.(?:\s*[-–]\s*(อา|พฤ|จ|อ|พ|ศ|ส)\.)?/g)) {
    const to = THAI_DAY_INDEX[last ?? first];
    for (let d = THAI_DAY_INDEX[first]; ; d = (d + 1) % 7) {
      days.add(d);
      if (d === to) break;
    }
  }
  return days;
}

const UNKNOWN_HOURS: SpotOpenStatus = { isOpen: false, statusText: 'เวลาทำการตามประกาศ', subText: 'โปรดตรวจสอบก่อนเดินทาง', badgeVariant: 'unspecified' };

/** Open or closed now, from the opening hours (the place page badge and the /spots "เปิดอยู่ตอนนี้" filter). `now` is for tests */
export function parseSpotOpenStatus(openHours?: string, now: number = Date.now()): SpotOpenStatus {
  if (!openHours || /ไม่ระบุ/i.test(openHours)) {
    return UNKNOWN_HOURS;
  }

  const clean = openHours.trim();

  // 24 hours check
  if (/24\s*(ชั่วโมง|ชม)/i.test(clean) || /^เปิดตลอดเวลา/.test(clean) || /00:00\s*[-–]\s*23:59/i.test(clean) || /00:00\s*[-–]\s*24:00/i.test(clean)) {
    return {
      isOpen: true,
      statusText: 'เปิดตลอด 24 ชั่วโมง',
      badgeVariant: 'open' };
  }

  // Thailand time (UTC+7)
  const thaiNow = new Date(now + 7 * 60 * 60 * 1000);
  const currentMinutes = thaiNow.getUTCHours() * 60 + thaiNow.getUTCMinutes();
  const currentDay = thaiNow.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat

  // Days the text says are closed: "ปิดทุกวันพุธ", "(หยุดวันจันทร์-วันอังคาร)", "อา. ปิด"
  const closedDays = new Set<number>();
  const text = shortDays(clean)
    .replace(new RegExp(`(?:ปิด|หยุด|ยกเว้น|เว้น)(?:ทำการ|ให้บริการ|บริการ)?\\s*(?:ทุก|เฉพาะ)?\\s*(${DAY_LIST})`, 'g'), (_all, list: string) => {
      daysIn(list).forEach((day) => closedDays.add(day));
      return ' ';
    })
    .replace(new RegExp(`(${DAY_LIST})\\s*:?\\s*(?:ปิด|หยุด)`, 'g'), (_all, list: string) => {
      daysIn(list).forEach((day) => closedDays.add(day));
      return ' ';
    })
    // What is left in brackets is a note about part of the place or the season
    .replace(/\([^)]*\)/g, ' ');

  // Hours come in parts, each with its own days: "จ.-ศ. 08:00-17:00 · ส.,อา. 09:00-18:00 น." A part without days is every day
  const shifts: Array<{ onDays: Set<number>; open: number; close: number; opens: string; closes: string }> = [];
  for (const part of text.split('·')) {
    let days = new Set([0, 1, 2, 3, 4, 5, 6]);
    for (const found of part.matchAll(new RegExp(`${CLOCK_RANGE}|${DAY_LIST}|ทุกวัน`, 'g'))) {
      if (found[1] === undefined) {
        days = found[0] === 'ทุกวัน' ? new Set([0, 1, 2, 3, 4, 5, 6]) : daysIn(found[0]);
        continue;
      }
      const onDays = new Set([...days].filter((day) => !closedDays.has(day)));
      shifts.push({ onDays, open: Number(found[1]) * 60 + Number(found[2]), close: Number(found[3]) * 60 + Number(found[4]), opens: `${found[1]}:${found[2]}`, closes: `${found[3]}:${found[4]}` });
    }
  }
  if (shifts.length > 0) {
    const today = shifts.filter((shift) => shift.onDays.has(currentDay)).sort((x, y) => x.open - y.open);
    // A close earlier than the open runs past midnight
    const openNow = today.find((shift) => (shift.close > shift.open ? currentMinutes >= shift.open && currentMinutes < shift.close : currentMinutes >= shift.open || currentMinutes < shift.close));
    if (openNow) return { isOpen: true, statusText: 'เปิดให้บริการอยู่', subText: `ปิด ${openNow.closes} น.`, badgeVariant: 'open' };
    const laterToday = today.find((shift) => shift.open > currentMinutes);
    if (laterToday) return { isOpen: false, statusText: 'ปิดให้บริการแล้ว', subText: `เปิด ${laterToday.opens} น.`, badgeVariant: 'closed' };
    for (let ahead = 1; ahead <= 7; ahead++) {
      const day = (currentDay + ahead) % 7;
      const next = shifts.filter((shift) => shift.onDays.has(day)).sort((x, y) => x.open - y.open)[0];
      if (next) {
        return {
          isOpen: false,
          statusText: today.length > 0 ? 'ปิดให้บริการแล้ว' : 'ปิดทำการวันนี้',
          subText: ahead === 1 ? `เปิดพรุ่งนี้ ${next.opens} น.` : `เปิด${THAI_DAY_NAME[day]} ${next.opens} น.`,
          badgeVariant: 'closed',
        };
      }
    }
  }

  // Hours this cannot read are not "open": a place said so at any time of the night (owner's form walk, 2026-12-04)
  if (closedDays.has(currentDay)) return { isOpen: false, statusText: 'ปิดทำการวันนี้', subText: `ปิดทุก${THAI_DAY_NAME[currentDay]}`, badgeVariant: 'closed' };
  return UNKNOWN_HOURS;
}

/** True only when the hours say the place is open now (24 hours or a matching time). Hours that cannot be read count as not open */
export function isSpotOpenNow(openHours?: string, now: number = Date.now()): boolean {
  const status = parseSpotOpenStatus(tidyOpenHours(openHours), now);
  return status.badgeVariant === 'open' && (status.statusText === 'เปิดตลอด 24 ชั่วโมง' || status.statusText === 'เปิดให้บริการอยู่');
}
