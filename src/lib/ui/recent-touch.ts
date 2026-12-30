// ui · When he last touched the page (a tap, a scroll, typing). It is for client traffic to the server that only makes
// sense while he is actually there:
//   • src/components/shell/KeepWarm.tsx keeps the server warm then;
//   • the Uni tab's live loop (src/hooks/useUniPortalData.ts) stops polling a page nobody touches, and `onTouchAfterIdle`
//     tells it at once when he is back.
// Cloud Run `srs-saas` (the old address) scales to zero when nobody uses it, so a forgotten visible tab must not keep it
// up. On the rented server, which never sleeps (docs/flat-rate-server.md), this only saves requests.
//
// No keydown listener (those belong to the Escape cascade, tests/guards/key-listeners.json): a key press, such as a Hörsaal
// flip by arrow key or clicker, shows as a passive `keyup`.

/** The page counts as in use this long after the last touch. */
export const TOUCH_WINDOW_MS = 10 * 60_000;
/** KeepWarm's ping spacing, under Cloud Run's ~15-min idle shutdown. */
export const KEEP_WARM_PING_MS = 8 * 60_000;
/** The events that count as a touch (window, capture phase, passive). */
export const TOUCH_EVENTS = ["pointerdown", "keyup", "input", "scroll", "wheel"] as const;

let lastTouchAt = Date.now(); // written only by noteTouch below
const waking = new Set<() => void>(); // written only by onTouchAfterIdle below

/** A touch at `at`, from KeepWarm's listeners. A return to the visible page passes `wake: false`, because the live loops
 *  handle visibility themselves. The first touch after TOUCH_WINDOW_MS without one tells every onTouchAfterIdle subscriber. */
export function noteTouch(at: number = Date.now(), wake: boolean = true): void {
  const idle = at - lastTouchAt > TOUCH_WINDOW_MS;
  lastTouchAt = at;
  if (idle && wake) for (const fn of [...waking]) fn();
}

/** True while the page counts as in use. Read by KeepWarm's ping and useUniPortalData's two live timers. */
export function touchedWithin(ms: number = TOUCH_WINDOW_MS, now: number = Date.now()): boolean {
  return now - lastTouchAt <= ms;
}

/** Run `fn` on the first touch after an idle stretch (a loop that paused itself resumes at once). Returns the unsubscribe. */
export function onTouchAfterIdle(fn: () => void): () => void {
  waking.add(fn);
  return () => { waking.delete(fn); };
}
