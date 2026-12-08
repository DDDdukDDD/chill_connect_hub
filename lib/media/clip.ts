import { VIDEO_TYPES } from '@/lib/moments/types';
import { drawOverlays, type FunSticker, type PhotoText } from './photoEdit';
import { canvasHasFilter, drawFiltered } from './clipFilter';

/**
 * Reading a member's clip on their own device, before anything uploads. A phone's camera roll is less tidy than a
 * freshly recorded clip: browsers may report no file type at all, and some files never finish loading or cannot be
 * decoded here. Every step therefore ends with an answer instead of leaving the form waiting.
 */

const READ_TIMEOUT_MS = 15_000;
const MAX_HEADER_BYTES = 8 * 1024 * 1024;
const BY_EXTENSION: Record<string, (typeof VIDEO_TYPES)[number]> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', qt: 'video/quicktime', webm: 'video/webm' };

/** The clip with a type the upload accepts, judged by its name when the browser gave none; null when it is not one we take */
export function withClipType(file: File): File | null {
  if ((VIDEO_TYPES as readonly string[]).includes(file.type)) return file;
  const type = BY_EXTENSION[file.name.split('.').pop()?.toLowerCase() ?? ''];
  return type ? new File([file], file.name, { type }) : null;
}

function openClip(file: File) {
  const src = URL.createObjectURL(file);
  const el = document.createElement('video');
  el.muted = true;
  el.playsInline = true;
  el.preload = 'auto';
  // A blob: link from the browser, which encodeURI leaves as it is; CodeQL needs it for text that started in a file input
  el.src = encodeURI(src);
  return { el, close: () => URL.revokeObjectURL(src) };
}

/**
 * The length written in an MP4 or MOV file's own header, which needs no decoder: a browser that cannot show a clip
 * (HEVC from a phone, on a computer) can still post it for the phones that can. Null when the header does not say.
 */
export async function readContainerDuration(file: File): Promise<number | null> {
  return (await readMovieHeader(file))?.seconds ?? null;
}

/**
 * When the clip was recorded, from the same header (seconds since 1904, UTC), as epoch ms; null when it is not written.
 * Trips sort a clip among the day's photos by it (owner 2026-11-28); a picked file's own date is often the day it was
 * copied, not filmed.
 */
export async function readClipRecordedAt(file: File): Promise<number | null> {
  const created = (await readMovieHeader(file).catch(() => null))?.created;
  // 1904 → 1970 is 2,082,844,800 s; a zero or a date before 2005 means the camera did not set it
  const ms = created ? (created - 2_082_844_800) * 1000 : 0;
  return ms > Date.UTC(2005, 0, 1) && ms < Date.now() + 86_400_000 ? ms : null;
}

/**
 * Wall-clock local time where the clip was filmed ("YYYY-MM-DDTHH:MM"), preserving the camera's original timezone
 * offset (e.g. China UTC+8) even when uploaded back in Thailand (UTC+7). Falls back to null if only UTC mvhd exists.
 */
export async function readClipRecordedLocal(file: File): Promise<string | null> {
  return (await readMovieHeader(file).catch(() => null))?.localTime ?? null;
}

