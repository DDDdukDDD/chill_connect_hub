import { connection } from 'next/server';
import { pageMetadata } from '@/lib/site';
import { eventListItem } from '@/lib/listItems';
import { jsonLdHtml, meetupCollectionJsonLd } from '@/lib/structuredData';
import { weekContent, weekLabel } from '@/lib/thisWeek';
import { isFunActivity } from '@/lib/questDisplay';
import { PagePull } from '@/components/PagePull';
import ThisWeekView from './ThisWeekView';

/** The most items after the week sent to the page; it filters them by province and shows a few */
const LATER_SENT = 200;

export const metadata = pageMetadata({
  title: 'สัปดาห์นี้มีอะไรบ้าง',
  description: 'ตี้ที่ยังมีที่ว่างและอีเวนต์ 7 วันข้างหน้า เลือกวันที่ว่างแล้วชวนเพื่อนออกไปใช้ชีวิตกัน พร้อมกิจกรรมสนุกๆ ไว้ทำวันว่าง',
  path: '/this-week',
});

// The first view of กิจกรรม (owner 2026-11-19). Read per request: the days move with the date, and the schedule is in
// the server HTML for search and AI crawlers (AGENTS.md 4)
export default async function ThisWeekPage({ searchParams }: { searchParams: Promise<{ province?: string | string[] }> }) {
  await connection();
  const { province } = await searchParams;
  const content = await weekContent();
  const byDay = Object.fromEntries(Object.entries(content.byDay).map(([iso, items]) => [iso, items.map((item) => ({ kind: item.kind, event: eventListItem(item.event) }))]));
  const tees = content.days.flatMap((day) => byDay[day.iso].filter((item) => item.kind === 'tee').map((item) => item.event));
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(meetupCollectionJsonLd(tees.slice(0, 30), '/this-week', 'ตี้สัปดาห์นี้', 'ตี้ที่ยังมีที่ว่าง 7 วันข้างหน้า'))}
      />
      <PagePull>
        <ThisWeekView
          days={content.days}
          label={weekLabel(content.days)}
          byDay={byDay}
          ongoing={content.ongoing.map(eventListItem)}
          // The tiles show no description, so it stays on the server
          funActivities={content.quests.filter(isFunActivity).map((quest) => ({ ...quest, description: '' }))}
          later={content.later.slice(0, LATER_SENT).map((item) => ({ kind: item.kind, event: eventListItem(item.event) }))}
          initialProvince={typeof province === 'string' && province ? province : null}
        />
      </PagePull>
    </>
  );
}
