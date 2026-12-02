import { USE_POSTGRES, sql } from '../db/postgres/client';
import { toDate } from '../db/postgres/rows.mjs';
import { createJsonStore } from './jsonStore';

export interface ChatMessage {
  id: string;
  roomId: string;
  authorId: string;
  text: string;
  createdAt: string;
  /** 'event': a line the site wrote for the author (a plan's day, "ไปด้วยนะ!"), shown as a grey note (0049) */
  kind?: 'event';
  /** A card in the message (0074): a ชวนไป plan, or a ตี้, อีเวนต์ or place someone shared; `text` is its one-line summary */
  card?: ChatCard;
  /** The earlier message in the same room this one answers (0074) */
  replyTo?: string;
  /** Up to four photos from the chat folder (0075); a message of photos only has the text "ส่งรูป" */
  images?: string[];
}

/** What a card points at; its title and picture are read fresh when the room is read (lib/social/chat.ts) */
export type ChatCard = { type: 'plan'; planId: string } | { type: 'spot' | 'fair' | 'community'; id: string } | { type: 'sticker'; id: string };

interface RoomQuery {
  /** Only messages newer than this time */
  after?: string;
  /** Leaves out these authors (people the reader blocked) */
  withoutAuthors?: string[];
  /** The newest this many, oldest first */
  limit: number;
}

interface ChatStore {
  listRoom(roomId: string, query: RoomQuery): Promise<ChatMessage[]>;
  /** Adds the message and keeps only the newest `keep` in its room; answers the photos of the messages dropped */
  append(message: ChatMessage, keep: number): Promise<string[]>;
  find(messageId: string): Promise<ChatMessage | null>;
  remove(messageId: string): Promise<boolean>;
  removeByAuthor(authorId: string): Promise<void>;
  /** Every photo the member sent in any chat, for deleting the files with the account */
  imagesByAuthor(authorId: string): Promise<string[]>;
  /**
   * With an account (UX walk 2026-12-02): the member's two-person rooms go whole (the other person can no longer talk
   * there, and the room's name holds the member's id), and any room left with no messages goes too. Returns the photos
   * of the messages removed, so their files can go.
   */
  removeRoomsOf(memberId: string): Promise<string[]>;
  /** Which of these photos a message already shows: each chat file belongs to one message, so deleting it is safe */
  imagesInUse(urls: string[]): Promise<string[]>;
  /** The member has read the room up to this time (never moves back) */
  markRead(roomId: string, memberId: string, at: string): Promise<void>;
  /** How far the others have read: one time per member */
  readTimes(roomId: string, exceptMemberId: string): Promise<{ memberId: string; at: string }[]>;
  /** Puts these people on the room's list, so its unread count reaches them before they ever open it */
  addMembers(roomId: string, memberIds: string[]): Promise<void>;
  /** The rooms the member is on with talk since `since`, newest first: unread from others and the last line */
  roomsOf(memberId: string, query: { withoutAuthors?: string[]; since: string; limit: number }): Promise<MemberRoom[]>;
  /** Where these people stand in a room (people not on its list are left out) */
  memberStates(roomId: string, memberIds: string[]): Promise<RoomMemberState[]>;
  /** Their phones were told about the room at this time */
  markNotified(roomId: string, memberIds: string[], at: string): Promise<void>;
  /** false when the room has no message yet, so there is nothing to mute */
  setMuted(roomId: string, memberId: string, muted: boolean): Promise<boolean>;
  /**
   * The member deleted the chat from their own list (0078): what was written up to this time is gone for them only, and
   * the room leaves their list until a newer message. false when they are not on the room's list.
   */
  clearFor(roomId: string, memberId: string, upTo: string): Promise<boolean>;
}

export interface MemberRoom {
  roomId: string;
  unread: number;
  muted: boolean;
  lastAt: string;
  lastText: string;
  lastAuthorId: string;
}

export interface RoomMemberState {
  memberId: string;
  /** Read up to this message time; none when they never opened the room */
  lastReadAt?: string;
  notifiedAt?: string;
  muted: boolean;
  /** They deleted the chat up to this message time (0078) */
  clearedAt?: string;
}

