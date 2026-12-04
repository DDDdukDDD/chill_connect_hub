'use client';

import React, { useId, useState } from 'react';
import type { EventItem } from '@/data/mockData';
import { DialogShell, dialogButton } from '@/components/auth/DialogShell';
import { DateInput, Field, TimeInput, inputClass } from '@/components/create/fields';
import { TeePlaceField, type TeePlace } from '@/components/create/TeePlaceField';
import { formatThaiDateBE, isValidTimeRange } from '@/lib/dateUtils';
import { placeName } from '@/lib/placeName';
import { parseThaiDateRange } from '@/lib/scrapers/dates';
import { teeMeetingPointProblem } from '@/lib/teeForm';

const pad = (n: number) => String(n).padStart(2, '0');

/** "29 ต.ค. 2569" → "2026-10-29", what the date box holds */
function isoOf(thaiDate: string | undefined): string {
  const start = thaiDate ? parseThaiDateRange(thaiDate)?.start : null;
  return start ? `${start.year}-${pad(start.month + 1)}-${pad(start.day)}` : '';
}

/** Today on the viewer's clock, the earliest day the calendar offers; the server decides against the Bangkok clock */
function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

interface EditTeeDialogProps {
  event: EventItem;
  onClose: () => void;
  onSaved: (result: { event: EventItem; changed: boolean; notified: number }) => void;
}

/** The host moves the date, time or place of their own ตี้; the people in it are told (lib/social/editTee.ts) */
export function EditTeeDialog({ event, onClose, onSaved }: EditTeeDialogProps) {
  const uid = useId();
  const online = event.locationType === 'online' || event.province === 'ออนไลน์';
  const clocks = [...(event.time ?? '').matchAll(/(\d{1,2})[:.](\d{2})/g)].map((m) => `${pad(Number(m[1]))}:${m[2]}`);

  const [date, setDate] = useState(() => isoOf(event.date));
  const [startTime, setStartTime] = useState(clocks[0] ?? '');
  const [endTime, setEndTime] = useState(clocks[1] ?? '');
  const [district, setDistrict] = useState(event.zone ?? '');
  // A ตี้ from before BE-530 may have no pin; it keeps its place until the host changes it
  const [place, setPlace] = useState<TeePlace | null>(() => ({
    name: placeName(event.location),
    placeId: event.placeId,
    province: event.province ?? '',
    district: event.zone ?? '',
    pin: event.latitude != null && event.longitude != null ? { latitude: event.latitude, longitude: event.longitude } : null,
  }));
  const [meetingPoint, setMeetingPoint] = useState(event.meetingPoint ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const others = Math.max(0, (event.participantsCount ?? 1) - 1);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const problem = !date
      ? 'เลือกวันให้ครบก่อนนะ'
      : !startTime || !endTime
        ? 'ใส่เวลาเริ่มและเวลาเลิกให้ครบก่อนนะ'
        : !isValidTimeRange(startTime, endTime)
          ? 'เวลาเลิกต้องไม่ตรงกับเวลาเริ่ม'
          : online
            ? null
            : !place
              ? 'เลือกสถานที่ก่อนนะ'
              : district.trim().length < 2
                ? 'บอกย่านหรือเขตก่อนนะ'
                : meetingPoint.trim() !== (event.meetingPoint ?? '')
                  ? teeMeetingPointProblem(meetingPoint, place.name)
                  : null;
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      const res = await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'edit_tee', eventId: event.id, edit: { date, startTime, endTime, province: place?.province, district, locationName: place?.name, meetingPoint, placeId: place?.placeId, ...place?.pin } }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.message || 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง');
        return;
      }
      onSaved({ event: data.event, changed: data.changed, notified: data.notified });
    } catch {
      setError('เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogShell onClose={onClose} title="แก้วัน เวลา หรือสถานที่" subtitle={others > 0 ? `เราจะแจ้งเพื่อนๆ ${others} คนในตี้ให้ทันทีที่บันทึก` : undefined} align="top" focusField={false}>
      <form onSubmit={save} className="space-y-4 min-w-0">
        <Field label="วัน" htmlFor={`${uid}-date`} hint={date ? formatThaiDateBE(date) : undefined}>
          <DateInput id={`${uid}-date`} min={todayIso()} value={date} onChange={setDate} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="เวลาเริ่ม" htmlFor={`${uid}-start`}>
            <TimeInput id={`${uid}-start`} value={startTime} onChange={setStartTime} />
          </Field>
          <Field label="เวลาเลิก" htmlFor={`${uid}-end`}>
            <TimeInput id={`${uid}-end`} value={endTime} onChange={setEndTime} />
          </Field>
        </div>
        {!online && (
          <>
            <TeePlaceField
              value={place}
              near={event.province}
              onChange={(next) => {
                setPlace(next);
                if (!next) return;
                setDistrict(next.district);
                // The old spot is not at the new place; choosing the same place again brings it back
                setMeetingPoint(next.name === placeName(event.location) ? event.meetingPoint ?? '' : '');
              }}
            />
            <Field label="ย่านที่คนรู้จัก" htmlFor={`${uid}-district`}>
              <input id={`${uid}-district`} value={district} maxLength={40} onChange={(e) => setDistrict(e.target.value)} className={inputClass()} />
            </Field>
            <Field label="จุดนัดพบ" htmlFor={`${uid}-meet`}>
              <input id={`${uid}-meet`} value={meetingPoint} maxLength={100} onChange={(e) => setMeetingPoint(e.target.value)} className={inputClass()} />
            </Field>
          </>
        )}
        {error && <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>}
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose} className={`${dialogButton.quiet} flex-1`}>ยกเลิก</button>
          <button type="submit" disabled={saving} className={`${dialogButton.primary} flex-1`}>{saving ? 'กำลังบันทึก...' : 'บันทึก'}</button>
        </div>
      </form>
    </DialogShell>
  );
}
