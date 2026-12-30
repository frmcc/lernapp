/**
 * The harness of suite conceptmock's end-to-end file (tests/test-concept-mock-3.ts): a
 * throwaway SQLite (`prisma db push`), no dotenv, no Turso, no model call; a client that counts every database call in
 * flight (so a MANUAL clock moves only when they have settled, D42), counts one watched account's calls per model and can
 * fail one model's calls for one account (a heal that throws); his statistics module „Statistik II“ as one world; and the
 * inline script of every model call a Probeklausur makes, answering from what each request shows — the holdout author per
 * family (the wordings tests/test-concept-mock-5.ts shows passing every check), the blind item check, the micro grade, the
 * deep grade and its audit. Statistics only (root rule 12).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TeamGenerate } from "../src/lib/concepts/concept-team-types";
import { ManualClock } from "./team-upload-harness";

const tally = { failures: 0 };
export function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { tally.failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
/** The suite's end: its failures, then exit. */
export function finish(file: string): never {
  if (tally.failures) { console.error(`\n${tally.failures} check(s) failed`); process.exit(1); }
  console.log(`\nconceptmock (${file}): all checks passed`);
  process.exit(0);
}
export const js = (x: unknown) => JSON.stringify(x);
export const HOUR = 3_600_000;

/* ── the database ─────────────────────────────────────────────────────────────────────────── */

let inFlight = 0;
/** The watched account's calls per model ("ConceptMock.create"), and the model calls that throw for one account. */
export const probe: { watch: string; counts: Map<string, number>; fail: { userId: string; model: string; operation: string; where?: Record<string, unknown> }[] } = {
  watch: "", counts: new Map(), fail: [],
};
const userOf = (args: unknown): unknown => (args as { where?: { userId?: unknown }; data?: { userId?: unknown } } | undefined)?.where?.userId
  ?? (args as { data?: { userId?: unknown } } | undefined)?.data?.userId;

/** The database and the modules' client (DATABASE_URL set before `src/lib/db.ts` loads); `close` removes it. */
export async function openMockWorld(tag: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`));
  const dbUrl = `file:${path.join(dir, "mock.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN"]) delete process.env[k];
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
  (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          inFlight++;
          try {
            const user = userOf(args);
            if (probe.watch && user === probe.watch) probe.counts.set(`${model}.${operation}`, (probe.counts.get(`${model}.${operation}`) ?? 0) + 1);
            if (probe.fail.some((f) => user === f.userId && model === f.model && operation === f.operation
              && Object.entries(f.where ?? {}).every(([k, v]) => (args as { where?: Record<string, unknown> }).where?.[k] === v))) throw new Error(`probe: ${model}.${operation} fails`);
            return await query(args);
          } finally { inFlight--; }
        },
      },
    },
  });
  const { prisma } = await import("../src/lib/db");
  return { prisma, close: async () => { await prisma.$disconnect().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); } };
}

/** Until no database call has been in flight for a few event-loop turns. */
async function settle() {
  for (let quiet = 0, i = 0; quiet < 6 && i < 200_000; i++) {
    await new Promise((r) => setImmediate(r));
    quiet = inFlight ? 0 : quiet + 1;
  }
}
/** Advance the manual clock timer by timer until `p` settles. */
export async function drive<T>(p: Promise<T>, clock: ManualClock): Promise<T> {
  const s: { done: boolean; v?: T; e?: unknown; failed?: boolean } = { done: false };
  p.then((v) => { s.done = true; s.v = v; }, (e) => { s.done = s.failed = true; s.e = e; });
  const limit = clock.now() + 4 * HOUR;
  for (;;) {
    await settle();
    if (s.done) break;
    if (clock.now() > limit || !clock.step()) throw new Error("drive: the clock ran out");
  }
  if (s.failed) throw s.e;
  return s.v as T;
}
/** One drain slice of his on the app's registry and one Abo lane, from `t` on a manual clock. */
export async function drainAt(userId: string, t: Date, gen: TeamGenerate) {
  const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
  const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
  const clock = new ManualClock(t.getTime());
  return drive(runDrainSlice(userId, clock, gen, {
    registry: TEAM_ROLE_MODULES, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
    modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
  }), clock);
}

/* ── the world: „Statistik II“ ────────────────────────────────────────────────────────────── */

