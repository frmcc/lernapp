// The Konzept-Lernen team's per-task model picks in Settings: the stored key per role, the models offered on either
// source, the rows as the sheet groups them. Client-safe (no imports but types). Read by team-models.ts › teamModelFor;
// rendered by src/components/settings/StepCustomizeModal.tsx and AiSettings.tsx. Suites: teamdrain, conceptcontracts.
/**
 * [owner, 2026-11-06] „In Settings I can set which stage gets what model, either Flash or Argon“. A pick is stored in the
 * account's `AppConfig.stepModels` under `teamRoleStepKey(role)` (the settings route keeps any key ≤ 60 characters; no
 * migration), wins over the pick for everything (`TEAM_ALL_KEY`) and TEAM_ALL_FLASH for every task of that role at either
 * tier (re-checks and escalations too), and „Wie alles“ removes it. Argon runs at its default „low“
 * (`src/lib/llm/gemini-cli-models.ts › GEMINI_CLI_ARGON_EFFORT`); a login whose Argon quota is out runs those calls on
 * Flash until the reset (`src/lib/llm/gemini-cli-standin.ts`).
 * [owner, 2026-11-19] The sheet also offers the subscription's catalogue picks (`src/lib/llm/gemini-cli-exact.ts`) per role,
 * and a thinking level beside each (`src/lib/llm/step-models.ts › stepEffortKey` of the role's key).
 */
import type { TeamRole } from "@/lib/concepts/concept-team-contract";
import type { AgyEffort } from "@/lib/llm/gemini-cli-exact";

/** The stepModels key of a role's own pick. */
export function teamRoleStepKey(role: TeamRole): string {
  return `team:${role}`;
}

/** The stepModels key of the pick for everything: every role without a pick of its own resolves through it
 *  (`src/lib/concepts/concept-team-contract.ts › FLASH_STEP_KEY`, which client code cannot import; teamdrain pins them equal). */
export const TEAM_ALL_KEY = "topic_scan";

/** What a role may be set to on the paid API: its floating aliases (`GEMINI_MODELS` ids), Flash first. `perTaskOnly`: set for
 *  everything, the team would run Flash in its place (`team-models.ts › TEAM_ALL_FLASH`), so only the sheet offers it. */
export const TEAM_API_MODELS: readonly { id: string; de: string; en: string; perTaskOnly?: boolean }[] = [
  { id: "gemini-flash-latest", de: "Flash", en: "Flash" },
  { id: "gemini-flash-lite-latest", de: "Flash-Lite (günstiger)", en: "Flash-Lite (cheaper)" },
  { id: "gemini-pro-latest", de: "Pro (teurer)", en: "Pro (more expensive)", perTaskOnly: true },
];

/** What a role may be set to besides „Standard“: the Abo's floating Flash and Argon (`SUBSCRIPTION_MODELS` ids), with
 *  the sheet's short labels. Argon's no longer says „niedrig“: its level is the select beside it (default „niedrig“). */
export const TEAM_ROLE_MODELS: readonly { id: string; de: string; en: string }[] = [
  { id: "gemini-cli-flash-latest", de: "Flash", en: "Flash" },
  { id: "gemini-cli-argon-latest", de: "Argon", en: "Argon" },
];

/**
 * [owner, 2026-11-29: „the creative structure for the brief should be made by neon medium thinking“] What a role runs
 * while the account has set NOTHING for it — a catalogue pick (`src/lib/llm/gemini-cli-exact.ts`) and its thinking level.
 * Only for an account whose team runs on the Gemini-Abo (`team-models.ts › teamModelFor`: another provider's account
 * never lands on an Abo model by a default). The sheet names it as the role's „Standard“, and a model or a level picked there
 * wins.
 */
export const TEAM_ROLE_DEFAULTS: Partial<Record<TeamRole, { model: string; effort: AgyEffort; de: string; en: string }>> = {
  brief_design: { model: "gemini-cli-exact-gemini-4-neon", effort: "medium", de: "Gemini 4 Neon", en: "Gemini 4 Neon" },
  // [owner, 2026-12-30: „These cli calls i will be using there are gemini neon“] the tutors, their head and the follow-up author
  tutor: { model: "gemini-cli-exact-gemini-4-neon", effort: "high", de: "Gemini 4 Neon", en: "Gemini 4 Neon" },
  lead: { model: "gemini-cli-exact-gemini-4-neon", effort: "high", de: "Gemini 4 Neon", en: "Gemini 4 Neon" },
  author_follow: { model: "gemini-cli-exact-gemini-4-neon", effort: "medium", de: "Gemini 4 Neon", en: "Gemini 4 Neon" },
};

export interface TeamRolePick {
  role: TeamRole;
  de: string;
  en: string;
}

/** The roles the sheet leaves out: this copy never runs them (no Prüffragen search, the Hörsaal, the link questions and the
 *  NotebookLM briefs are off), so a row would be a switch without a wire. */
export const TEAM_ROLES_UNLISTED: readonly TeamRole[] = ["goal_reader", "author_integration", "hall_memo", "brief_design"];

/** Every other team role once, grouped as the pipeline runs: read, facts, questions, grading (titles from the flow nodes). */
export const TEAM_ROLE_GROUPS: readonly { de: string; en: string; roles: readonly TeamRolePick[] }[] = [
  {
    de: "Lesen", en: "Reading", roles: [
      { role: "reader", de: "Vorlesungs-Leser", en: "Lecture reader" },
      { role: "transcriber", de: "Bild-Abschrift", en: "Picture transcriber" },
      { role: "attach_reader", de: "Kontrollfragen / Seminar zuordnen", en: "Attach Kontrollfragen / seminar" },
    ],
  },
  {
    de: "Fakten", en: "Facts", roles: [
      { role: "builder", de: "Faktenbauer (alle Familien)", en: "Fact builders (all families)" },
      { role: "verifier", de: "Quellenprüfer", en: "Source verifier" },
      { role: "linker", de: "Verknüpfer", en: "Linker" },
      { role: "reviser", de: "Karten-Überarbeiter", en: "Card reviser" },
    ],
  },
  {
    de: "Fragen", en: "Questions", roles: [
      { role: "author_quick", de: "Autor für Kurzfragen", en: "Quick-question author" },
      { role: "author_depth", de: "Autor für Tiefenfragen", en: "Deep-question author" },
      { role: "author_closed", de: "Autor für geschlossene Fragen", en: "Closed-question author" },
      { role: "author_relearn", de: "Nachlern-Autor", en: "Relearn author" },
      { role: "author_follow", de: "Rückfragen-Autor", en: "Follow-up author" },
      { role: "author_holdout", de: "Probeklausur-Autor", en: "Mock-exam author" },
      { role: "author_procedure", de: "Rechenaufgaben-Autor", en: "Calculation author" },
      { role: "item_check", de: "Blinde Frageprüfung", en: "Blind question check" },
    ],
  },
  {
    de: "Bewerten", en: "Grading", roles: [
      { role: "grader_micro", de: "Kurzbewerter", en: "Short-answer grader" },
      { role: "grader_deep", de: "Tiefenbewerter", en: "Deep-answer grader" },
      { role: "grader_audit", de: "Zweitbewertung", en: "Second grading" },
      { role: "appeal", de: "Einspruch", en: "Appeal" },
    ],
  },
  {
    de: "Tutoren", en: "Tutors", roles: [
      { role: "tutor", de: "Fachtutor (je Modul)", en: "Module tutor" },
      { role: "lead", de: "Haupttutor", en: "Head tutor" },
    ],
  },
];
