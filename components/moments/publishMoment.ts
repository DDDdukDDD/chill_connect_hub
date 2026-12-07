'use client';

import { localNow } from '@/lib/trips/story';
import { uploadPresigned } from '@vercel/blob/client';
import { compressClip } from '@/lib/media/clipCompress';
import type { ClipMusic } from '@/lib/media/musicLibrary';
import { photoUploadForm } from '@/lib/media/uploadPhoto';
import { exportPhoto, type EditedPhoto, type FunSticker, type PhotoText, type PostShape } from '@/lib/media/photoEdit';
import { PostingError, type ReportProgress } from '@/lib/moments/postingJobs';
import { MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS } from '@/lib/moments/types';
import type { CountedQuest, MomentLinkTarget, PostOptions } from './MomentComposer';

/**
 * Shrinks, uploads and posts a moment the composer handed over (lib/moments/postingJobs.ts runs it in the background
 * after the form closes). Progress is one share of the whole job: photos upload three at a time, most of them already
 * while the caption was written (uploadEarly); a clip's cover goes first, then the clip is shrunk on this phone (about
 * half the time) and uploaded.
 */

export interface MomentDraft {
  photos: EditedPhoto[];
  shape: PostShape;
  clip: { file: File; fullSeconds: number; startS: number; endS: number; filter: string; texts: PhotoText[]; stickers: FunSticker[]; muted: boolean; music: ClipMusic | null; cover: string } | null;
  caption: string;
  location: string;
  target: MomentLinkTarget | null;
  taggedIds: string[];
  options: PostOptions;
  /** The challenge the form was opened for; the server gives the post its line */
  questId?: string;
  /** The trip going on today that the post joins (docs/TRIPS_PLAN.md) */
  tripId?: string;
}

export type PostedMoment = { id: string } & Record<string, unknown>;

const isVisitTarget = (type?: string): type is 'spot' | 'community' | 'fair' => type === 'spot' || type === 'community' || type === 'fair';

/** Sends the clip straight to storage when the site can sign that; a local server keeps it itself */
export async function uploadClip(file: File, onShare?: (share: number) => void): Promise<string | null> {
  const { mode } = await fetch('/api/upload/video', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({ mode: 'off' }));
  if (mode === 'r2') {
    // A signed link for exactly this file (its size and type), then the file goes straight to Cloudflare R2
    const ticket: { success?: boolean; uploadUrl?: string; url?: string; cacheControl?: string } | null = await fetch('/api/upload/video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentType: file.type, size: file.size }),
    }).then((r) => r.json()).catch(() => null);
    if (!ticket?.success || !ticket.uploadUrl || !ticket.url) throw new PostingError((ticket as { message?: string } | null)?.message || 'ขอลิงก์อัปโหลดคลิปไม่สำเร็จ ลองอีกครั้งนะ');
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', ticket.uploadUrl as string);
      xhr.setRequestHeader('Content-Type', file.type);
      if (ticket.cacheControl) xhr.setRequestHeader('Cache-Control', ticket.cacheControl);
      if (onShare) xhr.upload.onprogress = (e) => e.lengthComputable && onShare(e.loaded / e.total);
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new PostingError(`อัปโหลดคลิปไม่สำเร็จ (R2 ${xhr.status}) ลองอีกครั้งนะ`)));
      xhr.onerror = () => reject(new PostingError('อัปโหลดคลิปไม่สำเร็จ (ต่อที่เก็บไฟล์ไม่ได้) ลองอีกครั้งนะ'));
      xhr.send(file);
    });
    return ticket.url;
  }
  if (mode === 'direct') {
    const name = `moments/clip.${file.type === 'video/webm' ? 'webm' : file.type === 'video/quicktime' ? 'mov' : 'mp4'}`;
    const blob = await uploadPresigned(name, file, {
      access: 'public',
      handleUploadUrl: '/api/upload/video',
      contentType: file.type,
      onUploadProgress: ({ percentage }) => onShare?.(percentage / 100),
    });
    return blob.url;
  }
  if (mode !== 'server') return null;
  const form = new FormData();
  form.append('file', file);
  const stored = await fetch('/api/upload/video', { method: 'POST', body: form }).then((r) => r.json()).catch(() => null);
  return stored?.success ? stored.url : null;
}

export async function uploadPicture(picture: Blob): Promise<string> {
  const form = await photoUploadForm(picture, 'moments', picture.type === 'image/webp' ? 'moment.webp' : 'moment.jpg');
  const upload = await fetch('/api/upload', { method: 'POST', body: form }).then((r) => r.json()).catch(() => null);
  if (!upload?.success || !upload.url) throw new PostingError(upload?.error || upload?.message || 'อัปโหลดรูปไม่สำเร็จ ลองอีกครั้งนะ');
  return upload.url;
}

