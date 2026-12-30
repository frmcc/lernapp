/**
 * The reads of an Übungsblatt (book §6.7 „Übungsblatt hinzufügen“, §4.6 „sheet“, D35; P14): the module a sheet is
 * added to, the calculation procedures of his lectures its tasks can map onto, how many a module has (the card offers
 * the upload only then), the earlier copies of the same sheet in that module, a sheet run's state as its stream
 * watches it, and the stream's code-built lines (spec K; like `concept-team-view.ts › buildCountsLine`, DE + EN).
 * Reads only, every query scoped by userId (a run by its id) — a stale copy is removed by the sheet run
 * (`src/lib/quiz/concept-team-sheet.ts › runTeamSheet`, through `concept-upload-store.ts › cancelUploadKnowledge`).
 *
 * A KNOWN PROCEDURE is an unmerged cardKind "Procedure" concept of the module (semester + subject), of either lane.
 * A sheet never creates a concept or a lecture (six „VL n“ readers count a module's uploads): a task none of his
 * lectures teaches is skipped as "no_procedure". A sheet's two ConceptSource rows (kinds "sheet" and "solution")
 * carry its run's id as their `uploadId` (= the BackgroundJob's id) and the card's semester and subject.
 */
// SECTIONS (grep "^// §"): §1 Module and procedures · §2 Copies and the run · §3 The stream's lines
import { prisma } from "@/lib/db";
import { moduleCodeFor } from "@/lib/concepts/concept-knowledge-store";
import { moduleKeyOf } from "@/lib/concepts/concept-plan-load";
import type { ParkReason } from "@/lib/concepts/concept-team-contract";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { SheetRunSummary, SheetSkipReason } from "@/lib/concepts/concept-team-types";

// §1 Module and procedures

/** The run states in which a sheet's run still builds. */
const OPEN_RUN = ["queued", "running", "parked"];

/** A Procedure-kind concept a sheet's task may map onto: the author's PROCEDURES list, in this order. */
export interface KnownProcedure { conceptId: string; name: string; lectureId: string; tier: string | null }

/** The module an Übungsblatt is added to: the card's semester and subject, and its code. */
export interface SheetModule { semester: number; subjectMain: string; moduleCode: string }

/**
 * His unmerged cardKind "Procedure" concepts of the module (semester + subject, both lanes), oldest lecture first,
 * then by name (then id, so the order and the author's P<n> keys are stable).
 */
