import React from 'react';
import type { DiscoverKind } from '@/lib/discoverMatch';

const BAR = 'rounded-full bg-slate-100 animate-pulse';

/** Grey ตี้, อีเวนต์ and place tiles: a square photo and two short lines, in the 2 / 3 / 4 / 6 grid of the กิจกรรม pages */
export function TilesSkeleton({ dated = false }: { dated?: boolean }) {
  return (
    <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 sm:gap-x-6 gap-y-6 sm:gap-y-8 pt-1">
      {Array.from({ length: 12 }).map((_, i) => (
        <li key={i}>
          {dated && <div className={`mb-2 h-4 w-3/5 ${BAR}`} />}
          <div className="aspect-square rounded-3xl bg-slate-100 animate-pulse" />
          <div className={`mt-3 h-4 w-4/5 ${BAR}`} />
          <div className={`mt-2 h-3 w-3/5 ${BAR}`} />
        </li>
      ))}
    </ul>
  );
}

/**
 * What lies under the กิจกรรม tabs, in grey: while a tab's page loads (DiscoverLoading) and as the tab that comes in
 * beside the finger (PillarTabs). Same rows and heights as the pages, so nothing jumps when the real one takes over.
 */
export function DiscoverSkeleton({ kind }: { kind: DiscoverKind | 'week' }) {
  return (
    <div className="space-y-4 sm:space-y-6" aria-hidden="true">
      <div className={`max-sm:hidden h-9 w-2/3 max-w-md ${BAR}`} />
      <div className="flex gap-2 overflow-hidden">
        {[96, 80, 112].map((w) => (
          <div key={w} className={`h-9 shrink-0 ${BAR}`} style={{ width: w }} />
        ))}
      </div>
      {kind !== 'week' && (
        <div className="flex gap-6 overflow-hidden border-b border-slate-200 px-2.5 pt-3 pb-2.5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex flex-col items-center gap-2 shrink-0">
              <div className="w-6 h-6 rounded-lg bg-slate-100 animate-pulse" />
              <div className={`h-3 w-14 ${BAR}`} />
            </div>
          ))}
        </div>
      )}
      <TilesSkeleton dated={kind === 'week'} />
    </div>
  );
}
