import { bullets, cleanAmount, lineProblem, lines, linesProblem, listOf, paragraphs, section, squeezed, storyProblem, textOf, titleProblem } from './formText';
import { formatThaiDateBE } from './dateUtils';

/**
 * What an อีเวนต์ must say before an organizer can send it (BE-532), as for a ตี้ (lib/teeForm.ts) and a place. The form and
 * `POST /api/events` use the same rules; the server writes the description, the dates and the price from the answers.
 */
export interface FairTicket {
  name: string;
  amount: string;
}
export interface FairDetails {
  story: string;
  highlights: string[];
  goodFor: string[];
  /** How to get in, parking, what to bring */
  entryInfo: string;
  ticketMode: '' | 'free' | 'register' | 'paid';
  tickets: FairTicket[];
  startDate: string;
  endDate: string;
  openTime: string;
  closeTime: string;
  hall: string;
}

export const FAIR_LIMITS = { titleMax: 100, storyMin: 80, storyMax: 1500, highlightsMin: 2, highlightsMax: 8, highlightMax: 100, extraMax: 500, ticketsMax: 5, daysBefore: 7, daysAhead: 365, daysLong: 185 };

export const FAIR_GOOD_FOR = ['ไปคนเดียว', 'ไปกับเพื่อน', 'ไปกับแฟน', 'ครอบครัวและเด็ก', 'คนที่เพิ่งเริ่มสนใจ', 'แฟนตัวจริงของเรื่องนี้', 'คนหาไอเดีย', 'คนทำงานและธุรกิจ'];

/** The big halls, one tap instead of a search; the names are the ones the อีเวนต์ page knows (FairDetailView) */
export const FAIR_HALLS = [
  { name: 'ศูนย์การประชุมแห่งชาติสิริกิติ์', short: 'ศูนย์ฯ สิริกิติ์', province: 'กรุงเทพฯ', district: 'คลองเตย', latitude: 13.7242, longitude: 100.5587 },
  { name: 'ไบเทค บางนา', short: 'ไบเทค บางนา', province: 'กรุงเทพฯ', district: 'บางนา', latitude: 13.6698, longitude: 100.6085 },
  { name: 'อิมแพ็ค เมืองทองธานี', short: 'อิมแพ็ค เมืองทอง', province: 'นนทบุรี', district: 'ปากเกร็ด', latitude: 13.9129, longitude: 100.5466 },
];
/** "98-99" typed alone reads as a hall on the page */
export const hallText = (hall: string) => (/^[0-9 ,-]+$/.test(hall.trim()) && /[0-9]/.test(hall) ? `ฮอลล์ ${hall.trim()}` : hall.trim());
export const fairVenueTag = (place: string): 'qsncc' | 'bitec' | 'impact' | 'park' =>
  /สิริกิติ์|qsncc/i.test(place) && !/สวน|โรงพยาบาล/.test(place) ? 'qsncc' : /ไบเทค|bitec/i.test(place) ? 'bitec' : /อิมแพ็ค|impact/i.test(place) ? 'impact' : 'park';

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
/** A day `days` after `iso` */
export const isoAfter = (iso: string, days: number) => new Date((dayNumber(iso) + days) * 86_400_000).toISOString().slice(0, 10);

export function fairDatesProblem(startDate: string, endDate: string, today: string, daysBefore = FAIR_LIMITS.daysBefore): { startDate?: string; endDate?: string } {
  if (!ISO_DAY.test(startDate) || Number.isNaN(dayNumber(startDate))) return { startDate: 'เลือกวันเริ่มงาน' };
  if (startDate < isoAfter(today, daysBefore)) return { startDate: `เลือกวันล่วงหน้าอย่างน้อย ${daysBefore} วัน เพื่อให้ทีมงานตรวจทันและคนมีเวลาวางแผน` };
  if (startDate > isoAfter(today, FAIR_LIMITS.daysAhead)) return { startDate: 'เลือกวันภายใน 1 ปีนี้' };
  if (!ISO_DAY.test(endDate) || Number.isNaN(dayNumber(endDate))) return { endDate: 'เลือกวันสิ้นสุดงาน งานวันเดียวใส่วันเดียวกัน' };
  if (endDate < startDate) return { endDate: 'วันสิ้นสุดต้องไม่อยู่ก่อนวันเริ่ม' };
  return dayNumber(endDate) - dayNumber(startDate) > FAIR_LIMITS.daysLong ? { endDate: 'งานหนึ่งยาวได้ไม่เกิน 6 เดือน' } : {};
}

export const fairDateText = (startDate: string, endDate: string) => (startDate === endDate ? formatThaiDateBE(startDate) : `${formatThaiDateBE(startDate)} - ${formatThaiDateBE(endDate)}`);

const ticketName = (name: string) => squeezed(name.replace(/[/()]/g, ' '));
/** "150 บาท", or "บัตรวันเดียว 50 บาท / บัตร 3 วัน 250 บาท", the form `parseEventPrice` reads (lib/priceUtils.ts) */
export function fairPriceText({ ticketMode, tickets }: Pick<FairDetails, 'ticketMode' | 'tickets'>): string {
  if (ticketMode === 'free') return 'ฟรี';
  if (ticketMode === 'register') return 'ฟรี (ลงทะเบียนก่อนเข้างาน)';
  if (tickets.length === 1) return `${cleanAmount(tickets[0].amount)} บาท`;
  return tickets.map((ticket) => `${ticketName(ticket.name)} ${cleanAmount(ticket.amount)} บาท`).join(' / ');
}

