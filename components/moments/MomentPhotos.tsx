'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Heart, ImageOff } from 'lucide-react';
import { ClipPlayer } from '@/components/moments/ClipPlayer';
import { isOptimizedRemote, optimizedImage } from '@/lib/optimizedImage';
import { smallCopyOf } from '@/lib/media/ownMedia';

/**
 * A moment's photos the way Instagram and Lemon8 show them: one photo at a time, swiped sideways on a phone,
 * arrows on hover on a computer, "1/3" in the corner and dots underneath.
 * One frame per post, the same height for all its photos, so nothing below jumps on a swipe: tall, square or wide (4:3,
 * owner 2026-12-04), the shape it was posted in. Each photo fills it and the viewer shows it whole.
 * A tap opens the viewer at the photo on screen; a double tap likes the post (when `onDoubleTap` is given).
 */

interface MomentPhotosProps {
  images: string[];
  /** One short clip: played here in place of the photos, and `images[0]` is its cover */
  video?: { url: string; startS?: number; durationS?: number; previewUrl?: string; musicId?: string };
  /** Width / height of the post. Photo posts: 0.8, 1 or 1.333, the first photo's shape or the one picked in the editor; before 2026-11-07 all square */
  ratio?: number;
  alt: string;
  /** Opens the photo viewer at this photo */
  onOpen: (index: number) => void;
  /** Double tap: like the post. The heart shows either way. */
  onDoubleTap?: () => void;
  /** Phones: the frame runs the full screen width with square corners, like IG (owner 2026-11-26). The parent pulls it out of its 16 px gutter */
  bleed?: boolean;
  /** The post at the top of the page: its photo is asked for first and shows as it arrives, not after */
  first?: boolean;
}

/**
 * Photos are asked for this far ahead of the screen, about three posts: a quick thumb on a phone's network then meets
 * photos, not grey frames (owner 2026-12-03). Every first photo in the feed was asked for at once before, so the next one
 * shared the line with ones far below it, and showed half arrived.
 */
const NEAR_PX = 2500;

/**
 * Uploads are served through the image optimizer in three widths; others at one width (Unsplash samples were full JPEGs).
 * Quality 85, above the site's 75: these are the page's whole point (owner 2026-11-04). It must be in images.qualities in next.config.ts
 */
// Shown at most 560 px wide: 1080 covers a 2x screen. Every width here must be in next.config.ts images sizes, and each
// is a separate resize on Vercel's monthly quota (1200 was dropped 2026-11-16 for that)
const FRAME_WIDTHS = [640, 828, 1080];
const sized = (src: string, width: number) => `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=85`;
const responsive = (src: string) =>
  src.startsWith('/uploads/') || isOptimizedRemote(src) ? { src: sized(src, 828), srcSet: FRAME_WIDTHS.map((w) => `${sized(src, w)} ${w}w`).join(', '), sizes: '(min-width: 640px) 560px, 100vw' } : { src: optimizedImage(src, 828) };

/**
 * What fills the frame until the photo is whole: its small copy (uploads since 2026-11-20), or a 64 px one, 1-2 KB and
 * blurred, where the photo is resized for us. Other links have neither and keep the grey frame. The 64 px copy is one more
 * resize on Vercel's quota, but only for photos from before the small copies, so the number does not grow.
 */
function previewOf(src: string): { src: string; isTiny: boolean } | null {
  const copy = smallCopyOf(src);
  if (copy) return { src: copy, isTiny: false };
  if (src.startsWith('/uploads/') || isOptimizedRemote(src) || src.startsWith('https://images.unsplash.com/')) return { src: optimizedImage(src, 64), isTiny: true };
  return null;
}

/**
 * One photo in the frame. If the resized copy fails it tries the original once, then shows a quiet "photo did not load"
 * in place of a broken image (BE-425). An error before hydration is caught on mount through `complete`/`naturalWidth`.
 * `near`: ask for it now; before that it is left to the browser (lazy). It shows once it is whole, over its preview,
 * which is there much sooner.
 */
