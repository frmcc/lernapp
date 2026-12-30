// @suite conceptlibrary
// [owner, 2026-11-18] His order of a module's lectures (`src/lib/concepts/concept-lecture-order.ts`): the request's shape; the
// module's own upload times dealt out in his order (null where an upload keeps its own); a list that is not exactly the module's
// uploads refused (409 "stale") and nothing written; another account's and another module's rows untouched; „VL n“ by his order
// in all six rules (`lectureNumberOf`, the summary's, `lectureInfo`, `loadPlanData`, a seminar's lectures, the Kontrollfragen's
// later uploads) and the summary newest first by it; createdAt never moves; the upload order back writes every row back to null;
// a write cut halfway healed by the next; a later upload last in the order; the route as text. A throwaway SQLite (`prisma db
// push`), a fixed `now`, no dotenv, no model call; statistics content (root rule 12).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (v: unknown) => JSON.stringify(v);
const DAY = 86_400_000;
const NOW = new Date("2026-11-18T10:00:00.000Z");
const at = (daysAgo: number, minute = 0) => new Date(NOW.getTime() - daysAgo * DAY + minute * 60_000);

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-order-test-"));
  const url = `file:${path.join(dir, "order.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${url}`], { stdio: "pipe" });
    process.env.DATABASE_URL = url; // before src/lib/db.ts loads
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
    await run();
  } finally {
    await (await import("../src/lib/db")).prisma.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const O = await import("../src/lib/concepts/concept-lecture-order");
  const { fetchLibrarySummary } = await import("../src/lib/concepts/concept-library-queries");
  const { lectureNumberOf } = await import("../src/lib/concepts/concept-team-view");
  const { lectureInfo } = await import("../src/lib/concepts/concept-item-views");
  const { loadPlanData } = await import("../src/lib/concepts/concept-plan-load");
  const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
  const { seminarLectures } = await import("../src/lib/concepts/concept-attach-module");
  const { attachComposeInput } = await import("../src/lib/concepts/concept-attach-store");

  console.log("§1 the request and the dealing, by themselves");
  const S2 = { semester: 3, subjectMain: "Statistik II" };
  const ok = { ...S2, uploadIds: ["u1", "u2"] };
  check("a module and its uploads, VL 1 first", js(O.parseLectureOrderRequest(ok)) === js(ok));
  check("anything else → null", [null, [], "x", { ...ok, semester: 1.5 }, { ...ok, semester: -1 }, { ...ok, subjectMain: "" }, { ...ok, uploadIds: [] },
    { ...ok, uploadIds: ["u1", "u1"] }, { ...ok, uploadIds: ["u1", ""] }, { ...ok, uploadIds: ["u1", 7] }, { ...ok, uploadIds: Array.from({ length: 401 }, (_, i) => `u${i}`) }]
    .every((b) => O.parseLectureOrderRequest(b) === null));
  const t = (d: number) => new Date(Date.UTC(2026, 9, d));
  const rows = [{ id: "r1", uploadId: "a", createdAt: t(1), orderAt: null }, { id: "r2", uploadId: "a", createdAt: t(2), orderAt: null },
    { id: "r3", uploadId: "b", createdAt: t(5), orderAt: null }, { id: "r4", uploadId: "c", createdAt: t(9), orderAt: null }];
  check("uploads in order: by their earliest time, his where he moved one", js(O.uploadsInOrder(rows)) === js(["a", "b", "c"])
    && js(O.uploadsInOrder([...rows.slice(0, 3), { ...rows[3], orderAt: t(3) }])) === js(["a", "c", "b"]));
  const dealt = O.orderAtOf(rows, ["a", "c", "b"]);
  check("dealt: the module's own times in his order, null on its own", dealt.get("a") === null && dealt.get("c")?.getTime() === t(5).getTime()
    && dealt.get("b")?.getTime() === t(9).getTime());
  check("…an order of other uploads throws", (() => { try { O.orderAtOf(rows, ["a", "b"]); return false; } catch { return true; } })());
  check("the time of a row: his, else its creation", O.orderTimeOf({ orderAt: null, createdAt: t(4) }) === t(4).getTime() && O.orderTimeOf({ orderAt: t(2), createdAt: t(4) }) === t(2).getTime());

  console.log("§2 a module whose „Vorlesung 4“ came before „Vorlesung 3“");
  const A = (await prisma.user.create({ data: { email: "a@order.test" } })).id, B = (await prisma.user.create({ data: { email: "b@order.test" } })).id;
  const M1 = { semester: 1, subjectMain: "Mathematik I" };
  const lecture = (userId: string, uploadId: string, mod: typeof S2, title: string, createdAt: Date) =>
    prisma.conceptLecture.create({ data: { userId, uploadId, ...mod, title, createdAt, lane: "team", moduleCode: mod === S2 ? "M5" : "MA1", status: "ready", buildState: "ready" } });
  const L1a = await lecture(A, "up-1", S2, "Lagemaße", at(40)), L1b = await lecture(A, "up-1", S2, "Streuungsmaße", at(40, 1));
  const L2 = await lecture(A, "up-2", S2, "Wahrscheinlichkeit", at(30));
  const L4 = await lecture(A, "up-4", S2, "Hypothesentests", at(20)), L3 = await lecture(A, "up-3", S2, "Konfidenzintervalle", at(10));
  const F1 = await lecture(A, "up-f1", M1, "Folgen", at(35)), F2 = await lecture(A, "up-f2", M1, "Reihen", at(25));
  const BX = await lecture(B, "up-b", S2, "Lagemaße", at(15));
  const lectures = () => prisma.conceptLecture.findMany({ orderBy: { id: "asc" }, select: { id: true, uploadId: true, createdAt: true, orderAt: true } });
  const before = js(await lectures());
  const set = (uploadIds: string[], userId = A, mod = S2) => O.setLectureOrder(userId, { ...mod, uploadIds });
  const stale = [await set(["up-1", "up-2", "up-3"]), await set(["up-1", "up-2", "up-3", "up-4", "up-f1"]), await set(["up-b"]), await set(["up-1", "up-2", "up-3", "up-4"], B)];
  check("a list that is not exactly the module's uploads now: 409 stale, nothing written", stale.every((r) => !r.ok && r.status === 409 && r.error === "stale")
    && js(await lectures()) === before, stale);
  const swapped = await set(["up-1", "up-2", "up-3", "up-4"]);
  const row = async (id: string) => prisma.conceptLecture.findUniqueOrThrow({ where: { id }, select: { createdAt: true, orderAt: true } });
  const [r3, r4, r1a, r1b, r2, rf, rb] = await Promise.all([L3, L4, L1a, L1b, L2, F1, BX].map((l) => row(l.id)));
  check("the swap: two uploads written, each on the other's time; the rest null", swapped.ok && swapped.changed === 2
    && r3.orderAt?.getTime() === L4.createdAt.getTime() && r4.orderAt?.getTime() === L3.createdAt.getTime()
    && [r1a, r1b, r2, rf, rb].every((r) => r.orderAt === null), [r3, r4]);
  check("createdAt never moves (his study days stay)", [[r3, L3], [r4, L4], [r1a, L1a]].every(([r, l]) => r.createdAt.getTime() === l.createdAt.getTime()));
  check("the same order again writes nothing", js(await set(["up-1", "up-2", "up-3", "up-4"])) === js({ ok: true, changed: 0 }));

  console.log("§3 „VL n“ by his order, everywhere");
  const sum = await fetchLibrarySummary(A, NOW);
  const mine = sum.lectures.filter((l) => l.subjectMain === S2.subjectMain && l.semester === S2.semester);
  check("the summary: newest first by his order, an upload's topics newest first, „VL n“ by it",
    js(mine.map((l) => [l.title, l.lectureNo])) === js([["Hypothesentests", 4], ["Konfidenzintervalle", 3], ["Wahrscheinlichkeit", 2], ["Streuungsmaße", 1], ["Lagemaße", 1]]), mine.map((l) => [l.title, l.lectureNo]));
  check("…another module's as before", js(sum.lectures.filter((l) => l.subjectMain === M1.subjectMain).map((l) => [l.title, l.lectureNo])) === js([["Reihen", 2], ["Folgen", 1]]));
  const full = await prisma.conceptLecture.findMany({ where: { userId: A } });
  const one = async (id: string) => lectureNumberOf(full.find((l) => l.id === id) as (typeof full)[number]);
  check("lectureNumberOf", js(await Promise.all([L1a, L1b, L2, L3, L4].map((l) => one(l.id)))) === js([1, 1, 2, 3, 4]));
  const info = await lectureInfo(A, [L1b.id, L2.id, L3.id, L4.id, F2.id]);
  check("lectureInfo", js([L1b, L2, L3, L4, F2].map((l) => info.get(l.id)?.no)) === js([1, 2, 3, 4, 2]));
  const plan = await loadPlanData(A, NOW, studyDayNumber(NOW) + 7);
  check("the planner's („VL n“ in the day view), the study day still the upload's", js([L1a, L2, L3, L4].map((l) => plan.lectures.get(l.id)?.no)) === js([1, 2, 3, 4])
    && plan.lectures.get(L4.id)?.day === studyDayNumber(L4.createdAt));
  const seminar = (await seminarLectures(A, S2)).map((l) => [l.title, l.vl]);
  check("a seminar's lectures: in his order, numbered by it", js(seminar) === js([["Lagemaße", 1], ["Streuungsmaße", 1], ["Wahrscheinlichkeit", 2], ["Konfidenzintervalle", 3],
    ["Hypothesentests", 4]]), seminar);
  // Kontrollfragen at „Vorlesung 3“: the mapping's later uploads are the later ones in his order (ids in its keyMap, never places)
  const att = await prisma.conceptAttachment.create({ data: { userId: A, uploadId: "up-3", ...S2, kind: "kontrollfragen", name: "Kontrollfragen", format: "pdf", sha256: "k3", pageCount: 1 } });
  const later = async () => (await attachComposeInput(A, att.id))?.uploads.map((u) => [u.uploadId, u.label]);
  const swappedLater = await later();
  check("Kontrollfragen at VL 3: „Vorlesung 4“ is a later upload now, labelled 4", js(swappedLater) === js([["up-3", null], ["up-4", "4 · Hypothesentests"]]), swappedLater);

  console.log("§4 back, a cut write, a later upload");
  check("the upload order back: every row null again", (await set(["up-1", "up-2", "up-4", "up-3"])).ok && js(await lectures()) === before);
  check("…and VL 3's Kontrollfragen see no later upload again (it is the last)", js(await later()) === js([["up-3", null]]), await later());
  await set(["up-1", "up-2", "up-3", "up-4"]);
  await prisma.conceptLecture.updateMany({ where: { uploadId: "up-4" }, data: { orderAt: null } });   // a write cut halfway: two uploads on one time
  const healed = await set(["up-2", "up-1", "up-3", "up-4"]);
  const now = await prisma.conceptLecture.findMany({ where: { userId: A, ...S2 }, select: { id: true, uploadId: true, createdAt: true, orderAt: true } });
  const firsts = new Map<string, number>();
  for (const r of now) firsts.set(r.uploadId, Math.min(firsts.get(r.uploadId) ?? Infinity, O.orderTimeOf(r)));
  check("the next order heals it: his order, a time of its own per upload", healed.ok && js(O.uploadsInOrder(now)) === js(["up-2", "up-1", "up-3", "up-4"])
    && new Set(firsts.values()).size === firsts.size, [...firsts]);
  const L5 = await lecture(A, "up-5", S2, "Regression", at(1));
  const after = await fetchLibrarySummary(A, NOW);
  check("a later upload: last in his order, on top of the list", after.lectures.find((l) => l.id === L5.id)?.lectureNo === 5
    && after.lectures.filter((l) => l.subjectMain === S2.subjectMain && l.semester === S2.semester)[0]?.id === L5.id);
  // a later join adds a topic to the moved „Vorlesung 3“: no orderAt of its own, created after every upload
  const late = await lecture(A, "up-3", S2, "Konfidenzintervalle II", at(0.2));
  const lateRow = await prisma.conceptLecture.findUniqueOrThrow({ where: { id: late.id } });
  const lateSum = await fetchLibrarySummary(A, NOW), lateInfo = await lectureInfo(A, [late.id, L3.id]), latePlan = await loadPlanData(A, NOW, studyDayNumber(NOW) + 7);
  const lateNos = [lateSum.lectures.find((l) => l.id === late.id)?.lectureNo, await lectureNumberOf(lateRow), lateInfo.get(late.id)?.no, latePlan.lectures.get(late.id)?.no];
  check("a topic a later join adds to a moved upload: its siblings' „VL n“ in every rule, beside them in the list", js(lateNos) === js([3, 3, 3, 3])
    && lateInfo.get(L3.id)?.no === 3 && lateSum.lectures.findIndex((l) => l.id === late.id) + 1 === lateSum.lectures.findIndex((l) => l.id === L3.id), lateNos);

  console.log("§5 the route, as text");
  const route = fs.readFileSync("src/app/api/concepts/library/order/route.ts", "utf8");
  check("session 401, the grant 403, engine 409, shape 400, stale 409; no $transaction, no date written", route.includes('{ error: "Unauthorized" }, { status: 401 }')
    && route.includes("status: 403") && route.includes('{ error: "engine" }, { status: 409 }') && route.includes("status: 400") && route.includes("setLectureOrder(")
    && !route.includes("$transaction") && !/ladderDueDate|nextReviewDate/.test(route + fs.readFileSync("src/lib/concepts/concept-lecture-order.ts", "utf8")));
}

main().catch((err) => { console.error(err); process.exit(1); });
