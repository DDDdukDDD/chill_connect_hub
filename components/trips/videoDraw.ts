/**
 * Draws the 9:16 highlight video (components/trips/storyVideo.ts) one moment at a time: `drawVideoAt(ctx, scene, ms)`
 * paints the canvas as it looks `ms` into the video. Kept apart from the recording so a test page can draw any frame.
 * What is shown and for how long comes from videoPlan.ts; the frames are the player's (storyFrames.ts).
 */

import { thaiDateRange, thaiShortDate, timeOf, tripTag, type TripItemView, type TripStop, type TripTheme, type TripView } from '@/lib/trips/story';
import { partDays, type Frame, type Opener } from '@/components/trips/storyFrames';
import { frameAt, type PhotoLook } from '@/components/trips/videoPlan';
import { lines } from '@/components/trips/storyCard';

export const VIDEO_W = 720;
export const VIDEO_H = 1280;
const W = VIDEO_W;
const H = VIDEO_H;
/** Frames cross-fade this long; a flip book cuts in */
const FADE_MS = 300;
/** Text rises into place over this long */
const RISE_MS = 450;
const SIDE = 48;

export interface VideoScene {
  trip: TripView;
  theme: TripTheme;
  font: string;
  logo: HTMLImageElement | null;
  cover: HTMLImageElement | null;
  /** Each picked photo's picture by item id */
  pictures: Map<string, HTMLImageElement>;
  picks: TripItemView[];
  frames: Frame[];
  durations: number[];
  starts: number[];
  /** The route of the picked photos' cities (tripStops), what `move` frames' hops count along */
  stops: TripStop[];
  distanceKm: number;
  /** "5 วัน", "3 เมือง" … for the end */
  stats: string[];
  cities: string[];
}

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const ink = (theme: TripTheme) => (theme === 'film' ? '#FAF7F2' : '#FFFFFF');
const ground = (theme: TripTheme) => (theme === 'film' ? '#191512' : '#0F172A');

/** The picture in grey, `width` px wide (`height` given, or kept to its shape) */
function greys(img: HTMLImageElement, width: number, height = Math.max(8, Math.round((width * img.height) / img.width))) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) return null;
  c.drawImage(img, 0, 0, width, height);
  const { data } = c.getImageData(0, 0, width, height);
  const grey = new Float32Array(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return { grey, width, height };
}

/** How much the picture changes from pixel to pixel: the variance of its Laplacian */
function edges({ grey, width, height }: { grey: Float32Array; width: number; height: number }) {
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap = grey[i - 1] + grey[i + 1] + grey[i - width] + grey[i + width] - 4 * grey[i];
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  return n ? sumSq / n - (sum / n) ** 2 : 0;
}

/**
 * Sharpness, brightness and a 64-bit look of a picture, from its small copy. Reads pixels, so the picture must come from
 * our own address (/api/trips/[id]/cover); returns null when the browser will not let it.
 *
 * Sharpness is the detail kept at 256 px against the detail at 64 px: blur takes the fine detail first, while a calm
 * scene (sea, sky) has little at both sizes. Tried on 16 photos (2026-12-08): sharp ones 0.22–0.83, the beach 0.67; the
 * same photos blurred 5 px 0.05–0.09, 9 px 0.02–0.03. Edges at one size alone took a sharp beach for blurred.
 */
export function measurePhoto(img: HTMLImageElement): PhotoLook | null {
  try {
    const fine = greys(img, 256);
    const square = greys(img, 64, 64);
    if (!fine || !square) return null;
    const coarse = edges(greys(img, 64) ?? square);
    const { grey } = square;
    // The look: 8×8 blocks of the 64 px square against their own mean
    const blocks: number[] = [];
    for (let by = 0; by < 8; by++) {
      for (let bx = 0; bx < 8; bx++) {
        let b = 0;
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) b += grey[(by * 8 + y) * 64 + bx * 8 + x];
        blocks.push(b / 64);
      }
    }
    const blockMean = blocks.reduce((s, b) => s + b, 0) / blocks.length;
    return {
      sharp: coarse > 1 ? edges(fine) / coarse : 1,
      light: grey.reduce((s, v) => s + v, 0) / grey.length,
      hash: blocks.map((b) => (b > blockMean ? '1' : '0')).join(''),
    };
  } catch {
    return null;
  }
}

