'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { MobileNav } from '@/components/MobileNav';
import { DetailLoading } from '@/components/detail/DetailLoading';
import { DiscoverSkeleton } from '@/components/discover/DiscoverSkeleton';
import { StillPillarTabs } from '@/components/discover/PillarTabs';
import { useAuth } from '@/lib/useAuth';
import type { DiscoverKind } from '@/lib/discoverMatch';

const noop = () => {};

/**
 * What a ค้นพบ tab shows the moment it is tapped, while its server page renders (app/{community,events,spots}/loading.tsx):
 * the real top bar and tab row with the new tab already marked, then grey tiles in the page's own grid. Without it the
 * old page stayed frozen until the new one arrived, which felt slow on phones (2026-10-28).
 */
export function DiscoverLoading({ kind }: { kind: DiscoverKind }) {
  const { isLoggedIn, isAuthReady } = useAuth();
  // A detail page opened before its own loading screen has arrived: the router shows this one, the list's
  const isDetail = (usePathname() ?? '').split('/').length > 2;
  if (isDetail) return <DetailLoading />;

  return (
    <div className="min-h-screen bg-white text-[#1E293B] flex flex-col font-sans">
      <Navbar activeTab="explore" setActiveTab={noop} isLoggedIn={isLoggedIn} isAuthReady={isAuthReady} />

      <main className="flex-1 max-w-7xl 2xl:max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-28 xl:pb-12 space-y-3 sm:space-y-4" aria-busy="true">
        <div className="md:hidden h-11 rounded-full border border-slate-200 bg-white" />
        <StillPillarTabs current={kind} />
        <DiscoverSkeleton kind={kind} />
      </main>

      <MobileNav activeTab="explore" setActiveTab={noop} />
    </div>
  );
}
