// An error as one line of text, with or without what caused it. Node's fetch says only „fetch failed“; the reason — a
// socket the other side closed, a DNS miss, a timeout — sits in `cause`. Suite: teamstall (tests/test-team-reduce-stall.ts).

/** How many causes a line names at most (a chain may be long, or a cycle). */
const CAUSE_DEPTH = 3;
/** A stored or logged error text is cut here. */
const ERROR_TEXT_MAX = 500;

/** The message alone, cut at 500 characters: what the team executor stores for a failed call
 *  (`src/lib/concepts/concept-team-policy.ts › storedFailureClass` reads it back, so it never grows a cause). */
export const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err)).slice(0, ERROR_TEXT_MAX);

/** One cause: its message, with its `code` when the message does not name it („other side closed (UND_ERR_SOCKET)“). */
function causeLine(cause: unknown): string {
  if (!cause || typeof cause !== "object") return String(cause);
  const c = cause as { message?: unknown; code?: unknown };
  const message = typeof c.message === "string" && c.message ? c.message : String(cause);
  return typeof c.code === "string" && c.code && !message.includes(c.code) ? `${message} (${c.code})` : message;
}

/**
 * The message followed by its causes, outermost first: „fetch failed ← other side closed (UND_ERR_SOCKET)“. On
 * 2026-11-25/26 four uploads ended degraded behind „[team] reduce of … threw: fetch failed“, and the log could not say
 * that Turso's socket was dead after a reducer had held the event loop (`src/lib/db.ts › turnFirstFetch`). An error
 * without a cause reads exactly as `errText`; at most `CAUSE_DEPTH` causes, cut at 500 characters.
 */
export function causeText(err: unknown): string {
  const parts = [err instanceof Error ? err.message : String(err)];
  let cur: unknown = err;
  for (let depth = 0; depth < CAUSE_DEPTH; depth++) {
    cur = cur && typeof cur === "object" ? (cur as { cause?: unknown }).cause : undefined;
    if (cur === undefined || cur === null) break;
    parts.push(causeLine(cur));
  }
  return parts.join(" ← ").slice(0, ERROR_TEXT_MAX);
}
