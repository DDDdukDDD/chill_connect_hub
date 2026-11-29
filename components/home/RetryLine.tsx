'use client';

import { RotateCcw } from 'lucide-react';

/**
 * A load that failed (a weak phone signal is common): says so and offers ลองใหม่, instead of stopping quietly or
 * reading as "no posts yet". Used by the member home feed and its ค้นพบ grid.
 */
export function RetryLine({ onRetry, roomy = false }: { onRetry: () => void; /** The whole list failed, not only the next page */ roomy?: boolean }) {
  return (
    <div className={`flex flex-col items-center gap-3 text-center ${roomy ? 'py-10' : 'py-6'}`} role="alert">
      <p className="text-sm font-medium text-slate-500">เชื่อมต่อไม่ได้ ลองใหม่อีกครั้งนะ</p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-slate-100 px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-200"
      >
        <RotateCcw className="size-4" aria-hidden /> ลองใหม่
      </button>
    </div>
  );
}