/** Fills the rectangle with the picture, cropped to fit, zoomed by `zoom` and moved by pan (px) */
function coverFit(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, zoom = 1, panX = 0, panY = 0) {
  const scale = Math.max(w / img.width, h / img.height) * zoom;
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2 + panX, y + (h - dh) / 2 + panY, dw, dh);
}

/**
 * The blurred copy behind a photo, made once per picture: drawn tiny and stretched, which looks the same in every browser
 * (Safari's canvas has no `filter`) and costs far less than blurring every frame
 */
const backdrops = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
function backdrop(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, shade: string) {
  if (img) {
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
    ctx.restore();
  }
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
}

const tone = (ctx: CanvasRenderingContext2D, theme: TripTheme) => {
  if (theme === 'film') ctx.filter = 'sepia(0.14) contrast(1.06) saturate(1.08)';
  else if (theme === 'magazine') ctx.filter = 'contrast(1.05) saturate(0.95)';
};

/** Up to this width-to-height a photo fills the screen: a phone's 3:4 portrait keeps the middle three quarters of its width */
const FILLS_UP_TO = 0.8;

/**
 * One photo filling the frame. A tall photo fills the screen with slow motion that changes from photo to photo (zoom
 * in, pan, zoom out, pan back); a wide one sits on its own blurred copy, in a Polaroid frame with the film look.
 */
function photo(ctx: CanvasRenderingContext2D, img: HTMLImageElement, theme: TripTheme, n: number, p: number, font: string, footer: string) {
  const e = ease(p);
  const wide = img.width / img.height > FILLS_UP_TO;
  ctx.save();
  tone(ctx, theme);
  if (!wide) {
    const mode = n % 4;
    if (mode === 0) coverFit(ctx, img, 0, 0, W, H, 1 + 0.08 * e);
    else if (mode === 1) coverFit(ctx, img, 0, 0, W, H, 1.09, -18 + 36 * e);
    else if (mode === 2) coverFit(ctx, img, 0, 0, W, H, 1.08 - 0.07 * e);
    else coverFit(ctx, img, 0, 0, W, H, 1.09, 18 - 36 * e);
    ctx.restore();
    return;
  }
  backdrop(ctx, img, theme === 'film' ? 'rgba(25,21,18,0.5)' : 'rgba(0,0,0,0.5)');
  const grow = n % 2 === 0 ? 0.96 + 0.04 * e : 1 - 0.03 * e;
  const padX = theme === 'film' ? 42 : theme === 'magazine' ? 30 : 0;
  const boxW = (W - padX * 2) * grow;
  const boxH = Math.min(H * 0.56, boxW * (img.height / img.width));
  const drawW = boxH * (img.width / img.height);
  const x = (W - drawW) / 2;
  const y = H * 0.44 - boxH / 2;
  if (theme === 'film') {
    ctx.translate(W / 2, H * 0.44);
    ctx.rotate(n % 2 === 0 ? -0.012 : 0.012);
    ctx.translate(-W / 2, -H * 0.44);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 32;
    ctx.fillStyle = '#FAF7F2';
    ctx.beginPath();
    ctx.roundRect(x - 18, y - 18, drawW + 36, boxH + 74, 14);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.drawImage(img, x, y, drawW, boxH);
    if (footer) {
      ctx.filter = 'none';
      ctx.font = `600 20px ${font}`;
      ctx.fillStyle = '#5C4E42';
      ctx.textAlign = 'center';
      ctx.fillText(lines(ctx, footer, drawW, 1)[0] ?? '', W / 2, y + boxH + 36);
    }
  } else {
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 28;
    ctx.drawImage(img, x, y, drawW, boxH);
    if (theme === 'magazine') {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, drawW, boxH);
    }
  }
  ctx.restore();
}

