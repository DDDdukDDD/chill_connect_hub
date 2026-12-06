'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Camera, Heart, Loader2, MessageCircle, Play, X } from 'lucide-react';
import type { FeedItem } from '@/lib/moments/service';
import { nameInitial } from '@/lib/displayName';
import { ClipPlayer } from '@/components/moments/ClipPlayer';
import { MomentsChrome } from '@/components/moments/MomentsChrome';
import { BackButton, useBackSwipe } from '@/components/BackSwipe';
import { PageSwipe } from '@/components/PageSwipe';
import { call } from '@/components/home/HomeMomentFeed';
import { MOMENT_TARGETS, isMomentTarget, momentImageSrc, momentTitle, type MomentTargetKey } from '@/components/moments/momentTargets';
import { saveShowcase, takeShowcase } from '@/components/moments/momentsReturn';
import { avatarImage, safeImageSrc } from '@/lib/optimizedImage';
import { hashtagHref } from '@/lib/moments/hashtags';

const PAGE_SIZE = 24;
/** The moments pillar colour (rose) */
const ROSE = '#F43F5E';

type Chip = 'all' | MomentTargetKey;
/**
 * The type tabs are hidden until there are enough posts for each to fill a page (owner 2026-11-20: with few posts most
 * tabs were nearly empty). Posts still keep their type, `?type=` links still filter, and such a link shows the tabs so
 * the reader can get back to ทั้งหมด. Set to true to bring them back.
 */
const SHOW_TYPE_TABS = false;
/** Text tabs like the ค้นพบ pages: a dot in each pillar colour, and a hand-drawn highlighter under the current one */
const TABS: { chip: Chip; label: string; dot: string; marker: string }[] = [
  { chip: 'all', label: 'ทั้งหมด', dot: 'bg-[#F43F5E]', marker: 'bg-[#F43F5E]/25' },
  { chip: 'spot', label: MOMENT_TARGETS.spot.label, dot: 'bg-[#4A7C59]', marker: 'bg-[#4A7C59]/25' },
  { chip: 'community', label: MOMENT_TARGETS.community.label, dot: 'bg-[#F26430]', marker: 'bg-[#F26430]/30' },
  { chip: 'fair', label: MOMENT_TARGETS.fair.label, dot: 'bg-[#2B527A]', marker: 'bg-[#2B527A]/20' },
  { chip: 'challenge', label: MOMENT_TARGETS.challenge.label, dot: 'bg-[#7C3AED]', marker: 'bg-[#7C3AED]/20' },
];

/** Moments of one place or event (links from its page); the tabs are hidden while it is set */
export interface ShowcasePlace {
  /** One hashtag's moments; `location` then holds it with its # */
  tag?: string;
  targetType?: string;
  targetId?: string;
  location?: string;
}

interface MomentShowcaseProps {
  initialMoments: FeedItem[];
  initialHasMore: boolean;
  /** Where the first page ended, for the next one */
  initialCursor?: string;
  initialChip: Chip;
  place: ShowcasePlace | null;
  /**
   * A member cookie was there when the server built the page: a member comes back often, so the page opens on a
   * slim title row instead of the welcome band (owner 2026-11-12, like Facebook signed in)
   */
  signedIn?: boolean;
  /** How many moments the place or tag holds in all (its page says so under the title) */
  total?: number;
  /** A row of tags: the week's trends on /moments, or the tags used alongside this one on a tag page */
  tags?: { kind: 'week' | 'popular' | 'related'; tags: { tag: string; posts: number }[] };
}

const TAG_ROW_LABEL = { week: 'มาแรงสัปดาห์นี้', popular: 'แท็กยอดนิยม', related: 'แท็กที่เกี่ยวข้อง' } as const;

/** The server HTML is the same for everyone, so a signed-in member's own hearts are read once in the browser */
function WhenSignedIn({ isLoggedIn, run }: { isLoggedIn: boolean; run: () => void }) {
  const done = useRef(false);
  useEffect(() => {
    if (!isLoggedIn || done.current) return;
    done.current = true;
    run();
  }, [isLoggedIn, run]);
  return null;
}

