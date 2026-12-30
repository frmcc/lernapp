// @suite conceptimage
// Konzept-Lernen team engine — facts read from a picture (the first-use tap, decision (b)) and the procedure memory row (P9b Must 11), on a database.
/*
 * DB-backed (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every instant
 * passed in; statistics fixtures (root rule 12). What is pinned:
 *   §1 the first serve: `imageChecksOf` gives the FIRST study entry resting on an unconfirmed
 *      picture fact its tap (fact and page, never its words), one item per fact, none in a mock,
 *      none once he answered an item on it in another Runde or confirmed it; the Runde view
 *      (`entryViews`) carries it and every other view stays as it was (no `imageCheck` key);
 *   §2 „Stimmt“: `verifiedBy` "student", an unverified one becomes teachable and is introduced;
 *      the same tap again changes nothing;
 *   §3 „Stimmt nicht“: the fact retired (note, revTo), its items retired and out of the open
 *      Runde's queue, the answers its key graded voided (a deep answer that only touched it keeps
 *      its grade), its memory row muted with BOTH dates untouched (root rule 4), the card's next
 *      revision without it; refusals (another user's, a text fact, a dropped one); the tracking
 *      actions `image_ok` / `image_wrong` through `applyImageTracking`, every other action not;
 *   §4 Must 11: a procedure memory row only once a when/steps/formula fact of the unit is taught;
 *   §5 [owner, 2026-11-01] his „Stimmt“ switched off, as the app ships (§1–§4 pin the dormant tap with the switch on): no
 *      first-use tap, no day line for a figure fact or an answered picture fact, and `trustFigureFacts` confirms the figure
 *      facts of built units by code — one revision per unit, rows introduced, a unit still being built waits, a second
 *      night changes nothing, another user's facts stay.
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
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : String(d));

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-image-test-"));
  const dbUrl = `file:${path.join(dir, "image.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const img = await import("../src/lib/concepts/concept-image-facts");
    const { entryViews } = await import("../src/lib/concepts/concept-attempt-views");
    const { commitCardRevision } = await import("../src/lib/concepts/concept-fact-store");
    const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    const { dayTaps } = await import("../src/lib/concepts/concept-library-taps");
    const { trustFigureFacts, FIGURE_TRUSTED_BY } = await import("../src/lib/concepts/concept-tracking");
    type Secret = import("../src/lib/concepts/concept-item-types").ItemSecret;
    const policy = CONCEPT_POLICY.pictureTaps as { on: boolean };
    const shipped = policy.on;
    policy.on = true; // §1–§4: the dormant tap, as it comes back when the switch is on

    const NOW = new Date("2026-10-14T08:00:00Z"); // Wednesday 10:00 Berlin, term
    const TODAY = studyDayNumber(NOW);
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "M3" };
    let seq = 0;
    const at = (min: number) => new Date(NOW.getTime() + min * 60_000);

    async function world(tag: string) {
      const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
      const userId = user.id;
      await prisma.appConfig.create({ data: { userId, language: "german" } });
      const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, ...MOD, title: "Streuungsmaße", lane: "team", discipline: "statistics", createdAt: at(-9000) } });
      const concept = (name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
        data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", tier: "T1", ...extra },
      });
      /** A fact read from a picture: anchorKind image, risk, pro-verified — unless `extra` says otherwise. */
      const fact = (conceptId: string, subject: string, value: string, extra: Record<string, unknown> = {}) => prisma.conceptFact.create({
        data: { userId, conceptId, lectureId: lecture.id, moduleCode: MOD.moduleCode, sourceId: "src-1", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1",
          subject, value, keySlot: "subject", text: `${subject}: ${value}`, anchor: `${subject} | ${value}`, page: 9, anchorKind: "image", match: "exact", risk: true,
          status: "verified", verifiedBy: "pro", ...extra },
      });
      const item = (family: string, text: string, secret: Secret, targets: object, extra: Record<string, unknown> = {}) => prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, family, lane: family === "deep" ? "depth" : "breadth", text, secret: JSON.stringify(secret),
          targets: JSON.stringify({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...targets }), dedupeKey: `k${++seq}`, status: "live", ...extra },
      });
      const runde = (key: string, itemIds: string[], mode = "study") => prisma.conceptRunde.create({
        data: { userId, key, mode, ...{ semester: MOD.semester, subjectMain: MOD.subjectMain }, studyDay: TODAY, startedAt: NOW, queue: JSON.stringify(itemIds),
          items: JSON.stringify(itemIds.map((id) => ({ itemId: id, unitKind: "fact", unitId: null, planKind: "review", criterion: 1, formKey: "reverse", minutes: 0.5, exp: 0, nonPromoting: false, examFormat: false }))) },
      });
      const attempt = (itemId: string, rundeId: string | null, extra: Record<string, unknown> = {}) => prisma.conceptAttempt.create({
        data: { userId, itemId, clientAttemptId: `c${++seq}`, rundeId, studyDay: TODAY, status: "graded", verdict: "correct", submittedAt: NOW, ...extra },
      });
      return { userId, lecture, concept, fact, item, runde, attempt };
    }
    const key = (label: string, ownerId: string): Secret => ({ family: "reverse_cue", key: { label, ownerId, slotType: "term", accept: [{ form: label, origin: "key" }], pending: [] } });
    const onFact = (id: string) => ({ facts: [id], primary: { kind: "fact", id } });

    const w = await world("main");
    const iqr = await w.concept("Interquartilsabstand");
    const range = await w.concept("Spannweite");
    const variance = await w.concept("Varianz");
    const fIqr = await w.fact(iqr.id, "Interquartilsabstand", "Q_3 - Q_1");
    const fRange = await w.fact(range.id, "Spannweite", "x_max - x_min");
    const fVar = await w.fact(variance.id, "Varianz", "mittlere quadrierte Abweichung", { anchorKind: "text", risk: false, page: 4, verifiedBy: "flash" });
    const fGone = await w.fact(range.id, "Spannweite", "robust gegen Ausreißer", { status: "dropped", note: "UNSUPPORTED" });
    const rcIqr = await w.item("reverse_cue", "Wie heißt der Abstand zwischen Q_3 und Q_1?", key("Interquartilsabstand", fIqr.id), onFact(fIqr.id));
    const fwIqr = await w.item("forward_cue", "Interquartilsabstand — wie wird er berechnet?", { family: "forward_cue", elements: [{ id: "E1", text: fIqr.text, factIds: [fIqr.id], core: true, kind: "fact" }] },
      onFact(fIqr.id), { form: "forward" });
    const rcVar = await w.item("reverse_cue", "Wie heißt die mittlere quadrierte Abweichung?", key("Varianz", fVar.id), onFact(fVar.id));
    const rcRange = await w.item("reverse_cue", "Wie heißt x_max - x_min?", key("Spannweite", fRange.id), onFact(fRange.id));
    const deepRange = await w.item("deep", "Grenze Spannweite und Interquartilsabstand ab.", {
      family: "deep", ruleOut: null, elements: [{ id: "E1", text: fRange.text, factIds: [fRange.id], core: false, kind: "fact" }, { id: "E2", text: "robust vs. nicht robust", factIds: [fVar.id], core: true, kind: "fact" }],
    }, { cores: [range.id], primary: { kind: "core", id: range.id } }, { conceptId: range.id, depth: 2, form: "contrast" });

    // §1 the first serve
    console.log("§1 the first serve of an item on a picture fact");
    const r1 = await w.runde("r1", [rcIqr.id, fwIqr.id, rcVar.id, rcRange.id, deepRange.id]);
    const c1 = await img.imageChecksOf(w.userId, r1);
    check("the first entry on each unconfirmed picture fact carries its tap (fact and page); the second item on it and a text fact's item none",
      eq([...c1.entries()], [[rcIqr.id, { factId: fIqr.id, page: 9 }], [rcRange.id, { factId: fRange.id, page: 9 }]]), [...c1.entries()]);
    const views = await entryViews(w.userId, r1, null, NOW);
    const byId = new Map(views.map((v) => [v.id, v]));
    check("the Runde view carries it; every other view has no imageCheck key at all; no view shows the fact's words",
      eq(byId.get(rcIqr.id)?.imageCheck, { factId: fIqr.id, page: 9 }) && !("imageCheck" in (byId.get(fwIqr.id) ?? {})) && !("imageCheck" in (byId.get(rcVar.id) ?? {}))
      && !JSON.stringify(views).includes("Q_3 - Q_1 |"), views.map((v) => [v.id, v.imageCheck ?? null]));
    const subset = await entryViews(w.userId, r1, [fwIqr.id, rcRange.id], NOW);
    check("an appended subset of the Runde keeps the Runde's choice (the first entry, not the first of the subset)",
      !("imageCheck" in subset[0]) && eq(subset[1].imageCheck, { factId: fRange.id, page: 9 }));
    const mock = await w.runde("mock:m1", [rcIqr.id, rcRange.id], "mock");
    check("a mock Runde asks nothing", (await img.imageChecksOf(w.userId, mock)).size === 0 && (await entryViews(w.userId, mock, null, NOW)).every((v) => !("imageCheck" in v)));
    await w.attempt(rcRange.id, r1.id);
    check("an answer inside this Runde keeps the tap on its entry", (await img.imageChecksOf(w.userId, r1)).get(rcRange.id)?.factId === fRange.id);
    const r0 = await w.runde("r0", [fwIqr.id]);
    await w.attempt(fwIqr.id, r0.id, { submittedAt: at(-60) });
    const c1b = await img.imageChecksOf(w.userId, r1);
    check("once he answered any item on the fact in another Runde, it was his first use: no tap any more", !c1b.has(rcIqr.id) && c1b.has(rcRange.id));
    const bob = await world("bob");
    check("another user's Runde sees nothing of his", (await img.imageChecksOf(bob.userId, r1)).size === 0);

    // §2 „Stimmt“
    console.log("§2 „Stimmt“");
    const okTap = await img.confirmImageFact(w.userId, fIqr.id, true, NOW);
    const fIqrNow = await prisma.conceptFact.findUniqueOrThrow({ where: { id: fIqr.id } });
    check("confirmed: verifiedBy student, still verified, no item touched", okTap.ok && okTap.outcome === "confirmed" && fIqrNow.verifiedBy === "student" && fIqrNow.status === "verified"
      && (await prisma.conceptItem.count({ where: { id: { in: [rcIqr.id, fwIqr.id] }, status: "live" } })) === 2, okTap);
    const again = await img.confirmImageFact(w.userId, fIqr.id, true, NOW);
    check("the same tap again changes nothing", again.ok && again.outcome === "unchanged" && (await prisma.conceptFact.findUniqueOrThrow({ where: { id: fIqr.id } })).version === fIqrNow.version);
    const r2 = await w.runde("r2", [rcIqr.id]);
    check("a confirmed fact asks no more", (await img.imageChecksOf(w.userId, r2)).size === 0);
    const pending = await w.fact(iqr.id, "Interquartilsabstand", "mittlere 50 % der Werte", { status: "anchored", verifiedBy: null, facet: "properties" });
    const before = await prisma.conceptMemory.count({ where: { userId: w.userId, unitKind: "fact", unitId: pending.id } });
    const lift = await img.confirmImageFact(w.userId, pending.id, true, NOW);
    const lifted = await prisma.conceptFact.findUniqueOrThrow({ where: { id: pending.id } });
    const liftedRow = await prisma.conceptMemory.findFirst({ where: { userId: w.userId, unitKind: "fact", unitId: pending.id } });
    check("an anchored picture fact he confirms becomes teachable: verified by him, its card revised (fix), its memory row introduced with both dates",
      lift.ok && lift.outcome === "confirmed" && lifted.status === "verified" && lifted.verifiedBy === "student" && before === 0 && !!liftedRow
      && iso(liftedRow.ladderDueDate) === iso(liftedRow.nextReviewDate) && liftedRow.ladderDueDate !== null
      && (await prisma.conceptCardRevision.count({ where: { conceptId: iqr.id, reason: "fix", note: "image_ok" } })) === 1, { lift, liftedRow });

    // §3 „Stimmt nicht“
    console.log("§3 „Stimmt nicht“");
    await commitCardRevision(w.userId, range.id, "build", "t-build", NOW);
    const mem = await prisma.conceptMemory.findFirstOrThrow({ where: { userId: w.userId, unitKind: "fact", unitId: fRange.id } });
    const due = at(3 * 1440), derived = at(4 * 1440);
    await prisma.conceptMemory.update({ where: { id: mem.id }, data: { ladderDueDate: due, nextReviewDate: derived } });
    const keyed = await w.attempt(rcRange.id, r0.id, { submittedAt: at(-50) });
    const deepAnswer = await w.attempt(deepRange.id, r0.id, { submittedAt: at(-40), verdict: null });
    const revBefore = (await prisma.concept.findUniqueOrThrow({ where: { id: range.id } })).cardRev;
    const wrong = await img.applyImageTracking(w.userId, { target: "fact", id: fRange.id, action: "image_wrong" }, NOW);
    const fRangeNow = await prisma.conceptFact.findUniqueOrThrow({ where: { id: fRange.id } });
    check("tracking image_wrong: the fact retired by him, with the note and the card revision it was on",
      !!wrong && wrong.ok && wrong.outcome === "retired" && fRangeNow.status === "retired" && fRangeNow.verifiedBy === "student"
      && fRangeNow.note === img.IMAGE_WRONG_NOTE && fRangeNow.revTo === revBefore, { wrong, fRangeNow });
    const items = await prisma.conceptItem.findMany({ where: { id: { in: [rcRange.id, deepRange.id, rcVar.id] } } });
    const status = new Map(items.map((i) => [i.id, [i.status, i.rejectReason]]));
    check("its items retired (the keyed one and the deep one that cites it), another fact's item untouched",
      eq(status.get(rcRange.id), ["retired", "image_wrong"]) && eq(status.get(deepRange.id), ["retired", "image_wrong"]) && eq(status.get(rcVar.id), ["live", null])
      && !!wrong?.ok && eq([...wrong.retiredItems].sort(), [rcRange.id, deepRange.id].sort()));
    const queue = JSON.parse((await prisma.conceptRunde.findUniqueOrThrow({ where: { id: r1.id } })).queue) as string[];
    check("they left the open Runde's queue; the Runde is named", eq(queue, [rcIqr.id, fwIqr.id, rcVar.id]) && !!wrong?.ok && wrong.rundeIds.includes(r1.id), queue);
    const answers = await prisma.conceptAttempt.findMany({ where: { id: { in: [keyed.id, deepAnswer.id] } } });
    check("the answers its key graded are void (both of the keyed item); a deep answer that only touched it keeps its grade",
      answers.find((a) => a.id === keyed.id)?.status === "void" && answers.find((a) => a.id === deepAnswer.id)?.status === "graded"
      && (await prisma.conceptAttempt.count({ where: { itemId: rcRange.id, status: "void" } })) === 2 && !!wrong?.ok && wrong.voided === 2);
    const memNow = await prisma.conceptMemory.findUniqueOrThrow({ where: { id: mem.id } });
    check("its memory row muted; BOTH dates untouched (root rule 4)", memNow.muted && iso(memNow.ladderDueDate) === iso(due) && iso(memNow.nextReviewDate) === iso(derived));
    const card = await prisma.conceptCardRevision.findFirst({ where: { conceptId: range.id, reason: "fix", note: "image_wrong" } });
    check("the card's next revision no longer lists the fact", !!card && card.rev === revBefore + 1 && !card.card.includes(fRange.id)
      && (await prisma.concept.findUniqueOrThrow({ where: { id: range.id } })).cardRev === revBefore + 1);
    const twice = await img.confirmImageFact(w.userId, fRange.id, false, NOW);
    check("„Stimmt nicht“ again changes nothing; „Stimmt“ on a retired fact is refused",
      twice.ok && twice.outcome === "unchanged" && eq(await img.confirmImageFact(w.userId, fRange.id, true, NOW), { ok: false, reason: "closed" })
      && (await prisma.conceptCardRevision.count({ where: { conceptId: range.id, note: "image_wrong" } })) === 1);
    // P9b review C8: a failure after the retire left an item live, an answer graded and the row unmuted —
    // the repeated tap finishes the cleanup (the card, which lists the fact no more, is not revised again).
    await prisma.conceptItem.update({ where: { id: rcRange.id }, data: { status: "live", rejectReason: null } });
    await prisma.conceptAttempt.update({ where: { id: keyed.id }, data: { status: "graded" } });
    await prisma.conceptMemory.update({ where: { id: mem.id }, data: { muted: false } });
    const finish = await img.confirmImageFact(w.userId, fRange.id, false, NOW);
    const left = await Promise.all([prisma.conceptItem.findUniqueOrThrow({ where: { id: rcRange.id } }), prisma.conceptAttempt.findUniqueOrThrow({ where: { id: keyed.id } }),
      prisma.conceptMemory.findUniqueOrThrow({ where: { id: mem.id } })]);
    check("a repeated „Stimmt nicht“ finishes a cleanup a failure cut short: the item retired, the answer void, the row muted, no second card revision; then nothing is left",
      finish.ok && finish.outcome === "retired" && eq(finish.retiredItems, [rcRange.id]) && left[0].status === "retired" && left[1].status === "void" && left[2].muted
      && (await prisma.conceptCardRevision.count({ where: { conceptId: range.id, note: "image_wrong" } })) === 1
      && (await img.confirmImageFact(w.userId, fRange.id, false, NOW)).ok && (await img.confirmImageFact(w.userId, fRange.id, false, NOW) as { outcome?: string }).outcome === "unchanged", finish);
    check("refused: another user's fact, a text fact, a dropped picture fact",
      eq(await img.confirmImageFact(bob.userId, fIqr.id, false, NOW), { ok: false, reason: "fact" })
      && eq(await img.confirmImageFact(w.userId, fVar.id, false, NOW), { ok: false, reason: "not_image" })
      && eq(await img.confirmImageFact(w.userId, fGone.id, false, NOW), { ok: false, reason: "closed" })
      && (await prisma.conceptFact.findUniqueOrThrow({ where: { id: fVar.id } })).status === "verified");
    check("the tracking actions: only image_ok / image_wrong on a fact; the figure, plan and mute actions are not this tap's",
      (await img.applyImageTracking(w.userId, { target: "fact", id: fIqr.id, action: "figure_ok" }, NOW)) === null
      && (await img.applyImageTracking(w.userId, { target: "fact", id: fIqr.id, action: "mute" }, NOW)) === null
      && eq(await img.applyImageTracking(w.userId, { target: "concept", id: iqr.id, action: "image_ok" }, NOW), { ok: false, reason: "not_image" })
      && (await img.applyImageTracking(w.userId, { target: "fact", id: fIqr.id, action: "image_ok" }, NOW))?.ok === true);

    // §4 Must 11
    console.log("§4 a procedure memory row needs a taught when/steps/formula fact (Must 11)");
    const ttest = await w.concept("t-Test für unabhängige Stichproben", { cardKind: "Procedure" });
    await prisma.conceptProcedure.create({ data: { userId: w.userId, conceptId: ttest.id, handle: "P1", status: "active" } });
    await w.fact(ttest.id, "t-Test", "Normalverteilung der Werte in beiden Gruppen", { facet: "assumptions", anchorKind: "text", risk: false });
    const procRows = () => prisma.conceptMemory.findMany({ where: { userId: w.userId, conceptId: ttest.id, unitKind: "procedure" } });
    const b1 = await commitCardRevision(w.userId, ttest.id, "build", "t-proc-1", NOW);
    check("a Procedure unit with only an assumptions fact: its fact is introduced, no procedure row",
      !!b1 && b1.buildState === "built" && (await procRows()).length === 0
      && (await prisma.conceptMemory.count({ where: { userId: w.userId, conceptId: ttest.id, unitKind: "fact" } })) === 1);
    const draft = await w.fact(ttest.id, "t-Test", "t = Mittelwertsdifferenz / Standardfehler", { facet: "formula", anchorKind: "text", risk: false, status: "anchored", verifiedBy: null, type: "formula" });
    await commitCardRevision(w.userId, ttest.id, "fix", "t-proc-2", NOW);
    check("a formula fact still waiting for the verifier (not taught) adds no procedure row", (await procRows()).length === 0);
    await prisma.conceptFact.update({ where: { id: draft.id }, data: { status: "verified", verifiedBy: "pro" } });
    await commitCardRevision(w.userId, ttest.id, "fix", "t-proc-3", NOW);
    const rows = await procRows();
    check("once the formula fact is taught: one procedure row, spaced from its intake day with both dates", rows.length === 1
      && rows[0].ladderDueDate !== null && iso(rows[0].ladderDueDate) === iso(rows[0].nextReviewDate) && rows[0].stage === 1, rows);
    await commitCardRevision(w.userId, ttest.id, "fix", "t-proc-4", NOW);
    check("a later revision keeps the one row", (await procRows()).length === 1);

    // §5 his „Stimmt“ switched off
    console.log("§5 his „Stimmt“ off: no tap, no day line, the night confirms figure facts");
    check("the app ships with his „Stimmt“ off", shipped === false);
    const z = await world("off");
    const zPic = await z.concept("Variationskoeffizient", { buildState: "built" });
    const pf = await z.fact(zPic.id, "Variationskoeffizient", "s / Mittelwert");
    const rcPf = await z.item("reverse_cue", "Wie heißt s / Mittelwert?", key("Variationskoeffizient", pf.id), onFact(pf.id));
    const figure = (conceptId: string, subject: string, value: string, who = z, facet = "definition") => who.fact(conceptId, subject, value,
      { status: "figure_pending", verifiedBy: null, anchorKind: "figure", match: "figure", anchor: `[Abbildung S. 9: ${subject}]`, facet });
    const zFig = await z.concept("Boxplot", { buildState: "built" });
    const ff = [await figure(zFig.id, "Boxplot", "Box von Q_1 bis Q_3"), await figure(zFig.id, "Boxplot", "Strich in der Box: Median", z, "properties")];
    const zBusy = await z.concept("Whisker", { buildState: "pending" });
    const ffBusy = await figure(zBusy.id, "Whisker", "bis zum 1,5-fachen Interquartilsabstand");
    const zr = await z.runde("z1", [rcPf.id]);
    const tapsWith = async (on: boolean) => { policy.on = on; try { return [(await img.imageChecksOf(z.userId, zr)).size, (await dayTaps(z.userId, TODAY)).figures.length]; } finally { policy.on = false; } };
    check("an unconfirmed picture fact: its first-use tap only while the switch is on, never in a Runde view of the shipped app",
      eq((await tapsWith(true))[0], 1) && eq((await tapsWith(false))[0], 0) && (await entryViews(z.userId, zr, null, NOW)).every((v) => !("imageCheck" in v)));
    await z.attempt(rcPf.id, (await z.runde("z0", [rcPf.id])).id, { submittedAt: at(-30) });
    check("two figure facts of a built unit and the picture fact he answered unconfirmed: three day lines while on (a unit still being built none), none off",
      eq(await tapsWith(true), [0, 3]) && eq(await tapsWith(false), [0, 0]));
    const bobUnit = await bob.concept("Boxplot", { buildState: "built" });
    const bobFig = await figure(bobUnit.id, "Boxplot", "Ausreißer als Punkte", bob);
    const trusted = await trustFigureFacts(z.userId, NOW);
    const ffNow = await prisma.conceptFact.findMany({ where: { id: { in: ff.map((f) => f.id) } } });
    const ffRows = await prisma.conceptMemory.findMany({ where: { userId: z.userId, unitKind: "fact", unitId: { in: ff.map((f) => f.id) } } });
    const autoRevs = await prisma.conceptCardRevision.findMany({ where: { conceptId: zFig.id, reason: "fix", note: "figure_auto" } });
    check("the night confirms both figure facts by code (never „student“) with ONE revision of their unit that lists them taught",
      trusted === 2 && ffNow.every((f) => f.status === "verified" && f.verifiedBy === FIGURE_TRUSTED_BY) && FIGURE_TRUSTED_BY === "code" && autoRevs.length === 1
      && !(JSON.parse(autoRevs[0].card) as { pending?: { figure?: string[] } }).pending?.figure?.length, { trusted, ffNow: ffNow.map((f) => [f.status, f.verifiedBy]), autoRevs: autoRevs.length });
    check("…their memory rows introduced, both dates set and equal (root rule 4)",
      ffRows.length === 2 && ffRows.every((r) => r.ladderDueDate !== null && iso(r.ladderDueDate) === iso(r.nextReviewDate)), ffRows);
    check("a unit still being built waits for a later night; another user's figure fact stays",
      (await prisma.conceptFact.findUniqueOrThrow({ where: { id: ffBusy.id } })).status === "figure_pending"
      && (await prisma.conceptFact.findUniqueOrThrow({ where: { id: bobFig.id } })).status === "figure_pending");
    check("a second night confirms nothing and revises nothing",
      (await trustFigureFacts(z.userId, NOW)) === 0 && (await prisma.conceptCardRevision.count({ where: { conceptId: zFig.id, note: "figure_auto" } })) === 1);

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptimage: all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
