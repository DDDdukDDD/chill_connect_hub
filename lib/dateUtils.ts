import { parseThaiDateRange } from './scrapers/dates';

export const THAI_MONTHS_MAP: Record<string, number> = {
  'ม.ค.': 0, 'มกราคม': 0, 'jan': 0,
  'ก.พ.': 1, 'กุมภาพันธ์': 1, 'feb': 1,
  'มี.ค.': 2, 'มีนาคม': 2, 'mar': 2,
  'เม.ย.': 3, 'เมษายน': 3, 'apr': 3,
  'พ.ค.': 4, 'พฤษภาคม': 4, 'may': 4,
  'มิ.ย.': 5, 'มิถุนายน': 5, 'jun': 5,
  'ก.ค.': 6, 'กรกฎาคม': 6, 'jul': 6,
  'ส.ค.': 7, 'สิงหาคม': 7, 'aug': 7,
  'ก.ย.': 8, 'กันยายน': 8, 'sep': 8,
  'ต.ค.': 9, 'ตุลาคม': 9, 'oct': 9,
  'พ.ย.': 10, 'พฤศจิกายน': 10, 'nov': 10,
  'ธ.ค.': 11, 'ธันวาคม': 11, 'dec': 11,
};

const ISO_DAY_IN_TEXT = /(\d{4})-(\d{2})-(\d{2})/;

export function parseEventDateToTimestamp(dateStr: string): number {
  if (!dateStr) return 9999999999999;
  const str = dateStr.trim().toLowerCase();
  // 2026-11-08, as an API caller may send; read by month name below it would land in September
  const iso = str.match(ISO_DAY_IN_TEXT);
  if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3], 0, 0, 0).getTime();

  let year = 2026;
  const yearMatch = str.match(/(202[4-9]|203[0-9]|256[7-9]|257[0-9])/);
  if (yearMatch) {
    let y = parseInt(yearMatch[1], 10);
    if (y > 2500) y -= 543;
    year = y;
  }

  let month = 8; // Default September
  for (const [mName, mIdx] of Object.entries(THAI_MONTHS_MAP)) {
    if (str.includes(mName)) {
      month = mIdx;
      break;
    }
  }

  // Strip 4-digit years first so the trailing digits of year (e.g. 26 in 2026) are not mistaken for day
  const strWithoutYear = str.replace(/(202[4-9]|203[0-9]|256[7-9]|257[0-9])/g, '');
  let day = 1;
  const dayMatch = strWithoutYear.match(/(\d{1,2})/);
  if (dayMatch) {
    day = parseInt(dayMatch[1], 10);
  }

  return new Date(year, month, day, 0, 0, 0).getTime();
}

export function parseEventEndDateToTimestamp(dateStr: string): number {
  if (!dateStr) return 9999999999999;
  const str = dateStr.trim().toLowerCase();
  const isoDays = [...str.matchAll(new RegExp(ISO_DAY_IN_TEXT, 'g'))];
  if (isoDays.length) {
    const last = isoDays[isoDays.length - 1];
    return new Date(+last[1], +last[2] - 1, +last[3], 23, 59, 59).getTime();
  }

  let year = 2026;
  const yearMatch = str.match(/(202[4-9]|203[0-9]|256[7-9]|257[0-9])/);
  if (yearMatch) {
    let y = parseInt(yearMatch[1], 10);
    if (y > 2500) y -= 543;
    year = y;
  }

  // Detect month (checks all months found in string, picks the last matching one for end month)
  let month = 8;
  for (const [mName, mIdx] of Object.entries(THAI_MONTHS_MAP)) {
    if (str.includes(mName)) {
      month = mIdx;
    }
  }

  // Strip 4-digit years first so trailing digits of 2026 are not captured as day
  const strWithoutYear = str.replace(/(202[4-9]|203[0-9]|256[7-9]|257[0-9])/g, '');
  let day = 1;
  const allDays = Array.from(strWithoutYear.matchAll(/(\d{1,2})/g)).map((m) => parseInt(m[1], 10));
  if (allDays.length > 0) {
    day = allDays[allDays.length - 1];
  }

  return new Date(year, month, day, 23, 59, 59).getTime();
}

