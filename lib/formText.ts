import { containsContactInfo } from './contactInfo';

/**
 * Text checks and HTML pieces every create form shares (ตี้ BE-530; places, อีเวนต์ and challenges BE-532). No server-only
 * imports: the form and the server refuse the same thing with the same words.
 */
const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim();
/** Letters as a reader counts them: Thai vowels and tone marks above or below a letter are not extra ones */
export const letters = (text: string) => squeeze(text).replace(/[ัิ-ฺ็-๎\s]/g, '').length;

/** Text typed only to get past the box: one letter held down, the same word again and again, or almost no different letters */
export function isFiller(text: string): boolean {
  const clean = squeeze(text);
  if (!clean) return false;
  if (/(.)\1{4,}/u.test(clean) || /(.{2,15}?)\s*(?:\1\s*){3,}/u.test(clean)) return true;
  // No Thai or English letters at all
  if (!/[ก-ฮa-z]/i.test(clean)) return true;
  return letters(clean) >= 20 && new Set(clean.replace(/\s/g, '')).size < 8;
}

export const FILLER = 'เหมือนพิมพ์ซ้ำๆ ลองเล่าเป็นประโยคให้คนอ่านเข้าใจนะ';
const CONTACT = 'ห้ามใส่เบอร์โทร ไลน์ หรือลิงก์ในช่องนี้';
const EMOJI = /\p{Extended_Pictographic}/u;

export function titleProblem(title: string, { max, example, contact = CONTACT }: { max: number; example: string; contact?: string }): string | null {
  const clean = squeeze(title);
  if (clean.length < 5) return 'ตั้งชื่ออย่างน้อย 5 ตัวอักษร';
  if (clean.length > max) return `ชื่อยาวไป ใช้ไม่เกิน ${max} ตัวอักษร`;
  if (EMOJI.test(clean)) return 'เอาอีโมจิออกจากชื่อก่อนนะ';
  if (isFiller(clean)) return example;
  return containsContactInfo(clean) ? contact : null;
}

/** The one text a form cannot do without: `ask` when it is empty, `more` is what to add while it is short */
export function storyProblem(text: string, { min, ask, more, contact = CONTACT }: { min: number; ask: string; more: string; contact?: string }): string | null {
  const count = letters(text);
  if (count === 0) return ask;
  if (isFiller(text)) return FILLER;
  if (count < min) return `เล่าเพิ่มอีกนิด อีก ${min - count} ตัวอักษร เช่น ${more}`;
  return containsContactInfo(text) ? contact : null;
}

/** An optional line: empty is fine, filler and contact details are not */
export function lineProblem(text: string, contact = CONTACT): string | null {
  if (!text.trim()) return null;
  if (isFiller(text)) return FILLER;
  return containsContactInfo(text) ? contact : null;
}

/** A list of short lines that needs at least `min` different ones */
export function linesProblem(items: string[], { min, minLetters = 4, ask }: { min: number; minLetters?: number; ask: string }): string | null {
  const written = items.map(squeeze).filter(Boolean);
  const problem = written.map((item) => lineProblem(item)).find(Boolean);
  if (problem) return problem;
  if (written.some((item) => letters(item) < minLetters)) return 'เขียนแต่ละข้อให้คนอ่านรู้เรื่องอีกนิดนะ';
  return new Set(written).size < min ? ask : null;
}

export const squeezed = squeeze;
const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const lines = (text: string) => text.split('\n').map(squeeze).filter(Boolean);
export const paragraphs = (text: string) => lines(text).map((line) => `<p>${escapeHtml(line)}</p>`).join('');
export const bullets = (items: string[]) => (items.length ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : '');
/** A titled part of a description; nothing when it is empty */
export const section = (title: string, body: string) => (body ? `<p><strong>${title}</strong></p>${body}` : '');

/** "150", "1,500", "80-150" baht */
export const AMOUNT = /^\d{1,3}(,?\d{3})*(\s*-\s*\d{1,3}(,?\d{3})*)?$/;
/** "80 - 150" → "80-150"; "0" and "150-80" are not amounts people pay */
export function cleanAmount(text: string): string {
  const clean = text.trim().replace(/\s*-\s*/, '-');
  if (!AMOUNT.test(clean)) return '';
  const [from, to = from] = clean.split('-').map((part) => Number(part.replace(/,/g, '')));
  return from > 0 && to >= from ? clean : '';
}

/** Reading a request: a trimmed, cut string, and a list of them */
export const textOf = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');
export const listOf = (value: unknown, maxItems: number, max: number): string[] =>
  [...new Set((Array.isArray(value) ? value : []).slice(0, 50).map((item) => squeeze(textOf(item, max))).filter(Boolean))].slice(0, maxItems);