export const SUBJ = "Statistik II", DERIVED = "S:statistik-ii";
export const SCALES = ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"];
const SCALE_VALUES = ["Kategorien ohne Rangordnung", "Rangordnung ohne gleiche Abstände", "gleiche Abstände ohne natürlichen Nullpunkt", "gleiche Abstände mit natürlichem Nullpunkt"];
const F = {
  range: ["Spannweite", "ist", "die Differenz zwischen Maximum und Minimum"], sd: ["Standardabweichung", "ist", "die Wurzel aus der Varianz"],
  cov: ["Kovarianz", "beschreibt", "das gemeinsame Streuen zweier Variablen"], var: ["Varianz", "ist", "die mittlere quadrierte Abweichung vom Mittelwert"],
  med: ["Median", "ist", "der mittlere Wert der geordneten Messreihe"], mode: ["Modus", "ist", "der häufigste Wert einer Verteilung"],
  seDef: ["Standardfehler", "ist", "die Streuung der Stichprobenmittelwerte um den Populationsmittelwert"], seN: ["Standardfehler", "sinkt mit", "wachsendem Stichprobenumfang"],
} as const;
const anchor = (sub: string, rel: string, val: string) => `${sub.startsWith("Standardf") ? "Der" : "Die"} ${sub} ${rel} ${val}.`;

/**
 * His module on study day `today` (Sunday off, German, engine team granted): an exam on `examDay`; a ladder lecture whose
 * tracked concept „Standardfehler“ (Stufe 3, both dates on today + 4) has an open question — a deck read adopts it as a
 * Kern and twins the question — with two verified facts and a CONFUSED_WITH partner; a team lecture with Spannweite and
 * Standardabweichung (T1) and Kovarianz (T2, sweep-only), a later one with Varianz (T1) and the ordered list Skalenniveaus
 * (T2, sweep-only), plus two siblings without a unit; a never-exposed live single choice on Spannweite and an exposed one
 * on Varianz. Module code: the derived key.
 */
