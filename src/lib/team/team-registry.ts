// The team engine's role registry (TEAM_ROLE_MODULES): per LLM role its IO (compose + parse, quiz or
// grading domain) joined with its reducer (team domain), per code role its module. Suites: teamdrain, teamupload,
// teamgrading, teamnight, teamimport, conceptmock, conceptprocedure, conceptgraphdb.
import { CODE_ROLES, TEAM_ROLES, type CodeRole, type TaskRole, type TeamRole } from "@/lib/concepts/concept-team-contract";
import type { CodeTaskModule, TeamRoleModule, TeamRoleRegistry } from "@/lib/concepts/concept-team-types";
import { appealIO, auditIO, deepIO, microIO } from "@/lib/grading/team-grade-io";
import { attachIO } from "@/lib/quiz/team-attach-io";
import { briefDesignIO } from "@/lib/quiz/team-brief-design-io";
import { depthIO, relearnIO } from "@/lib/quiz/team-depth-io";
import { holdoutIO } from "@/lib/quiz/team-exam-io";
import { goalsIO } from "@/lib/quiz/team-goals-io";
import { hallMemoIO } from "@/lib/quiz/team-hall-memo-io";
import { leadIO } from "@/lib/quiz/team-lead-io";
import { followIO, tutorIO } from "@/lib/quiz/team-tutor-io";
import { reviserIO } from "@/lib/quiz/team-graph-io";
import { integratorIO } from "@/lib/quiz/team-integrator-io";
import { builderIO, linkerIO, readerIO, verifierIO } from "@/lib/quiz/team-knowledge-io";
import { closedIO, itemCheckIO, quickIO } from "@/lib/quiz/team-items-io";
import { procedureIO } from "@/lib/quiz/team-procedure-io";
import { transcriberIO } from "@/lib/quiz/team-transcribe-io";
import { attachReducer } from "@/lib/team/team-attach-reducer";
import { briefDesignReducer } from "@/lib/team/team-brief-design-reducer";
import { depthReducer, relearnReducer } from "@/lib/team/team-depth-reducers";
import { withDepthLoop } from "@/lib/team/team-depth-rejections";
import { holdoutReducer } from "@/lib/team/team-exam-reducers";
import { goalsReducer } from "@/lib/team/team-goals-reducer";
import { hallMemoReducer } from "@/lib/team/team-hall-memo-reducer";
import { leadReducer } from "@/lib/team/team-lead-reducer";
import { followReducer, tutorReducer } from "@/lib/team/team-tutor-reducers";
import { reviserReducer } from "@/lib/team/team-graph-reducers";
import { integratorReducer } from "@/lib/team/team-integrator-reducer";
import { appealReducer, auditReducer, deepReducer, microReducer } from "@/lib/team/team-grade-reducers";
import { builderReducer, readerReducer, verifierReducer } from "@/lib/team/team-knowledge-reducers";
import { linkerReducer } from "@/lib/team/team-linker-reducer";
import { closedReducer, itemCheckReducer, quickReducer } from "@/lib/team/team-item-reducers";
import { procedureReducer } from "@/lib/team/team-procedure-reducers";
import { barrierModule } from "@/lib/team/team-code-roles";
import { intakeModule } from "@/lib/team/team-intake";
import { assembleMockModule } from "@/lib/team/team-mock";
import { withSettle } from "@/lib/team/team-knowledge-settle";
import { transcriberReducer } from "@/lib/team/team-transcribe-reducer";
import { planNightModule } from "@/lib/team/team-night";
import { planWeekModule, withCrossLinker } from "@/lib/team/team-week";
import { resolveModule, withRecheck } from "@/lib/team/team-resolve";

