'use client';

import React, { useId, useState } from 'react';
import { Award, CalendarDays, Repeat, Zap } from 'lucide-react';
import { CHALLENGE_IDEAS } from '@/data/challengeIdeas';
import { isoAfter } from '@/lib/fairForm';
import { questDateRange } from '@/lib/questDisplay';
import { QUEST_LIMITS, questObjectiveMin, questStepsMin } from '@/lib/questForm';
import type { StepProps } from './createState';
import { Chip, DateInput, Field, inputClass, Segmented } from './fields';
import { LinesField, PagePreview, StoryField } from './pieces';

/** The one step of a challenge and its preview (BE-532). An idea fills all of it, so a private one is two taps from starting */

const PERIODS = [{ days: 7, label: '1 สัปดาห์' }, { days: 30, label: '1 เดือน' }, { days: 90, label: '3 เดือน' }];
const round = 'w-12 h-12 rounded-2xl bg-slate-100 hover:bg-slate-200 disabled:text-slate-300 text-slate-700 text-xl font-bold cursor-pointer disabled:cursor-not-allowed';

export function QuestWhat({ form, patch, errors, firstDay, ideas, category, cover, staff }: StepProps & {
  /** The day a period of "1 เดือน" starts: today, or after the team's check */
  firstDay: string;
  ideas: React.ReactNode;
  category: React.ReactNode;
  cover: React.ReactNode;
  /** Staff set the points and what counts */
  staff?: React.ReactNode;
}) {
  const uid = useId();
  const isPublic = form.audience === 'public';
  const picked = PERIODS.find((period) => form.startDate === firstDay && form.endDate === isoAfter(firstDay, period.days - 1));
  const [own, setOwn] = useState(false);
  const isOwn = own || Boolean(form.startDate && !picked);
  const badges = [...new Set(CHALLENGE_IDEAS.filter((idea) => idea.category === form.category).map((idea) => idea.badgeLabel))];
  return (
    <>
      {ideas}
      <Field label="ชื่อชาเลนจ์" htmlFor={`${uid}-title`} error={errors.title}>
        <input id={`${uid}-title`} data-autofocus value={form.title} maxLength={QUEST_LIMITS.titleMax} onChange={(e) => patch({ title: e.target.value })} placeholder="เช่น ตะลุย 3 คาเฟ่ย่านอารีย์" className={inputClass(Boolean(errors.title))} />
      </Field>
      {category}
      <Field label="ทำกี่ครั้งจึงสำเร็จ" error={errors.total}>
        <div className="flex items-center gap-3">
          <button type="button" aria-label="ลดจำนวนครั้ง" disabled={form.total <= 1} onClick={() => patch({ total: form.total - 1 })} className={round}>−</button>
          <div className="w-24"><input aria-label="จำนวนครั้ง" inputMode="numeric" value={form.total || ''} maxLength={3} onChange={(e) => patch({ total: Number(e.target.value.replace(/\D/g, '')) })} className={`${inputClass(Boolean(errors.total))} text-center tabular-nums`} /></div>
          <button type="button" aria-label="เพิ่มจำนวนครั้ง" disabled={form.total >= QUEST_LIMITS.totalMax} onClick={() => patch({ total: form.total + 1 })} className={round}>+</button>
          <span className="text-sm font-bold text-slate-700">ครั้ง</span>
        </div>
      </Field>
      <Field label="ทำในเวลาเท่าไหร่" error={isOwn ? undefined : errors.startDate ?? errors.endDate} hint={isPublic ? 'เริ่มนับอีก 3 วัน เผื่อเวลาทีมงานตรวจ' : undefined}>
        <div className="flex flex-wrap gap-2">
          {PERIODS.map((period) => <Chip key={period.days} selected={!isOwn && picked === period} onClick={() => { setOwn(false); patch({ startDate: firstDay, endDate: isoAfter(firstDay, period.days - 1) }); }}>{period.label}</Chip>)}
          <Chip selected={isOwn} onClick={() => setOwn(true)}>เลือกวันเอง</Chip>
        </div>
      </Field>
      {isOwn && (
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="วันเริ่ม" htmlFor={`${uid}-start`} error={errors.startDate}><DateInput id={`${uid}-start`} min={firstDay} value={form.startDate} bad={Boolean(errors.startDate)} onChange={(startDate) => patch({ startDate })} /></Field>
          <Field label="วันสิ้นสุด" htmlFor={`${uid}-end`} error={errors.endDate}><DateInput id={`${uid}-end`} min={form.startDate || firstDay} value={form.endDate} bad={Boolean(errors.endDate)} onChange={(endDate) => patch({ endDate })} /></Field>
        </div>
      )}
      <StoryField label="ทำไมถึงน่าทำ" rows={3} value={form.objective} onChange={(objective) => patch({ objective })} error={errors.objective} min={questObjectiveMin(form.audience)} max={QUEST_LIMITS.objectiveMax}
        placeholder="เช่น ได้ลองร้านเล็กๆ ที่เดินผ่านทุกวันแต่ไม่เคยเข้า และรู้จักย่านนี้มากขึ้น" start="เล่าสั้นๆ ให้คนอยากทำตาม" done="ยาวพอแล้ว" />
      <LinesField label="ทำแบบนี้" name="ข้อ" numbered items={form.steps} onChange={(steps) => patch({ steps })} error={errors.steps} hint={`สิ่งที่ทำใน 1 ครั้ง อย่างน้อย ${questStepsMin(form.audience)} ข้อ`} max={QUEST_LIMITS.stepsMax} maxLength={QUEST_LIMITS.stepMax}
        placeholders={['เช่น เลือกร้านที่ยังไม่เคยไป', 'เช่น สั่งเมนูที่ร้านแนะนำ']} />
      {isPublic && !staff && (
        <Field label="โพสต์ต้องใส่ชื่อสถานที่ไหม" hint="ระบบนับให้จากโพสต์ที่ทำในหน้าชาเลนจ์นี้">
          <Segmented label="โพสต์ต้องใส่ชื่อสถานที่ไหม" value={form.withPlace ? 'yes' : 'no'} onChange={(value) => patch({ withPlace: value === 'yes' })} options={[{ id: 'no', label: 'ไม่ต้อง' }, { id: 'yes', label: 'ต้องใส่' }]} />
        </Field>
      )}
      <Field label="ชื่อเหรียญที่จะได้รับ" htmlFor={`${uid}-badge`} error={errors.badgeLabel}>
        <input id={`${uid}-badge`} value={form.badgeLabel} maxLength={QUEST_LIMITS.badgeMax} onChange={(e) => patch({ badgeLabel: e.target.value })} placeholder="เช่น นักสำรวจกาแฟ" className={inputClass(Boolean(errors.badgeLabel))} />
        {badges.length > 0 && !form.badgeLabel && (
          <div className="mt-2 flex flex-wrap gap-2">{badges.map((badge) => <Chip key={badge} selected={false} onClick={() => patch({ badgeLabel: badge })}>{badge}</Chip>)}</div>
        )}
      </Field>
      {staff}
      {cover}
    </>
  );
}

