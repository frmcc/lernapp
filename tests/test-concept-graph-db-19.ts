// @suite conceptgraphdb
// P16 final review (RECHK-CORR-1, SECFIN-1, FINALMUT-1, -2) — a lecture delete cut after its cascade, in a world where
// other items name the units a merge moved off the deleted lecture: `concept-upload-store.ts › deleteLectureKnowledge`
// stales every item naming a leaving unit before it deletes one (facts last), so `concept-store.ts › cleanUpAfterDelete`'s
// second attempt ends in the uncut end state after one failure at any of its steps (items read, stale, memory rows, sets,
// facts, sources), and a throw's retry (`concept-merge-rehome.ts › finishLectureDelete`) stales them too — a failed finish
// resumes; what it cannot know (the gone lecture's own units, its upload's sources) is the pinned residue of
// docs/concepts-graph.md OPEN 2. The throw's own rules: a failed ghost count counts as left, a set left alone throws, every
// archived object the material JSON names goes once. A throwaway SQLite with a client of its own (no model call; T ←
// S as a merge leaves them, seeded ids). Statistics only („Statistik I“). Split from tests/test-concept-graph-db-16.ts.
// SECTIONS (grep "  // §"): §1 the world · §2 one failure, the second attempt · §3 a throw, then the finish · §4 the throw's rules
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail).slice(0, 3000)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
type Op = { model?: string; operation: string; args: { where?: Record<string, unknown> } | undefined };
/** Each rejects the operations it matches before they land, `left` times. */
let cuts: { at: (o: Op) => boolean; left: number }[] = [];
const cut = (...list: [(o: Op) => boolean, number][]) => { cuts = list.map(([at, left]) => ({ at, left })); };

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-graph-db-19-"));
  const dbUrl = `file:${path.join(dir, "cleanup.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "VAPID_PRIVATE_KEY"]) delete process.env[k];
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
  (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
    query: { $allModels: { async $allOperations({ model, operation, args, query }) {
      const op = { model, operation, args: args as Op["args"] };
      const c = cuts.find((x) => x.left > 0 && x.at(op));
      if (c) { c.left--; throw new Error("CUT"); }
      return query(args);
    } } },
  });
  const { prisma } = await import("../src/lib/db");
  try {
    const [{ deleteLecture }, { lectureDeletedNote }, { berlinDateOfDay, studyDayNumber }] = await Promise.all([
      import("../src/lib/concepts/concept-store"), import("../src/lib/concepts/concept-merge-rehome"), import("../src/lib/concepts/concept-days")]);
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" };
    const NOW = new Date(Date.UTC(2026, 9, 14, 9)), T0 = studyDayNumber(NOW), date = (d: number) => berlinDateOfDay(d);
    const file = (t: string, name: string) => `https://storage.googleapis.com/srs-test/${t}_${name}.pdf`;

    // §1 the world: T (VL 2, its own fact Y1) ← S (VL 5, merged into T); the merge moved S's facts Z, Z2 and its set W onto
    // T (soft lectureId VL 5, with rows); R (VL 5) keeps its own fact. Items elsewhere: one naming the moved Z, one the moved
    // set, an integration item (no lecture, no concept) naming Y1 and Z, one naming R's core, one naming Y1 only (stays).
    // VL 5's material names two objects; its upload's source names a third, with one page. `setOnly`: no Z, Z2.
    async function world(t: string, setOnly = false) {
      let seq = 0;
      const id = (n: string) => `${t}_${n}`;
      const u = (await prisma.user.create({ data: { id: id("user"), email: `${t}@cleanup.test` } })).id;
      await prisma.appConfig.create({ data: { userId: u, currentSemester: 1, modulePresets: "[]", language: "german", conceptsOverride: true, conceptEngine: "team" } });
      const lecture = (n: string, title: string, ago: number, extra: object = {}) => prisma.conceptLecture.create({ data: { id: id(n), userId: u, uploadId: id(`up${n}`),
        ...MOD, title, lane: "team", buildState: "ready", createdAt: date(T0 - ago), ...extra } });
      const concept = (n: string, l: { id: string }, name: string, extra: object = {}) => prisma.concept.create({ data: { id: id(n), userId: u, lectureId: l.id, ...MOD,
        handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Construct", tier: "T1", cardRev: 1, buildState: "built", createdAt: date(T0 - 40 + seq), ...extra } });
      const row = (n: string, c: { id: string }, lectureId: string, unitKind: string, unitId: string) => prisma.conceptMemory.create({ data: { id: id(n), userId: u,
        conceptId: c.id, lectureId, ...MOD, unitKind, unitId, tier: "T1", phase: "review", reps: 3, stability: 6, lastReviewAt: date(T0 - 5), ladderDueDate: date(T0 + 3),
        nextReviewDate: date(T0 + 3) } });
      const fact = async (n: string, c: { id: string }, lectureId: string, value: string, text: string, extra: object = {}) => {
        const f = await prisma.conceptFact.create({ data: { id: id(n), userId: u, conceptId: c.id, lectureId, moduleCode: MOD.moduleCode, handle: `F${++seq}`, type: "property",
          facet: "conditions", subject: "Varianz", value, text, anchor: text, page: seq % 9 + 1, status: "verified", match: "exact", tier: "T1", ...extra } });
        await row(`r${n}`, c, lectureId, "fact", f.id);
        return f;
      };
      const item = (n: string, l: { id: string } | null, c: { id: string } | null, family: string, x: object) => prisma.conceptItem.create({ data: { id: id(n), userId: u,
        ...MOD, lectureId: l?.id ?? null, conceptId: c?.id ?? null, family, lane: family === "integration" ? "integration" : "breadth", text: "Was misst die Varianz?",
        secret: js({ family }), targets: js({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...x }), dedupeKey: id(`k${++seq}`), status: "live" } });
      const L0 = await lecture("L0", "VL 2 Streuungsmaße", 30);
      const L1 = await lecture("L1", "VL 5 Streuung und Stichprobe", 9, { sourceMaterialContent: js({ fileUrl: file(t, "vl5"), files: [{ url: file(t, "vl5-teil2") }] }) });
      const T = await concept("T", L0, "Varianz");
      await concept("S", L1, "Varianz", { mergedIntoId: T.id });
      const R = await concept("R", L1, "Freiheitsgrade");
      const Y1 = await fact("Y1", T, L0.id, "durch n", "Die Varianz teilt durch n.");
      const W = await prisma.conceptFactSet.create({ data: { id: id("W"), userId: u, conceptId: T.id, lectureId: L1.id, handle: "S1", name: "Streuungsmaße", tier: "T1",
        size: 2, status: "complete", page: 3, anchor: "Streuungsmaße" } });
      await row("rW", T, L1.id, "set", W.id);
      await fact("FR", R, L1.id, "n − 1", "Die Freiheitsgrade der Stichprobenvarianz sind n − 1.");
      if (!setOnly) {
        const Z = await fact("Z", T, L1.id, "durch n − 1", "Die Stichprobenvarianz teilt durch n − 1.");
        await fact("Z2", T, L1.id, "Quadratsumme", "Die Varianz misst die Quadratsumme der Abweichungen.", { setId: W.id, setPos: 1 });
        await item("yItem", L0, T, "reverse_cue", { facts: [Z.id], primary: { kind: "fact", id: Z.id } });
        await item("integ", null, null, "integration", { facts: [Y1.id, Z.id] });
      }
      await item("sItem", L0, T, "set_recall", { sets: [W.id], primary: { kind: "set", id: W.id } });
      await item("rItem", L0, T, "deep", { cores: [R.id], primary: { kind: "core", id: R.id } });
      await item("keep", L0, T, "reverse_cue", { facts: [Y1.id], primary: { kind: "fact", id: Y1.id } });
      const src = await prisma.conceptSource.create({ data: { id: id("src"), userId: u, uploadId: L1.uploadId, ordinal: 1, name: "vl5.pdf", mimeType: "application/pdf",
        format: "pdf", pageCount: 1, textPages: 1, semester: MOD.semester, subjectMain: MOD.subjectMain, archiveUrl: file(t, "anhang"), sha256: id("sha") } });
      await prisma.conceptSourcePage.create({ data: { id: id("page"), sourceId: src.id, userId: u, page: 1, title: "Streuung", text: "Die Varianz misst die Streuung.", words: 5 } });
      return { u, t, L1 };
    }

    /** His rows, seeded ids as `X_<name>`, new ids `<NEW>`, bookkeeping instants out. */
    async function state(u: string, t: string): Promise<Record<string, string[]>> {
      const w = { where: { userId: u } };
      const tables: Record<string, unknown[]> = {
        ConceptLecture: await prisma.conceptLecture.findMany(w), Concept: await prisma.concept.findMany(w), ConceptFact: await prisma.conceptFact.findMany(w),
        ConceptFactSet: await prisma.conceptFactSet.findMany(w), ConceptMemory: await prisma.conceptMemory.findMany(w), ConceptItem: await prisma.conceptItem.findMany(w),
        ConceptCardRevision: await prisma.conceptCardRevision.findMany(w), ConceptSource: await prisma.conceptSource.findMany(w),
        ConceptSourcePage: await prisma.conceptSourcePage.findMany(w),
      };
      const re = new RegExp(`${t}_`, "g"), DROP = new Set(["createdAt", "updatedAt"]);
      const norm = (x: unknown): unknown => x instanceof Date ? x.toISOString() : Array.isArray(x) ? x.map(norm)
        : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([k]) => !DROP.has(k)).map(([k, v]) => [k, norm(v)]))
          : typeof x === "string" ? x.replace(re, "X_").replace(/\bc[a-z0-9]{24}\b/g, "<NEW>") : x;
      return Object.fromEntries(Object.entries(tables).map(([k, rows]) => [k, rows.map((r) => js(norm(r))).sort()]));
    }
    const diff = (a: Record<string, string[]>, b: Record<string, string[]>) =>
      Object.keys(a).flatMap((k) => [...a[k].filter((r) => !b[k].includes(r)).map((r) => `${k} uncut ${r.slice(0, 300)}`), ...b[k].filter((r) => !a[k].includes(r)).map((r) => `${k} cut ${r.slice(0, 300)}`)]);
    const status = (t: string, n: string) => prisma.conceptItem.findUnique({ where: { id: `${t}_${n}` } }).then((x) => x?.status ?? "gone");
    const revs = (u: string, t: string) => prisma.conceptCardRevision.count({ where: { userId: u, note: lectureDeletedNote(`${t}_L1`) } });
    /** The delete of VL 5; the store's archive deletes collected. */
    const del = async (w: { u: string; t: string; L1: { id: string } }, removed: string[]) =>
      deleteLecture(w.u, w.L1.id, NOW, { removeFile: async (url) => { removed.push(url); } }).then((x) => (x ? "answered" : "null"), (e: Error) => `threw: ${e.message}`);
    /** `at`, from the lecture's cascade on. */
    const afterCascade = (at: (o: Op) => boolean) => { let on = false; return (o: Op) => (on ||= o.model === "ConceptLecture" && o.operation === "deleteMany") && at(o); };
    const where = (o: Op) => o.args?.where ?? {};
    const itemsRead = (o: Op) => o.model === "ConceptItem" && o.operation === "findMany" && !!(where(o).status as { notIn?: unknown } | undefined)?.notIn;
    const staleUpdate = (o: Op) => o.model === "ConceptItem" && o.operation === "updateMany";
    const memoryDelete = (o: Op) => o.model === "ConceptMemory" && o.operation === "deleteMany";
    const setDelete = (o: Op) => o.model === "ConceptFactSet" && o.operation === "deleteMany" && !!where(o).id;
    const factDelete = (o: Op) => o.model === "ConceptFact" && o.operation === "deleteMany" && !!where(o).id;
    const sourcesRead = (o: Op) => o.model === "ConceptSource" && o.operation === "findMany";
    const ghostCount = (o: Op) => o.model === "ConceptFact" && o.operation === "count" && !!where(o).lectureId;

    const ref = await world("ref");
    const refRemoved: string[] = [];
    const refOut = await del(ref, refRemoved);
    const end = await state(ref.u, ref.t);
    const ITEMS = ["yItem", "integ", "sItem", "rItem"];
    check("uncut: the delete answers; every item naming a leaving unit is stale (the integration item too), the one naming Y1 live; the moved units, "
      + "their rows and the upload's source with its page gone; the store removed the source's own file once, the material's left to the route",
      refOut === "answered" && js(await Promise.all(ITEMS.map((n) => status("ref", n)))) === js(["stale", "stale", "stale", "stale"]) && (await status("ref", "keep")) === "live"
        && (await prisma.conceptFact.count({ where: { userId: ref.u, lectureId: ref.L1.id } })) === 0 && !(await prisma.conceptFactSet.count({ where: { userId: ref.u } }))
        && !(await prisma.conceptSource.count({ where: { userId: ref.u } })) && !(await prisma.conceptSourcePage.count({ where: { userId: ref.u } }))
        && (await revs(ref.u, "ref")) === 1 && js(refRemoved) === js([file("ref", "anhang")]), { refOut, refRemoved });

    // §2 one failure, the second attempt: it re-derives from the rows and ends in the uncut end state
    console.log("§2 one failure, the second attempt");
    const once: [string, (o: Op) => boolean][] = [["its items read", itemsRead], ["its stale update", staleUpdate], ["its memory delete", memoryDelete],
      ["its set delete", setDelete], ["its fact delete", factDelete], ["its sources read", sourcesRead]];
    for (const [i, [label, at]] of once.entries()) {
      const w = await world(`once${i}`), removed: string[] = [];
      cut([afterCascade(at), 1]);
      const out = await del(w, removed);
      const unused = cuts[0].left;
      cut();
      const d = diff(end, await state(w.u, w.t));
      check(`${label} rejected once: the delete answers, the uncut end state (the items naming the moved units stale, the source gone), its file removed once`,
        unused === 0 && out === "answered" && d.length === 0 && js(removed) === js([file(w.t, "anhang")]), { unused, out, removed, d: d.slice(0, 6) });
    }

    // §3 a throw, then the finish: the retry stales what names the moved units, a failed finish resumes; the residue is
    // what only the gone lecture knew — an item naming its own concept R, its upload's source (OPEN 2)
    console.log("§3 a throw, then the finish");
    const material = (t: string) => js([file(t, "vl5"), file(t, "vl5-teil2")]);
    const throws: [string, string, (o: Op) => boolean, string[]][] = [
      ["its items read twice (nothing deleted yet)", "its items read", itemsRead, ["rItem", "src", "page"]],
      ["its fact delete twice (items stale, rows and set gone)", "its fact delete", factDelete, ["src", "page"]],
    ];
    for (const [label, step, at, residue] of throws) {
      const w = await world(`throw${residue.length}`), removed: string[] = [];
      cut([afterCascade(at), 2]);
      const out = await del(w, removed);
      cut();
      const left = await prisma.conceptFact.count({ where: { userId: w.u, lectureId: w.L1.id } });
      check(`${label}: the delete throws, the moved facts left, no card revision; the material's two objects removed once each, the source's own file kept`,
        out.startsWith("threw") && left === 2 && (await revs(w.u, w.t)) === 0 && js(removed) === material(w.t), { out, left, removed });
      const mid = await state(w.u, w.t);
      cut([at, 1]);
      const again = await del(w, removed);
      cut();
      check(`… a retry whose finish fails at ${step} throws again; nothing it wrote shows`,
        again.startsWith("threw") && diff(mid, await state(w.u, w.t)).length === 0, again);
      const retry = await del(w, removed);
      const d = diff(end, await state(w.u, w.t));
      const named = (r: string) => residue.some((n) => r.includes(`"id":"X_${n}"`));
      check(`… the next retry answers null and finishes: the items naming the moved units stale, the card revised once; left only ${residue.join(", ")}`,
        retry === "null" && js(await Promise.all(["yItem", "integ", "sItem"].map((n) => status(w.t, n)))) === js(["stale", "stale", "stale"])
          && (await revs(w.u, w.t)) === 1 && d.length === residue.length + (residue.includes("rItem") ? 1 : 0) && d.every(named) && js(removed) === material(w.t),
        { retry, removed, d: d.slice(0, 6) });
    }

    // §4 the throw's rules: a failed ghost count counts as left; a set left alone throws (no row, no revision for it)
    console.log("§4 the throw's rules");
    {
      const w = await world("ghost"), removed: string[] = [];
      cut([afterCascade(factDelete), 2], [afterCascade(ghostCount), 1]);
      const out = await del(w, removed);
      const unused = cuts.reduce((n, c) => n + c.left, 0);
      cut();
      check("the fact delete twice and the ghost count rejected: a failed count counts as left — the delete throws, the material removed, no revision",
        unused === 0 && out.startsWith("threw") && js(removed) === material(w.t) && (await revs(w.u, w.t)) === 0, { unused, out, removed });
    }
    {
      const w = await world("setonly", true), removed: string[] = [];
      cut([afterCascade(setDelete), 2]);
      const out = await del(w, removed);
      cut();
      const [sets, setRows] = [await prisma.conceptFactSet.count({ where: { userId: w.u } }), await prisma.conceptMemory.count({ where: { userId: w.u, unitKind: "set" } })];
      check("only a moved set left (its delete rejected twice): the delete throws, the set without a row, no revision, the material removed",
        out.startsWith("threw") && sets === 1 && setRows === 0 && (await revs(w.u, w.t)) === 0 && js(removed) === material(w.t), { out, sets, setRows, removed });
      const retry = await del(w, removed);
      check("… the retry answers null: the set gone, its item stale, the card revised once",
        retry === "null" && !(await prisma.conceptFactSet.count({ where: { userId: w.u } })) && (await status(w.t, "sItem")) === "stale" && (await revs(w.u, w.t)) === 1, retry);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-19): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
