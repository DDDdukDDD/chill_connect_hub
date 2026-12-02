'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { useMemberSession } from '@/lib/useMemberSession';
import { useChatInbox } from '@/lib/useChatInbox';

/**
 * "แชต" in the top bar (owner 2026-11-12; friend chat 2026-12-01): always there for a member, beside the bell, so the
 * feed and the chat are one tap apart. It opens /chat, every room in one list like LINE's; the count is new messages
 * from others in rooms that are not muted. Older links with ?chat=<roomId> (notices sent before /chat) go to the room.
 */
export function ChatInbox() {
  const router = useRouter();
  const { member } = useMemberSession();
  const memberId = member?.id;
  const inbox = useChatInbox(memberId, true);

  useEffect(() => {
    if (!memberId) return;
    const params = new URL(window.location.href).searchParams;
    const asked = params.has('plan') ? null : params.get('chat');
    if (asked) router.replace(`/chat/${encodeURIComponent(asked)}`);
  }, [memberId, router]);

  if (!memberId) return null;

  return (
    <Link
      href="/chat"
      className="relative shrink-0 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center transition-colors"
      aria-label={inbox.unread > 0 ? `แชต มีข้อความใหม่ ${inbox.unread} ข้อความ` : 'แชต'}
      title="แชต"
    >
      <MessageCircle className="w-[18px] h-[18px]" aria-hidden="true" />
      {inbox.unread > 0 && (
        <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center ring-2 ring-white">
          {inbox.unread > 9 ? '9+' : inbox.unread}
        </span>
      )}
    </Link>
  );
}