export function QuestReview({ form, isOwnPhoto, creator, points, goTo }: { form: StepProps['form']; isOwnPhoto: boolean; creator: string; points: number; goTo: (step: number) => void }) {
  const steps = form.steps.map((step) => step.trim()).filter(Boolean);
  return (
    <PagePreview
      label="หน้าชาเลนจ์"
      image={form.image}
      title={form.title.trim()}
      byline={`สร้างโดย ${creator}`}
      facts={[
        { icon: Repeat, text: `ทำให้ครบ ${form.total} ครั้ง` },
        { icon: CalendarDays, text: questDateRange(form) },
        { icon: Award, text: `เหรียญ ${form.badgeLabel.trim()}` },
        ...(points > 0 ? [{ icon: Zap, text: `+${points.toLocaleString()} XP` }] : []),
      ]}
      iconClass="text-[#7C3AED]"
      edits={['แก้ชาเลนจ์']}
      missing={[!isOwnPhoto && { text: 'รูปปกของคุณเอง', step: 0 }]}
      goTo={goTo}
    >
      <p className="text-sm font-medium text-slate-700 leading-relaxed">{form.objective.trim()}</p>
      <section className="space-y-3">
        <h2 className="text-xl font-bold text-slate-900 tracking-tight">ทำแบบนี้</h2>
        <ol className="space-y-2">
          {steps.map((step, index) => (
            <li key={index} className="flex items-start gap-3 text-sm font-medium text-slate-700 leading-relaxed">
              <span className="w-6 h-6 shrink-0 rounded-full bg-[#F5F3FF] text-[#5B21B6] text-xs font-bold flex items-center justify-center tabular-nums" aria-hidden="true">{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      </section>
    </PagePreview>
  );
}
