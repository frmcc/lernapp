/**
 * The verify side of the Konzept-Lernen team engine's knowledge pipeline, pure (docs/concepts-knowledge.md,
 * „Quellenbindung (Code-Prüfungen)“, book §5.2.5 „Verifier“, „Canaries“): the verify calls for a
 * builder's code-passed facts and contrasts (risk classes apart while they run on different tiers),
 * the coalesced batches after the upload's settle (P9b), the canaries hidden among their claims
 * (`concept-verify-canaries.ts`, split off at P9d), and what code accepts of the verdicts —
 * SUPPORTED needs its quote on the claim's page on word boundaries (`concept-anchor.ts ›
 * quoteOnPage`) and the claim's slots covered by it (by the fact's anchor when a widened quote
 * holds it, P9d).
 *
 * Code checks come first, the model's verdict second: a same-model verifier is not proof. Pure: no
 * I/O; the stores write what `reduceVerify` decides, row by row.
 */
import { HIGH_RISK_TYPES, withoutStepNumber, type ClinicalSystem, type FactDraft, type FactStatus, type FactType } from "@/lib/concepts/concept-facts";
import { knowledgeTiers, type KnowledgeTiers, type ModelTier } from "@/lib/concepts/concept-team-contract";
import { GROUP, UPLOAD_PRIORITY, taskKey, verifyKey } from "@/lib/concepts/concept-team-dag";
import type { NewTask } from "@/lib/concepts/concept-team-types";
import { checkSlots, locateAnchor, nearestHeading, quoteOnPage, type NameLexicon } from "@/lib/concepts/concept-anchor";
import { regionHeader } from "@/lib/concepts/concept-anchor-cells";
import { contentTokens, normalizeDe, numbersOf, tokensOf } from "@/lib/concepts/concept-normalize";
import { unquote } from "@/lib/concepts/concept-blocks";
import { unescapeBreaks } from "@/lib/concepts/concept-fact-content";
import { fieldText, pageKey, sortPages, upperKey, type KnowledgePage, type PageRef } from "@/lib/concepts/concept-knowledge";
import { keyedClaims, makeCanaries, type Canary, type CanaryOptions, type CanaryType } from "@/lib/concepts/concept-verify-canaries";
import { kernCoreGaps, type KernFact, type KernUnit } from "@/lib/concepts/concept-kern-repair";
import { coreAskable } from "@/lib/concepts/concept-item-core-cues";
import { settledToken } from "@/lib/concepts/concept-settle";

// SECTIONS (grep "^// §"):
//   §1 Verify tasks and canaries · §2 Coalesced batches · §3 Verifier reduce

// §1 Verify tasks and canaries

/** A verify call: ≤ 15 claims (canaries included), ≤ 6 pages. */
export const VERIFY_CLAIMS_PER_CALL = 15;
export const VERIFY_PAGES_PER_CALL = 6;
/** A coalesced batch (P9b): ≥ 6 real claims where the facts allow, ≤ 8 pages, one canary per 6 claims (1–3). */
export const BATCH_VERIFY = { minClaims: 6, pages: 8, claimsPerCanary: 6, canariesMax: 3 } as const;

