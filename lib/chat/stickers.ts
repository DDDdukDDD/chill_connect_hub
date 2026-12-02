/**
 * Chat stickers (friend chat, docs/FRIEND_CHAT_PLAN.md; images by the tester 2026-12-02). Four packs of 16, Chillwaa's
 * own characters, in public/stickers/<pack>/NN-slug.webp (512×512, transparent) with a 96×96 tab.webp per pack.
 * A sticker is sent as a chat card { type: 'sticker', id: '<pack>/<file>' } with its Thai word as the message text, so
 * the chat list and phone notices read "ส่งสติกเกอร์ ไปกัน!". The server only accepts ids from this list.
 */

export interface StickerPack {
  id: string;
  /** Who is in the pack, for the tab's label */
  name: string;
  stickers: { file: string; word: string }[];
}

const pack = (id: string, name: string, words: [string, string][]): StickerPack => ({ id, name, stickers: words.map(([file, word]) => ({ file, word })) });

export const STICKER_PACKS: StickerPack[] = [
  pack('chillwaa-1', 'คาปิบารา', [
    ['01-hello', 'หวัดดี'], ['02-lets-go', 'ไปกัน!'], ['03-on-my-way', 'กำลังไป'], ['04-here', 'ถึงแล้ว'],
    ['05-wait', 'รอแป๊บ'], ['06-ok', 'โอเค'], ['07-thanks', 'ขอบคุณ'], ['08-sorry', 'ขอโทษนะ'],
    ['09-cant-make-it', 'รอบนี้ไม่สะดวก'], ['10-haha', '555'], ['11-wow', 'ว้าว'], ['12-hungry', 'หิวแล้ว'],
    ['13-see-you', 'เจอกัน'], ['14-miss-you', 'คิดถึง'], ['15-great', 'เยี่ยม'], ['16-good-night', 'ฝันดี'],
  ]),
  pack('chillwaa-2', 'น้องส้ม', [
    ['01-hi-there', 'ดีจ้า~'], ['02-go-travel', 'ไปเที่ยวกัน!'], ['03-rushing', 'รีบไปเลย!'], ['04-pinned-waiting', 'ปักหมุดรอ!'],
    ['05-coffee-time', 'จิบกาแฟ'], ['06-so-yummy', 'อร่อยมาก!'], ['07-photo-first', 'ถ่ายก่อนกิน'], ['08-cheers', 'ชนแก้ว!'],
    ['09-take-me-too', 'ไปด้วยนะ~'], ['10-low-battery', 'หมดแบต'], ['11-raining', 'ฝนตกอ่ะ'], ['12-got-home', 'ถึงบ้านแล้ว'],
    ['13-too-cute', 'น่ารักเกิน'], ['14-treat-me', 'เลี้ยงด้วย'], ['15-wanna-go-out', 'อยากออกแล้ว'], ['16-next-time', 'ไว้ไปใหม่!'],
  ]),
  pack('chillwaa-3', 'น้องชิลล์วา', [
    ['01-whats-up', 'ว่าไงเพื่อน'], ['02-plan-trip', 'จัดทริป!'], ['03-almost-there', 'ใกล้ถึงแล้ว'], ['04-check-in', 'เช็กอิน!'],
    ['05-im-free', 'ว่างเลย!'], ['06-booked', 'จองให้แล้ว'], ['07-where-are-you', 'อยู่ตรงไหน?'], ['08-take-photo', 'ถ่ายรูปกัน!'],
    ['09-fit-mode', 'สายฟิต'], ['10-mission-done', 'ภารกิจสำเร็จ!'], ['11-so-fun', 'มันส์มาก!'], ['12-fighting', 'สู้ๆ นะ'],
    ['13-take-a-break', 'พักก่อน'], ['14-so-sunny', 'แดดแรงมาก'], ['15-thank-you', 'แต๊งกิ้ว!'], ['16-catch-up-soon', 'ไว้เจอกันใหม่'],
  ]),
  pack('chillwaa-4', 'น้องก๊าบ', [
    ['01-yo', 'โย่ว!'], ['02-count-me-in', 'จัดไป!'], ['03-zooming', 'ซิ่งไปแล้ว'], ['04-first-here', 'มารอก่อนเลย'],
    ['05-for-real', 'จริงดิ?'], ['06-seriously', 'เอาจริง?!'], ['07-awesome', 'สุดจัด!'], ['08-crying', 'แงงง'],
    ['09-so-ready', 'พร้อมมาก!'], ['10-peeking', 'แอบส่อง'], ['11-rofl', 'ขำไม่ไหว'], ['12-swamped', 'งานเข้า!'],
    ['13-easy-chill', 'สบายมาก'], ['14-sweet-boost', 'เติมหวาน'], ['15-so-good', 'เก่งมาก!'], ['16-lazy-mood', 'ขี้เกียจ~'],
  ]),
];

/** "chillwaa-1/02-lets-go" → its picture */
export const stickerSrc = (id: string) => `/stickers/${id}.webp`;
export const packTabSrc = (packId: string) => `/stickers/${packId}/tab.webp`;

const WORDS = new Map<string, string>(STICKER_PACKS.flatMap((p) => p.stickers.map((s): [string, string] => [`${p.id}/${s.file}`, s.word])));

/** The sticker's Thai word, or null when the id is not one of ours */
export const stickerWord = (id: unknown): string | null => (typeof id === 'string' ? WORDS.get(id) ?? null : null);

/** The message line for the chat list and phone notices */
export const stickerLine = (word: string) => `ส่งสติกเกอร์ ${word}`;
