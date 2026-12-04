import type { Form } from '@/components/CreateEventModal';
import { fairDatesProblem, fairLinkProblem, fairOrganizerProblem, fairProblems, fairTitleProblem, hallText, type FairDetails } from '@/lib/fairForm';
import { lineProblem } from '@/lib/formText';
import { questProblems, type QuestAnswers } from '@/lib/questForm';
import { spotPhotosProblem, spotProblems, spotTitleProblem, type SpotDetails } from '@/lib/spotForm';
import type { TeePlace } from './TeePlaceField';

/** What the place, อีเวนต์ and challenge steps read and check; the rules are in lib/, shared with the server (BE-532) */
export type FormErrors = Partial<Record<keyof Form, string>>;
export interface StepProps {
  form: Form;
  /** Writes several answers at once and clears their errors */
  patch: (next: Partial<Form>) => void;
  errors: FormErrors;
}

const written = (items: string[]) => items.map((item) => item.trim()).filter(Boolean);

export const placeOf = (form: Form): TeePlace | null =>
  form.pin ? { name: form.locationName, province: form.province, district: form.district, pin: form.pin, image: form.placeImage || undefined } : null;

export const spotDetailsOf = (f: Form): SpotDetails => ({
  story: f.description, highlights: written(f.highlights), goodFor: f.goodForPicks, knowBefore: f.knowBefore, allDay: f.allDay, hours: f.hours,
  priceMode: f.spotPrice, priceAmount: f.priceAmount, bestTime: f.bestTimes, facilities: f.facilities, transitInfo: f.transportation.trim(),
});

export const fairDetailsOf = (f: Form): FairDetails => ({
  story: f.description, highlights: written(f.highlights), goodFor: f.goodForPicks, entryInfo: f.knowBefore, ticketMode: f.ticketMode,
  tickets: f.ticketMode === 'paid' ? f.tickets : [], startDate: f.startDate, endDate: f.endDate, openTime: f.startTime, closeTime: f.endTime, hall: hallText(f.hall),
});

export const questAnswersOf = (f: Form): QuestAnswers => ({
  title: f.title, objective: f.objective, steps: written(f.steps), total: f.total, badgeLabel: f.badgeLabel, startDate: f.startDate, endDate: f.endDate,
});

const collect = () => {
  const e: FormErrors = {};
  const need = (key: keyof Form, problem: string | null | false | undefined) => {
    if (problem && !e[key]) e[key] = problem;
  };
  return { e, need };
};

export function spotStepErrors(step: number, f: Form): FormErrors {
  const { e, need } = collect();
  const found = spotProblems(spotDetailsOf(f));
  if (step === 0) {
    if (!f.pin) need('locationName', 'ค้นหาแล้วเลือกสถานที่จากรายการ หรือปักหมุดเอง');
    else {
      need('title', spotTitleProblem(f.title));
      need('district', f.district.trim().length < 2 ? 'บอกย่าน เขต หรืออำเภอ' : lineProblem(f.district));
    }
    need('spotCategory', !f.spotCategory && 'เลือกประเภทสถานที่');
  }
  if (step === 1) {
    need('photos', spotPhotosProblem(f.photos.map((photo) => photo.url)));
    need('description', found.story);
    need('highlights', found.highlights);
    need('goodForPicks', found.goodFor);
    need('knowBefore', found.knowBefore);
  }
  if (step === 2) {
    need('hours', found.hours);
    need('spotPrice', found.priceMode);
    need('transportation', found.transitInfo);
  }
  return e;
}

export function fairStepErrors(step: number, f: Form, today: string, daysBefore: number): FormErrors {
  const { e, need } = collect();
  const found = fairProblems(fairDetailsOf(f));
  if (step === 0) {
    need('photos', f.photos.length === 0 && 'อัปโหลดโปสเตอร์หรือรูปของงาน');
    need('title', fairTitleProblem(f.title));
    need('fairCategory', !f.fairCategory && 'เลือกประเภทงาน');
    need('organizer', fairOrganizerProblem(f.organizer));
  }
  if (step === 1) {
    need('locationName', !f.pin && 'เลือกสถานที่จัดงานจากรายการ หรือปักหมุดเอง');
    need('hall', found.hall);
    const dates = fairDatesProblem(f.startDate, f.endDate, today, daysBefore);
    need('startDate', dates.startDate);
    need('endDate', dates.endDate);
    need('startTime', found.openTime);
    need('endTime', found.closeTime);
  }
  if (step === 2) {
    need('description', found.story);
    need('highlights', found.highlights);
    need('goodForPicks', found.goodFor);
    need('ticketMode', found.tickets);
    need('ticketUrl', fairLinkProblem(f.ticketUrl));
    need('knowBefore', found.entryInfo);
    need('itinerary', f.itinerary.some((row) => row.title.trim() && !row.time) && 'ใส่เวลาให้ครบทุกช่วงที่เขียนไว้');
    need('itinerary', f.itinerary.map((row) => lineProblem(row.title)).find(Boolean));
  }
  return e;
}

export function questStepErrors(step: number, f: Form, today: string): FormErrors {
  const { e, need } = collect();
  if (step !== 0) return e;
  for (const [key, problem] of Object.entries(questProblems(questAnswersOf(f), f.audience, today))) need(key as keyof Form, problem);
  return e;
}
