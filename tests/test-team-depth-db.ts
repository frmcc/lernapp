// @suite teamdepthio
// Konzept-Lernen team engine — the depth roles' reducers on a database (team-depth-reducers.ts, team-depth-rejections.ts).
// Third file of `npm run test:teamdepthio`.
/*
 * DB-backed (`prisma db push` into a temp dir, no dotenv, no Turso, no model call): the replies are
 * written inline as a model would, composed and parsed by the roles' own IO so the keyMaps are real.
 * Statistics only (root rule 12). What is pinned (book §5.3.5 K-R8, §7.9, §7.11, K-P4):
 * §1 author_depth — drafts written once (a repeat adds no row), a slot's first rejection → ONE
 * `da:redo`; §2 the blind check's rejections (`withDepthLoop` around the item check's reducer) —
 * first → a re-author keyed by the check, second → exactly ONE pro `chk:esc:<itemId>` with that
 * draft back in `verifying`, never a second escalation of the same draft, an escalation's own
 * rejection ends the loop; §3 author_relearn — a statement rejected twice marks its fact's form
 * unsuitable and never spawns another relearn call.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-depth-db-test-"));
  const dbUrl = `file:${path.join(dir, "depth.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const runs = await import("../src/lib/concepts/concept-team-runs");
    const Q = await import("../src/lib/concepts/concept-team-queue");
    const { depthIO, relearnIO } = await import("../src/lib/quiz/team-depth-io");
    const { depthReducer, relearnReducer } = await import("../src/lib/team/team-depth-reducers");
    const { withDepthLoop } = await import("../src/lib/team/team-depth-rejections");
    const { setItemStatus } = await import("../src/lib/concepts/concept-items-store");
    type Task = import("../src/lib/concepts/concept-team-types").TaskRecord<never>;
    type Reducer = import("../src/lib/concepts/concept-team-types").TeamRoleReducer<unknown, unknown>;

    const NOW = new Date("2026-11-10T20:00:00Z");
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const PAGE = [
      "Standardfehler",
      "Der Standardfehler ist die Streuung der Stichprobenmittelwerte um den Populationsmittelwert.",
      "Der Standardfehler sinkt mit wachsendem Stichprobenumfang.",
      "Die Standardabweichung beschreibt die Streuung der Einzelwerte um ihren Mittelwert.",
    ].join("\n");

    // the world: one statistics lecture, the Kern „Standardfehler“ and its confusion partner
    const userId = (await prisma.user.create({ data: { email: "depth@example.test" } })).id;
    await prisma.appConfig.create({ data: { userId, conceptEngine: "team", language: "german" } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: "up-depth", ...MOD, title: "Stichprobenverteilung", summary: "Standardfehler und Stichprobengröße.", lane: "team", buildState: "ready" } });
    const source = await prisma.conceptSource.create({ data: { userId, uploadId: "up-depth", ordinal: 0, name: "vl5.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 4, semester: 3, subjectMain: MOD.subjectMain, sha256: "depth" } });
    await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId, page: 3, title: "Standardfehler", text: PAGE, words: 40 } });
    let seq = 0;
    const concept = (name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
      data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Construct", buildState: "built", ...extra },
    });
    const fact = (conceptId: string, subject: string, relation: string, value: string, anchor: string, extra: Record<string, unknown> = {}) => prisma.conceptFact.create({
      data: { userId, conceptId, lectureId: lecture.id, moduleCode: MOD.moduleCode, sourceId: source.id, handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1",
        subject, relation, value, keySlot: "subject", text: `${subject} ${relation} ${value}`, anchor, page: 3, match: "exact", status: "verified", verifiedBy: "flash", ...extra },
    });
    const se = await concept("Standardfehler", { kern: true, depth: 2 });
    const sd = await concept("Standardabweichung");
    const fDef = await fact(se.id, "Standardfehler", "ist", "die Streuung der Stichprobenmittelwerte um den Populationsmittelwert",
      "Der Standardfehler ist die Streuung der Stichprobenmittelwerte um den Populationsmittelwert.");
    await fact(se.id, "Standardfehler", "sinkt mit", "wachsendem Stichprobenumfang", "Der Standardfehler sinkt mit wachsendem Stichprobenumfang.",
      { type: "direction", facet: "direction", keySlot: "value", direction: "down" });
    await fact(sd.id, "Standardabweichung", "beschreibt", "die Streuung der Einzelwerte um ihren Mittelwert", "Die Standardabweichung beschreibt die Streuung der Einzelwerte um ihren Mittelwert.");
    await prisma.conceptEdge.create({ data: { userId, fromId: se.id, toId: sd.id, type: "CONFUSED_WITH", basis: "reasoning", feature: "Streuung der Mittelwerte statt der Einzelwerte", status: "active", origin: "reader" } });

    const run = (await runs.createRun({ userId, kind: "night", periodKey: "night:2026-11-11" }, [], NOW)).run;
    const addTask = async (key: string, role: string, input: object, extra: Record<string, unknown> = {}) =>
      (await Q.readTask((await prisma.conceptTask.create({ data: { runId: run.id, userId, key, role, priorityClass: 3, input: JSON.stringify(input), ...extra } })).id))! as unknown as Task;
    const ctxOf = (taskId: string) => ({ userId, language: "german" as const, now: NOW, run, served: null, taskId, warn: () => {} });
    const composeCtx = { userId, language: "german" as const, now: NOW, run, pdf: async () => Buffer.alloc(0), pageTexts: async () => new Map(), formatReminder: false, onlyKeys: null, coalesced: null };
    /** Compose the call as the executor would and save its keyMap on the task (what the reducer resolves with). */
    const composed = async (io: { compose: (c: never, t: never) => Promise<{ keyMap?: Record<string, string> }> }, task: Task) => {
      const keyMap = (await io.compose(composeCtx as never, task as never)).keyMap ?? {};
      await prisma.conceptTask.update({ where: { id: task.id }, data: { keyMap: JSON.stringify(keyMap) } });
      return keyMap;
    };
    const block = (fields: string[]) => ["===ITEM_START===", ...fields, "===ITEM_END==="].join("\n");
    const keyOf = (keyMap: Record<string, string>, id: string, prefix: string) => Object.entries(keyMap).find(([k, v]) => v === id && k.startsWith(prefix))?.[0] ?? "?";
    const items = (prefix: string) => prisma.conceptItem.findMany({ where: { userId, dedupeKey: { startsWith: prefix } }, orderBy: { createdAt: "asc" } });

    console.log("§1 author_depth on the database");
    const slot = { conceptId: se.id, depth: 3, forms: ["vignette"], purpose: "normal", partnerId: sd.id, examFormat: null, lastResult: null };
    const da = await addTask("da:need:se3", "author_depth", { mode: "grounded", slots: [slot] });
    const dkm = await composed(depthIO as never, da);
    const named = block(["SLOT: D1", "FORM: vignette", "OPERATION: vignette", `RULE_OUT: ${keyOf(dkm, sd.id, "P")} (Standardabweichung)`, "ELEMENTS:",
      `- E1 [${keyOf(dkm, fDef.id, "F")}] core: Streuung der Mittelwerte`, "- E2 assign: Standardfehler",
      "TEXT: Eine Forscherin zieht viele Stichproben und fragt, wie stark ihre Mittelwerte streuen. Welcher Kennwert liegt hier vor — der Standardfehler?"]);
    const parsed = depthIO.parse(named, da as never);
    const out1 = await depthReducer.reduce(ctxOf(da.id), da as never, parsed.value as never);
    const d1 = await items(`d:${se.id}:3:`);
    check("a draft that names its concept at depth 3 is retired at once with its reasons (the rule-out read by its key despite the name after it)",
      d1.length === 1 && d1[0].status === "retired" && /name_by_depth/.test(d1[0].rejectReason ?? "") && !/is no partner/.test(d1[0].rejectReason ?? "") && out1.commits?.rejected === 1, d1.map((i) => i.rejectReason));
    check("its slot's first rejection → ONE re-author da:redo:<key> with that slot", out1.followUps.filter((f) => f.role === "author_depth").map((f) => f.key).join() === "da:redo:da:need:se3"
      && JSON.stringify((out1.followUps.find((f) => f.role === "author_depth")?.input as { slots: { conceptId: string }[] }).slots.map((s) => s.conceptId)) === JSON.stringify([se.id]), out1.followUps.map((f) => f.key));
    const again = await depthReducer.reduce(ctxOf(da.id), da as never, parsed.value as never);
    check("a repeat writes no second draft and names the same re-author", (await items(`d:${se.id}:3:`)).length === 1 && again.followUps.some((f) => f.key === "da:redo:da:need:se3"));

    console.log("§2 the blind check's rejections: the depth loop around the item check");
    const loop = withDepthLoop({ reduce: async () => ({ status: "done", followUps: [], warnings: [], commits: {} }) } as Reducer);
    const da2 = await addTask("da:need:se2", "author_depth", { mode: "grounded", slots: [{ ...slot, depth: 2, forms: ["contrast"] }] });
    /** A depth-2 draft of `author`'s D1 that its blind check (`chk`) rejected, as the item check's reducer leaves it. */
    const blindRejected = async (author: Task, chkKey: string, reason: string) => {
      const item = await prisma.conceptItem.create({ data: { userId, ...MOD, lectureId: lecture.id, conceptId: se.id, family: "deep", lane: "depth", depth: 2, form: "contrast",
        text: `Grenze Standardfehler und Standardabweichung ab (${chkKey}).`, secret: JSON.stringify({ family: "deep", ruleOut: null, elements: [] }), dedupeKey: `d:${se.id}:2:${author.id}:D1`,
        targets: JSON.stringify({ facts: [fDef.id], sets: [], cores: [se.id], procedures: [], edges: [], primary: { kind: "core", id: se.id } }), status: "verifying", authorRole: "author_depth", authorTaskId: author.id } });
      const chk = await addTask(chkKey, "item_check", { mode: "solve", itemIds: [item.id], purpose: "draft" });
      await setItemStatus(userId, item.id, "retired", { from: ["verifying"], reason });
      await prisma.conceptItem.update({ where: { id: item.id }, data: { checkTaskId: chk.id } });
      return { item, chk };
    };
    const b1 = await blindRejected(da2, "chk:da:need:se2:solve:0", "leak: nennt den Begriff");
    const o1 = await loop.reduce(ctxOf(b1.chk.id), b1.chk as never, {} as never);
    check("a slot's first blind rejection → ONE re-author keyed by the check, its author's slot asked again", o1.followUps.map((f) => f.key).join() === `da:redo:${b1.chk.key}`
      && (o1.followUps[0]?.input as { slots: { depth: number }[] }).slots[0]?.depth === 2 && o1.commits?.depthRedo === 1, o1.followUps.map((f) => f.key));
    const da3 = await addTask(`da:redo:${b1.chk.key}`, "author_depth", { mode: "grounded", slots: [{ ...slot, depth: 2, forms: ["contrast"] }] });
    const b2 = await blindRejected(da3, `chk:da:redo:${b1.chk.key}:solve:0`, "ambiguous: zwei Antworten passen");
    const o2 = await loop.reduce(ctxOf(b2.chk.id), b2.chk as never, {} as never);
    const esc = o2.followUps.filter((f) => f.key.startsWith("chk:esc:"));
    check("its second → exactly ONE pro check of the better draft (fewest blind reasons, then newest), that draft back in verifying, no third re-author",
      esc.length === 1 && esc[0].tier === "pro" && esc[0].key === `chk:esc:${b2.item.id}` && !o2.followUps.some((f) => f.role === "author_depth")
      && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: b2.item.id } })).status === "verifying", o2.followUps.map((f) => f.key));
    await Q.enqueueTasks(run, o2.followUps, NOW);
    await setItemStatus(userId, b2.item.id, "retired", { from: ["verifying"], reason: "ambiguous: zwei Antworten passen" });
    const o2b = await loop.reduce(ctxOf(b2.chk.id), b2.chk as never, {} as never);
    check("a repeat never escalates the same draft twice (the other blind-rejected draft may take its one turn)", !o2b.followUps.some((f) => f.key === `chk:esc:${b2.item.id}`), o2b.followUps.map((f) => f.key));
    const escTask = await addTask(`chk:esc:${b1.item.id}`, "item_check", { mode: "solve", itemIds: [b1.item.id], purpose: "draft" }, { tier: "pro" });
    await prisma.conceptItem.update({ where: { id: b1.item.id }, data: { checkTaskId: escTask.id } });
    const o3 = await loop.reduce(ctxOf(escTask.id), escTask as never, {} as never);
    check("an escalation's own rejection ends the loop: no re-author, no further check", o3.followUps.length === 0, o3.followUps.map((f) => f.key));

    console.log("§3 author_relearn on the database");
    const deep = await prisma.conceptItem.create({ data: { userId, ...MOD, lectureId: lecture.id, conceptId: se.id, family: "deep", lane: "depth", depth: 3, form: "vignette",
      text: "Warum streuen Mittelwerte großer Stichproben weniger?", dedupeKey: "deep-live", status: "live",
      secret: JSON.stringify({ family: "deep", ruleOut: null, elements: [{ id: "E1", text: fDef.text, factIds: [fDef.id], core: true, kind: "fact" }] }),
      targets: JSON.stringify({ facts: [fDef.id], sets: [], cores: [se.id], procedures: [], edges: [], primary: { kind: "core", id: se.id } }) } });
    const fail = await prisma.conceptAttempt.create({ data: { userId, itemId: deep.id, clientAttemptId: "fail-1", studyDay: 0, submittedAt: NOW, status: "graded", grader: "deep", verdict: "fail",
      recall: 0, op: "fail", mastery: 30, errorRoute: "memory", elements: JSON.stringify([{ id: "E1", mark: "absent", quote: null, verified: false }]) } });
    const target = { attemptId: fail.id, route: "memory", want: ["statement"] };
    const leaky = (t: Task, km: Record<string, string>) => relearnIO.parse(block(["TARGET: T1", "FORM: statement", "BASIS: true",
      "STATEMENT: Es stimmt nicht, dass der Standardfehler die Streuung der Stichprobenmittelwerte ist.", `CORRECTION: Er ist genau diese Streuung. [${keyOf(km, fDef.id, "F")}]`]), t as never);
    const ra1 = await addTask("ra:2026-11-11", "author_relearn", { targets: [target] });
    const r1 = await relearnReducer.reduce(ctxOf(ra1.id), ra1 as never, leaky(ra1, await composed(relearnIO as never, ra1)).value as never);
    const s1 = await items(`r:statement:${fail.id}:`);
    check("a statement that gives its verdict away is retired (statement_verdict); no second relearn call the same day (K-P4)", s1.length === 1 && s1[0].status === "retired"
      && /statement_verdict/.test(s1[0].rejectReason ?? "") && !r1.followUps.some((f) => f.role === "author_relearn") && r1.commits?.unsuitable === 0, s1.map((i) => i.rejectReason));
    const ra2 = await addTask("ra:2026-11-12", "author_relearn", { targets: [target] });
    const r2 = await relearnReducer.reduce(ctxOf(ra2.id), ra2 as never, leaky(ra2, await composed(relearnIO as never, ra2)).value as never);
    const unsuitable = JSON.parse((await prisma.conceptFact.findUniqueOrThrow({ where: { id: fDef.id } })).unsuitableForms ?? "[]") as string[];
    check("its second rejection marks the fact's statement form unsuitable, and still spawns no relearn call", r2.commits?.unsuitable === 1 && unsuitable.includes("statement")
      && !r2.followUps.some((f) => f.role === "author_relearn"), { commits: r2.commits, unsuitable });
  } finally {
    await (await import("../src/lib/db")).prisma.$disconnect().catch(() => undefined);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failures ? `\n${failures} FAIL` : "\nteamdepthio (test-team-depth-db.ts): all checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
