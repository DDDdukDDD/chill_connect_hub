/**
 * Contact details that move a conversation off the platform: links, phone numbers, LINE / Telegram ids.
 * No server-only imports and no lookbehind (older iPhones cannot read it), so the forms use the same check as the server.
 */
const PHONE = /(?:\+?66|0)[\s-]?[689](?:[\s.-]?\d){8}/; // Thai mobile numbers
const CHAT_ID = /(?:line|ไลน์|ไอดีไลน์|แอดไลน์|telegram|เทเลแกรม|whatsapp|wechat)\s*(?:id|ไอดี)?\s*[:=@]?\s*[@a-z0-9._-]{3,}/i;
const CONTACT_PATTERNS: RegExp[] = [
  /https?:\/\//i,
  /\bwww\./i,
  /\b[a-z0-9-]+\.(com|net|org|co|io|me|ly|gg|xyz|shop|site|online|app|link|biz|info|cc|th)\b/i,
  PHONE,
  /(?:\d[\s.-]?){9,}/, // any long run of digits
  CHAT_ID,
  /@[a-z0-9._]{4,}/i,
];

/** "ออนไลน์ Discord" and "online meeting" hold the word LINE but name no LINE id */
const withoutOnline = (text: string) => text.replace(/ออนไลน์|\b[a-z]+line\b/gi, ' ');

export function containsContactInfo(text: string): boolean {
  const words = withoutOnline(text);
  return CONTACT_PATTERNS.some((re) => re.test(words));
}

/** A mobile number or a LINE id only. An อีเวนต์ may carry its official links; a private channel it may not */
export function containsPrivateContact(text: string): boolean {
  const words = withoutOnline(text);
  return PHONE.test(words) || CHAT_ID.test(words);
}
