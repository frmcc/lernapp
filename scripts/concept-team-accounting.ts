// dev · Konzept-Lernen team preview: measure.txt accounting (transcriber calls, unread floor, gap room, rows without a live item, Kern bar)
/**
 * [P9e, third-run Should 4] The rows the fix round reads in measure.txt beside the re-run comparison
 * (`scripts/concept-team-measure.ts › measureLines`), pure over preview.json (since P9e `p9bExtras`: each transcriber task's
 * and gap build's pages, each gap build's room) and the item preview's items.json: per transcriber call its pages, input
 * tokens and unread floor (`transcriberCalls`, Must 5); per gap build the facts written and kept per planned page against its
 * room (`gapAccounting`, Must 6); every unmuted T1/T2 memory row without a live item (`rowsWithoutItem`, Must 1); [P9g, fifth
 * run] the warnings about a Kern without an askable core (`kernGapWarnings`; the output tokens against the budget moved to
 * `scripts/concept-team-budget.ts` along the size cap, P9h6 R17); [P9h, decision 4] the Kern hand-overs, c2's line per final
 * Kern with a core and the Kern bar per final Kern (`kernHandoverWarnings`, `kernCoreLines`, `kernBar`: its row, its core's
 * source, a live item on it; run 6: 0 of 3); [P9h2, call 1] the item run's stand-in lines (`readItems`); [P9h3, R2] a set
 * recall asking no names and [P9h4, SYS-2] a core item asking only count headings — [P9h6, run-12 S1] or only acronyms'
 * names — are on paper. A run saved before P9e has no task pages: its transcriber and gap rows stay
 * empty. [P9f, run-4 Should 4] The measure reads items.json by `--items` after the item preview, and a studied set, core or
 * procedure row counts as studying its unit (`rowStudiedUnits`).
 */
import fs from "node:fs";
import path from "node:path";
import { TRANSCRIPT_UNREAD, unreadFloor } from "../src/lib/concepts/concept-transcribe";
import { KERN_CORE_GAP } from "../src/lib/concepts/concept-kern-repair";
import { KERN_CORE, KERN_HANDOVER, coreLayer } from "../src/lib/concepts/concept-kern-handover";
import { asksMemberNames, type RecallItem } from "../src/lib/concepts/concept-item-drafts";
import { paperKind } from "../src/lib/concepts/concept-fact-headings";
import type { PreviewFact, PreviewRun, PreviewTask } from "./concept-team-report";

/** Statuses a finished run keeps: verified, anchored (teachable or waiting), his figure tap. */
export const KEPT = new Set(["verified", "anchored", "figure_pending"]);

/** [P9e, Must 6] A gap build's room as its input carries it: `room.call` and, per planned page,
 *  `room.perPage` (`src/lib/concepts/concept-settle.ts › gapRoomOf`; a build planned before P9e: none). */
export interface GapRoom { call: number | null; perPage: Record<number, number> | null }
/** The item preview's rows (items.json) the accounting reads: each draft's ref and status; [P9h review P9H-COR-3] its
 *  form and family (`scripts/concept-item-preview.ts` writes both: a core item's form `core`, a set recall's family
 *  `set_recall` with no form), which the Kern bar reads; [P9h2, call 1] its id and the Kern cores it serves (`cores`, written
 *  since P9h2), and the item run's `KERN_CORE` lines (`kernCores`, `<task key>: <line>`). An older items.json has neither. [P9h4]
 *  A core item's `elements`. */
export interface MeasureItems { items: { ref: string; status: string; form?: string | null; family?: string; id?: string; cores?: string[]; text?: string; members?: RecallItem["members"]; elements?: { text: string; core?: boolean }[] }[]; kernCores?: string[] }
/** [P9e, Must 5] One transcriber call: its pages, input tokens (null without a reply), the unread
 *  floor, and its verdict — `read`, `unread` (an Abo count under the floor), `–` (no Abo count). */
