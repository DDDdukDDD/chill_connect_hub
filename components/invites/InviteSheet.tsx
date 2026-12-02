'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Loader2, MessageCircle, Search, Share2 } from 'lucide-react';
import { DialogShell, dialogButton } from '@/components/auth/DialogShell';
import { MomentAvatar } from '@/components/moments/CommentThread';
import type { TagFriend } from '@/components/moments/FriendTagPicker';
import { openLineShare } from '@/components/moments/lineInvite';
import { APPS_INVITE_HINT, appsInviteCopied, useAppsInvite } from './useAppsInvite';
import { POST_PLACE_FALLBACK, goTo } from '@/lib/social/socialRules';
import { TeeStoryRow, type TeePoster } from '@/components/invites/TeeStoryRow';

/** Friends one plan can hold besides the one who asks (lib/social/socialRules.ts INVITE_MAX_FRIENDS) */
export const MAX_INVITES = 15;

export type InviteTargetType = 'spot' | 'fair' | 'community' | 'quest' | 'moment';
export interface InviteTarget {
  type: InviteTargetType;
  id: string;
  /** A place's day plan (SmartSpotPlanCard): sent along, and the server opens a new plan's chat with it (BE-385) */
  route?: { id: string; time: string }[];
}

/** Sent on window after "ชวนไป" from a post: detail { id, count } */
export const MOMENT_INVITED_EVENT = 'chillwaa:moment-invited';

/** Keeps a post's ชวนไป count in step after an invitation sent from it */
export function useMomentInvited(onCount: (id: string, count: number) => void) {
  const ref = useRef(onCount);
  useEffect(() => {
    ref.current = onCount;
  });
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; count: number }>).detail;
      if (d?.id) ref.current(d.id, d.count);
    };
    window.addEventListener(MOMENT_INVITED_EVENT, on);
    return () => window.removeEventListener(MOMENT_INVITED_EVENT, on);
  }, []);
}

type SendResult = { ok: boolean; message?: string; invited?: number; link?: string; dateLabel?: string; roomId?: string };

/** A friend in the ชวนไป list (GET /api/members/friends?rank=1): suggested ones first, each with why */
type RankedFriend = TagFriend & { reason?: string; suggested?: boolean };

/** POST /api/invites: friends picked get a notice; the link is the same invitation for LINE */
export async function sendInvites(target: InviteTarget, to: string[] = [], day?: string, time?: string): Promise<SendResult> {
  try {
    const res = await fetch('/api/invites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...target, to, ...(day ? { day, ...(time ? { time } : {}) } : {}) }) });
    const json = await res.json().catch(() => null);
    // From a post, the post's ชวนไป count changes: whichever screen shows that post picks it up (BE-384)
    if (target.type === 'moment' && typeof json?.momentInvites === 'number') {
      window.dispatchEvent(new CustomEvent(MOMENT_INVITED_EVENT, { detail: { id: target.id, count: json.momentInvites } }));
    }
    return { ok: res.ok && json?.success !== false, message: json?.message, invited: json?.invited, link: json?.share || json?.link, dateLabel: json?.dateLabel, roomId: json?.roomId };
  } catch {
    return { ok: false, message: 'เชื่อมต่อไม่ได้ ลองอีกครั้งนะ' };
  }
}

/**
 * The words LINE opens with (owner 2026-11-11): the invitation on its own line, then the short link on the next, so the
 * chat reads like a friend asking and LINE's preview card (the /i/<code> page) carries the picture.
 */
/** With a day ("ส. 15 พ.ย.") it leads: an invitation with a day gets answered more often (owner 2026-11-12) */
/** One verb per section, the same as the page and the notice (2026-11-16): ตี้ ลงทะเบียน, challenge ทำด้วยกัน, else ไปกัน */
export function inviteWords(place: string, type: InviteTargetType, dateLabel?: string): string {
  const name = place === POST_PLACE_FALLBACK ? '' : place;
  const ask = !name ? 'ไปด้วยกันไหม?' : type === 'community' ? `ไปตี้ "${name}" ด้วยกันไหม?` : type === 'quest' ? `ทำชาเลนจ์ "${name}" ด้วยกันไหม?` : `${goTo(name)}${/[A-Za-z0-9]$/.test(name) ? ' ' : ''}กันไหม?`;
  return `${dateLabel ? `${dateLabel} ` : ''}${ask} กดดูแล้วตอบได้เลย`;
}
export const inviteLineText = (place: string, link: string, type: InviteTargetType, dateLabel?: string) => `${inviteWords(place, type, dateLabel)}
${window.location.origin}${link}`;

/** Today in Bangkok ("YYYY-MM-DD"): the earliest day "วันอื่น" offers */
const bangkokToday = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

/** The coming Saturday and Sunday in Bangkok ("YYYY-MM-DD"); today counts when it is one */
function weekendDays(): { sat: string; sun: string } {
  const today = new Date(Date.now() + 7 * 3600e3);
  const at = (weekday: number) => {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() + ((weekday - d.getUTCDay() + 7) % 7));
    return d.toISOString().slice(0, 10);
  };
  return { sat: at(6), sun: at(0) };
}

