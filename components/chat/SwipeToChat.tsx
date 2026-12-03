'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ChatRoomView } from '@/components/chat/ChatRoomView';
import { ChatList, NewChatButton, NewChatSheet } from '@/components/chat/ChatScreen';
import { useMemberSession } from '@/lib/useMemberSession';
import { isStoreApp } from '@/lib/appClient';
import { useChatInbox } from '@/lib/useChatInbox';
import { SwipeBack } from '@/components/chat/SwipeBack';
import { fingerSpeed, scrollsSideways, SWIPE_EDGE, SWIPE_LOCK, swipeDone } from '@/lib/swipe';

/** The panel's slide, in step with duration-200 below */
const SLIDE_MS = 200;
/** How dark home gets behind the panel */
const DIM = 0.3;

/**
 * Swipe the home feed to the left to open the chats, as in IG (friend chat round 2, owner 2026-12-01). The list slides
 * in over home, so the feed underneath keeps its place; back (the arrow or the phone's back) slides it away. A room opens inside the same panel. Phones only: wide screens have the chat box beside the feed.
 * Swiping the list to the right goes back to the feed too (owner 2026-12-02); an open "ลบ" on a row closes first. The
 * same swipe in a room goes back to the list, which stays drawn underneath (SwipeBack).
 * A swipe that starts on anything that scrolls sideways, or at the very left edge, is left alone.
 */
