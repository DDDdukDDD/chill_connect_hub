import type { ForYouCandidate } from './forYou';

/**
 * Moments: member photo posts (the /moments feed). Stored through MomentRepository so the JSON prototype
 * store can later be replaced by a database without changing the API.
 */
export type MomentTargetType = 'spot' | 'community' | 'fair' | 'challenge' | 'general';
export type MomentStatus = 'published' | 'hidden' | 'removed';
export type MomentCategory = 'heal' | 'move' | 'chill' | 'learn';

export const MAX_MOMENT_IMAGES = 10;
/** Posts per page in the member home feed: the server's first page (app/page.tsx) and the next pages the feed asks for */
export const HOME_FEED_PAGE_SIZE = 8;
export const MAX_CAPTION_LENGTH = 500;
export const MAX_COMMENT_LENGTH = 300;
/**
 * Clip limits. The composer reads the length; the small grace is for how phones round it. 15 s from 2026-11-02, 30 s from
 * 2026-11-09 (owner: long enough to tell a moment while people stay focused; short clips of 15–30 s are watched to the
 * end most). A longer file starts with DEFAULT_CLIP_SECONDS chosen, and both ends can be moved.
 */
export const MAX_VIDEO_SECONDS = 30;
export const DEFAULT_CLIP_SECONDS = 15;
export const MIN_CLIP_SECONDS = 1;
export const VIDEO_SECONDS_GRACE = 0.5;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;
/** Distinct member reports that hide a moment until a moderator reviews it */
export const AUTO_HIDE_REPORTS = 3;

export interface MomentComment {
  id: string;
  /** null for the bundled sample comments */
  authorId: string | null;
  /** Snapshot at posting time; live profiles are used for members who still exist */
  authorName: string;
  authorAvatar?: string;
  text: string;
  createdAt: string;
  hidden?: boolean;
  /** The comment this replies to; replies go one level deep */
  parentId?: string;
  /** Members who liked this comment */
  likedBy?: string[];
  /** People named with "@" in the text (lib/moments/mentions.ts), as their names were when posted */
  mentions?: { id: string; name: string }[];
}

export interface MomentReport {
  memberId: string;
  reason: string;
  createdAt: string;
}

/** What a feed needs to know about the lists it does not read: only the viewer's own part of each */
export interface MomentFeedFacts {
  likes: number;
  /** Comments this viewer may see */
  comments: number;
  liked: boolean;
  saved: boolean;
  reported: boolean;
  /** The newest liker the viewer follows (social proof: "ถูกใจโดย … และอีก N คน"), never someone blocked or banned */
  friendLike?: { id: string; name: string };
}

