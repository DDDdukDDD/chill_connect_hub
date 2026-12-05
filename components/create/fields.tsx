'use client';

import React, { useId, useState } from 'react';
import { Calendar } from 'lucide-react';

/** The form pieces the create dialog and the smaller ตี้ dialogs share */

export const inputClass = (bad?: boolean) =>
  `w-full px-4 py-3 border rounded-2xl text-base sm:text-sm font-semibold text-slate-900 bg-white placeholder:text-slate-500 placeholder:font-medium focus:outline-hidden focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 ${bad ? 'border-rose-400' : 'border-slate-300'}`;

export function Field({ label, optional, hint, error, children, htmlFor }: { label: string; optional?: boolean; hint?: string; error?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div data-field-error={error ? 'true' : undefined}>
      <label htmlFor={htmlFor} className="block text-sm font-bold text-slate-900 mb-1.5">
        {label}
        {optional && <span className="ml-1.5 text-xs font-medium text-slate-500">(ไม่บังคับ)</span>}
      </label>
      {children}
      {error ? <p className="mt-1.5 text-xs font-bold text-rose-600">{error}</p> : hint ? <p className="mt-1.5 text-xs font-medium text-slate-500 leading-relaxed">{hint}</p> : null}
    </div>
  );
}

const isoToDmy = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
function dmyToIso(text: string): string {
  const m = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '';
  const [, dd, mm, yyyy] = m;
  const date = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd)));
  return date.getUTCDate() === Number(dd) && date.getUTCMonth() === Number(mm) - 1 ? `${yyyy}-${mm}-${dd}` : '';
}
/** "2569-12-04" → "2026-12-04": many people type the Buddhist year, though the box asks for C.E. (BE-524) */
const toCeIso = (iso: string) => (Number(iso.slice(0, 4)) > 2400 ? `${Number(iso.slice(0, 4)) - 543}${iso.slice(4)}` : iso);
/** "26" → "2026", "69" → "2569": the year as people write it on a phone */
const fullYear = (yy: string) => (Number(yy) >= 50 ? `25${yy}` : `20${yy}`);
/** A slash typed after one digit ends that part: "4/1/" is "04/01/" */
const padParts = (raw: string, separator: string) => {
  const parts = raw.split(/[^\d]+/);
  return parts.map((part, i) => (i < parts.length - 1 && part.length === 1 ? `0${part}` : part)).join(separator);
};

const problemClass = 'mt-1.5 text-xs font-bold text-rose-600';

/**
 * A date typed as DD/MM/YYYY whatever the browser's language (the browser's own date box follows the device and showed
 * MM/DD/YYYY; owner 2026-10-25). The calendar button opens the browser's picker. The value stays YYYY-MM-DD.
 * A two-digit year is completed on leaving the box, and a day that does not exist says so (BE-530).
 */
export function DateInput({ id, value, min, max, bad, onChange }: { id: string; value: string; min?: string; max?: string; bad?: boolean; onChange: (iso: string) => void }) {
  // What is being typed, until it is a whole date; otherwise the box shows the value (also one set by the picker or a draft)
  const [typed, setTyped] = useState<string | null>(null);
  const problemId = useId();
  const text = typed ?? isoToDmy(value);
  const type = (raw: string) => {
    const digits = padParts(raw, '').slice(0, 8);
    const next = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join('/');
    const iso = toCeIso(dmyToIso(next));
    setTyped(iso ? null : next);
    onChange(iso);
  };
  const leave = () => {
    const short = typed?.match(/^(\d{2}\/\d{2}\/)(\d{2})$/);
    if (short) type(`${short[1]}${fullYear(short[2])}`);
  };
  const problem = typed && typed.length === 10 ? 'ไม่มีวันนี้ในปฏิทิน ลองดูอีกครั้งนะ' : null;
  return (
    <div>
      <div className="relative">
        <input id={id} type="text" inputMode="numeric" autoComplete="off" placeholder="วว/ดด/ปปปป" value={text} aria-describedby={problem ? problemId : undefined} onChange={(e) => type(e.target.value)} onBlur={leave} className={`${inputClass(bad || Boolean(problem))} pr-12 tabular-nums`} />
        {/* The calendar icon is the browser's own date box made see-through and laid over the icon (2026-11-29): iPhone
            Safari ignored a hidden box opened from code, so the finger has to land on the real one. A tap there opens the
            phone's picker; computers open it through showPicker. 16 px text so iPhone does not zoom the page on focus */}
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-600" aria-hidden="true">
          <Calendar className="w-5 h-5" />
        </span>
        <input
          type="date"
          aria-label="เลือกจากปฏิทิน"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            setTyped(null);
            onChange(toCeIso(e.target.value));
          }}
          onClick={(e) => {
            try {
              e.currentTarget.showPicker?.();
            } catch {
              // Already open, or the browser opens it by itself on the tap
            }
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 cursor-pointer rounded-xl text-base opacity-0"
        />
      </div>
      {problem && <p id={problemId} className={problemClass}>{problem}</p>}
    </div>
  );
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * A time typed as 24-hour HH:MM (the browser's own time box showed 06:00 AM on English devices; owner 2026-10-25).
 * Digits only, the colon comes by itself; the value stays HH:MM, or '' until it is a whole time. A first digit of 3 to 9
 * can only be a one-digit hour, so "9:00" and "900" both read 09:00 (they became 90:0 before, BE-530).
 */
export function TimeInput({ id, value, bad, ariaLabel, onChange }: { id?: string; value: string; bad?: boolean; ariaLabel?: string; onChange: (hhmm: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const problemId = useId();
  const text = typed ?? value;
  const type = (raw: string) => {
    const joined = padParts(raw, '');
    const digits = (/^[3-9]/.test(joined) ? `0${joined}` : joined).slice(0, 4);
    const next = digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
    const whole = CLOCK.test(next) ? next : '';
    setTyped(whole ? null : next);
    onChange(whole);
  };
  // "18" is 18:00 once the box is left
  const leave = () => {
    if (typed && /^\d{1,2}$/.test(typed) && CLOCK.test(`${typed.padStart(2, '0')}:00`)) type(`${typed.padStart(2, '0')}:00`);
  };
  const problem = typed && typed.length === 5 ? 'ใช้เวลา 00:00 ถึง 23:59' : null;
  return (
    <div>
      <input id={id} type="text" inputMode="numeric" autoComplete="off" aria-label={ariaLabel} placeholder="ชช:นน" value={text} aria-describedby={problem ? problemId : undefined} onChange={(e) => type(e.target.value)} onBlur={leave}
        className={`${inputClass(bad || Boolean(problem))} tabular-nums`} />
      {problem && <p id={problemId} className={problemClass}>{problem}</p>}
    </div>
  );
}

/** Two or three options side by side */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: Array<{ id: T; label: string }>; onChange: (id: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex p-1 rounded-2xl bg-slate-100">
      {options.map((option) => (
        <button key={option.id} type="button" role="radio" aria-checked={value === option.id} onClick={() => onChange(option.id)}
          className={`flex-1 min-h-10 px-3 rounded-xl text-sm font-bold cursor-pointer transition-colors ${value === option.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick}
      className={`min-h-9 px-3.5 rounded-full border text-sm font-bold cursor-pointer transition-colors ${selected ? 'bg-blue-50 border-[#2563EB] text-[#1D4ED8]' : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'}`}>
      {children}
    </button>
  );
}
