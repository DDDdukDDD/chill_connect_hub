import { stickerLine, stickerWord } from '../chat/stickers';
import { db } from '../db';
import { isEventEnded } from '../dateUtils';
import { deleteMemberUploads } from '../media/cleanup';
import { ownUploadFolder } from '../media/ownMedia';
import { uuidV7 } from '../db/postgres/rows.mjs';
import { tidyDisplayName } from '../displayName';
import { memberRepository } from '../members';
import { MemberAuthError } from '../members/accounts';
import type { Member } from '../members/types';
import { fairGroupById } from './fairGroups';
import { isMutual, pairMembersOf, pairRoomId } from './meetAgain';
import { chatStore, type ChatCard, type ChatMessage } from './chatStore';
import { friendPlanStore } from './friendPlanStore';
import { guardMemberText } from './textRules';
import { afterResponse, pushConfigured, sendPush } from './push';
import { pushStore } from './pushStore';
import { planChatTitle, planTitleNamesPeople } from './socialRules';

/**
 * Group chat of an event (room id = event id) or of a fair meet-up group (room id = grp_…), and the two-person
 * room of two friends (room id = pair~a~b): people who follow each other, or who picked each other with "อยากเจออีก"
 * after a ตี้ (friend chat, docs/FRIEND_CHAT_PLAN.md, owner 2026-12-01). Only the people who joined, the event's
 * host, or the pair can read or write. Two people always share one room, however their talk started.
 */
export const MAX_CHAT_LENGTH = 500;
/** Photos one message may carry, and the line a message of photos only keeps for the chat list and notices (0075) */
export const MAX_CHAT_IMAGES = 4;
export const PHOTO_LINE = 'ส่งรูป';
const KEEP_PER_ROOM = 500;
const PAGE = 100;

type PlanLike = { targetType: string; title: string; members: { memberId: string; state: string }[] };

/**
 * A "ไปกัน" plan's chat reads as what they are going to do, as `readerId` sees it: a plan from a post with no place
 * is named after the others going (lib/social/socialRules.ts planChatTitle), leaving out people either side blocked.
 * `people`: the going members already loaded, when the caller has them.
 */
async function planTitle(plan: PlanLike, reader: { id: string; blockedIds?: string[] }, people?: Map<string, Member>): Promise<string> {
  const base = { isQuest: plan.targetType === 'quest', title: plan.title };
  if (!planTitleNamesPeople(base)) return planChatTitle(base);
  const ids = plan.members.filter((m) => m.state === 'going' && m.memberId !== reader.id).map((m) => m.memberId);
  const found = people ?? (await memberRepository.findByIds(ids));
  const others = ids.flatMap((id) => {
    const p = found.get(id);
    return p && p.status === 'active' && !reader.blockedIds?.includes(id) && !p.blockedIds?.includes(reader.id) ? [tidyDisplayName(p.displayName).trim() || p.displayName] : [];
  });
  return planChatTitle({ ...base, others });
}

/** Where a notice about a room leads: the room's own page (app/chat/[roomId], friend chat 2026-12-01) */
export const chatHref = (roomId: string) => `/chat/${encodeURIComponent(roomId)}`;

/**
 * Two members may talk in a two-person room (owner 2026-12-01): both active, neither blocks the other, and they follow
 * each other or picked each other with "อยากเจออีก". Strangers cannot write to anyone, and there is no request box.
 */
export async function canTalk(a: Member, b: Member): Promise<boolean> {
  if (a.id === b.id || a.status !== 'active' || b.status !== 'active') return false;
  if (a.blockedIds?.includes(b.id) || b.blockedIds?.includes(a.id)) return false;
  if (a.followingIds?.includes(b.id) && b.followingIds?.includes(a.id)) return true;
  return isMutual(a.id, b.id);
}

/** The two-person room of the member and another member, when they may talk (a friend's "ส่งข้อความ") */
export async function pairRoomWith(member: Member, otherId: string): Promise<{ roomId: string } | null> {
  const other = otherId && otherId !== member.id ? await memberRepository.findById(otherId) : null;
  return other && (await canTalk(member, other)) ? { roomId: pairRoomId(member.id, other.id) } : null;
}

