'use client';

/* eslint-disable @next/next/no-img-element -- the poster preview is a local blob, member avatars come from storage */
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Download, Link2, Loader2, Share2 } from 'lucide-react';
import { avatarImage } from '@/lib/optimizedImage';
import { dialogButton } from '@/components/auth/DialogShell';
import { usePoster, type PosterPerson, type PosterSpec } from '@/components/invites/storyPoster';

type Invitee = { id: string; displayName: string; avatarUrl?: string; joinedAt: string; wentTogether: boolean };

/**
 * "ตั๋วเพื่อนซี้" (owner 2026-10-25): the member's invitation and the friends who signed up with it. Its one job: get a
 * friend to sign up and go to a ตี้ together. The reward comes from the challenge (friend-ticket), once both are
 * checked in at the same ตี้, never from the sign-up alone.
 * Since 2026-11-29 (owner) it leads with a story poster: the member's face on their own moments, and a QR that signs a
 * friend up with their code, for IG Story, Facebook and TikTok; the link stays one tap away.
 */
/** `heading`: shown on a page (the challenge), where no dialog title says what this is */
export function InviteFriendsCard({ questHref = '/challenges/friend-ticket', className = '', heading = false }: { questHref?: string; className?: string; heading?: boolean }) {
  const [data, setData] = useState<{ url: string; me?: PosterPerson; invitees: Invitee[] } | null>(null);
  // undefined: still asking; '' : no photo of theirs (the brand background)
  const [photo, setPhoto] = useState<string | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/member/invite', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => alive && json.success && setData({ url: json.url, me: json.me, invitees: json.invitees }))
      .catch(() => {});
    // The member's own latest photo, behind their face on the poster
    fetch('/api/moments?tab=mine&page=1&limit=8', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => alive && setPhoto(((json.moments ?? []) as { images?: string[] }[]).map((m) => m.images?.[0]).find(Boolean) ?? ''))
      .catch(() => alive && setPhoto(''));
    return () => {
      alive = false;
    };
  }, []);

  const toast = useCallback((message: string) => {
    setNote(message);
    window.setTimeout(() => setNote(''), 3000);
  }, []);
  const spec = useMemo<PosterSpec | null>(
    () => (data?.me && photo !== undefined ? { kind: 'friend', ...(photo ? { photo } : {}), by: data.me, url: data.url } : null),
    [data, photo]
  );
  const poster = usePoster(spec, 'chillwaa-invite.jpg', toast);

  if (!data) return null;
  const message = 'มาออกไปใช้ชีวิตด้วยกัน สมัคร Chillwaa ผ่านลิงก์นี้ แล้วไปตี้แรกด้วยกันนะ';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(data.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('คัดลอกลิงก์นี้', data.url);
    }
  };
  const shareLink = async () => {
    if (navigator.share) {
      await navigator.share({ title: 'ชวนเพื่อนมา Chillwaa', text: message, url: data.url }).catch(() => undefined);
      return;
    }
    void copy();
  };
  const quick = 'flex flex-col items-center gap-1.5 text-[13px] font-semibold text-slate-700 cursor-pointer disabled:cursor-not-allowed disabled:text-slate-400 focus-visible:outline-hidden';
  const round = 'w-12 h-12 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors';

  return (
    <div className={className}>
      {heading && <h2 className="mb-4 text-center text-lg font-bold text-slate-900">ตั๋วเพื่อนซี้</h2>}
      {/* The poster itself, as it will look in a story */}
      <div className="flex justify-center">
        <div className="relative h-[min(42dvh,360px)] aspect-[9/16] overflow-hidden rounded-2xl bg-slate-900 shadow-xl ring-1 ring-black/5">
          {poster.preview ? (
            <img src={poster.preview} alt="ตัวอย่างรูปชวนเพื่อนสำหรับลงสตอรี่ มีคิวอาร์โค้ดให้สแกนสมัคร" className="size-full object-cover animate-fade-in" />
          ) : (
            <div className="size-full animate-pulse bg-gradient-to-br from-[#0B3B2E] via-[#123F4A] to-[#EA5A1A] opacity-80" aria-hidden="true" />
          )}
        </div>
      </div>

      {/* Two set lines, so Thai never breaks mid-word (ทั้ง|คู่) */}
      <p className="mt-4 text-center text-sm text-slate-600 leading-relaxed">
        <span className="block">ลงสตอรี่ให้เพื่อนสแกนสมัคร แล้วไปตี้เดียวกัน</span>
        <span className="block">
          ได้ XP ทั้งคู่ ·{' '}
          <Link href={questHref} className="font-bold text-[#2563EB] hover:underline whitespace-nowrap">ดูกติกา</Link>
        </span>
      </p>

      <button type="button" onClick={() => void poster.share()} disabled={!poster.ready} className={`${dialogButton.primary} mt-4 w-full`}>
        {poster.ready ? <Share2 className="w-5 h-5" aria-hidden="true" /> : <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />}
        แชร์ลงสตอรี่
      </button>
      <p className="mt-1.5 text-center text-xs text-slate-500">IG · Facebook · TikTok · LINE</p>

      <div className="mt-4 flex justify-center gap-8">
        <button type="button" onClick={() => void shareLink()} className={quick}>
          <span className={round}><Link2 className="w-5 h-5" aria-hidden="true" /></span>
          ส่งลิงก์
        </button>
        <button type="button" onClick={() => void copy()} className={quick}>
          <span className={round}>{copied ? <Check className="w-5 h-5 text-emerald-600" aria-hidden="true" /> : <Copy className="w-5 h-5" aria-hidden="true" />}</span>
          {copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
        </button>
        <button type="button" onClick={poster.save} disabled={!poster.ready} className={quick}>
          <span className={round}><Download className="w-5 h-5" aria-hidden="true" /></span>
          บันทึกรูป
        </button>
      </div>
      {(note || poster.failed) && (
        <p className="mt-3 text-center text-sm font-medium text-slate-600" role="status">{note || 'ทำรูปไม่สำเร็จ ส่งลิงก์แทนได้เลย'}</p>
      )}

      {data.invitees.length > 0 && (
        <div className="mt-6 border-t border-slate-100 pt-4">
          <p className="text-sm font-bold text-slate-800">เพื่อนที่สมัครผ่านลิงก์ของคุณ {data.invitees.length} คน</p>
          <ul className="mt-2 space-y-2">
            {data.invitees.map((friend) => (
              <li key={friend.id} className="flex items-center gap-3">
                {friend.avatarUrl ? (
                  <img src={avatarImage(friend.avatarUrl)} alt="" className="w-9 h-9 rounded-full object-cover" />
                ) : (
                  <span className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-sm font-bold text-slate-600">{friend.displayName.slice(0, 1)}</span>
                )}
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{friend.displayName}</span>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${friend.wentTogether ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                  {friend.wentTogether ? 'ไปตี้ด้วยกันแล้ว' : 'ยังไม่ได้ไปตี้ด้วยกัน'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