export interface TranscriberCallRow { key: string; pages: number; input: number | null; floor: number; verdict: "read" | "unread" | "–" }
/** [P9e, Must 6] One planned page of a gap build: the facts written there, those kept, its room. */
export interface GapPageRow { key: string; page: number; written: number; kept: number; room: number | null }
/** The accounting of one run (`accountingOf`). */
export interface Accounting {
  /** Per transcriber call (a run saved before P9e: none). */
  transcriberCalls: TranscriberCallRow[];
  /** Per gap build its planned pages, and the facts it wrote off them (`offPlan`, page → facts); null without one. */
  gap: { pages: GapPageRow[]; offPlan: { key: string; byPage: Record<number, number> }[] } | null;
  /** The unmuted T1/T2 memory rows without a live item (null without items.json). */
  rowsWithoutItem: string[] | null;
  /** [P9g, Must 4] The settle stage's and c2's warnings about a Kern without an askable core (`kernGapWarnings`). */
  kernGaps: string[];
  /** [P9h, decision 4] The settle stage's Kern hand-overs (`kernHandoverWarnings`) and c2's line per final Kern with a
   *  core (`kernCoreLines`). */
  kernHandovers: string[]; kernCores: string[];
  /** [P9h, decision 4] The Kern bar, one row per final Kern (`kernBar`). */
  kernBar: KernBarRow[];
  /** [P9h2, call 1] The item run's `KERN_CORE` lines (`MeasureItems.kernCores`): a dead core item's stand-in, or none. */
  kernStandIns: string[];
}
/** [P9h, decision 4] One final Kern on the Kern bar (`kernBar`). */
export interface KernBarRow {
  name: string;
  /** The Kern whose place it took at the settle stage (the `KERN_HANDOVER` warning naming both), else null. */
  from: string | null;
  /** The row its core is asked by: its core row, else a T1 set row of its unit (`set`: the set's name); null: neither. */
  row: { kind: "core" | "set"; unitId: string; set: string | null } | null;
  /** Where its core comes from: a set row's studied members by page and layer (`whereFrom`); a core row's as c2's
   *  `KERN_CORE` line naming the Kern gives it (page, layer, facet, text, sole or 1 of n); null without either. */
  source: string | null;
  /** c2 warned that it has no askable core (a `KERN_CORE_GAP` warning naming it). */
  gap: boolean;
  /** With items.json: a live item asks its row — a draft of the row's own form whose `ref` is the row's unit (`liveOn`);
   *  no row: false —; null without. */
  live: boolean | null;
  /** [P9h2, call 1] A core row served only by a card standing in for its dead core item: that card as the judges number the
   *  live items, „L<n>“ (its place among items.json's live items); absent otherwise. */
  standIn?: string;
  /** [P9h3, R2] Missed, its live set recall asking no names (`liveOn`) or [P9h4] its live core item only count headings:
   *  „L<n>“, on paper. */
  onPaper?: string;
  /** [P9h6, run-12 S1] Beside `onPaper`, set only when its live core item asks acronyms' names alone (`concept-fact-headings.ts ›
   *  paperKind` „name“: run 12's L38 „HIV: Human Immundeficiency Virus“). */
  namesOnly?: true;
}
/** An unmuted memory row as preview.json carries it; [P9f] `conceptId`: its unit (saved since P9f). */
export interface MeasureRow { unitKind: string; unitId: string; tier: string; conceptId?: string }
/** What the accounting reads of a saved run; [P9f] a set's `conceptId` (saved since P9f). */
export type AccountingRun = Pick<PreviewRun, "tasks" | "units"> & {
  facts: (PreviewFact & { setId?: string | null })[];
  taskPages?: Record<string, number[]>; gapRooms?: Record<string, GapRoom>;
  sets?: { id: string; name: string; conceptId?: string }[]; memoryRows?: MeasureRow[];
};

/** A JSON object column read leniently (anything else reads as {}). */
export const parseJson = (text: string | null | undefined): Record<string, unknown> => {
  try { const v: unknown = text ? JSON.parse(text) : {}; return v && typeof v === "object" ? (v as Record<string, unknown>) : {}; } catch { return {}; }
};
/** The real file pages of a list (1-based integers); anything else reads as none. */
export const pagesIn = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n) && n >= 1) : []);
/** The pages a task input names: numbers (a transcriber's `pages`) or page refs (a gap build's
 *  `gapPages`, `{ sourceId, page }`) — by page number. */
