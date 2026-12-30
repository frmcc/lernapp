// @suite teamupload
// Konzept-Lernen P9h4 knowledge flow: the builder's tier kept through a verdict (SYS-9), own-page transcript waits (SYS-11).
/**
 * Statistics only (root rule 12): Statistik I's lines (Schäfer, lecture 1, pp. 25–27; picture-body pages 10, 23). The
 * harness: tests/team-upload-harness.ts (a throwaway SQLite, no model call). Run 9's evidence: the src comments.
 *
 *   §1 SYS-9, pure: `concept-settle.ts › settledToken`; `concept-verify.ts › reduceVerify` keeps a SUPPORTED fact's
 *      `settled:<tier>` token, nothing else of its note; the real settle → verdict → refill on a deck shaped like run 9's
 *      p19: the builder-T2 fact the settle put on T3 rises into the T2 slot a verify drop freed, nothing else moves; with
 *      the old verdict (note null) the slot stays empty, run 9's „refill: 1 T2 slot(s) stay empty“.
 *   §2 SYS-9 on a database: the verdict the real store writes (`concept-fact-store.ts › applyVerdicts`) keeps the token;
 *      `team-knowledge-settle.ts › refillFreedSlots` raises the fact (its card revision, its T2 row); a second pass writes nothing.
 *   §3 SYS-11, pure: `concept-transcript-deps.ts` — the read group scoped to a page, the pages open transcribers read, the
 *      join's waits (one dep per own picture page, none without one); c1 still on the whole read group.
 *   §4 SYS-11 on a database: the real recount (`concept-team-queue.ts › refreshReadiness`) through run 9's cascade (a part
 *      blocked → re-read groups → a single read): each builder is ready once the transcriber tasks reading ITS pages ended,
 *      one without a picture page at once; c1 waits for the whole read group; an unreadable input holds every scoped dep.
 */
