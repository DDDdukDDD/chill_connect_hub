'use client';
/* eslint-disable @next/next/no-img-element -- member avatars and room pictures load their small copies */

import React, { useState } from 'react';
import Link from 'next/link';
import { Users } from 'lucide-react';
import { ChatRoomView } from '@/components/chat/ChatRoomView';
import { nameInitial } from '@/lib/displayName';
import { avatarImage, optimizedImage } from '@/lib/optimizedImage';
import { useMemberSession } from '@/lib/useMemberSession';
import { unreadLabel, useChatInbox, type InboxRoom } from '@/lib/useChatInbox';

const SHOWN = 4;

function Face({ room }: { room: InboxRoom }) {
  if (room.kind === 'pair') {
    return room.avatar ? (
      <img src={avatarImage(room.avatar)} alt="" className="w-10 h-10 rounded-full object-cover bg-slate-100 shrink-0" />
    ) : (
      <span className="w-10 h-10 rounded-full bg-slate-200 text-slate-600 text-sm font-bold flex items-center justify-center shrink-0" aria-hidden="true">{nameInitial(room.title)}</span>
    );
  }
  return room.image ? (
    <img src={optimizedImage(room.image, 96)} alt="" className="w-10 h-10 rounded-xl object-cover bg-slate-100 shrink-0" />
  ) : (
    <span className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center shrink-0" aria-hidden="true">
      <Users className="w-5 h-5" />
    </span>
  );
}

/**
 * "แชต" in the wide home's right column (friend chat, owner 2026-12-01): the member's latest rooms, so they can answer a
 * friend without leaving the feed. A room opens as one small window in the corner (one at a time, to keep requests
 * low); nothing shows to a member with no chat yet, so a new member's column stays as it was.
 */
export function HomeChatBox() {
  const { member } = useMemberSession();
  const inbox = useChatInbox(member?.id);
  const [open, setOpen] = useState<InboxRoom | null>(null);
  const [minimized, setMinimized] = useState(false);
  if (!member || inbox.rooms.length === 0) return null;

  return (
    <>
      <section aria-labelledby="home-chat-title" className="mb-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="home-chat-title" className="text-base font-bold text-slate-900">แชต</h2>
          <Link href="/chat" className="text-[13px] font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline">ดูทั้งหมด</Link>
        </div>
        <ul className="mt-2 -mx-2">
          {inbox.rooms.slice(0, SHOWN).map((r) => (
            <li key={r.roomId}>
              <button
                type="button"
                onClick={() => {
                  setOpen(r);
                  setMinimized(false);
                }}
                className={`w-full flex items-center gap-3 px-2 py-2 rounded-2xl text-left cursor-pointer ${open?.roomId === r.roomId ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
              >
                <Face room={r} />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-sm ${r.unread ? 'font-bold' : 'font-semibold'} text-slate-900`}>{r.title}</span>
                  <span className={`block truncate text-xs ${r.unread ? 'font-medium text-slate-800' : 'text-slate-500'}`}>{r.lastText}</span>
                </span>
                {r.unread > 0 && (
                  <span className={`shrink-0 min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center ${r.muted ? 'bg-slate-200 text-slate-700' : 'bg-rose-600 text-white'}`}>
                    <span className="sr-only">ยังไม่อ่าน </span>
                    {unreadLabel(r.unread)}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {open && (
        <div
          role="dialog"
          aria-label={`แชตกับ ${open.title}`}
          className={`fixed right-6 bottom-0 z-[60] w-[360px] rounded-t-2xl border border-b-0 border-slate-300 bg-white shadow-2xl overflow-hidden ${minimized ? 'h-14' : 'h-[min(520px,calc(100dvh-6rem))]'}`}
        >
          <ChatRoomView
            key={open.roomId}
            roomId={open.roomId}
            variant="dock"
            title={open.title}
            onMinimize={() => setMinimized((m) => !m)}
            onClose={() => setOpen(null)}
          />
        </div>
      )}
    </>
  );
}
