'use client';

import React, { useId, useState } from 'react';
import { CalendarDays, CalendarX, Clock, MapPin, Plus, Users, Video, Wallet } from 'lucide-react';
import type { Form } from '@/components/CreateEventModal';
import { DetailTable, ItineraryList } from '@/components/detail/DetailHero';
import { renderDescriptionContent } from '@/components/RichTextEditor';
import type { DayOfWeek } from '@/data/mockData';
import { formatThaiDateBE } from '@/lib/dateUtils';
import { TEE_LIMITS, teeDescription, teeQuestions } from '@/lib/teeForm';
import { Chip, DateInput, Field, inputClass, Segmented } from './fields';
import { PagePreview, quiet, ScheduleField, StoryField } from './pieces';
import { TeePlaceField, type TeePlace } from './TeePlaceField';
import { addMinutes, bringOptions, COST_MODES, exampleOf, minutesBetween, scheduleFrame, startTimes, suitsOf, teeDetailsOf, teePrice, type TeeErrors } from './teeState';

/**
 * Steps 2 to 4 of the ตี้ form (BE-530, owner 2026-12-04: easy to fill in, and good enough for our pages). Each question
 * has its own place on the ตี้ page; people tap where a choice is enough and write only what nobody else knows. Nothing
 * is ticked or written for them, except by an idea they picked.
 */
interface TeeStepProps {
  form: Form;
  /** Writes several answers at once and clears their errors */
  patch: (next: Partial<Form>) => void;
  errors: TeeErrors;
}

export const CANCEL_OPTIONS = [
  { id: 'free_anytime', label: 'ยกเลิกได้ตลอด' },
  { id: 'free_24h', label: 'ยกเลิกได้ก่อน 24 ชั่วโมง' },
  { id: 'free_48h', label: 'ยกเลิกได้ก่อน 48 ชั่วโมง' },
  { id: 'chat_notice', label: 'แจ้งในแชตกลุ่มก่อน' },
] as const;

const DAYS: Array<{ id: DayOfWeek; label: string }> = [
  { id: 'MO', label: 'จ.' }, { id: 'TU', label: 'อ.' }, { id: 'WE', label: 'พ.' }, { id: 'TH', label: 'พฤ.' },
  { id: 'FR', label: 'ศ.' }, { id: 'SA', label: 'ส.' }, { id: 'SU', label: 'อา.' },
];
const WEEKDAY = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const AGES = ['18-25 ปี', '20-30 ปี', '25-35 ปี', '30-45 ปี', '45 ปีขึ้นไป'];
const QUARTERS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
const LENGTHS = [60, 120, 180, 240];
const pillSelect = (on: boolean) =>
  `h-11 pl-3.5 pr-2 rounded-full border text-base sm:text-sm font-bold cursor-pointer ${on ? 'bg-blue-50 border-[#2563EB] text-[#1D4ED8]' : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'}`;

const dayLabel = (iso: string) => `${WEEKDAY[new Date(`${iso}T00:00:00Z`).getUTCDay()]} ${formatThaiDateBE(iso).replace(/ \d{4}$/, '')}`;
/** The next four Saturdays and Sundays that can be picked */
function weekendsFrom(minDate: string): string[] {
  const days: string[] = [];
  for (const day = new Date(`${minDate}T00:00:00Z`); days.length < 4; day.setUTCDate(day.getUTCDate() + 1)) {
    if (day.getUTCDay() % 6 === 0) days.push(day.toISOString().slice(0, 10));
  }
  return days;
}

/* ---------- where and when ---------- */