export async function knownProcedures(userId: string, semester: number, subjectMain: string): Promise<KnownProcedure[]> {
  const rows = await prisma.concept.findMany({
    where: { userId, semester, subjectMain, cardKind: "Procedure", mergedIntoId: null },
    select: { id: true, name: true, lectureId: true, tier: true, lecture: { select: { createdAt: true } } },
  });
  return rows
    .sort((a, b) => a.lecture.createdAt.getTime() - b.lecture.createdAt.getTime() || a.name.localeCompare(b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((c) => ({ conceptId: c.id, name: c.name, lectureId: c.lectureId, tier: c.tier }));
}

/** His known procedures per module (`concept-plan-load.ts › moduleKeyOf`), in one groupBy: the library card's
 *  `ConceptModuleSummary.procedures`. A module without one is absent. */
export async function procedureCounts(userId: string): Promise<Map<string, number>> {
  const groups = await prisma.concept.groupBy({
    by: ["semester", "subjectMain"], where: { userId, cardKind: "Procedure", mergedIntoId: null }, _count: { _all: true },
  });
  return new Map(groups.map((g) => [moduleKeyOf(g), g._count._all]));
}

/**
 * The module a sheet is added to: null without a lecture of his in it (either lane); its code the one every
 * team writer uses (`concept-knowledge-store.ts › moduleCodeFor`: his profile's, else the subject's derived key).
 */
export async function sheetModule(userId: string, semester: number, subjectMain: string): Promise<SheetModule | null> {
  const lecture = await prisma.conceptLecture.findFirst({ where: { userId, semester, subjectMain }, select: { id: true } });
  if (!lecture) return null;
  return { semester, subjectMain, moduleCode: await moduleCodeFor(userId, semester, subjectMain) };
}

// §2 Copies and the run

/** The earlier copies of one sheet in a module: `exists` while one of them still builds or has built an item; the
 *  upload ids of the others (`stale`: a stopped, failed or empty run — the next run of this sheet removes them). */
export interface SheetCopies { exists: boolean; stale: string[] }

/**
 * His kind-"sheet" sources with these bytes (`sha256`) in the module, by upload: a copy is live while its run (id =
 * the upload id) is queued, running or parked, or once a ConceptItem carries that run's id (a stop kept what was
 * built, or the run finished) — then the same sheet is refused (409); every other copy is stale.
 */
export async function sheetCopies(userId: string, semester: number, subjectMain: string, sha256: string): Promise<SheetCopies> {
  const sources = await prisma.conceptSource.findMany({ where: { userId, kind: "sheet", sha256, semester, subjectMain }, select: { uploadId: true } });
  const uploadIds = [...new Set(sources.map((s) => s.uploadId))];
  if (!uploadIds.length) return { exists: false, stale: [] };
  const [open, built] = await Promise.all([
    prisma.conceptRun.findMany({ where: { userId, id: { in: uploadIds }, status: { in: OPEN_RUN } }, select: { id: true } }),
    prisma.conceptItem.groupBy({ by: ["runId"], where: { userId, runId: { in: uploadIds } } }),
  ]);
  const live = new Set<string>([...open.map((r) => r.id), ...built.flatMap((b) => (b.runId ? [b.runId] : []))]);
  return { exists: live.size > 0, stale: uploadIds.filter((id) => !live.has(id)) };
}

const SKIP_REASONS: ReadonlySet<string> = new Set<SheetSkipReason>(["no_procedure", "steps", "anchor", "number", "statement", "limit"]);
const whole = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const text = (v: unknown) => (typeof v === "string" ? v : null);

/** `ConceptRun.summary`'s key `sheet` (the procedure reducer's `SheetRunSummary`) as the sheet stream reads it: counts
 *  as whole numbers, skipped tasks with a known reason only; null while there is none (or it is no object). */
export function sheetSummaryOf(summary: string | null | undefined): SheetRunSummary | null {
  const raw = parseJson<{ sheet?: unknown } | null>(summary, {})?.sheet;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const skipped = (Array.isArray(o.skipped) ? o.skipped : []).flatMap((x): SheetRunSummary["skipped"] => {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    return typeof r.reason === "string" && SKIP_REASONS.has(r.reason) ? [{ task: text(r.task) ?? "", label: text(r.label) ?? "", reason: r.reason as SheetSkipReason }] : [];
  });
  return {
    tasks: whole(o.tasks), taken: whole(o.taken), items: whole(o.items), kept: whole(o.kept), units: whole(o.units),
    firstDue: text(o.firstDue), skipped, none: text(o.none), ...(o.failed === true ? { failed: true as const } : {}),
  };
}

/** A sheet run as its stream reads it each poll: its status and summary, whether an `author_procedure` task failed,
 *  and — while none of them runs — why the earliest parked one waits. */
export interface SheetRunState { status: string; summary: SheetRunSummary | null; authorFailed: boolean; parked: { reason: ParkReason; until: Date | null } | null }

/** The run's state (null: the run is gone). */
export async function sheetRunState(runId: string): Promise<SheetRunState | null> {
  const run = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { status: true, summary: true } });
  if (!run) return null;
  const authors = await prisma.conceptTask.findMany({ where: { runId, role: "author_procedure" }, select: { status: true, parkReason: true, notBefore: true } });
  const active = authors.some((a) => a.status === "running" || a.status === "reducing");
  const parked = active ? undefined : authors.filter((a) => a.status === "parked").sort((a, b) => +(a.notBefore ?? 0) - +(b.notBefore ?? 0))[0];
  return {
    status: run.status, summary: sheetSummaryOf(run.summary), authorFailed: authors.some((a) => a.status === "failed"),
    parked: parked ? { reason: (parked.parkReason ?? "quota") as ParkReason, until: parked.notBefore } : null,
  };
}

/** The items a sheet run built (a stop or a failure keeps its sources while there is one). */
export const sheetRunItems = (userId: string, runId: string) => prisma.conceptItem.count({ where: { userId, runId } });

// §3 The stream's lines

type Text = { readonly de: string; readonly en: string };
const t = (x: Text, language: string) => (language === "english" ? x.en : x.de);
const count = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
const items = (k: number, language: string) => (language === "english" ? count(k, "calculation item", "calculation items") : count(k, "Rechenaufgabe", "Rechenaufgaben"));
const tasks = (k: number, language: string) => (language === "english" ? count(k, "task", "tasks") : count(k, "Aufgabe", "Aufgaben"));
const keptClause = (kept: number, language: string) => `${items(kept, language)} ${language === "english" ? "already there" : "schon vorhanden"}`;

