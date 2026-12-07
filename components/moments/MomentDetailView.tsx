'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp, Eye, Flag, MoreHorizontal, Send, Trash2, UserMinus, X } from 'lucide-react';
import { InviteIcon } from '@/components/icons/InviteIcon';
import { ClosedOptionsLine } from '@/components/moments/ClosedOptionsLine';
import { CommentIcon, LikeIcon, SaveIcon, SendIcon } from '@/components/icons/ActionIcons';
import { CommentThread, MomentAvatar, ReplyingTo, type ThreadComment } from '@/components/moments/CommentThread';
import { threadPeople, useMentionPicker } from '@/components/moments/MentionPicker';
import { TaggedFriends } from '@/components/moments/TaggedFriends';
import { LikersDialog } from '@/components/moments/LikersDialog';
import { markVia } from '@/lib/social/via';
import { useMemberSession } from '@/lib/useMemberSession';
import { SHARE_PARAM, SHARE_REF, shareUrl } from '@/lib/social/shareLink';
import type { FeedItem } from '@/lib/moments/service';
import { DialogShell, dialogButton, lockPageScroll } from '@/components/auth/DialogShell';
import { AuthorClips, type AuthorLine } from '@/components/moments/AuthorClips';
import { CaptionText } from '@/components/moments/CaptionText';
import { ClipPlayer } from '@/components/moments/ClipPlayer';
import { SongBadge } from '@/components/moments/SongBadge';
import { AchievementLine } from '@/components/moments/AchievementLine';
import { ShareSheet } from '@/components/moments/ShareSheet';
import { InviteSheet, useMomentInvited } from '@/components/invites/InviteSheet';
import { InviteBanner } from '@/components/invites/InviteBanner';
import { MomentPhotos } from '@/components/moments/MomentPhotos';
import { REPORT_REASONS, call } from '@/components/home/HomeMomentFeed';
import { PhotoViewer } from '@/components/PhotoViewer';
import { MomentsChrome, type MomentsChromeContext } from '@/components/moments/MomentsChrome';
import { useClamped } from './useClamped';
import { REEL_COVERS, useReelSwipe } from './useReelSwipe';

import { MOMENT_TARGETS, isMomentTarget, momentHasPlace, momentTargetHref, momentTitle } from '@/components/moments/momentTargets';
import { targetLiveText } from '@/components/moments/targetLiveText';
import { inviteViaLine } from '@/components/moments/lineInvite';
import { clipsAfter, markReturning, showcaseUrlFor, updateSavedMoment } from '@/components/moments/momentsReturn';
import type { SourceImpact } from '@/lib/social/actionLog';

const Avatar = MomentAvatar;

const iconButton =
  'inline-flex items-center gap-1.5 h-10 px-3 rounded-full text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors duration-200 tabular-nums focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#2563EB]';

/**
 * The buttons down the side of a clip. Like TikTok and Reels, each keeps a fixed slot whatever its count says, so a
 * tap never moves the column (the heart jumped up when the first like split its number off, 2026-11-15)
 */
const railBase =
  'flex min-w-14 flex-col items-center justify-center gap-1 rounded-full text-[13px] font-semibold text-white tabular-nums cursor-pointer active:scale-90 transition-transform [text-shadow:0_1px_3px_rgb(0_0_0/0.8)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-white';
const railButton = `${railBase} min-h-12`;

interface DetailProps {
  initialMoment: FeedItem;
  /** The reader tapped the clip in a feed or grid, so it opens filling the screen */
  openFullScreen?: boolean;
  /** Opened from a profile (?by=1): the Reel stays with this member's clips */
  authorOnly?: boolean;
}

/** The Reel (FEED_PLAN step 3): swiping up or down in full screen steps through clips without leaving the page */
interface ReelProps {
  /** The clip this many places on in the line (negative: before) */
  clipAt: (by: number) => FeedItem | undefined;
  step: (by: number, swiped?: boolean) => void;
  /** Which way this clip came in, for its slide; 'swipe': a finger already brought it in */
  enteredFrom?: 1 | -1 | 'swipe';
  /** The moment first opened: the feed's saved place names it */
  returnId: string;
  /** Leaving full screen goes Back to where the first clip was tapped */
  backOnLeave: boolean;
  /** This clip came from the Reel's line, not from the server page, so it is read whole in the browser */
  fromQueue: boolean;
  onFullChange: (full: boolean) => void;
  /** The member's clips beside the Reel (a swipe to the left, or a tap on the face); none for an author without a page */
  aside?: { page: React.RefObject<HTMLElement | null>; near: () => void; open: () => void };
  /** That page lies over the clip */
  isCovered: boolean;
  /** Playing one member's clips from that page: leaving goes back to it */
  leaveToClips?: () => void;
  /** Followed from the page beside the Reel, or here */
  isFollowed: boolean;
  onFollowed: () => void;
}

/** One turn of a wheel or a held key sends many events: the next step waits this long after the last */
const STEP_PAUSE_MS = 650;
let lastStepAt = 0;
const REEL_HINT_KEY = 'chillwaa:reel-hint-seen';
const REEL_SIDE_HINT_KEY = 'chillwaa:reel-side-hint-seen';
/** Each swipe hint shows once per device; with storage blocked it simply shows again next time */
function reelHintSeen(key: string, seen?: true): boolean {
  try {
    if (seen) localStorage.setItem(key, '1');
    return Boolean(localStorage.getItem(key));
  } catch {
    return false;
  }
}

