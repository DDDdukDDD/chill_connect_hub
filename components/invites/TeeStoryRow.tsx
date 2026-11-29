'use client';

/* eslint-disable @next/next/no-img-element -- the poster is a local blob made in the browser */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Loader2, Share2, X } from 'lucide-react';
import { usePoster, type PosterPerson, type PosterSpec } from '@/components/invites/storyPoster';

/** What a ตี้'s story poster shows; the page builds it from what it already displays */
export interface TeePoster {
  cover?: string;
  title: string;
  /** Day and time, then the place */
  facts: string[];
  /** "เหลืออีก 4 ที่" */
  badge?: string;
}

/**
 * The top of ชวนไป on a ตี้ (owner 2026-11-29): the ตี้ as a story poster for IG, Facebook and TikTok, whose QR opens
 * the ตี้ with the member's ref code. The real picture is drawn when the sheet opens, so one tap shares it; a tap on
 * the small one shows it large. Sending to friends in Chillwaa stays the sheet's main button below.
 */
export function TeeStoryRow({ teeId, poster }: { teeId: string; poster: TeePoster }) {
  const [me, setMe] = useState<{ code: string; person: PosterPerson } | null>(null);
  const [note, setNote] = useState('');
  const [large, setLarge] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/member/invite', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => alive && json.success && json.me && setMe({ code: json.code, person: json.me }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const toast = useCallback((message: string) => {
    setNote(message);
    window.setTimeout(() => setNote(''), 3000);
  }, []);
  const spec = useMemo<PosterSpec | null>(
    () =>
      me
        ? {
            kind: 'tee',
            ...(poster.cover ? { cover: poster.cover } : {}),
            title: poster.title,
            facts: poster.facts,
            ...(poster.badge ? { badge: poster.badge } : {}),
            by: me.person,
            url: `${window.location.origin}/community/${encodeURIComponent(teeId)}?ref=${encodeURIComponent(me.code)}`,
          }
        : null,
    [me, poster, teeId]
  );
  const story = usePoster(spec, `chillwaa-tee-${teeId.slice(0, 8)}.jpg`, toast);
  if (story.failed) return null;

  return (
    <div className="mb-4 flex items-center gap-3.5 rounded-2xl bg-gradient-to-br from-[#FFF4EC] to-[#EEF6FF] p-3">
      <button
        type="button"
        onClick={() => story.preview && setLarge(true)}
        aria-label="ดูรูปสตอรี่ขนาดใหญ่"
        className="relative h-[112px] aspect-[9/16] shrink-0 overflow-hidden rounded-xl bg-slate-900 shadow-md ring-1 ring-black/5 cursor-pointer"
      >
        {story.preview ? (
          <img src={story.preview} alt="" className="size-full object-cover animate-fade-in" />
        ) : (
          <span className="block size-full animate-pulse bg-gradient-to-br from-[#0B3B2E] via-[#123F4A] to-[#EA5A1A]" aria-hidden="true" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-slate-900">ลงสตอรี่ชวนเพื่อน</p>
        <p className="mt-0.5 text-[13px] leading-snug text-slate-600">เพื่อนสแกน QR เข้าร่วมได้เลย</p>
        <div className="mt-2.5 flex items-center gap-2">
          {/* Dark, not blue: inviting friends below stays the sheet's one primary button */}
          <button
            type="button"
            onClick={() => void story.share()}
            disabled={!story.ready}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-900 px-4 text-[13px] font-bold text-white transition-colors hover:bg-slate-800 disabled:bg-slate-300 cursor-pointer disabled:cursor-wait"
          >
            {story.ready ? <Share2 className="h-4 w-4" aria-hidden="true" /> : <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            แชร์ลงสตอรี่
          </button>
          <button
            type="button"
            onClick={story.save}
            disabled={!story.ready}
            aria-label="บันทึกรูป"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-700 transition-colors hover:bg-slate-100 disabled:text-slate-300 cursor-pointer"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {note && <p className="mt-1.5 text-xs font-medium text-slate-600" role="status">{note}</p>}
      </div>

      {large && story.preview &&
        createPortal(
          <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-4 bg-black/80 p-5 backdrop-blur-sm animate-fade-in" onClick={() => setLarge(false)} role="dialog" aria-modal="true" aria-label="รูปสตอรี่ชวนเพื่อน">
            <img src={story.preview} alt="รูปสตอรี่ชวนเพื่อนมาตี้ มีคิวอาร์โค้ดให้สแกนเข้าร่วม" className="max-h-[78dvh] w-auto rounded-2xl shadow-2xl" onClick={(e) => e.stopPropagation()} />
            <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
              <button type="button" onClick={() => void story.share()} className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full bg-white px-5 text-sm font-bold text-slate-900 cursor-pointer">
                <Share2 className="h-4 w-4" aria-hidden="true" /> แชร์ลงสตอรี่
              </button>
              <button type="button" onClick={() => setLarge(false)} aria-label="ปิด" className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white cursor-pointer">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