/** A code-passed fact as the verifier planner, the canaries and the verdicts read it. */
export interface VerifyFact {
  id: string; unitId: string; sourceId: string; page: number; type: FactType; status: FactStatus; risk: boolean; framed: boolean;
  /** A Kern unit's core-facet fact (a rejection earns the unit its one repair). */
  core: boolean;
  text: string; subject: string; relation: string; value: string; qualifier: string; direction: FactDraft["direction"];
  system: ClinicalSystem | null; anchor: string;
  /** The anchor runs onto the next page: the quote may stand one page off. */
  straddle?: boolean;
  /** The builder reducer's note: a soft slot reason („table_unconfirmed“ sends an unconfirmed
   *  flat table read to the figure path, book §5.2.2 „Tables“). */
  note?: string | null;
  /** `image`: its anchor stands in a page transcript — the pro verifier sees the page image [P9b]. */
  anchorKind?: string;
}
/** [P9f, run-4 Must 3] An ordered set's member: its set's name and its position, which its text prints. */
export interface ClaimStep { set: string; pos: number }
/**
 * [P9f, run-4 Must 3] A fact's CLAIM in a verify call: its text as the card shows it
 * (`concept-facts.ts › renderFact`), an ordered member's without its step number
 * (`› withoutStepNumber`) — line order is the order. In run 4 the three p22 steps came back PARTLY
 * on verbatim quotes because the slide prints no „1.“; a slide that prints its numbers supports
 * the claim without them as well. [P9g revert, run 6] A TYPE example goes as its plain text too: P9g's
 * „z. B.“ mark cost run 6's p18 („Zusatz z. B. steht nicht auf der Seite“, PARTLY).
 */
export const claimTextOf = (f: { text: string; step?: ClaimStep | null }): string => (f.step ? withoutStepNumber(f.text, f.step.set, f.step.pos) : f.text);
/** A builder contrast to verify as a derivation (its FEATURE from the cited facts alone). */
export interface VerifyContrast { id: string; unitIds: string[]; pages: PageRef[] }

/** One claim of a verify call; exactly one of factId / contrastId / canary. */
export type VerifyClaim = { key: string; factId?: string; contrastId?: string; canary?: Canary };
/** `imagePages`: the pages whose image the call attaches — those of its `image` facts („aus Bild gelesen“, P9b decision b). */
export type VerifierTaskInput = { tier: ModelTier; rerun: boolean; mode: "build" | "recheck"; claims: VerifyClaim[]; unitIds: string[]; pages: PageRef[]; imagePages?: PageRef[] };

const isHighRisk = (f: VerifyFact) => f.risk || f.framed || f.anchorKind === "image" || HIGH_RISK_TYPES.has(f.type);
/** The page images a call attaches: its `image` facts' pages. */
const imagePagesOf = (facts: readonly (VerifyFact | null)[]): PageRef[] =>
  sortPages(facts.flatMap((f) => (f?.anchorKind === "image" ? [{ sourceId: f.sourceId, page: f.page }] : [])));

export interface VerifyPlanOptions extends Omit<CanaryOptions, "seed"> {
  group: typeof GROUP.verify | typeof GROUP.gapverify;
  priorityClass: number;
  /** The builder's priority; its verifies run just above it. */
  priority: number;
  /** `CONCEPT_POLICY.team.canariesLive`, or on in the preview. */
  canaries: boolean;
  /** The low-risk calls' tier (decision c, P9b); default `knowledgeTiers()`. */
  tiers?: KnowledgeTiers;
}

/** One claim to plan: a fact's or a contrast's, with its pages and units. */
type Item = { claim: Omit<VerifyClaim, "key">; pages: PageRef[]; unitIds: string[]; fact: VerifyFact | null };
const factItem = (f: VerifyFact): Item => ({ claim: { factId: f.id }, pages: [{ sourceId: f.sourceId, page: f.page }], unitIds: [f.unitId], fact: f });
const byPage = (a: PageRef, b: PageRef) => a.sourceId.localeCompare(b.sourceId) || a.page - b.page;

/** The claim classes by tier: high-risk facts (types, framed, flagged, `image`) and contrasts on pro,
 *  the rest on the low-risk tier — one class when both run pro (decision c: nothing to keep apart),
 *  merged in page order (a contrast by its first page) so its batches stay grouped by page. */