export const inputPages = (v: unknown): number[] => pagesIn(Array.isArray(v) ? v.map((x) => (x && typeof x === "object" ? (x as { page?: unknown }).page : x)) : v);

/** [P9e, Must 6] A gap build's room from its stored input (`GapRoom`). */
export function gapRoomFromInput(input: Record<string, unknown>): GapRoom {
  const room = (input.room && typeof input.room === "object" ? input.room : {}) as Record<string, unknown>;
  const perPage = typeof room.perPage === "number" ? Object.fromEntries(inputPages(input.gapPages ?? input.pages).map((p) => [p, room.perPage as number])) : null;
  return { call: typeof room.call === "number" ? room.call : null, perPage };
}

/** [P9e, Must 5] The transcriber calls of a run with what they asked (`taskPages`), in task order. */
export function transcriberCalls(run: Pick<AccountingRun, "tasks" | "taskPages">): TranscriberCallRow[] {
  return run.tasks.filter((t) => t.role === "transcriber" && run.taskPages?.[t.key]).map((t: PreviewTask): TranscriberCallRow => {
    const pages = run.taskPages?.[t.key]?.length ?? 0, floor = unreadFloor(pages), input = t.inputTokens ?? null;
    const counted = t.provider === "abo" && input !== null && input >= TRANSCRIPT_UNREAD.promptTokens / 2;
    return { key: t.key, pages, input, floor, verdict: !counted ? "–" : input < floor ? "unread" : "read" };
  });
}

/** [P9e, Must 6] Per gap build (`gap:<n>`) the facts it wrote and kept on each planned page, its
 *  room there, and what it wrote on pages it was not given. Null when the run had no gap build. */
export function gapAccounting(run: Pick<AccountingRun, "tasks" | "facts" | "taskPages" | "gapRooms">): Accounting["gap"] {
  const keys = run.tasks.filter((t) => t.role === "builder" && /^gap:/.test(t.key) && run.taskPages?.[t.key]).map((t) => t.key);
  if (!keys.length) return null;
  const pages: GapPageRow[] = [], offPlan: { key: string; byPage: Record<number, number> }[] = [];
  for (const key of keys) {
    const planned = new Set(run.taskPages?.[key] ?? []), mine = run.facts.filter((f) => f.buildKey === key), room = run.gapRooms?.[key];
    for (const page of [...planned].sort((a, b) => a - b)) {
      const here = mine.filter((f) => f.page === page);
      pages.push({ key, page, written: here.length, kept: here.filter((f) => KEPT.has(f.status)).length, room: room?.perPage?.[page] ?? null });
    }
    const byPage: Record<number, number> = {};
    for (const f of mine.filter((x) => !planned.has(x.page))) byPage[f.page] = (byPage[f.page] ?? 0) + 1;
    if (Object.keys(byPage).length) offPlan.push({ key, byPage });
  }
  return { pages, offPlan };
}

/** [P9e, Must 1] The unmuted T1/T2 memory rows without a live item (`ref` = the row's unit: a fact,
 *  a set, a Kern's core), named by their fact text, set name or unit name — [P9g, fifth-run Could 1] in
 *  full, white space as one space (run 5's 60-character cut read p41's sentence as a cut fact). [P9h2] A live
 *  item serves the cores it carries too (a card standing in for a dead core item: run 7's L41 for ART). */
export function rowsWithoutItem(run: Pick<AccountingRun, "facts" | "units" | "sets" | "memoryRows">, items: MeasureItems): string[] {
  const live = new Set(items.items.filter((i) => i.status === "live").flatMap((i) => [i.ref, ...(i.cores ?? [])]));
  const fact = new Map(run.facts.map((f) => [f.id, f.text])), unit = new Map(run.units.map((u) => [u.id, u.name])), set = new Map((run.sets ?? []).map((x) => [x.id, x.name]));
  return (run.memoryRows ?? []).filter((m) => m.tier !== "T3" && !live.has(m.unitId)).map((m) => {
    const name = m.unitKind === "set" ? set.get(m.unitId) : m.unitKind === "fact" ? fact.get(m.unitId) : unit.get(m.unitId);
    return `${m.unitKind} „${(name ?? m.unitId).replace(/\s+/g, " ").trim()}“ (${m.tier})`;
  });
}

