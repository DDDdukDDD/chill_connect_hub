import React from 'react';
import { DiscoverSkeleton, TilesSkeleton } from '@/components/discover/DiscoverSkeleton';

const BAR = 'rounded-full bg-slate-100 animate-pulse';
const BLOCK = 'bg-slate-100 animate-pulse';

/** หน้าหลัก in grey: the row of Circles, then posts (a face and name, a photo, a line) */
export function HomeSkeleton() {
  return (
    <div className="mx-auto max-w-xl space-y-6" aria-hidden="true">
      <div className="flex gap-3 overflow-hidden">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex shrink-0 flex-col items-center gap-1.5">
            <div className={`h-16 w-16 rounded-full ${BLOCK}`} />
            <div className={`h-3 w-12 ${BAR}`} />
          </div>
        ))}
      </div>
      {Array.from({ length: 2 }).map((_, i) => (
        <div key={i} className="space-y-3">
          <div className="flex items-center gap-3">
            <div className={`h-10 w-10 rounded-full ${BLOCK}`} />
            <div className={`h-4 w-32 ${BAR}`} />
          </div>
          <div className={`aspect-[4/5] rounded-3xl ${BLOCK}`} />
          <div className={`h-4 w-3/4 ${BAR}`} />
        </div>
      ))}
    </div>
  );
}

/** A profile in grey: the face, name and counts, the tab row, a grid of moments */
export function ProfileSkeleton() {
  return (
    <div className="space-y-5" aria-hidden="true">
      <div className="flex items-center gap-4">
        <div className={`h-20 w-20 shrink-0 rounded-full ${BLOCK}`} />
        <div className="flex-1 space-y-2.5">
          <div className={`h-5 w-2/5 ${BAR}`} />
          <div className={`h-4 w-3/5 ${BAR}`} />
        </div>
      </div>
      <div className={`h-4 w-4/5 ${BAR}`} />
      <div className="flex gap-6 border-b border-slate-200 pb-2.5">
        {[64, 48, 72].map((w) => (
          <div key={w} className={`h-4 ${BAR}`} style={{ width: w }} />
        ))}
      </div>
      <MomentGridSkeleton />
    </div>
  );
}

/** Square moments, three to a row, as on a profile's tab */
export function MomentGridSkeleton() {
  return (
    <div className="grid grid-cols-3 gap-1" aria-hidden="true">
      {Array.from({ length: 9 }).map((_, i) => (
        <div key={i} className={`aspect-square rounded-md ${BLOCK}`} />
      ))}
    </div>
  );
}

/** A title, a row of pills and stacked cards: มายฮับ, ชาเลนจ์ and แลกของรางวัล have this shape */
function ListPageSkeleton({ tiles = false }: { tiles?: boolean }) {
  return (
    <div className="space-y-5" aria-hidden="true">
      <div className={`h-7 w-1/2 max-w-xs ${BAR}`} />
      <div className="flex gap-2 overflow-hidden">
        {[88, 72, 104, 80].map((w) => (
          <div key={w} className={`h-9 shrink-0 ${BAR}`} style={{ width: w }} />
        ))}
      </div>
      {tiles ? (
        <TilesSkeleton />
      ) : (
        Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className={`h-16 w-16 shrink-0 rounded-2xl ${BLOCK}`} />
            <div className="flex-1 space-y-2">
              <div className={`h-4 w-3/4 ${BAR}`} />
              <div className={`h-3 w-1/2 ${BAR}`} />
            </div>
          </div>
        ))
      )}
    </div>
  );
}

/**
 * The page at `path` in grey, for what comes into sight as a page slides (PageSwipe, BackSwipe): close enough to the
 * real one that the swipe feels like going somewhere, not into an empty screen. null: plain grey.
 */
export function skeletonFor(path: string): React.ReactNode {
  if (path === '/') return <HomeSkeleton />;
  if (path === '/profile' || path.startsWith('/profile?')) return <ProfileSkeleton />;
  if (path === '/myhub') return <ListPageSkeleton />;
  if (path === '/challenges' || path === '/rewards') return <ListPageSkeleton tiles />;
  if (path === '/this-week') return <DiscoverSkeleton kind="week" />;
  if (path === '/community' || path === '/events' || path === '/spots') return <TilesSkeleton />;
  if (path === '/moments' || path.startsWith('/moments/tag/')) return <MomentGridSkeleton />;
  return null;
}