function riskClasses(anchored: readonly VerifyFact[], contrasts: readonly VerifyContrast[], tiers: KnowledgeTiers): [Item[], ModelTier][] {
  const high = [...anchored.filter(isHighRisk).map(factItem), ...contrasts.map((c): Item => ({ claim: { contrastId: c.id }, pages: sortPages(c.pages), unitIds: [...c.unitIds], fact: null }))];
  const low = anchored.filter((f) => !isHighRisk(f)).map(factItem);
  const first = (i: Item): PageRef => i.pages[0] ?? { sourceId: "", page: 0 };
  return tiers.verifier === "pro" ? [[[...low, ...high].sort((a, b) => byPage(first(a), first(b))), "pro"]] : [[low, tiers.verifier], [high, "pro"]];
}

/** One verify task of `items` with `canaries` keyed in (`imagePages` for its `image` facts). */
function verifyTask(key: string, tier: ModelTier, items: readonly Item[], canaries: readonly Canary[], o: VerifyPlanOptions): NewTask<VerifierTaskInput> {
  const imagePages = imagePagesOf(items.map((i) => i.fact));
  return {
    key, role: "verifier", tier, groupKey: o.group, priorityClass: o.priorityClass, priority: o.priority + UPLOAD_PRIORITY.verifyAbove,
    input: {
      tier, rerun: false, mode: "build", claims: keyedClaims(items.map((i) => i.claim), canaries, key),
      unitIds: [...new Set(items.flatMap((i) => i.unitIds))],
      pages: sortPages([...items.flatMap((i) => i.pages), ...canaries.map((c) => ({ sourceId: c.sourceId, page: c.page }))]),
      ...(imagePages.length ? { imagePages } : {}),
    },
  };
}

/**
 * The verify calls for one builder's output (`verify:<buildKey>:<j>`): its anchored facts and
 * its contrasts (as derivations), ≤ 15 claims and ≤ 6 pages a call, grouped by page; high-risk
 * types, framed and flagged facts, transcript (`image`) facts and every contrast go to pro, the
 * rest to the low-risk tier (`tiers.verifier`; the two classes join when both are pro). Held and
 * figure-pending facts wait (the settle, his tap). With canaries each call gets 1–2, keyed in among
 * the real claims (room for 2 kept free).
 */
export function planVerifyTasks(buildTaskKey: string, facts: readonly VerifyFact[], contrasts: readonly VerifyContrast[], o: VerifyPlanOptions): NewTask<VerifierTaskInput>[] {
  const anchored = facts.filter((f) => f.status === "anchored").sort(byPage);
  const room = VERIFY_CLAIMS_PER_CALL - (o.canaries ? 2 : 0);
  const tasks: NewTask<VerifierTaskInput>[] = [];
  for (const [items, tier] of riskClasses(anchored, contrasts, o.tiers ?? knowledgeTiers())) {
    let chunkItems: Item[] = [];
    const flush = () => {
      if (!chunkItems.length) return;
      const key = verifyKey(buildTaskKey, tasks.length);
      const canaries = o.canaries ? makeCanaries(chunkItems.flatMap((i) => (i.fact ? [i.fact] : [])), { ...o, seed: key }) : [];
      tasks.push(verifyTask(key, tier, chunkItems, canaries, o));
      chunkItems = [];
    };
    for (const item of items) {
      const pages = new Set([...chunkItems.flatMap((i) => i.pages), ...item.pages].map(pageKey));
      if (chunkItems.length && (chunkItems.length >= room || pages.size > VERIFY_PAGES_PER_CALL)) flush();
      chunkItems.push(item);
    }
    flush();
  }
  return tasks;
}

// §2 Coalesced batches

/** Canaries for a batch of `n` real claims: one per BATCH_VERIFY.claimsPerCanary, 1–3. */
export const batchCanaries = (n: number): number => Math.min(BATCH_VERIFY.canariesMax, Math.max(1, Math.ceil(n / BATCH_VERIFY.claimsPerCanary)));