const jsonStore = createJsonStore<ChatMessage>('chat_messages');
// `at` is '' for someone put on a room's list who never opened it
const jsonReads = createJsonStore<{ roomId: string; memberId: string; at: string; muted?: boolean; notifiedAt?: string; clearedAt?: string }>('chat_reads');

const jsonChatStore: ChatStore = {
  async listRoom(roomId, { after, withoutAuthors = [], limit }) {
    return jsonStore.read().filter((m) => m.roomId === roomId && !withoutAuthors.includes(m.authorId) && (!after || m.createdAt > after)).slice(-limit);
  },
  async append(message, keep) {
    let dropped: string[] = [];
    await jsonStore.update((items) => {
      const next = [...items, message];
      const inRoom = next.filter((m) => m.roomId === message.roomId);
      if (inRoom.length <= keep) return next;
      const old = inRoom.slice(0, inRoom.length - keep);
      dropped = old.flatMap((m) => m.images ?? []);
      const drop = new Set(old.map((m) => m.id));
      return next.filter((m) => !drop.has(m.id));
    });
    return dropped;
  },
  async find(messageId) {
    return jsonStore.read().find((m) => m.id === messageId) ?? null;
  },
  async remove(messageId) {
    if (!jsonStore.read().some((m) => m.id === messageId)) return false;
    await jsonStore.update((items) => items.filter((m) => m.id !== messageId));
    return true;
  },
  async removeByAuthor(authorId) {
    await jsonStore.update((items) => items.filter((m) => m.authorId !== authorId));
  },
  async imagesByAuthor(authorId) {
    return jsonStore.read().filter((m) => m.authorId === authorId).flatMap((m) => m.images ?? []);
  },
  async removeRoomsOf(memberId) {
    const isTheirs = (roomId: string) => roomId.startsWith('pair~') && roomId.slice(5).split('~').includes(memberId);
    const photos = jsonStore.read().filter((m) => isTheirs(m.roomId)).flatMap((m) => m.images ?? []);
    await jsonStore.update((items) => items.filter((m) => !isTheirs(m.roomId)));
    await jsonReads.update((items) => items.filter((r) => !isTheirs(r.roomId)));
    return photos;
  },
  async imagesInUse(urls) {
    const used = new Set(jsonStore.read().flatMap((m) => m.images ?? []));
    return urls.filter((url) => used.has(url));
  },
  async markRead(roomId, memberId, at) {
    const had = jsonReads.read().find((r) => r.roomId === roomId && r.memberId === memberId);
    if (had && had.at >= at) return;
    await jsonReads.update((items) => [...items.filter((r) => !(r.roomId === roomId && r.memberId === memberId)), { ...had, roomId, memberId, at }]);
  },
  async readTimes(roomId, exceptMemberId) {
    return jsonReads.read().filter((r) => r.roomId === roomId && r.memberId !== exceptMemberId && r.at).map(({ memberId, at }) => ({ memberId, at }));
  },
  async addMembers(roomId, memberIds) {
    const known = new Set(jsonReads.read().filter((r) => r.roomId === roomId).map((r) => r.memberId));
    const fresh = memberIds.filter((id) => !known.has(id));
    if (fresh.length) await jsonReads.update((items) => [...items, ...fresh.map((memberId) => ({ roomId, memberId, at: '' }))]);
  },
  async roomsOf(memberId, { withoutAuthors = [], since, limit }) {
    const messages = jsonStore.read().filter((m) => !withoutAuthors.includes(m.authorId));
    const rooms: MemberRoom[] = [];
    for (const r of jsonReads.read().filter((x) => x.memberId === memberId)) {
      const inRoom = messages.filter((m) => m.roomId === r.roomId && (!r.clearedAt || m.createdAt > r.clearedAt));
      const last = inRoom[inRoom.length - 1];
      if (!last || last.createdAt <= since) continue;
      const unread = inRoom.filter((m) => m.createdAt > r.at && m.authorId !== memberId).length;
      rooms.push({ roomId: r.roomId, unread, muted: Boolean(r.muted), lastAt: last.createdAt, lastText: last.text, lastAuthorId: last.authorId });
    }
    return rooms.sort((a, b) => b.lastAt.localeCompare(a.lastAt)).slice(0, limit);
  },
  async memberStates(roomId, memberIds) {
    return jsonReads
      .read()
      .filter((r) => r.roomId === roomId && memberIds.includes(r.memberId))
      .map((r) => ({ memberId: r.memberId, lastReadAt: r.at || undefined, notifiedAt: r.notifiedAt, muted: Boolean(r.muted), clearedAt: r.clearedAt }));
  },
  async markNotified(roomId, memberIds, at) {
    if (!memberIds.length) return;
    await jsonReads.update((items) => items.map((r) => (r.roomId === roomId && memberIds.includes(r.memberId) ? { ...r, notifiedAt: at } : r)));
  },
  async setMuted(roomId, memberId, muted) {
    if (!jsonStore.read().some((m) => m.roomId === roomId)) return false;
    await jsonReads.update((items) => {
      const had = items.find((r) => r.roomId === roomId && r.memberId === memberId);
      return had ? items.map((r) => (r === had ? { ...r, muted } : r)) : [...items, { roomId, memberId, at: '', muted }];
    });
    return true;
  },
  async clearFor(roomId, memberId, upTo) {
    const newest = jsonStore.read().filter((m) => m.roomId === roomId).at(-1)?.createdAt;
    if (!newest || !jsonReads.read().some((r) => r.roomId === roomId && r.memberId === memberId)) return false;
    const at = upTo < newest ? upTo : newest;
    await jsonReads.update((items) => items.map((r) => (r.roomId === roomId && r.memberId === memberId && (!r.clearedAt || r.clearedAt < at) ? { ...r, clearedAt: at } : r)));
    return true;
  },
};