export function SwipeToChat() {
  const { member } = useMemberSession();
  const inbox = useChatInbox(member?.id);
  const [open, setOpen] = useState(false);
  const [room, setRoom] = useState<{ roomId: string; title?: string } | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [newChat, setNewChat] = useState(false);
  const start = useRef<{ x: number; y: number; axis?: 'x' | 'y'; skip: boolean } | null>(null);
  // Sliding away: the list stays drawn until it is off the screen
  const [closing, setClosing] = useState(false);
  const openRef = useRef(false);
  const roomRef = useRef(false);

  useEffect(() => {
    openRef.current = open;
    roomRef.current = Boolean(room);
  }, [open, room]);

  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => setClosing(false), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [closing]);

  // The phone's back closes the room, then the panel (each step is a history entry)
  useEffect(() => {
    const onPop = () => {
      const step = (window.history.state as { chatPanel?: 'list' | 'room' } | null)?.chatPanel;
      if (step === 'list') setRoom(null);
      else if (!step) {
        if (openRef.current) setClosing(true);
        setRoom(null);
        setOpen(false);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // The page under the panel does not scroll while it is open
  useEffect(() => {
    if (!open) return;
    const before = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = before;
    };
  }, [open]);

  useEffect(() => {
    if (!member) return;
    const phone = window.matchMedia('(max-width: 1023px)');
    const speed = fingerSpeed();
    const onStart = (e: TouchEvent) => {
      if (!phone.matches || roomRef.current || e.touches.length !== 1) return (start.current = null);
      const t = e.touches[0];
      // The iPhone app has no back of its own at the edge, so there the edge counts
      const atEdge = t.clientX < SWIPE_EDGE && !(openRef.current && isStoreApp());
      // Open, the panel is itself a dialog: only one on top of it (ทักเพื่อน, ลบแชต) or a row showing "ลบ" keeps the swipe
      const inTheWay = openRef.current ? '[data-dialog-shell], [data-chat-row-open]' : '[role="dialog"], [data-dialog-shell]';
      const skip = atEdge || scrollsSideways(e.target) || Boolean(document.querySelector(inTheWay));
      start.current = { x: t.clientX, y: t.clientY, skip };
      speed.add(e);
    };
    const onMove = (e: TouchEvent) => {
      const s = start.current;
      if (!s || s.skip) return;
      speed.add(e);
      const dx = e.touches[0].clientX - s.x;
      const dy = e.touches[0].clientY - s.y;
      if (!s.axis && (Math.abs(dx) > SWIPE_LOCK || Math.abs(dy) > SWIPE_LOCK)) s.axis = Math.abs(dx) > Math.abs(dy) * 1.5 && (openRef.current ? dx > 0 : dx < 0) ? 'x' : 'y';
      if (s.axis === 'x') setDrag(openRef.current ? Math.max(0, dx) : Math.min(0, dx));
    };
    const onEnd = (e: TouchEvent) => {
      const s = start.current;
      start.current = null;
      if (!s || s.skip || s.axis !== 'x') return setDrag(null);
      const dx = e.changedTouches[0].clientX - s.x;
      const fast = speed.at(e).x;
      const letGo = e.type === 'touchend';
      setDrag(null);
      if (openRef.current) {
        // Slide away at once; the history step follows (the same one the arrow and the phone's back use)
        if (letGo && swipeDone(dx, fast) && (window.history.state as { chatPanel?: string } | null)?.chatPanel === 'list') {
          setClosing(true);
          setOpen(false);
          window.history.back();
        }
        return;
      }
      // Not far enough: it slides back out rather than vanishing
      if (!letGo || !swipeDone(-dx, -fast)) return setClosing(true);
      window.history.pushState({ ...(window.history.state ?? {}), chatPanel: 'list' }, '');
      setClosing(false);
      setOpen(true);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [member]);

  if (!member) return null;

  const close = () => window.history.back();
  const openRoom = (roomId: string) => {
    window.history.pushState({ ...(window.history.state ?? {}), chatPanel: 'room' }, '');
    setRoom({ roomId, title: inbox.rooms.find((r) => r.roomId === roomId)?.title });
  };
  // While dragging, the panel follows the finger, in from the right edge or back out to it
  const offset = drag !== null ? (open ? `${drag}px` : `calc(100% + ${drag}px)`) : open ? '0px' : '100%';
  const visible = open || closing || drag !== null;
  // How much of the panel is in, for the shade over home
  const dragShare = drag === null ? 0 : Math.min(1, Math.abs(drag) / window.innerWidth);
  const share = drag === null ? (open ? 1 : 0) : open ? 1 - dragShare : dragShare;
  const slide = drag !== null ? '' : 'duration-200 ease-out';

  return (
    <>
      {visible && <div aria-hidden="true" style={{ opacity: share * DIM }} className={`lg:hidden fixed inset-0 z-[55] bg-black pointer-events-none transition-opacity ${slide || 'transition-none'}`} />}
      {visible && (
        <div
          role={open ? 'dialog' : undefined}
          aria-modal={open ? true : undefined}
          aria-label="แชต"
          style={{ transform: `translateX(${offset})` }}
          className={`lg:hidden fixed inset-0 z-[55] bg-white shadow-2xl touch-pan-y ${slide && `transition-transform ${slide}`} ${open ? '' : 'pointer-events-none'}`}
        >
          {/* The list keeps its place under an open room */}
          <div inert={Boolean(room)} className="h-full flex flex-col pt-[env(safe-area-inset-top)]">
            <div className="flex items-center gap-1 px-2 h-14 shrink-0 border-b border-slate-100">
              <button type="button" onClick={close} aria-label="กลับหน้าหลัก" className="w-11 h-11 rounded-full hover:bg-slate-100 text-slate-800 flex items-center justify-center cursor-pointer">
                <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              </button>
              <h2 className="flex-1 pl-2 text-xl font-bold text-slate-900">แชต</h2>
              <NewChatButton onClick={() => setNewChat(true)} />
            </div>
            <div className="flex-1 min-h-0 pt-2">
              <ChatList rooms={inbox.rooms} loaded={inbox.loaded} onOpen={openRoom} onNew={() => setNewChat(true)} />
            </div>
          </div>
          {room && (
            <SwipeBack key={room.roomId} onBack={close} className="absolute inset-0 bg-white pt-[env(safe-area-inset-top)]">
              <ChatRoomView roomId={room.roomId} variant="page" title={room.title} onBack={close} backLabel="กลับรายการแชต" />
            </SwipeBack>
          )}
        </div>
      )}
      {newChat && (
        <NewChatSheet
          onClose={() => setNewChat(false)}
          onOpen={(id) => {
            setNewChat(false);
            openRoom(id);
          }}
        />
      )}
    </>
  );
}
