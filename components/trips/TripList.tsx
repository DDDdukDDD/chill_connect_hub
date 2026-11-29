'use client';
/* eslint-disable @next/next/no-img-element -- member photos load their phone-made small copy through optimizedImage, not the paid image optimizer */

import Link from 'next/link';
import { avatarImage, optimizedImage, safeImageSrc } from '@/lib/optimizedImage';
import ImgOr from '@/components/ImgOr';
import { nameInitial } from '@/lib/displayName';
import { thaiDateRange, tripTag } from '@/lib/trips/story';
import type { TripSummary } from '@/lib/trips/service';

/**
 * One trip as an editorial photo card: the cover, the tag, the title and the cities on the photo. `byline`: whose it
 * is under the photo (the Home ความทรงจำ tab, where memories come from many people)
 */
export function TripCard({ trip, own, byline = false }: { trip: TripSummary; own?: boolean; byline?: boolean }) {
  const draft = trip.status !== 'published';
  const face = byline ? safeImageSrc(avatarImage(trip.author.avatar, 48)) : undefined;
  const initial = <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[11px] font-bold text-[#1D4ED8]" aria-hidden>{nameInitial(trip.author.name)}</span>;
  return (
    <Link href={own && draft ? `/trips/${trip.id}/edit` : `/trips/${trip.id}`} className="group block">
      <span className="relative block aspect-[4/5] overflow-hidden rounded-3xl bg-slate-100">
        {trip.cover && <img src={optimizedImage(trip.cover, 480)} alt="" loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-105" />}
        <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-slate-900 backdrop-blur">
          <span className={`size-1.5 rounded-full ${draft ? 'bg-amber-500' : 'bg-[#E11D48]'}`} aria-hidden />
          {draft ? 'ร่าง' : tripTag(trip)}
        </span>
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-4 pt-16 text-white">
          <span className="line-clamp-2 block text-sm font-bold leading-snug sm:text-base">{trip.title}</span>
          <span className="mt-1 block truncate text-xs text-white/80">{trip.cities.length ? trip.cities.join(' → ') : thaiDateRange(trip.startsOn, trip.endsOn)}</span>
        </span>
      </span>
      {byline && (
        <span className="mt-2 flex min-w-0 items-center gap-2 px-1">
          {/* A face that will not load falls back to the initial, never a broken picture */}
          {face ? <ImgOr src={face} fallback={initial} className="size-6 shrink-0 rounded-full bg-slate-100 object-cover" /> : initial}
          <span className="truncate text-[13px] font-medium text-slate-700">{trip.author.name}</span>
        </span>
      )}
    </Link>
  );
}

/** The "ทริป" tab of a profile: told trips only (new ones start in My Hub) */
export function ProfileTrips({ trips }: { trips: TripSummary[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {trips.map((trip) => (
        <li key={trip.id}>
          <TripCard trip={trip} />
        </li>
      ))}
    </ul>
  );
}
