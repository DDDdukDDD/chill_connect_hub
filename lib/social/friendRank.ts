import { db } from '../db';
import { tidyDisplayName } from '../displayName';
import type { Member } from '../members/types';
import { taggableFriends } from '../moments/service';
import { chatStore } from './chatStore';
import { pairMembersOf } from './meetAgain';

/**
 * Friends in the order a member is likely to pick them (friend chat, owner 2026-12-01): "ชวนไป" and a new chat list a
 * few suggested friends first, each with why, then everyone else from ก to ฮ. Only signals the site already has:
 * the people they talked with lately, went to ตี้ with (both checked in), and who saved the place being shared.
 */
export interface RankedFriend {
  id: string;
  name: string;
  avatar: string;
  /** Shown under the name in "แนะนำ": "คุยกันล่าสุด", "เคยไปตี้ด้วยกัน 3 ครั้ง", "บันทึกที่นี่ไว้" */
  reason?: string;
  suggested: boolean;
}

const SUGGESTED_MAX = 5;
const CHAT_DAYS = 60;
const TOGETHER_EVENTS = 10;

export async function rankedFriends(member: Member, target?: { type?: string | null; id?: string | null }): Promise<RankedFriend[]> {
  const friends = await taggableFriends(member);
  if (friends.length === 0) return [];
  const ids = new Set(friends.map((f) => f.id));
  const scores = new Map<string, { score: number; reason: string }>();
  const offer = (id: string, score: number, reason: string) => {
    if (!ids.has(id)) return;
    const had = scores.get(id);
    // The strongest reason names the friend; a friend with several reasons still ranks by the strongest one
    if (!had || score > had.score) scores.set(id, { score, reason });
  };

  // Talked lately: their two-person rooms, newest first
  const since = new Date(Date.now() - CHAT_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const rooms = await chatStore.roomsOf(member.id, { since, limit: 40 }).catch(() => []);
  rooms.forEach((room, i) => {
    const pair = pairMembersOf(room.roomId);
    const other = pair ? (pair[0] === member.id ? pair[1] : pair[0]) : null;
    if (other) offer(other, 40 - i, 'คุยกันล่าสุด');
  });

  // Went to a ตี้ together: both checked in, at the member's last few ตี้
  const mine = (await db.listParticipations(member.id).catch(() => [])).filter((p) => p.checkedInAt).slice(-TOGETHER_EVENTS);
  const together = new Map<string, number>();
  for (const p of mine) {
    const people = await db.listParticipants(p.eventId).catch(() => []);
    for (const other of people) if (other.checkedInAt && other.userId !== member.id) together.set(other.userId, (together.get(other.userId) ?? 0) + 1);
  }
  together.forEach((n, id) => offer(id, 20 + n, n > 1 ? `เคยไปตี้ด้วยกัน ${n} ครั้ง` : 'เคยไปตี้ด้วยกัน'));

  // Saved what is being shared
  const targetId = target?.id ?? '';
  if (targetId) {
    for (const f of friends) {
      const saved = target?.type === 'spot' ? f.savedSpotIds : target?.type === 'fair' || target?.type === 'community' ? f.savedEventIds : undefined;
      if (saved?.includes(targetId)) offer(f.id, 30, 'บันทึกที่นี่ไว้');
    }
  }

  const nameOf = (f: Member) => tidyDisplayName(f.displayName).trim() || f.displayName;
  const suggestedIds = [...scores.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, SUGGESTED_MAX).map(([id]) => id);
  const suggested = new Set(suggestedIds);
  const byId = new Map(friends.map((f) => [f.id, f]));
  const first = suggestedIds.map((id) => ({ id, name: nameOf(byId.get(id)!), avatar: byId.get(id)!.avatarUrl ?? '', reason: scores.get(id)!.reason, suggested: true }));
  const rest = friends
    .filter((f) => !suggested.has(f.id))
    .map((f) => ({ id: f.id, name: nameOf(f), avatar: f.avatarUrl ?? '', suggested: false }))
    .sort((a, b) => a.name.localeCompare(b.name, 'th'));
  return [...first, ...rest];
}
