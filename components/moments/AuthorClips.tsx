'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Play } from 'lucide-react';
import { SwipeBack } from '@/components/chat/SwipeBack';
import { MomentAvatar } from '@/components/moments/CommentThread';
import { optimizedImage } from '@/lib/optimizedImage';
import type { FeedItem } from '@/lib/moments/service';

export interface AuthorLine {
  id: string;
  name: string;
  avatar: string;
  /** Newest first */
  clips: FeedItem[];
  total?: number;
  /** undefined: nothing read yet; null: no more */
  cursor?: string | null;
  failed?: boolean;
}

/**
 * What is to the left in the Reel (owner 2026-12-04): one member's clips on a page of their own, so it is clear
 * whose they are before one plays. A tap plays it, and up and down then stays with this member. To the right goes back
 * to the clip that was playing.
 */
export function AuthorClips({ author, currentId, isFollowing, onFollow, onPick, onMore, onBack }: {
  author: AuthorLine;
  currentId: string;
  /** undefined: no follow button (the reader's own clips, sample members) */
  isFollowing?: boolean;
  onFollow: () => void;
  onPick: (index: number) => void;
  onMore: () => void;
  onBack: () => void;
}) {
  const isFirstLoad = author.cursor === undefined && !author.failed;
  const profile = `/profile?id=${encodeURIComponent(author.id)}`;

  return (
    <SwipeBack onBack={onBack} className="h-full bg-white pt-[env(safe-area-inset-top)] flex flex-col">
      <div className="shrink-0 flex items-center gap-2 h-16 px-2 sm:px-4 border-b border-slate-100">
        <button type="button" onClick={onBack} aria-label="กลับไปคลิปที่ดูอยู่" className="w-11 h-11 shrink-0 rounded-full hover:bg-slate-100 text-slate-800 flex items-center justify-center cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB]">
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        <Link href={profile} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl">
          <MomentAvatar name={author.name} src={author.avatar} className="w-10 h-10 text-sm" />
          <span className="min-w-0">
            <span className="block truncate text-base font-bold leading-tight text-slate-900">{author.name}</span>
            <span className="block text-[13px] leading-tight text-slate-500">{author.total ? `${author.total.toLocaleString()} คลิป · ดูโปรไฟล์` : 'ดูโปรไฟล์'}</span>
          </span>
        </Link>
        {isFollowing === false && (
          <button type="button" onClick={onFollow} className="shrink-0 h-10 px-4 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-semibold text-white cursor-pointer">
            ติดตาม
          </button>
        )}
        {isFollowing && <span className="shrink-0 pr-2 text-sm text-slate-500">กำลังติดตาม</span>}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <ul aria-label={`คลิปของ ${author.name}`} className="mx-auto grid max-w-4xl grid-cols-3 gap-0.5 sm:grid-cols-4 sm:gap-2 sm:p-4">
          {isFirstLoad && [0, 1, 2, 3, 4, 5].map((i) => <li key={i} aria-hidden="true" className="aspect-[9/16] animate-pulse bg-slate-100 sm:rounded-xl" />)}
          {author.clips.map((clip, i) => (
            <li key={clip.id}>
              <button type="button" onClick={() => onPick(i)} aria-label={`เล่นคลิป ${clip.caption.slice(0, 60) || i + 1}`} className="relative block aspect-[9/16] w-full overflow-hidden bg-slate-100 sm:rounded-xl cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB]">
                {/* eslint-disable-next-line @next/next/no-img-element -- member upload */}
                {clip.images[0] && <img src={optimizedImage(clip.images[0], 384)} alt="" loading="lazy" decoding="async" draggable={false} className="absolute inset-0 h-full w-full object-cover" />}
                {clip.id === currentId ? (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-sm font-semibold text-white">กำลังดู</span>
                ) : (
                  <Play className="absolute bottom-2 left-2 h-4 w-4 fill-white text-white drop-shadow" aria-hidden="true" />
                )}
              </button>
            </li>
          ))}
        </ul>
        {author.failed && (
          <p className="px-4 py-10 text-center text-sm text-slate-600">
            โหลดคลิปไม่สำเร็จ{' '}
            <button type="button" onClick={onMore} className="min-h-11 px-1 font-semibold text-[#2563EB] hover:underline cursor-pointer">
              ลองใหม่
            </button>
          </p>
        )}
        {author.cursor && !author.failed && (
          <button type="button" onClick={onMore} className="mx-auto mt-4 flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
            ดูเพิ่ม
          </button>
        )}
        {author.cursor === null && author.clips.length === 1 && author.clips[0].id === currentId && (
          <p className="px-6 py-8 text-center text-sm text-slate-500">ตอนนี้มีคลิปเดียว ดูรูปและทริปอื่นได้ในโปรไฟล์</p>
        )}
      </div>
    </SwipeBack>
  );
}
