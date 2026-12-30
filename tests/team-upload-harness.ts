/**
 * The harness of suite teamupload (tests/test-team-upload.ts, tests/test-team-upload-edges.ts):
 * a throwaway SQLite (`prisma db push`), no dotenv, no Turso, no model call; a MANUAL clock (D42)
 * that moves only when every database call has settled; a six-page pdf-lib statistics deck; the
 * inline replies (the Reader and the builders from an inline script, `team-fake.ts ›
 * scriptedGenerate`; the verifier, the linker, the quick author and the item check from what the
 * request shows, since their call-local keys are shuffled or row-ordered); and one upload driven
 * through the REAL stream,
 * drainer, executor, knowledge IO, reducers and code roles on the app's own registry. Statistics
 * only (root rule 12).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import type { TeamGenerate, TeamRoleRegistry } from "../src/lib/concepts/concept-team-types";
import type { QuizGenerationFile } from "../src/lib/quiz/quiz-generator";
import type { TeamUploadEvent, TeamUploadResult } from "../src/lib/quiz/concept-team-upload";

const tally = { failures: 0 };
export function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { tally.failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const env = (k: string, v?: string) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };

/** A TeamClock that moves only when told: `step` fires the earliest timer. */
export class ManualClock {
  private timers: { id: number; at: number; fn: () => void; every: number | null }[] = [];
  private seq = 0;
  constructor(public t: number) {}
  now = () => this.t;
  sleep = (ms: number) => new Promise<void>((resolve) => { this.add(ms, resolve, null); });
  setInterval = (fn: () => void, ms: number): unknown => this.add(ms, fn, ms);
  clearInterval = (h: unknown) => { this.timers = this.timers.filter((x) => x.id !== h); };
  private add(ms: number, fn: () => void, every: number | null) {
    this.timers.push({ id: ++this.seq, at: this.t + Math.max(0, ms), fn, every });
    return this.seq;
  }
  step(): boolean {
    if (!this.timers.length) return false;
    const next = this.timers.reduce((a, b) => (b.at < a.at || (b.at === a.at && b.id < a.id) ? b : a));
    this.t = Math.max(this.t, next.at);
    if (next.every) next.at += next.every;
    else this.timers = this.timers.filter((x) => x !== next);
    next.fn();
    return true;
  }
}

let inFlight = 0;
/** A database call `fail` answers true for throws like a Turso blip (`fetch failed`) instead of running. */
export const faults: { fail?: (model: string, operation: string, args: unknown) => boolean } = {};
/** Until no database call has been in flight for a few event-loop turns. */
async function settle() {
  for (let quiet = 0, i = 0; quiet < 6 && i < 200_000; i++) {
    await new Promise((r) => setImmediate(r));
    quiet = inFlight ? 0 : quiet + 1;
  }
}
/** Advance the clock timer by timer until `p` settles. */
export async function drive<T>(p: Promise<T>, clock: ManualClock): Promise<T> {
  const s: { done: boolean; v?: T; e?: unknown; failed?: boolean } = { done: false };
  p.then((v) => { s.done = true; s.v = v; }, (e) => { s.done = s.failed = true; s.e = e; });
  const limit = clock.now() + 4 * 3_600_000;
  for (;;) {
    await settle();
    if (s.done) break;
    if (clock.now() > limit || !clock.step()) throw new Error("drive: the clock ran out");
  }
  if (s.failed) throw s.e;
  return s.v as T;
}

/* ── the decks ────────────────────────────────────────────────────────────────────────── */

