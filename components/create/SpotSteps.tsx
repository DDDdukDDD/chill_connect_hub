'use client';

import React, { useId } from 'react';
import { Camera, Clock, MapPin, Plus, Ticket, Trash2 } from 'lucide-react';
import { DetailTable } from '@/components/detail/DetailHero';
import { renderDescriptionContent } from '@/components/RichTextEditor';
import { SPOT_BEST_TIMES, SPOT_FACILITIES, SPOT_GOOD_FOR, SPOT_LIMITS, spotDescription, spotHoursProblem, spotHoursText, spotPriceText, WEEK, type SpotHoursRow } from '@/lib/spotForm';
import { travelModes } from '@/lib/spotFacilities';
import { placeOf, spotDetailsOf, type StepProps } from './createState';
import { Chip, Field, inputClass, TimeInput } from './fields';
import { LinesField, PagePreview, quiet, StoryField } from './pieces';
import { PhotosField } from './PhotosField';
import { TeePlaceField } from './TeePlaceField';

/**
 * The steps of "แนะนำสถานที่" (BE-532): each answer has its own place on the place page. People tap where a choice is enough
 * and write only what someone who has been there knows; the photos are theirs.
 */

export const toggled = (list: string[], item: string, max = 99) => (list.includes(item) ? list.filter((old) => old !== item) : [...list, item].slice(0, max));

export function ChipsField({ label, options, value, onChange, error, hint, optional, max }: { label: string; options: string[]; value: string[]; onChange: (next: string[]) => void; error?: string; hint?: string; optional?: boolean; max?: number }) {
  return (
    <Field label={label} error={error} hint={hint} optional={optional}>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => <Chip key={option} selected={value.includes(option)} onClick={() => onChange(toggled(value, option, max))}>{option}</Chip>)}
      </div>
    </Field>
  );
}

export function SpotWhere({ form, patch, errors, children }: StepProps & { /** The category tiles */ children: React.ReactNode }) {
  const uid = useId();
  const place = placeOf(form);
  return (
    <>
      <TeePlaceField
        isNewPlace
        value={place}
        near={form.province}
        startQuery={place ? '' : form.locationName}
        error={errors.locationName}
        hint="ที่ที่คุณไปมาแล้ว และคนทั่วไปเข้าได้"
        placeholder="พิมพ์ชื่อร้านหรือสถานที่"
        onChange={(next) => patch(next
          ? { locationName: next.name, title: next.name, province: next.province, district: next.district, pin: next.pin, placeImage: '' }
          : { pin: null, placeImage: '' })}
      >
        <p className="flex items-start gap-3 p-4 rounded-2xl bg-slate-50 text-sm font-medium text-slate-700 leading-relaxed">
          <Camera className="mt-0.5 w-5 h-5 shrink-0 text-slate-600" aria-hidden="true" />
          เตรียมรูปที่คุณถ่ายเองไว้สัก 3 รูป ขั้นถัดไปต้องใช้
        </p>
      </TeePlaceField>
      {place && (
        <>
          <Field label="ชื่อที่จะขึ้นบนเว็บ" htmlFor={`${uid}-title`} error={errors.title} hint="ใช้ชื่อที่ร้านใช้จริง มีสาขาให้ใส่ชื่อสาขา">
            <input id={`${uid}-title`} value={form.title} maxLength={SPOT_LIMITS.titleMax} onChange={(e) => patch({ title: e.target.value })} className={inputClass(Boolean(errors.title))} />
          </Field>
          <Field label="ย่าน เขต หรืออำเภอ" htmlFor={`${uid}-area`} error={errors.district} hint="ขึ้นบนการ์ดคู่กับจังหวัด">
            <input id={`${uid}-area`} value={form.district} maxLength={40} onChange={(e) => patch({ district: e.target.value })} className={inputClass(Boolean(errors.district))} />
          </Field>
        </>
      )}
      {children}
    </>
  );
}

