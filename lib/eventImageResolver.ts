// lib/eventImageResolver.ts
import { EventItem } from '@/data/mockData';
import { eventOrigin } from './contentOrigin';

/**
 * Local square (1000x1000 WebP) default covers for every community meetup category (`MASTER_COMMUNITY_LIFESTYLE_CATEGORIES`).
 * Each category has two distinct Thailand-vibe variants (`<id>.webp` and `<id>_2.webp`) stored in `public/images/community/`
 * so covers load fast from our own domain and meetups in the same category do not look identical.
 */
export const DEFAULT_COMMUNITY_COVER = '/images/community/default_general.webp';
export const DEFAULT_COMMUNITY_COVERS = [
  DEFAULT_COMMUNITY_COVER,
  '/images/community/default_general_2.webp',
] as const;

export const COMMUNITY_CATEGORY_COVER_SETS: Record<string, [string, string]> = {
  cafe_social: ['/images/community/cafe_social.webp', '/images/community/cafe_social_2.webp'],
  food_hunt: ['/images/community/food_hunt.webp', '/images/community/food_hunt_2.webp'],
  movies_music: ['/images/community/movies_music.webp', '/images/community/movies_music_2.webp'],
  running_fitness: ['/images/community/running_fitness.webp', '/images/community/running_fitness_2.webp'],
  bars_nightlife: ['/images/community/bars_nightlife.webp', '/images/community/bars_nightlife_2.webp'],
  boardgames_party: ['/images/community/boardgames_party.webp', '/images/community/boardgames_party_2.webp'],
  travel_outdoor: ['/images/community/travel_outdoor.webp', '/images/community/travel_outdoor_2.webp'],
  sports_club: ['/images/community/sports_club.webp', '/images/community/sports_club_2.webp'],
  photo_content: ['/images/community/photo_content.webp', '/images/community/photo_content_2.webp'],
  gaming_anime: ['/images/community/gaming_anime.webp', '/images/community/gaming_anime_2.webp'],
  arts_crafts: ['/images/community/arts_crafts.webp', '/images/community/arts_crafts_2.webp'],
  wellness_mind: ['/images/community/wellness_mind.webp', '/images/community/wellness_mind_2.webp'],
  dance_move: ['/images/community/dance_move.webp', '/images/community/dance_move_2.webp'],
  cooking_baking: ['/images/community/cooking_baking.webp', '/images/community/cooking_baking_2.webp'],
  pets_family: ['/images/community/pets_family.webp', '/images/community/pets_family_2.webp'],
  beauty_selfcare: ['/images/community/beauty_selfcare.webp', '/images/community/beauty_selfcare_2.webp'],
  books_language: ['/images/community/books_language.webp', '/images/community/books_language_2.webp'],
  tech_skills: ['/images/community/tech_skills.webp', '/images/community/tech_skills_2.webp'],
  volunteer: ['/images/community/volunteer.webp', '/images/community/volunteer_2.webp'],
};

export const COMMUNITY_CATEGORY_COVERS: Record<string, string> = Object.fromEntries(
  Object.entries(COMMUNITY_CATEGORY_COVER_SETS).map(([id, [first]]) => [id, first])
);

export const ALL_COMMUNITY_COVER_URLS: string[] = [
  ...DEFAULT_COMMUNITY_COVERS,
  ...Object.values(COMMUNITY_CATEGORY_COVER_SETS).flat(),
];

/** Both local default covers for a community meetup category, if known */
export function communityCategoryCovers(lifestyleCategory?: string): string[] {
  if (lifestyleCategory && COMMUNITY_CATEGORY_COVER_SETS[lifestyleCategory]) {
    return [...COMMUNITY_CATEGORY_COVER_SETS[lifestyleCategory]];
  }
  return [...DEFAULT_COMMUNITY_COVERS];
}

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
    COMMUNITY_CATEGORY_COVER_SETS.wellness_mind[1],
    COMMUNITY_CATEGORY_COVERS.travel_outdoor,
    COMMUNITY_CATEGORY_COVERS.volunteer,
    COMMUNITY_CATEGORY_COVERS.beauty_selfcare,
    COMMUNITY_CATEGORY_COVER_SETS.beauty_selfcare[1],
  ],
  chill: [
    COMMUNITY_CATEGORY_COVERS.cafe_social,
    COMMUNITY_CATEGORY_COVER_SETS.cafe_social[1],
    COMMUNITY_CATEGORY_COVERS.food_hunt,
    COMMUNITY_CATEGORY_COVERS.boardgames_party,
    COMMUNITY_CATEGORY_COVERS.movies_music,
    DEFAULT_COMMUNITY_COVERS[1],
  ],
  learn: [
    COMMUNITY_CATEGORY_COVERS.arts_crafts,
    COMMUNITY_CATEGORY_COVER_SETS.arts_crafts[1],
    COMMUNITY_CATEGORY_COVERS.photo_content,
    COMMUNITY_CATEGORY_COVERS.cooking_baking,
    COMMUNITY_CATEGORY_COVERS.books_language,
    COMMUNITY_CATEGORY_COVERS.tech_skills,
  ],
  move: [
    COMMUNITY_CATEGORY_COVERS.running_fitness,
    COMMUNITY_CATEGORY_COVER_SETS.running_fitness[1],
    COMMUNITY_CATEGORY_COVERS.sports_club,
    COMMUNITY_CATEGORY_COVER_SETS.sports_club[1],
    COMMUNITY_CATEGORY_COVER_SETS.travel_outdoor[1],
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