/**
 * Photos upload while the member writes the caption, three at a time, the way Facebook does it (owner 2026-12-07,
 * BE-541: posting took more than twice as long as Facebook, starting only at โพสต์ and one photo after another).
 * An upload belongs to the edited photo and the post's shape it was made with: an edit makes a new photo object, so a
 * changed photo uploads again. Files of a post that is never sent are deleted by lib/media/orphanCleanup.ts after 3 days.
 */
const UPLOADS_AT_ONCE = 3;
let uploading = 0;
const waiting: (() => void)[] = [];
async function oneOfFew<T>(task: () => Promise<T>): Promise<T> {
  if (uploading >= UPLOADS_AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
  uploading += 1;
  try {
    return await task();
  } finally {
    uploading -= 1;
    waiting.shift()?.();
  }
}

const photoUploads = new WeakMap<EditedPhoto, { shape: PostShape; url: Promise<string> }>();
function uploadPhoto(photo: EditedPhoto, shape: PostShape): Promise<string> {
  const known = photoUploads.get(photo);
  if (known && known.shape === shape) return known.url;
  const url = oneOfFew(async () => uploadPicture(await exportPhoto(photo, shape)));
  photoUploads.set(photo, { shape, url });
  // A failed upload is tried again when the post goes, or on "ลองใหม่"
  url.catch(() => {
    if (photoUploads.get(photo)?.url === url) photoUploads.delete(photo);
  });
  return url;
}

/** Starts the photos' uploads before โพสต์; posting then waits only for what is still on its way */
export function uploadEarly(photos: EditedPhoto[], shape: PostShape) {
  for (const photo of photos) uploadPhoto(photo, shape).catch(() => undefined);
}

type Position = { lat: number; lng: number; accuracy: number; at: number };

const readPosition = () =>
  new Promise<Position | undefined>((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(undefined);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, at: pos.timestamp }),
      () => resolve(undefined),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 }
    );
  });

/** A fix asked for while the form was open; the server takes one up to 10 minutes old (lib/moments/evidence.ts) */
const WARM_POSITION_MS = 5 * 60 * 1000;
let warmPositionAsked: { at: number; position: Promise<Position | undefined> } | null = null;

/**
 * Asks for the position while the member writes, so posting does not wait up to 8 s for GPS (BE-541). Only where the
 * member already allowed location: a member who has not been asked is still asked when the post goes, as before.
 */
export async function warmPosition() {
  if (typeof navigator === 'undefined' || !navigator.geolocation || !navigator.permissions) return;
  if (warmPositionAsked && Date.now() - warmPositionAsked.at < WARM_POSITION_MS) return;
  const state = await navigator.permissions.query({ name: 'geolocation' }).then((s) => s.state).catch(() => null);
  if (state === 'granted') warmPositionAsked = { at: Date.now(), position: readPosition() };
}

/**
 * Where the phone is right now, for a post at a place or fair: when it is at the place, the photo counts toward
 * challenges at once; without it (declined, no GPS) the photo waits for staff (lib/moments/evidence.ts)
 */
const currentPosition = async () => {
  const warm = warmPositionAsked && Date.now() - warmPositionAsked.at < WARM_POSITION_MS ? await warmPositionAsked.position : undefined;
  return warm ?? readPosition();
};

const ratioOf = (src: string) =>
  new Promise<number | undefined>((resolve) => {
    const probe = new window.Image();
    probe.onload = () => resolve(probe.naturalHeight > 0 ? probe.naturalWidth / probe.naturalHeight : undefined);
    probe.onerror = () => resolve(undefined);
    probe.src = src;
  });

/**
 * What one post has uploaded so far. The composer keeps one per post, so "ลองใหม่" after a failure carries on from here
 * instead of uploading the same files again and leaving the first copies unused in storage.
 */
export interface UploadsSoFar {
  images: string[];
  video?: Record<string, unknown>;
}

