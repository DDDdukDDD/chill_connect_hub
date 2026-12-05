'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { findTrack } from '@/lib/media/musicLibrary';
import {
  cleanTheme,
  daysBetween,
  pickHighlights,
  thaiDateRange,
  timeOf,
  tripChapters,
  tripCover,
  tripDistanceKm,
  tripPlaces,
  tripStops,
  tripTag,
  visibleItems,
  type TripItemView,
  type TripStop,
  type TripTheme,
  type TripView,
} from '@/lib/trips/story';
import { lines, loadImage } from '@/components/trips/storyCard';

/**
 * One-tap 9:16 highlight video exporter for IG Reels, TikTok and LINE.
 * Renders cover → animated route map → up to 8 highlight photos (with Ken Burns motion, theme styling, captions) →
 * outro stats card onto a 720×1280 canvas at 30fps, mixing the trip's CC0 music track with smooth fade-in/out.
 */

const W = 720;
const H = 1280;
const FPS = 30;
const MAX_VIDEO_PHOTOS = 8;

const COVER_MS = 2200;
const ROUTE_MS = 2600;
const SLIDE_MS = 1850;
const FADE_MS = 320;
const OUTRO_MS = 2100;

interface PhotoSlide {
  item: TripItemView;
  img: HTMLImageElement;
  dayLabel: string;
  city: string;
}

