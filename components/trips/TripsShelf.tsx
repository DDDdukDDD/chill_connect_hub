'use client';
/* eslint-disable @next/next/no-img-element -- member photos load their phone-made small copy through optimizedImage, not the paid image optimizer */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { optimizedImage } from '@/lib/optimizedImage';
import { thaiDateRange, tripLength, tripTag } from '@/lib/trips/story';
import type { TripSummary } from '@/lib/trips/service';

/**
 * One memory the size of the other rows in the feed (ที่เที่ยว, อีเวนต์: 200 px, a 4:3 photo, the text under it), owner
 * 2026-11-30: the tall story card was small on phones and its title covered the photo. Profiles keep TripCard.
 */
function ShelfCard({ trip }: { trip: TripSummary }) {
  const where = trip.cities.length ? trip.cities.join(' → ') : '';
  return (
    <Link href={`/trips/${trip.id}`} className="group block space-y-1.5">
      <span className="relative block aspect-[4/3] overflow-hidden rounded-2xl bg-slate-100">
        {trip.cover && <img src={optimizedImage(trip.cover, 480)} alt="" loading="lazy" className="size-full object-cover" />}
        {/* Where it went, as on the ความทรงจำ tab (TripFeedCard, owner 2026-11-29), not "ความทรงจำ n วัน" */}
        <span className="absolute bottom-1.5 right-1.5 inline-flex max-w-[calc(100%-0.75rem)] items-center gap-1 rounded-full bg-black/30 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-[2px] [text-shadow:0_1px_2px_rgb(0_0_0/0.45)]">
          <span className="size-1.5 shrink-0 rounded-full bg-[#FB7185]" aria-hidden />
          <span className="truncate">{where || tripTag(trip)}</span>
        </span>
      </span>
      <span className="block text-sm font-semibold leading-snug text-slate-900 line-clamp-2 group-hover:underline">{trip.title}</span>
      <span className="block truncate text-xs text-slate-500">{thaiDateRange(trip.startsOn, trip.endsOn)}{where ? ` · ${tripLength(trip)} วัน` : ''}</span>
    </Link>
  );
}

/**
 * Newest trip stories in the member feed (docs/TRIPS_PLAN.md): a sideways row of story cards. Draws nothing until
 * there is a published trip the member may see.
 */
export function TripsShelf() {
  const [trips, setTrips] = useState<TripSummary[]>([]);
  useEffect(() => {
    let live = true;
    fetch('/api/trips', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json: { trips?: TripSummary[] }) => {
        if (live) setTrips(json.trips ?? []);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!trips.length) return null;
  return (
    <section className="border-b border-slate-200 py-5">
      <h2 className="px-4 text-base font-bold text-slate-900 sm:px-0">ความทรงจำจากเพื่อนๆ</h2>
      <p className="mt-0.5 px-4 text-xs text-slate-500 sm:px-0">แตะเพื่อดูเรื่องเต็มจอ</p>
      <ul className="mt-3 flex snap-x gap-3 overflow-x-auto px-4 scroll-px-4 pb-1 [scrollbar-width:none] sm:px-0 sm:scroll-px-0">
        {trips.map((trip) => (
          <li key={trip.id} className="w-[200px] shrink-0 snap-start">
            <ShelfCard trip={trip} />
          </li>
        ))}
      </ul>
    </section>
  );
}
