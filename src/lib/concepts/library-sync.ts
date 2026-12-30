/**
 * What the library's and the desk's P13 hooks decide (book §6.2, §6.5, §6.6, §6.7, §6.8), pure so
 * suite conceptlibrary tables it rather than reading the hooks' text: a module's key and which of
 * its sections and lecture segments are open, the mock sitting's soft timer, the budget editor's
 * draft and a proposal's raised week, the lecture detail a tracking tap leaves before the server
 * answers (and the taps still waiting for a re-read), where a day-view tap leads and which module a focus names (and where it lands), which taps change the
 * summary's counts, the figures he answered this session, and what a refused profile, mock, Übungsblatt or graph request says. The hooks:
 * `src/hooks/useConcept{Library,Profiles,Budget,Mock,Desk,SheetUpload,Graph}.ts`; and where the focus goes in a lecture
 * detail, on a module card, in its „Übungsblatt hinzufügen“ and in its „Zusammenhänge“
 * (`src/components/concepts/Concept{LectureDetail,ModuleCard,SheetUpload,Graph}.tsx`).
 * Pure and client-safe: no React, fetch, clock or random — every instant is passed in; type imports only.
 */
import type { ConceptTeamLibraryData } from "@/lib/concepts/concept-contract";
import type { LectureDetailView, LectureSegment, ModuleSection, TrackingRequest } from "@/lib/concepts/library-views";
import type { ConceptDayView, DayTapAction, DayTapKind } from "@/lib/concepts/study-views";

/** A module's key in the library and the planner (= `concept-plan-load.ts › moduleKeyOf`, pinned by text). */
export const moduleKeyOf = (x: { semester: number; subjectMain: string }) => `${x.semester}|${x.subjectMain}`;

/** [2026-12-01] The library's summary with the day view's exam rows on its module cards (`ConceptModuleSummary.exams`). The
 *  server's summary sends none: the deck the desk holds is their one source, read anew after every write that moves them.
 *  No day view yet (`rows` null: the deck still on its way) leaves the summary as it came. */
export function withDayExams(team: ConceptTeamLibraryData | null, rows: ConceptDayView["exams"] | null): ConceptTeamLibraryData | null {
  if (!team || !rows) return team;
  return { ...team, modules: team.modules.map((m) => ({ ...m, exams: rows.filter((e) => moduleKeyOf(e) === moduleKeyOf(m)) })) };
}

/** A module card's sections open by default: „Vorlesungen“ (book §6.7). */
export const DEFAULT_SECTIONS: readonly ModuleSection[] = ["lectures"];
/** Is a module card's section open? A module he never touched shows DEFAULT_SECTIONS. */
export const sectionOpen = (sections: Readonly<Record<string, readonly ModuleSection[]>>, moduleKey: string, section: ModuleSection): boolean =>
  (sections[moduleKey] ?? DEFAULT_SECTIONS).includes(section);
/** The segment a lecture detail shows: the one he (or a tap) chose, else „Überblick“. */
export const segmentOf = (segments: Readonly<Record<string, LectureSegment>>, lectureId: string): LectureSegment => segments[lectureId] ?? "overview";

/** Where the library is asked to look: a lecture's segment (a day tap — its module is the summary's to
 *  name) or a module's section (the exam strip, `useConceptDesk › openModule`). */
export type LibraryFocus = { lectureId: string; segment: LectureSegment } | { moduleKey: string; section: ModuleSection };

/** The module a focus lands in: its own key, or the module of its lecture in the summary — null while
 *  the summary is not in or does not list that lecture. */
export function focusedModuleKey(focus: LibraryFocus | null, team: Pick<ConceptTeamLibraryData, "lectures"> | null): string | null {
  if (!focus) return null;
  if ("moduleKey" in focus) return focus.moduleKey;
  const lecture = team?.lectures.find((l) => l.id === focus.lectureId);
  return lecture ? moduleKeyOf(lecture) : null;
}

// ---- The mock sitting's soft timer (book §6.5: „{mm}:{ss} übrig“, at zero „Zeit um — abgeben?“, never a forced submit)

/** The sitting's timer ticks this often while it is on screen. */
export const MOCK_TICK_MS = 1000;

