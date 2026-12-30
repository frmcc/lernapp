/**
 * The item bank of the Konzept-Lernen team engine (book §5.5, §5.3.1, §5.3.5, K-R8): drafts written
 * by the authors (row by row by `dedupeKey`), status changes by compare-and-set, exposure, stale and
 * unsuitable marks, the RETRY and why-wrong follow-ups, and what each memory unit has to serve —
 * availability for the planner, the bank and stats the selector reads. How an item is served (no
 * secret, shuffled options, the header rule) is `concept-item-views.ts`, split off along the size cap.
 *
 * Root rule 5: inserts row by row, P2002 = already there (D43), one CAS per row on `version`, never
 * a `$transaction`; every query scoped by userId. No date writes (the dials own both dates); no
 * kick (D41).
 */
// SECTIONS (grep "^// §"): §1 rows and drafts · §2 follow-up items · §3 what a unit can serve (availability, bank)
import type { Prisma } from "@prisma/client";
import { isUniqueViolation, prisma, readOrParts } from "@/lib/db";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import type { CardKind } from "@/lib/concepts/concept-facts";
import type { ItemFamily, ItemLane, ItemStatus } from "@/lib/concepts/concept-item-contract";
import type { BankItem, SelectUnit } from "@/lib/concepts/concept-item-select";
import type { ItemElement, ItemSecret, ItemTargets, MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { asksMemberOf, standInCoresOf, targetsOf } from "@/lib/concepts/concept-memory-events";
import { blankOf, subTaskOf } from "@/lib/concepts/concept-procedure-keys";

type Lang = "german" | "english";
const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

const CAS_TRIES = 3;

// §1 rows and drafts

export const ITEM_SELECT = {
  id: true, userId: true, semester: true, subjectMain: true, moduleCode: true, lectureId: true, conceptId: true, runId: true, family: true, lane: true,
  depth: true, form: true, operation: true, cardKind: true, examFormat: true, text: true, payload: true, secret: true, targets: true, cardRev: true,
  gradingMode: true, status: true, holdout: true, lectureOnly: true, parentAttemptId: true, legacyQuestionId: true, exposures: true, lastServedAt: true,
  expiresDay: true, rejectReason: true, dedupeKey: true, version: true, servedModel: true, authorRole: true,
} as const;
export type ItemRow = Prisma.ConceptItemGetPayload<{ select: typeof ITEM_SELECT }>;
/** The item's secret (server only), null when unreadable. */
export const secretOf = (row: Pick<ItemRow, "secret">): ItemSecret | null => json<ItemSecret | null>(row.secret, null);
/** A relearn item (the day's `author_relearn` call, or form "relearn"; [P11] a ladder relearn question's twin,
 *  `legacyQuestionId` + worked_contrast): „Wiederholung“, and a relearn contrast names its concept (header rule
 *  K-U7) and serves the concept's core. */
export const isRelearnItem = (item: { form: string | null; authorRole?: string | null; legacyQuestionId?: string | null }): boolean =>
  item.form === "relearn" || item.authorRole === "author_relearn" || (!!item.legacyQuestionId && item.form === "worked_contrast");
/** One draft as an author's reducer hands it in; ids and counters are the store's. */
export interface ItemDraft {
  dedupeKey: string; semester: number; subjectMain: string; moduleCode: string; lectureId: string | null; conceptId: string | null; runId?: string | null;
  family: ItemFamily; lane: ItemLane; depth?: number | null; form?: string | null; operation?: string | null; cardKind?: string | null; examFormat?: string | null;
  text: string; payload?: Record<string, unknown>; secret: ItemSecret; targets: ItemTargets; cardRev?: number | null; gradingMode?: "grounded" | "legacy";
  status?: ItemStatus; holdout?: boolean; lectureOnly?: boolean; parentAttemptId?: string | null; legacyQuestionId?: string | null;
  authorRole?: string | null; authorTaskId?: string | null; promptKey?: string | null; servedModel?: string | null; expiresDay?: number | null;
}

export interface DraftsResult { created: string[]; updated: string[]; kept: string[]; ids: Map<string, string> }
/** A draft may overwrite a row of the same dedupeKey only while that row was never served:
 *  still being checked, or rejected (its one re-author). */
const REWRITABLE: ItemStatus[] = ["verifying", "retired"];
function draftData(d: ItemDraft) {
  return {
    semester: d.semester, subjectMain: d.subjectMain, moduleCode: d.moduleCode, lectureId: d.lectureId, conceptId: d.conceptId, runId: d.runId ?? null,
    family: d.family, lane: d.lane, depth: d.depth ?? null, form: d.form ?? null, operation: d.operation ?? null, cardKind: d.cardKind ?? null,
    examFormat: d.examFormat ?? null, text: d.text, payload: JSON.stringify(d.payload ?? {}), secret: JSON.stringify(d.secret), targets: JSON.stringify(d.targets),
    cardRev: d.cardRev ?? null, gradingMode: d.gradingMode ?? "grounded", status: d.status ?? "verifying", holdout: d.holdout ?? false,
    lectureOnly: d.lectureOnly ?? false, parentAttemptId: d.parentAttemptId ?? null, legacyQuestionId: d.legacyQuestionId ?? null,
    authorRole: d.authorRole ?? null, authorTaskId: d.authorTaskId ?? null, promptKey: d.promptKey ?? null, servedModel: d.servedModel ?? null,
    expiresDay: d.expiresDay ?? null,
  };
}

/**
 * Writes drafts row by row by `(userId, dedupeKey)` (D43): a new key is created (`verifying` unless
 * the draft says otherwise); an existing row still `verifying` or `retired` (a re-author after one
 * rejection, or a reducer's re-run) is rewritten by CAS with its check fields cleared; any other
 * row — live, holdout, reported, suspended, stale — is kept as it is.
 */
export async function upsertDrafts(userId: string, drafts: readonly ItemDraft[]): Promise<DraftsResult> {
  const out: DraftsResult = { created: [], updated: [], kept: [], ids: new Map() };
  for (const d of drafts) {
    const data = draftData(d);
    try {
      const row = await prisma.conceptItem.create({ data: { userId, dedupeKey: d.dedupeKey, ...data }, select: { id: true } });
      out.created.push(row.id);
      out.ids.set(d.dedupeKey, row.id);
      continue;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
    let done = false;
    for (let t = 0; t < CAS_TRIES && !done; t++) {
      const row = await prisma.conceptItem.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey: d.dedupeKey } }, select: { id: true, status: true, version: true } });
      if (!row) break;
      out.ids.set(d.dedupeKey, row.id);
      if (!REWRITABLE.includes(row.status as ItemStatus)) { out.kept.push(row.id); done = true; break; }
      const cas = await prisma.conceptItem.updateMany({
        where: { id: row.id, userId, version: row.version },
        data: { ...data, checkTaskId: null, checkNote: null, rejectReason: null, version: { increment: 1 } },
      });
      if (cas.count) { out.updated.push(row.id); done = true; }
    }
  }
  return out;
}

