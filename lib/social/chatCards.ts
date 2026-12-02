import { db } from '../db';
import type { Member } from '../members/types';
import type { ChatCard } from './chatStore';
import { friendPlanStore } from './friendPlanStore';
import { planDayLabel, targetHref } from './friendPlans';
import { POST_PLACE_FALLBACK } from './socialRules';
import { stickerSrc, stickerWord } from '../chat/stickers';

/**
 * A card in a chat as the reader sees it (friend chat, owner 2026-12-01). Stored cards only point at their plan or page;
 * the title, picture and the reader's place in a plan are read fresh, so "ไปด้วย" turns into "ไปด้วยแล้ว" for everyone.
 */
export interface ChatCardView {
  type: ChatCard['type'];
  planId?: string;
  id?: string;
  title: string;
  image?: string;
  href?: string;
  /** The day ("ส. 5 ธ.ค. 14:00 น."), "ยังไม่ได้นัดวัน", or the ตี้/อีเวนต์'s date */
  sub: string;
  /** A plan only: the reader's part in it. `invited` shows "ไปด้วย"; `closed` when it was called off */
  state?: 'host' | 'going' | 'invited' | 'closed' | 'other';
  /** A plan only: how many are going, the host included */
  goingCount?: number;
}

const TYPE_PATHS = { spot: '/spots', fair: '/events', community: '/community' } as const;

async function viewOf(reader: Member, card: ChatCard): Promise<ChatCardView | null> {
  // A sticker: its picture and word, nothing to look up
  if (card.type === 'sticker') {
    const word = stickerWord(card.id);
    return word ? { type: 'sticker', id: card.id, title: word, image: stickerSrc(card.id), sub: '' } : null;
  }
  if (card.type === 'plan') {
    const plan = await friendPlanStore.byId(card.planId);
    if (!plan) return { type: 'plan', planId: card.planId, title: 'แผนนี้ไม่มีแล้ว', sub: '', state: 'closed' };
    const mine = plan.members.find((m) => m.memberId === reader.id);
    const state = plan.status === 'cancelled' ? 'closed' : plan.hostId === reader.id ? 'host' : mine?.state === 'going' ? 'going' : mine?.state === 'invited' ? 'invited' : 'other';
    return {
      type: 'plan',
      planId: plan.id,
      title: plan.title === POST_PLACE_FALLBACK ? 'ไปด้วยกัน' : plan.title,
      image: plan.image,
      href: targetHref(plan),
      sub: plan.date ? planDayLabel(plan.date, plan.time) : 'ยังไม่ได้นัดวัน',
      state,
      goingCount: plan.members.filter((m) => m.state === 'going').length,
    };
  }
  if (card.type === 'spot') {
    const spot = await db.findSpotById(card.id);
    if (!spot || spot.publicationStatus === 'draft') return null;
    return { type: 'spot', id: spot.id, title: spot.title, image: spot.image, href: `${TYPE_PATHS.spot}/${encodeURIComponent(spot.id)}`, sub: [spot.district, spot.province].filter(Boolean).join(' · ') };
  }
  const event = await db.findEventById(card.id);
  if (!event) return null;
  const type = card.type;
  return {
    type,
    id: event.id,
    title: event.title,
    image: event.image,
    href: `${TYPE_PATHS[type]}/${encodeURIComponent(event.id)}`,
    sub: [event.date, event.time].filter(Boolean).join(' · '),
  };
}

/** Puts each message's card in the reader's view; a card whose page is gone is left out (its text line stays) */
export async function withCardViews<T extends { card?: ChatCard }>(reader: Member, messages: T[]): Promise<(Omit<T, 'card'> & { card?: ChatCardView })[]> {
  const cache = new Map<string, Promise<ChatCardView | null>>();
  const keyOf = (card: ChatCard) => (card.type === 'plan' ? `plan:${card.planId}` : `${card.type}:${card.id}`);
  return Promise.all(
    messages.map(async ({ card, ...rest }) => {
      if (!card) return rest;
      const key = keyOf(card);
      if (!cache.has(key)) cache.set(key, viewOf(reader, card).catch(() => null));
      const view = await cache.get(key)!;
      return view ? { ...rest, card: view } : rest;
    }),
  );
}