/** What is left of a mock sitting at `nowMs` (the client's clock): its `endsAt` against the server's
 *  clock — `serverNow` as the view had it when it arrived at `loadedAtMs` — never below 0. A client
 *  clock set back adds no time. null without an end, or with one that cannot be read. */
export function mockRemainingMs(endsAt: string | null, serverNow: string, loadedAtMs: number, nowMs: number): number | null {
  if (!endsAt) return null;
  const end = Date.parse(endsAt), server = Date.parse(serverNow);
  if (!Number.isFinite(end) || !Number.isFinite(server)) return null;
  return Math.max(0, end - server - Math.max(0, nowMs - loadedAtMs));
}

// ---- The budget editor (book §6.6 item 11, „Tagesbudget“)

/** A proposal's week („Vorschlag: ab {date} {min} Min an Lerntagen“): every study day (minutes > 0)
 *  raised by `delta`, clamped to 0…`max`; a free day stays free. */
export function raisedWeekdays(weekdays: readonly number[], delta: number, max: number): number[] {
  return weekdays.map((m) => (m > 0 ? Math.min(max, Math.max(0, m + delta)) : m));
}

/** The editor's draft as the day view has it now (its own copy: an edit never reaches the day). */
export function budgetDraftOf(day: Pick<ConceptDayView, "weekdays" | "kernCap">): { weekdays: number[]; kernCap: number } {
  return { weekdays: [...day.weekdays], kernCap: day.kernCap };
}

// ---- Tracking taps (book §6.7: optimistic, rolled back on a refusal)

/**
 * The lecture detail as a tracking tap leaves it, shown before the server answers: `plan` / `unplan` set
 * the concept's Kern; `mute` / `unmute` set a fact's or a set's flag, and a concept's with every fact and
 * set of it listed (as the server mutes a concept's units, `concept-tracking.ts › muteUnits`); a decided
 * figure or picture fact (`figure_*`, `image_*`) leaves `figures`; `conflict_keep` takes the kept side's
 * group out of `conflicts`. A tap on nothing in this detail returns the detail itself (the same object).
 */
export function trackedDetail(detail: LectureDetailView, req: TrackingRequest): LectureDetailView {
  const { target, id, action } = req;
  if (action === "plan" || action === "unplan") {
    if (target !== "concept" || !detail.concepts.some((c) => c.id === id)) return detail;
    return { ...detail, concepts: detail.concepts.map((c) => (c.id === id ? { ...c, isKern: action === "plan" } : c)) };
  }
  if (action === "mute" || action === "unmute") {
    const muted = action === "mute";
    if (target === "fact") return detail.facts.some((f) => f.id === id) ? { ...detail, facts: detail.facts.map((f) => (f.id === id ? { ...f, muted } : f)) } : detail;
    if (target === "set") return detail.sets.some((s) => s.id === id) ? { ...detail, sets: detail.sets.map((s) => (s.id === id ? { ...s, muted } : s)) } : detail;
    if (!detail.concepts.some((c) => c.id === id)) return detail;
    return {
      ...detail,
      concepts: detail.concepts.map((c) => (c.id === id ? { ...c, muted } : c)),
      facts: detail.facts.map((f) => (f.conceptId === id ? { ...f, muted } : f)),
      sets: detail.sets.map((s) => (s.conceptId === id ? { ...s, muted } : s)),
    };
  }
  if (target !== "fact") return detail;
  if (action === "conflict_keep") {
    const conflicts = detail.conflicts ?? [];
    const left = conflicts.filter((g) => !g.sides.some((s) => s.factId === id));
    return left.length === conflicts.length ? detail : { ...detail, conflicts: left };
  }
  return detail.figures.some((f) => f.factId === id) ? { ...detail, figures: detail.figures.filter((f) => f.factId !== id) } : detail;
}

/** A tracking tap shown before the server re-read its lectures (`useConceptLibrary.ts › useConceptLibrary`):
 *  `lectures` = the details it changes, `after` = the lecture GET count when the server took it (null
 *  while it is on its way). */
export interface PendingTap { key: number; req: TrackingRequest; lectures: readonly string[]; after: number | null }

/** The details as he sees them: the server's, with every tap still on its way (or not yet re-read)
 *  applied in order — a refused tap leaves the list, so its rollback never undoes another tap. */
