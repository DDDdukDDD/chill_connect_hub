'use client';

import { optimizedImage } from '@/lib/optimizedImage';
import React from 'react';
import Link from 'next/link';
import {
  Bookmark,
  Star,
} from 'lucide-react';
import { LifestyleSpotItem } from '@/data/spotsData';

/** Whether the source says what it costs; an empty or "ไม่ระบุ" price shows no badge, never a guessed "เข้าฟรี" */
export const hasSpotPrice = (price?: string | null): price is string => Boolean(price?.trim()) && !/ไม่ระบุ|ไม่ทราบ/.test(price!);

/**
 * Formats lengthy spot price details into a clean, compact badge string for card views.
 * Show it only when hasSpotPrice(price) (FLOW_REVIEW 6.1).
 */
export function formatSpotBadgePrice(price: string | undefined | null): string {
  if (!hasSpotPrice(price)) return '';
  const clean = price.trim();

  // 1. Check if free
  if (clean.startsWith('เข้าฟรี') || clean === 'ฟรี') {
    return 'เข้าฟรี';
  }
  if (clean.startsWith('คนไทยเข้าฟรี')) {
    return 'คนไทยฟรี';
  }
  if (clean.includes('เข้าฟรี') && !clean.includes('฿') && !clean.includes('บาท')) {
    return 'เข้าฟรี';
  }

  // 2. Remove parenthetical remarks like (เช่าเรือ...), (ต่างชาติ...), (กางเต็นท์...)
  const basePrice = clean.replace(/\s*\([^)]*\)/g, '').trim();

  // 3. Extract numbers for concise display
  const numberMatches = basePrice.match(/\d[\d,]*/g);

  if (numberMatches && numberMatches.length > 0) {
    const nums = numberMatches
      .map(n => parseInt(n.replace(/,/g, ''), 10))
      .filter(n => !isNaN(n) && n > 0 && n < 10000);

    if (nums.length >= 2 && (basePrice.includes('/') || basePrice.includes('-') || basePrice.includes('ถึง') || basePrice.includes(','))) {
      const primaryNums = nums.slice(0, 2);
      const min = Math.min(...primaryNums);
      const max = Math.max(...primaryNums);
      if (min === max) return `฿${min}`;
      return `฿${min} - ฿${max}`;
    }

    if (nums.length >= 1) {
      return `฿${nums[0]}`;
    }
  }

  if (basePrice.length > 12) {
    return basePrice.slice(0, 10) + '...';
  }
  return basePrice || 'มีค่าเข้า';
}

interface SpotCardProps {
  spot: LifestyleSpotItem;
  onSelect?: (spot: LifestyleSpotItem) => void;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  isJoined?: boolean;
}