/**
 * Moves an item to `status` by CAS on `version` (at most three reads): only from one of `from`
 * when given. `reason` fills `rejectReason` (a retired draft), `note` the check note. False when
 * the item is gone, foreign, or not in a `from` state.
 */
export async function setItemStatus(userId: string, itemId: string, status: ItemStatus,
  opts: { from?: readonly ItemStatus[]; reason?: string | null; note?: string | null; lectureOnly?: boolean; checkTaskId?: string | null; servedModel?: string | null } = {}): Promise<boolean> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const row = await prisma.conceptItem.findFirst({ where: { id: itemId, userId }, select: { status: true, version: true } });
    if (!row || (opts.from && !opts.from.includes(row.status as ItemStatus))) return false;
    const cas = await prisma.conceptItem.updateMany({
      where: { id: itemId, userId, version: row.version },
      data: {
        status, version: { increment: 1 },
        ...(opts.reason !== undefined ? { rejectReason: opts.reason } : {}), ...(opts.note !== undefined ? { checkNote: opts.note } : {}),
        ...(opts.lectureOnly !== undefined ? { lectureOnly: opts.lectureOnly } : {}), ...(opts.checkTaskId !== undefined ? { checkTaskId: opts.checkTaskId } : {}),
        ...(opts.servedModel !== undefined ? { servedModel: opts.servedModel } : {}),
      },
    });
    if (cas.count) return true;
  }
  return false;
}