/** A picture in a rounded box, cropped to fit, coming in from `fromX` px aside and fading in over `t` 0–1 */
function tile(ctx: CanvasRenderingContext2D, img: HTMLImageElement | undefined, theme: TripTheme, box: [number, number, number, number], t: number, fromX: number, zoom: number) {
  const [x, y, w, h] = box;
  const e = ease(t);
  if (e <= 0) return;
  ctx.save();
  ctx.globalAlpha *= e;
  ctx.translate(fromX * (1 - e), 0);
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = theme === 'film' ? '#FAF7F2' : 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.clip();
  if (img) {
    tone(ctx, theme);
    const inset = theme === 'film' ? 10 : 0;
    coverFit(ctx, img, x + inset, y + inset, w - inset * 2, h - inset * 2, zoom);
  }
  ctx.restore();
}

function brandBar(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, font: string, right: string) {
  const g = ctx.createLinearGradient(0, 0, 0, 220);
  g.addColorStop(0, 'rgba(0,0,0,0.62)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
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
  ctx.textAlign = 'left';
  ctx.fillText('Chillwaa', x, 72);
  if (right) {
    ctx.font = `500 22px ${font}`;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.textAlign = 'right';
    ctx.fillText(right, W - 44, 72);
    ctx.textAlign = 'left';
  }
  ctx.textBaseline = 'alphabetic';
}

/** Darkens the bottom so white text reads on any photo */
function bottomShade(ctx: CanvasRenderingContext2D, from = 0.6) {
  const g = ctx.createLinearGradient(0, H * from, 0, H);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.5)');
  g.addColorStop(1, 'rgba(0,0,0,0.86)');
  ctx.fillStyle = g;
  ctx.fillRect(0, H * from, W, H * (1 - from));
}

/** Text that rises into place `delay` ms into its frame */
function rising(ctx: CanvasRenderingContext2D, local: number, delay: number, draw: () => void) {
  const t = ease((local - delay) / RISE_MS);
  if (t <= 0) return;
  ctx.save();
  ctx.globalAlpha *= t;
  ctx.translate(0, 22 * (1 - t));
  draw();
  ctx.restore();
}

/**
 * The words at the bottom of a photo frame, drawn upwards from the bottom: the time line, the caption, and when the
 * frame opens a city or a day its name in large letters
 */
function words(ctx: CanvasRenderingContext2D, scene: VideoScene, local: number, info: { opener?: Opener; line: string; caption: string }) {
  const { font, theme } = scene;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  let y = H - 68;
  const line = info.opener ? info.opener.sub : info.line;
  if (line) {
    rising(ctx, local, info.opener ? 160 : 0, () => {
      ctx.font = `500 23px ${font}`;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(lines(ctx, line, W - SIDE * 2, 1)[0] ?? '', SIDE, y);
    });
    y -= 42;
  }
  // Read top down: the name, its note, the caption, then the line above
  if (info.caption) {
    ctx.font = `600 30px ${font}`;
    const rows = lines(ctx, info.caption, W - SIDE * 2, info.opener ? 2 : 3);
    const top = y;
    rising(ctx, local, info.opener ? 260 : 80, () => {
      ctx.font = `600 30px ${font}`;
      ctx.fillStyle = ink(theme);
      [...rows].reverse().forEach((row, i) => ctx.fillText(row, SIDE, top - i * 41));
    });
    y -= rows.length * 41 + 10;
  }
  if (info.opener?.note) {
    const note = info.opener.note;
    const at = y;
    rising(ctx, local, 200, () => {
      ctx.font = `italic 500 25px ${font}`;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText(lines(ctx, note, W - SIDE * 2, 1)[0] ?? '', SIDE, at);
    });
    y -= 44;
  }
  if (info.opener) {
    const title = info.opener.title;
    ctx.font = `700 60px ${font}`;
    const rows = lines(ctx, title, W - SIDE * 2, 2);
    const top = y - 6;
    rising(ctx, local, 0, () => {
      ctx.font = `700 60px ${font}`;
      ctx.fillStyle = ink(theme);
      [...rows].reverse().forEach((row, i) => ctx.fillText(row, SIDE, top - i * 70));
    });
  }
  ctx.restore();
}

