'use client';
/* eslint-disable @next/next/no-img-element -- member photos load their small copies, with the original as fallback */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { InviteIcon } from '@/components/icons/InviteIcon';
import { InviteSheet, type InviteTarget } from '@/components/invites/InviteSheet';
import { MomentAvatar } from '@/components/moments/CommentThread';
import { MomentGrid } from '@/components/moments/MomentShowcase';
import { call } from '@/components/home/HomeMomentFeed';
import { RetryLine } from '@/components/home/RetryLine';
import { optimizedImage, safeImageSrc } from '@/lib/optimizedImage';
import type { FeedItem } from '@/lib/moments/service';
import type { WhereFeed, WhereTile } from '@/lib/moments/whereToGo';

const GRID = 'grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5';
const FOCUS = 'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2';

/**
 * What was on screen when the tab was left for a moment or a place: shown again at once on the way back, before anything
 * loads. In memory only: a reload starts fresh.
 */
let left: { feed: WhereFeed; place: { tile: WhereTile; moments: FeedItem[] | null; scrollTop: number } | null } | null = null;

/** A photo at the size shown; a small copy that fails falls back to the original, then to the tinted frame */
function Photo({ src, width, alt = '', className }: { src: string; width: number; alt?: string; className: string }) {
  const [step, setStep] = useState(0);
  const url = step === 0 ? optimizedImage(src, width) : safeImageSrc(src);
  if (step > 1 || !url) return <span className={`${className} bg-slate-100`} aria-hidden="true" />;
  return <img src={url} alt={alt} loading="lazy" onError={() => setStep((s) => s + 1)} className={className} />;
}

/** A place's photos in one frame: one big, and two more when people took enough. `wide`: the first place on a phone */
function Photos({ images, name, wide }: { images: string[]; name: string; wide?: boolean }) {
  const [big, ...rest] = images;
  if (rest.length === 0) return <Photo src={big} width={wide ? 828 : 640} alt={name} className="block h-full w-full object-cover" />;
  return (
    <span className={`grid h-full w-full gap-[3px] ${wide ? 'grid-cols-[2fr_1fr] grid-rows-2 sm:grid-cols-2 sm:grid-rows-[1fr_32%]' : 'grid-cols-2 grid-rows-[1fr_32%]'}`}>
      <Photo src={big} width={640} alt={name} className={`block h-full min-h-0 w-full object-cover ${wide ? 'row-span-2 sm:row-span-1 sm:col-span-2' : 'col-span-2'}`} />
      {rest.map((src) => (
        <Photo key={src} src={src} width={384} className="block h-full min-h-0 w-full object-cover" />
      ))}
    </span>
  );
}

function Faces({ faces, size }: { faces: WhereTile['faces']; size: string }) {
  return (
    <span className="flex shrink-0 -space-x-2" aria-hidden="true">
      {faces.map((f, i) => (
        <span key={`${f.name}-${i}`} className="rounded-full ring-2 ring-white">
          <MomentAvatar name={f.name} src={f.avatar} className={size} />
        </span>
      ))}
    </span>
  );
}

/**
 * Home's "ไปไหนดี" (owner 2026-12-03, BE-521; mock-up: one tile is one place). Where people really went, the places of
 * people the reader follows first; a tile opens the moments from there with "ชวนไป" under the thumb. While few places have
 * moments, places nobody has posted from yet follow. No search or filter here: that is กิจกรรม's job.
 * `refreshRef`: the feed's pull to refresh calls it. `onLeave`: a link is about to leave Home from here.
 */