/** One more exposure and the serve instant for each item (a Runde freezing it, an appended
 *  follow-up); the selector's rest and fewest-exposed rules read both. */
export async function bumpExposure(userId: string, itemIds: readonly string[], now: Date): Promise<number> {
  const ids = [...new Set(itemIds)];
  if (!ids.length) return 0;
  return (await prisma.conceptItem.updateMany({ where: { userId, id: { in: ids } }, data: { exposures: { increment: 1 }, lastServedAt: now } })).count;
}

/** The ids of his items in one of `statuses` that cite any of `factIds` (targets or secret). */
export async function itemsCiting(userId: string, factIds: readonly string[], statuses: readonly ItemStatus[]): Promise<string[]> {
  const ids = [...new Set(factIds)].filter(Boolean);
  if (!ids.length) return [];
  const rows = await readOrParts(ids.flatMap((id) => [{ targets: { contains: id } }, { secret: { contains: id } }]),
    (OR) => prisma.conceptItem.findMany({ where: { userId, status: { in: [...statuses] }, OR }, select: { id: true, targets: true, secret: true } }));
  return [...new Map(rows.map((r) => [r.id, r])).values()].filter((r) => {
    const t = targetsOf(r.targets);
    return ids.some((id) => t.facts.includes(id) || t.primary?.id === id || r.secret.includes(`"${id}"`));
  }).map((r) => r.id);
}

/** Items that cite a revised or corrected fact go `stale` (never served; the next need authors a
 *  replacement); holdout items keep their flag. Returns the rows changed. */
export async function markItemsStale(userId: string, factIds: readonly string[]): Promise<number> {
  const stale = await itemsCiting(userId, factIds, ["live", "verifying", "holdout"]);
  if (!stale.length) return 0;
  return (await prisma.conceptItem.updateMany({ where: { userId, id: { in: stale } }, data: { status: "stale", version: { increment: 1 } } })).count;
}

/** K-R8: a form rejected twice for a fact is unsuitable; the selector serves the other form (it
 *  reads "reverse", "forward" and "sc"; any other form is a record). Appended to
 *  `ConceptFact.unsuitableForms` by CAS; true when it is (now) listed. */
export async function markUnsuitable(userId: string, factId: string, form: string): Promise<boolean> {
  if (!form.trim()) return false;
  for (let t = 0; t < CAS_TRIES; t++) {
    const f = await prisma.conceptFact.findFirst({ where: { id: factId, userId }, select: { unsuitableForms: true, version: true } });
    if (!f) return false;
    const forms = json<string[]>(f.unsuitableForms, []);
    if (forms.includes(form)) return true;
    const cas = await prisma.conceptFact.updateMany({ where: { id: factId, userId, version: f.version }, data: { unsuitableForms: JSON.stringify([...forms, form]), version: { increment: 1 } } });
    if (cas.count) return true;
  }
  return false;
}

/** The key facts behind an item's key (the confident-error gate reads their `verifiedBy`). */
export function keyFactIds(secret: ItemSecret, item: Pick<ItemRow, "targets">): string[] {
  const t = targetsOf(item.targets);
  switch (secret.family) {
    case "reverse_cue": return [...new Set([secret.key.ownerId, ...t.facts])];
    case "set_recall": return secret.members.flatMap((m) => (m.factId ? [m.factId] : []));
    case "single_choice": case "statement": return [secret.factId];
    case "forward_cue": case "retry": case "why_wrong": return [...new Set(secret.elements.filter((e) => e.core).flatMap((e) => e.factIds))];
    default: return [];
  }
}

// §2 follow-up items

type Parent = { studyDay: number; item: ItemRow };
async function parentOf(userId: string, attemptId: string): Promise<Parent | null> {
  const a = await prisma.conceptAttempt.findFirst({ where: { id: attemptId, userId }, select: { studyDay: true, item: { select: ITEM_SELECT } } });
  return a ? { studyDay: a.studyDay, item: a.item } : null;
}