/**
 * Verify calls coalesced across builder calls (P9b Must 1b, engineer F10): the upload's anchored
 * facts still unverified after the settle — its promoted held facts, and every kept one when the
 * builders' own verifies were left to it — and contrasts, in batches by page proximity
 * (`verify:<prefix>:<j>`): per risk class (as `planVerifyTasks`), in page order, a batch takes up
 * to 15 claims with its canaries (one per 6 real claims, 1–3, `batchCanaries`) and ≤ 8 pages; a
 * short last batch borrows facts from the one before until it holds BATCH_VERIFY.minClaims (or
 * merges when both fit one call). Transcript (`image`) facts go to pro with their page images.
 */
export function planBatchVerifyTasks(prefix: string, facts: readonly VerifyFact[], contrasts: readonly VerifyContrast[], o: VerifyPlanOptions): NewTask<VerifierTaskInput>[] {
  const anchored = facts.filter((f) => f.status === "anchored").sort(byPage);
  const most = (() => { let n = VERIFY_CLAIMS_PER_CALL; while (o.canaries && n + batchCanaries(n) > VERIFY_CLAIMS_PER_CALL) n--; return n; })();
  const pagesOf = (items: readonly Item[]) => new Set(items.flatMap((i) => i.pages).map(pageKey)).size;
  const fits = (items: readonly Item[]) => items.length <= most && pagesOf(items) <= BATCH_VERIFY.pages;
  const tasks: NewTask<VerifierTaskInput>[] = [];
  for (const [items, tier] of riskClasses(anchored, contrasts, o.tiers ?? knowledgeTiers())) {
    const batches: Item[][] = [];
    for (const item of items) {
      const last = batches[batches.length - 1];
      if (last && fits([...last, item])) last.push(item); else batches.push([item]);
    }
    // A short last batch: merge it into the one before when both fit, else borrow from its end.
    while (batches.length >= 2 && batches[batches.length - 1].length < BATCH_VERIFY.minClaims) {
      const tail = batches[batches.length - 1], prev = batches[batches.length - 2];
      if (fits([...prev, ...tail])) { batches.splice(-2, 2, [...prev, ...tail]); continue; }
      if (prev.length <= BATCH_VERIFY.minClaims || !fits([prev[prev.length - 1], ...tail])) break;
      tail.unshift(prev.pop() as Item);
    }
    for (const batch of batches) {
      const key = verifyKey(prefix, tasks.length);
      const real = batch.flatMap((i) => (i.fact ? [i.fact] : []));
      const canaries = o.canaries ? makeCanaries(real, { ...o, seed: key, count: batchCanaries(batch.length) }) : [];
      tasks.push(verifyTask(key, tier, batch, canaries, o));
    }
  }
  return tasks;
}

// §3 Verifier reduce

/** One VERDICT block as parsed. */
export interface VerifierVerdictReply { key: string; verdict: string; quote: string; missing: string; why: string }
export type Verdict = "SUPPORTED" | "PARTLY" | "UNSUPPORTED" | "CONTRADICTED";
/** A verdict word, tolerant of case and the German forms a model slips into; null = unreadable. */
export function verdictOf(raw: string): Verdict | null {
  const r = raw.trim().toLowerCase();
  if (/^(unsupported|nicht belegt|nicht gestützt)/.test(r)) return "UNSUPPORTED";
  if (/^(supported|belegt|gestützt)/.test(r)) return "SUPPORTED";
  if (/^(partly|partially|teilweise)/.test(r)) return "PARTLY";
  if (/^(contradicted|widerlegt|widersprochen)/.test(r)) return "CONTRADICTED";
  return null;
}

