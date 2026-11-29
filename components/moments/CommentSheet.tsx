'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useDialogBehavior } from '@/components/auth/DialogShell';

const PHONE_QUERY = '(max-width: 639px)';
const CLOSE_DRAG = 90;

/** True on a phone-width screen; false on the server and on wider screens */
export function usePhoneWidth(): boolean {
  return useSyncExternalStore(
    (change) => {
      const list = window.matchMedia(PHONE_QUERY);
      list.addEventListener('change', change);
      return () => list.removeEventListener('change', change);
    },
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

/**
 * A post's comments on a phone (owner 2026-11-28, as IG and TikTok): a sheet about 75% high over the feed, so a long
 * thread never stretches the feed and the place in it is kept. The box sits on top of the keyboard; drag the top bar
 * down, tap outside or press X to close.
 */
export function CommentSheet({ count, onClose, children, composer }: { count: number; onClose: () => void; children: React.ReactNode; composer?: React.ReactNode }) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogBehavior(panelRef, onClose, { focusField: false });
  // The keyboard covers the bottom of the screen: lift the sheet by the part of the window it hides
  const [lift, setLift] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => setLift(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, []);
  const [drag, setDrag] = useState(0);
  const startY = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[100002] flex items-end bg-black/50" style={{ paddingBottom: lift }} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panelRef}
        data-dialog-shell
        role="dialog"
        aria-modal="true"
        aria-labelledby="comment-sheet-title"
        tabIndex={-1}
        className={`flex w-full flex-col rounded-t-[28px] bg-white focus:outline-hidden ${dragging ? '' : 'transition-transform duration-200'}`}
        style={{ height: lift ? `calc(100dvh - ${lift}px - 3rem)` : '75dvh', transform: `translateY(${drag}px)` }}
      >
        <header
          className="touch-none border-b border-slate-100 px-5 pb-3 pt-2"
          onTouchStart={(e) => {
            startY.current = e.touches[0].clientY;
            setDragging(true);
          }}
          onTouchMove={(e) => startY.current !== null && setDrag(Math.max(0, e.touches[0].clientY - startY.current))}
          onTouchEnd={() => {
            startY.current = null;
            setDragging(false);
            if (drag > CLOSE_DRAG) onClose();
            else setDrag(0);
          }}
          // iOS cuts a drag short (a notice, a call): the sheet springs back instead of staying halfway down
          onTouchCancel={() => {
            startY.current = null;
            setDragging(false);
            setDrag(0);
          }}
        >
          <span aria-hidden className="mx-auto mb-2 block h-1 w-10 rounded-full bg-slate-300" />
          <div className="flex items-center justify-between gap-3">
            <h2 id="comment-sheet-title" className="text-base font-bold text-slate-900">
              ความคิดเห็น {count > 0 && <span className="font-medium tabular-nums text-slate-500">{count.toLocaleString()}</span>}
            </h2>
            <button type="button" onClick={onClose} aria-label="ปิด" className="flex size-10 cursor-pointer items-center justify-center rounded-full text-slate-600 hover:bg-slate-100">
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">{children}</div>
        {composer && <div className="border-t border-slate-100 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">{composer}</div>}
      </div>
    </div>,
    document.body,
  );
}