// SECTIONS (grep "    // §"):
//   §1 the builder's tier through a verdict · §2 the refill on a database · §3 transcript deps · §4 the recount on a database
import type { KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import type { NewTask, ReduceContext, RunRecord } from "../src/lib/concepts/concept-team-types";
import type { SettleFact, SettleUnit } from "../src/lib/concepts/concept-settle-types";
import type { VerifierTaskInput, VerifierVerdictReply, VerifyFact, VerifyReduction } from "../src/lib/concepts/concept-verify";
import { T0, check, finish, openWorld } from "./team-upload-harness";

const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const S = "src-stat1";
const page = (n: number, title: string, lines: string[]): KnowledgePage => ({
  sourceId: S, page: n, title, text: [title, ...lines].join("\n"), tableText: "", figureHeavy: false, textless: false, words: lines.join(" ").split(/\s+/).length,
});
/** Statistik I, pp. 25–27 (the slide's bullets one line each). */
const PAGES = [
  page(25, "Variablen in der Psychologie", ["Variable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten betreffen"]),
  page(26, "Variablen in der Psychologie", [
    "kategorial: mehrere Ausprägungen, die verschiedenen Kategorien entsprechen",
    "diskret: endliche Anzahl möglicher Ausprägungen",
    "kontinuierlich/stetig: prinzipiell unendliche Anzahl möglicher Ausprägungen",
  ]),
  page(27, "Variablen in der Psychologie", ["Zwei Möglichkeiten der Beobachtbarkeit von Variablen", "manifest: direkt messbar oder beobachtbar"]),
];
/** One fact as the builder left it: its unit, page, tier, the line it quotes. */
interface Draft { id: string; unitId: string; page: number; type: "definition" | "classification"; tier: "T1" | "T2" | "T3"; subject: string; value: string }
const DRAFTS: Draft[] = [
  { id: "v1", unitId: "u-var", page: 25, type: "definition", tier: "T1", subject: "Variable", value: "Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten betreffen" },
  { id: "a1", unitId: "u-ausp", page: 26, type: "definition", tier: "T2", subject: "kategorial", value: "mehrere Ausprägungen, die verschiedenen Kategorien entsprechen" },
  { id: "a2", unitId: "u-ausp", page: 26, type: "definition", tier: "T2", subject: "diskret", value: "endliche Anzahl möglicher Ausprägungen" },
  { id: "a3", unitId: "u-ausp", page: 26, type: "definition", tier: "T3", subject: "kontinuierlich/stetig", value: "prinzipiell unendliche Anzahl möglicher Ausprägungen" },
  { id: "b1", unitId: "u-beob", page: 27, type: "definition", tier: "T2", subject: "manifest", value: "direkt messbar oder beobachtbar" },
];
const lineOf = (d: Draft) => `${d.subject}: ${d.value}`;
const UNITS: SettleUnit[] = [
  { id: "u-var", kind: "Definition", kern: false, tier: "T1", emphasis: 0, lectureId: "L1", name: "Variable", sourceId: S, pageFrom: 25, pageTo: 25 },
  { id: "u-ausp", kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", name: "Ausprägungen von Variablen", sourceId: S, pageFrom: 26, pageTo: 26 },
  { id: "u-beob", kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", name: "Beobachtbarkeit von Variablen", sourceId: S, pageFrom: 27, pageTo: 27 },
];
const settleFact = (d: Draft, o: Partial<SettleFact> = {}): SettleFact => ({
  id: d.id, unitId: d.unitId, sourceId: S, page: d.page, type: d.type, facet: "definition", tier: d.tier, status: "anchored", note: null, core: false, figure: false,
  figureCap: false, text: lineOf(d), setId: null, slots: { subject: d.subject, relation: ":", value: d.value, keySlot: "subject" }, anchor: lineOf(d), ...o,
});
const verifyFact = (d: Draft, note: string | null): VerifyFact => ({
  id: d.id, unitId: d.unitId, sourceId: S, page: d.page, type: d.type, status: "anchored", risk: false, framed: false, core: false, text: lineOf(d),
  subject: d.subject, relation: ":", value: d.value, qualifier: "", direction: "none", system: null, anchor: lineOf(d), note,
});
const verdict = (key: string, v: string, quote = "-", missing = "-", why = "-"): VerifierVerdictReply => ({ key, verdict: v, quote, missing, why });

async function main() {
  const w = await openWorld("team-knowledge-p9h4");
  const { prisma, mkUser } = w;
  try {
    const { settleTiers, refillTiers, settledToken, settledNote, builderTierOf } = await import("../src/lib/concepts/concept-settle");
    const { reduceVerify } = await import("../src/lib/concepts/concept-verify");
    const { nameLexicon } = await import("../src/lib/concepts/concept-anchor");
    const { lineSpan, pageLines } = await import("../src/lib/concepts/concept-page-lines");
    const { normalizeDe } = await import("../src/lib/concepts/concept-normalize");
    // The line each anchor starts on, as `team-knowledge-settle.ts › settleFactOf` reads it (a tie goes by line order).
    const lineAt = (d: Draft) => lineSpan(normalizeDe(lineOf(d)), pageLines((PAGES.find((p) => p.page === d.page) as KnowledgePage).text).norm)?.[0];
    const { factCapsOf } = await import("../src/lib/concepts/concept-knowledge");
    const { GROUP, depGroup, uploadStart } = await import("../src/lib/concepts/concept-team-dag");
    const deps = await import("../src/lib/concepts/concept-transcript-deps");
    const names = nameLexicon(PAGES, []);
    const caps = { ...factCapsOf(1), t1: 1, t2: 2, t3: 50, t3PerPage: 6, perKernUnit: 6, perUnit: 4, figure: 2 };
    const vctx = (facts: VerifyFact[]) => ({
      task: { key: "verify:settle:0", groupKey: GROUP.verify, priorityClass: 1, priority: 95 }, facts: new Map(facts.map((f) => [f.id, f])), pages: PAGES, names,
      retry: false, others: [], language: "german",
    });
    const input = (ids: string[]): VerifierTaskInput => ({ tier: "flash", rerun: false, mode: "build", unitIds: UNITS.map((u) => u.id), pages: PAGES.map((p) => ({ sourceId: S, page: p.page })),
      claims: ids.map((id, i) => ({ key: `C${i + 1}`, factId: id })) });

    // §1 the builder's tier through a verdict
    console.log("§1 SYS-9: a verdict keeps the builder's tier; the refill raises a builder-T2 fact into a freed T2 slot");
    check("settledToken: the `settled:<tier>` token of a note, else null (a held or dropped note has none; a soft reason beside it is left out)",
      settledToken("settled:T2") === "settled:T2" && settledToken("direction_ambiguous,settled:T1") === "settled:T1" && settledToken("settled:T3,refill") === "settled:T3"
      && settledToken(null) === null && settledToken("cap_held:T2:unit") === null && settledToken("cap:T2") === null && settledToken("table_unconfirmed") === null
      && settledToken("unsettled:T2") === null && builderTierOf("T3", settledToken(settledNote("T2", "direction_ambiguous"))) === "T2");
    const settled = settleTiers(DRAFTS.map((d) => settleFact(d, { line: lineAt(d) })), UNITS, caps);
    const after = DRAFTS.map((d) => { const u = settled.updates.find((x) => x.factId === d.id); return { d, tier: u?.tier ?? d.tier, note: u ? u.note : null }; });
    const at = (id: string) => after.find((x) => x.d.id === id) as (typeof after)[number];
    check("the settle (T2 cap 2): one row per Reader-T2 unit first, ties by line order — „kategorial“ and „manifest“ on T2, „diskret“ (builder T2) to T3 with `settled:T2`, the builder-T3 line on T3",
      at("a1").tier === "T2" && at("b1").tier === "T2" && at("a2").tier === "T3" && at("a2").note === "settled:T2" && at("a3").tier === "T3" && settledToken(at("a3").note) === null
      && at("v1").tier === "T1", after.map((x) => [x.d.id, x.tier, x.note]));
    const verdicts = [verdict("C1", "SUPPORTED", `„${lineOf(DRAFTS[1])}“`), verdict("C2", "SUPPORTED", `„${lineOf(DRAFTS[2])}“`), verdict("C3", "SUPPORTED", `„${lineOf(DRAFTS[3])}“`),
      verdict("C4", "PARTLY", `„${lineOf(DRAFTS[4])}“`, "Beispiele fehlen", "nur teilweise")];
    const claimed = ["a1", "a2", "a3", "b1"];
    const red = reduceVerify(input(claimed), verdicts, vctx(claimed.map((id) => verifyFact(at(id).d, at(id).note))));
    const v = (id: string) => red.facts.find((x) => x.factId === id);
    check("reduceVerify: SUPPORTED with the quote on the page → verified, its note only the settle's token („diskret“: settled:T2); without a token null",
      v("a2")?.status === "verified" && v("a2")?.note === "settled:T2" && v("a1")?.status === "verified" && v("a1")?.note === null && v("a3")?.note === null, red.facts);
    check("…a soft reason beside the token is not kept; a drop keeps its MISSING/WHY and no token",
      reduceVerify(input(["a2"]), [{ ...verdicts[1], key: "C1" }], vctx([verifyFact(at("a2").d, "direction_ambiguous,settled:T2")])).facts[0]?.note === "settled:T2"
      && v("b1")?.status === "dropped" && v("b1")?.note === "partly: Beispiele fehlen — nur teilweise", red.facts);
    const refillOf = (r: Pick<VerifyReduction, "facts">) => {
      const byId = new Map(r.facts.map((u) => [u.factId, u]));
      // `team-knowledge-settle.ts › refillInputOf`: a dropped fact leaves its slot free; every other fact holds it, locked; the verified T3 facts are open.
      const facts = after.flatMap(({ d, tier, note }) => {
        const u = byId.get(d.id);
        if (u?.status === "dropped") return [];
        return [settleFact(d, { tier, status: (u?.status ?? "verified") as SettleFact["status"], note: u ? u.note : note, line: lineAt(d) })];
      });
      const open = new Set(facts.filter((f) => f.status === "verified" && f.tier === "T3").map((f) => f.id));
      return refillTiers(facts, UNITS, caps, open);
    };
    const rise = refillOf(red);
    check("the refill: the T2 slot the drop freed goes to „diskret“ (builder T2, kept through its verdict); the builder-T3 line stays; nothing locked moves; no slot left",
      eq(rise.updates.map((u) => [u.factId, u.tier, u.status]), [["a2", "T2", "verified"]]) && eq(rise.left, { T1: 0, T2: 0 }), rise);
    const old = refillOf({ facts: red.facts.map((u) => (u.status === "verified" ? { ...u, note: null } : u)) });
    check("…with run 9's verdict (note null) the fact reads T3: nothing rises and the T2 slot stays empty", old.updates.length === 0 && eq(old.left, { T1: 0, T2: 1 }), old);

    // §2 the refill on a database
    console.log("§2 SYS-9 on a database: the stored verdict keeps the token, refillFreedSlots raises the fact");
    {
      const { applyVerdicts, commitCardRevision } = await import("../src/lib/concepts/concept-fact-store");
      const { refillFreedSlots } = await import("../src/lib/team/team-knowledge-settle");
      const { uploadState, toVerifyFact, definitionSetsOf } = await import("../src/lib/team/team-code-roles");
      const u = await mkUser();
      const UP = "up-p9h4-refill";
      const lecture = await prisma.conceptLecture.create({ data: { userId: u, uploadId: UP, subjectMain: "Statistik I", title: "Variablen", lane: "team", buildState: "facts" } });
      const source = await prisma.conceptSource.create({ data: {
        userId: u, uploadId: UP, ordinal: 0, name: "statistik1-vl1.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 29, semester: 1, subjectMain: "Statistik I", sha256: "p9h4-refill",
      } });
      for (const p of PAGES) await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId: u, page: p.page, title: p.title, text: p.text, words: p.words } });
      const base = { userId: u, lectureId: lecture.id, semester: 1, subjectMain: "Statistik I", rank: "B", card: "{}", lane: "team", runId: UP, buildState: "pending" };
      const unitIds = new Map<string, string>();
      for (const [i, x] of UNITS.entries()) {
        const row = await prisma.concept.create({ data: { ...base, handle: `K${i + 1}`, name: x.name as string, kind: "Definition", cardKind: "Definition", kern: false, tier: x.tier, pageFrom: x.pageFrom as number, pageTo: x.pageTo as number } });
        unitIds.set(x.id, row.id);
      }
      // The facts as the settle left them (§1's tiers and notes), every one anchored before its verdict; „Variable“ verified earlier.
      const factIds = new Map<string, string>();
      for (const [i, x] of after.entries()) {
        const row = await prisma.conceptFact.create({ data: {
          userId: u, conceptId: unitIds.get(x.d.unitId) as string, lectureId: lecture.id, runId: UP, sourceId: source.id, handle: `F${i + 1}`, type: x.d.type, facet: "definition",
          tier: x.tier, subject: x.d.subject, relation: ":", value: x.d.value, text: lineOf(x.d), anchor: lineOf(x.d), page: x.d.page, match: "exact",
          status: x.d.id === "v1" ? "verified" : "anchored", note: x.note,
        } });
        factIds.set(x.d.id, row.id);
      }
      const run = { id: UP, userId: u, kind: "upload", status: "running", jobId: UP, periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1,
        callCap: 120, callCount: 0, input: { uploadId: UP, kernCap: 2, t1Cap: 1, t2Cap: 2 } } as unknown as RunRecord;
      const s = await uploadState(u, run);
      const lines = definitionSetsOf(s.facts);
      const ids = claimed.map((id) => factIds.get(id) as string);
      const facts = s.facts.filter((f) => ids.includes(f.id)).map((f) => toVerifyFact(f, s.unitById, s.pageByKey, lines));
      const stored = reduceVerify({ ...input([]), claims: ids.map((id, i) => ({ key: `C${i + 1}`, factId: id })) }, verdicts,
        { ...vctx([]), facts: new Map(facts.map((f) => [f.id, f])), pages: s.pages, names: s.names });
      await applyVerdicts(u, "task-verify-0", stored);
      const row = (id: string) => prisma.conceptFact.findUniqueOrThrow({ where: { id: factIds.get(id) as string }, select: { tier: true, status: true, note: true } });
      const a2 = await row("a2");
      check("the verifier reduce over the stored rows writes „diskret“ verified with its note `settled:T2` (run 9's rows held null)", a2.status === "verified" && a2.tier === "T3" && a2.note === "settled:T2", a2);
      for (const id of unitIds.values()) await commitCardRevision(u, id, "build", null, new Date(T0));
      const ctx: ReduceContext = { userId: u, language: "german", now: new Date(T0), run, served: null, taskId: "task-c2", warn: () => {} };
      const first = await refillFreedSlots(ctx, UP);
      const [ra2, ra3, ra1, rb1, rv1] = await Promise.all(["a2", "a3", "a1", "b1", "v1"].map(row));
      const mem = await prisma.conceptMemory.findFirst({ where: { userId: u, unitKind: "fact", unitId: factIds.get("a2") } });
      const revs = await prisma.conceptCardRevision.findMany({ where: { userId: u, conceptId: unitIds.get("u-ausp") }, orderBy: { rev: "asc" } });
      check("refillFreedSlots: „diskret“ rises to T2 (`settled:T2,refill`), no slot left (run 9 warned „1 T2 slot(s) stay empty“)",
        first.refilled === 1 && ra2.tier === "T2" && ra2.status === "verified" && ra2.note === "settled:T2,refill" && first.warnings.length === 0, [first, ra2]);
      check("…its unit gets a card revision (fix, „refill“) whose commit introduces its T2 memory row; the builder-T3 line, the dropped fact and the locked rows stay",
        mem?.tier === "T2" && revs.length === 2 && revs[1].reason === "fix" && revs[1].note === "refill" && ra3.tier === "T3" && rb1.status === "dropped" && ra1.tier === "T2" && rv1.tier === "T1",
        [mem, revs.map((r) => [r.rev, r.reason, r.note]), ra3, rb1, ra1, rv1]);
      const second = await refillFreedSlots({ ...ctx, taskId: "task-c2-again" }, UP);
      check("…a second pass finds the slot filled: no rise, no revision", second.refilled === 0 && second.warnings.length === 0
        && (await prisma.conceptCardRevision.count({ where: { userId: u, conceptId: unitIds.get("u-ausp") } })) === 2, second);
    }

    // §3 transcript deps
    console.log("§3 SYS-11: the read group scoped to a page; a builder waits for its own picture pages only");
    const dep10 = deps.transcriptDep(S, 10);
    check("transcriptDep: the read group scoped to one page; the DAG reads its group, the queue its page back",
      dep10 === `group:read@${S}:10` && depGroup(dep10) === `read@${S}:10` && deps.transcriptScopeOf(depGroup(dep10) as string) === `${S}:10`
      && deps.transcriptScopeOf("read") === null && deps.transcriptScopeOf("build") === null && deps.transcriptScopeOf(`read@${S}`) === null && deps.transcriptScopeOf(`verify@${S}:10`) === null);
    check("pagesBeingRead: the pages of the open transcriber tasks (a reader's range is no page list); an unreadable input → null (every scoped dep waits)",
      eq([...(deps.pagesBeingRead([{ role: "transcriber", input: { sourceId: S, pages: [10, 23] } }, { role: "transcriber", input: { sourceId: S, pages: [23] } },
        { role: "reader", input: { sourceId: S, pages: [1, 29] } }]) ?? [])].sort(), [`${S}:10`, `${S}:23`])
      && deps.pagesBeingRead([{ role: "transcriber", input: {} }]) === null && deps.pagesBeingRead([{ role: "transcriber", input: { sourceId: S, pages: ["10"] } }]) === null
      && deps.pagesBeingRead([]) !== null);
    type BT = NewTask<import("../src/lib/concepts/concept-knowledge").BuilderTaskInput>;
    const builder = (key: string, pages: number[], extra: Partial<BT> = {}): BT => ({
      key, role: "builder", groupKey: GROUP.build, priorityClass: 1, priority: 90, ...extra,
      input: { family: "precision", unitIds: [key], pages: pages.map((p) => ({ sourceId: p > 100 ? "src-other" : S, page: p > 100 ? p - 100 : p })), mode: "units", chunkOrder: 0 },
    });
    const planned = deps.waitForOwnTranscripts([builder("b:a", [9, 10]), builder("b:b", [22, 23, 24]), builder("b:c", [25]), builder("b:d", [10, 23, 10]),
      builder("b:e", [110]), builder("b:f", [23], { deps: ["x:y"] })], [{ sourceId: S, page: 10 }, { sourceId: S, page: 23 }]);
    const depsOf = (key: string) => planned.find((t) => t.key === key)?.deps;
    check("waitForOwnTranscripts: one dep per own picture page — a builder of p9–10 on p10, of p22–24 on p23, of both on both (once each)",
      eq(depsOf("b:a"), [deps.transcriptDep(S, 10)]) && eq(depsOf("b:b"), [deps.transcriptDep(S, 23)]) && eq(depsOf("b:d"), [deps.transcriptDep(S, 10), deps.transcriptDep(S, 23)]),
      planned.map((t) => [t.key, t.deps]));
    check("…a builder without a picture page waits for no transcriber (unchanged); another source's page 10 is not this one's; earlier deps kept",
      depsOf("b:c") === undefined && depsOf("b:e") === undefined && eq(depsOf("b:f"), ["x:y", deps.transcriptDep(S, 23)]));
    const c1 = uploadStart({ uploadId: "up", sources: [{ sourceId: S, pageCount: 29 }] }).find((t) => t.key === "c1");
    check("the first barrier still waits for the whole read group (and the builds)", eq(c1?.deps, ["group:read", "group:build"]));

    // §4 the recount on a database
    console.log("§4 SYS-11 on a database: run 9's cascade through the real recount");
    {
      const q = await import("../src/lib/concepts/concept-team-queue");
      const runs = await import("../src/lib/concepts/concept-team-runs");
      const tr = await import("../src/lib/concepts/concept-transcribe");
      const u = await mkUser();
      const D = "local:test:p9h4:d1";
      const at = (min: number) => new Date(T0 + min * 60_000);
      const claim = (now: Date) => ({ drainerId: D, laneId: "abo:L1", model: "gemini-cli-flash-latest", now, deadlineMs: 4 * 60_000 });
      const mkRun = async (jobId: string, tasks: NewTask[]) => {
        await prisma.backgroundJob.create({ data: { id: jobId, userId: u, type: "concept_team_upload", status: "processing", subjectMain: "Statistik I" } });
        return (await runs.createRun({ userId: u, kind: "upload", jobId, textPages: 29 }, tasks, at(0))).run;
      };
      const row = (runId: string, key: string) => prisma.conceptTask.findUniqueOrThrow({ where: { runId_key: { runId, key } } });
      const record = async (runId: string, key: string) => {
        const t = await row(runId, key);
        return { key: t.key, tier: t.tier as "pro" | "flash" | null, groupKey: t.groupKey, priorityClass: t.priorityClass, priority: t.priority, input: JSON.parse(t.input) };
      };
      // A task ends as the executor ends it: a reduce enqueues its follow-ups, then it is done; a final failure is marked, then its
      // onFailed enqueues (the recount inside enqueueTasks and the executor's own come after both).
      const end = async (runId: string, key: string, now: Date, how: "done" | "failed", followUps: NewTask[] = []) => {
        const t = await row(runId, key);
        if (t.status !== "running") await q.claimTask(t.id, claim(now));
        if (how === "done") { await q.saveParsed(t.id, D, { ok: true }); if (followUps.length) await q.enqueueTasks({ id: runId, userId: u }, followUps, now); }
        await q.finishTask(t.id, { status: how, drainerId: D, now, error: how === "failed" ? "content_block" : undefined });
        if (how === "failed" && followUps.length) await q.enqueueTasks({ id: runId, userId: u }, followUps, now);
        await q.refreshReadiness(runId, now);
      };
      const pending = async (runId: string, keys: string[]) => Object.fromEntries(await Promise.all(keys.map(async (k) => [k, (await row(runId, k)).depsPending])));
      const PICTURE = [10, 12, 23, 25, 27, 28];
      const start = [...uploadStart({ uploadId: "up-p9h4-wait", sources: [{ sourceId: S, pageCount: 29 }] }), ...tr.planTranscribeTasks("up-p9h4-wait", [{ sourceId: S, pages: PICTURE }])];
      const run = await mkRun("up-p9h4-wait", start);
      const part = tr.transcribeKey(S, 0);
      await q.claimTask((await row(run.id, part)).id, claim(at(0)));
      await end(run.id, "reader:0", at(2), "done");
      // The reader join's builders (`team-knowledge-reducers.ts › joinReader`): picture pages 10, 23, 25; a text-only one; a page 30 dep nobody reads.
      const joined = deps.waitForOwnTranscripts([builder("build:precision:0", [9, 10]), builder("build:precision:1", [23]), builder("build:precision:2", [24, 25]),
        builder("build:precision:3", [26])], PICTURE.map((p) => ({ sourceId: S, page: p })));
      await q.enqueueTasks(run, [...joined, builder("build:precision:4", [29], { deps: [deps.transcriptDep(S, 30)] })], at(2));
      const B = ["build:precision:0", "build:precision:1", "build:precision:2", "build:precision:3", "build:precision:4"];
      const p1 = await pending(run.id, [...B, "c1"]);
      check("at the join (the part still read): the text-only builder and the page-30 dep nobody reads are ready; the picture builders wait; c1 on read and build",
        eq(p1, { "build:precision:0": 1, "build:precision:1": 1, "build:precision:2": 1, "build:precision:3": 0, "build:precision:4": 0, c1: 2 }), p1);
      // The part blocked: its pages read again in groups (`concept-transcribe.ts › planRetranscribeTasks`: 10, 12, 23 | 25, 27, 28).
      const groups = tr.planRetranscribeTasks(await record(run.id, part), PICTURE);
      await end(run.id, part, at(4), "failed", groups);
      const p2 = await pending(run.id, B.slice(0, 3));
      check("the part blocked → two re-read groups (enqueued by its onFailed); every picture builder still waits — for its group now",
        groups.length === 2 && eq(groups.map((g) => g.input.pages), [[10, 12, 23], [25, 27, 28]]) && eq(p2, { "build:precision:0": 1, "build:precision:1": 1, "build:precision:2": 1 }), [groups.map((g) => g.key), p2]);
      await end(run.id, groups[1].key, at(6), "done");
      const p3 = await pending(run.id, B.slice(0, 3));
      check("the second group done → the builder of p25 is ready; the builders of p10 and p23 still wait (their group is open)",
        eq(p3, { "build:precision:0": 1, "build:precision:1": 1, "build:precision:2": 0 }), p3);
      const singles = tr.planSinglePageTasks(await record(run.id, groups[0].key), [23], tr.SINGLE_PAGE_REREADS_MAX);
      await end(run.id, groups[0].key, at(8), "done", singles);
      const p4 = await pending(run.id, [...B.slice(0, 2), "c1"]);
      check("the first group done with p23 rejected → a single read of p23 (enqueued by its reduce): the builder of p10 is ready, the builder of p23 waits; c1 too",
        singles.length === 1 && singles[0].key === `${groups[0].key}:p23` && eq(p4, { "build:precision:0": 0, "build:precision:1": 1, c1: 2 }), [singles.map((t) => t.key), p4]);
      await end(run.id, singles[0].key, at(13), "failed");
      const p5 = await pending(run.id, [...B.slice(0, 2), "c1"]);
      check("the single read blocked (its page stays a figure page) → the builder of p23 is ready; c1 now waits only for the builds",
        eq(p5, { "build:precision:0": 0, "build:precision:1": 0, c1: 1 }), p5);

      // An open transcriber whose input names no readable pages: every scoped dep waits until it ends.
      const odd: NewTask = { key: tr.transcribeKey(S, 0), role: "transcriber", groupKey: GROUP.read, priorityClass: 1, priority: 99, input: { uploadId: "up-p9h4-odd" } };
      const run2 = await mkRun("up-p9h4-odd", [odd, builder("build:precision:0", [9, 10], { deps: [deps.transcriptDep(S, 10)] })]);
      await q.claimTask((await row(run2.id, odd.key)).id, claim(at(0)));
      await q.refreshReadiness(run2.id, at(0));
      const held = (await row(run2.id, "build:precision:0")).depsPending;
      await end(run2.id, odd.key, at(3), "done");
      check("an open transcriber with an unreadable input holds a scoped dep (no page let go early); its end releases it",
        held === 1 && (await row(run2.id, "build:precision:0")).depsPending === 0, held);
    }
  } finally {
    await prisma.$disconnect();
  }
  finish("test-team-knowledge-p9h4.ts");
}

main().catch((e) => { console.error(e); process.exit(1); });