/**
 * "ชวนไป" (owner 2026-11-10; every section and up to 15 friends, 2026-11-11). Friends who follow each other are listed
 * to pick, several at once; LINE reaches the ones not on Chillwaa yet. Everyone who answers "ไปกัน" lands in one group
 * plan and its chat; a ตี้ invitation leads to the ตี้'s own sign-up instead.
 */
export function InviteSheet({ target, place, onClose, onDone, exceptPlanId, poster }: { target: InviteTarget; place: string; onClose: () => void; onDone: (message: string) => void; exceptPlanId?: string; /** A ตี้'s story poster, on top of the sheet */ poster?: TeePoster }) {
  const [friends, setFriends] = useState<RankedFriend[] | null>(null);
  // "คุณมีนัดที่นี่แล้ว" (owner 2026-11-12): plans the member is already going on here lead back to their chat
  const [plans, setPlans] = useState<{ id: string; title: string; dateLabel?: string; people: number; inPlan?: string[]; going?: string[] }[]>([]);
  // Who is where already (2026-11-16): the plan invitations join, friends with a plan here of their own, and for a ตี้
  // friends signed up or already asked by the reader (GET /api/invites?type=&id=)
  const [where, setWhere] = useState<{ into?: string; elsewhere: string[]; joined: string[]; asked: string[] }>({ elsewhere: [], joined: [], asked: [] });
  useEffect(() => {
    let active = true;
    fetch(`/api/invites?type=${encodeURIComponent(target.type)}&id=${encodeURIComponent(target.id)}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (Array.isArray(json?.plans)) setPlans(json.plans);
        const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
        setWhere({ into: typeof json?.into === 'string' ? json.into : undefined, elsewhere: list(json?.elsewhere), joined: list(json?.joined), asked: list(json?.asked) });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [target.type, target.id]);
  const planned = plans.filter((p) => p.id !== exceptPlanId);
  // Friends already asked to (or going on) the plan invitations join, or asked to this ตี้: asking again does nothing
  const alreadyIn = useMemo(() => new Set([...plans.flatMap((p) => p.inPlan ?? []), ...where.asked]), [plans, where.asked]);
  const inTee = useMemo(() => new Set(where.joined), [where.joined]);
  const goingWithMe = useMemo(() => new Set(plans.flatMap((p) => p.going ?? [])), [plans]);
  const elsewhere = useMemo(() => new Set(where.elsewhere), [where.elsewhere]);
  // Invitations join the plan the reader is in here; when it already has a day, a day picked now would be ignored
  const ownHasDay = plans.some((p) => p.inPlan && p.dateLabel);
  const joinsPlan = Boolean(where.into && planned.some((p) => p.id === where.into));
  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const isTee = target.type === 'community';
  // "ไปวันไหน" (owner 2026-11-12): an invitation with a day gets answered more often. Optional; a ตี้ has its own date
  // and a challenge has none. Left unset, the plan picks its day later ("วันไหนว่าง").
  const canPickDay = !isTee && target.type !== 'quest';
  const weekend = useMemo(() => weekendDays(), []);
  const [day, setDay] = useState('');
  // "วันอื่น" (owner 2026-11-18): any day from the calendar, as the plan chat offers; the server checks the range
  const [otherDay, setOtherDay] = useState(false);
  const today = useMemo(() => bangkokToday(), []);
  // "กี่โมง" (owner 2026-11-18): a time on the day picked, optional
  const [time, setTime] = useState('');
  const pickedTime = day ? time || undefined : undefined;

  // Ranked (friend chat, owner 2026-12-01): the friends they talked with lately, went to ตี้ with or who saved this
  // place come first with why, then everyone from ก to ฮ
  useEffect(() => {
    let active = true;
    const about = ['spot', 'fair', 'community'].includes(target.type) ? `&type=${encodeURIComponent(target.type)}&id=${encodeURIComponent(target.id)}` : '';
    fetch(`/api/members/friends?rank=1${about}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => active && setFriends(json?.success && Array.isArray(json.friends) ? json.friends : []))
      .catch(() => active && setFriends([]));
    return () => {
      active = false;
    };
  }, [target.type, target.id]);

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => (friends ?? []).filter((friend) => !q || friend.name.toLowerCase().includes(q)), [friends, q]);
  // Searching shows one list; otherwise "แนะนำ" (with why) above "เพื่อนทั้งหมด"
  const suggestedShown = q ? [] : shown.filter((f) => f.suggested);
  const restShown = q ? shown : shown.filter((f) => !f.suggested);
  const pickedFriends = (friends ?? []).filter((f) => picked.includes(f.id));

  const toggle = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : list.length < MAX_INVITES ? [...list, id] : list));

  const send = async () => {
    if (picked.length === 0 || isSending) return;
    setIsSending(true);
    setError('');
    const result = await sendInvites(target, picked, day || undefined, pickedTime);
    setIsSending(false);
    if (!result.ok) return setError(result.message || 'ส่งคำชวนไม่สำเร็จ ลองอีกครั้งนะ');
    // One friend: the invitation is a card in their two-person chat, to talk over before "ไปด้วย" (owner 2026-12-01)
    const one = picked.length === 1 ? friends?.find((f) => f.id === picked[0]) : undefined;
    onDone(one && result.invited === 1 && result.roomId?.startsWith('pair~') ? `ส่งคำชวนเข้าแชตกับ${one.name}แล้ว คุยกันต่อได้เลย` : picked.length === 1 ? 'ส่งคำชวนให้เพื่อนแล้ว' : `ส่งคำชวนให้เพื่อน ${picked.length} คนแล้ว`);
  };

  const apps = useAppsInvite(target, place, (how) => (how === 'copied' ? onDone(appsInviteCopied) : onClose()), setError, day || undefined, pickedTime);

  const viaLine = async () => {
    setError('');
    const result = await sendInvites(target, [], day || undefined, pickedTime);
    if (!result.ok || !result.link) return setError(result.message || 'ทำลิงก์ชวนไม่สำเร็จ ลองอีกครั้งนะ');
    openLineShare(inviteLineText(place, result.link, target.type, result.dateLabel));
  };

  return (
    <DialogShell onClose={onClose} title="ชวนไป" subtitle={place ? (isTee ? `ชวนเพื่อนมาตี้ ${place}` : `ชวนเพื่อนไป ${place} ด้วยกัน`) : 'ชวนเพื่อนไปด้วยกัน'} size="sm">
      {poster && target.type === 'community' && <TeeStoryRow teeId={target.id} poster={poster} />}
      {planned.length > 0 && (
        <div className="mb-4 rounded-2xl bg-blue-50 px-3 py-2.5">
          <p className="text-[13px] font-semibold text-[#1D4ED8]">คุณมีนัดที่นี่แล้ว</p>
          <ul className="mt-1.5 space-y-1.5">
            {planned.map((plan) => (
              <li key={plan.id} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 text-sm text-slate-800">
                  <span className="block truncate font-semibold text-slate-900">{plan.dateLabel ? `นัดกัน ${plan.dateLabel}` : 'ยังไม่ได้นัดวัน'}</span>
                  <span className="block text-[13px] text-slate-600">ไปกัน {plan.people} คน</span>
                </span>
                {/* White, not blue: inviting stays the sheet's one primary button */}
                <Link href={`/myhub?plan=${encodeURIComponent(plan.id)}&chat=1`} onClick={onClose} className="shrink-0 h-9 px-4 inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-slate-50 text-[13px] font-bold text-[#1D4ED8] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]">
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  ไปที่แชตนัด
                </Link>
              </li>
            ))}
          </ul>
          {joinsPlan && <p className="mt-2 text-[13px] text-slate-600">เพื่อนที่คุณชวนจะเข้านัดนี้ ได้คุยในแชตเดียวกัน</p>}
        </div>
      )}
      {canPickDay && !ownHasDay && (
        <div className="mb-4" role="radiogroup" aria-label="ไปวันไหน">
          <p className="mb-2 text-[13px] font-semibold text-slate-500">ไปวันไหน</p>
          <div className="flex flex-wrap gap-2">
            {[
              { value: '', label: 'ยังไม่ระบุ' },
              { value: weekend.sat, label: 'เสาร์นี้' },
              { value: weekend.sun, label: 'อาทิตย์นี้' },
            ].map((option) => {
              const on = !otherDay && day === option.value;
              return (
                <button
                  key={option.label}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    setOtherDay(false);
                    setDay(option.value);
                  }}
                  className={`h-9 px-4 rounded-full text-[13px] font-semibold cursor-pointer transition-colors ${on ? 'bg-blue-50 text-[#1D4ED8] ring-1 ring-[#2563EB]' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
                >
                  {option.label}
                </button>
              );
            })}
            <button
              type="button"
              role="radio"
              aria-checked={otherDay}
              onClick={() => {
                setOtherDay(true);
                setDay('');
              }}
              className={`h-9 px-4 rounded-full text-[13px] font-semibold cursor-pointer transition-colors ${otherDay ? 'bg-blue-50 text-[#1D4ED8] ring-1 ring-[#2563EB]' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
            >
              วันอื่น
            </button>
          </div>
          {otherDay && (
            <div className="mt-3 flex items-center gap-3">
              <label htmlFor="invite-day" className="text-[13px] font-semibold text-slate-500 whitespace-nowrap">วันที่</label>
              <input
                id="invite-day"
                type="date"
                min={today}
                value={day}
                onChange={(e) => setDay(e.target.value)}
                className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </div>
          )}
          {/* The time comes once a day is picked; left empty, they agree on it in the chat */}
          {day && (
            <div className="mt-3 flex items-center gap-3">
              <label htmlFor="invite-time" className="text-[13px] font-semibold text-slate-500 whitespace-nowrap">กี่โมง</label>
              <input
                id="invite-time"
                type="time"
                step={900}
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
              {time ? (
                <button type="button" onClick={() => setTime('')} className="text-[13px] font-semibold text-slate-500 hover:text-slate-700 underline underline-offset-4 decoration-slate-300 cursor-pointer">
                  ไม่ระบุเวลา
                </button>
              ) : (
                <span className="text-[13px] text-slate-500">ไม่บังคับ</span>
              )}
            </div>
          )}
        </div>
      )}
      {/* Friends on Chillwaa first (owner 2026-11-12: our chat leads); LINE and other apps for everyone else, below */}
      {friends === null ? (
        <div className="py-8 flex justify-center" role="status" aria-label="กำลังโหลดรายชื่อเพื่อน">
          <span className="w-6 h-6 rounded-full border-2 border-slate-200 border-t-slate-600 animate-spin" />
        </div>
      ) : friends.length === 0 ? (
        <p className="py-3 text-sm text-slate-600">เพื่อนที่ติดตามกันทั้งสองฝ่ายจะขึ้นที่นี่ ให้ชวนได้ในแอป</p>
      ) : (
        <>
          <p className="mb-2 text-[13px] font-semibold text-slate-500">เพื่อนใน Chillwaa · เลือกได้สูงสุด {MAX_INVITES} คน</p>
          {friends.length > 6 && (
            <label className="relative block mb-3">
              <span className="sr-only">ค้นหาเพื่อน</span>
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ค้นหาเพื่อน"
                className="w-full h-11 pl-10 pr-4 rounded-full bg-slate-100 text-base sm:text-sm text-slate-900 placeholder:text-slate-500 outline-hidden focus:ring-2 focus:ring-[#2563EB]"
              />
            </label>
          )}
          {/* Who is picked so far, kept in view while searching; a tap takes one off */}
          {pickedFriends.length > 0 && (
            <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto no-scrollbar px-1" aria-label="เพื่อนที่เลือกแล้ว">
              {pickedFriends.map((f) => (
                <button key={f.id} type="button" onClick={() => toggle(f.id)} aria-label={`เอา ${f.name} ออก`} className="shrink-0 h-8 pl-1 pr-2.5 rounded-full border border-[#BFDBFE] bg-blue-50 text-[13px] font-semibold text-[#1D4ED8] inline-flex items-center gap-1.5 cursor-pointer">
                  <MomentAvatar name={f.name} src={f.avatar} className="w-6 h-6 text-[11px]" />
                  {f.name}
                  <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          )}
          <div className="max-h-[45dvh] overflow-y-auto -mx-2 mb-4">
            {[
              { key: 'suggested', label: 'แนะนำ', list: suggestedShown },
              { key: 'rest', label: q ? 'ผลการค้นหา' : suggestedShown.length ? 'เพื่อนทั้งหมด' : '', list: restShown },
            ].map((group) =>
              group.list.length === 0 ? null : (
                <section key={group.key} aria-label={group.label || 'เพื่อนที่ชวนได้'}>
                  {group.label && <p className="px-2 pt-1 pb-0.5 text-xs font-bold text-slate-500">{group.label}</p>}
                  <ul>
                    {group.list.map((friend) => {
                      const isPicked = picked.includes(friend.id);
                      const joinedTee = inTee.has(friend.id);
                      const isIn = joinedTee || alreadyIn.has(friend.id);
                      const isFull = !isPicked && picked.length >= MAX_INVITES;
                      return (
                        <li key={friend.id}>
                          <button
                            type="button"
                            onClick={() => toggle(friend.id)}
                            aria-pressed={isPicked}
                            disabled={isFull || isIn}
                            className={`w-full flex items-center gap-3 px-2 py-2 rounded-2xl text-left cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${isIn ? '' : 'hover:bg-slate-50 disabled:opacity-40'}`}
                          >
                            <MomentAvatar name={friend.name} src={friend.avatar} className="w-10 h-10 text-sm" />
                            <span className="flex-1 min-w-0">
                              <span className="block truncate text-sm font-semibold text-slate-900">{friend.name}</span>
                              {/* Still pickable: they may well want to go with this group too */}
                              {!isIn && elsewhere.has(friend.id) ? (
                                <span className="block text-xs text-slate-500">มีนัดที่นี่แล้ว</span>
                              ) : (
                                !isIn && friend.reason && !q && <span className="block text-xs text-slate-500">{friend.reason}</span>
                              )}
                            </span>
                            {isIn ? (
                              <span className="shrink-0 text-xs text-slate-500">{joinedTee ? 'อยู่ในตี้แล้ว' : goingWithMe.has(friend.id) ? 'อยู่ในนัดแล้ว' : 'ชวนแล้ว'}</span>
                            ) : (
                              <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${isPicked ? 'bg-[#2563EB] text-white' : 'border-2 border-slate-300'}`} aria-hidden="true">
                                {isPicked && <Check className="w-4 h-4" />}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ),
            )}
            {q && shown.length === 0 && <p className="px-2 py-3 text-sm text-slate-600">ไม่พบเพื่อนชื่อนี้ ถ้ายังไม่อยู่ใน Chillwaa ชวนทาง LINE ด้านล่างได้</p>}
          </div>
          <button type="button" onClick={send} disabled={picked.length === 0 || isSending} className={`${dialogButton.primary} w-full`}>
            {isSending ? 'กำลังส่ง…' : picked.length ? `ชวน ${picked.length} คน` : 'เลือกเพื่อนที่จะชวน'}
          </button>
        </>
      )}

      <div className={friends && friends.length > 0 ? 'mt-5 pt-4 border-t border-slate-100' : 'mt-1'}>
        <p className="mb-1 text-[13px] font-semibold text-slate-500">เพื่อนที่ยังไม่อยู่ใน Chillwaa</p>
        <button type="button" onClick={viaLine} className="w-full flex items-center gap-3 py-2 rounded-2xl hover:bg-slate-50 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]">
          <span className="w-10 h-10 shrink-0 rounded-full bg-[#06C755] text-white flex items-center justify-center" aria-hidden="true">
            <MessageCircle className="w-5 h-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-slate-900">ชวนทาง LINE</span>
            <span className="block text-[13px] text-slate-500">ส่งให้เพื่อนในแชต LINE</span>
          </span>
        </button>
        <button type="button" onClick={() => void apps.go()} disabled={apps.busy} className="w-full flex items-center gap-3 py-2 rounded-2xl hover:bg-slate-50 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]">
          <span className="w-10 h-10 shrink-0 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center" aria-hidden="true">
            {apps.busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Share2 className="w-5 h-5" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-slate-900">{apps.isReady ? 'คำชวนพร้อมแล้ว แตะอีกครั้งเพื่อส่ง' : 'ชวนผ่านแอปอื่น'}</span>
            <span className="block text-[13px] text-slate-500">{APPS_INVITE_HINT}</span>
          </span>
        </button>
      </div>
      {error &&<p className="mt-3 text-sm font-medium text-rose-600" role="alert">{error}</p>}
    </DialogShell>
  );
}
