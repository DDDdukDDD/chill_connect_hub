// lib/eventImageResolver.ts
import { EventItem } from '@/data/mockData';
import { eventOrigin } from './contentOrigin';

/**
 * Local square (1000x1000 WebP) default covers for every community meetup category (`MASTER_COMMUNITY_LIFESTYLE_CATEGORIES`).
 * Stored in `public/images/community/<id>.webp` so covers load fast from our own domain and match each activity.
 */
export const DEFAULT_COMMUNITY_COVER = '/images/community/default_general.webp';

export const COMMUNITY_CATEGORY_COVERS: Record<string, string> = {
  cafe_social: '/images/community/cafe_social.webp',
  food_hunt: '/images/community/food_hunt.webp',
  movies_music: '/images/community/movies_music.webp',
  running_fitness: '/images/community/running_fitness.webp',
  bars_nightlife: '/images/community/bars_nightlife.webp',
  boardgames_party: '/images/community/boardgames_party.webp',
  travel_outdoor: '/images/community/travel_outdoor.webp',
  sports_club: '/images/community/sports_club.webp',
  photo_content: '/images/community/photo_content.webp',
  gaming_anime: '/images/community/gaming_anime.webp',
  arts_crafts: '/images/community/arts_crafts.webp',
  wellness_mind: '/images/community/wellness_mind.webp',
  dance_move: '/images/community/dance_move.webp',
  cooking_baking: '/images/community/cooking_baking.webp',
  pets_family: '/images/community/pets_family.webp',
  beauty_selfcare: '/images/community/beauty_selfcare.webp',
  books_language: '/images/community/books_language.webp',
  tech_skills: '/images/community/tech_skills.webp',
  volunteer: '/images/community/volunteer.webp',
};

const MOOD_DEFAULT_COVERS: Record<string, string> = {
  chill: COMMUNITY_CATEGORY_COVERS.cafe_social,
  move: COMMUNITY_CATEGORY_COVERS.running_fitness,
  heal: COMMUNITY_CATEGORY_COVERS.wellness_mind,
  learn: COMMUNITY_CATEGORY_COVERS.arts_crafts,
};

/** Best local default cover for a community meetup by its specific category, falling back to mood then general */
export function communityCategoryCover(lifestyleCategory?: string, coreMood?: string): string {
  if (lifestyleCategory && COMMUNITY_CATEGORY_COVERS[lifestyleCategory]) {
    return COMMUNITY_CATEGORY_COVERS[lifestyleCategory];
  }
  if (coreMood && MOOD_DEFAULT_COVERS[coreMood]) {
    return MOOD_DEFAULT_COVERS[coreMood];
  }
  return DEFAULT_COMMUNITY_COVER;
}

const EVENT_CATEGORY_GALLERIES: Record<string, string[]> = {
  heal: [
    COMMUNITY_CATEGORY_COVERS.wellness_mind,
    COMMUNITY_CATEGORY_COVERS.travel_outdoor,
    COMMUNITY_CATEGORY_COVERS.volunteer,
    COMMUNITY_CATEGORY_COVERS.beauty_selfcare,
  ],
  chill: [
    COMMUNITY_CATEGORY_COVERS.cafe_social,
    COMMUNITY_CATEGORY_COVERS.food_hunt,
    COMMUNITY_CATEGORY_COVERS.boardgames_party,
    COMMUNITY_CATEGORY_COVERS.movies_music,
    COMMUNITY_CATEGORY_COVERS.pets_family,
    DEFAULT_COMMUNITY_COVER,
  ],
  learn: [
    COMMUNITY_CATEGORY_COVERS.arts_crafts,
    COMMUNITY_CATEGORY_COVERS.photo_content,
    COMMUNITY_CATEGORY_COVERS.cooking_baking,
    COMMUNITY_CATEGORY_COVERS.books_language,
    COMMUNITY_CATEGORY_COVERS.tech_skills,
  ],
  move: [
    COMMUNITY_CATEGORY_COVERS.running_fitness,
    COMMUNITY_CATEGORY_COVERS.sports_club,
    COMMUNITY_CATEGORY_COVERS.travel_outdoor,
    COMMUNITY_CATEGORY_COVERS.dance_move,
  ],
  expo: [
    'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1505373877841-8d25f7d46678?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1475721027785-f74eccf877e2?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&w=1200&q=80'
  ]
};

/** A cover for an event sent without one (the create form always sets a preset; an API call may not) */
export function defaultEventImage(category: string | undefined, isFair = false, lifestyleCategory?: string): string {
  if (isFair) return EVENT_CATEGORY_GALLERIES.expo[0];
  return communityCategoryCover(lifestyleCategory, category);
}

export function resolveEventGallery(event: EventItem): string[] {
  // Real events show only their own photos; stock photos of other events would mislead
  if (eventOrigin(event) !== 'sample') {
    return [...new Set([event.image, ...(event.galleryImages ?? [])].filter(Boolean))];
  }

  const isExpo =
    event.eventType === 'public_venue' ||
    event.venueTag === 'qsncc' ||
    event.venueTag === 'bitec' ||
    event.venueTag === 'impact' ||
    (event.location && (event.location.includes('ศูนย์การประชุม') || event.location.includes('ไบเทค') || event.location.includes('อิมแพ็ค') || event.location.includes('QSNCC') || event.location.includes('BITEC')));

  const key = isExpo ? 'expo' : (event.category || 'chill');
  const pool = EVENT_CATEGORY_GALLERIES[key] || EVENT_CATEGORY_GALLERIES.chill;

  // Primary image first, followed by unique atmospheric shots
  const primary = event.image;
  const filtered = pool.filter((img) => img !== primary);

  return [primary, ...filtered].slice(0, 6);
}
