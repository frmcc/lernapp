// One reply-size cap before every team role's parse (P14 OPEN 11, P16): the executor reads a model's reply through
// `parseCapped`, the live reply and a stored one a recovered task reduces again alike (the stored one also says when
// the queue's store may have cut it). Suite: teamdrain.
import type { ParseResult, TaskRecord, TeamRoleModule } from "@/lib/concepts/concept-team-types";
import { errText } from "@/lib/platform/error-cause";

/**
 * The longest reply a role's parser reads, in characters (UTF-16 code units, as `String.length` counts them).
 * Well above the largest reply the runs stored (≈ 75k tokens) and above every role parser's own cap —
 * `src/lib/quiz/team-procedure-parse.ts › PROCEDURE_REPLY_MAX` (400,000), `src/lib/quiz/team-integrator-parse.ts ›
 * INTEGRATOR_REPLY_MAX` (200,000), `src/lib/quiz/team-graph-parse.ts › REVISER_REPLY_MAX` (100,000) — so those keep
 * cutting first, each with its own warning. Every other parser reads at most this much: a runaway reply (a model
 * repeating „=“ or opening blocks it never closes) costs one bounded parse instead of the drain's event loop.
 */
export const TEAM_REPLY_MAX_CHARS = 500_000;


/**
 * A role's parse of one reply, never a crash of the lane:
 *
 *   - a reply of at most `TEAM_REPLY_MAX_CHARS` goes to the parser as it is — the result is the parser's own;
 *   - a longer one is cut to its first `TEAM_REPLY_MAX_CHARS` characters and parsed; the result says `truncated`
 *     and its warnings start with „reply cut at 500000 of <n> characters“ — never a silent drop (a block cut in
 *     half is the parser's to refuse, as for a reply the model ended early);
 *   - a parser that throws is a total miss (`ok: false`, „parse threw: …“), so the executor's one format
 *     reminder follows as for any reply it cannot read; a cut reply keeps its cut warning there too;
 *   - `storedMax`: the reply is a stored one a recovered task reduces again (`src/lib/team/team-exec.ts ›
 *     reduceOnly`). The task row keeps the queue's own cut (`concept-team-queue.ts › saveTaskOutput`: its first
 *     `TASK_OUTPUT_MAX_CHARS`, 200,000, no marker), so a stored reply at least that long may have lost its tail
 *     there: the result says `truncated` and its warnings start with „stored reply cut at 200000 characters“ —
 *     the same rule for the cut nobody else sees (P16 review).
 */
export function parseCapped(mod: Pick<TeamRoleModule<unknown, unknown>, "parse">, raw: string, task: TaskRecord, storedMax?: number): ParseResult<unknown> {
  const cut = raw.length > TEAM_REPLY_MAX_CHARS;
  const stored = storedMax !== undefined && raw.length >= storedMax;
  const text = cut ? raw.slice(0, TEAM_REPLY_MAX_CHARS) : raw;
  const notes = [
    ...(stored ? [`stored reply cut at ${storedMax} characters`] : []),
    ...(cut ? [`reply cut at ${TEAM_REPLY_MAX_CHARS} of ${raw.length} characters`] : []),
  ];
  let result: ParseResult<unknown>;
  try {
    result = mod.parse(text, task);
  } catch (err) {
    return { ok: false, value: null, missingKeys: [], truncated: cut || stored, warnings: [...notes, `parse threw: ${errText(err)}`] };
  }
  return notes.length ? { ...result, truncated: true, warnings: [...notes, ...result.warnings] } : result;
}
