'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMemberSession } from '@/lib/useMemberSession';
import { shareUrl } from '@/lib/social/shareLink';
import { CommentThread, MomentAvatar, ReplyingTo, type ThreadComment } from '@/components/moments/CommentThread';
import { CommentSheet, usePhoneWidth } from '@/components/moments/CommentSheet';
import { PullToRefresh } from '@/components/home/PullToRefresh';
import Link from 'next/link';
import { TaggedFriends } from '@/components/moments/TaggedFriends';
import { useRouter } from 'next/navigation';
import { ArrowRight, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Flag, GalleryVertical, Image as ImageIcon, LayoutGrid, Link2, MoreHorizontal, Pencil, Route, Send, Tag, Trash2, UserMinus, Video, X } from 'lucide-react';
import { InviteIcon } from '@/components/icons/InviteIcon';
import { ClosedOptionsLine } from '@/components/moments/ClosedOptionsLine';
import { CommentIcon, LikeIcon, SaveIcon, SendIcon } from '@/components/icons/ActionIcons';
import type { FeedItem } from '@/lib/moments/service';
import { DialogShell, dialogButton } from '@/components/auth/DialogShell';
import { MomentPhotos } from '@/components/moments/MomentPhotos';
import { saveFeedReturn, takeShowcase } from '@/components/moments/momentsReturn';
import { CaptionText } from '@/components/moments/CaptionText';
import { threadPeople, useMentionPicker } from '@/components/moments/MentionPicker';
import { MomentComposer, CountedQuestNotice, PostOptionFields, type CountedQuest, type MomentComposerInitial, type PostOptions } from '@/components/moments/MomentComposer';
import { liveHref } from '@/components/home/LiveActivity';
import { MOMENT_TARGETS, momentHasPlace } from '@/components/moments/momentTargets';
import { Toast } from '@/components/Toast';
import { EditPhotosRow, postRatio, type EditablePhoto } from '@/components/moments/EditPhotosRow';
import { uploadPicture } from '@/components/moments/publishMoment';
import { recall, remember } from '@/lib/clientMemory';
import { COMPOSE_EVENT, HOME_AGAIN_EVENT, MOMENT_POSTED_EVENT, takePosted } from '@/lib/homeAgain';
import { HomeDiscoverGrid } from '@/components/home/HomeDiscoverGrid';
import { HomeMemoriesGrid } from '@/components/home/HomeMemoriesGrid';
import { HomeWhereGrid } from '@/components/home/HomeWhereGrid';
import { SwipeLook } from '@/components/home/SwipeLook';
import { fingerSpeed, swipeDone } from '@/lib/swipe';
import { RetryLine } from '@/components/home/RetryLine';
import { flushSeen, watchSeen } from '@/lib/moments/seenTracker';
import { targetLiveText } from '@/components/moments/targetLiveText';
import { inviteViaLine } from '@/components/moments/lineInvite';
import { AchievementLine } from '@/components/moments/AchievementLine';
import { Circles } from '@/components/home/Circles';
import { useClamped } from '@/components/moments/useClamped';
import type { HomeFeedStart } from '@/lib/homeData';
import { HOME_FEED_PAGE_SIZE } from '@/lib/moments/types';
import { ShareSheet } from '@/components/moments/ShareSheet';
import { LikersDialog } from '@/components/moments/LikersDialog';
import { markVia } from '@/lib/social/via';
import { InviteSheet, useMomentInvited } from '@/components/invites/InviteSheet';
import { optimizedImage } from '@/lib/optimizedImage';
import type { Mention } from '@/lib/moments/mentions';
import { HOME_FEED_LOAD_AHEAD_PX } from '@/lib/social/socialRules';

const PAGE_SIZE = HOME_FEED_PAGE_SIZE;
const NEW_CHECK_MS = 60_000;
/** A longer caption folds to two lines, so the reactions stay near the photo */
export const REPORT_REASONS = ['ชวนลงทุน ขายของ หรือขายประกัน', 'หลอกลวงหรือขอข้อมูลส่วนตัว', 'เนื้อหาไม่เหมาะสม', 'คุกคามหรือพูดจาไม่ดี', 'อื่นๆ'];

// Where the moment came from, in its pillar's colors, and what the reader can do there
const TARGETS = MOMENT_TARGETS;

/**
 * Four tabs (owner 2026-11-13: ยอดฮิต out, ล่าสุด and ของฉัน in from the ⋯), plus saved posts behind the bookmark
 * next to them (FEED_PLAN step 1: สำหรับคุณ comes first)
 */
// Three modes since 2026-11-26 (owner): สำหรับคุณ · โมเมนต์ · ติดตาม. โมเมนต์ (was ค้นพบ, renamed by the owner the same
// day; the view id stays 'discover') is the /moments photo grid inside Home; ล่าสุด left (ติดตาม is newest first),
// ของฉัน and saved posts moved to the profile's tabs. 'all', 'saved' and 'mine' stay as views the API knows, for links
// and code that still name them
// Since 2026-11-29 (owner): สำหรับคุณ · โมเมนต์ · ความทรงจำ · ⋯, the ⋯ holding ติดตาม, ของคุณ and ที่บันทึก. ติดตาม went
// into the ⋯ while few members follow anyone (it was mostly empty); bring it back out as follows grow
// Since 2026-12-03 (owner, BE-521): สำหรับคุณ · ไปไหนดี · ความทรงจำ · ⋯. The โมเมนต์ grid showed the feed's own posts, so it
// is no tab of its own now: 'discover' is สำหรับคุณ seen as a grid, reached by a swipe to the right (and from the ⋯)
export type FeedView = 'foryou' | 'discover' | 'where' | 'memories' | 'all' | 'following' | 'saved' | 'mine';
const TABS: [FeedView, string][] = [
  ['foryou', 'สำหรับคุณ'],
  ['where', 'ไปไหนดี'],
  ['memories', 'ความทรงจำ'],
];
const MORE: [FeedView, string][] = [
  ['following', 'ติดตาม'],
  ['mine', 'ของคุณ'],
  ['saved', 'ที่บันทึก'],
];

/** Where a mode was left (owner 2026-11-26): its list, and the post at the top of the screen with its distance from the top */
interface ModeSpot {
  list?: { moments: FeedItem[]; page: number; cursor?: string; hasMore: boolean };
  scrollY: number;
  anchorId?: string;
  anchorTop?: number;
}
/** The grid modes: their own lists (HomeDiscoverGrid, HomeWhereGrid, HomeMemoriesGrid), not the feed's */
export const isGrid = (view: FeedView) => view === 'discover' || view === 'where' || view === 'memories';
/** The tab a view belongs to: the grid is สำหรับคุณ in another form */
const tabOf = (view: FeedView): FeedView => (view === 'discover' ? 'foryou' : view);
/** Views of one's own: no Circles row above them */
const PERSONAL: Partial<Record<FeedView, string>> = { saved: 'ที่บันทึก', mine: 'ของคุณ' };
const EMPTY: Record<FeedView, string> = {
  memories: '',
  where: '',
  foryou: 'ยังไม่มีโมเมนต์ ออกไปเที่ยวแล้วมาเล่าให้เพื่อนๆ ฟังกัน',
  discover: 'ยังไม่มีโมเมนต์ ออกไปเที่ยวแล้วมาเล่าให้เพื่อนๆ ฟังกัน',
  all: 'ยังไม่มีโมเมนต์ ออกไปเที่ยวแล้วมาเล่าให้เพื่อนๆ ฟังกัน',
  following: 'ยังไม่ได้ติดตามใครเลย ติดตามเพื่อนที่ชอบออกไปไหนมาไหน แล้วโมเมนต์ของเขาจะมาอยู่ตรงนี้',
  saved: 'ยังไม่ได้บันทึกโมเมนต์ไหน กดรูปที่คั่นหนังสือใต้โพสต์ที่ชอบ แล้วจะมาอยู่ตรงนี้',
  mine: 'ยังไม่มีโมเมนต์ของคุณ แชร์โมเมนต์แรกได้จากช่องด้านบน',
};
type Action = 'like' | 'unlike' | 'save' | 'unsave';

export const MOMENT_REACTED_EVENT = 'cch:moment-reacted';

export async function call(url: string, method: string, body?: unknown): Promise<{ ok: boolean; message: string; moment?: FeedItem; autoHidden?: boolean; planId?: string }> {
  try {
    const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => null);
    const ok = res.ok && json?.success !== false;
    // The journey band's moments path (JourneyBand) moves on at the first like or comment
    const action = (body as { action?: string } | undefined)?.action;
    if (ok && (action === 'like' || action === 'comment')) window.dispatchEvent(new Event(MOMENT_REACTED_EVENT));
    return { ok, message: json?.message || 'ทำรายการไม่สำเร็จ ลองอีกครั้งนะ', moment: json?.moment, autoHidden: json?.autoHidden, planId: json?.planId };
  } catch {
    return { ok: false, message: 'เชื่อมต่อไม่ได้ ลองอีกครั้งนะ' };
  }
}

const Avatar = MomentAvatar;

interface PostHandlers {
  onToggle: (id: string, action: Action) => void;
  /** Shows the comment at once, then the server's copy; false (and the comment gone again) when it could not be sent */
  onComment: (id: string, text: string, parentId?: string, mentions?: Mention[]) => Promise<boolean>;
  onCommentAct: (id: string, body: { action: 'like_comment' | 'unlike_comment' | 'delete_comment'; commentId: string }) => Promise<boolean>;
  onMenu: (moment: FeedItem, choice: 'edit' | 'delete' | 'report' | 'copy' | 'share' | 'send' | 'untag' | 'unfollow') => void;
  onPhotos: (images: string[], index: number) => void;
  /** A clip is opening on its own page: keep the list and the place in it for the way back */
  onLeaveToClip: (id: string) => void;
  /** A feed post comes with only its newest comment: the rest load when they are opened */
  onLoadComments: (id: string) => Promise<void>;
  /** Follow the author straight from the post, like IG; every post by them updates */
  onFollow: (authorId: string) => Promise<boolean>;
}

