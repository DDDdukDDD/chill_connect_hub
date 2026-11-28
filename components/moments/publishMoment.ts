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
 * after the form closes). Progress is one share of the whole job: photos upload in turn; a clip's cover goes first,
 * then the clip is shrunk on this phone (about half the time) and uploaded.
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
      body: JSON.stringify({ contentType: file.type, size: file.size, preview: file.name === 'clip-preview.mp4' }),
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
    const name = `moments/${file.name === 'clip-preview.mp4' ? 'clip-preview' : 'clip'}.${file.type === 'video/webm' ? 'webm' : file.type === 'video/quicktime' ? 'mov' : 'mp4'}`;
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
 * Where the phone is right now, for a post at a place or fair: when it is at the place, the photo counts toward
 * challenges at once; without it (declined, no GPS) the photo waits for staff (lib/moments/evidence.ts)
 */
const currentPosition = () =>
  new Promise<{ lat: number; lng: number; accuracy: number; at: number } | undefined>((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(undefined);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, at: pos.timestamp }),
      () => resolve(undefined),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 }
    );
  });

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
    const clipUrl = await uploadClip(small?.file ?? clip.file, (share) => report(0.5 + share * 0.42, 'กำลังอัปโหลดคลิป…'));
    if (!clipUrl) throw new PostingError('อัปโหลดคลิปไม่สำเร็จ ลองอีกครั้งนะ');
    // The silent loop feeds autoplay; without it the post still goes, its clip then waits for a tap
    const previewUrl = small?.preview ? await uploadClip(small.preview).catch(() => null) : null;
    // The song is mixed only into a shrunk clip, so only then does the post name it (shown on the clip, BE-446)
    done.video = small
      ? { url: clipUrl, durationS: small.durationS, startS: 0, ...(previewUrl ? { previewUrl } : {}), ...(clip.music ? { musicId: clip.music.trackId } : {}) }
      : { url: clipUrl, durationS: Math.min(MAX_VIDEO_SECONDS, clip.endS - clip.startS), startS: clip.startS };
  }
  if (!clip) {
    report(0.03, 'กำลังเตรียมรูป…');
    const count = draft.photos.length;
    for (const [index, photo] of draft.photos.entries()) {
      if (done.images[index]) continue;
      report(0.08 + (index / count) * 0.84, count > 1 ? `กำลังอัปโหลดรูป ${index + 1}/${count}` : 'กำลังอัปโหลดรูป…');
      done.images[index] = await uploadPicture(await exportPhoto(photo, draft.shape));
    }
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
