'use client';

import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { POSTER_PICTURE_HOSTS } from '@/lib/media/posterHosts';
import { lines, loadImage } from '@/components/trips/storyCard';

/**
 * Invite posters for IG Story, Facebook, TikTok and LINE (owner 2026-11-29): a 9:16 picture with a QR code that opens
 * the invitation, so a friend who sees the story scans and joins. Two kinds, one family:
 * - `tee`: a ตี้ as an event poster (its cover full screen, title, day and place, seats left); the QR opens the ตี้.
 * - `friend`: the member's own invitation (their face on a collage of their moments); the QR signs a friend up.
 * Both carry the member's ref code, so whoever joins through it is credited to them (InviteRefCapture).
 * Drawn in the browser, where Thai renders correctly.
 */

const W = 1080;
const H = 1920;
const SIDE = 72;
/** IG and TikTok lay their reply bar over the bottom of a story; the QR sticker stays above it */
const BOTTOM_SAFE = 200;

export interface PosterPerson {
  name: string;
  avatar?: string;
}

export type PosterSpec =
  | {
      kind: 'tee';
      cover?: string;
      title: string;
      /** "ส. 6 ธ.ค. · 06:00–08:00", the place */
      facts: string[];
      /** "เหลืออีก 4 ที่", on the warm pill above the title */
      badge?: string;
      by: PosterPerson;
      url: string;
    }
  | {
      kind: 'friend';
      /** One of the member's own photos, behind their face */
      photo?: string;
      by: PosterPerson;
      url: string;
    };

/** A picture the canvas may read: our own address as is, the hosts in POSTER_PICTURE_HOSTS through /api/media/card */
export function drawableSrc(src: string | undefined): string | null {
  if (!src) return null;
  if (src.startsWith('/') && !src.startsWith('//')) return src;
  try {
    const url = new URL(src);
    if (url.protocol === 'https:' && POSTER_PICTURE_HOSTS.includes(url.hostname)) return `/api/media/card?src=${encodeURIComponent(src)}`;
  } catch {
    // not a link
  }
  return null;
}

const load = (src: string | undefined) => {
  const safe = drawableSrc(src);
  return safe ? loadImage(safe) : Promise.resolve(null);
};

/** Draws `img` to fill the box, cropped from the centre */
function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

function gradient(ctx: CanvasRenderingContext2D, y0: number, y1: number, stops: [number, string][]) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, y0, W, y1 - y0);
}

/** The brand's warm night: deep green into ember, for a poster with no photo */
function brandBackground(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#0B3B2E');
  g.addColorStop(0.55, '#123F4A');
  g.addColorStop(1, '#EA5A1A');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/** Chill···Waa as on a dark page (BrandWordmark), left-aligned at x, centred on y */
function wordmark(ctx: CanvasRenderingContext2D, x: number, y: number, font: string): number {
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 64px ${font}`;
  const base = y + 22;
  ctx.fillStyle = '#4ADE9F';
  ctx.fillText('Chill', x, base);
  let at = x + ctx.measureText('Chill').width + 10;
  for (const [r, color] of [[6, '#4ADE9F'], [7.5, '#FFC2A6'], [9, '#FF8A5B']] as const) {
    ctx.beginPath();
    ctx.arc(at + r, base - r - 2, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    at += r * 2 + 7;
  }
  at += 4;
  ctx.fillStyle = '#FF8A5B';
  ctx.fillText('Waa', at, base);
  return at + ctx.measureText('Waa').width;
}

/** A round face, or the first letter on a soft disc when there is no picture we may draw */
async function face(ctx: CanvasRenderingContext2D, person: PosterPerson, x: number, y: number, size: number, font: string, ring = 0) {
  if (ring) {
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2 + ring, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
  }
  const img = await load(person.avatar);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  if (img) cover(ctx, img, x, y, size, size);
  else {
    ctx.fillStyle = '#DBEAFE';
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#1D4ED8';
    ctx.font = `700 ${Math.round(size * 0.45)}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText([...person.name][0] ?? '?', x + size / 2, y + size / 2 + size * 0.03);
    ctx.textAlign = 'left';
  }
  ctx.restore();
}