export async function seedModule(prisma: Awaited<ReturnType<typeof openMockWorld>>["prisma"], o: { email: string; today: number; examDay: number }) {
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR);
  const { today } = o;
  let seq = 0;
  const userId = (await prisma.user.create({ data: { email: o.email } })).id;
  await prisma.appConfig.create({ data: { userId, language: "german", conceptsOverride: true, conceptEngine: "team", conceptCalendar: js({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
  const exam = await prisma.exam.create({ data: { userId, semester: 1, subjectMain: SUBJ, date: berlinDateOfDay(o.examDay) } });
  const base = { userId, semester: 1, subjectMain: SUBJ, moduleCode: DERIVED };
  const lecture = async (title: string, day: number, lane: string, lines: string[]) => {
    const l = await prisma.conceptLecture.create({ data: { ...base, uploadId: `up-${++seq}`, title, summary: `${title}.`, lane, buildState: lane === "team" ? "ready" : "", createdAt: at(day) } });
    const source = await prisma.conceptSource.create({ data: { userId, uploadId: l.uploadId, ordinal: 0, name: `vl${seq}.pdf`, mimeType: "application/pdf", format: "pdf", pageCount: 4, semester: 1, subjectMain: SUBJ, sha256: `${userId}${seq}` } });
    await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId, page: 3, title, text: [title, ...lines].join("\n"), words: 80 } });
    return { ...l, sourceId: source.id };
  };
  const L0 = await lecture("Stichprobenkennwerte", today - 16, "ladder", [anchor(...F.seDef), anchor(...F.seN)]);
  const L1 = await lecture("Streuungsmaße", today - 14, "team", [anchor(...F.range), anchor(...F.sd), anchor(...F.cov)]);
  const L2 = await lecture("Varianz und Skalen", today - 7, "team", [anchor(...F.var), anchor(...F.med), anchor(...F.mode), `Skalenniveaus: ${SCALES.map((n, i) => `${i + 1}. ${n}`).join(" ")}`]);
  const concept = (l: { id: string }, name: string) => prisma.concept.create({
    data: { ...base, lectureId: l.id, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", buildState: "built" } });
  const fact = (c: { id: string }, l: { id: string; sourceId: string }, [subject, relation, value]: readonly string[], x: Record<string, unknown> = {}) => prisma.conceptFact.create({
    data: { userId, conceptId: c.id, lectureId: l.id, moduleCode: DERIVED, sourceId: l.sourceId, handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1",
      subject, relation, value, keySlot: "subject", text: `${subject} ${relation} ${value}`, anchor: anchor(subject, relation, value), page: 3, match: "exact", status: "verified", verifiedBy: "flash", ...x } });
  const memory = (conceptId: string, l: { id: string }, unitKind: string, unitId: string, tier: string) => prisma.conceptMemory.create({
    data: { ...base, lectureId: l.id, conceptId, unitKind, unitId, tier, ...(tier === "T1"
      ? { phase: "review", stability: 6, reps: 3, lastReviewAt: at(today - 4), lastCorrect: true, ladderDueDate: berlinDateOfDay(today + 3), nextReviewDate: berlinDateOfDay(today + 3) }
      : { sweepOnly: true }) } });
  const se = await prisma.concept.create({ data: { ...base, lectureId: L0.id, handle: "K1", name: "Standardfehler", rank: "A", kind: "Definition", cardKind: "Construct", tracked: true,
    trackedReason: "rank", level: 3, lastGradedAt: at(today - 10, 18), ladderDueDate: berlinDateOfDay(today + 4), nextReviewDate: berlinDateOfDay(today + 4),
    card: js({ v: 1, definition: "Standardfehler: die Streuung der Stichprobenmittelwerte.", evidence: ["Folie 3"], plans: ["-", "-", "-", "-", "-"] }) } });
  const question = await prisma.conceptQuestion.create({ data: { userId, conceptId: se.id, lectureId: L0.id, cycle: 1, level: 3, operation: "application",
    text: "Erkläre an einem Beispiel, warum große Stichproben genauere Mittelwerte liefern.", expected: js(["Der Standardfehler sinkt mit wachsendem Stichprobenumfang."]) } });
  const [cRange, cSd, cCov, cVar, cSk] = [await concept(L1, "Spannweite"), await concept(L1, "Standardabweichung"), await concept(L1, "Kovarianz"), await concept(L2, "Varianz"), await concept(L2, "Skalenniveaus")];
  const fRange = await fact(cRange, L1, F.range), fSd = await fact(cSd, L1, F.sd, { accept: js([{ form: "Standardabweichung", origin: "key" }]) });
  const fCov = await fact(cCov, L1, F.cov, { tier: "T2" }), fVar = await fact(cVar, L2, F.var);
  await fact(await concept(L2, "Median"), L2, F.med);   // siblings in the lecture (no unit of their own): a single choice's candidates
  await fact(await concept(L2, "Modus"), L2, F.mode);
  await fact(se, L0, F.seDef);
  await fact(se, L0, F.seN, { type: "direction", facet: "direction", keySlot: "value", direction: "down" });
  await prisma.conceptEdge.create({ data: { userId, fromId: se.id, toId: cSd.id, type: "CONFUSED_WITH", basis: "reasoning", feature: "Streuung der Mittelwerte statt der Einzelwerte", status: "active", origin: "reader" } });
  const set = await prisma.conceptFactSet.create({ data: { userId, conceptId: cSk.id, lectureId: L2.id, handle: "S1", name: "Skalenniveaus", ordered: true, size: 4, status: "complete", page: 3, anchor: "Skalenniveaus" } });
  for (const [i, name] of SCALES.entries()) {
    await fact(cSk, L2, [name, "ist", SCALE_VALUES[i]], { anchor: `${i + 1}. ${name}`, type: "sequence", facet: "properties", tier: "T2", setId: set.id, setPos: i + 1, accept: js([{ form: name, origin: "key" }]) });
  }
  await memory(cRange.id, L1, "fact", fRange.id, "T1");
  await memory(cSd.id, L1, "fact", fSd.id, "T1");
  await memory(cCov.id, L1, "fact", fCov.id, "T2");
  await memory(cVar.id, L2, "fact", fVar.id, "T1");
  await memory(cSk.id, L2, "set", set.id, "T2");
  const sc = (c: { id: string; lectureId: string }, f: { id: string }, label: string, other: string, exposures: number) => prisma.conceptItem.create({
    data: { ...base, lectureId: c.lectureId, conceptId: c.id, family: "single_choice", lane: "breadth", text: `Welcher Kennwert ist gemeint? (${++seq})`, status: "live", exposures,
      secret: js({ family: "single_choice", factId: f.id, options: [{ text: label, correct: true, source: "fact", candidateId: null, factIds: [f.id], mutation: null, whyWrong: null },
        { text: other, correct: false, source: "mutation", candidateId: "m1", factIds: [f.id], mutation: "term_swap", whyWrong: null }] }),
      targets: js({ facts: [f.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: f.id } }), dedupeKey: `c:sc:${f.id}:${seq}`, authorRole: "author_closed" } });
  const poolSc = await sc(cRange, fRange, "Spannweite", "Quartilsabstand", 0);
  const seenSc = await sc(cVar, fVar, "Varianz", "Standardabweichung", 1);
  return { userId, exam, at, L0, L1, L2, se, question, fRange, fSd, fCov, fVar, set, poolSc, seenSc };
}

/* ── the script ───────────────────────────────────────────────────────────────────────────── */

const blocks = (text: string, name: string) => [...text.matchAll(new RegExp(`===${name}_START===\\n([\\s\\S]*?)\\n===${name}_END===`, "g"))].map((m) => m[1]);
/** A block's fields (a field runs on over the lines that follow it). */
function fieldsOf(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  let label = "";
  for (const l of body.split("\n")) {
    const f = /^([A-Z_]+):\s?(.*)$/.exec(l);
    if (f) { label = f[1]; out[label] = f[2]; } else if (label) out[label] += `\n${l}`;
  }
  return out;
}
const marked = (name: string, fields: string[]) => [`===${name}_START===`, ...fields, `===${name}_END===`].join("\n");
/** The F key a request gives the fact whose text starts with `text` (a FACTS line or a card's bullet). */
const factKey = (request: string, text: string) => new RegExp(`(F\\d+)(?:: | · S\\. \\d+\\] )${text}`).exec(request)?.[1] ?? "F?";
const VIGNETTE = "Zwei Teams schätzen denselben Mittelwert der Population: Team A zieht Stichproben mit 20 Personen, Team B mit 200. Die Mittelwerte von Team B liegen enger beieinander. Welcher Kennwert erfasst diese Enge — und warum nicht die Standardabweichung?";
const scOption = (v: string) => (v.length < 12 ? `${v} der Messwerte` : v);

/** The holdout author: one ITEM per SLOT in its family, in the exam's register, keys and candidates read off the request. */
function holdoutReply(request: string): string {
  return blocks(request, "SLOT").map((b) => {
    const f = fieldsOf(b), head = [`SLOT: ${f.SLOT}`, `FAMILY: ${f.FAMILY}`];
    const cands = [...(f.CANDIDATES ?? "").matchAll(/^- (K\d+) \w+: (.+?) \[/gm)].map((m) => ({ key: m[1], value: m[2] }));
    if (f.FAMILY === "reverse") return marked("ITEM", [...head, "TEXT: Welches Streuungsmaß erhält man als Quadratwurzel der Varianz?", "ALT: -", "KEY_ALT: -"]);
    if (f.FAMILY === "set") return marked("ITEM", [...head, "TEXT: Nennen Sie die vier Skalenniveaus aufsteigend nach ihrem Informationsgehalt, in der richtigen Reihenfolge.", "ALT: -", "KEY_ALT: -"]);
    if (f.FAMILY === "sc") {
      return marked("ITEM", [...head, "STEM: Welches Maß mittelt die quadrierten Abweichungen aller Werte von ihrem Durchschnitt?", "KEY: Varianz der Messwerte",
        ...cands.flatMap((c, i) => [`DISTRACTOR_${i + 1}: ${c.key} | ${scOption(c.value)}`, `WHY_${i + 1}: Dieses Maß beschreibt etwas anderes. [${f.FACT}]`])]);
    }
    if (f.FAMILY === "statement") {
      return marked("ITEM", [...head, `BASIS: ${cands.find((c) => c.value === "Spannweite")?.key ?? "K?"}`, "STATEMENT: Die Spannweite gibt an, wie stark zwei Variablen gemeinsam streuen.",
        `CORRECTION: Das gemeinsame Streuen erfasst die Kovarianz. [${f.FACT}]`]);
    }
    return marked("ITEM", [...head, "FORM: vignette", "OPERATION: vignette", `RULE_OUT: ${/^(P\d+):/m.exec(f.PARTNERS ?? "")?.[1] ?? "P?"}`, "ELEMENTS:",
      `- E1 [${factKey(request, "Standardfehler sinkt mit")}] core: der Standardfehler sinkt mit wachsendem Stichprobenumfang`, `- E2 [${factKey(request, "Standardfehler ist")}] assign: Standardfehler`,
      `rule_out: schließt Standardabweichung aus mit Merkmal Streuung der Einzelwerte [${factKey(request, "Standardabweichung ist")}]`, `TEXT: ${VIGNETTE}`]);
  }).join("\n");
}
/** The blind item check as the real one answers it: the key's line, the one true option, a solved draft. */
function checkReply(request: string): string {
  const mode = /MODE: (\w+)/.exec(request)?.[1];
  const lines = [...request.matchAll(/^(N\d+): ([^\n]+?) — /gm)].map((m) => ({ key: m[1], label: m[2] }));
  return blocks(request, "CHECK").map((b) => {
    const f = fieldsOf(b);
    if (mode === "candidates") return marked("RESULT", [`ITEM: ${f.ITEM}`, `FITS: ${lines.find((l) => l.label === "Standardabweichung")?.key ?? "-"}`, "WHY: passt genau"]);
    if (mode === "options") return marked("RESULT", [`ITEM: ${f.ITEM}`, ...["A", "B", "C", "D"].filter((l) => f[l]).map((l) => `${l}: ${f[l] === "Varianz der Messwerte" ? "true — so steht es" : "false — ein anderes Maß"}`)]);
    const answer = f.FAMILY === "statement" ? "Falsch: das gemeinsame Streuen zweier Variablen erfasst die Kovarianz." : f.FAMILY === "set_recall" ? SCALES.join(", ")
      : "Der Standardfehler: er sinkt mit wachsendem Stichprobenumfang.";
    return marked("RESULT", [`ITEM: ${f.ITEM}`, `ANSWER: ${answer}`, `VERDICT: ${f.FAMILY === "statement" ? "false" : "-"}`, "USES: -", `OPERATION: ${f.FAMILY === "deep" ? "vignette" : "recall"}`,
      "LEAK: no", "COMPOUND: no", "OFF_CONTEXT: no", "AMBIGUOUS: no"]);
  }).join("\n");
}
/** His answers in the sitting: the deep one, and a statement's reason. */
export const DEEP_ANSWER = "Das ist der Standardfehler: er sinkt mit wachsendem Stichprobenumfang, darum liegen die Mittelwerte von Team B enger. Die Standardabweichung scheidet aus, sie misst die Streuung der Einzelwerte.";
export const REASON = "Das gemeinsame Streuen zweier Variablen erfasst die Kovarianz, nicht die Spannweite.";
/** A quote of his answer for an element shown to a grader. */
const quoteFor = (el: string) => (/sinkt/.test(el) ? "er sinkt mit wachsendem Stichprobenumfang" : /Standardabweichung/.test(el) ? "Die Standardabweichung scheidet aus, sie misst die Streuung der Einzelwerte"
  : /Kovarianz|Streuen/.test(el) ? "erfasst die Kovarianz" : "Das ist der Standardfehler");
const elementsOf = (b: string) => [...b.matchAll(/^- (E\d+)(?: \[[^\]]*\])?(?: [a-z_ ]+)?: (.+?)(?: \(„.*)?$/gm)].map((m) => `${m[1]}: present | "${quoteFor(m[2])}"`);
const REST = ["RECALL: 1", "OP: pass", "OP_WHY: -", "CORE_GAP: no", "CONFUSED_WITH: -", "CONTRADICTS_PAGE: -", "PROBLEM: no", "POINTS: -", "VERDICT: pass", "MASTERY: 90",
  "NEXT_FOCUS: Standardfehler und Stichprobenumfang verbinden.", "RETRY: -", "FEEDBACK:\n- Geschätzte Beherrschung dieser Aufgabe: 90 %\n- Treffend begründet."];
function gradeReply(role: string, request: string): string {
  const qOf = (b: string) => /^Q: (Q\d+)/m.exec(b)?.[1] ?? "Q1";
  // [owner, 2026-10-23] every block's VERDICT is the grade
  if (role === "grader_micro") return blocks(request, "ANSWER_ITEM").map((b) => marked("GRADE", [`Q: ${qOf(b)}`, ...elementsOf(b), "VERDICT: correct", "CONFUSION: -", "NOTE: -"])).join("\n");
  return blocks(request, "STEP").map((b) => marked("ASSESSMENT", [`Q: ${qOf(b)}`, "TRANSCRIPT: -", ...elementsOf(b), ...REST])).join("\n");
}

/** The model of a Probeklausur's calls, and every request it saw by role (`dump`: a folder that keeps each exchange). */
export async function mockModel(dump = process.env.MOCK_DUMP ?? "") {
  const { ROLE_STATIC, TEAM_ROLES } = await import("../src/lib/concepts/concept-team-contract");
  const roleOf = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
  const calls: { role: string; request: string }[] = [];
  const gen: TeamGenerate = async (call) => {
    await call.throwIfCancelled();
    const role = roleOf.get(call.stepLabel) ?? "?";
    const request = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
    calls.push({ role, request });
    const text = role === "author_holdout" ? holdoutReply(request) : role === "item_check" ? checkReply(request)
      : role === "grader_micro" || role === "grader_deep" || role === "grader_audit" ? gradeReply(role, request) : null;
    if (text === null) throw new Error(`no script for ${role}`);
    if (dump) fs.writeFileSync(path.join(dump, `${calls.length}-${role}.txt`), `${request}\n\n──── reply ────\n${text}`);
    return { text, served: null };
  };
  return { gen, calls };
}