export interface VerifyContext {
  /** The verify task itself: a re-run joins its group and class. */
  task: { key: string; groupKey: string | null; priorityClass: number; priority: number };
  facts: ReadonlyMap<string, VerifyFact>;
  pages: readonly KnowledgePage[];
  names: NameLexicon;
  /** This task is the targeted `:r1`: a claim still unanswered stays anchored (`verify_failed`). */
  retry: boolean;
  repairedUnitIds?: ReadonlySet<string>;
  /** For a re-run's fresh canaries. */
  others: readonly VerifyFact[];
  language: string;
  /** [P9h3, R4a] The upload's state before these verdicts (`src/lib/team/team-code-roles.ts › UploadState`): a dropped core fact
   *  earns the repair only while its Kern then keeps no verified askable core (`keepsAskableCore`); absent, always. */
  kern?: KernState;
}
/** [P9h3, R4a] What the Kern check reads (`concept-kern-repair.ts › kernCoreGaps`): units, stored facts, live sets, pages. */
export interface KernState {
  units: readonly KernUnit[]; facts: readonly KernFact[]; sets: readonly { id: string; unitId: string; tier: string }[];
  pageByKey: ReadonlyMap<string, { text: string; title: string }>;
}
export interface FactVerdictUpdate { factId: string; status: "verified" | "anchored" | "figure_pending" | "dropped"; verifiedBy: ModelTier | null; verifyQuote: string | null; note: string | null }
export interface VerifyReduction {
  facts: FactVerdictUpdate[];
  contrasts: { contrastId: string; teachable: boolean; blankFeature: boolean }[];
  /** Per canary type: caught (not called SUPPORTED) vs passed — for the E2 report. */
  canaries: Partial<Record<CanaryType, { caught: number; passed: number }>>;
  tripped: boolean;
  /** The one re-run on pro with fresh canaries after a first trip. */
  rerun: NewTask<VerifierTaskInput> | null;
  /** Claims without a verdict: one targeted `:r1` (none when this is the `:r1`). */
  missingKeys: string[];
  /** Kern units whose core fact the verifier rejected, that had no repair yet and [P9h3, R4a] keep no askable core. */
  repairUnitIds: string[];
  warnings: string[];
}

/** Where a SUPPORTED quote stands: its page, the table row it stands in and that row's header. */
interface QuoteAt { page: KnowledgePage; row: string | undefined; header: string | undefined }

/**
 * The page a quote stands on and the table row it stands in (P4 review C03): on the claim's page
 * (±1 on a straddle) exactly on word boundaries or as a skeleton on word edges with the quote's
 * numbers, signs and operators (`concept-anchor.ts › quoteOnPage`), else located across the page
 * break (never fuzzy). A quote of „Abhängige Variable …“ does not stand on „Unabhängige Variable …“.
 */
function quotePage(quote: string, f: VerifyFact, pages: readonly KnowledgePage[]): QuoteAt | null {
  const allowed = pages.filter((p) => p.sourceId === f.sourceId && (p.page === f.page || (f.straddle === true && Math.abs(p.page - f.page) === 1)));
  const headerOf = (page: KnowledgePage, row: number) => (row >= 0 ? regionHeader(page, row) ?? undefined : undefined);
  for (const p of allowed) {
    const on = quoteOnPage(quote, p);
    if (on) return { page: p, row: on.row ?? undefined, header: on.row !== null ? headerOf(p, p.tableText.split("\n").indexOf(on.row)) : undefined };
  }
  const hit = locateAnchor(quote, allowed, { sourceId: f.sourceId, page: f.page });
  const page = hit && hit.level !== "fuzzy" ? allowed.find((p) => p.page === hit.page) : undefined;
  if (!page) return null;
  return hit?.row !== undefined
    ? { page, row: hit.cells ?? page.tableText.split("\n")[hit.row], header: headerOf(page, hit.row) }
    : { page, row: undefined, header: undefined };
}

/** [P9e, Must 3; review P9E-COR-6] A QUOTE as written, or with its escaped line breaks read (`concept-fact-content.ts ›
 *  unescapeBreaks`) only when it stands nowhere as written: a quote of R code keeps its „\n“. */