export function TeeWhereWhen({ form, patch, errors, minDate, maxDate, platforms }: TeeStepProps & { minDate: string; maxDate: string; platforms: Array<{ id: string; label: string }> }) {
  const uid = useId();
  const weekends = weekendsFrom(minDate);
  const [calendar, setCalendar] = useState(false);
  const otherDay = calendar || Boolean(form.date && !weekends.includes(form.date));
  const place: TeePlace | null = form.pin
    ? { name: form.locationName, placeId: form.placeId || undefined, province: form.province, district: form.district, pin: form.pin, image: form.placeImage || undefined }
    : null;
  const times = startTimes(form.lifestyleCategory, form.category);
  const length = minutesBetween(form.startTime, form.endTime);
  const otherLength = length > 0 && !LENGTHS.includes(length);
  // Moving the start keeps how long it lasts
  const pickStart = (startTime: string) => patch({ startTime, endTime: startTime && length ? addMinutes(startTime, length) : '' });
  const summary = [
    form.scheduleType === 'single' ? (form.date ? dayLabel(form.date) : '') : DAYS.filter((day) => form.days.includes(day.id)).map((day) => day.label).join(' '),
    form.startTime && form.endTime ? `${form.startTime} ถึง ${form.endTime}${form.endTime <= form.startTime ? ' (วันถัดไป)' : ''}` : '',
  ].filter(Boolean).join(' · ');

  return (
    <>
      <Segmented label="เจอกันที่ไหน" value={form.locationType} onChange={(locationType) => patch({ locationType })} options={[{ id: 'physical', label: 'นัดเจอกัน' }, { id: 'online', label: 'ออนไลน์' }]} />
      {form.locationType === 'online' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="คุยกันผ่าน" htmlFor={`${uid}-platform`}>
            <select id={`${uid}-platform`} value={form.onlinePlatform} onChange={(e) => patch({ onlinePlatform: e.target.value })} className={inputClass()}>
              {platforms.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </Field>
          <Field label="ลิงก์ห้อง" htmlFor={`${uid}-url`} optional error={errors.onlineJoinUrl} hint="เห็นเฉพาะคนที่เข้าร่วม ส่งทีหลังในแชตกลุ่มก็ได้">
            <input
              id={`${uid}-url`}
              type="url"
              value={form.onlineJoinUrl}
              maxLength={300}
              placeholder="https://"
              onChange={(e) => patch({ onlineJoinUrl: e.target.value })}
              onBlur={(e) => {
                const url = e.target.value.trim();
                if (url && !/^https?:\/\//i.test(url)) patch({ onlineJoinUrl: `https://${url}` });
              }}
              className={inputClass(Boolean(errors.onlineJoinUrl))}
            />
          </Field>
        </div>
      ) : (
        <>
          <TeePlaceField
            value={place}
            near={form.province}
            startQuery={place ? '' : form.locationName}
            error={errors.locationName}
            onChange={(next) => patch(next
              ? { locationName: next.name, placeId: next.placeId ?? '', province: next.province, district: next.district, pin: next.pin, placeImage: next.image ?? '' }
              : { pin: null, placeId: '', placeImage: '' })}
          />
          {place && (
            <>
              <Field label="ย่านที่คนรู้จัก" htmlFor={`${uid}-area`} error={errors.district} hint="ขึ้นบนการ์ดคู่กับวันที่ แก้เป็นชื่อที่คนเรียกกันได้ เช่น อารีย์ นิมมาน">
                <input id={`${uid}-area`} value={form.district} maxLength={40} onChange={(e) => patch({ district: e.target.value })} className={inputClass(Boolean(errors.district))} />
              </Field>
              <Field label="จุดนัดพบ" htmlFor={`${uid}-meet`} error={errors.meetingPoint} hint="บอกทางเข้า ป้าย หรือร้านที่เห็นชัด คนที่ยังไม่รู้จักกันจะได้หากันเจอ">
                <input id={`${uid}-meet`} value={form.meetingPoint} maxLength={100} onChange={(e) => patch({ meetingPoint: e.target.value })} placeholder="เช่น หน้าทางเข้าฝั่ง MRT ทางออก 3" className={inputClass(Boolean(errors.meetingPoint))} />
              </Field>
              <Field label="มายังไง" htmlFor={`${uid}-way`} optional error={errors.transportation}>
                <input id={`${uid}-way`} value={form.transportation} maxLength={120} onChange={(e) => patch({ transportation: e.target.value })} placeholder="เช่น ลง MRT เดิน 3 นาที มีที่จอดรถ" className={inputClass(Boolean(errors.transportation))} />
              </Field>
            </>
          )}
        </>
      )}

      <Field label="วันไหน" error={errors.date ?? errors.days}>
        <div className="space-y-3">
          <Segmented label="จัดกี่ครั้ง" value={form.scheduleType} onChange={(scheduleType) => patch({ scheduleType, date: form.date, days: form.days })} options={[{ id: 'single', label: 'ครั้งเดียว' }, { id: 'recurring', label: 'จัดเป็นประจำ' }]} />
          {form.scheduleType === 'single' ? (
            <>
              <div className="flex flex-wrap gap-2">
                {weekends.map((day) => <Chip key={day} selected={form.date === day && !calendar} onClick={() => { patch({ date: day }); setCalendar(false); }}>{dayLabel(day)}</Chip>)}
                <Chip selected={otherDay} onClick={() => setCalendar(true)}>วันอื่น</Chip>
              </div>
              {otherDay && <DateInput id={`${uid}-date`} min={minDate} max={maxDate} value={form.date} bad={Boolean(errors.date)} onChange={(date) => patch({ date })} />}
            </>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {DAYS.map((day) => <Chip key={day.id} selected={form.days.includes(day.id)} onClick={() => patch({ days: form.days.includes(day.id) ? form.days.filter((value) => value !== day.id) : [...form.days, day.id] })}>{day.label}</Chip>)}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="ความถี่" htmlFor={`${uid}-freq`}>
                  <select id={`${uid}-freq`} value={form.frequency} onChange={(e) => patch({ frequency: e.target.value as Form['frequency'] })} className={inputClass()}>
                    <option value="weekly">ทุกสัปดาห์</option>
                    <option value="biweekly">สัปดาห์เว้นสัปดาห์</option>
                    <option value="monthly">เดือนละครั้ง</option>
                  </select>
                </Field>
                <Field label="จัดถึงวันที่" htmlFor={`${uid}-until`} optional>
                  <DateInput id={`${uid}-until`} min={minDate} value={form.repeatUntil} onChange={(repeatUntil) => patch({ repeatUntil })} />
                </Field>
              </div>
            </>
          )}
        </div>
      </Field>

      <Field label="เริ่มกี่โมง" error={errors.startTime}>
        <div className="flex flex-wrap gap-2">
          {times.map((time) => <Chip key={time} selected={form.startTime === time} onClick={() => pickStart(time)}>{time}</Chip>)}
          <select aria-label="เวลาเริ่มอื่น" value={times.includes(form.startTime) ? '' : form.startTime} onChange={(e) => pickStart(e.target.value)} className={pillSelect(Boolean(form.startTime) && !times.includes(form.startTime))}>
            <option value="">เวลาอื่น</option>
            {QUARTERS.map((time) => <option key={time} value={time}>{time}</option>)}
          </select>
        </div>
      </Field>
      {form.startTime && (
        <Field label="นานแค่ไหน" error={errors.endTime}>
          <div className="flex flex-wrap gap-2">
            {LENGTHS.map((minutes) => <Chip key={minutes} selected={length === minutes} onClick={() => patch({ endTime: addMinutes(form.startTime, minutes) })}>{minutes / 60} ชม.</Chip>)}
            <select aria-label="เวลาเลิกอื่น" value={otherLength ? form.endTime : ''} onChange={(e) => patch({ endTime: e.target.value })} className={pillSelect(otherLength)}>
              <option value="">เลิกเวลาอื่น</option>
              {/* Every quarter of an hour up to the same time the next day */}
              {QUARTERS.slice(1).map((_, i) => addMinutes(form.startTime, (i + 1) * 15)).map((time) => <option key={time} value={time}>เลิก {time}</option>)}
            </select>
          </div>
        </Field>
      )}
      {summary && <p aria-live="polite" className="px-4 py-3 rounded-2xl bg-slate-50 text-sm font-bold text-slate-900">{summary}</p>}
    </>
  );
}

/* ---------- the story ---------- */

type Suit = 'isSoloFriendly' | 'isBeginnerFriendly' | 'isIntrovertFriendly' | 'canBringFriend' | 'isEnglishFriendly' | 'isPetFriendly' | 'isKidFriendly';
const SUITS: Array<{ key: Suit; label: string; inPerson?: boolean }> = [
  { key: 'isSoloFriendly', label: 'มาคนเดียวได้', inPerson: true },
  { key: 'isBeginnerFriendly', label: 'มือใหม่มาได้' },
  { key: 'isIntrovertFriendly', label: 'สายอินโทรเวิร์ตมาได้' },
  { key: 'canBringFriend', label: 'พาเพื่อนมาได้' },
  { key: 'isPetFriendly', label: 'พาสัตว์เลี้ยงมาได้', inPerson: true },
  { key: 'isKidFriendly', label: 'พาเด็กมาได้', inPerson: true },
  { key: 'isEnglishFriendly', label: 'ใช้ภาษาอังกฤษได้' },
];

export function TeeStory({ form, patch, errors }: TeeStepProps) {
  const uid = useId();
  const [bring, setBring] = useState('');
  const online = form.locationType === 'online';
  const example = exampleOf(form.lifestyleCategory);
  const addBring = () => {
    const item = bring.trim();
    if (item && !form.whatToBring.includes(item)) patch({ whatToBring: [...form.whatToBring, item].slice(0, 8) });
    setBring('');
  };
  const extra = (key: 'takeaway' | 'goodFor' | 'knowBefore', label: string, placeholder: string, hint?: string) => (
    <Field label={label} htmlFor={`${uid}-${key}`} optional error={errors[key]} hint={hint}>
      <textarea id={`${uid}-${key}`} rows={key === 'goodFor' ? 3 : 2} value={form[key]} maxLength={TEE_LIMITS.extraMax} onChange={(e) => patch({ [key]: e.target.value })} placeholder={placeholder} className={inputClass(Boolean(errors[key]))} />
    </Field>
  );

  return (
    <>
      <StoryField label="ไปทำอะไรกันบ้าง" value={form.description} onChange={(description) => patch({ description })} error={errors.description} min={TEE_LIMITS.overviewMin} max={TEE_LIMITS.overviewMax}
        placeholder="เริ่มยังไง ทำอะไรด้วยกัน บรรยากาศแบบไหน จบที่ไหน" start="เล่าสัก 2-3 ประโยค เหมือนชวนเพื่อนในแชต" />
      {example && form.description !== example.overview && (
        <details className="!mt-1">
          <summary className="inline-flex items-center min-h-11 text-sm font-bold text-[#2563EB] hover:underline cursor-pointer list-none [&::-webkit-details-marker]:hidden">ดูตัวอย่างของหมวดนี้</summary>
          <div className="p-4 rounded-2xl bg-[#FFF4EE] text-sm font-medium text-slate-700 leading-relaxed">
            <p className="font-bold text-slate-900 mb-1">{example.title}</p>
            <p>{example.overview}</p>
          </div>
        </details>
      )}

      {teeQuestions(form.lifestyleCategory).map((question) => (
        <Field key={question.id} label={question.ask} error={errors.answers && !question.options.includes(form.answers[question.id]) ? 'เลือก 1 ข้อ' : undefined}>
          <div className="flex flex-wrap gap-2">
            {question.options.map((option) => <Chip key={option} selected={form.answers[question.id] === option} onClick={() => patch({ answers: { ...form.answers, [question.id]: option } })}>{option}</Chip>)}
          </div>
        </Field>
      ))}

      <Field label="เหมาะกับใคร" error={errors.isSoloFriendly} hint="เลือกได้หลายข้อ เฉพาะที่เป็นจริง">
        <div className="flex flex-wrap gap-2">
          {SUITS.filter((suit) => !suit.inPerson || !online).map(({ key, label }) => (
            // The error of the whole row sits on isSoloFriendly, so that key goes along to clear it
            <Chip key={key} selected={form[key]} onClick={() => patch({ isSoloFriendly: form.isSoloFriendly, [key]: !form[key] })}>{label}</Chip>
          ))}
        </div>
      </Field>

      <Field label="ค่าใช้จ่ายต่อคน" error={errors.costMode}>
        <div className="flex flex-wrap gap-2">
          {COST_MODES.map((mode) => <Chip key={mode.id} selected={form.costMode === mode.id} onClick={() => patch({ costMode: mode.id })}>{mode.label}</Chip>)}
        </div>
        {form.costMode !== '' && form.costMode !== 'free' && (
          <div className="mt-3 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
              <span>ประมาณ</span>
              <div className="w-36">
                <input aria-label="จำนวนเงินต่อคน" value={form.costAmount} maxLength={15} onChange={(e) => patch({ costMode: form.costMode, costAmount: e.target.value.replace(/[^\d,\s-]/g, '') })} placeholder="150-200" className={`${inputClass(Boolean(errors.costMode))} tabular-nums`} />
              </div>
              <span>บาท</span>
            </div>
            {form.costMode === 'fixed' && <input aria-label="เป็นค่าอะไร" value={form.costFor} maxLength={30} onChange={(e) => patch({ costMode: form.costMode, costFor: e.target.value })} placeholder="เป็นค่าอะไร เช่น ค่าอุปกรณ์และสถานที่" className={inputClass(Boolean(errors.costMode))} />}
          </div>
        )}
      </Field>

      <Field label="รับกี่คน" error={errors.maxParticipants} hint="ไม่รวมตัวคุณ 2 ถึง 15 คน">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="ลดจำนวนคน" disabled={form.maxParticipants <= 2} onClick={() => patch({ maxParticipants: form.maxParticipants - 1 })} className="w-12 h-12 rounded-2xl bg-slate-100 hover:bg-slate-200 disabled:text-slate-300 text-slate-700 text-xl font-bold cursor-pointer disabled:cursor-not-allowed">−</button>
          <output aria-live="polite" className="min-w-16 text-center text-base font-bold text-slate-900 tabular-nums">{form.maxParticipants} คน</output>
          <button type="button" aria-label="เพิ่มจำนวนคน" disabled={form.maxParticipants >= 15} onClick={() => patch({ maxParticipants: form.maxParticipants + 1 })} className="w-12 h-12 rounded-2xl bg-slate-100 hover:bg-slate-200 disabled:text-slate-300 text-slate-700 text-xl font-bold cursor-pointer disabled:cursor-not-allowed">+</button>
        </div>
      </Field>

      <ScheduleField rows={form.itinerary} onChange={(itinerary) => patch({ itinerary })} error={errors.itinerary} firstTime={form.startTime} hint={form.itinerary.length ? 'ช่วงที่ไม่ได้เขียนจะไม่แสดงในหน้าตี้' : 'ช่วงไหนทำอะไร คนจะวางแผนมาได้ง่ายขึ้น'}>
        {form.itinerary.length === 0 && form.startTime && form.endTime && (
          <button type="button" onClick={() => patch({ itinerary: scheduleFrame(form.lifestyleCategory, form.startTime, form.endTime) })} className={quiet}>วางช่วงเวลาให้</button>
        )}
      </ScheduleField>

      {!online && (
        <Field label="ของที่ต้องเตรียม" optional error={errors.whatToBring}>
          <div className="flex flex-wrap gap-2">
            {[...new Set([...bringOptions(form.lifestyleCategory), ...form.whatToBring])].map((item) => {
              const on = form.whatToBring.includes(item);
              return <Chip key={item} selected={on} onClick={() => patch({ whatToBring: on ? form.whatToBring.filter((value) => value !== item) : [...form.whatToBring, item].slice(0, 8) })}>{item}</Chip>;
            })}
          </div>
          <div className="mt-2 flex gap-2">
            <input aria-label="ของอย่างอื่น" value={bring} maxLength={60} onChange={(e) => setBring(e.target.value)} onBlur={addBring} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addBring(); } }} placeholder="อย่างอื่น พิมพ์แล้วกดเพิ่ม" className={inputClass()} />
            <button type="button" aria-label="เพิ่มของที่ต้องเตรียม" onClick={addBring} className="w-12 shrink-0 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer">
              <Plus className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </Field>
      )}

      <details open={Boolean(form.takeaway || form.goodFor || form.knowBefore || errors.takeaway || errors.goodFor || errors.knowBefore || errors.targetGender || form.targetGender !== 'all') || undefined} className="group rounded-2xl border border-slate-200">
        <summary className="flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <span>
            <span className="block text-sm font-bold text-slate-900">เล่าเพิ่มให้น่าไปขึ้นอีก</span>
            <span className="block text-xs font-medium text-slate-600">มาแล้วได้อะไร ข้อควรรู้ เพศ อายุ การยกเลิก</span>
          </span>
          <Plus className="w-5 h-5 text-slate-500 transition-transform group-open:rotate-45" aria-hidden="true" />
        </summary>
        <div className="p-4 space-y-5 border-t border-slate-100">
          {extra('takeaway', 'มาแล้วจะได้อะไรกลับไป', 'เช่น เพื่อนที่นัดกันต่อได้ทุกสัปดาห์')}
          {extra('goodFor', 'ใครน่าจะชอบ', 'เช่น คนที่อยากเริ่มแต่ไม่มีเพื่อนไปด้วย', 'บรรทัดละ 1 ข้อ')}
          {extra('knowBefore', 'ข้อควรรู้ก่อนมา', 'เช่น ถ้าฝนตกหนักจะแจ้งเลื่อนในแชตกลุ่ม')}
          <Field label="เปิดรับ" error={errors.targetGender} hint={form.targetGender !== 'all' ? 'ระบบให้เข้าร่วมได้เฉพาะสมาชิกเพศนี้' : undefined}>
            <Segmented label="เปิดรับ" value={form.targetGender} onChange={(targetGender) => patch({ targetGender })} options={[{ id: 'all', label: 'ทุกเพศ' }, { id: 'female_only', label: 'ผู้หญิง' }, { id: 'male_only', label: 'ผู้ชาย' }]} />
          </Field>
          <Field label="ช่วงอายุ">
            <div className="flex flex-wrap gap-2">
              <Chip selected={!form.targetAge} onClick={() => patch({ targetAge: '' })}>ไม่จำกัด</Chip>
              {AGES.map((age) => <Chip key={age} selected={form.targetAge === age} onClick={() => patch({ targetAge: age })}>{age}</Chip>)}
            </div>
          </Field>
          <Field label="การยกเลิก">
            <div className="flex flex-wrap gap-2">
              {CANCEL_OPTIONS.map((option) => <Chip key={option.id} selected={form.cancellationPolicy === option.id} onClick={() => patch({ cancellationPolicy: option.id })}>{option.label}</Chip>)}
            </div>
          </Field>
        </div>
      </details>
    </>
  );
}