type Slide = { title: string; lines: string[] };
/** Six slides of a statistics lecture. */
export const SLIDES: Slide[] = [
  { title: "Deskriptive Statistik", lines: ["Vorlesung 3: Streuungsmaße"] },
  { title: "Varianz", lines: [
    "Die Varianz ist die mittlere quadrierte Abweichung der Messwerte vom Mittelwert.",
    "Man bildet für jeden Messwert die Abweichung vom Mittelwert und quadriert sie.",
    "Anschließend werden diese quadrierten Abweichungen gemittelt.",
    "Die Varianz beschreibt damit, wie weit die Werte einer Verteilung streuen.",
  ] },
  { title: "Standardabweichung", lines: [
    "Die Standardabweichung ist die Wurzel aus der Varianz.",
    "Die Standardabweichung hat dieselbe Einheit wie die Messwerte.",
    "Deshalb lässt sich die Standardabweichung anschaulicher deuten als die Varianz.",
    "In Berichten wird sie gemeinsam mit dem Mittelwert angegeben.",
    "Sie gehört zu jeder Beschreibung einer Stichprobe dazu.",
  ] },
  { title: "Spannweite", lines: [
    "Die Spannweite ist die Differenz zwischen dem größten und dem kleinsten Messwert.",
    "Sie ist das einfachste Streuungsmaß einer Verteilung.",
    "Die Spannweite berücksichtigt allein die beiden extremen Werte der Stichprobe.",
    "Einzelne Ausreißer verändern die Spannweite deshalb deutlich.",
    "Für kleine Stichproben ist sie trotzdem ein schneller Überblick.",
  ] },
  { title: "Interquartilsabstand", lines: [
    "Der Interquartilsabstand ist die Differenz zwischen dem dritten und dem ersten Quartil.",
    "Er umfasst die mittlere Hälfte aller Messwerte einer Verteilung.",
    "Ausreißer am Rand der Verteilung beeinflussen den Interquartilsabstand kaum.",
    "Im Boxplot entspricht er der Länge der Box.",
    "Man berichtet ihn gemeinsam mit dem Median der Verteilung.",
  ] },
  { title: "Literatur", lines: ["Bortz und Schuster (2010): Statistik für Human- und Sozialwissenschaftler."] },
];
/** A second file of the same upload: two slides of exercises on location measures. */
export const EXERCISE_SLIDES: Slide[] = [
  { title: "Übung zu Lagemaßen", lines: ["Aufgaben zur Vorlesung 3"] },
  { title: "Median", lines: [
    "Der Median teilt die geordnete Stichprobe in zwei gleich große Hälften.",
    "Bei einer geraden Anzahl von Messwerten mittelt man die beiden mittleren Werte.",
    "Der Median reagiert kaum auf einzelne Ausreißer.",
  ] },
];
export async function deckPdf(slides: readonly Slide[] = SLIDES): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const s of slides) {
    const p = doc.addPage([960, 540]);
    p.drawText(s.title, { x: 60, y: 470, size: 30, font });
    s.lines.forEach((l, i) => p.drawText(l, { x: 60, y: 400 - 40 * i, size: 18, font }));
  }
  return doc.save();
}
/** Every sentence of the lecture deck: the verifier quotes the one a claim came from. */
const SENTENCES = SLIDES.flatMap((s) => s.lines);
/** Line `i` of the lecture slide titled `title`. */
export const line = (title: string, i: number) => SLIDES.find((s) => s.title === title)?.lines[i] ?? "";

/* ── the inline replies ───────────────────────────────────────────────────────────────── */

const unit = (key: string, name: string, kern: boolean, tier: string, page: number, anchor: string, deps = "-", conf = "-") => [
  "===UNIT_START===", `KEY: ${key}`, "TOPIC: T1", `NAME: ${name}`, "KIND: Begriff", `KERN: ${kern ? "ja" : "nein"}`, "TRICKY: nein", `TIER: ${tier}`,
  "PRECISION: nein", "SET_LIKE: nein", `PAGES: ${page}`, `ANCHOR: „${anchor}“`, "EMPHASIS: -", `DEPENDS_ON: ${deps}`, `CONFUSABLE_WITH: ${conf}`, "EXISTING: -", "===UNIT_END===",
].join("\n");
/** A Reader reply naming `units` that read up to `lastPage`. */
export const readerReply = (lastPage: number, units: string[]) => [
  "===MAP_START===", "MATERIAL_LANGUAGE: Deutsch", "DISCIPLINE: statistics", "SUBFIELD: Deskriptive Statistik", "MODULE_FIT: ja", "ARGUMENT:",
  "- definition: Streuung wird als Varianz gemessen [S. 2]", "- method: Die Standardabweichung folgt aus ihr [S. 3]", "NOTATION: s², s", "SKIP: S. 1: Titelfolie; S. 6: Literatur", "===MAP_END===",
  "===TOPIC_START===", "KEY: T1", "TITLE: Streuungsmaße", "SUMMARY: Varianz, Standardabweichung und Spannweite beschreiben die Streuung.", "===TOPIC_END===",
  ...units, "===SUMMARY_START===", `UNITS: ${units.length}`, "FIGURES: 0", `LAST_PAGE_READ: ${lastPage}`, "===SUMMARY_END===",
].join("\n");
export const U_VAR = unit("U1", "Varianz", true, "T1", 2, line("Varianz", 0), "-", "U2");
export const U_SD = unit("U2", "Standardabweichung", true, "T1", 3, line("Standardabweichung", 0), "U1");
export const U_RANGE = unit("U3", "Spannweite", false, "T2", 4, line("Spannweite", 0));