/** Up to the first comma, bracket or " - ": "สวนเบญจกิตติ, พระราม 9" → "สวนเบญจกิตติ"; drops a sample's "[ตัวอย่าง]" */
const shortPlaceName = (text?: string) => (text ?? '').replace(/^\[[^\]]*\]\s*/, '').split(/,|\(|（| - /)[0].trim();

/**
 * The label on a card's photo says where, short enough to read whole (owner 2026-11-12: long names were cut
 * to "…"). A place uses its own name; a ตี้, อีเวนต์ or challenge uses where it happened, not its long title.
 */
function photoPlaceLabel(moment: FeedItem): string {
  const title = shortPlaceName(moment.targetTitle);
  const where = shortPlaceName(moment.location);
  // A place's own name, unless it is too long to read whole on a phone tile (about 20 Thai letters): then its area
  if (moment.targetType === 'spot') return title.length > PHOTO_LABEL_FITS && where ? where : title || where;
  return where || title;
}
const PHOTO_LABEL_FITS = 20;

/**
 * When it was posted, short enough for a card's last line (lib/moments/service.ts thaiTimeAgo writes it long):
 * "10 ชั่วโมงที่แล้ว" → "10 ชม.", "5 ต.ค. 2569" → "5 ต.ค.". Recent posts show the site is lived in (owner 2026-11-12).
 */
const shortTimeAgo = (text: string) =>
  text
    .replace('เมื่อสักครู่นี้', 'เมื่อกี้')
    .replace('นาทีที่แล้ว', 'นาที')
    .replace('ชั่วโมงที่แล้ว', 'ชม.')
    .replace('วันที่แล้ว', 'วัน')
    .replace(/\s\d{4}$/, '');
/** Widths the image optimizer allows (Next defaults) that cover a card from a phone at 1x to a computer at 2x */
const CARD_WIDTHS = [384, 640, 828];

/** One frame for every photo so the rows line up: 3:4 everywhere, like Lemon8 */
const frameClass = 'relative block aspect-[3/4] rounded-xl lg:rounded-2xl overflow-hidden bg-slate-100';
const focusRing = 'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2';
/** A label on a photo the way the landing page labels its collage */
const STICKER = 'absolute z-10 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-xs lg:text-sm font-semibold text-slate-900 shadow-md';

function Avatar({ name, src }: { name: string; src?: string }) {
  const box = 'w-5 h-5 lg:w-6 lg:h-6 text-[10px] lg:text-[11px]';
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- member avatars come from uploads or providers
    <img src={avatarImage(src)} alt="" className={`${box} rounded-full object-cover bg-slate-100 shrink-0`} />
  ) : (
    <span className={`${box} rounded-full bg-slate-200 font-bold text-slate-700 flex items-center justify-center shrink-0`}>{nameInitial(name)}</span>
  );
}

/**
 * A card's photo. A resized copy that fails (the image optimizer answered 402 once the month's quota ran out,
 * 2026-11-20) falls back to the original file once, as the feed's FramePhoto does, then to an empty tinted frame.
 * The width the screen needs (a phone tile is ~185 px wide, 384 covers it at 2x), and the first row at once.
 */
function CardPhoto({ src, alt, first }: { src: string; alt: string; first?: boolean }) {
  const [step, setStep] = useState(0);
  const ref = useRef<HTMLImageElement>(null);
  // An error before the page woke up is caught on mount
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.naturalWidth === 0) setStep(1);
  }, []);
  const original = safeImageSrc(src);
  if (step === 2 || (step === 1 && !original)) return null;
  const sized = step === 0 ? { src: momentImageSrc(src, 828), srcSet: CARD_WIDTHS.map((w) => `${momentImageSrc(src, w)} ${w}w`).join(', '), sizes: '(min-width: 1024px) 23vw, 48vw' } : { src: original };
  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote and local photos
    <img
      ref={ref}
      key={step}
      {...sized}
      alt={alt}
      loading={first ? 'eager' : 'lazy'}
      fetchPriority={first ? 'high' : undefined}
      onError={() => setStep((s) => s + 1)}
      className="w-full h-full object-cover"
    />
  );
}

