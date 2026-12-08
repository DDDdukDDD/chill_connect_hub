import { EventItem, ChallengeQuest, DayOfWeek, EventRecurrence } from '@/data/mockData';
import { LifestyleSpotItem } from '@/data/spotsData';

export type { DayOfWeek, EventRecurrence };

// ── Pagination & Result DTOs ──
export interface PaginationParams {
  page?: number;
  limit?: number;
  cursor?: string | null;
  sortBy?: 'newest' | 'oldest' | 'popular' | 'date' | 'rating';
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
  nextCursor?: string | null;
}

// ── Query Parameters for the 3 Discovery Pillars ──
export interface EventQueryParams extends PaginationParams {
  eventType?: 'community' | 'public_venue' | 'all';
  category?: string | null;
  province?: string | null;
  zone?: string | null;
  district?: string | null;
  venueTag?: string | null;
  /** Meetup group (a communityCategories id): the event's own lifestyleCategory, or the one its title maps to */
  lifestyleCategory?: string | null;
  /** อีเวนต์ group (a fairCategories id): the event's own fairCategory, or the one its title maps to */
  fairCategory?: string | null;
  /** Spot Buddy trips tied to one place */
  spotId?: string | null;
  /** ตี้ that meet at this catalog place (EventItem.placeId) */
  placeId?: string | null;
  searchQuery?: string | null;
  status?: 'recruiting' | 'full' | 'ended' | 'all';
  includeEnded?: boolean;
  /** Moderation state to return. Defaults to 'approved' so public reads never leak pending/rejected events. */
  approvalStatus?: 'approved' | 'pending' | 'rejected' | 'all';
}

export interface SpotQueryParams extends PaginationParams {
  category?: string | null;
  province?: string | null;
  vibeTag?: string | null;
  searchQuery?: string | null;
  /** With `searchQuery`: where the member is, so near places come first among equal matches (lib/placeMatch.ts) */
  near?: { lat: number; lng: number } | null;
  hasImageOnly?: boolean;
  includeDrafts?: boolean;
  /** Leave out chain branches (meeting points, BE-424) before paging, so a page is never emptied afterwards (TR-032) */
  excludeChains?: boolean;
  /** Only the places this member suggested, drafts included (My Hub). Postgres reads just those rows. */
  suggestedBy?: string;
}

export interface QuestQueryParams extends PaginationParams {
  category?: string | null;
  difficulty?: 'easy' | 'medium' | 'hard' | 'all';
  isPopular?: boolean;
  searchQuery?: string | null;
  status?: 'draft' | 'active' | 'ended' | 'all';
  includeDrafts?: boolean;
}

// ── Atomic Operation Payloads ──
export interface ParticipantInfo {
  userId: string;
  userName: string;
  userAvatar?: string;
  joinedAt?: string;
  note?: string;
  /** Shown on the member's ticket; the host types it to check them in */
  ticketCode?: string;
  /** Set by the host at the meeting point */
  checkedInAt?: string;
  /** Set by the member: they did not go (only for events without a host check-in) */
  missedAt?: string;
}

export interface AtomicJoinResult {
  success: boolean;
  message: string;
  status?: 'joined' | 'already_joined' | 'event_full' | 'event_ended' | 'not_found';
  updatedEvent?: EventItem;
  participantsCount?: number;
  maxParticipants?: number;
}

export interface AtomicQuestResult {
  success: boolean;
  message: string;
  status?: 'accepted' | 'progress_updated' | 'completed' | 'not_found';
  updatedQuest?: ChallengeQuest;
  earnedXp?: number;
  earnedBadge?: string;
}

// ── DTOs for Entity Creation / Update ──
export type CreateEventDTO = Omit<EventItem, 'id' | 'createdAtTimestamp'> & {
  id?: string;
  createdAtTimestamp?: number;
  tag?: string;
};
export type UpdateEventDTO = Partial<Omit<EventItem, 'id'>>;

export type CreateSpotDTO = Omit<LifestyleSpotItem, 'id'> & { id?: string };
export type UpdateSpotDTO = Partial<Omit<LifestyleSpotItem, 'id'>>;

export type CreateQuestDTO = Omit<ChallengeQuest, 'id'> & { id?: string };
export type UpdateQuestDTO = Partial<Omit<ChallengeQuest, 'id'>>;