export function isEventEndedByDate(dateStr: string): boolean {
  if (!dateStr) return false;
  // Compare end of event against today at 00:00:00
  const endTimestamp = parseEventEndDateToTimestamp(dateStr);
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  return endTimestamp < todayStart.getTime();
}

export function parseCustomDateToTimestamp(dateStr: string, isEndOfDay = false): number {
  if (!dateStr) return isEndOfDay ? 9999999999999 : 0;
  let y = 2026, m = 8, d = 1;
  if (dateStr.includes('/')) {
    const parts = dateStr.split('/');
    d = parseInt(parts[0], 10) || 1;
    m = (parseInt(parts[1], 10) || 1) - 1;
    y = parseInt(parts[2], 10) || 2026;
  } else if (dateStr.includes('-')) {
    const parts = dateStr.split('-');
    if (parts[0].length === 4) {
      y = parseInt(parts[0], 10);
      m = (parseInt(parts[1], 10) || 1) - 1;
      d = parseInt(parts[2], 10) || 1;
    } else {
      d = parseInt(parts[0], 10) || 1;
      m = (parseInt(parts[1], 10) || 1) - 1;
      y = parseInt(parts[2], 10) || 2026;
    }
  }
  if (isEndOfDay) return new Date(y, m, d, 23, 59, 59).getTime();
  return new Date(y, m, d, 0, 0, 0).getTime();
}

/**
 * Universal time filter matcher for events across the platform.
 * Supports 'all', 'today', 'tomorrow', 'weekend', 'next_month' (current month), and 'custom'.
 */
export function isEventMatchingTimeFilter(
  eventDate: string,
  timeFilter: string,
  startDate?: string,
  endDate?: string
): boolean {
  if (!timeFilter || timeFilter === 'all') return true;
  if (!eventDate) return true;

  const evStart = parseEventDateToTimestamp(eventDate);
  const evEnd = parseEventEndDateToTimestamp(eventDate);
  const now = new Date();

  if (timeFilter === 'today') {
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).getTime();
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).getTime();
    return evStart <= todayEnd && evEnd >= todayStart;
  }

  if (timeFilter === 'tomorrow') {
    const tom = new Date(now);
    tom.setDate(now.getDate() + 1);
    const tomStart = new Date(tom.getFullYear(), tom.getMonth(), tom.getDate(), 0, 0, 0).getTime();
    const tomEnd = new Date(tom.getFullYear(), tom.getMonth(), tom.getDate(), 23, 59, 59).getTime();
    return evStart <= tomEnd && evEnd >= tomStart;
  }

  if (timeFilter === 'weekend') {
    const day = now.getDay();
    const sat = new Date(now);
    if (day === 6) {
      // Today is Saturday
    } else if (day === 0) {
      // Today is Sunday, check yesterday Sat
      sat.setDate(now.getDate() - 1);
    } else {
      // Mon-Fri: find upcoming Saturday
      sat.setDate(now.getDate() + (6 - day));
    }
    const sun = new Date(sat);
    sun.setDate(sat.getDate() + 1);

    const wkndStart = new Date(sat.getFullYear(), sat.getMonth(), sat.getDate(), 0, 0, 0).getTime();
    const wkndEnd = new Date(sun.getFullYear(), sun.getMonth(), sun.getDate(), 23, 59, 59).getTime();
    return evStart <= wkndEnd && evEnd >= wkndStart;
  }

  if (timeFilter === 'next_month') {
    // Current active month
    const mStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0).getTime();
    const mEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59).getTime();
    return evStart <= mEnd && evEnd >= mStart;
  }

  if (timeFilter === 'custom' && (startDate || endDate)) {
    const cStart = parseCustomDateToTimestamp(startDate || endDate || '', false);
    const cEnd = parseCustomDateToTimestamp(endDate || startDate || '', true);
    return evStart <= cEnd && evEnd >= cStart;
  }

  return true;
}

