'use client';
/* eslint-disable @next/next/no-img-element -- member avatars and room pictures load their small copies */

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BellOff, MessageCircle, Search, SquarePen, Users } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { MobileNav } from '@/components/MobileNav';
import { DialogShell } from '@/components/auth/DialogShell';
import { ChatRoomView } from '@/components/chat/ChatRoomView';
import { nameInitial } from '@/lib/displayName';
import { avatarImage, optimizedImage } from '@/lib/optimizedImage';
import { useAuth } from '@/lib/useAuth';
import { useMemberSession } from '@/lib/useMemberSession';
import { unreadLabel, useChatInbox, type InboxRoom } from '@/lib/useChatInbox';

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

/** "แชตใหม่": friends who follow each other, suggested first with why, then ก–ฮ; a tap opens (or reopens) their room */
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
    <DialogShell onClose={onClose} title="แชตใหม่" subtitle="แชตได้กับเพื่อนที่ติดตามกันทั้งสองฝ่าย" size="sm" focusField={false}>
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

/** LINE's chat list: friends and groups together, newest talk first, with a filter and a search */
export function ChatList({ rooms, activeId, loaded, onOpen, onNew }: { rooms: InboxRoom[]; activeId?: string; loaded: boolean; onOpen: (roomId: string) => void; onNew: () => void }) {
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
      <div className="flex-1 min-h-0 overflow-y-auto">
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
            {shown.map((r) => {
              const isNew = r.unread > 0;
              const isActive = r.roomId === activeId;
              return (
                <li key={r.roomId}>
                  <button type="button" onClick={() => onOpen(r.roomId)} aria-current={isActive ? 'true' : undefined} className={`w-full flex items-center gap-3 px-4 py-2.5 text-left cursor-pointer ${isActive ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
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
                </li>
              );
            })}
          </ul>
        )}
        <p className="px-6 py-5 text-center text-xs text-slate-500">แชตได้กับเพื่อนที่ติดตามกันทั้งสองฝ่าย หรือกดอยากเจออีกให้กันหลังไปตี้</p>
      </div>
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

  if (!isAuthReady || !isLoggedIn || wide === null) {
    return <div className="min-h-dvh flex items-center justify-center text-sm text-slate-500">กำลังเปิดแชต…</div>;
  }

  const list = <ChatList rooms={inbox.rooms} activeId={roomId} loaded={inbox.loaded} onOpen={openRoom} onNew={() => setNewChat(true)} />;
  const listHeader = (
    <div className="flex items-center gap-1 px-2 h-14 shrink-0">
      <Link href="/" aria-label="กลับหน้าหลัก" className="lg:hidden w-11 h-11 rounded-full hover:bg-slate-100 text-slate-800 flex items-center justify-center">
        <ArrowLeft className="w-5 h-5" aria-hidden="true" />
      </Link>
      <h1 className="flex-1 pl-2 lg:pl-3 text-xl font-bold text-slate-900">แชต</h1>
      <button type="button" onClick={() => setNewChat(true)} aria-label="แชตใหม่กับเพื่อน" title="แชตใหม่" className="w-11 h-11 rounded-full hover:bg-slate-100 text-slate-800 flex items-center justify-center cursor-pointer">
        <SquarePen className="w-5 h-5" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <div className="min-h-dvh bg-white">
      {!wide ? (
        // Phone: the list, or the room full screen
        roomId ? (
          <div className="fixed inset-0 z-40 bg-white pt-[env(safe-area-inset-top)]">
            <ChatRoomView key={roomId} roomId={roomId} variant="page" title={known?.title} draft={draft} onBack={() => (window.history.length > 1 ? router.back() : router.push('/chat'))} backLabel="กลับรายการแชต" />
          </div>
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
