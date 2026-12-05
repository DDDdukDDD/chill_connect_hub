'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Loader2, MapPin, Search } from 'lucide-react';
import { LocationPinPicker, type Pin } from '@/components/LocationPinPicker';
import { optimizedImage } from '@/lib/optimizedImage';
import { Field, inputClass } from './fields';

/** Where a ตี้ meets. `placeId` links it to our own page of the place; any other has its pin only */
export interface TeePlace {
  name: string;
  placeId?: string;
  province: string;
  district: string;
  pin: Pin | null;
  image?: string;
}

type Spot = { id: string; title: string; province: string; district?: string; latitude?: number; longitude?: number; image?: string };
type MapPlace = { name: string; detail: string; latitude: number; longitude: number; province?: string; district?: string };

const quiet = 'inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold cursor-pointer whitespace-nowrap';

/**
 * Search first, our own places before the map's, so the same place is not written five ways and every ตี้ has a pin, a
 * province and a working map (BE-530). Only a place neither list knows is named by hand, with a pin on the map.
 */
export function TeePlaceField({ value, onChange, error, near, startQuery = '', isNewPlace, hint = 'นัดในที่สาธารณะที่มีคนอื่นอยู่ด้วยเสมอ', placeholder = 'ค้นหาสถานที่ เช่น สวนเบญจกิติ', children }: { value: TeePlace | null; onChange: (place: TeePlace | null) => void; error?: string; near?: string; /** A name the page already knows */ startQuery?: string; /** Sending a place we do not have: ours are shown to open, not to pick (BE-532) */ isNewPlace?: boolean; hint?: string; placeholder?: string; /** Under the search box while nothing is picked */ children?: React.ReactNode }) {
  const uid = useId();
  const [query, setQuery] = useState(startQuery);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [mapPlaces, setMapPlaces] = useState<MapPlace[]>([]);
  const [searched, setSearched] = useState('');
  const [own, setOwn] = useState(false);
  const [reopened, setReopened] = useState(false);
  const word = query.trim();

  useEffect(() => {
    if (word.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const ask = <T,>(url: string): Promise<T | null> => fetch(url, { signal: controller.signal }).then((res) => (res.ok ? (res.json() as Promise<T>) : null)).catch(() => null);
      const [ours, map] = await Promise.all([
        ask<{ spots?: Spot[] }>(`/api/spots?q=${encodeURIComponent(word)}&limit=40`),
        ask<{ places?: MapPlace[] }>(`/api/places/search?q=${encodeURIComponent(word)}`),
      ]);
      if (controller.signal.aborted) return;
      const lower = word.toLowerCase();
      // The search also reads descriptions; only names that hold the word are offered, the member's province first
      const rank = (spot: Spot) => (spot.province === near ? 0 : 2) + (spot.title.toLowerCase().startsWith(lower) ? 0 : 1);
      const found = (ours?.spots ?? []).filter((spot) => spot.title.toLowerCase().includes(lower) && spot.latitude && spot.longitude).sort((a, b) => rank(a) - rank(b)).slice(0, 4);
      setSpots(found);
      // A map place next to one of ours is the same place; when sending a new one, the shop next door is not
      const apart = isNewPlace ? 0.0005 : 0.004;
      setMapPlaces((map?.places ?? []).filter((place) => place.province && !found.some((spot) => Math.abs(spot.latitude! - place.latitude) < apart && Math.abs(spot.longitude! - place.longitude) < apart)).slice(0, 5));
      setSearched(word);
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [word, near, isNewPlace]);

  const pick = (place: TeePlace) => {
    onChange(place);
    setQuery('');
    setOwn(false);
    setReopened(false);
  };

  if (value && !own) {
    return (
      <Field label="สถานที่" error={error}>
        <div className={`flex items-center gap-3 p-3 rounded-2xl border ${error ? 'border-rose-400' : 'border-slate-300'}`}>
          {value.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={optimizedImage(value.image, 128)} alt="" className="w-14 h-14 shrink-0 rounded-xl object-cover bg-slate-100" />
          ) : (
            <span className="w-14 h-14 shrink-0 rounded-xl bg-[#FFF4EE] text-[#C2410C] flex items-center justify-center" aria-hidden="true"><MapPin className="w-6 h-6" /></span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-slate-900 leading-snug break-words">{value.name}</span>
            <span className="block text-xs font-medium text-slate-600">{[value.district, value.province].filter(Boolean).join(' ')}</span>
          </span>
          <button type="button" onClick={() => { setReopened(true); setQuery(value.name); onChange(null); }} className="min-h-11 px-2 text-sm font-bold text-[#2563EB] hover:underline cursor-pointer">เปลี่ยน</button>
        </div>
      </Field>
    );
  }

  if (own) return <OwnPlace startName={query} error={error} onBack={() => setOwn(false)} onDone={pick} />;

  const isWaiting = word.length >= 2 && searched !== word;
  const rowClass = 'w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50 cursor-pointer';
  const row = (key: string, title: string, detail: string, image: string | undefined, onPick: () => void, openUrl?: string) => {
    const inside = (
      <>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={optimizedImage(image, 96)} alt="" className="w-10 h-10 shrink-0 rounded-lg object-cover bg-slate-100" />
        ) : (
          <span className="w-10 h-10 shrink-0 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center" aria-hidden="true"><MapPin className="w-4 h-4" /></span>
        )}
        <span className="min-w-0">
          <span className="block text-sm font-bold text-slate-900 truncate">{title}</span>
          <span className="block text-xs font-medium text-slate-600 truncate">{detail}</span>
        </span>
        {openUrl && <span className="ml-auto shrink-0 text-sm font-bold text-[#2563EB]">เปิดดู</span>}
      </>
    );
    return (
      <li key={key}>
        {/* A new tab, so what is typed in the form stays */}
        {openUrl ? <a href={openUrl} target="_blank" rel="noopener" className={rowClass}>{inside}</a> : <button type="button" onClick={onPick} className={rowClass}>{inside}</button>}
      </li>
    );
  };
  return (
    <>
    <Field label="สถานที่" htmlFor={`${uid}-q`} error={error} hint={hint}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" aria-hidden="true" />
        <input id={`${uid}-q`} type="search" autoComplete="off" autoFocus={reopened} value={query} maxLength={100} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
          placeholder={placeholder} className={`${inputClass(Boolean(error))} !pl-11`} />
        {isWaiting && <Loader2 className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-slate-500" aria-hidden="true" />}
      </div>
      {word.length >= 2 && searched && (
        <div className="mt-2 rounded-2xl border border-slate-200 overflow-hidden" aria-live="polite">
          {spots.length > 0 && <p className="px-3 pt-2.5 text-xs font-bold text-slate-600">{isNewPlace ? 'มีบนเว็บแล้ว ไม่ต้องส่งซ้ำ' : 'มีใน Chillwaa'}</p>}
          {spots.length > 0 && <ul>{spots.map((spot) => row(spot.id, spot.title, [spot.district, spot.province].filter(Boolean).join(' '), spot.image, () => pick({ name: spot.title, placeId: spot.id, province: spot.province, district: spot.district ?? '', pin: { latitude: spot.latitude!, longitude: spot.longitude! }, image: spot.image }), isNewPlace ? `/spots/${encodeURIComponent(spot.id)}` : undefined))}</ul>}
          {mapPlaces.length > 0 && <p className="px-3 pt-2.5 text-xs font-bold text-slate-600">จากแผนที่</p>}
          {mapPlaces.length > 0 && <ul>{mapPlaces.map((place) => row(`${place.latitude},${place.longitude}`, place.name, place.detail, undefined, () => pick({ name: place.name, province: place.province!, district: place.district ?? '', pin: { latitude: place.latitude, longitude: place.longitude } })))}</ul>}
          {!isWaiting && spots.length === 0 && mapPlaces.length === 0 && <p className="px-3 py-3 text-sm font-medium text-slate-600">ไม่เจอชื่อนี้ ลองพิมพ์ให้สั้นลง หรือปักหมุดเอง</p>}
          <button type="button" onClick={() => setOwn(true)} className="w-full min-h-11 px-3 py-2.5 border-t border-slate-100 text-left text-sm font-bold text-[#2563EB] hover:bg-slate-50 cursor-pointer">ไม่มีในรายการ ปักหมุดเอง</button>
        </div>
      )}
    </Field>
    {word.length < 2 && children}
    </>
  );
}

/** A place neither list knows: its name and a pin; the province and district are read from the pin */
function OwnPlace({ startName, error, onBack, onDone }: { startName: string; error?: string; onBack: () => void; onDone: (place: TeePlace) => void }) {
  const uid = useId();
  const [name, setName] = useState(startName.trim());
  const [pin, setPin] = useState<Pin | null>(null);
  const [mapUrl, setMapUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In braces: new Chrome returns a promise from scrollIntoView, and an effect that returns one crashes the page
    boxRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);

  const use = async () => {
    if (name.trim().length < 3) return setProblem('ใส่ชื่อสถานที่ก่อนนะ');
    if (!pin) return setProblem('ปักหมุดบนแผนที่ก่อนนะ');
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(`/api/places/area?lat=${pin.latitude}&lng=${pin.longitude}`);
      const data = (await res.json().catch(() => null)) as { success?: boolean; message?: string; area?: { province: string; district: string } | null } | null;
      if (!res.ok || !data?.success) setProblem(data?.message || 'อ่านจังหวัดจากหมุดไม่ได้ ลองอีกครั้งนะ');
      else if (!data.area) setProblem('หมุดไม่ได้อยู่บนพื้นที่ในไทย ขยับหมุดให้ตรงกับสถานที่ก่อนนะ');
      else onDone({ name: name.trim(), province: data.area.province, district: data.area.district, pin });
    } catch {
      setProblem('เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div ref={boxRef} className="rounded-2xl border border-slate-300 p-4 space-y-4" data-field-error={error ? 'true' : undefined}>
      <Field label="ชื่อสถานที่" htmlFor={`${uid}-name`}>
        <input id={`${uid}-name`} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="ชื่อที่คนแถวนั้นเรียก" className={inputClass()} />
      </Field>
      <LocationPinPicker pin={pin} onPinChange={(next) => { setPin(next); setProblem(null); }} mapUrl={mapUrl} onMapUrlChange={setMapUrl} searchText={name.trim()} />
      {(problem || error) && <p role="alert" className="text-sm font-bold text-rose-600">{problem ?? 'กด "ใช้ที่นี่" ก่อน แล้วไปต่อได้เลย'}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onBack} className={quiet}>กลับไปค้นหา</button>
        <button type="button" onClick={use} disabled={busy} className={`${quiet} !bg-slate-900 hover:!bg-slate-800 !text-white disabled:opacity-60`}>{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}ใช้ที่นี่</button>
      </div>
    </div>
  );
}