/**
 * Everyone who can read a room, for its notices; null when the room is gone. `titleFor`: a title that depends on the
 * reader (a plan named after its people), used in place of `title`.
 */
export async function roomPeople(roomId: string): Promise<{ title: string; memberIds: string[]; isPair: boolean; titleFor?: (reader: Member) => Promise<string> } | null> {
  if (roomId.startsWith('plan~')) {
    const plan = await friendPlanStore.byId(roomId.slice(5));
    if (!plan || plan.status === 'cancelled') return null;
    const memberIds = plan.members.filter((m) => m.state === 'going').map((m) => m.memberId);
    if (!planTitleNamesPeople({ isQuest: plan.targetType === 'quest', title: plan.title })) {
      return { title: planChatTitle({ isQuest: plan.targetType === 'quest', title: plan.title }), memberIds, isPair: false };
    }
    const people = await memberRepository.findByIds(memberIds);
    return { title: '', memberIds, isPair: false, titleFor: (reader) => planTitle(plan, reader, people) };
  }
  const pair = pairMembersOf(roomId);
  if (pair) {
    const both = await memberRepository.findByIds(pair);
    const [a, b] = [both.get(pair[0]), both.get(pair[1])];
    return a && b && (await canTalk(a, b)) ? { title: '', memberIds: [...pair], isPair: true } : null;
  }
  if (roomId.startsWith('grp_')) {
    const group = await fairGroupById(roomId);
    return group ? { title: group.title, memberIds: group.memberIds, isPair: false } : null;
  }
  const event = await db.findEventById(roomId);
  if (!event) return null;
  const hostId = (event as { createdByMemberId?: string }).createdByMemberId;
  const ids = new Set((await db.listParticipants(roomId)).map((p) => p.userId));
  if (hostId) ids.add(hostId);
  return { title: event.title, memberIds: [...ids], isPair: false };
}

/** What the room is, as the member sees it; `otherId`/`avatar` for a two-person room, `image` for a group's picture */
export type RoomInfo = { title: string; members: number; ended?: boolean; kind: 'plan' | 'pair' | 'group' | 'event'; otherId?: string; avatar?: string; image?: string; planId?: string };

async function roomOf(member: Member, roomId: string): Promise<RoomInfo> {
  // A "ไปกัน" group plan (room id = plan~<planId>, lib/social/friendPlans.ts): everyone going, the host included
  if (roomId.startsWith('plan~')) {
    const plan = await friendPlanStore.byId(roomId.slice(5));
    const going = plan && plan.status !== 'cancelled' ? plan.members.filter((m) => m.state === 'going') : [];
    if (!plan || !going.some((m) => m.memberId === member.id)) throw new MemberAuthError('แชตนี้สำหรับคนที่ตอบว่าไปกันเท่านั้น', 403);
    return { title: await planTitle(plan, member), members: going.length, kind: 'plan', image: plan.image, planId: plan.id };
  }
  // Two friends: people who follow each other, or picked each other after a ตี้ ("อยากเจออีก", lib/social/meetAgain.ts)
  const pair = pairMembersOf(roomId);
  if (pair) {
    const otherId = pair[0] === member.id ? pair[1] : pair[1] === member.id ? pair[0] : null;
    const other = otherId ? await memberRepository.findById(otherId) : null;
    if (!other || !(await canTalk(member, other))) throw new MemberAuthError('แชตได้กับเพื่อนที่ติดตามกันทั้งสองฝ่าย หรือกดอยากเจออีกให้กัน', 403);
    return { title: tidyDisplayName(other.displayName).trim() || other.displayName, members: 2, kind: 'pair', otherId: other.id, avatar: other.avatarUrl ?? '' };
  }
  if (roomId.startsWith('grp_')) {
    const group = await fairGroupById(roomId);
    if (!group || !group.memberIds.includes(member.id)) throw new MemberAuthError('แชตนี้สำหรับสมาชิกของกลุ่มเท่านั้น', 403);
    return { title: group.title, members: group.memberIds.length, kind: 'group' };
  }
  const event = await db.findEventById(roomId);
  if (!event) throw new MemberAuthError('ไม่พบห้องแชต', 404);
  const isHost = (event as { createdByMemberId?: string }).createdByMemberId === member.id;
  if (!isHost && !(await db.getParticipant(roomId, member.id))) throw new MemberAuthError('แชตนี้สำหรับคนที่เข้าร่วมตี้เท่านั้น', 403);
  return { title: event.title, members: (await db.listParticipants(roomId)).length, ended: isEventEnded(event), kind: 'event', image: event.image };
}

