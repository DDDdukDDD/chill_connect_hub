import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { isFunActivity, type QuestDetail } from '@/lib/questDisplay';
import { PRIVATE_PAGE, metaDescription, pageMetadata } from '@/lib/site';
import { buildQuestDetail } from '@/lib/social/questDetail';
import { breadcrumbJsonLd, jsonLdHtml } from '@/lib/structuredData';
import ChallengeDetailView from './ChallengeDetailView';

type Props = { params: Promise<{ id: string }> };

// Cached on the CDN and rebuilt at most every 300 s (BE-472): guests and bots read the cached page, not the database.
// Participant counts may lag up to 5 minutes; the viewer's own progress loads in the browser.
// Only public data is rendered here; anything about the viewer loads in the browser.
export const revalidate = 300;

// Empty list: no page is built at deploy time; each one is built on its first visit, then cached (Next ISR).
export async function generateStaticParams() {
  return [];
}

const getPublicQuest = cache(async (id: string) => {
  const quest = await db.findQuestById(id);
  return quest && quest.status !== 'draft' ? quest : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const quest = await getPublicQuest(decodeURIComponent((await params).id));
  if (!quest) return { title: 'ชาเลนจ์' };
  const meta = pageMetadata({
    title: quest.title,
    description: metaDescription(quest.targetGoal || quest.objective || 'ชาเลนจ์ชวนออกไปใช้ชีวิต'),
    path: `/challenges/${encodeURIComponent(quest.id)}`,
    image: quest.badgeCoverImg || quest.image,
    type: 'article',
  });
  // A member's own challenge (only me or a friend group) is shared by link only, never in search
  return quest.visibility === 'private' ? { ...meta, ...PRIVATE_PAGE } : meta;
}

// The public part (the challenge, where to go, related ones) is built here so it is in the server HTML.
// The signed-in member's progress is added in the browser, as before.
export default async function ChallengeDetailPage({ params }: Props) {
  const quest = await getPublicQuest(decodeURIComponent((await params).id));
  if (!quest) notFound();
  const detail = (await buildQuestDetail(quest, null)) as QuestDetail;
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(
          breadcrumbJsonLd([isFunActivity(quest) ? { name: 'กิจกรรม', path: '/this-week' } : { name: 'ชาเลนจ์', path: '/challenges' }, { name: quest.title, path: `/challenges/${encodeURIComponent(quest.id)}` }])
        )}
      />

      <ChallengeDetailView initialDetail={detail} />
    </>
  );
}
