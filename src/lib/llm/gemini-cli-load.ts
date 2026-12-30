// The Gemini-Abo calls in flight per login in this process, and the least-busy pick between modules (P9i2, O3).
/**
 * [P9i2, O3] Between modules a call used to start on the login whose turn is next
 * (`src/lib/llm/gemini-cli-logins.ts › geminiCliLoginsForCall`, the peek path): the co-examiners
 * that v1's grading (removed 2026-11-29) sent together then all queued on that one
 * login's session while the other account sat idle (the P9i2 investigation, A1). Now such a call
 * starts on the unbenched login with the fewest calls in flight, ties to whose turn is next.
 *
 * Counted by the dispatcher, not read off `src/lib/llm/gemini-cli-runtime.ts › agyGateBusy`: a call
 * reaches its login's gate only after its mkdtemp and `createCliHome`, so a Promise.all fan-out would
 * pick before any sibling showed there. `geminiCliLoginsForCall` holds a call's first login in the
 * same synchronous step that orders it, on every path of a pool of two or more (a module's turn, a
 * pinned team lane, the peek), and `src/lib/llm/gemini-cli-agent.ts › geminiCliGenerate` holds each
 * failover attempt's login and releases every hold when that attempt ends. Per process, like the
 * session gate: two instances do not see each other's calls. A pool of one holds nothing.
 *
 * No import of the login pool (it imports this file).
 */

/** login id → calls in flight on it in this process. A login at 0 has no entry. */
const inFlight = new Map<string, number>();

/** Count one call on `id` until the returned release runs. The release is idempotent: a
 *  second call of it does nothing, so a finally may run it whatever happened before. */
export function holdGeminiCliLogin(id: string): () => void {
  inFlight.set(id, (inFlight.get(id) ?? 0) + 1);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    const left = (inFlight.get(id) ?? 1) - 1;
    if (left > 0) inFlight.set(id, left);
    else inFlight.delete(id);
  };
}

/** The calls in flight on `id` in this process now. */
export function geminiCliLoginLoad(id: string): number {
  return inFlight.get(id) ?? 0;
}

/** The least-busy login of `byTurn` (listed in turn order) that `skip` does not rule out: the
 *  first with the strictly smallest load, so a tie goes to whoever's turn comes first. Null when
 *  `skip` rules out every login. */
export function leastBusyLogin<T extends { id: string }>(byTurn: readonly T[], skip: (id: string) => boolean): T | null {
  let best: T | null = null;
  let bestLoad = Infinity;
  for (const login of byTurn) {
    if (skip(login.id)) continue;
    const load = geminiCliLoginLoad(login.id);
    if (load < bestLoad) {
      best = login;
      bestLoad = load;
    }
  }
  return best;
}