/**
 * One entry per `TEAM_ROLES` and `CODE_ROLES` entry, and nothing else — the drainer looks a
 * task's role up here and nowhere else. A role whose phase has not landed yet is registered as
 * `notBuiltModule(role)`: the executor fails such a task at once with „noch nicht gebaut“,
 * before any cap bump or model call, and the run degrades (or fails, for a `fail_run` role).
 * Under engine `"ladder"` nothing ever enqueues a team task, so no account reaches one.
 *
 * Each phase swaps its roles' entries for the real modules (book §4.4): the knowledge IO +
 * reducers and the intake/barrier code roles landed in P6 (intake's import mode in P11,
 * `team-intake.ts`, its sheet mode in P14; P9b added the transcriber, decision (b), and the barrier's tier settle,
 * `team-knowledge-settle.ts › withSettle`), the quick and closed authors and the item check in P8; the graders, the
 * appeal, the depth and relearn authors, `plan_night` and `resolve` in P9 (the verifier's
 * `recheck` mode — a report's, the night's or an appeal patch's fact re-check — then reduces
 * through `team-resolve.ts › withRecheck`, never the upload's unit commit, and the item check runs
 * the depth loop on the depth and relearn drafts it rejects, `team-depth-rejections.ts ›
 * withDepthLoop`); the holdout author (`team-exam-io.ts › holdoutIO` with
 * `team-exam-reducers.ts › holdoutReducer`: its drafts key `ho:`, so the depth loop never re-authors
 * one, K-E2) and `assemble_mock` (`team-mock.ts`) in P12; the procedure author in P14
 * (`team-procedure-io.ts › procedureIO` with `team-procedure-reducers.ts › procedureReducer`: code
 * checks every number against the Musterlösung and builds the worked, faded and full items); the
 * reviser, the integration author and `plan_week` in P15 (`team-graph-io.ts › reviserIO` with
 * `team-graph-reducers.ts › reviserReducer`, which only records a part's reply — `resolve` mode
 * merge applies it; `team-integrator-io.ts › integratorIO` with `team-integrator-reducer.ts ›
 * integratorReducer`; `team-week.ts › planWeekModule`, and the week's cross-module linker calls through
 * `team-week.ts › withCrossLinker`). Every role is built since P15; the stand-in stays for the
 * executor's guard and the suites that pin it (teamdrain). [2026-10-15] The goal reader joined
 * (`team-goals-io.ts › goalsIO` with `team-goals-reducer.ts › goalsReducer`): the lecturer's own
 * objectives and check questions, verified on the slides, for the readers that wait for it. [2026-10-19] The Hörsaal memo
 * joined (`team-hall-memo-io.ts › hallMemoIO` with `team-hall-memo-reducer.ts › hallMemoReducer`): one slide, one call.
 * [2026-10-28] The attach reader joined (`team-attach-io.ts › attachIO` with `team-attach-reducer.ts › attachReducer`): one
 * attached Kontrollfragen or seminar file, two calls (two passes, unioned by code). [2026-11-28] The team lead joined
 * (`team-lead-io.ts › leadIO` with `team-lead-reducer.ts › leadReducer`): at most one call a night, notes only.
 * [2026-11-29] The brief director joined (`team-brief-design-io.ts › briefDesignIO` with `team-brief-design-reducer.ts ›
 * briefDesignReducer`): one call per lecture brief, the direction NotebookLM's short brief is made from. [2026-12-30] The
 * tutors joined (`team-tutor-io.ts › tutorIO`, `› followIO` with `team-tutor-reducers.ts › tutorReducer`, `› followReducer`):
 * one call per module he answered in, and one for the follow-up questions the lead picks.
 */

/** Thrown by every method of a not-yet-built role; the executor never lets it reach a call. */
export class TeamRoleNotBuiltError extends Error {
  constructor(role: TaskRole) {
    super(`Rolle „${role}“ ist noch nicht gebaut`);
    this.name = "TeamRoleNotBuiltError";
  }
}

/** The modules that stand in for roles whose phase has not landed. */
const NOT_BUILT = new WeakSet<object>();

/** Is this registry entry a stand-in (`notBuiltModule`)? */
export function isNotBuilt(mod: object): boolean {
  return NOT_BUILT.has(mod);
}

/** The stand-in for a role whose phase has not landed: every method throws TeamRoleNotBuiltError. */
export function notBuiltModule(role: TeamRole): TeamRoleModule<unknown, unknown>;
export function notBuiltModule(role: CodeRole): CodeTaskModule<unknown>;
export function notBuiltModule(role: TaskRole): TeamRoleModule<unknown, unknown> | CodeTaskModule<unknown> {
  const fail = (): never => { throw new TeamRoleNotBuiltError(role); };
  const mod = (CODE_ROLES as readonly string[]).includes(role)
    ? { role: role as CodeRole, run: async () => fail() }
    : {
      role: role as TeamRole,
      compose: async () => fail(),
      parse: () => fail(),
      reduce: async () => fail(),
    };
  NOT_BUILT.add(mod);
  return mod;
}

