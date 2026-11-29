import { BLOB_MEDIA_HOST, OWN_MEDIA_HOSTS } from '@/lib/media/ownMedia';

/**
 * Where a share poster may take pictures from (components/invites/storyPoster.ts through /api/media/card): our own
 * media, plus the profile pictures LINE, Google and Facebook give members at sign-in. A fixed list, so the card route
 * can never be pointed at any other address.
 */
export const POSTER_PICTURE_HOSTS: readonly string[] = [
  ...OWN_MEDIA_HOSTS,
  BLOB_MEDIA_HOST,
  'profile.line-scdn.net',
  'lh3.googleusercontent.com',
  'platform-lookaside.fbsbx.com',
];