export interface Moment {
  /** Set on a moment read for a feed, whose likedBy, savedBy and reports are empty and comments hold only the newest */
  feedFacts?: MomentFeedFacts;
  id: string;
  authorId: string | null;
  authorName: string;
  authorAvatar?: string;
  authorBadge?: string;
  caption: string;
  images: string[];
  /** Width / height of the first photo, so the feed can reserve the right frame before the photo loads */
  imageRatio?: number;
  /** One short clip; `images` then holds only its first frame, which every grid and card shows as the cover */
  video?: MomentVideo;
  /** The author closed comments, likes or sharing on this post */
  commentsOff?: boolean;
  likesOff?: boolean;
  sharesOff?: boolean;
  location: string;
  /** Friends who were there too; each can take themselves off */
  taggedIds?: string[];
  category?: MomentCategory;
  targetType: MomentTargetType;
  targetId?: string;
  targetTitle?: string;
  likedBy: string[];
  savedBy: string[];
  /** How many members shared it (each counted once, BE-369); 0 on a database without migration 0050 */
  sharesCount?: number;
  /** The no-database mode keeps who shared it on the moment itself */
  sharedBy?: string[];
  /** How many members sent "ชวนไป" from it (each counted once, BE-384); 0 on a database without migration 0056 */
  invitesCount?: number;
  /** The no-database mode keeps who sent "ชวนไป" on the moment itself */
  invitedBy?: string[];
  /** Like count carried over from the bundled samples (illustrative); 0 for real posts */
  sampleLikes: number;
  comments: MomentComment[];
  reports: MomentReport[];
  status: MomentStatus;
  /** Why it is hidden: member reports or a moderator */
  hiddenBy?: 'reports' | 'admin';
  moderationNote?: string;
  /** A moderator decided the photo does not show the place or event it is tied to: the post stays, but it is not a visit and counts toward no challenge */
  evidenceRejected?: { at: string; note: string };
  /** The challenge this post counted toward when it was posted, and how far the author was then (FEED_PLAN step 3.5) */
  achievement?: MomentAchievement;
  /**
   * Proof of going for challenges (lib/moments/evidence.ts): 'auto' = the phone was at the place when posting,
   * 'pending' = waiting for staff, 'approved' = staff passed it. Missing on older posts (they count as before).
   */
  evidence?: MomentEvidence;
  /** Seeded from MOCK_POSTS, not written by a member */
  isSample: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface MomentVideo {
  url: string;
  /** How long it plays, at most MAX_VIDEO_SECONDS, even when the file is longer */
  durationS: number;
  /** Where in the file it starts; the member picks this part of a longer clip */
  startS?: number;
  /**
   * A 3-second, 360 px silent loop made on the phone with the clip (2026-11-07). Feeds and grids autoplay this one and
   * load `url` only when someone opens the clip or turns the sound on; older clips have none and wait for a tap.
   */
  previewUrl?: string;
  /** The library song mixed into the clip (lib/media/musicLibrary.ts, BE-446); shown on the clip, and clips can be listed by it */
  musicId?: string;
}

export interface MomentEvidence {
  status: 'auto' | 'pending' | 'approved';
  at: string;
  /** Distance from the place when posting, in metres (when the member shared a location) */
  distanceM?: number;
  /** Why it waits: no_location, no_place_coordinates, stale_location, imprecise_location, too_far */
  reason?: string;
}

export interface MomentQuery {
  statuses: MomentStatus[];
  authorId?: string;
  savedBy?: string;
  /** Only moments this member liked (the "first like" challenge) */
  likedBy?: string;
  targetType?: MomentTargetType;
  targetId?: string;
  location?: string;
  q?: string;
  reportedOnly?: boolean;
  sort: 'newest' | 'popular';
  page: number;
  limit: number;
}

/** One page of the public feed: every rule about who may see what is applied by the store, before the page is cut */
export interface MomentFeedQuery {
  viewerId?: string;
  blockedIds?: string[];
  /** Only these authors (the "following" tab) */
  authorIds?: string[];
  authorId?: string;
  savedBy?: string;
  targetType?: MomentTargetType;
  targetId?: string;
  location?: string;
  q?: string;
  tag?: string;
  category?: MomentCategory;
  placesOnly?: boolean;
  /** Clip posts only (the Reel's next clips) */
  clipsOnly?: boolean;
  /** Clips with this library song under them (the song sheet) */
  musicId?: string;
  sort: 'newest' | 'popular';
  page: number;
  limit: number;
  /** Where the last page ended (newest only): a new or deleted post between pages then neither repeats nor skips one */
  cursor?: string;
}

export interface MomentFeedPage {
  items: Moment[];
  /** How many match in all; left out when continuing from a cursor */
  totalCount?: number;
  hasNext: boolean;
  nextCursor?: string;
}

/** The newest posts the "สำหรับคุณ" feed ranks (lib/moments/forYou.ts) */
export interface ForYouPoolQuery {
  viewerId?: string;
  blockedIds?: string[];
  /** Posts made and posts seen after this time are left out, so every page of one feed ranks the same list */
  asOf: Date;
  limit: number;
}

/** A pool post, with the database's own text of its time for a newest-first cursor after the pool */
export type ForYouPoolPost = ForYouCandidate & { cursorAt: string };

/** One target that still invites the reader (see MomentRepository.targetFacts) */
export type TargetFactRow =
  | { type: 'community'; ref: string; startsAt: string; seatsLeft: number | null }
  | { type: 'fair'; ref: string; startsAt: string; endsAt: string }
  | { type: 'challenge'; ref: string; xp: number }
  | { type: 'spot'; ref: string; openHours: string };

export type MomentTypeCounts = { all: number; spot: number; community: number; fair: number; challenge: number };

export interface MomentAchievement {
  questId: string;
  title: string;
  current: number;
  total: number;
  /** A กิจกรรมสนุกๆ (BE-505): the line says ทำกิจกรรม, not พิชิตชาเลนจ์. Older posts have no flag */
  fun?: boolean;
}

/** How one hashtag is used across public posts (a post counts once, however often it repeats the tag) */
export interface HashtagUse {
  tag: string;
  /** Posts in the last 7 days, and in the 7 days before that */
  week: number;
  weekBefore: number;
  total: number;
  /** Different people who used it, ever and in the last 7 days */
  authors: number;
  weekAuthors: number;
}

/** A public post that says where it was, for Home's "ไปไหนดี" (lib/moments/whereToGo.ts) */
export interface PlacePost {
  id: string;
  authorId: string | null;
  authorName: string;
  authorAvatar: string;
  createdAt: string;
  /** The first photo, or the clip's cover */
  image: string;
  /** The place in our catalog: the post's own, or the one its ตี้ or อีเวนต์ was at */
  spotId?: string;
  /** Where it was in words, as typed or as the ตี้ or อีเวนต์ has it */
  placeText: string;
  sharesOff: boolean;
}

export interface MomentRepository {
  /** The newest public posts that say where they were, at most `limit` */
  placePosts(limit: number): Promise<PlacePost[]>;
  feed(query: MomentFeedQuery): Promise<MomentFeedPage>;
  forYouPool(query: ForYouPoolQuery): Promise<ForYouPoolPost[]>;
  /** Authors whose posts the member liked or commented on in the last 90 days: author id → how many times */
  readerAffinity(viewerId: string): Promise<Map<string, number>>;
  /** Feed posts by id, in the order asked, as `feed` returns them (ids no longer shown are left out) */
  feedByIds(ids: string[], query: Pick<MomentFeedQuery, 'viewerId' | 'blockedIds'>): Promise<Moment[]>;
  /** Keeps the challenge line on a new post; written on its own, so a database without the column only loses the line */
  setAchievement(id: string, achievement: MomentAchievement): Promise<void>;
  /** Public posts with a challenge line since this time, newest first (the Circles on the member home) */
  recentAchievements(since: Date, limit: number, authorIds?: string[]): Promise<{ momentId: string; authorId: string; achievement: MomentAchievement; createdAt: string }[]>;
  /** The public post the member liked last, at or before this time (a finished "like" challenge's Circle shows it) */
  lastLikedBefore(memberId: string, before: Date): Promise<string | null>;
  /** Notes that the member had these posts on screen (moment ids) */
  markSeen(viewerId: string, ids: string[]): Promise<void>;
  /** Viewer-days of a post (one member counts once a day, not the author): in all, and in the last 7 days */
  viewsOf(id: string): Promise<{ total: number; week: number }>;
  /**
   * The open ตี้ and อีเวนต์ (by slug), open challenges and places among these targets, for the line under a feed
   * post. Places come with their opening hours; the service works out "open now".
   */
  targetFacts(targets: { type: MomentTargetType; ref: string }[]): Promise<TargetFactRow[]>;
  typeCounts(): Promise<MomentTypeCounts>;
  /** Every hashtag in public posts with its counts, the most used first (at most 500) */
  hashtagUses(): Promise<HashtagUse[]>;
  /** How many public clips use each library song: song id → clips; empty on a database without migration 0067 */
  musicUses(): Promise<Record<string, number>>;
  /** Hashtags that appear in the same public posts as `tag`, the most shared first */
  relatedHashtags(tag: string, limit: number): Promise<{ tag: string; posts: number }[]>;
  findById(id: string): Promise<Moment | null>;
  /** Counts the member's share once (BE-369); quietly nothing on a database without migration 0050 */
  addShare(id: string, memberId: string): Promise<void>;
  /** Counts the member's "ชวนไป" once (BE-384); quietly nothing on a database without migration 0056 */
  addInvite(id: string, memberId: string): Promise<void>;
  create(moment: Moment): Promise<Moment>;
  /** Applies `change` to the stored moment atomically and returns the result */
  mutate(id: string, change: (moment: Moment) => Moment): Promise<Moment>;
  remove(id: string): Promise<boolean>;
  removeByAuthor(authorId: string): Promise<number>;
  /** Removes an author's comments from every moment (account deletion) */
  removeCommentsByAuthor(authorId: string): Promise<number>;
  query(query: MomentQuery): Promise<{ items: Moment[]; totalCount: number }>;
  counts(): Promise<Record<MomentStatus | 'reported' | 'samples', number>>;
}