function FramePhoto({ src, alt, near, first }: { src: string; alt: string; near: boolean; first: boolean }) {
  const [step, setStep] = useState(0);
  const ref = useRef<HTMLImageElement>(null);
  // Photos fade in whole instead of filling the frame line by line (owner 2026-11-28, 2026-12-03); the first one on the
  // page shows at once, since a hidden picture would only delay the page's first big paint
  const [shown, setShown] = useState(first);
  const preview = previewOf(src);
  const failed = () => setStep((s) => Math.min(s + 1, 2));
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.naturalWidth === 0) setStep(1);
    else if (img?.complete) setShown(true);
  }, []);
  // A new photo gets a new slot (the parent keys it by src), so the steps start over on their own

  if (step === 2) {
    return (
      <span className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-100 text-slate-500">
        <ImageOff className="w-6 h-6" aria-hidden="true" />
        <span className="text-xs">โหลดรูปไม่ได้</span>
      </span>
    );
  }
  const source = step === 0 ? responsive(src) : { src };
  return (
    <>
    {preview && (near || preview.isTiny) && (
      // eslint-disable-next-line @next/next/no-img-element -- member upload
      <img src={preview.src} alt="" aria-hidden="true" fetchPriority="high" loading={near ? 'eager' : 'lazy'} decoding="async" draggable={false} onError={(e) => (e.currentTarget.style.display = 'none')} className={`absolute inset-0 h-full w-full object-cover ${preview.isTiny ? 'scale-110 blur-md' : ''}`} />
    )}
    {/* eslint-disable-next-line @next/next/no-img-element -- member uploads and remote sample images */}
    <img
      ref={ref}
      key={step}
      {...source}
      alt={alt}
      loading={first || near ? 'eager' : 'lazy'}
      fetchPriority={first ? 'high' : undefined}
      decoding="async"
      draggable={false}
      onError={failed}
      // Decoded first, or the fade starts on an empty picture
      onLoad={(e) => void e.currentTarget.decode().catch(() => undefined).then(() => setShown(true))}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 motion-reduce:transition-none ${shown ? 'opacity-100' : 'opacity-0'}`}
    />
    </>
  );
}

/** A second tap within this time is a double tap */
const DOUBLE_TAP_MS = 260;

/** Upright photos and clips (4:5 posts, 2:3 samples, 9:16 clips) fill a 4:5 frame like IG; wide clips keep 16:9; the rest are square */
const isTall = (ratio?: number) => typeof ratio === 'number' && ratio > 0 && ratio <= 0.85;
/** A photo post made wide; other wide photos are old posts and samples, never cut to a wide frame, and stay square */
const isWidePost = (ratio = 1) => ratio > 1.32 && ratio < 1.35;
const isWide = (ratio?: number) => typeof ratio === 'number' && ratio >= 1.25;
const frameOf = (ratio?: number) => (isTall(ratio) ? 'aspect-[4/5]' : isWide(ratio) ? 'aspect-video' : 'aspect-square');

export function MomentPhotos({ images, video, ratio, alt, onOpen, onDoubleTap, bleed, first = false }: MomentPhotosProps) {
  const corners = bleed ? 'rounded-none sm:rounded-2xl' : 'rounded-2xl';
  const [index, setIndex] = useState(0);
  const [hearts, setHearts] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const count = images.length;
  const frame = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(first);
  useEffect(() => {
    const el = frame.current;
    if (!el || near) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: `${NEAR_PX}px 0px` });
    observer.observe(el);
    return () => observer.disconnect();
  }, [near]);
  // The photos beside the one on screen wait until the post itself is (almost) there, then come before the swipe does
  const [beside, setBeside] = useState(false);
  useEffect(() => {
    const el = frame.current;
    if (!el || beside || count < 2) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setBeside(true), { rootMargin: '300px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [beside, count]);

  useEffect(() => () => {
    if (tapTimer.current) clearTimeout(tapTimer.current);
  }, []);

  const goTo = (next: number) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, Math.min(count - 1, next)) * el.clientWidth, behavior: 'smooth' });
  };

  const onTap = () => {
    if (tapTimer.current) {
      // Second tap: like, and no viewer
      clearTimeout(tapTimer.current);
      tapTimer.current = null;
      if (onDoubleTap) {
        onDoubleTap();
        setHearts((n) => n + 1);
      }
      return;
    }
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      onOpen(index);
    }, onDoubleTap ? DOUBLE_TAP_MS : 0);
  };

  if (video) {
    return <ClipPlayer url={video.url} preview={video.previewUrl ?? null} startS={video.startS} durationS={video.durationS} poster={optimizedImage(images[0], 828)} label={alt} fit="cover" onTap={() => onOpen(0)} onDoubleTap={onDoubleTap} musicId={video.musicId} className={`relative w-full ${frameOf(ratio)} overflow-hidden ${corners} bg-black`} />;
  }

  return (
    <div className="space-y-2">
      <div ref={frame} className={`group/photos relative w-full ${isTall(ratio) ? 'aspect-[4/5]' : isWidePost(ratio) ? 'aspect-[4/3]' : 'aspect-square'} overflow-hidden ${corners} bg-slate-100 select-none`}>
        <div
          ref={track}
          onScroll={(e) => {
            const el = e.currentTarget;
            const next = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
            if (next !== index) setIndex(next);
          }}
          className={`absolute inset-0 flex ${images.length > 1 ? 'overflow-x-auto snap-x snap-mandatory no-scrollbar overscroll-x-contain' : 'overflow-hidden touch-pan-y touch-pinch-zoom'}`}
        >
          {images.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={onTap}
              className="relative h-full w-full shrink-0 snap-center overflow-hidden cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB]"
              aria-label={count > 1 ? `ดูรูปที่ ${i + 1} จาก ${count}` : 'ดูรูปเต็ม'}
            >
              <FramePhoto src={src} alt={i === 0 ? alt : ''} near={i === 0 ? near : beside && i <= index + 2} first={first && i === 0} />
            </button>
          ))}
        </div>

        {count > 1 && (
          <>
            <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-semibold text-white tabular-nums">
              {index + 1}/{count}
            </span>
            {index > 0 && (
              <button
                type="button"
                onClick={() => goTo(index - 1)}
                aria-label="รูปก่อนหน้า"
                className="hidden sm:flex absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 text-slate-800 shadow items-center justify-center opacity-0 group-hover/photos:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {index < count - 1 && (
              <button
                type="button"
                onClick={() => goTo(index + 1)}
                aria-label="รูปถัดไป"
                className="hidden sm:flex absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 text-slate-800 shadow items-center justify-center opacity-0 group-hover/photos:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </>
        )}

        {hearts > 0 && (
          <span key={hearts} className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
            <Heart className="w-24 h-24 text-white fill-white drop-shadow-lg motion-safe:animate-heart-pop motion-reduce:opacity-0" />
          </span>
        )}
      </div>

      {count > 1 && (
        <div className="flex justify-center gap-1.5" aria-hidden="true">
          {images.map((src, i) => (
            <span key={`${src}-dot-${i}`} className={`h-1.5 rounded-full transition-all ${i === index ? 'w-4 bg-[#F43F5E]' : 'w-1.5 bg-slate-300'}`} />
          ))}
        </div>
      )}
    </div>
  );
}