async function createFollowUp(userId: string, dedupeKey: string, data: Omit<ReturnType<typeof draftData>, "status"> & { status: ItemStatus }): Promise<string> {
  try {
    return (await prisma.conceptItem.create({ data: { userId, dedupeKey, ...data }, select: { id: true } })).id;
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    return (await prisma.conceptItem.findUniqueOrThrow({ where: { userId_dedupeKey: { userId, dedupeKey } }, select: { id: true } })).id;
  }
}

/**
 * The RETRY („Nachfassen“) of a graded deep answer (book §5.3.7 rule 10): live at once — its text
 * is `concept-verdicts.ts › retryFor`'s (checked, or the fallback), its elements the missed core
 * elements — scheduling what its parent scheduled (an in-session event), expiring with the study
 * day it was graded on. Served only once the parent result is seen (K-U2). One per parent attempt
 * (`retry:<attemptId>`); the id, or null when the parent is unknown. `author`: the deep grade's
 * reducer, or "code" for a „Weiß ich nicht“ graded without a call.
 */
export async function createRetryItem(userId: string, parentAttemptId: string, retry: { text: string; elements: readonly ItemElement[]; author?: "grader_deep" | "code" }, now: Date): Promise<string | null> {
  const p = await parentOf(userId, parentAttemptId);
  if (!p) return null;
  const it = p.item;
  return createFollowUp(userId, `retry:${parentAttemptId}`, {
    ...draftData({
      dedupeKey: "", semester: it.semester, subjectMain: it.subjectMain, moduleCode: it.moduleCode, lectureId: it.lectureId, conceptId: it.conceptId, runId: it.runId,
      family: "retry", lane: it.lane as ItemLane, depth: it.depth, cardKind: it.cardKind, text: retry.text, secret: { family: "retry", elements: [...retry.elements] },
      targets: targetsOf(it.targets), cardRev: it.cardRev, parentAttemptId, authorRole: retry.author ?? "grader_deep", expiresDay: studyDayNumber(now),
    }), status: "live",
  });
}

/** „Warum ist ‚…‘ falsch?“ after a correct single choice (book §5.3.1): about the most tempting
 *  distractor — the one his answers to this item chose most, else the first with a WHY_WRONG line —
 *  graded by the micro-grader against the true fact (core) and the distractor's why. It schedules
 *  nothing (no primary unit) and expires with the study day. One per attempt (`why:<attemptId>`). */
export async function createWhyWrongItem(userId: string, attemptId: string, language: Lang, now: Date): Promise<string | null> {
  const p = await parentOf(userId, attemptId);
  const secret = p ? secretOf(p.item) : null;
  if (!p || secret?.family !== "single_choice") return null;
  const distractors = secret.options.map((o, i) => ({ o, i })).filter((x) => !x.o.correct);
  if (!distractors.length) return null;
  const chosen = new Map<number, number>();
  for (const a of await prisma.conceptAttempt.findMany({ where: { userId, itemId: p.item.id, status: "graded" }, select: { codeResult: true } })) {
    const c = json<{ chosen?: number | null }>(a.codeResult, {}).chosen;
    if (typeof c === "number") chosen.set(c, (chosen.get(c) ?? 0) + 1);
  }
  const pick = [...distractors].sort((a, b) => (chosen.get(b.i) ?? 0) - (chosen.get(a.i) ?? 0) || Number(!!b.o.whyWrong) - Number(!!a.o.whyWrong) || a.i - b.i)[0];
  const fact = await prisma.conceptFact.findFirst({ where: { id: secret.factId, userId }, select: { text: true } });
  if (!fact) return null;
  const elements: ItemElement[] = [{ id: "E1", text: fact.text, factIds: [secret.factId], core: true, kind: "fact" }];
  if (pick.o.whyWrong) elements.push({ id: "E2", text: pick.o.whyWrong, factIds: [...pick.o.factIds], core: false, kind: "fact" });
  const it = p.item;
  const option = pick.o.text.trim();
  return createFollowUp(userId, `why:${attemptId}`, {
    ...draftData({
      dedupeKey: "", semester: it.semester, subjectMain: it.subjectMain, moduleCode: it.moduleCode, lectureId: it.lectureId, conceptId: it.conceptId, runId: it.runId,
      family: "why_wrong", lane: "breadth", cardKind: it.cardKind, text: language === "english" ? `Why is “${option}” wrong?` : `Warum ist „${option}“ falsch?`,
      secret: { family: "why_wrong", elements }, targets: { facts: [secret.factId], sets: [], cores: [], procedures: [], edges: [], primary: null },
      cardRev: it.cardRev, parentAttemptId: attemptId, authorRole: "code", expiresDay: studyDayNumber(now),
    }), status: "live",
  });
}

