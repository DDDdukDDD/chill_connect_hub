'use client';

import React, { useId } from 'react';
import { CalendarDays, Clock, MapPin, Plus, Ticket, Trash2 } from 'lucide-react';
import { DetailTable, ItineraryList } from '@/components/detail/DetailHero';
import { renderDescriptionContent } from '@/components/RichTextEditor';
import { formatThaiDateBE } from '@/lib/dateUtils';
import { FAIR_GOOD_FOR, FAIR_HALLS, FAIR_LIMITS, fairDateText, fairDescription, fairPriceText } from '@/lib/fairForm';
import { fairDetailsOf, placeOf, type StepProps } from './createState';
import { Chip, DateInput, Field, inputClass, TimeInput } from './fields';
import { LinesField, PagePreview, quiet, ScheduleField, StoryField } from './pieces';
import { PhotosField } from './PhotosField';
import { ChipsField } from './SpotSteps';
import { TeePlaceField } from './TeePlaceField';

/** The steps of an อีเวนต์ from an approved organizer or venue (BE-532) */

export function FairWhat({ form, patch, errors, onBusy, children }: StepProps & { onBusy: (busy: boolean) => void; /** The category tiles */ children: React.ReactNode }) {
  const uid = useId();
  return (
    <>
      <PhotosField label="โปสเตอร์หรือรูปของงาน" folder="fair" max={1} photos={form.photos} onChange={(photos) => patch({ photos })} onBusy={onBusy} error={errors.photos} hint="โปสเตอร์ทางการแสดงเต็มใบ ขนาดที่แนะนำ 1080 × 1350" />
      <Field label="ชื่องาน" htmlFor={`${uid}-title`} error={errors.title}>
        <input id={`${uid}-title`} data-autofocus value={form.title} maxLength={FAIR_LIMITS.titleMax} onChange={(e) => patch({ title: e.target.value })} placeholder="เช่น สัปดาห์หนังสือแห่งชาติ ครั้งที่ 54" className={inputClass(Boolean(errors.title))} />
      </Field>
      {children}
      <Field label="ผู้จัดงาน" htmlFor={`${uid}-organizer`} error={errors.organizer} hint="ชื่อองค์กรหรือทีมที่จัดงานนี้">
        <input id={`${uid}-organizer`} value={form.organizer} maxLength={80} onChange={(e) => patch({ organizer: e.target.value })} className={inputClass(Boolean(errors.organizer))} />
      </Field>
    </>
  );
}

export function FairWhereWhen({ form, patch, errors, minDate }: StepProps & { minDate: string }) {
  const uid = useId();
  const place = placeOf(form);
  const date = (key: 'startDate' | 'endDate', label: string, min: string) => (
    <Field label={label} htmlFor={`${uid}-${key}`} error={errors[key]} hint={form[key] ? formatThaiDateBE(form[key]) : undefined}>
      {/* A one-day อีเวนต์ is the usual one, so the last day starts as the first */}
      <DateInput id={`${uid}-${key}`} min={min} value={form[key]} bad={Boolean(errors[key])} onChange={(iso) => patch(key === 'startDate' && iso && (!form.endDate || form.endDate < iso) ? { startDate: iso, endDate: iso } : { [key]: iso })} />
    </Field>
  );
  return (
    <>
      <TeePlaceField
        value={place}
        near={form.province}
        startQuery={place ? '' : form.locationName}
        error={errors.locationName}
        hint={undefined}
        placeholder="ค้นหาสถานที่จัดงาน"
        onChange={(next) => patch(next
          ? { locationName: next.name, province: next.province, district: next.district, pin: next.pin, placeImage: next.image ?? '' }
          : { pin: null, placeImage: '' })}
      >
        <div className="-mt-2 flex flex-wrap gap-2">
          {FAIR_HALLS.map((hall) => (
            <button key={hall.name} type="button" onClick={() => patch({ locationName: hall.name, province: hall.province, district: hall.district, pin: { latitude: hall.latitude, longitude: hall.longitude }, placeImage: '' })} className={quiet}>{hall.short}</button>
          ))}
        </div>
      </TeePlaceField>
      {place && (
        <Field label="ฮอลล์ ชั้น หรือโซน" htmlFor={`${uid}-hall`} optional error={errors.hall}>
          <input id={`${uid}-hall`} value={form.hall} maxLength={60} onChange={(e) => patch({ hall: e.target.value })} placeholder="เช่น ฮอลล์ 5-7 ชั้น LG" className={inputClass(Boolean(errors.hall))} />
        </Field>
      )}
      {/* One under the other on a phone: two beside each other cut the year off */}
      <div className="grid sm:grid-cols-2 gap-x-3 gap-y-5">
        {date('startDate', 'วันเริ่ม', minDate)}
        {date('endDate', 'วันสิ้นสุด', form.startDate || minDate)}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="เปิดกี่โมง" htmlFor={`${uid}-open`} error={errors.startTime}><TimeInput id={`${uid}-open`} value={form.startTime} bad={Boolean(errors.startTime)} onChange={(startTime) => patch({ startTime })} /></Field>
        <Field label="ปิดกี่โมง" htmlFor={`${uid}-close`} error={errors.endTime}><TimeInput id={`${uid}-close`} value={form.endTime} bad={Boolean(errors.endTime)} onChange={(endTime) => patch({ endTime })} /></Field>
      </div>
      <p className="text-xs font-medium text-slate-600 leading-relaxed">แต่ละวันเปิดไม่เท่ากัน ใส่เวลาของวันแรก แล้วเล่าที่เหลือใน &ldquo;ข้อมูลการเข้างาน&rdquo; ขั้นถัดไป</p>
    </>
  );
}

