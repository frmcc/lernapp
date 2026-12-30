// @suite teamgrading
// Konzept-Lernen team engine — the graders on a database: micro, deep, audit and appeal reducers (src/lib/team/team-grade-reducers.ts).
/*
 * DB-backed (`prisma db push` into a temp dir, no dotenv, no Turso), a MANUAL clock (D42), an inline
 * scripted generate that answers from what each request shows (element texts, his answers, his
 * reasoning), the REAL drainer and executor on the app's registry with the four grader modules;
 * statistics fixtures (root rule 12). §1 coalesced micro grades stream per answer · §2 a sibling's
 * missing block: requeued alone · §3 a term's equivalence check · §4 a deep pass: code's feedback,
 * the fast-path audit confirmed, depth applied · §3b a TRANSCRIPT is no answer without sketches ·
 * §5 a sure fail: audit disputed, confident error refuted → void · §5b a disputed pass: graded, no
 * memory, no depth, Einspruch kept · §6 PROBLEM → void, item retired · §7 MASTERY „-“ → ungraded,
 * credits back · §8 unparseable, then a failing provider → ungraded · §9 a chain in one call, its
 * missing step via the :r1 (named by the reducer too), still missing → ungraded, both calls refunded · §3c [owner, 2026-10-23] a
 * list graded whole (ONE TYPE list entry, every member an element), its hits the AI's · every scripted reply carries a VERDICT, the
 * grade · §10 appeals: raised by the VERDICT (signal revised, patch staged and re-checked), kept · §11 a stale audit, a
 * chain's settled through its signalled step · §12 no request carries his confidence.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
/** A TeamClock that moves only when told (D42). */
class ManualClock {
  private timers: { id: number; at: number; fn: () => void; every: number | null }[] = [];
  private seq = 0;
  constructor(public t: number) {}
  now = () => this.t;
  sleep = (ms: number) => new Promise<void>((resolve) => { this.add(ms, resolve, null); });
  setInterval = (fn: () => void, ms: number): unknown => this.add(ms, fn, ms);
  clearInterval = (h: unknown) => { this.timers = this.timers.filter((x) => x.id !== h); };
  private add(ms: number, fn: () => void, every: number | null) { this.timers.push({ id: ++this.seq, at: this.t + Math.max(0, ms), fn, every }); return this.seq; }
  step(): boolean {
    if (!this.timers.length) return false;
    const next = this.timers.reduce((a, b) => (b.at < a.at || (b.at === a.at && b.id < a.id) ? b : a));
    this.t = Math.max(this.t, next.at);
    if (next.every) next.at += next.every; else this.timers = this.timers.filter((x) => x !== next);
    next.fn();
    return true;
  }
}
let inFlight = 0;
async function settle() {
  for (let quiet = 0, i = 0; quiet < 6 && i < 200_000; i++) { await new Promise((r) => setImmediate(r)); quiet = inFlight ? 0 : quiet + 1; }
}
async function drive<T>(p: Promise<T>, clock: ManualClock): Promise<T> {
  const s: { done: boolean; v?: T; e?: unknown; failed?: boolean } = { done: false };
  p.then((v) => { s.done = true; s.v = v; }, (e) => { s.done = s.failed = true; s.e = e; });
  const limit = clock.now() + 4 * 3_600_000;
  for (;;) {
    await settle();
    if (s.done) break;
    if (clock.now() > limit || !clock.step()) throw new Error("drive: the clock ran out");
  }
  if (s.failed) throw s.e;
  return s.v as T;
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-grading-test-"));
  const dbUrl = `file:${path.join(dir, "grading.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "CONCEPT_TEAM_FAKE_FILE", "VAPID_PRIVATE_KEY"]) delete process.env[k];
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
      query: { $allModels: { async $allOperations({ args, query }) { inFlight++; try { return await query(args); } finally { inFlight--; } } } },
    });
    const { prisma } = await import("../src/lib/db");
    const { ROLE_STATIC, TEAM_ROLES } = await import("../src/lib/concepts/concept-team-contract");
    const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
    const { TEAM_ROLE_MODULES, notBuiltModule } = await import("../src/lib/team/team-registry");
    const { microIO, deepIO, auditIO, appealIO } = await import("../src/lib/grading/team-grade-io");
    const { microReducer, deepReducer, auditReducer, appealReducer, settleStaleAudits, AUDIT_MAX_WAIT_MS } = await import("../src/lib/team/team-grade-reducers");
    const { readTask } = await import("../src/lib/concepts/concept-team-queue");
    const { readRun } = await import("../src/lib/concepts/concept-team-runs");
    const att = await import("../src/lib/concepts/concept-attempts");
    const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
    const { GRADE_REFUND_ACTION } = await import("../src/lib/concepts/concept-sweeps");
    const { goodAnswerBullets } = await import("../src/lib/grading/feedback-parse");
    type Req = import("../src/lib/concepts/study-views").AttemptRequest;
    type Secret = import("../src/lib/concepts/concept-item-types").ItemSecret;
    type TeamGenerate = import("../src/lib/concepts/concept-team-types").TeamGenerate;
    type Registry = import("../src/lib/concepts/concept-team-types").TeamRoleRegistry;

    // The app's registry with this phase's graders; the follow-ups' roles fail at once without a call.
    const REG = {
      ...TEAM_ROLE_MODULES,
      grader_micro: { role: "grader_micro", ...microIO, ...microReducer }, grader_deep: { role: "grader_deep", ...deepIO, ...deepReducer },
      grader_audit: { role: "grader_audit", ...auditIO, ...auditReducer }, appeal: { role: "appeal", ...appealIO, ...appealReducer },
      item_check: notBuiltModule("item_check"), verifier: notBuiltModule("verifier"), resolve: notBuiltModule("resolve"),
    } as Registry;
    const ROLE_OF = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    const NOW = new Date("2026-10-14T08:00:00Z");
    const TODAY = studyDayNumber(NOW);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    let seq = 0;

    // §0 the world: one lecture on dispersion and regression, its pages, cards, items and a Runde
    const PAGES: Record<number, string> = {
      3: "Die Standardabweichung ist die Wurzel aus der Varianz.\nDie Standardabweichung hat dieselbe Einheit wie die Messwerte.",
      5: "Der Standardfehler ist die Streuung des Mittelwerts über viele Stichproben.",
      7: "Extremwerte liegen bei einer zweiten Messung näher am Mittelwert.\nRegression zur Mitte entsteht durch Messfehler.",
      9: "Ein Deckeneffekt entsteht, wenn die Skala nach oben ausgeschöpft ist.",
    };
    async function world(tag: string) {
      const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
      await prisma.appConfig.create({ data: { userId, language: "german", conceptEngine: "team" } });
      const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, ...MOD, title: "Streuung und Regression", summary: "Streuungsmaße und Regression zur Mitte.", notation: "SD, SE", lane: "team", status: "ready" } });
      const source = await prisma.conceptSource.create({ data: { userId, uploadId: `up-${tag}`, ordinal: 1, name: "vl5.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 10, semester: 3, subjectMain: MOD.subjectMain, sha256: tag } });
      for (const [page, text] of Object.entries(PAGES)) await prisma.conceptSourcePage.create({ data: { userId, sourceId: source.id, page: Number(page), title: `Folie ${page}`, text } });
      const concept = (name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
        data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", cardRev: 1, ...extra },
      });
      const fact = (conceptId: string, subject: string, value: string, anchor: string, page: number) => prisma.conceptFact.create({
        data: { userId, conceptId, lectureId: lecture.id, moduleCode: "M5", sourceId: source.id, handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1",
          subject, value, text: `${subject}: ${value}`, anchor, page, status: "verified", verifiedBy: "pro" },
      });
      const card = (c: { id: string; name: string; cardKind: string | null; kern: boolean }, factIds: string[]) => prisma.conceptCardRevision.create({
        data: { userId, conceptId: c.id, rev: 1, cardKind: c.cardKind ?? "Definition", reason: "build", card: JSON.stringify({
          v: 2, rev: 1, kind: c.cardKind ?? "Definition", name: c.name, tier: "T1", kern: c.kern, facets: [{ facet: "definition", factIds }], empty: [], sets: [], contrasts: [], pages: [],
          pending: { figure: [], unverified: [] }, seeAlso: [] }) },
      });
      const item = (family: string, text: string, secret: Secret, targets: object, extra: Record<string, unknown> = {}) => prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, family, lane: ["deep", "chain"].includes(family) ? "depth" : "breadth", text, secret: JSON.stringify(secret), cardRev: 1,
          targets: JSON.stringify({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...targets }), dedupeKey: `k${++seq}`, status: "live", ...extra },
      });
      const memory = (conceptId: string, unitKind: string, unitId: string) => prisma.conceptMemory.create({
        data: { userId, conceptId, lectureId: lecture.id, ...MOD, unitKind, unitId, tier: "T1", phase: "review", stability: 4, reps: 2, lastReviewAt: new Date(NOW.getTime() - 6 * 86_400_000) },
      });
      const runde = (key: string, itemIds: string[]) => prisma.conceptRunde.create({
        data: { userId, key, mode: "study", semester: MOD.semester, subjectMain: MOD.subjectMain, studyDay: TODAY, startedAt: NOW, queue: JSON.stringify(itemIds), items: JSON.stringify(itemIds.map((itemId) => ({
          itemId, unitKind: null, unitId: null, planKind: "review", criterion: 1, formKey: "forward", minutes: 1, exp: 0, nonPromoting: false, examFormat: false }))) },
      });
      return { userId, lecture, concept, fact, card, item, memory, runde };
    }
    const el = (id: string, text: string, factIds: string[], core: boolean, kind = "fact") => ({ id, text, factIds, core, kind: kind as "fact" });
    const eqJ = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const req = (itemId: string, x: Partial<Req> = {}): Req => ({ itemId, clientAttemptId: `c${++seq}`, confidence: null, guessed: false, dontKnow: false, answerMs: 30_000, ...x });
    const record = async (userId: string, rundeId: string, r: Req) => {
      const res = await att.recordAttempt(userId, rundeId, r, NOW);
      if (!res.ok) throw new Error(`refused: ${res.error}`);
      return res.response.attempt.id;
    };
    const attempt = (id: string) => prisma.conceptAttempt.findUniqueOrThrow({ where: { id } });
    const tasksOf = (userId: string) => prisma.conceptTask.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });

    /* the scripted grader: replies from what each request shows */
    const blocks = (text: string, name: string) => [...text.matchAll(new RegExp(`===${name}_START===\\n([\\s\\S]*?)\\n===${name}_END===`, "g"))].map((m) => m[1]);
    const qOf = (b: string) => /^Q: (Q\d+)/m.exec(b)?.[1] ?? "";
    const shownEls = (b: string) => [...b.matchAll(/^- (E\d+)(?: \[[^\]]*\])?(?: [a-z_ ]+)?: (.+?)(?: \(„.*)?$/gm)].map((m) => ({ id: m[1], text: m[2] }));
    const answers = (text: string) => new Map(blocks(text, "ANSWER").map((b) => [qOf(b), b.replace(/^Q: Q\d+\n/, "").trim()]));
    /** `echo`: the block comes back even when a :r1 does not ask it (a partial retry reply). */
    type DeepScript = { marks: [string, string][]; rest: string; audit?: { marks?: [string, string][]; rest?: string }; skipOnce?: boolean; echo?: boolean };
    const MICRO = new Map<string, string | null>();
    /** Answers whose block a SHARED call leaves out; alone they are graded with this body. */
    const ALONE = new Map<string, string>();
    const DEEP = new Map<string, DeepScript>();
    const APPEAL = new Map<string, string>();
    const calls: { role: string; key: string; text: string; retry: boolean }[] = [];
    let failWith: string | null = null;
    const markFor = (script: [string, string][], text: string) => script.find(([prefix]) => text.startsWith(prefix))?.[1] ?? "absent";
    const gen: TeamGenerate = async (call) => {
      await call.throwIfCancelled();
      const role = ROLE_OF.get(call.stepLabel) ?? "?";
      const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
      const retry = /^FORMAT: /m.test(text);
      calls.push({ role, key: "", text, retry });
      call.onSpend(5);
      if (failWith) throw new Error(failWith);
      const ans = answers(text);
      if (role === "grader_micro") {
        const items = blocks(text, "ANSWER_ITEM");
        return { text: items.flatMap((b) => {
          const a = ans.get(qOf(b)) ?? "", body = items.length === 1 && ALONE.has(a) ? ALONE.get(a) : MICRO.get(a);
          return body ? [`===GRADE_START===\nQ: ${qOf(b)}\n${body}\n===GRADE_END===`] : [];
        }).join("\n"), served: null };
      }
      if (role === "grader_deep" || role === "grader_audit") {
        const asked = retry ? (/: ((?:Q\d+(?:, )?)+)\./.exec(text)?.[1] ?? "").split(", ") : null;
        return { text: blocks(text, "STEP").flatMap((b) => {
          const q = qOf(b), s = DEEP.get(ans.get(q) ?? "");
          if (!s || (asked && !asked.includes(q) && !s.echo)) return [];
          if (!asked && s.skipOnce && role === "grader_deep") { s.skipOnce = false; return []; }
          const marks = role === "grader_audit" ? s.audit?.marks ?? s.marks : s.marks, rest = role === "grader_audit" ? s.audit?.rest ?? s.rest : s.rest;
          return [`===ASSESSMENT_START===\nQ: ${q}\nTRANSCRIPT: -\n${shownEls(b).map((e) => `${e.id}: ${markFor(marks, e.text)}`).join("\n")}\n${rest}\n===ASSESSMENT_END===`];
        }).join("\n") || "Ich kann das nicht bewerten.", served: null };
      }
      if (role === "appeal") return { text: `===APPEAL_START===\n${APPEAL.get(blocks(text, "ARGUMENT")[0] ?? "") ?? "VERDICT: keep"}\n===APPEAL_END===`, served: null };
      throw new Error(`no script for ${role}`);
    };
    const drainOpts = { registry: REG, lanes: async () => lanesFor([]), modelConfig: async () => ({ defaultModel: "gemini-pro-latest", stepModels: {} }), benched: () => false, rekick: async () => false };
    const drainAll = async (userId: string) => { const clock = new ManualClock(NOW.getTime()); await drive(runDrainSlice(userId, clock, gen, drainOpts), clock); };
    const rest = (o: { recall: number; op: string; mastery: string; gap?: string; retry?: string; problem?: string; feedback?: string }) => [
      `RECALL: ${o.recall}`, `OP: ${o.op}`, "OP_WHY: -", `CORE_GAP: ${o.gap ?? "no"}`, "CONFUSED_WITH: -", "CONTRADICTS_PAGE: -", `PROBLEM: ${o.problem ?? "no"}`, "POINTS: -",
      `VERDICT: ${o.op === "pass" && o.recall === 2 ? "pass" : "fail"}`, `MASTERY: ${o.mastery}`, "NEXT_FOCUS: Messfehler und Extremwerte verbinden.", `RETRY: ${o.retry ?? "-"}`,
      `FEEDBACK:\n${o.feedback ?? `- Geschätzte Beherrschung dieser Aufgabe: ${o.mastery} %\n- Was eine gute Antwort zeigen müsste:\n  - erfundener Punkt\n- Was der Student gut gemacht hat:\n  - klar\n- Fehlende, vage oder falsche Bestandteile:\n  - -\n- Fachliches Feedback an den Studenten:\n  - Lies das Lehrbuch von Bortz.\n  - Extremwerte liegen bei einer zweiten Messung näher am Mittelwert (S. 7).`}`,
    ].join("\n");

    const w = await world("grading");
    const { userId } = w;
    const sd = await w.concept("Standardabweichung");
    const se = await w.concept("Standardfehler");
    const vr = await w.concept("Varianz");
    const reg = await w.concept("Regression zur Mitte", { cardKind: "Theory", kern: true, depthFull: true, depth: 3, depthPasses: 0 });
    const ceil = await w.concept("Deckeneffekt", { cardKind: "Theory" });
    await prisma.conceptEdge.create({ data: { userId, fromId: se.id, toId: sd.id, type: "CONFUSED_WITH", basis: "reasoning", feature: "Streuung der Einzelwerte statt der Mittelwerte", status: "active", origin: "reader" } });
    await prisma.conceptEdge.create({ data: { userId, fromId: reg.id, toId: ceil.id, type: "CONFUSED_WITH", basis: "reasoning", feature: "Skala ausgeschöpft", status: "active", origin: "reader" } });
    const fSd = await w.fact(sd.id, "Standardabweichung", "Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz.", 3);
    const fUnit = await w.fact(sd.id, "Standardabweichung", "dieselbe Einheit wie die Messwerte", "Die Standardabweichung hat dieselbe Einheit wie die Messwerte.", 3);
    const fSe = await w.fact(se.id, "Standardfehler", "Streuung des Mittelwerts über viele Stichproben", "Der Standardfehler ist die Streuung des Mittelwerts über viele Stichproben.", 5);
    const fReg1 = await w.fact(reg.id, "Regression zur Mitte", "Extremwerte liegen bei einer zweiten Messung näher am Mittelwert", "Extremwerte liegen bei einer zweiten Messung näher am Mittelwert.", 7);
    const fReg2 = await w.fact(reg.id, "Regression zur Mitte", "entsteht durch Messfehler", "Regression zur Mitte entsteht durch Messfehler.", 7);
    const fCeil = await w.fact(ceil.id, "Deckeneffekt", "Skala nach oben ausgeschöpft", "Ein Deckeneffekt entsteht, wenn die Skala nach oben ausgeschöpft ist.", 9);
    await w.card(sd, [fSd.id, fUnit.id]); await w.card(se, [fSe.id]); await w.card(reg, [fReg1.id, fReg2.id]); await w.card(ceil, [fCeil.id]);
    for (const f of [fSd, fUnit, fSe]) await w.memory(f.conceptId, "fact", f.id);
    await w.memory(reg.id, "core", reg.id);
    const fwd = (c: { id: string; name: string }, elements: ReturnType<typeof el>[], f: { id: string }) =>
      w.item("forward_cue", `${c.name} — was ist das? Ein Satz.`, { family: "forward_cue", elements }, { facts: [f.id], primary: { kind: "fact", id: f.id } }, { conceptId: c.id });
    const vignette = (text: string, extra: Record<string, unknown> = {}) => w.item("deep", text, { family: "deep", ruleOut: ceil.id, elements: [
      el("E1", "Extremwerte liegen bei der zweiten Messung näher am Mittelwert", [fReg1.id], true), el("E2", "entsteht durch Messfehler", [fReg2.id], true),
      el("E3", "Regression zur Mitte", [], true, "assign"), el("E4", "schließt den Deckeneffekt aus: die Skala ist nicht ausgeschöpft", [], true, "rule_out"),
    ] }, { cores: [reg.id], primary: { kind: "core", id: reg.id } }, { conceptId: reg.id, depth: 3, form: "vignette", operation: "vignette", cardKind: "Theory", ...extra });
    const GOOD = "Die schwächsten Schüler verbessern sich, weil Extremwerte bei einer zweiten Messung näher am Mittelwert liegen. Das ist Regression zur Mitte, sie entsteht durch Messfehler. Kein Deckeneffekt: die Skala ist nicht ausgeschöpft.";
    const PASS_MARKS: [string, string][] = [["Extremwerte", `present | "Extremwerte bei einer zweiten Messung näher am Mittelwert liegen"`], ["entsteht", `present | "sie entsteht durch Messfehler"`],
      ["Regression", `present | "Das ist Regression zur Mitte"`], ["schließt", `present | "Kein Deckeneffekt: die Skala ist nicht ausgeschöpft"`]];

    // §1 coalesced micro grades
    console.log("§1 coalesced micro grades stream per answer");
    const iSd = await fwd(sd, [el("E1", "Die SD ist die Wurzel aus der Varianz", [fSd.id], true), el("E2", "Sie hat dieselbe Einheit wie die Messwerte", [fUnit.id], false)], fSd);
    const iSe = await fwd(se, [el("E1", "Der SE ist die Streuung des Mittelwerts über viele Stichproben", [fSe.id], true)], fSe);
    const iVr = await fwd(vr, [el("E1", "Die Varianz ist die mittlere quadrierte Abweichung", [], true)], fSd);
    const iSt = await w.item("statement", "Die Standardabweichung ist die Varianz geteilt durch n.", { family: "statement", verdict: "false", factId: fSd.id, mutation: "number_other",
      correction: { text: "Die Standardabweichung ist die Wurzel aus der Varianz.", factIds: [fSd.id] }, elements: [el("E1", "Die SD ist die Wurzel aus der Varianz", [fSd.id], true)] },
    { facts: [fSd.id], primary: { kind: "fact", id: fSd.id } }, { conceptId: sd.id });
    const r1 = await w.runde("r1", [iSd.id, iSe.id, iVr.id, iSt.id]);
    MICRO.set("Die SD ist die Wurzel aus der Varianz.", `E1: present | "Wurzel aus der Varianz"\nE2: absent\nVERDICT: correct\nCONFUSION: -\nNOTE: Dir fehlt: Sie hat dieselbe Einheit wie die Messwerte.`);
    MICRO.set("Der SE ist die Streuung der Einzelwerte.", `E1: wrong | "die Streuung der Einzelwerte"\nVERDICT: wrong\nCONFUSION: Standardabweichung | "die Streuung der Einzelwerte"\nNOTE: Super gemacht! Lies Kapitel 3 im Buch.`);
    MICRO.set("Die Varianz misst die Streuung.", `E1: present | "mittlere quadrierte Abweichung"\nVERDICT: partial\nCONFUSION: -\nNOTE: -`);
    MICRO.set("Stimmt nicht. weil die SD die Wurzel aus der Varianz ist", `E1: present | "die SD die Wurzel aus der Varianz ist"\nVERDICT: correct\nCONFUSION: -\nNOTE: -`);
    const aSd = await record(userId, r1.id, req(iSd.id, { text: "Die SD ist die Wurzel aus der Varianz.", guessed: true }));
    const aSe = await record(userId, r1.id, req(iSe.id, { text: "Der SE ist die Streuung der Einzelwerte." }));
    const aVr = await record(userId, r1.id, req(iVr.id, { text: "Die Varianz misst die Streuung." }));
    const aSt = await record(userId, r1.id, req(iSt.id, { verdict: false, reason: "weil die SD die Wurzel aus der Varianz ist" }));
    check("four answers stored pending, one grader_micro task each", (await tasksOf(userId)).filter((t) => t.role === "grader_micro").length === 4 && (await attempt(aSe)).status === "pending");
    await drainAll(userId);
    const micro = calls.filter((c) => c.role === "grader_micro");
    check("ONE flash call serves all four (coalesced, D19)", micro.length === 1 && (micro[0].text.match(/===ANSWER_START===/g) ?? []).length === 4, micro.length);
    const [gSd, gSe, gVr, gSt] = await Promise.all([aSd, aSe, aVr, aSt].map(attempt));
    check("VERDICT correct (an extra element absent) → correct; its NOTE in the elements' words kept", gSd.verdict === "correct" && gSd.grader === "micro" && gSd.feedback === "Dir fehlt: Sie hat dieselbe Einheit wie die Messwerte.");
    check("VERDICT wrong; the CONFUSION partner kept by id; a NOTE with new words dropped", gSe.verdict === "wrong" && gSe.confusedWith === sd.id && gSe.feedback === "");
    check("a quote not in his answer is no verified mark (absent), but the VERDICT decides: partial", gVr.verdict === "partial" && JSON.parse(gVr.elements ?? "[]")[0]?.mark === "absent");
    check("a statement: his tap and reason judged together, the VERDICT correct", gSt.verdict === "correct");
    check("every grade signalled once (memory) and its ReviewLog row written", [gSd, gSe, gVr, gSt].every((a) => a.status === "graded" && a.signalSentAt !== null)
      && (await prisma.reviewLog.count({ where: { userId, id: `cl_${w.lecture.id}_${TODAY}` } })) === 1);
    const q1 = JSON.parse((await prisma.conceptRunde.findUniqueOrThrow({ where: { id: r1.id } })).queue) as string[];
    check("a quick miss re-enters this Runde when its grade lands (O13)", q1.includes(iSe.id) && !q1.includes(iSt.id), q1);

    // §2 a sibling's missing block
    console.log("§2 a coalesced sibling without its block is requeued alone");
    const i2a = await fwd(sd, [el("E1", "Die SD ist die Wurzel aus der Varianz", [fSd.id], true)], fSd);
    const i2b = await fwd(se, [el("E1", "Der SE ist die Streuung des Mittelwerts über viele Stichproben", [fSe.id], true)], fSe);
    const r2 = await w.runde("r2", [i2a.id, i2b.id]);
    MICRO.set("Wurzel aus der Varianz, genau.", `E1: present | "Wurzel aus der Varianz"\nVERDICT: correct\nCONFUSION: -\nNOTE: -`);
    MICRO.set("Streuung des Mittelwerts über viele Stichproben", null);
    ALONE.set("Streuung des Mittelwerts über viele Stichproben", `E1: present | "Streuung des Mittelwerts über viele Stichproben"\nVERDICT: correct\nCONFUSION: -\nNOTE: -`);
    const a2a = await record(userId, r2.id, req(i2a.id, { text: "Wurzel aus der Varianz, genau." }));
    const a2b = await record(userId, r2.id, req(i2b.id, { text: "Streuung des Mittelwerts über viele Stichproben" }));
    const before2 = calls.length;
    await drainAll(userId);
    const own = calls.slice(before2).filter((c) => c.role === "grader_micro");
    check("the shared call graded one; the sibling without its block went back alone (no :r1)", own.length === 2 && (own[0].text.match(/===ANSWER_ITEM_START===/g) ?? []).length === 2
      && (own[1].text.match(/===ANSWER_ITEM_START===/g) ?? []).length === 1 && !(await tasksOf(userId)).some((t) => t.key.endsWith(":r1")), own.length);
    check("… and its own call graded it", (await attempt(a2a)).verdict === "correct" && (await attempt(a2b)).verdict === "correct");

    // §3 a term
    console.log("§3 a term the key's model form named");
    const iRc = await w.item("reverse_cue", "Wie heißt die Wurzel aus der Varianz?", { family: "reverse_cue", key: { label: "Standardabweichung", ownerId: fSd.id, slotType: "term",
      accept: [{ form: "Standardabweichung", origin: "key" }], pending: ["Wurzelstreuung"] } }, { facts: [fSd.id], primary: { kind: "fact", id: fSd.id } }, { conceptId: sd.id });
    const r3 = await w.runde("r3", [iRc.id]);
    MICRO.set("Wurzelstreuung", `E1: present | "Wurzelstreuung"\nVERDICT: correct\nCONFUSION: -\nNOTE: -`);
    MICRO.set("Standardabweichung", `E1: present | "Standardabweichung"\nVERDICT: correct\nCONFUSION: -\nNOTE: -`);
    const aRc = await record(userId, r3.id, req(iRc.id, { text: "Wurzelstreuung" }));
    const aKey = await record(userId, (await w.runde("r3e", [iRc.id])).id, req(iRc.id, { text: "Standardabweichung" }));
    await drainAll(userId);
    const eqOf = async (id: string) => (await tasksOf(userId)).find((t) => t.key === `chk:eq:${id}`), eqTask = await eqOf(aRc);
    check("a present term → correct (micro), and its ONE equivalence check is queued (never ACCEPT on the grade alone)", (await attempt(aRc)).verdict === "correct" && !!eqTask && eqTask.role === "item_check");
    check("[owner, 2026-10-23] the key itself: the AI's too (correct), but no equivalence call — code matched it already", (await attempt(aKey)).grader === "micro" && (await attempt(aKey)).verdict === "correct" && !(await eqOf(aKey)));

    // §3c a list graded whole
    console.log("§3c [owner, 2026-10-23] a list goes to the micro-grader whole: ONE TYPE list entry, every member an element, its hits the AI's");
    const PHASES = ["Planungsphase", "Erhebungsphase", "Auswertungsphase"];
    const iSet = await w.item("set_recall", "Nenne die drei Phasen einer Studie in der richtigen Reihenfolge.", { family: "set_recall", ordered: true,
      members: PHASES.map((label, i) => ({ label, accept: [{ form: label, origin: "key" as const }], position: i + 1, factId: null })) }, {}, { conceptId: sd.id });
    // one Runde each: an item whose answer is still being graded takes no second answer there ([review 10-24], `recordAttempt`)
    const [r3c, r3c2, r3c3] = await Promise.all(["r3c", "r3c2", "r3c3"].map((k) => w.runde(k, [iSet.id])));
    const list = (marks: string[], verdict: string) => `${marks.map((m, i) => `E${i + 1}: ${m}`).join("\n")}\nVERDICT: ${verdict}\nCONFUSION: -\nNOTE: -`;
    MICRO.set("Planungsphase\nDatensammlungsphase\nAuswertungsphase", list([`present | "Planungsphase"`, `present | "Datensammlungsphase"`, `present | "Auswertungsphase"`], "correct"));
    MICRO.set("Planungsphase\nErhebungsphase\nErgebnisphase", list([`present | "Planungsphase"`, `present | "Erhebungsphase"`, "absent"], "partial"));
    const aNear = await record(userId, r3c.id, req(iSet.id, { members: ["Planungsphase", "Datensammlungsphase", "Auswertungsphase"] }));
    const aMiss = await record(userId, r3c2.id, req(iSet.id, { members: ["Planungsphase", "Erhebungsphase", "Ergebnisphase"] }));
    const pend = await attempt(aNear), task3c = (await tasksOf(userId)).find((t) => t.key === `gr:${aNear}`);
    check("a list pending with code's grade beside (partial), its grader_micro task TYPE list",
      pend.status === "pending" && JSON.parse(pend.codeResult ?? "{}").verdict === "partial" && !!task3c && JSON.parse(task3c.input).type === "list", [pend.status, task3c?.input]);
    const before3c = calls.length;
    await drainAll(userId);
    const sent = calls.slice(before3c).filter((c) => c.role === "grader_micro").map((c) => c.text).join("\n");
    const [gNear, gMiss] = await Promise.all([aNear, aMiss].map(attempt));
    check("ONE entry per list (TYPE list, ORDERED yes), every member an element in order, his lines as written; VERDICT correct → correct 3/3",
      (sent.match(/TYPE: list/g) ?? []).length === 2 && /ORDERED: yes/.test(sent) && /- E1 core: Planungsphase\n- E2 core: Erhebungsphase\n- E3 core: Auswertungsphase/.test(sent)
      && gNear.grader === "micro" && gNear.verdict === "correct" && eqJ(JSON.parse(gNear.codeResult ?? "{}").hits, [true, true, true]), [gNear.verdict, gNear.codeResult]);
    check("…VERDICT partial → partial, the AI's hits stored for the weak members", gMiss.verdict === "partial" && eqJ(JSON.parse(gMiss.codeResult ?? "{}").hits, [true, true, false]), [gMiss.verdict, gMiss.codeResult]);
    MICRO.set("Planungsphase\nErhebungsstadium\nAnalyse der Daten", list([`present | "Planungsphase"`, `present | "Erhebungsstadium"`, `present | "Analyse aller Daten"`], "correct"));
    const aLoose = await record(userId, r3c3.id, req(iSet.id, { members: ["Planungsphase", "Erhebungsstadium", "Analyse der Daten"] }));
    await drainAll(userId);
    const gL = await attempt(aLoose);
    check("…code's „falsch“ (1 of 3) is only a hint: VERDICT correct → correct; a present mark whose quote code did not find still hits on a correct VERDICT",
      gL.verdict === "correct"
      && eqJ(JSON.parse(gL.codeResult ?? "{}").hits, [true, true, true]) && JSON.parse(gL.elements ?? "[]")[2]?.verified === false, [gL.verdict, gL.codeResult]);

    // §3b a transcript without sketches
    console.log("§3b a TRANSCRIPT is no answer when his answer had no sketch (K-R4)");
    const iTr = await fwd(se, [el("E1", "Der SE ist die Streuung des Mittelwerts über viele Stichproben", [fSe.id], true)], fSe);
    const r3b = await w.runde("r3b", [iTr.id]);
    MICRO.set("weiß nicht genau, irgendwas mit Streuung", `TRANSCRIPT: Der SE ist die Streuung des Mittelwerts über viele Stichproben.\nE1: present | "die Streuung des Mittelwerts über viele Stichproben"\nVERDICT: wrong\nCONFUSION: -\nNOTE: -`);
    const aTr = await record(userId, r3b.id, req(iTr.id, { text: "weiß nicht genau, irgendwas mit Streuung" }));
    await drainAll(userId);
    const gTr = await attempt(aTr);
    check("a quote that stands only in the model's TRANSCRIPT credits nothing on a text answer (unverified), no transcript kept; VERDICT wrong",
      gTr.verdict === "wrong" && JSON.parse(gTr.elements ?? "[]")[0]?.verified === false && JSON.parse(gTr.answerPayload ?? "{}").grade?.transcript === null, gTr.elements);

    // §4 a deep pass, the fast-path audit
    console.log("§4 a deep pass: code's feedback, the fast-path audit confirmed, the depth applied");
    const iDeep = await vignette("Nach einem Förderkurs verbessern sich die schwächsten Schüler am stärksten. Erkläre den Befund.");
    const r4 = await w.runde("r4", [iDeep.id]);
    DEEP.set(GOOD, { marks: PASS_MARKS, rest: rest({ recall: 2, op: "pass", mastery: "93" }) });
    const aDeep = await record(userId, r4.id, req(iDeep.id, { text: GOOD, confidence: "sure" }));
    const lapsesBefore = (await prisma.conceptMemory.findFirstOrThrow({ where: { unitId: reg.id } })).lapses;
    await drainAll(userId);
    const g4 = await attempt(aDeep);
    check("pass: RECALL 2, OP pass, the assignment decided by code, MASTERY shown ≥ 80", g4.verdict === "pass" && g4.recall === 2 && g4.op === "pass" && g4.mastery === 93
      && JSON.parse(g4.elements ?? "[]").every((m: { verified: boolean }) => m.verified));
    check("code's good-answer lines (fact texts, S. 7); an off-page „Fachliches Feedback“ line dropped, an on-page one kept",
      (g4.feedback ?? "").includes("Regression zur Mitte: entsteht durch Messfehler (S. 7)") && !(g4.feedback ?? "").includes("erfundener Punkt")
      && !(g4.feedback ?? "").includes("Bortz") && (g4.feedback ?? "").includes("näher am Mittelwert (S. 7)"), g4.feedback);
    check("the fast-path pass was audited (100 %) and the audit confirmed it", g4.audit === "confirmed" && calls.filter((c) => c.role === "grader_audit").length === 1);
    const cReg = await prisma.concept.findUniqueOrThrow({ where: { id: reg.id } });
    check("the deferred depth update applied after the audit: ≥ 90 counts as both passes → depth 4", g4.depthAppliedAt !== null && cReg.depth === 4, { depth: cReg.depth, passes: cReg.depthPasses });
    check("memory moved at the primary grade (no lapse on a pass)", (await prisma.conceptMemory.findFirstOrThrow({ where: { unitId: reg.id } })).lapses === lapsesBefore);
    check("feedback-parse's goodAnswerBullets reads code's lines", goodAnswerBullets(g4.feedback ?? "").join(" | ") === [
      "Regression zur Mitte: Extremwerte liegen bei einer zweiten Messung näher am Mittelwert (S. 7)", "Regression zur Mitte: entsteht durch Messfehler (S. 7)", "Regression zur Mitte",
      "schließt den Deckeneffekt aus: die Skala ist nicht ausgeschöpft"].join(" | "), goodAnswerBullets(g4.feedback ?? ""));
    await prisma.appConfig.update({ where: { userId }, data: { language: "english" } });
    const iEn = await vignette("After a training course the weakest pupils improve most. Explain the finding.");
    const rEn = await w.runde("r4en", [iEn.id]);
    const EN = "Extremwerte liegen bei einer zweiten Messung näher am Mittelwert — Regression zur Mitte, sie entsteht durch Messfehler; kein Deckeneffekt: die Skala ist nicht ausgeschöpft.";
    DEEP.set(EN, { marks: PASS_MARKS.map(([k, m]) => [k, k === "schließt" ? `present | "kein Deckeneffekt: die Skala ist nicht ausgeschöpft"` : k === "Regression" ? `present | "Regression zur Mitte"`
      : k === "Extremwerte" ? `present | "Extremwerte liegen bei einer zweiten Messung näher am Mittelwert"` : m]),
      rest: rest({ recall: 2, op: "pass", mastery: "84", feedback: "- Estimated mastery of this task: 84 %\n- What a good answer would need to demonstrate:\n  - made up\n- What the student did well:\n  - clear\n- Missing, vague, or wrong components:\n  - -\n- Subject-matter feedback to the student:\n  - -" }) });
    const aEn = await record(userId, rEn.id, req(iEn.id, { text: EN, confidence: "unsure" }));
    await drainAll(userId);
    await prisma.appConfig.update({ where: { userId }, data: { language: "german" } });
    const gEn = await attempt(aEn);
    check("English: the card's labels stay English, the mastery line code's, goodAnswerBullets reads code's lines", (gEn.feedback ?? "").startsWith("- Estimated mastery of this task: 84 %")
      && goodAnswerBullets(gEn.feedback ?? "")[0] === "Regression zur Mitte: Extremwerte liegen bei einer zweiten Messung näher am Mittelwert (p. 7)", gEn.feedback);

    // §5 a sure fail, audit disputed
    console.log("§5 a sure fail: audit disputed → void; its confident error refuted");
    const iFail = await vignette("Ein Test misst am Ende fast nur Höchstwerte. Was liegt vor?", { depth: 3 });
    const r5 = await w.runde("r5", [iFail.id]);
    const BAD = "Das ist Regression zur Mitte, weil alle an die Decke stoßen.";
    DEEP.set(BAD, { marks: [["Regression", `wrong | "Das ist Regression zur Mitte"`]], rest: rest({ recall: 0, op: "fail", mastery: "20", retry: "Schreib auf, woran du den Fall erkennst." }),
      audit: { marks: PASS_MARKS.map(([k]) => [k, `present | "Das ist Regression zur Mitte"`]), rest: rest({ recall: 2, op: "pass", mastery: "85" }) } });
    const aFail = await record(userId, r5.id, req(iFail.id, { text: BAD, confidence: "sure" }));
    const lapses5 = (await prisma.conceptMemory.findFirstOrThrow({ where: { unitId: reg.id } })).lapses;
    await drainAll(userId);
    const g5 = await attempt(aFail);
    check("the audit disagreed → disputed, no lapse on a coin flip (K-D7)", g5.audit === "disputed" && g5.errorRoute === null
      && (await prisma.conceptMemory.findFirstOrThrow({ where: { unitId: reg.id } })).lapses === lapses5);
    check("its confident error refuted (book §5.3.8): the attempt void, the item suspended", g5.confidentError === "refuted" && g5.status === "void"
      && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: iFail.id } })).status === "suspended");
    check("the fail brought its RETRY item (code's check, no core value)", !!(await prisma.conceptItem.findFirst({ where: { userId, dedupeKey: `retry:${aFail}` } })));

    // §5b a disputed pass
    console.log("§5b a disputed pass: graded, void for memory and depth, the Einspruch kept");
    const iDisp = await vignette("Warum schneiden Spitzenreiter beim zweiten Test schwächer ab?", { depth: 4 });
    const r5b = await w.runde("r5b", [iDisp.id]);
    const DISP = "Extremwerte liegen bei einer zweiten Messung näher am Mittelwert: Regression zur Mitte, sie entsteht durch Messfehler. Kein Deckeneffekt: die Skala ist nicht ausgeschöpft.";
    DEEP.set(DISP, { marks: PASS_MARKS.map(([k, m]) => [k, k === "Extremwerte" ? `present | "Extremwerte liegen bei einer zweiten Messung näher am Mittelwert"` : k === "Regression" ? `present | "Regression zur Mitte"` : m]),
      rest: rest({ recall: 2, op: "pass", mastery: "93" }), audit: { marks: [], rest: rest({ recall: 0, op: "fail", mastery: "30" }) } });
    const memBefore = await prisma.conceptMemory.findFirstOrThrow({ where: { unitId: reg.id } });
    const depthBefore = await prisma.concept.findUniqueOrThrow({ where: { id: reg.id } });
    const aDisp = await record(userId, r5b.id, req(iDisp.id, { text: DISP, confidence: "unsure" }));
    await drainAll(userId);
    const g5b = await attempt(aDisp);
    const memAfter = await prisma.conceptMemory.findFirstOrThrow({ where: { unitId: reg.id } });
    const depthAfter = await prisma.concept.findUniqueOrThrow({ where: { id: reg.id } });
    check("the pass's audit disagreed → disputed; the answer stays graded (its card: „Zweitbewertung weicht ab — zählt nicht“)", g5b.audit === "disputed" && g5b.status === "graded" && g5b.verdict === "pass", g5b);
    check("void for memory and depth: the unit's review undone, the depth dial untouched", memAfter.reps === memBefore.reps && memAfter.stability === memBefore.stability
      && depthAfter.depth === depthBefore.depth && depthAfter.depthPasses === depthBefore.depthPasses, { memBefore: [memBefore.reps, memBefore.stability], memAfter: [memAfter.reps, memAfter.stability], d: [depthBefore.depthPasses, depthAfter.depthPasses] });
    const tapDisp = await att.requestAppeal(userId, aDisp, "Die Zweitbewertung hat meine Antwort nicht gelesen.", NOW);
    check("the disputed grade keeps its Einspruch (book §5.3.7)", tapDisp.ok, tapDisp);

    // §6 PROBLEM
    console.log("§6 PROBLEM yes → void, the item retired");
    const iProb = await vignette("Warum ist die Regression zur Mitte hier ein Deckeneffekt?");
    const r6 = await w.runde("r6", [iProb.id]);
    DEEP.set("Die Frage ist widersprüchlich.", { marks: [], rest: rest({ recall: 0, op: "fail", mastery: "0", problem: "yes — die Aufgabe verrät die Antwort" }) });
    const aProb = await record(userId, r6.id, req(iProb.id, { text: "Die Frage ist widersprüchlich." }));
    await drainAll(userId);
    const g6 = await attempt(aProb);
    check("void, never signalled; the item retired with the reason", g6.status === "void" && g6.problem === true && g6.signalSentAt === null
      && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: iProb.id } })).status === "retired");

    // §7 MASTERY „-“
    console.log("§7 MASTERY „-“ → ungraded, the call's credits back");
    const iDash = await vignette("Beschreibe die Regression zur Mitte an einem eigenen Beispiel.");
    const r7 = await w.runde("r7", [iDash.id]);
    DEEP.set("siehe Skizze", { marks: [], rest: rest({ recall: 0, op: "fail", mastery: "- (Skizze unleserlich)" }) });
    const aDash = await record(userId, r7.id, req(iDash.id, { text: "siehe Skizze" }));
    const refundsBefore = await prisma.tokenUsageLog.count({ where: { userId, action: GRADE_REFUND_ACTION } });
    await drainAll(userId);
    check("ungraded (stored, never counted, one tap re-queues it), never signalled", (await attempt(aDash)).status === "ungraded" && (await attempt(aDash)).signalSentAt === null);
    check("its credits refunded once", (await prisma.tokenUsageLog.count({ where: { userId, action: GRADE_REFUND_ACTION } })) === refundsBefore + 1);

    // §8 unparseable, a failing provider
    console.log("§8 an unparseable reply, a failing provider → ungraded");
    const iJunk = await vignette("Erkläre die Regression zur Mitte.");
    const r8 = await w.runde("r8", [iJunk.id]);
    const aJunk = await record(userId, r8.id, req(iJunk.id, { text: "keine Ahnung was das ist" }));
    await drainAll(userId);
    check("no ASSESSMENT after the format reminder, through every attempt → failed, the answer ungraded", (await attempt(aJunk)).status === "ungraded"
      && (await tasksOf(userId)).find((t) => t.key === `gr:${aJunk}`)?.status === "failed" && calls.some((c) => c.role === "grader_deep" && /FORMAT: .*alle \(vollständige Antwort\)/.test(c.text)));
    const aRe = await att.regradeAttempt(userId, aJunk, NOW);
    failWith = "payload not CLI-servable: file too large";
    await drainAll(userId);
    failWith = null;
    check("a regrade that meets a permanent provider failure leaves it ungraded again", aRe.ok && (await attempt(aJunk)).status === "ungraded");

    // §9 a chain
    console.log("§9 a chain: one call for its steps, a missing step via the :r1");
    const study = await w.concept("Stichprobenplanung", { cardKind: "Study", kern: true, depth: 3 });
    await w.card(study, [fSe.id]);
    await w.memory(study.id, "core", study.id);
    const iChain = await w.item("chain", "Planung einer Studie", { family: "chain", steps: [
      { id: "S1", text: "Welche Größe gibt die Genauigkeit des Mittelwerts an?", elements: [el("E1", "der Standardfehler", [fSe.id], true)] },
      { id: "S2", text: "Was geschieht mit ihr bei größerem n?", elements: [el("E1", "sie sinkt", [], true, "reasoning")] },
    ] }, { cores: [study.id], primary: { kind: "core", id: study.id } }, { conceptId: study.id, depth: 3, form: "chain", cardKind: "Study" });
    const r9 = await w.runde("r9", [iChain.id]);
    DEEP.set("der Standardfehler", { marks: [["der Standardfehler", `present | "der Standardfehler"`]], rest: rest({ recall: 2, op: "pass", mastery: "88" }) });
    DEEP.set("sie sinkt mit Wurzel n", { marks: [["sie sinkt", `present | "sie sinkt mit Wurzel n"`]], rest: rest({ recall: 2, op: "pass", mastery: "84" }), skipOnce: true });
    const c1 = await record(userId, r9.id, req(iChain.id, { stepId: "S1", text: "der Standardfehler", confidence: "unsure" }));
    const c2 = await record(userId, r9.id, req(iChain.id, { stepId: "S2", text: "sie sinkt mit Wurzel n", confidence: "unsure" }));
    await drainAll(userId);
    const chainTasks = (await tasksOf(userId)).filter((t) => t.key.startsWith(`gr:${c2}`));
    check("ONE grade task after the last step; its missing step asked once by the :r1", chainTasks.length === 2 && chainTasks.some((t) => t.key === `gr:${c2}:r1`), chainTasks.map((t) => t.key));
    const [s1, s2] = await Promise.all([c1, c2].map(attempt));
    check("every step graded with the chain's verdict; only its last step signalled", s1.status === "graded" && s2.verdict === "pass" && s1.verdict === "pass" && s2.signalSentAt !== null && s1.signalSentAt === null);
    check("the chain's marks are step-qualified; its card names each step", JSON.parse(s2.elements ?? "[]").map((m: { id: string }) => m.id).join(",") === "S1:E1,S2:E1" && (s2.feedback ?? "").includes("Schritt 2:"));
    // A reduce-only pass (the executor names no :r1 there) still asks the missing step: the reducer names it.
    const r9b = await w.runde("r9b", [iChain.id]);
    DEEP.set("der Standardfehler, klar", { marks: [["der Standardfehler", `present | "der Standardfehler"`]], rest: rest({ recall: 2, op: "pass", mastery: "88" }), echo: true });
    const c3 = await record(userId, r9b.id, req(iChain.id, { stepId: "S1", text: "der Standardfehler, klar", confidence: "unsure" }));
    const c4 = await record(userId, r9b.id, req(iChain.id, { stepId: "S2", text: "keine Ahnung mehr", confidence: "unsure" }));
    const g9 = (await tasksOf(userId)).find((t) => t.key === `gr:${c4}`)!;
    const t9 = (await readTask(g9.id))!;
    const direct = await deepReducer.reduce({ userId, language: "german", now: NOW, run: (await readRun(g9.runId))!, served: null, taskId: g9.id, warn: () => {} }, t9 as never,
      { assessments: [{ q: "Q1", marks: [{ id: "E1", mark: "present", quote: "der Standardfehler" }], recall: 2, op: "pass", mastery: 88, coreGap: null, contradictions: [], confusedWith: null,
        problem: null, retry: null, transcript: null, feedback: "", nextFocus: null, points: null }] } as never);
    check("a reply missing a step: the reducer itself names the one :r1 with that step (so a reduce-only pass never strands the answers)",
      direct.followUps.length === 1 && direct.followUps[0].key === `gr:${c4}:r1` && JSON.stringify((direct.followUps[0].input as { onlyKeys?: string[] }).onlyKeys) === JSON.stringify(["Q2"])
      && (await attempt(c4)).status === "pending", direct.followUps.map((f) => f.key));
    const refunds9 = await prisma.tokenUsageLog.count({ where: { userId, action: GRADE_REFUND_ACTION } });
    await drainAll(userId);
    check("a step still missing after the :r1 → every step ungraded, the grade call AND its :r1 refunded, once each",
      (await attempt(c3)).status === "ungraded" && (await attempt(c4)).status === "ungraded" && (await prisma.tokenUsageLog.count({ where: { userId, action: GRADE_REFUND_ACTION } })) === refunds9 + 2
      && (await prisma.conceptTask.findMany({ where: { userId, key: { in: [`gr:${c4}`, `gr:${c4}:r1`] } } })).every((t) => t.credits === 0));

    // §10 appeals
    console.log("§10 appeals: raised on verified quotes, kept on a claim");
    const iAp = await vignette("Warum verbessern sich die schwächsten Schüler nach dem Kurs am stärksten?");
    const r10 = await w.runde("r10", [iAp.id]);
    const AP = "Extremwerte liegen bei einer zweiten Messung näher am Mittelwert. Regression zur Mitte, sie entsteht durch Messfehler. Kein Deckeneffekt: die Skala ist nicht ausgeschöpft.";
    DEEP.set(AP, { marks: PASS_MARKS.filter(([k]) => k !== "entsteht" && k !== "Regression").concat([["Regression", `present | "Regression zur Mitte"`]]), rest: rest({ recall: 1, op: "pass", mastery: "70" }) });
    const aAp = await record(userId, r10.id, req(iAp.id, { text: AP, confidence: "unsure" }));
    await drainAll(userId);
    check("the primary grade: VERDICT fail", (await attempt(aAp)).verdict === "fail");
    const ARG = "Ich habe doch geschrieben, dass sie durch Messfehler entsteht.";
    APPEAL.set(ARG, [`VERDICT: raise`, `E1: present | "Extremwerte liegen bei einer zweiten Messung näher am Mittelwert"`, `E2: present | "sie entsteht durch Messfehler"`, `E3: present | "Regression zur Mitte"`,
      `E4: present | "Kein Deckeneffekt: die Skala ist nicht ausgeschöpft"`, "PAGE_SUPPORT: -", "CARD_WRONG: yes", "PATCH:",
      `- F1 | TEXT: Regression zur Mitte: Extremwerte liegen bei 3 Messungen näher am Mittelwert | ANCHOR: "Extremwerte liegen bei einer zweiten Messung näher am Mittelwert." [S. 7]`,
      "NOTE: Deine Antwort nennt die Messfehler. Wir sind stolz auf dich."].join("\n"));
    const tap = await att.requestAppeal(userId, aAp, ARG, NOW);
    await drainAll(userId);
    const g10 = await attempt(aAp);
    const note = JSON.parse(g10.appealNote ?? "{}") as { reason?: string; before?: number; after?: number };
    check("raised: the appeal's VERDICT → pass, MASTERY across the line", tap.ok && g10.appeal === "raised" && g10.verdict === "pass" && note.before === 70 && note.after === 80, note);
    check("a NOTE with words off the card is replaced by code's line", note.reason?.startsWith("Einspruch geprüft: Die Bewertung steigt.") === true, note.reason);
    const apTasks = (await tasksOf(userId)).filter((t) => t.key === `verify:patch:${aAp}` || t.key === `resolve:${aAp}`);
    const apClaims = JSON.parse(apTasks.find((t) => t.role === "verifier")?.input ?? "{}").claims as { key: string; factId: string }[] | undefined;
    const stagedFix = await prisma.conceptFact.findFirst({ where: { refinesId: fReg1.id, note: `appeal:${aAp}` } });
    check("CARD_WRONG with a PATCH → ONE pro re-check of the patched fact under C1, then resolve; a patch whose anchor does not carry its text („3 Messungen“: number_missing) is never staged",
      apTasks.length === 2 && apClaims?.length === 1 && apClaims[0].factId === fReg1.id && apClaims[0].key === "C1" && !stagedFix, apClaims);
    const iKeep = await fwd(sd, [el("E1", "Die SD ist die Wurzel aus der Varianz", [fSd.id], true)], fSd);
    const r11 = await w.runde("r11", [iKeep.id]);
    MICRO.set("Sie misst die Streuung.", `E1: absent\nVERDICT: wrong\nCONFUSION: -\nNOTE: -`);
    const aKeep = await record(userId, r11.id, req(iKeep.id, { text: "Sie misst die Streuung." }));
    await drainAll(userId);
    const ARG2 = "Ich meinte natürlich die Wurzel aus der Varianz.";
    APPEAL.set(ARG2, [`VERDICT: keep`, `E1: present | "die Wurzel aus der Varianz"`, "PAGE_SUPPORT: -", "CARD_WRONG: no", "PATCH: -", "NOTE: -"].join("\n"));
    await att.requestAppeal(userId, aKeep, ARG2, NOW);
    await drainAll(userId);
    check("kept: VERDICT keep changes nothing, its re-mark (a quote not in his answer) neither", (await attempt(aKeep)).appeal === "kept" && (await attempt(aKeep)).verdict === "wrong");

    // §11 a stale audit
    console.log("§11 an audit absent after 24 h → a plain single pass");
    const iStale = await vignette("Wie erklärst du den Rückgang der Spitzenwerte?", { depth: 4 });
    const aStale = (await prisma.conceptAttempt.create({ data: {
      userId, itemId: iStale.id, clientAttemptId: "stale-1", studyDay: TODAY - 2, submittedAt: new Date(NOW.getTime() - 50 * 3_600_000), status: "graded", grader: "deep", verdict: "pass",
      recall: 2, op: "pass", mastery: 86, audit: "pending", gradedAt: new Date(NOW.getTime() - 49 * 3_600_000), signalSentAt: new Date(NOW.getTime() - 49 * 3_600_000),
    } })).id;
    check("nothing settles before 24 h", (await settleStaleAudits(userId, new Date(NOW.getTime() - 49 * 3_600_000 + AUDIT_MAX_WAIT_MS - 60_000))) === 0);
    check("after 24 h: audit none, the deferred depth update applied", (await settleStaleAudits(userId, NOW)) === 1 && (await attempt(aStale)).audit === "none" && (await attempt(aStale)).depthAppliedAt !== null);
    // A chain: every step pending, only the last one signalled (its confident-error gate sits there);
    // the first step comes first in row order, and must never settle the grade without a signal.
    const r11c = await w.runde("r11c", [iChain.id]);
    const stale = (stepId: string, n: number, extra: Record<string, unknown>) => prisma.conceptAttempt.create({ data: {
      userId, itemId: iChain.id, rundeId: r11c.id, stepId, clientAttemptId: `stale-c${n}`, studyDay: TODAY - 2, submittedAt: new Date(NOW.getTime() - (52 - n) * 3_600_000), status: "graded", grader: "deep",
      verdict: "fail", recall: 0, op: "fail", mastery: 30, audit: "pending", confidence: "sure", gradedAt: new Date(NOW.getTime() - 49 * 3_600_000), ...extra,
    } });
    const st1 = (await stale("S1", 1, {})).id;
    const st2 = (await stale("S2", 2, { confidentError: "checking", signalSentAt: new Date(NOW.getTime() - 49 * 3_600_000) })).id;
    check("a stale chain audit settles once, through its signalled last step: the depth update applied there, its gate dropped (no), every step none",
      (await settleStaleAudits(userId, NOW)) === 1 && (await attempt(st2)).depthAppliedAt !== null && (await attempt(st2)).confidentError === "no"
      && (await attempt(st1)).audit === "none" && (await attempt(st2)).audit === "none", [await attempt(st1), await attempt(st2)].map((a) => [a.audit, a.confidentError, a.depthAppliedAt]));

    // §12 confidence
    console.log("§12 no request carries his confidence");
    const CONF = /\b(sure|unsure|guess|geraten|unsicher|sicher|confidence|Konfidenz)\b/i;
    const leaked = calls.filter((c) => CONF.test(c.text));
    check(`none of ${calls.length} grading calls names his confidence (answers were given „sicher“ and „geraten“)`, calls.length > 10 && leaked.length === 0, leaked.map((c) => CONF.exec(c.text)?.[0]));
  } finally {
    await (await import("../src/lib/db")).prisma.$disconnect().catch(() => undefined);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nteamgrading: all checks passed");
  process.exit(0);
}, (err: unknown) => { console.error(err instanceof Error ? err.stack : err); process.exit(1); });