const BANGKOK_MS = 7 * 60 * 60 * 1000;

type TimedEvent = { eventType?: string; date?: string; time?: string };

/**
 * When a one-day ตี้ starts and ends, read from its date ("29 ต.ค. 2569") and time ("06:00 - 08:00 น.") on the
 * Bangkok clock. An end earlier than the start runs into the next day (BE-148); no end time means the end of
 * that day. Null for อีเวนต์, ตี้ spanning several days, and dates or times that name no clock time.
 */
export function meetupTimes(event: TimedEvent): { start: number; end: number } | null {
  if (!event || event.eventType === 'public_venue' || !event.date || !event.time) return null;
  const range = parseThaiDateRange(event.date);
  if (!range) return null;
  const { start: s, end: e } = range;
  if (s.year !== e.year || s.month !== e.month || s.day !== e.day) return null;
  const clocks = [...event.time.matchAll(/(\d{1,2})[:.](\d{2})/g)].map((m) => Number(m[1]) * 60 + Number(m[2]));
  if (clocks.length === 0) return null;
  const dayStart = Date.UTC(s.year, s.month, s.day) - BANGKOK_MS;
  const start = dayStart + clocks[0] * 60000;
  if (clocks.length < 2) return { start, end: dayStart + 24 * 60 * 60 * 1000 - 1000 };
  let end = dayStart + clocks[1] * 60000;
  if (end <= start) end += 24 * 60 * 60 * 1000;
  return { start, end };
}

/** A ตี้ takes no new people once it has started (owner 2026-10-29) */
export function hasMeetupStarted(event: TimedEvent, now: number = Date.now()): boolean {
  const times = meetupTimes(event);
  return Boolean(times && now >= times.start);
}

/** Ended, or a ตี้ that has started: not offered to people looking for something to join */
export function isClosedToJoin(event: Parameters<typeof isEventEnded>[0], now: number = Date.now()): boolean {
  return isEventEnded(event) || hasMeetupStarted(event, now);
}

type EndableEvent = {
  status?: string; date?: string; title?: string; description?: string; eventType?: string; time?: string;
  scheduleType?: string; recurrence?: { daysOfWeek?: string[]; endType?: string; endDate?: string };
};

export function isEventEnded(event: EndableEvent): boolean {
  if (!event) return false;
  // A trip called off for too few people (lib/social/tripAutoCancel.ts) is over too
  if (event.status === 'ended' || event.status === 'cancelled') return true;
  // A recurring ตี้ ("ทุกวันศ.") names no day, which the parsers below read as 1 September: it runs until its own last
  // day, if it has one (BE-524)
  if (event.scheduleType === 'recurring' && event.recurrence?.daysOfWeek?.length) {
    const { endType, endDate } = event.recurrence;
    return endType === 'on_date' && Boolean(endDate) && new Date(Date.now() + BANGKOK_MS).toISOString().slice(0, 10) > endDate!.slice(0, 10);
  }
  // A ตี้ ends at its end time, not at midnight
  const times = meetupTimes(event);
  if (times) return Date.now() > times.end;
  if (event.date && isEventEndedByDate(event.date)) return true;
  const t = (event.title || '').toLowerCase();
  const d = (event.description || '').toLowerCase();
  if (t.includes('งานที่ผ่านมา') || d.includes('จัดเสร็จสิ้นแล้ว')) return true;
  return false;
}

/**
 * Checks whether an event or spot should display the 'NEW' tag.
 * Strict Platform Rules:
 * 1. Ended or past events must NEVER display the NEW tag.
 * 2. The NEW tag is only valid for at most 3 days (3 * 24 * 60 * 60 * 1000 ms)
 *    from the creation date (createdAtTimestamp). After 3 days, it automatically expires.
 */
