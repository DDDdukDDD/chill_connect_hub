'use client';
/* eslint-disable @next/next/no-img-element -- member photos load their phone-made small copy through optimizedImage, not the paid image optimizer */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeftRight, Check, CheckSquare, ChevronLeft, ChevronRight, GripVertical, Eye, Sparkles, EyeOff, ImagePlus, Loader2, MapPin, MessageCircle, MessageSquareText, Music, Pencil, Play, Plus, RotateCcw, Star, Trash2, X } from 'lucide-react';
import { MomentsChrome } from '@/components/moments/MomentsChrome';
import { MusicPicker } from '@/components/moments/MusicPicker';
import { openLineShare } from '@/components/moments/lineInvite';
import { DEFAULT_MUSIC_VOLUME, findTrack, type MusicTrack } from '@/lib/media/musicLibrary';
import { TripPlayer } from '@/components/trips/TripPlayer';
import { HideTimes, HoldUntilBack, inputClass, VISIBILITY_OPTIONS, VisibilitySwitch } from '@/components/trips/TripCreate';
import { compressImage } from '@/lib/media/compressor';
import { photoUploadForm } from '@/lib/media/uploadPhoto';
import { readPhotoFacts } from '@/lib/media/exif';
import { clipFrame, plainCover, readClipDuration, readClipRecordedAt, readClipRecordedLocal, withClipType } from '@/lib/media/clip';
import { canShrinkClips, compressClip, MEMORY_CLIP_SIZE } from '@/lib/media/clipCompress';
import { uploadClip } from '@/components/moments/publishMoment';
import { TripMomentPicker } from '@/components/trips/TripMomentPicker';
import { DateRangeField } from '@/components/DateRangeField';
import { MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS } from '@/lib/moments/types';
import { optimizedImage } from '@/lib/optimizedImage';
import {
  cleanTheme,
  daysBetween,
  findBurstDuplicates,
  legOfTime,
  itemPicture,
  localNow,
  MAX_ITEM_CAPTION,
  MAX_LEG_NOTE,
  MAX_TRIP_INTRO,
  MAX_TRIP_ITEMS,
  MAX_TRIP_TITLE,
  pickHighlights,
  STORY_PICK,
  thaiDateRange,
  thaiShortDate,
  timeOf,
  suggestedLegs,
  TRIP_PACES,
  TRIP_THEMES,
  tripParts,
  type TripItemView,
  type TripLeg,
  type TripPace,
  type TripTheme,
  type TripView,
} from '@/lib/trips/story';

/**
 * /trips/[id]/edit (docs/TRIPS_PLAN.md): pick photos from the phone (time and place read from each file before it is
 * made small), name the days that had no location, pick the cover, hide or remove photos, publish.
 * Photos come first (owner 2026-11-27): the details entered on the create screen fold into one line, each photo shows
 * as soon as it is picked, and sub-trips are set from the photos' cities and save themselves.
 */

const UPLOAD_WORKERS = 3;
/** Small batches, so photos appear while the rest upload and little is lost if the page closes */
const SEND_EVERY = 4;
const PLACE_ROUNDS = 25;

type UploadState = { total: number; done: number; failed: number } | null;
type Pending = { key: string; file: File; preview: string; video: boolean; state: 'wait' | 'done' | 'failed'; day?: string };

const fileKey = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;
const unhidden = (trip: TripView) => ({ ...trip, items: trip.items.map((i) => ({ ...i, hidden: false })) });

/** The photos' cities as sub-trips, kept inside the trip's days so the server accepts them */
function legsFromPhotos(trip: TripView) {
  return suggestedLegs(unhidden(trip))
    .map((leg) => ({ ...leg, from: leg.from < trip.startsOn ? trip.startsOn : leg.from, to: leg.to > trip.endsOn ? trip.endsOn : leg.to }))
    .filter((leg) => leg.from <= leg.to);
}

/** Every day of the trip, first to last */
function tripDays(from: string, to: string): string[] {
  const days: string[] = [];
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= end && days.length < 400; t += 86_400_000) days.push(new Date(t).toISOString().slice(0, 10));
  return days;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const minuteOfDay = (takenLocal: string) => Number(takenLocal.slice(11, 13)) * 60 + Number(takenLocal.slice(14, 16));

/** "วันที่ 3" inside the trip, the date outside it */
const dayName = (trip: Pick<TripView, 'startsOn' | 'endsOn'>, day: string) =>
  day >= trip.startsOn && day <= trip.endsOn ? `วันที่ ${daysBetween(trip.startsOn, day) + 1}` : thaiShortDate(day);

/**
 * Times for files added to one chosen day (owner 2026-12-08: a trip put together after it, day by day, goes on the day
 * picked even when the file says another). A file keeps the time of day it was taken; one with no time of its own (sent
 * through a chat app, saved from the web, a screenshot) goes after the day's last photo, in the order picked.
 */
function dayPlacer(day: string, dayItems: TripItemView[], count: number) {
  const last = dayItems.reduce((latest, item) => Math.max(latest, minuteOfDay(item.takenLocal)), -1);
  const start = Math.max(0, Math.min(last >= 0 ? last + 1 : 9 * 60, 1439 - Math.max(0, count - 1)));
  return (index: number, taken?: string) => {
    if (taken) return `${day}T${timeOf(taken)}`;
    const minute = Math.min(1439, start + index);
    return `${day}T${pad2(Math.floor(minute / 60))}:${pad2(minute % 60)}`;
  };
}

async function upload(file: File): Promise<{ url: string; ratio?: number }> {
  const small = await compressImage(file, { maxWidth: 1600, maxHeight: 1600, quality: 0.82 });
  let ratio: number | undefined;
  try {
    const bitmap = await createImageBitmap(small);
    ratio = bitmap.height ? bitmap.width / bitmap.height : undefined;
    bitmap.close();
  } catch {
    ratio = undefined;
  }
  let lastError = 'อัปโหลดรูปไม่สำเร็จ';
  for (let attempt = 0; attempt < 3; attempt++) {
    const form = await photoUploadForm(small, 'trips');
    const json = await fetch('/api/upload', { method: 'POST', body: form }).then((r) => r.json()).catch(() => null);
    if (json?.success && json.url) return { url: json.url as string, ratio };
    lastError = json?.message || lastError;
    if (json?.message && !/บ่อยเกินไป/.test(json.message) && json.message !== 'อัปโหลดรูปไม่สำเร็จ') break;
    await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
  }
  throw new Error(lastError);
}

/**
 * A clip from the phone for the trip (owner 2026-11-28: a clip every km of a run had no way in). Its time comes from the
 * file's own header, so it sorts among the day's photos; it is shrunk here to the first 30 s when this browser can, and
 * gets a still from its first moments as the picture grids show.
 */
async function uploadTripClip(picked: File): Promise<{ item: Record<string, unknown>; timeKnown: boolean }> {
  const file = withClipType(picked);
  if (!file) throw new Error('รองรับคลิป MP4, MOV และ WEBM');
  const seconds = await readClipDuration(file).catch(() => null);
  const end = Math.min(seconds ?? MAX_VIDEO_SECONDS, MAX_VIDEO_SECONDS);
  const recordedLocal = await readClipRecordedLocal(file);
  const recorded = recordedLocal ? null : await readClipRecordedAt(file);
  const takenLocal = recordedLocal ?? localNow(new Date(recorded ?? (file.lastModified || Date.now())));
  const small = canShrinkClips() ? await compressClip(file, 0, end, undefined, {}, MEMORY_CLIP_SIZE).catch(() => null) : null;
  const send = small?.file ?? file;
  if (send.size > MAX_VIDEO_BYTES) throw new Error(`คลิปใหญ่เกิน ${MAX_VIDEO_BYTES / 1024 / 1024}MB`);
  // The still comes from the H.264 copy when there is one: this device made it, so it can always draw it
  const frame = (small ? await clipFrame(small.file, Math.min(0.5, end / 2)) : null) ?? (await clipFrame(file, Math.min(0.5, end / 2)));
  // Neither shrunk nor drawable: this browser cannot read the clip (often an iPhone HEVC .mov on a computer), and the
  // original would play as a black box for most people (owner 2026-11-29, five clips added from a computer)
  if (!small && !frame) throw new Error('เครื่องนี้เปิดคลิปนี้ไม่ได้ ลองเพิ่มจากมือถือที่ถ่ายคลิปนี้');
  const still = frame ?? plainCover();
  const poster = await upload(new File([await (await fetch(still)).blob()], 'clip-cover.jpg', { type: 'image/jpeg' }));
  const url = await uploadClip(send);
  if (!url) throw new Error('ตอนนี้ยังอัปโหลดคลิปไม่ได้');
  return { item: { kind: 'video', mediaUrl: url, posterUrl: poster.url, ratio: poster.ratio, takenLocal }, timeKnown: Boolean(recordedLocal || recorded) };
}