async function readMovieHeader(file: File): Promise<{ seconds: number | null; created: number; localTime: string | null } | null> {
  const bytes = async (from: number, length: number) => new DataView(await file.slice(from, from + length).arrayBuffer());
  const typeAt = (view: DataView, at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
  let at = 0;
  // The boxes at the top of the file; the header box may come after the video data, so each jump skips a box whole
  while (at + 8 <= file.size) {
    const head = await bytes(at, 16);
    if (head.byteLength < 8) return null;
    const type = typeAt(head, 4);
    const size32 = head.getUint32(0);
    const headLength = size32 === 1 ? 16 : 8;
    const size = size32 === 1 ? Number(head.getBigUint64(8)) : size32 === 0 ? file.size - at : size32;
    if (size < headLength) return null;
    if (type === 'moov') {
      const moov = await bytes(at + headLength, Math.min(size - headLength, MAX_HEADER_BYTES));
      // QuickTime creationdate (iPhone / Android) embeds an ISO-8601 timestamp with its filming timezone offset
      let localTime: string | null = null;
      try {
        const ascii = new TextDecoder('latin1').decode(new Uint8Array(moov.buffer, moov.byteOffset, moov.byteLength));
        const match = /(20\d{2}-\d{2}-\d{2})T(\d{2}:\d{2}):\d{2}[+-]\d{2}:?\d{2}/.exec(ascii);
        if (match) localTime = `${match[1]}T${match[2]}`;
      } catch {
        localTime = null;
      }
      for (let inner = 0; inner + 8 <= moov.byteLength; ) {
        const innerSize = moov.getUint32(inner);
        if (typeAt(moov, inner + 4) === 'mvhd') {
          const isLong = moov.getUint8(inner + 8) === 1;
          const created = isLong ? Number(moov.getBigUint64(inner + 12)) : moov.getUint32(inner + 12);
          const timescale = moov.getUint32(inner + (isLong ? 28 : 20));
          const duration = isLong ? Number(moov.getBigUint64(inner + 32)) : moov.getUint32(inner + 24);
          return { seconds: timescale > 0 && duration > 0 ? duration / timescale : null, created, localTime };
        }
        if (innerSize < 8) return null;
        inner += innerSize;
      }
      return null;
    }
    at += size;
  }
  return null;
}

/** The clip's length in seconds; rejects when neither its header nor this device can tell */
export async function readClipDuration(file: File): Promise<number> {
  const fromHeader = await readContainerDuration(file).catch(() => null);
  return fromHeader ?? readDurationByPlaying(file);
}

function readDurationByPlaying(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const { el, close } = openClip(file);
    const finish = (done: () => void) => {
      clearTimeout(timer);
      close();
      done();
    };
    const timer = setTimeout(() => finish(() => reject(new Error('unreadable'))), READ_TIMEOUT_MS);
    el.onerror = () => finish(() => reject(new Error('unreadable')));
    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration)) return finish(() => resolve(el.duration));
      // Some recorders leave the length out of the file; jumping far past the end makes the browser work it out
      el.ondurationchange = () => Number.isFinite(el.duration) && finish(() => resolve(el.duration));
      el.currentTime = 1e7;
    };
  });
}

/**
 * Nothing was drawn: every part of the picture black or empty. Safari may answer `seeked` before it has the picture,
 * and the empty canvas saves as a black JPEG (owner 2026-12-08: three clips had black covers in every grid).
 */
function isBlank(canvas: HTMLCanvasElement): boolean {
  try {
    const probe = document.createElement('canvas');
    probe.width = probe.height = 16;
    const c = probe.getContext('2d', { willReadFrequently: true });
    if (!c) return false;
    c.drawImage(canvas, 0, 0, 16, 16);
    const { data } = c.getImageData(0, 0, 16, 16);
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 0 && Math.max(data[i], data[i + 1], data[i + 2]) > 6) return false;
    return true;
  } catch {
    return false;
  }
}

/** How far past the asked moment the last try looks, for a clip that opens on black (a fade in) */
const LATER_S = 1.5;

/**
 * One frame as a data URL for the cover; null when the device cannot show this clip's picture. A blank frame is tried
 * again: first with the clip played a moment, so Safari paints a picture, then LATER_S further on.
 */
