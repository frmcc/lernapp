// @suite conceptknowstore
/**
 * Konzept-Lernen team engine P9f — the verifier's fact read on a database (`team-knowledge-reads.ts ›
 * DB_KNOWLEDGE_READS`), run with `npm run test:conceptknowstore`: a throwaway SQLite database via
 * `prisma db push`, no dotenv, no Turso, no model call. Statistics content only (root rule 12). The
 * pure claim rule and the composer over fake reads: tests/test-team-knowledge-p9f.ts.
 *
 * Pinned (run-4 Must 3): a member of an ORDERED set is read with its set's name and position
 * (`FactRow.step`), so the composed verify call (`team-knowledge-io.ts › knowledgeIO`, over these
 * reads) sends its claim without our step number while the stored text — the card — keeps it; a
 * member of an unordered set (its position stored, its own SUBJECT printing „1.“), a fact outside a
 * set and a set made unordered later read no step and keep their text; another user reads nothing.
 * [P9h4 review, RT-1] The item reads on the same database (`team-items-reads.ts › DB_ITEM_READS.facts`) attach each fact's slide
 * section — the S1 ↔ S2 contract `team-item-solve.ts › outsideCoreList` and the CONTEXT read; every other pin attaches sections by
 * hand, so a regressed `section` would switch Must 3 off unseen —, and an R25-shaped AMBIGUOUS on the facts they read goes live.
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

async function main() {
  // The database first: src/lib/db.ts picks its adapter at load.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-knowledge-reads-test-"));
  const dbUrl = `file:${path.join(dir, "reads.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  try {
    const { prisma } = await import("../src/lib/db");
    const { renderFact } = await import("../src/lib/concepts/concept-facts");
    const { placeholderCard } = await import("../src/lib/concepts/concept-knowledge-store");
    const { DB_KNOWLEDGE_READS } = await import("../src/lib/quiz/team-knowledge-reads");
    const { knowledgeIO } = await import("../src/lib/quiz/team-knowledge-io");
    type ComposeContext = import("../src/lib/concepts/concept-team-types").ComposeContext;
    type TaskRecord<I> = import("../src/lib/concepts/concept-team-types").TaskRecord<I>;
    type VerifierTaskInput = import("../src/lib/concepts/concept-verify").VerifierTaskInput;

    const SUBJ = "M3 Statistik";
    const user = await prisma.user.create({ data: { email: "dora@example.test" } });
    const other = await prisma.user.create({ data: { email: "emil@example.test" } });
    const U = user.id;
    const src = await prisma.conceptSource.create({
      data: { userId: U, uploadId: "up-dora", ordinal: 0, name: "Streuung.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 9, semester: 1, subjectMain: SUBJ, sha256: "x" },
    });
    const lecture = await prisma.conceptLecture.create({ data: { userId: U, uploadId: "up-dora", semester: 1, subjectMain: SUBJ, title: "Streuung", lane: "team", moduleCode: "M3S" } });
    const unit = await prisma.concept.create({
      data: { userId: U, lectureId: lecture.id, semester: 1, subjectMain: SUBJ, handle: "K1", name: "Varianz", rank: "A", card: placeholderCard([]), lane: "team", cardKind: "Procedure", moduleCode: "M3S", tier: "T1", pageFrom: 7, pageTo: 7 },
    });
    const set = (handle: string, name: string, ordered: boolean) => prisma.conceptFactSet.create({
      data: { userId: U, conceptId: unit.id, lectureId: lecture.id, handle, name, ordered, tier: "T1", size: 2, status: "complete" },
    });
    const steps = await set("S1", "Vorgehen", true), quartile = await set("S2", "Quartile", false);
    let n = 0;
    const fact = (subject: string, value: string, o: { setId?: string; setPos?: number; setName?: string; ordered?: boolean } = {}) => prisma.conceptFact.create({
      data: {
        userId: U, conceptId: unit.id, lectureId: lecture.id, moduleCode: "M3S", handle: `F${++n}`, ordinal: n, type: "step", facet: "steps", tier: "T1", subject, value,
        text: renderFact({ subject, relation: "", value, qualifier: "", system: null, ...(o.setName ? { setName: o.setName, pos: o.ordered ? o.setPos : null } : {}) }),
        anchor: `${subject} ${value}`, page: 7, sourceId: src.id, status: "anchored", setId: o.setId ?? null, setPos: o.setPos ?? null,
      },
    });
    const mean = await fact("Mittelwert", "berechnen", { setId: steps.id, setPos: 1, setName: "Vorgehen", ordered: true });
    const square = await fact("Abweichungen", "quadrieren", { setId: steps.id, setPos: 2, setName: "Vorgehen", ordered: true });
    const q1 = await fact("1. Quartil", "25 % der Werte liegen darunter", { setId: quartile.id, setPos: 1, setName: "Quartile" });
    const plain = await fact("Varianz", "mittlere quadrierte Abweichung");

    console.log("the verifier's fact read and its claims");
    const byId = async (userId: string) => new Map((await DB_KNOWLEDGE_READS.facts(userId, [mean.id, square.id, q1.id, plain.id])).map((r) => [r.id, r]));
    const read = await byId(U);
    check("an ordered set's member: its set's name and position; the stored text keeps the number (the card)",
      JSON.stringify(read.get(square.id)?.step) === JSON.stringify({ set: "Vorgehen", pos: 2 }) && read.get(square.id)?.text === "Vorgehen · 2. Abweichungen — quadrieren");
    check("… no step for an unordered member (its position stored, its SUBJECT printing „1.“) or a fact outside a set; another user reads nothing",
      read.get(q1.id)?.step === null && read.get(plain.id)?.step === null && (await byId(other.id)).size === 0);

    const run = { id: "R", userId: U, kind: "upload" as const, status: "running" as const, jobId: null, periodKey: null, language: "german" as const, subjectMain: SUBJ,
      priorityClass: 1, callCap: 40, callCount: 0, input: { kernCap: 3, t1Cap: 8 } };
    const ctx: ComposeContext = { userId: U, language: "german", now: new Date("2026-10-14T10:00:00Z"), run, formatReminder: false, onlyKeys: null, coalesced: null,
      pdf: async () => Buffer.from("%PDF-1.4 fake"), pageTexts: async (_s, pages) => new Map(pages.map((p) => [p, { text: `Folie ${p}`, tableText: "" }])) };
    const input: VerifierTaskInput = { tier: "pro", rerun: false, mode: "build", unitIds: [unit.id], pages: [{ sourceId: src.id, page: 7 }],
      claims: [mean, square, q1, plain].map((f, i) => ({ key: `C${i + 1}`, factId: f.id })) };
    const task: TaskRecord<VerifierTaskInput> = { id: "t", runId: "R", userId: U, key: "verify:settle:0", role: "verifier", tier: null, groupKey: "verify", priorityClass: 1, priority: 90,
      status: "running", deps: [], attempts: 1, maxAttempts: 3, calls: 0, parkCount: 0, input, output: null, parsed: null, reducedAt: null, laneId: null, avoidLoginId: null,
      servedModel: null, notBefore: null, leadTaskId: null };
    const claims = async () => (await knowledgeIO(DB_KNOWLEDGE_READS).verifier.compose(ctx, task)).request.contents[0].parts
      .flatMap((p) => ("text" in p && p.text.startsWith("<<<CLAIM>>>") ? [/CLAIM: (.*)/.exec(p.text)?.[1] ?? ""] : []));
    const sent = await claims();
    check("the composed verify call sends both steps without our number, the unordered member and the plain fact as stored",
      JSON.stringify(sent) === JSON.stringify(["Vorgehen · Mittelwert — berechnen", "Vorgehen · Abweichungen — quadrieren", q1.text, plain.text]), sent);
    await prisma.conceptFactSet.update({ where: { id: steps.id }, data: { ordered: false } });
    const later = await claims();
    check("… a set made unordered later reads no step, so its members' claims are their stored text", later[1] === square.text && later[0] === mean.text, later);

    console.log("the item reads attach each fact's slide section (P9h4 review, RT-1)");
    const { DB_ITEM_READS } = await import("../src/lib/quiz/team-items-reads");
    const { judgeSolve } = await import("../src/lib/team/team-item-acceptance");
    type StoredItem = import("../src/lib/quiz/team-items-reads").StoredItem;
    type CheckResult = import("../src/lib/quiz/team-items-parse").CheckResult;
    // Run 9's p49 shape in statistics: a transcript's „Definition“ over two bullets, „Folge“ over one.
    await prisma.conceptSourcePage.create({ data: { sourceId: src.id, userId: U, page: 8, title: "Standardfehler", text: ["Statistik I", "Standardfehler", "[aus Bild gelesen]",
      "Definition", "- Streuung der Stichprobenmittelwerte", "- Standardabweichung der Stichprobenverteilung", "Folge", "- breitere Konfidenzintervalle bei kleinen Stichproben"].join("\n") } });
    const se = await prisma.concept.create({
      data: { userId: U, lectureId: lecture.id, semester: 1, subjectMain: SUBJ, handle: "K2", name: "Standardfehler", rank: "A", card: placeholderCard([]), lane: "team", cardKind: "Definition", moduleCode: "M3S", tier: "T1", kern: true, pageFrom: 8, pageTo: 8 },
    });
    let m = 0;
    const seFact = (value: string, o: { type?: string; facet?: string; anchor?: string } = {}) => prisma.conceptFact.create({
      data: { userId: U, conceptId: se.id, lectureId: lecture.id, moduleCode: "M3S", handle: `S${++m}`, ordinal: m, type: o.type ?? "definition", facet: o.facet ?? "definition", tier: "T1",
        subject: "Standardfehler", relation: ":", value, text: `Standardfehler: ${value}`, anchor: o.anchor ?? value, page: 8, sourceId: src.id, status: "verified" },
    });
    const d1 = await seFact("Streuung der Stichprobenmittelwerte"), d2 = await seFact("Standardabweichung der Stichprobenverteilung");
    const folge = await seFact("breitere Konfidenzintervalle bei kleinen Stichproben", { type: "property", facet: "course" }), off = await seFact("Wurzel aus n im Nenner");
    const items = new Map((await DB_ITEM_READS.facts(U, [d1.id, d2.id, folge.id, off.id])).map((f) => [f.id, f]));
    check("`DB_ITEM_READS.facts` attaches „Definition“ to both definition lines, „Folge“ to the consequence line, null to an anchor off its page",
      items.get(d1.id)?.section === "Definition" && items.get(d2.id)?.section === "Definition" && items.get(folge.id)?.section === "Folge" && items.get(off.id)?.section === null,
      [...items.values()].map((f) => [f.value, f.section]));
    const NO = { yes: false, note: "" };
    const reply: CheckResult = { key: "Q1", fits: [], why: "", answer: "…", verdict: null, uses: ["F1", "F2"], operation: "recall", leak: NO, compound: NO, offContext: NO,
      ambiguous: { yes: true, note: "Neben den zwei Punkten der Definition (F1, F2) kann auch die Folge (F3) als Bestandteil genannt werden." }, options: {} };
    const core: StoredItem = { id: "I-se", family: "forward_cue", form: "core", depth: null, text: "Standardfehler – wie lautet die Definition? Zwei Sätze.", conceptId: se.id,
      secret: { family: "forward_cue", elements: [d1, d2].map((f, i) => ({ id: `E${i + 1}`, text: f.text, factIds: [f.id], core: true, kind: "fact" as const })) },
      targets: { facts: [d1.id, d2.id], sets: [], cores: [se.id], procedures: [], edges: [], primary: { kind: "core", id: se.id } }, lectureId: lecture.id, moduleCode: "M3S",
      status: "verifying", holdout: false, lectureOnly: false, checkNote: null, version: 0, authorRole: "author_quick", authorTaskId: null, dedupeKey: "q:core:se" };
    const keyMap = { Q1: core.id, F1: d1.id, F2: d2.id, F3: folge.id };
    check("…so an R25-shaped AMBIGUOUS on the facts they read goes live (`judgeSolve`), and stays retired once the reads attach no section",
      judgeSolve(reply, core, keyMap, items).ok && !judgeSolve(reply, core, keyMap, new Map([...items].map(([id, f]) => [id, { ...f, section: null }]))).ok);
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