export function shownDetails(server: Readonly<Record<string, LectureDetailView>>, pending: readonly PendingTap[]): Readonly<Record<string, LectureDetailView>> {
  if (!pending.length) return server;
  const out: Record<string, LectureDetailView> = {};
  for (const [id, d] of Object.entries(server)) out[id] = pending.reduce((x, p) => (p.lectures.includes(id) ? trackedDetail(x, p.req) : x), d);
  return out;
}
/** A read of `lectureId` sent after the server took a tap (GET number `seq`) shows it: the tap no longer
 *  applies there, and leaves once no lecture waits for it. Nothing to settle: the same list. */
export function settledFor(pending: readonly PendingTap[], lectureId: string, seq: number): readonly PendingTap[] {
  if (!pending.some((p) => p.after !== null && p.after < seq && p.lectures.includes(lectureId))) return pending;
  return pending.flatMap((p) => {
    if (p.after === null || p.after >= seq || !p.lectures.includes(lectureId)) return [p];
    const lectures = p.lectures.filter((id) => id !== lectureId);
    return lectures.length ? [{ ...p, lectures }] : [];
  });
}

const COUNTING: ReadonlySet<TrackingRequest["action"]> = new Set<TrackingRequest["action"]>([
  "plan", "unplan", "figure_ok", "figure_wrong", "image_ok", "image_wrong", "conflict_keep",
]);
/** Does the tap change a lecture's counts in the summary (Kern, teachable facts, open figures)? A
 *  mute or unmute changes none. */
export const countsChange = (req: Pick<TrackingRequest, "action">): boolean => COUNTING.has(req.action);

// ---- After a tap in a lecture detail (P13 visual check VIS13-1: an answer stays on screen, the focus stays in the detail)

/** A figure or picture fact he answered this session: its line as a detail showed it, his answer in `confirmed`. */
export interface AnsweredFigure { lectureId: string; figure: LectureDetailView["figures"][number] }

/** The figure line a figure or picture tap answers (`figure_ok` / `image_ok` true, `figure_wrong` / `image_wrong` false),
 *  from the first shown detail that lists it unanswered; null for any other tap or a fact no shown detail lists. */
export function answeredFigure(details: Readonly<Record<string, LectureDetailView>>, req: TrackingRequest): AnsweredFigure | null {
  const ok = req.action === "figure_ok" || req.action === "image_ok";
  if (req.target !== "fact" || !(ok || req.action === "figure_wrong" || req.action === "image_wrong")) return null;
  for (const [lectureId, d] of Object.entries(details)) {
    const figure = d.figures.find((f) => f.factId === req.id && f.confirmed === null);
    if (figure) return { lectureId, figure: { ...figure, confirmed: ok } };
  }
  return null;
}

/** The details with this session's answers: a figure or picture he answered shows „Bestätigt“ / „Verworfen“ in
 *  „Abbildungen“ — also once the server's read no longer lists it, so the segment of its last open item stays —, in the
 *  server's order (page, then fact id). A lecture without an answer keeps its detail itself; none at all: the same record. */
export function withAnswered(details: Readonly<Record<string, LectureDetailView>>, answered: readonly AnsweredFigure[]): Readonly<Record<string, LectureDetailView>> {
  let out: Record<string, LectureDetailView> | null = null;
  for (const [id, d] of Object.entries(details)) {
    const mine = new Map(answered.filter((a) => a.lectureId === id).map((a) => [a.figure.factId, a.figure]));
    if (!mine.size) continue;
    const figures = [...d.figures.filter((f) => !mine.has(f.factId)), ...mine.values()]
      .sort((a, b) => a.page - b.page || (a.factId < b.factId ? -1 : a.factId > b.factId ? 1 : 0));
    (out ??= { ...details })[id] = { ...d, figures };
  }
  return out ?? details;
}