export const fact = (key: string, u: string, facet: string, type: string, tier: string, subject: string, relation: string, value: string, page: number, anchor: string) => [
  "===FACT_START===", `KEY: ${key}`, `UNIT: ${u}`, `FACET: ${facet}`, `TYPE: ${type}`, `TIER: ${tier}`, `SUBJECT: ${subject}`, `RELATION: ${relation}`, `VALUE: ${value}`,
  "QUALIFIER: -", "DIRECTION: none", "SYSTEM: -", "SET: -", "POS: -", "ALSO_CALLED: -", `PAGE: ${page}`, `ANCHOR: „${anchor}“`, "===FACT_END===",
].join("\n");
export const status = (key: string, facts: string, empty: string) => ["===UNIT_STATUS_START===", `KEY: ${key}`, `FACTS: ${facts}`, `EMPTY: ${empty}`, "NOTE: -", "===UNIT_STATUS_END==="].join("\n");
const F_VAR = fact("F1", "U1", "definition", "definition", "T1", "Varianz", "ist", "mittlere quadrierte Abweichung der Messwerte vom Mittelwert", 2, line("Varianz", 0));
const F_SD = fact("F2", "U2", "definition", "definition", "T1", "Standardabweichung", "ist", "Wurzel aus der Varianz", 3, line("Standardabweichung", 0));
const F_UNIT = fact("F3", "U2", "properties", "property", "T2", "Standardabweichung", "hat", "dieselbe Einheit wie die Messwerte", 3, line("Standardabweichung", 1));
/** The builder's facts for Varianz, Standardabweichung and Spannweite. */
export const BUILD_UNITS = [
  F_VAR,
  // Not on the slides: the code drops it before any verifier sees it.
  fact("F6", "U1", "properties", "property", "T2", "Varianz", "ist", "immer eine ganze Zahl", 2, "Die Varianz ist immer eine ganze Zahl"),
  F_SD, F_UNIT,
  fact("F4", "U3", "definition", "definition", "T2", "Spannweite", "ist", "Differenz zwischen dem größten und dem kleinsten Messwert", 4, line("Spannweite", 0)),
  // The verifier finds it only partly supported: dropped with its reason.
  fact("F5", "U3", "properties", "property", "T2", "Spannweite", "berücksichtigt", "allein die beiden extremen Werte der Stichprobe", 4, line("Spannweite", 2)),
  status("U1", "F1, F6", "example"), status("U2", "F2, F3", "example"), status("U3", "F4, F5", "example"),
  "===SUMMARY_START===", "FACTS: 6", "UNITS: 3", "===SUMMARY_END===",
].join("\n");
/** The builder's facts when the Reader named only Varianz and Standardabweichung. */
export const BUILD_TWO = [
  F_VAR, F_SD, F_UNIT, status("U1", "F1", "example"), status("U2", "F2, F3", "example"), "===SUMMARY_START===", "FACTS: 3", "UNITS: 2", "===SUMMARY_END===",
].join("\n");
/** The gap build: one NEW_UNIT from page 5. */
export const BUILD_GAP = [
  "===NEW_UNIT_START===", "KEY: NU1", "TOPIC: T1", "NAME: Interquartilsabstand", "KIND: Begriff", "TIER: T2", "PAGES: 5", "===NEW_UNIT_END===",
  fact("F1", "NU1", "definition", "definition", "T2", "Interquartilsabstand", "ist", "Differenz zwischen dem dritten und dem ersten Quartil", 5, line("Interquartilsabstand", 0)),
  "===SUMMARY_START===", "FACTS: 1", "UNITS: 1", "===SUMMARY_END===",
].join("\n");
/** A gap build that found nothing to add. */
export const BUILD_NOTHING = ["===SUMMARY_START===", "FACTS: 0", "UNITS: 0", "===SUMMARY_END==="].join("\n");

