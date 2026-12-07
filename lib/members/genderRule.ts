import type { MemberPreferences } from './types';

/**
 * Who a ตี้ or trip is open to (owner 2026-12-06, FLOW_REVIEW 9.1 (ก)): "เฉพาะผู้หญิง" and "เฉพาะผู้ชาย" are kept by the
 * server, not only written on the page. The member's gender is the one they gave (onboarding, or once when joining); it
 * cannot be changed afterwards by the member (lib/members/accounts.ts savePreferences), so it cannot be switched to get in.
 * No server-only imports: the page uses it too, to say so before the join button is pressed.
 */
export type TargetGender = 'all' | 'female_only' | 'male_only';
export type MemberGender = NonNullable<MemberPreferences['gender']>;

const NEEDS: Record<Exclude<TargetGender, 'all'>, { gender: MemberGender; who: string }> = {
  female_only: { gender: 'female', who: 'ผู้หญิง' },
  male_only: { gender: 'male', who: 'ผู้ชาย' },
};

/** The stored value, cleaned: anything unknown is open to all */
export function targetGenderOf(value: unknown): TargetGender {
  return value === 'female_only' || value === 'male_only' ? value : 'all';
}

export interface GenderBlock {
  message: string;
  /** The member has not said their gender: ask once, then try again */
  needsGender: boolean;
}

/** Why this member may not join (or host) a ตี้ for one gender, or null when they may */
export function genderBlock(gender: MemberPreferences['gender'], target: unknown): GenderBlock | null {
  const want = targetGenderOf(target);
  if (want === 'all') return null;
  const { gender: needed, who } = NEEDS[want];
  if (!gender) return { message: `ตี้นี้เปิดรับเฉพาะ${who} บอกเพศของคุณก่อนนะ แล้วกดเข้าร่วมอีกครั้ง`, needsGender: true };
  if (gender !== needed) return { message: `ตี้นี้เปิดรับเฉพาะ${who}`, needsGender: false };
  return null;
}

/** For the host: a ตี้ for one gender is opened by a member of that gender */
export function hostGenderBlock(gender: MemberPreferences['gender'], target: unknown): string | null {
  const want = targetGenderOf(target);
  if (want === 'all') return null;
  const { gender: needed, who } = NEEDS[want];
  if (!gender) return `ตี้เฉพาะ${who} เปิดได้เมื่อบอกเพศในบัญชีแล้ว เลือก "ทุกเพศ" แทนได้นะ`;
  return gender === needed ? null : `ตี้เฉพาะ${who} เปิดได้เฉพาะสมาชิกที่เป็น${who} เลือก "ทุกเพศ" แทนได้นะ`;
}

export const GENDER_CHOICES: { id: MemberGender; label: string }[] = [
  { id: 'female', label: 'หญิง' },
  { id: 'male', label: 'ชาย' },
  { id: 'lgbtq', label: 'LGBTQ+' },
];
