import { NextResponse } from 'next/server';
import { toPublicMember } from '@/lib/members';
import { MemberAuthError, cleanDisplayName, ensureNameFree, updateProfile } from '@/lib/members/accounts';
import { nameKey } from '@/lib/displayName';
import { followerCount, publicProfileOf, updateProfileDetails } from '@/lib/members/safety';
import { finishesOf } from '@/lib/social/questFinishes';
import { hostReviewSummary } from '@/lib/social/reviews';
import { pastMeetupsOf } from '@/lib/social/pastMeetups';
import { getSessionMember, isSameOrigin } from '@/lib/members/session';
import { PROFILE_HIDDEN_BY_DEFAULT } from '@/lib/members/types';

// My own profile: everything I filled in (including hidden fields), my answers, and how others see me
export async function GET(request: Request) {
  const member = await getSessionMember(request);
  if (!member) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  return NextResponse.json(
    {
      success: true,
      member: toPublicMember(member),
      details: member.profile ?? { hidden: [...PROFILE_HIDDEN_BY_DEFAULT] },
      preferences: member.preferences ?? null,
      hostApplication: member.hostApplication ?? null,
      publicView: { ...publicProfileOf(member, member), followerCount: await followerCount(member.id), followingCount: member.followingIds?.length ?? 0, challengeBadges: (await finishesOf(member.id)).map(({ questId, badgeLabel, title }) => ({ questId, badgeLabel, title })), hostReviews: await hostReviewSummary(member.id), wentTo: await pastMeetupsOf(member.id) },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

// { displayName?, avatarUrl?, bio?, occupation?, workplace?, education?, hometown?, livingArea?, relationshipStatus?, connectGoal?, hidden?: string[] }
export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  const member = await getSessionMember(request);
  if (!member) return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  try {
    const body = await request.json();
    // The name is checked first (BE-394: taken names refused), so a refused name saves nothing else either
    if (body?.displayName !== undefined) {
      try {
        const name = cleanDisplayName(body.displayName);
        if (nameKey(name) !== nameKey(member.displayName)) await ensureNameFree(name, member.id);
      } catch (error) {
        // Said beside the name field (FLOW_REVIEW 10.4)
        if (error instanceof MemberAuthError) throw new MemberAuthError(error.message, error.status, 'displayName');
        throw error;
      }
    }
    const withDetails = await updateProfileDetails(member, body);
    const updated = await updateProfile(withDetails, body);
    return NextResponse.json({ success: true, member: toPublicMember(updated), details: updated.profile });
  } catch (error) {
    const message = error instanceof MemberAuthError ? error.message : 'บันทึกโปรไฟล์ไม่สำเร็จ';
    // ield: the profile field the reason is about, so the dialog opens its tab and says it beside it
    const field = error instanceof MemberAuthError ? error.field : undefined;
    return NextResponse.json({ success: false, message, field }, { status: error instanceof MemberAuthError ? error.status : 400 });
  }
}
