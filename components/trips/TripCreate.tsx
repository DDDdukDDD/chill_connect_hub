'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { MomentsChrome } from '@/components/moments/MomentsChrome';
import { ExampleTrip } from '@/components/trips/ExampleTrip';
import { localNow, MAX_TRIP_TITLE, type TripVisibility } from '@/lib/trips/story';

export const VISIBILITY_OPTIONS: { value: TripVisibility; label: string; hint: string }[] = [
  { value: 'public', label: 'ทุกคน', hint: 'ขึ้นฟีดและหาเจอได้ ช่วยให้คนอื่นไปตามรอยได้' },
  { value: 'followers', label: 'ผู้ติดตาม', hint: 'เห็นเฉพาะคนที่ติดตามคุณ' },
  { value: 'private', label: 'เฉพาะฉัน', hint: 'เก็บไว้ดูเอง' },
];

export function VisibilitySwitch({ value, onChange }: { value: TripVisibility; onChange: (value: TripVisibility) => void }) {
  const hint = VISIBILITY_OPTIONS.find((o) => o.value === value)?.hint;
  return (
    <div>
      <div role="radiogroup" aria-label="ใครเห็นทริปนี้" className="grid grid-cols-3 gap-1 rounded-full bg-slate-100 p-1">
        {VISIBILITY_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            onClick={() => onChange(option.value)}
            className={`cursor-pointer whitespace-nowrap rounded-full py-2 text-sm font-medium transition ${value === option.value ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
          >
            {option.label}
          </button>
        ))}
      </div>
      {hint && <p className="mt-2 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/**
 * The author's choice for a trip for everyone (owner 2026-11-27: the author decides, we only offer it): while the trip
 * is going on only followers see it, so strangers cannot tell the author is away; everyone sees it after the last day.
 */
export function HoldUntilBack({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="mt-3 flex cursor-pointer items-start gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 shrink-0 cursor-pointer accent-[#2563EB]" />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-slate-900">ระหว่างทริป ให้เห็นเฉพาะผู้ติดตาม</span>
        <span className="block text-xs text-slate-500">คนแปลกหน้าจะไม่รู้ว่าคุณไม่อยู่บ้าน ทุกคนเห็นได้หลังวันกลับ</span>
      </span>
    </label>
  );
}

/** Owner 2026-11-29: when someone was where can be unsafe to show; readers then see the day only */
export function HideTimes({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="mt-3 flex cursor-pointer items-start gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 shrink-0 cursor-pointer accent-[#2563EB]" />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-slate-900">ซ่อนเวลาที่ถ่าย</span>
        <span className="block text-xs text-slate-500">คนอื่นจะเห็นแค่วัน ไม่รู้ว่าคุณอยู่ที่ไหนตอนกี่โมง</span>
      </span>
    </label>
  );
}

export const inputClass = 'w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]';

/** /trips/new: a name and the days, nothing else; photos come in the editor */
export function TripCreate() {
  const router = useRouter();
  const today = localNow().slice(0, 10);
  const [title, setTitle] = useState('');
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState(today);
  const [visibility, setVisibility] = useState<TripVisibility>('public');
  const [holdUntilBack, setHoldUntilBack] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, startsOn, endsOn: endsOn < startsOn ? startsOn : endsOn, visibility, followersUntilBack: visibility === 'public' && holdUntilBack }),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (!json?.success) {
      setBusy(false);
      setError(json?.message || 'สร้างไม่สำเร็จ ลองอีกครั้งนะ');
      return;
    }
    router.push(`/trips/${json.id}/edit`);
  };

  return (
    <MomentsChrome>
      {() => (
        <main className="mx-auto max-w-lg px-4 pb-32 pt-8 sm:pt-12">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">เล่าความทรงจำใหม่</h1>
          <p className="mt-2 text-sm text-slate-500">ทริปเที่ยว วันไปวิ่ง หรือแค่วันเสาร์ไปกิน เดินเล่น 3 ที่ ก็เล่าเป็นเรื่องได้ ไปหลายเมืองระบบแบ่งทริปย่อยให้เอง ระหว่างทริป โมเมนต์ที่โพสต์จะเข้าทริปให้เอง</p>
          <ExampleTrip className="mt-3" />

          <form onSubmit={submit} className="mt-8 space-y-6">
            <label className="block">
              <span className="text-sm font-semibold text-slate-900">ชื่อเรื่อง</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={MAX_TRIP_TITLE}
                placeholder="เช่น เสาร์นี้ตะลุยเยาวราช หรือ จีน–ฮ่องกง 10 วัน"
                className={`${inputClass} mt-2`}
                autoFocus
                required
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-sm font-semibold text-slate-900">วันเริ่ม</span>
                <input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} className={`${inputClass} mt-2`} required />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-slate-900">วันกลับ</span>
                <input type="date" value={endsOn} min={startsOn} onChange={(e) => setEndsOn(e.target.value)} className={`${inputClass} mt-2`} required />
              </label>
            </div>

            <div>
              <span className="text-sm font-semibold text-slate-900">ใครเห็นเรื่องนี้</span>
              <div className="mt-2">
                <VisibilitySwitch value={visibility} onChange={setVisibility} />
                {visibility === 'public' && <HoldUntilBack checked={holdUntilBack} onChange={setHoldUntilBack} />}
              </div>
            </div>

            {error && <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{error}</p>}

            <button
              type="submit"
              disabled={busy || title.trim().length < 2}
              className="flex w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#2563EB] py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {busy ? 'กำลังสร้าง…' : 'สร้างความทรงจำ แล้วเลือกรูป'}
            </button>
          </form>
        </main>
      )}
    </MomentsChrome>
  );
}
