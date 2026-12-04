'use client';

import { ChevronRight, Lightbulb } from 'lucide-react';

/* A worked example for the first two steps of the ตี้ form: what a good answer looks like, and where each answer shows up
   once the page is live. Closed until the member asks. The other forms say it beside each field (BE-532). */

type GuideField = { label: string; example: string; shows: string };
type Guide = { why: string; fields: GuideField[] };

const PHOTO: GuideField = { label: 'รูปปก', example: 'รูปบรรยากาศจริง หรือโปสเตอร์ที่ทำไว้สวยๆ', shows: 'เป็นรูปบนการ์ด สิ่งแรกที่คนเห็นก่อนกดเข้ามา' };

const GUIDES: Guide[] = [
  {
    why: 'ชื่อ หมวด และรูป คือสิ่งที่คนเห็นบนการ์ดตี้ ช่วยให้คนที่ชอบแบบเดียวกันเจอตี้ของคุณ',
    fields: [
      { label: 'ชื่อตี้', example: 'วิ่งเช้าสวนเบญจกิติ 5 กม.', shows: 'ขึ้นบนการ์ดและหัวหน้าตี้ บอกให้รู้ว่าทำอะไร ที่ไหน' },
      { label: 'หมวด', example: 'เลือกหมวดที่ใกล้ที่สุดหนึ่งหมวด', shows: 'คนกรองหาตี้ด้วยหมวดนี้' },
      PHOTO,
    ],
  },
  {
    why: 'วัน เวลา และที่นัด ช่วยให้คนตัดสินใจได้ทันทีว่าไปได้ไหม และหากันเจอในวันจริง',
    fields: [
      { label: 'สถานที่', example: 'สวนเบญจกิติ', shows: 'เลือกจากรายการ จังหวัดกับแผนที่ในหน้าตี้จะมาเอง' },
      { label: 'ย่าน', example: 'คลองเตย', shows: 'ขึ้นบนการ์ดคู่กับวันที่ ใช้ชื่อสั้นๆ ที่คนรู้จัก' },
      { label: 'จุดนัดพบ', example: 'หน้าทางเข้าฝั่ง MRT ศูนย์สิริกิติ์ ทางออก 3', shows: 'ให้คนที่ยังไม่รู้จักกันหากันเจอ' },
      { label: 'วันและเวลา', example: 'เสาร์ 15 พ.ย. · 06:30 ถึง 08:30', shows: 'ขึ้นบนการ์ดตี้ และในตารางมายฮับของคนที่เข้าร่วม' },
    ],
  },
];

// The form asks for the cover right after the name, so the example lists it there too
const fieldsInFormOrder = (fields: GuideField[]) => {
  const cover = fields.find((field) => field.label === 'รูปปก');
  if (!cover) return fields;
  const rest = fields.filter((field) => field !== cover);
  return [rest[0], cover, ...rest.slice(1)];
};

export function CreateStepGuide({ step, open, onToggle }: { step: number; open: boolean; onToggle: (open: boolean) => void }) {
  const guide = GUIDES[step];
  if (!guide) return null;
  return (
    <details open={open} onToggle={(e) => onToggle(e.currentTarget.open)} className="group rounded-2xl border border-slate-200 bg-slate-50">
      <summary className="flex items-center gap-3 px-4 py-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <Lightbulb className="w-5 h-5 shrink-0 text-amber-500" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-slate-900">ดูตัวอย่าง</span>
          <span className="block text-xs font-medium text-slate-500">กรอกแบบไหนดี และจะไปขึ้นตรงไหน</span>
        </span>
        <ChevronRight className="w-5 h-5 shrink-0 text-slate-500 transition-transform group-open:rotate-90" aria-hidden="true" />
      </summary>
      <div className="px-4 pb-4 space-y-4">
        <p className="text-sm font-medium text-slate-700 leading-relaxed">{guide.why}</p>
        <dl className="space-y-3">
          {fieldsInFormOrder(guide.fields).map((field) => (
            <div key={field.label}>
              <dt className="text-xs font-bold text-slate-500">{field.label}</dt>
              <dd className="mt-1">
                <div className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-900 leading-relaxed">
                  {field.example}
                </div>
                <p className="mt-1 text-xs font-medium text-slate-500 leading-relaxed">{field.shows}</p>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </details>
  );
}
