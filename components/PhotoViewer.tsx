'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { fingerSpeed, swipeDone } from '@/lib/swipe';
import { optimizedImage } from '@/lib/optimizedImage';

const MAX_ZOOM = 4;
const CLOSE_DRAG = 110;
const pinchGap = (touches: React.TouchList) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

/**
 * Full-screen photos: arrows, swipe and Esc. On a phone (owner 2026-11-28, as IG): swipe down closes, two fingers zoom,
 * a double tap zooms in or back out, one finger moves a zoomed photo.
 */
export function PhotoViewer({ images, start, onClose }: { images: string[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start);
  // The photo's zoom and offset, and the down-drag that closes the viewer
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [dragY, setDragY] = useState(0);
  // Sideways the photo moves with the finger and its neighbour comes in beside it (owner 2026-12-03)
  const [dragX, setDragX] = useState(0);
  const [sliding, setSliding] = useState<{ by: 1 | -1 } | null>(null);
  const speed = useRef(fingerSpeed());
  const [moving, setMoving] = useState(false);
  const gesture = useRef<{ x: number; y: number; at: number; gap?: number; scale: number; ox: number; oy: number; axis?: 'x' | 'y' } | null>(null);
  const lastTap = useRef(0);
  const step = useCallback(
    (by: number) => {
      setView({ scale: 1, x: 0, y: 0 });
      setIndex((i) => (i + by + images.length) % images.length);
    },
    [images.length],
  );
  const landSlide = useCallback(() => {
    if (!sliding) return;
    setSliding(null);
    setDragX(0);
    step(sliding.by);
  }, [sliding, step]);
  useEffect(() => {
    if (!sliding) return;
    const timer = setTimeout(landSlide, 200);
    return () => clearTimeout(timer);
  }, [sliding, landSlide]);
  // The photos beside this one are there before the finger asks for them
  useEffect(() => {
    if (images.length < 2) return;
    for (const by of [1, -1]) new window.Image().src = optimizedImage(images[(index + by + images.length) % images.length], 1080);
  }, [images, index]);

  const onTouchStart = (e: React.TouchEvent) => {
    // A quick second swipe: the first one lands at once
    landSlide();
    if (e.touches.length === 1) speed.current.add(e.nativeEvent);
    const t = e.touches[0];
    gesture.current = { x: t.clientX, y: t.clientY, at: Date.now(), scale: view.scale, ox: view.x, oy: view.y, ...(e.touches.length === 2 ? { gap: pinchGap(e.touches) } : {}) };
    setMoving(true);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const g = gesture.current;
    if (!g) return;
    if (e.touches.length === 2) {
      g.gap ??= pinchGap(e.touches);
      const scale = Math.min(MAX_ZOOM, Math.max(1, (g.scale * pinchGap(e.touches)) / g.gap));
      setView((v) => ({ ...v, scale, ...(scale === 1 ? { x: 0, y: 0 } : {}) }));
      return;
    }
    if (g.gap) return;
    speed.current.add(e.nativeEvent);
    const dx = e.touches[0].clientX - g.x;
    const dy = e.touches[0].clientY - g.y;
    if (view.scale > 1) {
      setView((v) => ({ ...v, x: g.ox + dx, y: g.oy + dy }));
      return;
    }
    g.axis ??= Math.abs(dy) > Math.abs(dx) + 6 ? 'y' : Math.abs(dx) > 6 ? 'x' : undefined;
    if (g.axis === 'y') setDragY(Math.max(0, dy));
    // One photo only: it gives a little and comes back
    if (g.axis === 'x') setDragX(images.length > 1 ? dx : dx * 0.2);
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const g = gesture.current;
    if (!g || e.touches.length > 0) return;
    gesture.current = null;
    setMoving(false);
    const dx = e.changedTouches[0].clientX - g.x;
    const dy = e.changedTouches[0].clientY - g.y;
    if (g.gap) return setDragX(0);
    const v = speed.current.at(e.nativeEvent);
    const letGo = e.type === 'touchend';
    if (view.scale === 1 && g.axis === 'y') {
      if (letGo && (dy > CLOSE_DRAG || swipeDone(dy, v.y))) onClose();
      else setDragY(0);
      return;
    }
    if (view.scale === 1 && g.axis === 'x') {
      const by = dx < 0 ? 1 : -1;
      if (letGo && images.length > 1 && swipeDone(Math.abs(dx), -by * v.x)) {
        setSliding({ by });
        setDragX(-by * window.innerWidth);
      } else setDragX(0);
      return;
    }
    // A short tap without moving: a second one soon after zooms in to 2.5x, or back out
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && Date.now() - g.at < 250) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        lastTap.current = 0;
        setView((v) => (v.scale > 1 ? { scale: 1, x: 0, y: 0 } : { scale: 2.5, x: 0, y: 0 }));
      } else lastTap.current = now;
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, step]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ดูรูป"
      className="fixed inset-0 z-[70] flex touch-none items-center justify-center"
      style={{ backgroundColor: `rgba(0,0,0,${1 - Math.min(0.6, dragY / 400)})` }}
      onClick={onClose}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      {images.length > 1 && dragX !== 0 && (
        <div
          key={`beside-${dragX < 0 ? 1 : -1}`}
          aria-hidden="true"
          className={`absolute inset-0 flex items-center justify-center pointer-events-none ${moving ? '' : 'transition-transform duration-200 ease-out'}`}
          style={{ transform: `translateX(calc(${dragX < 0 ? 100 : -100}% + ${dragX}px))` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- member upload */}
          <img src={optimizedImage(images[(index + (dragX < 0 ? 1 : -1) + images.length) % images.length], 1080)} alt="" className="max-w-full max-h-[90dvh] object-contain" />
        </div>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element -- member upload. key: the next photo starts in place, not sliding back from this one's */}
      <img
        key={index}
        src={optimizedImage(images[index], 1080)}
        alt={`รูปที่ ${index + 1}`}
        draggable={false}
        className={`max-w-full max-h-[90dvh] select-none object-contain ${moving ? '' : 'transition-transform duration-200 ease-out'}`}
        style={{ transform: `translate(${view.x + dragX}px, ${view.y + dragY}px) scale(${view.scale * (1 - Math.min(0.25, dragY / 1200))})` }}
        onClick={(e) => e.stopPropagation()}
      />
      <button type="button" onClick={onClose} aria-label="ปิด" className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer">
        <X className="w-5 h-5" />
      </button>
      {images.length > 1 && (
        <>
          <span className="absolute top-[max(1.4rem,env(safe-area-inset-top))] left-4 text-sm font-bold text-white/85 tabular-nums">
            {index + 1}/{images.length}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              step(-1);
            }}
            aria-label="รูปก่อนหน้า"
            className="hidden sm:flex absolute left-4 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              step(1);
            }}
            aria-label="รูปถัดไป"
            className="hidden sm:flex absolute right-4 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}
    </div>
  );
}