export async function publishMoment(draft: MomentDraft, report: ReportProgress, done: UploadsSoFar = { images: [] }): Promise<{ moment: PostedMoment; counted: CountedQuest | null }> {
  const { clip } = draft;

  if (clip) {
    report(0.02, 'กำลังอัปโหลดปก…');
    done.images[0] ??= await uploadPicture(await (await fetch(clip.cover)).blob());
  }
  if (clip && !done.video) {
    // Only the chosen part, made small on this phone; the original goes when this device cannot do that
    report(0.05, 'กำลังเตรียมคลิป…');
    const small = await compressClip(clip.file, clip.startS, clip.endS, (share) => report(0.05 + share * 0.45, 'กำลังเตรียมคลิป…'), { texts: clip.texts, stickers: clip.stickers, filter: clip.filter, muted: clip.muted, music: clip.music });
    if (!small) {
      // Edits exist only in the shrunk clip, and the whole file must fit the upload limit
      if (clip.music) throw new PostingError('เครื่องนี้ใส่เพลงในคลิปไม่สำเร็จ ลองเอาเพลงออกแล้วโพสต์อีกครั้งนะ');
      if (clip.muted || clip.filter !== 'none' || clip.stickers.length > 0 || clip.texts.some((t) => t.text.trim())) throw new PostingError('เครื่องนี้แต่งคลิปไม่สำเร็จ ลองเอาฟิลเตอร์ ข้อความ สติกเกอร์ หรือการปิดเสียงออกแล้วโพสต์อีกครั้งนะ');
      if (clip.file.size > MAX_VIDEO_BYTES) throw new PostingError(`ย่อคลิปบนเครื่องนี้ไม่สำเร็จ และไฟล์ใหญ่เกิน ${MAX_VIDEO_BYTES / 1024 / 1024}MB ลองเลือกคลิปที่สั้นลงนะ`);
    }
    report(0.5, 'กำลังอัปโหลดคลิป…');
    const clipUrl = await uploadClip(small?.file ?? clip.file, (share) => report(0.5 + share * 0.45, 'กำลังอัปโหลดคลิป…'));
    if (!clipUrl) throw new PostingError('อัปโหลดคลิปไม่สำเร็จ ลองอีกครั้งนะ');
    // The song is mixed only into a shrunk clip, so only then does the post name it (shown on the clip, BE-446)
    done.video = small
      ? { url: clipUrl, durationS: small.durationS, startS: 0, ...(clip.music ? { musicId: clip.music.trackId } : {}) }
      : { url: clipUrl, durationS: Math.min(MAX_VIDEO_SECONDS, clip.endS - clip.startS), startS: clip.startS };
  }
  if (!clip) {
    // Most are often up already (uploadEarly); the rest go three at a time
    const count = draft.photos.length;
    let finished = draft.photos.filter((_, index) => done.images[index]).length;
    const say = () => report(0.05 + (finished / count) * 0.87, count > 1 ? `อัปโหลดรูปแล้ว ${finished}/${count}` : 'กำลังอัปโหลดรูป…');
    say();
    await Promise.all(
      draft.photos.map(async (photo, index) => {
        if (done.images[index]) return;
        done.images[index] = await uploadPhoto(photo, draft.shape);
        finished += 1;
        say();
      })
    );
  }
  const imageUrls = done.images;
  const video = done.video;

  report(0.95, 'กำลังโพสต์…');
  const { target } = draft;
  const capture = target && (target.type === 'spot' || target.type === 'fair') ? await currentPosition() : undefined;
  // A trip keeps the phone's own time and the city it is in (rounded on the server), never the exact spot
  const tripPosition = draft.tripId ? (capture ?? (await currentPosition())) : undefined;
  const trip = draft.tripId ? { id: draft.tripId, takenLocal: localNow(), ...(tripPosition ? { lat: tripPosition.lat, lng: tripPosition.lng } : {}) } : undefined;
  const res = await fetch('/api/moments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      caption: draft.caption,
      images: imageUrls,
      video,
      ...draft.options,
      imageRatio: clip ? await ratioOf(clip.cover) : draft.shape,
      location: draft.location,
      category: 'chill',
      targetType: target ? target.type : 'general',
      targetId: target?.id,
      targetTitle: target ? target.title : draft.location || undefined,
      taggedIds: draft.taggedIds,
      capture,
      ...(draft.questId ? { questId: draft.questId } : {}),
      ...(trip ? { trip } : {}),
    }),
  }).catch(() => null);
  if (!res) throw new PostingError('เชื่อมต่อไม่ได้ ลองอีกครั้งนะ');
  const json = await res.json().catch(() => null);
  // The status code tells a timeout or a blocked request apart from a refusal with words (clip posts failing, 2026-11-10)
  if (!res.ok || json?.success === false || !json?.moment) throw new PostingError(json?.message ? `${json.message}${res.ok ? '' : ` (${res.status})`}` : `โพสต์ไม่สำเร็จ (รหัส ${res.status}) ลองอีกครั้งนะ`);

  // A moment at a place or event is a visit: say so when it counted toward a challenge the member is doing
  let counted: CountedQuest | null = null;
  // The server's challenge line says it first (a post challenge has no place to ask about)
  const line = json.moment.achievement as { questId: string; title: string; current: number; total: number } | undefined;
  if (line?.questId) counted = { questId: line.questId, title: line.title, current: line.current, total: line.total, completed: line.current >= line.total, joined: true };
  else if (target && isVisitTarget(target.type)) {
    const key = `${target.type}:${target.id}`;
    const get = (url: string) => fetch(url, { cache: 'no-store' }).then((r) => r.json()).catch(() => ({}));
    const [here, mine] = await Promise.all([get(`/api/visits?targets=${encodeURIComponent(key)}`), get('/api/visits?mine=1')]);
    const hereIds = new Set(((here.targets?.[key]?.quests ?? []) as { questId: string }[]).map((q) => q.questId));
    counted = ((mine.quests ?? []) as CountedQuest[]).find((q) => q.joined && q.current > 0 && hereIds.has(q.questId)) ?? null;
  }
  return { moment: json.moment as PostedMoment, counted };
}