function quoteRead(raw: string, f: VerifyFact, pages: readonly KnowledgePage[]): { quote: string; at: QuoteAt | null } {
  const at = raw ? quotePage(raw, f, pages) : null, read = unescapeBreaks(raw);
  return at || read === raw ? { quote: raw, at } : { quote: read, at: quotePage(read, f, pages) };
}
/** Does text `outer` hold text `inner` whole, word for word (a quote widened around the anchor, or one cut from it)? */
function holdsWords(outer: string, inner: string): boolean {
  const a = tokensOf(normalizeDe(inner)), q = tokensOf(normalizeDe(outer));
  if (!a.length) return false;
  for (let i = 0; i + a.length <= q.length; i++) if (a.every((w, j) => q[i + j] === w)) return true;
  return false;
}
/** [P9g, Should 2] A quote cut from the fact's anchor names the claim: a content word of its slots and every
 *  number of them stand in it („Heuschnupfen | 15%“ of „Lebenszeitprävalenz | Heuschnupfen | 15%“, never „15%“ alone). */
function namesClaim(f: VerifyFact, quote: string): boolean {
  const slots = normalizeDe([f.subject, f.relation, f.value, f.qualifier].join(" ; ")), q = normalizeDe(quote), words = new Set(tokensOf(q));
  return contentTokens(slots).some((t) => /[a-z]/.test(t) && words.has(t)) && numbersOf(slots).every((n) => numbersOf(q).includes(n));
}

/**
 * The claim's slots against a SUPPORTED quote (`checkSlots`, on the page span the quote matched).
 * A quote widened around the fact's anchor that fails (P9d, live-run Should 3: „Autoimmunkrankheit
 * / Immuntoleranz ist für bestimmte Zellen nicht mehr gegeben / Erkrankungen, bei der …“ for the
 * definition line alone, negation_missing) is checked on the anchor with the anchor's own heading,
 * as the builder reduce checked it: a negation or a qualifier in a line around the anchor is no
 * slot of the claim. [P9g, Should 2] So is a quote cut from the anchor that names the claim
 * (`namesClaim`): run 5's verifier quoted the row „Heuschnupfen | 15%“ for the anchor „Lebenszeitprävalenz |
 * Heuschnupfen | 15%“ (p43 ×5) and „Alb 60%“ for „Eiweiß-Elektrophorese + Alb 60%“ (p8), SUPPORTED, and
 * all six stayed quote_invalid on the header word the row leaves out. A quote that passes keeps its own
 * check (and its table reasons).
 */
function slotCheck(f: VerifyFact, quote: string, at: QuoteAt, names: NameLexicon) {
  const on = (text: string) => checkSlots(f, text, {
    names, pageText: at.page.text, pageTitle: at.page.title, heading: nearestHeading(text, at.page), tableText: at.page.tableText, tableRow: at.row, tableHeader: at.header,
  });
  const onQuote = on(quote);
  const ofAnchor = holdsWords(quote, f.anchor) || (holdsWords(f.anchor, quote) && namesClaim(f, quote));
  return onQuote.ok || !ofAnchor ? onQuote : on(f.anchor);
}

/**
 * [P9h3, R4a] Does a Kern keep an askable core with this call's verdicts (`statusOf`) in: `kernCoreGaps` over its verified facts (a
 * T1 set row stands in through all its members), less those no core cue asks (`concept-item-core-cues.ts › coreAskable`)? Its
 * name, else null. Run 8's verify:settle:3 dropped AB0's p18 remark PARTLY, SUPPORTING its p19 rule; the
 * 2-call repair rewrote the remark. [P9h3 review COR-2] Only a verdict given keeps it: an anchored fact (a set member too) may drop
 * later or stay unverified; nothing plans the repair then. [P9h6 review COR-8] The set-name rule reads every unit, as c2's.
 */
