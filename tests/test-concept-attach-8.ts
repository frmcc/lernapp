// @suite conceptattach
// A seminar of the whole module (owner, 2026-11-05; docs/concepts-attach.md › "Seminare eines Moduls"), part 8 of the
// attach suite — pure: no database, no model; statistics only (root rule 12).
/*
 * npm run test:conceptattach — this file:
 *   §M1 the focus (`concept-focus-plan.ts`): active only while the module has a team lecture, foreground only — its
 *       lowering remarks never background; its items name their units, their slides only without one; its foreground
 *       beats a lecture's Kontrollfragen background; without one, every plan is today's.
 *   §M2 the check (`concept-attach.ts › verifyAttach`, scope "module"): every listed upload kept, none needs a slide.
 *   §M3 the caps (`concept-attach-module.ts › capUnits`) and the fair slide index (`› fairIndex`).
 *   §M4 the call (`team-attach-io.ts › composeAttach` with a module seminar's input): the module pair, MODULE, KIND and
 *       LECTURES; the UNITS with „VL n“; the pages first, then one index block of titles (D handles in the keyMap); pass 2
 *       reverses the units only; the worst case (600 long units, 40 full pages, 900 titles) under `AGY_ARG_MAX_BYTES` as
 *       agy gets it, every page sent, the index cut fairly and warned; a file too dense beside them: the units whole, the
 *       last pages left out and warned (as a lecture's file); the cap's sentence restates `ATTACH_PER_MODULE_MAX`.
 */