function MomentPost({ moment, handlers, myAvatar, myName, first }: { moment: FeedItem; handlers: PostHandlers; myAvatar?: string; myName: string; first: boolean }) {
  const router = useRouter();
  const [showComments, setShowComments] = useState(false);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showWholeCaption, setShowWholeCaption] = useState(false);
  // Tapping the number of hearts lists who sent them, with follow buttons, like IG (owner 2026-11-13)
  const [likersOpen, setLikersOpen] = useState(false);
  // "ติดตาม" sits by the name only for people not followed yet; the post tapped keeps a quiet "กำลังติดตาม" as the answer
  const [justFollowed, setJustFollowed] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const showFollow = Boolean(moment.authorId) && !moment.isMine && !moment.isSample && (!moment.isFollowingAuthor || justFollowed);
  // Answers at once, like IG; goes back with a message if the server says no
  const follow = async () => {
    if (!moment.authorId || isFollowing) return;
    setIsFollowing(true);
    setJustFollowed(true);
    if (!(await handlers.onFollow(moment.authorId))) setJustFollowed(false);
    setIsFollowing(false);
  };
  // Two lines until opened; "ดูเพิ่มเติม" only when the two lines really cut the caption off
  const [captionRef, captionCut] = useClamped<HTMLParagraphElement>(!showWholeCaption);
  const target = moment.targetType && moment.targetType !== 'general' && moment.targetId ? TARGETS[moment.targetType as keyof typeof TARGETS] : undefined;
  const live = targetLiveText(moment.live);
  const targetHref = target ? liveHref({ type: moment.targetType as keyof typeof TARGETS, id: moment.targetId, title: moment.targetTitle ?? '' }) : '';
  // Gone once the reader takes back their own like and the friend was the only one counted
  const friendLike = !moment.likesOff && moment.likesCount > 0 ? moment.likedByFriend : undefined;
  const shownComments = showComments ? moment.comments : moment.comments.filter((comment) => !comment.parentId).slice(-1);
  const [replyTo, setReplyTo] = useState<ThreadComment | null>(null);
  const commentBox = useRef<HTMLInputElement>(null);
  const mention = useMentionPicker({ value: draft, setValue: setDraft, fieldRef: commentBox, extra: threadPeople(moment) });
  const answer = (comment: ThreadComment) => {
    setReplyTo(comment);
    setShowComments(true);
    requestAnimationFrame(() => commentBox.current?.focus());
  };
  const phone = usePhoneWidth();
  const inSheet = phone && showComments;
  const previewComments = moment.comments.filter((comment) => !comment.parentId).slice(-1);
  const missingComments = showComments && moment.comments.length < moment.commentsCount;
  const { onLoadComments } = handlers;
  useEffect(() => {
    if (missingComments) void onLoadComments(moment.id);
    // once each time the comments open; `handlers` is new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingComments, moment.id]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || isSending) return;
    // The box clears and the comment shows at once; if it cannot be sent, the words come back to the box
    const text = draft.trim();
    const parent = replyTo;
    const people = mention.mentions;
    setIsSending(true);
    setDraft('');
    mention.reset();
    setReplyTo(null);
    if (!(await handlers.onComment(moment.id, text, parent?.id, people))) {
      setDraft(text);
      setReplyTo(parent);
    }
    setIsSending(false);
  };
  const composer = (
    <CommentComposer
      moment={moment}
      replyTo={replyTo}
      onCancelReply={() => setReplyTo(null)}
      onSend={send}
      myName={myName}
      myAvatar={myAvatar}
      draft={draft}
      isSending={isSending}
      commentBox={commentBox}
      mention={mention}
    />
  );

  // Share off hides แชร์ and ชวนไป for everyone, the author too (owner 2026-11-27); the author keeps คัดลอกลิงก์ in the ... menu
  const mayShare = !moment.sharesOff;
  const menuItems = moment.isMine
    ? ([
        ['edit', 'แก้ไขโพสต์', Pencil],
        ['copy', 'คัดลอกลิงก์', Link2],
        ['delete', 'ลบโมเมนต์', Trash2],
      ] as const)
    : ([
        ...(mayShare ? ([['copy', 'คัดลอกลิงก์', Link2]] as const) : []),
        // TR-013: take myself off a post I was tagged in, and stop following its author, without leaving the feed
        ...(moment.isTaggedMe ? ([['untag', 'เอาแท็กฉันออก', Tag]] as const) : []),
        ...(moment.authorId && moment.isFollowingAuthor && !moment.isSample ? ([['unfollow', 'เลิกติดตาม', UserMinus]] as const) : []),
        ['report', moment.hasReported ? 'รายงานแล้ว' : 'รายงานโพสต์นี้', Flag],
      ] as const);

  // Seen posts sink in สำหรับคุณ; own posts need no note
  const articleRef = useRef<HTMLElement>(null);
  useEffect(() => (articleRef.current && !moment.isMine ? watchSeen(articleRef.current) : undefined), [moment.isMine]);

  return (
    <article ref={articleRef} data-seen-id={moment.id} id={`moment-${moment.id}`} className="py-5 border-b border-slate-200 space-y-3">
      <div className="flex items-center gap-2.5 min-w-0">
        {moment.authorId ? (
          <Link href={`/profile?id=${encodeURIComponent(moment.authorId)}`} aria-label={`โปรไฟล์ของ ${moment.userName}`} className="shrink-0">
            <Avatar name={moment.userName} src={moment.userAvatar} className="w-10 h-10 text-sm" />
          </Link>
        ) : (
          <Avatar name={moment.userName} src={moment.userAvatar} className="w-10 h-10 text-sm" />
        )}
        <div className="min-w-0 flex-1">
          {/* What they went out and did, first thing in the post (owner 2026-11-18, option B): "มายด์ ไปตี้ <title>" */}
          <p className="flex items-baseline gap-1.5 min-w-0 text-[15px]">
            {/* The name opens the profile like the avatar does (BE-425) */}
            {moment.authorId ? (
              <Link href={`/profile?id=${encodeURIComponent(moment.authorId)}`} className={`font-semibold text-slate-900 truncate hover:underline underline-offset-4 ${target ? 'max-w-[45%] shrink-0' : ''}`}>
                {moment.userName}
              </Link>
            ) : (
              <span className={`font-semibold text-slate-900 truncate ${target ? 'max-w-[45%] shrink-0' : ''}`}>{moment.userName}</span>
            )}
            {target && (
              <>
                <span className="shrink-0 text-slate-600">{target.verb}</span>
                <Link
                  href={targetHref}
                  onClick={() => markVia(moment.targetType, moment.targetId, 'moment', moment.id)}
                  className={`min-w-0 truncate font-semibold hover:underline underline-offset-4 ${target.ink}`}
                >
                  {moment.targetTitle || moment.location}
                </Link>
              </>
            )}
          </p>
          {/* The check-in stays where it always was; left out when it only repeats the place named above */}
          <p className="text-[13px] text-slate-500 truncate">
            {/* The time opens the post's own page, so it can be read and its link copied (BE-425) */}
            <Link href={`/moments/${encodeURIComponent(moment.id)}`} className="hover:underline underline-offset-4">
              {moment.timeAgo}
            </Link>
            {moment.location && moment.location !== (target ? moment.targetTitle || moment.location : '') && ` · ${moment.location}`}
          </p>
        </div>
        {/* Follow sits by the ... menu, away from the name and photo, so a tap meant for the profile never follows (owner 2026-11-09) */}
        {showFollow &&
          // After "เลิกติดตาม" from the menu the button comes back, even on the post just followed from
          (justFollowed && moment.isFollowingAuthor ? (
            <span className="shrink-0 text-sm text-slate-500">กำลังติดตาม</span>
          ) : (
            <button
              type="button"
              onClick={follow}
              disabled={isFollowing}
              aria-label={`ติดตาม ${moment.userName}`}
              className="shrink-0 h-9 px-2 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline disabled:opacity-60 cursor-pointer"
            >
              ติดตาม
            </button>
          ))}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setIsMenuOpen((open) => !open)}
            aria-label="ตัวเลือกเพิ่มเติม"
            aria-expanded={isMenuOpen}
            className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
          {isMenuOpen && (
            <>
              <button type="button" aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-20 cursor-default" onClick={() => setIsMenuOpen(false)} />
              <ul className="absolute right-0 top-10 z-30 w-48 rounded-2xl border border-slate-200 bg-white py-1.5 shadow-xl">
                {menuItems.map(([choice, label, Icon]) => (
                  <li key={choice}>
                    <button
                      type="button"
                      disabled={choice === 'report' && moment.hasReported}
                      onClick={() => {
                        setIsMenuOpen(false);
                        handlers.onMenu(moment, choice);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-sm font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        choice === 'delete' ? 'text-rose-600' : 'text-slate-700'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      {/* Full screen width on phones (owner 2026-11-26): the page's 16 px gutter is pulled back under the photo */}
      {moment.images.length > 0 && <div className="-mx-4 sm:mx-0"><MomentPhotos bleed first={first} images={moment.images} video={moment.video} ratio={moment.imageRatio} alt={moment.caption || moment.location} onOpen={(index) => {
        if (!moment.video) return handlers.onPhotos(moment.images, index);
        handlers.onLeaveToClip(moment.id);
        router.push(`/moments/${encodeURIComponent(moment.id)}?full=1`);
      }} onDoubleTap={moment.likesOff ? undefined : () => !moment.isLiked && handlers.onToggle(moment.id, 'like')} /></div>}

      {/*
        Reactions sit right under the photo, like IG (owner 2026-11-10); the words, the challenge and the place follow.
        Design 1 (owner 2026-11-10): the usual icons stay quiet, "ชวนไป" is the one action with a shape.
      */}
      <div className="-my-1.5 flex items-center gap-1 text-[15px] font-semibold text-slate-800">
        {!moment.likesOff && (
        <button
          type="button"
          onClick={() => handlers.onToggle(moment.id, moment.isLiked ? 'unlike' : 'like')}
          aria-pressed={moment.isLiked}
          aria-label={moment.isLiked ? 'เลิกถูกใจ' : 'ถูกใจ'}
          className={`inline-flex items-center justify-center min-h-11 min-w-11 cursor-pointer hover:text-[#F43F5E] ${moment.isLiked ? 'text-[#E11D48]' : ''}`}
        >
          <LikeIcon active={moment.isLiked} className="w-7 h-7" />
        </button>
        )}
        {!moment.likesOff && moment.likesCount > 0 && (
        <button
          type="button"
          onClick={() => setLikersOpen(true)}
          aria-label={`ดูคนที่ถูกใจ ${moment.likesCount.toLocaleString()} คน`}
          className="inline-flex items-center min-h-11 pr-2 -ml-2.5 tabular-nums cursor-pointer hover:text-slate-950"
        >
          {moment.likesCount.toLocaleString()}
        </button>
        )}
        {!moment.commentsOff && (
        <button
          type="button"
          onClick={() => setShowComments((open) => !open)}
          aria-expanded={showComments}
          aria-label="ความคิดเห็น"
          className={`inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 cursor-pointer hover:text-slate-800 ${showComments ? 'text-slate-900' : ''}`}
        >
          <CommentIcon className="w-7 h-7" />
          {moment.commentsCount > 0 && <span className="tabular-nums">{moment.commentsCount.toLocaleString()}</span>}
        </button>
        )}
        {/* Icons only (owner 2026-11-13): แชร์ on every post, then ชวนไป, in its own colours, only on a post with a place to go */}
        {mayShare && (
        <button type="button" onClick={() => handlers.onMenu(moment, 'share')} aria-label={moment.sharesCount > 0 ? `แชร์ (แชร์แล้ว ${moment.sharesCount.toLocaleString()} คน)` : 'แชร์'} className="inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 cursor-pointer hover:text-slate-800">
          <SendIcon className="w-7 h-7" />
          {moment.sharesCount > 0 && <span className="tabular-nums">{moment.sharesCount.toLocaleString()}</span>}
        </button>
        )}
        {mayShare && momentHasPlace(moment) && (
        <button type="button" onClick={() => handlers.onMenu(moment, 'send')} aria-label={moment.invitesCount > 0 ? `ชวนเพื่อนไปด้วยกัน (ชวนแล้ว ${moment.invitesCount.toLocaleString()} คน)` : 'ชวนเพื่อนไปด้วยกัน'} className="inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 px-1 cursor-pointer hover:opacity-80">
          <InviteIcon className="h-5 w-[46px] shrink-0" />
          {moment.invitesCount > 0 && <span className="tabular-nums">{moment.invitesCount.toLocaleString()}</span>}
        </button>
        )}
        <button
          type="button"
          onClick={() => handlers.onToggle(moment.id, moment.isSaved ? 'unsave' : 'save')}
          aria-pressed={moment.isSaved}
          aria-label={moment.isSaved ? 'เลิกบันทึก' : 'บันทึก'}
          className={`inline-flex items-center justify-center min-h-11 min-w-11 ml-auto cursor-pointer hover:text-slate-900 ${moment.isSaved ? 'text-slate-900' : ''}`}
        >
          <SaveIcon active={moment.isSaved} className="w-7 h-7" />
        </button>
      </div>

      <ClosedOptionsLine moment={moment} className="-mt-2" />

      {/* A friend in the likes says more than a number (social proof, 2026-11-09): only someone the reader follows; the whole line opens the list */}
      {friendLike && (
        <button type="button" onClick={() => setLikersOpen(true)} className="-mt-2 -mb-1 min-h-9 self-start text-left text-sm text-slate-600 cursor-pointer hover:text-slate-800">
          ถูกใจโดย <span className="font-semibold text-slate-900">{friendLike.name}</span>
          {moment.likesCount > 1 && <> และอีก <span className="tabular-nums">{(moment.likesCount - 1).toLocaleString()}</span> คน</>}
        </button>
      )}
      {likersOpen && <LikersDialog momentId={moment.id} onClose={() => setLikersOpen(false)} />}

      {/* Tagged friends follow the author's name in this line, not under it at the top (owner 2026-11-16) */}
      {(moment.caption || (moment.tagged?.length ?? 0) > 0) && (
        <div className="relative">
          <p ref={captionRef} className={`text-[15px] leading-relaxed text-slate-800 whitespace-pre-line break-words ${showWholeCaption ? '' : 'line-clamp-2'}`}>
            {moment.authorId ? (
              <Link href={`/profile?id=${encodeURIComponent(moment.authorId)}`} className="font-semibold text-slate-900 hover:underline underline-offset-4">
                {moment.userName}
              </Link>
            ) : (
              <strong className="font-semibold text-slate-900">{moment.userName}</strong>
            )}
            {moment.tagged?.length ? <> <TaggedFriends people={moment.tagged} inline className="text-slate-700" /></> : null}
            {moment.caption && <> <CaptionText text={moment.caption} mentions={moment.tagged} /></>}
          </p>
          {/* At the end of the second line, not on a line of its own (owner 2026-11-26): fades in over the cut text; the tap area reaches past the line */}
          {!showWholeCaption && captionCut && (
            <button
              type="button"
              onClick={() => setShowWholeCaption(true)}
              className="absolute right-0 bottom-0 pl-8 text-[15px] leading-relaxed font-semibold text-slate-500 bg-[linear-gradient(to_right,transparent,white_1.75rem)] hover:text-slate-800 cursor-pointer before:absolute before:content-[''] before:-inset-y-3 before:inset-x-0"
            >
              … ดูเพิ่มเติม
            </button>
          )}
        </div>
      )}

      {moment.achievement && <AchievementLine achievement={moment.achievement} />}

      {/* What to do there, in one slim line: the name is already in the header (option B, owner 2026-11-18) */}
      {target && (
        <Link
          href={targetHref}
          // What the reader does there is credited to this post (docs/TRACEABILITY.md)
          onClick={() => markVia(moment.targetType, moment.targetId, 'moment', moment.id)}
          className="group flex items-center gap-1.5 min-w-0 text-[13px] font-semibold"
        >
          {/* What it still offers (FEED_PLAN: the feed takes people out): the day and seats left, XP, open now */}
          {live && <span className={`min-w-0 truncate font-normal ${live.status === 'เปิดอยู่' ? 'text-[#2D5A3C]' : 'text-slate-500'}`}>{live.status} ·</span>}
          <span className={`shrink-0 inline-flex items-center gap-1 whitespace-nowrap group-hover:underline underline-offset-4 ${target.ink}`}>{live?.go ?? target.go}<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" /></span>
        </Link>
      )}

      {/* On a phone the open thread lives in a sheet (CommentSheet); the post keeps its one-comment preview */}
      {(inSheet ? previewComments : shownComments).length > 0 && (
        <CommentThread momentId={moment.id} comments={inSheet ? previewComments : shownComments} isLoggedIn onNeedLogin={() => undefined} onAct={(body) => handlers.onCommentAct(moment.id, body)} onReply={answer} />
      )}
      {(!showComments || inSheet) && moment.commentsCount > 1 && (
        <button type="button" onClick={() => setShowComments(true)} className="inline-flex items-center min-h-11 -my-2 text-sm font-semibold text-slate-500 hover:text-slate-800 cursor-pointer">
          ดูความคิดเห็นทั้งหมด {moment.commentsCount} รายการ
        </button>
      )}
      {inSheet ? (
        <CommentSheet
          count={moment.commentsCount}
          onClose={() => {
            setShowComments(false);
            setReplyTo(null);
          }}
          composer={!moment.commentsOff && composer}
        >
          {shownComments.length > 0 ? (
            <CommentThread momentId={moment.id} comments={shownComments} isLoggedIn onNeedLogin={() => undefined} onAct={(body) => handlers.onCommentAct(moment.id, body)} onReply={answer} />
          ) : (
            <p className="py-10 text-center text-sm text-slate-500">{moment.commentsOff ? 'ปิดความคิดเห็นไว้' : 'ยังไม่มีความคิดเห็น เป็นคนแรกเลย'}</p>
          )}
        </CommentSheet>
      ) : (
        showComments && !moment.commentsOff && composer
      )}
    </article>
  );
}

function CommentComposer({
  moment,
  replyTo,
  onCancelReply,
  onSend,
  myName,
  myAvatar,
  draft,
  isSending,
  commentBox,
  mention,
}: {
  moment: FeedItem;
  replyTo: ThreadComment | null;
  onCancelReply: () => void;
  onSend: (e: React.FormEvent) => void;
  myName: string;
  myAvatar?: string;
  draft: string;
  isSending: boolean;
  commentBox: React.RefObject<HTMLInputElement | null>;
  mention: ReturnType<typeof useMentionPicker>;
}) {
  return (
    <>
      {replyTo && <ReplyingTo name={replyTo.userName} onCancel={onCancelReply} />}
        <form onSubmit={onSend} className="flex items-center gap-2">
          <Avatar name={myName} src={myAvatar} className="w-7 h-7 text-[11px]" />
          <label htmlFor={`comment-${moment.id}`} className="sr-only">เขียนความคิดเห็น</label>
          <input
            ref={commentBox}
            id={`comment-${moment.id}`}
            value={draft}
            maxLength={300}
            {...mention.fieldProps}
            placeholder="เขียนความคิดเห็น…"
            className="flex-1 min-w-0 h-11 sm:h-9 rounded-full bg-slate-50 border border-slate-200 px-3.5 text-base sm:text-sm text-slate-800 placeholder:text-slate-500 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
          />
          <button
            type="submit"
            disabled={!draft.trim() || isSending}
            aria-label="ส่งความคิดเห็น"
            className="w-9 h-9 rounded-full text-[#2563EB] hover:bg-blue-50 disabled:text-slate-300 disabled:hover:bg-transparent flex items-center justify-center cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      {mention.list}
    </>
  );
}

const MAX_ZOOM = 4;
const CLOSE_DRAG = 110;
const pinchGap = (touches: React.TouchList) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

/**
 * Full-screen photos: arrows, swipe and Esc. On a phone (owner 2026-11-28, as IG): swipe down closes, two fingers zoom,
 * a double tap zooms in or back out, one finger moves a zoomed photo.
 */
export function PhotoViewer({ images, start, onClose }: { images: string[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start);
  // The photo's zoom and offset, and the down-drag that closes the viewer
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [dragY, setDragY] = useState(0);
  // Sideways the photo moves with the finger and its neighbour comes in beside it (owner 2026-12-03)
  const [dragX, setDragX] = useState(0);
  const [sliding, setSliding] = useState<{ by: 1 | -1 } | null>(null);
  const speed = useRef(fingerSpeed());
  const [moving, setMoving] = useState(false);
  const gesture = useRef<{ x: number; y: number; at: number; gap?: number; scale: number; ox: number; oy: number; axis?: 'x' | 'y' } | null>(null);
  const lastTap = useRef(0);
  const step = useCallback(
    (by: number) => {
      setView({ scale: 1, x: 0, y: 0 });
      setIndex((i) => (i + by + images.length) % images.length);
    },
    [images.length],
  );
  const landSlide = useCallback(() => {
    if (!sliding) return;
    setSliding(null);
    setDragX(0);
    step(sliding.by);
  }, [sliding, step]);
  useEffect(() => {
    if (!sliding) return;
    const timer = setTimeout(landSlide, 200);
    return () => clearTimeout(timer);
  }, [sliding, landSlide]);
  // The photos beside this one are there before the finger asks for them
  useEffect(() => {
    if (images.length < 2) return;
    for (const by of [1, -1]) new window.Image().src = optimizedImage(images[(index + by + images.length) % images.length], 1080);
  }, [images, index]);

  const onTouchStart = (e: React.TouchEvent) => {
    // A quick second swipe: the first one lands at once
    landSlide();
    if (e.touches.length === 1) speed.current.add(e.nativeEvent);
    const t = e.touches[0];
    gesture.current = { x: t.clientX, y: t.clientY, at: Date.now(), scale: view.scale, ox: view.x, oy: view.y, ...(e.touches.length === 2 ? { gap: pinchGap(e.touches) } : {}) };
    setMoving(true);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const g = gesture.current;
    if (!g) return;
    if (e.touches.length === 2) {
      g.gap ??= pinchGap(e.touches);
      const scale = Math.min(MAX_ZOOM, Math.max(1, (g.scale * pinchGap(e.touches)) / g.gap));
      setView((v) => ({ ...v, scale, ...(scale === 1 ? { x: 0, y: 0 } : {}) }));
      return;
    }
    if (g.gap) return;
    speed.current.add(e.nativeEvent);
    const dx = e.touches[0].clientX - g.x;
    const dy = e.touches[0].clientY - g.y;
    if (view.scale > 1) {
      setView((v) => ({ ...v, x: g.ox + dx, y: g.oy + dy }));
      return;
    }
    g.axis ??= Math.abs(dy) > Math.abs(dx) + 6 ? 'y' : Math.abs(dx) > 6 ? 'x' : undefined;
    if (g.axis === 'y') setDragY(Math.max(0, dy));
    // One photo only: it gives a little and comes back
    if (g.axis === 'x') setDragX(images.length > 1 ? dx : dx * 0.2);
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const g = gesture.current;
    if (!g || e.touches.length > 0) return;
    gesture.current = null;
    setMoving(false);
    const dx = e.changedTouches[0].clientX - g.x;
    const dy = e.changedTouches[0].clientY - g.y;
    if (g.gap) return setDragX(0);
    const v = speed.current.at(e.nativeEvent);
    const letGo = e.type === 'touchend';
    if (view.scale === 1 && g.axis === 'y') {
      if (letGo && (dy > CLOSE_DRAG || swipeDone(dy, v.y))) onClose();
      else setDragY(0);
      return;
    }
    if (view.scale === 1 && g.axis === 'x') {
      const by = dx < 0 ? 1 : -1;
      if (letGo && images.length > 1 && swipeDone(Math.abs(dx), -by * v.x)) {
        setSliding({ by });
        setDragX(-by * window.innerWidth);
      } else setDragX(0);
      return;
    }
    // A short tap without moving: a second one soon after zooms in to 2.5x, or back out
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && Date.now() - g.at < 250) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        lastTap.current = 0;
        setView((v) => (v.scale > 1 ? { scale: 1, x: 0, y: 0 } : { scale: 2.5, x: 0, y: 0 }));
      } else lastTap.current = now;
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, step]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ดูรูป"
      className="fixed inset-0 z-[70] flex touch-none items-center justify-center"
      style={{ backgroundColor: `rgba(0,0,0,${1 - Math.min(0.6, dragY / 400)})` }}
      onClick={onClose}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      {images.length > 1 && dragX !== 0 && (
        <div
          key={`beside-${dragX < 0 ? 1 : -1}`}
          aria-hidden="true"
          className={`absolute inset-0 flex items-center justify-center pointer-events-none ${moving ? '' : 'transition-transform duration-200 ease-out'}`}
          style={{ transform: `translateX(calc(${dragX < 0 ? 100 : -100}% + ${dragX}px))` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- member upload */}
          <img src={optimizedImage(images[(index + (dragX < 0 ? 1 : -1) + images.length) % images.length], 1080)} alt="" className="max-w-full max-h-[90dvh] object-contain" />
        </div>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element -- member upload. key: the next photo starts in place, not sliding back from this one's */}
      <img
        key={index}
        src={optimizedImage(images[index], 1080)}
        alt={`รูปที่ ${index + 1}`}
        draggable={false}
        className={`max-w-full max-h-[90dvh] select-none object-contain ${moving ? '' : 'transition-transform duration-200 ease-out'}`}
        style={{ transform: `translate(${view.x + dragX}px, ${view.y + dragY}px) scale(${view.scale * (1 - Math.min(0.25, dragY / 1200))})` }}
        onClick={(e) => e.stopPropagation()}
      />
      <button type="button" onClick={onClose} aria-label="ปิด" className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer">
        <X className="w-5 h-5" />
      </button>
      {images.length > 1 && (
        <>
          <span className="absolute top-[max(1.4rem,env(safe-area-inset-top))] left-4 text-sm font-bold text-white/85 tabular-nums">
            {index + 1}/{images.length}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              step(-1);
            }}
            aria-label="รูปก่อนหน้า"
            className="hidden sm:flex absolute left-4 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              step(1);
            }}
            aria-label="รูปถัดไป"
            className="hidden sm:flex absolute right-4 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}
    </div>
  );
}

export interface HomeMomentFeedProps {
  /** The first page of สำหรับคุณ and the Circles, rendered with the page (app/page.tsx): no placeholders and no second request on arrival */
  start?: HomeFeedStart;
  /** Circles at the front of the top row: the next plan or a ตี้ asking for its moment (MemberLiveHome) */
  rowLead?: React.ReactNode;
  avatar?: string;
  name: string;
  /** Shown under the "share a moment" box, before the posts, e.g. the live ticker */
  top?: React.ReactNode;
  /** Which moments to show; the left column's shortcuts change it too */
  view: FeedView;
  onViewChange: (view: FeedView) => void;
  /** Rendered after a given post (0 = the first). Each insert sets its own screen sizes */
  inserts?: Record<number, React.ReactNode>;
  /** Inserts up to this index that a short feed never reaches go at its end, once every post has loaded */
  tailUpTo?: number;
  /** Opens the share form tied to a place or event (the journey band's "แชร์โมเมนต์แรก"); a new `key` opens it again */
  shareRequest?: ShareRequest | null;
  /** Told after the member posts a moment */
  onPosted?: () => void;
}

export interface ShareRequest {
  key: number;
  type?: string;
  id?: string;
  title?: string;
  location?: string;
}

/** The share form's opening state for a place or event ("community", "spot", "fair") */
type SuggestedMember = { id: string; displayName: string; avatarUrl?: string; momentCount: number };

/**
 * An empty ติดตาม tab offers people worth following (GET /api/members/suggested: trusted members who post), so the
 * tab is a start, not a dead end. Following one or more brings their posts in with one tap.
 */
function SuggestedToFollow({ onFollow, onSeePosts }: { onFollow: (id: string) => Promise<boolean>; onSeePosts: () => void }) {
  const [people, setPeople] = useState<SuggestedMember[] | null>(null);
  const [followed, setFollowed] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    fetch('/api/members/suggested', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => setPeople(Array.isArray(json?.members) ? json.members : []))
      .catch(() => setPeople([]));
  }, []);
  if (!people?.length) return null;
  const follow = async (id: string) => {
    setBusy(id);
    if (await onFollow(id)) setFollowed((list) => [...list, id]);
    setBusy(null);
  };
  return (
    <section aria-labelledby="suggested-heading" className="border-t border-slate-200 pt-5">
      <h3 id="suggested-heading" className="text-base font-bold text-slate-900">คนที่น่าติดตาม</h3>
      <ul className="mt-2 divide-y divide-slate-100">
        {people.map((person) => (
          <li key={person.id} className="flex items-center gap-3 py-3">
            <Link href={`/profile?id=${encodeURIComponent(person.id)}`} className="flex items-center gap-3 min-w-0 flex-1 group">
              <Avatar name={person.displayName} src={person.avatarUrl} className="w-11 h-11 text-sm" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-slate-900 group-hover:underline underline-offset-4">{person.displayName}</span>
                <span className="block text-xs text-slate-500">{person.momentCount.toLocaleString()} โมเมนต์</span>
              </span>
            </Link>
            {followed.includes(person.id) ? (
              <span className="shrink-0 text-sm font-semibold text-slate-500">กำลังติดตาม</span>
            ) : (
              <button
                type="button"
                onClick={() => void follow(person.id)}
                disabled={busy === person.id}
                className="shrink-0 h-9 px-4 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold whitespace-nowrap disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer"
              >
                {busy === person.id ? 'กำลังติดตาม…' : 'ติดตาม'}
              </button>
            )}
          </li>
        ))}
      </ul>
      {followed.length > 0 && (
        <button type="button" onClick={onSeePosts} className="mt-3 w-full h-11 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold whitespace-nowrap cursor-pointer">
          ดูโมเมนต์ของคนที่ติดตาม
        </button>
      )}
    </section>
  );
}

function shareInitial(type: string, id: string, title: string, location: string, withFriend?: { id: string; name: string }): MomentComposerInitial {
  const targetType = type === 'spot' || type === 'fair' ? type : 'community';
  // A "ไปกัน" plan's day-after link may name a place with no page ('general:'): the words only, with the friend tagged
  const isPlace = type !== 'general';
  return {
    target: isPlace && id && title ? { type: targetType, id, title, location } : undefined,
    location,
    caption: title ? (isPlace && targetType === 'community' ? `แชร์ความประทับใจจากตี้ "${title}"\n` : `ไปมาแล้ว "${title}"\n`) : undefined,
    ...(withFriend ? { tagged: [{ ...withFriend, avatar: '' }] } : {}),
  };
}

/**
 * The middle of the member home: every moment, newest or most liked, loading more as the member scrolls.
 * Posting, comments, likes, saves, editing, deleting and reporting all happen here; /moments is the
 * photo showcase for browsing (no posting there).
 */
export function HomeMomentFeed({ avatar, name, top, view: sort, onViewChange: setSort, inserts: feedInserts = {}, tailUpTo = -1, shareRequest, onPosted, start, rowLead }: HomeMomentFeedProps) {
  // Cards between the posts belong to the first tab only (ล่าสุด until 2026-11-09, now สำหรับคุณ) (owner 2026-11-02): a chosen view shows just what was asked for
  const inserts = sort === 'foryou' ? feedInserts : {};
  // Shared links carry who shared them (lib/social/shareLink.ts)
  const myId = useMemberSession().member?.id;
  // Back on Home, the first page seen last time shows at once while it refreshes
  // The server's first page wins (it is fresh); otherwise the one seen last time shows at once while it refreshes
  const serverFirst = start && sort === 'foryou' ? start : undefined;
  // The view whose first page is already here (the server's, or one restored on the way back): no fetch for it
  const fetchedView = useRef<FeedView | null>(serverFirst ? sort : null);
  const [moments, setMoments] = useState<FeedItem[]>(() => (serverFirst ? remember(`home-feed:${sort}`, { items: serverFirst.items, hasNext: serverFirst.hasNext }).items : (recall<{ items: FeedItem[] }>(`home-feed:${sort}`)?.items ?? [])));
  const [page, setPage] = useState(1);
  const [cursor, setCursor] = useState<string | undefined>(() => (serverFirst ? serverFirst.nextCursor : undefined));
  const [hasMore, setHasMore] = useState(() => (serverFirst ? serverFirst.hasNext : (recall<{ hasNext: boolean }>(`home-feed:${sort}`)?.hasNext ?? false)));
  // The view whose list is on screen; until it matches the chosen view, placeholders show
  const [loadedView, setLoadedView] = useState<FeedView | null>(() => (serverFirst || recall(`home-feed:${sort}`) ? sort : null));
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  // A load that failed: the view whose first page did not come, and whether the next page did not (weak signal)
  const [failedView, setFailedView] = useState<FeedView | null>(null);
  const [moreFailed, setMoreFailed] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [composerInitial, setComposerInitial] = useState<MomentComposerInitial | null>(null);
  const [counted, setCounted] = useState<CountedQuest | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ images: string[]; index: number } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<FeedItem | null>(null);
  const [reporting, setReporting] = useState<{ moment: FeedItem; reason: string } | null>(null);
  const [editing, setEditing] = useState<({ id: string; caption: string; photos: EditablePhoto[] | null; ratio: number } & PostOptions) | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [sharing, setSharing] = useState<FeedItem | null>(null);
  const [inviting, setInviting] = useState<FeedItem | null>(null);
  const [circlesVersion, setCirclesVersion] = useState(0);
  const topRef = useRef<HTMLDivElement>(null);
  const modesAnchor = useRef<HTMLDivElement>(null);
  const modesRow = useRef<HTMLDivElement>(null);
  // Each mode keeps its list and its place while the member switches between them (owner 2026-11-26): back on a mode,
  // the post that was at the top of the screen is there again, at the same height
  // State, not a ref: the lists go back into state when a mode is picked again (React Compiler keeps the feed optimised)
  const [modeSpots, setModeSpots] = useState<Partial<Record<FeedView, ModeSpot>>>({});
  const pendingSpot = useRef<ModeSpot | null>(null);
  // The โมเมนต์ grid stays mounted (hidden) once opened, so its cards and their order are still there on the way back
  // Each grid stays mounted once opened, so going back to it keeps its list and place
  const [gridOpened, setGridOpened] = useState(sort === 'discover');
  const showGrid = gridOpened || sort === 'discover';
  const [memoriesOpened, setMemoriesOpened] = useState(sort === 'memories');
  const showMemories = memoriesOpened || sort === 'memories';
  const [whereOpened, setWhereOpened] = useState(sort === 'where');
  const showWhere = whereOpened || sort === 'where';
  useEffect(() => {
    if (sort === 'discover') setGridOpened(true);
    if (sort === 'memories') setMemoriesOpened(true);
    if (sort === 'where') setWhereOpened(true);
  }, [sort]);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!moreOpen) return;
    const away = (e: PointerEvent) => !moreRef.current?.contains(e.target as Node) && setMoreOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMoreOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [moreOpen]);
  // After the mode's list is on screen: its top post back where it was, else the same scroll height
  useLayoutEffect(() => {
    const spot = pendingSpot.current;
    if (!spot) return;
    pendingSpot.current = null;
    const post = spot.anchorId ? [...(topRef.current?.querySelectorAll<HTMLElement>('[data-seen-id]') ?? [])].find((el) => el.dataset.seenId === spot.anchorId && el.getBoundingClientRect().height > 0) : undefined;
    const top = post && spot.anchorTop !== undefined ? post.getBoundingClientRect().top + window.scrollY - spot.anchorTop : spot.scrollY;
    window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
  }, [sort]);
  // What was looked at goes out when the feed leaves the page (another page in the app is not a page close)
  useEffect(() => flushSeen, []);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Old share links (/moments?createForEvent=…) forward here as /?share=<type>:<id>&title=&location=; the form opens tied to that event
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const share = params.get('share');
    if (!share) return;
    const [type, ...rest] = share.split(':');
    const withId = params.get('with');
    // Opened for a challenge that counts posts (the challenge page's "โพสต์โมเมนต์"): &quest=<id>&questTitle=…&withPlace=1
    const questId = params.get('quest');
    const quest = questId ? { id: questId, title: params.get('questTitle') ?? '', withPlace: params.get('withPlace') === '1' } : undefined;
    setComposerInitial({
      ...shareInitial(type, rest.join(':'), params.get('title') ?? '', params.get('location') ?? '', withId ? { id: withId, name: params.get('withName') ?? '' } : undefined),
      ...(quest ? { quest } : {}),
      returnTo: window.location.pathname + window.location.search,
    });
    setIsComposerOpen(true);
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  // The journey band asks for the form without leaving the page
  useEffect(() => {
    if (!shareRequest) return;
    const { type = '', id = '', title = '', location = '' } = shareRequest;
    setComposerInitial(shareInitial(type, id, title, location));
    setIsComposerOpen(true);
  }, [shareRequest]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 3000);
  }, []);

  const fetchPage = useCallback(async (which: FeedView, pageNo: number, after?: string) => {
    const response = await fetch(`/api/moments?tab=${which}&page=${pageNo}&limit=${PAGE_SIZE}${after ? `&cursor=${encodeURIComponent(after)}` : ''}`, { cache: 'no-store' });
    const result = await response.json();
    if (!result?.success || !Array.isArray(result.moments)) throw new Error('moments');
    return { items: result.moments as FeedItem[], hasNext: Boolean(result.pagination?.hasNextPage), nextCursor: result.pagination?.nextCursor as string | undefined };
  }, []);

  // ค้นพบ's grid hands its own reload here, for the pull to refresh
  const gridRefresh = useRef<(() => Promise<void>) | null>(null);
  const memoriesRefresh = useRef<(() => Promise<void>) | null>(null);
  const whereRefresh = useRef<(() => Promise<void>) | null>(null);
  const reload = useCallback(
    (which: FeedView) => {
      // The current list stays on screen until the new one arrives
      return fetchPage(which, 1)
        .then(({ items, hasNext, nextCursor }) => {
          remember(`home-feed:${which}`, { items, hasNext });
          setMoments(items);
          setHasMore(hasNext);
          setCursor(nextCursor);
          setPage(1);
          setNewCount(0);
          setFailedView(null);
          setMoreFailed(false);
          return true;
        })
        .catch((error) => {
          console.warn('Home moments:', error);
          setFailedView(which);
          return false;
        })
        .finally(() => setLoadedView(which));
    },
    [fetchPage]
  );

  // Back from a clip: the same view, the posts loaded so far and the place in the list, before anything paints
  const restored = useRef(false);
  useLayoutEffect(() => {
    const snapshot = takeShowcase(window.location.pathname);
    if (!snapshot) return;
    restored.current = true;
    fetchedView.current = (snapshot.view as FeedView | undefined) ?? sort;
    const view = (snapshot.view as FeedView | undefined) ?? sort;
    if (view !== sort) setSort(view);
    setMoments(snapshot.moments);
    setPage(snapshot.page);
    setHasMore(snapshot.hasMore);
    setCursor(snapshot.cursor);
    setLoadedView(view);
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: snapshot.scrollY, behavior: 'instant' })));
    // once, on arriving at the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (restored.current) {
      restored.current = false;
      return;
    }
    // The server's page (or the restored list) is this view already: fetch only when the member changes the view.
    // ค้นพบ loads its own grid
    if (fetchedView.current === sort || isGrid(sort)) return;
    fetchedView.current = sort;
    void reload(sort).then((ok) => {
      if (ok) return;
      // The old view's posts must not stay on screen under the new view's name; ลองใหม่ shows instead
      setMoments([]);
      setHasMore(false);
      fetchedView.current = null;
    });
  }, [sort, reload]);

  // New moments: a quiet check every minute; the list itself never jumps while someone is reading
  useEffect(() => {
    // The newest-first views only (ล่าสุด and ติดตาม, TR-014); สำหรับคุณ is ranked, so "N new" means little there and
    // หน้าหลัก tapped again refreshes it instead
    if ((sort !== 'all' && sort !== 'following') || moments.length === 0) return;
    const known = new Set(moments.map((m) => m.id));
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      fetchPage(sort, 1)
        .then(({ items }) => {
          const firstKnown = items.findIndex((m) => known.has(m.id));
          setNewCount(firstKnown === -1 ? items.length : firstKnown);
        })
        .catch(() => {});
    }, NEW_CHECK_MS);
    return () => clearInterval(timer);
  }, [sort, moments, fetchPage]);

  const loadMore = useCallback(() => {
    if (isLoadingMore || !hasMore || moreFailed) return;
    setIsLoadingMore(true);
    fetchPage(sort, page + 1, cursor)
      .then(({ items, hasNext, nextCursor }) => {
        setMoments((prev) => [...prev, ...items.filter((m) => !prev.some((p) => p.id === m.id))]);
        setHasMore(hasNext);
        setCursor(nextCursor);
        setPage(page + 1);
      })
      .catch((error) => {
        console.warn('Home moments:', error);
        setMoreFailed(true);
      })
      .finally(() => setIsLoadingMore(false));
  }, [isLoadingMore, hasMore, moreFailed, fetchPage, sort, page, cursor]);

  /** The first post whose bottom shows below the stuck modes row, and how far from the top of the screen it starts */
  const readSpot = (): ModeSpot => {
    const below = modesRow.current?.getBoundingClientRect().bottom ?? 0;
    const posts = topRef.current?.querySelectorAll<HTMLElement>('[data-seen-id]') ?? [];
    for (const post of posts) {
      const box = post.getBoundingClientRect();
      // A hidden mode's posts measure 0 × 0
      if (box.height > 0 && box.bottom > below) return { scrollY: window.scrollY, anchorId: post.dataset.seenId, anchorTop: box.top };
    }
    return { scrollY: window.scrollY };
  };
  const pickMode = (view: FeedView) => {
    if (view === sort) return;
    const leaving: ModeSpot = { ...readSpot(), list: !isGrid(sort) && loadedView === sort ? { moments, page, cursor, hasMore } : undefined };
    setModeSpots((spots) => ({ ...spots, [sort]: leaving }));
    const back = modeSpots[view];
    if (back?.list) {
      // Its list as it was left, with no fetch; หน้าหลัก tapped again refreshes it
      fetchedView.current = view;
      setMoments(back.list.moments);
      setPage(back.list.page);
      setCursor(back.list.cursor);
      setHasMore(back.list.hasMore);
      setNewCount(0);
      setLoadedView(view);
    }
    setSort(view);
    if (back && (back.list || isGrid(view))) {
      pendingSpot.current = back;
      return;
    }
    // A mode not opened yet: picked while the row is stuck far down, the page goes back to where the row belongs, so
    // the new list starts at its top
    const anchor = modesAnchor.current;
    if (!anchor) return;
    const top = anchor.getBoundingClientRect().top;
    // 72 px: about the height of the top bar, which comes back on the way up
    if (top < 0) window.scrollTo({ top: Math.max(0, top + window.scrollY - 72), behavior: 'instant' });
  };
  // A swipe to the right turns สำหรับคุณ from the feed to the grid and back (owner 2026-12-03); to the left is the chats
  const looksRef = useRef<HTMLDivElement>(null);
  const switchLook = () => {
    pickMode(sort === 'discover' ? 'foryou' : 'discover');
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) looksRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
  };
  // The next page loads about three posts before the end, so a quick thumb never meets the bottom of the list (or the footer jumping away under it)
  useEffect(() => {
    const target = sentinelRef.current;
    if (!target) return;
    const observer = new IntersectionObserver((entries) => entries[0].isIntersecting && loadMore(), { rootMargin: `${HOME_FEED_LOAD_AHEAD_PX}px` });
    observer.observe(target);
    return () => observer.disconnect();
  }, [loadMore, loadedView]);

  // Leaving through any link in the feed (a profile, a place, a tag) keeps the list and the place in it for the way back
  const rememberPlace = (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    const link = (e.target as HTMLElement).closest('a');
    const href = link?.getAttribute('href');
    if (!href?.startsWith('/') || link?.target === '_blank' || loadedView !== sort) return;
    // The post the link sits in, taken from the loaded list: nothing read off the page goes into storage (CodeQL
    // js/xss-through-dom, 2026-11-10), since what the moment page reads back from there ends up in links and players
    const seenId = (e.target as HTMLElement).closest('article')?.getAttribute('data-seen-id');
    saveReturn(moments.find((m) => m.id === seenId)?.id ?? '');
  };
  const saveReturn = (momentId: string) =>
    saveFeedReturn({ url: window.location.pathname, momentId, moments, page, hasMore, cursor, scrollY: window.scrollY, view: sort });

  const replace = (updated: FeedItem) => setMoments((list) => list.map((m) => (m.id === updated.id ? updated : m)));
  useMomentInvited((id, count) => setMoments((list) => list.map((m) => (m.id === id ? { ...m, invitesCount: count } : m))));

  const handlers: PostHandlers = {
    onToggle: (id, action) => {
      const apply = (list: FeedItem[], act: Action) =>
        list.map((m) =>
          m.id !== id
            ? m
            : act === 'like' || act === 'unlike'
              ? { ...m, isLiked: act === 'like', likesCount: m.likesCount + (act === 'like' ? 1 : -1) }
              : { ...m, isSaved: act === 'save' }
        );
      const undo = { like: 'unlike', unlike: 'like', save: 'unsave', unsave: 'save' } as const;
      setMoments((list) => apply(list, action));
      call(`/api/moments/${encodeURIComponent(id)}/actions`, 'POST', { action }).then((result) => {
        if (!result.ok) {
          setMoments((list) => apply(list, undo[action]));
          showToast(result.message);
          return;
        }
        // The post's place or อีเวนต์ is saved to My Hub too (owner 2026-11-12): say so once, so they know where to find it
        const saved = action === 'save' ? moments.find((m) => m.id === id) : undefined;
        if (saved?.targetTitle && (saved.targetType === 'spot' || saved.targetType === 'fair')) showToast(`เก็บ ${saved.targetTitle} ไว้ในมายฮับด้วย ชวนเพื่อนไปได้เลย`);
      });
    },
    onComment: async (id, text, parentId, mentions = []) => {
      const pendingId = `pending-${Date.now()}`;
      const pending = {
        id: pendingId, userName: name, userAvatar: avatar ?? '', text, timeAgo: 'เมื่อสักครู่นี้', createdAt: new Date().toISOString(),
        isMine: true, parentId, authorId: null, mentions, likesCount: 0, isLiked: false, canDelete: false,
      } as FeedItem['comments'][number];
      const withPending = (on: boolean) =>
        setMoments((list) =>
          list.map((m) =>
            m.id !== id ? m : on ? { ...m, comments: [...m.comments, pending], commentsCount: m.commentsCount + 1 } : { ...m, comments: m.comments.filter((c) => c.id !== pendingId), commentsCount: m.commentsCount - 1 }
          )
        );
      withPending(true);
      const result = await call(`/api/moments/${encodeURIComponent(id)}/actions`, 'POST', { action: 'comment', text, parentId, mentions: mentions.map((m) => m.id) });
      if (!result.ok || !result.moment) {
        withPending(false);
        showToast(result.message);
        return false;
      }
      replace(result.moment);
      return true;
    },
    onCommentAct: async (id, body) => {
      const result = await call(`/api/moments/${encodeURIComponent(id)}/actions`, 'POST', body);
      if (!result.ok || !result.moment) {
        showToast(result.message);
        return false;
      }
      replace(result.moment);
      return true;
    },
    onMenu: (moment, choice) => {
      // A clip post keeps its cover; only photo posts show the photo row
      if (choice === 'edit') setEditing({ id: moment.id, caption: moment.caption, photos: moment.video ? null : moment.images.map((url) => ({ url })), ratio: postRatio(moment.imageRatio), commentsOff: moment.commentsOff, likesOff: moment.likesOff, sharesOff: moment.sharesOff });
      if (choice === 'delete') setConfirmDelete(moment);
      if (choice === 'report') setReporting({ moment, reason: '' });
      if (choice === 'untag') {
        void call(`/api/moments/${encodeURIComponent(moment.id)}/actions`, 'POST', { action: 'untag' }).then((result) => {
          if (!result.ok || !result.moment) return showToast(result.message);
          replace(result.moment);
          showToast('เอาแท็กคุณออกจากโพสต์นี้แล้ว');
        });
      }
      if (choice === 'unfollow' && moment.authorId) {
        // Every post by them changes at once, as following does; back with a message if the server says no
        const authorId = moment.authorId;
        const following = (on: boolean) => setMoments((list) => list.map((m) => (m.authorId === authorId ? { ...m, isFollowingAuthor: on } : m)));
        following(false);
        void call(`/api/members/${encodeURIComponent(authorId)}/actions`, 'POST', { action: 'unfollow' }).then((result) => {
          if (!result.ok) {
            following(true);
            return showToast(result.message);
          }
          showToast(`เลิกติดตาม ${moment.userName} แล้ว`);
        });
      }
      // The share button opens the send sheet: invite friends, LINE, the link
      if (choice === 'send') setSharing(moment);
      if (choice === 'copy' || choice === 'share') {
        // The link carries who shared it, so a friend who opens it and goes credits the sharer too (docs/TRACEABILITY.md)
        const url = shareUrl(window.location.origin, moment.id, myId);
        // The phone's own share sheet where there is one; otherwise the link is copied
        // Each member's share counts once (BE-368)
        const counted = () =>
          void call(`/api/moments/${encodeURIComponent(moment.id)}/actions`, 'POST', { action: 'share' }).then((result) => {
            if (result.ok && result.moment) replace(result.moment);
          });
        const copy = () => {
          if (!navigator.clipboard) return showToast(url);
          navigator.clipboard.writeText(url).then(
            () => {
              showToast('คัดลอกลิงก์โมเมนต์แล้ว');
              counted();
            },
            () => showToast(url)
          );
        };
        if (choice === 'share' && navigator.share) {
          navigator.share({ title: 'โมเมนต์', url }).then(counted, (err: DOMException) => {
            if (err.name !== 'AbortError') copy();
          });
          return;
        }
        copy();
      }
    },
    onPhotos: (images, index) => setViewer({ images, index }),
    onLeaveToClip: (id) => saveFeedReturn({ url: window.location.pathname, momentId: id, moments, page, hasMore, cursor, scrollY: window.scrollY, view: sort }),
    onLoadComments: async (id) => {
      const result = await call(`/api/moments/${encodeURIComponent(id)}`, 'GET');
      if (result.ok && result.moment) replace(result.moment);
      else showToast(result.message);
    },
    onFollow: async (authorId) => {
      const following = (on: boolean) => setMoments((list) => list.map((m) => (m.authorId === authorId ? { ...m, isFollowingAuthor: on } : m)));
      following(true);
      const result = await call(`/api/members/${encodeURIComponent(authorId)}/actions`, 'POST', { action: 'follow' });
      if (!result.ok) {
        following(false);
        showToast(result.message);
        return false;
      }
      return true;
    },
  };

  const deletePost = async (moment: FeedItem) => {
    setIsBusy(true);
    const result = await call(`/api/moments/${encodeURIComponent(moment.id)}`, 'DELETE');
    setIsBusy(false);
    setConfirmDelete(null);
    if (!result.ok) return showToast(result.message);
    setMoments((list) => list.filter((m) => m.id !== moment.id));
    showToast('ลบโมเมนต์แล้ว');
  };

  const sendReport = async () => {
    if (!reporting?.reason) return;
    setIsBusy(true);
    const result = await call(`/api/moments/${encodeURIComponent(reporting.moment.id)}/actions`, 'POST', { action: 'report', reason: reporting.reason });
    setIsBusy(false);
    if (!result.ok) return showToast(result.message);
    const id = reporting.moment.id;
    // A post hidden by enough reports leaves the feed straight away
    setMoments((list) => (result.autoHidden ? list.filter((m) => m.id !== id) : list.map((m) => (m.id === id ? { ...m, hasReported: true } : m))));
    setReporting(null);
    showToast('ส่งรายงานให้ทีมงานแล้ว ขอบคุณที่ช่วยกันดูแล');
  };

  const saveEdit = async () => {
    if (!editing) return;
    setIsBusy(true);
    let images: string[] | undefined;
    try {
      // Photos added in this edit upload only now, in their place in the row
      images = editing.photos ? await Promise.all(editing.photos.map((photo) => (photo.added ? uploadPicture(photo.added) : photo.url))) : undefined;
    } catch (error) {
      setIsBusy(false);
      return showToast(error instanceof Error ? error.message : 'อัปโหลดรูปไม่สำเร็จ ลองอีกครั้งนะ');
    }
    const result = await call(`/api/moments/${encodeURIComponent(editing.id)}`, 'PATCH', { caption: editing.caption.trim(), images, commentsOff: editing.commentsOff, likesOff: editing.likesOff, sharesOff: editing.sharesOff });
    setIsBusy(false);
    if (!result.ok || !result.moment) return showToast(result.message);
    replace(result.moment);
    setEditing(null);
    showToast('แก้ไขโพสต์แล้ว');
  };

  const openWithFiles = (e: React.ChangeEvent<HTMLInputElement>, kind: 'photos' | 'clip') => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    setComposerInitial(kind === 'photos' ? { photoFiles: files } : { clipFile: files[0] });
    setIsComposerOpen(true);
  };

  // หน้าหลัก tapped again while on Home: the nav scrolls up, the feed refreshes the view being read (BE-425)
  useEffect(() => {
    const again = () => !isGrid(sort) && reload(sort);
    window.addEventListener(HOME_AGAIN_EVENT, again);
    return () => window.removeEventListener(HOME_AGAIN_EVENT, again);
  }, [reload, sort]);

  // The phone bar's ＋ while on Home (owner 2026-11-26): the form opens here, like the old "วันนี้ไปไหนมา?" row
  useEffect(() => {
    const compose = () => {
      setComposerInitial(null);
      setIsComposerOpen(true);
    };
    window.addEventListener(COMPOSE_EVENT, compose);
    return () => window.removeEventListener(COMPOSE_EVENT, compose);
  }, []);

  // A post made with ＋ on another page (QuickCompose): it joins the top of the feed once its upload is done, here or
  // before Home was on screen (takePosted), as Home's own form does
  useEffect(() => {
    const receive = () => {
      const posted = takePosted();
      if (!posted) return;
      const moment = posted.moment as unknown as FeedItem;
      setMoments((list) => [moment, ...list.filter((m) => m.id !== moment.id)]);
      if (posted.counted) setCounted(posted.counted as CountedQuest);
      setCirclesVersion((v) => v + 1);
    };
    receive();
    window.addEventListener(MOMENT_POSTED_EVENT, receive);
    return () => window.removeEventListener(MOMENT_POSTED_EVENT, receive);
  }, []);

  const showNew = () => {
    reload(sort);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // The inserts from `from` up to `tailUpTo`, one after another (the feed ended before their posts)
  const tailOf = (from: number) =>
    Object.keys(inserts)
      .map(Number)
      .filter((at) => at >= from && at <= Math.max(tailUpTo, 0))
      .sort((x, y) => x - y)
      .map((at) => <React.Fragment key={`tail-${at}`}>{inserts[at]}</React.Fragment>);

  return (
    <div ref={topRef} className="scroll-mt-24" onClickCapture={rememberPlace}>
      {/* ค้นพบ is its own grid with its own list: the pull reloads that one (it only spun before) */}
      <PullToRefresh
        onRefresh={() => {
          // The Circles row too: a friend's new memory shows after the pull (it only refreshed the posts before)
          setCirclesVersion((v) => v + 1);
          if (sort === 'discover') return gridRefresh.current?.() ?? Promise.resolve();
          if (sort === 'where') return whereRefresh.current?.() ?? Promise.resolve();
          if (sort === 'memories') return memoriesRefresh.current?.() ?? Promise.resolve();
          return reload(sort).then((ok) => {
            if (!ok && moments.length > 0) showToast('เชื่อมต่อไม่ได้ ลองใหม่อีกครั้งนะ');
          });
        }}
      />
      {/* Friends out living, where other apps put stories (owner 2026-11-10); on the main tabs only. At the very top since
          2026-11-13 (owner), in place of the next-plan line, which is now its first circle (rowLead) */}
      {!PERSONAL[sort] && (
        <Circles
          initial={start?.circles}
          initialFindPeople={start?.findPeople}
          lead={rowLead}
          refreshKey={circlesVersion}
          onToast={showToast}
          onOpenMoment={(id) => loadedView === sort && saveReturn(id)}
          onPost={(quest) => {
            // A Circle's "โพสต์โมเมนต์" opens the form right here, tied to its challenge (owner 2026-11-18)
            setComposerInitial({ quest });
            setIsComposerOpen(true);
          }}
        />
      )}

      {/* The title is for screen readers only (owner 2026-11-13): the tabs already say this is the feed, and the circles sit above */}
      {/* Where the modes row sits before it sticks: a mode picked far down the feed starts its list from here */}
      <div ref={modesAnchor} aria-hidden="true" />
      {/* The modes stay in reach while reading down (owner 2026-11-26): stuck under the top bar, and in its place while it
          is away (html[data-header-tucked], Navbar). White edge to edge on phones, where the photos run full width */}
      <div ref={modesRow} className="sticky z-30 -mx-4 px-4 sm:mx-0 sm:px-0 bg-white transition-[top] duration-300 top-[calc(env(safe-area-inset-top)+4rem)] sm:top-[calc(env(safe-area-inset-top)+4.25rem)] max-xl:[html[data-header-tucked]_&]:top-[env(safe-area-inset-top)] flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="sr-only shrink-0 whitespace-nowrap text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">โมเมนต์จากเพื่อนๆ</h2>
        {/* Quiet text tabs with a dark underline (owner 2026-11-26): an equal share of a phone's width, side by side from sm.
            The ⋯ tab names the view picked in it, so the reader always sees where they are */}
        <div className="flex w-full border-b border-slate-200" role="group" aria-label="เลือกโมเมนต์">
          {TABS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => pickMode(value)}
              aria-pressed={tabOf(sort) === value}
              className={`relative flex-1 sm:flex-none sm:px-5 h-11 text-[15px] whitespace-nowrap cursor-pointer transition-colors ${
                tabOf(sort) === value ? 'font-semibold text-slate-900' : 'font-medium text-slate-500 hover:text-slate-800'
              }`}
            >
              {label}
              {tabOf(sort) === value && <span className="absolute inset-x-6 sm:inset-x-4 -bottom-px h-0.5 rounded-full bg-slate-900" aria-hidden="true" />}
            </button>
          ))}
          <div ref={moreRef} className="relative ml-auto shrink-0">
            {(() => {
              const picked = MORE.find(([value]) => value === sort);
              return (
                <button
                  type="button"
                  onClick={() => setMoreOpen((open) => !open)}
                  aria-haspopup="menu"
                  aria-expanded={moreOpen}
                  aria-label={picked ? `${picked[1]} เลือกมุมมองอื่น` : 'มุมมองอื่น: ติดตาม ของคุณ ที่บันทึก'}
                  className={`relative inline-flex h-11 items-center gap-1 px-3 sm:px-5 text-[15px] whitespace-nowrap cursor-pointer transition-colors ${
                    picked ? 'font-semibold text-slate-900' : 'font-medium text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {picked ? (
                    <>
                      {picked[1]}
                      <ChevronDown className="w-4 h-4" aria-hidden="true" />
                    </>
                  ) : (
                    <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
                  )}
                  {picked && <span className="absolute inset-x-3 sm:inset-x-4 -bottom-px h-0.5 rounded-full bg-slate-900" aria-hidden="true" />}
                </button>
              );
            })()}
            {moreOpen && (
              <div role="menu" aria-label="มุมมองอื่น" className="absolute right-0 top-full z-40 mt-1 w-48 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg">
                {/* The swipe's other way in: computers have none, and it tells phones about it */}
                {tabOf(sort) === 'foryou' && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      switchLook();
                    }}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-1.5 text-left text-[15px] font-medium text-slate-700 cursor-pointer transition-colors hover:bg-slate-50"
                  >
                    {sort === 'discover' ? <GalleryVertical className="w-[18px] h-[18px] shrink-0" aria-hidden="true" /> : <LayoutGrid className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />}
                    <span>
                      {sort === 'discover' ? 'ดูแบบฟีด' : 'ดูแบบตาราง'}
                      <span className="block text-xs font-normal text-slate-500 lg:hidden">หรือปัดขวาที่ฟีด</span>
                    </span>
                  </button>
                )}
                {MORE.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={sort === value}
                    onClick={() => {
                      setMoreOpen(false);
                      pickMode(value);
                    }}
                    className={`flex h-11 w-full items-center justify-between rounded-xl px-3 text-left text-[15px] cursor-pointer transition-colors hover:bg-slate-50 ${
                      sort === value ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'
                    }`}
                  >
                    {label}
                    {sort === value && <Check className="w-4 h-4 text-slate-900" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Computers only (owner 2026-11-26): below xl the bottom bar's ＋ opens the form from anywhere in the feed. Not in ค้นพบ, a grid to browse */}
      <div className={`mt-4 hidden ${isGrid(sort) ? '' : 'xl:block'}`}>
        {/* Photos and clips are two ways in (owner 2026-11-02); each button goes straight to the phone's picker */}
        <div className="flex items-center gap-1 rounded-full border border-slate-200 p-1.5">
          <button type="button" onClick={() => setIsComposerOpen(true)} className="flex-1 min-w-0 flex items-center gap-3 rounded-full py-0.5 pl-0.5 pr-2 text-left hover:bg-slate-50 transition-colors cursor-pointer">
            <Avatar name={name} src={avatar} className="w-9 h-9 text-sm" />
            <span className="flex-1 min-w-0 truncate text-sm font-medium text-slate-500">
              {/* Short on phones so it never cuts off mid-word */}
              <span className="sm:hidden">วันนี้ไปไหนมา?</span>
              <span className="hidden sm:inline">วันนี้ไปไหนมา แชร์ให้เพื่อนๆ ดูหน่อย</span>
            </span>
          </button>
          <label className="shrink-0 h-9 px-2.5 rounded-full hover:bg-slate-100 inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 cursor-pointer focus-within:ring-2 focus-within:ring-[#F43F5E]">
            <ImageIcon className="w-[18px] h-[18px] text-[#F43F5E]" aria-hidden="true" />
            รูป
            <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => openWithFiles(e, 'photos')} />
          </label>
          <label className="shrink-0 h-9 px-2.5 rounded-full hover:bg-slate-100 inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 cursor-pointer focus-within:ring-2 focus-within:ring-[#F43F5E]">
            <Video className="w-[18px] h-[18px] text-slate-700" aria-hidden="true" />
            คลิป
            <input type="file" accept="video/*" className="sr-only" onChange={(e) => openWithFiles(e, 'clip')} />
          </label>
          {/* A memory from Home too (owner 2026-11-29); before, only My Hub led to one */}
          <Link href="/trips/new" className="shrink-0 h-9 px-2.5 rounded-full hover:bg-slate-100 inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 focus-visible:ring-2 focus-visible:ring-[#2563EB]">
            <Route className="w-[18px] h-[18px] text-[#2563EB]" aria-hidden="true" />
            ความทรงจำ
          </Link>
        </div>
      </div>

      {/* The live line opens the feed: what friends are doing now, right before their moments */}
      {top && <div className="mt-5">{top}</div>}

      {newCount > 0 && (
        <div className="sticky top-20 z-10 flex justify-center h-0 overflow-visible">
          <button
            type="button"
            onClick={showNew}
            className="mt-2 inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#F43F5E] text-white text-[13px] font-bold shadow-lg cursor-pointer motion-safe:animate-slide-in"
          >
            <ArrowUp className="w-4 h-4" aria-hidden="true" />
            โมเมนต์ใหม่ {newCount} รายการ
          </button>
        </div>
      )}

      {showWhere && (
        <div hidden={sort !== 'where'}>
          <HomeWhereGrid
            active={sort === 'where'}
            onToast={showToast}
            refreshRef={whereRefresh}
            onLeave={() => saveFeedReturn({ url: window.location.pathname, momentId: '', moments: [], page: 1, hasMore: false, scrollY: window.scrollY, view: 'where' })}
          />
        </div>
      )}
      {/* สำหรับคุณ in both its forms, and the ⋯ views. The least height lets a short list take the swipe on the empty part too */}
      {tabOf(sort) === 'foryou' && <SwipeLook area={looksRef} isGrid={sort === 'discover'} onSwipe={switchLook} />}
      <div ref={looksRef} className={`touch-pan-y touch-pinch-zoom ${tabOf(sort) === 'foryou' ? 'min-h-[60dvh]' : ''}`}>
      {showGrid && (
        <div hidden={sort !== 'discover'}>
          <HomeDiscoverGrid start={loadedView === 'foryou' && moments.length > 0 ? { moments, page, cursor, hasMore } : undefined} onToast={showToast} refreshRef={gridRefresh} />
        </div>
      )}
      {showMemories && (
        <div hidden={sort !== 'memories'}>
          <HomeMemoriesGrid onToast={showToast} refreshRef={memoriesRefresh} />
        </div>
      )}
      {isGrid(sort) ? null : loadedView !== sort ? (
        <div className="space-y-6 pt-5" aria-hidden="true">
          {[0, 1].map((i) => (
            <div key={i} className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 animate-pulse rounded-full bg-slate-100" />
                <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
              </div>
              <div className="aspect-[4/3] animate-pulse rounded-2xl bg-slate-100" />
            </div>
          ))}
        </div>
      ) : moments.length === 0 && failedView === sort ? (
        <RetryLine roomy onRetry={() => void reload(sort)} />
      ) : moments.length === 0 ? (
        <>
          <p className="py-10 text-center text-sm font-medium text-slate-500">{EMPTY[sort]}</p>
          {sort === 'following' && <SuggestedToFollow onFollow={handlers.onFollow} onSeePosts={() => reload('following')} />}
          {/* What would follow the first posts still shows on an empty feed */}
          {tailOf(0)}
        </>
      ) : (
        <>
          {moments.map((moment, i) => (
            <React.Fragment key={moment.id}>
              <MomentPost moment={moment} handlers={handlers} myAvatar={avatar} myName={name} first={i === 0} />
              {inserts[i]}
            </React.Fragment>
          ))}
          {!hasMore && tailOf(moments.length)}
          <div ref={sentinelRef} aria-hidden="true" />
          {isLoadingMore && (
            <div className="py-6 flex justify-center" role="status" aria-label="กำลังโหลดโมเมนต์">
              <span className="w-6 h-6 rounded-full border-2 border-slate-200 border-t-slate-600 animate-spin" />
            </div>
          )}
          {!hasMore && moments.length > PAGE_SIZE && <p className="py-8 text-center text-[13px] font-medium text-slate-500">ดูครบทุกโมเมนต์แล้ว</p>}
          {moreFailed && !isLoadingMore && <RetryLine onRetry={() => setMoreFailed(false)} />}
        </>
      )}
      </div>

      {isComposerOpen && (
        <MomentComposer
          initial={composerInitial}
          onClose={() => {
            setIsComposerOpen(false);
            setComposerInitial(null);
          }}
          onToast={showToast}
          onPosted={(moment, countedQuest) => {
            setMoments((list) => [moment as unknown as FeedItem, ...list.filter((m) => m.id !== moment.id)]);
            setIsComposerOpen(false);
            setComposerInitial(null);
            // The progress card says โพสต์แล้ว; the member keeps their place in the feed, like Instagram
            if (countedQuest) setCounted(countedQuest);
            // A post can be a challenge step: the Circles row asks again so the new step shows
            setCirclesVersion((v) => v + 1);
            onPosted?.();
          }}
        />
      )}
      {counted && <CountedQuestNotice counted={counted} onClose={() => setCounted(null)} />}
      {viewer && <PhotoViewer images={viewer.images} start={viewer.index} onClose={() => setViewer(null)} />}

      {confirmDelete && (
        <DialogShell onClose={() => setConfirmDelete(null)} title="ลบโมเมนต์นี้ไหม" subtitle="รูป ข้อความ และความคิดเห็นของโพสต์นี้จะหายไป และกู้คืนไม่ได้" size="sm">
          <div className="grid grid-cols-2 gap-3">
            <button type="button" data-autofocus className={dialogButton.quiet} onClick={() => setConfirmDelete(null)}>ยกเลิก</button>
            <button type="button" className={dialogButton.danger} disabled={isBusy} onClick={() => deletePost(confirmDelete)}>
              {isBusy ? 'กำลังลบ…' : 'ลบโมเมนต์'}
            </button>
          </div>
        </DialogShell>
      )}

      {reporting && (
        <DialogShell onClose={() => setReporting(null)} title="รายงานโพสต์นี้" subtitle="ทีมงานจะตรวจสอบ เจ้าของจะไม่รู้ว่าใครรายงาน" size="sm">
          <fieldset className="space-y-2 mb-5">
            <legend className="sr-only">เหตุผล</legend>
            {REPORT_REASONS.map((reason) => (
              <label
                key={reason}
                className={`flex items-center gap-3 px-4 py-3 rounded-2xl border cursor-pointer text-sm font-semibold ${
                  reporting.reason === reason ? 'border-[#2563EB] bg-blue-50/60 text-slate-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <input type="radio" name="home-report-reason" value={reason} checked={reporting.reason === reason} onChange={() => setReporting({ ...reporting, reason })} className="accent-[#2563EB]" />
                <span>{reason}</span>
              </label>
            ))}
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className={dialogButton.quiet} onClick={() => setReporting(null)}>ยกเลิก</button>
            <button type="button" className={dialogButton.primary} disabled={!reporting.reason || isBusy} onClick={sendReport}>
              {isBusy ? 'กำลังส่ง…' : 'ส่งรายงาน'}
            </button>
          </div>
        </DialogShell>
      )}

      {editing && (
        <DialogShell onClose={() => setEditing(null)} title="แก้ไขโพสต์" size="sm">
          {editing.photos && (
            <EditPhotosRow photos={editing.photos} ratio={editing.ratio} onChange={(photos) => setEditing({ ...editing, photos })} onError={showToast} />
          )}
          <label htmlFor="home-edit-caption" className="sr-only">ข้อความของโมเมนต์</label>
          <textarea
            id="home-edit-caption"
            rows={4}
            maxLength={500}
            value={editing.caption}
            placeholder="เล่าสั้นๆ ว่าวันนี้เป็นยังไง (ไม่ใส่ก็ได้)"
            onChange={(e) => setEditing({ ...editing, caption: e.target.value })}
            className="w-full bg-white border border-slate-300 rounded-2xl p-3.5 text-base sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] resize-none leading-relaxed mb-3"
          />
          <div className="mb-5">
            <PostOptionFields value={editing} onChange={(options) => setEditing({ ...editing, ...options })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className={dialogButton.quiet} onClick={() => setEditing(null)}>ยกเลิก</button>
            <button type="button" className={dialogButton.primary} disabled={isBusy} onClick={saveEdit}>
              {isBusy ? 'กำลังบันทึก…' : 'บันทึก'}
            </button>
          </div>
        </DialogShell>
      )}

      {sharing && (
        <ShareSheet
          canInvite
          onInvite={() => setInviting(sharing)}
          onLine={() => void inviteViaLine({ type: 'moment', id: sharing.id }, sharing.targetTitle || sharing.location || '').then((ok) => !ok && showToast('ทำลิงก์ชวนไม่สำเร็จ ลองอีกครั้งนะ'))}
          onLink={() => handlers.onMenu(sharing, 'share')}
          invite={{ target: { type: 'moment', id: sharing.id }, place: sharing.targetTitle || sharing.location || '' }}
          onMessage={showToast}
          onClose={() => setSharing(null)}
        />
      )}
      {inviting && (
        <InviteSheet
          target={{ type: 'moment', id: inviting.id }}
          place={inviting.targetTitle || inviting.location}
          onClose={() => setInviting(null)}
          onDone={(message) => {
            setInviting(null);
            showToast(message);
          }}
        />
      )}

      <Toast message={toast} />
    </div>
  );
}
