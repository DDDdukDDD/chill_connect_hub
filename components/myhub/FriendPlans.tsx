'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CalendarDays, Camera, Check, ChevronRight, Loader2, MapPin, MessageCircle, MoreHorizontal, UserPlus } from 'lucide-react';
import { DialogShell } from '@/components/auth/DialogShell';
import { MomentAvatar } from '@/components/moments/CommentThread';
import { openLineShare } from '@/components/moments/lineInvite';
import { InviteSheet } from '@/components/invites/InviteSheet';
import FallbackImg from '@/components/FallbackImg';
import { defaultEventImage } from '@/lib/eventImageResolver';
import { optimizedImage } from '@/lib/optimizedImage';
import type { PlanView } from '@/lib/social/friendPlans';
import { unreadLabel, useChatInbox } from '@/lib/useChatInbox';
import { PLAN_LEAVE_REASONS, POST_PLACE_FALLBACK, goTo } from '@/lib/social/socialRules';
import { useMemberSession } from '@/lib/useMemberSession';

/**
 * "ไปกัน" group plans in My Hub (owner 2026-11-10; groups 2026-11-11): every plan the member hosts, joined, or was
 * asked to. Tapping one opens the plan: who is going, set the day, ask more friends, leave or call it off. Talking
 * happens in แชต (owner 2026-12-02): "คุยในแชต" opens the plan's room at /chat/<roomId>, and back comes to the plan.
 * /myhub?plan=<id> (from the notices) opens the plan straight away; &chat=1 (older notice links) goes to its room.
 * Nothing shows while the member has no plan.
 */

// Button levels (DESIGN_SYSTEM.md §4) with a visible focus ring; one PRIMARY per sheet
/** Plans My Hub lists before "ดูทั้งหมด" */
const PLANS_SHOWN = 5;
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2';
const BUTTON = `rounded-full inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${FOCUS}`;
const PRIMARY = `${BUTTON} bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold shadow-sm`;
const SECONDARY = `${BUTTON} bg-slate-900 hover:bg-slate-800 text-white font-bold`;
const QUIET = `${BUTTON} bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold`;
const CHIP = `${BUTTON} h-9 px-3.5 gap-1.5 text-[13px] font-semibold text-slate-800`;
const LINK = `${BUTTON} h-9 px-3 text-[13px] font-medium text-slate-600 hover:text-slate-900`;
const SECTION_LABEL = 'text-xs font-semibold text-slate-500';

const todayInBangkok = () => new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

async function send(url: string, method: 'PATCH' | 'POST', body: unknown): Promise<{ ok: boolean; message?: string; plan?: PlanView; result?: string }> {
  try {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => null);
    return { ok: res.ok && json?.success !== false, message: json?.message, plan: json?.plan, result: json?.result };
  } catch {
    return { ok: false, message: 'เชื่อมต่อไม่ได้ ลองอีกครั้งนะ' };
  }
}
const patchPlan = (id: string, body: unknown) => send(`/api/plans/${encodeURIComponent(id)}`, 'PATCH', body);

