'use client';
/* eslint-disable @next/next/no-img-element -- member avatars and room pictures load their small copies */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BellOff, MessageCircle, MessageCirclePlus, Search, Trash2, Users } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { MobileNav } from '@/components/MobileNav';
import { DialogShell } from '@/components/auth/DialogShell';
import { ChatRoomView } from '@/components/chat/ChatRoomView';
import { SwipeBack } from '@/components/chat/SwipeBack';
import { nameInitial } from '@/lib/displayName';
import { avatarImage, optimizedImage } from '@/lib/optimizedImage';
import { useAuth } from '@/lib/useAuth';
import { useMemberSession } from '@/lib/useMemberSession';
import { dropInboxRoom, unreadLabel, useChatInbox, type InboxRoom } from '@/lib/useChatInbox';

const BKK = 'Asia/Bangkok';
const bangkokDay = (time: Date | string) => new Date(time).toLocaleDateString('en-CA', { timeZone: BKK });
/** Today: the time; earlier: the day, like LINE's chat list */
function when(iso: string): string {
  const time = new Date(iso);
  if (bangkokDay(time) === bangkokDay(new Date())) return time.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: BKK });
  return time.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: BKK });
}

type Filter = 'all' | 'friends' | 'groups';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'friends', label: 'เพื่อน' },
  { id: 'groups', label: 'กลุ่ม' },
];

/** A room's picture in the list: a friend's face is round, a group's picture rounded square (LINE) */
function RoomFace({ room, size = 52 }: { room: InboxRoom; size?: number }) {
  const box = { width: size, height: size };
  if (room.kind === 'pair') {
    return room.avatar ? (
      <img src={avatarImage(room.avatar)} alt="" style={box} className="rounded-full object-cover bg-slate-100 shrink-0" />
    ) : (
      <span style={box} className="rounded-full bg-slate-200 text-slate-600 text-lg font-bold flex items-center justify-center shrink-0" aria-hidden="true">{nameInitial(room.title)}</span>
    );
  }
  return room.image ? (
    <img src={optimizedImage(room.image, 128)} alt="" style={box} className="rounded-2xl object-cover bg-slate-100 shrink-0" />
  ) : (
    <span style={box} className="rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center shrink-0" aria-hidden="true">
      <Users className="w-6 h-6" />
    </span>
  );
}

interface Friend {
  id: string;
  name: string;
  avatar: string;
  reason?: string;
  suggested?: boolean;
}

/** Top right of the chat list: says what it does, since a pen alone did not read as "pick a friend" (owner 2026-12-02) */
export function NewChatButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mr-2 h-10 pl-3 pr-4 rounded-full bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
      <MessageCirclePlus className="w-[18px] h-[18px]" aria-hidden="true" />
      ทักเพื่อน
    </button>
  );
}

