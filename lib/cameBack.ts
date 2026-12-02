/**
 * When the browser's back or forward was last used, for lists that come back where they were left. The listener has to
 * be there before Next's own: on "back" the router can draw the whole page before a later listener hears of it
 * (BE-521), and a list drawn then would not know it was come back to. So instrumentation-client.ts loads this file first.
 */
let at = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    at = Date.now();
  });
}

/** Time of the last back or forward in this tab (ms), 0 when there was none since the page loaded */
export const cameBackAt = () => at;
