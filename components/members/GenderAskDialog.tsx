'use client';

import React, { useState } from 'react';
import { AlertCircle, Check, Loader2 } from 'lucide-react';
import { DialogShell, dialogButton } from '@/components/auth/DialogShell';
import { GENDER_CHOICES, type MemberGender } from '@/lib/members/genderRule';

/**
 * Asked once, when a member who never gave their gender joins a ตี้ for one gender (FLOW_REVIEW 9.1). Saved with
 * PATCH /api/auth/member/preferences, which does not change a gender already given; then the join is tried again.
 */
export function GenderAskDialog({ reason, onClose, onSaved }: { reason: string; onClose: () => void; onSaved: () => void }) {
  const [gender, setGender] = useState<MemberGender | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!gender || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/member/preferences', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender }) });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.message || 'บันทึกไม่สำเร็จ ลองอีกครั้งนะ');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ ลองอีกครั้งนะ');
      setBusy(false);
    }
  };

  return (
    <DialogShell onClose={onClose} size="sm" title="บอกเพศของคุณ" subtitle={`${reason} บอกครั้งเดียว และเปลี่ยนเองภายหลังไม่ได้`}>
      <fieldset className="space-y-2 mb-4">
        <legend className="sr-only">เพศ</legend>
        {GENDER_CHOICES.map((choice) => {
          const on = gender === choice.id;
          return (
            <label key={choice.id} className={`flex items-center gap-3 min-h-12 px-4 rounded-2xl border cursor-pointer ${on ? 'border-[#2563EB] ring-1 ring-[#2563EB] bg-blue-50/50' : 'border-slate-200 hover:border-slate-300'}`}>
              <input type="radio" name="gender-ask" value={choice.id} checked={on} onChange={() => setGender(choice.id)} className="sr-only" />
              <span className="flex-1 text-base font-semibold text-slate-800">{choice.label}</span>
              {on && (
                <span className="w-6 h-6 rounded-full bg-[#2563EB] text-white flex items-center justify-center" aria-hidden="true">
                  <Check className="w-4 h-4 stroke-[3]" />
                </span>
              )}
            </label>
          );
        })}
      </fieldset>
      <p className="text-xs font-medium text-slate-500 mb-4">แสดงบนโปรไฟล์หรือซ่อนไว้ก็ได้ ที่หน้าแก้ไขโปรไฟล์</p>
      {error && (
        <p role="alert" className="mb-4 flex items-start gap-2 text-sm font-bold text-rose-700">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={onClose} className={dialogButton.quiet}>ยกเลิก</button>
        <button type="button" onClick={save} disabled={!gender || busy} className={dialogButton.primary}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          บันทึกแล้วเข้าร่วม
        </button>
      </div>
    </DialogShell>
  );
}