// Older links can carry the JSON store's msg_… ids, which are not valid here
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const rowToMessage = (r: Record<string, unknown>): ChatMessage => ({
  id: r.id as string,
  roomId: r.room_legacy as string,
  authorId: (r.author_legacy as string | null) ?? '',
  text: r.body as string,
  createdAt: (r.created_at as Date).toISOString(),
  ...(r.kind === 'event' ? { kind: 'event' as const } : {}),
  ...(r.card ? { card: r.card as ChatCard } : {}),
  ...(r.reply_to ? { replyTo: r.reply_to as string } : {}),
  ...(Array.isArray(r.images) && r.images.length ? { images: r.images as string[] } : {}),
});

/** Rooms and messages in Postgres (docs/DATABASE_DESIGN.md §4.9). Rooms are found by today's room id (legacy_id) and made on the first message. */
const pgChatStore: ChatStore = {
  async listRoom(roomId, { after, withoutAuthors = [], limit }) {
    const db = sql();
    const since = toDate(after);
    const rows = await db`
      select m.id, m.body, m.created_at, m.kind, m.card, m.reply_to, m.images, r.legacy_id as room_legacy, a.legacy_id as author_legacy
      from app.chat_messages m
      join app.chat_rooms r on r.id = m.room_id
      left join app.members a on a.id = m.author_id
      where r.legacy_id = ${roomId}
        ${since ? db`and m.created_at > ${since}` : db``}
        ${withoutAuthors.length ? db`and (a.legacy_id is null or a.legacy_id not in ${db(withoutAuthors)})` : db``}
      order by m.id desc limit ${limit}`;
    return rows.map(rowToMessage).reverse();
  },
  async append(message, keep) {
    return sql().begin(async (tx) => {
      const createdAt = toDate(message.createdAt) as Date;
      // A 'ไปกัน' plan room (plan~) is tied to no event or fair group, like a pair room
      const kind = message.roomId.startsWith('pair~') || message.roomId.startsWith('plan~') ? 'direct' : message.roomId.startsWith('grp_') ? 'fair_group' : 'event';
      const [event] = kind === 'event' ? await tx`select id from app.events where slug = ${message.roomId}` : [];
      const [room] = await tx`
        insert into app.chat_rooms (legacy_id, kind, event_id, last_message_at)
        values (${message.roomId}, ${kind}, ${event?.id ?? null}, ${createdAt})
        on conflict (legacy_id) do update set last_message_at = excluded.last_message_at
        returning id`;
      await tx`
        insert into app.chat_messages (id, room_id, author_id, body, created_at, kind, card, reply_to, images)
        values (${message.id}, ${room.id}, (select id from app.members where legacy_id = ${message.authorId}), ${message.text}, ${createdAt}, ${message.kind ?? 'text'}, ${message.card ? tx.json(message.card) : null}, ${message.replyTo && UUID.test(message.replyTo) ? message.replyTo : null}, ${message.images?.length ? message.images : null})`;
      const dropped = await tx`
        delete from app.chat_messages where room_id = ${room.id}
          and id < (select id from app.chat_messages where room_id = ${room.id} order by id desc offset ${keep - 1} limit 1)
        returning images`;
      return dropped.flatMap((r) => (r.images as string[] | null) ?? []);
    });
  },
  async find(messageId) {
    if (!UUID.test(messageId)) return null;
    const [row] = await sql()`
      select m.id, m.body, m.created_at, m.kind, m.card, m.reply_to, m.images, r.legacy_id as room_legacy, a.legacy_id as author_legacy
      from app.chat_messages m
      join app.chat_rooms r on r.id = m.room_id
      left join app.members a on a.id = m.author_id
      where m.id = ${messageId}`;
    return row ? rowToMessage(row) : null;
  },
  async remove(messageId) {
    if (!UUID.test(messageId)) return false;
    return (await sql()`delete from app.chat_messages where id = ${messageId}`).count > 0;
  },
  async removeByAuthor(authorId) {
    await sql()`delete from app.chat_messages m using app.members a where a.id = m.author_id and a.legacy_id = ${authorId}`;
  },
  async imagesByAuthor(authorId) {
    const rows = await sql()`select unnest(m.images) as url from app.chat_messages m join app.members a on a.id = m.author_id where a.legacy_id = ${authorId} and m.images is not null`;
    return rows.map((r) => r.url as string);
  },
  async removeRoomsOf(memberId) {
    const db = sql();
    const pair = db`r.legacy_id like 'pair~%' and ${memberId} in (split_part(r.legacy_id, '~', 2), split_part(r.legacy_id, '~', 3))`;
    const photos = await db`select unnest(m.images) as url from app.chat_messages m join app.chat_rooms r on r.id = m.room_id where ${pair} and m.images is not null`;
    // Messages and the room's people go with the room (on delete cascade, 0008)
    await db`delete from app.chat_rooms r where ${pair}`;
    await db`delete from app.chat_rooms r where r.event_id is null and not exists (select 1 from app.chat_messages m where m.room_id = r.id)`;
    return photos.map((r) => r.url as string);
  },
  async imagesInUse(urls) {
    if (!urls.length) return [];
    const db = sql();
    const rows = await db`select distinct u.url from app.chat_messages m, unnest(m.images) as u(url) where m.images && ${db.array(urls)}::text[] and u.url = any(${db.array(urls)}::text[])`;
    return rows.map((r) => r.url as string);
  },
  // chat_room_members.last_read_at (0008); a room exists once it has its first message
  async markRead(roomId, memberId, at) {
    const time = toDate(at) as Date;
    await sql()`
      insert into app.chat_room_members (room_id, member_id, last_read_at)
      select r.id, a.id, ${time} from app.chat_rooms r, app.members a where r.legacy_id = ${roomId} and a.legacy_id = ${memberId}
      on conflict (room_id, member_id) do update set last_read_at = excluded.last_read_at
        where app.chat_room_members.last_read_at is null or app.chat_room_members.last_read_at < excluded.last_read_at`;
  },
  async readTimes(roomId, exceptMemberId) {
    const rows = await sql()`
      select a.legacy_id, m.last_read_at from app.chat_room_members m
      join app.chat_rooms r on r.id = m.room_id join app.members a on a.id = m.member_id
      where r.legacy_id = ${roomId} and m.last_read_at is not null and a.legacy_id <> ${exceptMemberId}`;
    return rows.map((r) => ({ memberId: r.legacy_id as string, at: (r.last_read_at as Date).toISOString() }));
  },
  async addMembers(roomId, memberIds) {
    if (!memberIds.length) return;
    const db = sql();
    await db`
      insert into app.chat_room_members (room_id, member_id)
      select r.id, a.id from app.chat_rooms r, app.members a where r.legacy_id = ${roomId} and a.legacy_id in ${db(memberIds)}
      on conflict (room_id, member_id) do nothing`;
  },
  async roomsOf(memberId, { withoutAuthors = [], since, limit }) {
    const db = sql();
    // A fragment per use: the same one is not placed in a query twice
    const notBlocked = () => (withoutAuthors.length ? db`and (m.author_id is null or m.author_id not in (select id from app.members where legacy_id in ${db(withoutAuthors)}))` : db``);
    const rows = await db`
      select r.legacy_id, k.muted, lm.body, lm.created_at, lm.author,
        (select count(*)::int from app.chat_messages m
          where m.room_id = r.id and m.created_at > coalesce(greatest(k.last_read_at, k.cleared_at), '-infinity'::timestamptz) and m.author_id is distinct from k.member_id ${notBlocked()}) as unread
      from app.chat_room_members k
      join app.chat_rooms r on r.id = k.room_id
      join lateral (
        select m.body, m.created_at, a.legacy_id as author from app.chat_messages m left join app.members a on a.id = m.author_id
        where m.room_id = r.id and m.created_at > coalesce(k.cleared_at, '-infinity'::timestamptz) ${notBlocked()} order by m.id desc limit 1
      ) lm on true
      where k.member_id = (select id from app.members where legacy_id = ${memberId}) and r.last_message_at > ${toDate(since) as Date}
      order by r.last_message_at desc limit ${limit}`;
    return rows.map((r) => ({
      roomId: r.legacy_id as string,
      unread: r.unread as number,
      muted: Boolean(r.muted),
      lastAt: (r.created_at as Date).toISOString(),
      lastText: r.body as string,
      lastAuthorId: (r.author as string | null) ?? '',
    }));
  },
  async memberStates(roomId, memberIds) {
    if (!memberIds.length) return [];
    const db = sql();
    const rows = await db`
      select a.legacy_id, k.last_read_at, k.notified_at, k.muted, k.cleared_at from app.chat_room_members k
      join app.chat_rooms r on r.id = k.room_id join app.members a on a.id = k.member_id
      where r.legacy_id = ${roomId} and a.legacy_id in ${db(memberIds)}`;
    return rows.map((r) => ({
      memberId: r.legacy_id as string,
      lastReadAt: r.last_read_at ? (r.last_read_at as Date).toISOString() : undefined,
      notifiedAt: r.notified_at ? (r.notified_at as Date).toISOString() : undefined,
      muted: Boolean(r.muted),
      clearedAt: r.cleared_at ? (r.cleared_at as Date).toISOString() : undefined,
    }));
  },
  async markNotified(roomId, memberIds, at) {
    if (!memberIds.length) return;
    const db = sql();
    await db`
      update app.chat_room_members set notified_at = ${toDate(at) as Date}
      where room_id = (select id from app.chat_rooms where legacy_id = ${roomId})
        and member_id in (select id from app.members where legacy_id in ${db(memberIds)})`;
  },
  async setMuted(roomId, memberId, muted) {
    const result = await sql()`
      insert into app.chat_room_members (room_id, member_id, muted)
      select r.id, a.id, ${muted} from app.chat_rooms r, app.members a where r.legacy_id = ${roomId} and a.legacy_id = ${memberId}
      on conflict (room_id, member_id) do update set muted = excluded.muted`;
    return result.count > 0;
  },
  async clearFor(roomId, memberId, upTo) {
    // Never past the newest message, so a wrong time cannot hide what is still to come
    const result = await sql()`
      update app.chat_room_members k set cleared_at = greatest(k.cleared_at, least(${toDate(upTo) as Date}::timestamptz, r.last_message_at))
      from app.chat_rooms r, app.members a
      where r.id = k.room_id and a.id = k.member_id and r.legacy_id = ${roomId} and a.legacy_id = ${memberId}`;
    return result.count > 0;
  },
};

export const chatStore: ChatStore = USE_POSTGRES ? pgChatStore : jsonChatStore;
