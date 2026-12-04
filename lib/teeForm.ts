import { containsContactInfo } from './contactInfo';
import { bullets, isFiller, lineProblem, lines, paragraphs, section, squeezed as squeeze, storyProblem, titleProblem } from './formText';

/**
 * What a ตี้ must say before it can be sent (owner 2026-12-04: the system holds the standard, staff do not finish
 * other people's ตี้). The create dialog and `POST /api/events` use the same rules, and the server writes the description
 * from the answers, so every page has the same parts in the same order and an empty part never shows.
 */
export interface TeeDetails {
  /** What people will do, in the host's words */
  overview: string;
  /** One choice per question of the category (`teeQuestions`), by question id */
  answers: Record<string, string>;
  /** Optional parts */
  takeaway: string;
  goodFor: string;
  knowBefore: string;
}

export interface TeeQuestion {
  id: string;
  /** The question in the form */
  ask: string;
  /** Its name in the description */
  label: string;
  options: string[];
}

export const TEE_LIMITS = { titleMax: 70, overviewMin: 60, overviewMax: 600, meetingPointMin: 8, extraMax: 300, daysAhead: 180 };

/** What people ask first about each kind of ตี้. Seven categories have their own; the others share ANY_QUESTIONS */
const QUESTIONS: Record<string, TeeQuestion[]> = {
  running_fitness: [
    { id: 'pace', ask: 'จังหวะแบบไหน', label: 'จังหวะ', options: ['คุยไปด้วยได้ ไม่รีบ', 'ได้เหงื่อพอดีๆ', 'ซ้อมจริงจัง'] },
    { id: 'keepup', ask: 'ถ้าตามไม่ทัน', label: 'ถ้าตามไม่ทัน', options: ['มีคนรอ ไม่ทิ้งกัน', 'ทำตามจังหวะตัวเอง แล้วเจอกันที่ปลายทาง', 'ควรตามกลุ่มทัน'] },
  ],
  cafe_social: [
    { id: 'style', ask: 'ไปนั่งแบบไหน', label: 'ไปนั่งแบบไหน', options: ['คุยกันเป็นหลัก', 'ลองหลายร้าน', 'ถ่ายรูป', 'นั่งทำงาน อ่านหนังสือ'] },
    { id: 'talk', ask: 'คุยกันแค่ไหน', label: 'คุยกันแค่ไหน', options: ['คุยกันเยอะ', 'คุยสบายๆ เงียบได้', 'ต่างคนต่างทำ แล้วค่อยคุย'] },
  ],
  food_hunt: [
    { id: 'order', ask: 'กินกันแบบไหน', label: 'กินกันแบบไหน', options: ['สั่งมาแบ่งกัน', 'สั่งของใครของมัน', 'บุฟเฟต์'] },
    { id: 'diet', ask: 'ถ้ามีของที่กินไม่ได้', label: 'ถ้ามีของที่กินไม่ได้', options: ['บอกในแชตได้ ช่วยกันเลือกร้าน', 'ร้านมีเมนูให้เลือกหลายแบบ', 'ร้านนี้ปรับเมนูไม่ได้'] },
  ],
  boardgames_party: [
    { id: 'games', ask: 'เล่นเกมแนวไหน', label: 'แนวเกม', options: ['เกมง่าย เล่นขำๆ', 'เกมปาร์ตี้ เฮฮา', 'เกมวางแผน ใช้ความคิด', 'เลือกกันหน้างาน'] },
    { id: 'teach', ask: 'ถ้าเล่นไม่เป็น', label: 'ถ้าเล่นไม่เป็น', options: ['สอนให้ตั้งแต่ต้น', 'อ่านกติกามาก่อนนิดหน่อย', 'ควรเล่นเป็นแล้ว'] },
  ],
  travel_outdoor: [
    { id: 'effort', ask: 'เหนื่อยแค่ไหน', label: 'เหนื่อยแค่ไหน', options: ['เดินสบาย', 'เดินเยอะหรือมีทางชัน', 'ต้องฟิตพอสมควร'] },
    { id: 'travel', ask: 'ไปถึงที่นั่นยังไง', label: 'การเดินทาง', options: ['ต่างคนต่างไป เจอกันที่จุดหมาย', 'ไปรถสาธารณะด้วยกัน', 'ไปกับทัวร์หรือรถที่จองไว้'] },
  ],
  arts_crafts: [
    { id: 'tools', ask: 'อุปกรณ์', label: 'อุปกรณ์', options: ['มีให้ครบ', 'เตรียมมาเองบางอย่าง', 'เตรียมมาเองทั้งหมด'] },
    { id: 'level', ask: 'ต้องทำเป็นมาก่อนไหม', label: 'พื้นฐาน', options: ['ไม่เคยทำก็มาได้', 'เคยลองมาบ้างจะสนุกกว่า', 'ควรทำเป็นแล้ว'] },
  ],
  sports_club: [
    { id: 'level', ask: 'ระดับมือ', label: 'ระดับมือ', options: ['มือใหม่', 'เล่นพอได้', 'เล่นจริงจัง', 'คละระดับ'] },
    { id: 'gear', ask: 'อุปกรณ์', label: 'อุปกรณ์', options: ['มีให้ยืม', 'เช่าที่สนามได้', 'ต้องเอามาเอง'] },
  ],
};
const ANY_QUESTIONS: TeeQuestion[] = [
  { id: 'mood', ask: 'บรรยากาศแบบไหน', label: 'บรรยากาศ', options: ['คุยกันสบายๆ', 'เฮฮา คุยกันเยอะ', 'เงียบๆ ไม่ต้องคุยตลอด', 'ตั้งใจทำกิจกรรม'] },
  { id: 'level', ask: 'ต้องทำเป็นมาก่อนไหม', label: 'พื้นฐาน', options: ['ไม่ต้องมีพื้นฐาน', 'เคยลองมาบ้างจะสนุกกว่า', 'ควรทำเป็นแล้ว'] },
];
export const teeQuestions = (category: string | undefined): TeeQuestion[] => QUESTIONS[category ?? ''] ?? ANY_QUESTIONS;

