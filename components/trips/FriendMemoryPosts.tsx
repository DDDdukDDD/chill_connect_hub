'use client';
/* eslint-disable @next/next/no-img-element -- member photos load their phone-made small copy through optimizedImage, not the paid image optimizer */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Play } from 'lucide-react';
import ImgOr from '@/components/ImgOr';
import { avatarImage, optimizedImage, safeImageSrc } from '@/lib/optimizedImage';
import { nameInitial } from '@/lib/displayName';
import { thaiDateRange, tripTag } from '@/lib/trips/story';
import type { TripSummary } from '@/lib/trips/service';

type FriendMemory = TripSummary & { timeAgo?: string };

/**
 * A friend's new memory as a post in the main feed (owner 2026-11-29: "once a friend adds a memory it should be shown
 * under the main feed"). The newest of each person the member follows (two at most), published in the last 7 days
 * (GET /api/trips?friends=1), told like their posts: the face and name, the cover, the title. A tap plays the story.
 * Draws nothing when no friend has told one; everyone else's memories stay in the shelf further down (TripsShelf).
 */
export function FriendMemoryPosts() {
  const [trips, setTrips] = useState<FriendMemory[]>([]);
  useEffect(() => {
    let live = true;
    fetch('/api/trips?friends=1', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json: { trips?: FriendMemory[] }) => live && setTrips(json.trips ?? []))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!trips.length) return null;
  return (
    <>
      {trips.map((trip) => (
        <MemoryPost key={trip.id} trip={trip} />
      ))}
    </>
  );
}

function MemoryPost({ trip }: { trip: FriendMemory }) {
  const face = safeImageSrc(avatarImage(trip.author.avatar, 80));
  const initial = <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-bold text-[#1D4ED8]" aria-hidden>{nameInitial(trip.author.name)}</span>;
  const play = `/trips/${trip.id}?play=1`;
  const where = trip.cities.length ? trip.cities.join(' → ') : '';
  return (
    <article className="border-b border-slate-200 py-5">
      <header className="flex items-center gap-2.5">
        <Link href={`/profile?id=${encodeURIComponent(trip.author.id)}`} className="shrink-0" aria-label={trip.author.name}>
          {face ? <ImgOr src={face} fallback={initial} className="size-10 rounded-full bg-slate-100 object-cover" /> : initial}
        </Link>
        <p className="min-w-0 flex-1 text-sm leading-snug text-slate-600">
          <Link href={`/profile?id=${encodeURIComponent(trip.author.id)}`} className="font-semibold text-slate-900 hover:underline">{trip.author.name}</Link>
          {' '}เล่าความทรงจำใหม่
          {trip.timeAgo && <span className="block text-xs text-slate-500">{trip.timeAgo}</span>}
        </p>
      </header>

      {/* Full screen width on phones, as photos in posts are */}
      <Link href={play} className="group mt-3 -mx-4 block sm:mx-0" aria-label={`เล่นความทรงจำ ${trip.title}`}>
        <span className="relative block aspect-[4/5] overflow-hidden bg-slate-100 sm:rounded-2xl">
          {trip.cover && <img src={optimizedImage(trip.cover, 640)} alt={trip.title} loading="lazy" className="size-full object-cover transition-[filter] duration-200 group-hover:brightness-95" />}
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow-lg transition-transform group-hover:scale-105">
              <Play className="size-6 translate-x-0.5 fill-current" aria-hidden />
            </span>
          </span>
          <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-black/30 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-[2px] [text-shadow:0_1px_2px_rgb(0_0_0/0.45)]">
            <span className="size-1.5 rounded-full bg-[#FB7185]" aria-hidden />
            {tripTag(trip)}
          </span>
        </span>
      </Link>

      <Link href={`/trips/${trip.id}`} className="mt-3 block text-[15px] font-semibold leading-snug text-slate-900 hover:underline">{trip.title}</Link>
      <p className="mt-0.5 truncate text-[13px] text-slate-500">
        {where ? `${where} · ` : ''}{thaiDateRange(trip.startsOn, trip.endsOn)} · {trip.itemCount} โมเมนต์
      </p>
    </article>
  );
}
