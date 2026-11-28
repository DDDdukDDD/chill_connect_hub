'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Play } from 'lucide-react';
import type { TripView } from '@/lib/trips/story';

// The player and the example load on the first tap, so the pages that offer it stay light
const TripPlayer = dynamic(() => import('@/components/trips/TripPlayer').then((m) => m.TripPlayer), { ssr: false });

/**
 * "ดูตัวอย่าง" (owner 2026-11-28): plays a finished example story full screen, so a member sees what a memory becomes
 * before making one. `onStart` is the end screen's "เล่าความทรงจำของฉัน"; without it that screen only closes.
 */
export function ExampleTrip({ className = '', onStart }: { className?: string; onStart?: () => void }) {
  const [trip, setTrip] = useState<TripView | null>(null);
  const [loading, setLoading] = useState(false);

  const open = async () => {
    if (loading) return;
    setLoading(true);
    const { EXAMPLE_TRIP } = await import('@/data/exampleTrip');
    setLoading(false);
    setTrip(EXAMPLE_TRIP);
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline ${className}`}
      >
        <Play className="size-4 fill-current" aria-hidden /> ดูตัวอย่างความทรงจำ
      </button>
      {trip && (
        <TripPlayer
          trip={trip}
          onClose={() => setTrip(null)}
          actions={{
            onStart: () => {
              setTrip(null);
              onStart?.();
            },
          }}
        />
      )}
    </>
  );
}