/** [P9f] Each set's unit: the set's `conceptId` (saved since P9f), else its first member's unit. */
function setUnitsOf(run: Pick<AccountingRun, "facts" | "sets">): Map<string, string> {
  const setUnit = new Map((run.sets ?? []).flatMap((x) => (x.conceptId ? [[x.id, x.conceptId] as const] : [])));
  for (const f of run.facts) if (f.setId && !setUnit.has(f.setId)) setUnit.set(f.setId, f.unitId);
  return setUnit;
}

/**
 * [P9f, run-4 Should 4] The units a studied (T1/T2) set, core or procedure row studies — a list he
 * recalls by name or a Kern's core is study of its unit even when no fact of it is studied („4 Arten
 * von Allergien“ in run 4). A row's unit: its `conceptId` (saved since P9f), else a core row's
 * `unitId` (the unit itself) or a set row's set (its `conceptId`, else its members' unit); a
 * procedure row of a run saved before P9f names none. A fact row studies its fact's unit already.
 */
export function rowStudiedUnits(run: Pick<AccountingRun, "facts" | "sets" | "memoryRows">): Set<string> {
  const setUnit = setUnitsOf(run);
  const units = new Set<string>();
  for (const m of run.memoryRows ?? []) {
    if (m.tier === "T3" || m.unitKind === "fact") continue;
    const unit = m.conceptId ?? (m.unitKind === "core" ? m.unitId : m.unitKind === "set" ? setUnit.get(m.unitId) : undefined);
    if (unit) units.add(unit);
  }
  return units;
}

/** A warning without c2's lead „c2: “ (`src/lib/team/team-knowledge-settle.ts › withSettle`); [P9h review RT-4] the settle
 *  stage writes its Kern warnings without a lead of its own (only „settle: the upload has no units any more“ has one). */
const stageless = (w: string): string => w.replace(/^c2: /, "");
/** The warnings that open with `lead` once their stage's lead is dropped, as `<task key>: <warning>` in task order. */
const warningsLed = (run: Pick<AccountingRun, "tasks">, lead: string): string[] =>
  run.tasks.flatMap((t) => t.warnings.map(stageless).filter((w) => w.startsWith(lead)).map((w) => `${t.key}: ${w}`));

/**
 * [P9g, fifth-run Must 4; call 2] The warnings the settle stage and c2 wrote about a Kern without an askable core
 * (`src/lib/team/team-knowledge-kern.ts`: each opens with `KERN_CORE_GAP`, c2's after its „c2: “), as `<task key>:
 * <warning>` in task order. The fifth run announced all three Kerns as normal while two had no core row.
 */
export function kernGapWarnings(run: Pick<AccountingRun, "tasks">): string[] {
  return warningsLed(run, KERN_CORE_GAP);
}

/** [P9h, decision 4] The settle stage's warning per Kern that handed its place over (`KERN_HANDOVER`: „A“ → „B“, why —
 *  unread pages named — and the successor's core), as `<task key>: <warning>` in task order. */
export function kernHandoverWarnings(run: Pick<AccountingRun, "tasks">): string[] {
  return warningsLed(run, KERN_HANDOVER);
}

/** [P9h, decision 4] c2's line per final Kern with a core to ask (`KERN_CORE`: page, layer, facet, text and sole or n,
 *  or its set row; `src/lib/team/team-knowledge-kern.ts › kernWarningsAtC2`), its „c2: “ dropped, in task order — [P9h2]
 *  c2's only: an item task's stand-in line shares the lead. */
export function kernCoreLines(run: Pick<AccountingRun, "tasks">): string[] {
  return warningsLed({ tasks: run.tasks.map((t) => ({ ...t, warnings: t.warnings.filter((w) => w.startsWith("c2: ")) })) }, KERN_CORE);
}

/** The names a warning quotes („…“), in order: a Kern warning's first is its Kern, a hand-over's first two are the Kern
 *  that gave its place and the one that took it. */
