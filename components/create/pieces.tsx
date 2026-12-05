'use client';

import React, { useId, useState } from 'react';
import { Check, Plus, Trash2, type LucideIcon } from 'lucide-react';
import { PosterPhoto } from '@/components/PosterPhoto';
import { letters } from '@/lib/formText';
import { Field, inputClass, TimeInput } from './fields';

/** The bigger pieces the four create forms share: the story box, rows of lines, the schedule and the page others will see */

export const quiet = 'inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold cursor-pointer whitespace-nowrap';
const removeButton = 'w-11 shrink-0 rounded-2xl text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer';

/** A text with a minimum, which says how much is left while typing */
export function StoryField({ label, value, onChange, error, min, max, rows = 5, placeholder, start, done = 'ยาวพอแล้ว อ่านอีกรอบว่าคนที่ไม่รู้จักคุณเห็นภาพไหม' }: {
  label: string; value: string; onChange: (text: string) => void; error?: string; min: number; max: number; rows?: number; placeholder: string; /** Said while it is empty */ start: string; done?: string;
}) {
  const uid = useId();
  const count = letters(value);
  return (
    <Field label={label} htmlFor={uid} error={error}>
      <textarea id={uid} rows={rows} value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={inputClass(Boolean(error))} />
      {!error && (
        <p className={`mt-1.5 text-xs font-medium ${count >= min ? 'text-[#3F6B4C]' : 'text-slate-600'}`}>
          {count >= min ? done : count === 0 ? start : `เล่าเพิ่มอีกนิด อีก ${min - count} ตัวอักษร`}
        </p>
      )}
    </Field>
  );
}

/** Short lines, one box each. There are always boxes to fill, so nobody has to find an "add" button first */
export function LinesField({ label, name, items, onChange, error, hint, placeholders, max, maxLength, numbered, optional }: {
  label: string; /** One of them, for the buttons: "ข้อ" */ name: string; items: string[]; onChange: (items: string[]) => void; error?: string; hint?: string; placeholders: string[]; max: number; maxLength: number; numbered?: boolean; optional?: boolean;
}) {
  return (
    <Field label={label} error={error} hint={hint} optional={optional}>
      <div className="space-y-2">
        {items.map((item, index) => (
          <div key={index} className="flex items-center gap-2">
            {numbered && <span className="w-5 text-center text-sm font-bold text-slate-500 tabular-nums" aria-hidden="true">{index + 1}</span>}
            <div className="min-w-0 flex-1">
              <input aria-label={`${label} ${name}ที่ ${index + 1}`} value={item} maxLength={maxLength} onChange={(e) => onChange(items.map((old, i) => (i === index ? e.target.value : old)))} placeholder={placeholders[index] ?? 'อีกอย่าง'} className={inputClass(Boolean(error) && !item.trim())} />
            </div>
            {items.length > 1 && (
              <button type="button" aria-label={`ลบ${name}ที่ ${index + 1}`} onClick={() => onChange(items.filter((_, i) => i !== index))} className={`${removeButton} h-11`}><Trash2 className="w-4 h-4" aria-hidden="true" /></button>
            )}
          </div>
        ))}
        {items.length < max && (
          <button type="button" onClick={() => onChange([...items, ''])} className={quiet}><Plus className="w-4 h-4" aria-hidden="true" /> เพิ่ม{name}</button>
        )}
      </div>
    </Field>
  );
}