function pickMimeType(): { mimeType: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: { mimeType: string; ext: 'mp4' | 'webm' }[] = [
    // Level 3.1: 720×1280 at 30 frames is more than level 3.0 (42E01E) holds
    { mimeType: 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return null;
}

export function canExportTripVideo(): boolean {
  return typeof document !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype && pickMimeType() !== null;
}

/** Evaluates quadratic bezier point at t in [0, 1] */
function quadPoint(ax: number, ay: number, cx: number, cy: number, bx: number, by: number, t: number): [number, number] {
  const u = 1 - t;
  return [u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by];
}

function drawCoverFit(ctx: CanvasRenderingContext2D, img: HTMLImageElement, scaleBoost = 1, panX = 0, panY = 0) {
  const base = Math.max(W / img.width, H / img.height);
  const scale = base * scaleBoost;
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, (W - w) / 2 + panX, (H - h) / 2 + panY, w, h);
}

/**
 * The blurred copy behind a photo, made once per picture: drawn tiny and stretched, which looks the same in every browser
 * (Safari's canvas has no `filter`, so on iPhone the photo stayed sharp and bright behind the text) and costs far less
 * than blurring every frame.
 */
const backdrops = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
function drawBackdrop(ctx: CanvasRenderingContext2D, img: HTMLImageElement, shade: string) {
  let small = backdrops.get(img);
  if (!small) {
    small = document.createElement('canvas');
    small.width = 27;
    small.height = 48;
    const c = small.getContext('2d');
    if (c) {
      c.imageSmoothingQuality = 'high';
      const scale = Math.max(small.width / img.width, small.height / img.height) * 1.12;
      c.drawImage(img, (small.width - img.width * scale) / 2, (small.height - img.height * scale) / 2, img.width * scale, img.height * scale);
    }
    backdrops.set(img, small);
  }
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, W, H);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function drawPhotoFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  theme: TripTheme,
  slideIdx: number,
  progress: number,
  font: string,
  footerText: string,
) {
  const wide = img.width / img.height > 0.72;
  ctx.save();
  if (theme === 'film') ctx.filter = 'sepia(0.14) contrast(1.06) saturate(1.08)';
  else if (theme === 'magazine') ctx.filter = 'contrast(1.05) saturate(0.95)';

  if (!wide) {
    const mode = slideIdx % 4;
    const ease = 1 - Math.pow(1 - progress, 2);
    if (mode === 0) drawCoverFit(ctx, img, 1 + 0.08 * ease, 0, 0);
    else if (mode === 1) drawCoverFit(ctx, img, 1.09, -18 + 36 * ease, 0);
    else if (mode === 2) drawCoverFit(ctx, img, 1.08 - 0.07 * ease, 0, 0);
    else drawCoverFit(ctx, img, 1.09, 18 - 36 * ease, 0);
    ctx.restore();
    return;
  }

  // Wide / 3:4 photo on blurred background (or Polaroid frame in Film theme)
  drawBackdrop(ctx, img, theme === 'film' ? 'rgba(25,21,18,0.5)' : 'rgba(0,0,0,0.5)');

  const ease = 1 - Math.pow(1 - progress, 2);
  const scaleAnim = slideIdx % 2 === 0 ? 0.96 + 0.04 * ease : 1.0 - 0.03 * ease;
  const padX = theme === 'film' ? 42 : theme === 'magazine' ? 30 : 0;
  const boxW = (W - padX * 2) * scaleAnim;
  const boxH = Math.min(H * 0.56, boxW * (img.height / img.width));
  const drawW = boxH * (img.width / img.height);
  const x = (W - drawW) / 2;
  const y = H * 0.44 - boxH / 2;

  if (theme === 'film') {
    const tilt = slideIdx % 2 === 0 ? -0.012 : 0.012;
    ctx.save();
    ctx.translate(W / 2, H * 0.44);
    ctx.rotate(tilt);
    ctx.translate(-W / 2, -H * 0.44);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 32;
    ctx.fillStyle = '#FAF7F2';
    ctx.beginPath();
    ctx.roundRect(x - 18, y - 18, drawW + 36, boxH + 74, 14);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.drawImage(img, x, y, drawW, boxH);
    if (footerText) {
      ctx.filter = 'none';
      ctx.font = `600 20px ${font}`;
      ctx.fillStyle = '#5C4E42';
      ctx.textAlign = 'center';
      ctx.fillText(footerText.slice(0, 42), W / 2, y + boxH + 36);
      ctx.textAlign = 'left';
    }
    ctx.restore();
  } else {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 28;
    ctx.drawImage(img, x, y, drawW, boxH);
    if (theme === 'magazine') {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, drawW, boxH);
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawBrandBar(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, font: string, rightText: string) {
  const topGrad = ctx.createLinearGradient(0, 0, 0, 220);
  topGrad.addColorStop(0, 'rgba(0,0,0,0.62)');
  topGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, 220);

  let x = 44;
  if (logo) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, 48, 48, 48, 12);
    ctx.clip();
    ctx.drawImage(logo, x, 48, 48, 48);
    ctx.restore();
    x += 62;
  }
  ctx.textBaseline = 'middle';
  ctx.font = `700 30px ${font}`;
  ctx.fillStyle = '#fff';
  ctx.fillText('Chillwaa', x, 72);
  ctx.font = `500 22px ${font}`;
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.textAlign = 'right';
  ctx.fillText(rightText, W - 44, 72);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function drawAnimatedRoute(
  ctx: CanvasRenderingContext2D,
  cover: HTMLImageElement | null,
  stops: TripStop[],
  distanceKm: number,
  trip: TripView,
  theme: TripTheme,
  progress: number,
  font: string,
  logo: HTMLImageElement | null,
) {
  if (cover) {
    drawBackdrop(ctx, cover, 'rgba(0,0,0,0.55)');
  } else {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.fillStyle = theme === 'film' ? 'rgba(25,21,18,0.58)' : 'rgba(15,23,42,0.55)';
  ctx.fillRect(0, 0, W, H);

  drawBrandBar(ctx, logo, font, 'เส้นทางทริป');

  // Header text
  ctx.font = `600 22px ${font}`;
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.fillText(`เส้นทางของทริป${distanceKm > 0 ? ` · ราว ${distanceKm.toLocaleString()} กม.` : ''}`, 48, 195);
  ctx.font = `700 40px ${font}`;
  ctx.fillStyle = '#fff';
  const routeTitle = lines(ctx, stops.map((s) => s.name).join(' → '), W - 96, 2);
  routeTitle.forEach((line, idx) => ctx.fillText(line, 48, 250 + idx * 52));

  // Route map box
  const size = W - 120;
  const boxX = 60;
  const boxY = 410;
  const at = (p: TripStop) => [boxX + (p.x / 100) * size, boxY + (p.y / 100) * size] as const;

  // Subtle graticule lines
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1.5;
  for (const pct of [0.2, 0.5, 0.8]) {
    ctx.beginPath();
    ctx.moveTo(boxX, boxY + size * pct);
    ctx.lineTo(boxX + size, boxY + size * pct);
    ctx.moveTo(boxX + size * pct, boxY);
    ctx.lineTo(boxX + size * pct, boxY + size);
    ctx.stroke();
  }

  const legs = stops.length - 1;
  const drawProgress = Math.min(1, progress / 0.8);
  const totalLegPos = drawProgress * legs;

  // Full faint dashed route
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.setLineDash([6, 12]);
  ctx.beginPath();
  const [sx0, sy0] = at(stops[0]);
  ctx.moveTo(sx0, sy0);
  for (let i = 0; i < legs; i++) {
    const [ax, ay] = at(stops[i]);
    const [bx, by] = at(stops[i + 1]);
    ctx.quadraticCurveTo((ax + bx) / 2 - (by - ay) * 0.18, (ay + by) / 2 + (bx - ax) * 0.18, bx, by);
  }
  ctx.stroke();
  ctx.restore();

  // Animated bright route drawn incrementally
  let beacon: [number, number] = [sx0, sy0];
  ctx.save();
  ctx.strokeStyle = theme === 'film' ? '#FDE68A' : '#FFFFFF';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx0, sy0);
  for (let i = 0; i < legs; i++) {
    const segT = Math.max(0, Math.min(1, totalLegPos - i));
    if (segT <= 0) break;
    const [ax, ay] = at(stops[i]);
    const [bx, by] = at(stops[i + 1]);
    const cx = (ax + bx) / 2 - (by - ay) * 0.18;
    const cy = (ay + by) / 2 + (bx - ax) * 0.18;
    const steps = 24;
    for (let s = 1; s <= Math.ceil(steps * segT); s++) {
      const t = Math.min(segT, s / steps);
      const [px, py] = quadPoint(ax, ay, cx, cy, bx, by, t);
      ctx.lineTo(px, py);
      beacon = [px, py];
    }
  }
  ctx.stroke();
  ctx.restore();

  // Stops
  stops.forEach((p, i) => {
    const reveal = Math.max(0, Math.min(1, (totalLegPos - i + 0.35) / 0.35));
    if (reveal <= 0) return;
    const [x, y] = at(p);
    ctx.save();
    ctx.globalAlpha = reveal;
    ctx.fillStyle = theme === 'film' ? 'rgba(253,230,138,0.28)' : 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x, y, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme === 'film' ? '#B45309' : '#4A7C59';
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `700 26px ${font}`;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    const label = `${i + 1}. ${p.name.slice(0, 14)}`;
    const half = ctx.measureText(label).width / 2;
    ctx.fillText(label, Math.min(W - 44 - half, Math.max(44 + half, x)), y + 46);
    ctx.restore();
  });

  // Glowing traveler beacon
  ctx.save();
  ctx.fillStyle = theme === 'film' ? '#FDE68A' : '#60A5FA';
  ctx.shadowColor = theme === 'film' ? '#FDE68A' : '#60A5FA';
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(beacon[0], beacon[1], 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Footer line
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(48, H - 104);
  ctx.lineTo(W - 48, H - 104);
  ctx.stroke();
  ctx.font = `500 22px ${font}`;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText(`${stops.length} เมือง`, 48, H - 62);
  ctx.textAlign = 'right';
  ctx.fillText(thaiDateRange(trip.startsOn, trip.endsOn), W - 48, H - 62);
  ctx.textAlign = 'left';
}

export async function renderTripHighlightVideo(
  trip: TripView,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal,
  /** Made during the tap (`soundFromTap`): iPhone keeps one made later silent, and waiting for it would never end */
  audioCtx: AudioContext | null = null,
): Promise<{ blob: Blob; ext: 'mp4' | 'webm' } | null> {
  const codec = pickMimeType();
  if (!codec) return null;

  const theme = cleanTheme(trip.theme);
  const stops = tripStops(trip);
  const distanceKm = tripDistanceKm(trip);
  const coverItem = tripCover(trip);
  const chapters = tripChapters(trip);
  const chapterByItem = new Map<string, { dayLabel: string; city: string }>();
  for (const ch of chapters) {
    for (const it of ch.items) chapterByItem.set(it.id, { dayLabel: ch.label, city: it.city || ch.title });
  }

  // Pick up to MAX_VIDEO_PHOTOS highlight photos (skip raw video files since canvas renders crisp photo stills)
  const photoItems = visibleItems(trip).filter((i) => i.kind === 'photo' || Boolean(i.posterUrl));
  const pickedIds = pickHighlights(photoItems, coverItem?.id, MAX_VIDEO_PHOTOS + 1);
  const slideItems = photoItems
    .filter((i) => pickedIds.has(i.id) && i.id !== coverItem?.id)
    .slice(0, MAX_VIDEO_PHOTOS);

  onProgress?.(4);
  await document.fonts?.ready;
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';

  // Load cover, logo, and slide images in parallel via our same-origin proxy
  const totalToLoad = slideItems.length + 2;
  let loaded = 0;
  const bumpLoad = () => {
    loaded += 1;
    onProgress?.(Math.min(20, Math.round((loaded / totalToLoad) * 20)));
  };

  const [coverImg, logoImg, ...loadedSlides] = await Promise.all([
    loadImage(`/api/trips/${trip.id}/cover`).then((img) => {
      bumpLoad();
      return img;
    }),
    loadImage('/brand-logo.png').then((img) => {
      bumpLoad();
      return img;
    }),
    ...slideItems.map((item) =>
      loadImage(`/api/trips/${trip.id}/cover?item=${encodeURIComponent(item.id)}`).then((img) => {
        bumpLoad();
        return img ? { item, img, ...(chapterByItem.get(item.id) ?? { dayLabel: '', city: item.city || '' }) } : null;
      }),
    ),
  ]);

  if (signal?.aborted) return null;
  const slides = loadedSlides.filter((s): s is PhotoSlide => s !== null);
  if (!coverImg && slides.length === 0) return null;

  // Build timeline segments
  type Segment =
    | { kind: 'cover'; start: number; end: number }
    | { kind: 'route'; start: number; end: number }
    | { kind: 'slide'; slide: PhotoSlide; slideIdx: number; start: number; end: number }
    | { kind: 'outro'; start: number; end: number };

  const segments: Segment[] = [];
  let cursor = 0;
  segments.push({ kind: 'cover', start: cursor, end: cursor + COVER_MS });
  cursor += COVER_MS;
  if (stops.length >= 2) {
    segments.push({ kind: 'route', start: cursor, end: cursor + ROUTE_MS });
    cursor += ROUTE_MS;
  }
  slides.forEach((slide, slideIdx) => {
    segments.push({ kind: 'slide', slide, slideIdx, start: cursor, end: cursor + SLIDE_MS });
    cursor += SLIDE_MS;
  });
  segments.push({ kind: 'outro', start: cursor, end: cursor + OUTRO_MS });
  cursor += OUTRO_MS;
  const totalMs = cursor;

  // Prepare canvas + stream
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const videoStream = canvas.captureStream(FPS);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  // Mix trip soundtrack if present
  let audioSource: AudioBufferSourceNode | null = null;
  const track = findTrack(trip.musicId);
  if (track && audioCtx?.state === 'running') {
    try {
      const res = await fetch(track.src);
      if (res.ok) {
        const buf = await res.arrayBuffer();
        const decoded = await audioCtx.decodeAudioData(buf);
        const dest = audioCtx.createMediaStreamDestination();
        const gain = audioCtx.createGain();
        const now = audioCtx.currentTime;
        const totalSec = totalMs / 1000;
        gain.gain.setValueAtTime(0.01, now);
        gain.gain.linearRampToValueAtTime(0.55, now + 0.6);
        gain.gain.setValueAtTime(0.55, Math.max(now + 0.7, now + totalSec - 1.2));
        gain.gain.linearRampToValueAtTime(0.001, now + totalSec);
        audioSource = audioCtx.createBufferSource();
        audioSource.buffer = decoded;
        audioSource.loop = true;
        audioSource.connect(gain);
        gain.connect(dest);
        tracks.push(...dest.stream.getAudioTracks());
      }
    } catch {
      // Without its song the clip is still worth sharing
      audioSource = null;
    }
  }

  if (signal?.aborted) return null;

  const combined = new MediaStream(tracks);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combined, { mimeType: codec.mimeType, videoBitsPerSecond: 3_200_000 });
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: codec.mimeType.split(';')[0] }));
    recorder.onerror = () => reject(new Error('record-error'));
  });

  const { cities } = tripPlaces(trip);
  const days = daysBetween(trip.startsOn, trip.endsOn) + 1;
  const itemCount = visibleItems(trip).length;

  const drawFrameAt = (ms: number) => {
    const segIdx = segments.findIndex((s) => ms >= s.start && ms < s.end);
    const seg = segments[segIdx === -1 ? segments.length - 1 : segIdx];
    const localMs = Math.max(0, ms - seg.start);
    const p = Math.min(1, localMs / Math.max(1, seg.end - seg.start));

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = theme === 'film' ? '#191512' : '#0F172A';
    ctx.fillRect(0, 0, W, H);

    if (seg.kind === 'cover') {
      if (coverImg) drawPhotoFrame(ctx, coverImg, theme, 0, p, font, '');
      const grad = ctx.createLinearGradient(0, H * 0.45, 0, H);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, 'rgba(0,0,0,0.55)');
      grad.addColorStop(1, 'rgba(0,0,0,0.9)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, H * 0.45, W, H * 0.55);
      drawBrandBar(ctx, logoImg, font, tripTag(trip));

      ctx.font = `700 62px ${font}`;
      ctx.fillStyle = theme === 'film' ? '#FAF7F2' : '#fff';
      const titleLines = lines(ctx, trip.title, W - 96, 3);
      let y = H - 170;
      for (const line of [...titleLines].reverse()) {
        ctx.fillText(line, 48, y);
        y -= 78;
      }
      ctx.font = `500 26px ${font}`;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(
        `${thaiDateRange(trip.startsOn, trip.endsOn)}${distanceKm > 0 ? ` · ${distanceKm.toLocaleString()} กม.` : ''}`,
        48,
        H - 108,
      );
      ctx.font = `500 22px ${font}`;
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillText(trip.author.name, 48, H - 68);
      return;
    }

    if (seg.kind === 'route') {
      drawAnimatedRoute(ctx, coverImg, stops, distanceKm, trip, theme, p, font, logoImg);
      return;
    }

    if (seg.kind === 'slide') {
      const prev = segments[segIdx - 1];
      const inFade = localMs < FADE_MS && prev?.kind === 'slide';
      const footerText = [seg.slide.city, trip.hideTimes ? seg.slide.dayLabel : `${seg.slide.dayLabel} · ${timeOf(seg.slide.item.takenLocal)}`].filter(Boolean).join(' · ');

      if (inFade && prev.kind === 'slide') {
        const prevFooter = [prev.slide.city, trip.hideTimes ? prev.slide.dayLabel : `${prev.slide.dayLabel} · ${timeOf(prev.slide.item.takenLocal)}`].filter(Boolean).join(' · ');
        drawPhotoFrame(ctx, prev.slide.img, theme, prev.slideIdx, 1, font, prevFooter);
        ctx.save();
        ctx.globalAlpha = localMs / FADE_MS;
        drawPhotoFrame(ctx, seg.slide.img, theme, seg.slideIdx, p, font, footerText);
        ctx.restore();
      } else {
        drawPhotoFrame(ctx, seg.slide.img, theme, seg.slideIdx, p, font, footerText);
      }

      const grad = ctx.createLinearGradient(0, H * 0.62, 0, H);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.84)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, H * 0.62, W, H * 0.38);
      drawBrandBar(ctx, logoImg, font, seg.slide.dayLabel || tripTag(trip));

      let bottomY = H - 68;
      ctx.font = `500 22px ${font}`;
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.fillText(
        trip.hideTimes ? seg.slide.dayLabel : `${seg.slide.dayLabel} · ${timeOf(seg.slide.item.takenLocal)}`,
        48,
        bottomY,
      );
      bottomY -= 38;

      if (seg.slide.item.caption) {
        ctx.font = `600 30px ${font}`;
        ctx.fillStyle = theme === 'film' ? '#FAF7F2' : '#fff';
        const capLines = lines(ctx, seg.slide.item.caption, W - 96, 2);
        for (const line of [...capLines].reverse()) {
          ctx.fillText(line, 48, bottomY);
          bottomY -= 40;
        }
        bottomY -= 10;
      }

      if (seg.slide.city) {
        ctx.font = `700 22px ${font}`;
        const label = seg.slide.city.slice(0, 26);
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = theme === 'film' ? '#FAF7F2' : 'rgba(255,255,255,0.92)';
        ctx.beginPath();
        ctx.roundRect(48, bottomY - 34, tw + 36, 40, 20);
        ctx.fill();
        ctx.fillStyle = theme === 'film' ? '#2C241E' : '#0F172A';
        ctx.fillText(label, 66, bottomY - 7);
      }
      return;
    }

    // Outro card
    if (coverImg) {
      drawBackdrop(ctx, coverImg, 'rgba(0,0,0,0.55)');
    }
    ctx.fillStyle = theme === 'film' ? 'rgba(25,21,18,0.62)' : 'rgba(15,23,42,0.62)';
    ctx.fillRect(0, 0, W, H);
    drawBrandBar(ctx, logoImg, font, 'ความทรงจำ');

    ctx.textAlign = 'center';
    ctx.font = `600 24px ${font}`;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('จบเรื่องนี้แล้ว', W / 2, H * 0.38);

    ctx.font = `700 52px ${font}`;
    ctx.fillStyle = theme === 'film' ? '#FAF7F2' : '#fff';
    const titleLines = lines(ctx, trip.title, W - 96, 2);
    titleLines.forEach((line, i) => ctx.fillText(line, W / 2, H * 0.45 + i * 64));

    const statParts = [
      `${days} วัน`,
      ...(cities.length > 1 ? [`${cities.length} เมือง`] : []),
      ...(distanceKm > 0 ? [`${distanceKm.toLocaleString()} กม.`] : []),
      `${itemCount} โมเมนต์`,
    ];
    ctx.font = `700 30px ${font}`;
    ctx.fillStyle = '#fff';
    ctx.fillText(statParts.join('  ·  '), W / 2, H * 0.62);

    if (cities.length > 1) {
      ctx.font = `500 26px ${font}`;
      ctx.fillStyle = 'rgba(255,255,255,0.84)';
      const routeOut = lines(ctx, cities.join(' → '), W - 110, 2);
      routeOut.forEach((line, i) => ctx.fillText(line, W / 2, H * 0.68 + i * 38));
    }

    ctx.font = `600 24px ${font}`;
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.fillText('ดูเรื่องเต็มได้ที่ chillwaa.com', W / 2, H - 96);
    ctx.textAlign = 'left';
  };

  recorder.start(250);
  audioSource?.start();

  const startWall = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      if (signal?.aborted) {
        resolve();
        return;
      }
      const elapsed = performance.now() - startWall;
      drawFrameAt(Math.min(elapsed, totalMs));
      onProgress?.(20 + Math.min(78, Math.round((elapsed / totalMs) * 78)));
      if (elapsed >= totalMs) {
        resolve();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  if (recorder.state !== 'inactive') recorder.stop();
  audioSource?.stop();
  tracks.forEach((t) => t.stop());

  if (signal?.aborted) return null;
  const blob = await stopped.catch(() => null);
  onProgress?.(100);
  return blob ? { blob, ext: codec.ext } : null;
}