import {
  ATTACH_KEY, ATTACH_MODULE_UNITS_BYTES, ATTACH_MODULE_UNITS_MAX, ATTACH_PAGES_MAX, ATTACH_PER_MODULE_MAX, ATTACH_SOURCE,
  moduleAttachKey, verifyAttach, type AttachMapping,
} from "../src/lib/concepts/concept-attach";
import type { SeminarComposeInput, SeminarIndexSlide } from "../src/lib/concepts/concept-attach-module";
import type { AttachPage } from "../src/lib/concepts/concept-attach-store";
import { ATTACH_TEXT } from "../src/lib/concepts/concept-attach-view";
import { focusPlan, isActiveAttachment, namedBy, type FocusAttachment, type FocusConcept, type FocusInputs } from "../src/lib/concepts/concept-focus-plan";
import type { ComposeContext, ComposedCall, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import { toGeminiCliPayload } from "../src/lib/llm/gemini-cli-payload";
import { AGY_ARG_MAX_BYTES } from "../src/lib/llm/gemini-cli-process";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (s: Iterable<string>) => [...s].sort();

/* ── a statistics module: two lectures of two uploads, a third ready later ───────────────────────────────────────────── */

const MOD = { semester: 3, subjectMain: "Statistik II" };
const KEY = moduleAttachKey(MOD);
const C = (id: string, lectureId: string, name: string, more: Partial<FocusConcept> = {}): FocusConcept =>
  ({ id, lectureId, mergedIntoId: null, kern: false, name, cardKind: "Definition", ...more });
const CONCEPTS = [
  C("c-med", "L1", "Median"), C("c-mean", "L1", "Arithmetisches Mittel"), C("c-iqr", "L1", "Interquartilsabstand"),
  C("c-var", "L2", "Varianz"), C("c-sd", "L2", "Standardabweichung"), C("c-range", "L2", "Spannweite"),
];
const mapping = (q: { units: string[]; slides?: { sourceId: string; page: number }[] }[], minus: string[] = []): AttachMapping => ({
  gen: 1, uploads: ["up-1", "up-2"], extras: [], dropped: 0,
  questions: q.map((x, i) => ({
    key: `K${i + 1}`, no: String(i + 1), text: "Vergleichen Sie zwei Streuungsmaße an einem Beispiel.", page: 1, practice: false,
    solutionPage: null, slides: x.slides ?? [], units: x.units, parts: [],
  })),
  statements: minus.map((id, i) => ({ key: `S${i + 1}`, quote: "Das ist nicht klausurrelevant.", page: 2, weight: "minus" as const, slides: [], units: [id] })),
});
const seminar = (m: AttachMapping, more: Partial<FocusAttachment> = {}): FocusAttachment =>
  ({ id: "sem-1", kind: "seminar", uploadId: KEY, focusOn: true, mapping: m, scope: "module", ...more });
const inputsOf = (attachments: FocusAttachment[], more: Partial<FocusInputs> = {}): FocusInputs => ({
  attachments, lecturesOf: new Map([["up-1", ["L1"]], ["up-2", ["L2"]]]), moduleLectures: ["L1", "L2"],
  concepts: new Map(CONCEPTS.map((c) => [c.id, c])), onSlide: new Map([["s2|4", ["c-sd", "c-range"]]]), dependsOn: new Map(), ...more,
});

function focusChecks() {
  console.log("§M1 the focus of a module seminar");
  const sem = seminar(mapping([{ units: ["c-med", "c-var"] }], ["c-mean", "c-sd"]));
  const plan = focusPlan(inputsOf([sem]));
  check("active while on, mapped and the module has a team lecture; its foreground spans both lectures",
    isActiveAttachment(sem, inputsOf([sem])) && eq(sorted(plan.fg), ["c-med", "c-var"]) && eq(plan.active, ["sem-1"]), sorted(plan.fg));
  check("never a background — its lowering remarks („nicht klausurrelevant“) neither (owner: „not drastically“)", plan.bg.size === 0, sorted(plan.bg));
  const gone = inputsOf([sem], { moduleLectures: [] });
  check("no team lecture left in the module (or none read): it acts no more", !isActiveAttachment(sem, gone) && focusPlan(gone).fg.size === 0);
  check("off it acts no more", focusPlan(inputsOf([seminar(sem.mapping as AttachMapping, { focusOn: false })])).fg.size === 0);
  check("its upload key matches no lecture's upload: never active through `lecturesOf`",
    !isActiveAttachment(seminar(sem.mapping as AttachMapping), inputsOf([], { moduleLectures: undefined })));
  const both = { units: ["c-var"], slides: [{ sourceId: "s2", page: 4 }] };
  const bare = { units: [] as string[], slides: [{ sourceId: "s2", page: 4 }] };
  const ins = inputsOf([]);
  check("an item names its units only (its call saw titles, never text) — its slide's concepts only without a unit; a lecture's file names both",
    eq(namedBy(both, ins, "module"), ["c-var"]) && eq(namedBy(bare, ins, "module"), ["c-sd", "c-range"]) && eq(namedBy(both, ins), ["c-var", "c-sd", "c-range"]));
  const slideOnly = focusPlan(inputsOf([seminar(mapping([{ units: ["c-med"] }, { units: [], slides: [{ sourceId: "s2", page: 4 }] }]))]));
  check("…so the plan takes a unit-less question's slide concepts, never a mapped question's", eq(sorted(slideOnly.fg), ["c-med", "c-range", "c-sd"]), sorted(slideOnly.fg));
  // a Kontrollfragen file at lecture 2 backgrounds the rest of it; the module seminar's foreground beats it
  const kf: FocusAttachment = { id: "kf-2", kind: "kontrollfragen", uploadId: "up-2", focusOn: true, mapping: mapping([{ units: ["c-range"] }]) };
  const alone = focusPlan(inputsOf([kf]));
  const withSem = focusPlan(inputsOf([kf, seminar(mapping([{ units: ["c-var"] }]))]));
  check("a lecture's Kontrollfragen background loses what the module seminar puts in front (foreground wins across files)",
    eq(sorted(alone.bg), ["c-sd", "c-var"]) && eq(sorted(withSem.bg), ["c-sd"]) && eq(sorted(withSem.fg), ["c-range", "c-var"]), [sorted(alone.bg), sorted(withSem.bg)]);
  const before = focusPlan({ ...inputsOf([kf]), moduleLectures: undefined });
  check("without a module seminar the plan is today's (no module lectures read)", eq(sorted(before.bg), sorted(alone.bg)) && eq(sorted(before.fg), sorted(alone.fg)));
}

/* ── §M2 the check ───────────────────────────────────────────────────────────────────────────────────────────────────── */

const FILE: AttachPage[] = [
  { page: 1, title: "Seminar 4", text: "Seminar 4: Streuung\n1. Vergleichen Sie Varianz und Standardabweichung an einem Beispiel.", tableText: "", textless: false },
];
const kpage = (p: AttachPage) => ({ sourceId: ATTACH_SOURCE, page: p.page, title: p.title, text: p.text, tableText: p.tableText, figureHeavy: false, textless: p.textless, words: 10 });

function checkChecks() {
  console.log("§M2 the check of a module seminar's reply");
  const reply = {
    questions: [{ no: "1", page: 1, text: "Vergleichen Sie Varianz und Standardabweichung an einem Beispiel.", marker: "", solutionPage: null, slides: [], units: ["U1", "U2"] }],
    parts: [], statements: [], extras: [],
  };
  const input = {
    gen: 1, kind: "seminar" as const, keyMap: { U1: "c-var", U2: "c-sd", U3: "c-med" }, attachPages: FILE.map(kpage), slidePages: [],
    uploads: [{ uploadId: "up-1", sourceIds: [] }, { uploadId: "up-2", sourceIds: [] }, { uploadId: "up-3", sourceIds: [] }],
  };
  const mod = verifyAttach(reply, { ...input, scope: "module" }).mapping;
  const lec = verifyAttach(reply, input).mapping;
  check("scope module: every upload whose concepts the call listed is kept (a later lecture is then offered a re-map), no slide needed",
    eq(mod.uploads, ["up-1", "up-2", "up-3"]) && eq(mod.questions[0]?.units, ["c-var", "c-sd"]), mod.uploads);
  check("a lecture's file keeps its rule: the target, then only an upload whose slides the call showed", eq(lec.uploads, ["up-1"]), lec.uploads);
}

/* ── §M3 the caps and the index ──────────────────────────────────────────────────────────────────────────────────────── */

async function capChecks() {
  console.log("§M3 the UNITS caps and the fair slide index");
  const { capUnits, fairIndex } = await import("../src/lib/concepts/concept-attach-module");
  const row = (i: number, tier: string | null, kern = false, name = `Kennwert ${i}`) => ({ id: `c${i}`, name, topic: `VL ${1 + (i % 12)}`, tier, kern });
  const few = [row(1, "T3"), row(2, "T1"), row(3, "T2")];
  check("under both caps every concept stays, in display order", eq(capUnits(few).kept.map((r) => r.id), ["c1", "c2", "c3"]) && capUnits(few).left === 0);
  const many = Array.from({ length: ATTACH_MODULE_UNITS_MAX + 50 }, (_, i) => row(i, i < 60 ? "T3" : i % 2 ? "T2" : "T1", i === 7));
  const capped = capUnits(many);
  check(`past ${ATTACH_MODULE_UNITS_MAX} concepts a T3 concept gives way first (a Kern one never), the rest in display order`,
    capped.kept.length === ATTACH_MODULE_UNITS_MAX && capped.left === 50 && capped.kept.some((r) => r.id === "c7") &&
    capped.kept.filter((r) => r.tier === "T3").length === 10 && eq(capped.kept.map((r) => Number(r.id.slice(1))), [...capped.kept.map((r) => Number(r.id.slice(1)))].sort((a, b) => a - b)),
    { kept: capped.kept.length, t3: capped.kept.filter((r) => r.tier === "T3").length });
  const long = Array.from({ length: 500 }, (_, i) => row(i, "T2", false, `Ein sehr langer Name eines Konzepts der Inferenzstatistik Nummer ${i} mit Zusatz`));
  const bytes = capUnits(long);
  const lineBytes = bytes.kept.reduce((n, r) => n + Buffer.byteLength(`${r.name} · ${r.topic}`) + 8, 0);
  check(`long names: the lines stay under ${ATTACH_MODULE_UNITS_BYTES} bytes`, lineBytes <= ATTACH_MODULE_UNITS_BYTES && bytes.left > 0 && bytes.kept.length + bytes.left === 500, lineBytes);

  const deck = (vl: number, n: number): SeminarIndexSlide[] => Array.from({ length: n }, (_, i) => ({ sourceId: `s${vl}`, page: i + 1, title: `Folie ${i + 1}`, vl }));
  const slides = [...deck(1, 40), ...deck(2, 10), ...deck(3, 60)];
  check("everything fits: every title, in order", eq(fairIndex(slides, () => true), slides));
  const cut = fairIndex(slides, (c) => c.length <= 45);
  const per = (vl: number) => cut.filter((s) => s.vl === vl).length;
  check("too much: every lecture the same share (a short deck whole), spread over its deck, deck order kept, deterministic",
    cut.length <= 45 && per(2) === 10 && per(1) === per(3) && per(1) >= 15 && cut.filter((s) => s.vl === 1).at(-1)!.page > 30 &&
    eq(cut, [...cut].sort((a, b) => a.vl - b.vl || a.page - b.page)) && eq(fairIndex(slides, (c) => c.length <= 45), cut), { n: cut.length, p1: per(1), p2: per(2), p3: per(3) });
  check("no room at all: no index", fairIndex(slides, (c) => c.length === 0).length === 0);
}

/* ── §M4 the call ─────────────────────────────────────────────────────────────────────────────────────────────────────── */

const run = { id: "R1", userId: "u1", kind: "attach", status: "running", jobId: null, periodKey: "attach:sem-1:1", language: "german", subjectMain: "Statistik II", priorityClass: 1, callCap: 4, callCount: 1, input: {} } as RunRecord;
const ctxOf = (language: "german" | "english" = "german"): ComposeContext => ({
  userId: "u1", language, now: new Date("2026-11-05T09:00:00Z"), run, formatReminder: false, onlyKeys: null, coalesced: null,
  pdf: async () => { throw new Error("no PDF in an attach call"); },
  pageTexts: async () => { throw new Error("a module seminar's call reads no slide text"); },
});
const taskOf = (pass?: 2) => ({ id: "T1", runId: "R1", userId: "u1", key: ATTACH_KEY, role: "attach_reader", input: { attachmentId: "sem-1", gen: 1, ...(pass ? { pass } : {}) } }) as TaskRecord<{ attachmentId: string; gen: number; pass?: 1 | 2 }>;
const INPUT: SeminarComposeInput = {
  scope: "module", kind: "seminar", name: "Seminar 4 Streuung.pdf", subjectMain: "Statistik II",
  lectures: ["VL 1 · Lagemaße", "VL 2 · Streuungsmaße"], uploads: ["up-1", "up-2"], pages: FILE,
  units: [{ id: "c-med", name: "Median", topic: "VL 1" }, { id: "c-var", name: "Varianz", topic: "VL 2" }], unitsLeft: 0,
  slides: [{ sourceId: "s1", page: 3, title: "Median", vl: 1 }, { sourceId: "s2", page: 4, title: "Varianz und\nStandardabweichung", vl: 2 }],
};
const textOf = (call: { request: { contents: { parts: ({ text: string } | object)[] }[] }; }) =>
  call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");

async function callChecks() {
  console.log("§M4 the module seminar's call");
  const { composeAttach } = await import("../src/lib/quiz/team-attach-io");
  const reads = (input: SeminarComposeInput) => ({ input: async () => input });
  const call = await composeAttach(ctxOf(), taskOf(), reads(INPUT));
  const parts = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : ""));
  const text = textOf(call);
  const system = String(call.request.config.systemInstruction);
  check("the system: the module pair (one seminar, a whole module), never the lecture file's",
    system.includes("die Folien EINES Seminars") && system.includes("UNITS ZUERST") && !system.includes("EINER Vorlesung EINE Datei"));
  check("MODULE, KIND and LECTURES lead the call",
    parts[0] === "MODULE: Statistik II\nKIND: Seminar\nLECTURES:\nVL 1 · Lagemaße\nVL 2 · Streuungsmaße", parts[0]);
  check("the UNITS: one line each, „VL n“ as their topic",
    parts[1].includes("<<<UNITS>>>\nU1 · Median · VL 1\nU2 · Varianz · VL 2\n<<<END UNITS>>>"), parts[1]);
  const at = (needle: string) => text.indexOf(needle);
  check("the file's pages, then ONE index block of titles (one line each, never slide text)",
    at("<<<PAGE 1>>>") > at("<<<END UNITS>>>") && at("<<<SLIDES>>>") > at("<<<END PAGE 1>>>") &&
    text.includes("<<<SLIDES>>>\nD1 · VL 1 · S. 3 · Median\nD2 · VL 2 · S. 4 · Varianz und Standardabweichung\n<<<END SLIDES>>>") && at("<<<SLIDE D1>>>") < 0);
  check("keyMap: L → a listed lecture's upload (never sent), U → concept id, D → source|page",
    eq(call.keyMap, { L1: "up-1", L2: "up-2", U1: "c-med", U2: "c-var", D1: "s1|3", D2: "s2|4" }) && !/\bL1\b/.test(text), call.keyMap);
  const two = await composeAttach(ctxOf(), taskOf(2), reads(INPUT));
  check("pass 2 lists the UNITS in reverse; the rest of its call byte-identical",
    two.keyMap?.U1 === "c-var" && textOf(two).replace("U1 · Varianz · VL 2\nU2 · Median · VL 1", "U1 · Median · VL 1\nU2 · Varianz · VL 2") === text);
  check("the English call: KIND Seminar, the English pair", textOf(await composeAttach(ctxOf("english"), taskOf(), reads(INPUT))).includes("KIND: Seminar") &&
    String((await composeAttach(ctxOf("english"), taskOf(), reads(INPUT))).request.config.systemInstruction).includes("UNITS FIRST"));

  // the worst case: 600 long units, 40 full pages (1.2 KB of multi-byte text each), a 14-lecture module's 900 slide titles
  const dense = "Ä".repeat(600) + " Streuung ";
  const pages: AttachPage[] = Array.from({ length: ATTACH_PAGES_MAX }, (_, i) => ({ page: i + 1, title: `Seite ${i + 1}`, text: `${dense}${i}`, tableText: "", textless: false }));
  const units = Array.from({ length: ATTACH_MODULE_UNITS_MAX }, (_, i) => ({ id: `c${i}`, name: `Konfidenzintervall für den Mittelwert ${i}`, topic: `VL ${1 + (i % 14)}` }));
  const slides = Array.from({ length: 900 }, (_, i) => ({ sourceId: `s${i % 14}`, page: 1 + Math.floor(i / 14), title: `Hypothesentest und Effektstärke ${i}`, vl: 1 + (i % 14) }));
  // agy's ONE argument on the worst attempt: a retry after a denied shell tool repeats the note as the last part
  const { NO_SHELL_NOTE, agyPromptOf } = await import("../src/lib/llm/gemini-cli-agent");
  const argvBytes = (c: ComposedCall) => {
    const [turn] = c.request.contents;
    const payload = toGeminiCliPayload({ ...c.request, contents: [{ ...turn, parts: [...turn.parts, { text: NO_SHELL_NOTE }] }] });
    return payload ? Buffer.byteLength(agyPromptOf(payload)) : 0;
  };
  const worst = await composeAttach(ctxOf(), taskOf(), reads({ ...INPUT, pages, units, slides, lectures: Array.from({ length: 14 }, (_, i) => `VL ${i + 1} · Inferenzstatistik ${i + 1}`) }));
  const bytes = argvBytes(worst);
  const wt = textOf(worst);
  const sent = (wt.match(/^D\d+ · /gm) ?? []).length;
  check(`the worst case stays under one command line (${bytes} < ${AGY_ARG_MAX_BYTES} bytes as agy gets it), every page of the file sent first`,
    bytes > 0 && bytes < AGY_ARG_MAX_BYTES && pages.every((p) => wt.includes(`<<<PAGE ${p.page}>>>`)) && units.every((_, i) => wt.includes(`\nU${i + 1} · `)), bytes);
  check("the index is cut, never dropped whole while room is left, and warned",
    sent > 0 && sent < slides.length && worst.warnings.some((w) => w === `${sent} of ${slides.length} slide titles sent`) && Object.keys(worst.keyMap ?? {}).filter((k) => k.startsWith("D")).length === sent,
    { sent, warnings: worst.warnings });
  // a file too dense for one command line beside the module's units: the units stay whole, the last pages wait (warned)
  const heavy = pages.map((p) => ({ ...p, text: "Ä".repeat(1500) + p.text }));
  const over = await composeAttach(ctxOf(), taskOf(), reads({ ...INPUT, pages: heavy, units, slides }));
  const ot = textOf(over);
  check("a file too dense beside the units: under the line, the units whole, the first pages sent, the rest and the index left out and warned",
    argvBytes(over) > 0 && argvBytes(over) < AGY_ARG_MAX_BYTES && units.every((_, i) => ot.includes(`\nU${i + 1} · `)) &&
    ot.includes("<<<PAGE 1>>>") && !ot.includes(`<<<PAGE ${ATTACH_PAGES_MAX}>>>`) && !ot.includes("<<<SLIDES>>>") &&
    over.warnings.some((w) => /page\(s\) left out/.test(w)), over.warnings);

  console.log("§M5 the cap's sentence");
  check(`„${ATTACH_TEXT.seminarFull.de}“ restates ATTACH_PER_MODULE_MAX (${ATTACH_PER_MODULE_MAX}) in both languages`,
    ATTACH_TEXT.seminarFull.de.includes(`höchstens ${ATTACH_PER_MODULE_MAX} `) && ATTACH_TEXT.seminarFull.en.includes(`at most ${ATTACH_PER_MODULE_MAX} `));
}

async function main() {
  focusChecks();
  checkChecks();
  await capChecks();
  await callChecks();
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptattach (tests/test-concept-attach-8.ts: a seminar of the whole module): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
