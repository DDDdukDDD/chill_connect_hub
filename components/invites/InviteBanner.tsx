'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Loader2, MessageCircle } from 'lucide-react';
import { MomentAvatar } from '@/components/moments/CommentThread';
import type { InviteInfo } from '@/lib/social/friendPlans';
import { POST_PLACE_FALLBACK, goTo } from '@/lib/social/socialRules';
import { offerInstall } from '@/lib/installOffer';

// Only a guest who taps "ไปกัน" needs it (it brings the sign-up buttons)
const InviteSignupSheet = dynamic(() => import('./InviteSignupSheet').then((m) => m.InviteSignupSheet), { ssr: false });

/**
 * The invitation on top of a page opened from "ชวนไป" (a notice or a LINE link, `?invite=<signed token>`), on every
 * section (owner 2026-11-11). A plan shows who is going and answers "ไปกัน" in one tap, which joins the group plan
 * and opens its chat in My Hub. A ตี้ invitation hands over to the page's own sign-up (`onJoinTee`).
 * The address is tidied so a reload does not ask again, but the invitation waits in this tab until it is answered.
 * "ไปกัน" keeps the reader on the page (the line becomes "คุณไปกับ … แล้ว · คุยในแชต", the plan's chat). A guest's "ไปกัน" opens InviteSignupSheet; sign-up carries the invitation in its return address (`&answer=1`), so it
 * survives a switch of browser, and back here the answer is sent by itself (owner 2026-11-11).
 */