/**
 * The white QR sticker: the code (high error correction, the app icon in its middle) and what scanning does. Returns
 * its top edge, so the poster's words sit above it.
 */
async function qrSticker(ctx: CanvasRenderingContext2D, spec: PosterSpec, font: string, logo: HTMLImageElement | null): Promise<number> {
  const h = 380;
  const y = H - BOTTOM_SAFE - h;
  const x = SIDE - 8;
  const w = W - x * 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 16;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 56);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  const size = 300;
  const qx = x + 40;
  const qy = y + (h - size) / 2;
  const code = document.createElement('canvas');
  await QRCode.toCanvas(code, spec.url, { errorCorrectionLevel: 'H', margin: 0, width: size, color: { dark: '#0F172A', light: '#FFFFFF' } });
  ctx.drawImage(code, qx, qy, size, size);
  if (logo) {
    const l = 72;
    ctx.beginPath();
    ctx.roundRect(qx + (size - l - 16) / 2, qy + (size - l - 16) / 2, l + 16, l + 16, 22);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(qx + (size - l) / 2, qy + (size - l) / 2, l, l, 16);
    ctx.clip();
    ctx.drawImage(logo, qx + (size - l) / 2, qy + (size - l) / 2, l, l);
    ctx.restore();
  }

  // What scanning does, in the friends' voice
  const tx = qx + size + 44;
  const tw = x + w - 40 - tx;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 56px ${font}`;
  const head = spec.kind === 'tee' ? 'สแกนเข้าร่วม' : 'สแกนสมัครฟรี';
  ctx.fillText(head, tx, y + 118);
  ctx.fillStyle = '#475569';
  ctx.font = `500 34px ${font}`;
  const sub = spec.kind === 'tee' ? 'มาตี้นี้ด้วยกันนะ' : 'แล้วไปตี้แรกด้วยกัน';
  lines(ctx, sub, tw, 2).forEach((line, i) => ctx.fillText(line, tx, y + 176 + i * 46));
  // Who is asking: a face is what makes a stranger's story feel like a friend's invitation
  const fy = y + h - 40 - 72;
  await face(ctx, spec.by, tx, fy, 72, font);
  ctx.fillStyle = '#0F172A';
  ctx.font = `600 32px ${font}`;
  ctx.textBaseline = 'middle';
  const name = lines(ctx, `ชวนโดย ${spec.by.name}`, tw - 92, 1)[0] ?? '';
  ctx.fillText(name, tx + 92, fy + 38);
  return y;
}

export async function drawPoster(spec: PosterSpec): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  await document.fonts?.ready;
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const latin = getComputedStyle(document.documentElement).getPropertyValue('--font-plus-jakarta').trim() || font;
  const logo = await loadImage('/brand-logo.png');

  // The picture behind
  if (spec.kind === 'tee') {
    const img = await load(spec.cover);
    if (img) cover(ctx, img, 0, 0, W, H);
    else brandBackground(ctx);
  } else {
    // One photo of theirs, whole screen (a stacked collage put a seam through the words)
    const img = await load(spec.photo);
    if (img) cover(ctx, img, 0, 0, W, H);
    else brandBackground(ctx);
  }

  // Shade top and bottom so the words read on any photo; a friend poster is darker all over, its words sit mid-screen
  gradient(ctx, 0, 460, [[0, 'rgba(0,0,0,0.6)'], [1, 'rgba(0,0,0,0)']]);
  if (spec.kind === 'tee') gradient(ctx, H * 0.34, H, [[0, 'rgba(0,0,0,0)'], [0.4, 'rgba(0,0,0,0.6)'], [1, 'rgba(0,0,0,0.92)']]);
  else {
    ctx.fillStyle = 'rgba(8,20,24,0.55)';
    ctx.fillRect(0, 0, W, H);
    gradient(ctx, H * 0.5, H, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.75)']]);
  }

  // Brand, top left
  wordmark(ctx, SIDE, 150, latin);

  const stickerTop = await qrSticker(ctx, spec, font, logo);
  ctx.fillStyle = '#FFFFFF';

  if (spec.kind === 'tee') {
    // From the sticker up: the facts, the title, the seats pill
    ctx.textBaseline = 'alphabetic';
    let y = stickerTop - 64;
    ctx.font = `500 42px ${font}`;
    const facts = spec.facts.filter(Boolean).slice(0, 2).reverse();
    for (const fact of facts) {
      const text = lines(ctx, fact, W - SIDE * 2 - 40, 1)[0] ?? '';
      ctx.fillStyle = '#FF8A5B';
      ctx.beginPath();
      ctx.arc(SIDE + 9, y - 14, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText(text, SIDE + 36, y);
      y -= 62;
    }
    y -= 14;
    ctx.font = `700 96px ${font}`;
    const title = lines(ctx, spec.title, W - SIDE * 2, 3);
    ctx.fillStyle = '#FFFFFF';
    for (let i = title.length - 1; i >= 0; i--) {
      ctx.fillText(title[i], SIDE, y);
      y -= 116;
    }
    if (spec.badge) {
      ctx.font = `700 36px ${font}`;
      const bw = ctx.measureText(spec.badge).width + 56;
      const by = y - 20;
      ctx.beginPath();
      ctx.roundRect(SIDE, by - 30, bw, 68, 34);
      ctx.fillStyle = '#EA5A1A';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.badge, SIDE + 28, by + 5);
    }
  } else {
    // The member's face in the middle, then the invitation
    const size = 260;
    const fy = 470;
    await face(ctx, spec.by, (W - size) / 2, fy, size, font, 10);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `600 44px ${font}`;
    ctx.fillText(lines(ctx, spec.by.name, W - SIDE * 2, 1)[0] ?? '', W / 2, fy + size + 92);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 104px ${font}`;
    ['มาออกไป', 'ใช้ชีวิตด้วยกัน'].forEach((line, i) => ctx.fillText(line, W / 2, fy + size + 240 + i * 126));
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `500 42px ${font}`;
    ctx.fillText('ตี้ ชาเลนจ์ และโมเมนต์จากเพื่อนๆ', W / 2, fy + size + 470);
    ctx.textAlign = 'left';
  }

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.92));
}