/** Step 1: „Übungsblatt: 2 Seiten · Musterlösung: 3 Seiten gelesen“. */
export function sheetReadLine(sheetPages: number, solutionPages: number, language: string): string {
  return language === "english"
    ? `Exercise sheet: ${count(sheetPages, "page", "pages")} · model solution: ${count(solutionPages, "page", "pages")} read`
    : `Übungsblatt: ${count(sheetPages, "Seite", "Seiten")} · Musterlösung: ${count(solutionPages, "Seite", "Seiten")} gelesen`;
}

/** Step 3: „5 Aufgaben gefunden · 3 mit Zahlen aus der Musterlösung belegt“. */
export function sheetFoundLine(s: SheetRunSummary, language: string): string {
  return language === "english"
    ? `${tasks(s.tasks, language)} found · ${s.taken} backed by numbers from the model solution`
    : `${tasks(s.tasks, language)} gefunden · ${s.taken} mit Zahlen aus der Musterlösung belegt`;
}

/** Step 4: „10 Rechenaufgaben gebaut — fällig ab Samstag, 17.10.“ (`due`: the units' earliest date as
 *  `src/lib/quiz/concept-upload.ts › firstDuePhrase` says it; null leaves it out). */
export function sheetBuiltLine(s: SheetRunSummary, language: string, due: string | null): string {
  const kept = s.kept ? ` · ${keptClause(s.kept, language)}` : "";
  return `${items(s.items, language)} ${language === "english" ? "built" : "gebaut"}${kept}${due ? ` — ${due}` : ""}`;
}

/** The done line's clause per skip reason, in this order (anchor, number and statement read „ohne belegte Zahlen“). */
const REASON_CLAUSES: readonly { reasons: readonly SheetSkipReason[]; de: string; en: string }[] = [
  { reasons: ["no_procedure"], de: "ohne passendes Verfahren aus deinen Vorlesungen", en: "without a matching procedure from your lectures" },
  { reasons: ["anchor", "number", "statement"], de: "ohne belegte Zahlen", en: "without verified numbers" },
  { reasons: ["steps"], de: "ohne Rechenweg mit Zahlen", en: "without calculation steps with numbers" },
  { reasons: ["limit"], de: `über dem Limit von ${CONCEPT_POLICY.procedure.sheetTasks}`, en: `over the limit of ${CONCEPT_POLICY.procedure.sheetTasks}` },
];
/** A sheet that built nothing (spec K). */
export const SHEET_EMPTY_TEXT = {
  none: { de: "Keine Teilaufgabe mit Zahlen in der Musterlösung gefunden.", en: "No sub-task with numbers found in the model solution." },
  nothingBuilt: { de: "Keine Rechenaufgabe gebaut", en: "No calculation item built" },
} as const;

/**
 * The done event's text (spec K): „Übungsblatt gespeichert: 3 von 5 Aufgaben · 10 Rechenaufgaben — 1 Aufgabe ohne
 * passendes Verfahren aus deinen Vorlesungen · 1 Aufgabe ohne belegte Zahlen“ (+ the items already there); a sheet
 * that built nothing: the NONE line, or „Keine Rechenaufgabe gebaut — …“ with its reasons.
 */
export function sheetDoneMessage(s: SheetRunSummary, language: string): string {
  const reasons = REASON_CLAUSES.flatMap((c) => {
    const k = s.skipped.filter((x) => c.reasons.includes(x.reason)).length;
    return k ? [`${tasks(k, language)} ${t(c, language)}`] : [];
  });
  if (s.items + s.kept === 0) {
    if (s.tasks === 0) return t(SHEET_EMPTY_TEXT.none, language);
    return `${t(SHEET_EMPTY_TEXT.nothingBuilt, language)}${reasons.length ? ` — ${reasons.join(" · ")}` : ""}.`;
  }
  const head = language === "english"
    ? `Exercise sheet saved: ${s.taken} of ${tasks(s.tasks, language)} · ${items(s.items, language)}`
    : `Übungsblatt gespeichert: ${s.taken} von ${tasks(s.tasks, language)} · ${items(s.items, language)}`;
  const clauses = [...reasons, ...(s.kept ? [keptClause(s.kept, language)] : [])];
  return clauses.length ? `${head} — ${clauses.join(" · ")}` : head;
}
