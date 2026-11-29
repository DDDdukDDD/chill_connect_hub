'use client';
/* eslint-disable @next/next/no-img-element -- member photos load their phone-made small copy through optimizedImage, not the paid image optimizer */

import Link from 'next/link';
import { avatarImage, optimizedImage, safeImageSrc } from '@/lib/optimizedImage';
import ImgOr from '@/components/ImgOr';
import { nameInitial } from '@/lib/displayName';
import { thaiDateRange, tripLength, tripTag } from '@/lib/trips/story';
import type { TripSummary } from '@/lib/trips/service';

/** One trip as an editorial photo card: the cover, the tag, the title and the cities on the photo (profiles) */
export function TripCard({ trip, own }: { trip: TripSummary; own?: boolean }) {
  const draft = trip.status !== 'published';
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
    </Link>
  );
}

/**
 * A memory in the Home ความทรงจำ tab, built like a moment in the โมเมนต์ grid beside it (owner 2026-11-29): the photo
 * clean, the tag at its bottom right, then the title, where and when, and whose it is under the photo.
 */
export function TripFeedCard({ trip }: { trip: TripSummary }) {
  const face = safeImageSrc(avatarImage(trip.author.avatar, 48));
  const initial = <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[10px] font-bold text-[#1D4ED8] lg:size-6 lg:text-[11px]" aria-hidden>{nameInitial(trip.author.name)}</span>;
  const where = trip.cities.length ? trip.cities.join(' → ') : '';
  return (
    <article className="flex min-w-0 flex-col">
      <Link href={`/trips/${trip.id}`} className="group block rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 lg:rounded-2xl">
        <span className="relative block aspect-[3/4] overflow-hidden rounded-xl bg-slate-100 transition-[filter] duration-200 group-hover:brightness-95 lg:rounded-2xl">
          {trip.cover && <img src={optimizedImage(trip.cover, 384)} alt={trip.title} loading="lazy" className="size-full object-cover" />}
          {/* Glass, as the place label on a moment, so the photo still shows behind it */}
          <span className="absolute bottom-1.5 right-1.5 inline-flex max-w-[calc(100%-0.75rem)] items-center gap-1 rounded-full bg-black/30 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-[2px] [text-shadow:0_1px_2px_rgb(0_0_0/0.45)] lg:bottom-2.5 lg:right-2.5 lg:px-2.5 lg:py-1 lg:text-xs">
            <span className="size-1.5 shrink-0 rounded-full bg-[#FB7185]" aria-hidden />
            {/* Where it went reads better than "ความทรงจำ n วัน" (owner 2026-11-29); the days move to the line below */}
            <span className="truncate">{where || tripTag(trip)}</span>
          </span>
        </span>
      </Link>
      <Link href={`/trips/${trip.id}`} tabIndex={-1} aria-hidden="true" className="mt-1.5 line-clamp-2 px-0.5 text-[13px] font-medium leading-relaxed text-slate-800 hover:text-slate-950 lg:mt-2 lg:text-sm">
        {trip.title}
      </Link>
      <p className="truncate px-0.5 text-xs text-slate-500 lg:text-[13px]">{thaiDateRange(trip.startsOn, trip.endsOn)}{where ? ` · ${tripLength(trip)} วัน` : ''}</p>
      <div className="mt-auto flex min-w-0 items-center gap-1.5 px-0.5 pt-1.5 text-xs font-medium text-slate-600 lg:pt-2 lg:text-[13px]">
        {/* A face that will not load falls back to the initial, never a broken picture */}
        {face ? <ImgOr src={face} fallback={initial} className="size-5 shrink-0 rounded-full bg-slate-100 object-cover lg:size-6" /> : initial}
        <span className="truncate">{trip.author.name}</span>
      </div>
    </article>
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
