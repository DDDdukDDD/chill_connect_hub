'use client';

import React, { useId } from 'react';
import { CalendarDays, Clock, MapPin, Users, Wallet, CalendarX, Eye, Video } from 'lucide-react';
import { teeIdeaCover, teeIdeaDescription, type TeeIdea, type TeeCancelPolicy } from '@/data/teeIdeas';
import { DialogShell, dialogButton } from '@/components/auth/DialogShell';
import { ItineraryList } from '@/components/detail/DetailHero';
import { renderDescriptionContent } from '@/components/RichTextEditor';
import { optimizedImage } from '@/lib/optimizedImage';

/** Same words as the create form's cancellation choices */
const CANCEL_LABEL: Record<TeeCancelPolicy, string> = {
  free_anytime: 'ยกเลิกได้ตลอด',
  free_24h: 'ยกเลิกได้ก่อน 24 ชั่วโมง',
  free_48h: 'ยกเลิกได้ก่อน 48 ชั่วโมง',
  chat_notice: 'แจ้งในแชตกลุ่มก่อน',
};

const PLATFORM_LABEL: Record<NonNullable<TeeIdea['online']>, string> = { google_meet: 'Google Meet', discord: 'Discord', zoom: 'Zoom' };

/**
 * "ดูตัวอย่าง" of a ไอเดียตี้ (owner 2026-12-01): the ตี้ page a member gets once they make it from the idea, with the
 * same parts as the real page (facts, plan and meeting point, description, what to bring), so a first visitor sees
 * the picture before anyone has made one and sees what a well-written ตี้ looks like. It says plainly that it is an
 * example: the host is "คุณ" (the member who would make it), no made-up people or join counts, the place is marked
 * "เช่น", and the only action is to use the idea.
 */
export function TeeIdeaPreview({ idea, onClose, onUse }: { idea: TeeIdea; onClose: () => void; onUse: () => void }) {
  const titleId = useId();
  const when = idea.hint.split(' · ')[0].replace(/^ออนไลน์s*/, '');
  const facts: Array<{ icon: typeof Clock; label: string; value: string }> = [
    { icon: CalendarDays, label: 'วัน', value: `${when} (เลือกวันเองตอนตั้งตี้)` },
    { icon: Clock, label: 'เวลา', value: `${idea.startTime}–${idea.endTime} น.` },
    idea.online
      ? { icon: Video, label: 'สถานที่', value: `ออนไลน์ ผ่าน ${PLATFORM_LABEL[idea.online]} (ส่งลิงก์ในแชตกลุ่ม)` }
      : { icon: MapPin, label: 'สถานที่', value: `เช่น ${idea.examplePlace}` },
    { icon: Users, label: 'จำนวน', value: `รับได้ ${idea.maxParticipants} คน` },
    { icon: Wallet, label: 'ค่าใช้จ่าย', value: idea.priceText ?? 'ฟรี' },
    { icon: CalendarX, label: 'การยกเลิก', value: CANCEL_LABEL[idea.cancellationPolicy] },
  ];
  const tags = [!idea.online && 'มาคนเดียวได้', idea.online && 'ออนไลน์', idea.beginnerFriendly && 'มือใหม่มาได้', idea.introvertFriendly && 'สายอินโทรเวิร์ตมาได้', idea.petFriendly && 'พาสัตว์เลี้ยงมาได้'].filter(Boolean) as string[];

  return (
    <DialogShell onClose={onClose} labelledBy={titleId} bare>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {/* The card's own 4:3 framing, so the photo looks the same as on the card */}
        <div className="relative aspect-[4/3] bg-slate-200">
          {/* eslint-disable-next-line @next/next/no-img-element -- the same cover the ตี้ gets */}
          <img src={optimizedImage(teeIdeaCover(idea), 828)} alt="" className="h-full w-full object-cover" />
          <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-sm">
            <Eye className="h-3.5 w-3.5 text-[#C2410C]" strokeWidth={2.5} aria-hidden="true" />
            ตัวอย่างตี้
          </span>
        </div>

        <div className="px-5 sm:px-8 pt-5 pb-6 space-y-7">
          <div>
            <h2 id={titleId} className="text-xl sm:text-2xl font-bold leading-snug text-slate-900">{idea.title}</h2>
            <p className="mt-1 text-sm text-slate-600">ตั้งโดย คุณ</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {tags.map((tag) => (
                <li key={tag} className="rounded-full bg-[#FFF4EE] px-3 py-1 text-[13px] font-medium text-[#C2410C]">{tag}</li>
              ))}
            </ul>
            <dl className="mt-4 grid gap-2.5">
              {facts.map(({ icon: Icon, label, value }) => (
                <div key={label} className="flex items-start gap-3 text-[15px]">
                  <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[#C2410C]" aria-hidden="true" />
                  <dt className="sr-only">{label}</dt>
                  <dd className="text-slate-800">{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <ItineraryList items={idea.itinerary} meetingPoint={idea.exampleMeetingPoint ? `เช่น ${idea.exampleMeetingPoint}` : undefined} />

          <section>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">รายละเอียด</h2>
            <div className="mt-3 text-[15px] leading-relaxed text-slate-700">{renderDescriptionContent(teeIdeaDescription(idea))}</div>
          </section>

          {idea.whatToBring.length > 0 && (
            <section>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">สิ่งที่ควรเตรียม</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {idea.whatToBring.map((item) => (
                  <li key={item} className="rounded-full bg-slate-100 px-3 py-1.5 text-[13px] text-slate-700">{item}</li>
                ))}
              </ul>
            </section>
          )}

          <p className="rounded-2xl bg-[#FFF4EE] px-4 py-3 text-sm text-slate-700">
            นี่คือหน้าตาตี้ที่คุณจะได้ ยังไม่มีตี้นี้จริง กดใช้ไอเดียนี้ ฟอร์มจะกรอกทุกอย่างไว้ให้ เหลือเลือก{idea.online ? 'วัน แล้วส่งลิงก์ห้องในแชตกลุ่ม' : 'วัน สถานที่ และจุดนัด'} แก้ได้ทุกอย่าง
          </p>
        </div>
      </div>

      <div className="shrink-0 border-t border-slate-100 px-5 sm:px-8 py-4 grid grid-cols-2 gap-3">
        <button type="button" onClick={onClose} className={dialogButton.quiet}>ปิด</button>
        <button type="button" onClick={onUse} className={dialogButton.primary}>ใช้ไอเดียนี้</button>
      </div>
    </DialogShell>
  );
}