export async function chatMessages(member: Member, roomId: string, after?: string) {
  const room = await roomOf(member, roomId);
  // First load (a poll asks only for what is newer): whether they muted the room, and what they deleted from their side (0078)
  const own = after ? undefined : (await chatStore.memberStates(roomId, [member.id]))[0];
  const latest = await chatStore.listRoom(roomId, { after: after ?? own?.clearedAt, withoutAuthors: member.blockedIds ?? [], limit: PAGE });
  // The messages these answer (LINE's reply): most are on the same page; older ones are looked up one by one
  const byId = new Map(latest.map((m) => [m.id, m]));
  const quotedIds = [...new Set(latest.flatMap((m) => (m.replyTo && !byId.has(m.replyTo) ? [m.replyTo] : [])))];
  for (const found of await Promise.all(quotedIds.map((id) => chatStore.find(id)))) if (found && found.roomId === roomId) byId.set(found.id, found);
  const authors = await memberRepository.findByIds([...new Set([...byId.values()].map((m) => m.authorId))]);
  const nameOf = (authorId: string) => {
    const author = authors.get(authorId);
    return author?.status === 'active' ? tidyDisplayName(author.displayName).trim() || author.displayName : 'สมาชิก';
  };
  const blockedAuthors = new Set(member.blockedIds ?? []);
  const messages = latest.map((m) => {
    const author = authors.get(m.authorId);
    const active = author?.status === 'active';
    const quoted = m.replyTo ? byId.get(m.replyTo) : undefined;
    return {
      id: m.id,
      authorId: active ? m.authorId : null,
      authorName: nameOf(m.authorId),
      authorAvatar: active ? author!.avatarUrl ?? '' : '',
      text: m.text,
      createdAt: m.createdAt,
      isMine: m.authorId === member.id,
      ...(m.kind === 'event' ? { kind: 'event' as const } : {}),
      ...(m.card ? { card: m.card } : {}),
      // Photos only: no words under them ("ส่งรูป" is for the chat list and notices)
      ...(m.images?.length ? { images: m.images, ...(m.text === PHOTO_LINE ? { text: '' } : {}) } : {}),
      // The answered line, cut short; gone (deleted) or from someone the reader blocked: only that it was an answer
      ...(m.replyTo
        ? { replyTo: quoted && !blockedAuthors.has(quoted.authorId) ? { id: quoted.id, authorName: quoted.authorId === member.id ? 'คุณ' : nameOf(quoted.authorId), text: quoted.text.slice(0, 120) } : { id: m.replyTo, authorName: '', text: 'ข้อความนี้ถูกลบไปแล้ว' } }
        : {}),
    };
  });
  // Reading marks the room read up to the newest message shown; a refresh with nothing new writes nothing
  if (latest.length) await chatStore.markRead(roomId, member.id, latest[latest.length - 1].createdAt);
  // How far each other person has read, for "อ่านแล้ว" under one's own messages (people the member blocked left out)
  const blocked = new Set(member.blockedIds ?? []);
  const reads = (await chatStore.readTimes(roomId, member.id)).filter((r) => !blocked.has(r.memberId)).map((r) => r.at);
  return { room, messages, reads, ...(after ? {} : { muted: Boolean(own?.muted) }) };
}

/** Turns the room's phone notices off or on for this member; its unread count still shows */
export async function muteChat(member: Member, roomId: string, muted: boolean): Promise<void> {
  await roomOf(member, roomId);
  if (!(await chatStore.setMuted(roomId, member.id, muted))) throw new MemberAuthError('ยังไม่มีข้อความในห้องนี้', 409);
}

/**
 * The member deletes a chat from their own list (owner 2026-12-02), as in LINE: the others keep theirs, and the room comes
 * back with the next message, without the old ones. `upTo`: the last message their list showed, so one that arrived
 * since is not lost unseen. Works for rooms they can no longer open too: it only touches their own side.
 */
