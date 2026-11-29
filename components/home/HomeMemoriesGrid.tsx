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
 * ones (GET /api/trips?feed=1), so the tab is rarely empty while few people follow anyone. The first tile starts one's own.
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
    <div className="mt-4 -mx-3 sm:mx-0">
      {trips.length === 0 && (
        <p className="pb-4 pt-2 text-center text-sm font-medium text-slate-500">ยังไม่มีความทรงจำ ทริปเที่ยว วันไปวิ่ง หรือวันดีๆ เล่าเป็นเรื่องแรกได้เลย</p>
      )}
      <ul className={GRID}>
        {/* One's own first, as on a profile grid: the way in to tell a memory sits where memories are */}
        <li>
          <Link
            href="/trips/new"
            className="group flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-xl lg:rounded-2xl border-2 border-dashed border-slate-200 text-slate-600 transition-colors hover:border-[#2563EB] hover:text-[#2563EB]"
          >
            <span className="flex size-11 items-center justify-center rounded-full bg-blue-50 text-[#2563EB]">
              <Plus className="size-5" aria-hidden />
            </span>
            <span className="text-sm font-semibold">เล่าความทรงจำ</span>
          </Link>
        </li>
        {trips.map((trip) => (
          <li key={trip.id}>
            <TripFeedCard trip={trip} />
          </li>
        ))}
      </ul>
    </div>
  );
}