const quotedNames = (w: string): string[] => [...w.matchAll(/„([^“]*)“/g)].map((m) => m[1]);
/** Facts by page and layer as c2's lines name a layer (`concept-kern-handover.ts › coreLayer`: the text layer, a
 *  transcript, the figure path): „p37 text layer“, „p45, p46 transcript/figure“. */
export function whereFrom(facts: readonly Pick<PreviewFact, "page" | "anchorKind">[]): string {
  const pages = [...new Set(facts.map((f) => f.page))].sort((a, b) => a - b).map((p) => `p${p}`);
  const layers = [...new Set(facts.map((f) => coreLayer(f.anchorKind)))].map((l) => (l === "text" ? "text layer" : l));
  return `${pages.join(", ")} ${layers.join("/")}`;
}

/** [P9h review P9H-COR-3] Is a live draft of a Kern's row's own form among the items: a core row's core item (`form`
 *  core — a Study Kern's study brief shares its `ref`, `src/lib/team/team-code-roles.ts › quickFollowUps`), a
 *  set row's set recall (`family` set_recall — the store leaves its form unset — or `form` set)? [P9h2, call 1] A core
 *  row's also counts a live card standing in for its dead core item (`standsIn`). [P9h3, R2] A set row's recall only when it
 *  asks the names (`asksMemberNames`; run 8's L51 asked „Typ I“ … „Typ IV“ by „Typbezeichnung“). */
const liveOn = (row: NonNullable<KernBarRow["row"]>, items: MeasureItems): boolean => items.items.some((i) => i.status === "live" && ((i.ref === row.unitId
  && (row.kind === "core" ? i.form === "core" : asksMemberNames({ ...i, family: i.form === "set" ? "set_recall" : i.family, text: i.text ?? "" })))
  || (row.kind === "core" && standsIn(i, row.unitId))));
/** [P9h2, call 1] A reverse or forward cue, no core recall, that carries the Kern's core (`concept-memory-events.ts › standInCoresOf`). */
const standsIn = (i: MeasureItems["items"][number], unitId: string): boolean => (i.family === "reverse_cue" || i.family === "forward_cue") && i.form !== "core" && !!i.cores?.includes(unitId);
/** [P9h2, call 1] The judges' „L<n>“ of the live card standing in for a core row with no live core item of its own. */
function standInLabel(row: NonNullable<KernBarRow["row"]>, items: MeasureItems): string | null {
  const live = items.items.filter((i) => i.status === "live");
  if (row.kind !== "core" || live.some((i) => i.ref === row.unitId && i.form === "core")) return null;
  const at = live.findIndex((i) => standsIn(i, row.unitId));
  return at < 0 ? null : `L${at + 1}`;
}

/**
 * [P9h, decision 4] The Kern bar, one row per final Kern (a unit still Kern after the settle stage's hand-overs, in preview
 * order): run 7's acceptance asks of each no `KERN_CORE_GAP` at c2, a core row or a T1 set row, and a LIVE item on that row
 * after the redo. Run 6 met it for 0 of 3 (two Kerns without a core row, Anämien's on a p52 cell). [P9h4, SYS-2] A live core
 * item asking only count headings (`paperKind` „count“: run 9's L33) is none, on paper; [P9h6, run-12 S1] so is one asking only
 * acronyms' names (`paperKind` „name“, `namesOnly`: run 12's L38). Its row: its core row (`unitId` its unit),
 * else an unmuted T1 set row of its unit (the row's `conceptId`, else its set's unit, `setUnitsOf`, as `rowStudiedUnits`
 * reads it). Its core source: a set row's studied members (`whereFrom`); a core row's the rest of c2's `KERN_CORE` line
 * naming it (a run saved before P9h has none).
 */