export function SpotStory({ form, patch, errors, onBusy }: StepProps & { onBusy: (busy: boolean) => void }) {
  const uid = useId();
  return (
    <>
      <PhotosField label="รูปที่คุณถ่ายเอง" folder="spot" max={SPOT_LIMITS.photosMax} photos={form.photos} onChange={(photos) => patch({ photos })} onBusy={onBusy} error={errors.photos}
        hint="ให้เห็นทั้งบรรยากาศและมุมเด่น ไม่ใช้รูปจากเน็ตหรือภาพแคปหน้าจอ" />
      <StoryField label="ที่นี่เป็นแบบไหน" value={form.description} onChange={(description) => patch({ description })} error={errors.description} min={SPOT_LIMITS.storyMin} max={SPOT_LIMITS.storyMax}
        placeholder="บรรยากาศเป็นยังไง คนเยอะไหม อะไรทำให้คุณอยากกลับไปอีก" start="เล่าสัก 3-4 ประโยค เหมือนบอกเพื่อนที่ยังไม่เคยไป" done="ยาวพอแล้ว อ่านอีกรอบว่าคนที่ยังไม่เคยไปเห็นภาพไหม" />
      <LinesField label="ไปแล้วห้ามพลาด" name="ข้อ" items={form.highlights} onChange={(highlights) => patch({ highlights })} error={errors.highlights} hint={`อย่างน้อย ${SPOT_LIMITS.highlightsMin} อย่าง`} max={SPOT_LIMITS.highlightsMax} maxLength={SPOT_LIMITS.highlightMax}
        placeholders={['เช่น ชาอู่หลงจากไร่', 'เช่น ระเบียงที่เห็นทะเลหมอก']} />
      <ChipsField label="เหมาะกับใคร" options={SPOT_GOOD_FOR} value={form.goodForPicks} onChange={(goodForPicks) => patch({ goodForPicks })} error={errors.goodForPicks} hint="เลือกได้หลายข้อ เฉพาะที่เป็นจริง" />
      <Field label="ข้อควรรู้ก่อนไป" htmlFor={`${uid}-know`} optional error={errors.knowBefore} hint="บรรทัดละ 1 ข้อ">
        <textarea id={`${uid}-know`} rows={2} value={form.knowBefore} maxLength={SPOT_LIMITS.extraMax} onChange={(e) => patch({ knowBefore: e.target.value })} placeholder="เช่น เสาร์อาทิตย์ควรจองโต๊ะก่อน" className={inputClass(Boolean(errors.knowBefore))} />
      </Field>
    </>
  );
}

const PRICE_MODES = [
  { id: 'free', label: 'เข้าฟรี' },
  { id: 'entry', label: 'มีค่าเข้า' },
  { id: 'spend', label: 'จ่ายตามที่สั่ง' },
] as const;

