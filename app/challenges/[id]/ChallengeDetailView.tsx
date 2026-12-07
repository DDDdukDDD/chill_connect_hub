'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DetailBackLink } from '@/components/detail/DetailBackLink';
import Link from 'next/link';
import { useOutboundTracking } from '@/lib/social/trackClient';
import { shareFailedMessage, shareLink } from '@/lib/sharePage';
import { useParams } from 'next/navigation';
import { AlertTriangle, ArrowRight, Award, Calendar, Check, ChevronDown, Clock, Share2, Ticket, Trophy, Users, Zap } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { MobileNav } from '@/components/MobileNav';
import { AuthModal, LogoutConfirmModal } from '@/components/AuthModal';
import { RequireMembershipModal } from '@/components/RequireMembershipModal';
import { DialogShell, dialogButton } from '@/components/auth/DialogShell';
import { heroButton } from '@/components/detail/DetailHero';
import { EVIDENCE_HINTS, GENERIC_HUB_TERMS, NOTES_KEY, QuestDetail, SELF_NOTED_HINT, describeQuestRule, getQuestBrandReward, isFunActivity, questActionLink, questDateRange, questDay, readNotes } from '@/lib/questDisplay';
import { EventAttendees } from '@/components/EventAttendees';
import { QuestFriendsDoing } from '@/components/social/FriendsDoingLine';
import { InvitePill } from '@/components/invites/InvitePill';
import { InviteBanner } from '@/components/invites/InviteBanner';
import { useAuth } from '@/lib/useAuth';
import { useMyRewards } from '@/lib/useMyRewards';
import { useAfterLogin } from '@/lib/useAfterLogin';
import { ChallengeChecklist } from '@/components/detail/ChallengeChecklist';
import { ChallengePlan } from '@/components/detail/ChallengePlan';
import { planNeeded, planSummary, planTotal } from '@/lib/social/questPlan';
import { InviteFriendsCard } from '@/components/InviteFriendsCard';
import { RelatedChallengeTiles } from '@/components/detail/RelatedTiles';
import { Toast } from '@/components/Toast';
import { optimizedImage } from '@/lib/optimizedImage';
import { PosterPhoto } from '@/components/PosterPhoto';

/**
 * One challenge on its own page. It answers one question for the state the visitor is in:
 * deciding (what is it, what do I get), doing (where do I go next), done (what did I get, where did I go
 * for it, and what could I do next).
 */
const FALLBACK_PHOTO = 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=1200&q=80';
// Offered when a member stops a challenge; the answer is optional and reaches staff without their name
const LEAVE_REASONS = ['ไม่มีเวลาไปแล้ว', 'ที่ที่นับอยู่ไกลเกินไป', 'ไม่สนใจแล้ว', 'กดร่วมผิด', 'อื่นๆ'];
const SECTION_TITLE ='text-xl sm:text-2xl font-bold text-slate-900 tracking-tight';
const BODY = 'text-sm font-medium text-slate-700 leading-relaxed';
const RULE_LABEL = 'text-[11px] sm:text-xs font-semibold text-slate-500';
const shortDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const FACT = 'inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-700 whitespace-nowrap';