/** The verifier's reply from its request: every claim SUPPORTED with the sentence it came from,
 *  except the claim about the range's extreme values (PARTLY). */
function verifierReply(text: string): string {
  const blocks = text.split("<<<CLAIM>>>").slice(1);
  const words = (s: string) => new Set(s.toLowerCase().split(/[^a-zäöüß]+/).filter((w) => w.length > 3));
  const out = blocks.map((b) => {
    const key = /KEY: (C\d+)/.exec(b)?.[1] ?? "C0";
    const claim = /CLAIM: ([^\n]+)/.exec(b)?.[1] ?? "";
    if (claim.includes("extremen")) return ["===VERDICT_START===", `KEY: ${key}`, "VERDICT: PARTLY", "QUOTE: -", "MISSING: nur die beiden extremen Werte", "WHY: die Folie sagt allein, nicht nur", "===VERDICT_END==="].join("\n");
    const cw = words(claim);
    const best = [...SENTENCES].sort((a, b) => [...words(b)].filter((w) => cw.has(w)).length - [...words(a)].filter((w) => cw.has(w)).length)[0];
    return ["===VERDICT_START===", `KEY: ${key}`, "VERDICT: SUPPORTED", `QUOTE: „${best}“`, "MISSING: -", "WHY: steht so auf der Folie", "===VERDICT_END==="].join("\n");
  });
  return [...out, "===SUMMARY_START===", `CLAIMS: ${blocks.length}`, "===SUMMARY_END==="].join("\n");
}
/** The linker's reply from its request: Varianz EXTENDS the earlier lecture's Streuung, Spannweite
 *  DEPENDS_ON it, and Varianz DEPENDS_ON Standardabweichung (same topic: code drops it). */
function linkerReply(text: string): string {
  const keys = new Map<string, string>();
  for (const m of text.matchAll(/NODE: ([NC]\d+)\s*(?:\n|\|\s*)NAME: ([^\n|]+)/g)) keys.set(m[2].trim(), m[1]);
  const edge = (from: string, to: string, type: string, why: string) =>
    ["===EDGE_START===", `FROM: ${keys.get(from) ?? "?"}`, `TO: ${keys.get(to) ?? "?"}`, `TYPE: ${type}`, "BASIS: reasoning", "FEATURE: -", "PREDICTION: -", "FACTS: -", `WHY: ${why}`, "===EDGE_END==="].join("\n");
  return [
    edge("Varianz", "Streuung", "EXTENDS", "Die Varianz fasst die Streuung in einer Kennzahl."),
    edge("Spannweite", "Streuung", "DEPENDS_ON", "Die Spannweite ist ein Maß der Streuung."),
    edge("Varianz", "Standardabweichung", "DEPENDS_ON", "gleiches Thema"),
    "===SUMMARY_START===", "EDGES: 3", "===SUMMARY_END===",
  ].join("\n");
}

/** The fields of every `===<name>_START===` block of a request, one record per block. */
function blocksOf(text: string, name: string): Record<string, string>[] {
  return [...text.matchAll(new RegExp(`===${name}_START===\\n([\\s\\S]*?)\\n===${name}_END===`, "g"))].map((m) => {
    const out: Record<string, string> = {};
    let label = "";
    for (const l of m[1].split("\n")) {
      const f = /^([A-Z_]+):\s?(.*)$/.exec(l);
      if (f) { label = f[1]; out[label] = f[2]; } else if (label) out[label] += `\n${l}`;
    }
    return out;
  });
}
const wordsOf = (s: string) => new Set(s.toLowerCase().split(/[^a-zäöüß0-9]+/).filter((w) => w.length > 3));
const overlap = (a: string, b: string) => { const w = wordsOf(b); return [...wordsOf(a)].filter((x) => w.has(x)).length; };

