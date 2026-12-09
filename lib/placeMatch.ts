import type { LifestyleSpotItem } from '@/data/spotsData';

/**
 * Finding a place by the words a member types (owner 2026-12-08: friends typed place names by hand because the moment
 * place picker did not find the place). Used by the place search (`filterSpots`, so `/api/spots?q=`) and by Home's
 * ไปไหนดี, which joins a name typed by hand to its place.
 *
 * Before: the words had to appear, exactly, anywhere in the name, description or highlights, and matches came in
 * popularity order, so a place whose description mentioned "เยาวราช" could push ถนนเยาวราช out of the picker's four.
 */

/** Letters and digits only, lower case: "T-REX’S  Gastrobar" and "t-rex's gastrobar" read the same */
export function normPlace(text: string | undefined | null): string {
  return (text ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
}

/** The names a place goes by: "หาดวอนนภา & หาดบางแสน (Wonnapha Beach)" is also หาดวอนนภา, หาดบางแสน and Wonnapha Beach */
export function placeNames(spot: Pick<LifestyleSpotItem, 'title' | 'titleEn'>): string[] {
  const title = spot.title ?? '';
  const inBrackets = [...title.matchAll(/[(（]([^)）]+)[)）]/g)].map((m) => m[1]);
  const bare = title.replace(/\s*[(（][^)）]*[)）]/g, '');
  const parts = [bare, ...inBrackets].flatMap((part) => part.split(/\s*[&/]\s*|\s+-\s+|,\s*/));
  return [...new Set([title, bare, ...parts, spot.titleEn ?? ''].map((n) => n.trim()).filter((n) => normPlace(n).length >= 2))];
}

/** Words that only say what kind of place it is: "ถนนเยาวราช" and "เยาวราช" are one place */
const KIND_WORDS = ['อุทยานแห่งชาติ', 'อ่างเก็บน้ำ', 'จุดชมวิว', 'พิพิธภัณฑ์', 'ตลาดน้ำ', 'ตลาดนัด', 'ชายหาด', 'น้ำตก', 'ทะเลสาบ', 'ถนน', 'หาด', 'ตลาด', 'วัด', 'สวน', 'เกาะ', 'ดอย', 'ถ้ำ', 'บึง', 'ย่าน', 'ร้าน'];

/** A name without the kind word in front, for joining names typed by hand */
export function placeKey(name: string): string {
  const n = normPlace(name);
  const kind = KIND_WORDS.find((word) => n.startsWith(word) && n.length - word.length >= 2);
  return kind ? n.slice(kind.length) : n;
}

const kmBetween = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
};

/**
 * How well a place answers the typed words; 0 = not at all. A name the same as the words comes first, then one that
 * starts with them, contains them, or has every word in it (with the district and province); a place that only
 * mentions them in its description comes last. Near the member, a place moves up within its kind of match.
 */
export function placeMatchScore(spot: LifestyleSpotItem, query: string, near?: { lat: number; lng: number } | null): number {
  const q = normPlace(query);
  if (q.length < 2) return 0;
  const names = placeNames(spot).map(normPlace);
  const words = query.toLowerCase().split(/\s+/).map(normPlace).filter((w) => w.length >= 1);
  const where = normPlace(`${spot.district} ${spot.province}`);
  let score = 0;
  if (names.some((n) => n === q || placeKey(n) === placeKey(q))) score = 100;
  else if (names.some((n) => n.startsWith(q) || placeKey(n).startsWith(q))) score = 85;
  else if (names.some((n) => n.includes(q))) score = 70;
  else if (words.length > 1 && words.every((w) => names.some((n) => n.includes(w)) || where.includes(w))) score = 50;
  else {
    const rest = normPlace([spot.description, spot.categoryLabel, ...(spot.vibeTags ?? []), ...(spot.highlights ?? [])].join(' '));
    if (rest.includes(q) || where.includes(q)) score = 10;
  }
  if (score === 0) return 0;
  if (near && Number.isFinite(spot.latitude) && Number.isFinite(spot.longitude)) {
    const km = kmBetween(near, { lat: spot.latitude, lng: spot.longitude });
    score += km < 5 ? 12 : km < 30 ? 6 : 0;
  }
  return score;
}