export const SpotCard: React.FC<SpotCardProps> = ({
  spot,
  onSelect,
  isFavorite,
  onToggleFavorite,
  isJoined = false,
}) => {
  return (
    <Link
      href={`/spots/${encodeURIComponent(spot.id)}`}
      prefetch={false}
      id={`spot-${spot.id}`}
      onClick={() => {
        if (typeof window !== 'undefined') {
          try {
            sessionStorage.setItem('chill_last_viewed_spot', spot.id);
            sessionStorage.setItem('chill_active_tab', 'spots');
          } catch (e) {}
        }
        if (onSelect) onSelect(spot);
      }}
      className={`group bg-white rounded-2xl transition-all duration-300 flex flex-col justify-between overflow-hidden cursor-pointer relative ${
        isJoined
          ? 'border-2 border-[#4A7C59] ring-2 ring-[#4A7C59]/30 shadow-md'
          : isFavorite
          ? 'border-2 border-[#4A7C59] ring-2 ring-[#4A7C59]/30 shadow-md'
          : 'border border-slate-200/70 hover:border-slate-300 shadow-sm hover:shadow-md'
      }`}
    >
      {/* Image */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 shrink-0">
        <img
          src={optimizedImage(spot.image, 384)}
          alt={spot.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
          loading="lazy"
        />

        {/* Subtle Bottom Gradient */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent opacity-60" />

        {/* Top Badges (Distance only if applicable) */}
        <div className="absolute top-2.5 left-2.5 right-11 flex items-center gap-1.5 flex-wrap z-10">
          {(spot as any).distanceKm !== undefined && (
            <span className="text-[11px] font-semibold bg-slate-900/80 backdrop-blur-md text-white px-2.5 py-0.5 rounded-full shadow-2xs">
              {((spot as any).distanceKm).toFixed(1)} กม.
            </span>
          )}
        </div>

        {/* Favorite / Travel Scrapbook Button */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onToggleFavorite(spot.id);
          }}
          className={`absolute top-2.5 right-2.5 w-8 h-8 after:absolute after:-inset-1.5 after:content-[''] rounded-full shadow-xs flex items-center justify-center hover:scale-110 active:scale-95 transition-all z-20 cursor-pointer ${
            isFavorite
              ? 'bg-[#4A7C59] text-white shadow-md shadow-[#4A7C59]/30 ring-1 ring-white/30'
              : 'bg-white/90 backdrop-blur-md text-slate-500 hover:text-[#4A7C59]'
          }`}
          title={isFavorite ? 'นำออกจากสมุดท่องเที่ยว' : 'บันทึกลงสมุดท่องเที่ยว'}
        >
          <Bookmark
            className={`w-4 h-4 transition-colors ${
              isFavorite ? 'fill-white text-white' : ''
            }`}
          />
        </button>

        {/* Rating (hidden when the spot has no real rating) */}
        {spot.rating > 0 && (
          <div className="absolute bottom-2 right-2.5 flex items-center gap-1 text-white z-10">
            <span className="text-[11px] font-bold bg-black/60 backdrop-blur-md text-white px-2 py-0.5 rounded-full flex items-center gap-1">
              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
              <span>{spot.rating}</span>
            </span>
          </div>
        )}
      </div>

      {/* Body */}
      <div className="p-3.5 flex flex-col justify-between flex-1 gap-2">
        <div className="space-y-1.5">
          {/* Title & Price Header */}
          <div className="flex items-start justify-between gap-2">
            <h3 
              className="font-bold text-[13px] sm:text-sm text-slate-900 line-clamp-2 min-h-[2.5rem] sm:min-h-[2.6rem] group-hover:text-[#4A7C59] transition-colors leading-[1.3] tracking-tight flex-1"
              title={spot.title}
            >
              {spot.title}
            </h3>
            {hasSpotPrice(spot.price) && (
              <span
                className={`text-[11px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0 self-start ${
                  spot.price.includes('ฟรี')
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {formatSpotBadgePrice(spot.price)}
              </span>
            )}
          </div>

          {/* Clean Editorial Meta Info */}
          <div className="text-xs text-slate-500 pt-0.5 space-y-0.5">
            <p className="truncate text-[11px] sm:text-xs font-medium text-slate-600">
              {spot.district}, {spot.province}
            </p>
            <p className="truncate text-[11px] sm:text-xs text-slate-500">
              {spot.openHours}
            </p>
          </div>
        </div>
      </div>
    </Link>
  );
};

export const SpotCardSkeleton: React.FC = () => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden flex flex-col justify-between shadow-2xs animate-pulse">
      <div className="aspect-[4/3] w-full bg-slate-200 shrink-0" />
      <div className="p-3.5 flex flex-col justify-between flex-1 gap-2">
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="h-4 bg-slate-200 rounded-md w-3/4" />
            <div className="h-4 bg-slate-100 rounded-md w-12 shrink-0" />
          </div>
          <div className="h-3 bg-slate-200/70 rounded w-1/2" />
          <div className="h-3 bg-slate-100 rounded w-2/3" />
        </div>
      </div>
    </div>
  );
};