/**
 * Where the focus goes when a lecture detail renders without the control that had it — a tap's own outcome, the read after
 * it, a refusal taking it back —, so he keeps his place (never the page body: his next Tab would start at its top). `lost`
 * is that control's `data-tap` key ("" an untagged one; null: the focus is not the detail's, so nowhere). The homes, best first, as `data-tap` keys of ConceptLectureDetail's
 * markup: after a figure's or picture's answer its outcome line (`done:`), and once a failed answer is taken back the very
 * answer he pressed (`fig:`; an answer and its outcome line share the key's rest — „Stimmt nicht“'s and „Verworfen“'s end
 * in `:no`); after „Einplanen“ / „Aus dem Kern nehmen“ a refusal's cap line, else the toggle that now says the outcome;
 * after „Trotzdem zeigen“ what it revealed (the card's, the fact group's or the figure's heading, `head:`); a mute toggle
 * itself; a card's T1 video (`video:`) what replaced it, else its card's heading; then the open segment's tab — where a
 * conflict's choice (`keep:`) leaves the focus, as its box goes with the tap (a failed choice brings the box back beside the
 * focus on that tab) —; last the lecture's title (`heading`, its row's toggle).
 */
export function detailFocusHomes(lost: string | null, segment: LectureSegment): string[] {
  if (lost === null) return [];
  const at = lost.indexOf(":"), kind = at < 0 ? lost : lost.slice(0, at), id = lost.slice(at + 1);
  const own = kind === "fig" || kind === "done" ? [`done:${id}`, `fig:${id}`]
    : kind === "kern" || kind === "cap" ? [`cap:${id}`, `kern:${id}`]
    : kind === "veil" ? [`head:${id}`] : kind === "video" || kind === "merkbild" ? [lost, `head:${id}`] : lost ? [lost] : [];
  return [...new Set([...own, `tab:${segment}`, "heading"])];
}

// ---- The module card's own controls and its „Übungsblatt hinzufügen“ (P14; P13 OPEN (13): the lecture detail's record-and-home
// pattern, `detailFocusHomes`, for „Alle nachbauen“ and the sheet section)

/** The module card's homes, best first, as `data-tap` keys of ConceptModuleCard's markup. */
const MODULE_CARD_HOMES = ["rebuild-all", "backfill-until", "module-heading"] as const;

/**
 * Where the focus goes when a module card renders without the control that had it (`lost`, its `data-tap` key; null: the
 * focus is not the card's, so nowhere). „Alle nachbauen“ (`rebuild-all`) goes once its rebuild started: the „Nachhol-Plan“
 * line that now says when it is done (`backfill-until`), else the module's heading (`module-heading`); where the button is
 * still there (a refused or failed start) the button itself. The plan line falls back to the heading. NotebookLM's
 * (`ConceptNotebookParts.tsx`): the key itself (what replaced the control), „Modul übertragen“'s its count line, a lecture
 * row's its sibling in that row's quiet line and the row's title (`lecture:<id>`); then the heading. Every other key — a
 * lecture row's own, the lecture detail's, the sheet section's — has homes of its own: none here.
 */
export function moduleCardFocusHomes(lost: string | null): string[] {
  if (lost && /^nlm-module(-cancel|-resume)?$/.test(lost)) return [lost, "nlm-module-line", "module-heading"];
  const [, kind, id] = /^nlm-(videos|lecture):(.+)$/.exec(lost ?? "") ?? [];
  if (id) return [`nlm-${kind}:${id}`, `nlm-${kind === "videos" ? "lecture" : "videos"}:${id}`, `lecture:${id}`, "module-heading"];
  if (lost?.startsWith("nlm-")) return [lost, "module-heading"];
  const at = lost === null ? -1 : (MODULE_CARD_HOMES as readonly string[]).indexOf(lost);
  return at < 0 ? [] : MODULE_CARD_HOMES.slice(at);
}

/** ConceptSheetUpload's `data-tap` keys: the section's row, the two files, the submit, „Stoppen“, the outcome lines, „Noch ein Blatt“. */
const SHEET_KEYS: ReadonlySet<string> = new Set([
  "sheet:toggle", "sheet:sheet", "sheet:solution", "sheet:submit", "sheet:stop", "sheet:result", "sheet:error", "sheet:again",
]);
/** After any lost control of the section: the run's outcome, the submit, „Noch ein Blatt“, last the section's row. */
const SHEET_TAIL = ["sheet:result", "sheet:error", "sheet:submit", "sheet:again", "sheet:toggle"];