export async function clearChat(member: Member, roomId: string, upTo: unknown): Promise<void> {
  const at = typeof upTo === 'string' ? new Date(upTo) : null;
  if (!at || Number.isNaN(at.getTime())) throw new MemberAuthError('ข้อมูลไม่ถูกต้อง', 400);
  if (!(await chatStore.clearFor(roomId, member.id, at.toISOString()))) throw new MemberAuthError('ไม่พบแชตนี้ในรายการของคุณ', 404);
}

const INBOX_DAYS = 60;
const INBOX_ROOMS = 20;
const ENDED_ROOM_QUIET_DAYS = 7;

/**
 * "แชต" in the top bar: the member's rooms with talk in the last 60 days, newest first, each with what is unread
 * and the last line. A room they can no longer read (left the ตี้, plan called off) is left out, and so is a
 * ตี้/อีเวนต์ that is over once nobody has written for 7 days (owner 2026-11-12); its chat still opens from its page.
 */
export async function chatInbox(member: Member) {
  const since = new Date(Date.now() - INBOX_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const quietSince = new Date(Date.now() - ENDED_ROOM_QUIET_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const found = await chatStore.roomsOf(member.id, { withoutAuthors: member.blockedIds ?? [], since, limit: INBOX_ROOMS });
  const checked = await Promise.all(found.map((r) => roomOf(member, r.roomId).then((room) => ({ ...r, room }), () => null)));
  const rooms = checked.filter((r) => r !== null).filter((r) => !(r.room.ended && r.lastAt < quietSince));
  const authors = await memberRepository.findByIds(rooms.map((r) => r.lastAuthorId).filter(Boolean));
  const items = rooms.map((r) => {
    const author = authors.get(r.lastAuthorId);
    const name = r.lastAuthorId === member.id ? 'คุณ' : author?.status === 'active' ? tidyDisplayName(author.displayName).trim() || author.displayName : 'สมาชิก';
    return {
      roomId: r.roomId,
      title: r.room.title,
      kind: r.room.kind,
      planId: r.room.planId,
      // A friend's face for a two-person room, the ตี้'s or plan's picture for a group (LINE's chat list)
      ...(r.room.otherId ? { otherId: r.room.otherId, avatar: r.room.avatar ?? '' } : {}),
      ...(r.room.image ? { image: r.room.image } : {}),
      members: r.room.members,
      unread: r.unread,
      muted: r.muted,
      lastText: `${name}: ${r.lastText}`.slice(0, 120),
      lastAt: r.lastAt,
    };
  });
  // Muted rooms keep their count in the list but do not light up the top bar
  return { unread: items.reduce((sum, r) => sum + (r.muted ? 0 : r.unread), 0), rooms: items };
}

/**
 * `quiet`: a line the site writes for the member (a plan's day set, "ไปด้วยนะ!"): unread for the others, no buzz.
 * `card`: a ชวนไป plan or a shared ตี้/อีเวนต์/place, written by the site with its one-line summary as the text.
 * `replyTo`: an earlier message in the same room this one answers.
 */
export async function sendChatMessage(member: Member, roomId: string, input: unknown, options: { quiet?: boolean; card?: ChatCard; replyTo?: unknown; images?: unknown; sticker?: unknown } = {}) {
  await roomOf(member, roomId);
  // A sticker (lib/chat/stickers.ts): only ours, sent alone, its word as the line for the list and notices
  if (options.sticker !== undefined) {
    const word = stickerWord(options.sticker);
    if (!word) throw new MemberAuthError('ไม่พบสติกเกอร์นี้', 400);
    return sendChatMessage(member, roomId, stickerLine(word), { card: { type: 'sticker', id: options.sticker as string }, replyTo: options.replyTo });
  }
  // Photos (0075): only files uploaded to the chat folder, at most four. Any account that may write may send them
  // (owner 2026-12-01: the first-week hold on photos was dropped; a new account still writes nowhere before it is
  // confirmed, guardMemberText below)
  const images = Array.isArray(options.images) ? [...new Set(options.images.filter((x): x is string => typeof x === 'string'))] : [];
  if (images.length) {
    if (images.length > MAX_CHAT_IMAGES) throw new MemberAuthError(`ส่งรูปได้ครั้งละไม่เกิน ${MAX_CHAT_IMAGES} รูป`, 400);
    if (images.some((url) => ownUploadFolder(url) !== 'chat')) throw new MemberAuthError('รูปนี้ส่งในแชตไม่ได้ ลองเลือกรูปใหม่นะ', 400);
    // A photo already in a message cannot be attached again: file names do not say who uploaded them, so this keeps
    // one file to one message, and withdrawing or deleting an account never takes a file someone else still shows
    if ((await chatStore.imagesInUse(images)).length) throw new MemberAuthError('รูปนี้ส่งไปแล้ว ลองเลือกรูปใหม่นะ', 400);
  }
  const typed = typeof input === 'string' ? input.replace(/[ \t]+/g, ' ').trim().slice(0, MAX_CHAT_LENGTH) : '';
  const text = typed || (images.length ? PHOTO_LINE : '');
  if (!text) throw new MemberAuthError('พิมพ์ข้อความก่อนนะ');
  // A card's words are the site's, but the same account rules apply (a new account writes nowhere yet)
  await guardMemberText(member, text, 'แชต');
  let replyTo: string | undefined;
  if (typeof options.replyTo === 'string' && options.replyTo) {
    const answered = await chatStore.find(options.replyTo);
    if (!answered || answered.roomId !== roomId) throw new MemberAuthError('ข้อความที่ตอบกลับไม่อยู่ในห้องนี้แล้ว', 400);
    replyTo = answered.id;
  }
  const createdAt = new Date().toISOString();
  // A line the site writes for the member is a grey note in the chat, not a bubble they typed (BE-359)
  const message: ChatMessage = {
    id: uuidV7(createdAt),
    roomId,
    authorId: member.id,
    text,
    createdAt,
    ...(options.quiet ? { kind: 'event' as const } : {}),
    ...(options.card ? { card: options.card } : {}),
    ...(replyTo ? { replyTo } : {}),
    ...(images.length ? { images } : {}),
  };
  // Messages past the room's limit go, and their photos with them (0075: no file outlives its message)
  const dropped = await chatStore.append(message, KEEP_PER_ROOM);
  if (dropped.length) void deleteMemberUploads(dropped, []).catch(() => 0);
  // The sender has read everything up to their own message
  await chatStore.markRead(roomId, member.id, createdAt);
  // The others see it as unread, and a phone that is not in the room hears about it (after the answer)
  tellChatRoom(member, message, !options.quiet);
  return message;
}

// Someone whose last read message is this fresh is in the room right now (the chat polls every few seconds)
const READING_MS = 30 * 1000;
// Told about a room and not read it since: the phone stays quiet, unless the talk goes on this long
const REMIND_MS = 15 * 60 * 1000;

/**
 * A new message (owner 2026-11-12): everyone else in the room gets it as unread, and a phone is told once per
 * unread stretch, never while its owner is reading the room, never for a muted room or someone blocked either way.
 * One notification per room on the device (tag), so a busy chat does not pile up.
 */
function tellChatRoom(sender: Member, message: ChatMessage, push: boolean): void {
  afterResponse(async () => {
    const room = await roomPeople(message.roomId);
    const others = room?.memberIds.filter((id) => id !== sender.id) ?? [];
    if (!room || others.length === 0) return;
    await chatStore.addMembers(message.roomId, others);
    if (!push || !pushConfigured) return;
    const at = Date.parse(message.createdAt);
    const due = (await chatStore.memberStates(message.roomId, others))
      .filter((s) => !s.muted)
      .filter((s) => !(s.lastReadAt && at - Date.parse(s.lastReadAt) < READING_MS))
      .filter((s) => !(s.notifiedAt && (!s.lastReadAt || s.notifiedAt > s.lastReadAt) && at - Date.parse(s.notifiedAt) < REMIND_MS))
      .map((s) => s.memberId);
    if (due.length === 0) return;
    const people = await memberRepository.findByIds(due);
    const told = due.filter((id) => {
      const person = people.get(id);
      return person?.status === 'active' && !person.blockedIds?.includes(sender.id) && !sender.blockedIds?.includes(id);
    });
    const devices = await pushStore.listFor(told);
    if (devices.length === 0) return;
    await chatStore.markNotified(message.roomId, [...new Set(devices.map((d) => d.memberId))], message.createdAt);
    const name = tidyDisplayName(sender.displayName).trim() || sender.displayName;
    // A plan named after its people reads differently for each person told
    const titles = new Map<string, string>();
    if (room.titleFor) for (const id of new Set(devices.map((d) => d.memberId))) titles.set(id, await room.titleFor(people.get(id)!));
    await sendPush(devices, (device) => ({
      // A two-person room is the other person; a group says which group, then who wrote
      title: room.isPair ? name : (titles.get(device.memberId) ?? room.title).slice(0, 60),
      body: (room.isPair ? message.text : `${name}: ${message.text}`).slice(0, 140),
      url: chatHref(message.roomId),
      tag: `chat:${message.roomId}`,
    }));
  });
}

export async function deleteChatMessage(member: Member, messageId: string): Promise<void> {
  const found = await chatStore.find(messageId);
  if (!found || found.authorId !== member.id) throw new MemberAuthError('ลบได้เฉพาะข้อความของตัวเอง', 403);
  // The plan's record of what changed (the day, who joined) stays
  if (found.kind === 'event') throw new MemberAuthError('ข้อความนี้ลบไม่ได้', 403);
  // Once someone has read it, it stays (owner 2026-11-12): it cannot be unseen, and a report needs it
  const reads = await chatStore.readTimes(found.roomId, member.id);
  if (reads.some((r) => r.at >= found.createdAt)) throw new MemberAuthError('เพื่อนอ่านข้อความนี้แล้ว ลบไม่ได้', 409);
  await chatStore.remove(messageId);
  if (found.images?.length) await deleteMemberUploads(found.images, []).catch(() => 0);
}

/** A message someone in the same room reports; only people who can read the room can report from it */
export async function chatMessageForReport(member: Member, messageId: string): Promise<{ message: ChatMessage; roomTitle: string }> {
  const message = await chatStore.find(messageId);
  if (!message) throw new MemberAuthError('ไม่พบข้อความนี้ อาจถูกลบไปแล้ว', 404);
  // The site wrote it, not the member: nothing to report
  if (message.kind === 'event') throw new MemberAuthError('ข้อความนี้รายงานไม่ได้', 400);
  const room = await roomOf(member, message.roomId);
  return { message, roomTitle: room.title };
}

/**
 * The whole room for staff who are handling a report from it: a reported line often only makes sense
 * with what was said around it. Names are shown even for suspended accounts, since staff need them.
 */
export async function chatRoomForStaff(roomId: string) {
  const all = await chatStore.listRoom(roomId, { limit: KEEP_PER_ROOM });
  const authors = await memberRepository.findByIds(all.map((m) => m.authorId));
  const names = new Map<string, string>();
  for (const id of new Set(all.map((m) => m.authorId))) {
    const author = authors.get(id);
    names.set(id, author ? tidyDisplayName(author.displayName).trim() || author.displayName : 'บัญชีที่ลบแล้ว');
  }
  return all.map((m) => ({ id: m.id, authorId: m.authorId, authorName: names.get(m.authorId) ?? '', text: m.text, createdAt: m.createdAt, ...(m.images?.length ? { images: m.images } : {}) }));
}

/** Staff take a message down after a report; returns false when it is already gone */
export async function removeChatMessageAsStaff(messageId: string): Promise<boolean> {
  const found = await chatStore.find(messageId);
  const removed = await chatStore.remove(messageId);
  // A photo taken down goes from storage too, not only from the room
  if (removed && found?.images?.length) await deleteMemberUploads(found.images, []).catch(() => 0);
  return removed;
}

/** Account deletion: the member's messages, and the photos they sent (owner 2026-12-01) */
export async function removeChatMessagesBy(memberId: string): Promise<void> {
  const photos = await chatStore.imagesByAuthor(memberId).catch(() => [] as string[]);
  await chatStore.removeByAuthor(memberId);
  // Their two-person rooms and rooms left empty go too, with the other person's photos in them
  const roomPhotos = await chatStore.removeRoomsOf(memberId).catch((error) => {
    console.error('chat: removing rooms of a deleted account failed', error);
    return [] as string[];
  });
  const files = [...new Set([...photos, ...roomPhotos])];
  if (files.length) await deleteMemberUploads(files, []).catch(() => 0);
}