function keepsAskableCore(unitId: string, kern: KernState, statusOf: ReadonlyMap<string, string>): string | null {
  const unit = kern.units.find((u) => u.id === unitId);
  if (!unit) return null;
  const asked = (f: KernFact) => !!f.setId || coreAskable(unit.kind, [{ ...f, relation: f.relation ?? "", anchor: f.anchor ?? "" }]).length > 0;
  const facts = kern.facts.filter((f) => f.conceptId === unitId && asked(f)).map((f) => ({ ...f, status: statusOf.get(f.id) ?? f.status }));
  return kernCoreGaps([unit], facts, kern.sets, kern.pageByKey, (f) => !f.muted && f.status === "verified", undefined, kern.units).length ? null : unit.name;
}

/**
 * The verdicts of one verify call (book §5.2.5). SUPPORTED needs its QUOTE on the claim's page
 * (±1 on a straddle) on word boundaries AND the claim's slots covered by the quote (`checkSlots`,
 * which then hold for the page span the quote matched; on the fact's anchor when the quote holds
 * it, `slotCheck`) → verified ([P9h4, SYS-9] its note keeps only the builder's tier, `settledToken`: run 9's refill
 * read T3 and left a T2 slot empty; a table fact the quote still reads across rows → the figure path,
 * his tap); an unusable quote leaves the fact anchored (`quote_invalid`). PARTLY, UNSUPPORTED and
 * CONTRADICTED drop it with MISSING/WHY; a dropped Kern core fact earns its unit one repair — [P9h3, R4a] only while the
 * Kern then keeps no verified askable core (`keepsAskableCore`). A
 * canary called SUPPORTED voids the call's SUPPORTED verdicts: one re-run on pro with fresh
 * canaries — never of a passed canary's type or from its source fact (P9d) —, and a second trip
 * leaves those claims anchored (`verify_failed`). A claim without a verdict asks for `:r1`, and in
 * the `:r1` stays anchored (`verify_failed`). A flat table read (`table_unconfirmed`) still
 * unconfirmed at any of these ends goes to the figure path instead (P4 review C06). A derivation
 * SUPPORTED keeps its FEATURE (`teachable`; the card also needs every cited fact verified,
 * `concept-typed-card.ts › renderTypedCard`), else its FEATURE is blanked.
 */
