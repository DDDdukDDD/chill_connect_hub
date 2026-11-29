// Marks the one-post launch challenges as กิจกรรมสนุกๆ (`details.kind = 'fun'`, owner 2026-11-29): /challenges lists
// them apart, after the real challenges. Nothing else changes (XP, rule, joins, dates). Found by the `coverSlug` they
// got from db/apply-challenges.mjs; one listed here that is not in the database is reported, not an error.
//
//   node db/set-fun-activities.mjs            list what would change, touch nothing
//   node db/set-fun-activities.mjs --apply    write it, in one transaction
//
// Database: POSTGRES_URL_NON_POOLING (.env.local = live). For the development database pass its value in the environment.
import { adminConnection } from './env.mjs';

// Done in one outing and one post. ATMBKK Finisher stays a challenge (finishing a marathon is one).
const FUN = [
  'share-nearby-fav',
  'fav-regular-shop',
  'recent-smile',
  'memorable-trip',
  'hidden-cafe',
  'sunset-viewpoint',
  'art-weekend',
  'city-park-chill',
  'weekend-market',
  'friday-comfort-food',
  'clip-15s-music',
  'best-moment-2026',
  'newyear-2027-first-try',
];

const apply = process.argv.includes('--apply');
const sql = adminConnection();
try {
  const rows = await sql`select id, slug, title, details->>'coverSlug' as cover, details->>'kind' as kind
                         from app.quests where details->>'coverSlug' in ${sql(FUN)}`;
  const changes = rows.filter((row) => row.kind !== 'fun');
  const found = new Set(rows.map((row) => row.cover));
  console.log(`listed: ${FUN.length} · found: ${rows.length} · to mark: ${changes.length}`);
  for (const row of changes) console.log(`  + ${row.cover} · ${row.title}`);
  const missing = FUN.filter((cover) => !found.has(cover));
  if (missing.length) console.log(`not in this database: ${missing.join(', ')}`);
  if (!apply) console.log('Nothing changed (add --apply).');
  else if (changes.length) {
    await sql.begin(async (tx) => {
      for (const row of changes) {
        await tx`update app.quests set details = coalesce(details, '{}'::jsonb) || ${tx.json({ kind: 'fun' })} where id = ${row.id}`;
      }
    });
    console.log('Done.');
  }
} finally {
  await sql.end();
}