export function HomeWhereGrid({ active, onToast, refreshRef, onLeave }: { active: boolean; onToast: (message: string) => void; refreshRef?: React.RefObject<(() => Promise<void>) | null>; onLeave: () => void }) {
  const [feed, setFeed] = useState<WhereFeed | null>(() => left?.feed ?? null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(() => left?.place ?? null);
  const [inviting, setInviting] = useState<{ target: InviteTarget; place: string } | null>(null);
  const listScroll = useRef(0);
  const panelRef = useRef<HTMLDivElement>(null);

  // What was kept is used once
  useEffect(() => {
    left = null;
  }, []);

  /** Resolves true once the tiles are on screen; a failed load keeps what was there */
  const load = useCallback(async (): Promise<boolean> => {
    setFailed(false);
    try {
      const res = await fetch('/api/moments/places', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !Array.isArray(json?.tiles)) throw new Error(`places ${res.status}`);
      setFeed({ tiles: json.tiles, fresh: json.fresh ?? [], near: json.near });
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  }, []);
  const hadFeed = useRef(feed !== null);
  useEffect(() => {
    if (!hadFeed.current) void load();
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

  // A place is one step of history, so the phone's back closes it
  useEffect(() => {
    const onPop = () => {
      if (!(window.history.state as { wherePlace?: string } | null)?.wherePlace) setOpen(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openKey = open?.tile.key;
  const isLoadingPlace = Boolean(open && open.moments === null);
  useEffect(() => {
    if (!openKey || !isLoadingPlace) return;
    let live = true;
    fetch(`/api/moments/places?key=${encodeURIComponent(openKey)}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (!live) return;
        if (!json?.success) throw new Error(json?.message);
        setOpen((o) => (o?.tile.key === openKey ? { ...o, tile: json.place, moments: json.moments } : o));
      })
      .catch((error: Error) => {
        if (!live) return;
        onToast(error.message && /[ก-๙]/.test(error.message) ? error.message : 'เชื่อมต่อไม่ได้ ลองใหม่อีกครั้งนะ');
        window.history.back();
      });
    return () => {
      live = false;
    };
  }, [openKey, isLoadingPlace, onToast]);

  // Phones: the place covers the screen, so the page behind stays still. Computers: it takes the grid's place, from its top
  const isOpen = active && Boolean(open);
  useEffect(() => {
    if (!isOpen || !window.matchMedia('(max-width: 1023px)').matches) return;
    const before = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = before;
    };
  }, [isOpen]);
  useLayoutEffect(() => {
    if (!openKey) return;
    const panel = panelRef.current;
    if (panel && left?.place) panel.scrollTop = left.place.scrollTop;
    if (!window.matchMedia('(min-width: 1024px)').matches) return;
    panel?.closest('main')?.scrollIntoView({ block: 'start', behavior: 'instant' });
    return () => window.scrollTo({ top: listScroll.current, behavior: 'instant' });
  }, [openKey]);

  const openPlace = (tile: WhereTile) => {
    listScroll.current = window.scrollY;
    window.history.pushState({ ...(window.history.state ?? {}), wherePlace: tile.key }, '');
    setOpen({ tile, moments: null, scrollTop: 0 });
  };
  /** A link away from Home: keep the tiles, the open place and where the reader was in it */
  const leaving = (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    if (!feed || !(e.target as HTMLElement).closest('a[href^="/"]')) return;
    left = { feed, place: open ? { ...open, scrollTop: panelRef.current?.scrollTop ?? 0 } : null };
    onLeave();
  };
  const toggleLike = (moment: FeedItem) => {
    const action = moment.isLiked ? 'unlike' : 'like';
    const flip = (liked: boolean) =>
      setOpen((o) => o && { ...o, moments: o.moments?.map((m) => (m.id === moment.id ? { ...m, isLiked: liked, likesCount: m.likesCount + (liked ? 1 : -1) } : m)) ?? null });
    flip(action === 'like');
    void call(`/api/moments/${encodeURIComponent(moment.id)}/actions`, 'POST', { action }).then((result) => {
      if (result.ok) return;
      flip(action !== 'like');
      onToast(result.message);
    });
  };

  if (!feed) {
    if (failed) return <RetryLine roomy onRetry={() => void load()} />;
    return (
      <div className={`mt-4 ${GRID} gap-x-2.5 gap-y-6`} aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="aspect-[5/6] animate-pulse rounded-2xl bg-slate-100" />
        ))}
      </div>
    );
  }

  // The first place gets the width on a phone, as long as more follow it
  const lead = feed.tiles.length > 2 && feed.tiles[0].images.length > 1;
  const inviteButton = (tile: WhereTile, className: string) =>
    tile.invite && (
      <button
        type="button"
        onClick={() => setInviting({ target: tile.invite!, place: tile.name })}
        className={`items-center justify-center gap-2.5 whitespace-nowrap rounded-full bg-[#2563EB] font-bold text-white shadow-sm hover:bg-[#1D4ED8] cursor-pointer ${className}`}
      >
        <InviteIcon mono className="h-[19px] w-[44px] shrink-0" />
        ชวนไป
      </button>
    );
  const spotLink = (tile: WhereTile, className: string) =>
    tile.spotId && (
      <Link href={`/spots/${encodeURIComponent(tile.spotId)}`} className={`items-center justify-center whitespace-nowrap rounded-full bg-slate-100 text-[15px] font-bold text-slate-700 hover:bg-slate-200 ${className}`}>
        ดูข้อมูลสถานที่
      </Link>
    );

  return (
    <div onClickCapture={leaving}>
      <div className={`mt-4 -mx-1 sm:mx-0 ${open ? 'lg:hidden' : ''}`}>
        {feed.tiles.length > 0 && (
          <ul className={`${GRID} gap-x-2.5 gap-y-6 sm:gap-x-4`}>
            {feed.tiles.map((tile, i) => {
              const wide = lead && i === 0;
              return (
                <li key={tile.key} className={`min-w-0 ${wide ? 'col-span-2 sm:col-span-1' : ''}`}>
                  <button type="button" onClick={() => openPlace(tile)} className={`group block w-full cursor-pointer rounded-2xl text-left ${FOCUS}`}>
                    <span className={`block overflow-hidden rounded-2xl bg-slate-100 transition-[filter] duration-200 group-hover:brightness-95 ${wide ? 'aspect-[4/3] sm:aspect-[5/6]' : 'aspect-[5/6]'}`}>
                      <Photos images={tile.images} name={tile.name} wide={wide} />
                    </span>
                    <span className="mt-2 block px-1">
                      <span className={`block truncate text-slate-900 ${wide ? 'text-lg font-bold sm:text-[15px] sm:font-semibold' : 'text-[15px] font-semibold'}`}>{tile.name}</span>
                      {tile.sub && <span className="block truncate text-[13px] text-slate-600">{tile.sub}</span>}
                      <span className="mt-0.5 flex min-w-0 items-center gap-2">
                        {wide && (
                          <span className="sm:hidden">
                            <Faces faces={tile.faces} size="w-6 h-6 text-[11px]" />
                          </span>
                        )}
                        <span className="min-w-0 truncate text-[13px] font-semibold text-slate-900">{tile.who}</span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {feed.fresh.length > 0 && (
          <section aria-labelledby="where-fresh" className={feed.tiles.length > 0 ? 'mt-9' : ''}>
            <h3 id="where-fresh" className="px-1 text-lg font-bold leading-snug text-slate-900">
              {feed.near ? 'ใกล้คุณ ยังไม่มีใครไป' : 'ยังไม่มีใครไป'}
              <br />
              เป็นคนแรกไหม
            </h3>
            <ul className="mt-3 grid gap-x-8 gap-y-3.5 xl:grid-cols-2">
              {feed.fresh.map((place) => (
                <li key={place.id} className="flex min-w-0 items-center gap-3">
                  <Link href={`/spots/${encodeURIComponent(place.id)}`} className={`flex min-w-0 flex-1 items-center gap-3 rounded-2xl ${FOCUS}`}>
                    <Photo src={place.image} width={256} className="block size-[88px] shrink-0 rounded-2xl object-cover" />
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-[15px] font-semibold leading-snug text-slate-900">{place.name}</span>
                      <span className="mt-0.5 block truncate text-[13px] text-slate-600">{place.sub}</span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setInviting({ target: { type: 'spot', id: place.id }, place: place.name })}
                    aria-label={`ชวนไป ${place.name}`}
                    className="h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-full bg-slate-100 px-4 text-sm font-bold text-slate-700 hover:bg-slate-200"
                  >
                    ชวนไป
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {feed.tiles.length === 0 && feed.fresh.length === 0 && <p className="py-10 text-center text-sm font-medium text-slate-500">ยังไม่มีที่ไหนให้ดูตอนนี้ ออกไปเที่ยวแล้วแชร์โมเมนต์พร้อมสถานที่ แล้วที่นั่นจะมาอยู่ตรงนี้</p>}
      </div>

      {open && (
        <section aria-label={`โมเมนต์จาก${open.tile.name}`} data-no-swipe="" className="fixed inset-0 z-[55] flex flex-col bg-white pt-[env(safe-area-inset-top)] lg:static lg:z-auto lg:mt-4 lg:pt-0">
          <header className="flex shrink-0 items-center gap-1 border-b border-slate-200 px-2 py-2 lg:gap-3 lg:border-0 lg:px-0">
            <button type="button" onClick={() => window.history.back()} aria-label="กลับไปไหนดี" className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-900 hover:bg-slate-100">
              <ArrowLeft className="size-5" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-[17px] font-bold text-slate-900 lg:text-2xl">{open.tile.name}</h3>
              {open.tile.sub && <p className="truncate text-[13px] text-slate-600 lg:text-sm">{open.tile.sub}</p>}
            </div>
            {spotLink(open.tile, 'hidden lg:inline-flex h-11 px-5')}
            {inviteButton(open.tile, 'hidden lg:inline-flex h-11 px-5 text-[15px]')}
          </header>
          <div ref={panelRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6 lg:overflow-visible">
            <div className="flex items-center gap-2.5 px-4 pb-4 pt-4 lg:px-0">
              <Faces faces={open.tile.faces} size="w-8 h-8 text-[13px]" />
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-slate-900">{open.tile.people.toLocaleString()} คนไปมาแล้ว</p>
                {open.tile.friends.length > 0 && (
                  <p className="truncate text-[13px] text-slate-600">
                    {open.tile.friends.slice(0, 2).join(' กับ ')}
                    {open.tile.friends.length > 2 && ` และอีก ${open.tile.friends.length - 2} คน`} ที่คุณติดตาม
                  </p>
                )}
              </div>
            </div>
            <div className="px-1 lg:px-0">
              {open.moments ? (
                <MomentGrid items={open.moments} onLike={toggleLike} className={`${GRID} gap-x-1 gap-y-4 sm:gap-x-3 sm:gap-y-5`} />
              ) : (
                <div className={`${GRID} gap-x-1 gap-y-4`} role="status" aria-label="กำลังโหลดโมเมนต์">
                  {Array.from({ length: Math.min(4, Math.max(2, open.tile.people)) }, (_, i) => (
                    <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-slate-100" />
                  ))}
                </div>
              )}
            </div>
          </div>
          {(open.tile.spotId || open.tile.invite) && (
            <footer className="flex shrink-0 gap-2.5 border-t border-slate-200 bg-white px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
              {spotLink(open.tile, 'inline-flex h-12 flex-1')}
              {inviteButton(open.tile, 'inline-flex h-12 flex-[1.3] text-base')}
            </footer>
          )}
        </section>
      )}

      {inviting && (
        <InviteSheet
          target={inviting.target}
          place={inviting.place}
          onClose={() => setInviting(null)}
          onDone={(message) => {
            setInviting(null);
            onToast(message);
          }}
        />
      )}
    </div>
  );
}