type Row = { time: string; title: string };
/** What happens when. `children` sits before the add button (the ตี้ form lays the times out there) */
export function ScheduleField({ rows, onChange, error, hint, firstTime, children }: { rows: Row[]; onChange: (rows: Row[]) => void; error?: string; hint: string; firstTime: string; children?: React.ReactNode }) {
  const setRow = (index: number, next: Partial<Row>) => onChange(rows.map((row, i) => (i === index ? { ...row, ...next } : row)));
  return (
    <Field label="กำหนดการ" optional error={error} hint={hint}>
      <div className="space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="flex gap-2">
            <div className="w-24 shrink-0">
              <TimeInput ariaLabel={`เวลาของช่วงที่ ${index + 1}`} value={row.time} bad={Boolean(error) && Boolean(row.title.trim()) && !row.time} onChange={(time) => setRow(index, { time })} />
            </div>
            <div className="min-w-0 flex-1">
              <input aria-label={`สิ่งที่ทำในช่วงที่ ${index + 1}`} value={row.title} maxLength={80} onChange={(e) => setRow(index, { title: e.target.value })} placeholder="ช่วงนี้ทำอะไร" className={inputClass()} />
            </div>
            <button type="button" aria-label={`ลบช่วงที่ ${index + 1}`} onClick={() => onChange(rows.filter((_, i) => i !== index))} className={removeButton}><Trash2 className="w-4 h-4" aria-hidden="true" /></button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {children}
          {rows.length < 8 && (
            <button type="button" onClick={() => onChange([...rows, { time: rows.length ? '' : firstTime, title: '' }])} className={quiet}><Plus className="w-4 h-4" aria-hidden="true" /> เพิ่มช่วงเวลา</button>
          )}
        </div>
      </div>
    </Field>
  );
}

/**
 * The last step: the page as others will see it, a way back to each step, and what is not needed to send but people decide
 * by (owner 2026-12-04). `children` is what comes under the facts, folded at first.
 */
export function PagePreview({ label, image, posterFrom = 1.1, more, title, byline, facts, iconClass, children, edits, missing, goTo }: {
  label: string;
  image: string;
  posterFrom?: number;
  /** More photos, under the cover */
  more?: string[];
  title: string;
  byline?: string;
  facts: Array<{ icon: LucideIcon; text: string }>;
  iconClass: string;
  children: React.ReactNode;
  /** The name of the way back to each step */
  edits: string[];
  missing: Array<false | { text: string; step: number }>;
  goTo: (step: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const toAdd = missing.filter((item): item is { text: string; step: number } => Boolean(item));
  return (
    <>
      <article className="rounded-3xl border border-slate-200 overflow-hidden" aria-label={label}>
        <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden"><PosterPhoto src={image} posterFrom={posterFrom} alt="" /></div>
        {more && more.length > 0 && (
          <div className="grid grid-cols-4 gap-1 pt-1">
            {more.map((url) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={url} src={url} alt="" className="w-full aspect-square object-cover bg-slate-100" />
            ))}
          </div>
        )}
        <div className="p-5 space-y-4">
          <div>
            <h3 className="text-xl font-bold text-slate-900 leading-snug break-words">{title}</h3>
            {byline && <p className="mt-0.5 text-sm font-medium text-slate-600">{byline}</p>}
          </div>
          <ul className="space-y-2">
            {facts.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-sm font-medium text-slate-800">
                <Icon className={`mt-0.5 w-[18px] h-[18px] shrink-0 ${iconClass}`} aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
          <div className={`relative ${open ? '' : 'max-h-40 overflow-hidden'}`}>
            <div className="space-y-8" inert={!open}>{children}</div>
            {!open && <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white to-transparent" aria-hidden="true" />}
          </div>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${quiet} w-full`}>{open ? 'ย่อลง' : 'ดูทั้งหน้า'}</button>
        </div>
      </article>

      <nav aria-label="กลับไปแก้" className="flex flex-wrap gap-2">
        {edits.map((text, step) => <button key={text} type="button" onClick={() => goTo(step)} className={quiet}>{text}</button>)}
      </nav>

      <section className="rounded-2xl bg-slate-50 px-4 py-3">
        {toAdd.length === 0 ? (
          <p className="flex items-center gap-2 text-sm font-bold text-[#3F6B4C]"><Check className="w-5 h-5" aria-hidden="true" /> ครบทุกอย่างที่คนใช้ตัดสินใจแล้ว</p>
        ) : (
          <>
            <h3 className="text-sm font-bold text-slate-900">ส่งได้แล้ว เพิ่มอีกนิดจะน่าไปกว่านี้</h3>
            <ul className="divide-y divide-slate-200">
              {toAdd.map((item) => (
                <li key={item.text} className="flex items-center justify-between gap-3 text-sm font-medium text-slate-700">
                  {item.text}
                  <button type="button" aria-label={`เพิ่ม${item.text}`} onClick={() => goTo(item.step)} className="min-h-11 px-2 font-bold text-[#2563EB] hover:underline cursor-pointer">เพิ่ม</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