/**
 * One card on every screen, like Lemon8 (owner 2026-11-12): the photo with where it was on it, the words, then who
 * and the reactions on one line pinned to the bottom so a row lines up.
 */
function MomentCard({ moment, onLike, first }: { moment: FeedItem; onLike?: (moment: FeedItem) => void; first?: boolean }) {
  const title = momentTitle(moment.caption);
  const target = isMomentTarget(moment.targetType) ? MOMENT_TARGETS[moment.targetType] : null;
  const place = moment.targetTitle || moment.location;
  const href = `/moments/${encodeURIComponent(moment.id)}${moment.video ? '?full=1' : ''}`;
  const likeIcon = <Heart className={`w-3.5 h-3.5 lg:w-4 lg:h-4 ${moment.isLiked ? 'fill-rose-500 text-rose-500' : ''}`} aria-hidden="true" />;
  const likes = moment.likesOff ? null : onLike ? (
    // Liked straight from the grid; the padding gives a finger-sized target without moving the row
    <button
      type="button"
      onClick={() => onLike(moment)}
      aria-pressed={moment.isLiked}
      aria-label={`${moment.isLiked ? 'เลิกถูกใจ' : 'ถูกใจ'} (${moment.likesCount.toLocaleString()})`}
      className={`-m-2 p-2 inline-flex items-center gap-1 rounded-full cursor-pointer active:scale-90 transition-transform ${moment.isLiked ? 'text-rose-600' : 'hover:text-rose-600'} ${focusRing}`}
    >
      {likeIcon}
      {moment.likesCount.toLocaleString()}
    </button>
  ) : (
    <span className="inline-flex items-center gap-1">
      {likeIcon}
      {moment.likesCount.toLocaleString()}
      <span className="sr-only">ถูกใจ</span>
    </span>
  );
  return (
    <article className="min-w-0 flex flex-col">
      <Link href={href} className={`group block rounded-xl lg:rounded-2xl ${focusRing}`}>
        {/* Pointing at a photo only dims it a touch; the card stays still (owner 2026-11-07) */}
        <span className={`${frameClass} transition-[filter] duration-200 group-hover:brightness-95`}>
          {/* The width the screen needs (a phone tile is ~185 px wide, 384 covers it at 2x), and the first row at once: it is what a visitor sees first */}
          <CardPhoto key={moment.images[0]} src={moment.images[0]} alt={title || `โมเมนต์จาก ${place || moment.userName}`} first={first} />
          {moment.video?.previewUrl && <ClipPlayer url={moment.video.url} preview={moment.video.previewUrl} startS={moment.video.startS} durationS={moment.video.durationS} fit="cover" interactive={false} className="absolute inset-0" />}
          {moment.video && (
            <span className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white">
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span className="sr-only">คลิปวิดีโอ</span>
            </span>
          )}
          {moment.images.length > 1 && (
            <span className="absolute top-2 right-2 rounded-full bg-black/50 px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
              1/{moment.images.length}
              <span className="sr-only"> รูป</span>
            </span>
          )}
          {/*
            Where it was, as a white label on the photo. Part of the photo, not a link of its own: a tap anywhere on
            the photo opens the moment (owner 2026-11-12: the label caught taps meant for the post). The way on to the
            place, ตี้ or อีเวนต์ is on the moment's page.
          */}
          {/* See-through glass (owner 2026-11-13): the photo and any words on it still show behind the place */}
          {place && (
            <span className="absolute left-1.5 bottom-1.5 lg:left-2.5 lg:bottom-2.5 max-w-[calc(100%-12px)] lg:max-w-[calc(100%-20px)] inline-flex items-center gap-1 rounded-full bg-black/30 backdrop-blur-[2px] pl-1.5 pr-2 py-0.5 lg:pl-2 lg:pr-2.5 lg:py-1 text-[11px] lg:text-xs font-semibold text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.45)]">
              {target ? <target.Icon className="w-3 h-3 lg:w-3.5 lg:h-3.5 shrink-0 text-white" aria-hidden="true" /> : <MOMENT_TARGETS.spot.Icon className="w-3 h-3 lg:w-3.5 lg:h-3.5 shrink-0 text-white" aria-hidden="true" />}
              <span className="min-w-0 truncate">{photoPlaceLabel(moment)}</span>
            </span>
          )}
        </span>
      </Link>

      {/* The title links to the post too; the photo link already names it, so this one stays out of the tab order */}
      {title && (
        <Link href={href} tabIndex={-1} aria-hidden="true" className="mt-1.5 lg:mt-2 px-0.5 text-[13px] lg:text-sm font-medium text-slate-800 leading-relaxed line-clamp-2 hover:text-slate-950">
          {title}
        </Link>
      )}

      <div className="mt-auto pt-1.5 lg:pt-2 px-0.5 flex items-center justify-between gap-2 min-w-0 text-xs lg:text-[13px] font-medium text-slate-600 tabular-nums">
        <span className="min-w-0 flex items-center gap-1.5">
          <Avatar name={moment.userName} src={moment.userAvatar} />
          <span className="truncate">{moment.userName}</span>
          {/* A phone row with a comment count has no room left: the name comes before the time there */}
          {moment.timeAgo && (
            <span className={`shrink-0 text-slate-400 whitespace-nowrap ${!moment.commentsOff && moment.commentsCount > 0 ? 'hidden sm:inline' : ''}`}>
              · {shortTimeAgo(moment.timeAgo)}
            </span>
          )}
        </span>
        <span className="shrink-0 flex items-center gap-2.5 lg:gap-3">
          {likes}
          {/* Talk under a post draws people in (owner 2026-11-12); "0" would only say nobody is talking, so none is shown */}
          {!moment.commentsOff && moment.commentsCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <MessageCircle className="w-3.5 h-3.5 lg:w-4 lg:h-4" aria-hidden="true" />
              {moment.commentsCount.toLocaleString()}
              <span className="sr-only">ความคิดเห็น</span>
            </span>
          )}
        </span>
      </div>
    </article>
  );
}