/** Reverse cues in the author's own words (a cue that copies the anchor's wording fails the paraphrase check). */
const REVERSE_CUES: Record<string, string> = {
  "mittlere quadrierte Abweichung der Messwerte vom Mittelwert": "Welches Maß mittelt die quadrierten Abstände der Werte zu ihrem Mittelwert?",
  "Wurzel aus der Varianz": "Welches Streuungsmaß erhält man, wenn man aus der Varianz die Quadratwurzel zieht?",
  "Differenz zwischen dem größten und dem kleinsten Messwert": "Welches Streuungsmaß zieht den kleinsten vom größten Wert ab?",
  "Differenz zwischen dem dritten und dem ersten Quartil": "Welches Streuungsmaß zieht das erste Quartil vom dritten ab?",
};
/** Forward cues that give their answer away (a VALUE word the SUBJECT does not carry, P9d Must 5 (b)):
 *  the run's leak the code checks reject twice, then mark forward unsuitable. */
const LEAKING_FORWARD: Record<string, string> = {
  "Differenz zwischen dem dritten und dem ersten Quartil": "Interquartilsabstand: Welche Differenz beschreibt er? Ein Satz.",
};
/** The quick author's reply from its request: a cue per asked form of every fact, one core recall
 *  per Kern; a reverse cue names the fact's other slot and asks for its key, and `answers` keeps
 *  what each cue asks for, so the blind check can answer it. */
function quickReply(text: string, answers: Map<string, string>): string {
  const cue = (key: string, form: string, t: string) => ["===CUE_START===", `FOR: ${key}`, `FORM: ${form}`, `TEXT: ${t}`, "ALT: -", "===CUE_END==="].join("\n");
  const out: string[] = [];
  for (const f of blocksOf(text, "FACT")) {
    for (const form of (f.FORMS ?? "").split(/,\s*/)) {
      if (form === "reverse") {
        const t = f.KEY_SLOT === "subject" ? REVERSE_CUES[f.VALUE] ?? `Welches Maß ist gemeint: ${f.VALUE}?` : `Was ${f.RELATION} die ${f.SUBJECT}? Ergänze den Satz.`;
        answers.set(t, f.KEY_SLOT === "subject" ? f.SUBJECT : f.VALUE);
        out.push(cue(f.FACT, form, t));
      } else if (form === "forward") {
        const t = LEAKING_FORWARD[f.VALUE] ?? `${f.SUBJECT}: Was gilt? Ein Satz.`;
        answers.set(t, `${f.SUBJECT} ${f.RELATION} ${f.VALUE}`);
        out.push(cue(f.FACT, form, t));
      }
    }
  }
  for (const c of blocksOf(text, "CORE")) out.push(cue(c.CORE, "core", `${c.CONCEPT}: Was ist die Kernaussage? Ein Satz.`));
  return out.join("\n");
}
/** The item check's reply from its request, blind as the real one: candidates — the line that
 *  names what the cue asks for; solve — the context fact nearest the question, citing the context. */
