'use client';

import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDialogBehavior } from '@/components/auth/DialogShell';
import { ChatRoomView } from '@/components/chat/ChatRoomView';
import { EventItem } from '@/data/mockData';

interface GroupChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The event whose participants are chatting */
  event: EventItem | null;
  /** A fair meet-up group (grp_…), a plan's room or a two-person room instead of the whole event */
  roomId?: string;
  roomTitle?: string;
  /** The line under the title, in place of the room's own */
  subtitle?: string;
  /** Pinned above the messages, like the plan card of a "ไปกัน" chat (components/myhub/FriendPlans.tsx) */
  header?: React.ReactNode;
  /** Words for a room with no messages yet */
  emptyText?: string;
  /** Typed in the box when the chat opens, for the member to change and send ("เราสะดวก …" after marking free days) */
  draft?: string;
}

/**
 * A chat room as a window over the page it was opened from (a ตี้'s page, My Hub's plans). The room itself is the shared
 * LINE-style view (components/chat/ChatRoomView.tsx), the same one /chat shows full screen (friend chat 2026-12-01).
 */
export const GroupChatModal: React.FC<GroupChatModalProps> = ({ isOpen, onClose, event, roomId, roomTitle, subtitle, header, emptyText, draft }) => {
  const room = roomId || event?.id || '';
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogBehavior(panelRef, onClose, { active: Boolean(isOpen && room), focusField: false });
  if (!isOpen || !room) return null;

  // Through a portal: a parent with backdrop-filter (the top bar) would otherwise hold the fixed window inside its own
  // box, pushing it off the screen with no way to close it (owner 2026-11-12)
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-5 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        ref={panelRef}
        data-dialog-shell
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="group-chat-title"
        className="focus:outline-hidden w-full sm:max-w-lg h-[88dvh] sm:h-[78vh] flex flex-col rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/90 overflow-hidden bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <ChatRoomView
          roomId={room}
          variant="modal"
          title={roomTitle || event?.title}
          subtitle={subtitle}
          header={header}
          emptyText={emptyText}
          draft={draft}
          onClose={onClose}
          titleId="group-chat-title"
        />
      </div>
    </div>,
    document.body,
  );
};