// §3 what a unit can serve (availability, bank)

export interface UnitRef { kind: MemoryUnitKind; id: string }
export const unitKey = (u: UnitRef): string => `${u.kind}:${u.id}`;
const QUICK_FACT_FAMILIES: ReadonlySet<string> = new Set(["reverse_cue", "forward_cue", "statement", "single_choice"]);
/** The memory units an item can be served for (its bank membership): its primary unit; a quick
 *  item every fact it targets; a list its sets; a core recall its cores; a deep item, a chain and
 *  a relearn statement their concept's core; a procedure item its procedures. RETRY, why-wrong and
 *  integration items serve no unit (they are appended, or planned by the week). A rowless member's
 *  item books on its set (`asksMemberOf`, P9c) but never serves it as a whole: it joins the set's
 *  bank as a member cue (`unitBanks`), and the planner's availability of the set ignores it. [P9h2] A fact's
 *  card standing in for a Kern's dead core item (`standInCoresOf`) serves that core too (run 7's L41). */
export function unitKeysOf(item: { family: string; form: string | null; conceptId: string | null; targets: string; authorRole?: string | null }): string[] {
  const t = targetsOf(item.targets);
  const keys = new Set<string>(t.primary && !asksMemberOf(item.family, t.primary.kind) ? [unitKey(t.primary)] : []);
  const add = (kind: MemoryUnitKind, ids: readonly string[]) => ids.forEach((id) => keys.add(unitKey({ kind, id })));
  if (item.family === "retry" || item.family === "why_wrong" || item.family === "integration") return [];
  if (item.family === "forward_cue" && item.form === "core") add("core", t.cores);
  else if (QUICK_FACT_FAMILIES.has(item.family)) add("fact", t.facts);
  add("core", standInCoresOf({ ...item, targets: t }));
  if (item.family === "set_recall") add("set", t.sets);
  if (item.family === "procedure") add("procedure", t.procedures);
  if ((item.family === "deep" || item.family === "chain" || isRelearnItem(item)) && item.conceptId) add("core", [item.conceptId, ...t.cores]);
  return [...keys];
}

export interface UnitItems { live: number; verifying: number }
/** Per unit ("<kind>:<id>"): how many live and still-checking items can serve it — the planner's
 *  `hasItem` (buildPlanInput) and the day view's „Frage wird geschrieben“. Holdout items never count. */
export async function itemAvailability(userId: string, unitRefs: readonly UnitRef[]): Promise<Map<string, UnitItems>> {
  const out = new Map<string, UnitItems>(unitRefs.map((u) => [unitKey(u), { live: 0, verifying: 0 }]));
  if (!out.size) return out;
  const rows = await prisma.conceptItem.findMany({
    where: { userId, holdout: false, status: { in: ["live", "verifying"] } }, select: { family: true, form: true, conceptId: true, targets: true, status: true, authorRole: true },
  });
  for (const r of rows) {
    for (const k of unitKeysOf(r)) {
      const hit = out.get(k);
      if (hit) hit[r.status === "live" ? "live" : "verifying"]++;
    }
  }
  return out;
}

/** A due unit as the planner and `startRunde` hand it to the selector. */
export interface BankUnit extends UnitRef { conceptId: string }
export interface UnitBank { bank: BankItem[]; unit: SelectUnit }
const PRODUCTION: ReadonlySet<string> = new Set(["reverse_cue", "forward_cue", "set_recall"]);
/** [P11] The answers that spend a twin (a void one does not): also those that keep a heal-retired twin retired
 *  (`concept-adopt.ts › ensureLegacyTwins`). */
