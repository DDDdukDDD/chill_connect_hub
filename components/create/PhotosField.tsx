'use client';

import React, { useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { optimizedImage } from '@/lib/optimizedImage';
import { Field } from './fields';
import { uploadCover } from './uploadCover';

/** `key` is the file it came from, so the same one is not added twice */
export interface FormPhoto {
  url: string;
  key: string;
}

/** The member's own photos, the first one on the cover. No stock pictures: people must see the real place (owner 2026-12-04) */
export function PhotosField({ photos, onChange, onBusy, folder, max, label, hint, error }: {
  photos: FormPhoto[]; onChange: (photos: FormPhoto[]) => void; /** The step cannot be left while a photo is on its way */ onBusy: (busy: boolean) => void; folder: string; max: number; label: string; hint: string; error?: string;
}) {
  const [waiting, setWaiting] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);

  const add = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (files.length === 0) return;
    const keyOf = (file: File) => `${file.name}|${file.size}|${file.lastModified}`;
    const fresh = files.filter((file, i) => !photos.some((photo) => photo.key === keyOf(file)) && files.findIndex((other) => keyOf(other) === keyOf(file)) === i);
    const room = fresh.slice(0, max - photos.length);
    setProblem(fresh.length < files.length ? 'รูปนี้ใส่ไว้แล้ว เลือกรูปอื่นนะ' : fresh.length > room.length ? `ใส่ได้ ${max} รูป รูปที่เกินไม่ได้เพิ่ม` : null);
    if (room.length === 0) return;
    onBusy(true);
    setWaiting(room.length);
    const added: FormPhoto[] = [];
    // One at a time: a phone runs out of memory resizing five large photos at once
    for (const file of room) {
      const result = await uploadCover(file, folder);
      if ('url' in result) added.push({ url: result.url, key: keyOf(file) });
      else setProblem(result.problem);
      setWaiting((count) => count - 1);
      if ('url' in result) onChange([...photos, ...added]);
    }
    onBusy(false);
  };

  return (
    <Field label={label} error={error && (problem ?? error)} hint={problem ? undefined : hint}>
      <ul className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {photos.map((photo, index) => (
          <li key={photo.url} className="relative aspect-square rounded-2xl overflow-hidden bg-slate-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={optimizedImage(photo.url, 384)} alt={`รูปที่ ${index + 1}`} className="w-full h-full object-cover" />
            {index === 0 ? (
              <span className="absolute left-1.5 bottom-1.5 px-2.5 py-1 rounded-full bg-slate-900/80 text-white text-xs font-bold">รูปปก</span>
            ) : (
              <button type="button" onClick={() => onChange([photo, ...photos.filter((item) => item !== photo)])} className="absolute left-0 bottom-0 min-h-11 px-1.5 flex items-end pb-1.5 cursor-pointer">
                <span className="px-2.5 py-1 rounded-full bg-white/95 text-slate-900 text-xs font-bold">ใช้เป็นปก</span>
              </button>
            )}
            <button type="button" aria-label={`ลบรูปที่ ${index + 1}`} onClick={() => { setProblem(null); onChange(photos.filter((item) => item !== photo)); }} className="absolute right-0 top-0 w-11 h-11 flex items-center justify-center cursor-pointer">
              <span className="w-7 h-7 rounded-full bg-slate-900/80 text-white flex items-center justify-center"><X className="w-4 h-4" aria-hidden="true" /></span>
            </button>
          </li>
        ))}
        {Array.from({ length: waiting }, (_, i) => (
          <li key={`wait-${i}`} className="aspect-square rounded-2xl bg-slate-100 flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-500" aria-label="กำลังอัปโหลด" /></li>
        ))}
        {waiting === 0 && photos.length < max && (
          <li className={photos.length === 0 ? 'col-span-full' : ''}>
            <label className={`flex flex-col items-center justify-center gap-1.5 w-full rounded-2xl border-2 border-dashed text-center cursor-pointer hover:bg-slate-50 focus-within:ring-2 focus-within:ring-[#2563EB] ${photos.length === 0 ? 'py-8' : 'aspect-square'} ${error ? 'border-rose-400' : 'border-slate-300'}`}>
              <ImagePlus className="w-6 h-6 text-slate-600" aria-hidden="true" />
              <span className="text-sm font-bold text-slate-800">{photos.length === 0 ? (max > 1 ? `เลือกรูป ได้ถึง ${max} รูป` : 'เลือกรูป') : 'เพิ่มรูป'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple={max > 1} className="sr-only" onChange={add} />
            </label>
          </li>
        )}
      </ul>
      {/* About the file just picked, not a missing answer: "ถัดไป" must not scroll back to it */}
      {problem && !error && <p role="alert" className="mt-1.5 text-xs font-bold text-rose-600">{problem}</p>}
    </Field>
  );
}