export const TEAM_ROLE_MODULES: TeamRoleRegistry = {
  // knowledge (P5 IO, P6 reducers; the transcriber P9b; the reviser P15; the goal reader 2026-10-15)
  goal_reader: { role: "goal_reader", ...goalsIO, ...goalsReducer },
  reader: { role: "reader", ...readerIO, ...readerReducer },
  transcriber: { role: "transcriber", ...transcriberIO, ...transcriberReducer },
  builder: { role: "builder", ...builderIO, ...builderReducer },
  verifier: { role: "verifier", ...verifierIO, ...withRecheck(verifierReducer) },
  linker: { role: "linker", ...linkerIO, ...withCrossLinker(linkerReducer) },
  reviser: { role: "reviser", ...reviserIO, ...reviserReducer },
  // authors and the item check (P8, P9, P12, P14, P15)
  author_quick: { role: "author_quick", ...quickIO, ...quickReducer },
  author_depth: { role: "author_depth", ...depthIO, ...depthReducer },
  author_closed: { role: "author_closed", ...closedIO, ...closedReducer },
  author_relearn: { role: "author_relearn", ...relearnIO, ...relearnReducer },
  author_holdout: { role: "author_holdout", ...holdoutIO, ...holdoutReducer },
  author_procedure: { role: "author_procedure", ...procedureIO, ...procedureReducer },
  author_integration: { role: "author_integration", ...integratorIO, ...integratorReducer },
  item_check: { role: "item_check", ...itemCheckIO, ...withDepthLoop(itemCheckReducer) },
  // graders and the appeal (P9)
  grader_micro: { role: "grader_micro", ...microIO, ...microReducer },
  grader_deep: { role: "grader_deep", ...deepIO, ...deepReducer },
  grader_audit: { role: "grader_audit", ...auditIO, ...auditReducer },
  appeal: { role: "appeal", ...appealIO, ...appealReducer },
  // the Hörsaal memo (2026-10-19): one call per slide
  hall_memo: { role: "hall_memo", ...hallMemoIO, ...hallMemoReducer },
  // the attach reader (2026-10-28): two calls (passes) per attached file
  attach_reader: { role: "attach_reader", ...attachIO, ...attachReducer },
  // the team lead (2026-11-28), since 2026-12-30 the head tutor: at most one call a night
  lead: { role: "lead", ...leadIO, ...leadReducer },
  // the brief director (2026-11-29): one call per lecture brief, its direction onto the brief's NotebookLM row
  brief_design: { role: "brief_design", ...briefDesignIO, ...briefDesignReducer },
  // the module tutors and the follow-up author (2026-12-30): the lead above is their head tutor
  tutor: { role: "tutor", ...tutorIO, ...tutorReducer },
  author_follow: { role: "author_follow", ...followIO, ...followReducer },
  // code roles (P6, P9, P12, P15)
  intake: intakeModule,
  barrier: withSettle(barrierModule),
  plan_night: planNightModule,
  plan_week: planWeekModule,
  assemble_mock: assembleMockModule,
  resolve: resolveModule,
};

/** A registry entry by role, split by kind: an LLM role's module or a code role's. */
export type RegistryEntry =
  | { kind: "llm"; role: TeamRole; mod: TeamRoleModule<unknown, unknown> }
  | { kind: "code"; role: CodeRole; mod: CodeTaskModule<unknown> };

/** Look a stored task's role up (the drainer reads roles from the database as strings). */
export function registryEntry(registry: TeamRoleRegistry, role: string): RegistryEntry | null {
  if ((TEAM_ROLES as readonly string[]).includes(role)) {
    const r = role as TeamRole;
    return { kind: "llm", role: r, mod: registry[r] };
  }
  if ((CODE_ROLES as readonly string[]).includes(role)) {
    const r = role as CodeRole;
    return { kind: "code", role: r, mod: registry[r] };
  }
  return null;
}