export function clipFrame(file: File, atSeconds: number): Promise<string | null> {
  return new Promise((resolve) => {
    const { el, close } = openClip(file);
    // In the page, nearly invisible: Safari may not paint the picture of a clip that is nowhere on screen
    Object.assign(el.style, { position: 'fixed', top: '0', left: '0', width: '2px', height: '2px', opacity: '0.01', pointerEvents: 'none' });
    document.body.appendChild(el);
    const at = Math.max(0.1, atSeconds);
    let tries = 0;
    let done = false;
    const finish = (frame: string | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      el.pause();
      el.remove();
      close();
      resolve(frame);
    };
    const timer = setTimeout(() => finish(null), READ_TIMEOUT_MS);
    const draw = (): string | null => {
      const scale = Math.min(1, 1080 / Math.max(el.videoWidth, el.videoHeight, 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(el.videoWidth * scale);
      canvas.height = Math.round(el.videoHeight * scale);
      if (!canvas.width) return null;
      canvas.getContext('2d')?.drawImage(el, 0, 0, canvas.width, canvas.height);
      return isBlank(canvas) ? null : canvas.toDataURL('image/jpeg', 0.82);
    };
    const later = () => {
      el.pause();
      el.onseeked = attempt;
      el.currentTime = Math.min(Math.max(0.1, (el.duration || at) - 0.1), at + LATER_S);
    };
    const attempt = () => {
      if (done) return;
      const frame = draw();
      if (frame) return finish(frame);
      tries += 1;
      if (tries === 1) {
        // Played a moment, the clip shows a picture; drawn as soon as one is on screen
        el.onseeked = null;
        let shown = false;
        const onShown = () => {
          if (shown) return;
          shown = true;
          el.pause();
          attempt();
        };
        const video = el as HTMLVideoElement & { requestVideoFrameCallback?: (callback: () => void) => number };
        if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(onShown);
        el.addEventListener('timeupdate', onShown, { once: true });
        el.play().catch(() => {
          shown = true;
          later();
        });
        return;
      }
      if (tries === 2) return later();
      finish(null);
    };
    el.onerror = () => finish(null);
    el.onloadedmetadata = () => {
      el.currentTime = at;
    };
    el.onseeked = attempt;
  });
}

/** A plain cover for a clip whose picture this device cannot draw, so posting still works */
export function plainCover(): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 720, 720);
  }
  return canvas.toDataURL('image/jpeg', 0.8);
}

/** The cover with the clip's filter, text and stickers on it, so grids show the same picture the clip starts with */
export async function coverWithEdits(cover: string, edits: { texts: PhotoText[]; stickers: FunSticker[]; filter: string }): Promise<string> {
  const texts = edits.texts.filter((t) => t.text.trim());
  if (!texts.length && !edits.stickers.length && edits.filter === 'none') return cover;
  const image = new Image();
  image.src = cover;
  try {
    await image.decode();
  } catch {
    return cover;
  }
  const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
  const ctx = canvas.getContext('2d');
  if (!ctx) return cover;
  drawFiltered(ctx, () => ctx.drawImage(image, 0, 0), edits.filter, canvasHasFilter(ctx));
  drawOverlays(ctx, { texts, stickers: edits.stickers }, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.86);
}

/**
 * Small frames spread over the whole clip, for the editor's filmstrip. They arrive one by one through `onFrame`;
 * the answer stops the work (the editor closed or the clip changed). A clip this device cannot draw gives none.
 */
export function clipStrip(file: File, fullSeconds: number, count: number, onFrame: (index: number, frame: string) => void): () => void {
  const { el, close } = openClip(file);
  let index = 0;
  let stopped = false;
  const stop = () => {
    stopped = true;
    close();
  };
  const next = () => {
    if (stopped || index >= count) return stop();
    el.currentTime = Math.min(fullSeconds - 0.05, ((index + 0.5) / count) * fullSeconds);
  };
  el.onerror = stop;
  el.onloadedmetadata = next;
  el.onseeked = () => {
    if (stopped) return;
    const scale = 160 / Math.max(1, Math.min(el.videoWidth, el.videoHeight));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(el.videoWidth * scale), height: Math.round(el.videoHeight * scale) });
    if (!canvas.width) return stop();
    canvas.getContext('2d')?.drawImage(el, 0, 0, canvas.width, canvas.height);
    onFrame(index, canvas.toDataURL('image/jpeg', 0.7));
    index += 1;
    next();
  };
  return stop;
}

export const clipClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
