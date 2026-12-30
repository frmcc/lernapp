// The /admin row's grant logic: what a grant switch writes, its section, the header summary.
import { USER_GRANTS, normalizePlan } from "./plans";

/**
 * Pure data and functions, safe for client components (tests/guards/client-safe.json):
 * `src/app/api/admin/models/route.ts` writes `grantFlagWrite`'s object, and
 * `src/app/admin/_components/AdminModelsPanel.tsx` patches the same object into the
 * row before the post lands. Suite: test:access.
 *
 * Owner decision 2026-10-15: ONE switch. „Konzept-Lernen“ on = the team engine, off =
 * nothing to study (v1, the old one quiz per lecture, left on 2026-11-29). The ladder engine is
 * no longer offered: it stays only the
 * resolver's value for an account whose stored `conceptEngine` is not "team".
 */

export type GrantFlagName = (typeof USER_GRANTS)[number]["flag"];
export type GrantKey = (typeof USER_GRANTS)[number]["key"];

/** The AppConfig columns one grant switch writes. */
export type GrantWrite = Partial<Record<GrantFlagName, boolean>> & { conceptEngine?: "team" };

/** What set_user_flag writes, in ONE upsert: the flag alone, except that switching
 *  Konzept-Lernen ON also puts the account on the team engine. Off writes only the
 *  flag: the stored engine stays, and the resolver ignores it while the grant is off. */
export function grantFlagWrite(flag: GrantFlagName, value: boolean): GrantWrite {
  const data: GrantWrite = {};
  data[flag] = value;
  if (flag === "conceptsOverride" && value) data.conceptEngine = "team";
  return data;
}

export type GrantSectionId = "learn" | "extras" | "ai";

/** The expanded row's sections, top to bottom, and the grant pills each holds, in order.
 *  Billing sits in „KI & Kosten“ and the study profile in „Lernen“ (neither is a grant).
 *  Every USER_GRANTS key is in exactly one section (pinned in test:access). The section
 *  „Altes Quiz (v1)“ left with v1 on 2026-11-29. */
export const GRANT_SECTIONS: { id: GrantSectionId; de: string; keys: GrantKey[] }[] = [
  // Scribble and Chemie work in the team's Runden too (sheet-mode deep items, notation in grading).
  { id: "learn", de: "Lernen", keys: ["concepts", "scribble", "chem"] },
  { id: "extras", de: "Extras", keys: ["uniPortal", "dailyReading", "notebookLm"] },
  { id: "ai", de: "KI & Kosten", keys: ["selfModels", "subscriptionOnly"] },
];

/** The section a grant's pill sits in; null for a key no section lists. */
export function grantSection(key: GrantKey): GrantSectionId | null {
  return GRANT_SECTIONS.find((s) => s.keys.includes(key))?.id ?? null;
}

/** The fields of an admin row the collapsed header reads. */
export type HeaderRow = Record<GrantFlagName, boolean> & { plan: string; conceptEngine: string };

export type HeaderSummary = {
  /** „Team“ (accent) · „Leiter (alt)“ (a legacy account) · „Quiz pro Vorlesung“ (neutral). */
  mode: { label: string; tone: "accent" | "legacy" | "neutral" };
  /** The plan is „Kostenfrei“. */
  free: boolean;
  /** German labels of the other active grants (all but Konzept-Lernen), USER_GRANTS order. */
  others: string[];
};

/** The collapsed row's meta line: the mode chip, the free chip, then „+N“ or „keine Extras“. */
export function headerSummary(row: HeaderRow): HeaderSummary {
  const mode: HeaderSummary["mode"] = !row.conceptsOverride
    ? { label: "Quiz pro Vorlesung", tone: "neutral" }
    : row.conceptEngine === "team"
      ? { label: "Team", tone: "accent" }
      : { label: "Leiter (alt)", tone: "legacy" };
  return {
    mode,
    free: normalizePlan(row.plan) === "personal",
    others: USER_GRANTS.filter((g) => g.key !== "concepts" && row[g.flag]).map((g) => g.de),
  };
}
