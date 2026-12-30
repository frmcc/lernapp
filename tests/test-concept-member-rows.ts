// @suite conceptknowstore
/**
 * Konzept-Lernen team engine P9c — the memory rows a card commit introduces for sets and their
 * members (the FID-5 decision), run with `npm run test:conceptknowstore` (K1, facts and cards:
 * tests/test-concept-knowledge-store.ts). The pure rule first (`concept-fact-rows.ts › setRowPlan`,
 * `› memoryUnitsOf`, `concept-facts.ts › isRowMember` over `concept-item-terms.ts › memberNamesOf`),
 * then on a database like tests/test-concept-knowledge-store.ts (throwaway SQLite via `prisma db
 * push`, no dotenv, no Turso, no model call). Statistics content only.
 *
 * Pinned: a list he recalls by name is ONE set row at its settled tier (both dates on T1, no row on
 * T3) and its bare members have none; a set whose members state claims („Skalenniveaus“) is one set
 * row plus a row per claim member; a course of statements, a set of claims, a set whose labels
 * repeat and a set the verifier left with one askable member have no set row and plain member
 * rows; a muted set has neither; a „fix“ revision keeps existing rows on Turso's raw unique error as on P2002, any other
 * driver error still throws; `retireMemberRows` mutes exactly the P9b rows the rule no longer
 * introduces, keeps both dates and every tier, is idempotent and stays in the user's scope.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

type RowMember = import("../src/lib/concepts/concept-fact-rows").RowMember;

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : String(d));
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** The fixture's sets: [subject, value] per member. */
const SKALEN = [["Nominalskala", "Kategorien ohne Rangordnung"], ["Ordinalskala", "eine Rangordnung ohne gleiche Abstände"],
  ["Intervallskala", "gleiche Abstände ohne absoluten Nullpunkt"], ["Verhältnisskala", "einen absoluten Nullpunkt"]];
const LAGE = ["Median", "Modus", "Mittelwert"];
const COURSE = [["zuerst", "die Abweichungen vom Mittelwert werden quadriert"], ["danach", "die quadrierten Abweichungen werden summiert"],
  ["zuletzt", "die Summe wird durch n − 1 geteilt"]];