export function kernBar(run: Pick<AccountingRun, "tasks" | "units" | "facts" | "sets" | "memoryRows">, items: MeasureItems | null): KernBarRow[] {
  const led = (lead: string, c2Only = false) => run.tasks.flatMap((t) => t.warnings.filter((w) => !c2Only || w.startsWith("c2: ")).map(stageless).filter((w) => w.startsWith(lead)));
  const cores = led(KERN_CORE, true), gaps = led(KERN_CORE_GAP, true).map((w) => quotedNames(w)[0]), handovers = led(KERN_HANDOVER).map(quotedNames);
  const rows = run.memoryRows ?? [], setUnit = setUnitsOf(run), setName = new Map((run.sets ?? []).map((x) => [x.id, x.name]));
  const paperOf = new Map(items?.items.flatMap((i) => {
    const kind = i.form === "core" ? paperKind(i.elements ?? [], run.facts.filter((f) => f.unitId === i.ref)) : null;
    return kind ? [[i, kind] as const] : [];
  }));
  const asked = items && { ...items, items: items.items.filter((i) => !paperOf.has(i)) };
  return run.units.filter((u) => u.kern).map((u): KernBarRow => {
    const core = rows.find((m) => m.unitKind === "core" && m.unitId === u.id);
    const set = core ? undefined : rows.find((m) => m.unitKind === "set" && m.tier === "T1" && (m.conceptId ?? setUnit.get(m.unitId)) === u.id);
    const row: KernBarRow["row"] = core ? { kind: "core", unitId: core.unitId, set: null } : set ? { kind: "set", unitId: set.unitId, set: setName.get(set.unitId) ?? null } : null;
    const line = core ? cores.find((w) => quotedNames(w)[0] === u.name) : undefined;
    const members = set ? run.facts.filter((f) => f.setId === set.unitId && f.teachable) : [];
    const standIn = items && row ? standInLabel(row, items) : null, live = asked ? !!row && liveOn(row, asked) : null;
    const lives = items?.items.filter((i) => i.status === "live") ?? [];
    const paper = live === false && row ? lives.findIndex((i) => i.ref === row.unitId && (row.kind === "set" || paperOf.has(i))) : -1;
    const names = paper >= 0 && row?.kind === "core" && paperOf.get(lives[paper]) === "name";
    return {
      name: u.name, from: handovers.find((n) => n[1] === u.name)?.[0] ?? null, row,
      source: members.length ? whereFrom(members) : line ? line.slice(line.indexOf("“") + 1).replace(/^[\s:—–-]+/, "") || null : null,
      gap: gaps.includes(u.name), live, ...(standIn ? { standIn } : {}), ...(paper >= 0 ? { onPaper: `L${paper + 1}` } : {}), ...(names ? { namesOnly: true as const } : {}),
    };
  });
}

/** [P9h, decision 4] The Kern bar as plain text lines: how many final Kerns meet it, then one line per Kern — its verdict
 *  (`met`, `MISSED`, `–` while only the live item is unknown), the Kern it took over from, its row, the live item, a gap
 *  at c2 and its core source. */
export function kernBarLines(bar: readonly KernBarRow[]): string[] {
  if (!bar.length) return ["", "Kern bar: no final Kern"];
  const verdict = (k: KernBarRow) => (!k.row || k.gap || k.live === false ? "MISSED" : k.live ? "met" : "–");
  const unknown = bar.filter((k) => verdict(k) === "–").length;
  const out = ["", `Kern bar (no gap at c2, a core row or a T1 set row, a live item on it): ${bar.filter((k) => verdict(k) === "met").length} of ${bar.length} final Kern(s) met`
    + (unknown ? `, ${unknown} unknown without items.json` : "")];
  for (const k of bar) {
    const row = !k.row ? "NO core row or T1 set row" : k.row.kind === "core" ? "core row" : `T1 set row „${k.row.set ?? k.row.unitId}“`;
    const paper = k.row?.kind !== "core" ? "by names" : k.namesOnly ? "beyond acronyms' names" : "beyond count headings";
    const live = k.live === null ? "live item –" : k.live ? `live item${k.standIn ? ` (stand-in: ${k.standIn})` : ""}` : `NO live item${k.onPaper ? ` ${paper} (on paper: ${k.onPaper})` : ""}`;
    out.push(`  ${verdict(k).padEnd(6)} „${k.name}“${k.from ? ` (took the place of „${k.from}“)` : ""} · ${row} · ${live}${k.gap ? " · GAP at c2" : ""} · core: ${k.source ?? "–"}`);
  }
  return out;
}