/** The sound output, opened while the tap still counts. Null when the browser has none */
function soundFromTap(): AudioContext | null {
  try {
    const audio = new AudioContext();
    void audio.resume().catch(() => undefined);
    return audio;
  } catch {
    return null;
  }
}

/**
 * Hook for the "คลิปสั้น" export button: renders a 15–22s highlight video with progress,
 * then opens the phone's Share Sheet (IG Reels, TikTok, LINE) or downloads the file on desktop.
 */
export function useTripVideo(trip: TripView, toast: (message: string) => void) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState<File | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const send = useCallback(
    async (file: File) => {
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: trip.title });
          setReady(null);
        } catch (error) {
          if (error instanceof DOMException && error.name === 'NotAllowedError') {
            setReady(file);
            toast('คลิปพร้อมแล้ว แตะปุ่มอีกครั้งเพื่อแชร์');
          } else {
            setReady(null);
          }
        }
        return;
      }
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2500);
      setReady(null);
      toast('บันทึกคลิปไฮไลต์แล้ว ลง Reels หรือ LINE ได้เลย');
    },
    [trip.title, toast],
  );

  // Leaving the page stops the work: it used to finish on the next page and open the share sheet or save a file there
  useEffect(() => () => abortRef.current?.abort(), []);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setProgress(0);
  }, []);

  const go = useCallback(async () => {
    if (ready) return send(ready);
    if (!canExportTripVideo()) {
      toast('เบราว์เซอร์นี้ยังไม่รองรับการสร้างคลิป ลองใช้ปุ่มรูปลงสตอรี่แทนนะ');
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const audio = findTrack(trip.musicId) ? soundFromTap() : null;
    // A hidden page draws no frames, so the rest of the clip would be one frozen picture
    let left = false;
    const onHide = () => {
      if (!document.hidden) return;
      left = true;
      controller.abort();
    };
    document.addEventListener('visibilitychange', onHide);
    setBusy(true);
    setProgress(0);
    const result = await renderTripHighlightVideo(trip, setProgress, controller.signal, audio).catch(() => null);
    document.removeEventListener('visibilitychange', onHide);
    void audio?.close().catch(() => undefined);
    // A newer run (cancelled, then tapped again) owns the button now
    if (abortRef.current !== controller && abortRef.current) return;
    abortRef.current = null;
    setBusy(false);
    setProgress(0);
    if (left) toast('คลิปหยุดไปตอนสลับหน้าจอ กดทำใหม่แล้วเปิดหน้านี้ค้างไว้สักครู่นะ');
    if (controller.signal.aborted) return;
    if (!result) {
      toast('ทำคลิปไม่สำเร็จ ลองอีกครั้งนะ');
      return;
    }
    const file = new File([result.blob], `chillwaa-${trip.id.slice(0, 8)}.${result.ext}`, { type: result.blob.type });
    await send(file);
  }, [ready, send, trip, toast]);

  return { busy, progress, ready: Boolean(ready), go, cancel };
}
