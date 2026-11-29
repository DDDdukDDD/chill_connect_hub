'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2, Play } from 'lucide-react';
import type { TripMomentChoice } from '@/lib/trips/momentPicks';
import { optimizedImage } from '@/lib/optimizedImage';

/**
 * "โมเมนต์ของคุณในช่วงนี้": the author's moments posted on the trip's days and in no trip yet, so a story made after
 * the day out can take what they already shared (walk 2026-11-29: the moment from the park did not reach the memory).
 * All are picked at first; one tap leaves one out. Renders nothing when there is nothing to add.
 */
export function TripMomentPicker({ tripId, startsOn, endsOn, onAdded, onToast }: {
  tripId: string;
  startsOn: string;
  endsOn: string;
  onAdded: () => Promise<unknown>;
  onToast: (message: string) => void;
}) {
  const [choices, setChoices] = useState<TripMomentChoice[]>([]);
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);

  // Asked again when the days change or after adding
  useEffect(() => {
    let active = true;
    fetch(`/api/trips/${tripId}/moments`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        setChoices(Array.isArray(json?.moments) ? json.moments : []);
        setLeft(new Set());
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [tripId, startsOn, endsOn, round]);

  if (!choices.length) return null;
  const picked = choices.filter((c) => !left.has(c.id));

  const toggle = (id: string) =>
    setLeft((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const add = async () => {
    if (!picked.length) return;
    setBusy(true);
    const json = await fetch(`/api/trips/${tripId}/moments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: picked.map((c) => c.id) }),
    })
      .then((r) => r.json())
      .catch(() => null);
    if (json?.success) {
      await onAdded();
      onToast(`เพิ่ม ${json.added} โมเมนต์เข้าเรื่องนี้แล้ว`);
      setRound((n) => n + 1);
    } else {
      onToast(json?.message || 'เพิ่มไม่สำเร็จ ลองอีกครั้งนะ');
    }
    setBusy(false);
  };

  return (
    <section aria-labelledby={`${tripId}-moments`} className="mt-6">
      <h2 id={`${tripId}-moments`} className="text-base font-bold text-slate-900">โมเมนต์ของคุณในช่วงนี้</h2>
      <p className="mt-1 text-sm text-slate-600">โพสต์ไว้แล้ว {choices.length} โมเมนต์ แตะเพื่อเลือกหรือเอาออก แล้วเพิ่มเข้าเรื่องได้เลย</p>
      <ul className="mt-3 -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar">
        {choices.map((c) => {
          const on = !left.has(c.id);
          return (
            <li key={c.id} className="shrink-0">
              <button
                type="button"
                onClick={() => toggle(c.id)}
                aria-pressed={on}
                aria-label={`${on ? 'เอาออก' : 'เลือก'}: ${c.caption || c.place || 'โมเมนต์'}`}
                className={`relative block size-24 cursor-pointer overflow-hidden rounded-2xl bg-slate-100 transition focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB] ${on ? 'ring-2 ring-[#2563EB]' : 'opacity-60'}`}
              >
                {c.cover && <img src={optimizedImage(c.cover, 320)} alt="" loading="lazy" className="size-full object-cover" />}
                {c.isClip && <Play className="absolute left-1.5 bottom-1.5 size-4 fill-white text-white drop-shadow" aria-hidden />}
                <span className={`absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full border-2 border-white ${on ? 'bg-[#2563EB]' : 'bg-black/30'}`} aria-hidden>
                  {on && <Check className="size-3.5 text-white" strokeWidth={3} />}
                </span>
              </button>
              {c.place && <p className="mt-1 w-24 truncate text-xs text-slate-500">{c.place}</p>}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        disabled={busy || !picked.length}
        onClick={add}
        className="mt-3 inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
      >
        {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {busy ? 'กำลังเพิ่ม…' : picked.length ? `เพิ่ม ${picked.length} โมเมนต์เข้าเรื่องนี้` : 'เลือกโมเมนต์ก่อน'}
      </button>
    </section>
  );
}
