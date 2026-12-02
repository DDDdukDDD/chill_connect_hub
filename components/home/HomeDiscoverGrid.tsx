'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { FeedItem } from '@/lib/moments/service';
import { MomentGrid } from '@/components/moments/MomentShowcase';
import { call } from '@/components/home/HomeMomentFeed';
import { RetryLine } from '@/components/home/RetryLine';

const PAGE_SIZE = 24;

/**
 * สำหรับคุณ seen as a photo grid (owner 2026-12-03, BE-521; it was the โมเมนต์ tab): the same posts ranked the same way as
 * the feed, quicker to look through. A swipe to the right on the feed opens it and another goes back. /moments stays the
 * public page for visitors and search engines.
 */
/**
 * `start`: what the feed has loaded when the grid first opens, so it shows at once and goes on from there.
 * `refreshRef`: the feed's pull to refresh calls it to load the newest posts again
 */
export function HomeDiscoverGrid({ start, onToast, refreshRef }: { start?: { moments: FeedItem[]; page: number; cursor?: string; hasMore: boolean }; onToast: (message: string) => void; refreshRef?: React.RefObject<(() => Promise<void>) | null> }) {
  const [moments, setMoments] = useState<FeedItem[]>(() => start?.moments.filter((m) => m.images?.[0]) ?? []);
  const [page, setPage] = useState(start?.page ?? 0);
  const [cursor, setCursor] = useState(start?.cursor);
  const [hasMore, setHasMore] = useState(start?.hasMore ?? true);
  const started = useRef(Boolean(start));
  const [isLoading, setIsLoading] = useState(false);
  // The last load failed: a ลองใหม่ line instead of stopping quietly (or a skeleton forever on the first page)
  const [failed, setFailed] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  /** Resolves true once the page is on screen */
  const load = useCallback(async (nextPage: number, after?: string): Promise<boolean> => {
    setIsLoading(true);
    setFailed(false);
    try {
      const params = new URLSearchParams({ tab: 'foryou', limit: String(PAGE_SIZE), page: String(nextPage), ...(after ? { cursor: after } : {}) });
      const json = await fetch(`/api/moments?${params}`, { cache: 'no-store' }).then((res) => {
        if (!res.ok) throw new Error(`moments ${res.status}`);
        return res.json();
      });
      const list: FeedItem[] = (json.moments ?? []).filter((m: FeedItem) => m.images?.[0]);
      setMoments((prev) => (nextPage === 1 ? list : [...prev, ...list.filter((m) => !prev.some((p) => p.id === m.id))]));
      setPage(nextPage);
      setHasMore(Boolean(json.pagination?.hasNextPage));
      setCursor(json.pagination?.nextCursor);
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!started.current) void load(1);
  }, [load]);
  useEffect(() => {
    if (!refreshRef) return;
    refreshRef.current = async () => {
      if (!(await load(1))) onToast('เชื่อมต่อไม่ได้ ลองใหม่อีกครั้งนะ');
    };
    return () => {
      refreshRef.current = null;
    };
  }, [refreshRef, load, onToast]);

  // More cards as the reader nears the end
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || isLoading || failed || page === 0) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && void load(page + 1, cursor), { rootMargin: '600px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, isLoading, failed, load, page, cursor]);

  // Optimistic heart, put back with a message if the server says no (as on /moments)
  const toggleLike = (moment: FeedItem) => {
    const action = moment.isLiked ? 'unlike' : 'like';
    const flip = (liked: boolean) =>
      setMoments((prev) => prev.map((m) => (m.id === moment.id ? { ...m, isLiked: liked, likesCount: m.likesCount + (liked ? 1 : -1) } : m)));
    flip(action === 'like');
    void call(`/api/moments/${encodeURIComponent(moment.id)}/actions`, 'POST', { action }).then((result) => {
      if (!result.ok) {
        flip(action !== 'like');
        onToast(result.message);
      }
    });
  };

  if (page === 0 && failed) return <RetryLine roomy onRetry={() => void load(1)} />;
  if (page === 0) {
    return (
      <div className="mt-4 -mx-3 sm:mx-0 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-x-1 sm:gap-x-2 gap-y-4" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="aspect-[4/5] animate-pulse rounded-2xl bg-slate-100" />
        ))}
      </div>
    );
  }

  return (
    // Phones: 4px from the screen edge and 4px between tiles (owner 2026-11-27), so the photos get the width
    <div className="mt-4 -mx-3 sm:mx-0">
      {moments.length === 0 ? (
        <p className="py-10 text-center text-sm font-medium text-slate-500">ยังไม่มีโมเมนต์ ออกไปเที่ยวแล้วมาเล่าให้เพื่อนๆ ฟังกัน</p>
      ) : (
        <MomentGrid items={moments} onLike={toggleLike} className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-x-1 gap-y-4 sm:gap-x-3 sm:gap-y-5" />
      )}
      {hasMore && <div ref={sentinelRef} aria-hidden="true" />}
      {failed && !isLoading && <RetryLine onRetry={() => void load(page + 1, cursor)} />}
      {isLoading && (
        <div className="py-6 flex justify-center" role="status" aria-label="กำลังโหลดโมเมนต์">
          <span className="w-6 h-6 rounded-full border-2 border-slate-200 border-t-slate-600 animate-spin" />
        </div>
      )}
      {!hasMore && moments.length > PAGE_SIZE && <p className="py-8 text-center text-[13px] font-medium text-slate-500">ดูครบทุกโมเมนต์แล้ว</p>}
    </div>
  );
}