/** Real links, so people and search engines can follow a tag; one line that scrolls sideways on a phone */
function TagRow({ kind, tags }: NonNullable<MomentShowcaseProps['tags']>) {
  return (
    <nav aria-label={TAG_ROW_LABEL[kind]} className="mt-3 sm:mt-4 flex items-center gap-2 overflow-x-auto no-scrollbar -mx-3 px-4 sm:mx-0 sm:px-0">
      <span className="shrink-0 text-[13px] font-semibold text-slate-500 whitespace-nowrap">{TAG_ROW_LABEL[kind]}</span>
      {tags.map(({ tag }) => (
        <Link
          key={tag}
          href={hashtagHref(tag)}
          className={`shrink-0 inline-flex items-center h-8 px-3 rounded-full bg-slate-100 hover:bg-slate-200 text-[13px] font-semibold text-slate-700 whitespace-nowrap transition-colors ${focusRing}`}
        >
          #{tag}
        </Link>
      ))}
    </nav>
  );
}

/** Rows that line up: two across on phones and iPads, four on computers (like Lemon8) */
/** `className`: the grid's columns and gaps where it sits in a narrower column (Home's ค้นพบ mode) */
export function MomentGrid({ items, onLike, className }: { items: FeedItem[]; onLike?: (moment: FeedItem) => void; className?: string }) {
  if (items.length === 0) return null;
  return (
    <div className={className ?? 'grid grid-cols-2 lg:grid-cols-4 gap-x-2 gap-y-4 sm:gap-x-4 sm:gap-y-6 lg:gap-x-6 lg:gap-y-8'}>
      {items.map((moment, i) => (
        <MomentCard key={moment.id} moment={moment} onLike={onLike} first={i < 4} />
      ))}
    </div>
  );
}

/**
 * Fixed photos for the header collage (owner 2026-10-23): the header is decoration,
 * so it must not change with whatever members posted last.
 */
