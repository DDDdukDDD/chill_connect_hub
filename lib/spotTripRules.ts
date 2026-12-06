/**
 * Spot Buddy trip rules shared by the form and the server (no server-only imports here).
 * The server in lib/social/spotTrips.ts is what enforces them.
 */
export const SPOT_TRIP_MIN_PEOPLE = 3;
export const SPOT_TRIP_MAX_PEOPLE = 15;
export const SPOT_TRIP_EARLIEST = '06:00';
export const SPOT_TRIP_LATEST = '19:00';
export const MAX_OPEN_SPOT_TRIPS = 2;
/** A trip still short of SPOT_TRIP_MIN_PEOPLE this long before it starts is called off (lib/social/tripAutoCancel.ts) */
export const TRIP_CANCEL_BEFORE_MS = 2 * 60 * 60 * 1000;
export const SPOT_TRIP_TRANSPORT = 'เจอกันที่สถานที่ (ต่างคนต่างเดินทาง)';
/** Where at the place people meet: a fixed list, so a trip cannot point somewhere else */
export const SPOT_TRIP_MEETING_POINTS = ['ทางเข้าหลัก', 'จุดประชาสัมพันธ์', 'หน้าร้าน'] as const;

export const SPOT_TRIP_TITLE_MIN = 5;
export const SPOT_TRIP_STORY_MIN = 30;

export interface SpotTripInput {
  title: string;
  /** yyyy-mm-dd */
  date: string;
  startTime: string;
  endTime: string;
  /** The story as plain text */
  story: string;
  maxParticipants: number;
}
export type SpotTripField = keyof SpotTripInput;

/**
 * What a trip must say, field by field (FLOW_REVIEW 6.3, owner 2026-12-04): the form shows each reason beside its field
 * and cannot send until none is left; the server (lib/social/spotTrips.ts) refuses with the same words. `today` is
 * yyyy-mm-dd, the earliest day a trip may be on.
 */
export function spotTripProblems(input: SpotTripInput, today: string): Partial<Record<SpotTripField, string>> {
  const problems: Partial<Record<SpotTripField, string>> = {};
  if (input.title.trim().length < SPOT_TRIP_TITLE_MIN) problems.title = `ตั้งชื่อทริปอย่างน้อย ${SPOT_TRIP_TITLE_MIN} ตัวอักษร`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) problems.date = 'เลือกวันนัด';
  else if (input.date < today) problems.date = 'เลือกวันนัดเป็นวันนี้หรือหลังจากนี้';
  if (!input.startTime || !input.endTime) problems.startTime = 'เลือกเวลาเริ่มและเวลาจบ';
  else if (input.startTime < SPOT_TRIP_EARLIEST || input.endTime > SPOT_TRIP_LATEST || input.endTime <= input.startTime) {
    problems.startTime = `นัดได้เฉพาะช่วงกลางวัน ${SPOT_TRIP_EARLIEST} - ${SPOT_TRIP_LATEST} น. และจบในวันเดียว`;
  }
  // Counted the same way in the browser and on the server: spaces and line breaks folded into one
  const story = input.story.replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  if (story.length < SPOT_TRIP_STORY_MIN) problems.story = `เล่าว่าจะไปทำอะไรกันอย่างน้อย ${SPOT_TRIP_STORY_MIN} ตัวอักษร (ตอนนี้ ${story.length})`;
  if (!Number.isInteger(input.maxParticipants) || input.maxParticipants < SPOT_TRIP_MIN_PEOPLE || input.maxParticipants > SPOT_TRIP_MAX_PEOPLE) {
    problems.maxParticipants = `รับได้ ${SPOT_TRIP_MIN_PEOPLE} ถึง ${SPOT_TRIP_MAX_PEOPLE} คน`;
  }
  return problems;
}

/**
 * participantsCount is the members who joined, never the host (owner 2026-11-08). The minimum is people at the meet,
 * so the host counts there: 3 = the host and 2 members.
 */
export function tripPeopleMissing(event: { participantsCount?: number; minParticipants?: number }): number {
  return Math.max(0, (event.minParticipants ?? 0) - ((event.participantsCount ?? 0) + 1));
}

/** A trip counts as confirmed once enough people are in (host included) */
export function isTripConfirmed(event: { participantsCount?: number; minParticipants?: number }): boolean {
  return tripPeopleMissing(event) === 0;
}
