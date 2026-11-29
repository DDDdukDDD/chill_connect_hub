'use client';

import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { DialogShell, dialogButton } from '@/components/auth/DialogShell';
import { formatThaiDateBE } from '@/lib/dateUtils';

/**
 * One field for the first and last day, picked in one calendar like booking a flight or a hotel (owner 2026-11-29):
 * tap the first day, then the last; or press the first day and drag to the last. Days are "YYYY-MM-DD".
 * Used by memories (create, details, sub-trips by city).
 */

const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const monthOf = (day: string) => ({ y: Number(day.slice(0, 4)), m: Number(day.slice(5, 7)) - 1 });
const dayCount = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/** "29 พ.ย. – 1 ธ.ค. 2569", "29 พ.ย. 2569" for one day */
export function formatDayRange(from: string, to: string): string {
  if (!from) return '';
  if (!to || to === from) return formatThaiDateBE(from);
  const a = formatThaiDateBE(from).split(' ');
  const b = formatThaiDateBE(to).split(' ');
  if (a[2] !== b[2]) return `${a.join(' ')} – ${b.join(' ')}`;
  if (a[1] !== b[1]) return `${a[0]} ${a[1]} – ${b.join(' ')}`;
  return `${a[0]}–${b.join(' ')}`;
}

export function DateRangeField({ from, to, onChange, min, max, label, size = 'md', className = '' }: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  min?: string;
  max?: string;
  /** Read by screen readers; the visible label sits beside the field */
  label: string;
  size?: 'md' | 'sm';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${label}: ${formatDayRange(from, to) || 'ยังไม่ได้เลือก'}`}
        className={`flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-2xl border border-slate-200 bg-white text-left font-medium text-slate-900 transition hover:border-slate-400 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB] ${size === 'sm' ? 'px-3 py-2 text-sm' : 'px-4 py-3 text-base'} ${className}`}
      >
        <CalendarDays className="size-4 shrink-0 text-slate-500" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{formatDayRange(from, to) || 'เลือกวัน'}</span>
        {from && to && <span className="shrink-0 text-xs text-slate-500 tabular-nums">{dayCount(from, to)} วัน</span>}
      </button>
      {open && (
        <RangeDialog
          title={label}
          from={from}
          to={to}
          min={min}
          max={max}
          onClose={() => setOpen(false)}
          onPick={(a, b) => {
            setOpen(false);
            if (a !== from || b !== to) onChange(a, b);
          }}
        />
      )}
    </>
  );
}

function RangeDialog({ title, from, to, min, max, onClose, onPick }: {
  title: string;
  from: string;
  to: string;
  min?: string;
  max?: string;
  onClose: () => void;
  onPick: (from: string, to: string) => void;
}) {
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to || from);
  const [view, setView] = useState(() => monthOf(from || min || new Date().toISOString().slice(0, 10)));
  // Press-and-drag: the day the press began; null when no finger or button is down
  const drag = useRef<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stop = () => {
      drag.current = null;
    };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, []);

  const allowed = (day: string) => (!min || day >= min) && (!max || day <= max);

  const press = (day: string) => {
    // The second tap: a later day closes the range
    if (start && start === end && day > start) {
      setEnd(day);
      drag.current = null;
      return;
    }
    setStart(day);
    setEnd(day);
    drag.current = day;
  };

  const dragTo = (clientX: number, clientY: number) => {
    const origin = drag.current;
    if (!origin) return;
    const day = (document.elementFromPoint(clientX, clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-day]')?.dataset.day;
    if (!day || !allowed(day)) return;
    if (day >= origin) {
      setStart(origin);
      setEnd(day);
    } else {
      setStart(day);
      setEnd(origin);
    }
  };

  const shift = (by: number) => setView(({ y, m }) => ({ y: m + by < 0 ? y - 1 : m + by > 11 ? y + 1 : y, m: (m + by + 12) % 12 }));
  const firstWeekday = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const [today] = useState(() => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10));
  const prevOk = !min || iso(view.y, view.m, 1) > min;
  const nextOk = !max || iso(view.y, view.m, days) < max;

  return (
    <DialogShell onClose={onClose} title={title} subtitle="แตะวันแรก แล้วแตะวันสุดท้าย หรือกดค้างแล้วลาก" focusField={false} size="sm">
      <div className="mt-5 flex items-center justify-between">
        <button type="button" onClick={() => shift(-1)} disabled={!prevOk} aria-label="เดือนก่อน" className="flex size-10 cursor-pointer items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30">
          <ChevronLeft className="size-5" aria-hidden />
        </button>
        <p className="text-base font-bold text-slate-900" aria-live="polite">{MONTHS[view.m]} {view.y + 543}</p>
        <button type="button" onClick={() => shift(1)} disabled={!nextOk} aria-label="เดือนถัดไป" className="flex size-10 cursor-pointer items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30">
          <ChevronRight className="size-5" aria-hidden />
        </button>
      </div>
      <div className="mt-2 grid grid-cols-7 text-center text-xs font-medium text-slate-500" aria-hidden>
        {WEEKDAYS.map((w) => <span key={w} className="py-1">{w}</span>)}
      </div>
      <div
        ref={gridRef}
        role="grid"
        aria-label={`${MONTHS[view.m]} ${view.y + 543}`}
        className="grid grid-cols-7 gap-y-1 touch-none select-none"
        onPointerMove={(e) => dragTo(e.clientX, e.clientY)}
      >
        {Array.from({ length: firstWeekday }, (_, i) => <span key={`gap-${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const day = iso(view.y, view.m, i + 1);
          const ok = allowed(day);
          const isEdge = day === start || day === end;
          const inside = start && end && day > start && day < end;
          const band = start && end && start !== end && day >= start && day <= end;
          return (
            <div key={day} className={`flex justify-center ${band ? 'bg-blue-50' : ''} ${band && day === start ? 'rounded-l-full' : ''} ${band && day === end ? 'rounded-r-full' : ''}`}>
              <button
                type="button"
                data-day={day}
                disabled={!ok}
                aria-pressed={Boolean(isEdge || inside)}
                aria-label={`${formatThaiDateBE(day)}${day === start ? ' วันแรก' : ''}${day === end && end !== start ? ' วันสุดท้าย' : ''}`}
                onPointerDown={(e) => {
                  if (!ok) return;
                  // Touch keeps the pointer on the first day; let go so moving over other days drags the range
                  (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
                  press(day);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    press(day);
                  }
                }}
                className={`flex size-10 cursor-pointer items-center justify-center rounded-full text-sm tabular-nums transition disabled:cursor-not-allowed disabled:text-slate-300 ${
                  isEdge ? 'bg-[#2563EB] font-bold text-white' : inside ? 'font-semibold text-[#1D4ED8]' : day === today ? 'font-bold text-slate-900 ring-1 ring-slate-300' : 'text-slate-800 hover:bg-slate-100'
                }`}
              >
                {i + 1}
              </button>
            </div>
          );
        })}
      </div>
      <p className="mt-4 min-h-5 text-center text-sm font-medium text-slate-700" aria-live="polite">
        {start ? `${formatDayRange(start, end)} · ${dayCount(start, end || start)} วัน` : 'ยังไม่ได้เลือกวัน'}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button type="button" onClick={onClose} className={dialogButton.quiet}>ยกเลิก</button>
        <button type="button" disabled={!start} onClick={() => onPick(start, end || start)} className={dialogButton.primary}>ตกลง</button>
      </div>
    </DialogShell>
  );
}
