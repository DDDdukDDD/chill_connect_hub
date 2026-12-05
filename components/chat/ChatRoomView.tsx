'use client';
/* eslint-disable @next/next/no-img-element -- member avatars and card pictures load their small copies through optimizedImage/avatarImage */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { ArrowLeft, Bell, BellOff, CalendarDays, ChevronLeft, ChevronRight, Copy, Flag, ImagePlus, Loader2, Minus, Plus, Reply, Send, Smile, Undo2, X } from 'lucide-react';
import { STICKER_PACKS, packTabSrc, stickerLine, stickerSrc } from '@/lib/chat/stickers';
import { DialogShell, useDialogBehavior } from '@/components/auth/DialogShell';
import { ReportSafetyModal } from '@/components/ReportSafetyModal';
import { nameInitial } from '@/lib/displayName';
import { avatarImage, optimizedImage } from '@/lib/optimizedImage';
import { markInboxRoomRead, refreshChatInbox } from '@/lib/useChatInbox';
import { memberActions, useMemberSession } from '@/lib/useMemberSession';
import type { PublicMember } from '@/lib/members/types';

/**
 * One chat room, the way LINE draws it (friend chat, owner 2026-12-01; docs/FRIEND_CHAT_PLAN.md): our messages on the
 * right in blue, others on the left in white with their face once per run, the time and "อ่านแล้ว" beside the bubble,
 * a day label between days, and a tap on a message for ตอบกลับ / คัดลอก / ยกเลิก / รายงาน. Cards (a ชวนไป plan, a ตี้,
 * อีเวนต์ or place) sit on their own, outside the bubbles. The same room fills a page on a phone (/chat/[roomId]),
 * opens as a window over a page (GroupChatModal) and docks in the corner of the desktop home (ChatDock).
 */

export interface ChatCardView {
  type: 'plan' | 'spot' | 'fair' | 'community' | 'sticker';
  planId?: string;
  id?: string;
  title: string;
  image?: string;
  href?: string;
  sub: string;
  state?: 'host' | 'going' | 'invited' | 'closed' | 'other';
  goingCount?: number;
}

interface ChatMessage {
  id: string;
  authorId: string | null;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: string;
  isMine: boolean;
  /** A line the site wrote for its author (a plan's day, "ไปด้วยนะ!"): a grey note in the middle, like LINE's */
  kind?: 'event';
  card?: ChatCardView;
  replyTo?: { id: string; authorName: string; text: string };
  /** Up to four photos (0075); `text` is '' for photos only */
  images?: string[];
}

/** Photos picked and not sent yet, with a local preview */
interface PickedPhoto {
  key: string;
  file: File;
  preview: string;
}

const MAX_PHOTOS = 4;

/** A picked photo's preview: the object URL the browser made for it (blob:same-origin), never anything else */
function previewSrc(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'blob:' && parsed.href.startsWith(`blob:${window.location.origin}/`) ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

/** LINE's photo grid: one photo on its own, two side by side, three or four in a square */
function PhotoGrid({ urls, onOpen }: { urls: string[]; onOpen: (index: number) => void }) {
  const one = urls.length === 1;
  return (
    <div className={`grid gap-1 overflow-hidden rounded-2xl ${one ? 'w-56' : 'w-60 grid-cols-2'}`}>
      {urls.map((url, i) => (
        <button key={url} type="button" onClick={() => onOpen(i)} aria-label={`ดูรูปที่ ${i + 1} จาก ${urls.length}`} className={`block bg-slate-200 cursor-zoom-in ${urls.length === 3 && i === 0 ? 'col-span-2' : ''}`}>
          <img src={optimizedImage(url, one ? 480 : 320)} alt="" className={`w-full object-cover ${one ? 'max-h-72' : urls.length === 3 && i === 0 ? 'aspect-[2/1]' : 'aspect-square'}`} />
        </button>
      ))}
    </div>
  );
}

export interface RoomInfo {
  title: string;
  members: number;
  kind?: 'plan' | 'pair' | 'group' | 'event';
  otherId?: string;
  avatar?: string;
  image?: string;
  planId?: string;
  ended?: boolean;
}

export interface ChatRoomViewProps {
  roomId: string;
  /** 'page': fills the screen (/chat); 'modal': a window over a page; 'dock': the small desktop window */
  variant: 'page' | 'modal' | 'dock';
  /** Shown before the room answers, and kept when the caller knows better (a fair group's name) */
  title?: string;
  /** The line under the title, in place of the room's own */
  subtitle?: string;
  /** Pinned above the messages (the plan card of a "ไปกัน" chat in My Hub) */
  header?: React.ReactNode;
  emptyText?: string;
  /** Typed in the box when the chat opens ("เราสะดวก …" after marking free days) */
  draft?: string;
  onBack?: () => void;
  backLabel?: string;
  onClose?: () => void;
  /** The dock's minimise button */
  onMinimize?: () => void;
  /** The heading's id, for a dialog around the room */
  titleId?: string;
}

// LINE-like pace without a socket: every 4 s while people are talking, slower when the room is quiet, never in a
// hidden tab (Supabase egress, owner review 2026-12-01)
const POLL_STEPS = [4000, 4000, 4000, 10000, 10000, 30000];

const BKK = 'Asia/Bangkok';
const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: BKK });
const clock = (iso: string) => new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: BKK });
/** "วันนี้", "เมื่อวาน", or "ส. 5 ธ.ค." (with the year when it is not this year) */
function dayLabel(iso: string): string {
  const key = dayKey(iso);
  const today = dayKey(new Date().toISOString());
  const yesterday = dayKey(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  if (key === today) return 'วันนี้';
  if (key === yesterday) return 'เมื่อวาน';
  const date = new Date(iso);
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return date.toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), timeZone: BKK });
}

/**
 * A member who can read the room but not write yet (email not confirmed, or the pledge not taken): said calmly before
 * they type, with the one step that is missing, instead of a refusal after they send.
 */
