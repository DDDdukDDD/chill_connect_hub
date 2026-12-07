/**
 * Shares a page's link: the phone's share sheet where there is one, else the link is copied.
 * Closing the share sheet does nothing more (the member chose not to share); only a share sheet that fails falls
 * back to copying. A copy that fails says so, with the link to copy by hand. One place for the detail pages
 * (FLOW_REVIEW 1.6, 6.4, 7.2).
 */
export type ShareOutcome = 'shared' | 'cancelled' | 'copied' | 'failed';

export async function shareLink(data: { title: string; text?: string; url: string }): Promise<ShareOutcome> {
  if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(data))) {
    const outcome = await navigator.share(data).then(
      () => 'shared' as const,
      (err: unknown) => (err instanceof DOMException && err.name === 'AbortError' ? ('cancelled' as const) : ('failed' as const))
    );
    if (outcome !== 'failed') return outcome;
  }
  if (!navigator.clipboard) return 'failed';
  return navigator.clipboard.writeText(data.url).then(
    () => 'copied' as const,
    () => 'failed' as const
  );
}

/** What to say when the link could not be shared or copied: the link itself, to copy by hand */
export function shareFailedMessage(url: string): string {
  return `คัดลอกลิงก์ไม่ได้ คัดลอกเองได้ที่นี่: ${url}`;
}
