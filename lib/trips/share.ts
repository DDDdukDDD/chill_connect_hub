import type { TripView } from '@/lib/trips/story';

/** Shares the trip's link: the phone's share sheet, else copied. Its own file so the home row can use it without the trip page */
export async function shareTrip(trip: Pick<TripView, 'id' | 'title'>, showToast: (message: string) => void, legId?: string) {
  const url = `${window.location.origin}/trips/${trip.id}${legId ? `?leg=${encodeURIComponent(legId)}` : ''}`;
  if (navigator.share) {
    await navigator.share({ title: trip.title, url }).catch(() => undefined);
    return;
  }
  const copied = await navigator.clipboard?.writeText(url).then(() => true).catch(() => false);
  showToast(copied ? 'คัดลอกลิงก์แล้ว' : url);
}