export function isEventNew(event: {
  isNew?: boolean;
  createdAtTimestamp?: number;
  status?: string;
  date?: string;
  title?: string;
  description?: string;
}): boolean {
  if (!event) return false;

  // Rule 1: Never show NEW if event has ended or is in the past
  if (isEventEnded(event)) return false;

  // Rule 2: 3-day expiration window from creation
  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

  if (event.createdAtTimestamp) {
    const elapsed = Date.now() - event.createdAtTimestamp;
    // Valid within 3 days (allowing small clock offset)
    return elapsed >= -60000 && elapsed <= THREE_DAYS_MS;
  }

  // Fallback: If no timestamp exists, only honor isNew if explicitly flagged and not ended
  return !!event.isNew;
}


const THAI_SHORT_MONTH_LABELS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const HAS_THAI_MONTH = /(ม\.ค|ก\.พ|มี\.ค|เม\.ย|พ\.ค|มิ\.ย|ก\.ค|ส\.ค|ก\.ย|ต\.ค|พ\.ย|ธ\.ค|มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)/;

/**
 * Dates are shown in the Buddhist Era everywhere ("14 ต.ค. 2569").
 * Turns the year of a Thai date text from C.E. into B.E.; text without a Thai month, and years already in B.E., pass through.
 * Every parser in this file and in lib/scrapers/dates.ts reads both eras, so stored C.E. dates keep working.
 */
export function toBuddhistEra(text: string): string;
export function toBuddhistEra(text: string | undefined): string | undefined;
export function toBuddhistEra(text: string | undefined): string | undefined {
  if (!text || !HAS_THAI_MONTH.test(text)) return text;
  return text.replace(/(^|[^0-9])(20[2-3][0-9])(?![0-9])/g, (_match, before: string, year: string) => `${before}${Number(year) + 543}`);
}

/** "2026-10-14" (a date input's value) → "14 ต.ค. 2569"; a year already in B.E. stays (a typed 2569 became 3112, BE-524) */
export function formatThaiDateBE(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  return `${day} ${THAI_SHORT_MONTH_LABELS[month - 1]} ${year > 2400 ? year : year + 543}`;
}

/**
 * The days an event runs, in B.E.: "23 ต.ค. - 1 พ.ย. 2569", "29 - 31 ต.ค. 2569", or one day when there is no end date.
 * Dates that are not "day month year" text are joined as they are.
 */
export function formatEventDateRange(event: { date?: string; endDate?: string }): string {
  const start = toBuddhistEra(event.date?.trim() ?? '');
  const end = toBuddhistEra(event.endDate?.trim() ?? '');
  if (!end || end === start) return start;
  if (!start) return end;
  const DAY_MONTH_YEAR = /^(\d{1,2})\s+(\S+)\s+(\d{4})$/;
  const a = start.match(DAY_MONTH_YEAR);
  const b = end.match(DAY_MONTH_YEAR);
  if (!a || !b) return `${start} - ${end}`;
  if (a[3] !== b[3]) return `${start} - ${end}`;
  if (a[2] !== b[2]) return `${a[1]} ${a[2]} - ${end}`;
  return `${a[1]} - ${end}`;
}

/** "วันนี้" or "พรุ่งนี้" when an event date (e.g. "18 ต.ค. 2026") is today or tomorrow on this device; otherwise null */
export function nearDayLabel(dateStr: string, now: number = Date.now()): 'วันนี้' | 'พรุ่งนี้' | null {
  const ts = parseEventDateToTimestamp(dateStr);
  if (ts >= 9999999999999) return null;
  const day = new Date(ts).toDateString();
  if (day === new Date(now).toDateString()) return 'วันนี้';
  if (day === new Date(now + 86_400_000).toDateString()) return 'พรุ่งนี้';
  return null;
}

/**
 * True when "HH:MM" `end` differs from `start`. An earlier end means the ตี้ runs overnight into
 * the next day; there is no cut-off hour (owner 2026-10-26: social proof and the community sort
 * out late ตี้).
 */
export function isValidTimeRange(start: string, end: string): boolean {
  const toMinutes = (value: string) => {
    const match = /^(\d{1,2}):(\d{2})/.exec(value.trim());
    return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  };
  const from = toMinutes(start);
  const to = toMinutes(end);
  if (Number.isNaN(from) || Number.isNaN(to)) return true;
  return to !== from;
}