function checkReply(text: string, answers: Map<string, string>): string {
  const mode = /MODE: (\w+)/.exec(text)?.[1];
  const candidates = [...text.matchAll(/^(N\d+): ([^\n]+?) — /gm)].map((m) => ({ key: m[1], label: m[2] }));
  const context = [...text.matchAll(/^(F\d+): ([^\n]+)$/gm)].map((m) => ({ key: m[1], text: m[2] }));
  const out = blocksOf(text, "CHECK").map((c) => {
    if (mode === "candidates") {
      const want = answers.get(c.CUE ?? "") ?? "";
      const fit = candidates.find((n) => n.label.toLowerCase() === want.toLowerCase()) ?? [...candidates].sort((a, b) => overlap(b.label, want) - overlap(a.label, want))[0];
      return ["===RESULT_START===", `ITEM: ${c.ITEM}`, `FITS: ${fit?.key ?? "-"}`, "WHY: passt zur Beschreibung", "===RESULT_END==="].join("\n");
    }
    const best = [...context].sort((a, b) => overlap(b.text, c.TEXT ?? "") - overlap(a.text, c.TEXT ?? ""))[0];
    return ["===RESULT_START===", `ITEM: ${c.ITEM}`, `ANSWER: ${best?.text.replace(/\s*\[S\. \d+\]$/, "") ?? "-"}`, "VERDICT: -", `USES: ${context.map((x) => x.key).join(", ") || "-"}`,
      "OPERATION: recall", "LEAK: no", "COMPOUND: no", "OFF_CONTEXT: no", "AMBIGUOUS: no", "===RESULT_END==="].join("\n");
  });
  return out.join("\n");
}

/* ── the world ────────────────────────────────────────────────────────────────────────── */

/** Wednesday of the winter term, 10:00 in Berlin. */
export const T0 = Date.parse("2026-10-14T08:00:00Z");
type ArchiveInput = { files: QuizGenerationFile[] };
export interface UploadOptions {
  files?: QuizGenerationFile[];
  throwIfCancelled?: () => Promise<void>;
  archive?: (a: ArchiveInput) => Promise<{ content: string; urls: string[] }>;
  streamMs?: number;
  /** The module the upload goes to (default „Statistik I“), and — a Referat project's source — its project. */
  subjectMain?: string;
  project?: { id: string; semester: number; minutes: number };
}
export interface UploadRun { jobId: string; events: { event: TeamUploadEvent; data: Record<string, unknown>; at: number }[]; result: TeamUploadResult | null }

/**
 * The database, the modules (imported after DATABASE_URL is set: `src/lib/db.ts` picks its
 * adapter at load, and every query is counted for the clock) and the upload helpers. `beforeQuery`: awaited before every
 * query (tests/test-team-reduce-stall.ts: one HTTP request per query, as a query to Turso is).
 */
