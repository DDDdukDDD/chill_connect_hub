'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarCheck } from 'lucide-react';
import type { EventItem } from '@/data/mockData';
import { activityActions, useMyActivity } from '@/lib/useMyActivity';
import { useMemberSession } from '@/lib/useMemberSession';
import { joinBlocker, JoinReadinessNotice, joinWaitsForEmail } from '@/components/JoinReadinessNotice';
import { GenderAskDialog } from '@/components/members/GenderAskDialog';

interface SeriesDate {
  date: string;
  label: string;
  eventId: string | null;
  taken: number;
  max: number;
  full: boolean;
}

/**
 * "เลือกวันที่จะไป" on a recurring ตี้ (owner 2026-10-23): each date has its own seats, and members join one date at a
 * time. Joining opens that date's own page, where the ticket, chat and check-in live (lib/social/recurring.ts).
 */
export function SeriesDates({ series, onRequireLogin, invite }: { series: EventItem; onRequireLogin: (returnTo: string) => void; /** A friend's ตี้ invitation link, sent with the join */ invite?: string }) {
  const router = useRouter();
  const { member } = useMemberSession();
  const activity = useMyActivity();
  const [dates, setDates] = useState<SeriesDate[] | null>(null);
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [devUrl, setDevUrl] = useState<string | undefined>(undefined);
  const [askGender, setAskGender] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/events/${encodeURIComponent(series.id)}/dates`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !Array.isArray(json?.dates)) return;
        setDates(json.dates);
        // Back from sign-up with ?date=: that date stays picked
        const wanted = new URLSearchParams(window.location.search).get('date');
        const list = json.dates as SeriesDate[];
        const first = list.find((d) => d.date === wanted && !d.full) ?? list.find((d) => !d.full);
        if (first) setPicked(first.date);
      })
      .catch(() => setDates([]));
    return () => {
      active = false;
    };
  }, [series.id]);

  const mine = activity.joined.filter((e) => (e as EventItem).seriesId === series.id);
  // Signed up before confirming the email (BE-392): the series waits in My Hub with the picked date
  const pendingDate = activity.pending.find((e) => e.id === series.id)?.pendingDate;
  const blocked = Boolean(member && joinBlocker(member, series)) && !joinWaitsForEmail(member, series);
  const choice = dates?.find((d) => d.date === picked);
  const returnTo = `/community/${encodeURIComponent(series.id)}?date=${picked}`;

  const join = async () => {
    if (!choice || busy) return;
    if (!member) return onRequireLogin(returnTo);
    setBusy(true);
    setError('');
    const result = await activityActions.join(series.id, choice.date, invite);
    setBusy(false);
    // A ตี้ for one gender and no gender given yet: ask once, then join again (FLOW_REVIEW 9.1)
    if (!result.ok && result.needsGender) return setAskGender(true);
    if (!result.ok) return setError(result.message);
    if (result.status === 'pending') return setDevUrl(result.devVerifyUrl);
    if (result.event) router.push(`/community/${encodeURIComponent(result.event.id)}`);
  };

  return (
    <section id="dates" className="scroll-mt-24 rounded-3xl border border-slate-200 p-5 sm:p-6">
      <h2 className="text-xl sm:text-2xl font-bold text-slate-900">เลือกวันที่จะไป</h2>
      <p className="mt-0.5 text-sm text-slate-500">แต่ละวันมีที่นั่งของตัวเอง ลงทะเบียนทีละวัน</p>

      {mine.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {mine.map((e) => (
            <Link key={e.id} href={`/community/${encodeURIComponent(e.id)}`} className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border-[1.5px] border-[#2563EB] text-[#1D4ED8] text-sm font-semibold">
              <CalendarCheck className="w-4 h-4" aria-hidden="true" />
              คุณลงทะเบียน {e.date}
            </Link>
          ))}
        </div>
      )}

      {dates === null ? (
        <p className="mt-3 text-sm text-slate-500" role="status">กำลังโหลดวัน…</p>
      ) : dates.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">ตอนนี้ยังไม่มีรอบที่เปิด</p>
      ) : (
        <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="วันที่จะไป">
          {dates.map((d) => {
            const on = d.date === picked;
            const left = Math.max(d.max - d.taken, 0);
            return (
              <button
                key={d.date}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={d.full}
                onClick={() => setPicked(d.date)}
                className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${on ? 'border-2 border-[#2563EB] bg-blue-50/40' : 'border border-slate-200 hover:border-slate-300'}`}
              >
                <span>
                  <span className="block font-semibold text-slate-900">{d.label}</span>
                  <span className={`block text-xs font-semibold ${d.full ? 'text-slate-500' : 'text-emerald-700'}`}>{d.full ? 'เต็มแล้ว' : `เหลือ ${left} ที่${d.taken ? ` · ${d.taken} คนไป` : ''}`}</span>
                </span>
                {on && <span className="text-xs font-semibold text-[#1D4ED8]">เลือกแล้ว</span>}
              </button>
            );
          })}
        </div>
      )}

      {member && joinBlocker(member, series) && (
        <div className="mt-3">
          <JoinReadinessNotice member={member} event={series} returnTo={returnTo} pending={Boolean(pendingDate)} devUrl={devUrl} />
        </div>
      )}
      {error && <p className="mt-2 text-sm font-semibold text-rose-700" role="alert">{error}</p>}
      {choice && (
        <button
          type="button"
          onClick={join}
          disabled={busy || blocked || pendingDate === choice.date}
          className="mt-4 h-12 px-7 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-slate-300 text-white font-semibold cursor-pointer disabled:cursor-not-allowed"
        >
          {busy
            ? 'กำลังลงทะเบียน…'
            : pendingDate === choice.date
              ? `เก็บ ${choice.label} ไว้แล้ว รอยืนยันอีเมล`
              : joinWaitsForEmail(member, series)
                ? `สมัคร ${choice.label} ไว้ก่อน`
                : `ลงทะเบียน ${choice.label}`}
        </button>
      )}
      {askGender && (
        <GenderAskDialog
          reason={`ตี้นี้เปิดรับเฉพาะ${series.targetGender === 'male_only' ? 'ผู้ชาย' : 'ผู้หญิง'}`}
          onClose={() => setAskGender(false)}
          onSaved={() => {
            setAskGender(false);
            void join();
          }}
        />
      )}
    </section>
  );
}
