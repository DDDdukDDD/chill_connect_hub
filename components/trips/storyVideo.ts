'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { findTrack } from '@/lib/media/musicLibrary';
import { cleanTheme, tripCover, tripDistanceKm, tripLength, tripPlaces, tripStops, visibleItems, type TripItemView, type TripView } from '@/lib/trips/story';
import { loadImage } from '@/components/trips/storyCard';
import { chooseVideoItems, videoCandidates, videoDurations, videoFrames, videoTimeline, type PhotoLook } from '@/components/trips/videoPlan';
import { drawVideoAt, measurePhoto, VIDEO_H, VIDEO_W, type VideoScene } from '@/components/trips/videoDraw';

/**
 * One-tap 9:16 highlight video for IG Reels, TikTok and LINE (owner 2026-12-08, BE-544): about 20–30 s told the way the
 * player tells the story (videoPlan.ts picks the photos and times the frames, videoDraw.ts draws them), recorded from a
 * 720×1280 canvas at 30 fps with the trip's song faded in and out.
 */

const FPS = 30;
/** Pictures loaded at once: small copies to look at, then the chosen photos in full */
const LOADS_AT_ONCE = 6;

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

/** Runs `job` over `list` a few at a time, results in the list's order */
async function fewAtATime<T, R>(list: T[], job: (value: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await job(list[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(LOADS_AT_ONCE, list.length) }, worker));
  return out;
}

/** A trip picture from our own address, so it may be drawn and read (app/api/trips/[id]/cover) */
const pictureLink = (tripId: string, itemId: string, small = false) => `/api/trips/${tripId}/cover?item=${encodeURIComponent(itemId)}${small ? '&small=1' : ''}`;

/**
 * Picks the photos, loads them and lays out the video. Looks at the small copies of the likely photos first
 * (videoCandidates: blurry, dark, near copies), then loads only the chosen ones in full.
 */
export async function planTripVideo(
  trip: TripView,
  load: (src: string) => Promise<HTMLImageElement | null>,
  onProgress?: (pct: number) => void,
): Promise<Omit<VideoScene, 'font'> | null> {
  const coverItem = tripCover(trip);
  const candidates = videoCandidates(trip);
  const looks = new Map<string, PhotoLook>();
  const smalls = new Map<string, HTMLImageElement>();
  let seen = 0;
  await fewAtATime(candidates, async (item) => {
    const img = await load(pictureLink(trip.id, item.id, true));
    if (img) {
      smalls.set(item.id, img);
      const look = measurePhoto(img);
      if (look) looks.set(item.id, look);
    }
    onProgress?.(4 + Math.round((++seen / Math.max(1, candidates.length)) * 8));
  });
  const ids = new Set(candidates.filter((item) => smalls.has(item.id)).map((item) => item.id));
  const picks = chooseVideoItems({ ...trip, items: trip.items.filter((item) => ids.has(item.id) || item.id === coverItem?.id) }, looks);

  let loaded = 0;
  const [[cover, logo], full] = await Promise.all([
    Promise.all([coverItem ? load(pictureLink(trip.id, coverItem.id)) : Promise.resolve(null), load('/brand-logo.png')]),
    fewAtATime(picks, async (item) => {
      const img = await load(pictureLink(trip.id, item.id));
      onProgress?.(12 + Math.round((++loaded / Math.max(1, picks.length)) * 10));
      return img;
    }),
  ]);
  const pictures = new Map<string, HTMLImageElement>();
  // A full picture that did not come uses the small copy already here
  picks.forEach((item, i) => {
    const img = full[i] ?? smalls.get(item.id);
    if (img) pictures.set(item.id, img);
  });
  const shown: TripItemView[] = picks.filter((item) => pictures.has(item.id));
  if (!cover && shown.length === 0) return null;

  const frames = videoFrames(trip, shown);
  const durations = videoDurations(frames);
  const { starts } = videoTimeline(durations);
  const picked = { ...trip, items: shown };
  const { cities } = tripPlaces(trip);
  const days = tripLength(trip);
  const distanceKm = tripDistanceKm(trip);
  const stats = [
    `${days} วัน`,
    ...(cities.length > 1 ? [`${cities.length} เมือง`] : []),
    ...(distanceKm > 0 ? [`${distanceKm.toLocaleString()} กม.`] : []),
    `${visibleItems(trip).length} โมเมนต์`,
  ];
  return {
    trip,
    theme: cleanTheme(trip.theme),
    logo,
    cover: cover ?? null,
    pictures,
    picks: shown,
    frames,
    durations,
    starts,
    stops: tripStops(picked),
    distanceKm,
    stats,
    cities,
  };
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

  onProgress?.(2);
  await document.fonts?.ready;
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const plan = await planTripVideo(trip, loadImage, onProgress);
  if (!plan || signal?.aborted) return null;
  const scene: VideoScene = { ...plan, font };
  const totalMs = videoTimeline(scene.durations).total;

  const canvas = document.createElement('canvas');
  canvas.width = VIDEO_W;
  canvas.height = VIDEO_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const videoStream = canvas.captureStream(FPS);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  // The trip's song, faded in and out
  let audioSource: AudioBufferSourceNode | null = null;
  const track = findTrack(trip.musicId);
  if (track && audioCtx?.state === 'running') {
    try {
      const res = await fetch(track.src);
      if (res.ok) {
        const decoded = await audioCtx.decodeAudioData(await res.arrayBuffer());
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

  const recorder = new MediaRecorder(new MediaStream(tracks), { mimeType: codec.mimeType, videoBitsPerSecond: 3_200_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: codec.mimeType.split(';')[0] }));
    recorder.onerror = () => reject(new Error('record-error'));
  });

  // The first picture is on the canvas before recording starts, so the clip does not open on a blank frame
  drawVideoAt(ctx, scene, 0);
  recorder.start(250);
  audioSource?.start();

  const startWall = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      if (signal?.aborted) return resolve();
      const elapsed = performance.now() - startWall;
      drawVideoAt(ctx, scene, Math.min(elapsed, totalMs));
      onProgress?.(22 + Math.min(76, Math.round((elapsed / totalMs) * 76)));
      if (elapsed >= totalMs) return resolve();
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