/* ---------- the page others will see ---------- */

export function TeeReview({ form, dateText, hostName, platform, isOwnPhoto, goTo }: { form: Form; dateText: string; hostName: string; platform: string; isOwnPhoto: boolean; goTo: (step: number) => void }) {
  const online = form.locationType === 'online';
  const itinerary = form.itinerary.filter((row) => row.title.trim() && row.time);
  const facts = [
    { icon: CalendarDays, text: dateText },
    { icon: Clock, text: `${form.startTime} - ${form.endTime} น.` },
    online
      ? { icon: Video, text: `ออนไลน์ ผ่าน ${platform}` }
      : { icon: MapPin, text: [form.locationName, form.district, form.province].filter((part, i, all) => part && all.indexOf(part) === i).join(' · ') },
    { icon: Wallet, text: teePrice(form) },
    { icon: Users, text: `รับ ${form.maxParticipants} คน` },
    { icon: CalendarX, text: CANCEL_OPTIONS.find((option) => option.id === form.cancellationPolicy)?.label ?? '' },
  ];
  return (
    <PagePreview
      label="หน้าตี้ที่คนอื่นจะเห็น"
      image={form.image}
      title={form.title.trim()}
      byline={`ตั้งโดย ${hostName}`}
      facts={facts}
      iconClass="text-[#C2410C]"
      edits={['แก้ชื่อและรูป', 'แก้วันและที่นัด', 'แก้เรื่องเล่า']}
      missing={[
        !isOwnPhoto && { text: 'รูปที่คุณถ่ายเอง', step: 0 },
        !online && !form.transportation.trim() && { text: 'มายังไง', step: 1 },
        itinerary.length < 2 && { text: 'กำหนดการ', step: 2 },
        !form.takeaway.trim() && { text: 'มาแล้วจะได้อะไรกลับไป', step: 2 },
      ]}
      goTo={goTo}
    >
      <div className="text-sm">{renderDescriptionContent(teeDescription(teeDetailsOf(form), form.lifestyleCategory))}</div>
      <ItineraryList items={itinerary} meetingPoint={online ? undefined : form.meetingPoint.trim()} />
      <DetailTable
        title="สิ่งที่ควรทราบ"
        rows={[
          {
            label: 'เหมาะกับ',
            value: [
              form.targetGender === 'female_only' ? 'เฉพาะผู้หญิง' : form.targetGender === 'male_only' ? 'เฉพาะผู้ชาย' : 'ทุกเพศ',
              form.targetAge ? `อายุ ${form.targetAge}` : 'ทุกวัย',
              ...suitsOf(form),
            ].join(' · '),
          },
          { label: 'ของที่ต้องเตรียม', value: online ? '' : form.whatToBring.join(' · ') },
          { label: 'การเดินทาง', value: online ? '' : form.transportation.trim() },
        ]}
      />
    </PagePreview>
  );
}