const CONTACT = 'ห้ามใส่เบอร์โทร ไลน์ หรือลิงก์ คุยกันในแชตกลุ่มของตี้ได้เลย';

export const teeTitleProblem = (title: string): string | null =>
  titleProblem(title, { max: TEE_LIMITS.titleMax, example: 'ตั้งชื่อที่บอกว่าจะไปทำอะไรกัน เช่น วิ่งเช้าสวนเบญจกิติ', contact: CONTACT });

export const teeOverviewProblem = (overview: string): string | null =>
  storyProblem(overview, { min: TEE_LIMITS.overviewMin, ask: 'เล่าให้ฟังหน่อยว่าไปทำอะไรกัน', more: 'เริ่มยังไง บรรยากาศแบบไหน จบที่ไหน', contact: CONTACT });

export function teeMeetingPointProblem(meetingPoint: string, place: string): string | null {
  const clean = squeeze(meetingPoint);
  if (clean.length < TEE_LIMITS.meetingPointMin || isFiller(clean) || clean === squeeze(place)) return 'บอกจุดที่มองหาเจอ เช่น หน้าทางเข้าฝั่ง MRT ทางออก 3';
  if (containsContactInfo(clean)) return CONTACT;
  return null;
}

/** An optional line: empty is fine, filler and contact details are not */
export const teeExtraProblem = (text: string): string | null => lineProblem(text, CONTACT);

/** The first question of the category without an answer, or with one that is not on its list */
export const teeMissingAnswer = (category: string | undefined, answers: Record<string, string>): TeeQuestion | undefined =>
  teeQuestions(category).find((question) => !question.options.includes(answers[question.id]));

/** The description of the ตี้ page, as the rich text `renderDescriptionContent` shows */
export function teeDescription(details: TeeDetails, category: string | undefined): string {
  const answered = teeQuestions(category).filter((question) => details.answers[question.id]).map((question) => `${question.label}: ${details.answers[question.id]}`);
  return [
    paragraphs(details.overview),
    section('ตี้นี้เป็นแบบไหน', bullets(answered)),
    section('ใครน่าจะชอบ', bullets(lines(details.goodFor))),
    section('สิ่งที่จะได้กลับไป', paragraphs(details.takeaway)),
    section('ข้อควรรู้ก่อนมา', paragraphs(details.knowBefore)),
  ].join('');
}

/** What the request sent as `teeDetails`, cut to the known fields; null when it is not there */
export function readTeeDetails(value: unknown): TeeDetails | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  const text = (key: string, max: number) => (typeof input[key] === 'string' ? (input[key] as string).trim().slice(0, max) : '');
  const answers: Record<string, string> = {};
  for (const [key, answer] of Object.entries((input.answers as Record<string, unknown>) ?? {}).slice(0, 10)) if (typeof answer === 'string') answers[key] = answer;
  return { overview: text('overview', TEE_LIMITS.overviewMax), answers, takeaway: text('takeaway', TEE_LIMITS.extraMax), goodFor: text('goodFor', TEE_LIMITS.extraMax), knowBefore: text('knowBefore', TEE_LIMITS.extraMax) };
}