function DetailBody({ initialMoment, openFullScreen = false, reel, isLoggedIn, requireLogin, showToast }: DetailProps & { reel?: ReelProps } & MomentsChromeContext) {
  const router = useRouter();
  const me = useMemberSession().member;
  const myId = me?.id;
  const [moment, setMoment] = useState(initialMoment);
  useMomentInvited((id, count) => id === moment.id && setMoment((m) => ({ ...m, invitesCount: count })));
  const [viewer, setViewer] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string | null>(null);
  // Long threads open on the newest few; every comment is still in the server HTML
  const [showAllComments, setShowAllComments] = useState(false);
  const [showFullCaption, setShowFullCaption] = useState(false);
  // "ดูเพิ่มเติม" on a clip: more text below, or a title the two lines really cut off
  const [titleRef, titleCut] = useClamped<HTMLHeadingElement>(!showFullCaption);
  /** Own comment waiting for "ลบเลย": deleting cannot be undone, so it takes a second tap */
  const [replyTo, setReplyTo] = useState<ThreadComment | null>(null);
  const commentInput = useRef<HTMLInputElement>(null);
  const mention = useMentionPicker({ value: comment, setValue: setComment, fieldRef: commentInput, extra: threadPeople(moment) });
  const [isFull, setIsFull] = useState(openFullScreen && Boolean(initialMoment.video));
  const openedFull = useRef(reel ? reel.backOnLeave : isFull);
  const returnId = reel?.returnId ?? initialMoment.id;
  const onFullChange = reel?.onFullChange;
  useEffect(() => onFullChange?.(isFull), [isFull, onFullChange]);
  // The cover has the clip's shape: full screen on a computer, a tall clip leaves room, so its words and buttons sit right beside it
  const clipRatio = initialMoment.imageRatio ?? 9 / 16;
  /** Full screen only: the comments open over the clip and it keeps playing */
  const [commentsOpen, setCommentsOpen] = useState(false);
  // Any member can tap the number to see who sent a heart, like IG (owner 2026-11-13)
  const [likersOpen, setLikersOpen] = useState(false);
  const canSeeLikers = Boolean(isLoggedIn && moment.likesCount > 0);
  // The author sees what the post brought: people who went, joined or saved after coming from it (docs/TRACEABILITY.md)
  const [impact, setImpact] = useState<PostImpact | null>(null);
  useEffect(() => {
    if (!moment.isMine) return;
    let alive = true;
    fetch(`/api/moments/${encodeURIComponent(moment.id)}/impact`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => alive && json?.impact && setImpact(json.impact))
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, [moment.id, moment.isMine]);
  // Opened from a shared link (?s=<member>): count the open and remember the sharer for 30 days (docs/TRACEABILITY.md),
  // then drop ?s= from the address so copying it does not pass the sharer on
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharer = params.get(SHARE_PARAM);
    if (!sharer || !SHARE_REF.test(sharer) || !window.location.pathname.endsWith(`/${encodeURIComponent(moment.id)}`)) return;
    fetch(`/api/moments/${encodeURIComponent(moment.id)}/opened`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sharer }), keepalive: true }).catch(() => {});
    params.delete(SHARE_PARAM);
    const rest = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  }, [moment.id]);
  const besideClip = isFull && clipRatio <= 0.8 && !commentsOpen;

  // Filling the screen with the buttons kept: the browser's own full screen would hand an iPhone to its plain player
  useEffect(() => {
    if (!isFull) return;
    // The shared, counted lock: a dialog open on top of this page can close in either order (owner 2026-11-09)
    return lockPageScroll();
  }, [isFull]);

  /** Back where the tap came from; otherwise (opened here, or a shared link) to this moment's page. True: it went back */
  const leaveToClips = reel?.leaveToClips;
  const leaveFull = useCallback(() => {
    setCommentsOpen(false);
    if (leaveToClips) {
      leaveToClips();
      return true;
    }
    const isBack = openedFull.current && window.history.length > 1;
    if (isBack) router.back();
    else setIsFull(false);
    return isBack;
  }, [router, leaveToClips]);

  const isCovered = Boolean(reel?.isCovered);
  useEffect(() => {
    if (!isFull || isCovered) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (commentsOpen) setCommentsOpen(false);
      else leaveFull();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFull, isCovered, commentsOpen, leaveFull]);

  // Ready to type on a computer; on a phone the keyboard would cover the clip, so it waits for a tap on the box
  useEffect(() => {
    if (commentsOpen && window.matchMedia('(min-width: 1024px)').matches) commentInput.current?.focus();
  }, [commentsOpen]);

  // The server page is the same for everyone; the signed-in member's likes, saves and own comments are read here
  useEffect(() => {
    if (!isLoggedIn && !reel?.fromQueue) return;
    let active = true;
    fetch(`/api/moments/${encodeURIComponent(initialMoment.id)}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => active && json?.moment && setMoment(json.moment))
      .catch(() => undefined);
    return () => {
      active = false;
    };
    // reel.fromQueue is fixed for this clip
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn, initialMoment.id]);

  // Back to the grid where the reader left it: the link goes to the tab it was opened from, and the browser's Back works the same
  const [savedGrid, setSavedGrid] = useState<string | null>(null);
  const backHref = savedGrid ?? '/moments';
  // Says where it goes: opened from the Home feed (a post, a clip, the Circles), it goes back there
  const backLabel = savedGrid === '/' ? 'กลับหน้าหลัก' : 'โมเมนต์ทั้งหมด';
  useEffect(() => {
    setSavedGrid(showcaseUrlFor(returnId));
    const onBack = () => markReturning(returnId);
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [returnId]);

  // Up and down through the clips: a swipe on a phone, the wheel, the arrow keys or the buttons on a computer
  const canStep = Boolean(reel && isFull && !commentsOpen && !isCovered);
  const stepBy = useCallback(
    (by: 1 | -1) => {
      if (!reel?.clipAt(by) || Date.now() - lastStepAt < STEP_PAUSE_MS) return;
      lastStepAt = Date.now();
      reel.step(by);
    },
    [reel]
  );
  const reelBox = useRef<HTMLDivElement>(null);
  useReelSwipe(reelBox, canStep, { has: (by) => Boolean(reel?.clipAt(by)), step: (by) => reel?.step(by, true), leave: leaveFull, aside: reel?.aside });
  useEffect(() => {
    if (!canStep) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea')) return;
      if (e.key === 'ArrowDown') stepBy(1);
      if (e.key === 'ArrowUp') stepBy(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canStep, stepBy]);
  // Swiped in, the clip's cover is already in place: only its words and buttons still have to appear
  const swipedIn = reel?.enteredFrom === 'swipe' ? 'motion-safe:animate-reel-words' : '';
  // Once per device each, a phone is told it can swipe on, and on a later clip that the member's clips are to the left
  const [hint, setHint] = useState<'next' | 'side' | null>(null);
  const hasNext = Boolean(reel?.clipAt(1));
  const hasAside = Boolean(reel?.aside);
  const steppedIn = reel?.enteredFrom !== undefined;
  useEffect(() => {
    if (!canStep) return;
    const kind = hasNext && !reelHintSeen(REEL_HINT_KEY) ? 'next' : hasAside && steppedIn && !reelHintSeen(REEL_SIDE_HINT_KEY) ? 'side' : null;
    if (!kind) return;
    // A moment after the clip starts, then gone by itself
    const show = setTimeout(() => {
      reelHintSeen(kind === 'next' ? REEL_HINT_KEY : REEL_SIDE_HINT_KEY, true);
      setHint(kind);
    }, 600);
    const hide = setTimeout(() => setHint(null), 3200);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [canStep, hasNext, hasAside, steppedIn]);

  // Hearts, saves and comments given here show on the card when the reader goes back
  useEffect(() => {
    updateSavedMoment(moment.id, { isLiked: moment.isLiked, likesCount: moment.likesCount, commentsCount: moment.commentsCount, isSaved: moment.isSaved });
  }, [moment.id, moment.isLiked, moment.likesCount, moment.commentsCount, moment.isSaved]);

  const url = `/api/moments/${encodeURIComponent(moment.id)}`;
  const title = momentTitle(moment.caption);
  // Share off hides แชร์ and ชวนไป for everyone, the author too (owner 2026-11-27)
  const mayShare = !moment.sharesOff;
  const rest = moment.caption.slice(moment.caption.indexOf(title) + title.length).trim();
  const target = isMomentTarget(moment.targetType) ? MOMENT_TARGETS[moment.targetType] : null;
  const targetHref = momentTargetHref(moment.targetType, moment.targetId);
  const place = moment.targetTitle || moment.location;
  const live = targetLiveText(moment.live ?? initialMoment.live);
  /** Comments before the newest three, folded until the reader opens them */
  // The newest three threads show first
  const hiddenComments = Math.max(0, moment.comments.filter((c) => !c.parentId).length - 3);

  // "ติดตาม" by the name for someone not followed yet, like the feed (owner 2026-11-08); after the tap it reads "กำลังติดตาม"
  const [justFollowed, setJustFollowed] = useState(false);
  const [isFollowBusy, setIsFollowBusy] = useState(false);
  const showFollow = Boolean(moment.authorId) && !moment.isMine && !moment.isSample && (justFollowed || (!moment.isFollowingAuthor && !reel?.isFollowed));
  const follow = async () => {
    if (!isLoggedIn) return requireLogin('เพื่อติดตาม');
    if (!moment.authorId || isFollowBusy) return;
    // Answers at once and goes back with a message if the server says no, like the feed
    setIsFollowBusy(true);
    setJustFollowed(true);
    setMoment((m) => ({ ...m, isFollowingAuthor: true }));
    const result = await call(`/api/members/${encodeURIComponent(moment.authorId)}/actions`, 'POST', { action: 'follow' });
    setIsFollowBusy(false);
    if (result.ok) return reel?.onFollowed();
    setJustFollowed(false);
    setMoment((m) => ({ ...m, isFollowingAuthor: false }));
    showToast(result.message);
  };
  const followLink = (onDark: boolean, place = '') =>
    showFollow &&
    (justFollowed ? (
      <span className={`shrink-0 text-sm ${place} ${onDark ? 'text-white/80' : 'text-slate-500'}`}>กำลังติดตาม</span>
    ) : (
      <button
        type="button"
        onClick={follow}
        disabled={isFollowBusy}
        aria-label={`ติดตาม ${moment.userName}`}
        className={`shrink-0 text-sm ${place} font-semibold pointer-events-auto hover:underline disabled:opacity-60 cursor-pointer ${onDark ? 'text-white' : 'text-[#2563EB] hover:text-[#1D4ED8]'}`}
      >
        ติดตาม
      </button>
    ));

  const toggle = (action: 'like' | 'unlike' | 'save' | 'unsave') => {
    if (!isLoggedIn) return requireLogin();
    const apply = (act: typeof action) => (m: FeedItem) =>
      act === 'like' || act === 'unlike' ? { ...m, isLiked: act === 'like', likesCount: m.likesCount + (act === 'like' ? 1 : -1) } : { ...m, isSaved: act === 'save' };
    const undo = { like: 'unlike', unlike: 'like', save: 'unsave', unsave: 'save' } as const;
    setMoment(apply(action));
    call(`${url}/actions`, 'POST', { action }).then((result) => {
      if (!result.ok) {
        setMoment(apply(undo[action]));
        showToast(result.message);
        return;
      }
      // The post's place or อีเวนต์ is saved to My Hub too (owner 2026-11-12)
      if (action === 'save' && moment.targetTitle && (moment.targetType === 'spot' || moment.targetType === 'fair')) showToast(`เก็บ ${moment.targetTitle} ไว้ในมายฮับด้วย ชวนเพื่อนไปได้เลย`);
    });
  };

  const sendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = comment.trim();
    if (!text || isBusy) return;
    // Shows at once with the box cleared, like the feed; if it cannot be sent the words come back to the box
    const parent = replyTo;
    const people = mention.mentions;
    const pendingId = `pending-${Date.now()}`;
    const pending = {
      id: pendingId, userName: me?.displayName ?? '', userAvatar: me?.avatarUrl ?? '', text, timeAgo: 'เมื่อสักครู่นี้', createdAt: new Date().toISOString(),
      isMine: true, parentId: parent?.id, authorId: null, mentions: people, likesCount: 0, isLiked: false, canDelete: false,
    } as FeedItem['comments'][number];
    setIsBusy(true);
    setMoment((m) => ({ ...m, comments: [...m.comments, pending], commentsCount: m.commentsCount + 1 }));
    setComment('');
    mention.reset();
    setReplyTo(null);
    const result = await call(`${url}/actions`, 'POST', { action: 'comment', text, parentId: parent?.id, mentions: people.map((m) => m.id) });
    setIsBusy(false);
    if (result.ok && result.moment) return setMoment(result.moment);
    setMoment((m) => ({ ...m, comments: m.comments.filter((c) => c.id !== pendingId), commentsCount: m.commentsCount - 1 }));
    setComment(text);
    setReplyTo(parent);
    showToast(result.message);
  };

  const actOnComment = async (body: { action: 'like_comment' | 'unlike_comment' | 'delete_comment'; commentId: string }) => {
    const result = await call(`${url}/actions`, 'POST', body);
    if (!result.ok || !result.moment) {
      showToast(result.message);
      return false;
    }
    setMoment(result.moment);
    return true;
  };
  const answer = (c: ThreadComment) => {
    setReplyTo(c);
    requestAnimationFrame(() => commentInput.current?.focus());
  };

  // A member's share is counted once (BE-368); a visitor can share too, uncounted
  const countShare = () => {
    if (!isLoggedIn) return;
    void call(`${url}/actions`, 'POST', { action: 'share' }).then((result) => {
      if (result.ok && result.moment) setMoment((m) => ({ ...m, sharesCount: result.moment?.sharesCount ?? m.sharesCount }));
    });
  };
  const share = async () => {
    // The link carries who shared it (docs/TRACEABILITY.md step 5)
    const link = shareUrl(window.location.origin, moment.id, me?.id);
    if (navigator.share) {
      const outcome = await navigator.share({ title: title || 'โมเมนต์', url: link }).then(() => 'shared', (err: DOMException) => (err.name === 'AbortError' ? 'cancelled' : 'failed'));
      if (outcome === 'shared') countShare();
      if (outcome !== 'failed') return;
    }
    if (!navigator.clipboard) return showToast(link);
    navigator.clipboard.writeText(link).then(
      () => {
        showToast('คัดลอกลิงก์แล้ว');
        countShare();
      },
      () => showToast(link)
    );
  };

  // The share button opens the send sheet (invite friends, LINE, the link), like the feed
  const [sharing, setSharing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const removeMyTag = async () => {
    const result = await call(`${url}/actions`, 'POST', { action: 'untag' });
    if (!result.ok) return showToast(result.message);
    setMoment((m) => ({ ...m, isTaggedMe: false, tagged: m.tagged?.filter((person) => person.id !== myId) }));
    showToast('เอาแท็กของคุณออกแล้ว');
  };

  const deleteMoment = async () => {
    setIsBusy(true);
    const result = await call(url, 'DELETE');
    setIsBusy(false);
    setConfirmDelete(false);
    if (!result.ok) return showToast(result.message);
    updateSavedMoment(moment.id, null);
    markReturning(moment.id);
    router.push(backHref, { scroll: !savedGrid });
  };

  const sendReport = async () => {
    if (!reportReason) return;
    setIsBusy(true);
    const result = await call(`${url}/actions`, 'POST', { action: 'report', reason: reportReason });
    setIsBusy(false);
    if (!result.ok) return showToast(result.message);
    setReportReason(null);
    setMoment((m) => ({ ...m, hasReported: true }));
    showToast('ส่งรายงานให้ทีมงานแล้ว ขอบคุณที่ช่วยกันดูแล');
  };

  return (
    <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-28 xl:pb-16">
      <Link href={backHref} scroll={!savedGrid} onClick={() => markReturning(moment.id)} className="inline-flex items-center gap-1.5 min-h-10 text-sm font-bold text-slate-600 hover:text-slate-900">
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        {backLabel}
      </Link>

      {/* Opened from a friend's "ชวนไป": answer in one tap (owner 2026-11-10) */}
      <InviteBanner className="mt-3" isLoggedIn={isLoggedIn} myId={myId} onMessage={showToast} />

      <article className="mt-3 grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10 items-start">
        {/* A clip fills the screen with everything on it, like a Reel; the place and the comments follow */}
        {moment.video ? (
          <>
          {/* Opened from a feed, a swipe to the right goes back there: plain white shows behind the clip, not this page */}
          {canStep && reel?.backOnLeave && !leaveToClips && <div className="fixed inset-0 z-[60] bg-white" aria-hidden="true" />}
          <div
            ref={reelBox}
            style={{ '--clip-w': `min(100vw, calc(100dvh * ${clipRatio}))` } as React.CSSProperties}
            onWheel={canStep ? (e) => Math.abs(e.deltaY) > 25 && stepBy(e.deltaY > 0 ? 1 : -1) : undefined}
            className={`bg-black ${canStep ? 'touch-none' : 'overflow-hidden'} ${isFull ? `fixed inset-0 z-[60] ${commentsOpen ? 'bottom-[70dvh] lg:bottom-0 lg:right-[400px]' : ''} ${reel?.enteredFrom === 1 ? 'motion-safe:animate-reel-up' : reel?.enteredFrom === -1 ? 'motion-safe:animate-reel-down' : ''}` : 'relative -mx-4 sm:mx-0 sm:rounded-3xl h-[calc(100dvh-14rem)] xl:h-[calc(100dvh-9rem)] min-h-[340px] lg:sticky lg:top-24'}`}
          >
            <ClipPlayer
              url={moment.video.url}
              startS={moment.video.startS}
              durationS={moment.video.durationS}
              poster={moment.images[0]}
              label={title || `คลิปจาก ${place || moment.userName}`}
              onTap={isFull ? undefined : () => setIsFull(true)}
              onDoubleTap={moment.likesOff ? undefined : () => !moment.isLiked && toggle('like')}
              showTime={isFull}
              fullScreen={isFull}
              isCovered={isCovered}
              className="absolute inset-0"
            />
            {/* The clips around this one, above and below the screen: their covers come in with the finger, and the next
                clip loads behind its cover while this one plays (off the screen, not display:none, which iPhones do not load). They take touches: a quick second swipe starts on one */}
            {canStep &&
              Array.from({ length: REEL_COVERS * 2 + 1 }, (_, i) => i - REEL_COVERS).map((by) => {
                if (by === 0) return null;
                const clip = reel?.clipAt(by);
                return (
                  <div key={by} aria-hidden="true" style={{ top: `${by * 100}%` }} className="absolute inset-x-0 h-full bg-black">
                    {by === 1 && clip?.video && <video src={clip.video.url} preload="auto" muted playsInline tabIndex={-1} className="absolute inset-0 w-full h-full object-contain" />}
                    {/* eslint-disable-next-line @next/next/no-img-element -- the same address as the player's cover, so it is already there */}
                    {clip?.images[0] && <img src={clip.images[0]} alt="" className="absolute inset-0 w-full h-full object-contain" />}
                  </div>
                );
              })}
            {canStep && (
              <div className="hidden lg:flex absolute right-6 top-1/2 -translate-y-1/2 z-10 flex-col gap-3">
                <button type="button" onClick={() => stepBy(-1)} disabled={!reel?.clipAt(-1)} aria-label="คลิปก่อนหน้า" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-30 disabled:cursor-default cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-white">
                  <ChevronUp className="h-6 w-6" aria-hidden="true" />
                </button>
                <button type="button" onClick={() => stepBy(1)} disabled={!reel?.clipAt(1)} aria-label="คลิปถัดไป" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-30 disabled:cursor-default cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-white">
                  <ChevronDown className="h-6 w-6" aria-hidden="true" />
                </button>
              </div>
            )}
            {hint && (
              <span role="status" className="lg:hidden pointer-events-none absolute left-1/2 top-[38%] z-10 -translate-x-1/2 inline-flex flex-col items-center gap-1 rounded-2xl bg-black/55 px-4 py-3 text-sm font-semibold text-white whitespace-nowrap motion-safe:animate-toast-in">
                {hint === 'next' ? <ChevronUp className="h-6 w-6 motion-safe:animate-bounce" aria-hidden="true" /> : <ArrowLeft className="h-6 w-6" aria-hidden="true" />}
                {hint === 'next' ? 'ปัดขึ้นดูคลิปถัดไป' : 'ปัดซ้ายดูคลิปของคนนี้'}
              </span>
            )}
            {/* On a phone the clip shrinks above the comments, whole and still playing; a tap on it closes them */}
            {commentsOpen && <button type="button" aria-label="ปิดความคิดเห็น" tabIndex={-1} onClick={() => setCommentsOpen(false)} className="absolute inset-0 z-[5] cursor-default lg:hidden" />}
            {isFull && (
              <button type="button" onClick={leaveFull} aria-label={leaveToClips ? `กลับไปคลิปของ ${moment.userName}` : 'ออกจากเต็มจอ'} className="absolute top-[max(0.75rem,env(safe-area-inset-top))] left-[max(0.75rem,env(safe-area-inset-left))] z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-white">
                {leaveToClips ? <ArrowLeft className="h-5 w-5" aria-hidden="true" /> : <X className="h-5 w-5" aria-hidden="true" />}
              </button>
            )}

            <div
              className={`absolute inset-x-0 bottom-0 z-10 bg-linear-to-t from-black/80 via-black/60 to-transparent pt-16 pl-4 pr-16 sm:pl-6 sm:pr-28 text-white pointer-events-none ${
                // In full screen the seek bar runs along the bottom (20 px): the name and the caption sit above it, as on Reels
                isFull ? 'pb-[calc(1.75rem+env(safe-area-inset-bottom))] sm:pb-[calc(2.25rem+env(safe-area-inset-bottom))]' : 'pb-4 sm:pb-6'
              } ${commentsOpen ? 'max-lg:hidden' : ''} ${swipedIn} ${
                besideClip ? 'lg:inset-x-auto lg:bottom-auto lg:top-4 lg:right-[calc(50%+var(--clip-w)/2+0.75rem)] lg:w-[min(20rem,calc(50%-var(--clip-w)/2-5rem))] lg:bg-none lg:p-0' : ''
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {isFull && reel?.aside ? (
                  // The same page as the swipe to the left, for a mouse and for anyone who does not know the swipe
                  <button type="button" onClick={reel.aside.open} aria-label={`ดูคลิปทั้งหมดของ ${moment.userName}`} className="relative shrink-0 rounded-full pointer-events-auto cursor-pointer after:absolute after:-inset-1 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-white">
                    <Avatar name={moment.userName} src={moment.userAvatar} className="w-9 h-9 text-sm" />
                  </button>
                ) : (
                  <Avatar name={moment.userName} src={moment.userAvatar} className="w-9 h-9 text-sm" />
                )}
                <div className="min-w-0">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    {moment.authorId ? (
                      <Link href={`/profile?id=${encodeURIComponent(moment.authorId)}`} className="text-sm font-bold truncate hover:underline pointer-events-auto">
                        {moment.userName}
                      </Link>
                    ) : (
                      <span className="text-sm font-bold truncate">{moment.userName}</span>
                    )}
                  </div>
                  <time dateTime={moment.createdAt} className="block text-xs font-medium text-white/80">
                    {moment.timeAgo}
                  </time>
                </div>
                {/* On a clip, follow ends the author row as an outlined pill, apart from the name (owner 2026-11-09) */}
                {followLink(true, 'ml-auto rounded-full border border-white/70 px-3 py-1')}
              </div>
              {/* The song in one line under the author, as on Reels (BE-446, owner 2026-11-21) */}
              {moment.video.musicId && <SongBadge musicId={moment.video.musicId} className="relative mt-1 pointer-events-auto" />}
              <div data-own-scroll={showFullCaption || undefined} className={`mt-2 pointer-events-auto ${showFullCaption ? 'max-h-40 overflow-y-auto' : ''}`}>
                <h1 ref={titleRef} className={title ? `text-sm font-semibold leading-snug break-words ${showFullCaption ? '' : 'line-clamp-2'}` : 'sr-only'}>{title ? <CaptionText text={title} mentions={moment.tagged} linkClassName="underline" /> : `โมเมนต์จาก ${moment.userName}`}</h1>
                {/* The rest stays in the HTML for search engines and shows when the reader asks */}
                {rest && <p className={`mt-1 text-sm font-medium leading-relaxed whitespace-pre-line break-words ${showFullCaption ? '' : 'hidden'}`}><CaptionText text={rest} mentions={moment.tagged} linkClassName="underline" /></p>}
                {/* Tagged friends after the author's name under the caption, as on feed cards (owner 2026-11-16) */}
                {moment.tagged?.length ? <p className="mt-1 text-sm"><span className="font-bold">{moment.userName}</span> <TaggedFriends people={moment.tagged} inline className="text-white" /></p> : null}
                {(rest || titleCut) && (
                  <button type="button" onClick={() => setShowFullCaption((open) => !open)} className="mt-1 text-xs font-bold text-white/80 hover:text-white cursor-pointer">
                    {showFullCaption ? 'ย่อ' : 'ดูเพิ่มเติม'}
                  </button>
                )}
              </div>
            </div>

            <div className={`absolute right-[max(0.375rem,env(safe-area-inset-right))] sm:right-[max(1.5rem,env(safe-area-inset-right))] ${isFull ? 'bottom-[calc(1.5rem+env(safe-area-inset-bottom))] sm:bottom-[calc(2.25rem+env(safe-area-inset-bottom))]' : 'bottom-3 sm:bottom-6'} z-10 flex flex-col items-center gap-3 ${swipedIn} ${commentsOpen ? 'max-lg:hidden' : ''} ${besideClip ? 'lg:right-auto lg:left-[calc(50%+var(--clip-w)/2+0.75rem)]' : ''}`}>
              {!moment.likesOff && (
              // One slot: the heart, and its number under it, which opens who liked it once there is someone to see
              <div className="flex flex-col items-center">
                <button type="button" onClick={() => toggle(moment.isLiked ? 'unlike' : 'like')} aria-pressed={moment.isLiked} aria-label={moment.isLiked ? 'เลิกถูกใจ' : 'ถูกใจ'} className={`${railBase} h-11`}>
                  <LikeIcon active={moment.isLiked} onDark className="w-9 h-9 drop-shadow" />
                </button>
                {canSeeLikers ? (
                  <button type="button" onClick={() => setLikersOpen(true)} aria-label={`ดูคนที่ส่งหัวใจ ${moment.likesCount} คน`} className={`${railBase} h-6`}>
                    {moment.likesCount.toLocaleString()}
                  </button>
                ) : (
                  <span className={`${railBase} h-6 cursor-default`}>{moment.likesCount.toLocaleString()}</span>
                )}
              </div>
              )}
              {!moment.commentsOff && (
              <button
                type="button"
                onClick={() => {
                  if (isFull) setCommentsOpen((open) => !open);
                  else if (isLoggedIn) commentInput.current?.focus();
                  else requireLogin('เพื่อร่วมคอมเมนต์');
                }}
                aria-label="ความคิดเห็น"
                aria-expanded={isFull ? commentsOpen : undefined}
                className={railButton}
              >
                <CommentIcon onDark className="w-9 h-9 drop-shadow" />
                {moment.commentsCount.toLocaleString()}
              </button>
              )}
              {mayShare && (
              <button type="button" onClick={() => void share()} aria-label="แชร์" className={railButton}>
                <SendIcon onDark className="w-9 h-9 drop-shadow" />
                {moment.sharesCount > 0 ? moment.sharesCount.toLocaleString() : 'แชร์'}
              </button>
              )}
              {mayShare && momentHasPlace(moment) && (
              <button type="button" onClick={() => setSharing(true)} aria-label="ชวนเพื่อนไปด้วยกัน" className={railButton}>
                {/* 46 px wide, inside the rail's 48 px like the other icons: at 55 px it widened the column and pushed it
                    against the screen's edge (owner's phone, 2026-11-12) */}
                <InviteIcon className="h-6 w-[52px] drop-shadow" mono />
                {(moment.invitesCount ?? 0) > 0 ? moment.invitesCount!.toLocaleString() : 'ชวน'}
              </button>
              )}
              <button type="button" onClick={() => toggle(moment.isSaved ? 'unsave' : 'save')} aria-pressed={moment.isSaved} aria-label={moment.isSaved ? 'เลิกบันทึก' : 'บันทึก'} className={railButton}>
                <SaveIcon active={moment.isSaved} onDark className="w-9 h-9 drop-shadow" />
                {moment.isSaved ? 'บันทึกแล้ว' : 'บันทึก'}
              </button>
              {/* Delete or report stay one step away, so they are not pressed by mistake */}
              <div className="relative" onKeyDown={(e) => e.key === 'Escape' && setMoreOpen(false)}>
                <button type="button" onClick={() => setMoreOpen((open) => !open)} aria-label="ตัวเลือกเพิ่มเติม" aria-haspopup="menu" aria-expanded={moreOpen} className={railButton}>
                  <MoreHorizontal className="w-8 h-8 drop-shadow" aria-hidden="true" />
                </button>
                {moreOpen && (
                  <>
                    <button type="button" aria-label="ปิดเมนู" tabIndex={-1} onClick={() => setMoreOpen(false)} className="fixed inset-0 z-10 cursor-default" />
                    <div role="menu" className="absolute right-full bottom-0 z-20 mr-2 w-max rounded-2xl bg-white p-1.5 shadow-lg">
                      {moment.isTaggedMe && (
                        <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); removeMyTag(); }} className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer">
                          <UserMinus className="w-4 h-4" aria-hidden="true" />
                          เอาแท็กของฉันออก
                        </button>
                      )}
                      {moment.isMine ? (
                        <button type="button" role="menuitem" autoFocus onClick={() => { setMoreOpen(false); setConfirmDelete(true); }} className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-bold text-rose-600 hover:bg-rose-50 cursor-pointer">
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                          ลบโมเมนต์
                        </button>
                      ) : moment.hasReported ? (
                        <p role="menuitem" aria-disabled="true" className="flex min-h-11 items-center gap-2.5 px-3 text-sm font-medium text-slate-500">
                          <Flag className="w-4 h-4" aria-hidden="true" />
                          รายงานแล้ว ทีมงานกำลังดูให้
                        </p>
                      ) : (
                        <button type="button" role="menuitem" autoFocus onClick={() => { setMoreOpen(false); if (isLoggedIn) setReportReason(''); else requireLogin('เพื่อรายงานโพสต์'); }} className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer">
                          <Flag className="w-4 h-4" aria-hidden="true" />
                          รายงานโพสต์นี้
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
          </>
        ) : (
          // On a computer the photo stays in view while a long comment thread scrolls beside it
          <div className="-mx-4 sm:mx-0 sm:rounded-3xl overflow-hidden lg:sticky lg:top-24">
            <MomentPhotos first images={moment.images} ratio={moment.imageRatio} alt={title || `โมเมนต์จาก ${place || moment.userName}`} onOpen={(index) => setViewer(index)} onDoubleTap={moment.likesOff ? undefined : () => !moment.isLiked && toggle('like')} />
          </div>
        )}

        <div className="min-w-0 flex flex-col gap-5">
          {!moment.video && (
            <>
              <div className="flex items-center gap-3">
                <Avatar name={moment.userName} src={moment.userAvatar} className="w-10 h-10 text-sm" />
                <div className="min-w-0">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    {moment.authorId ? (
                      <Link href={`/profile?id=${encodeURIComponent(moment.authorId)}`} className="text-sm font-bold text-slate-900 hover:underline truncate">
                        {moment.userName}
                      </Link>
                    ) : (
                      <span className="text-sm font-bold text-slate-900 truncate">{moment.userName}</span>
                    )}
                  </div>
                  <time dateTime={moment.createdAt} className="block text-xs font-medium text-slate-500">
                    {moment.timeAgo}
                  </time>
                </div>
                {/* Share and report (or delete your own) sit with the author, away from the reactions */}
                <div className="ml-auto flex items-center gap-0.5 shrink-0">
                  {/* Follow leads the actions on the right, away from the name, so a tap meant for the profile never follows (owner 2026-11-09) */}
                  {followLink(false, 'h-9 px-2 inline-flex items-center')}
                  {moment.isTaggedMe && (
                    <button type="button" onClick={removeMyTag} className={`${iconButton} text-slate-500`}>
                      <UserMinus className="w-4 h-4" aria-hidden="true" />
                      <span className="sr-only sm:not-sr-only">เอาแท็กออก</span>
                    </button>
                  )}
                  {/* A photo post has "ชวนไป" in its reaction row; a clip has no row, so it keeps this one */}
                  {mayShare && moment.video && (
                  <button type="button" onClick={() => void share()} aria-label="แชร์" className={iconButton}>
                    <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>
                  )}
                  {mayShare && moment.video && momentHasPlace(moment) && (
                  <button type="button" onClick={() => setSharing(true)} aria-label="ชวนเพื่อนไปด้วยกัน" className={iconButton}>
                    <InviteIcon className="h-[17px] w-[39px] shrink-0" />
                  </button>
                  )}
                  {moment.isMine ? (
                    <>
                      {/* How many times friends saw it, as an eye and a number (owner 2026-11-20, like Facebook); only the author sees it */}
                      {(impact?.views?.total ?? 0) > 0 && (
                        <span
                          title="จำนวนครั้งที่เพื่อนๆ เห็นโพสต์นี้ เห็นแค่คุณ"
                          className="inline-flex items-center gap-1 h-9 px-2 text-sm font-bold text-slate-600 tabular-nums"
                        >
                          <Eye className="w-4 h-4" aria-hidden="true" />
                          {impact!.views.total.toLocaleString()}
                          <span className="sr-only">ครั้งที่เพื่อนๆ เห็นโพสต์นี้ (เห็นแค่คุณ)</span>
                        </span>
                      )}
                      {/* Delete stays one step away, in the menu, so it is not pressed by mistake */}
                      <div className="relative" onKeyDown={(e) => e.key === 'Escape' && setMoreOpen(false)}>
                        <button type="button" onClick={() => setMoreOpen((open) => !open)} aria-label="ตัวเลือกเพิ่มเติม" aria-haspopup="menu" aria-expanded={moreOpen} className={`${iconButton} text-slate-500`}>
                          <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
                        </button>
                        {moreOpen && (
                          <>
                            <button type="button" aria-label="ปิดเมนู" tabIndex={-1} onClick={() => setMoreOpen(false)} className="fixed inset-0 z-10 cursor-default" />
                            <div role="menu" className="absolute right-0 top-full z-20 mt-1 w-max rounded-2xl bg-white p-1.5 shadow-lg ring-1 ring-slate-100">
                              <button type="button" role="menuitem" autoFocus onClick={() => { setMoreOpen(false); setConfirmDelete(true); }} className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-bold text-rose-600 hover:bg-rose-50 cursor-pointer">
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                                ลบโมเมนต์
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </>
                  ) : (
                    !moment.hasReported && (
                      <button type="button" onClick={() => (isLoggedIn ? setReportReason('') : requireLogin('เพื่อรายงานโพสต์'))} className={`${iconButton} text-slate-500`}>
                        <Flag className="w-4 h-4" aria-hidden="true" />
                        <span className="sr-only sm:not-sr-only">รายงาน</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <h1 className={!title ? 'sr-only' : title.length > LONG_HEADLINE ? 'text-[15px] font-medium text-slate-800 leading-relaxed break-words' : 'text-xl sm:text-2xl font-bold text-slate-900 leading-snug tracking-tight break-words'}>{title ? <CaptionText text={title} mentions={moment.tagged} /> : `โมเมนต์จาก ${moment.userName}`}</h1>
                {rest && <p className="text-[15px] font-medium text-slate-700 leading-relaxed whitespace-pre-line break-words"><CaptionText text={rest} mentions={moment.tagged} /></p>}
                {/* Tagged friends after the author's name under the caption, as on feed cards (owner 2026-11-16) */}
                {moment.tagged?.length ? <p className="text-sm text-slate-700"><span className="font-semibold text-slate-900">{moment.userName}</span> <TaggedFriends people={moment.tagged} inline /></p> : null}
              </div>
            </>
          )}

          {moment.achievement && <AchievementLine achievement={moment.achievement} />}
          {/*
            Where it is from and the one thing to do next: the same slim line as the feed (owner 2026-11-10), with what
            the place still offers (seats left, open now). A reaction returns the moment without it, so the first copy is kept.
          */}
          {place &&
            (targetHref && target ? (
              <Link href={targetHref} onClick={() => markVia(moment.targetType, moment.targetId, 'moment', moment.id)} className="group flex items-center gap-1.5 min-w-0 text-[13px] font-semibold">
                <target.Icon className={`w-4 h-4 shrink-0 ${target.icon}`} aria-hidden="true" />
                <span className="min-w-0 truncate text-slate-800 group-hover:underline underline-offset-4">{place}</span>
                {live && <span className={`shrink-0 whitespace-nowrap ${live.status === 'เปิดอยู่' ? 'text-[#2D5A3C]' : 'text-slate-500'}`}>· {live.status}</span>}
                <span className={`shrink-0 inline-flex items-center gap-1 whitespace-nowrap ${target.ink}`}>· {live?.go ?? target.go}<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" /></span>
              </Link>
            ) : (
              <p className="flex items-center gap-1.5 min-w-0 text-[13px] font-semibold text-slate-800">
                <MOMENT_TARGETS.spot.Icon className="w-4 h-4 shrink-0 text-slate-500" aria-hidden="true" />
                <span className="min-w-0 truncate">{place}</span>
              </p>
            ))}


          {/* On a phone the reactions sit right under the photo (first in this column, like the feed, owner 2026-11-10); on a computer they keep their place under the place box */}
          {!moment.video && (
          <div className="order-first lg:order-none flex flex-wrap items-center gap-1 border-y border-slate-100 py-1.5 -mx-1">
            {!moment.likesOff && (
            <button type="button" onClick={() => toggle(moment.isLiked ? 'unlike' : 'like')} aria-pressed={moment.isLiked} className={iconButton}>
              <LikeIcon active={moment.isLiked} />
              {!canSeeLikers && moment.likesCount.toLocaleString()}
              <span className="sr-only">ถูกใจ</span>
            </button>
            )}
            {!moment.likesOff && canSeeLikers && (
            <button type="button" onClick={() => setLikersOpen(true)} className={`${iconButton} -ml-2`}>
              {moment.likesCount.toLocaleString()}
              <span className="sr-only">ดูคนที่ส่งหัวใจ</span>
            </button>
            )}
            {!moment.commentsOff && (
            <button type="button" onClick={() => (isLoggedIn ? commentInput.current?.focus() : requireLogin('เพื่อร่วมคอมเมนต์'))} className={iconButton}>
              <CommentIcon />
              {moment.commentsCount.toLocaleString()}
              <span className="sr-only">ความคิดเห็น</span>
            </button>
            )}
            {/* Icons only (owner 2026-11-13): แชร์ on every post, then ชวนไป, in its own colours, only on a post with a place to go */}
            {mayShare && (
            <button type="button" onClick={() => void share()} aria-label={moment.sharesCount > 0 ? `แชร์ (แชร์แล้ว ${moment.sharesCount} คน)` : 'แชร์'} className={iconButton}>
              <SendIcon />
              {moment.sharesCount > 0 && moment.sharesCount.toLocaleString()}
            </button>
            )}
            {mayShare && momentHasPlace(moment) && (
            <button type="button" onClick={() => setSharing(true)} aria-label={(moment.invitesCount ?? 0) > 0 ? `ชวนเพื่อนไปด้วยกัน (ชวนแล้ว ${moment.invitesCount} คน)` : 'ชวนเพื่อนไปด้วยกัน'} className="inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 px-1 text-sm font-bold text-slate-700 tabular-nums cursor-pointer hover:opacity-80">
              <InviteIcon className="h-[17px] w-[39px] shrink-0" />
              {(moment.invitesCount ?? 0) > 0 && moment.invitesCount!.toLocaleString()}
            </button>
            )}
            <button type="button" onClick={() => toggle(moment.isSaved ? 'unsave' : 'save')} aria-pressed={moment.isSaved} aria-label={moment.isSaved ? 'เลิกบันทึก' : 'บันทึก'} className={`${iconButton} ml-auto`}>
              <SaveIcon active={moment.isSaved} />
            </button>
          </div>
          )}

          <ClosedOptionsLine moment={moment} />

          {/* A photo post shows its views as the eye beside the author; a clip has no such row, so its box keeps them */}
          {impact && (impact.people > 0 || (moment.video && impact.views?.total > 0)) && <ImpactLine impact={impact} showViews={Boolean(moment.video)} />}

          {/* One section for the page and the sheet, so the comments stay in the server HTML and in one place */}
          {!moment.commentsOff && (
          <section
            id="comments"
            aria-label="ความคิดเห็น"
            className={`space-y-4 scroll-mt-24 ${
              commentsOpen ? 'fixed z-[62] m-0 inset-x-0 bottom-0 h-[70dvh] overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-4 shadow-2xl lg:inset-x-auto lg:right-0 lg:top-0 lg:h-full lg:w-[400px] lg:rounded-none lg:p-6' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">ความคิดเห็น {moment.commentsCount > 0 && <span className="tabular-nums">({moment.commentsCount})</span>}</h2>
              {commentsOpen && (
                <button type="button" onClick={() => setCommentsOpen(false)} aria-label="ปิดความคิดเห็น" className="flex h-10 w-10 -my-2 -mr-2 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 cursor-pointer">
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
            </div>
            {/* The box comes first, so replying never needs scrolling past the thread */}
            {isLoggedIn && replyTo && <ReplyingTo name={replyTo.userName} onCancel={() => setReplyTo(null)} />}
            {isLoggedIn ? (
              <form onSubmit={sendComment} className="flex items-center gap-2">
                <label htmlFor="moment-comment" className="sr-only">เขียนความคิดเห็น</label>
                <input
                  ref={commentInput}
                  id="moment-comment"
                  value={comment}
                  {...mention.fieldProps}
                  maxLength={300}
                  placeholder="เขียนความคิดเห็น…"
                  className="flex-1 min-w-0 h-11 px-4 rounded-full bg-slate-100 text-base sm:text-sm font-medium text-slate-900 placeholder:text-slate-500 outline-hidden focus:ring-2 focus:ring-[#2563EB]"
                />
                <button
                  type="submit"
                  disabled={!comment.trim() || isBusy}
                  aria-label="ส่งความคิดเห็น"
                  className="w-11 h-11 rounded-full bg-slate-900 text-white flex items-center justify-center cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>
            ) : null}
            {isLoggedIn && mention.list}
            {isLoggedIn ? null : (
              <button type="button" onClick={() => requireLogin('เพื่อร่วมคอมเมนต์')} className="block h-11 px-5 rounded-full bg-slate-100 hover:bg-slate-200 text-sm font-bold text-slate-700 cursor-pointer">
                เข้าสู่ระบบเพื่อคอมเมนต์
              </button>
            )}
            {moment.comments.length > 0 ? (
              <>
                {hiddenComments > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllComments((open) => !open)}
                    aria-expanded={showAllComments}
                    className="block text-sm font-bold text-slate-600 hover:text-slate-900 hover:underline cursor-pointer tabular-nums"
                  >
                    {showAllComments ? 'ซ่อนความคิดเห็นก่อนหน้า' : `ดูความคิดเห็นก่อนหน้าอีก ${hiddenComments.toLocaleString()} รายการ`}
                  </button>
                )}
                {/* Older threads stay in the HTML (search engines read them) and show when the reader asks */}
                <CommentThread
                  momentId={moment.id}
                  comments={moment.comments}
                  isLoggedIn={isLoggedIn}
                  onNeedLogin={() => requireLogin('เพื่อร่วมคอมเมนต์')}
                  onAct={actOnComment}
                  onReply={answer}
                  hiddenBefore={showAllComments ? 0 : hiddenComments}
                />
              </>
            ) : (
              <p className="text-sm font-medium text-slate-500">ยังไม่มีความคิดเห็น ทักทายเป็นคนแรกเลย</p>
            )}
          </section>
          )}
        </div>
      </article>

      {viewer !== null && <PhotoViewer images={moment.images} start={viewer} onClose={() => setViewer(null)} />}

      {likersOpen && <LikersDialog momentId={moment.id} onClose={() => setLikersOpen(false)} />}
      {confirmDelete && (
        <DialogShell onClose={() => setConfirmDelete(false)} title="ลบโมเมนต์นี้ไหม" subtitle="รูป ข้อความ และความคิดเห็นของโพสต์นี้จะหายไป และกู้คืนไม่ได้" size="sm">
          <div className="grid grid-cols-2 gap-3">
            <button type="button" data-autofocus className={dialogButton.quiet} onClick={() => setConfirmDelete(false)}>
              ยกเลิก
            </button>
            <button type="button" className={dialogButton.danger} disabled={isBusy} onClick={deleteMoment}>
              ลบโมเมนต์
            </button>
          </div>
        </DialogShell>
      )}

      {reportReason !== null && (
        <DialogShell onClose={() => setReportReason(null)} title="รายงานโพสต์นี้" subtitle="ทีมงานจะตรวจสอบ เจ้าของจะไม่รู้ว่าใครรายงาน" size="sm">
          <fieldset className="space-y-2 mb-5">
            <legend className="sr-only">เหตุผล</legend>
            {REPORT_REASONS.map((reason) => (
              <label
                key={reason}
                className={`flex items-center gap-3 px-4 py-3 rounded-2xl border cursor-pointer text-sm font-semibold ${
                  reportReason === reason ? 'border-[#2563EB] bg-blue-50/60 text-slate-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <input type="radio" name="moment-report-reason" value={reason} checked={reportReason === reason} onChange={() => setReportReason(reason)} className="accent-[#2563EB]" />
                <span>{reason}</span>
              </label>
            ))}
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className={dialogButton.quiet} onClick={() => setReportReason(null)}>
              ยกเลิก
            </button>
            <button type="button" className={dialogButton.primary} disabled={!reportReason || isBusy} onClick={sendReport}>
              {isBusy ? 'กำลังส่ง…' : 'ส่งรายงาน'}
            </button>
          </div>
        </DialogShell>
      )}
      {sharing && (
        <ShareSheet
          canInvite={isLoggedIn}
          onInvite={() => setInviting(true)}
          onNeedLogin={() => requireLogin('เพื่อชวนเพื่อนไปด้วยกัน')}
          onLine={() => void inviteViaLine({ type: 'moment', id: moment.id }, place ?? '').then((ok) => !ok && showToast('ทำลิงก์ชวนไม่สำเร็จ ลองอีกครั้งนะ'))}
          onLink={() => void share()}
          invite={{ target: { type: 'moment', id: moment.id }, place: place ?? '' }}
          onMessage={showToast}
          onClose={() => setSharing(false)}
        />
      )}
      {inviting && (
        <InviteSheet
          target={{ type: 'moment', id: moment.id }}
          place={place}
          onClose={() => setInviting(false)}
          onDone={(message) => {
            setInviting(false);
            showToast(message);
          }}
        />
      )}
    </main>
  );
}

/** /moments/[id]: one moment, built on the server for search; likes, saves and comments work here */
/** A first line longer than this reads as text, not as a headline */
const LONG_HEADLINE = 60;

export function MomentDetailView(props: DetailProps) {
  return <MomentsChrome>{(context) => (props.initialMoment.video ? <ReelHost {...props} context={context} /> : <DetailBody {...props} {...context} />)}</MomentsChrome>;
}

const CLIPS_PER_PAGE = 30;
/** `by=1`: the line is the author's clips, also after a reload */
const reelUrl = (id: string, byAuthor: boolean) => `/moments/${encodeURIComponent(id)}?full=1${byAuthor ? '&by=1' : ''}`;
const readClips = (query: string): Promise<{ moments?: FeedItem[]; pagination?: { hasNextPage?: boolean; nextCursor?: string; totalCount?: number } }> =>
  fetch(`/api/moments?media=clip&${query}`, { cache: 'no-store' }).then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))));
const unseen = (known: FeedItem[], found: FeedItem[]) => {
  const ids = new Set(known.map((m) => m.id));
  return found.filter((m) => m.video && !ids.has(m.id) && ids.add(m.id));
};

/**
 * A clip's page holds the Reel: once the clip fills the screen, the clips after it (from the feed it was tapped in,
 * then the newest clips) wait in line, and a swipe brings the next one in place, address and all.
 * To the left of it is the author's own page of clips (AuthorClips, owner 2026-12-04); one picked there plays in a second
 * line of only theirs. Each step in (that page, then the clip) is a history entry, so the phone's back, the arrows and a
 * swipe to the right all undo one step, down to the clip that was playing.
 */
function ReelHost({ initialMoment, openFullScreen = false, authorOnly = false, context }: DetailProps & { context: MomentsChromeContext }) {
  const [clips, setClips] = useState<FeedItem[]>([initialMoment]);
  const [at, setAt] = useState(0);
  const [enteredFrom, setEnteredFrom] = useState<ReelProps['enteredFrom']>();
  const [isFull, setIsFull] = useState(false);
  /** The Reel; the author's clips over it; one of those playing */
  const [asked, setView] = useState<'reel' | 'clips' | 'clip'>('reel');
  const [author, setAuthor] = useState<AuthorLine | null>(null);
  // The phone's forward can ask for a step whose clips are gone (a reload in between)
  const view = author ? asked : 'reel';
  const [authorAt, setAuthorAt] = useState(0);
  const [followed, setFollowed] = useState<string[]>([]);
  /** A new page each time it is opened: the last one may still be sliding away */
  const [round, setRound] = useState(0);
  const asidePage = useRef<HTMLDivElement>(null);
  /** undefined: the first page not asked for yet; null: no more clips */
  const cursor = useRef<string | null | undefined>(undefined);
  const loading = useRef(false);
  const authorLoading = useRef<string | null>(null);
  const { isLoggedIn, requireLogin, showToast } = context;

  const loadMore = useCallback(async () => {
    if (loading.current || cursor.current === null) return;
    loading.current = true;
    const first = cursor.current === undefined;
    const onlyAuthor = authorOnly && initialMoment.authorId;
    try {
      const after = cursor.current ? `&cursor=${encodeURIComponent(cursor.current)}` : '';
      const json = await readClips(`limit=${onlyAuthor ? `${CLIPS_PER_PAGE}&author=${encodeURIComponent(onlyAuthor)}` : 10}${after}`);
      const read = json.moments ?? [];
      cursor.current = json.pagination?.hasNextPage && json.pagination.nextCursor ? json.pagination.nextCursor : null;
      const here = first && onlyAuthor ? read.findIndex((m) => m.id === initialMoment.id) : -1;
      // From a profile the newer clips are above this one and the older ones below, as on the profile
      if (here >= 0) {
        setClips(read.filter((m) => m.video));
        setAt(here);
      } else setClips((list) => [...list, ...unseen(list, [...(first && !onlyAuthor ? clipsAfter(initialMoment.id) : []), ...read])]);
    } catch {
      cursor.current = null;
    } finally {
      loading.current = false;
    }
  }, [initialMoment.id, initialMoment.authorId, authorOnly]);

  // The line fills when the clip first fills the screen, and again as the reader nears its end
  useEffect(() => {
    if (isFull && view === 'reel' && at >= clips.length - 2) void loadMore();
  }, [isFull, view, at, clips.length, loadMore]);

  const inAuthorLine = view === 'clip' && Boolean(author?.clips[authorAt]);
  const current = inAuthorLine ? author!.clips[authorAt] : clips[at];
  const byAuthor = inAuthorLine || authorOnly;

  const loadAuthor = async (line: AuthorLine) => {
    if (authorLoading.current === line.id || line.cursor === null) return;
    authorLoading.current = line.id;
    setAuthor({ ...line, failed: false });
    try {
      const json = await readClips(`limit=${CLIPS_PER_PAGE}&author=${encodeURIComponent(line.id)}${line.cursor ? `&cursor=${encodeURIComponent(line.cursor)}` : ''}`);
      const next = json.pagination?.hasNextPage && json.pagination.nextCursor ? json.pagination.nextCursor : null;
      setAuthor((now) => (now?.id === line.id ? { ...now, clips: [...now.clips, ...unseen(now.clips, json.moments ?? [])], cursor: next, total: now.total ?? json.pagination?.totalCount } : now));
    } catch {
      setAuthor((now) => (now?.id === line.id ? { ...now, failed: true } : now));
    } finally {
      if (authorLoading.current === line.id) authorLoading.current = null;
    }
  };
  /** The finger sets off to the left: their clips are asked for while it is still on its way */
  const nearAside = () => {
    if (!current.authorId || (author?.id === current.authorId && !author.failed)) return;
    void loadAuthor({ id: current.authorId, name: current.userName, avatar: current.userAvatar, clips: [] });
  };
  const openAside = () => {
    nearAside();
    window.history.pushState({ ...(window.history.state ?? {}), reelStep: 'clips' }, '');
    setView('clips');
  };
  const goBack = useCallback(() => window.history.back(), []);
  const pick = (index: number) => {
    const clip = author?.clips[index];
    if (!clip) return;
    // The one already playing underneath goes on where it was
    if (clip.id === clips[at].id) return goBack();
    window.history.pushState({ ...(window.history.state ?? {}), reelStep: 'clip' }, '', reelUrl(clip.id, true));
    setAuthorAt(index);
    setEnteredFrom(undefined);
    setView('clip');
  };
  useEffect(() => {
    const onPop = () => {
      const step = (window.history.state as { reelStep?: 'clips' | 'clip' } | null)?.reelStep;
      setEnteredFrom(undefined);
      setView(step ?? 'reel');
      if (!step) setRound((n) => n + 1);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const isClipsOpen = view === 'clips';
  useEffect(() => {
    if (!isClipsOpen) return;
    asidePage.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && goBack();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isClipsOpen, goBack]);

  const step = (by: number, swiped = false) => {
    const next = inAuthorLine ? author!.clips[authorAt + by] : clips[at + by];
    if (!next) return;
    setEnteredFrom(swiped ? 'swipe' : by > 0 ? 1 : -1);
    if (inAuthorLine) {
      setAuthorAt(authorAt + by);
      if (authorAt + by >= author!.clips.length - 2 && author!.cursor) void loadAuthor(author!);
    } else setAt(at + by);
    // The address follows the clip on screen, in place of the last, so Back still leaves the Reel in one step
    window.history.replaceState(window.history.state, '', reelUrl(next.id, byAuthor));
  };

  const markFollowed = (id?: string | null) => id && setFollowed((ids) => (ids.includes(id) ? ids : [...ids, id]));
  const followAuthor = async () => {
    if (!author) return;
    if (!isLoggedIn) return requireLogin('เพื่อติดตาม');
    const { id } = author;
    markFollowed(id);
    const result = await call(`/api/members/${encodeURIComponent(id)}/actions`, 'POST', { action: 'follow' });
    if (result.ok) return;
    setFollowed((ids) => ids.filter((x) => x !== id));
    showToast(result.message);
  };
  const oneOfTheirs = author?.clips[0];
  const canFollow = oneOfTheirs && !oneOfTheirs.isMine && !oneOfTheirs.isSample;

  const reel: ReelProps = {
    clipAt: (by) => (inAuthorLine ? author!.clips[authorAt + by] : clips[at + by]),
    step,
    enteredFrom,
    returnId: initialMoment.id,
    backOnLeave: openFullScreen,
    fromQueue: current.id !== initialMoment.id,
    onFullChange: setIsFull,
    aside: current.authorId && !inAuthorLine ? { page: asidePage, near: nearAside, open: openAside } : undefined,
    isCovered: isClipsOpen,
    leaveToClips: inAuthorLine ? goBack : undefined,
    isFollowed: Boolean(current.authorId && followed.includes(current.authorId)),
    onFollowed: () => markFollowed(current.authorId),
  };
  return (
    <>
      <DetailBody key={`${inAuthorLine ? 'theirs' : 'line'}-${current.id}`} initialMoment={current} openFullScreen={openFullScreen || at > 0 || isFull} reel={reel} {...context} />
      {isFull && (
        // Off the screen to the right; over the Reel once open; under the clip picked on it, so a swipe shows it again
        <div
          ref={asidePage}
          role={isClipsOpen ? 'dialog' : undefined}
          aria-modal={isClipsOpen || undefined}
          aria-label={author ? `คลิปของ ${author.name}` : undefined}
          inert={!isClipsOpen}
          tabIndex={-1}
          style={view === 'reel' ? { transform: 'translateX(100%)', visibility: 'hidden' } : { transform: 'translateX(0%)', visibility: 'visible' }}
          className={`fixed inset-0 bg-white outline-none ${view === 'clip' ? 'z-[59]' : 'z-[62]'}`}
        >
          {author && (
            <AuthorClips
              key={round}
              author={author}
              currentId={clips[at].id}
              isFollowing={canFollow ? oneOfTheirs.isFollowingAuthor || followed.includes(author.id) : undefined}
              onFollow={() => void followAuthor()}
              onPick={pick}
              onMore={() => void loadAuthor(author)}
              onBack={goBack}
            />
          )}
        </div>
      )}
    </>
  );
}

/** GET /api/moments/[id]/impact: what the post brought, and viewer-days (one member once a day, not the author) */
type PostImpact = SourceImpact & { views: { total: number; week: number } };

/** What the author's post brought, in one warm line; only the author sees it, never who those people are */
function ImpactLine({ impact, showViews }: { impact: PostImpact; showViews: boolean }) {
  const parts = [
    impact.visit > 0 && `ไปถึงจริง ${impact.visit.toLocaleString()}`,
    impact.join > 0 && `เข้าร่วม ${impact.join.toLocaleString()}`,
    impact.inviteYes > 0 && `ตอบรับคำชวน ${impact.inviteYes.toLocaleString()}`,
    impact.challengeJoin > 0 && `ทำชาเลนจ์ ${impact.challengeJoin.toLocaleString()}`,
    impact.save > 0 && `บันทึกไว้ ${impact.save.toLocaleString()}`,
    impact.outbound > 0 && `กดไปดูร้าน/จอง ${impact.outbound.toLocaleString()}`,
    impact.signup > 0 && `สมัครตามมา ${impact.signup.toLocaleString()}`,
  ].filter(Boolean);
  return (
    <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-[13px] leading-relaxed text-amber-900">
      {impact.people > 0 && (
        <span className="block">
          <span className="font-bold">โพสต์นี้พาเพื่อนๆ ออกไปแล้ว {impact.people.toLocaleString()} คน</span>
          {parts.length > 0 && <span className="text-amber-800"> · {parts.join(' · ')}</span>}
        </span>
      )}
      {showViews && impact.views?.total > 0 && (
        <span className={impact.people > 0 ? 'block text-amber-800' : 'block font-bold'}>
          เพื่อนๆ เห็นโพสต์นี้ {impact.views.total.toLocaleString()} ครั้ง
          {impact.views.week > 0 && impact.views.week < impact.views.total && <span className="font-normal"> · 7 วันนี้ {impact.views.week.toLocaleString()}</span>}
        </span>
      )}
      <span className="block text-xs text-amber-700">เห็นแค่คุณนะ</span>
    </p>
  );
}