async function main() {
  const { hasCoreToAsk, setRowPlan, memoryUnitsOf } = await import("../src/lib/concepts/concept-fact-rows");
  const { isRowMember } = await import("../src/lib/concepts/concept-facts");
  const { memberNamesOf } = await import("../src/lib/concepts/concept-item-terms");

  // ── 1. the rule ──────────────────────────────────────────────────────────
  console.log("the row rule");
  const m = (id: string, setId: string, subject: string, value: string, o: Partial<RowMember> = {}): RowMember =>
    ({ id, setId, type: "property", keySlot: "value", subject, value, live: true, ...o });
  const skalen = SKALEN.map(([s, v], i) => m(`sk${i}`, "S-skal", s, v));
  const lage = LAGE.map((v, i) => m(`lm${i}`, "S-lage", "Lagemaße", v, { type: "classification" }));
  const course = COURSE.map(([s, v], i) => m(`vc${i}`, "S-course", s, v, { type: "step" }));
  const claims = [["Die Werte", "sind normalverteilt"], ["Die Varianzen", "sind in beiden Gruppen gleich"]].map(([s, v], i) => m(`tc${i}`, "S-claims", s, v, { type: "assumption" }));
  const skalenNames = memberNamesOf(skalen), lageNames = memberNamesOf(lage);
  check("isRowMember: a member its SUBJECT names with a claim in VALUE earns a row („Ordinalskala – eine Rangordnung …“)",
    skalenNames.every((n) => n.side === "subject") && skalen.every((x, i) => isRowMember(x, skalenNames[i])));
  check("… a bare list element its VALUE names never does („Lagemaße: Median“, the set's name in SUBJECT)",
    lageNames.every((n) => n.side === "value") && lage.every((x, i) => !isRowMember(x, lageNames[i])));
  const named = { side: "subject" as const, label: "Median" };
  check("… nor an example, a step or a sequence member, one without a VALUE („-“ = nothing) or one named by nothing",
    !isRowMember({ type: "example", value: "der mittlere Wert" }, named) && !isRowMember({ type: "step", value: "der mittlere Wert" }, named)
      && !isRowMember({ type: "sequence", value: "der mittlere Wert" }, named) && !isRowMember({ type: "property", value: " - " }, named)
      && !isRowMember({ type: "property", value: "" }, named) && !isRowMember({ type: "property", value: "robust" }, { side: null, label: "" })
      && isRowMember({ type: "property", value: "robust gegen Ausreißer" }, named));

  const sets = (...ids: string[]) => ids.map((id) => ({ id, muted: false }));
  const all = [...skalen, ...lage, ...course, ...claims];
  const plan = setRowPlan(sets("S-skal", "S-lage", "S-course", "S-claims"), all);
  check("setRowPlan: a list of names and a set of claim members are UNIT sets; the list's members have no row, the claims keep theirs",
    same([...plan.unitSets], ["S-skal", "S-lage"]) && same([...plan.rowless], ["lm0", "lm1", "lm2"]));
  check("… a course of statements and a set of claims are no unit sets: no set row, their members plain facts",
    !plan.unitSets.has("S-course") && !plan.unitSets.has("S-claims") && ![...course, ...claims].some((x) => plan.rowless.has(x.id)));
  const repeated = [m("dl0", "S-dup", "Median", "robust gegen Ausreißer"), m("dl1", "S-dup", "Median", "der mittlere Wert der geordneten Reihe"), m("dl2", "S-dup", "Modus", "der häufigste Wert")];
  check("… labels that repeat count once each: one askable member is no unit set", setRowPlan(sets("S-dup"), repeated).unitSets.size === 0);
  const survivor = [m("sv0", "S-surv", "Streuungsmaße", "Spannweite", { type: "classification" }), m("sv1", "S-surv", "Streuungsmaße", "Varianz", { type: "classification", live: false })];
  const surv = setRowPlan(sets("S-surv"), survivor);
  check("… a set the verifier left with one live member: no set row, the survivor a plain fact", surv.unitSets.size === 0 && surv.rowless.size === 0);
  const twoOfThree = setRowPlan(sets("S-lage"), [lage[0], lage[1], { ...lage[2], live: false }]);
  check("… a member that is not live neither counts nor loses a row: two live names still make the list", twoOfThree.unitSets.has("S-lage")
    && same([...twoOfThree.rowless], ["lm0", "lm1"]));
  const muted = setRowPlan([{ id: "S-lage", muted: true }, { id: "S-skal", muted: true }], [...lage, ...skalen]);
  check("… a muted set has no set row and no member row, claim members included", muted.unitSets.size === 0 && muted.rowless.size === lage.length + skalen.length);
  check("… members of a set it is not given (a dropped one) are plain facts", setRowPlan(sets("S-skal"), lage).rowless.size === 0);

  const index = new Map<string, number>();
  const next = (tier: string) => { const i = index.get(tier) ?? 0; index.set(tier, i + 1); return i; };
  const row = (x: RowMember, tier: string, o: { muted?: boolean } = {}) => ({ ...x, lectureId: "", tier, muted: o.muted ?? false });
  const def = m("d1", "", "Streuung", "wie weit die Werte um den Mittelwert liegen", { setId: null });
  const input = {
    common: { conceptId: "U1", semester: 1, subjectMain: "M3 Statistik", moduleCode: "M3S", backfill: false, t2Spaced: false },
    unit: { lectureId: "L1", tier: "T2", kern: true, built: true, core: true },
    facts: [row(def, "T1"), ...lage.map((x) => row(x, "T1")), ...course.map((x) => row(x, "T2")), row(m("mu", "", "Spannweite", "Maximum minus Minimum", { setId: null }), "T1", { muted: true }),
      row(m("nt", "", "Varianz", "die mittlere quadrierte Abweichung", { setId: null }), "T1")],
    teachable: new Set(["d1", "lm0", "lm1", "lm2", "vc0", "vc1", "vc2", "mu"]), shown: [{ teachable: true, facet: "formula" }],
    sets: [{ id: "S-lage", muted: false, tier: "T1" }, { id: "S-course", muted: false, tier: "T2" }], pairKey: "U1|U2", paired: new Set(["d1"]), procedureId: "P1", next,
  };
  const units = memoryUnitsOf(input);
  check("memoryUnitsOf: facts with a row, then unit sets, the Kern core, the procedure — each tier numbered on",
    units.map((u) => `${u.unitKind}:${u.unitId}:${u.tier}:${u.index}`).join() === "fact:d1:T1:0,fact:vc0:T2:0,fact:vc1:T2:1,fact:vc2:T2:2,set:S-lage:T1:1,core:U1:T1:2,procedure:P1:T2:3");
  check("… a muted or unteachable fact and a list's bare members get none; only a contrast's fact carries the pair key",
    !units.some((u) => ["mu", "nt", "lm0", "S-course"].includes(u.unitId)) && units.find((u) => u.unitId === "d1")?.pairKey === "U1|U2"
      && units.find((u) => u.unitId === "vc0")?.pairKey === null && units.find((u) => u.unitKind === "fact")?.lectureId === "L1");
  const noProc = memoryUnitsOf({ ...input, unit: { ...input.unit, tier: "T3", kern: false }, shown: [{ teachable: true, facet: "definition" }] });
  check("… no procedure row on T3 or without a taught when, steps or formula fact, no core for a non-Kern unit",
    !noProc.some((u) => u.unitKind === "procedure" || u.unitKind === "core")
      && !memoryUnitsOf({ ...input, shown: [{ teachable: false, facet: "formula" }] }).some((u) => u.unitKind === "procedure"));
  // [P9d review FID-3/FID-4] A Kern's core row needs a core to ask: none for an overview line's definition or a set-like Kern.
  const waits = memoryUnitsOf({ ...input, unit: { ...input.unit, core: false } });
  check("… a Kern without a core to ask (`unit.core` false) gets no core row; its facts, sets and procedure stay as they were",
    !waits.some((u) => u.unitKind === "core") && waits.length === units.length - 1, waits.map((u) => `${u.unitKind}:${u.unitId}`).join());
  const overview = { text: ["Überblick", "Lagemaße: Median, Modus", "Streuungsmaße: Varianz, Spannweite"].join("\n"), title: "Überblick" };
  const pages = new Map([["S|5", overview], ["S|6", { text: "Median\nDer Median ist der mittlere Wert der geordneten Reihe.", title: "Median" }]]);
  const cand = (o: { facet?: string; type?: string; setId?: string | null; subject: string; value: string; anchor: string; page: number }) =>
    ({ facet: "definition", type: "definition", setId: null, sourceId: "S", ...o });
  const onOverview = cand({ subject: "Median", value: "Lagemaße", anchor: "Lagemaße: Median, Modus", page: 5 });
  const real = cand({ subject: "Median", value: "der mittlere Wert der geordneten Reihe", anchor: "Der Median ist der mittlere Wert der geordneten Reihe.", page: 6 });
  const listed = ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"].map((v) => cand({ type: "classification", setId: "S-arten", subject: "4 Arten von Skalen", value: v, anchor: v, page: 6 }));
  check("hasCoreToAsk: an overview line's definition is no core to ask, a real definition is; a set-like Kern's members are none (its set row is its core)",
    !hasCoreToAsk("Definition", [onOverview], pages) && hasCoreToAsk("Definition", [onOverview, real], pages) && !hasCoreToAsk("Definition", listed, pages)
      && !hasCoreToAsk("Definition", [], pages));

  // ── 2. on a database ─────────────────────────────────────────────────────
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-memberrows-test-"));
  const dbUrl = `file:${path.join(dir, "rows.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;   // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const fsx = await import("../src/lib/concepts/concept-fact-store");
    const ms = await import("../src/lib/concepts/concept-memory-store");
    const { placeholderCard } = await import("../src/lib/concepts/concept-knowledge-store");

    const now = new Date("2026-10-14T10:00:00Z");
    const SUBJ = "M3 Statistik";
    const fixture = async (email: string) => {
      const user = await prisma.user.create({ data: { email } });
      const U = user.id;
      await prisma.conceptModuleProfile.create({ data: { userId: U, semester: 1, subjectMain: SUBJ, moduleCode: "M3S" } });
      const lecture = await prisma.conceptLecture.create({ data: { userId: U, uploadId: `up-${email}`, semester: 1, subjectMain: SUBJ, title: "Skalen und Lagemaße", lane: "team", moduleCode: "M3S" } });
      const unit = (handle: string, name: string, tier = "T2", cardKind = "Definition") => prisma.concept.create({
        data: { userId: U, lectureId: lecture.id, semester: 1, subjectMain: SUBJ, handle, name, rank: "B", card: placeholderCard([]), lane: "team", cardKind, moduleCode: "M3S", tier, pageFrom: 1, pageTo: 1 },
      });
      const set = (conceptId: string, handle: string, name: string, tier: string, size: number, ordered = false) =>
        prisma.conceptFactSet.create({ data: { userId: U, conceptId, lectureId: lecture.id, handle, name, tier, size, status: "complete", ordered } });
      let ord = 0;
      const fact = (conceptId: string, handle: string, f: { type?: string; facet?: string; tier: string; subject: string; relation?: string; value: string; setId?: string; pos?: number; status?: string }) =>
        prisma.conceptFact.create({
          data: {
            userId: U, conceptId, lectureId: lecture.id, moduleCode: "M3S", handle, ordinal: ord++, type: f.type ?? "property", facet: f.facet ?? "definition", tier: f.tier,
            subject: f.subject, relation: f.relation ?? "hat", value: f.value, keySlot: "value", text: `${f.subject} ${f.relation ?? "hat"} ${f.value}`, anchor: f.value, page: 1,
            status: f.status ?? "verified", verifiedBy: "flash", setId: f.setId ?? null, setPos: f.setId ? f.pos ?? null : null,
          },
        });
      return { U, lecture, unit, set, fact };
    };

    console.log("card commits");
    const a = await fixture("alice@example.test");
    const A = a.U;
    const skalU = await a.unit("K1", "Skalenniveaus");
    const skalS = await a.set(skalU.id, "S1", "Skalenniveaus", "T1", 4);
    await a.fact(skalU.id, "F1", { tier: "T1", subject: "Skalenniveau", relation: "ist", value: "die Messgenauigkeit einer Variablen", type: "definition" });
    const skalF = await Promise.all(SKALEN.map(([s, v], i) => a.fact(skalU.id, `F${i + 2}`, { tier: "T1", subject: s, value: v, setId: skalS.id, pos: i + 1, facet: "subtypes" })));
    const lageU = await a.unit("K2", "Lagemaße");
    const lageS = await a.set(lageU.id, "S1", "Lagemaße", "T1", 3);
    await a.fact(lageU.id, "F1", { tier: "T1", subject: "Lagemaß", relation: "ist", value: "ein Wert für die Mitte einer Verteilung", type: "definition" });
    const lageF = await Promise.all(LAGE.map((v, i) => a.fact(lageU.id, `F${i + 2}`, { tier: "T1", subject: "Lagemaße", relation: "umfassen", value: v, type: "classification", setId: lageS.id, pos: i + 1, facet: "subtypes" })));
    const varU = await a.unit("K3", "Varianz", "T2", "Construct");
    const courseS = await a.set(varU.id, "S1", "Berechnung der Varianz", "T2", 3, true);
    await a.fact(varU.id, "F1", { tier: "T2", subject: "Varianz", relation: "ist", value: "die mittlere quadrierte Abweichung vom Mittelwert", type: "definition" });
    const courseF = await Promise.all(COURSE.map(([s, v], i) => a.fact(varU.id, `F${i + 2}`, { tier: "T2", subject: s, relation: "", value: v, type: "step", setId: courseS.id, pos: i + 1, facet: "steps" })));
    const streuU = await a.unit("K4", "Streuungsmaße");
    const streuS = await a.set(streuU.id, "S1", "Streuungsmaße", "T2", 2);
    await a.fact(streuU.id, "F1", { tier: "T2", subject: "Streuungsmaß", relation: "beschreibt", value: "wie weit die Werte um die Mitte liegen", type: "definition" });
    const spann = await a.fact(streuU.id, "F2", { tier: "T2", subject: "Streuungsmaße", relation: "umfassen", value: "Spannweite", type: "classification", setId: streuS.id, pos: 1, facet: "subtypes" });
    await a.fact(streuU.id, "F3", { tier: "T2", subject: "Streuungsmaße", relation: "umfassen", value: "Varianz", type: "classification", setId: streuS.id, pos: 2, facet: "subtypes", status: "dropped" });
    const formU = await a.unit("K5", "Verteilungsformen", "T3");
    const formS = await a.set(formU.id, "S1", "Verteilungsformen", "T3", 3);
    await Promise.all(["symmetrisch", "linksschief", "rechtsschief"].map((v, i) => a.fact(formU.id, `F${i + 1}`, { tier: "T3", subject: "Verteilungsformen", relation: "umfassen", value: v, type: "classification", setId: formS.id, pos: i + 1, facet: "subtypes" })));
    const commits = new Map<string, Awaited<ReturnType<typeof fsx.commitCardRevision>>>();
    for (const u of [skalU, lageU, varU, streuU, formU]) commits.set(u.id, await fsx.commitCardRevision(A, u.id, "build", "task-verify-1", now));
    const rowsOf = async (conceptId: string) => prisma.conceptMemory.findMany({ where: { userId: A, conceptId } });
    const rowOf = async (unitId: string) => prisma.conceptMemory.findFirst({ where: { userId: A, unitId } });

    const lageSet = await rowOf(lageS.id);
    check("a list he recalls by name: ONE set row on its settled tier T1, both dates on its intake day (root rule 4)", lageSet?.unitKind === "set" && lageSet.tier === "T1"
      && !!lageSet.ladderDueDate && iso(lageSet.ladderDueDate) === iso(lageSet.nextReviewDate) && !lageSet.sweepOnly);
    check("… its bare members have no row; the unit keeps its definition and the set", (await Promise.all(lageF.map((f) => rowOf(f.id)))).every((r) => r === null)
      && (await rowsOf(lageU.id)).length === 2);
    const skalRows = await rowsOf(skalU.id);
    check("Skalenniveaus: one set row plus a T1 row per claim member (4), with both dates", skalRows.length === 6 && skalRows.filter((r) => r.unitKind === "set").length === 1
      && skalF.every((f) => skalRows.some((r) => r.unitId === f.id && r.tier === "T1" && !!r.ladderDueDate && iso(r.ladderDueDate) === iso(r.nextReviewDate))));
    const courseRows = await rowsOf(varU.id);
    check("a course of statements: no set row, every step a plain T2 fact row, sweep-only without a date", !(await rowOf(courseS.id)) && courseRows.length === 4
      && courseF.every((f) => courseRows.some((r) => r.unitId === f.id && r.unitKind === "fact" && r.sweepOnly && r.nextReviewDate === null && r.ladderDueDate === null)));
    check("a set the verifier left with one askable member: no set row, the survivor a plain fact row", !(await rowOf(streuS.id)) && !!(await rowOf(spann.id))
      && (await rowsOf(streuU.id)).length === 2);
    check("a unit set on T3: no row (library only), and none for its bare members", (await rowsOf(formU.id)).length === 0
      && (commits.get(formU.id)?.introduced?.library ?? 0) === 1);
    const again = await fsx.commitCardRevision(A, lageU.id, "fix", "task-fix-1", now);
    check("a later revision keeps the rows (P2002) and adds none for the bare members", again?.introduced?.created === 0 && (await rowsOf(lageU.id)).length === 2);

    // Turso (prod) raises a unique violation as a raw DriverAdapterError, never P2002 (`src/lib/db.ts › isUniqueViolation`).
    // The c2 refill's „fix“ revision (`team-knowledge-settle.ts › refillFreedSlots`) re-introduces rows that exist: same on that shape.
    const memory = prisma.conceptMemory as unknown as { create: (args: unknown) => Promise<unknown> };
    const create = memory.create;
    const driverError = (message: string) => Object.assign(new Error(message), { name: "DriverAdapterError", cause: { kind: "sqlite", extendedCode: 1, originalMessage: message, message } });
    let rewritten = 0, foreignKey = false;
    memory.create = async (args) => {
      if (foreignKey) throw driverError("SQLITE_CONSTRAINT: SQLite error: FOREIGN KEY constraint failed");
      try { return await create.call(memory, args); } catch (err) {
        if ((err as { code?: string }).code !== "P2002") throw err;
        rewritten++;
        throw driverError("SQLITE_CONSTRAINT: SQLite error: UNIQUE constraint failed: ConceptMemory.unitKind, ConceptMemory.unitId");
      }
    };
    try {
      const fixed = await fsx.commitCardRevision(A, skalU.id, "fix", "task-fix-turso", now).catch((err: Error) => err);
      check("on Turso's error shape: a „fix“ revision keeps every row it re-introduces, creates none and does not throw",
        !(fixed instanceof Error) && fixed?.introduced?.created === 0 && fixed.introduced.existing === skalRows.length && rewritten === skalRows.length
          && (await rowsOf(skalU.id)).length === skalRows.length, fixed instanceof Error ? fixed.message : JSON.stringify(fixed?.introduced));
      foreignKey = true;
      const other = await ms.introduceUnits(A, [{ unitKind: "set", unitId: lageS.id, conceptId: lageU.id, lectureId: a.lecture.id, semester: 1, subjectMain: SUBJ, moduleCode: "M3S", tier: "T1" }], now).catch((err: Error) => err);
      check("… any other driver error still throws", other instanceof Error && /FOREIGN KEY/.test(other.message));
    } finally { memory.create = create; }

    // ── 3. the P9b transition ────────────────────────────────────────────────
    console.log("retireMemberRows");
    const b = await fixture("bob@example.test");
    const bU = await b.unit("K1", "Lagemaße");
    const bS = await b.set(bU.id, "S1", "Lagemaße", "T1", 2);
    const bF = await Promise.all(LAGE.slice(0, 2).map((v, i) => b.fact(bU.id, `F${i + 1}`, { tier: "T1", subject: "Lagemaße", relation: "umfassen", value: v, type: "classification", setId: bS.id, pos: i + 1 })));
    // The rows the P9b engine introduced: every taught member its own fact row, every card set a set row.
    const p9b = (conceptId: string, lectureId: string) => (unitKind: "fact" | "set", unitId: string, tier: "T1" | "T2") =>
      ({ unitKind, unitId, conceptId, lectureId, semester: 1, subjectMain: SUBJ, moduleCode: "M3S", tier, t2Spaced: false });
    const aLage = p9b(lageU.id, a.lecture.id), aVar = p9b(varU.id, a.lecture.id), aStreu = p9b(streuU.id, a.lecture.id), bLage = p9b(bU.id, b.lecture.id);
    await ms.introduceUnits(A, [...lageF.map((f) => aLage("fact", f.id, "T1")), aVar("set", courseS.id, "T2"), aStreu("set", streuS.id, "T2")], now);
    await ms.introduceUnits(b.U, [...bF.map((f) => bLage("fact", f.id, "T1")), bLage("set", bS.id, "T1")], now);
    const before = new Map((await prisma.conceptMemory.findMany({ where: { userId: A } })).map((r) => [r.unitId, r]));
    const retired = await ms.retireMemberRows(A);
    const after = new Map((await prisma.conceptMemory.findMany({ where: { userId: A } })).map((r) => [r.unitId, r]));
    const mutedIds = [...after.values()].filter((r) => r.muted).map((r) => r.unitId);
    check("mutes the bare members' fact rows of a unit set and the set rows of a course and of a shrunk set, nothing else",
      retired.facts === 3 && retired.sets === 2 && same(mutedIds, [...lageF.map((f) => f.id), courseS.id, streuS.id]), JSON.stringify(retired));
    check("… writes no date and keeps every tier: both dates as they were, version + 1 (root rule 4)", mutedIds.every((id) => {
      const x = before.get(id), y = after.get(id);
      return !!x && !!y && iso(x.ladderDueDate) === iso(y.ladderDueDate) && iso(x.nextReviewDate) === iso(y.nextReviewDate) && x.tier === y.tier && y.version === x.version + 1;
    }) && !!after.get(lageF[0].id)?.ladderDueDate);
    check("… keeps the unit sets' rows, the claim members', the course steps' and the survivor's", !after.get(lageS.id)?.muted && !after.get(skalS.id)?.muted
      && skalF.every((f) => after.get(f.id)?.muted === false) && courseF.every((f) => after.get(f.id)?.muted === false) && after.get(spann.id)?.muted === false);
    const twice = await ms.retireMemberRows(A);
    check("idempotent: a second run mutes nothing", twice.facts === 0 && twice.sets === 0);
    check("another user's rows stay as they are", (await prisma.conceptMemory.count({ where: { userId: b.U, muted: true } })) === 0);
    const bob = await ms.retireMemberRows(b.U);
    check("… until his own run: his list's bare members muted, his set row kept", bob.facts === 2 && bob.sets === 0
      && (await prisma.conceptMemory.findFirst({ where: { unitId: bS.id } }))?.muted === false);
    const later = await fsx.commitCardRevision(A, lageU.id, "fix", "task-fix-2", now);
    check("a commit after the transition adds no row and leaves a retired row muted", later?.introduced?.created === 0
      && (await Promise.all(lageF.map((f) => rowOf(f.id)))).every((r) => r?.muted === true));
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
