'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { ChallengeQuest } from '@/data/mockData';
import { getQuestBrandReward, questClosing, questTodo } from '@/lib/questDisplay';
import { optimizedImage } from '@/lib/optimizedImage';
import type { QuestProgress } from '@/lib/useMyRewards';

const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=600&q=80';
const DOING_SHOWN = 3;
/** Rows stand side by side where there is room */
export const CHALLENGE_ROWS = 'grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8';

function Row({ quest, todo, children }: { quest: ChallengeQuest; todo: React.ReactNode; children: React.ReactNode }) {
  return (
    <Link href={`/challenges/${encodeURIComponent(quest.id)}`} className="group flex h-full items-center gap-3 py-3 border-t border-slate-100">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={optimizedImage(quest.image || quest.badgeCoverImg, 384) || FALLBACK_IMAGE} alt="" loading="lazy" className="w-20 h-20 rounded-2xl object-cover bg-slate-100 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="text-[15px] font-bold text-slate-900 leading-snug line-clamp-2 group-hover:underline">{quest.title}</span>
        {todo}
        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-semibold text-slate-600 tabular-nums">{children}</span>
      </span>
    </Link>
  );
}

const closingClass = (tone: 'urgent' | 'soon' | 'plain') => (tone === 'urgent' ? 'text-rose-700' : tone === 'soon' ? 'text-[#5B21B6]' : 'text-slate-600');

/** A challenge to pick: what to do, what it gives, how long is left */
export function ChallengePickRow({ quest, note, sponsored = false }: { quest: ChallengeQuest; note?: string; sponsored?: boolean }) {
  const reward = getQuestBrandReward(quest);
  const closing = questClosing(quest);
  return (
    <Row quest={quest} todo={<span className="mt-0.5 block text-sm text-slate-700 line-clamp-2">{questTodo(quest)}</span>}>
      {Boolean(quest.rewardPoints) && (quest.rule || quest.plan) ? (
        <span className="px-2 py-px rounded-full bg-[#7C3AED] text-white text-xs font-bold">+{quest.rewardPoints!.toLocaleString()} XP</span>
      ) : (quest.rule || quest.plan) && <span className="text-[#5B21B6]">ได้เหรียญ</span>}
      {reward.type === 'brand_partner' && <span className="text-amber-800">ได้ของจาก {reward.partnerName}</span>}
      <span className={closingClass(closing.tone)}>{note ?? closing.text}</span>
      {sponsored && <span className="text-slate-500">สนับสนุน</span>}
    </Row>
  );
}

/** What the member is doing, soonest to close first: the next step in words, how far, how long is left. Three, then the rest on a tap */
export function DoingChallenges({ quests, progress }: { quests: ChallengeQuest[]; progress: QuestProgress[] }) {
  const [isAll, setIsAll] = useState(false);
  const more = quests.length - DOING_SHOWN;
  return (
    <section aria-labelledby="challenges-doing">
      <h2 id="challenges-doing" className="pb-2 text-lg font-bold text-slate-900">
        ที่คุณทำอยู่ <span className="text-sm font-semibold text-slate-500 tabular-nums">{quests.length}</span>
      </h2>
      <ul className={CHALLENGE_ROWS}>
        {(isAll ? quests : quests.slice(0, DOING_SHOWN)).map((quest) => {
          const mine = progress.find((p) => p.questId === quest.id);
          const closing = questClosing(quest);
          const gives = quest.rewardPoints && (quest.rule || quest.plan) ? ` รับ ${quest.rewardPoints.toLocaleString()} XP` : '';
          return (
            <li key={quest.id}>
              <Row quest={quest} todo={<span className="mt-0.5 block text-sm font-bold text-[#5B21B6] line-clamp-2">{questTodo(quest, mine?.current)}{gives}</span>}>
                {mine && (
                  <>
                    <span className="h-1.5 flex-1 max-w-32 rounded-full bg-violet-100 overflow-hidden" role="progressbar" aria-label="ความคืบหน้า" aria-valuemin={0} aria-valuemax={mine.total} aria-valuenow={mine.current}>
                      <span className="block h-full rounded-full bg-[#7C3AED]" style={{ width: `${Math.min(100, (mine.current / Math.max(1, mine.total)) * 100)}%` }} />
                    </span>
                    <span>{mine.current}/{mine.total}</span>
                  </>
                )}
                <span className={`ml-auto ${closingClass(closing.tone)}`}>{closing.text}</span>
              </Row>
            </li>
          );
        })}
      </ul>
      {more > 0 && !isAll && (
        <button type="button" onClick={() => setIsAll(true)} className="w-full sm:w-auto min-h-11 px-5 rounded-full bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-slate-700 cursor-pointer">
          ดูอีก {more} อัน
        </button>
      )}
    </section>
  );
}

const STEPS = [['เลือกที่ชอบ'], ['ออกไปทำจริง'], ['โพสต์โมเมนต์', 'รับ XP']];

/** How a challenge works, for someone who has not started one */
export function ChallengeHowTo() {
  return (
    <ol aria-label="วิธีเล่น" className="grid grid-cols-3 gap-2 max-w-2xl rounded-2xl bg-[#F5F3FF] px-2 py-3">
      {STEPS.map((step, i) => (
        <li key={step[0]} className="flex flex-col items-center gap-1.5 text-center text-[13px] sm:text-sm font-semibold leading-snug text-[#4C1D95]">
          <span className="w-6 h-6 rounded-full bg-[#7C3AED] text-white text-[13px] font-bold flex items-center justify-center" aria-hidden="true">{i + 1}</span>
          <span>{step.map((part) => <React.Fragment key={part}><span className="whitespace-nowrap">{part}</span> </React.Fragment>)}</span>
        </li>
      ))}
    </ol>
  );
}
