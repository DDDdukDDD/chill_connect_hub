'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { TripFeedCard } from '@/components/trips/TripList';
import { RetryLine } from '@/components/home/RetryLine';
import type { TripSummary } from '@/lib/trips/service';

// The same grid as the โมเมนต์ tab beside it
const GRID = 'grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-x-1 gap-y-4 sm:gap-x-3 sm:gap-y-5';

/**
 * The Home ความทรงจำ tab (owner 2026-11-29): memories as cover cards, people the reader follows first, then good public
 * ones (GET /api/trips?feed=1), so the tab is rarely empty while few people follow anyone. A small button above starts one's own.
 * `refreshRef`: the feed's pull to refresh calls it.
 */
export function HomeMemoriesGrid({ onToast, refreshRef }: { onToast: (message: string) => void; refreshRef?: React.RefObject<(() => Promise<void>) | null> }) {
  const [trips, setTrips] = useState<TripSummary[] | null>(null);
  const [failed, setFailed] = useState(false);

  /** Resolves true once the list is on screen; a failed load keeps what was there */
  const load = useCallback(async (): Promise<boolean> => {
    setFailed(false);
    try {
      const res = await fetch('/api/trips?feed=1', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !Array.isArray(json?.trips)) throw new Error(`trips ${res.status}`);
      setTrips(json.trips as TripSummary[]);
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (!refreshRef) return;
    refreshRef.current = async () => {
      if (!(await load())) onToast('เชื่อมต่อไม่ได้ ลองใหม่อีกครั้งนะ');
    };
    return () => {
      refreshRef.current = null;
    };
  }, [refreshRef, load, onToast]);

  if (trips === null) {
    if (failed) return <RetryLine roomy onRetry={() => void load()} />;
    return (
      <div className={`mt-4 ${GRID}`} aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-slate-100 lg:rounded-2xl" />
        ))}
      </div>
    );
  }

  return (
    <div className="mt-3 -mx-3 sm:mx-0">
      {/* A small way in above the grid: a whole tile for it was too big (owner 2026-11-29) */}
      <div className="mb-3 flex items-center justify-between gap-3 px-3 sm:px-0">
        <p className="min-w-0 truncate text-sm font-medium text-slate-500">
          {trips.length === 0 ? 'ยังไม่มีความทรงจำ เล่าเรื่องแรกได้เลย' : 'ทริปและวันดีๆ ของทุกคน'}
        </p>
        <Link
          href="/trips/new"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-3.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-200"
        >
          <Plus className="size-4" aria-hidden /> เล่าความทรงจำ
        </Link>
      </div>
      <ul className={GRID}>
        {trips.map((trip) => (
          <li key={trip.id}>
            <TripFeedCard trip={trip} />
          </li>
        ))}
      </ul>
    </div>
  );
}
