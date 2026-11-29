'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, Loader2, MailCheck } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { BrandWordmark } from '@/components/BrandWordmark';
import { PhraseText } from '@/components/auth/PhraseText';
import { memberActions } from '@/lib/useMemberSession';

/** A ตี้ signed up for before the email was confirmed, and what became of it (BE-392) */
type Settled = { eventId: string; title: string; outcome: 'joined' | 'waitlist' | 'closed' };
type State = { status: 'working' } | { status: 'done'; settled: Settled[]; needsPledge: boolean; canHost: boolean } | { status: 'error'; message: string };

const OUTCOME: Record<Settled['outcome'], string> = {
  joined: 'ได้ที่นั่งแล้ว',
  waitlist: 'เต็มแล้ว ต่อคิวสำรองให้แล้ว',
  closed: 'ปิดรับไปแล้ว',
};

/** `next`: where the member was going when they asked for the link (already checked as a same-site path) */
export function VerifyEmailScreen({ token, next = '' }: { token: string; next?: string }) {
  const [state, setState] = useState<State>(token ? { status: 'working' } : { status: 'error', message: 'ลิงก์ไม่ครบ กรุณาเปิดลิงก์จากอีเมลอีกครั้ง' });

  useEffect(() => {
    if (!token) return;
    let active = true;
    memberActions
      .confirmEmailVerification(token)
      .then(({ member, settled }) => {
        try {
          sessionStorage.removeItem('cch_dev_verify_url');
        } catch {
          /* storage unavailable */
        }
        if (active) setState({ status: 'done', settled, needsPledge: !member?.trust?.pledged, canHost: Boolean(member?.trust && !member.trust.organizerNeeds) });
      })
      .catch((err) => {
        if (active) setState({ status: 'error', message: err instanceof Error ? err.message : 'ยืนยันอีเมลไม่สำเร็จ' });
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-slate-900 font-sans flex flex-col">
      <header className="px-4 sm:px-8 pt-[calc(1rem+env(safe-area-inset-top))] pb-4 border-b border-[#E8E2D8] bg-white/80">
        <Link href="/" className="group inline-flex items-center gap-2">
          <BrandLogo size="sm" />
          <BrandWordmark sizeClass="text-base sm:text-lg" />
        </Link>
      </header>
      <main className="flex-1 w-full max-w-[480px] mx-auto px-4 py-10 flex flex-col justify-center">
        <div className="bg-white rounded-[32px] border border-slate-200 shadow-xl p-7 sm:p-10 text-center">
          {state.status === 'working' && (
            <p className="flex items-center justify-center gap-2 py-8 text-sm font-bold text-slate-500" role="status">
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              กำลังยืนยันอีเมล…
            </p>
          )}
          {state.status === 'done' && (
            <>
              <span className="w-16 h-16 rounded-3xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto mb-5 border border-emerald-200">
                <MailCheck className="w-8 h-8" aria-hidden="true" />
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">ยืนยันอีเมลแล้ว</h1>
              <p className="text-sm text-slate-500 font-medium mt-2 mb-6">
                <PhraseText text={state.needsPledge ? 'ขอบคุณที่ยืนยันอีเมล' : state.canHost ? 'ตอนนี้คุณตั้งตี้ เข้าร่วมตี้ และโพสต์โมเมนต์ได้แล้ว' : 'ตอนนี้คุณเข้าร่วมตี้ โพสต์โมเมนต์ และคอมเมนต์ได้แล้ว'} />
              </p>
              {state.settled.length > 0 && (
                <ul className="mb-6 space-y-2 text-left">
                  {state.settled.map((item) => (
                    <li key={item.eventId}>
                      <Link href={`/community/${encodeURIComponent(item.eventId)}`} className="block rounded-2xl border border-slate-200 px-4 py-3 hover:bg-slate-50">
                        <span className="block text-sm font-bold text-slate-900 line-clamp-2">{item.title}</span>
                        <span className={`block text-xs font-semibold ${item.outcome === 'joined' ? 'text-emerald-700' : 'text-slate-500'}`}>{OUTCOME[item.outcome]}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {state.needsPledge ? (
                // The pledge is the last step (2026-11-16): straight on to it, then back to what they were doing.
                // A ตี้ seat that waited for the email is given when the pledge is in (lib/social/pendingJoins.ts)
                <>
                  <p className="mb-4 text-sm font-semibold text-slate-700">
                    <PhraseText text="อีกขั้นเดียว: รับคำมั่น 4 ข้อของคอมมูนิตี้ แล้วคุยในแชตและเข้าร่วมตี้ได้เลย" />
                  </p>
                  <Link href={`/onboarding?step=pledge&returnTo=${encodeURIComponent(next || '/myhub')}`} className="inline-flex items-center justify-center w-full px-6 py-3.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm sm:text-base font-bold shadow-sm">
                    อ่านและรับคำมั่น
                  </Link>
                </>
              ) : state.settled.some((item) => item.outcome === 'joined') ? (
                <Link href="/myhub" className="inline-flex items-center justify-center w-full px-6 py-3.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm sm:text-base font-bold shadow-sm">
                  ดูตารางในมายฮับ
                </Link>
              ) : next ? (
                <>
                  <Link href={next} className="inline-flex items-center justify-center w-full px-6 py-3.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm sm:text-base font-bold shadow-sm">
                    {next.startsWith('/community?create=1') ? 'กลับไปตั้งตี้ต่อ' : next.startsWith('/community/') ? 'กลับไปเข้าร่วมตี้ต่อ' : next.includes('share=') ? 'กลับไปโพสต์โมเมนต์ต่อ' : 'ไปต่อจากที่ค้างไว้'}
                  </Link>
                  <Link href="/profile" className="inline-block mt-4 text-sm font-bold text-slate-600 hover:text-slate-900">
                    ไปที่โปรไฟล์ของฉัน
                  </Link>
                </>
              ) : (
                <>
                  {/* Nothing waiting: the next good step is finding a first ตี้ */}
                  <Link href="/community" className="inline-flex items-center justify-center w-full px-6 py-3.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm sm:text-base font-bold shadow-sm">
                    หาตี้แรกของคุณ
                  </Link>
                  <Link href="/profile" className="inline-block mt-4 text-sm font-bold text-slate-600 hover:text-slate-900">
                    ไปที่โปรไฟล์ของฉัน
                  </Link>
                </>
              )}
            </>
          )}
          {state.status === 'error' && (
            <>
              <span className="w-16 h-16 rounded-3xl bg-rose-50 text-rose-700 flex items-center justify-center mx-auto mb-5 border border-rose-200">
                <AlertCircle className="w-8 h-8" aria-hidden="true" />
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">ยืนยันไม่สำเร็จ</h1>
              <p className="text-sm text-slate-600 font-medium mt-2 mb-6" role="alert">
                <PhraseText text={state.message} />
              </p>
              <Link href="/profile/settings#trust" className="inline-flex items-center justify-center w-full px-6 py-3.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-sm sm:text-base font-bold">
                ขอลิงก์ใหม่ที่ตั้งค่าบัญชี
              </Link>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
