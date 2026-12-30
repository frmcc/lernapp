/**
 * The push a team run sends when it is saved (split from `concept-team-runs.ts › settleRun` along the size cap, P16):
 * settleRun calls `pushRunSaved` once it has closed the run's still-open BackgroundJob — a job the stream already
 * closed (his stop, an error it showed) gets none, and neither does a run that ended failed or cancelled.
 *
 *   - upload: „✅ Konzepte gespeichert“ with the run's counts line (`concept-team-view.ts › buildCountsLine`);
 *   - import: the same, once it verified a fact (P11: an import its intake skipped wrote nothing);
 *   - sheet (P14 OPEN 8, SK-19): „✅ Übungsblatt gespeichert“ with the stream's done line
 *     (`concept-sheet-store.ts › sheetDoneMessage`) while its summary is there, not failed, and the run built or
 *     kept a calculation item — so a sheet whose stream ended `continued` learns of its end too; a sheet that built
 *     nothing sends none: nothing new to study (P14 OPEN 3: one whose stream ended `continued` keeps its sources).
 *
 * The body leads with the run's label (else its module); the tag `concept-team-<runId>` replaces an earlier push of
 * the same run on his device; the URL opens the app. Fire and forget: a failed send is logged, never thrown. No other
 * run kind pushes (Runden, nights, weeks, mocks and merges have their own surfaces).
 */
import type { ConceptRun } from "@prisma/client";
import { sendPushNotification } from "@/lib/platform/push";
import type { RunStatus } from "@/lib/concepts/concept-team-contract";
import { sheetDoneMessage, sheetSummaryOf } from "@/lib/concepts/concept-sheet-store";
import { runTokens } from "@/lib/concepts/concept-team-tokens";
import { buildCountsLine, runCounts } from "@/lib/concepts/concept-team-view";

/** The run row's fields the push reads: settleRun's row as it read it before closing (its summary included). */
export type PushRun = Pick<ConceptRun, "id" | "userId" | "kind" | "language" | "label" | "subjectMain" | "summary">;

const TITLES = {
  concepts: { de: "✅ Konzepte gespeichert", en: "✅ Concepts saved" },
  sheet: { de: "✅ Übungsblatt gespeichert", en: "✅ Exercise sheet saved" },
} as const;

/** Send the run's push (see the header); `final` is the status settleRun closed it with. */
export async function pushRunSaved(run: PushRun, final: RunStatus): Promise<void> {
  if (final !== "done" && final !== "degraded") return;
  const en = run.language === "english";
  if (run.kind === "upload" || run.kind === "import") {
    const counts = (await runCounts([run.id])).get(run.id);
    if (run.kind === "import" && !counts?.factsVerified) return;
    const line = counts ? buildCountsLine(counts, run.language, (await runTokens([{ id: run.id, kind: run.kind, summary: run.summary }])).get(run.id)) : "";
    send(run, en ? TITLES.concepts.en : TITLES.concepts.de, line);
    return;
  }
  if (run.kind !== "sheet") return;
  const sheet = sheetSummaryOf(run.summary);
  if (!sheet || sheet.failed || sheet.items + sheet.kept === 0) return;
  send(run, en ? TITLES.sheet.en : TITLES.sheet.de, sheetDoneMessage(sheet, run.language));
}

function send(run: PushRun, title: string, line: string): void {
  sendPushNotification({
    title,
    body: [run.label || run.subjectMain || "", line].filter(Boolean).join(": "),
    tag: `concept-team-${run.id}`, url: "/", userId: run.userId,
  }).catch((e) => console.error("[concept-team] push failed:", e));
}