function ticketsProblem({ ticketMode, tickets }: Pick<FairDetails, 'ticketMode' | 'tickets'>): string | null {
  if (!ticketMode) return 'เลือกว่าเข้าฟรีหรือมีค่าบัตร';
  if (ticketMode !== 'paid') return null;
  if (tickets.length === 0 || tickets.some((ticket) => !cleanAmount(ticket.amount) || ticket.amount.includes('-'))) return 'ใส่ราคาบัตรเป็นตัวเลข เช่น 150';
  if (tickets.length > 1 && tickets.some((ticket) => ticketName(ticket.name).length < 2)) return 'ใส่ชื่อบัตรแต่ละแบบ เช่น บัตรวันเดียว';
  if (new Set(tickets.map((ticket) => ticketName(ticket.name))).size < tickets.length) return 'ชื่อบัตรซ้ำกัน ตั้งให้ต่างกันนะ';
  return tickets.map((ticket) => lineProblem(ticket.name)).find(Boolean) ?? null;
}

/** Links that hide where they go, and chats: people check an อีเวนต์ on its own page */
const NOT_OFFICIAL = /(^|\.)(bit\.ly|tinyurl\.com|shorturl\.at|shorturl\.asia|cutt\.ly|t\.co|goo\.gl|rebrand\.ly|is\.gd|ow\.ly|lin\.ee|line\.me|line\.ee|t\.me|telegram\.me|wa\.me|whatsapp\.com|m\.me|discord\.gg|forms\.gle)$/i;
export function fairLinkProblem(link: string): string | null {
  if (!link.trim()) return 'ใส่ลิงก์เว็บ เพจ หรือหน้าจองบัตรของงาน คนจะได้เช็กกับผู้จัดได้';
  let host = '';
  try {
    const url = new URL(link.trim());
    if (url.protocol === 'https:' && !url.username) host = url.hostname;
  } catch {
    // Not a link
  }
  if (!host.includes('.')) return 'ใส่ลิงก์เต็มที่ขึ้นต้นด้วย https://';
  return NOT_OFFICIAL.test(host) ? 'ใช้ลิงก์เต็มของเว็บหรือเพจงาน ไม่ใช่ลิงก์ย่อ ฟอร์ม หรือลิงก์แชต' : null;
}

export const fairTitleProblem = (title: string) => titleProblem(title, { max: FAIR_LIMITS.titleMax, example: 'ใช้ชื่อทางการของงาน เช่น สัปดาห์หนังสือแห่งชาติ ครั้งที่ 54' });
export function fairOrganizerProblem(name: string): string | null {
  if (squeezed(name).length < 2) return 'ใส่ชื่อองค์กรหรือทีมที่จัดงาน';
  return lineProblem(name);
}

/** The first problem of each part, by the part's name; the dates have `fairDatesProblem` */
export function fairProblems(d: FairDetails): Partial<Record<keyof FairDetails, string | null>> {
  return {
    openTime: CLOCK.test(d.openTime) ? null : 'ใส่เวลาเปิด',
    closeTime: !CLOCK.test(d.closeTime) ? 'ใส่เวลาปิด' : d.closeTime === d.openTime ? 'เวลาปิดต้องไม่ตรงกับเวลาเปิด' : null,
    // "5-7" alone is a hall's name
    hall: d.hall && /[ก-ฮa-z]{3}/i.test(d.hall) ? lineProblem(d.hall) : null,
    story: storyProblem(d.story, { min: FAIR_LIMITS.storyMin, ask: 'เล่าให้ฟังหน่อยว่างานนี้คืองานอะไร', more: 'มีอะไรให้ดูให้ทำ จัดมากี่ครั้งแล้ว ต่างจากงานอื่นยังไง' }),
    highlights: linesProblem(d.highlights, { min: FAIR_LIMITS.highlightsMin, ask: `บอกไฮไลต์ของงานอย่างน้อย ${FAIR_LIMITS.highlightsMin} อย่าง` }),
    goodFor: d.goodFor.length === 0 ? 'เลือกอย่างน้อย 1 ข้อ' : null,
    entryInfo: lineProblem(d.entryInfo),
    tickets: ticketsProblem(d),
  };
}

export const fairDescription = (d: FairDetails): string =>
  [paragraphs(d.story), section('ไฮไลต์ในงาน', bullets(d.highlights)), section('เหมาะกับใคร', bullets(d.goodFor)), section('ข้อมูลการเข้างาน', bullets(lines(d.entryInfo)))].join('');

/** What the request sent as `fairDetails`, cut to the known fields; null when it is not there */
export function readFairDetails(value: unknown): FairDetails | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  const mode = input.ticketMode;
  return {
    story: textOf(input.story, FAIR_LIMITS.storyMax),
    highlights: listOf(input.highlights, FAIR_LIMITS.highlightsMax, FAIR_LIMITS.highlightMax),
    goodFor: listOf(input.goodFor, FAIR_GOOD_FOR.length, 60).filter((item) => FAIR_GOOD_FOR.includes(item)),
    entryInfo: textOf(input.entryInfo, FAIR_LIMITS.extraMax),
    ticketMode: mode === 'free' || mode === 'register' || mode === 'paid' ? mode : '',
    tickets: (Array.isArray(input.tickets) ? input.tickets : []).slice(0, FAIR_LIMITS.ticketsMax).map((row: { name?: unknown; amount?: unknown } | null) => ({ name: textOf(row?.name, 40), amount: textOf(row?.amount, 10) })),
    startDate: textOf(input.startDate, 10),
    endDate: textOf(input.endDate, 10),
    openTime: textOf(input.openTime, 5),
    closeTime: textOf(input.closeTime, 5),
    hall: hallText(textOf(input.hall, 60)),
  };
}
