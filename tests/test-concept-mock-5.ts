// @suite conceptmock
// Konzept-Lernen team engine — the holdout author's reducer on a database (team-exam-reducers.ts; the item check after it).
// Fifth file of `npm run test:conceptmock`; the parser and composer over fake reads: tests/test-concept-mock-2.ts.
/*
 * DB-backed (`prisma db push` into a temp dir, no dotenv, no Turso, no model call): each call composed by the role's own IO (its
 * keyMap saved on the task), replies written inline, parsed by the IO, reduced by `holdoutReducer`. Pinned (book §7.12; K-E2,
 * SK12-12, SK12-20): §1 the retagged drafts, their blind checks, a re-run without self-echo, idempotence; §2 the families' own
 * checks, the bank echo (a practised list's cue too), the ONE `:r1`; §3 the registered item check over holdout drafts.
 */
// SECTIONS (grep "^// §"):
//   §1 drafts · §2 rejections · §3 the item check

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

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-mock-5-test-"));
  const dbUrl = `file:${path.join(dir, "mock.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const runs = await import("../src/lib/concepts/concept-team-runs");
    const Q = await import("../src/lib/concepts/concept-team-queue");
    const { holdoutIO } = await import("../src/lib/quiz/team-exam-io");
    const { holdoutReducer, HOLDOUT_ECHO } = await import("../src/lib/team/team-exam-reducers");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    const { unitBanks } = await import("../src/lib/concepts/concept-items-store");
    const { selectItemForUnit } = await import("../src/lib/concepts/concept-item-select");
    type Task = import("../src/lib/concepts/concept-team-types").TaskRecord<never>;
    type Outcome = import("../src/lib/concepts/concept-team-types").ReduceOutcome;
    type Call = import("../src/lib/concepts/concept-team-types").ComposedCall;

    const NOW = new Date("2027-01-20T20:00:00Z");
    const MOD = { semester: 1, subjectMain: "Statistik I", moduleCode: "M2" };
    /** The facts as [subject, relation, value]; each anchor is „Die|Der <subject> <relation> <value>.“ on page 3. */
    const F = {
      sd: ["Standardabweichung", "ist", "die Wurzel aus der Varianz"], var: ["Varianz", "ist", "die mittlere quadrierte Abweichung vom Mittelwert"],
      cov: ["Kovarianz", "beschreibt", "das gemeinsame Streuen zweier Variablen"], range: ["Spannweite", "ist", "die Differenz zwischen Maximum und Minimum"],
      seDef: ["Standardfehler", "ist", "die Streuung der Stichprobenmittelwerte um den Populationsmittelwert"], seN: ["Standardfehler", "sinkt mit", "wachsendem Stichprobenumfang"],
    } as const;
    const anchorOf = ([sub, rel, val]: readonly string[]) => `${sub.startsWith("Standardf") ? "Der" : "Die"} ${sub} ${rel} ${val}.`;
    const SCALES = [["Nominalskala", "Kategorien ohne Rangordnung"], ["Ordinalskala", "Rangordnung ohne gleiche Abstände"], ["Intervallskala", "gleiche Abstände ohne natürlichen Nullpunkt"],
      ["Verhältnisskala", "gleiche Abstände mit natürlichem Nullpunkt"]];
    const PAGE = ["Streuungsmaße und Standardfehler", ...Object.values(F).map(anchorOf), `Skalenniveaus: ${SCALES.map(([n], i) => `${i + 1}. ${n}`).join(" ")}`].join("\n");
    const PRACTICE_SET = "Nenne die vier Skalenniveaus in der richtigen Reihenfolge.";
    const PRACTICE_RANGE = "Wie heißt die Differenz zwischen dem größten und dem kleinsten Wert einer Verteilung?";

    /** One student's world: a lecture, its facts, a list, the Kern „Standardfehler“ with its partner, two practice items, a
     *  ready mock over `slots` and its run. */
    let users = 0;
    async function world(slots: (w: { [k: string]: string }) => { format: string; unitKind: string; unitId: string; points: number }[]) {
      const userId = (await prisma.user.create({ data: { email: `mock${++users}@example.test` } })).id;
      await prisma.appConfig.create({ data: { userId, conceptEngine: "team", language: "german" } });
      const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${users}`, ...MOD, title: "Streuung und Stichproben", summary: "Streuungsmaße.", lane: "team", buildState: "ready" } });
      const source = await prisma.conceptSource.create({ data: { userId, uploadId: `up-${users}`, ordinal: 0, name: "vl3.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 4,
        semester: 1, subjectMain: MOD.subjectMain, sha256: `s${users}` } });
      await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId, page: 3, title: "Streuungsmaße", text: PAGE, words: 80 } });
      let seq = 0;
      const concept = (name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
        data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", buildState: "built", ...extra } });
      const fact = (conceptId: string, [subject, relation, value]: readonly string[], anchor = anchorOf([subject, relation, value]), extra: Record<string, unknown> = {}) => prisma.conceptFact.create({
        data: { userId, conceptId, lectureId: lecture.id, moduleCode: MOD.moduleCode, sourceId: source.id, handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1",
          subject, relation, value, keySlot: "subject", text: `${subject} ${relation} ${value}`, anchor, page: 3, match: "exact", status: "verified", verifiedBy: "flash", ...extra } });
      const [cSd, cVar, cCov, cRange, cSk] = [await concept("Standardabweichung"), await concept("Varianz"), await concept("Kovarianz"), await concept("Spannweite"), await concept("Skalenniveaus")];
      const cSe = await concept("Standardfehler", { kern: true, cardKind: "Construct" });
      const fSd = await fact(cSd.id, F.sd, undefined, { accept: JSON.stringify([{ form: "Standardabweichung", origin: "key" }]) });
      const [fVar, fCov, fRange, fSeDef] = [await fact(cVar.id, F.var), await fact(cCov.id, F.cov), await fact(cRange.id, F.range), await fact(cSe.id, F.seDef)];
      const fSeN = await fact(cSe.id, F.seN, undefined, { type: "direction", facet: "direction", keySlot: "value", direction: "down" });
      await prisma.conceptEdge.create({ data: { userId, fromId: cSe.id, toId: cSd.id, type: "CONFUSED_WITH", basis: "reasoning", feature: "Streuung der Mittelwerte statt der Einzelwerte", status: "active", origin: "reader" } });
      const set = await prisma.conceptFactSet.create({ data: { userId, conceptId: cSk.id, lectureId: lecture.id, handle: "S1", name: "Skalenniveaus", ordered: true, size: 4, status: "complete", page: 3, anchor: "Skalenniveaus" } });
      const members = [];
      for (const [i, [name, value]] of SCALES.entries()) {
        members.push(await fact(cSk.id, [name, "ist", value], `${i + 1}. ${name}`, { type: "sequence", facet: "properties", keySlot: "subject", setId: set.id, setPos: i + 1,
          accept: JSON.stringify([{ form: name, origin: "key" }]) }));
      }
      const item = (dedupeKey: string, conceptId: string, family: string, text: string, secret: object, targets: object) => prisma.conceptItem.create({
        data: { userId, ...MOD, lectureId: lecture.id, conceptId, family, lane: "breadth", text, secret: JSON.stringify(secret), status: "live", dedupeKey, authorRole: "author_quick",
          targets: JSON.stringify({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...targets }) } });
      await item(`q:set:${set.id}:old`, cSk.id, "set_recall", PRACTICE_SET, {}, { facts: members.map((m) => m.id), sets: [set.id], primary: { kind: "set", id: set.id } });
      const practiceRange = await item(`q:reverse:${fRange.id}:old`, cRange.id, "reverse_cue", PRACTICE_RANGE, { family: "reverse_cue", key: { label: "Spannweite", ownerId: fRange.id,
        slotType: "term", accept: [{ form: "Spannweite", origin: "key" }], pending: [] } }, { facts: [fRange.id], primary: { kind: "fact", id: fRange.id } });
      const ids = { fSd: fSd.id, fVar: fVar.id, fCov: fCov.id, fRange: fRange.id, cSe: cSe.id, set: set.id };
      const blueprint = { durationMin: 60, slots: slots(ids).map((s) => ({ ...s, itemId: null, fresh: true })) };
      const mock = await prisma.conceptMock.create({ data: { userId, ...MOD, examId: `E-${users}`, plannedDay: new Date("2027-02-01T11:00:00Z"), status: "ready", durationMin: 60,
        blueprint: JSON.stringify(blueprint) } });
      const run = (await runs.createRun({ userId, kind: "mock", periodKey: `mock:${mock.id}` }, [], NOW)).run;
      const slotIds = blueprint.slots.map((s) => `${s.unitKind}:${s.unitId}`);
      const addTask = async (key: string, role: string, input: object) =>
        (await Q.readTask((await prisma.conceptTask.create({ data: { runId: run.id, userId, key, role, priorityClass: 3, input: JSON.stringify(input) } })).id))! as unknown as Task;
      const ctxOf = (taskId: string) => ({ userId, language: "german" as const, now: NOW, run, served: null, taskId, warn: () => {} });
      /** Compose as the executor would and save the keyMap on the task. */
      const compose = async (io: unknown, task: Task, onlyKeys: string[] | null = null) => {
        const call = await (io as { compose: (c: unknown, t: unknown) => Promise<Call> }).compose({ userId, language: "german", now: NOW, run, pdf: async () => Buffer.alloc(0),
          pageTexts: async () => new Map(), formatReminder: false, onlyKeys, coalesced: null }, task), keyMap = call.keyMap ?? {};
        await prisma.conceptTask.update({ where: { id: task.id }, data: { keyMap: JSON.stringify(keyMap) } });
        return { keyMap, text: call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n") };
      };
      const items = () => prisma.conceptItem.findMany({ where: { userId, dedupeKey: { startsWith: `ho:${mock.id}:` } }, orderBy: { dedupeKey: "asc" } });
      return { userId, lecture, mock, run, ids, slotIds, practiceRange, addTask, ctxOf, compose, items, cSd, cSe, fSd, fSeDef, fSeN, fCov };
    }

    const block = (fields: string[]) => ["===ITEM_START===", ...fields, "===ITEM_END==="].join("\n");
    const keyOf = (keyMap: Record<string, string>, id: string, prefix: string) => Object.entries(keyMap).find(([k, v]) => v === id && k.startsWith(prefix))?.[0] ?? "?";
    /** A slot's candidate lines in a composed call: K key → value. */
    const candidatesOf = (text: string, slot: string) => new Map([...(text.split(`SLOT: ${slot}\n`)[1]?.split("===SLOT_END===")[0] ?? "").matchAll(/^- (K\d+) \w+: (.+?) \[/gm)]
      .map((m) => [m[1], m[2]] as [string, string]));
    const keyOfValue = (cands: Map<string, string>, value: string) => [...cands].find(([, v]) => v === value)?.[0] ?? "?";
    const VIGNETTE = "Zwei Teams schätzen denselben Mittelwert der Population: Team A zieht Stichproben mit 20 Personen, Team B mit 200. Die Mittelwerte von Team B liegen enger beieinander. Welcher Kennwert erfasst diese Enge — und warum nicht die Standardabweichung?";
    const deepBlock = (km: Record<string, string>, w: Awaited<ReturnType<typeof world>>, elements?: string[]) => block([
      "SLOT: H3", "FAMILY: deep", "FORM: vignette", "OPERATION: vignette", `RULE_OUT: ${keyOf(km, w.cSd.id, "P")}`, "ELEMENTS:",
      ...(elements ?? [`- E1 [${keyOf(km, w.fSeN.id, "F")}] core: der Standardfehler sinkt mit wachsendem Stichprobenumfang`, `- E2 [${keyOf(km, w.fSeDef.id, "F")}] assign: Standardfehler`,
        `rule_out: schließt Standardabweichung aus mit Merkmal Streuung der Einzelwerte [${keyOf(km, w.fSd.id, "F")}]`]), `TEXT: ${VIGNETTE}`]);

    // §1 drafts
    console.log("§1 drafts: one per slot, retagged as the mock's holdout, sent to the blind check");
    const A = await world((u) => [
      { format: "open_short", unitKind: "fact", unitId: u.fSd, points: 20 }, { format: "sc", unitKind: "fact", unitId: u.fVar, points: 20 },
      { format: "case", unitKind: "core", unitId: u.cSe, points: 30 }, { format: "open_short", unitKind: "set", unitId: u.set, points: 15 },
      { format: "mc", unitKind: "fact", unitId: u.fCov, points: 15 },
    ]);
    const ta = await A.addTask(`ho:${A.mock.id}`, "author_holdout", { mockId: A.mock.id, slotIds: A.slotIds, factIds: [] });
    const ca = await A.compose(holdoutIO, ta);
    const scA = candidatesOf(ca.text, "H2"), stA = candidatesOf(ca.text, "H5");
    const scOption = (v: string) => (v.length < 12 ? `${v} der Messwerte` : v);
    const replyA = [
      block(["SLOT: H1", "FAMILY: reverse", "TEXT: Welches Streuungsmaß erhält man als Quadratwurzel der Varianz?", "ALT: -", "KEY_ALT: -"]),
      block(["SLOT: H2", "FAMILY: sc", "STEM: Welches Maß mittelt die quadrierten Abweichungen aller Werte von ihrem Durchschnitt?", "KEY: Varianz der Messwerte",
        ...[...scA].flatMap(([k, v], i) => [`DISTRACTOR_${i + 1}: ${k} | ${scOption(v)}`, `WHY_${i + 1}: Dieses Maß beschreibt etwas anderes. [${keyOf(ca.keyMap, A.ids.fVar, "F")}]`])]),
      deepBlock(ca.keyMap, A),
      block(["SLOT: H4", "FAMILY: set", "TEXT: Nennen Sie die vier Skalenniveaus aufsteigend nach ihrem Informationsgehalt, in der richtigen Reihenfolge.", "ALT: -", "KEY_ALT: -"]),
      block(["SLOT: H5", "FAMILY: statement", `BASIS: ${keyOfValue(stA, "Spannweite")}`, "STATEMENT: Die Spannweite gibt an, wie stark zwei Variablen gemeinsam streuen.",
        `CORRECTION: Das gemeinsame Streuen erfasst die Kovarianz. [${keyOf(ca.keyMap, A.ids.fCov, "F")}]`]),
    ].join("\n");
    const pa = holdoutIO.parse(replyA, ta as never);
    const outA = await holdoutReducer.reduce(A.ctxOf(ta.id), ta as never, pa.value) as Outcome;
    const draftsA = await A.items();
    const bySlot = new Map(draftsA.map((d) => [d.dedupeKey.slice(`ho:${A.mock.id}:`.length), d]));
    check("one draft per slot, dedupe ho:<mockId>:<slotId>, all verifying: a fresh wording passes every check",
      pa.ok && eq([...bySlot.keys()].sort(), [...A.slotIds].sort()) && draftsA.every((d) => d.status === "verifying" && !d.rejectReason), draftsA.map((d) => [d.dedupeKey, d.rejectReason]));
    const FORMATS = ["open_short", "sc", "case", "open_short", "mc"], FAMILIES = ["reverse_cue", "single_choice", "deep", "set_recall", "statement"];
    check("…holdout, author_holdout, concept_holdout_author, the slot's exam format and family",
      A.slotIds.every((id, i) => { const d = bySlot.get(id); return !!d && d.holdout && d.authorRole === "author_holdout" && d.promptKey === "concept_holdout_author"
        && d.examFormat === FORMATS[i] && d.family === FAMILIES[i] && d.authorTaskId === ta.id && d.runId === A.run.id && d.lectureId === A.lecture.id; }), draftsA.map((d) => [d.family, d.examFormat]));
    const checksA = outA.followUps.filter((f) => f.role === "item_check");
    const checked = checksA.flatMap((f) => (f.input as { itemIds: string[] }).itemIds);
    check("blind checks of every verifying draft by mode, after the author; no `:r1`",
      eq(checksA.map((f) => f.key).sort(), [`chk:ho:${A.mock.id}:candidates:0`, `chk:ho:${A.mock.id}:options:context:0`, `chk:ho:${A.mock.id}:options:world:0`, `chk:ho:${A.mock.id}:solve:0`])
      && eq([...new Set(checked)].sort(), draftsA.map((d) => d.id).sort()) && checksA.every((f) => eq(f.deps, [ta.key])) && outA.followUps.length === 4
      && outA.commits?.verifying === 5 && outA.commits?.rejected === 0, [outA.followUps.map((f) => f.key), outA.commits]);
    const again = await holdoutReducer.reduce(A.ctxOf(ta.id), ta as never, pa.value) as Outcome;
    const draftsA2 = await A.items();
    check("a re-run after its upsert keeps its drafts: same rows, verifying, no self-echo (bank, deep history)",
      eq(draftsA2.map((d) => [d.id, d.status, d.rejectReason]), draftsA.map((d) => [d.id, "verifying", null])) && again.commits?.verifying === 5, draftsA2.map((d) => d.rejectReason));
    const done = await holdoutReducer.reduce(A.ctxOf(ta.id), { ...ta, reducedAt: NOW } as never, pa.value) as Outcome;
    check("a reduced task writes nothing again", !done.followUps.length && !done.warnings.length && (await A.items()).every((d, i) => d.version === draftsA2[i].version));

    // §2 rejections
    console.log("§2 rejections: the families' checks, the bank echo, the one :r1");
    const Bw = await world((u) => [
      { format: "open_short", unitKind: "fact", unitId: u.fSd, points: 15 }, { format: "sc", unitKind: "fact", unitId: u.fVar, points: 15 },
      { format: "case", unitKind: "core", unitId: u.cSe, points: 20 }, { format: "open_short", unitKind: "set", unitId: u.set, points: 15 },
      { format: "mc", unitKind: "fact", unitId: u.fCov, points: 15 }, { format: "open_short", unitKind: "fact", unitId: u.fRange, points: 20 },
    ]);
    const inputB = { mockId: Bw.mock.id, slotIds: Bw.slotIds, factIds: [] };
    const tb = await Bw.addTask(`ho:${Bw.mock.id}`, "author_holdout", inputB);
    const cb = await Bw.compose(holdoutIO, tb);
    const scB = [...candidatesOf(cb.text, "H2")];
    const replyB = [
      block(["SLOT: H1", "FAMILY: reverse", "TEXT: Wie nennt man die Standardabweichung, die man als Wurzel der Varianz erhält?", "ALT: -", "KEY_ALT: -"]),
      block(["SLOT: H2", "FAMILY: sc", "STEM: Welches Maß mittelt die quadrierten Abweichungen aller Werte von ihrem Durchschnitt?", "KEY: Varianz der Messwerte",
        ...scB.slice(0, 2).flatMap(([k, v], i) => [`DISTRACTOR_${i + 1}: ${k} | ${scOption(v)}`, `WHY_${i + 1}: Dieses Maß beschreibt etwas anderes. [${keyOf(cb.keyMap, Bw.ids.fVar, "F")}]`])]),
      deepBlock(cb.keyMap, Bw, ["- E1 core: die Mittelwerte streuen bei großen Stichproben weniger", "- E2 detail: die Einzelwerte streuen gleich stark"]),
      block(["SLOT: H4", "FAMILY: set", "TEXT: Nennen Sie die vier Skalenniveaus in der richtigen Reihenfolge.", "ALT: -", "KEY_ALT: -"]),
      block(["SLOT: H6", "FAMILY: forward", "TEXT: Wie heißt die Differenz zwischen dem größten und dem kleinsten Wert einer Messreihe?", "ALT: -", "KEY_ALT: -"]),
    ].join("\n");
    const pb = holdoutIO.parse(replyB, tb as never);
    const outB = await holdoutReducer.reduce(Bw.ctxOf(tb.id), tb as never, pb.value) as Outcome;
    const draftsB = new Map((await Bw.items()).map((d) => [d.dedupeKey.slice(`ho:${Bw.mock.id}:`.length), d]));
    const reasonsB = (i: number) => draftsB.get(Bw.slotIds[i])?.rejectReason ?? "";
    const retiredB = (i: number) => draftsB.get(Bw.slotIds[i])?.status === "retired";
    check("a reverse cue leaking its key: retired (answer_in_cue)", retiredB(0) && /answer_in_cue/.test(reasonsB(0)), reasonsB(0));
    check("a single choice missing a candidate: retired (closed_count)", retiredB(1) && /closed_count: no option for/.test(reasonsB(1)), reasonsB(1));
    check("a deep item without a gradable element (no citation, no assignment): retired", retiredB(2) && /element_/.test(reasonsB(2)) && /assign/.test(reasonsB(2)), reasonsB(2));
    const bare = { items: [{ ...pb.value.items.find((x) => x.key === "H3")!, elements: [] }] };
    await holdoutReducer.reduce(Bw.ctxOf(tb.id), tb as never, bare);
    const noEl = (await Bw.items()).find((d) => d.dedupeKey.endsWith(Bw.slotIds[2]));
    check("…and one without any element (handed over parsed) too", noEl?.status === "retired" && /element_count/.test(noEl.rejectReason ?? ""), noEl?.rejectReason);
    check(`a bank echo (trigrams ≥ ${HOLDOUT_ECHO}) is retired, the stem quoted`, retiredB(5)
      && /^bank_echo: 0\.\d\d „/.test(reasonsB(5)) && reasonsB(5).endsWith(`„${PRACTICE_RANGE.slice(0, 79)}…“`), reasonsB(5));
    check("a FAMILY the author changed within the cues: code's reverse built, with a warning", draftsB.get(Bw.slotIds[5])?.family === "reverse_cue"
      && outB.warnings.includes("ITEM H6: FAMILY forward ≠ code's reverse, code's kept"), outB.warnings);
    check("a practised list's cue echoing its practice cue: the expected drop (SK12-20)", retiredB(3) && reasonsB(3).startsWith("bank_echo: 0.") && reasonsB(3).includes(PRACTICE_SET), reasonsB(3));
    const reB = outB.followUps.filter((f) => f.role === "author_holdout");
    check("one `:r1` for the slot left out, none for rejected ones; no check, no re-author", reB.length === 1 && reB[0].key === `ho:${Bw.mock.id}:r1` && eq((reB[0].input as { onlyKeys: string[] }).onlyKeys, ["H5"]) && outB.followUps.length === 1
      && outB.commits?.rejected === 5 && outB.commits?.verifying === 0 && !draftsB.has(Bw.slotIds[4]), outB.followUps.map((f) => f.key));
    const r1 = await Bw.addTask(reB[0].key, "author_holdout", reB[0].input as object);
    const cr = await Bw.compose(holdoutIO, r1, ["H5"]);
    check("…the `:r1` shows only that slot under its keys (C2, K4…K7)", eq(Object.keys(cr.keyMap).filter((k) => /^H\d/.test(k)), ["H5"])
      && cr.keyMap.C2 === Bw.fCov.id && eq([...candidatesOf(cr.text, "H5").keys()], [...candidatesOf(cb.text, "H5").keys()]), Object.keys(cr.keyMap));
    const replyR1 = [block(["SLOT: H1", "FAMILY: reverse", "TEXT: Welches Maß?"]), block(["SLOT: H5", "FAMILY: sc", "STEM: Welches Maß?", "KEY: Kovarianz", "DISTRACTOR_1: K4 | Varianz"])].join("\n");
    const outR1 = await holdoutReducer.reduce(Bw.ctxOf(r1.id), r1 as never, holdoutIO.parse(replyR1, r1 as never).value) as Outcome;
    check("…an `:r1` answered in another family asks no `:r2`; an unshown slot's block is no draft", !outR1.followUps.length && outR1.warnings.includes("ITEM H1: not asked")
      && outR1.warnings.includes("ITEM H5: no statement fields") && (await Bw.items()).length === 5, outR1.warnings);
    const C = await world((u) => [{ format: "open_short", unitKind: "fact", unitId: u.fSd, points: 50 }, { format: "open_short", unitKind: "fact", unitId: u.fRange, points: 50 }]);
    const tc = await C.addTask(`ho:${C.mock.id}`, "author_holdout", { mockId: C.mock.id, slotIds: C.slotIds, factIds: [] });
    const kmC = (await C.compose(holdoutIO, tc)).keyMap;
    await prisma.conceptFact.update({ where: { id: C.fSd.id }, data: { unsuitableForms: JSON.stringify(["reverse", "forward"]) } });
    const replyC = [block(["SLOT: H1", "FAMILY: reverse", "TEXT: Welches Maß ist die Wurzel?"]), block(["SLOT: H2", "FAMILY: reverse", "TEXT: Welches Maß nutzt die Extremwerte?"])];
    const outCh = await holdoutReducer.reduce(C.ctxOf(tc.id), tc as never, holdoutIO.parse(replyC.join("\n"), tc as never).value) as Outcome;
    check("a slot dropped since the call is answered; the next, whose F1 named it, is asked again, never drafted", kmC.F1 === C.fSd.id && !(await C.items()).length
      && outCh.warnings.includes("ITEM H1: its slot is no longer written") && outCh.warnings.some((w) => w.startsWith("ITEM H2: its slot's key F1 names another row"))
      && eq((outCh.followUps.find((f) => f.key.endsWith(":r1"))?.input as { onlyKeys?: string[] })?.onlyKeys, ["H2"]), outCh.warnings);

    // §3 the item check
    console.log("§3 the registered item check over holdout drafts");
    const ic = TEAM_ROLE_MODULES.item_check;
    const asTask = async (w: typeof A, t: { key: string; input: unknown }) => w.addTask(t.key, "item_check", t.input as object);
    const solve = checksA.find((f) => f.key.endsWith(":solve:0"));
    const statementId = bySlot.get(A.slotIds[4])?.id, deepId = bySlot.get(A.slotIds[2])?.id;
    // a practice rejection each: a holdout rejection counted alongside would be the second (unsuitable, escalation, re-author)
    for (const [key, family, conceptId] of [[`c:statement:${A.fCov.id}:old`, "statement", A.fCov.conceptId], [`d:${A.cSe.id}:3:old:D1`, "deep", A.cSe.id]]) {
      await prisma.conceptItem.create({ data: { userId: A.userId, ...MOD, lectureId: A.lecture.id, conceptId, family, lane: "breadth", depth: family === "deep" ? 3 : null, text: "alt",
        secret: "{}", status: "retired", rejectReason: "leak: alt", dedupeKey: key, authorRole: family === "deep" ? "author_depth" : "author_closed" } });
    }
    const sc = await asTask(A, solve!);
    const ck = await A.compose(ic, sc);
    const results = Object.keys(ck.keyMap).filter((k) => /^Q\d+$/.test(k)).map((q) => ["===RESULT_START===", `ITEM: ${q}`, "ANSWER: die Streuung der Mittelwerte", "VERDICT: true", "USES: -",
      "OPERATION: vignette", "LEAK: yes — der Text nennt die Antwort", "COMPOUND: no", "OFF_CONTEXT: no", "AMBIGUOUS: no", "===RESULT_END==="].join("\n")).join("\n");
    const outC = await ic.reduce(A.ctxOf(sc.id), sc as never, ic.parse(results, sc as never).value) as Outcome;
    const solveIds = (solve?.input as { itemIds: string[] }).itemIds;
    const after = await prisma.conceptItem.findMany({ where: { id: { in: solveIds } } });
    const cov = await prisma.conceptFact.findUnique({ where: { id: A.fCov.id } });
    check("the registered item check retires rejected holdout drafts: no re-author, escalation or unsuitable mark (K-E2)", after.length === 3 && solveIds.includes(statementId!) && solveIds.includes(deepId!) && after.every((d) => d.status === "retired" && /^leak:/.test(d.rejectReason ?? "")) && !outC.followUps.some((f) => f.role !== "item_check" || f.key.startsWith("chk:esc:"))
      && !JSON.parse(cov?.unsuitableForms ?? "[]").includes("statement") && !(outC.commits?.unsuitable ?? 0), [outC.followUps.map((f) => f.key), cov?.unsuitableForms, after.map((d) => d.rejectReason)]);
    const cand = checksA.find((f) => f.key.endsWith(":candidates:0"));
    const cc = await asTask(A, cand!);
    const kc = await A.compose(ic, cc);
    const outP = await ic.reduce(A.ctxOf(cc.id), cc as never, ic.parse(["===RESULT_START===", "ITEM: Q1", `FITS: ${kc.keyMap[`key:${A.fSd.id}`]}`, "WHY: passt genau", "===RESULT_END==="].join("\n"), cc as never).value) as Outcome;
    const rev = await prisma.conceptItem.findUnique({ where: { id: bySlot.get(A.slotIds[0])!.id } });
    check("a passing check makes the reverse cue `holdout`", rev?.status === "holdout" && rev.holdout && !outP.followUps.some((f) => f.role !== "item_check"), [rev?.status, rev?.checkNote]);
    const bank = await unitBanks(A.userId, [{ kind: "fact", id: A.fSd.id, conceptId: A.cSd.id }, { kind: "fact", id: A.ids.fRange, conceptId: A.practiceRange.conceptId! }]);
    const own = bank.get(`fact:${A.fSd.id}`), live = bank.get(`fact:${A.ids.fRange}`);
    const pick = (b: typeof own) => (b ? selectItemForUnit(b.unit, { kind: "quick", form: "reverse" }, b.bank) : null);
    check("the selector never serves it (a need), a live practice cue it serves", !!own?.bank.some((i) => i.id === rev?.id)
      && !(pick(own) && "itemId" in pick(own)!) && (pick(live) as { itemId?: string } | null)?.itemId === A.practiceRange.id, [pick(own), pick(live)]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptmock (test-concept-mock-5.ts): all checks passed");
  process.exit(0);
}).catch((err) => { console.error(err); process.exit(1); });