/**
 * Where the focus goes when „Übungsblatt hinzufügen“ renders without the control that had it (`lost`, its `data-tap` key;
 * null or a key not the section's: nowhere), best first. The run's end takes the submit and „Stoppen“ away: its outcome line,
 * `sheet:result` once the sheet is saved, `sheet:error` once it was refused, failed or stopped (while the run goes on, the
 * control itself); „Noch ein Blatt“ brings the form back: its first file (`sheet:sheet`); a file, an outcome line or the row
 * keeps the focus where it still is; then the outcome, the submit, „Noch ein Blatt“ and last the section's own row
 * (`sheet:toggle`), there as long as the section is.
 */
export function sheetFocusHomes(lost: string | null): string[] {
  if (lost === null || !SHEET_KEYS.has(lost)) return [];
  const first = lost === "sheet:again" ? ["sheet:sheet"]
    : lost === "sheet:stop" ? ["sheet:result", "sheet:error", "sheet:stop"]
    : lost === "sheet:submit" ? [] : [lost];
  return [...new Set([...first, ...SHEET_TAIL])];
}

/** Where a day-view tap line leads (`tapRoute`). */
type DayTapRoute =
  | { focus: { lectureId: string; segment: LectureSegment } }
  | { track: TrackingRequest }
  | { graph: { action: "merge" | "separate"; proposalId: string } }
  | { module: { moduleKey: string; section: "graph" } }
  | { library: true };

/** A day-view tap line (book §6.6 item 5, D72 adapted in P15): a figure or picture line, a Kern line and a conflict line open
 *  their lecture in the library (segment „Abbildungen“, „Konzepte“, „Überblick“); the side he keeps of a conflict goes out as
 *  `conflict_keep` on that fact; a merge line's „Zusammenführen“ / „Getrennt lassen“ go out to POST /api/concepts/graph with
 *  its proposal (`graph`, the desk posts them itself: `useConceptGraph` keeps its one caller), and its „+{k} weitere in der
 *  Bibliothek“ opens a module's „Zusammenhänge“ (`module`, `id` = the module key `semester|subjectMain`: the one those
 *  proposals share, across modules the first of them in the library's card order — `study-views.ts ›
 *  ConceptDayView.mergesMoreKey`), or — `id` "", a day without the key (an older payload) — the library itself (`library`,
 *  P15 review SPEC-01; the desk lands it by `› mergeLandingKey`); any other pair is nothing (null). */
export function tapRoute(kind: DayTapKind, id: string, action: DayTapAction): DayTapRoute | null {
  if (kind === "merge" && action === "open") return id ? { module: { moduleKey: id, section: "graph" } } : { library: true };
  if (!id) return null;
  if (kind === "merge") return action === "merge" || action === "separate" ? { graph: { action, proposalId: id } } : null;
  if (action === "keep") return kind === "conflict" ? { track: { target: "fact", id, action: "conflict_keep" } } : null;
  if (action !== "open") return null;
  const segment = kind === "figure" || kind === "image" ? "figures" : kind === "kern" ? "concepts" : kind === "conflict" ? "overview" : null;
  return segment ? { focus: { lectureId: id, segment } } : null;
}

/** [P15 review r2 RQ-03] The module a merge line's „+{k} weitere in der Bibliothek“ lands on when its day names no module
 *  (`mergesMoreKey` "": a day without the key, an older payload; `tapRoute` → `library` — across modules the day names the
 *  first of them, P15 review r2 review COR-02): the first card the library shows (the summary's order) with an open
 *  proposal, else its first card; null: no card. */
export function mergeLandingKey(modules: readonly { semester: number; subjectMain: string; openProposals: number }[]): string | null {
  const m = modules.find((x) => x.openProposals > 0) ?? modules[0];
  return m ? moduleKeyOf(m) : null;
}

/** [P15 review r2 RQ-03] The control that takes the keyboard focus as a focused module card comes, while no control has it
 *  (the day view the tap came from is gone): a merge line's way into „Zusammenhänge“ its section's row (`graph:toggle`);
 *  any other focus none (P13 OPEN (13)). */
export const landingTap = (focus: LibraryFocus | null): string | undefined => (focus && "moduleKey" in focus && focus.section === "graph" ? "graph:toggle" : undefined);

// ---- The module card's „Zusammenhänge“ (P15; the record-and-home pattern of `detailFocusHomes`)

/** A control of ConceptGraph's proposals and rows: `graph:merge:<id>`, `graph:separate:<id>` (a proposal's, `id` = its edge
 *  id), `graph:remove:<id>` (a row's „Kein Zusammenhang“, the edge's id). */