const COLLAGE = {
  a: { image: '/images/onboarding/friends-start.jpg', likesCount: 128 },
  b: { image: '/images/onboarding/challenge-cheer.jpg' },
  c: { image: '/images/onboarding/fair-festival.jpg' },
};

/** Three photos as tilted prints with stickers, like the collage on the landing page */
function Collage() {
  const { a, b, c } = COLLAGE;
  const print = 'w-full h-full object-cover shadow-lg border-4 border-white';
  return (
    <div className="relative h-[120px] sm:h-[200px] md:h-[200px] lg:h-[220px] w-full max-w-[240px] sm:max-w-[320px] md:max-w-[440px] mx-auto" aria-hidden="true">
      <figure className="absolute left-[2%] top-[8%] w-[44%] h-[78%]">
        {/* eslint-disable-next-line @next/next/no-img-element -- remote and local photos */}
        <img src={momentImageSrc(a.image)} alt="" className={`${print} -rotate-6 rounded-[1.5rem] lg:rounded-[1.75rem]`} />
        <span className={`${STICKER} -bottom-3 left-1/2 -translate-x-1/2 -rotate-3`}>
          <Heart className="w-3.5 h-3.5 fill-[#F43F5E] text-[#F43F5E]" />
          {a.likesCount.toLocaleString()}
        </span>
      </figure>
      <figure className="absolute right-[6%] top-0 w-[34%] aspect-square">
        {/* eslint-disable-next-line @next/next/no-img-element -- remote and local photos */}
        <img src={momentImageSrc(b.image)} alt="" className={`${print} rounded-full`} />
        <span className={`${STICKER} top-[8%] -left-[38%] rotate-3`}>ไปมาแล้ว!</span>
      </figure>
      <figure className="absolute right-0 bottom-[2%] w-[42%] h-[46%]">
        {/* eslint-disable-next-line @next/next/no-img-element -- remote and local photos */}
        <img src={momentImageSrc(c.image)} alt="" className={`${print} rotate-3 rounded-[1.5rem] lg:rounded-[1.75rem]`} />
        <span className={`${STICKER} -bottom-3 right-3 rotate-2`}>
          <Camera className="w-3.5 h-3.5 text-[#F43F5E]" />
          ภาพจริง
        </span>
      </figure>
    </div>
  );
}

const tabHref = (chip: Chip) => (chip === 'all' ? '/moments' : `/moments?type=${chip}`);

const listUrl = (chip: Chip, place: ShowcasePlace | null, page: number, cursor?: string) => {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), page: String(page), ...(cursor ? { cursor } : {}) });
  if (place?.tag) {
    params.set('tag', place.tag);
  } else if (place?.targetType && place.targetId) {
    params.set('targetType', place.targetType);
    params.set('targetId', place.targetId);
  } else if (place?.location) {
    params.set('location', place.location);
  } else if (chip !== 'all') {
    params.set('targetType', chip);
  } else {
    // ทั้งหมด: popular mixed with new, the same for everyone (FEED_PLAN step 1; the server page uses it too)
    params.set('tab', 'mix');
  }
  return `/api/moments?${params}`;
};

/**
 * /moments: a playful header (the landing page's cream band, tilted prints and stickers) over a full-width grid
 * of moment posts. Posting happens on Home; a card opens the moment's own page.
 */