/** "ทักเพื่อน": friends who follow each other, suggested first with why, then ก–ฮ; a tap opens (or reopens) their room */
export function NewChatSheet({ onClose, onOpen }: { onClose: () => void; onOpen: (roomId: string) => void }) {
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    fetch('/api/members/friends?rank=1', { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => live && setFriends(json?.success && Array.isArray(json.friends) ? json.friends : []))
      .catch(() => live && setFriends([]));
    return () => {
      live = false;
    };
  }, []);
  const q = query.trim().toLowerCase();
  const shown = (friends ?? []).filter((f) => !q || f.name.toLowerCase().includes(q));
  const groups = q ? [{ label: 'ผลการค้นหา', list: shown }] : [{ label: 'แนะนำ', list: shown.filter((f) => f.suggested) }, { label: 'เพื่อนทั้งหมด', list: shown.filter((f) => !f.suggested) }];

  const open = async (friend: Friend) => {
    setBusy(friend.id);
    setError('');
    const res = await fetch(`/api/chat/with/${encodeURIComponent(friend.id)}`, { cache: 'no-store' }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setBusy('');
    if (!res?.ok || !json?.roomId) return setError(json?.message || 'เปิดแชตไม่ได้ ลองอีกครั้งนะ');
    onOpen(json.roomId);
  };

  return (
    <DialogShell onClose={onClose} title="ทักเพื่อน" subtitle="แชตได้กับเพื่อนที่ติดตามกันทั้งสองฝ่าย" size="sm" focusField={false}>
      {friends === null ? (
        <p className="py-6 text-center text-sm text-slate-500">กำลังโหลด…</p>
      ) : friends.length === 0 ? (
        <p className="py-4 text-sm text-slate-700">ยังไม่มีเพื่อนที่ติดตามกันทั้งสองฝ่าย ติดตามเพื่อนจากโปรไฟล์ หรือชวนเพื่อนมาสมัครทาง LINE ก็ได้</p>
      ) : (
        <>
          {friends.length > 6 && (
            <label className="relative block mb-3">
              <span className="sr-only">ค้นหาเพื่อน</span>
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" aria-hidden="true" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาเพื่อน" className="w-full h-11 pl-10 pr-4 rounded-full bg-slate-100 text-base sm:text-sm text-slate-900 placeholder:text-slate-500 outline-hidden focus:ring-2 focus:ring-[#2563EB]" />
            </label>
          )}
          <div className="-mx-2 max-h-[55dvh] overflow-y-auto">
            {groups.map((group) =>
              group.list.length === 0 ? null : (
                <section key={group.label} aria-label={group.label}>
                  {(q || friends.some((f) => f.suggested)) && <p className="px-2 pt-1 pb-0.5 text-xs font-bold text-slate-500">{group.label}</p>}
                  <ul>
                    {group.list.map((f) => (
                      <li key={f.id}>
                        <button type="button" onClick={() => void open(f)} disabled={Boolean(busy)} className="w-full flex items-center gap-3 px-2 py-2 rounded-2xl text-left hover:bg-slate-50 cursor-pointer disabled:opacity-60">
                          {f.avatar ? <img src={avatarImage(f.avatar)} alt="" className="w-10 h-10 rounded-full object-cover bg-slate-100" /> : <span className="w-10 h-10 rounded-full bg-slate-200 text-slate-600 text-sm font-bold flex items-center justify-center" aria-hidden="true">{nameInitial(f.name)}</span>}
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold text-slate-900 truncate">{f.name}</span>
                            {f.reason && !q && <span className="block text-xs text-slate-500">{f.reason}</span>}
                          </span>
                          <MessageCircle className="w-5 h-5 text-slate-400" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ),
            )}
            {q && shown.length === 0 && <p className="px-2 py-3 text-sm text-slate-600">ไม่พบเพื่อนชื่อนี้</p>}
          </div>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-sm font-medium text-rose-700">{error}</p>}
    </DialogShell>
  );
}

/** How wide the red "ลบ" behind a row is, and how far a finger must go before the row follows it */
const DELETE_WIDTH = 80;
const ROW_LOCK = 8;

/**
 * One chat in the list. On a phone, drag it to the left for "ลบ" (held first or not, as in LINE); dragging back, or a tap
 * on the open row, hides it. With a mouse a bin shows on hover, and the keyboard reaches the same button.
 */
function ChatRow({ room: r, isActive, revealed, onReveal, onOpen, onDelete }: { room: InboxRoom; isActive: boolean; revealed: boolean; onReveal: (on: boolean) => void; onOpen: () => void; onDelete: () => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ x: number; y: number; axis?: 'x' | 'y' } | null>(null);
  const isNew = r.unread > 0;
  const rest = revealed ? -DELETE_WIDTH : 0;
  const offset = drag ?? rest;

  const onMove = (e: React.TouchEvent) => {
    const s = start.current;
    if (!s) return;
    const dx = e.touches[0].clientX - s.x;
    const dy = e.touches[0].clientY - s.y;
    // A closed row only follows a finger going left: to the right is "back to the feed" (SwipeToChat)
    if (!s.axis && Math.max(Math.abs(dx), Math.abs(dy)) > ROW_LOCK) s.axis = Math.abs(dx) > Math.abs(dy) && (dx < 0 || revealed) ? 'x' : 'y';
    if (s.axis === 'x') setDrag(Math.max(-DELETE_WIDTH - 16, Math.min(0, rest + dx)));
  };
  const onEnd = () => {
    if (start.current?.axis === 'x') onReveal(offset < -DELETE_WIDTH / 2);
    start.current = null;
    setDrag(null);
  };

  return (
    <li data-chat-row-open={revealed || undefined} className="group relative overflow-hidden">
      {offset !== 0 && (
        <button type="button" onClick={onDelete} aria-label={`ลบแชต ${r.title}`} style={{ width: DELETE_WIDTH }} className="absolute inset-y-0 right-0 bg-rose-600 text-white text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer">
          <Trash2 className="w-5 h-5" aria-hidden="true" />
          ลบ
        </button>
      )}
      <button
        type="button"
        onClick={() => (revealed ? onReveal(false) : onOpen())}
        onTouchStart={(e) => {
          start.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
        }}
        onTouchMove={onMove}
        onTouchEnd={onEnd}
        onTouchCancel={onEnd}
        aria-current={isActive ? 'true' : undefined}
        style={offset ? { transform: `translateX(${offset}px)` } : undefined}
        className={`relative w-full flex items-center gap-3 px-4 py-2.5 text-left cursor-pointer touch-pan-y select-none [-webkit-touch-callout:none] ${drag === null ? 'transition-transform duration-200 ease-out' : ''} ${isActive ? 'bg-blue-50' : 'bg-white hover:bg-slate-50'}`}
      >
        <RoomFace room={r} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className={`truncate text-[15px] ${isNew ? 'font-bold text-slate-900' : 'font-semibold text-slate-900'}`}>{r.title}</span>
            {r.kind !== 'pair' && r.members ? <span className="shrink-0 text-xs text-slate-500">({r.members})</span> : null}
            {r.muted && <BellOff className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-label="ปิดแจ้งเตือนไว้" />}
          </span>
          <span className={`mt-0.5 block truncate text-[13px] ${isNew ? 'font-medium text-slate-800' : 'text-slate-500'}`}>{r.lastText}</span>
        </span>
        <span className="shrink-0 flex flex-col items-end gap-1.5">
          <span className="text-xs text-slate-500">{when(r.lastAt)}</span>
          {isNew && (
            <span className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center ${r.muted ? 'bg-slate-200 text-slate-700' : 'bg-rose-600 text-white'}`}>
              <span className="sr-only">ยังไม่อ่าน </span>
              {unreadLabel(r.unread)}
            </span>
          )}
        </span>
      </button>
      {/* Mouse and keyboard; on a touch screen only a screen reader finds it */}
      <button
        type="button"
        onClick={onDelete}
        aria-label={`ลบแชต ${r.title}`}
        title="ลบแชต"
        className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white text-slate-600 hover:text-rose-700 shadow-sm ring-1 ring-slate-200 flex items-center justify-center cursor-pointer opacity-0 pointer-coarse:pointer-events-none group-hover:opacity-100 focus-visible:opacity-100"
      >
        <Trash2 className="w-[18px] h-[18px]" aria-hidden="true" />
      </button>
    </li>
  );
}

/** Asks first, since the old messages do not come back for this member */
function DeleteChatDialog({ room, onClose, onDeleted }: { room: InboxRoom; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const remove = async () => {
    setBusy(true);
    setError('');
    const res = await fetch(`/api/chat/${encodeURIComponent(room.roomId)}?upTo=${encodeURIComponent(room.lastAt)}`, { method: 'DELETE' }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok || !json?.success) return setError(json?.message || 'ลบแชตไม่สำเร็จ ลองอีกครั้งนะ');
    dropInboxRoom(room.roomId);
    onDeleted();
  };
  return (
    <DialogShell onClose={onClose} title="ลบแชตนี้?" subtitle={room.title} size="sm" layer="top" focusField={false}>
      <p className="text-sm text-slate-700">
        ข้อความที่ผ่านมาจะหายจากฝั่งคุณและเรียกคืนไม่ได้ {room.kind === 'pair' ? 'เพื่อนยังเห็นแชตเหมือนเดิม' : 'คนอื่นยังเห็นแชตเหมือนเดิม และคุณยังอยู่ในกลุ่ม'} ถ้ามีข้อความใหม่ แชตจะกลับมาในรายการ
      </p>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-rose-700">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-11 px-5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold cursor-pointer whitespace-nowrap">ยกเลิก</button>
        <button type="button" onClick={() => void remove()} disabled={busy} className="h-11 px-5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold cursor-pointer whitespace-nowrap disabled:opacity-60">{busy ? 'กำลังลบ…' : 'ลบแชต'}</button>
      </div>
    </DialogShell>
  );
}

/** LINE's chat list: friends and groups together, newest talk first, with a filter and a search */
export function ChatList({ rooms, activeId, loaded, onOpen, onNew, onDeleted }: { rooms: InboxRoom[]; activeId?: string; loaded: boolean; onOpen: (roomId: string) => void; onNew: () => void; onDeleted?: (roomId: string) => void }) {
  const [revealed, setRevealed] = useState('');
  const [deleting, setDeleting] = useState<InboxRoom | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = rooms.filter((r) => (filter === 'friends' ? r.kind === 'pair' : filter === 'groups' ? r.kind !== 'pair' : true)).filter((r) => !q || r.title.toLowerCase().includes(q) || r.lastText.toLowerCase().includes(q));
  return (
    <div className="flex flex-col min-h-0 h-full">
      <div className="px-4 pt-1 pb-2 space-y-2.5">
        <label className="relative block">
          <span className="sr-only">ค้นหาแชต</span>
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาเพื่อนหรือแชต" className="w-full h-10 pl-10 pr-4 rounded-xl bg-slate-100 text-base sm:text-sm text-slate-900 placeholder:text-slate-500 outline-hidden focus:ring-2 focus:ring-[#2563EB]" />
        </label>
        <div className="flex gap-2" role="group" aria-label="ตัวกรองแชต">
          {FILTERS.map((f) => {
            const on = filter === f.id;
            return (
              <button key={f.id} type="button" onClick={() => setFilter(f.id)} aria-pressed={on} className={`h-8 px-3.5 rounded-full text-[13px] font-semibold cursor-pointer whitespace-nowrap ${on ? 'bg-blue-50 text-[#1D4ED8] ring-1 ring-[#2563EB]' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                {f.label}
              </button>
            );
          })}
        </div>
      </div>
      {/* Up and down only: the browser must not take a sideways finger, which is "ลบ" on a row or back to the feed */}
      <div className="flex-1 min-h-0 overflow-y-auto touch-pan-y">
        {!loaded ? (
          <p className="py-10 text-center text-sm text-slate-500">กำลังโหลดแชต…</p>
        ) : rooms.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-semibold text-slate-800">ยังไม่มีแชต</p>
            <p className="mt-1 text-sm text-slate-600">ทักเพื่อนที่ติดตามกันอยู่ หรือกด ชวนไป ที่โพสต์ แล้วคุยกันในนี้ได้เลย</p>
            <button type="button" onClick={onNew} className="mt-4 h-10 px-5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold shadow-sm cursor-pointer whitespace-nowrap">เริ่มแชตกับเพื่อน</button>
          </div>
        ) : shown.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-slate-600">ไม่พบแชตที่ตรงกับคำค้น</p>
        ) : (
          <ul>
            {shown.map((r) => (
              <ChatRow
                key={r.roomId}
                room={r}
                isActive={r.roomId === activeId}
                revealed={revealed === r.roomId}
                onReveal={(on) => setRevealed(on ? r.roomId : '')}
                onOpen={() => onOpen(r.roomId)}
                onDelete={() => setDeleting(r)}
              />
            ))}
          </ul>
        )}
        <p className="px-6 py-5 text-center text-xs text-slate-500">แชตได้กับเพื่อนที่ติดตามกันทั้งสองฝ่าย หรือกดอยากเจออีกให้กันหลังไปตี้</p>
      </div>
      {deleting && (
        <DeleteChatDialog
          room={deleting}
          onClose={() => {
            setDeleting(null);
            setRevealed('');
          }}
          onDeleted={() => {
            setDeleting(null);
            setRevealed('');
            onDeleted?.(deleting.roomId);
          }}
        />
      )}
    </div>
  );
}

/**
 * Every chat in one place (friend chat, owner 2026-12-01): /chat is the list, /chat/[roomId] a room. On a phone the room
 * fills the screen and "back" returns to the list; on a wide screen the list stays on the left beside the room.
 */
export function ChatScreen({ roomId, draft }: { roomId?: string; draft?: string }) {
  const router = useRouter();
  const { isLoggedIn, isAuthReady } = useAuth();
  const { member } = useMemberSession();
  const inbox = useChatInbox(member?.id, true);
  const [newChat, setNewChat] = useState(false);
  // ?text= fills the box once: off the address at once, so a reload or coming back does not type it again
  useEffect(() => {
    if (!draft) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('text');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }, [draft]);
  // One layout at a time: CSS-hidden copies would each open the room and poll it twice
  const [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const update = () => setWide(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  // Signed out: the sign-in page, then back here
  useEffect(() => {
    if (isAuthReady && !isLoggedIn) router.replace(`/login?returnTo=${encodeURIComponent(roomId ? `/chat/${roomId}` : '/chat')}`);
  }, [isAuthReady, isLoggedIn, roomId, router]);

  const known = useMemo(() => inbox.rooms.find((r) => r.roomId === roomId), [inbox.rooms, roomId]);
  const openRoom = (id: string) => router.push(`/chat/${encodeURIComponent(id)}`);
  const leaveRoom = () => (window.history.length > 1 ? router.back() : router.push('/chat'));

  if (!isAuthReady || !isLoggedIn || wide === null) {
    return <div className="min-h-dvh flex items-center justify-center text-sm text-slate-500">กำลังเปิดแชต…</div>;
  }

  const list = <ChatList rooms={inbox.rooms} activeId={roomId} loaded={inbox.loaded} onOpen={openRoom} onNew={() => setNewChat(true)} onDeleted={(id) => id === roomId && router.replace('/chat')} />;
  const listHeader = (
    <div className="flex items-center gap-1 px-2 h-14 shrink-0">
      <Link href="/" aria-label="กลับหน้าหลัก" className="lg:hidden w-11 h-11 rounded-full hover:bg-slate-100 text-slate-800 flex items-center justify-center">
        <ArrowLeft className="w-5 h-5" aria-hidden="true" />
      </Link>
      <h1 className="flex-1 pl-2 lg:pl-3 text-xl font-bold text-slate-900">แชต</h1>
      <NewChatButton onClick={() => setNewChat(true)} />
    </div>
  );

  return (
    <div className="min-h-dvh bg-white">
      {!wide ? (
        // Phone: the list, or the room full screen
        roomId ? (
          <SwipeBack key={roomId} onBack={leaveRoom} className="fixed inset-0 z-40 bg-white pt-[env(safe-area-inset-top)]">
            <ChatRoomView roomId={roomId} variant="page" title={known?.title} draft={draft} onBack={leaveRoom} backLabel="กลับรายการแชต" />
          </SwipeBack>
        ) : (
          <div className="flex flex-col h-dvh pt-[env(safe-area-inset-top)] pb-[calc(4rem+env(safe-area-inset-bottom))]">
            {listHeader}
            <div className="flex-1 min-h-0">{list}</div>
            <MobileNav activeTab="" setActiveTab={() => undefined} />
          </div>
        )
      ) : (
      // Wide screen: list on the left, room on the right
      <div>
        <Navbar activeTab="" setActiveTab={() => undefined} isLoggedIn={isLoggedIn} isAuthReady={isAuthReady} onOpenLogin={() => undefined} onOpenLogout={() => undefined} />
        <div className="mx-auto max-w-6xl px-6 py-5">
          <div className="grid grid-cols-[360px_minmax(0,1fr)] h-[calc(100dvh-7.5rem)] rounded-3xl border border-slate-200 overflow-hidden bg-white">
            <aside className="border-r border-slate-200 flex flex-col min-h-0">
              {listHeader}
              <div className="flex-1 min-h-0">{list}</div>
            </aside>
            <section className="min-h-0" aria-label="ห้องแชต">
              {roomId ? (
                <ChatRoomView key={roomId} roomId={roomId} variant="page" title={known?.title} draft={draft} />
              ) : (
                <div className="h-full flex flex-col items-center justify-center bg-[#EEF2F6] text-center px-10">
                  <MessageCircle className="w-10 h-10 text-slate-400" aria-hidden="true" />
                  <p className="mt-3 text-base font-semibold text-slate-800">เลือกแชตทางซ้าย หรือเริ่มแชตกับเพื่อน</p>
                  <p className="mt-1 text-sm text-slate-600">คุยกันก่อน แล้วกด ชวนไป เพื่อนัดออกไปเที่ยวด้วยกัน</p>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
      )}

      {newChat && <NewChatSheet onClose={() => setNewChat(false)} onOpen={(id) => { setNewChat(false); openRoom(id); }} />}
    </div>
  );
}