export function TripEditor({ initialTrip, autoPreview = false }: { initialTrip: TripView; autoPreview?: boolean }) {
  const router = useRouter();
  const [trip, setTrip] = useState(initialTrip);
  const [uploading, setUploading] = useState<UploadState>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState('');
  const [openItem, setOpenItem] = useState<TripItemView | null>(null);
  const [previewing, setPreviewing] = useState(autoPreview);
  const [editingDetails, setEditingDetails] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [telling, setTelling] = useState(false);
  const [pickingSong, setPickingSong] = useState(false);
  const hearRef = useRef<HTMLAudioElement | null>(null);
  /** Plays a song while choosing (MusicPicker); null stops it */
  const hear = useCallback(async (track: MusicTrack | null) => {
    hearRef.current?.pause();
    if (!track) return;
    const audio = hearRef.current ?? new Audio();
    hearRef.current = audio;
    audio.src = track.src;
    audio.volume = DEFAULT_MUSIC_VOLUME;
    await audio.play().catch(() => undefined);
  }, []);
  // Remounts the sub-trip rows when they change from outside them (set from photos, trip dates moved)
  const [legsKey, setLegsKey] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  /** The day the next picked files go on: a day's own add button sets it, the main one clears it */
  const pickDay = useRef<string | undefined>(undefined);
  const pickFiles = (day?: string) => {
    pickDay.current = day;
    fileRef.current?.click();
  };
  const sent = useRef(new Set<string>());

  // Closing or reloading the page mid-upload loses the photos not sent yet: the browser asks first
  useEffect(() => {
    if (!uploading) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [uploading]);

  const refresh = useCallback(async (): Promise<TripView | null> => {
    const json = await fetch(`/api/trips/${trip.id}`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
    if (!json?.trip) return null;
    setTrip(json.trip as TripView);
    return json.trip as TripView;
  }, [trip.id]);

  const patch = useCallback(
    async (body: Record<string, unknown>, toast: (m: string) => void, done?: string): Promise<TripView | null> => {
      const json = await fetch(`/api/trips/${trip.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then((r) => r.json())
        .catch(() => null);
      if (!json?.success) {
        toast(json?.message || 'บันทึกไม่สำเร็จ ลองอีกครั้งนะ');
        return null;
      }
      if (json.trip) setTrip(json.trip as TripView);
      if (done) toast(done);
      return (json.trip as TripView) ?? null;
    },
    [trip.id],
  );

  /** Names the photos' cities, then sets the sub-trips from them when the author has none yet */
  const nameCities = useCallback(
    async (toast: (m: string) => void) => {
      setNaming(true);
      for (let round = 0; round < PLACE_ROUNDS; round++) {
        const json = await fetch(`/api/trips/${trip.id}/places`, { method: 'POST' }).then((r) => r.json()).catch(() => null);
        if (!json?.success || !json.waiting) break;
      }
      const fresh = await refresh();
      if (fresh && fresh.legs.length === 0) {
        const legs = legsFromPhotos(fresh);
        if (legs.length > 1 && (await patch({ legs }, () => undefined))) {
          setLegsKey((k) => k + 1);
          toast(`แบ่งเป็น ${legs.length} ทริปย่อยตามเมืองในรูปแล้ว แก้ได้ด้านล่าง`);
        }
      }
      setNaming(false);
    },
    [trip.id, refresh, patch],
  );

  /** Files from the phone; with `day`, they go on that day whatever the file says (dayPlacer) */
  const addPhotos = async (picked: File[], toast: (m: string) => void, day?: string) => {
    const room = MAX_TRIP_ITEMS - trip.items.length;
    const files = picked.filter((f) => (f.type.startsWith('image/') || withClipType(f)) && !sent.current.has(fileKey(f)));
    if (fileRef.current) fileRef.current.value = '';
    if (!files.length) return;
    if (files.length > room) toast(`ทริปหนึ่งมีได้ ${MAX_TRIP_ITEMS} รูป รอบนี้เพิ่มได้อีก ${room} รูป`);
    const queue = files.slice(0, Math.max(0, room));
    if (!queue.length) return;

    // Every picked photo shows at once, faded until it is in the trip
    setPending((list) => [
      ...list.filter((p) => p.state !== 'failed' || !queue.some((f) => fileKey(f) === p.key)),
      ...queue.map((file) => ({ key: fileKey(file), file, preview: URL.createObjectURL(file), video: !file.type.startsWith('image/'), state: 'wait' as const, day })),
    ]);
    const place = day ? dayPlacer(day, trip.items.filter((i) => i.takenLocal.startsWith(day)), queue.length) : null;
    const order = new Map(queue.map((file, i) => [file, i]));
    const mark = (keys: string[], state: Pending['state']) => setPending((list) => list.map((p) => (keys.includes(p.key) ? { ...p, state } : p)));
    const drop = (keys: string[]) =>
      setPending((list) => {
        list.filter((p) => keys.includes(p.key)).forEach((p) => URL.revokeObjectURL(p.preview));
        return list.filter((p) => !keys.includes(p.key));
      });

    const state = { total: queue.length, done: 0, failed: 0 };
    setUploading({ ...state });
    let buffer: { key: string; item: Record<string, unknown> }[] = [];
    let reason = '';
    const flush = async () => {
      if (!buffer.length) return;
      const batch = buffer;
      buffer = [];
      const keys = batch.map((b) => b.key);
      const json = await fetch(`/api/trips/${trip.id}/items`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: batch.map((b) => b.item) }) })
        .then((r) => r.json())
        .catch(() => null);
      if (!json?.success) {
        state.failed += batch.length;
        reason = json?.message || reason;
        keys.forEach((k) => sent.current.delete(k));
        mark(keys, 'failed');
        return;
      }
      await refresh();
      drop(keys);
    };

    // Photos upload three at a time; clips one after another, since shrinking one already keeps the phone busy
    const photos = queue.filter((f) => f.type.startsWith('image/'));
    const clips = queue.filter((f) => !f.type.startsWith('image/'));
    let next = 0;
    const worker = async () => {
      while (next < photos.length) {
        const file = photos[next++];
        const key = fileKey(file);
        try {
          const facts = await readPhotoFacts(file);
          const { url, ratio } = await upload(file);
          sent.current.add(key);
          mark([key], 'done');
          const takenLocal = place ? place(order.get(file) ?? 0, facts.fromFileDate ? undefined : facts.takenLocal) : facts.takenLocal;
          buffer.push({ key, item: { mediaUrl: url, ratio, takenLocal, lat: facts.lat, lng: facts.lng } });
          if (buffer.length >= SEND_EVERY) await flush();
        } catch (error) {
          state.failed += 1;
          reason = error instanceof Error ? error.message : reason;
          mark([key], 'failed');
        }
        state.done += 1;
        setUploading({ ...state });
      }
    };
    const clipWorker = async () => {
      for (const file of clips) {
        const key = fileKey(file);
        try {
          const { item, timeKnown } = await uploadTripClip(file);
          if (place) item.takenLocal = place(order.get(file) ?? 0, timeKnown ? (item.takenLocal as string) : undefined);
          sent.current.add(key);
          mark([key], 'done');
          buffer.push({ key, item });
          await flush();
        } catch (error) {
          state.failed += 1;
          reason = error instanceof Error ? error.message : reason;
          mark([key], 'failed');
        }
        state.done += 1;
        setUploading({ ...state });
      }
    };
    await Promise.all([...Array.from({ length: UPLOAD_WORKERS }, worker), clipWorker()]);
    await flush();
    setUploading(null);
    const what = clips.length && photos.length ? `${photos.length} รูป ${clips.length} คลิป` : clips.length ? `${clips.length} คลิป` : `${photos.length} รูป`;
    if (state.failed) toast(`เพิ่มไม่สำเร็จ ${state.failed} ไฟล์${reason ? ` (${reason})` : ''}`);
    else toast(day ? `เพิ่ม ${what}ใน${dayName(trip, day)}แล้ว` : `เพิ่ม ${what}แล้ว`);
    void nameCities(toast);
  };

  const itemAction = async (item: TripItemView, body: Record<string, unknown> | 'delete', toast: (m: string) => void) => {
    setBusy(item.id);
    const res = await fetch(`/api/trips/${trip.id}/items/${item.id}`, {
      method: body === 'delete' ? 'DELETE' : 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      ...(body === 'delete' ? {} : { body: JSON.stringify(body) }),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setBusy('');
    if (!json?.success) {
      toast(json?.message || 'ทำไม่สำเร็จ ลองอีกครั้งนะ');
      return;
    }
    await refresh();
    setOpenItem(null);
  };

  // Delete from the tile's corner (owner 2026-11-28): the first tap asks, the second deletes
  const [armedDelete, setArmedDelete] = useState('');
  useEffect(() => {
    if (!armedDelete) return;
    const t = window.setTimeout(() => setArmedDelete(''), 3000);
    return () => window.clearTimeout(t);
  }, [armedDelete]);

  // Photos sort by the time they were taken, so moving one swaps its time with its neighbour's (owner 2026-11-28: the
  // phone's order is a good start but must be changeable); two photos of the same minute: the moved one goes a minute past
  const [mode, setMode] = useState<'view' | 'arrange' | 'select'>('view');
  const arranging = mode === 'arrange';
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggleSelected = (id: string) =>
    setSelected((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** The same change for many photos (select mode, highlights, show all): four at a time, then one refresh */
  const bulk = async (ids: string[], body: Record<string, unknown> | 'delete' | ((id: string) => Record<string, unknown>), toast: (m: string) => void, done: string) => {
    if (!ids.length || busy) return;
    setBusy('bulk');
    let failed = 0;
    let next = 0;
    const worker = async () => {
      while (next < ids.length) {
        const id = ids[next++];
        const change = typeof body === 'function' ? body(id) : body;
        const ok = await fetch(`/api/trips/${trip.id}/items/${id}`, {
          method: change === 'delete' ? 'DELETE' : 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          ...(change === 'delete' ? {} : { body: JSON.stringify(change) }),
        })
          .then((r) => r.json())
          .then((j) => Boolean(j?.success))
          .catch(() => false);
        if (!ok) failed += 1;
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    await refresh();
    setBusy('');
    setSelected(new Set());
    if (mode === 'select') setMode('view');
    toast(failed ? `ทำไม่สำเร็จ ${failed} รูป ลองอีกครั้งนะ` : done);
  };

  /**
   * The photos the last automatic pick hid (รูปเด่น, ถ่ายรัวซ้ำ), so "ยกเลิก" brings back exactly those (owner
   * 2026-12-08: after a try, only "แสดงทุกรูป" was left, which also showed photos hidden by hand).
   */
  const [autoHidden, setAutoHidden] = useState<{ ids: string[]; what: string } | null>(null);
  const autoHide = async (ids: string[], toast: (m: string) => void, done: string, what: string) => {
    if (!ids.length || busy) return;
    await bulk(ids, { hidden: true }, toast, done);
    setAutoHidden({ ids, what });
  };
  const undoAutoHide = async (toast: (m: string) => void) => {
    if (!autoHidden || busy) return;
    const ids = autoHidden.ids.filter((id) => trip.items.some((i) => i.id === id && i.hidden));
    setAutoHidden(null);
    await bulk(ids, { hidden: false }, toast, `แสดง ${ids.length} รูปกลับมาแล้ว เหมือนก่อนกด`);
  };

  /** Photos to another day, each keeping its time of day (owner 2026-12-08: photos with no date of their own landed off the trip) */
  const moveToDay = (ids: string[], day: string, toast: (m: string) => void) => {
    const timeOfItem = new Map(trip.items.map((i) => [i.id, timeOf(i.takenLocal)]));
    return bulk(ids, (id) => ({ takenLocal: `${day}T${timeOfItem.get(id) ?? '12:00'}` }), toast, `ย้าย ${ids.length} รูปไป${dayName(trip, day)}แล้ว`);
  };

  /**
   * A day's photos in a new order (owner 2026-11-29: drag and drop, not ‹ ›). The story plays by the time each photo
   * was taken, so the day keeps its own times and hands them out in the new order; only photos whose time changes are
   * saved. Two photos at the same minute get a minute apart, so the order holds.
   */
  const reorderDay = async (dayItems: TripItemView[], from: number, to: number, toast: (m: string) => void) => {
    if (from === to || busy || !dayItems[from] || to < 0 || to >= dayItems.length) return;
    const order = [...dayItems];
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);
    const times: string[] = [];
    for (const item of dayItems) {
      const t = item.takenLocal.slice(0, 16);
      const prev = times[times.length - 1];
      if (prev && t <= prev) {
        const [y, mo, d, h, mi] = prev.split(/[-T:]/).map(Number);
        times.push(localNow(new Date(y, mo - 1, d, h, mi + 1)).slice(0, 16));
      } else times.push(t);
    }
    const changes = order.map((item, k) => ({ item, takenLocal: times[k] })).filter((c) => c.item.takenLocal.slice(0, 16) !== c.takenLocal);
    setBusy(moved.id);
    const ok = (
      await Promise.all(
        changes.map((c) =>
          fetch(`/api/trips/${trip.id}/items/${c.item.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ takenLocal: c.takenLocal }) })
            .then((r) => r.json())
            .then((j) => Boolean(j?.success))
            .catch(() => false)
        )
      )
    ).every(Boolean);
    await refresh();
    setBusy('');
    if (!ok) toast('ย้ายรูปไม่สำเร็จ ลองอีกครั้งนะ');
  };

  // Drag to reorder: a finger holds a photo a moment to pick it up (a quick swipe still scrolls the page), a mouse picks
  // it up at once; the others slide aside while it moves, and letting go saves the new order
  const [drag, setDrag] = useState<{ day: string; from: number; to: number; id: string } | null>(null);
  // A move that did not save, said in the arrange line (the listeners run outside the page's toast)
  const [moveNote, setMoveNote] = useState('');
  const dragRef = useRef<{ day: string; from: number; to: number; id: string; x: number; y: number; live: boolean; timer?: number } | null>(null);
  const daysRef = useRef<{ day: string; items: TripItemView[] }[]>([]);
  const startDrag = (e: React.PointerEvent, day: string, index: number, id: string) => {
    if (!arranging || busy || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const d = { day, from: index, to: index, id, x: e.clientX, y: e.clientY, live: false } as NonNullable<typeof dragRef.current>;
    dragRef.current = d;
    const lift = () => {
      d.live = true;
      setDrag({ day, from: index, to: index, id });
      navigator.vibrate?.(10);
    };
    if (e.pointerType === 'mouse') lift();
    else d.timer = window.setTimeout(lift, 220);
  };
  useEffect(() => {
    if (!arranging) return;
    const end = () => {
      const d = dragRef.current;
      dragRef.current = null;
      if (!d) return;
      window.clearTimeout(d.timer);
      if (!d.live) return;
      const items = daysRef.current.find((x) => x.day === d.day)?.items;
      if (!items || d.from === d.to) return setDrag(null);
      // The new order stays on screen while it saves (no snap back), set down, no longer lifted
      setDrag({ day: d.day, from: d.from, to: d.to, id: '' });
      void reorderDay(items, d.from, d.to, setMoveNote).finally(() => setDrag(null));
    };
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      if (!d.live) {
        // Moved before the hold finished: that was a scroll
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) {
          window.clearTimeout(d.timer);
          dragRef.current = null;
        }
        return;
      }
      const tile = (document.elementFromPoint(e.clientX, e.clientY) as Element | null)?.closest('[data-arrange-day]') as HTMLElement | null;
      if (!tile || tile.dataset.arrangeDay !== d.day) return;
      const to = Number(tile.dataset.arrangeIndex);
      if (Number.isInteger(to) && to !== d.to) {
        d.to = to;
        setDrag({ day: d.day, from: d.from, to, id: d.id });
      }
    };
    // While a photo is held the page must not scroll under the finger
    const holdStill = (e: TouchEvent) => dragRef.current?.live && e.preventDefault();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    document.addEventListener('touchmove', holdStill, { passive: false });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      document.removeEventListener('touchmove', holdStill);
    };
    // reorderDay reads the latest trip through refresh; the listeners only need to follow the mode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arranging]);
  /** The day as it shows while a photo is being dragged: already in the order letting go would save */
  const shown = (day: string, items: TripItemView[]) => {
    if (!drag || drag.day !== day) return items;
    const order = [...items];
    const [moved] = order.splice(drag.from, 1);
    order.splice(drag.to, 0, moved);
    return order;
  };

  // Every day of the trip, empty ones too so a trip can be put together day by day (owner 2026-12-08), and any day
  // outside it that has photos; hidden photos count. Names come from the story so the editor shows what viewers will see
  const { days, partCount, dayChoices } = useMemo(() => {
    const parts = tripParts(unhidden(trip));
    const partOf = new Map(parts.flatMap((p) => p.chapters.map((c) => [c.day, { part: p, chapter: c }] as const)));
    const byDay = new Map<string, TripItemView[]>(tripDays(trip.startsOn, trip.endsOn).map((day) => [day, []]));
    for (const item of [...trip.items].sort((a, b) => a.takenLocal.localeCompare(b.takenLocal))) {
      const day = item.takenLocal.slice(0, 10);
      byDay.set(day, [...(byDay.get(day) ?? []), item]);
    }
    const cityOn = (day: string) => legOfTime(trip.legs, `${day}T23:59`)?.city ?? '';
    const list = [];
    let lastPart = '';
    for (const [day, items] of [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const found = items.length ? partOf.get(day) : undefined;
      const startsPart = Boolean(found && found.part.id !== lastPart);
      if (found) lastPart = found.part.id;
      const outside = day < trip.startsOn || day > trip.endsOn;
      list.push({ day, items, label: found?.chapter.label ?? dayName(trip, day), city: cityOn(day), outside, part: found?.part, startsPart });
    }
    const choices = list.filter((d) => !d.outside).map((d) => ({ day: d.day, label: `${d.label} · ${thaiShortDate(d.day)}${d.city ? ` · ${d.city}` : ''}` }));
    return { days: list, partCount: parts.length, dayChoices: choices };
  }, [trip]);
  useEffect(() => {
    daysRef.current = days;
  }, [days]);
  const suggestions = useMemo(() => legsFromPhotos(trip), [trip]);

  const outside = trip.items.filter((i) => i.takenLocal.slice(0, 10) < trip.startsOn || i.takenLocal.slice(0, 10) > trip.endsOn).length;
  const today = localNow().slice(0, 10);
  const going = today >= trip.startsOn && today <= trip.endsOn;
  const draft = trip.status !== 'published';
  const visibleCount = trip.items.filter((i) => !i.hidden).length;
  const hiddenCount = trip.items.length - visibleCount;
  const failed = pending.filter((p) => p.state === 'failed');
  const visibilityLabel = VISIBILITY_OPTIONS.find((o) => o.value === trip.visibility)?.label ?? '';
  const song = findTrack(trip.musicId);
  const theme = cleanTheme(trip.theme);
  const captioned = trip.items.filter((i) => !i.hidden && i.caption).length;
  const burstDupes = useMemo(() => findBurstDuplicates(trip.items, trip.coverItemId), [trip.items, trip.coverItemId]);

  return (
    <MomentsChrome>
      {({ showToast }) => {
        const publish = async () => {
          setBusy('publish');
          const ok = await patch({ status: 'published' }, showToast);
          setBusy('');
          if (ok) router.push(`/trips/${trip.id}?published=1`);
        };
        return (
        <main className="mx-auto max-w-3xl px-4 pb-32 pt-6 sm:pt-10">
          <div className="flex items-start justify-between gap-3">
            <h1 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{trip.title}</h1>
            <Link
              href={`/trips/${trip.id}`}
              onClick={(e) => {
                if (uploading && !window.confirm('ยังเพิ่มรูปไม่เสร็จ ออกตอนนี้รูปที่เหลือจะไม่เข้าทริป')) e.preventDefault();
              }}
              className="mt-1.5 whitespace-nowrap text-sm font-medium text-[#2563EB] hover:text-[#1D4ED8] hover:underline"
            >
              ดูหน้าทริป
            </Link>
          </div>

          {/* The details were just entered on the create screen: one line here, open to change them */}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
            <span>{thaiDateRange(trip.startsOn, trip.endsOn)}</span>
            <span aria-hidden>·</span>
            <span>{trip.visibility === 'public' && trip.followersUntilBack ? 'ทุกคนเห็นหลังกลับ' : `${visibilityLabel}เห็น`}</span>
            <span aria-hidden>·</span>
            <span>{draft ? 'ร่าง' : 'เผยแพร่แล้ว'}</span>
            <button
              type="button"
              onClick={() => setEditingDetails((v) => !v)}
              aria-expanded={editingDetails}
              className="ml-1 inline-flex cursor-pointer items-center gap-1 font-medium text-[#2563EB] hover:text-[#1D4ED8] hover:underline"
            >
              <Pencil className="size-3.5" aria-hidden /> {editingDetails ? 'ปิด' : 'แก้รายละเอียด'}
            </button>
          </div>

          {editingDetails && (
            <section className="mt-4 space-y-4 rounded-3xl bg-slate-50 p-4">
              <input
                defaultValue={trip.title}
                maxLength={MAX_TRIP_TITLE}
                aria-label="ชื่อทริป"
                className={`${inputClass} text-lg font-semibold`}
                onBlur={(e) => e.target.value.trim() !== trip.title && patch({ title: e.target.value }, showToast, 'บันทึกชื่อแล้ว')}
              />
              <textarea
                defaultValue={trip.intro}
                maxLength={MAX_TRIP_INTRO}
                rows={2}
                placeholder="เล่าสั้นๆ ว่าทริปนี้เป็นยังไง (ไม่ใส่ก็ได้)"
                aria-label="เกริ่นทริป"
                className={`${inputClass} resize-none text-base sm:text-sm`}
                onBlur={(e) => e.target.value.trim() !== trip.intro && patch({ intro: e.target.value }, showToast, 'บันทึกแล้ว')}
              />
              <div>
                <span className="text-xs font-medium text-slate-600">วันไป – วันกลับ</span>
                <DateRangeField
                  label="วันไป – วันกลับ"
                  from={trip.startsOn}
                  to={trip.endsOn}
                  onChange={async (startsOn, endsOn) => {
                    if (await patch({ startsOn, endsOn }, showToast, 'บันทึกวันแล้ว')) setLegsKey((k) => k + 1);
                  }}
                  className="mt-1"
                />
              </div>
              <div>
                <VisibilitySwitch value={trip.visibility} onChange={(visibility) => patch({ visibility }, showToast)} />
                {trip.visibility === 'public' && <HoldUntilBack checked={trip.followersUntilBack} onChange={(followersUntilBack) => patch({ followersUntilBack }, showToast, followersUntilBack ? 'ระหว่างทริปเห็นเฉพาะผู้ติดตามแล้ว' : 'ทุกคนเห็นได้แล้ว')} />}
                <HideTimes checked={trip.hideTimes} onChange={(hideTimes) => patch({ hideTimes }, showToast, hideTimes ? 'ซ่อนเวลาแล้ว คนอื่นเห็นแค่วัน' : 'แสดงเวลาแล้ว')} />
              </div>
            </section>
          )}

          {going && (
            <p className="mt-5 rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-[#1D4ED8]">
              กำลังอยู่ในทริป: โพสต์โมเมนต์จากหน้าแรก แล้วเปิด &ldquo;เพิ่มเข้าทริป&rdquo; รูปจะมาอยู่ที่นี่พร้อมเวลาและเมือง
            </p>
          )}

          <TripMomentPicker tripId={trip.id} startsOn={trip.startsOn} endsOn={trip.endsOn} onAdded={refresh} onToast={showToast} />

          <section className="mt-6 flex flex-wrap items-center gap-3 border-y border-slate-200 py-5">
            <input ref={fileRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => addPhotos([...(e.target.files ?? [])], showToast, pickDay.current)} />
            <button
              type="button"
              disabled={Boolean(uploading)}
              onClick={() => pickFiles()}
              className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
            >
              {uploading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
              {uploading ? `กำลังเพิ่ม ${uploading.done}/${uploading.total}` : 'เพิ่มรูปและคลิป'}
            </button>
            {visibleCount > 0 && (
              <button
                type="button"
                onClick={() => setPreviewing(true)}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-slate-100 px-5 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-200"
              >
                <Play className="size-4" aria-hidden /> ดูเรื่อง
              </button>
            )}
            {visibleCount > 0 && (
              <button
                type="button"
                onClick={() => setTelling(true)}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-slate-100 px-5 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-200"
              >
                <MessageSquareText className="size-4" aria-hidden /> เล่าทีละรูป
              </button>
            )}
            <div className="ml-auto">
              {draft ? (
                <button
                  type="button"
                  disabled={visibleCount === 0 || busy === 'publish' || Boolean(uploading)}
                  onClick={publish}
                  className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-[#2563EB] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
                >
                  {busy === 'publish' && <Loader2 className="size-4 animate-spin" aria-hidden />}
                  {busy === 'publish' ? 'กำลังเผยแพร่…' : 'เผยแพร่'}
                </button>
              ) : (
                <button type="button" onClick={() => patch({ status: 'draft' }, showToast, 'เก็บเป็นร่างแล้ว')} className="whitespace-nowrap text-sm font-medium text-slate-600 hover:text-slate-900 hover:underline">
                  เก็บเป็นร่าง
                </button>
              )}
            </div>
          </section>

          {visibleCount > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
              <button
                type="button"
                onClick={() => setPickingSong(true)}
                className="inline-flex min-w-0 cursor-pointer items-center gap-2 rounded-full bg-rose-50 px-4 py-2 text-sm font-medium text-[#BE123C] transition hover:bg-rose-100"
              >
                <Music className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{song ? `${song.title} · ${song.artist}` : 'ใส่เพลงประกอบเรื่อง'}</span>
              </button>
              {song && (
                <button type="button" onClick={() => patch({ musicId: null }, showToast, 'เอาเพลงออกแล้ว')} className="whitespace-nowrap text-sm font-medium text-slate-600 hover:text-slate-900 hover:underline">
                  เอาเพลงออก
                </button>
              )}
              {captioned < visibleCount && <span className="text-xs text-slate-500">มีคำบรรยาย {captioned} จาก {visibleCount} รูป · เรื่องที่มีคำบรรยายน่าดูกว่ามาก</span>}
            </div>
          )}

          {visibleCount > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="สไตล์เรื่อง">
                <span className="text-sm font-medium text-slate-700">สไตล์</span>
                <div className="inline-flex rounded-full bg-slate-100 p-1">
                  {(Object.keys(TRIP_THEMES) as TripTheme[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={theme === t}
                      onClick={() => theme !== t && patch({ theme: t }, showToast, `เปลี่ยนสไตล์เป็น${TRIP_THEMES[t].label}แล้ว`)}
                      className={`cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition ${theme === t ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
                    >
                      {TRIP_THEMES[t].label}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-slate-500">{TRIP_THEMES[theme].hint}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="ความเร็วของเรื่อง">
                <span className="text-sm font-medium text-slate-700">ความเร็ว</span>
                <div className="inline-flex rounded-full bg-slate-100 p-1">
                  {(Object.keys(TRIP_PACES) as TripPace[]).map((pace) => (
                    <button
                      key={pace}
                      type="button"
                      aria-pressed={trip.pace === pace}
                      onClick={() => trip.pace !== pace && patch({ pace }, showToast, `เล่นแบบ${TRIP_PACES[pace].label}แล้ว`)}
                      className={`cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition ${trip.pace === pace ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
                    >
                      {TRIP_PACES[pace].label}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-slate-500">รูปละ {TRIP_PACES[trip.pace].bareMs / 1000} วิ</span>
              </div>
            </div>
          )}

          {(visibleCount > STORY_PICK || burstDupes.length >= 2 || hiddenCount > 0) && (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
              {autoHidden && (
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => void undoAutoHide(showToast)}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-900 px-4 py-1.5 font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RotateCcw className="size-4" aria-hidden /> ยกเลิก{autoHidden.what} (แสดง {autoHidden.ids.length} รูปกลับ)
                </button>
              )}
              {burstDupes.length >= 2 && (
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => void autoHide(burstDupes, showToast, `ซ่อนรูปถ่ายรัวซ้ำ ${burstDupes.length} รูปแล้ว กดยกเลิกได้`, 'รูปถ่ายรัวซ้ำ')}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-blue-50 px-3.5 py-1.5 font-semibold text-[#1D4ED8] transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Sparkles className="size-4" aria-hidden /> ซ่อนรูปถ่ายรัวซ้ำ ({burstDupes.length})
                </button>
              )}
              {visibleCount > STORY_PICK && (
                <>
                  <span className="text-slate-700">มี {visibleCount} รูป เรื่องยาวไปนิด</span>
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() => {
                      const keep = pickHighlights(trip.items, trip.coverItemId);
                      const hide = trip.items.filter((i) => !i.hidden && !keep.has(i.id)).map((i) => i.id);
                      void autoHide(hide, showToast, `เก็บไว้ ${keep.size} รูปเด่น ที่เหลือซ่อนไว้ กดยกเลิกได้`, 'รูปเด่น');
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-amber-50 px-3.5 py-1.5 font-semibold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Sparkles className="size-4" aria-hidden /> เลือกรูปเด่น {STORY_PICK} รูปให้
                  </button>
                </>
              )}
              {hiddenCount > 0 && (
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => {
                    setAutoHidden(null);
                    void bulk(trip.items.filter((i) => i.hidden).map((i) => i.id), { hidden: false }, showToast, 'แสดงทุกรูปแล้ว');
                  }}
                  className="whitespace-nowrap font-medium text-slate-600 hover:text-slate-900 hover:underline"
                >
                  แสดงทุกรูป (ซ่อนอยู่ {hiddenCount})
                </button>
              )}
            </div>
          )}

          {trip.items.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-2">
              {mode === 'view' ? (
                <>
                  <button type="button" onClick={() => setMode('select')} className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-3.5 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200">
                    <CheckSquare className="size-4" aria-hidden /> เลือกหลายรูป
                  </button>
                  <button type="button" onClick={() => setMode('arrange')} className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-3.5 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200">
                    <ArrowLeftRight className="size-4" aria-hidden /> จัดลำดับ
                  </button>
                </>
              ) : (
                <>
                  <span className="text-sm text-slate-700">
                    {mode === 'arrange' ? moveNote || 'แตะค้างที่รูปแล้วลากไปวางในวันเดียวกัน' : selected.size ? `เลือกแล้ว ${selected.size} รูป` : 'แตะรูปที่จะเลือก'}
                  </span>
                  {mode === 'select' && selected.size > 0 && (
                    <>
                      <button type="button" disabled={Boolean(busy)} onClick={() => bulk([...selected], { hidden: true }, showToast, `ซ่อน ${selected.size} รูปแล้ว`)} className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-3.5 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200">
                        <EyeOff className="size-4" aria-hidden /> ซ่อน
                      </button>
                      <DayChoice choices={dayChoices} disabled={Boolean(busy)} placeholder="ย้ายไปวัน…" onPick={(day) => void moveToDay([...selected], day, showToast)} />

                      <button type="button" disabled={Boolean(busy)} onClick={() => bulk([...selected], 'delete', showToast, `ลบ ${selected.size} รูปแล้ว`)} className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-rose-50 px-3.5 py-1.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100">
                        <Trash2 className="size-4" aria-hidden /> ลบ {selected.size} รูป
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => { setMode('view'); setSelected(new Set()); }} className="ml-auto inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-900 px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-slate-800">
                    <Check className="size-4" aria-hidden /> เสร็จ
                  </button>
                </>
              )}
            </div>
          )}

          {trip.follows && draft && <SourcePlan source={trip.follows} />}

          <p className="mt-3 text-xs text-slate-500" aria-live="polite">
            {uploading
              ? 'อยู่หน้านี้จนกว่าจะเสร็จนะ รูปที่ขึ้นแล้วอยู่ในทริปแล้ว'
              : naming
                ? 'กำลังหาชื่อเมืองจากรูป…'
                : `${trip.items.length} รูป${trip.items.length ? ' · เรียงตามเวลาที่ถ่าย แตะรูปเพื่อแก้' : ''}`}
            {!uploading && outside > 0 && (
              <>
                {' · '}
                <a href={`#day-${days.find((d) => d.outside && d.items.length)?.day ?? ''}`} className="font-medium text-amber-800 underline underline-offset-2">
                  {outside} รูปอยู่นอกวันทริป ย้ายเข้าวันได้
                </a>
              </>
            )}
          </p>

          {pending.length > 0 && (
            <section className="mt-6" aria-label="รูปที่กำลังเพิ่ม">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <h2 className="text-base font-bold text-slate-900">{uploading ? 'กำลังเพิ่มเข้าทริป' : `เพิ่มไม่สำเร็จ ${failed.length} รูป`}</h2>
                {!uploading && failed.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        // Each retried file goes back to the day it was added to
                        for (const day of new Set(failed.map((p) => p.day))) await addPhotos(failed.filter((p) => p.day === day).map((p) => p.file), showToast, day);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
                    >
                      ลองอีกครั้ง
                    </button>
                    <button
                      type="button"
                      onClick={() => setPending((list) => (list.forEach((p) => URL.revokeObjectURL(p.preview)), []))}
                      className="whitespace-nowrap text-sm font-medium text-slate-600 hover:text-slate-900 hover:underline"
                    >
                      ข้ามไป
                    </button>
                  </>
                )}
              </div>
              <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {pending.map((p) => (
                  <li key={p.key} className="relative aspect-square overflow-hidden rounded-xl bg-slate-100">
                    {p.video ? (
                      <video src={p.preview} muted playsInline preload="metadata" className={`size-full object-cover transition ${p.state === 'wait' ? 'opacity-45' : ''}`} />
                    ) : (
                      <img src={p.preview} alt="" className={`size-full object-cover transition ${p.state === 'wait' ? 'opacity-45' : ''}`} />
                    )}
                    <span className="absolute inset-0 flex items-center justify-center">
                      {p.state === 'wait' && <Loader2 className="size-6 animate-spin text-white drop-shadow" aria-label="กำลังเพิ่ม" />}
                      {p.state === 'done' && (
                        <span className="flex size-7 items-center justify-center rounded-full bg-white/90 text-emerald-600" aria-label="ขึ้นแล้ว">
                          <Check className="size-4" />
                        </span>
                      )}
                      {p.state === 'failed' && (
                        <span className="flex size-7 items-center justify-center rounded-full bg-white/90 text-rose-600" aria-label="ไม่สำเร็จ">
                          <AlertCircle className="size-4" />
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {trip.items.length === 0 && pending.length === 0 && (
            <div className="mt-10 text-center">
              <p className="text-base font-semibold text-slate-900">ยังไม่มีรูปในเรื่องนี้</p>
              <p className="mt-1 text-sm text-slate-500">เลือกรูปทั้งทริปได้ทีเดียว ระบบจะเรียงตามเวลาที่ถ่าย แบ่งเป็นวัน และแบ่งทริปย่อยตามเมืองให้เอง หรือเพิ่มทีละวันด้านล่าง</p>
            </div>
          )}

          {days.map(({ day, items, label, city, outside: offTrip, part, startsPart }) => (
            <section key={day} id={`day-${day}`} className={`scroll-mt-24 ${startsPart && partCount > 1 ? 'mt-12' : items.length ? 'mt-8' : 'mt-5'}`}>
              {startsPart && partCount > 1 && part && (
                <div className="mb-4 border-t border-slate-200 pt-6">
                  <h2 className="text-xl font-bold text-slate-900">{part.city || 'ยังไม่รู้เมือง'}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    ทริปย่อย {part.number} · {part.from === part.to ? thaiShortDate(part.from) : `${thaiShortDate(part.from)} – ${thaiShortDate(part.to)}`}
                    {part.id.startsWith('auto-') && ' · จากรูป ยังไม่ได้ตั้ง'}
                  </p>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <h3 className="text-base font-bold text-slate-900">{label}</h3>
                <span className="text-xs text-slate-500">
                  {offTrip ? 'นอกวันทริป' : thaiShortDate(day)}
                  {city && !offTrip && !(startsPart && partCount > 1) ? ` · ${city}` : ''}
                  {items.length ? ` · ${items.length} รูป` : ' · ยังไม่มีรูป'}
                </span>
                {mode === 'view' && (
                  <span className="ml-auto flex items-center gap-2">
                    {offTrip ? (
                      <DayChoice choices={dayChoices} disabled={Boolean(busy)} placeholder="ย้ายทั้งหมดไปวัน…" onPick={(to) => void moveToDay(items.map((i) => i.id), to, showToast)} />
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(uploading)}
                        onClick={() => pickFiles(day)}
                        aria-label={`เพิ่มรูปใน${label}`}
                        className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:text-slate-400"
                      >
                        <Plus className="size-4" aria-hidden /> เพิ่มรูปวันนี้
                      </button>
                    )}
                  </span>
                )}
              </div>
              {items.length > 0 && (
              <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {shown(day, items).map((item, index) => (
                  <li
                    key={item.id}
                    data-arrange-day={arranging ? day : undefined}
                    data-arrange-index={arranging ? index : undefined}
                    onPointerDown={arranging ? (e) => { setMoveNote(''); startDrag(e, day, index, item.id); } : undefined}
                    onContextMenu={arranging ? (e) => e.preventDefault() : undefined}
                    className={`relative ${arranging ? 'cursor-grab select-none [-webkit-touch-callout:none] transition-transform duration-150' : ''} ${drag?.id === item.id ? 'z-10 scale-105 cursor-grabbing rounded-xl shadow-xl ring-2 ring-[#2563EB]' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => (mode === 'select' ? toggleSelected(item.id) : mode === 'view' && setOpenItem(item))}
                      aria-pressed={mode === 'select' ? selected.has(item.id) : undefined}
                      className={`group relative block w-full ${arranging ? 'cursor-default' : 'cursor-pointer'}`}
                      aria-label={`${mode === 'select' ? 'เลือก' : 'แก้'}${item.kind === 'video' ? 'คลิป' : 'รูป'}เวลา ${timeOf(item.takenLocal)}`}
                    >
                      <span className={`relative block aspect-square overflow-hidden rounded-xl bg-slate-100 ${item.hidden ? 'opacity-40' : ''} ${selected.has(item.id) ? 'outline outline-4 -outline-offset-4 outline-[#2563EB]' : ''}`}>
                        <img src={optimizedImage(itemPicture(item), 320)} alt="" loading="lazy" draggable={false} className="size-full object-cover" />
                        {item.kind === 'video' && (
                          <span className="absolute inset-0 flex items-center justify-center">
                            <span className="flex size-9 items-center justify-center rounded-full bg-black/45 text-white">
                              <Play className="size-4 fill-current" aria-hidden />
                            </span>
                          </span>
                        )}
                      </span>
                      <span className="absolute left-1.5 top-1.5 flex gap-1">
                        {trip.coverItemId === item.id && <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-slate-900">ปก</span>}
                        {item.hidden && <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-slate-700">ซ่อน</span>}
                      </span>
                      {!arranging && <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[11px] tabular-nums text-white">{timeOf(item.takenLocal)}</span>}
                    </button>
                    {busy === item.id && (
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-white/40">
                        <Loader2 className="size-5 animate-spin text-slate-900" aria-label="กำลังบันทึก" />
                      </span>
                    )}
                    {arranging ? (
                      <>
                        {/* Dragged by hand; the grip says so. Keyboard users still move a photo one place with these */}
                        <span aria-hidden className="pointer-events-none absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-full bg-black/50 text-white">
                          <GripVertical className="size-4" />
                        </span>
                        <span className="absolute inset-x-1.5 bottom-1.5 flex justify-between">
                          <button type="button" disabled={index === 0 || Boolean(busy)} onClick={() => reorderDay(items, index, index - 1, showToast)} aria-label="ย้ายไปก่อนหน้า" className="sr-only flex size-8 items-center justify-center rounded-full bg-white text-slate-900 shadow-sm focus:not-sr-only">
                            <ChevronLeft className="size-4" />
                          </button>
                          <button type="button" disabled={index === items.length - 1 || Boolean(busy)} onClick={() => reorderDay(items, index, index + 1, showToast)} aria-label="ย้ายไปถัดไป" className="sr-only flex size-8 items-center justify-center rounded-full bg-white text-slate-900 shadow-sm focus:not-sr-only">
                            <ChevronRight className="size-4" />
                          </button>
                        </span>
                      </>
                    ) : mode === 'select' ? (
                      <span aria-hidden className={`pointer-events-none absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full border-2 ${selected.has(item.id) ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-white bg-black/25'}`}>
                        {selected.has(item.id) && <Check className="size-3.5" />}
                      </span>
                    ) : armedDelete === item.id ? (
                      <button type="button" disabled={Boolean(busy)} onClick={() => { setArmedDelete(''); void itemAction(item, 'delete', showToast); }} className="absolute right-1 top-1 flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full bg-rose-600 px-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700">
                        <Trash2 className="size-3.5" aria-hidden /> {item.momentId ? 'เอาออก' : 'ลบ'}
                      </button>
                    ) : (
                      <button type="button" disabled={Boolean(busy)} onClick={() => setArmedDelete(item.id)} aria-label={item.momentId ? 'เอารูปนี้ออกจากทริป' : 'ลบรูปนี้'} className="absolute right-1 top-1 flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white transition hover:bg-black/75">
                        <X className="size-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              )}
            </section>
          ))}

          <LegsEditor
            key={legsKey}
            trip={trip}
            suggestions={suggestions}
            onSave={async (legs) => (await patch({ legs }, () => undefined))?.legs ?? null}
            onSaveError={showToast}
          />

          <section className="mt-16 border-t border-slate-200 pt-6">
            {confirmDelete ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-slate-700">ลบทริปนี้และรูปที่เลือกมาเพิ่มทั้งหมด? โมเมนต์ที่โพสต์ไว้ยังอยู่</p>
                <button
                  type="button"
                  onClick={async () => {
                    const json = await fetch(`/api/trips/${trip.id}`, { method: 'DELETE' }).then((r) => r.json()).catch(() => null);
                    if (json?.success) router.push('/myhub');
                    else showToast(json?.message || 'ลบไม่สำเร็จ');
                  }}
                  className="whitespace-nowrap rounded-full bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-700"
                >
                  ลบทริป
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="whitespace-nowrap rounded-full bg-slate-100 px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-200">
                  ยกเลิก
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-2 text-sm font-medium text-rose-700 hover:underline">
                <Trash2 className="size-4" aria-hidden /> ลบทริปนี้
              </button>
            )}
          </section>

          {openItem && (
            <ItemSheet
              item={trip.items.find((i) => i.id === openItem.id) ?? openItem}
              isCover={trip.coverItemId === openItem.id}
              busy={busy === openItem.id}
              onClose={() => setOpenItem(null)}
              onCaption={(caption) => itemAction(openItem, { caption }, showToast)}
              dayChoices={dayChoices}
              onMove={(takenLocal) => itemAction(openItem, { takenLocal }, showToast)}
              onToggleHidden={(hidden) => itemAction(openItem, { hidden }, showToast)}
              onDelete={() => itemAction(openItem, 'delete', showToast)}
              onCover={async () => {
                await patch({ coverItemId: openItem.id }, showToast, 'ตั้งเป็นปกแล้ว');
                setOpenItem(null);
              }}
            />
          )}
          {pickingSong && (
            <MusicPicker
              currentId={trip.musicId ?? null}
              onHear={hear}
              onPick={async (track) => {
                void hear(null);
                setPickingSong(false);
                await patch({ musicId: track.id }, showToast, `ใส่เพลง ${track.title} แล้ว`);
              }}
              onClose={() => {
                void hear(null);
                setPickingSong(false);
              }}
            />
          )}
          {telling && (
            <CaptionFlow
              items={[...trip.items].filter((i) => !i.hidden).sort((a, b) => a.takenLocal.localeCompare(b.takenLocal))}
              onSave={async (item, caption) => {
                const json = await fetch(`/api/trips/${trip.id}/items/${item.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caption }) })
                  .then((r) => r.json())
                  .catch(() => null);
                if (!json?.success) showToast(json?.message || 'บันทึกคำบรรยายไม่สำเร็จ');
                return Boolean(json?.success);
              }}
              onClose={() => {
                setTelling(false);
                void refresh();
              }}
            />
          )}
          {previewing && (
            <TripPlayer
              trip={{ ...trip, items: trip.items.filter((i) => !i.hidden) }}
              onClose={() => {
                setPreviewing(false);
                // Opened from a suggestion (?play=1): a reload should not open it again
                if (window.location.search) window.history.replaceState(window.history.state, '', window.location.pathname);
              }}
              actions={
                draft && !uploading
                  ? {
                      onPublish: () => {
                        setPreviewing(false);
                        void publish();
                      },
                    }
                  : {}
              }
            />
          )}
        </main>
        );
      }}
    </MomentsChrome>
  );
}

/** A trip day to move photos to, as a button-sized list; picking one acts at once and it goes back to its placeholder */
function DayChoice({ choices, disabled, placeholder, onPick }: { choices: { day: string; label: string }[]; disabled: boolean; placeholder: string; onPick: (day: string) => void }) {
  return (
    <select
      value=""
      disabled={disabled}
      onChange={(e) => e.target.value && onPick(e.target.value)}
      aria-label={placeholder.replace('…', '')}
      className="min-h-10 max-w-[14rem] cursor-pointer rounded-full border-0 bg-slate-100 px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:text-slate-400"
    >
      <option value="">{placeholder}</option>
      {choices.map((c) => (
        <option key={c.day} value={c.day}>{c.label}</option>
      ))}
    </select>
  );
}

function ItemSheet({
  item,
  isCover,
  busy,
  onClose,
  onCaption,
  dayChoices,
  onMove,
  onToggleHidden,
  onDelete,
  onCover,
}: {
  item: TripItemView;
  isCover: boolean;
  busy: boolean;
  onClose: () => void;
  onCaption: (caption: string) => void;
  dayChoices: { day: string; label: string }[];
  onMove: (takenLocal: string) => void;
  onToggleHidden: (hidden: boolean) => void;
  onDelete: () => void;
  onCover: () => void;
}) {
  const [caption, setCaption] = useState(item.caption);
  const fromPost = Boolean(item.momentId);
  const [day, setDay] = useState(item.takenLocal.slice(0, 10));
  const [time, setTime] = useState(timeOf(item.takenLocal));
  const offTrip = !dayChoices.some((c) => c.day === item.takenLocal.slice(0, 10));
  const moved = `${day}T${time}` !== item.takenLocal.slice(0, 16) && /^\d{2}:\d{2}$/.test(time) && dayChoices.some((c) => c.day === day);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/65 sm:items-center" role="dialog" aria-modal="true" aria-label="แก้รูป" onClick={onClose}>
      <div className="max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-base font-bold text-slate-900">
            {thaiShortDate(item.takenLocal.slice(0, 10))} · {timeOf(item.takenLocal)}
            {item.city && <span className="font-normal text-slate-500"> · {item.city}</span>}
          </p>
          <button type="button" onClick={onClose} aria-label="ปิด" className="flex size-10 cursor-pointer items-center justify-center rounded-full text-slate-600 hover:bg-slate-100">
            <X className="size-5" />
          </button>
        </div>
        <div className="mt-3 overflow-hidden rounded-2xl bg-slate-100">
          <img src={optimizedImage(itemPicture(item), 640)} alt="" className="max-h-[40dvh] w-full object-contain" />
        </div>
        <label className="mt-4 block">
          <span className="text-sm font-semibold text-slate-900">คำบรรยายในเรื่อง</span>
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            maxLength={MAX_ITEM_CAPTION}
            rows={3}
            placeholder="รูปนี้มีเรื่องอะไร (ไม่ใส่ก็ได้)"
            className={`${inputClass} mt-2 resize-none text-sm`}
          />
        </label>
        <button
          type="button"
          disabled={busy || caption.trim() === item.caption}
          onClick={() => onCaption(caption)}
          className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#2563EB] py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
        >
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />} บันทึกคำบรรยาย
        </button>
        {/* The story plays by day and time, so a photo with no date of its own can be put where it belongs (owner 2026-12-08) */}
        <fieldset className="mt-5">
          <legend className="text-sm font-semibold text-slate-900">วันและเวลาในเรื่อง</legend>
          {offTrip && <p className="mt-1 text-xs text-amber-800">รูปนี้อยู่นอกวันทริป เลือกวันให้รูปนี้</p>}
          <div className="mt-2 flex gap-2">
            <select value={day} onChange={(e) => setDay(e.target.value)} aria-label="วัน" className={`${inputClass} min-w-0 flex-1 text-sm`}>
              {offTrip && <option value={item.takenLocal.slice(0, 10)}>{thaiShortDate(item.takenLocal.slice(0, 10))} (นอกวันทริป)</option>}
              {dayChoices.map((c) => (
                <option key={c.day} value={c.day}>{c.label}</option>
              ))}
            </select>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="เวลา" className={`${inputClass} w-28 shrink-0 text-sm`} />
          </div>
          <button
            type="button"
            disabled={busy || !moved}
            onClick={() => onMove(`${day}T${time}`)}
            className="mt-2 flex w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-slate-100 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:text-slate-400"
          >
            บันทึกวันและเวลา
          </button>
        </fieldset>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" disabled={busy || isCover || item.hidden} onClick={onCover} className="flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-slate-100 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:text-slate-400">
            <Star className="size-4" aria-hidden /> {isCover ? 'เป็นปกอยู่' : 'ตั้งเป็นปก'}
          </button>
          <button type="button" disabled={busy} onClick={() => onToggleHidden(!item.hidden)} className="flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-slate-100 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-200">
            {item.hidden ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />} {item.hidden ? 'แสดงในเรื่อง' : 'ซ่อนจากเรื่อง'}
          </button>
        </div>
        <button type="button" disabled={busy} onClick={onDelete} className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-rose-700 hover:underline">
          <Trash2 className="size-4" aria-hidden /> {fromPost ? 'เอาออกจากทริป (โมเมนต์ยังอยู่)' : 'ลบรูปนี้'}
        </button>
      </div>
    </div>
  );
}

/**
 * "เล่าทีละรูป" (owner 2026-11-27): one photo at a time with the caption box open, ถัดไป saves and moves on. Writing
 * captions one sheet at a time was slow, and a story without them is only photos and city names. Opens at the first
 * photo with no caption.
 */
function CaptionFlow({ items, onSave, onClose }: { items: TripItemView[]; onSave: (item: TripItemView, caption: string) => Promise<boolean>; onClose: () => void }) {
  const [index, setIndex] = useState(() => Math.max(0, items.findIndex((i) => !i.caption)));
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, i.caption])));
  const [saving, setSaving] = useState(false);
  const item = items[index];
  if (!item) return null;
  const value = drafts[item.id] ?? saved[item.id] ?? '';
  const written = items.filter((i) => (saved[i.id] ?? '').trim()).length;

  const move = async (step: number) => {
    const text = value.trim();
    if (text !== (saved[item.id] ?? '').trim()) {
      setSaving(true);
      const ok = await onSave(item, text);
      setSaving(false);
      if (!ok) return;
      setSaved((s) => ({ ...s, [item.id]: text }));
    }
    const next = index + step;
    if (next >= items.length) onClose();
    else setIndex(Math.max(0, next));
  };

  return (
    <div className="fixed inset-0 z-[95] flex flex-col bg-slate-950 text-white" role="dialog" aria-modal="true" aria-label="เล่าทีละรูป">
      <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))]">
        <p className="text-sm text-white/80">
          รูป {index + 1} จาก {items.length} · มีคำบรรยาย {written} รูป
        </p>
        <button type="button" onClick={onClose} className="whitespace-nowrap rounded-full bg-white/15 px-4 py-2 text-sm font-semibold transition hover:bg-white/25">
          เสร็จ
        </button>
      </div>
      <div className="mx-4 h-1 overflow-hidden rounded-full bg-white/15">
        <div className="h-full rounded-full bg-white transition-all" style={{ width: `${((index + 1) / items.length) * 100}%` }} />
      </div>
      <div className="relative min-h-0 flex-1 px-4 py-3">
        <img src={optimizedImage(itemPicture(item), 1080)} alt="" className="size-full object-contain" />
        <span className="absolute bottom-5 left-6 rounded-full bg-black/55 px-2.5 py-1 text-xs text-white">
          {thaiShortDate(item.takenLocal.slice(0, 10))} · {timeOf(item.takenLocal)}
          {item.city ? ` · ${item.city}` : ''}
        </span>
      </div>
      <div className="bg-white px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 text-slate-900">
        <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-1">
          {['วิวสวยมาก', 'อร่อยจนต้องซ้ำ', 'เดินจนขาลาก', 'บรรยากาศดีสุดๆ', 'มุมนี้ห้ามพลาด', 'ระหว่างทาง'].map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => setDrafts((d) => ({ ...d, [item.id]: value.trim() ? `${value.trim()} ${prompt}`.slice(0, MAX_ITEM_CAPTION) : prompt }))}
              className="shrink-0 cursor-pointer whitespace-nowrap rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200"
            >
              + {prompt}
            </button>
          ))}
        </div>
        <textarea
          key={item.id}
          autoFocus
          value={value}
          onChange={(e) => setDrafts((d) => ({ ...d, [item.id]: e.target.value }))}
          maxLength={MAX_ITEM_CAPTION}
          rows={2}
          placeholder="รูปนี้มีเรื่องอะไร (ข้ามได้)"
          aria-label="คำบรรยายรูปนี้"
          className={`${inputClass} resize-none text-base`}
        />
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            disabled={index === 0 || saving}
            onClick={() => move(-1)}
            aria-label="รูปก่อนหน้า"
            className="flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-slate-100 text-slate-700 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:text-slate-300"
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => move(1)}
            className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#2563EB] text-sm font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8] disabled:cursor-wait"
          >
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {index === items.length - 1 ? 'บันทึกแล้วเสร็จ' : value.trim() ? 'บันทึก แล้วรูปถัดไป' : 'ข้าม ไปรูปถัดไป'}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * A trip planned from someone else's ("ไปตามรอย", owner 2026-11-27): before it has photos of its own, the source shows
 * as the plan, city by city with a few of its photos, and friends can be asked along in LINE.
 */
function SourcePlan({ source }: { source: NonNullable<TripView['follows']> }) {
  const [plan, setPlan] = useState<TripView | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/trips/${source.id}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => live && json?.trip && setPlan(json.trip as TripView))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source.id]);
  if (!plan) return null;
  const parts = tripParts(plan).filter((p) => p.city);
  const cities = [...new Set(parts.map((p) => p.city))];
  return (
    <section className="mt-6 rounded-3xl bg-slate-50 p-4">
      <p className="text-xs font-medium text-slate-500">แผนจากทริปของ {source.authorName}</p>
      <Link href={`/trips/${source.id}`} className="mt-0.5 block text-base font-bold text-slate-900 hover:underline">
        {source.title}
      </Link>
      <ol className="mt-3 space-y-3">
        {parts.map((part) => (
          <li key={part.id} className="flex gap-3">
            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-semibold tabular-nums text-slate-600">{part.number}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">
                {part.city} <span className="font-normal text-slate-500">· {daysOf(part.from, part.to)} วัน</span>
              </p>
              {part.note && <p className="text-xs text-slate-600">{part.note}</p>}
              <div className="mt-1.5 flex gap-1.5">
                {part.chapters.flatMap((c) => c.items).slice(0, 4).map((i) => (
                  <img key={i.id} src={optimizedImage(itemPicture(i), 160)} alt="" loading="lazy" className="size-12 rounded-lg bg-slate-200 object-cover" />
                ))}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => openLineShare(`ไปเที่ยว${cities.length ? ` ${cities.join(' → ')}` : 'ทริปนี้'} ด้วยกันไหม? วางแผนตามทริปนี้อยู่\n${window.location.origin}/trips/${source.id}`)}
        className="mt-4 inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-[#06C755] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#05B34C]"
      >
        <MessageCircle className="size-4" aria-hidden /> ชวนเพื่อนไปด้วยทาง LINE
      </button>
    </section>
  );
}

const daysOf = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

type LegDraft = { id?: string; city: string; from: string; to: string; fromTime?: string; note?: string };
type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved' } | { kind: 'error'; message: string } | { kind: 'needCity' } | { kind: 'needTime' };

/**
 * Sub-trips by city (owner 2026-11-26): a few rows for the whole trip, e.g. กว่างโจว 4–6, เซินเจิ้น 7–9, ฮ่องกง 10–13.
 * Every photo then belongs to the city of its day, with or without GPS. Set from the photos' cities on the first upload;
 * every change saves itself (owner 2026-11-27): a city when its box is left, dates and removals at once.
 */
function LegsEditor({
  trip,
  suggestions,
  onSave,
  onSaveError,
}: {
  trip: TripView;
  suggestions: Omit<TripLeg, 'id'>[];
  /** The saved legs (with their ids), or null when the server refused them */
  onSave: (legs: LegDraft[]) => Promise<TripLeg[] | null>;
  onSaveError: (message: string) => void;
}) {
  const [rows, setRowsState] = useState<LegDraft[]>(trip.legs);
  // The latest rows for a save on blur, which can come before the re-render of the last keystroke
  const latest = useRef(rows);
  const setRows = (list: LegDraft[]) => {
    latest.current = list;
    setRowsState(list);
  };
  const [status, setStatus] = useState<SaveState>({ kind: 'idle' });
  const plainOf = (list: LegDraft[]) => JSON.stringify(list.map(({ city, from, to, fromTime, note }) => ({ city, from, to, fromTime: fromTime || undefined, note: note?.trim() || undefined })));
  const saved = useRef(plainOf(trip.legs));
  const placesOf = (list: Omit<LegDraft, 'id' | 'note'>[]) => JSON.stringify(list.map(({ city, from, to, fromTime }) => ({ city, from, to, fromTime: fromTime || undefined })));
  const suggestionDiffers = suggestions.length > 0 && placesOf(suggestions) !== placesOf(rows);

  const save = async (list: LegDraft[]) => {
    const clean = list.map((row) => ({ ...row, city: row.city.trim(), note: row.note?.trim() || undefined }));
    if (clean.some((row) => !row.city)) {
      setStatus({ kind: 'needCity' });
      return;
    }
    // Two cities on one day: saved once the time of arrival is in
    if (clean.some((row, i) => i > 0 && clean[i - 1].to === row.from && !row.fromTime)) {
      setStatus({ kind: 'needTime' });
      return;
    }
    const plain = plainOf(clean);
    if (plain === saved.current) return;
    setStatus({ kind: 'saving' });
    const legs = await onSave(clean);
    if (!legs) {
      setStatus({ kind: 'error', message: 'บันทึกไม่สำเร็จ เช็กวันของแต่ละเมืองไม่ให้ซ้อนกัน ถ้าสองเมืองอยู่วันเดียวกัน ใส่เวลาที่ไปถึงเมืองหลังด้วยนะ' });
      onSaveError('บันทึกทริปย่อยไม่สำเร็จ');
      return;
    }
    saved.current = plainOf(legs);
    setRows(legs);
    setStatus({ kind: 'saved' });
  };
  const change = (i: number, patch: Partial<LegDraft>, now: boolean) => {
    const list = latest.current.map((row, j) => (j === i ? { ...row, ...patch } : row));
    setRows(list);
    if (now) void save(list);
  };
  const add = () => {
    const last = rows[rows.length - 1];
    const next = last ? addDays(last.to, 1) : trip.startsOn;
    const from = next > trip.endsOn ? trip.endsOn : next;
    setRows([...rows, { city: '', from, to: from }]);
    setStatus({ kind: 'idle' });
  };

  return (
    <section className="mt-14 border-t border-slate-200 pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-base font-bold text-slate-900">ทริปย่อยตามเมือง</h2>
        <p className="text-xs text-slate-500" aria-live="polite">
          {status.kind === 'saving' && 'กำลังบันทึก…'}
          {status.kind === 'saved' && 'บันทึกแล้ว'}
          {status.kind === 'needCity' && 'ใส่ชื่อเมืองแล้วระบบบันทึกให้เอง'}
          {status.kind === 'needTime' && 'ใส่เวลาที่ไปถึงแล้วระบบบันทึกให้เอง'}
          {status.kind === 'error' && <span className="text-rose-700">{status.message}</span>}
        </p>
      </div>
      <p className="mt-0.5 text-xs text-slate-500">ไปหลายเมือง แบ่งเป็นช่วงได้ รูปจะเข้าเมืองตามวันที่ถ่ายเอง วันที่ย้ายเมืองใส่เป็นวันเดียวกันได้ แล้วบอกเวลาที่ไปถึง แต่ละทริปย่อยมีลิงก์แชร์แยก ชื่อเมืองแก้ได้ตามที่เรียก</p>
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 border-y border-slate-100">
          {rows.map((row, i) => (
            <li key={row.id ?? `new-${i}`} className="flex gap-3 py-3">
              <span className="w-5 shrink-0 pt-2 text-center text-sm font-semibold tabular-nums text-slate-500">{i + 1}</span>
              <div className="min-w-0 flex-1 space-y-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2 sm:space-y-0">
                <input
                  value={row.city}
                  onChange={(e) => change(i, { city: e.target.value }, false)}
                  onBlur={() => void save(latest.current)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                  maxLength={60}
                  placeholder="เมือง เช่น เซินเจิ้น"
                  aria-label={`เมืองของทริปย่อย ${i + 1}`}
                  className={`${inputClass} py-2 text-sm sm:flex-1`}
                />
                <div className="sm:w-72">
                  <DateRangeField label={`วันของทริปย่อย ${i + 1}`} from={row.from} to={row.to} min={trip.startsOn} max={trip.endsOn} onChange={(from, to) => change(i, { from, to }, true)} size="sm" />
                </div>
                {/* Half a day in one city, half in the next (owner 2026-12-07): the day is shared, split at the time of arrival */}
                {i > 0 && rows[i - 1].to === row.from && (
                  <label className="flex items-center gap-2 text-sm text-slate-700 sm:basis-full">
                    <span className="whitespace-nowrap">ไปถึง{row.city.trim() || 'เมืองนี้'} {thaiShortDate(row.from)} เวลา</span>
                    <input
                      type="time"
                      value={row.fromTime ?? ''}
                      onChange={(e) => change(i, { fromTime: e.target.value || undefined }, false)}
                      onBlur={() => void save(latest.current)}
                      aria-label={`เวลาที่ไปถึง${row.city.trim() || `ทริปย่อย ${i + 1}`}`}
                      className={`${inputClass} w-32 py-2 text-base`}
                    />
                  </label>
                )}
                <input
                  value={row.note ?? ''}
                  onChange={(e) => change(i, { note: e.target.value }, false)}
                  onBlur={() => void save(latest.current)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                  maxLength={MAX_LEG_NOTE}
                  placeholder="ประโยคเดียวของเมืองนี้ เช่น เมืองที่เดินจนขาลาก (ไม่ใส่ก็ได้)"
                  aria-label={`ประโยคของทริปย่อย ${i + 1}`}
                  className={`${inputClass} py-2 text-sm sm:basis-full`}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const list = rows.filter((_, j) => j !== i);
                  setRows(list);
                  void save(list);
                }}
                aria-label={`ลบทริปย่อย ${i + 1}`}
                className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={add} className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-200">
          <Plus className="size-4" aria-hidden /> เพิ่มทริปย่อย
        </button>
        {suggestionDiffers && (
          <button
            type="button"
            onClick={() => {
              const list = suggestions.map((s) => ({ ...s }));
              setRows(list);
              void save(list);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-200"
          >
            <MapPin className="size-4" aria-hidden /> ตั้งตามเมืองในรูป
          </button>
        )}
      </div>
    </section>
  );
}

function addDays(day: string, n: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}