const GRAPH_CONTROL = /^graph:(?:merge|separate|remove):(.+)$/;

/**
 * Where the focus goes when „Zusammenhänge“ renders without the control that had it (`lost`, its `data-tap` key; null or a
 * key not the graph's: nowhere) — a merge or „Getrennt lassen“ takes its proposal away, „Kein Zusammenhang“ its row, a
 * refusal's re-read may move both. `keys` = ConceptGraph's controls as it showed them before (`graph:merge:<id>`,
 * `graph:separate:<id>`, `graph:remove:<id>`; other keys are passed over). The homes, best first: the control itself (a
 * failed tap leaves it) and its proposal's other control (a proposal that now waits keeps only „Getrennt lassen“), then the
 * next proposal's or row's controls in that order, then the previous ones (the nearest first), then the error line
 * (`graph:error`), last the section's own row (`graph:toggle`, the module card's). After the error line or the row: the
 * proposals and rows in their order, then those two.
 */
export function graphFocusHomes(lost: string | null, keys: readonly string[]): string[] {
  if (lost === null) return [];
  const own = GRAPH_CONTROL.exec(lost);
  if (!own && lost !== "graph:error" && lost !== "graph:toggle") return [];
  const items = new Map<string, string[]>();
  for (const key of keys) {
    const m = GRAPH_CONTROL.exec(key);
    if (m) items.set(m[1], [...(items.get(m[1]) ?? []), key]);
  }
  const order = [...items.keys()], at = own ? order.indexOf(own[1]) : -1;
  const near = at < 0 ? order : [...order.slice(at + 1), ...order.slice(0, at).reverse()];
  return [...new Set([lost, ...(own ? items.get(own[1]) ?? [] : []), ...near.flatMap((id) => items.get(id) ?? []), "graph:error", "graph:toggle"])];
}

// ---- What a refused request says

type Text = { de: string; en: string };
const NOT_SAVED: Text = { de: "Nicht gespeichert — nochmal versuchen", en: "Not saved — try again" };
const NOT_SENT: Text = { de: "Nicht gesendet — nochmal versuchen", en: "Not sent — try again" };
const pick = (t: Text, de: boolean): string => (de ? t.de : t.en);

const PROFILE_REFUSAL: ReadonlyMap<string, Text> = new Map([
  ["exists", { de: "Für diesen Teil gibt es schon ein Profil.", en: "This part already has a profile." }],
  ["exam_linked", { de: "Diese Klausur hat schon ein anderer Teil.", en: "Another part already has this exam." }],
  ["code_taken", { de: "Dieses Kürzel hat schon ein anderes Modul.", en: "Another module already has this code." }],
  ["code_shared", { de: "Ein anderes Modul nutzt dasselbe Kürzel — hier nicht änderbar.", en: "Another module uses the same code — it can't be changed here." }],
  ["moduleCode", { de: "Ungültiges Kürzel — trag das aus TraiNex ein.", en: "Invalid code — enter the one from TraiNex." }],
  ["profile", { de: "Profil nicht gefunden — speichere es zuerst.", en: "Profile not found — save it first." }],
  ["altklausur", { de: "Hake erst „Altklausur vorhanden“ an.", en: "Tick “Past paper available” first." }],
]);
const EXAM_FOREIGN: Text = { de: "Diese Klausur gehört nicht zu diesem Modul.", en: "This exam isn't one of this module's." };
const EXAM_UNLINKED: Text = { de: "Wähle zuerst die Klausur im Profil.", en: "Pick the exam in the profile first." };
const PROFILE_INVALID: Text = { de: "Profil konnte nicht gespeichert werden — prüfe die Angaben.", en: "The profile couldn't be saved — check your entries." };

/** A refused POST /api/concepts/profiles (`concept-profile-store.ts`'s refusals): its own sentence for
 *  exists, exam_linked, code_taken, code_shared, moduleCode, exam (400: not an Exam row of this module;
 *  409: the profile links none), profile and altklausur; any other 400 (the validation's text, a bad
 *  date or percentage) asks him to check his entries; anything else — no reply, a 5xx — „Nicht
 *  gespeichert — nochmal versuchen“. Never the server's own text. */
