'use client';

import React, { useState } from 'react';
import { Plus, Lightbulb } from 'lucide-react';
import { TEE_IDEAS, teeIdeaCover, type TeeIdea } from '@/data/teeIdeas';
import { optimizedImage } from '@/lib/optimizedImage';
import { ScrollRow } from '@/components/ScrollRow';
import { TeeIdeaPreview } from './TeeIdeaPreview';

/**
 * "ไอเดียตี้" on /community (owner 2026-11-24): instead of sample ตี้ with made-up people, a row of ideas that say
 * plainly they are ideas. "ใช้ไอเดียนี้" opens the create dialog filled in from it (data/teeIdeas.ts); the member picks
 * the day and the place. Open layout, one row that scrolls sideways at every width, with the shared floating arrows from iPad up.
 * Each card shows the cover the ตี้ gets when made from it, with a "ไอเดีย" tag so it never reads as a real ตี้, and
 * tapping the photo or "ดูตัวอย่าง" shows what the finished ตี้ page looks like (TeeIdeaPreview, owner 2026-12-01).
 */
/** `inSection`: placed inside a section that has its own heading (the landing's ตี้ row when none is open), so a
 * smaller heading that says why the ideas are there; `emptyTitle` names the place when a province has none */
export function TeeIdeaRail({ onPick, inSection = false, emptyTitle }: { onPick: (idea: TeeIdea) => void; inSection?: boolean; emptyTitle?: string }) {
  const [previewing, setPreviewing] = useState<TeeIdea | null>(null);
  const Heading = inSection ? 'h3' : 'h2';
  return (
    <section aria-labelledby="tee-ideas-title">
      <div className="flex items-baseline justify-between gap-3">
        <Heading id="tee-ideas-title" className={inSection ? 'text-base font-semibold text-slate-900' : 'text-lg font-bold text-slate-900'}>
          {inSection ? (emptyTitle ?? 'ยังไม่มีตี้เปิดอยู่ตอนนี้ เริ่มตี้แรกจากไอเดียนี้ได้เลย') : 'ไม่รู้จะตั้งตี้อะไร เริ่มจากไอเดียนี้ได้เลย'}
        </Heading>
      </div>
      <p className="mt-0.5 text-sm text-slate-600">ดูตัวอย่างว่าตี้จะออกมาแบบไหน หรือกดใช้ไอเดีย ฟอร์มจะกรอกไว้ให้ เหลือเลือกวันกับที่นัด</p>
      <ScrollRow as="ul" label="ไอเดียตี้" className="mt-3 flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-px-4 sm:scroll-px-0 -mx-4 px-4 sm:mx-0 sm:px-0 pb-1">
        {TEE_IDEAS.map((idea) => (
          <li key={idea.id} className="snap-start shrink-0 w-[200px] sm:w-[220px]">
            <div className="group h-full rounded-2xl bg-[#FFF4EE] overflow-hidden flex flex-col">
              <button
                type="button"
                onClick={() => setPreviewing(idea)}
                aria-label={`ดูตัวอย่างตี้ ${idea.title}`}
                className="text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB]"
              >
                <span data-row-photo className="relative block aspect-[4/3] overflow-hidden bg-slate-200">
                  {/* eslint-disable-next-line @next/next/no-img-element -- same cover the ตี้ gets, served small like the other row tiles */}
                  <img
                    src={optimizedImage(teeIdeaCover(idea), 384)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-slate-800 shadow-sm">
                    <Lightbulb className="h-3 w-3 text-[#C2410C]" strokeWidth={2.5} aria-hidden="true" />
                    ไอเดีย
                  </span>
                </span>
                <span className="flex flex-col gap-1 px-3.5 pt-3">
                  <span className="text-[15px] font-semibold leading-snug text-slate-900">{idea.title}</span>
                  <span className="text-[13px] text-slate-600">{idea.hint}</span>
                </span>
              </button>
              <div className="mt-auto flex items-center justify-between gap-2 px-3.5 pt-1 pb-1.5">
                <button
                  type="button"
                  onClick={() => onPick(idea)}
                  className="inline-flex min-h-10 items-center gap-1 text-[13px] font-semibold text-slate-900 whitespace-nowrap cursor-pointer hover:underline focus-visible:outline-none focus-visible:underline"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                  ใช้ไอเดียนี้
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewing(idea)}
                  className="inline-flex min-h-10 items-center text-[13px] font-medium text-slate-600 whitespace-nowrap cursor-pointer hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:underline"
                >
                  ดูตัวอย่าง
                </button>
              </div>
            </div>
          </li>
        ))}
      </ScrollRow>
      {previewing && (
        <TeeIdeaPreview
          idea={previewing}
          onClose={() => setPreviewing(null)}
          onUse={() => {
            const idea = previewing;
            setPreviewing(null);
            onPick(idea);
          }}
        />
      )}
    </section>
  );
}