export function MomentShowcase({ initialMoments, initialHasMore, initialCursor, initialChip, place, signedIn, total, tags }: MomentShowcaseProps) {
  // A tag's or a place's moments go back to what opened them; /moments itself is a main page
  const back = useBackSwipe('/moments', 'ย้อนกลับ').to;
  const [chip, setChip] = useState<Chip>(initialChip);
  const [moments, setMoments] = useState(initialMoments);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [cursor, setCursor] = useState(initialCursor);
  const [isLoading, setIsLoading] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);

  const load = useCallback(
    async (nextChip: Chip, nextPage: number, after?: string) => {
      const request = ++requestRef.current;
      setIsLoading(true);
      try {
        const json = await fetch(listUrl(nextChip, place, nextPage, after), { cache: 'no-store' }).then((res) => res.json());
        if (request !== requestRef.current) return;
        const list: FeedItem[] = (json.moments ?? []).filter((m: FeedItem) => m.images?.[0]);
        setMoments((prev) => (nextPage === 1 ? list : [...prev, ...list.filter((m) => !prev.some((p) => p.id === m.id))]));
        setPage(nextPage);
        setHasMore(Boolean(json.pagination?.hasNextPage));
        setCursor(json.pagination?.nextCursor);
      } catch {
        if (request === requestRef.current) setHasMore(false);
      } finally {
        if (request === requestRef.current) setIsLoading(false);
      }
    },
    [place]
  );

  /** The tab shown, read by the URL sync below without re-running it on every tab click */
  const chipRef = useRef(chip);
  // Each tab is its own history entry, so the browser's Back steps through the tabs the reader looked at
  const pickChip = (next: Chip) => {
    if (next === chip) return;
    setChip(next);
    chipRef.current = next;
    window.history.pushState(null, '', tabHref(next));
    void load(next, 1);
  };
  const searchParams = useSearchParams();
  const urlChip: Chip = isMomentTarget(searchParams.get('type') ?? undefined) ? (searchParams.get('type') as MomentTargetKey) : 'all';
  useEffect(() => {
    if (place || urlChip === chipRef.current) return;
    setChip(urlChip);
    chipRef.current = urlChip;
    void load(urlChip, 1);
  }, [place, urlChip, load]);

  // Back from a moment: the tab, the cards loaded so far and the scroll position come back as they were.
  // A layout effect, so it runs before the signed-in reload below and the reader never sees the top of the page.
  const restoredRef = useRef(false);
  useLayoutEffect(() => {
    const snapshot = takeShowcase(window.location.pathname + window.location.search);
    if (!snapshot) return;
    restoredRef.current = true;
    chipRef.current = urlChip;
    setChip(urlChip);
    setMoments(snapshot.moments);
    setPage(snapshot.page);
    setHasMore(snapshot.hasMore);
    setCursor(snapshot.cursor);
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, snapshot.scrollY)));
    // once, on arriving at the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Remembers where the reader is when a card opens its moment */
  const rememberPlace = (e: React.MouseEvent) => {
    const href = (e.target as HTMLElement).closest('a')?.getAttribute('href');
    const momentId = href?.startsWith('/moments/') ? decodeURIComponent(href.slice('/moments/'.length)) : null;
    if (!momentId) return;
    saveShowcase({ url: window.location.pathname + window.location.search, momentId, moments, page, hasMore, cursor, scrollY: window.scrollY });
  };

  // More cards as the reader nears the end
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || isLoading) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && void load(chip, page + 1, cursor), { rootMargin: '600px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [chip, hasMore, isLoading, load, page, cursor]);

  // After signing in, the member's own hearts are filled into the cards already on screen, so the grid stays where
  // the reader is; a restored grid already carries them
  const refreshHearts = useCallback(() => {
    if (restoredRef.current) return;
    const pages = Array.from({ length: page }, (_, i) => i + 1);
    void Promise.all(pages.map((p) => fetch(listUrl(chip, place, p), { cache: 'no-store' }).then((res) => res.json()).catch(() => null))).then((results) => {
      const fresh = new Map(results.flatMap((json) => (json?.moments ?? []) as FeedItem[]).map((m) => [m.id, m]));
      setMoments((prev) =>
        prev.map((m) => {
          const f = fresh.get(m.id);
          return f ? { ...m, isLiked: f.isLiked, isSaved: f.isSaved, likesCount: f.likesCount, commentsCount: f.commentsCount } : m;
        })
      );
    });
  }, [chip, place, page]);

  // Optimistic heart, put back with a message if the server says no (same as the moment's own page)
  const toggleLike = (moment: FeedItem, showToast: (message: string) => void) => {
    const action = moment.isLiked ? 'unlike' : 'like';
    const flip = (liked: boolean) =>
      setMoments((prev) => prev.map((m) => (m.id === moment.id ? { ...m, isLiked: liked, likesCount: m.likesCount + (liked ? 1 : -1) } : m)));
    flip(action === 'like');
    call(`/api/moments/${encodeURIComponent(moment.id)}/actions`, 'POST', { action }).then((result) => {
      if (!result.ok) {
        flip(action !== 'like');
        showToast(result.message);
      }
    });
  };

  const placeName = place?.location;

  return (
    <MomentsChrome>
      {({ isLoggedIn, requireLogin, showToast }) => {
        const share = (size: 'md' | 'sm') => (
          <Link
            href="/?share=new"
            onClick={(e) => {
              if (!isLoggedIn) {
                e.preventDefault();
                requireLogin('เพื่อแชร์โมเมนต์ของคุณ');
              }
            }}
            className={`inline-flex items-center justify-center gap-2 rounded-full bg-[#E11D48] hover:bg-[#BE123C] text-white font-semibold shadow-sm whitespace-nowrap transition-colors ${size === 'sm' ? 'h-10 px-4 text-sm' : 'h-11 sm:h-12 px-7 text-base'}`}
          >
            <Camera className={size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} aria-hidden="true" />
            {size === 'sm' ? 'แชร์โมเมนต์' : 'แชร์โมเมนต์ของคุณ'}
          </Link>
        );
        // The page to browse opens on the moments: members get one title row; visitors a low welcome band whose
        // prints show on computers only (the full pitch is the landing page's job). A place or tag keeps its band.
        const slim = !placeName && (signedIn || isLoggedIn);
        return (
        <main className="flex-1 pb-28 xl:pb-16">
          <WhenSignedIn isLoggedIn={isLoggedIn} run={refreshHearts} />
          {/* A tag's or a place's moments: the way out besides the swipe (owner 2026-12-05) */}
          {place && (
            <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-1 xl:hidden">
              <BackButton to={back} />
            </div>
          )}
          {slim ? (
            <section className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-7 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-[20px] sm:text-[28px] leading-tight font-bold text-slate-900 tracking-tight">
                  <span style={{ color: ROSE }}>โมเมนต์จริง</span>จากเพื่อนๆ
                </h1>
                {/* What the page is for, under the title, so a wide row is not just a title and a button (a phone's row is full already) */}
                <p className="hidden sm:block mt-1 text-sm font-medium text-slate-500">มาร่วมแบ่งปันโมเมนต์ความสุขให้เพื่อนๆ กัน</p>
              </div>
              {share('sm')}
            </section>
          ) : (
          <section className="relative overflow-hidden bg-[#FFF8F1]">
            <div className="pointer-events-none absolute -top-20 -left-20 w-56 h-56 rounded-full bg-[#FFE4E8]" aria-hidden="true" />
            <div className="pointer-events-none absolute -bottom-40 -right-28 w-80 h-80 rounded-full bg-[#E3EDFF]" aria-hidden="true" />
            <div className="relative w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-6 sm:pt-6 sm:pb-8 grid md:grid-cols-[1.05fr_1fr] gap-4 sm:gap-6 md:gap-10 items-center md:py-7">
              <div className="text-center md:text-left order-2 md:order-1">
                <h1 className="text-[24px] leading-[1.3] sm:text-[32px] lg:text-[38px] lg:leading-[1.22] font-bold text-slate-900 tracking-tight">
                  {placeName ? (
                    <>
                      {place?.tag ? 'โมเมนต์ในแท็ก' : 'โมเมนต์จาก'}
                      <br />
                      <span style={{ color: ROSE }}>{placeName}</span>
                    </>
                  ) : (
                    <>
                      ไปไหนมา?
                      <br />
                      ดู<span style={{ color: ROSE }}>โมเมนต์จริง</span>จากเพื่อนๆ
                    </>
                  )}
                </h1>
                <p className="mt-2 sm:mt-3 text-sm sm:text-lg font-semibold text-slate-700">
                  {total ? <span className="tabular-nums">{total.toLocaleString()} โมเมนต์ · </span> : null}
                  เห็นที่ไหนน่าไป <span className="whitespace-nowrap">แตะดูแล้วไปต่อได้เลย</span>
                </p>
                <div className="mt-4 sm:mt-5 flex flex-wrap items-center justify-center md:justify-start gap-3">
                  {share('md')}
                  {placeName && (
                    <Link href="/moments" className="inline-flex items-center gap-1.5 h-12 px-5 rounded-full bg-white text-sm font-bold text-slate-700 shadow-sm hover:text-slate-900">
                      <X className="w-4 h-4" aria-hidden="true" />
                      ดูทั้งหมด
                    </Link>
                  )}
                </div>
              </div>
              {/* Phones start with the words and the posts: the prints are a welcome, not worth half a phone screen */}
              <div className="hidden md:block order-1 md:order-2">
                <Collage />
              </div>
            </div>
          </section>
          )}

          <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8">
            {!placeName && (SHOW_TYPE_TABS || chip !== 'all') && (
              <nav aria-label="ประเภทโมเมนต์" className={`${slim ? 'mt-2 sm:mt-4' : 'mt-3 sm:mt-7'} flex gap-5 sm:gap-7 overflow-x-auto no-scrollbar -mx-3 px-4 sm:mx-0 sm:px-0`}>
                {TABS.map((tab) => {
                  const isHere = tab.chip === chip;
                  return (
                    // A real link, so search engines reach each tab and a new tab can be opened; a plain click switches in place
                    <a
                      key={tab.chip}
                      href={tabHref(tab.chip)}
                      aria-current={isHere ? 'page' : undefined}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                        e.preventDefault();
                        pickChip(tab.chip);
                      }}
                      className={`group relative isolate inline-flex items-center gap-1.5 h-10 text-[15px] sm:text-base whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        isHere ? 'font-bold text-slate-900' : 'font-medium text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {/* The current tab gets a highlighter stroke in its pillar colour, a little tilted like a hand-drawn mark */}
                      <span
                        className={`absolute -inset-x-1.5 bottom-2 h-3 -z-10 rounded-full -rotate-2 transition-transform origin-left ${tab.marker} ${isHere ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-50'}`}
                        aria-hidden="true"
                      />
                      <span className={`w-1.5 h-1.5 rounded-full ${tab.dot}`} aria-hidden="true" />
                      <span>{tab.label}</span>
                    </a>
                  );
                })}
              </nav>
            )}
            {tags && tags.tags.length > 0 && <TagRow {...tags} />}

            <div className={`mt-4 sm:mt-7 transition-opacity duration-200 ${isLoading && page === 1 ? 'opacity-50' : ''}`} aria-busy={isLoading} onClickCapture={rememberPlace}>
              {moments.length === 0 && !isLoading ? (
                <p className="py-16 text-center text-sm font-medium text-slate-500">ยังไม่มีโมเมนต์ในหมวดนี้ ไปที่ไหนมาแล้ว มาแชร์เป็นคนแรกกัน</p>
              ) : (
                <MomentGrid items={moments} onLike={(moment) => (isLoggedIn ? toggleLike(moment, showToast) : requireLogin())} />
              )}
            </div>

            {hasMore && (
              <div ref={sentinelRef} className="py-8 flex justify-center">
                <button
                  type="button"
                  onClick={() => void load(chip, page + 1, cursor)}
                  disabled={isLoading}
                  className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-slate-100 hover:bg-slate-200 text-sm font-bold text-slate-700 cursor-pointer disabled:cursor-wait"
                >
                  {isLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  {isLoading ? 'กำลังโหลด…' : 'ดูเพิ่ม'}
                </button>
              </div>
            )}
            {!hasMore && moments.length > PAGE_SIZE && <p className="py-8 text-center text-[13px] font-medium text-slate-500">ดูครบทุกโมเมนต์แล้ว</p>}
          </div>
          {/* A tag's or a place's moments: back to the page that opened them (owner 2026-12-05). /moments itself is a main page */}
          {place && <PageSwipe slide="under" prev={back} />}
        </main>
        );
      }}
    </MomentsChrome>
  );
}
