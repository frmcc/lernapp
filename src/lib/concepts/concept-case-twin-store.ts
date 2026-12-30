/**
 * The night's code step for „Fall zum Ankreuzen“ (owner, 2026-11-24; the rules: `concept-case-twin.ts`): no queue task, no
 * model call. `refreshCaseTwins` first holds every stored twin to `caseTwinStands` — one whose source is no longer live or
 * one of whose option concepts is gone or merged is retired (`rejectReason` "case: …"), a sound one a revised fact left
 * `stale` goes live again (code checks a twin; `team-night-upkeep.ts › staleItems` never sends one to a model) — and then
 * derives the twin of every live vignette of a module that ticks cases (`caseModuleOpen`: a confirmed profile's own closed
 * share above 0, the module neither paused nor past, `concept-t1-only.ts › readT1OnlySafely`).
 *
 * Idempotent by `case:<sourceItemId>` (`concept-items-store.ts › upsertDrafts`: a live twin is kept as it is, a twin this
 * step retired is written anew once it can be derived again). A twin he reported (`reportCount` above 0,
 * `concept-case-report.ts`) is never derived again. Root rule 5: rows one by one, CAS on `version`, never a
 * `$transaction`; every query scoped by userId; no memory row and no date is read or written here.
 */
import { prisma } from "@/lib/db";
import {
  CASE_FAMILY, caseDedupeKey, caseModuleKey, caseModuleOpen, caseTwinOf, caseTwinStands, type CaseConcept, type CaseSource, type CaseWorld,
} from "@/lib/concepts/concept-case-twin";
import type { ItemStatus } from "@/lib/concepts/concept-item-contract";
import type { ItemSecret } from "@/lib/concepts/concept-item-types";
import { setItemStatus, upsertDrafts, type ItemDraft } from "@/lib/concepts/concept-items-store";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import type { ExamFormat } from "@/lib/concepts/concept-profile";
import { pastOn, readT1OnlySafely, wholeRestOn } from "@/lib/concepts/concept-t1-only";

/** What one night did: twins written for the first time, written anew after this step had retired them, retired, and
 *  brought back from `stale`. */
export interface CaseTwinCounts { created: number; revived: number; retired: number; restored: number }

const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? ((JSON.parse(text) as T) ?? fallback) : fallback; } catch { return fallback; }
};
/** The states a twin is held to its source in: a retired one stays (the derivation may write it anew). */
const HELD: readonly ItemStatus[] = ["live", "stale", "suspended", "verifying"];
const EDGE_TYPES = ["CONFUSED_WITH", "RIVAL_OF"], EDGE_STATUSES = ["active", "accepted", "applied"];
const SOURCE_SELECT = {
  id: true, semester: true, subjectMain: true, moduleCode: true, lectureId: true, conceptId: true, family: true, form: true, status: true, holdout: true,
  legacyQuestionId: true, depth: true, cardKind: true, cardRev: true, text: true, secret: true,
} as const;
const CONCEPT_SELECT = { id: true, name: true, semester: true, subjectMain: true, kern: true, lane: true, mergedIntoId: true, buildState: true } as const;

/** The modules that tick cases on study day `day` (`caseModuleOpen`), by module key. */
async function openModules(userId: string, day: number, policy: ConceptPolicy["format"]): Promise<Set<string>> {
  const [scope, profiles] = await Promise.all([
    readT1OnlySafely(userId, day),
    prisma.conceptModuleProfile.findMany({ where: { userId }, select: { semester: true, subjectMain: true, formatMix: true, confirmedAt: true } }),
  ]);
  const byModule = new Map<string, { formatMix: Partial<Record<ExamFormat, number>>; confirmedAt: string | null }[]>();
  for (const p of profiles) {
    const key = caseModuleKey(p);
    byModule.set(key, [...(byModule.get(key) ?? []), { formatMix: json<Partial<Record<ExamFormat, number>>>(p.formatMix, {}), confirmedAt: p.confirmedAt?.toISOString() ?? null }]);
  }
  return new Set([...byModule].filter(([key, own]) => caseModuleOpen({ profiles: own, paused: wholeRestOn(scope, key), past: pastOn(scope, key) }, policy)).map(([key]) => key));
}

/**
 * The night's step (0 calls): retires the twins that no longer stand, brings a sound `stale` one back, writes the twins
 * that can be derived and are not there (or were retired by this step). With `format.caseTicks` off nothing is read or
 * written — stored twins stay as they are, the plan serves none. `day`: the study day the night plans.
 */
