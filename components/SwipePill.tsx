import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { SWIPE_AT } from '@/lib/swipe';

/** Comes in from the side the finger pulls from and says where the swipe goes; dark once letting go will go there */
export function SwipePill({ label, Icon, side, far, going = false }: { label: string; Icon: LucideIcon; side: 'left' | 'right'; far: number; going?: boolean }) {
  // In from off the screen to 12px inside it, in step with the finger
  const shown = Math.min(1, far / SWIPE_AT);
  const isLeft = side === 'left';
  return (
    <div
      aria-hidden="true"
      style={{ transform: `translate(${(isLeft ? -1 : 1) * (1 - shown) * 110}%, -50%)` }}
      className={`fixed top-1/2 z-50 pointer-events-none inline-flex items-center gap-1.5 h-11 px-4 rounded-full border text-sm font-semibold shadow-md transition-colors ${isLeft ? 'left-3' : 'right-3 flex-row-reverse'} ${
        far > SWIPE_AT ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700'
      } ${going ? 'animate-pulse' : ''}`}
    >
      <Icon className="w-4 h-4" />
      {label}
    </div>
  );
}