export function InviteBanner({
  isLoggedIn,
  myId,
  onMessage,
  onJoinTee,
  onTeeInviter,
  onAnswered,
  className = '',
}: {
  isLoggedIn: boolean;
  myId?: string | null;
  onMessage: (message: string) => void;
  /** A ตี้: the page's own sign-up */
  onJoinTee?: () => void;
  /** A ตี้: who asked and the signed link, read once the invitation is in: the join dialog names them and the join carries the link (2026-11-16) */
  onTeeInviter?: (inviter: InviteInfo['host'], token: string) => void;
  /** A plan was answered "ไปกัน": the page reloads what changed (a challenge is joined with it) */
  onAnswered?: () => void;
  className?: string;
}) {
  const [token, setToken] = useState<string | null>(null);
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [isHidden, setIsHidden] = useState(false);
  // Back from sign-up with ?answer=1: answer "ไปกัน" once the invitation is read
  const autoAnswer = useRef(false);
  // Read when the invitation arrives; a ref so a new callback from the page does not fetch the invitation again
  const tellInviter = useRef(onTeeInviter);
  useEffect(() => {
    tellInviter.current = onTeeInviter;
  }, [onTeeInviter]);
  const key = typeof window === 'undefined' ? '' : `chillwaa:invite:${window.location.pathname}`;

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    let asked = query.get('invite');
    // Arrived through the link just now (not a reload or a sign-in later): counted once as an open
    const isArrival = Boolean(asked) && query.get('answer') !== '1';
    if (query.get('answer') === '1') autoAnswer.current = true;
    const storeKey = `chillwaa:invite:${window.location.pathname}`;
    if (asked) {
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      url.searchParams.delete('answer');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      try {
        sessionStorage.setItem(storeKey, asked);
      } catch {}
    } else {
      try {
        asked = sessionStorage.getItem(storeKey);
      } catch {}
    }
    if (!asked) return;
    let active = true;
    fetch(`/api/invites?token=${encodeURIComponent(asked)}${isArrival ? '&open=1' : ''}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        const found: InviteInfo | null = json?.invite ?? null;
        setToken(asked);
        setInfo(found);
        if (found?.kind === 'tee' && asked) tellInviter.current?.(found.host, asked);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
    // The reader signing in changes what the server says ("already going")
  }, [isLoggedIn]);

  // A challenge plan is done together and has no day (the server says what the plan is for)
  const onChallenge = (inv: InviteInfo | null = info) => inv?.target === 'quest';

  const forget = () => {
    setInfo(null);
    try {
      sessionStorage.removeItem(key);
    } catch {}
  };

  const answer = async (inv: InviteInfo, tok: string) => {
    if (!isLoggedIn) return setIsSigningUp(true);
    if (inv.kind === 'tee') {
      forget();
      return onJoinTee?.();
    }
    setIsBusy(true);
    const result = await fetch('/api/invites/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: tok }) })
      .then(async (res) => ({ ok: res.ok, json: await res.json().catch(() => null) }))
      .catch(() => ({ ok: false, json: null }));
    setIsBusy(false);
    if (!result.ok || !result.json?.planId) return onMessage(result.json?.message || 'ตอบไม่สำเร็จ ลองอีกครั้งนะ');
    // A forwarded link (owner 2026-12-02): the host lets them in first, so the line says they are waiting
    if (result.json.waiting) {
      setInfo({ ...inv, isWaiting: true, planId: result.json.planId });
      return onMessage('ส่งคำขอแล้ว รอเจ้าของแผนรับนะ');
    }
    // Stay on the page (owner 2026-11-12): they came to look at the place; the line turns into "คุณไปกับ … แล้ว · คุยในแชต"
    setInfo({ ...inv, isIn: true, planId: result.json.planId, goingCount: inv.isIn ? inv.goingCount : inv.goingCount + 1 });
    // A challenge is joined with the plan (lib/social/friendPlans.ts answerInvite), so the toast says so (2026-11-16)
    onMessage(onChallenge(inv) ? `เข้าร่วมชาเลนจ์แล้ว ทำไปด้วยกันกับ ${inv.host.name} นะ` : 'ไปกัน! คุยนัดวันกันในแชตได้เลย');
    offerInstall('invite');
    onAnswered?.();
  };

  // "ไม่สะดวก" (owner 2026-11-12): a member's no reaches the host, gently; a guest's "ไว้ก่อน" only hides the line
  const decline = (inv: InviteInfo, tok: string) => {
    // A guest's "ไว้ก่อน" only hides the line for now; the invitation is kept, so opening the page again asks again
    if (!(isLoggedIn && inv.kind === 'plan')) return setIsHidden(true);
    forget();
    void fetch('/api/invites/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: tok, answer: 'no' }) }).catch(() => undefined);
    onMessage(`บอก ${inv.host.name} แล้วว่ารอบนี้ไม่สะดวก`);
  };

  const isOwn = Boolean(info && myId && info.host.id === myId);

  useEffect(() => {
    if (!autoAnswer.current || !info || !token || !isLoggedIn || isOwn) return;
    autoAnswer.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the answer is a request; its busy state is set once
    if (!info.isIn && !info.isWaiting) void answer(info, token);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the invitation and the session are both in
  }, [info, token, isLoggedIn, isOwn]);

  // Opening one's own invitation asks nothing
  if (!info || !token || isOwn || isHidden) return null;

  // Where sign-up comes back to: a ตี้ to its own join (?join=1), a plan to this page answering by itself
  const signupReturn = () =>
    info.kind === 'tee' ? `${window.location.pathname}?join=1` : `${window.location.pathname}?invite=${encodeURIComponent(token)}&answer=1`;


  // The page already names the place: the line says who asked, the second line who is going (design pass 2026-11-12)
  // A post's page shows its photo first and names the place further down, so there the line names it (E2E pass 2026-11-12)
  const onPost = window.location.pathname.startsWith('/moments/') && Boolean(info.title) && info.title !== POST_PLACE_FALLBACK;
  // Warmer, not louder (owner 2026-11-12): the friend's face leads, the day sits in the first line, and whoever already
  // said yes shows as faces under it. No new colour: rose reads as "no" and is the Moments pillar's.
  const isChallenge = info.kind === 'plan' && onChallenge(info);
  const where = onPost ? goTo(info.title) : 'ไปด้วยกัน';
  const title = info.isWaiting
    ? 'ขอไปด้วยแล้ว รอเจ้าของแผนรับนะ'
    : info.isIn
    ? isChallenge
      ? `คุณทำชาเลนจ์นี้กับ ${info.host.name} แล้ว`
      : `คุณไปกับ ${info.host.name} แล้ว`
    : info.kind === 'tee'
      ? `${info.host.name} ชวนคุณมาตี้นี้ด้วยกัน`
      : isChallenge
        ? `${info.host.name} ชวนทำชาเลนจ์นี้ด้วยกัน`
        : `${info.host.name} ชวน${where}${info.dateLabel ? ` ${info.dateLabel}` : ''}`;
  const others = info.going.filter((p) => p.id !== info.host.id);
  const othersCount = Math.max(0, info.goingCount - 1);
  // A challenge plan has no day to set
  const when = info.isIn && !isChallenge ? info.dateLabel ?? 'ยังไม่ได้นัดวัน' : '';

  return (
    <div role="status" className={`flex flex-wrap items-center gap-x-3 gap-y-3 rounded-2xl bg-blue-50 px-4 py-3.5 ${className}`}>
      <MomentAvatar name={info.host.name} src={info.host.avatar} className="w-12 h-12 text-base ring-2 ring-white shrink-0" />
      <div className="flex-1 min-w-[10rem]">
        <p className="text-sm font-semibold text-slate-900">{title}</p>
        {(othersCount > 0 || when) && (
          <p className="mt-1 flex items-center gap-2 text-[13px] text-slate-600">
            {others.length > 0 && (
              <span className="flex -space-x-1.5 shrink-0" aria-hidden="true">
                {others.slice(0, 4).map((p) => (
                  <MomentAvatar key={p.id} name={p.name} src={p.avatar} className="w-6 h-6 text-[11px] ring-2 ring-blue-50" />
                ))}
              </span>
            )}
            <span>{[when, othersCount > 0 ? `${isChallenge ? 'ทำด้วยกันแล้ว' : 'ไปด้วยแล้ว'} ${othersCount} คน` : ''].filter(Boolean).join(' · ')}</span>
          </p>
        )}
      </div>
      {info.isWaiting ? null : info.isIn && info.planId ? (
        // Going: the plan's chat is where the day gets settled (owner 2026-11-12: our chat leads)
        <Link href={`/myhub?plan=${encodeURIComponent(info.planId)}&chat=1`} onClick={forget} className="h-9 px-4 inline-flex items-center gap-1.5 rounded-full bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]">
          <MessageCircle className="w-4 h-4" aria-hidden="true" />
          คุยในแชต
        </Link>
      ) : (
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => decline(info, token)} className="h-9 px-4 rounded-full bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]">
            {isLoggedIn && info.kind === 'plan' ? 'ไม่สะดวก' : 'ไว้ก่อน'}
          </button>
          {/* Dark, not blue: the page under the banner keeps its own one blue button (DESIGN_SYSTEM.md §4) */}
          <button type="button" onClick={() => void answer(info, token)} disabled={isBusy} className="h-9 px-4 inline-flex items-center gap-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-sm font-bold text-white whitespace-nowrap disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2">
            {isBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {info.kind === 'tee' ? 'ลงทะเบียนไปด้วย' : isChallenge ? 'ทำด้วยกัน' : 'ไปกัน'}
          </button>
        </div>
      )}
      {isSigningUp && <InviteSignupSheet info={info} returnTo={signupReturn()} onClose={() => setIsSigningUp(false)} />}
    </div>
  );
}
