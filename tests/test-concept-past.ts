// @suite conceptt1only
// Konzept-Lernen team engine — past modules keep only their Kern in his days (owner, 2026-11-24): the rule, the scope map, the plan, the library.
/*
 * DB-backed like tests/test-concept-plan-db.ts (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every
 * instant passed in; statistics fixtures (root rule 12). The owner: „from past semesters most of the stuff rarely needs to come
 * back … doing a lot of stuff in past semesters is junk volume … we can just keep the Kern things“. Pinned:
 * §1 `concept-past.ts › pastModulesOf` — what makes a module past (every exam behind, or an earlier semester without an exam
 *    ahead) and what keeps its T1 rows (a successor he still studies);
 * §2 `concept-t1-only.ts › withPast`, `› restsUnderT1Only` — the derived entry rests facts and lists, never a core, and is
 *    never serialised;
 * §3 on one database: `› readT1OnlySafely` merges it for the study day asked, `› readSwitchesSafely` never;
 *    `concept-plan-candidates.ts › planInputFor` plans a past module's core only; the library summary says so; a resit's
 *    Exam row brings every row back as it stands (no row was written); the night plans by the day it plans, not the one it runs in; `CONCEPT_POLICY.past.keep` "all" is the old plan.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PastInput } from "../src/lib/concepts/concept-past";
import { CONCEPT_POLICY, type ConceptPolicy } from "../src/lib/concepts/concept-policy";
import type { T1OnlyRow } from "../src/lib/concepts/concept-t1-only";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const P: ConceptPolicy["past"] = CONCEPT_POLICY.past;

/** §1 and §2, pure — run after the database is chosen (both modules import src/lib/db.ts). */
async function pure() {
  const { pastModulesOf } = await import("../src/lib/concepts/concept-past");
  const { parseT1Only, pastOn, restsUnderT1Only, serializeT1Only, withPast, withoutResting } = await import("../src/lib/concepts/concept-t1-only");
// §1 the rule
console.log("§1 what is past");
{
  const S1 = { semester: 1, subjectMain: "Statistik I" }, S2 = { semester: 2, subjectMain: "Statistik II" }, LA = { semester: 2, subjectMain: "Lineare Algebra" };
  const base: PastInput = { today: 100, currentSemester: 2, modules: [S1, S2, LA], exams: [], profiles: [] };
  const past = (x: Partial<PastInput>, p = P) => pastModulesOf({ ...base, ...x }, p);
  const keys = (m: Map<string, unknown>) => [...m.keys()].sort().join(",");
  check("defaults: only Kern stays, a successor keeps T1", P.keep === "kern" && P.successorKeepsT1 === true);
  check("no exam: an earlier semester is past, the current one is not", keys(past({})) === "1|Statistik I");
  check("without a settings row only exams decide", past({ currentSemester: null }).size === 0);
  check("an exam behind him makes a module of the current semester past; on his study day or ahead it does not",
    keys(past({ currentSemester: null, exams: [{ ...S2, day: 99 }] })) === "2|Statistik II" && past({ currentSemester: null, exams: [{ ...S2, day: 100 }] }).size === 0 &&
    past({ currentSemester: null, exams: [{ ...S2, day: 140 }] }).size === 0);
  check("two exams: past only when both lie behind", past({ currentSemester: null, exams: [{ ...LA, day: 60 }, { ...LA, day: 120 }] }).size === 0 &&
    keys(past({ currentSemester: null, exams: [{ ...LA, day: 60 }, { ...LA, day: 90 }] })) === "2|Lineare Algebra");
  check("an earlier semester's module with an exam still ahead (a resit) is not past", past({ exams: [{ ...S1, day: 130 }] }).size === 0);
  check("a module known only by its exam or profile counts too",
    keys(past({ modules: [], exams: [{ semester: 1, subjectMain: "Analysis", day: 50 }], profiles: [{ semester: 1, subjectMain: "Logik", moduleCode: "M7", teil: 0, successorCode: null }] })) === "1|Analysis,1|Logik");
  const prof = (m: typeof S1, moduleCode: string, teil = 0, successorCode: string | null = null) => ({ ...m, moduleCode, teil, successorCode });
  const keep = (x: Partial<PastInput>, p = P) => past(x, p).get("1|Statistik I")?.keepT1;
  check("no profile, or one without a successor: Kern only", keep({}) === false && keep({ profiles: [prof(S1, "M24")] }) === false);
  check("a named successor he still studies keeps T1; a past one does not; a code no profile carries yet does",
    keep({ profiles: [prof(S1, "M24", 0, "m30"), prof(S2, "M30")] }) === true &&
    keep({ profiles: [prof(S1, "M24", 0, "M30"), prof(S2, "M30")], exams: [{ ...S2, day: 90 }] }) === false &&
    keep({ profiles: [prof(S1, "M24", 0, "M31")] }) === true);
  check("the same module code in a later semester, and Teil I before its Teil II, keep T1",
    keep({ profiles: [prof(S1, "M24"), prof(S2, "m24")] }) === true && keep({ profiles: [prof(S1, "M24", 1), prof(S2, "M24", 2)] }) === true &&
    keep({ profiles: [prof(S1, "M24"), prof(LA, "M9")] }) === false);
  check("policy: successorKeepsT1 off → Kern only; keep \"all\" → no module is past",
    keep({ profiles: [prof(S1, "M24", 0, "M30"), prof(S2, "M30")] }, { ...P, successorKeepsT1: false }) === false && past({}, { ...P, keep: "all" }).size === 0);
}

// §2 the scope map
console.log("§2 the derived entry");
{
  const row = (o: Partial<T1OnlyRow>): T1OnlyRow => ({ semester: 1, subjectMain: "Statistik I", unitKind: "fact", tier: "T1", focus: "", sweepOnly: false, ...o });
  const kern = withPast(new Map(), new Map([["1|Statistik I", { keepT1: false }]])), t1 = withPast(new Map(), new Map([["1|Statistik I", { keepT1: true }]]));
  check("a past module: a core stays; its T1 and T2 facts, its lists and a focus row rest",
    !restsUnderT1Only(row({ unitKind: "core" }), kern) && restsUnderT1Only(row({}), kern) && restsUnderT1Only(row({ tier: "T2" }), kern) &&
    restsUnderT1Only(row({ unitKind: "set" }), kern) && restsUnderT1Only(row({ focus: "fg" }), kern) && pastOn(kern, "1|Statistik I"));
  check("with a successor its T1 rows stay too, T2 still rests", !restsUnderT1Only(row({}), t1) && !restsUnderT1Only(row({ unitKind: "set" }), t1) && restsUnderT1Only(row({ tier: "T2" }), t1));
  check("another module is untouched; withoutResting filters", !restsUnderT1Only(row({ semester: 2 }), kern) &&
    withoutResting([row({}), row({ unitKind: "core" }), row({ semester: 2, tier: "T2" })], kern).length === 2);
  const stored = parseT1Only(JSON.stringify({ "1|Statistik I": { on: true, at: "2026-11-01T08:00:00.000Z", paused: false, pausedAt: null } }));
  const merged = withPast(stored, new Map([["1|Statistik I", { keepT1: true }], ["1|Analysis", { keepT1: false }]]));
  check("merged beside his switches: both rules hold („Nur T1“ would keep T1; past with a successor keeps it too, T2 rests under both)",
    merged.get("1|Statistik I")?.on === true && merged.get("1|Statistik I")?.past === true && merged.size === 2 && restsUnderT1Only(row({ tier: "T2" }), merged));
  const written = serializeT1Only(merged) ?? "";
  check("the derived entry is never serialised as past", !written.includes("past") && parseT1Only(written).get("1|Statistik I")?.past === undefined);
  check("no past module: the same map, nothing rests", withPast(new Map(), new Map()).size === 0 && !restsUnderT1Only(row({}), new Map()));
}
}