export async function refreshCaseTwins(userId: string, day: number, policy: ConceptPolicy["format"] = CONCEPT_POLICY.format): Promise<CaseTwinCounts> {
  const counts: CaseTwinCounts = { created: 0, revived: 0, retired: 0, restored: 0 };
  if (!policy.caseTicks) return counts;
  const [modules, stored] = await Promise.all([
    openModules(userId, day, policy),
    prisma.conceptItem.findMany({ where: { userId, family: CASE_FAMILY }, select: { id: true, status: true, dedupeKey: true, text: true, secret: true, reportCount: true } }),
  ]);
  const twins = stored.map((t) => ({ ...t, secret: json<ItemSecret | null>(t.secret, null) }));
  const subjects = [...new Set([...modules].map((key) => key.slice(key.indexOf("|") + 1)))];
  const sources: CaseSource[] = (subjects.length ? await prisma.conceptItem.findMany({
    where: { userId, family: "deep", form: "vignette", status: "live", holdout: false, legacyQuestionId: null, subjectMain: { in: subjects } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: SOURCE_SELECT,
  }) : []).filter((s) => modules.has(caseModuleKey(s))).map((s) => ({ ...s, secret: json<ItemSecret | null>(s.secret, null) }));
  const held = twins.filter((t) => HELD.includes(t.status as ItemStatus));
  const optionIds = [...new Set(held.flatMap((t) => (t.secret?.family === CASE_FAMILY && Array.isArray(t.secret.options) ? t.secret.options.map((o) => o.conceptId) : [])))];
  const kernIds = [...new Set(sources.flatMap((s) => (s.conceptId ? [s.conceptId] : [])))];
  const [conceptRows, twinSources, edges, confused] = await Promise.all([
    subjects.length || optionIds.length
      ? prisma.concept.findMany({ where: { userId, OR: [{ subjectMain: { in: subjects } }, { id: { in: optionIds } }] }, select: CONCEPT_SELECT }) : [],
    held.length ? prisma.conceptItem.findMany({
      where: { userId, id: { in: held.flatMap((t) => (t.secret?.family === CASE_FAMILY ? [t.secret.sourceItemId] : [])) } }, select: { id: true, status: true, holdout: true, text: true },
    }) : [],
    kernIds.length ? prisma.conceptEdge.findMany({
      where: { userId, type: { in: EDGE_TYPES }, status: { in: EDGE_STATUSES }, OR: [{ fromId: { in: kernIds } }, { toId: { in: kernIds } }] }, select: { fromId: true, toId: true },
    }) : [],
    kernIds.length ? prisma.conceptAttempt.findMany({
      where: { userId, status: "graded", confusedWith: { not: null }, item: { conceptId: { in: kernIds } } }, select: { confusedWith: true, item: { select: { conceptId: true } } },
    }) : [],
  ]);
  const concepts = new Map<string, CaseConcept>(conceptRows.map((c) => [c.id, c]));

  // §1 the stored twins against their sources and option concepts
  const sourceOf = new Map(twinSources.map((s) => [s.id, s]));
  for (const t of held) {
    const stands = caseTwinStands(t, t.secret?.family === CASE_FAMILY ? sourceOf.get(t.secret.sourceItemId) ?? null : null, concepts);
    if (stands !== "ok") {
      if (await setItemStatus(userId, t.id, "retired", { from: HELD, reason: `case: ${stands === "source" ? "source no longer live" : "option concept gone or merged"}` })) {
        counts.retired++;
        t.status = "retired";
      }
    } else if (t.status === "stale" && (await setItemStatus(userId, t.id, "live", { from: ["stale"] }))) {
      counts.restored++;
      t.status = "live";
    }
  }

  // §2 the twins that can be derived and are not there
  const partners = new Map<string, string[]>(), confusions = new Map<string, Map<string, number>>();
  const kern = new Set(kernIds);
  for (const e of edges) {
    for (const [own, other] of [[e.fromId, e.toId], [e.toId, e.fromId]]) if (kern.has(own)) partners.set(own, [...(partners.get(own) ?? []), other]);
  }
  for (const a of confused) {
    const own = a.item.conceptId, other = a.confusedWith;
    if (!own || !other) continue;
    const m = confusions.get(own) ?? new Map<string, number>();
    confusions.set(own, m.set(other, (m.get(other) ?? 0) + 1));
  }
  const world: CaseWorld = { concepts, modules, partners, confusions };
  const byKey = new Map(twins.map((t) => [t.dedupeKey, t]));
  const drafts: ItemDraft[] = [];
  for (const s of sources) {
    const have = byKey.get(caseDedupeKey(s.id));
    // there already, in any state but retired — or retired by his report: never again
    if (have && (have.status !== "retired" || have.reportCount > 0)) continue;
    const twin = caseTwinOf(s, world, policy);
    if ("draft" in twin) drafts.push(twin.draft);
  }
  const written = await upsertDrafts(userId, drafts);
  counts.created = written.created.length;
  counts.revived = written.updated.length;
  return counts;
}
