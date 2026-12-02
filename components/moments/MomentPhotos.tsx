'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Heart, ImageOff } from 'lucide-react';
import { ClipPlayer } from '@/components/moments/ClipPlayer';
import { isOptimizedRemote, optimizedImage } from '@/lib/optimizedImage';

/**
 * A moment's photos the way Instagram and Lemon8 show them: one photo at a time, swiped sideways on a phone,
 * arrows on hover on a computer, "1/3" in the corner and dots underneath.
 * Every post uses the same square frame (owner, 2026-10-16), so the feed keeps one even rhythm; each photo fills it
 * and the viewer shows it whole.
 * A tap opens the viewer at the photo on screen; a double tap likes the post (when `onDoubleTap` is given).
 */

interface MomentPhotosProps {
  images: string[];
  /** One short clip: played here in place of the photos, and `images[0]` is its cover */
  video?: { url: string; startS?: number; durationS?: number; previewUrl?: string; musicId?: string };
  /** Width / height of the post. Photo posts made before 2026-11-07 are square; new ones start tall (4:5) and can be made square in the editor */
  ratio?: number;
  alt: string;
  /** Opens the photo viewer at this photo */
  onOpen: (index: number) => void;
  /** Double tap: like the post. The heart shows either way. */
  onDoubleTap?: () => void;
  /** Phones: the frame runs the full screen width with square corners, like IG (owner 2026-11-26). The parent pulls it out of its 16 px gutter */
  bleed?: boolean;
}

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
 * One photo in the frame. If the resized copy fails it tries the original once, then shows a quiet "photo did not load"
 * in place of a broken image (BE-425). An error before hydration is caught on mount through `complete`/`naturalWidth`.
 */
function FramePhoto({ src, alt, eager }: { src: string; alt: string; eager: boolean }) {
  const [step, setStep] = useState(0);
  const ref = useRef<HTMLImageElement>(null);
  // Lazy photos fade in as they arrive instead of popping out of the grey frame (owner 2026-11-28); the first photo on
  // screen (eager) shows at once, since a hidden picture would only delay the page's first big paint
  const [shown, setShown] = useState(eager);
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
    // eslint-disable-next-line @next/next/no-img-element -- member uploads and remote sample images
    <img
      ref={ref}
      key={step}
      {...source}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      onError={failed}
      onLoad={() => setShown(true)}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 motion-reduce:transition-none ${shown ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}

/** A second tap within this time is a double tap */
const DOUBLE_TAP_MS = 260;

/** A post made in the 4:5 shape; any other ratio keeps the square frame, as before */
/** Upright photos and clips (4:5 posts, 2:3 samples, 9:16 clips) fill a 4:5 frame like IG; wide clips keep 16:9; the rest are square */
const isTall = (ratio?: number) => typeof ratio === 'number' && ratio > 0 && ratio <= 0.85;
const isWide = (ratio?: number) => typeof ratio === 'number' && ratio >= 1.25;
const frameOf = (ratio?: number) => (isTall(ratio) ? 'aspect-[4/5]' : isWide(ratio) ? 'aspect-video' : 'aspect-square');

export function MomentPhotos({ images, video, ratio, alt, onOpen, onDoubleTap, bleed }: MomentPhotosProps) {
  const corners = bleed ? 'rounded-none sm:rounded-2xl' : 'rounded-2xl';
  const [index, setIndex] = useState(0);
  const [hearts, setHearts] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const count = images.length;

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
      <div className={`group/photos relative w-full ${isTall(ratio) ? 'aspect-[4/5]' : 'aspect-square'} overflow-hidden ${corners} bg-slate-100 select-none`}>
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
              className="relative h-full w-full shrink-0 snap-center cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB]"
              aria-label={count > 1 ? `ดูรูปที่ ${i + 1} จาก ${count}` : 'ดูรูปเต็ม'}
            >
              <FramePhoto src={src} alt={i === 0 ? alt : ''} eager={i === 0} />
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