function VerifyToChat({ member }: { member: PublicMember }) {
  const needsEmail = !member.trust.identityConfirmed;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [devUrl, setDevUrl] = useState('');
  const here = typeof window === 'undefined' ? '/chat' : `${window.location.pathname}${window.location.search}`;
  const send = async () => {
    setBusy(true);
    setNote('');
    try {
      const result = await memberActions.sendEmailVerification(here);
      if (result.alreadyVerified) return window.location.reload();
      if (result.devVerifyUrl) setDevUrl(result.devVerifyUrl);
      setNote(result.sent || result.devVerifyUrl ? `ส่งลิงก์ไปที่ ${member.email ?? 'อีเมลของคุณ'} แล้ว กดลิงก์ในอีเมลแล้วกลับมาคุยต่อได้เลย` : 'ระบบส่งอีเมลยังไม่พร้อม ลองใหม่ภายหลังนะ');
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'ส่งลิงก์ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div role="status" className="shrink-0 mx-3 mt-2 mb-2 p-3 rounded-2xl bg-white border border-slate-200">
      <p className="text-sm font-semibold text-slate-800">{needsEmail ? 'ยืนยันอีเมลก่อน แล้วคุยในแชตได้เลย' : 'รับคำมั่นของคอมมูนิตี้ก่อน แล้วคุยในแชตได้เลย'}</p>
      <p className="mt-0.5 text-[13px] text-slate-600">{needsEmail ? 'อ่านข้อความของเพื่อนได้แล้ว อีกขั้นเดียวก็ตอบได้' : 'คำมั่น 4 ข้อ ให้ที่นี่ปลอดภัยสำหรับทุกคน ใช้เวลาไม่ถึงนาที'}</p>
      {note && <p className="mt-2 text-[13px] font-medium text-slate-700">{note}</p>}
      {devUrl && <a href={devUrl} className="mt-1 block text-xs font-bold text-[#2563EB] underline break-all">{devUrl}</a>}
      <div className="mt-2.5">
        {needsEmail ? (
          <button type="button" onClick={send} disabled={busy} className="h-9 px-4 rounded-full bg-slate-900 hover:bg-slate-800 text-sm font-bold text-white disabled:opacity-60 cursor-pointer whitespace-nowrap">
            {busy ? 'กำลังส่ง…' : note ? 'ส่งลิงก์อีกครั้ง' : 'ส่งลิงก์ยืนยันอีเมล'}
          </button>
        ) : (
          <Link href={`/onboarding?step=pledge&returnTo=${encodeURIComponent(here)}`} className="inline-flex h-9 px-4 items-center rounded-full bg-slate-900 hover:bg-slate-800 text-sm font-bold text-white whitespace-nowrap">
            อ่านและรับคำมั่น
          </Link>
        )}
      </div>
    </div>
  );
}

function Face({ name, avatar, size = 32 }: { name: string; avatar?: string; size?: number }) {
  const box = { width: size, height: size };
  return avatar ? (
    <img src={avatarImage(avatar)} alt="" style={box} className="rounded-full object-cover bg-slate-100 shrink-0" />
  ) : (
    <span style={box} className="rounded-full bg-slate-200 text-slate-600 text-[13px] font-bold flex items-center justify-center shrink-0" aria-hidden="true">
      {nameInitial(name)}
    </span>
  );
}

const CARD_KIND: Record<Exclude<ChatCardView['type'], 'sticker'>, { label: string; tint: string }> = {
  plan: { label: 'ชวนไป', tint: 'text-[#1D4ED8]' },
  community: { label: 'ตี้', tint: 'text-[#2D5A3C]' },
  fair: { label: 'อีเวนต์', tint: 'text-[#2B527A]' },
  spot: { label: 'ที่เที่ยว', tint: 'text-[#C2410C]' },
};

/** A card in the chat: white with a thin border, apart from the bubbles (owner review 2026-12-01) */
function CardBubble({ card, mine, onAccept, busy }: { card: ChatCardView; mine: boolean; onAccept: () => void; busy: boolean }) {
  const kind = CARD_KIND[card.type as keyof typeof CARD_KIND];
  const planHref = card.planId ? `/myhub?plan=${encodeURIComponent(card.planId)}` : undefined;
  return (
    <div className="w-60 max-w-full rounded-2xl border border-slate-200 bg-white overflow-hidden text-left">
      {card.image ? (
        <img src={optimizedImage(card.image, 480)} alt="" className="w-full aspect-[16/9] object-cover bg-slate-100" />
      ) : (
        <div className="w-full aspect-[16/9] bg-slate-100 flex items-center justify-center text-slate-400" aria-hidden="true">
          <CalendarDays className="w-7 h-7" />
        </div>
      )}
      <div className="px-3 pt-2.5 pb-3">
        <p className={`text-xs font-bold ${kind.tint}`}>{kind.label}</p>
        {card.href ? (
          <Link href={card.href} className="mt-0.5 block text-sm font-bold text-slate-900 hover:underline line-clamp-2">{card.title}</Link>
        ) : (
          <p className="mt-0.5 text-sm font-bold text-slate-900 line-clamp-2">{card.title}</p>
        )}
        {card.sub && <p className="mt-0.5 text-xs text-slate-600">{card.sub}{card.type === 'plan' && card.goingCount && card.goingCount > 1 ? ` · ไป ${card.goingCount} คน` : ''}</p>}
        {card.type === 'plan' && card.state === 'invited' && (
          <button type="button" onClick={onAccept} disabled={busy} className="mt-2.5 w-full h-10 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold shadow-sm disabled:opacity-60 cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {busy ? 'กำลังตอบ…' : 'ไปด้วย'}
          </button>
        )}
        {card.type === 'plan' && card.state === 'host' && (card.goingCount ?? 0) < 2 && (
          <p className="mt-2.5 h-9 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center">รอเพื่อนตอบ · คุยกันก่อนได้</p>
        )}
        {card.type === 'plan' && (card.state === 'going' || (card.state === 'host' && (card.goingCount ?? 0) >= 2)) && planHref && (
          <Link href={planHref} className="mt-2.5 h-9 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-center whitespace-nowrap">
            {mine || card.state === 'host' ? 'เพื่อนไปด้วยแล้ว · ดูแผน' : 'คุณไปด้วยแล้ว · ดูแผน'}
          </Link>
        )}
        {card.type === 'plan' && card.state === 'closed' && <p className="mt-2 text-xs font-medium text-slate-500">แผนนี้ยกเลิกแล้ว</p>}
      </div>
    </div>
  );
}

interface InviteChoice {
  type: 'spot' | 'fair' | 'community';
  id: string;
  title: string;
  image?: string;
  sub: string;
}

/**
 * The "+" in a two-person chat: ชวนไป to a place or event the member saved or a ตี้ they joined, sent as a card the
 * friend answers with "ไปด้วย" (POST /api/invites with this one friend, lib/social/friendPlans.ts)
 */
function InvitePicker({ friendId, friendName, onClose, onSent }: { friendId: string; friendName: string; onClose: () => void; onSent: () => void }) {
  const [choices, setChoices] = useState<InviteChoice[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    (async () => {
      const activity = await fetch('/api/auth/member/activity', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
      const joined = (Array.isArray(activity?.joined) ? activity.joined : []) as { id: string; title: string; image?: string; date?: string; eventType?: string; status?: string }[];
      const savedSpotIds = (Array.isArray(activity?.savedSpotIds) ? activity.savedSpotIds : []).slice(0, 20) as string[];
      const savedEventIds = (Array.isArray(activity?.savedEventIds) ? activity.savedEventIds : []).slice(0, 20) as string[];
      const [spots, events] = await Promise.all([
        savedSpotIds.length ? fetch(`/api/spots?ids=${savedSpotIds.map(encodeURIComponent).join(',')}`).then((r) => r.json()).catch(() => null) : null,
        savedEventIds.length ? fetch(`/api/events?ids=${savedEventIds.map(encodeURIComponent).join(',')}`).then((r) => r.json()).catch(() => null) : null,
      ]);
      const list: InviteChoice[] = [];
      for (const e of joined) if (e.status !== 'ended') list.push({ type: e.eventType === 'public_venue' ? 'fair' : 'community', id: e.id, title: e.title, image: e.image, sub: e.eventType === 'public_venue' ? `อีเวนต์ที่ไป · ${e.date ?? ''}` : `ตี้ที่เข้าร่วม · ${e.date ?? ''}` });
      for (const e of (events?.events ?? []) as { id: string; title: string; image?: string; date?: string; eventType?: string; status?: string }[]) {
        if (e.status !== 'ended' && !list.some((c) => c.id === e.id)) list.push({ type: e.eventType === 'community' ? 'community' : 'fair', id: e.id, title: e.title, image: e.image, sub: `บันทึกไว้ · ${e.date ?? ''}` });
      }
      for (const s of (spots?.spots ?? spots?.items ?? []) as { id: string; title: string; image?: string; province?: string }[]) list.push({ type: 'spot', id: s.id, title: s.title, image: s.image, sub: `ที่บันทึกไว้ · ${s.province ?? ''}` });
      if (live) setChoices(list);
    })();
    return () => {
      live = false;
    };
  }, []);

  const pick = async (choice: InviteChoice) => {
    setBusy(choice.id);
    setError('');
    const res = await fetch('/api/invites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: choice.type, id: choice.id, to: [friendId] }) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setBusy('');
    if (!res?.ok || json?.success === false) return setError(json?.message || 'ส่งคำชวนไม่สำเร็จ ลองอีกครั้งนะ');
    onSent();
  };

  return (
    <DialogShell onClose={onClose} title={`ชวน${friendName}ไป`} subtitle="เลือกจากที่บันทึกไว้หรือตี้ที่เข้าร่วม แล้วคุยกันต่อในแชตนี้" size="sm" layer="top" focusField={false}>
      {choices === null ? (
        <p className="py-6 text-center text-sm text-slate-500">กำลังโหลด…</p>
      ) : choices.length === 0 ? (
        <div className="py-4 text-center">
          <p className="text-sm text-slate-700">ยังไม่มีที่บันทึกไว้ ลองกดบันทึกที่เที่ยวหรืออีเวนต์ที่อยากไปก่อนนะ</p>
          <Link href="/this-week" className="mt-3 inline-flex text-sm font-bold text-[#2563EB] hover:underline">ดูกิจกรรมสัปดาห์นี้</Link>
        </div>
      ) : (
        <ul className="-mx-2 max-h-[55dvh] overflow-y-auto">
          {choices.map((c) => (
            <li key={`${c.type}:${c.id}`}>
              <button type="button" onClick={() => void pick(c)} disabled={Boolean(busy)} className="w-full flex items-center gap-3 px-2 py-2 rounded-2xl text-left hover:bg-slate-50 cursor-pointer disabled:opacity-60">
                {c.image ? <img src={optimizedImage(c.image, 128)} alt="" className="w-12 h-12 rounded-xl object-cover bg-slate-100 shrink-0" /> : <span className="w-12 h-12 rounded-xl bg-slate-100 shrink-0" aria-hidden="true" />}
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900 truncate">{c.title}</span>
                  <span className="block text-xs text-slate-500 truncate">{c.sub}</span>
                </span>
                {busy === c.id && <Loader2 className="w-4 h-4 animate-spin text-slate-500" aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-3 text-sm font-medium text-rose-700">{error}</p>}
    </DialogShell>
  );
}

/**
 * The sticker panel (lib/chat/stickers.ts): one tab per pack along the top, the pack's 16 stickers in a 4-column grid.
 * A tap sends the sticker straight away, as in LINE.
 */
function StickerPanel({ onPick, disabled }: { onPick: (id: string) => void; disabled: boolean }) {
  const [packId, setPackId] = useState(STICKER_PACKS[0].id);
  const pack = STICKER_PACKS.find((p) => p.id === packId) ?? STICKER_PACKS[0];
  return (
    <div className="shrink-0 bg-white border-t border-slate-200" aria-label="สติกเกอร์">
      <div role="tablist" aria-label="ชุดสติกเกอร์" className="flex gap-1.5 p-2 border-b border-slate-100 overflow-x-auto no-scrollbar">
        {STICKER_PACKS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={p.id === pack.id}
            aria-label={p.name}
            onClick={() => setPackId(p.id)}
            className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center cursor-pointer ${p.id === pack.id ? 'bg-blue-50 ring-2 ring-inset ring-[#2563EB]/40' : 'hover:bg-slate-100'}`}
          >
            <img src={packTabSrc(p.id)} alt="" className="w-8 h-8" />
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={pack.name} className="grid grid-cols-4 gap-1 p-2 h-56 overflow-y-auto">
        {pack.stickers.map((st) => {
          const id = `${pack.id}/${st.file}`;
          return (
            <button key={id} type="button" disabled={disabled} onClick={() => onPick(id)} aria-label={`ส่งสติกเกอร์ ${st.word}`} className="aspect-square rounded-xl hover:bg-slate-100 p-1 cursor-pointer disabled:opacity-50 disabled:cursor-wait">
              <img src={stickerSrc(id)} alt="" loading="lazy" className="w-full h-full object-contain" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ChatRoomView({ roomId, variant, title: givenTitle, subtitle, header, emptyText, draft, onBack, backLabel, onClose, onMinimize, titleId }: ChatRoomViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [info, setInfo] = useState<RoomInfo | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'denied'>('loading');
  const [notice, setNotice] = useState('');
  const [text, setText] = useState(draft ?? '');
  const [isSending, setIsSending] = useState(false);
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const [reads, setReads] = useState<string[]>([]);
  const [muted, setMuted] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [menuFor, setMenuFor] = useState<ChatMessage | null>(null);
  const [inviting, setInviting] = useState(false);
  const [accepting, setAccepting] = useState('');
  const [toast, setToast] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [stickersOpen, setStickersOpen] = useState(false);
  const [viewer, setViewer] = useState<{ urls: string[]; index: number; message: ChatMessage } | null>(null);
  // The photo viewer is a dialog of its own on top: Esc closes the photo, not the chat window behind it
  const viewerRef = useRef<HTMLDivElement>(null);
  useDialogBehavior(viewerRef, () => setViewer(null), { active: Boolean(viewer), focusField: false });
  const fileRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const lastSeen = useRef('');
  const quietPolls = useRef(0);
  const reloadAll = useRef<() => void>(() => undefined);
  const wake = useRef<() => void>(() => undefined);
  const { member } = useMemberSession();
  const memberId = member?.id;
  const cannotWrite = Boolean(member && (!member.trust.identityConfirmed || !member.trust.pledged));

  // Leaving the room reads the inbox again, so the list and the top bar are right at once
  useEffect(() => () => void refreshChatInbox(memberId, true), [roomId, memberId]);

  // A draft arrives ready to send: the cursor waits at its end
  useEffect(() => {
    if (!draft || state !== 'ready') return;
    const input = inputRef.current;
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
  }, [draft, state]);

  useEffect(() => {
    let active = true;
    let opened = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    lastSeen.current = '';
    quietPolls.current = 0;
    setMessages([]);
    setReads([]);
    setState('loading');
    setNotice('');
    setReplyTo(null);

    const load = async (full = false) => {
      const after = !full && lastSeen.current ? `?after=${encodeURIComponent(lastSeen.current)}` : '';
      const res = await fetch(`/api/chat/${encodeURIComponent(roomId)}${after}`, { cache: 'no-store' }).catch(() => null);
      const json = await res?.json().catch(() => null);
      if (!active) return;
      if (!res || !json?.success) {
        // A refusal on the first load closes the room; a failed refresh just keeps what is shown
        if (!opened) {
          setState('denied');
          setNotice(json?.message || 'เปิดแชตไม่ได้ ลองอีกครั้งนะ');
        }
        return;
      }
      opened = true;
      setInfo(json.room);
      setState('ready');
      if (Array.isArray(json.reads)) setReads(json.reads);
      if (typeof json.muted === 'boolean') setMuted(json.muted);
      const fresh: ChatMessage[] = json.messages ?? [];
      if (full) {
        setMessages(fresh);
        if (fresh.length) lastSeen.current = fresh[fresh.length - 1].createdAt;
        return;
      }
      if (fresh.length) {
        quietPolls.current = 0;
        markInboxRoomRead(roomId);
        lastSeen.current = fresh[fresh.length - 1].createdAt;
        // In time order: a friend's message written while one's own was sending arrives after it but sits before it
        setMessages((prev) => [...prev, ...fresh.filter((m) => !prev.some((p) => p.id === m.id))].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)));
      } else {
        quietPolls.current += 1;
      }
    };
    const schedule = () => {
      clearTimeout(timer);
      const step = POLL_STEPS[Math.min(quietPolls.current, POLL_STEPS.length - 1)];
      timer = setTimeout(async () => {
        if (document.visibilityState === 'visible') await load();
        if (active) schedule();
      }, step);
    };
    reloadAll.current = () => void load(true);
    wake.current = () => {
      quietPolls.current = 0;
      schedule();
    };
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      quietPolls.current = 0;
      void load().then(() => active && schedule());
    };
    void load().then(() => active && schedule());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [roomId]);

  useEffect(() => {
    // Keep the newest message in view
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  const flash = useCallback((words: string) => {
    setToast(words);
    window.setTimeout(() => setToast(''), 1800);
  }, []);

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch(`/api/chat/${encodeURIComponent(roomId)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    return { ok: Boolean(res?.ok && json?.success), message: (json?.message as string) || 'ทำรายการไม่สำเร็จ ลองอีกครั้งนะ', json };
  };

  // Previews are local links; they are let go when a photo leaves the strip, is sent, or the room closes
  const photosRef = useRef<PickedPhoto[]>([]);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.preview)), []);
  const dropPhoto = (key: string) =>
    setPhotos((prev) => {
      prev.filter((p) => p.key === key).forEach((p) => URL.revokeObjectURL(p.preview));
      return prev.filter((p) => p.key !== key);
    });

  const pickPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    setNotice('');
    const usable = files.filter((f) => PHOTO_TYPES.includes(f.type) && f.size <= 15 * 1024 * 1024);
    if (usable.length < files.length) setNotice('บางรูปส่งไม่ได้ ใช้ได้เฉพาะ .jpg .png .webp .avif ไม่เกิน 15MB');
    setPhotos((prev) => {
      const room = MAX_PHOTOS - prev.length;
      if (usable.length > room) setNotice(`ส่งรูปได้ครั้งละไม่เกิน ${MAX_PHOTOS} รูป`);
      return [...prev, ...usable.slice(0, Math.max(0, room)).map((file) => ({ key: `${file.name}-${file.size}-${Math.random()}`, file, preview: URL.createObjectURL(file) }))];
    });
  };

  /** Each photo is made smaller on the phone first (as for moments), then stored in the chat folder */
  const uploadPhotos = async (picked: PickedPhoto[]): Promise<string[] | null> => {
    const [{ compressImage }, { photoUploadForm }] = await Promise.all([import('@/lib/media/compressor'), import('@/lib/media/uploadPhoto')]);
    const urls: string[] = [];
    for (const photo of picked) {
      const compressed = await compressImage(photo.file, { maxWidth: 1600, maxHeight: 1600, quality: 0.82 }).catch(() => photo.file);
      const res = await fetch('/api/upload', { method: 'POST', body: await photoUploadForm(compressed, 'chat') }).catch(() => null);
      const json = await res?.json().catch(() => null);
      if (!res?.ok || !json?.url) {
        setNotice(json?.message || 'อัปโหลดรูปไม่สำเร็จ ลองอีกครั้งนะ');
        return null;
      }
      urls.push(json.url);
    }
    return urls;
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if ((!value && photos.length === 0) || isSending) return;
    setIsSending(true);
    setNotice('');
    const answering = replyTo;
    const images = photos.length ? await uploadPhotos(photos) : [];
    if (images === null) return setIsSending(false);
    const result = await post({ text: value, ...(answering ? { replyTo: answering.id } : {}), ...(images.length ? { images } : {}) });
    setIsSending(false);
    if (!result.ok) return setNotice(result.message);
    setText('');
    setReplyTo(null);
    photos.forEach((p) => URL.revokeObjectURL(p.preview));
    setPhotos([]);
    const mine: ChatMessage = {
      id: result.json.message.id,
      authorId: memberId ?? 'me',
      authorName: 'คุณ',
      authorAvatar: '',
      text: value,
      createdAt: result.json.message.createdAt,
      isMine: true,
      ...(images.length ? { images } : {}),
      ...(answering ? { replyTo: { id: answering.id, authorName: answering.isMine ? 'คุณ' : answering.authorName, text: answering.text.slice(0, 120) || 'รูป' } } : {}),
    };
    // lastSeen stays where the last poll left it, so a message someone wrote while this one was sending is still fetched
    setMessages((prev) => [...prev, mine]);
    wake.current();
  };

  const sendSticker = async (id: string) => {
    if (isSending) return;
    const st = STICKER_PACKS.flatMap((p) => p.stickers.map((x) => ({ id: `${p.id}/${x.file}`, word: x.word }))).find((x) => x.id === id);
    if (!st) return;
    setIsSending(true);
    setNotice('');
    const answering = replyTo;
    const result = await post({ sticker: id, ...(answering ? { replyTo: answering.id } : {}) });
    setIsSending(false);
    if (!result.ok) return setNotice(result.message);
    setReplyTo(null);
    const mine: ChatMessage = {
      id: result.json.message.id,
      authorId: memberId ?? 'me',
      authorName: 'คุณ',
      authorAvatar: '',
      text: stickerLine(st.word),
      createdAt: result.json.message.createdAt,
      isMine: true,
      card: { type: 'sticker', id, title: st.word, image: stickerSrc(id), sub: '' },
      ...(answering ? { replyTo: { id: answering.id, authorName: answering.isMine ? 'คุณ' : answering.authorName, text: answering.text.slice(0, 120) || 'รูป' } } : {}),
    };
    setMessages((prev) => [...prev, mine]);
    wake.current();
  };

  const toggleMute = async () => {
    const next = !muted;
    setMuted(next);
    const res = await fetch(`/api/chat/${encodeURIComponent(roomId)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ muted: next }) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (!res?.ok || !json?.success) {
      setMuted(!next);
      setNotice(json?.message || 'ทำรายการไม่สำเร็จ ลองอีกครั้งนะ');
    }
  };

  const unsend = async (m: ChatMessage) => {
    setMenuFor(null);
    const result = await post({ action: 'delete', id: m.id });
    if (!result.ok) return setNotice(result.message);
    setMessages((prev) => prev.filter((x) => x.id !== m.id));
    flash('ยกเลิกข้อความแล้ว');
  };

  const accept = async (m: ChatMessage) => {
    if (!m.card?.planId) return;
    setAccepting(m.id);
    const res = await fetch('/api/invites/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planId: m.card.planId }) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setAccepting('');
    if (!res?.ok || json?.success === false) return setNotice(json?.message || 'ตอบคำชวนไม่สำเร็จ ลองอีกครั้งนะ');
    // The card reads fresh for everyone ("ไปด้วยแล้ว"), and the site's "ไปด้วยนะ!" line arrives with it
    reloadAll.current();
    wake.current();
  };

  const title = givenTitle || info?.title || 'แชต';
  const isPair = info?.kind === 'pair';
  const line =
    subtitle ??
    (info
      ? isPair
        ? 'เพื่อน'
        : info.kind === 'plan'
          ? `แผนไปกัน · ${info.members} คน`
          : info.kind === 'group'
            ? `กลุ่มในอีเวนต์ · ${info.members} คน`
            : `แชตของคนที่เข้าร่วม · ${info.members} คน`
      : '');
  const readCount = (m: ChatMessage) => reads.filter((at) => at >= m.createdAt).length;
  const shell = `relative flex flex-col bg-[#EEF2F6] ${variant === 'modal' ? 'flex-1 min-h-0' : 'h-full'}`;

  return (
    <div className={shell}>
      <header className="shrink-0 flex items-center gap-2 px-2 sm:px-3 h-14 bg-white border-b border-slate-200">
        {onBack && (
          <button type="button" onClick={onBack} aria-label={backLabel ?? 'กลับ'} className="w-11 h-11 -ml-1 rounded-full hover:bg-slate-100 text-slate-800 flex items-center justify-center cursor-pointer">
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
        {isPair && info?.otherId ? (
          <Link href={`/profile?id=${encodeURIComponent(info.otherId)}`} className="shrink-0 rounded-full" aria-label={`ดูโปรไฟล์ ${title}`}>
            <Face name={title} avatar={info.avatar} size={36} />
          </Link>
        ) : info?.image ? (
          <img src={optimizedImage(info.image, 96)} alt="" className="w-9 h-9 rounded-xl object-cover bg-slate-100 shrink-0" />
        ) : null}
        <div className="min-w-0 flex-1 pl-1">
          <h2 id={titleId} className="text-base font-bold text-slate-900 truncate">{title}</h2>
          {line && (
            <p className="text-xs text-slate-500 truncate">
              {line}
              {info?.kind === 'plan' && info.planId && (
                <>
                  {' · '}
                  <Link href={`/myhub?plan=${encodeURIComponent(info.planId)}`} className="font-semibold text-[#2563EB] hover:underline">ดูแผน</Link>
                </>
              )}
            </p>
          )}
        </div>
        {state === 'ready' && messages.length > 0 && (
          <button
            type="button"
            onClick={() => void toggleMute()}
            aria-pressed={muted}
            aria-label={muted ? 'เปิดแจ้งเตือนห้องนี้' : 'ปิดแจ้งเตือนห้องนี้'}
            title={muted ? 'ปิดแจ้งเตือนไว้ กดเพื่อเปิด' : 'ปิดแจ้งเตือนห้องนี้'}
            className="w-10 h-10 rounded-full hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
          >
            {muted ? <BellOff className="w-[18px] h-[18px]" aria-hidden="true" /> : <Bell className="w-[18px] h-[18px]" aria-hidden="true" />}
          </button>
        )}
        {onMinimize && (
          <button type="button" onClick={onMinimize} aria-label="ย่อหน้าต่างแชต" className="w-10 h-10 rounded-full hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer">
            <Minus className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
        {onClose && (
          <button type="button" onClick={onClose} aria-label="ปิด" className="w-10 h-10 rounded-full hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
      </header>
      {header}

      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y touch-pinch-zoom px-3 py-3" aria-live="polite">
        {state === 'loading' && <p className="text-sm font-medium text-slate-500 text-center py-8">กำลังเปิดแชต…</p>}
        {state === 'ready' && messages.length === 0 && (
          <p className="text-sm font-medium text-slate-600 text-center py-8 px-6">{emptyText ?? (isPair ? `ทักทาย${title}ได้เลย หรือกด + เพื่อชวนไปเที่ยวด้วยกัน` : 'ยังไม่มีข้อความ ทักทายกันก่อนวันงานได้เลย')}</p>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
          const firstOfRun = newDay || !prev || prev.kind === 'event' || prev.isMine !== m.isMine || prev.authorId !== m.authorId;
          const dayChip = newDay && (
            <div className="flex justify-center py-2">
              <span className="rounded-full bg-slate-500/55 px-3 py-0.5 text-[11px] font-semibold text-white">{dayLabel(m.createdAt)}</span>
            </div>
          );
          if (m.kind === 'event') {
            return (
              <React.Fragment key={m.id}>
                {dayChip}
                <p className="flex justify-center my-2">
                  <span className="max-w-[85%] rounded-2xl bg-white/80 px-3 py-1.5 text-center text-xs text-slate-700">
                    <span className="font-semibold">{m.isMine ? 'คุณ' : m.authorName}</span> · {m.text}
                    <span className="text-slate-500"> · {clock(m.createdAt)}</span>
                  </span>
                </p>
              </React.Fragment>
            );
          }
          const quote = m.replyTo && (
            <span className={`block mb-1.5 pl-2 border-l-[3px] text-xs ${m.isMine ? 'border-blue-200 text-blue-50' : 'border-slate-300 text-slate-600'}`}>
              {m.replyTo.authorName && <span className="font-semibold">{m.replyTo.authorName}: </span>}
              <span className="line-clamp-2">{m.replyTo.text}</span>
            </span>
          );
          const meta = (
            <span className={`shrink-0 pb-0.5 flex flex-col text-[10px] leading-tight text-slate-500 ${m.isMine ? 'items-end' : 'items-start'}`}>
              {m.isMine && readCount(m) > 0 && <span>{isPair ? 'อ่านแล้ว' : `อ่านแล้ว ${readCount(m)}`}</span>}
              <span>{clock(m.createdAt)}</span>
            </span>
          );
          const pics = m.images?.length ? <PhotoGrid urls={m.images} onOpen={(index) => setViewer({ urls: m.images!, index, message: m })} /> : null;
          const bubble = !m.card && Boolean(m.text) && (
            <button
              type="button"
              onClick={() => setMenuFor(m)}
              aria-haspopup="dialog"
              aria-label={`ข้อความ${m.isMine ? 'ของคุณ' : `ของ ${m.authorName}`}: ${m.text} แตะเพื่อดูตัวเลือก`}
              className={`text-left px-3 py-2 text-[15px] leading-relaxed whitespace-pre-wrap break-words rounded-[18px] cursor-pointer ${
                m.isMine ? `bg-[#2563EB] text-white ${firstOfRun ? 'rounded-tr-md' : ''}` : `bg-white text-slate-900 ${firstOfRun ? 'rounded-tl-md' : ''}`
              }`}
            >
              {quote}
              {m.text}
            </button>
          );
          // A sticker has no bubble: the picture on its own, a tap opens the message menu (reply, unsend, report)
          const card = m.card?.type === 'sticker' ? (
            <button type="button" onClick={() => setMenuFor(m)} aria-haspopup="dialog" aria-label={`สติกเกอร์ ${m.card.title}${m.isMine ? ' ของคุณ' : ` จาก ${m.authorName}`} แตะเพื่อดูตัวเลือก`} className={`cursor-pointer ${m.isMine ? 'text-right' : 'text-left'}`}>
              {quote && <span className={`block mb-1 px-3 py-2 rounded-2xl ${m.isMine ? 'bg-[#2563EB]' : 'bg-white'}`}>{quote}</span>}
              <img src={m.card.image} alt={m.card.title} className="w-[120px] h-[120px] object-contain inline-block" />
            </button>
          ) : m.card && <CardBubble card={m.card} mine={m.isMine} busy={accepting === m.id} onAccept={() => void accept(m)} />;
          return (
            <React.Fragment key={m.id}>
              {dayChip}
              {m.isMine ? (
                <div className={`flex justify-end items-end gap-1.5 ${firstOfRun ? 'mt-2.5' : 'mt-1'}`}>
                  {meta}
                  <div className="max-w-[78%] flex flex-col items-end gap-1">
                    {card}
                    {pics}
                    {bubble}
                  </div>
                </div>
              ) : (
                <div className={`flex items-start gap-2 ${firstOfRun ? 'mt-2.5' : 'mt-1'}`}>
                  <div className="w-8 shrink-0">
                    {firstOfRun &&
                      (m.authorId ? (
                        <Link href={`/profile?id=${encodeURIComponent(m.authorId)}`} aria-label={`ดูโปรไฟล์ ${m.authorName}`} className="block rounded-full">
                          <Face name={m.authorName} avatar={m.authorAvatar} />
                        </Link>
                      ) : (
                        <Face name={m.authorName} avatar={m.authorAvatar} />
                      ))}
                  </div>
                  <div className="min-w-0 max-w-[78%] flex flex-col items-start">
                    {firstOfRun && !isPair && <span className="ml-1 mb-0.5 text-[11px] font-semibold text-slate-600">{m.authorName}</span>}
                    <div className="flex items-end gap-1.5">
                      <div className="flex flex-col items-start gap-1">
                        {card}
                        {pics}
                        {bubble}
                      </div>
                      {meta}
                    </div>
                  </div>
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {notice && (
        <p role="alert" className="shrink-0 mx-3 mt-2 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold">
          {notice}
          {/ยืนยันอีเมล|รับคำมั่น/.test(notice) && <Link href="/profile/settings#trust" className="ml-2 underline whitespace-nowrap">ไปที่ตั้งค่าบัญชี</Link>}
        </p>
      )}

      {cannotWrite && state === 'ready' && member && <VerifyToChat member={member} />}

      {replyTo && !cannotWrite && (
        <div className="shrink-0 flex items-center gap-2 px-3 py-2 bg-white border-t border-slate-200">
          <Reply className="w-4 h-4 text-[#2563EB] shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#1D4ED8]">ตอบกลับ{replyTo.isMine ? 'ตัวเอง' : replyTo.authorName}</p>
            <p className="text-xs text-slate-600 truncate">{replyTo.text}</p>
          </div>
          <button type="button" onClick={() => setReplyTo(null)} aria-label="ยกเลิกการตอบกลับ" className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {photos.length > 0 && !cannotWrite && (
        <div className="shrink-0 flex items-center gap-2 px-3 pt-2 bg-white border-t border-slate-200 overflow-x-auto no-scrollbar" aria-label="รูปที่จะส่ง">
          {photos.map((p) => (
            <span key={p.key} className="relative shrink-0">
              {/* Only the browser's own blob: link of the picked file is ever shown (code scanning: no other URL reaches src) */}
              {previewSrc(p.preview) && <img src={previewSrc(p.preview)} alt="" className="w-16 h-16 rounded-xl object-cover bg-slate-100" />}
              <button type="button" onClick={() => dropPhoto(p.key)} aria-label="เอารูปนี้ออก" className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center cursor-pointer">
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </span>
          ))}
          <span className="shrink-0 text-xs text-slate-500">{photos.length}/{MAX_PHOTOS} รูป</span>
        </div>
      )}

      {stickersOpen && state !== 'denied' && !cannotWrite && <StickerPanel disabled={isSending} onPick={(id) => void sendSticker(id)} />}

      {state !== 'denied' && !cannotWrite && (
        <form onSubmit={send} className={`shrink-0 flex items-center gap-1.5 px-2 py-2 bg-white ${photos.length ? '' : 'border-t border-slate-200'} ${variant === 'dock' ? '' : 'pb-[max(0.5rem,env(safe-area-inset-bottom))]'}`}>
          {isPair && info?.otherId && (
            <button type="button" onClick={() => setInviting(true)} aria-label={`ชวน${title}ไปเที่ยว`} title="ชวนไป" className="w-10 h-10 shrink-0 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer">
              <Plus className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple onChange={pickPhotos} className="sr-only" tabIndex={-1} aria-hidden="true" />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={photos.length >= MAX_PHOTOS || isSending}
            aria-label="ส่งรูป" title="ส่งรูป" className="w-10 h-10 shrink-0 rounded-full hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
            <ImagePlus className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setStickersOpen((v) => !v)}
            aria-expanded={stickersOpen}
            aria-label={stickersOpen ? 'ปิดสติกเกอร์' : 'สติกเกอร์'} title="สติกเกอร์" className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center cursor-pointer ${stickersOpen ? 'bg-blue-50 text-[#2563EB]' : 'hover:bg-slate-100 text-slate-700'}`}>
            <Smile className="w-5 h-5" aria-hidden="true" />
          </button>
          <label htmlFor={`chat-input-${roomId}`} className="sr-only">ข้อความ</label>
          <input
            id={`chat-input-${roomId}`}
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={() => setStickersOpen(false)}
            maxLength={500}
            autoComplete="off"
            enterKeyHint="send"
            placeholder="พิมพ์ข้อความ"
            className="flex-1 min-w-0 h-10 rounded-full bg-slate-100 px-4 text-base sm:text-[15px] text-slate-900 placeholder:text-slate-500 outline-hidden focus:ring-2 focus:ring-[#2563EB]/30"
          />
          <button type="submit" disabled={(!text.trim() && photos.length === 0) || isSending} aria-label={isSending && photos.length ? 'กำลังส่งรูป' : 'ส่งข้อความ'} className="w-10 h-10 shrink-0 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center cursor-pointer disabled:cursor-not-allowed">
            {isSending ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Send className="w-[18px] h-[18px]" aria-hidden="true" />}
          </button>
        </form>
      )}

      {menuFor && (
        <DialogShell onClose={() => setMenuFor(null)} title="ข้อความ" subtitle={menuFor.text.length > 60 ? `${menuFor.text.slice(0, 60)}…` : menuFor.text} size="sm" layer="top" focusField={false}>
          <ul className="-mx-2" role="menu">
            {!cannotWrite && (
              <li>
                <button type="button" role="menuitem" onClick={() => { setReplyTo(menuFor); setMenuFor(null); inputRef.current?.focus(); }} className="w-full flex items-center gap-3 px-3 h-12 rounded-2xl hover:bg-slate-50 text-left text-[15px] font-semibold text-slate-900 cursor-pointer">
                  <Reply className="w-5 h-5 text-slate-500" aria-hidden="true" /> ตอบกลับ
                </button>
              </li>
            )}
            <li>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  void navigator.clipboard?.writeText(menuFor.text).catch(() => undefined);
                  setMenuFor(null);
                  flash('คัดลอกแล้ว');
                }}
                className="w-full flex items-center gap-3 px-3 h-12 rounded-2xl hover:bg-slate-50 text-left text-[15px] font-semibold text-slate-900 cursor-pointer"
              >
                <Copy className="w-5 h-5 text-slate-500" aria-hidden="true" /> คัดลอก
              </button>
            </li>
            {menuFor.isMine &&
              (readCount(menuFor) === 0 ? (
                <li>
                  <button type="button" role="menuitem" onClick={() => void unsend(menuFor)} className="w-full flex items-center gap-3 px-3 h-12 rounded-2xl hover:bg-slate-50 text-left text-[15px] font-semibold text-slate-900 cursor-pointer">
                    <Undo2 className="w-5 h-5 text-slate-500" aria-hidden="true" /> ยกเลิกข้อความ
                  </button>
                </li>
              ) : (
                <li className="px-3 py-2 text-[13px] text-slate-500">เพื่อนอ่านแล้ว ยกเลิกข้อความนี้ไม่ได้</li>
              ))}
            {!menuFor.isMine && (
              <li>
                <button type="button" role="menuitem" onClick={() => { setReporting(menuFor); setMenuFor(null); }} className="w-full flex items-center gap-3 px-3 h-12 rounded-2xl hover:bg-rose-50 text-left text-[15px] font-semibold text-rose-700 cursor-pointer">
                  <Flag className="w-5 h-5" aria-hidden="true" /> รายงาน
                </button>
              </li>
            )}
          </ul>
        </DialogShell>
      )}

      {/* A photo full size; the message's own actions are here, since a photo has no bubble to tap */}
      {viewer && createPortal(
        <div ref={viewerRef} data-dialog-shell tabIndex={-1} role="dialog" aria-modal="true" aria-label="รูปในแชต" className="fixed inset-0 z-[100005] bg-black/90 flex flex-col focus:outline-hidden">
          <div className="shrink-0 flex items-center justify-between px-3 h-14 text-white">
            <span className="text-sm font-semibold">{viewer.message.isMine ? 'คุณ' : viewer.message.authorName} · {viewer.index + 1}/{viewer.urls.length}</span>
            <button type="button" onClick={() => setViewer(null)} aria-label="ปิดรูป" autoFocus className="w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer">
              <X className="w-6 h-6" aria-hidden="true" />
            </button>
          </div>
          <div className="relative flex-1 min-h-0 flex items-center justify-center px-2">
            <img src={viewer.urls[viewer.index]} alt="" className="max-w-full max-h-full object-contain" />
            {viewer.urls.length > 1 && (
              <>
                <button type="button" onClick={() => setViewer({ ...viewer, index: (viewer.index - 1 + viewer.urls.length) % viewer.urls.length })} aria-label="รูปก่อนหน้า" className="absolute left-2 w-11 h-11 rounded-full bg-black/50 text-white flex items-center justify-center cursor-pointer">
                  <ChevronLeft className="w-6 h-6" aria-hidden="true" />
                </button>
                <button type="button" onClick={() => setViewer({ ...viewer, index: (viewer.index + 1) % viewer.urls.length })} aria-label="รูปถัดไป" className="absolute right-2 w-11 h-11 rounded-full bg-black/50 text-white flex items-center justify-center cursor-pointer">
                  <ChevronRight className="w-6 h-6" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
          <div className="shrink-0 flex justify-center gap-3 px-3 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {!cannotWrite && (
              <button type="button" onClick={() => { setReplyTo({ ...viewer.message, text: viewer.message.text || 'รูป' }); setViewer(null); }} className="h-10 px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <Reply className="w-4 h-4" aria-hidden="true" /> ตอบกลับ
              </button>
            )}
            {viewer.message.isMine && readCount(viewer.message) === 0 && (
              <button type="button" onClick={() => { const m = viewer.message; setViewer(null); void unsend(m); }} className="h-10 px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <Undo2 className="w-4 h-4" aria-hidden="true" /> ยกเลิกข้อความ
              </button>
            )}
            {!viewer.message.isMine && (
              <button type="button" onClick={() => { setReporting({ ...viewer.message, text: viewer.message.text || 'รูปในแชต' }); setViewer(null); }} className="h-10 px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <Flag className="w-4 h-4" aria-hidden="true" /> รายงานรูปนี้
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}

      {inviting && info?.otherId && (
        <InvitePicker
          friendId={info.otherId}
          friendName={title}
          onClose={() => setInviting(false)}
          onSent={() => {
            setInviting(false);
            reloadAll.current();
            wake.current();
          }}
        />
      )}

      {reporting && (
        <ReportSafetyModal
          isOpen
          onClose={() => setReporting(null)}
          targetType="chat_message"
          targetId={reporting.id}
          targetTitle={`ข้อความของ ${reporting.authorName}: "${reporting.text.length > 80 ? `${reporting.text.slice(0, 80)}…` : reporting.text}"`}
        />
      )}

      {toast && (
        <div role="status" className="pointer-events-none absolute left-1/2 bottom-20 -translate-x-1/2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