export const TWIN_SPENDING = ["pending", "graded", "ungraded"];
/** A set's weak members: those either of its last two graded list answers (newest first) missed, by
 *  each answer's code result `hits` against its own item's members [P9c] — the one miss a correct
 *  answer may leave from 5 unordered members cannot hide the same member twice. */
export function weakMembersOf(answers: readonly { codeResult: string | null; secret: ItemSecret | null }[]): string[] {
  return [...new Set(answers.slice(0, 2).flatMap(({ codeResult, secret }) => {
    const hits = json<{ hits?: boolean[] }>(codeResult, {}).hits ?? [];
    return secret?.family === "set_recall" ? secret.members.flatMap((m, i) => (hits[i] === false && m.factId ? [m.factId] : [])) : [];
  }))];
}
/** What a bank item asks for (`BankItem.targetId`): its primary unit, but the member for a member's
 *  item booked on its set (`asksMemberOf`, P9c) — the selector finds a weak member's cue by it. */
export function bankTargetOf(family: string, t: ItemTargets): string | null {
  return (t.primary && !asksMemberOf(family, t.primary.kind) ? t.primary.id : null) ?? t.facts[0] ?? t.primary?.id ?? null;
}
/**
 * What `concept-item-select.ts › selectItemForUnit` reads per unit ("<kind>:<id>"): its bank (every
 * item that can serve it; a list also its members' reverse cues, `targetId` = the member, whether
 * the cue books on the member's row or on the set's, P9c) and its stats — graded production
 * successes (a correct reverse, forward or list recall; a deep answer with RECALL ≥ 1 for a core),
 * its last graded family (a set's: its member cues' answers too), the members either of the last
 * two list answers missed (`weakMembersOf`), a confirmed confident error, the fact's unsuitable forms,
 * the concept's rejected deep drafts, KIND and graded deep reviews. Void, ungraded, pending, override
 * and mock answers never count. [P11] A twin of an open ladder question (`legacyQuestionId`) is marked
 * `legacy` while it is open — live, with no answer pending, graded or ungraded (a void one does not count);
 * an answer spends it, and a spent twin leaves the bank, so no path serves an answered ladder question
 * again (the next heal retires a graded one). [P14] A procedure item carries its `subTask` and `blank`
 * (`concept-procedure-keys.ts › subTaskOf`, `› blankOf`).
 */