/** "ฮ่องกง · วันที่ 3 · 14:20" under a photo with no name of its own */
function whereWhen(scene: VideoScene, frame: Extract<Frame, { chapter: unknown }>, item: TripItemView | undefined): string {
  const city = item?.city || frame.chapter.title;
  const time = item && !scene.trip.hideTimes ? ` · ${timeOf(item.takenLocal)}` : '';
  return [city, `${frame.chapter.label}${time}`].filter(Boolean).join(' · ');
}

const arc = (ax: number, ay: number, bx: number, by: number) => [(ax + bx) / 2 - (by - ay) * 0.18, (ay + by) / 2 + (bx - ax) * 0.18] as const;
const quad = (ax: number, ay: number, cx: number, cy: number, bx: number, by: number, t: number): [number, number] => {
  const u = 1 - t;
  return [u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by];
};

/** The route as the player draws it, bright up to `upTo` (1.5 = halfway from the second stop to the third) */
function route(ctx: CanvasRenderingContext2D, stops: TripStop[], box: { x: number; y: number; size: number }, upTo: number, theme: TripTheme, font: string) {
  const at = (s: TripStop) => [box.x + (s.x / 100) * box.size, box.y + (s.y / 100) * box.size] as const;
  const legs = stops.length - 1;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.setLineDash([6, 12]);
  ctx.beginPath();
  ctx.moveTo(...at(stops[0]));
  for (let i = 0; i < legs; i++) {
    const [ax, ay] = at(stops[i]);
    const [bx, by] = at(stops[i + 1]);
    ctx.quadraticCurveTo(...arc(ax, ay, bx, by), bx, by);
  }
  ctx.stroke();
  ctx.restore();

  let beacon: [number, number] = [...at(stops[0])];
  ctx.save();
  ctx.strokeStyle = theme === 'film' ? '#FDE68A' : '#FFFFFF';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(...beacon);
  for (let i = 0; i < legs; i++) {
    const t = Math.max(0, Math.min(1, upTo - i));
    if (t <= 0) break;
    const [ax, ay] = at(stops[i]);
    const [bx, by] = at(stops[i + 1]);
    const [cx, cy] = arc(ax, ay, bx, by);
    for (let s = 1; s <= Math.ceil(24 * t); s++) {
      beacon = quad(ax, ay, cx, cy, bx, by, Math.min(t, s / 24));
      ctx.lineTo(...beacon);
    }
  }
  ctx.stroke();
  ctx.restore();

  stops.forEach((stop, i) => {
    const shown = Math.max(0, Math.min(1, (upTo - i + 0.35) / 0.35));
    if (shown <= 0) return;
    const [x, y] = at(stop);
    ctx.save();
    ctx.globalAlpha *= shown;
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
    const label = lines(ctx, stop.name, 220, 1)[0] ?? '';
    const half = ctx.measureText(label).width / 2;
    ctx.fillText(label, Math.min(W - 44 - half, Math.max(44 + half, x)), y + 50);
    ctx.restore();
  });

  ctx.save();
  ctx.fillStyle = theme === 'film' ? '#FDE68A' : '#60A5FA';
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(beacon[0], beacon[1], 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCover(ctx: CanvasRenderingContext2D, scene: VideoScene, p: number, local: number) {
  const { trip, theme, font, cover } = scene;
  if (cover) photo(ctx, cover, theme, 0, p, font, '');
  bottomShade(ctx, 0.42);
  brandBar(ctx, scene.logo, font, tripTag(trip));
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 12;
  rising(ctx, local, 250, () => {
    ctx.font = `500 22px ${font}`;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(trip.author.name, SIDE, H - 68);
    ctx.font = `500 26px ${font}`;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillText(`${thaiDateRange(trip.startsOn, trip.endsOn)}${scene.distanceKm > 0 ? ` · ${scene.distanceKm.toLocaleString()} กม.` : ''}`, SIDE, H - 108);
  });
  rising(ctx, local, 0, () => {
    ctx.font = `700 62px ${font}`;
    ctx.fillStyle = ink(theme);
    const rows = lines(ctx, trip.title, W - SIDE * 2, 3);
    [...rows].reverse().forEach((row, i) => ctx.fillText(row, SIDE, H - 170 - i * 76));
  });
  ctx.restore();
}

function drawMove(ctx: CanvasRenderingContext2D, scene: VideoScene, frame: Extract<Frame, { kind: 'move' }>, p: number, local: number) {
  const { theme, font } = scene;
  const first = frame.chapter.items[0];
  backdrop(ctx, (first && scene.pictures.get(first.id)) || scene.cover, theme === 'film' ? 'rgba(25,21,18,0.68)' : 'rgba(15,23,42,0.66)');
  brandBar(ctx, scene.logo, font, 'ไปต่อ');
  if (scene.stops.length >= 2 && frame.hop >= 1 && frame.hop < scene.stops.length) {
    // The leg just travelled draws itself; the ones before are already there
    route(ctx, scene.stops, { x: 70, y: 250, size: W - 140 }, frame.hop - 1 + ease(Math.min(1, p / 0.7)), theme, font);
  } else {
    // No route to draw (cities without a place): two points and the way between
    const t = ease(Math.min(1, p / 0.7));
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(150, 600);
    let end: [number, number] = [150, 600];
    for (let s = 1; s <= Math.ceil(32 * t); s++) {
      end = quad(150, 600, W / 2, 400, W - 150, 600, Math.min(t, s / 32));
      ctx.lineTo(...end);
    }
    ctx.stroke();
    ctx.fillStyle = '#fff';
    for (const [x, y] of [[150, 600], end]) {
      ctx.beginPath();
      ctx.arc(x, y, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  const to = frame.to;
  const days = partDays(to);
  words(ctx, scene, local, {
    opener: {
      title: to.city || frame.chapter.title,
      sub: [frame.from.city ? `จาก${frame.from.city}` : '', days > 1 ? `${days} วัน` : '', thaiShortDate(to.from)].filter(Boolean).join(' · '),
      ...(to.note ? { note: to.note } : {}),
    },
    line: '',
    caption: '',
  });
}

function drawItem(ctx: CanvasRenderingContext2D, scene: VideoScene, frame: Extract<Frame, { kind: 'item' }>, index: number, p: number, local: number) {
  const img = scene.pictures.get(frame.item.id);
  const line = whereWhen(scene, frame, frame.item);
  // The Polaroid's strip stays blank: the same line is under the photo
  if (img) photo(ctx, img, scene.theme, index, p, scene.font, '');
  bottomShade(ctx, frame.opener || frame.item.caption ? 0.5 : 0.66);
  brandBar(ctx, scene.logo, scene.font, frame.chapter.label);
  words(ctx, scene, local, { opener: frame.opener, line, caption: frame.item.caption.trim() });
}

function drawGroup(ctx: CanvasRenderingContext2D, scene: VideoScene, frame: Extract<Frame, { kind: 'stack' | 'trio' | 'burst' }>, p: number, local: number) {
  const { theme, font } = scene;
  const pics = frame.items.map((item) => scene.pictures.get(item.id));
  if (frame.kind === 'burst') {
    // A flip book: one shot after another, full screen, no fade
    const k = Math.min(pics.length - 1, Math.floor(p * pics.length * 1.15));
    const img = pics[k];
    ctx.save();
    tone(ctx, theme);
    if (img) coverFit(ctx, img, 0, 0, W, H, 1.04 + 0.02 * p);
    ctx.restore();
  } else {
    backdrop(ctx, pics[0] ?? null, theme === 'film' ? 'rgba(25,21,18,0.62)' : 'rgba(0,0,0,0.58)');
    const zoom = 1.02 + 0.05 * ease(p);
    const at = (delay: number) => Math.min(1, Math.max(0, (local - delay) / 420));
    if (frame.kind === 'stack') {
      tile(ctx, pics[0], theme, [40, 190, W - 80, 430], at(0), -60, zoom);
      tile(ctx, pics[1], theme, [40, 636, W - 80, 430], at(160), 60, zoom);
    } else {
      tile(ctx, pics[0], theme, [40, 190, W - 80, 500], at(0), 0, zoom);
      tile(ctx, pics[1], theme, [40, 706, (W - 96) / 2, 360], at(170), -50, zoom);
      tile(ctx, pics[2], theme, [W / 2 + 8, 706, (W - 96) / 2, 360], at(300), 50, zoom);
    }
  }
  bottomShade(ctx, frame.kind === 'burst' ? 0.66 : 0.8);
  brandBar(ctx, scene.logo, font, frame.chapter.label);
  words(ctx, scene, local, { opener: frame.opener, line: whereWhen(scene, frame, frame.items[0]), caption: '' });
}

function drawEnd(ctx: CanvasRenderingContext2D, scene: VideoScene, local: number) {
  const { trip, theme, font } = scene;
  backdrop(ctx, scene.cover, theme === 'film' ? 'rgba(25,21,18,0.7)' : 'rgba(15,23,42,0.7)');
  brandBar(ctx, scene.logo, font, 'ความทรงจำ');

  // The trip at a glance: up to eight of its photos, one after another
  const shown = scene.picks.filter((item) => scene.pictures.has(item.id)).slice(0, 8);
  const cols = 4;
  const gap = 8;
  const size = (W - SIDE * 2 - gap * (cols - 1)) / cols;
  const rows = Math.ceil(shown.length / cols);
  const top = rows === 1 ? 260 : 190;
  shown.forEach((item, i) => {
    const t = ease((local - i * 70) / 320);
    if (t <= 0) return;
    const x = SIDE + (i % cols) * (size + gap);
    const y = top + Math.floor(i / cols) * (size + gap);
    ctx.save();
    ctx.globalAlpha *= t;
    ctx.beginPath();
    ctx.roundRect(x, y + 12 * (1 - t), size, size, 12);
    ctx.clip();
    coverFit(ctx, scene.pictures.get(item.id)!, x, y + 12 * (1 - t), size, size);
    ctx.restore();
  });

  ctx.save();
  ctx.textAlign = 'center';
  rising(ctx, local, 350, () => {
    ctx.font = `600 24px ${font}`;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('จบเรื่องนี้แล้ว', W / 2, 640);
    ctx.font = `700 52px ${font}`;
    ctx.fillStyle = ink(theme);
    lines(ctx, trip.title, W - SIDE * 2, 2).forEach((row, i) => ctx.fillText(row, W / 2, 712 + i * 64));
  });
  rising(ctx, local, 550, () => {
    ctx.font = `700 30px ${font}`;
    ctx.fillStyle = '#fff';
    ctx.fillText(scene.stats.join('  ·  '), W / 2, 880);
    if (scene.cities.length > 1) {
      ctx.font = `500 26px ${font}`;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      lines(ctx, scene.cities.join(' → '), W - 110, 2).forEach((row, i) => ctx.fillText(row, W / 2, 936 + i * 38));
    }
  });
  rising(ctx, local, 800, () => {
    ctx.font = `600 24px ${font}`;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('ดูเรื่องเต็มได้ที่ chillwaa.com', W / 2, H - 96);
  });
  ctx.restore();
}

function drawFrame(ctx: CanvasRenderingContext2D, scene: VideoScene, index: number, local: number) {
  const frame = scene.frames[index];
  const p = Math.min(1, local / Math.max(1, scene.durations[index]));
  ctx.fillStyle = ground(scene.theme);
  ctx.fillRect(0, 0, W, H);
  switch (frame.kind) {
    case 'cover':
      return drawCover(ctx, scene, p, local);
    case 'move':
      return drawMove(ctx, scene, frame, p, local);
    case 'item':
      return drawItem(ctx, scene, frame, index, p, local);
    case 'stack':
    case 'trio':
    case 'burst':
      return drawGroup(ctx, scene, frame, p, local);
    case 'end':
      return drawEnd(ctx, scene, local);
  }
}

/** The video as it looks `ms` in: the frame then, faded in over the one before for its first moments */
export function drawVideoAt(ctx: CanvasRenderingContext2D, scene: VideoScene, ms: number) {
  const { index, local } = frameAt(scene.starts, scene.durations, ms);
  const fading = index > 0 && local < FADE_MS && scene.frames[index].kind !== 'burst';
  if (fading) drawFrame(ctx, scene, index - 1, scene.durations[index - 1]);
  ctx.save();
  if (fading) ctx.globalAlpha = local / FADE_MS;
  drawFrame(ctx, scene, index, local);
  ctx.restore();
}