export async function openWorld(tag: string, o: { beforeQuery?: () => Promise<void> } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`));
  const dbUrl = `file:${path.join(dir, "team.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "CONCEPT_TEAM_FAKE_FILE", "VAPID_PRIVATE_KEY"]) env(k);
  // Width 1 (P9i): one Abo lane on L1, under `npm run test:teamupload` too (tests/run.mjs clears it).
  env("GEMINI_CLI_SESSIONS_PER_LOGIN");
  // The archive is file:// copies (ALLOW_LOCAL_FILE_URLS); the bucket name only names a bucket nothing reaches.
  env("ALLOW_LOCAL_FILE_URLS", "1");
  env("GCS_BUCKET_NAME", "teamupload-suite-no-bucket");
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
  (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
    query: { $allModels: { async $allOperations({ model, operation, args, query }) {
      inFlight++;
      try {
        await o.beforeQuery?.();
        if (faults.fail?.(model, operation, args)) throw new Error(`Invalid \`prisma.${model}.${operation}()\` invocation: fetch failed`);
        return await query(args);
      } finally { inFlight--; }
    } } },
  });
  const { prisma } = await import("../src/lib/db");
  const { ROLE_STATIC, TEAM_ROLES } = await import("../src/lib/concepts/concept-team-contract");
  const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
  const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
  const { scriptedGenerate } = await import("../src/lib/team/team-fake");
  const { TEAM_UPLOAD_JOB_TYPE, streamTeamUpload } = await import("../src/lib/quiz/concept-team-upload");
  const { teamUploadIntake } = await import("../src/lib/quiz/concept-team-intake");

  // The drain runs on the app's own registry: P6 wires the knowledge IO with its reducers and the upload's code roles.
  const REG: TeamRoleRegistry = TEAM_ROLE_MODULES;
  const ROLE_OF = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
  const drainOpts = {
    registry: REG, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
    modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
  };
  /** The model: the inline script for Reader and builders, the request-reading replies for the
   *  verifier, the linker, the quick author and the item check, each call taking `ms[role]` on the
   *  manual clock. */
  const model = (clock: ManualClock, script: Record<string, string>, ms: Record<string, number>, onCall?: (role: string) => void) => {
    const fake = scriptedGenerate(script);
    const calls: string[] = [];
    const answers = new Map<string, string>();
    const gen: TeamGenerate = async (call) => {
      const role = ROLE_OF.get(call.stepLabel) ?? "?";
      calls.push(role);
      onCall?.(role);
      await call.throwIfCancelled();
      await clock.sleep(ms[role] ?? 1_000);
      const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
      if (role === "verifier") return { text: verifierReply(text), served: null };
      if (role === "linker") return { text: linkerReply(text), served: null };
      if (role === "author_quick") return { text: quickReply(text, answers), served: null };
      if (role === "item_check") return { text: checkReply(text, answers), served: null };
      return fake(call);
    };
    return { gen, calls };
  };

  const deck = await deckPdf();
  let users = 0;
  const mkUser = async () => {
    const id = (await prisma.user.create({ data: { email: `upload${++users}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId: id, currentSemester: 1, modulePresets: "[]", language: "german", conceptEngine: "team" } });
    return id;
  };
  const mkFile = (name: string, bytes: Uint8Array, mimeType = "application/pdf"): QuizGenerationFile => {
    const p = path.join(dir, `${Math.random().toString(36).slice(2)}-${name}`);
    fs.writeFileSync(p, bytes);
    return { name, path: p, mimeType, base64: Buffer.from(bytes).toString("base64") };
  };
  /** The archive: a file:// copy per file (no bucket), and the deletes it saw. */
  const deleted: string[] = [];
  const archive = async (a: ArchiveInput) => {
    const files = a.files.map((f, i) => {
      const to = path.join(dir, `archive-${Math.random().toString(36).slice(2)}-${i}.pdf`);
      fs.copyFileSync(f.path, to);
      return { url: `file://${to}`, mimeType: f.mimeType, name: f.name };
    });
    return { content: JSON.stringify({ fileUrl: files[0]?.url ?? "", files, filesExpected: a.files.length }), urls: files.map((f) => f.url) };
  };
  const deleteArchived = async (url: string) => { deleted.push(url); };
  const mkJob = async (userId: string) => (await prisma.backgroundJob.create({ data: { type: TEAM_UPLOAD_JOB_TYPE, status: "pending", userId, subjectMain: "Statistik I", subjectSub: "VL 3 Streuungsmaße" } })).id;

  /** One upload: its events, its result, the drain it kicked (driven to the end). */
  const upload = async (userId: string, clock: ManualClock, gen: TeamGenerate, o: UploadOptions = {}): Promise<UploadRun> => {
    const jobId = await mkJob(userId);
    const intake = await teamUploadIntake(o.files ?? [mkFile("vl3-streuung.pdf", deck)], "", "german");
    const events: UploadRun["events"] = [];
    let drain: Promise<unknown> | null = null;
    const result = await drive(streamTeamUpload({
      userId, jobId, subjectMain: o.subjectMain ?? "Statistik I", subjectSub: "VL 3 Streuungsmaße", language: "german", intake, ...(o.project ? { project: o.project } : {}),
      archive: o.archive ?? archive, deleteArchived, clock, ...(o.throwIfCancelled ? { throwIfCancelled: o.throwIfCancelled } : {}),
      ...(o.streamMs ? { streamMs: o.streamMs } : {}),
    }, (event, data) => events.push({ event, data, at: clock.now() }), () => { drain = runDrainSlice(userId, clock, gen, drainOpts); }), clock);
    if (drain) await drive(drain, clock);
    return { jobId, events, result };
  };
  const close = () => fs.rmSync(dir, { recursive: true, force: true });
  return { prisma, REG, model, deck, mkUser, mkFile, archive, deleted, upload, close };
}

/** The suite's end: its failures, then exit. */
export function finish(file: string, suite = "teamupload"): never {
  if (tally.failures) {
    console.error(`\n${tally.failures} check(s) failed`);
    process.exit(1);
  }
  console.log(`\n${suite} (${file}): all checks passed`);
  process.exit(0);
}