export function profileRefusalText(status: number, error: string | null, de: boolean): string {
  if (status === 0 || status >= 500) return pick(NOT_SAVED, de);
  if (error === "exam") return pick(status === 409 ? EXAM_UNLINKED : EXAM_FOREIGN, de);
  const known = error === null ? undefined : PROFILE_REFUSAL.get(error);
  return pick(known ?? (status === 400 ? PROFILE_INVALID : NOT_SAVED), de);
}

const MOCK_REFUSAL: ReadonlyMap<string, Text> = new Map([
  ["mock", { de: "Diese Probeklausur gibt es nicht mehr.", en: "This mock exam no longer exists." }],
  ["state", { de: "Das geht für diese Probeklausur nicht mehr.", en: "That's no longer possible for this mock exam." }],
  ["empty", { de: "Noch keine Aufgaben — versuch es später.", en: "No questions yet — try again later." }],
  ["day", { de: "Dieser Tag geht nicht — wähle einen anderen Lerntag vor der Klausur.", en: "That day doesn't work — pick another study day before the exam." }],
  ["predicted", { de: "Prognose: eine ganze Zahl von 0 bis 100.", en: "Forecast: a whole number from 0 to 100." }],
]);

/** A refused POST /api/concepts/mock (`concept-mock-store.ts`'s refusals: 404 mock, 409 state | empty |
 *  day, 400 day | predicted): its own sentence; anything else — no reply, a 5xx — „Nicht gesendet —
 *  nochmal versuchen“. Never the server's own text. */
export function mockRefusalText(status: number, error: string | null, de: boolean): string {
  const known = status >= 400 && status < 500 && error !== null ? MOCK_REFUSAL.get(error) : undefined;
  return pick(known ?? NOT_SENT, de);
}

const SHEET_NO_CREDITS: Text = { de: "Nicht genug Guthaben — lade dein Guthaben auf.", en: "Not enough credits — top up your balance." };
const SHEET_ENGINE: Text = { de: "Übungsblätter gibt es nur mit der Team-Engine.", en: "Exercise sheets need the team engine." };
const SHEET_FAILED: Text = { de: "Das hat nicht geklappt — bitte versuche es nochmal.", en: "That didn't work — please try again." };

const GRAPH_DECIDED: Text = { de: "Schon entschieden — neu geladen.", en: "Already decided — reloaded." };
const GRAPH_GONE: Text = { de: "Nicht mehr da — neu geladen.", en: "No longer there — reloaded." };

/** A refused POST /api/concepts/graph (a merge, „Getrennt lassen“, „Kein Zusammenhang“; the route's 400 / 404 / 409): 409
 *  „state“ — decided meanwhile, on another device or by a merge — „Schon entschieden — neu geladen.“, 404 — the proposal or the
 *  edge is gone — „Nicht mehr da — neu geladen.“, anything else (no reply, a 5xx, 400, 409 „engine“) „Nicht gespeichert —
 *  nochmal versuchen“. Never the server's own text; the callers read the graph, the library and the deck anew. */
export function graphRefusalText(status: number, error: string | null, de: boolean): string {
  if (status === 409 && error === "state") return pick(GRAPH_DECIDED, de);
  return pick(status === 404 ? GRAPH_GONE : NOT_SAVED, de);
}

/** A refused POST /api/concepts/sheet (spec J; the refusals of `src/lib/quiz/concept-team-sheet.ts › prepareSheet` are
 *  sentences in the request's language): 402 says what is missing (the server's text is no sentence for him), 409 „engine“
 *  that sheets need the team engine; 401, 403, any 5xx and a refusal without a sentence „Das hat nicht geklappt — bitte
 *  versuche es nochmal.“; no reply at all (status 0) „Nicht gesendet — nochmal versuchen“; any other refusal says its own
 *  sentence (no procedure yet, the same file twice, the sheet already there, a format, size or page refusal). */
export function sheetRefusalText(status: number, error: string | null, de: boolean): string {
  if (status === 0) return pick(NOT_SENT, de);
  if (status === 402) return pick(SHEET_NO_CREDITS, de);
  if (status === 409 && error === "engine") return pick(SHEET_ENGINE, de);
  if (status === 401 || status === 403 || status >= 500 || !error?.trim()) return pick(SHEET_FAILED, de);
  return error;
}
