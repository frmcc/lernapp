// The Konzept-Lernen team's per-role model picks in Settings: the stored key per role, the models offered, the rows
// as the editors group them. Client-safe (no imports but types). Read by team-models.ts › teamModelFor; rendered by
// src/app/admin/_components/AdminModelEditor.tsx (/admin › „Modelle“, the owner's one place) and, for an account that
// picks its own models without /admin, src/components/settings/StepCustomizeModal.tsx. Suites: teamdrain, conceptcontracts.
/**
 * [owner, 2026-11-06] „In Settings I can set which stage gets what model, either Flash or Argon“ — for the team (v2),
 * beside v1's per-step picks. A pick is stored in the account's `AppConfig.stepModels` under `teamRoleStepKey(role)`
 * (the settings route keeps any key ≤ 60 characters; no migration), wins over the „Themen-Scan“ pick and TEAM_ALL_FLASH
 * for every task of that role at either tier (re-checks and escalations too), and „Standard“ removes it. Argon runs at
 * its default „low“ (`src/lib/llm/gemini-cli-models.ts › GEMINI_CLI_ARGON_EFFORT`); a login whose Argon quota is out
 * runs those calls on Flash until the reset (`src/lib/llm/gemini-cli-standin.ts`).
 * [owner, 2026-11-19] The sheet also offers the Abo's catalogue picks (`src/lib/llm/gemini-cli-exact.ts`) per role,
 * and a thinking level beside each (`src/lib/llm/step-models.ts › stepEffortKey` of the role's key).
 */
import type { TeamRole } from "@/lib/concepts/concept-team-contract";
import type { AgyEffort } from "@/lib/llm/gemini-cli-exact";

/** The stepModels key of a role's own pick. */
export function teamRoleStepKey(role: TeamRole): string {
  return `team:${role}`;
}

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
 * never lands on an Abo model by a default). /admin › „Modelle“ › „Je Rolle“ stays the one place: it names this as the
 * role's „Standard“, and a model or a level picked there wins.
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

/** Every team role once, grouped as the pipeline runs: read, facts, questions, grading (titles from the flow nodes). */
export const TEAM_ROLE_GROUPS: readonly { de: string; en: string; roles: readonly TeamRolePick[] }[] = [
  {
    de: "Lesen", en: "Reading", roles: [
      { role: "goal_reader", de: "Lernziel-Leser", en: "Learning-goal reader" },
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
      { role: "author_integration", de: "Autor für Verknüpfungsfragen", en: "Link-question author" },
      { role: "item_check", de: "Blinde Frageprüfung", en: "Blind question check" },
      { role: "hall_memo", de: "Zum Merken (Hörsaal)", en: "Hall memo" },
      { role: "brief_design", de: "Brief-Regie (NotebookLM)", en: "Brief direction (NotebookLM)" },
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