const TICKET_MODES = [
  { id: 'free', label: 'เข้าฟรี' },
  { id: 'register', label: 'ฟรี ลงทะเบียนก่อน' },
  { id: 'paid', label: 'มีค่าบัตร' },
] as const;

export function FairStory({ form, patch, errors }: StepProps) {
  const uid = useId();
  const tickets = form.tickets;
  const setTicket = (index: number, next: Partial<{ name: string; amount: string }>) => patch({ ticketMode: form.ticketMode, tickets: tickets.map((ticket, i) => (i === index ? { ...ticket, ...next } : ticket)) });
  return (
    <>
      <StoryField label="งานนี้คืองานอะไร" value={form.description} onChange={(description) => patch({ description })} error={errors.description} min={FAIR_LIMITS.storyMin} max={FAIR_LIMITS.storyMax}
        placeholder="มีอะไรให้ดูให้ทำ มีกี่ร้านกี่โซน ต่างจากงานอื่นยังไง" start="เล่าสัก 3-4 ประโยค ให้คนที่ไม่เคยได้ยินชื่องานอยากไป" done="ยาวพอแล้ว อ่านอีกรอบว่าคนที่ไม่รู้จักงานนี้เห็นภาพไหม" />
      <LinesField label="ไฮไลต์ในงาน" name="ข้อ" items={form.highlights} onChange={(highlights) => patch({ highlights })} error={errors.highlights} hint={`อย่างน้อย ${FAIR_LIMITS.highlightsMin} อย่าง`} max={FAIR_LIMITS.highlightsMax} maxLength={FAIR_LIMITS.highlightMax}
        placeholders={['เช่น สำนักพิมพ์กว่า 400 บูธ', 'เช่น พบนักเขียนทุกวันเวลา 14:00']} />
      <ChipsField label="เหมาะกับใคร" options={FAIR_GOOD_FOR} value={form.goodForPicks} onChange={(goodForPicks) => patch({ goodForPicks })} error={errors.goodForPicks} hint="เลือกได้หลายข้อ เฉพาะที่เป็นจริง" />
      <Field label="ค่าเข้างาน" error={errors.ticketMode}>
        <div className="flex flex-wrap gap-2">
          {TICKET_MODES.map((mode) => <Chip key={mode.id} selected={form.ticketMode === mode.id} onClick={() => patch({ ticketMode: mode.id })}>{mode.label}</Chip>)}
        </div>
        {form.ticketMode === 'paid' && (
          <div className="mt-3 space-y-2">
            {tickets.map((ticket, index) => (
              <div key={index} className="flex items-center gap-2 text-sm font-bold text-slate-700">
                {tickets.length > 1 && (
                  <div className="min-w-0 flex-1"><input aria-label={`ชื่อบัตรแบบที่ ${index + 1}`} value={ticket.name} maxLength={40} onChange={(e) => setTicket(index, { name: e.target.value })} placeholder={index === 0 ? 'บัตรวันเดียว' : 'ชื่อบัตร'} className={inputClass(Boolean(errors.ticketMode) && !ticket.name.trim())} /></div>
                )}
                <div className="w-24 shrink-0"><input aria-label={`ราคาบัตรแบบที่ ${index + 1}`} inputMode="numeric" value={ticket.amount} maxLength={7} onChange={(e) => setTicket(index, { amount: e.target.value.replace(/[^\d,]/g, '') })} placeholder="150" className={`${inputClass(Boolean(errors.ticketMode) && !ticket.amount)} tabular-nums`} /></div>
                <span>บาท</span>
                {tickets.length > 1 && (
                  <button type="button" aria-label={`ลบบัตรแบบที่ ${index + 1}`} onClick={() => patch({ ticketMode: form.ticketMode, tickets: tickets.filter((_, i) => i !== index) })} className="w-9 h-11 shrink-0 rounded-2xl text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"><Trash2 className="w-4 h-4" aria-hidden="true" /></button>
                )}
              </div>
            ))}
            {tickets.length < FAIR_LIMITS.ticketsMax && (
              <button type="button" onClick={() => patch({ tickets: [...tickets, { name: '', amount: '' }] })} className={quiet}><Plus className="w-4 h-4" aria-hidden="true" /> {tickets.length > 1 ? 'เพิ่มบัตร' : 'มีบัตรหลายแบบ'}</button>
            )}
          </div>
        )}
      </Field>
      <Field label="เว็บไซต์หรือเพจของงาน" htmlFor={`${uid}-link`} error={errors.ticketUrl} hint="คนจะกดไปเช็กกับผู้จัดหรือจองบัตรจากลิงก์นี้">
        <input
          id={`${uid}-link`}
          type="url"
          value={form.ticketUrl}
          maxLength={300}
          placeholder="https://"
          onChange={(e) => patch({ ticketUrl: e.target.value })}
          onBlur={(e) => {
            const url = e.target.value.trim();
            if (url && !/^https?:\/\//i.test(url)) patch({ ticketUrl: `https://${url}` });
          }}
          className={inputClass(Boolean(errors.ticketUrl))}
        />
      </Field>
      <Field label="ข้อมูลการเข้างาน" htmlFor={`${uid}-entry`} optional error={errors.knowBefore} hint="บรรทัดละ 1 ข้อ">
        <textarea id={`${uid}-entry`} rows={3} value={form.knowBefore} maxLength={FAIR_LIMITS.extraMax} onChange={(e) => patch({ knowBefore: e.target.value })} placeholder="เช่น ลง MRT ศูนย์ฯ สิริกิติ์ ทางออก 3 หรือ เด็กสูงไม่เกิน 110 ซม. เข้าฟรี" className={inputClass(Boolean(errors.knowBefore))} />
      </Field>
      <ScheduleField rows={form.itinerary} onChange={(itinerary) => patch({ itinerary })} error={errors.itinerary} firstTime={form.startTime} hint="ช่วงสำคัญของงาน เช่น พิธีเปิดหรือการแสดง" />
    </>
  );
}

export function FairReview({ form, goTo }: { form: StepProps['form']; goTo: (step: number) => void }) {
  const details = fairDetailsOf(form);
  const itinerary = form.itinerary.filter((row) => row.title.trim() && row.time);
  return (
    <PagePreview
      label="หน้าอีเวนต์ที่คนอื่นจะเห็น"
      image={form.photos[0]?.url ?? ''}
      title={form.title.trim()}
      byline={`จัดโดย ${form.organizer.trim()}`}
      facts={[
        { icon: CalendarDays, text: fairDateText(form.startDate, form.endDate) },
        { icon: Clock, text: `${form.startTime} - ${form.endTime} น.` },
        { icon: MapPin, text: [form.locationName, details.hall, form.province].filter(Boolean).join(' · ') },
        { icon: Ticket, text: fairPriceText(details) },
      ]}
      iconClass="text-[#2563EB]"
      edits={['แก้ชื่อและโปสเตอร์', 'แก้วันและสถานที่', 'แก้เรื่องเล่าและบัตร']}
      missing={[
        !form.knowBefore.trim() && { text: 'ข้อมูลการเข้างาน', step: 2 },
        itinerary.length === 0 && { text: 'กำหนดการ', step: 2 },
      ]}
      goTo={goTo}
    >
      <div className="text-sm">{renderDescriptionContent(fairDescription(details))}</div>
      <ItineraryList items={itinerary} />
      <DetailTable title="สิ่งที่ควรทราบ" rows={[{ label: 'เว็บไซต์', value: <span className="break-all">{form.ticketUrl.trim()}</span> }]} />
    </PagePreview>
  );
}