async function db() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-past-test-"));
  const dbUrl = `file:${path.join(dir, "past.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    await pure();
    const T = await import("../src/lib/concepts/concept-t1-only");
    const L = await import("../src/lib/concepts/concept-plan-load");
    const C = await import("../src/lib/concepts/concept-plan-candidates");
    const { fetchLibrarySummary } = await import("../src/lib/concepts/concept-library-queries");
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");

    console.log("§3 the plan and the library");
    const TUE = dayOfIso("2026-11-10");
    const NOW = new Date(berlinDateOfDay(TUE).getTime() + 10 * 3_600_000);
    const OLD = { semester: 1, subjectMain: "Statistik I", moduleCode: "M24" }, CUR = { semester: 2, subjectMain: "Statistik II", moduleCode: "M30" };
    const user = await prisma.user.create({ data: { email: "past@example.test" } });
    const userId = user.id;
    await prisma.appConfig.create({ data: { userId, conceptEngine: "team", currentSemester: 2 } });
    /** A module with a Kern concept (its core row), a T1 and a T2 fact, each with a live card and due today. */
    const seed = async (mod: typeof OLD, n: number) => {
      const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-past-${n}`, ...mod, title: "Streuung", lane: "team", createdAt: berlinDateOfDay(TUE - 200) } });
      const kern = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...mod, handle: "K1", name: `Varianz ${n}`, rank: "A", card: "{}", lane: "team", cardKind: "Definition", kern: true } });
      const row = (unitKind: string, unitId: string, tier: string) => prisma.conceptMemory.create({
        data: { userId, conceptId: kern.id, lectureId: lecture.id, ...mod, unitKind, unitId, tier, phase: "review", stability: 40, reps: 3, lastReviewAt: berlinDateOfDay(TUE - 30),
          lastForm: unitKind === "core" ? "core" : "forward", lastCorrect: true, ladderDueDate: berlinDateOfDay(TUE), nextReviewDate: berlinDateOfDay(TUE) },
      });
      const out: Record<string, string> = { core: kern.id };
      for (const [handle, tier] of [["F1", "T1"], ["F2", "T2"]] as const) {
        const f = await prisma.conceptFact.create({
          data: { userId, conceptId: kern.id, lectureId: lecture.id, moduleCode: mod.moduleCode, handle, type: "definition", facet: "definition", tier, subject: `Varianz ${n} ${handle}`,
            text: `Varianz ${n} ${handle}: die mittlere quadrierte Abweichung`, anchor: `Varianz ${n} ist die mittlere quadrierte Abweichung`, page: 3, status: "verified" },
        });
        await row("fact", f.id, tier);
        await prisma.conceptItem.create({
          data: { userId, ...mod, lectureId: lecture.id, conceptId: kern.id, family: "forward_cue", form: handle === "F1" ? "core" : "forward", lane: "breadth", text: `Varianz ${n} ${handle} – was misst sie? Ein Satz.`, secret: "{}",
            targets: JSON.stringify({ facts: [f.id], sets: [], cores: handle === "F1" ? [kern.id] : [], procedures: [], edges: [], primary: { kind: "fact", id: f.id } }), dedupeKey: `q:forward:${f.id}:T-1`, status: "live" },
        });
        out[tier] = f.id;
      }
      await row("core", kern.id, "T1");
      return out;
    };
    const old = await seed(OLD, 1), cur = await seed(CUR, 2);
    const planned = async (now = NOW, day = TUE) => new Set([...C.planInputFor(await L.loadPlanData(userId, now, day + 1), day).slots.values()].map((s) => s.item.unitId));
    const before = await prisma.conceptMemory.findMany({ where: { userId }, orderBy: { id: "asc" } });

    const scope = await T.readT1OnlySafely(userId, NOW);
    check("an earlier semester without an exam ahead is past; the current one is not; his switches alone never say so",
      T.pastOn(scope, "1|Statistik I") && !T.pastOn(scope, "2|Statistik II") && scope.get("1|Statistik I")?.pastKeepsT1 === false && (await T.readSwitchesSafely(userId)).size === 0);
    const p1 = await planned();
    check("the past module: its core is planned, its T1 and T2 facts rest; the current module is planned in full",
      p1.has(old.core) && !p1.has(old.T1) && !p1.has(old.T2) && p1.has(cur.core) && p1.has(cur.T1) && p1.has(cur.T2), [...p1]);
    const lib = await fetchLibrarySummary(userId, NOW);
    const modOf = (name: string) => lib.modules.find((m) => m.subjectMain === name);
    check("the library says so on the past module's card only", modOf("Statistik I")?.past === "kern" && modOf("Statistik II")?.past === undefined, lib.modules.map((m) => [m.subjectMain, m.past]));

    // the current module's exam: ahead → planned; behind → past the day after
    const exam = await prisma.exam.create({ data: { userId, semester: CUR.semester, subjectMain: CUR.subjectMain, label: "Klausur", date: berlinDateOfDay(TUE + 40) } });
    check("an exam ahead: planned in full", (await planned()).has(cur.T2));
    const after = new Date(berlinDateOfDay(TUE + 41).getTime() + 10 * 3_600_000);
    const s2 = await T.readT1OnlySafely(userId, after);
    check("the day after its exam the module is past; on the exam day it is not",
      T.pastOn(s2, "2|Statistik II") && !T.pastOn(await T.readT1OnlySafely(userId, TUE + 40), "2|Statistik II") && T.pastOn(await T.readT1OnlySafely(userId, TUE + 41), "2|Statistik II"));

    // [bug L2] the night plans the day AFTER it runs in: whether at 22:00 of the exam day or at 02:30, the module is past there
    const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
    const night = async (hour: number, day: number) => new Set([...(await fetchDayPlan(userId, new Date(berlinDateOfDay(day - 1).getTime() + hour * 3_600_000), { day, view: false })).slots.values()].map((s) => s.item.unitId));
    const nights = await Promise.all([night(22, TUE + 41), night(26.5, TUE + 41), night(26.5, TUE + 40)]);
    check("the night after its exam plans (and writes for) its core only; the night before it still plans it in full",
      nights.slice(0, 2).every((p) => p.has(cur.core) && !p.has(cur.T1) && !p.has(cur.T2)) && nights[2].has(cur.T1) && nights[2].has(cur.T2), nights.map((p) => [...p]));

    // a successor he still studies keeps the past module's T1
    await prisma.conceptModuleProfile.create({ data: { userId, ...OLD, teil: 0, successorCode: "M30" } });
    await prisma.conceptModuleProfile.create({ data: { userId, ...CUR, teil: 0, examId: exam.id } });
    const p2 = await planned();
    check("Statistik I names Statistik II as its successor: its T1 fact comes back beside the core, T2 still rests",
      p2.has(old.core) && p2.has(old.T1) && !p2.has(old.T2) && (await fetchLibrarySummary(userId, NOW)).modules.find((m) => m.subjectMain === "Statistik I")?.past === "t1", [...p2]);

    // a resit: every row back as it stands
    await prisma.exam.create({ data: { userId, semester: OLD.semester, subjectMain: OLD.subjectMain, label: "Nachklausur", date: berlinDateOfDay(TUE + 20) } });
    const p3 = await planned();
    const now3 = await prisma.conceptMemory.findMany({ where: { userId }, orderBy: { id: "asc" } });
    check("a resit's exam date brings every row back", p3.has(old.core) && p3.has(old.T1) && p3.has(old.T2));
    check("no memory row was written by the rule (both dates, version, flags as stored)", JSON.stringify(now3) === JSON.stringify(before));

    // the rule off: the old plan
    await prisma.exam.deleteMany({ where: { userId, subjectMain: OLD.subjectMain } });
    (CONCEPT_POLICY.past as { keep: string }).keep = "all";
    const p4 = await planned();
    check("past.keep \"all\": the past module is planned in full, as before the rule", p4.has(old.core) && p4.has(old.T1) && p4.has(old.T2) &&
      (await T.readT1OnlySafely(userId, NOW)).size === 0);
    (CONCEPT_POLICY.past as { keep: string }).keep = "kern";

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

db().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall past-module checks passed");
}).catch((e) => { console.error(e); process.exit(1); });