export function SpotPractical({ form, patch, errors }: StepProps) {
  const uid = useId();
  const setRow = (index: number, next: Partial<SpotHoursRow>) => patch({ hours: form.hours.map((row, i) => (i === index ? { ...row, ...next } : row)) });
  const free = WEEK.map((day) => day.id).filter((day) => !form.hours.some((row) => row.days.includes(day)));
  const isReady = !spotHoursProblem(form);
  return (
    <>
      <Field label="เปิดเมื่อไหร่" error={errors.hours}>
        <div className="space-y-3">
          <Chip selected={form.allDay} onClick={() => patch({ allDay: !form.allDay })}>เปิดตลอด 24 ชั่วโมง</Chip>
          {!form.allDay && form.hours.map((row, index) => (
            <div key={index} className="p-4 rounded-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {WEEK.map((day) => <Chip key={day.id} selected={row.days.includes(day.id)} onClick={() => setRow(index, { days: row.days.includes(day.id) ? row.days.filter((item) => item !== day.id) : [...row.days, day.id] })}>{day.label}</Chip>)}
                  {index === 0 && row.days.length < 7 && form.hours.length === 1 && (
                    <button type="button" onClick={() => setRow(index, { days: WEEK.map((day) => day.id) })} className="min-h-9 px-2 text-sm font-bold text-[#2563EB] hover:underline cursor-pointer">ทุกวัน</button>
                  )}
                </div>
                {form.hours.length > 1 && (
                  <button type="button" aria-label={`ลบเวลาชุดที่ ${index + 1}`} onClick={() => patch({ hours: form.hours.filter((_, i) => i !== index) })} className="w-11 h-11 shrink-0 rounded-2xl text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"><Trash2 className="w-4 h-4" aria-hidden="true" /></button>
                )}
              </div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
                <div className="w-28"><TimeInput ariaLabel={`เวลาเปิด ชุดที่ ${index + 1}`} value={row.open} bad={Boolean(errors.hours) && !row.open} onChange={(open) => setRow(index, { open })} /></div>
                <span>ถึง</span>
                <div className="w-28"><TimeInput ariaLabel={`เวลาปิด ชุดที่ ${index + 1}`} value={row.close} bad={Boolean(errors.hours) && !row.close} onChange={(close) => setRow(index, { close })} /></div>
              </div>
            </div>
          ))}
          {!form.allDay && form.hours.length < SPOT_LIMITS.hoursMax && Boolean(form.hours[0]?.open && form.hours[0]?.close) && (
            <button type="button" onClick={() => patch({ hours: [...form.hours, { days: free, open: '', close: '' }] })} className={quiet}><Plus className="w-4 h-4" aria-hidden="true" /> วันอื่นเปิดคนละเวลา</button>
          )}
          {isReady && <p aria-live="polite" className="px-4 py-3 rounded-2xl bg-slate-50 text-sm font-bold text-slate-900">{spotHoursText(form)}</p>}
        </div>
      </Field>

      <Field label="ค่าใช้จ่าย" error={errors.spotPrice}>
        <div className="flex flex-wrap gap-2">
          {PRICE_MODES.map((mode) => <Chip key={mode.id} selected={form.spotPrice === mode.id} onClick={() => patch({ spotPrice: mode.id })}>{mode.label}</Chip>)}
        </div>
        {(form.spotPrice === 'entry' || form.spotPrice === 'spend') && (
          <div className="mt-3 flex items-center gap-2 text-sm font-bold text-slate-700">
            <span>{form.spotPrice === 'entry' ? 'ค่าเข้า' : 'ประมาณ'}</span>
            <div className="w-32">
              <input aria-label="จำนวนเงิน" value={form.priceAmount} maxLength={15} onChange={(e) => patch({ spotPrice: form.spotPrice, priceAmount: e.target.value.replace(/[^\d,\s-]/g, '') })} placeholder={form.spotPrice === 'entry' ? '50' : '80-150'} className={`${inputClass(Boolean(errors.spotPrice))} tabular-nums`} />
            </div>
            <span>บาทต่อคน</span>
          </div>
        )}
      </Field>

      <ChipsField label="ไปช่วงไหนดี" options={SPOT_BEST_TIMES} value={form.bestTimes} onChange={(bestTimes) => patch({ bestTimes })} optional hint="เลือกได้ 3 ข้อ" max={3} />
      <ChipsField label="มีอะไรบ้าง" options={SPOT_FACILITIES} value={form.facilities} onChange={(facilities) => patch({ facilities })} optional />
      <Field label="มายังไง" htmlFor={`${uid}-way`} optional error={errors.transportation}>
        <input id={`${uid}-way`} value={form.transportation} maxLength={120} onChange={(e) => patch({ transportation: e.target.value })} placeholder="เช่น ลง BTS อารีย์ ทางออก 3 เดิน 5 นาที" className={inputClass(Boolean(errors.transportation))} />
      </Field>
    </>
  );
}

export function SpotReview({ form, goTo }: { form: Form; goTo: (step: number) => void }) {
  const details = spotDetailsOf(form);
  return (
    <PagePreview
      label="หน้าสถานที่ที่คนอื่นจะเห็น"
      image={form.photos[0]?.url ?? ''}
      posterFrom={Infinity}
      more={form.photos.slice(1).map((photo) => photo.url)}
      title={form.title.trim()}
      facts={[
        { icon: Clock, text: spotHoursText(details) },
        { icon: MapPin, text: [form.district.trim(), form.province].filter(Boolean).join(', ') },
        { icon: Ticket, text: spotPriceText(details) },
      ]}
      iconClass="text-[#3F6B4C]"
      edits={['แก้ชื่อและที่ตั้ง', 'แก้รูปและเรื่องเล่า', 'แก้เวลาและราคา']}
      missing={[
        form.photos.length < 3 && { text: 'รูปให้ครบ 3 รูป', step: 1 },
        form.bestTimes.length === 0 && { text: 'ไปช่วงไหนดี', step: 2 },
        form.facilities.length === 0 && { text: 'มีอะไรบ้าง', step: 2 },
        !form.transportation.trim() && { text: 'มายังไง', step: 2 },
      ]}
      goTo={goTo}
    >
      <div className="text-sm">{renderDescriptionContent(spotDescription(details))}</div>
      <DetailTable
        title="สิ่งที่ควรทราบ"
        rows={[
          { label: 'ช่วงที่ดีที่สุด', value: details.bestTime.join(' · ') },
          { label: 'จุดเด่น', value: details.highlights.join(' · ') },
          { label: 'การเดินทาง', value: travelModes(details.transitInfo) },
          { label: 'สิ่งอำนวยความสะดวก', value: details.facilities.join(' · ') },
        ]}
      />
    </PagePreview>
  );
}
type Form = StepProps['form'];