export function reduceVerify(input: VerifierTaskInput, verdicts: readonly VerifierVerdictReply[], ctx: VerifyContext): VerifyReduction {
  const warnings: string[] = [];
  const byKey = new Map<string, { verdict: Verdict | null; reply: VerifierVerdictReply }>();
  for (const v of verdicts) {
    const key = upperKey(v.key);
    if (byKey.has(key)) warnings.push(`VERDICT ${key} twice — the first kept`);
    else byKey.set(key, { verdict: verdictOf(v.verdict), reply: v });
  }
  const canaries: VerifyReduction["canaries"] = {};
  const passed: Canary[] = [];
  for (const c of input.claims) {
    const v = c.canary ? byKey.get(upperKey(c.key)) : undefined;
    if (!c.canary || !v?.verdict) continue;
    const tally = (canaries[c.canary.type] ??= { caught: 0, passed: 0 });
    if (v.verdict === "SUPPORTED") { tally.passed++; passed.push(c.canary); } else tally.caught++;
  }
  const tripped = passed.length > 0;

  const facts: FactVerdictUpdate[] = [];
  const contrasts: VerifyReduction["contrasts"] = [];
  const missingKeys: string[] = [];
  const voided: Omit<VerifyClaim, "key">[] = [];
  const repairs = new Set<string>();
  // A flat table read the verifier could not confirm goes to the figure path (his tap).
  const flatTable = (id: string | undefined) => !!id && (ctx.facts.get(id)?.note ?? "").split(",").includes("table_unconfirmed");
  const stay = (factId: string, note: string): FactVerdictUpdate =>
    ({ factId, status: flatTable(factId) ? "figure_pending" : "anchored", verifiedBy: null, verifyQuote: null, note: flatTable(factId) ? "table_unconfirmed" : note });
  const unsettled = (claim: VerifyClaim) => {
    if (claim.factId) facts.push(stay(claim.factId, "verify_failed"));
    if (claim.contrastId) contrasts.push({ contrastId: claim.contrastId, teachable: false, blankFeature: true });
  };
  for (const claim of input.claims) {
    if (claim.canary) continue;
    const v = byKey.get(upperKey(claim.key));
    if (!v?.verdict) {
      if (v) warnings.push(`VERDICT ${claim.key}: "${v.reply.verdict}" unreadable`);
      if (ctx.retry) unsettled(claim); else missingKeys.push(upperKey(claim.key));
      continue;
    }
    if (v.verdict === "SUPPORTED" && tripped) {
      if (input.rerun) unsettled(claim); else voided.push(claim.factId ? { factId: claim.factId } : { contrastId: claim.contrastId });
      continue;
    }
    if (claim.contrastId) {
      const ok = v.verdict === "SUPPORTED";
      contrasts.push({ contrastId: claim.contrastId, teachable: ok, blankFeature: !ok });
      continue;
    }
    const fact = claim.factId ? ctx.facts.get(claim.factId) : undefined;
    if (!fact) { warnings.push(`claim ${claim.key}: fact ${claim.factId ?? "?"} gone — skipped`); continue; }
    if (v.verdict === "SUPPORTED") {
      const { quote, at } = quoteRead(unquote(v.reply.quote), fact, ctx.pages);
      const check = at ? slotCheck(fact, quote, at, ctx.names) : null;
      if (!check?.ok) facts.push(stay(fact.id, "quote_invalid"));
      else if (check.reasons.some((r) => r.code === "table_unconfirmed")) facts.push({ factId: fact.id, status: "figure_pending", verifiedBy: null, verifyQuote: quote, note: "table_unconfirmed" });
      else facts.push({ factId: fact.id, status: "verified", verifiedBy: input.tier, verifyQuote: quote, note: settledToken(fact.note) });
      continue;
    }
    const why = [fieldText(v.reply.missing), fieldText(v.reply.why)].filter(Boolean).join(" — ");
    facts.push({ factId: fact.id, status: "dropped", verifiedBy: null, verifyQuote: null, note: `${v.verdict.toLowerCase()}${why ? `: ${why}` : ""}` });
    if (fact.core && !ctx.repairedUnitIds?.has(fact.unitId)) repairs.add(fact.unitId);
  }
  const statusOf = new Map(facts.map((u) => [u.factId, u.status as string]));
  for (const id of repairs) {
    const unit = ctx.kern && keepsAskableCore(id, ctx.kern, statusOf);
    if (unit) { repairs.delete(id); warnings.push(`Kern „${unit}“ keeps an askable core — no repair build for its dropped core fact`); }
  }

  let rerun: NewTask<VerifierTaskInput> | null = null;
  if (voided.length) {
    const key = taskKey(ctx.task.key, "rerun");
    const again = voided.flatMap((c) => { const f = c.factId ? ctx.facts.get(c.factId) : undefined; return f ? [f] : []; });
    const fresh = makeCanaries(again, {
      seed: key, others: ctx.others, pages: ctx.pages, names: ctx.names, language: ctx.language,
      exclude: { types: passed.map((c) => c.type), factIds: passed.map((c) => c.fromFactId) },
    });
    rerun = {
      key, role: "verifier", tier: "pro", ...(ctx.task.groupKey ? { groupKey: ctx.task.groupKey } : {}),
      priorityClass: ctx.task.priorityClass, priority: ctx.task.priority,
      input: { ...input, tier: "pro", rerun: true, claims: keyedClaims(voided, fresh, key), pages: sortPages([...input.pages, ...fresh.map((c) => ({ sourceId: c.sourceId, page: c.page }))]) },
    };
  }
  return { facts, contrasts, canaries, tripped, rerun, missingKeys, repairUnitIds: [...repairs], warnings };
}
