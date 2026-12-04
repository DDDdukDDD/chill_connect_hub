import { cookies } from 'next/headers';
import { connection } from 'next/server';
import { MEMBER_SESSION_COOKIE } from '@/lib/members/session';
import { listPublicQuests } from '@/lib/publicContent';
import { homeCampaigns } from '@/lib/campaigns/store';
import { liveSponsoredId } from '@/lib/sponsored/store';
import { challengeCollectionJsonLd, jsonLdHtml } from '@/lib/structuredData';
import { PagePull } from '@/components/PagePull';
import ChallengesListView from './ChallengesListView';

type Props = { searchParams: Promise<{ q?: string }> };

// Read per request so the challenges are in the server HTML, never a stale build copy.
// ?q= comes from the ค้นพบ search ("ชาเลนจ์ที่ตรงกับ…").
export default async function ChallengesPage({ searchParams }: Props) {
  await connection();
  const { q } = await searchParams;
  const quests = await listPublicQuests();
  return (
    <>
      {/* The open challenges as a list search engines read, each linking to its own page */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(
          challengeCollectionJsonLd(
            quests.filter((quest) => quest.status !== 'ended' && (quest.daysRemaining === undefined || quest.daysRemaining > 0)),
            '/challenges',
            'ชาเลนจ์ชวนออกไปใช้ชีวิต',
            'ชาเลนจ์ชวนออกไปใช้ชีวิต ไปตามที่ เข้าร่วมตี้ เก็บ XP รับเหรียญตรา และแลกของรางวัลจากพาร์ทเนอร์'
          )
        )}
      />
      <PagePull>
        <ChallengesListView initialQuests={quests} initialQuery={typeof q === 'string' ? q : ''} campaigns={await homeCampaigns()} sponsoredId={await liveSponsoredId('challenges')} hasSession={(await cookies()).has(MEMBER_SESSION_COOKIE)} />
      </PagePull>
    </>
  );
}