const THAI_DAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const THAI_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const addDaysTo = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** The days one can mark free: from today (or the อีเวนต์'s first day) for 30 days, not past its last day */
function freeDayChoices(plan: PlanView): string[] {
  const today = todayInBangkok();
  const first = plan.dateMin && plan.dateMin > today ? plan.dateMin : today;
  const days: string[] = [];
  for (let d = first; days.length < 30 && (!plan.dateMax || d <= plan.dateMax); d = addDaysTo(d, 1)) days.push(d);
  return days;
}

/** "เราสะดวก ส. 29, อา. 30 พ.ย." : the days in order, the month once after its last day */
function freeDaysWords(days: string[]): string {
  const sorted = [...days].sort();
  const parts = sorted.map((day, i) => {
    const weekday = THAI_DAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
    const month = day.slice(5, 7);
    const lastOfMonth = i === sorted.length - 1 || sorted[i + 1].slice(5, 7) !== month;
    return `${weekday} ${Number(day.slice(8))}${lastOfMonth ? ` ${THAI_MONTHS_SHORT[Number(month) - 1]}` : ''}`;
  });
  return `เราสะดวก ${parts.join(', ')}`;
}

/**
 * "วันไหนว่าง" (owner 2026-11-12): the hard part of going together is a day everyone can make. Each person ticks the
 * days they are free; the day most can make leads, and one tap sets it. Saving opens the chat with "เราสะดวก …" typed
 * in (`onSaved`), for the member to change and send: being free is theirs to say, not the site's.
 */
function FreeDays({ plan, onChanged, onSetDay, onPickOwn, isBusy, onSaved, isMarking, setIsMarking }: { plan: PlanView; onChanged: (plan: PlanView) => void; onSetDay: (day: string) => void; onPickOwn: () => void; isBusy: boolean; onSaved?: (draft: string) => void; isMarking: boolean; setIsMarking: (on: boolean) => void }) {
  // Two weeks first, so the sheet stays short; the next two on request
  const [isAllDays, setIsAllDays] = useState(false);
  const [picked, setPicked] = useState<string[]>(plan.myFreeDays);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const best = plan.freeDays[0];
  const total = plan.people.length;

  const toggle = (day: string) => setPicked((now) => (now.includes(day) ? now.filter((d) => d !== day) : now.length >= 14 ? now : [...now, day]));
  const save = async () => {
    setIsSaving(true);
    setError('');
    const result = await patchPlan(plan.id, { freeDays: picked });
    setIsSaving(false);
    if (!result.ok || !result.plan) return setError(result.message || 'บันทึกไม่สำเร็จ ลองอีกครั้งนะ');
    setIsMarking(false);
    onChanged(result.plan);
    if (picked.length) onSaved?.(freeDaysWords(picked));
  };

  if (isMarking) {
    const all = freeDayChoices(plan);
    const days = isAllDays ? all : all.slice(0, 14);
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate-700">ติ๊กทุกวันที่คุณว่าง เลือกได้สูงสุด 14 วัน</p>
        <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="วันที่ว่าง">
          {days.map((day) => {
            const on = picked.includes(day);
            const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
            // The first of a month names the month, so the row says where it turns over
            const top = day.endsWith('-01') ? THAI_MONTHS_SHORT[Number(day.slice(5, 7)) - 1] : THAI_DAYS[weekday];
            return (
              <button
                key={day}
                type="button"
                onClick={() => toggle(day)}
                aria-pressed={on}
                aria-label={`${THAI_DAYS[weekday]} ${Number(day.slice(8))}`}
                className={`h-12 rounded-xl flex flex-col items-center justify-center text-[11px] leading-tight cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${on ?'bg-blue-50 text-[#1D4ED8] ring-1 ring-[#2563EB]' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
              >
                <span>{top}</span>
                <span className="text-sm font-bold">{Number(day.slice(8))}</span>
              </button>
            );
          })}
        </div>
        {!isAllDays && all.length > 14 && (
          <button type="button" onClick={() => setIsAllDays(true)} className="text-[13px] font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 cursor-pointer">
            ดูวันถัดไป
          </button>
        )}
        {/* The chat button steps aside while marking, so saving is the one blue button */}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => { setPicked(plan.myFreeDays); setIsMarking(false); }} className={`${QUIET} h-11 text-sm`}>
            ยกเลิก
          </button>
          <button type="button" onClick={save} disabled={isSaving} className={`${PRIMARY} h-11 text-sm`}>
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {isSaving ? 'กำลังบันทึก…' : picked.length ? `บันทึก ${picked.length} วัน` : 'บันทึก'}
          </button>
        </div>
        {error && <p role="alert" className="text-[13px] font-medium text-rose-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-slate-50 px-4 py-3 space-y-2.5">
      {best ? (
        <div className="flex items-center gap-3">
          <p className="flex-1 min-w-0 text-sm text-slate-700">
            <span className="font-semibold text-slate-900">{best.label}</span> ว่าง {best.people.length} จาก {total} คน
          </p>
          {/* Dark, not blue: the chat below is the sheet's one primary button */}
          <button type="button" onClick={() => onSetDay(best.day)} disabled={isBusy} className={`${SECONDARY} shrink-0 h-9 px-4 text-[13px]`}>
            นัดวันนี้
          </button>
        </div>
      ) : (
        <p className="text-sm text-slate-700">ยังไม่ได้นัดวัน ติ๊กวันที่ว่าง แล้วดูว่าวันไหนตรงกัน</p>
      )}
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setIsMarking(true)} className={`${CHIP} bg-white hover:bg-slate-100`}>
          <CalendarDays className="w-4 h-4" aria-hidden="true" />
          {plan.myFreeDays.length ? `วันที่ฉันว่าง (${plan.myFreeDays.length})` : 'ติ๊กวันที่ฉันว่าง'}
        </button>
        <button type="button" onClick={onPickOwn} className={`${LINK} hover:bg-white`}>
          เลือกวันเอง
        </button>
      </div>
    </div>
  );
}

// A post with no place has no place to name: "ไปด้วยกัน", not "ไปที่ในโพสต์นี้" (2026-11-16)
const verb = (plan: PlanView) => (plan.kind === 'quest' ? `ทำชาเลนจ์ ${plan.title}` : plan.title === POST_PLACE_FALLBACK ? 'ไปด้วยกัน' : goTo(plan.title));
/** A cover photo when the place's own picture does not load */
const planFallback = (plan: PlanView) => optimizedImage(defaultEventImage(undefined, plan.kind === 'fair'), 96);
/** Who asked: the host, or someone else going on the plan who sent the invitation */
const askerName = (plan: PlanView) => plan.askedBy?.name ?? plan.host.name;

/** LINE's ready-made message: the plan and a link back to it */
const lineText = (plan: PlanView) =>
  `${plan.dateLabel ? `นัด${verb(plan)} ${plan.dateLabel} นะ` : `${verb(plan)}กันวันไหนดี?`} ${window.location.origin}/myhub?plan=${encodeURIComponent(plan.id)}`;

/** Who is in it: the host first, a tick on whoever has been */
function People({ plan, max = 4 }: { plan: PlanView; max?: number }) {
  return (
    <span className="flex -space-x-2 shrink-0" aria-hidden="true">
      {plan.people.slice(0, max).map((p) => (
        <MomentAvatar key={p.id} name={p.name} src={p.avatar} className="w-9 h-9 text-xs ring-2 ring-white" />
      ))}
      {plan.people.length > max && <span className="w-9 h-9 rounded-full ring-2 ring-white bg-slate-100 text-xs font-bold text-slate-600 flex items-center justify-center">+{plan.people.length - max}</span>}
    </span>
  );
}

function statusLine(plan: PlanView): string {
  if (plan.isInvited) return `${askerName(plan)} ชวนคุณ · รอคุณตอบ`;
  if (plan.isWaiting) return `ขอไปด้วยแล้ว · รอ ${plan.host.name} รับ`;
  if (plan.waiting.length) return `${plan.waiting.length === 1 ? plan.waiting[0].name : `${plan.waiting.length} คน`} ขอไปด้วย · รอคุณรับ`;
  const count = `${plan.people.length} คน`;
  const when = plan.isPast ? (plan.wentByMe ? 'ไปมาแล้ว' : `นัดไว้ ${plan.dateLabel}`) : plan.dateLabel ?? 'ยังไม่ได้นัดวัน';
  return [count, when, plan.invitedCount ? `รอตอบ ${plan.invitedCount}` : ''].filter(Boolean).join(' · ');
}

/**
 * Picking the day. "ยังไม่แน่ใจวัน" sits here, with the day, not in a menu (owner 2026-11-12). `strong`: saving is the
 * screen's blue button (the plan sheet); above the chat it is dark, since sending a message is the chat's.
 */
function DayPicker({ plan, isBusy, strong, onSave, onCancel }: { plan: PlanView; isBusy: boolean; strong: boolean; onSave: (date: string | null, time?: string) => void; onCancel: () => void }) {
  const [day, setDay] = useState(plan.date ?? '');
  // The meeting time on that day (owner 2026-11-18), optional; empty sends '' so a time set before is cleared
  const [time, setTime] = useState(plan.time ?? '');
  const id = `plan-day-${plan.id}-${strong ? 'sheet' : 'chat'}`;
  const unchanged = day === plan.date && time === (plan.time ?? '');
  return (
    <div className="space-y-2.5">
      <label htmlFor={id} className={`block ${SECTION_LABEL}`}>{plan.date ? 'เปลี่ยนเป็นวันไหน' : 'ไปวันไหน'}</label>
      <input
        id={id}
        type="date"
        min={plan.dateMin ?? todayInBangkok()}
        max={plan.dateMax}
        value={day}
        onChange={(e) => setDay(e.target.value)}
        className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
      />
      {day && (
        <div className="flex items-center gap-3">
          <label htmlFor={`${id}-time`} className={`shrink-0 ${SECTION_LABEL}`}>กี่โมง</label>
          <input
            id={`${id}-time`}
            type="time"
            step={900}
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="h-11 px-3 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
          />
          {time ? (
            <button type="button" onClick={() => setTime('')} className={`${LINK} underline underline-offset-4 decoration-slate-300`}>
              ไม่ระบุเวลา
            </button>
          ) : (
            <span className="text-[13px] text-slate-500">ไม่บังคับ</span>
          )}
        </div>
      )}
      {plan.date && (
        <button type="button" onClick={() => onSave(null)} disabled={isBusy} className={`${LINK} -ml-3 underline underline-offset-4 decoration-slate-300`}>
          ยังไม่แน่ใจวัน ล้างวันนัดไว้ก่อน
        </button>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onCancel} className={`${QUIET} h-11 text-sm`}>
          ยกเลิก
        </button>
        <button type="button" onClick={() => onSave(day, time)} disabled={!day || unchanged || isBusy} className={`${strong ? PRIMARY : SECONDARY} h-11 text-sm`}>
          {isBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {isBusy ? 'กำลังบันทึก…' : 'บันทึกวันนัด'}
        </button>
      </div>
    </div>
  );
}

/** The place's picture and name, leading to its page */
function PlanTitle({ plan, size, children }: { plan: PlanView; size: 'sheet' | 'chat'; children?: React.ReactNode }) {
  const thumb = size === 'sheet' ? 'w-12 h-12' : 'w-10 h-10';
  const inner = (
    <>
      {plan.image ? (
        // A place's own photo can be a dead link on its website: a cover photo then, never a broken image
        <FallbackImg src={optimizedImage(plan.image, 96)} fallback={planFallback(plan)} className={`${thumb} shrink-0 rounded-xl object-cover bg-slate-100`} />
      ) : (
        <span className={`${thumb} shrink-0 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500`}>
          <MapPin className="w-5 h-5" aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-sm font-semibold text-slate-900">
          <span className="truncate">{verb(plan)}</span>
          {plan.placeHref && <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />}
        </span>
        {children}
      </span>
    </>
  );
  return plan.placeHref ? (
    <Link href={plan.placeHref} className={`min-w-0 flex-1 flex items-center gap-3 rounded-2xl -m-1 p-1 hover:bg-slate-50 ${FOCUS}`} aria-label={`${verb(plan)} ดูรายละเอียด`}>
      {inner}
    </Link>
  ) : (
    <div className="min-w-0 flex-1 flex items-center gap-3">{inner}</div>
  );
}

/** ⋯ beside the plan's name: only leaving or calling the plan off, which touch everyone (owner 2026-11-12) */
function PlanMenu({ plan, onLeave }: { plan: PlanView; onLeave: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div
      className="relative shrink-0"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && isOpen) {
          // Closes the menu, not the whole sheet
          e.stopPropagation();
          setIsOpen(false);
        }
      }}
    >
      <button type="button" onClick={() => setIsOpen((now) => !now)} aria-expanded={isOpen} aria-haspopup="menu" aria-label="ตัวเลือกเพิ่มเติมของแผน" className={`${BUTTON} w-9 h-9 text-slate-500 hover:bg-slate-100`}>
        <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
      </button>
      {isOpen && (
        <>
          <button type="button" tabIndex={-1} aria-hidden="true" className="fixed inset-0 z-10 cursor-default" onClick={() => setIsOpen(false)} />
          <div role="menu" className="absolute right-0 top-10 z-20 w-44 py-1 rounded-2xl bg-white shadow-lg border border-slate-200">
            <button
              type="button"
              role="menuitem"
              autoFocus
              onClick={() => {
                setIsOpen(false);
                onLeave();
              }}
              className={`w-full px-4 py-2.5 text-left text-sm font-medium text-rose-600 hover:bg-rose-50 cursor-pointer ${FOCUS}`}
            >
              {plan.isHost ? (plan.isPast ? 'ปิดแผนนี้' : 'ยกเลิกแผน') : 'ออกจากแผน'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The plan sheet reads top to bottom (owner 2026-11-12): who is going (with "ชวนเพิ่ม" at the end of the people),
 * when (free days, or the day with "เปลี่ยนวัน"), then the one blue button, the group chat, and LINE as the second
 * choice. While a day is being picked, the chat steps aside so saving is the one blue button.
 */
function PlanCard({ plan, onChanged, onGone, onOpenChat, onInvite, unread = 0, onDraft }: { plan: PlanView; onChanged: (plan: PlanView) => void; onGone: () => void; onOpenChat: () => void; onInvite?: () => void; unread?: number; onDraft?: (draft: string) => void }) {
  const [isPicking, setIsPicking] = useState(false);
  const [isMarking, setIsMarking] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [askLeave, setAskLeave] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const save = async (date: string | null, time?: string) => {
    setIsBusy(true);
    setError('');
    // A time is sent only with a day; '' clears one set before
    const result = await patchPlan(plan.id, date && time !== undefined && (time || plan.time) ? { date, time } : { date });
    setIsBusy(false);
    if (!result.ok || !result.plan) return setError(result.message || 'บันทึกไม่สำเร็จ ลองอีกครั้งนะ');
    setIsPicking(false);
    onChanged(result.plan);
  };
  const leave = async () => {
    setIsBusy(true);
    const result = await patchPlan(plan.id, { action: 'leave', ...(reason ? { reason } : {}) });
    setIsBusy(false);
    if (!result.ok) return setError(result.message || 'ทำรายการไม่สำเร็จ ลองอีกครั้งนะ');
    onGone();
  };

  const errorLine = error && <p role="alert" className="text-[13px] font-medium text-rose-600">{error}</p>;

  // "ขอไปด้วย" (owner 2026-12-02): the host lets someone from a forwarded link into the plan and its room, or not
  const answerAsk = async (memberId: string, letIn: boolean) => {
    setIsBusy(true);
    setError('');
    const result = await patchPlan(plan.id, { action: letIn ? 'let-in' : 'turn-away', memberId });
    setIsBusy(false);
    if (!result.ok || !result.plan) return setError(result.message || 'ทำรายการไม่สำเร็จ ลองอีกครั้งนะ');
    onChanged(result.plan);
  };

  const isEditing = isPicking || isMarking;
  const canTellWent = (plan.isPast || plan.isToday) && !plan.wentByMe && plan.kind !== 'quest';
  const canInvite = Boolean(onInvite) && plan.spotsLeft > 0 && !plan.isPast;
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <PlanTitle plan={plan} size="sheet" />
        <PlanMenu plan={plan} onLeave={() => setAskLeave(true)} />
      </div>

      {plan.waiting.length > 0 && (
        <section aria-labelledby={`plan-ask-${plan.id}`} className="space-y-2 rounded-2xl bg-blue-50 p-3">
          <h3 id={`plan-ask-${plan.id}`} className="text-sm font-bold text-slate-900">ขอไปด้วย · {plan.waiting.length} คน</h3>
          <p className="text-[13px] text-slate-600">มาจากลิงก์ที่ถูกส่งต่อ รับแล้วจะเห็นแผนและคุยในแชตของแผนได้</p>
          <ul className="space-y-2">
            {plan.waiting.map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                <MomentAvatar name={p.name} src={p.avatar} className="w-8 h-8 text-xs" />
                <Link href={`/profile?id=${encodeURIComponent(p.id)}`} className="min-w-0 flex-1 truncate text-[13px] font-semibold text-slate-800 hover:underline">{p.name}</Link>
                <button type="button" disabled={isBusy} onClick={() => void answerAsk(p.id, false)} className={`${BUTTON} h-9 px-3 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-700 disabled:opacity-60`}>ไม่รับ</button>
                <button type="button" disabled={isBusy} onClick={() => void answerAsk(p.id, true)} className={`${BUTTON} h-9 px-3.5 bg-slate-900 hover:bg-slate-800 text-[13px] font-bold text-white disabled:opacity-60`}>รับ</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Who: the people, and asking more at the end of them, as adding to a group in LINE */}
      <section aria-labelledby={`plan-who-${plan.id}`} className="space-y-2">
        <h3 id={`plan-who-${plan.id}`} className={SECTION_LABEL}>
          ใครไปบ้าง · {plan.people.length} คน{plan.invitedCount ? ` · รอตอบ ${plan.invitedCount}` : ''}
        </h3>
        <ul className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {plan.people.map((p) => (
            <li key={p.id} className="flex items-center gap-1.5 text-[13px] font-medium text-slate-800">
              <MomentAvatar name={p.name} src={p.avatar} className="w-8 h-8 text-xs" />
              <span className="max-w-[8rem] truncate">{p.name}</span>
              {p.went && <Check className="w-3.5 h-3.5 text-emerald-600" aria-label="ไปมาแล้ว" />}
            </li>
          ))}
          {canInvite && (
            <li>
              <button type="button" onClick={onInvite} className={`${BUTTON} gap-1.5 -ml-1 pl-1 pr-3 h-9 text-[13px] font-semibold text-slate-700 hover:bg-slate-100`}>
                <span className="w-8 h-8 rounded-full border border-dashed border-slate-300 flex items-center justify-center text-slate-500" aria-hidden="true">
                  <UserPlus className="w-4 h-4" />
                </span>
                ชวนเพิ่ม
              </button>
            </li>
          )}
        </ul>
      </section>

      {/* When: all of the day in one place */}
      <section aria-labelledby={`plan-when-${plan.id}`} className="space-y-2">
        <h3 id={`plan-when-${plan.id}`} className={SECTION_LABEL}>วันนัด</h3>
        {isPicking ? (
          <DayPicker key={`${plan.date ?? ''}${plan.time ?? ''}`} plan={plan} isBusy={isBusy} strong onSave={(d, t) => void save(d, t)} onCancel={() => setIsPicking(false)} />
        ) : plan.date ? (
          <div className="flex items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3">
            <CalendarDays className="w-5 h-5 shrink-0 text-slate-500" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{plan.dateLabel}</p>
            {!plan.isPast && (
              <button type="button" onClick={() => setIsPicking(true)} className={`${CHIP} shrink-0 bg-white hover:bg-slate-100`}>
                เปลี่ยนวัน
              </button>
            )}
          </div>
        ) : (
          <FreeDays plan={plan} onChanged={onChanged} onSetDay={(d) => void save(d)} onPickOwn={() => setIsPicking(true)} isBusy={isBusy} onSaved={onDraft} isMarking={isMarking} setIsMarking={setIsMarking} />
        )}
      </section>

      {askLeave ? (
        // A confirmation: the safe choice on the left and focused first, the action on the right (DESIGN_SYSTEM.md, Dialogs)
        <div role="alertdialog" aria-labelledby={`plan-leave-${plan.id}`} className="rounded-2xl bg-rose-50 px-4 py-3 space-y-3">
          <div>
            <p id={`plan-leave-${plan.id}`} className="text-sm font-semibold text-slate-900">{plan.isHost ? 'ยกเลิกแผนนี้สำหรับทุกคน?' : 'ออกจากแผนนี้?'}</p>
            <p className="mt-0.5 text-[13px] text-slate-600">{plan.isHost ? 'เพื่อนในแผนจะเห็นว่ายกเลิกแล้ว และแชตกลุ่มนี้จะปิด' : 'แชตกลุ่มนี้จะหายจากรายการของคุณ'}</p>
          </div>
          {/* A reason is optional and one tap (2026-11-15): it goes into the message the chat hears, so friends know why */}
          <div>
            <p className="text-[13px] font-medium text-slate-700">บอกเพื่อนๆ ไหมว่าเพราะอะไร <span className="font-normal text-slate-500">(ไม่บังคับ)</span></p>
            <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="เหตุผล">
              {PLAN_LEAVE_REASONS.map((r) => (
                <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason((now) => (now === r ? '' : r))} className={`${BUTTON} h-8 px-3 text-[13px] font-medium ${reason === r ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`}>
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" autoFocus onClick={() => { setAskLeave(false); setReason(''); }} className={`${BUTTON} h-11 bg-white hover:bg-slate-100 text-sm font-semibold text-slate-700`}>
              ไม่ใช่ตอนนี้
            </button>
            <button type="button" onClick={leave} disabled={isBusy} className={`${BUTTON} h-11 bg-rose-600 hover:bg-rose-700 text-sm font-bold text-white`}>
              {isBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {plan.isHost ? (plan.isPast ? 'ปิดแผนนี้' : 'ยกเลิกแผน') : 'ออกจากแผน'}
            </button>
          </div>
        </div>
      ) : (
        !isEditing && (
          // Talk: our chat leads (owner 2026-11-12), LINE is there for whoever prefers it. From the day itself, "ไปกันมาแล้ว"
          // leads instead: it is posting a moment there, which is what proves the visit and counts the plan's XP
          <div className="grid gap-1.5 pt-1">
            {canTellWent && (
              <Link href={plan.postHref} className={`${PRIMARY} h-12 text-sm`}>
                <Camera className="w-4 h-4" aria-hidden="true" />
                ไปกันมาแล้ว โพสต์โมเมนต์
              </Link>
            )}
            <button type="button" onClick={onOpenChat} className={canTellWent ? `${BUTTON} h-12 bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-slate-800` : `${PRIMARY} h-12 text-sm`}>
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              คุยในแชต
              {unread > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-white text-[#1D4ED8] text-[11px] font-bold flex items-center justify-center">
                  <span className="sr-only">ข้อความใหม่ </span>
                  {unreadLabel(unread)}
                </span>
              )}
            </button>
            <button type="button" onClick={() => openLineShare(lineText(plan))} className={`${BUTTON} h-10 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50`}>
              <span className="w-2 h-2 rounded-full bg-[#06C755]" aria-hidden="true" />
              ส่งแผนไปคุยใน LINE
            </button>
          </div>
        )
      )}
      {errorLine}
    </div>
  );
}

/** An invitation not answered yet: who asked, who is going, and the answer */
function InvitedCard({ plan, onAnswered, onGone }: { plan: PlanView; onAnswered: () => void; onGone: () => void }) {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  const yes = async () => {
    setIsBusy(true);
    const result = await send('/api/invites/answer', 'POST', { planId: plan.id });
    setIsBusy(false);
    if (!result.ok) return setError(result.message || 'ตอบไม่สำเร็จ ลองอีกครั้งนะ');
    onAnswered();
  };
  // "ไม่สะดวก" tells the host (in the bell, not a push), so they are not left waiting
  const no = async () => {
    setIsBusy(true);
    const result = await send('/api/invites/answer', 'POST', { planId: plan.id, answer: 'no' });
    setIsBusy(false);
    if (!result.ok) return setError(result.message || 'ทำรายการไม่สำเร็จ ลองอีกครั้งนะ');
    onGone();
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <People plan={plan} />
        <p className="min-w-0 flex-1 text-sm font-semibold text-slate-900">
          {askerName(plan)} ชวนคุณ{verb(plan)}
          {plan.people.length > 1 ? ` · ${plan.kind === 'quest' ? 'ทำด้วยกันแล้ว' : 'ไปกันแล้ว'} ${plan.people.length} คน` : ''}
        </p>
      </div>
      {plan.placeHref && (
        <Link href={plan.placeHref} className="inline-flex text-[13px] font-semibold text-slate-700 underline underline-offset-4">
          ดูรายละเอียด
        </Link>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={no} disabled={isBusy} className="h-11 rounded-full bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-slate-700 cursor-pointer disabled:opacity-60">
          ไม่สะดวก
        </button>
        <button type="button" onClick={yes} disabled={isBusy} className="h-11 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-bold text-white cursor-pointer disabled:opacity-60">
          {plan.kind === 'quest' ? 'ทำด้วยกัน' : 'ไปกัน'}
        </button>
      </div>
      {error && <p role="alert" className="text-[13px] font-medium text-rose-600">{error}</p>}
    </div>
  );
}

/** Asked to come through a forwarded link: the host has not let them in yet; they can take the ask back */
function WaitingCard({ plan, onGone }: { plan: PlanView; onGone: () => void }) {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  const takeBack = async () => {
    setIsBusy(true);
    const result = await patchPlan(plan.id, { action: 'leave' });
    setIsBusy(false);
    if (!result.ok) return setError(result.message || 'ทำรายการไม่สำเร็จ ลองอีกครั้งนะ');
    onGone();
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <People plan={plan} />
        <p className="min-w-0 flex-1 text-sm font-semibold text-slate-900">ขอ{verb(plan)}แล้ว รอ {plan.host.name} รับเข้าแผน</p>
      </div>
      <p className="text-[13px] text-slate-600">รับแล้วจะมีแจ้งเตือน แล้วคุยกับทุกคนในแชตของแผนได้เลย</p>
      {plan.placeHref && (
        <Link href={plan.placeHref} className="inline-flex text-[13px] font-semibold text-slate-700 underline underline-offset-4">
          ดูรายละเอียด
        </Link>
      )}
      <button type="button" onClick={takeBack} disabled={isBusy} className="w-full h-11 rounded-full bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-slate-700 cursor-pointer disabled:opacity-60">
        ยกเลิกคำขอ
      </button>
      {error && <p role="alert" className="text-[13px] font-medium text-rose-600">{error}</p>}
    </div>
  );
}

/** The plan's room in แชต; words for its box ("เราสะดวก …" after marking free days) wait there, sent only if the member does */
const chatHref = (plan: PlanView, draft = '') => `/chat/${encodeURIComponent(plan.roomId)}${draft ? `?text=${encodeURIComponent(draft)}` : ''}`;

export function FriendPlans({ onCount }: { onCount?: (count: number) => void }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [plans, setPlans] = useState<PlanView[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [inviteId, setInviteId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [showAll, setShowAll] = useState(false);
  // Held in a ref: the page passes a new function each render, which must not reload the plans
  const countRef = useRef(onCount);
  useEffect(() => {
    countRef.current = onCount;
  });

  const load = useCallback(async () => {
    const json = await fetch('/api/plans', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const list: PlanView[] = Array.isArray(json?.plans) ? json.plans : [];
    setPlans(list);
    countRef.current?.(list.length);
    return list;
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const { member } = useMemberSession();
  const inbox = useChatInbox(member?.id);
  const unreadOf = (plan: PlanView) => inbox.rooms.find((r) => r.roomId === plan.roomId)?.unread ?? 0;

  // A notice links to /myhub?plan=<id>: open that plan once the plans are in. Older links add &chat=1 for its chat,
  // which now lives in แชต: the link is replaced by the room, so back leads to where the member was
  const asked = searchParams.get('plan');
  const askedChat = searchParams.get('chat') === '1';
  // The link opens its plan once. useSearchParams does not follow showInAddress (it keeps Next's own history state, so
  // Next takes it for its own call): without this, a plan called off reloaded the list and reopened the linked plan
  const openedAskRef = useRef('');
  useEffect(() => {
    const plan = plans.find((p) => p.id === asked);
    if (!plan || openedAskRef.current === `${asked}:${askedChat}`) return;
    openedAskRef.current = `${asked}:${askedChat}`;
    // Someone still asked (not answered) answers first; the chat is for people going
    if (askedChat && !plan.isInvited && !plan.isWaiting) router.replace(chatHref(plan));
    else setOpenId(plan.id);
  }, [asked, askedChat, plans, router]);

  // What is open stays in the address, so "back" from a page opened inside the plan (its place, its chat) comes back to it
  const showInAddress = (planId: string | null) => {
    const url = new URL(window.location.href);
    url.searchParams.delete('plan');
    url.searchParams.delete('chat');
    if (planId) url.searchParams.set('plan', planId);
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  };
  const openChat = (plan: PlanView, draft = '') => {
    showInAddress(plan.id);
    router.push(chatHref(plan, draft));
  };

  const open = plans.find((p) => p.id === openId) ?? null;
  const inviting = plans.find((p) => p.id === inviteId) ?? null;
  const close = () => {
    setOpenId(null);
    setNote('');
    showInAddress(null);
  };
  const changed = (next: PlanView) => setPlans((all) => all.map((p) => (p.id === next.id ? next : p)));
  const gone = (id: string) => {
    const left = plans.filter((p) => p.id !== id);
    setPlans(left);
    countRef.current?.(left.length);
    close();
  };

  if (plans.length === 0) return null;
  // Answers waiting first, then what is coming, then plans with no day, past ones last; a long list folds (owner 2026-11-26)
  const rank = (p: PlanView) => (p.isInvited || p.waiting.length ? 0 : p.isWaiting ? 1 : p.isPast ? 4 : p.date ? 2 : 3);
  const ordered = [...plans].sort((a, b) => rank(a) - rank(b));
  const shown = showAll ? ordered : ordered.slice(0, PLANS_SHOWN);
  const openSheet = (id: string) => {
    setOpenId(id);
    showInAddress(id);
  };
  return (
    <section aria-labelledby="friend-plans-title" className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id="friend-plans-title" className="text-base font-bold text-slate-900">แผนไปกันกับเพื่อน</h2>
        {ordered.length > PLANS_SHOWN && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="-my-2 cursor-pointer whitespace-nowrap py-2 text-xs font-bold tabular-nums text-[#2563EB] hover:text-[#1D4ED8] hover:underline">
            {showAll ? 'ย่อ' : `ดูทั้งหมด ${ordered.length}`}
          </button>
        )}
      </div>
      <ul className="divide-y divide-slate-100">
        {shown.map((plan) => (
          <li key={plan.id} className="flex items-center gap-3 py-2.5">
            {/* The whole row opens the plan: its chat, the day, and leaving or calling it off, past plans too */}
            <button type="button" onClick={() => openSheet(plan.id)} className={`min-w-0 flex-1 flex items-center gap-3 text-left cursor-pointer rounded-xl ${FOCUS}`} aria-label={`เปิดแผน ${verb(plan)}`}>
              <People plan={plan} max={3} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-900 truncate">{verb(plan)}</span>
                <span className={`block text-[13px] truncate ${plan.isInvited || plan.waiting.length ? 'font-semibold text-[#2563EB]' : 'text-slate-600'}`}>{statusLine(plan)}</span>
              </span>
            </button>
            {plan.isPast && !plan.wentByMe && plan.kind !== 'quest' && !plan.isInvited && !plan.isWaiting ? (
              <Link href={plan.postHref} className="shrink-0 h-9 px-3.5 inline-flex items-center rounded-full bg-slate-900 hover:bg-slate-800 text-[13px] font-bold text-white">
                โพสต์โมเมนต์
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => openSheet(plan.id)}
                className="shrink-0 h-9 px-3.5 inline-flex items-center gap-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-[13px] font-semibold text-slate-800 cursor-pointer"
              >
                {/* New messages show on the chat icon at the top, not here: this button is about the plan (UX walk 2026-12-02) */}
                {plan.isInvited ? 'ตอบคำชวน' : plan.waiting.length ? 'ดูคำขอ' : plan.isWaiting ? 'รอรับ' : plan.date ? 'ดูแผน' : 'นัดวันกัน'}
              </button>
            )}
          </li>
        ))}
      </ul>
      {open && !inviting && (
        <DialogShell onClose={close} title={open.isInvited ? 'คำชวนไปกัน' : open.isWaiting ? 'ขอไปด้วย' : open.kind === 'quest' ? 'แผนทำด้วยกัน' : 'แผนไปกัน'} size="sm" focusField={false}>
          {open.isWaiting ? (
            <WaitingCard plan={open} onGone={() => gone(open.id)} />
          ) : open.isInvited ? (
            <InvitedCard
              plan={open}
              onAnswered={async () => {
                // Into the plan's own room (one room per plan, owner 2026-12-02), read again with the member going
                const fresh = (await load()).find((p) => p.id === open.id);
                if (fresh) openChat(fresh);
              }}
              onGone={() => gone(open.id)}
            />
          ) : (
            <>
              <PlanCard key={`sheet:${open.id}:${open.date ?? ''}`} plan={open} onChanged={changed} onGone={() => gone(open.id)} onOpenChat={() => openChat(open)} onInvite={() => setInviteId(open.id)} unread={unreadOf(open)} onDraft={(draft) => openChat(open, draft)} />
              {note && <p role="status" className="mt-3 text-[13px] font-medium text-emerald-700">{note}</p>}
            </>
          )}
        </DialogShell>
      )}
      {inviting && (
        <InviteSheet
          target={inviting.invite}
          place={inviting.title}
          exceptPlanId={inviting.id}
          onClose={() => setInviteId(null)}
          onDone={(message) => {
            setInviteId(null);
            setNote(message);
            void load();
          }}
        />
      )}
    </section>
  );
}
