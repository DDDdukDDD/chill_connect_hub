import { isoAfter } from './fairForm';
import { linesProblem, squeezed, storyProblem, titleProblem } from './formText';

/**
 * What a member's challenge must say (BE-532). Everybody's challenges are read by strangers, so a public one asks for more
 * than one made for oneself or for friends. The form and `POST /api/quests` use the same rules.
 */
export type QuestAudience = 'me' | 'friends' | 'public';
export interface QuestAnswers {
  title: string;
  objective: string;
  steps: string[];
  total: number;
  badgeLabel: string;
  startDate: string;
  endDate: string;
}

export const QUEST_LIMITS = { titleMax: 70, objectiveMax: 400, stepMax: 120, stepsMax: 6, badgeMax: 24, totalMax: 100, perDay: 3, daysLong: 366 };
export const questObjectiveMin = (audience: QuestAudience) => (audience === 'public' ? 50 : 15);
export const questStepsMin = (audience: QuestAudience) => (audience === 'public' ? 2 : 1);

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function questProblems(q: QuestAnswers, audience: QuestAudience, today: string): Partial<Record<keyof QuestAnswers, string | null>> {
  const badge = squeezed(q.badgeLabel);
  const dated = ISO_DAY.test(q.startDate) && ISO_DAY.test(q.endDate);
  const days = dated ? Math.round((Date.parse(q.endDate) - Date.parse(q.startDate)) / 86_400_000) + 1 : 0;
  return {
    title: titleProblem(q.title, { max: QUEST_LIMITS.titleMax, example: 'ตั้งชื่อที่บอกว่าทำอะไร เช่น ตะลุย 3 คาเฟ่ย่านอารีย์' }),
    objective: storyProblem(q.objective, { min: questObjectiveMin(audience), ask: 'บอกหน่อยว่าทำไมถึงน่าทำ', more: 'ทำแล้วจะได้เจออะไร เหมาะกับใคร' }),
    steps: linesProblem(q.steps, { min: questStepsMin(audience), ask: audience === 'public' ? 'บอกวิธีทำอย่างน้อย 2 ข้อ คนที่ไม่รู้จักคุณจะได้ทำตามได้' : 'บอกวิธีทำอย่างน้อย 1 ข้อ' }),
    total: !Number.isInteger(q.total) || q.total < 1 || q.total > QUEST_LIMITS.totalMax
      ? `ใส่จำนวนระหว่าง 1 ถึง ${QUEST_LIMITS.totalMax}`
      : days > 0 && q.total > days * QUEST_LIMITS.perDay ? `${q.total} ครั้งใน ${days} วันเยอะไป ลดจำนวนครั้งหรือเพิ่มวันนะ` : null,
    startDate: !ISO_DAY.test(q.startDate) ? 'เลือกวันเริ่ม' : q.startDate < today ? 'วันเริ่มต้องเป็นวันนี้หรือหลังจากนี้' : q.startDate > isoAfter(today, 180) ? 'เริ่มภายใน 6 เดือนนี้นะ' : null,
    endDate: !ISO_DAY.test(q.endDate) ? 'เลือกวันสิ้นสุด' : q.endDate < q.startDate ? 'วันสิ้นสุดต้องไม่อยู่ก่อนวันเริ่ม' : days > QUEST_LIMITS.daysLong ? 'ชาเลนจ์หนึ่งยาวได้ไม่เกิน 1 ปี' : null,
    badgeLabel: badge.length < 3 ? 'ตั้งชื่อเหรียญ เช่น นักสำรวจกาแฟ' : badge.length > QUEST_LIMITS.badgeMax ? `ชื่อเหรียญใช้ไม่เกิน ${QUEST_LIMITS.badgeMax} ตัวอักษร` : linesProblem([badge], { min: 1, minLetters: 2, ask: '' }),
  };
}