/** The page itself: `initialDetail` (the public part) comes from the server page, so the content is in the HTML search engines read. */
export default function ChallengeDetailPage({ initialDetail = null }: { initialDetail?: QuestDetail | null }) {
  const params = useParams();
  // Taps on the map, website, tickets or LINE are counted for the place and its sponsor (docs/TRACEABILITY.md)
  useOutboundTracking('challenge', typeof params?.id === 'string' ? params.id : undefined);
  const questId = decodeURIComponent((params?.id as string) || '');
  const [activeTab, setActiveTab] = useState('challenges');
  const { isLoggedIn, isAuthReady, handleSetIsLoggedIn, member: authMember } = useAuth();
  const myRewards = useMyRewards(isLoggedIn);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isRequireMembershipOpen, setIsRequireMembershipOpen] = useState(false);
  const [isLeaveOpen, setIsLeaveOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [justJoined, setJustJoined] = useState(false);
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveNote, setLeaveNote] = useState('');
  const [copied, setCopied] = useState(false);

  const [detail, setDetail] = useState<QuestDetail | null>(initialDetail);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'missing'>(initialDetail ? 'ready' : 'loading');
  const [notedProgress, setNotedProgress] = useState(0);
  // The list of what counts folds to one line, like นับในชาเลนจ์ on a ตี้ page (owner 2026-11-08: closed at first)
  const [targetsOpen, setTargetsOpen] = useState(false);
  // Arriving for the places (a Circle's "หาที่ที่นับ", 2026-11-18): open the list and bring the copy that is showing
  // into view (the page has one beside the hero on computers and one after the rules on phones)
  useEffect(() => {
    if (window.location.hash !== '#places') return;
    const timer = setTimeout(() => {
      setTargetsOpen(true);
      const target = [document.getElementById('places-wide'), document.getElementById('places')].find((el) => el && el.offsetParent !== null);
      target?.scrollIntoView({ block: 'start' });
    }, 300);
    return () => clearTimeout(timer);
  }, []);

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const load = useCallback(async () => {
    if (!questId) return;
    try {
      const res = await fetch(`/api/quests/${encodeURIComponent(questId)}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setDetail(data);
        setLoadState('ready');
      } else if (res.status === 404 || !initialDetail) {
        // Only a real 404 says the challenge is gone; other errors keep the page the server already built
        setLoadState('missing');
      }
    } catch {
      if (!initialDetail) setLoadState('missing');
    }
  }, [questId, initialDetail]);

  // The signed-in member's part of the answer changes with the session
  useEffect(() => {
    void load();
  }, [load, isLoggedIn]);

  // Joined from here, by a tap now or one made before signing in (useAfterLogin)
  const joinNow = async (id: string) => {
    setIsSaving(true);
    const result = await myRewards.joinQuest(id);
    await load();
    setIsSaving(false);
    // Joining is answered on the page itself (what happened, what to do first), not by a passing toast
    if (result.ok) setJustJoined(true);
    else showToast(result.message || 'ร่วมไม่สำเร็จ ลองใหม่อีกครั้งนะ');
  };
  const after = useAfterLogin(isAuthReady && isLoggedIn && loadState === 'ready', (action) => {
    if (action === 'join' && detail?.quest && !detail.mine?.joined) void joinNow(detail.quest.id);
  });

  const quest = detail?.quest;
  // A กิจกรรมสนุกๆ (BE-505) uses the same page; only the word changes, and the back link goes to กิจกรรม
  const isFun = quest ? isFunActivity(quest) : false;
  const W = isFun ? 'กิจกรรม' : 'ชาเลนจ์';
  const joined = Boolean(detail?.mine?.joined);
  useEffect(() => {
    setNotedProgress(joined ? readNotes()[questId] ?? 0 : 0);
  }, [joined, questId]);

  const chrome = (content: React.ReactNode, bottomBar?: React.ReactNode) => (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col font-sans">
      <Navbar
        activeTab={isFun ? "explore" : activeTab}
        setActiveTab={setActiveTab}
        isLoggedIn={isLoggedIn}
        isAuthReady={isAuthReady}
        setIsLoggedIn={handleSetIsLoggedIn}
        onOpenLogin={() => setIsAuthModalOpen(true)}
        onOpenLogout={() => setIsLogoutModalOpen(true)}
      />
      <Toast message={toastMessage} />
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-48 xl:pb-16">
        <DetailBackLink href={isFun ? '/this-week' : '/challenges'} label={isFun ? 'กิจกรรม' : 'ชาเลนจ์ทั้งหมด'} />
        {content}
      </main>
      {bottomBar ?? <MobileNav activeTab={isFun ? 'explore' : activeTab} setActiveTab={setActiveTab} />}
      <RequireMembershipModal
        photo={quest?.image || quest?.badgeCoverImg}
        isOpen={isRequireMembershipOpen}
        returnTo={after.returnTo}
        onClose={() => {
          setIsRequireMembershipOpen(false);
          after.cancel();
        }}
        onOpenLogin={() => {
          setIsRequireMembershipOpen(false);
          setIsAuthModalOpen(true);
          after.keep();
        }}
        actionTitle={`เพื่อร่วม${W}และสะสม XP`}
      />
      <AuthModal
        isOpen={isAuthModalOpen}
        returnTo={after.returnTo}
        onClose={() => {
          setIsAuthModalOpen(false);
          after.cancel();
        }}
        onLoginSuccess={() => {
          handleSetIsLoggedIn(true);
          after.resume();
        }}
      />
      <LogoutConfirmModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirmLogout={() => {
          handleSetIsLoggedIn(false);
          setIsLogoutModalOpen(false);
        }}
      />
    </div>
  );

  if (loadState === 'loading') {
    return chrome(
      <div className="mt-4 grid gap-6 lg:grid-cols-2 lg:gap-10" aria-busy="true">
        <div className="aspect-[16/10] rounded-3xl bg-slate-100 animate-pulse" />
        <div className="space-y-4">
          <div className="h-4 w-40 rounded-full bg-slate-100 animate-pulse" />
          <div className="h-10 w-full rounded-2xl bg-slate-100 animate-pulse" />
          <div className="h-10 w-2/3 rounded-2xl bg-slate-100 animate-pulse" />
        </div>
      </div>
    );
  }
  if (loadState === 'missing' || !detail || !quest) {
    return chrome(
      <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-dashed border-slate-200">
        <p className="text-sm font-medium text-slate-700">ไม่พบชาเลนจ์นี้ อาจถูกปิดไปแล้ว</p>
        <Link href="/challenges" className="inline-flex items-center justify-center min-h-10 px-4 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold whitespace-nowrap cursor-pointer">
          ดูทั้งหมด
        </Link>
      </div>
    );
  }

  const reward = getQuestBrandReward(quest);
  const isPartner = reward.type === 'brand_partner';
  const tracked = detail.tracked;
  const isEnded = quest.status === 'ended' || (quest.daysRemaining !== undefined && quest.daysRemaining <= 0);
  const points = quest.rewardPoints ?? 0;
  const participants = quest.participantsCount ?? 0;
  // A challenge done by plan (owner 2026-11-07): stamps on its own calendar instead of places to go
  const plan = quest.plan;
  const total = (tracked ? detail.mine?.total ?? quest.rule?.count ?? (plan ? planNeeded(plan) : undefined) : undefined) ?? (parseInt(quest.total || '3', 10) || 3);
  const current = Math.min(total, tracked ? detail.mine?.current ?? 0 : notedProgress);
  const earned = Boolean(tracked && detail.mine?.completed);
  const selfDone = !tracked && joined && notedProgress >= total;
  const isDoing = joined && !isEnded && !earned;
  const rules = tracked ? describeQuestRule(quest.rule, detail.minEvidence) : null;
  const period = questDateRange(quest) || (quest.endDate ? `ถึง ${questDay(quest.endDate)}` : 'ไม่กำหนดวันสิ้นสุด');
  // Said once: the line under the title is the whole text of most challenges (BE-532)
  const about = quest.objective && quest.objective !== quest.targetGoal ? quest.objective : '';
  // Where posts count, the steps are what to do each time; elsewhere they repeat "ขั้นตอนการเข้าร่วม" below
  const howTo = quest.rule?.posts ? (quest.steps ?? []).map((step) => step.trim()).filter(Boolean) : [];
  // A member's challenge starts without XP: what it gives is its medal, so no screen promises "+0 XP"
  const gives = points > 0 ? `+${points.toLocaleString()} XP` : `เหรียญ ${quest.badgeLabel}`;
  const given = points > 0 ? 'มอบ XP และเหรียญเข้าบัญชี' : 'มอบเหรียญเข้าบัญชี';
  const organizer = quest.isOfficial === false && quest.creatorName && !isPartner ? quest.creatorName : reward.partnerName;
  const whoMay = quest.audience === 'me' ? 'เฉพาะคุณ ไม่มีค่าใช้จ่าย' : quest.audience === 'friends' ? 'สมาชิก Chillwaa ที่ได้ลิงก์ ไม่มีค่าใช้จ่าย' : 'สมาชิก Chillwaa ทุกคน ไม่มีค่าใช้จ่าย';
  const earnedHref = isPartner || points === 0 ? '/myhub?tab=quests_rewards' : '/rewards';
  const earnedLabel = isPartner || points === 0 ? 'ไปมายฮับ' : 'ไปเลือกของรางวัล';
  const steps = plan
    ? [
        `กดร่วม${W}ในหน้านี้ ไม่มีค่าใช้จ่าย แผนของคุณเริ่มนับวันที่กดร่วม`,
        `ทำตามแผน: ${planSummary(plan)}`,
        'ทำเสร็จแต่ละครั้ง กด stamp ในหน้านี้ ลืมได้ 1 วัน stamp ย้อนหลังได้ จะแชร์รูปเป็นโมเมนต์ด้วยก็ได้',
        `stamp ครบ ${total} ครั้ง ${isPartner ? 'ระบบมอบ XP และออกรหัสรับสิทธิ์ให้ในหน้านี้ทันที' : `ระบบ${given}ให้ทันที`}`,
      ]
    : rules
    ? [
        `กดร่วม${W}ในหน้านี้ ไม่มีค่าใช้จ่าย`,
        `${rules.goStep.replace('{n}', String(total))}${quest.endDate ? ` ภายในวันที่ ${questDay(quest.endDate)}` : ''}`,
        ...(rules.proofIsStep === false ? [] : [`ยืนยันการไปแต่ละครั้ง: ${rules.proof}`]),
        isPartner ? 'เมื่อครบ ระบบมอบ XP และออกรหัสรับสิทธิ์ให้ในหน้านี้ทันที' : `เมื่อครบ ระบบ${given}ให้ทันที`,
      ]
    : [`กดร่วม${W}ในหน้านี้ ไม่มีค่าใช้จ่าย`, `ทำตามเป้าหมายของ${W}ในแบบของคุณ`, 'กลับมาบันทึกความคืบหน้าด้วยตนเองในหน้านี้ทุกครั้งที่ทำ'];
  // While "ขั้นตอนการเข้าร่วม" shows, the rules leave out what a step already says (the plan, the proof, free for
  // every member), 2026-11-30; once joined the steps are gone and the rules are whole again
  const stepsShown = !joined && !earned && !isEnded;
  const sayTwice = (label: string, text: string) =>
    stepsShown && (label === 'แผน' || (label === 'การยืนยัน' && (plan || rules?.proofIsStep !== false)) || (label === 'ผู้มีสิทธิ์ร่วม' && text === 'สมาชิก Chillwaa ทุกคน ไม่มีค่าใช้จ่าย'));
  const allTerms: { label: string; text: string }[] = plan
    ? [
        { label: 'ระยะเวลา', text: `${plan.weeks} สัปดาห์ นับจากวันที่คุณกดร่วม${quest.endDate ? ` กดร่วมได้ถึง ${questDay(quest.endDate)}` : ''}` },
        { label: 'แผน', text: planSummary(plan) },
        { label: 'การยืนยัน', text: 'กด stamp ด้วยตนเองในวันที่ทำ ย้อนหลังได้ถึงเมื่อวาน' },
        { label: 'การนับ', text: `ครบ ${total} จาก ${planTotal(plan)} ครั้งก็สำเร็จ${planTotal(plan) > total ? ` พลาดได้ ${planTotal(plan) - total} ครั้ง` : ''}` },
        { label: 'ผู้มีสิทธิ์ร่วม', text: 'สมาชิก Chillwaa ทุกคน ไม่มีค่าใช้จ่าย' },
        { label: 'ผู้จัด', text: organizer },
      ]
    : rules
    ? [
        { label: 'ระยะเวลา', text: `${period} นับเฉพาะการไปในช่วงนี้` },
        { label: 'สิ่งที่นับ', text: rules.scope },
        { label: 'การยืนยัน', text: rules.proof },
        { label: 'การนับ', text: rules.onceEach },
        { label: 'ผู้มีสิทธิ์ร่วม', text: rules.eligible ?? whoMay },
        { label: 'การรับรางวัล', text: `ต้องกดร่วม${W}ก่อนหมดเขต การไปก่อนกดร่วมที่อยู่ในช่วงเวลานับให้ด้วย${isPartner ? ' รับสิทธิ์ได้ 1 ครั้งต่อ 1 บัญชี' : ''}` },
        { label: 'ผู้จัด', text: organizer },
      ]
    : [
        { label: 'ระยะเวลา', text: period },
        { label: 'การบันทึก', text: 'บันทึกด้วยตนเองในหน้านี้ ระบบไม่ได้ตรวจสอบให้' },
        { label: 'รางวัล', text: `ยังไม่มี XP หรือของรางวัลสำหรับ${W}นี้` },
        { label: 'ผู้มีสิทธิ์ร่วม', text: 'สมาชิก Chillwaa ทุกคน ไม่มีค่าใช้จ่าย' },
        { label: 'ผู้จัด', text: organizer },
      ];
  const terms = allTerms.filter((term) => !sayTwice(term.label, term.text));
  // Where to go shows while deciding too, so a visitor sees where before joining (owner 2026-10-16);
  // with nothing in the period yet it says so instead of leaving the question open
  const showPlaces = tracked && !plan && !earned && !isEnded && !quest.rule?.posts && !quest.rule?.actions;
  // On a desktop, places sit under the reward while deciding (what you get, then where); once joined they move to the main column
  const placesBesideReward = showPlaces && !joined;
  // A host challenge is done by hosting: it offers to open a ตี้ instead of places to go
  const isHostQuest = Boolean(quest.rule?.asHost);
  // A starter challenge counts posts (QuestRule.posts): its next step is the posting form, not a list of places
  const isPostQuest = Boolean(quest.rule?.posts);
  // Tied to this challenge (owner 2026-11-18): the form says the post counts for it and the post gets its line
  const postHref = `/?share=general:&quest=${encodeURIComponent(quest.id)}&questTitle=${encodeURIComponent(quest.title)}${quest.rule?.posts?.withPlace ? '&withPlace=1' : ''}`;
  // A first-step challenge (QuestRule.actions): its next step is the page where it is done
  const actionLink = questActionLink(quest.rule);
  const memories = earned ? detail.mine?.memories ?? [] : [];
  const finishedDate = earned ? shortDate(detail.mine?.finishedAt) : '';
  const next = earned ? detail.next : null;

  const handleJoin = async () => {
    if (!isLoggedIn) {
      after.ask('join');
      setIsRequireMembershipOpen(true);
      return;
    }
    await joinNow(quest.id);
  };
  const handleLeave = async () => {
    setIsLeaveOpen(false);
    setJustJoined(false);
    const reason = leaveReason === 'อื่นๆ' ? leaveNote.trim() || 'อื่นๆ' : leaveReason;
    const result = await myRewards.leaveQuest(quest.id, reason || undefined);
    setLeaveReason('');
    setLeaveNote('');
    await load();
    showToast(result.ok ? `ยกเลิกการทำ${W}นี้แล้ว` : result.message || 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้งนะ');
  };
  const handleNote = () => {
    const next = Math.min(total, notedProgress + 1);
    setNotedProgress(next);
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify({ ...readNotes(), [quest.id]: next }));
    } catch {
      // The note still shows until the page is left
    }
    showToast(next >= total ? `บันทึกครบ ${total}/${total} แล้ว เก่งมาก` : `บันทึกแล้ว ${next}/${total}`);
  };
  const handleShare = async () => {
    const url = window.location.href;
    const outcome = await shareLink({ title: quest.title, text: earned ? `ฉันทำ${W} "${quest.title}" สำเร็จแล้ว มาลองกัน` : quest.targetGoal || quest.title, url });
    if (outcome === 'copied') {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } else if (outcome === 'failed') showToast(shareFailedMessage(url));
  };

  // The places sit beside the hero on a desktop and after the rules on phones: go to whichever is showing
  const scrollToPlaces = () => {
    setTargetsOpen(true);
    const target = [document.getElementById('places-wide'), document.getElementById('places')].find((el) => el && el.offsetParent !== null);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const onlyType = quest.rule?.targetTypes.length === 1 ? quest.rule.targetTypes[0] : 'spot';
  const placesButton = onlyType === 'community' ? 'ดูตี้ที่นับ' : onlyType === 'fair' ? 'ดูอีเวนต์ที่นับ' : 'ดูที่ที่นับ';

  // One main action for the state the visitor is in
  let mainAction: React.ReactNode = null;
  if (earned) {
    mainAction = (
      <Link href={earnedHref} className={heroButton.primary}>
        {earnedLabel}
        <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </Link>
    );
  } else if (isEnded) {
    mainAction = null;
  } else if (!joined) {
    mainAction = (
      <button type="button" onClick={handleJoin} disabled={isSaving} className={heroButton.primary}>
        {isSaving ? 'กำลังบันทึก…' : `ร่วม${W}นี้`}
      </button>
    );
  } else if (plan) {
    // Joined a plan: today's stamp is the next thing to do
    mainAction = (
      <a href="#plan" className={heroButton.primary}>
        แผนของฉัน
        <ArrowRight className="w-4 h-4 rotate-90" aria-hidden="true" />
      </a>
    );
  } else if (tracked && actionLink) {
    mainAction = (
      <Link href={actionLink.href} className={heroButton.primary}>
        {actionLink.label}
        <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </Link>
    );
  } else if (tracked && isPostQuest) {
    mainAction = (
      <Link href={postHref} className={heroButton.primary}>
        โพสต์โมเมนต์
        <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </Link>
    );
  } else if (tracked && isHostQuest) {
    mainAction = (
      <Link href="/community?create=1" className={heroButton.primary}>
        ตั้งตี้ของฉัน
        <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </Link>
    );
  } else if (tracked) {
    // Joined and counted by the system: the next thing to do is go somewhere that counts
    mainAction = (
      <button type="button" onClick={scrollToPlaces} className={heroButton.primary}>
        {placesButton}
        <ArrowRight className="w-4 h-4 rotate-90" aria-hidden="true" />
      </button>
    );
  } else {
    mainAction = (
      <button type="button" onClick={handleNote} disabled={selfDone} className={heroButton.primary}>
        <Check className="w-4 h-4" aria-hidden="true" />
        บันทึกเอง
      </button>
    );
  }

  // Phones and tablets: the period, where the member stands, share and the one main action stay in reach
  const barStatus = earned
    ? 'ทำสำเร็จแล้ว'
    : isEnded
    ? `${W}นี้จบแล้ว`
    : joined
    ? `คุณร่วมแล้ว · ${current}/${total}`
    : quest.startsInDays
    ? `เริ่มในอีก ${quest.startsInDays} วัน`
    : quest.daysRemaining !== undefined
    ? `เหลือ ${quest.daysRemaining} วัน`
    : '';
  // The bar's one action is the page's main action, so it looks the same: blue, at least 40 px (FLOW_REVIEW 5.5)
  const barButton = 'min-h-10 px-4 py-2.5 rounded-full text-xs sm:text-sm font-bold shrink-0 cursor-pointer active:scale-95 inline-flex items-center gap-1.5';
  const barMain = `${barButton} bg-[#2563EB] hover:bg-[#1D4ED8] text-white disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed`;
  const bottomBar = (
    <MobileNav activeTab={isFun ? 'explore' : activeTab} setActiveTab={setActiveTab} actionBar={(
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-sm font-bold text-slate-900 truncate tabular-nums">
            {[tracked ? gives : 'บันทึกเอง', period].join(' · ')}
          </p>
          <p className={`text-[11px] sm:text-xs font-bold truncate tabular-nums ${earned || joined ? 'text-emerald-700' : isEnded ? 'text-slate-500' : 'text-[#7C3AED]'}`}>{barStatus}</p>
        </div>
        <button
          type="button"
          onClick={handleShare}
          aria-label={`แชร์${W}`}
          className="w-10 h-10 rounded-full border border-slate-200 bg-white flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
        >
          {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Share2 className="w-4 h-4 text-slate-600" />}
        </button>
        {earned ? (
          <Link href={earnedHref} className={barMain}>
            {earnedLabel}
          </Link>
        ) : isEnded ? (
          <button type="button" disabled className={`${barButton} bg-slate-100 text-slate-500 cursor-not-allowed`}>จบแล้ว</button>
        ) : !joined ? (
          <button type="button" onClick={handleJoin} disabled={isSaving} className={barMain}>
            {isSaving ? 'กำลังบันทึก…' : `ร่วม${W}นี้`}
          </button>
        ) : plan ? (
          <a href="#plan" className={barMain}>แผนของฉัน</a>
        ) : tracked && actionLink ? (
          <Link href={actionLink.href} className={barMain}>{actionLink.label}</Link>
        ) : tracked && isPostQuest ? (
          <Link href={postHref} className={barMain}>โพสต์โมเมนต์</Link>
        ) : tracked && isHostQuest ? (
          // Opens the form, as the button on the page does (it only scrolled before)
          <Link href="/community?create=1" className={barMain}>ตั้งตี้ของฉัน</Link>
        ) : tracked ? (
          <a href="#places" onClick={(e) => { e.preventDefault(); scrollToPlaces(); }} className={barMain}>{placesButton}</a>
        ) : (
          <button type="button" onClick={handleNote} disabled={selfDone} className={barMain}>
            <Check className="w-4 h-4" aria-hidden="true" />
            บันทึกเอง
          </button>
        )}
      </div>
    )} />
  );

  // A challenge that counts only ตี้ or only fairs names them; anything else is a place
  const kindWords = { community: { heading: `ตี้ที่นับใน${W}นี้`, unit: 'ตี้', none: 'ยังไม่มีตี้เปิด' }, fair: { heading: `อีเวนต์ที่นับใน${W}นี้`, unit: 'งาน', none: 'ยังไม่มีอีเวนต์' }, spot: { heading: `ที่ที่นับใน${W}นี้`, unit: 'แห่ง', none: 'ยังไม่มีที่ไหนเปิด' } }[onlyType];

  const hostSection = (anchorId: string) => (
    <section id={anchorId} className="space-y-4 scroll-mt-24">
      {joined && <ChallengeChecklist questId={questId} proof={rules?.proof} />}
      <h2 className={SECTION_TITLE}>เปิดตี้ของคุณ</h2>
      <p className={BODY}>ตั้งตี้เรื่องที่คุณชอบ ชวนเพื่อนมาเจอกัน แล้วเช็กอินเพื่อนที่มาถึงจุดนัดในหน้าตี้ของคุณ ครบ {quest.rule?.asHost} คน{W}นี้ก็สำเร็จ</p>
      <Link href="/community?create=1" className="inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold cursor-pointer">
        ตั้งตี้ของฉัน
        <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </Link>
    </section>
  );

  // Where to go for the challenge; shown in the right column on a desktop and after the rules on phones and tablets
  const placesSection = (anchorId: string) => isHostQuest ? hostSection(anchorId) : (
    <section id={anchorId} className="space-y-4 scroll-mt-24">
      {quest.rule?.withFriends && isLoggedIn && <InviteFriendsCard heading questHref={`/challenges/${questId}`} className="rounded-3xl border border-slate-200 bg-white p-5" />}
      {/* The member's checklist: counted, waiting for review, not counted (owner 2026-10-23) */}
      {joined && <ChallengeChecklist questId={questId} proof={rules?.proof} />}
      {/* One line with their photos and how many; opens to the tiles (still in the HTML while closed, for search) */}
      <h2>
      <button
        type="button"
        onClick={() => setTargetsOpen((open) => !open)}
        aria-expanded={targetsOpen}
        aria-controls={`${anchorId}-tiles`}
        className="w-full flex items-center gap-4 rounded-2xl bg-[#F5F3FF] hover:bg-[#EDE9FE] p-3 text-left cursor-pointer transition-colors duration-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB]"
      >
        <span className="relative flex -space-x-3 shrink-0" aria-hidden="true">
          {detail.targets.slice(0, 3).map((target) => (
            <span key={`${target.targetType}:${target.id}`} className="w-10 h-10 rounded-xl overflow-hidden border-2 border-[#F5F3FF] bg-violet-100">
              {/* eslint-disable-next-line @next/next/no-img-element -- covers come from uploads or partners */}
              {target.image && <img src={optimizedImage(target.image, 96)} alt="" loading="lazy" className="w-full h-full object-cover" />}
            </span>
          ))}
          {detail.targets.length === 0 && <span className="w-10 h-10 rounded-xl border-2 border-[#F5F3FF] bg-violet-100" />}
          <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-[#7C3AED] border-2 border-[#F5F3FF] text-[11px] font-bold text-white flex items-center justify-center tabular-nums">
            {detail.targetsTotal || detail.targets.length}
          </span>
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm sm:text-base font-bold text-slate-900">{kindWords.heading}</span>
          <span className="block text-xs font-semibold text-[#5B21B6] tabular-nums truncate">
            {detail.targets.length === 0 ? `${kindWords.none}ในช่วงนี้` : `${(detail.targetsTotal || detail.targets.length).toLocaleString()} ${kindWords.unit} · กดดูว่าไปที่ไหนได้บ้าง`}
          </span>
        </span>
        <ChevronDown className={`w-5 h-5 text-slate-500 shrink-0 transition-transform duration-200 ${targetsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      </h2>
      <div id={`${anchorId}-tiles`} hidden={!targetsOpen} className="space-y-4">
      {detail.browseHref && detail.targetsTotal > detail.targets.length && (
        <div className="flex justify-end">
          <Link href={detail.browseHref} className="inline-flex items-center min-h-11 text-sm font-bold text-[#2563EB] hover:text-[#1D4ED8] hover:underline shrink-0">
            ดูทั้งหมด <span className="tabular-nums">{detail.targetsTotal.toLocaleString()}</span> {kindWords.unit}
          </Link>
        </div>
      )}
      {isDoing && <p className="text-sm font-medium text-slate-600 leading-relaxed">{EVIDENCE_HINTS[detail.minEvidence ?? 'marked']}</p>}
      {detail.targets.length === 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/80 rounded-2xl p-4 sm:p-5 border border-dashed border-slate-200">
          <p className="text-sm font-medium text-slate-700">{kindWords.none}ในช่วง {period} เลย เดี๋ยวมีเมื่อไรจะขึ้นตรงนี้</p>
          {detail.browseHref && (
            <Link href={detail.browseHref} className="inline-flex items-center justify-center min-h-10 px-4 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold whitespace-nowrap cursor-pointer">
              ดูทั้งหมด
            </Link>
          )}
        </div>
      )}
      <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
        {detail.targets.map((target) => (
          <li key={`${target.targetType}:${target.id}`}>
            <Link href={target.href} className="group block rounded-2xl cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB]">
              <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-slate-100">
                {/* A photo that fails to load leaves the plain frame, not a broken-image icon (the ref catches one that failed before the page came alive) */}
                {target.image && <img src={optimizedImage(target.image, 384)} alt="" loading="lazy" ref={(el) => { if (el?.complete && el.naturalWidth === 0) el.style.display = 'none'; }} onError={(e) => { e.currentTarget.style.display = 'none'; }} className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />}
                {target.visited && (
                  <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/95 border border-emerald-200 text-[11px] sm:text-xs font-bold text-emerald-800">
                    <Check className="w-3 h-3" aria-hidden="true" />
                    นับแล้ว
                  </span>
                )}
              </div>
              <p className="mt-2 text-[13px] font-bold leading-snug text-slate-900 line-clamp-2">{target.title}</p>
              {target.detail && <p className="mt-0.5 text-[11px] sm:text-xs font-semibold text-slate-500 tabular-nums truncate">{target.detail}</p>}
            </Link>
          </li>
        ))}
      </ul>
      </div>
    </section>
  );

  return chrome(
    <>
      {/* Opened from a friend's "ชวนไป": doing it together joins the challenge and a group plan (owner 2026-11-11) */}
      {/* "ไปกัน" joined the challenge too: the page shows it joined, with what to do first */}
      <InviteBanner
        className="mt-2"
        isLoggedIn={isLoggedIn}
        myId={authMember?.id}
        onMessage={showToast}
        onAnswered={() => {
          void myRewards.refresh();
          void load().then(() => setJustJoined(true));
        }}
      />

      {/* Hero: the photo carries the feeling; the facts and the one action sit beside it */}
      <section className="mt-2 grid gap-6 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10 lg:items-center">
        <div className="relative aspect-[16/10] rounded-3xl overflow-hidden bg-slate-100">
          {/* A tall poster shows whole over a blurred copy of itself, as on a ตี้ page (DetailHero) */}
          <PosterPhoto src={optimizedImage(quest.badgeCoverImg || quest.image, 1080) || FALLBACK_PHOTO} alt={quest.title} fetchPriority="high" />
          <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 border border-slate-200 shadow-2xs text-[11px] sm:text-xs font-bold text-slate-800">
            <span className="w-1.5 h-1.5 rounded-full bg-[#7C3AED]" aria-hidden="true" />
            {isFun ? 'กิจกรรมสนุกๆ' : 'ชาเลนจ์'}
          </span>
        </div>

        <div className="space-y-4 min-w-0">
          {earned && (
            <p className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-bold text-emerald-800 tabular-nums">
              <Trophy className="w-4 h-4" aria-hidden="true" />
              ทำสำเร็จแล้ว{finishedDate ? ` · ${finishedDate}` : ''}
            </p>
          )}
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-slate-900 leading-tight tracking-tight">{quest.title}</h1>
          {quest.targetGoal && <p className="text-sm font-medium text-slate-600 leading-relaxed max-w-prose">{quest.targetGoal}</p>}

          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <span className={FACT}>
              <Zap className="w-4 h-4 text-[#7C3AED]" aria-hidden="true" />
              <span className="tabular-nums">{tracked ? gives : 'บันทึกเอง'}</span>
            </span>
            {!isEnded && quest.daysRemaining !== undefined && (
              <span className={FACT}>
                <Clock className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span className="tabular-nums">{quest.startsInDays ? `เริ่มในอีก ${quest.startsInDays} วัน` : `เหลือ ${quest.daysRemaining} วัน`}</span>
              </span>
            )}
            {quest.endDate && (
              <span className={FACT}>
                <Calendar className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span className="tabular-nums">{period}</span>
              </span>
            )}
            {participants > 0 && (
              <span className={FACT}>
                <Users className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span className="tabular-nums">{participants.toLocaleString()} คนร่วมทำ</span>
              </span>
            )}
          </div>

          {isEnded && !earned && (
            <div className="flex items-start gap-2 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-sm font-medium text-amber-900">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{joined ? `${W}นี้หมดเขตแล้ว คุณไปได้ ${current}/${total} ครั้งนี้ยังไม่ได้รางวัล ลองดู${W}อื่นที่ยังเปิดอยู่นะ` : `${W}นี้จบไปแล้ว เปิดดูย้อนหลังได้ แต่ร่วมไม่ได้แล้ว`}</span>
            </div>
          )}

          {justJoined && joined && !earned && (
            <div className="flex items-start gap-2 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900" role="status">
              <Check className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-bold">ร่วม{W}นี้แล้ว</p>
                <p className="text-sm font-medium leading-relaxed">
                  {tracked ? `เริ่มได้เลย: ${quest.rule?.posts || quest.rule?.actions || quest.rule?.asHost ? rules?.proof ?? '' : EVIDENCE_HINTS[detail.minEvidence ?? 'marked']}` : 'เริ่มได้เลย ทำครบแต่ละครั้งแล้วกลับมากด "บันทึกเอง" ที่หน้านี้'}
                </p>
              </div>
            </div>
          )}

          {(joined || earned) && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-sm font-bold text-slate-800">
                <span>{earned || selfDone ? 'ทำครบแล้ว เก่งมาก' : 'ความคืบหน้าของคุณ'}</span>
                <span className="tabular-nums">{current}/{total}</span>
              </div>
              <div className="h-2 rounded-full bg-[#F5F3FF] overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={current}>
                <div className="h-full rounded-full bg-[#7C3AED] transition-all duration-300" style={{ width: `${Math.round((current / total) * 100)}%` }} />
              </div>
            </div>
          )}

          <div data-hero-actions className="flex flex-wrap items-center gap-2 pt-1">
            {mainAction}
            {quest.status !== 'ended' && <InvitePill target={{ type: 'quest', id: quest.id }} place={quest.title} isLoggedIn={isLoggedIn} onRequireLogin={() => setIsRequireMembershipOpen(true)} onMessage={showToast} className={heroButton.quiet} />}
            {/* Icon only on phones, so the main button, ชวนไป and แชร์ share one row at 360px (2026-11-12) */}
            <button type="button" onClick={handleShare} aria-label={copied ? 'คัดลอกลิงก์แล้ว' : 'แชร์'} className={`${heroButton.quiet} max-sm:w-12 max-sm:px-0 lg:max-xl:w-12 lg:max-xl:px-0`}>
              {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Share2 className="w-4 h-4" aria-hidden="true" />}
              <span className="max-sm:sr-only lg:max-xl:sr-only">{copied ? 'คัดลอกลิงก์แล้ว' : 'แชร์'}</span>
            </button>
          </div>
          {/* Leaving is a small line under the row, not a pill beside the main button (same row on every detail page, 2026-11-14) */}
          {isDoing && (
            <button type="button" onClick={() => setIsLeaveOpen(true)} className="min-h-11 -mt-1 text-xs sm:text-sm font-semibold text-slate-500 hover:text-slate-700 hover:underline cursor-pointer">
              ยกเลิกการทำ{W}
            </button>
          )}
        </div>
      </section>

      <div className="mt-10 sm:mt-14 grid gap-10 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10 lg:items-start">
        {/* What you get: the reason to join, so it comes first on a phone and stays in view on a desktop */}
        {/* No space-y here: it put a margin under the reward box even while the places below it are hidden on phones */}
        <aside className={`lg:order-2 ${placesBesideReward ? '' : 'lg:sticky lg:top-24'}`}>
          {earned && isPartner && detail.mine?.voucherCode ? (
            <div className="p-5 sm:p-6 rounded-3xl bg-emerald-50 border border-emerald-200 space-y-3">
              <div className="flex items-start gap-2 text-emerald-800">
                <Ticket className="w-5 h-5 mt-0.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm sm:text-base font-bold">คุณได้สิทธิ์จาก {reward.partnerName} และเหรียญ {quest.badgeLabel}</p>
                  <p className="text-sm font-medium">{reward.title}</p>
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-white border border-emerald-200">
                <p className="text-[11px] sm:text-xs font-semibold text-slate-500">รหัสของคุณ แสดงที่หน้าร้าน</p>
                <p className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums tracking-wide break-all">{detail.mine.voucherCode}</p>
                <p className="mt-1 inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-emerald-800">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  {detail.mine.voucherUsedAt ? 'ใช้สิทธิ์ไปแล้ว' : 'พร้อมใช้งาน'}
                </p>
              </div>
              {reward.exclusiveNotice && <p className="text-xs sm:text-sm font-medium text-emerald-800">{reward.exclusiveNotice}</p>}
            </div>
          ) : earned ? (
            <div className="flex items-start gap-2 p-5 sm:p-6 rounded-3xl bg-emerald-50 border border-emerald-200 text-emerald-800">
              <Trophy className="w-5 h-5 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm sm:text-base font-bold">ทำครบแล้ว เก่งมาก</p>
                <p className="text-sm font-medium">
                  {points > 0 && <><span className="tabular-nums">+{points.toLocaleString()} XP</span> และ</>}เหรียญ {quest.badgeLabel} เข้าบัญชีของคุณแล้ว ดูเหรียญได้ในมายฮับ
                </p>
              </div>
            </div>
          ) : tracked ? (
            <div className="p-5 sm:p-6 rounded-3xl bg-[#F5F3FF] border border-slate-200 space-y-4">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">รางวัลเมื่อทำครบ</h2>
              {/* XP said once (2026-11-30: it was the first line, the second and the note under them) */}
              <ul className="space-y-3">
                {isPartner && (
                  <li className="flex items-start gap-3">
                    <Ticket className="w-5 h-5 mt-0.5 text-[#7C3AED] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 space-y-0.5">
                      <span className="block text-sm sm:text-base font-bold text-slate-900">{reward.title}</span>
                      {reward.exclusiveNotice && <span className="block text-xs sm:text-sm font-medium text-slate-600">{reward.exclusiveNotice}</span>}
                    </span>
                  </li>
                )}
                {points > 0 && (
                  <li className="flex items-start gap-3">
                    <Zap className="w-5 h-5 mt-0.5 text-[#7C3AED] shrink-0" aria-hidden="true" />
                    <span className={BODY}>
                      <strong className="font-bold text-slate-900 tabular-nums">+{points.toLocaleString()} XP</strong> เข้าบัญชีทันที
                      {!isPartner && (
                        <>
                          {' '}นำไป<Link href="/rewards" className="font-semibold text-[#2563EB] hover:underline">แลกของรางวัล</Link>ได้ตลอดเวลา
                        </>
                      )}
                    </span>
                  </li>
                )}
                <li className="flex items-center gap-3">
                  <Award className="w-5 h-5 text-[#7C3AED] shrink-0" aria-hidden="true" />
                  <span className={BODY}>
                    เหรียญ <strong className="font-bold text-slate-900">{quest.badgeLabel}</strong>
                  </span>
                </li>
              </ul>
              {/* The note only when it adds something: the partner's code, or a challenge's own terms (not the generic
                  "นำ XP ไปเลือกของรางวัล…", said in the XP line now) */}
              {(isPartner || (reward.terms && reward.terms !== GENERIC_HUB_TERMS)) && (
                <p className="pt-3 border-t border-slate-200 text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">
                  {isPartner ? 'ทำครบแล้วรหัสรับสิทธิ์ของคุณจะขึ้นในหน้านี้ ' : ''}
                  {reward.terms}
                </p>
              )}
            </div>
          ) : (
            <div className="p-5 sm:p-6 rounded-3xl bg-slate-50 border border-slate-200 space-y-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">{W}แบบบันทึกเอง</h2>
              <p className={BODY}>{SELF_NOTED_HINT}</p>
            </div>
          )}

          {/* The places that count come right after the reward on a desktop: what you get, then where to go for it */}
          {placesBesideReward && <div className="hidden lg:block mt-10">{placesSection('places-wide')}</div>}
        </aside>

        <div className="lg:order-1 flex flex-col gap-10 min-w-0">
          {/* Done: the places the member went, with their own photos, kept as the memory of the challenge */}
          {memories.length > 0 && (
            <section className="space-y-4 order-1">
              <div className="space-y-1">
                <h2 className={SECTION_TITLE}>ความทรงจำจาก{W}นี้</h2>
                <p className="text-sm font-medium text-slate-600 leading-relaxed">ที่ที่คุณไปมาจนทำสำเร็จ เรียงตามวันที่ไป</p>
              </div>
              <ol className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                {memories.map((memory, index) => (
                  <li key={`${memory.targetType}:${memory.id}`}>
                    <Link href={memory.href} className="group block rounded-2xl cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB]">
                      <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-slate-100">
                        {memory.image && <img src={optimizedImage(memory.image, 384)} alt="" loading="lazy" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />}
                        <span className="absolute top-2 left-2 w-7 h-7 rounded-full bg-white/95 border border-slate-200 text-xs font-bold text-slate-800 flex items-center justify-center tabular-nums" aria-hidden="true">
                          {index + 1}
                        </span>
                      </div>
                      <p className="mt-2 text-[13px] font-bold leading-snug text-slate-900 line-clamp-2">{memory.title}</p>
                      <p className="mt-0.5 text-[11px] sm:text-xs font-semibold text-slate-500 tabular-nums truncate">
                        {shortDate(memory.at)}
                        {memory.ownPhoto ? ' · รูปของคุณ' : ''}
                      </p>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Done: one challenge to go on with */}
          {next && (
            <section className="space-y-4 order-1">
              <h2 className={SECTION_TITLE}>ลอง{W}ถัดไปไหม</h2>
              <Link
                href={`/challenges/${encodeURIComponent(next.id)}`}
                className="group flex items-center gap-4 p-3 rounded-3xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-colors duration-200 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <div className="w-24 sm:w-28 aspect-square rounded-2xl overflow-hidden bg-slate-100 shrink-0">
                  <img src={next.image || FALLBACK_PHOTO} alt="" loading="lazy" className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="text-sm sm:text-base font-bold text-slate-900 line-clamp-2">{next.title}</p>
                  {next.rewardTitle && <p className="text-xs sm:text-sm font-medium text-slate-600 line-clamp-1">{next.rewardTitle}</p>}
                  {next.rewardPoints > 0 && (
                    <p className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#5B21B6] tabular-nums">
                      <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                      +{next.rewardPoints.toLocaleString()} XP
                    </p>
                  )}
                </div>
                <ArrowRight className="w-5 h-5 ml-auto text-slate-500 shrink-0" aria-hidden="true" />
              </Link>
            </section>
          )}

          {(about || !quest.targetGoal) && (
            <section className="space-y-3 order-2">
              <h2 className={SECTION_TITLE}>รายละเอียด{W}</h2>
              <p className={`${BODY} max-w-prose`}>{about || 'ชวนออกไปใช้ชีวิต ลองทำสิ่งใหม่ และเจอผู้คนที่ชอบอะไรคล้ายกัน'}</p>
            </section>
          )}

          {/* What to do each time, in the words of who made it. It stays after joining, when it is needed most */}
          {howTo.length > 0 && !earned && (
            <section className="space-y-4 order-2">
              <h2 className={SECTION_TITLE}>ทำแบบนี้</h2>
              <ol className="space-y-3">
                {howTo.map((step, index) => (
                  <li key={index} className="flex items-start gap-3">
                    <span className="w-7 h-7 rounded-full bg-[#F5F3FF] text-[#5B21B6] text-sm font-bold flex items-center justify-center shrink-0 tabular-nums" aria-hidden="true">{index + 1}</span>
                    <span className={`${BODY} pt-1`}>{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* How to join: gone once joined, where the checklist and the places take over */}
          {!joined && !earned && !isEnded && (
            <section className="space-y-4 order-3">
              <h2 className={SECTION_TITLE}>ขั้นตอนการเข้าร่วม</h2>
              <ol className="space-y-3">
                {steps.map((step, index) => (
                  <li key={step} className="flex items-start gap-3">
                    <span className="w-7 h-7 rounded-full bg-[#F5F3FF] text-[#5B21B6] text-sm font-bold flex items-center justify-center shrink-0 tabular-nums" aria-hidden="true">
                      {index + 1}
                    </span>
                    <span className={`${BODY} pt-1`}>{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* The fine print is open at first (owner 2026-11-08) and can fold away */}
          <details open className="group order-5">
            <summary className="flex items-center justify-between gap-3 min-h-11 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <h2 className={SECTION_TITLE}>กติกาและเงื่อนไข</h2>
              <ChevronDown className="w-5 h-5 text-slate-500 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <dl className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
              {terms.map((term) => (
                <div key={term.label} className="grid grid-cols-1 sm:grid-cols-[9rem_1fr] gap-x-4 gap-y-0.5 py-3">
                  <dt className={RULE_LABEL}>{term.label}</dt>
                  <dd className="text-sm font-medium text-slate-800 leading-relaxed">{term.text}</dd>
                </div>
              ))}
            </dl>
          </details>

          {/* Deciding: on phones and tablets the places come right after the rules (owner 2026-10-16).
              Doing: where to go is the page's job, so they lead the main column on every screen. */}
          {showPlaces && <div className={joined ? 'order-0' : 'lg:hidden order-5'}>{placesSection('places')}</div>}
          {plan && (
            <div className={joined ? 'order-0' : 'order-2'}>
              <ChallengePlan questId={questId} title={quest.title} plan={plan} joined={joined} isEnded={isEnded} onProgress={() => void load()} onToast={showToast} />
            </div>
          )}

          {/* empty:hidden: with nobody on it yet both draw nothing, and the empty box kept a gap above the related row */}
          <div className="order-6 empty:hidden">
            <QuestFriendsDoing questId={quest.id} refreshKey={joined} className="mb-4" />
            <EventAttendees
              src={`/api/quests/${encodeURIComponent(quest.id)}/members`}
              title="ใครทำอยู่บ้าง"
              total={participants}
              refreshKey={joined}
            />
          </div>

        </div>
      </div>

      <RelatedChallengeTiles title={`${W}อื่นที่น่าลอง`} allHref={isFun ? "/this-week" : "/challenges"} titleClassName={SECTION_TITLE} quests={detail.related ?? []} />

      {isLeaveOpen && (
        <DialogShell onClose={() => setIsLeaveOpen(false)} size="sm" title={`ยกเลิก${W}นี้ใช่ไหม`} subtitle={tracked ? 'ที่ที่คุณไปมาแล้วยังนับอยู่ กลับมาร่วมใหม่ได้ทุกเมื่อก่อนหมดเขต' : 'กลับมาร่วมใหม่ได้ทุกเมื่อก่อนหมดเขต'}>
          {/* The reason is asked, never demanded: stopping must stay as easy as joining */}
          <fieldset className="mb-5">
            <legend className="text-sm font-bold text-slate-900">บอกเหตุผลสักนิดได้ไหม <span className="font-medium text-slate-500">(ไม่บังคับ)</span></legend>
            <div className="mt-2 space-y-1.5">
              {LEAVE_REASONS.map((reason) => (
                <label key={reason} className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-sm font-medium cursor-pointer ${leaveReason === reason ? 'border-slate-900 bg-slate-50 text-slate-900' : 'border-slate-200 text-slate-700 hover:border-slate-300'}`}>
                  <input type="radio" name="leave-reason" value={reason} checked={leaveReason === reason} onChange={() => setLeaveReason(reason)} className="w-4 h-4 accent-slate-900" />
                  {reason}
                </label>
              ))}
            </div>
            {leaveReason === 'อื่นๆ' && (
              <>
                <label htmlFor="leave-note" className="sr-only">เหตุผลอื่น</label>
                <input
                  id="leave-note"
                  type="text"
                  maxLength={150}
                  value={leaveNote}
                  onChange={(e) => setLeaveNote(e.target.value)}
                  placeholder="เล่าสั้นๆ ได้เลย"
                  className="mt-2 w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] placeholder:text-slate-500"
                />
              </>
            )}
          </fieldset>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2">
            <button type="button" data-autofocus onClick={() => setIsLeaveOpen(false)} className={dialogButton.quiet}>
              ทำ{W}ต่อ
            </button>
            <button type="button" onClick={handleLeave} className={dialogButton.secondary}>
              ยืนยันยกเลิก
            </button>
          </div>
        </DialogShell>
      )}
    </>,
    bottomBar
  );
}