/** The accounting of one run (pure); `items`: the item preview's drafts, when there are any. */
export function accountingOf(run: AccountingRun, items: MeasureItems | null): Accounting {
  return {
    transcriberCalls: transcriberCalls(run), gap: gapAccounting(run), rowsWithoutItem: items ? rowsWithoutItem(run, items) : null, kernGaps: kernGapWarnings(run),
    kernHandovers: kernHandoverWarnings(run), kernCores: kernCoreLines(run), kernBar: kernBar(run, items), kernStandIns: items?.kernCores ?? [],
  };
}

/** The item preview's drafts: `items.json` itself, or inside the folder named; null when none is there. */
export function readItems(where: string): MeasureItems | null {
  const file = where.endsWith(".json") ? where : path.join(where, "items.json");
  if (!fs.existsSync(file)) return null;
  const data = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<MeasureItems> & { tasks?: { key: string; warnings?: string[] }[] };
  if (!Array.isArray(data.items)) return null;
  // [P9h2, call 1] the item run's KERN_CORE lines (a dead core item's stand-in), as `<task key>: <line>` in task order
  const kernCores = (data.tasks ?? []).flatMap((t) => (t.warnings ?? []).filter((w) => w.startsWith(KERN_CORE)).map((w) => `${t.key}: ${w}`));
  return kernCores.length ? { items: data.items, kernCores } : { items: data.items };
}

const pad = (v: string | number, n: number) => String(v).padStart(n);
const thousands = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n));

/** The accounting as plain text lines, appended to measure.txt (nothing for an empty block). */
export function accountingLines(a: Accounting): string[] {
  const out: string[] = [];
  if (a.transcriberCalls.length) {
    out.push("", `transcriber calls                    pages   input  over prompt / page   floor  verdict (prompt ${thousands(TRANSCRIPT_UNREAD.promptTokens)})`);
    for (const c of a.transcriberCalls) {
      const over = c.input === null || !c.pages ? "–" : String(Math.round((c.input - TRANSCRIPT_UNREAD.promptTokens) / c.pages));
      out.push(`${c.key.replace(/^transcribe:[^:]+/, "").padEnd(34)} ${pad(c.pages, 6)}  ${pad(c.input === null ? "–" : thousands(c.input), 6)}  ${pad(over, 18)}  ${pad(thousands(c.floor), 6)}  ${c.input === null ? "no reply" : c.verdict}`);
    }
  }
  if (a.gap) {
    out.push("", "gap room per page (facts written · kept · room)");
    for (const key of [...new Set(a.gap.pages.map((g) => g.key))]) {
      const cells = a.gap.pages.filter((g) => g.key === key).map((g) => `p${g.page} ${g.written}·${g.kept}·${g.room ?? "–"}`);
      const off = a.gap.offPlan.find((o) => o.key === key);
      out.push(`${key.padEnd(8)} ${cells.join("  ")}${off ? ` · off plan ${Object.values(off.byPage).reduce((n, v) => n + v, 0)} (${Object.entries(off.byPage).map(([p, n]) => `p${p} ${n}`).join(", ")})` : ""}`);
    }
  }
  if (a.rowsWithoutItem) {
    out.push("", `studied rows without a live item (${a.rowsWithoutItem.length}):${a.rowsWithoutItem.length ? "" : " none"}`, ...a.rowsWithoutItem.map((r) => `  ${r}`));
  }
  if (a.kernGaps.length) out.push("", `Kerns without an askable core (${a.kernGaps.length} warning(s); one c2 names has no core row):`, ...a.kernGaps.map((w) => `  ${w}`));
  if (a.kernHandovers.length) out.push("", `Kern hand-overs at the settle (${a.kernHandovers.length}):`, ...a.kernHandovers.map((w) => `  ${w}`));
  if (a.kernCores.length) out.push("", `Kern cores at c2 (${a.kernCores.length}; one line per final Kern with a core to ask):`, ...a.kernCores.map((w) => `  ${w}`));
  if (a.kernStandIns.length) out.push("", `Kern core stand-ins at the items (${a.kernStandIns.length}):`, ...a.kernStandIns.map((w) => `  ${w}`));
  out.push(...kernBarLines(a.kernBar));
  return out;
}
