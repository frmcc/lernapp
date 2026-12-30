// @suite conceptknowstore
/**
 * Konzept-Lernen team engine, P9c review — a set's members and rows kept to one rule, run with `npm run
 * test:conceptknowstore` (the rule's first pins: tests/test-concept-member-rows.ts). The pure sibling rule
 * first (`concept-fact-rows.ts › memberRowsOf` under `› setRowPlan`, the flags `team-items-reads.ts ›
 * askableMembers` reads), then on a throwaway SQLite database (`prisma db push`, no dotenv, no Turso, no
 * model call). Statistics content only (root rule 12).
 *
 * Pinned: §1 a member the list recall never asks (a step that states something, a claim TYPE) keeps a
 * row of its own, and a VALUE every member shares is no claim; §2 every card commit reconciles the
 * unit's set and member rows both ways (`concept-row-reconcile.ts › reconcileSetRows`): a set that
 * becomes a unit set after its first commit mutes its members' fact rows, one that stops being one mutes
 * its set row and unmutes the survivor's, a muted set row comes back — only `muted` and the version
 * change, both dates stay (root rule 4) — and a member's cue follows its row (`targets.primary`); §3 a
 * member's cue on its set's row is met by its own answer in the Runde and never counts toward the set's
 * in-Runde criterion (`concept-attempt-grade.ts › moveFor`, `› attemptSignal`,
 * `concept-memory-events.ts › attemptHistory`).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

type RowMember = import("../src/lib/concepts/concept-fact-rows").RowMember;

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : String(d));
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

async function main() {
  // The database first: `team-items-reads.ts` and the reconcile load src/lib/db.ts, which picks its adapter at load.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-reconcile-test-"));
  const dbUrl = `file:${path.join(dir, "rows.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  const { memberRowsOf, setRowPlan } = await import("../src/lib/concepts/concept-fact-rows");
  const { askableMembers } = await import("../src/lib/quiz/team-items-reads");
  const { rowChangesOf } = await import("../src/lib/concepts/concept-row-reconcile");

  // ── §1 the sibling rule ─────────────────────────────────────────────────
  console.log("the sibling rule");
  const m = (id: string, setId: string, subject: string, value: string, o: Partial<RowMember> = {}): RowMember =>
    ({ id, setId, type: "property", keySlot: "value", subject, value, live: true, ...o });
  const steps = [m("s1", "C", "1.", "Hypothesen formulieren", { type: "step" }), m("s2", "C", "2.", "Stichprobe ziehen", { type: "step" }),
    m("s3", "C", "danach", "die Teststatistik wird mit dem kritischen Wert verglichen", { type: "step" })];
  const course = setRowPlan([{ id: "C", muted: false }], steps);
  check("an ordered course with two named steps and one that states something: a unit set, the named steps rowless, the statement step keeps its row",
    course.unitSets.has("C") && same([...course.rowless], ["s1", "s2"]) && same(askableMembers(steps.map((x) => ({ ...x, teachable: true }))).map((x) => x.id), ["s1", "s2"]));
  const mixed = [m("x1", "M", "Median", "", { keySlot: "subject" }), m("x2", "M", "Modus", "", { keySlot: "subject" }),
    m("x3", "M", "Mittelwert", "Intervallskala", { type: "assumption" })];
  check("…two bare names and a claim-type member: the claim, which the list recall never asks, keeps its row",
    same([...setRowPlan([{ id: "M", muted: false }], mixed).rowless], ["x1", "x2"]) && JSON.stringify(memberRowsOf(mixed)) === JSON.stringify({ askable: [true, true, false], row: [false, false, true] }));
  const dup = [m("d1", "D", "Median", "robust gegen Ausreißer"), m("d2", "D", "Median", "der mittlere Wert"), m("d3", "D", "Modus", "der häufigste Wert"), m("d4", "D", "Spannweite", "Maximum minus Minimum")];
  check("…a name two members share: both keep a row (no list recall asks them), the two unique names count for the unit set",
    setRowPlan([{ id: "D", muted: false }], dup).unitSets.has("D") && memberRowsOf(dup).row.slice(0, 2).every(Boolean));
  const first = ["Median", "Modus", "Mittelwert"].map((v, i) => m(`w${i}`, "W", v, "Lagemaß", { type: "classification", keySlot: "subject" }));
  check("a list written member-first (every VALUE „Lagemaß“): each named by its SUBJECT, no claim of its own — all rowless under ONE set row",
    setRowPlan([{ id: "W", muted: false }], first).unitSets.has("W") && setRowPlan([{ id: "W", muted: false }], first).rowless.size === 3
    && memberRowsOf([first[0], { ...first[1], value: "der häufigste Wert" }, first[2]]).row.join() === "true,true,true");
  const ch = rowChangesOf([{ id: "C", muted: false, status: "complete" }, { id: "X", muted: false, status: "dropped" }], [...steps, m("p", "X", "Varianz", "nie negativ")]);
  check("rowChangesOf: unit set unmuted, a dropped set muted; rowless members muted, the others unmuted; cues book on the set or the member",
    same(ch.sets.unmute, ["C"]) && same(ch.sets.mute, ["X"]) && same(ch.facts.mute, ["s1", "s2"]) && same(ch.facts.unmute, ["s3", "p"])
    && ch.booking.get("s1")?.kind === "set" && ch.booking.get("s3")?.kind === "fact" && ch.booking.get("p")?.kind === "fact");

  // ── §2 on a database ─────────────────────────────────────────────────────
  try {
    const { prisma } = await import("../src/lib/db");
    const fsx = await import("../src/lib/concepts/concept-fact-store");
    const { placeholderCard } = await import("../src/lib/concepts/concept-knowledge-store");
    const { ITEM_SELECT } = await import("../src/lib/concepts/concept-items-store");
    const grade = await import("../src/lib/concepts/concept-attempt-grade");
    const { attemptHistory, targetsOf } = await import("../src/lib/concepts/concept-memory-events");

    const now = new Date("2026-10-14T10:00:00Z");
    const SUBJ = "M3 Statistik";
    const user = await prisma.user.create({ data: { email: "carla@example.test" } });
    const U = user.id;
    await prisma.conceptModuleProfile.create({ data: { userId: U, semester: 1, subjectMain: SUBJ, moduleCode: "M3S" } });
    const lecture = await prisma.conceptLecture.create({ data: { userId: U, uploadId: "up-carla", semester: 1, subjectMain: SUBJ, title: "Lagemaße", lane: "team", moduleCode: "M3S" } });
    const unit = await prisma.concept.create({
      data: { userId: U, lectureId: lecture.id, semester: 1, subjectMain: SUBJ, handle: "K1", name: "Lagemaße", rank: "B", card: placeholderCard([]), lane: "team", cardKind: "Definition", moduleCode: "M3S", tier: "T1", pageFrom: 1, pageTo: 1 },
    });
    const set = await prisma.conceptFactSet.create({ data: { userId: U, conceptId: unit.id, lectureId: lecture.id, handle: "S1", name: "Lagemaße", tier: "T1", size: 4, status: "complete", ordered: false } });
    const names = ["Median", "Modus", "Mittelwert", "Quartil"];
    // One member verified, three waiting for his tap (figure-pending): at the build commit the set is no unit set.
    const members = await Promise.all(names.map((v, i) => prisma.conceptFact.create({
      data: {
        userId: U, conceptId: unit.id, lectureId: lecture.id, moduleCode: "M3S", handle: `F${i + 1}`, ordinal: i, type: "classification", facet: "subtypes", tier: "T1",
        subject: "Lagemaße", relation: "umfassen", value: v, keySlot: "value", text: `Lagemaße umfassen ${v}`, anchor: v, page: 1,
        status: i === 0 ? "verified" : "figure_pending", verifiedBy: i === 0 ? "flash" : null, setId: set.id, setPos: i + 1,
      },
    })));
    const [a] = members;
    const item = (key: string, family: string, targets: object) => prisma.conceptItem.create({
      data: { userId: U, semester: 1, subjectMain: SUBJ, moduleCode: "M3S", lectureId: lecture.id, conceptId: unit.id, family, lane: "breadth", text: key, secret: "{}", targets: JSON.stringify(targets), dedupeKey: key, status: "live" },
    });
    const rowOf = (unitId: string) => prisma.conceptMemory.findFirst({ where: { userId: U, unitId } });
    const primaryOf = async (id: string) => targetsOf((await prisma.conceptItem.findFirst({ where: { id }, select: { targets: true } }))?.targets).primary;

    console.log("reconcile at every commit");
    await fsx.commitCardRevision(U, unit.id, "build", "task-build", now);
    const aRow0 = await rowOf(a.id);
    check("build commit with one taught member: no unit set, the member a plain fact row", !!aRow0 && !aRow0.muted && !(await rowOf(set.id)));
    if (!aRow0) throw new Error("no fact row after the build commit");
    const cue = await item("q:1:a", "reverse_cue", { facts: [a.id], primary: { kind: "fact", id: a.id } });
    const list = await item("q:1:s", "set_recall", { facts: members.map((x) => x.id), sets: [set.id], primary: { kind: "set", id: set.id } });

    await prisma.conceptFact.updateMany({ where: { userId: U, setId: set.id, status: "figure_pending" }, data: { status: "verified", verifiedBy: "student" } });
    await fsx.commitCardRevision(U, unit.id, "fix", null, now, "image_ok");
    const setRow1 = await rowOf(set.id), aRow1 = await rowOf(a.id);
    if (!setRow1) throw new Error("no set row after his taps");
    check("his taps make it a unit set: ONE set row, and the member's fact row is muted — never both live (before: the fact row stayed beside the set row)",
      !setRow1.muted && !!aRow1?.muted && aRow1.version === aRow0.version + 1
      && iso(aRow1.ladderDueDate) === iso(aRow0.ladderDueDate) && iso(aRow1.nextReviewDate) === iso(aRow0.nextReviewDate));
    check("…the member's cue now books on the set row; the list recall is untouched",
      (await primaryOf(cue.id))?.kind === "set" && (await primaryOf(list.id))?.id === set.id);

    await prisma.conceptFact.updateMany({ where: { userId: U, setId: set.id, id: { not: a.id } }, data: { status: "retired" } });
    await fsx.commitCardRevision(U, unit.id, "fix", null, now, "image_wrong");
    const setRow2 = await rowOf(set.id), aRow2 = await rowOf(a.id);
    check("three members retired (one survivor): the set row is muted and the survivor's fact row comes back — dates as they were",
      !!setRow2?.muted && aRow2?.muted === false && iso(setRow2.ladderDueDate) === iso(setRow1.ladderDueDate) && iso(aRow2.ladderDueDate) === iso(aRow0.ladderDueDate)
      && (await prisma.conceptMemory.count({ where: { userId: U, unitId: a.id } })) === 1);
    check("…and its cue follows it back to its own row", (await primaryOf(cue.id))?.kind === "fact");

    await prisma.conceptFact.updateMany({ where: { userId: U, setId: set.id, id: { not: a.id } }, data: { status: "verified" } });
    await fsx.commitCardRevision(U, unit.id, "fix", null, now, "restored");
    check("a unit set again: its muted set row is unmuted (before: kept muted by P2002 while its members were rowless), the member's row muted again",
      (await rowOf(set.id))?.muted === false && (await rowOf(a.id))?.muted === true && (await primaryOf(cue.id))?.kind === "set");
    const v = (await rowOf(set.id))?.version;
    await fsx.commitCardRevision(U, unit.id, "fix", null, now, "repeat");
    check("idempotent: a repeated commit changes no row", (await rowOf(set.id))?.version === v);

    // ── §3 the Runde ─────────────────────────────────────────────────────────
    console.log("a member's cue in the Runde");
    const cueB = await item("q:1:b", "reverse_cue", { facts: [members[1].id], primary: { kind: "set", id: set.id } });
    const runde = await prisma.conceptRunde.create({ data: { userId: U, key: "1|M3 Statistik#1@2026-10-14", semester: 1, subjectMain: SUBJ, studyDay: 100 } });
    const attempt = (itemId: string, n: number) => prisma.conceptAttempt.create({
      data: { userId: U, itemId, clientAttemptId: `c${n}`, rundeId: runde.id, studyDay: 100, status: "graded", verdict: "correct", submittedAt: new Date(now.getTime() + n * 60_000), signalSentAt: now },
    });
    const a1 = await attempt(cueB.id, 1), a2 = await attempt(list.id, 2);
    const entry = (itemId: string) => ({ itemId, unitKind: "set" as const, unitId: set.id, planKind: "review", criterion: 2, formKey: "set", minutes: 1, exp: 0, nonPromoting: false, examFormat: false });
    const itemRow = async (id: string) => (await prisma.conceptItem.findFirst({ where: { id }, select: ITEM_SELECT }))!;
    const moveCue = await grade.moveFor(U, runde, a1, await itemRow(cueB.id), entry(cueB.id), "correct");
    const moveList = await grade.moveFor(U, runde, a2, await itemRow(list.id), entry(list.id), "correct");
    check("a member's cue, answered right, is done — the set's criterion 2 is no requeue for it (before: requeued until the set's criterion)",
      moveCue.kind === "done", moveCue);
    check("…and the list recall after it counts only itself toward the set's criterion: one of two, requeued", moveList.kind === "requeue", moveList);
    const sig = await grade.attemptSignal(U, a2.id);
    const hist = await attemptHistory(U, { kind: "set", id: set.id }, null);
    check("the signal and the history count list recalls only: sessionCorrect 1 for the list recall (before: 2 with the member's cue)",
      sig?.sessionCorrect === 1 && hist.find((h) => h.attemptId === a2.id)?.sessionCorrect === 1, { sig: sig?.sessionCorrect, hist: hist.map((h) => h.sessionCorrect) });
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