export async function unitBanks(userId: string, units: readonly BankUnit[]): Promise<Map<string, UnitBank>> {
  const out = new Map<string, UnitBank>();
  if (!units.length) return out;
  const conceptIds = [...new Set(units.map((u) => u.conceptId))];
  const [items, memory, facts, members, concepts] = await Promise.all([
    prisma.conceptItem.findMany({
      where: { userId, conceptId: { in: conceptIds } },
      select: { id: true, family: true, status: true, holdout: true, depth: true, form: true, exposures: true, lastServedAt: true, targets: true, examFormat: true, rejectReason: true, conceptId: true, secret: true, authorRole: true,
        legacyQuestionId: true, payload: true },
    }),
    readOrParts(units.map((u) => ({ unitKind: u.kind, unitId: u.id })),
      (OR) => prisma.conceptMemory.findMany({ where: { userId, OR }, select: { unitKind: true, unitId: true, highConfError: true } })),
    prisma.conceptFact.findMany({ where: { userId, id: { in: units.filter((u) => u.kind === "fact").map((u) => u.id) } }, select: { id: true, unsuitableForms: true } }),
    prisma.conceptFact.findMany({ where: { userId, setId: { in: units.filter((u) => u.kind === "set").map((u) => u.id) } }, select: { id: true, setId: true } }),
    prisma.concept.findMany({ where: { userId, id: { in: conceptIds } }, select: { id: true, cardKind: true } }),
  ]);
  const twinIds = items.filter((i) => i.legacyQuestionId).map((i) => i.id);
  const [attempts, answered] = await Promise.all([
    prisma.conceptAttempt.findMany({
      where: { userId, itemId: { in: items.map((i) => i.id) }, status: "graded", mode: "practice", climbContext: { not: "override" } },
      select: { itemId: true, verdict: true, recall: true, gaveUp: true, codeResult: true }, orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
    }),
    twinIds.length ? prisma.conceptAttempt.findMany({ where: { userId, itemId: { in: twinIds }, status: { in: TWIN_SPENDING } }, select: { itemId: true } }) : [],
  ]);
  const spent = new Set(answered.map((a) => a.itemId));
  const itemById = new Map(items.map((i) => [i.id, i]));
  const byUnit = new Map<string, typeof items>();
  for (const i of items) for (const k of unitKeysOf(i)) byUnit.set(k, [...(byUnit.get(k) ?? []), i]);
  // [P9h2] On a core unit a card standing in for its dead core item is marked (`BankItem.standIn`).
  const bankItem = (i: (typeof items)[number], u: BankUnit): BankItem => {
    const t = targetsOf(i.targets);
    return {
      id: i.id, family: i.family as ItemFamily, status: i.status as ItemStatus, holdout: i.holdout, depth: i.depth, form: i.form, exposures: i.exposures,
      lastServedDay: i.lastServedAt ? studyDayNumber(i.lastServedAt) : null, targetId: bankTargetOf(i.family, t), examFormat: i.examFormat,
      ...(i.family === "procedure" ? { subTask: subTaskOf(i.payload, i.id), blank: blankOf(i.payload) } : {}),
      ...(u.kind === "core" && standInCoresOf({ ...i, targets: t }).includes(u.id) ? { standIn: true } : {}),
      ...(i.legacyQuestionId && i.status === "live" && !spent.has(i.id) ? { legacy: true as const } : {}),
    };
  };
  for (const u of units) {
    const own = byUnit.get(unitKey(u)) ?? [];
    const memberCues = u.kind !== "set" ? [] : members.filter((m) => m.setId === u.id)
      .flatMap((m) => (byUnit.get(unitKey({ kind: "fact", id: m.id })) ?? []).filter((i) => i.family === "reverse_cue"));
    const ownIds = new Set(own.map((i) => i.id));
    const mine = attempts.filter((a) => ownIds.has(a.itemId));
    const famOf = (a: { itemId: string }) => itemById.get(a.itemId)?.family ?? "";
    const successes = mine.filter((a) => (PRODUCTION.has(famOf(a)) && a.verdict === "correct" && !a.gaveUp) || ((famOf(a) === "deep" || famOf(a) === "chain") && (a.recall ?? 0) >= 1)).length;
    // a set's last family counts its members' cues too: a weak turn answered, the next turn asks the whole set
    // (its member cues never move the set row, so a weak turn followed by another would never end, P9c)
    const cueIds = new Set(memberCues.map((i) => i.id));
    const last = attempts.filter((a) => ownIds.has(a.itemId) || cueIds.has(a.itemId)).at(-1);
    const lists = [...mine].reverse().filter((a) => famOf(a) === "set_recall").map((a) => ({ codeResult: a.codeResult, secret: secretOf(itemById.get(a.itemId) ?? { secret: "" }) }));
    const deepIds = new Set(items.filter((i) => i.conceptId === u.conceptId && (i.family === "deep" || i.family === "chain")).map((i) => i.id));
    out.set(unitKey(u), {
      bank: [...new Map([...own, ...memberCues].map((i) => [i.id, i])).values()].filter((i) => !spent.has(i.id)).map((i) => bankItem(i, u)),
      unit: {
        kind: u.kind, id: u.id, conceptId: u.conceptId, lastFamily: last ? (famOf(last) as ItemFamily) : null,
        weakMembers: weakMembersOf(lists),
        hypercorrection: memory.some((m) => m.unitKind === u.kind && m.unitId === u.id && m.highConfError), productionSuccesses: successes,
        unsuitableForms: u.kind === "fact" ? json<string[]>(facts.find((f) => f.id === u.id)?.unsuitableForms, []) : [],
        deepRejections: items.filter((i) => deepIds.has(i.id) && i.status === "retired" && !!i.rejectReason).length,
        cardKind: (concepts.find((c) => c.id === u.conceptId)?.cardKind ?? null) as CardKind | null,
        deepReviews: attempts.filter((a) => deepIds.has(a.itemId)).length,
      },
    });
  }
  return out;
}