/**
 * Draws the poster as soon as there is something to draw, so the sheet shows the real picture and one tap shares it
 * (Safari shares a file only straight after a tap, with nothing slow in between). Where files cannot be shared (most
 * computers) the picture is saved instead.
 */
export function usePoster(spec: PosterSpec | null, fileName: string, toast: (message: string) => void) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // Redrawn only when what it shows changes, not on every render of the sheet
  const key = spec ? JSON.stringify(spec) : '';

  useEffect(() => {
    if (!key) return;
    const current = JSON.parse(key) as PosterSpec;
    let alive = true;
    let url = '';
    setFailed(false);
    void drawPoster(current)
      .catch(() => null)
      .then((blob) => {
        if (!alive) return;
        if (!blob) return setFailed(true);
        url = URL.createObjectURL(blob);
        setFile(new File([blob], fileName, { type: 'image/jpeg' }));
        setPreview(url);
      });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key, fileName]);

  const save = useCallback(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('บันทึกรูปแล้ว ลงสตอรี่ได้เลย');
  }, [file, toast]);

  const share = useCallback(async () => {
    if (!file) return;
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch (error) {
        // Closing the sheet is not an error; anything else saves the picture instead
        if (!(error instanceof DOMException && error.name === 'AbortError')) save();
      }
      return;
    }
    save();
  }, [file, save]);

  return { preview, ready: Boolean(file), failed, share, save };
}
