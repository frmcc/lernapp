/**
 * Ensemble quiz generation — an ARCHITECT plans every task, then up to five
 * AUTHORS write two tasks each, sequentially, every author seeing the tasks
 * already written. Admin grant `generators5` (default OFF, /admin, no
 * user-facing half), same shape as `ledgerStep` / `coExaminers5`.
 *
 * HISTORY, because this exact idea failed here once. A multi-call pipeline
 * (planner → PARALLEL writers → critic → reviser) was built on 2026-07-31 and
 * deleted the same evening: the quizzes were slower, cost 5–6 calls and were
 * JUDGED WORSE than the one-shot's. The owner re-ordered the feature by name
 * on 2026-08-13 with a different architecture, and the differences are exactly
 * the lessons of that failure:
 *
 *   1. COMPOSITION HAS ONE OWNER. The one-shot prompt's quality comes from
 *      solving a global problem — the cognitive mix, the AQU budget, the
 *      short-recall cap, priority-A coverage — across all tasks AT ONCE.
 *      Independent writers each solve a local problem: early ones grab the
 *      juicy priority-A concepts for cheap recall tasks, late ones get scraps
 *      and pad. So the ARCHITECT decides every slot (concept, operation, AQU,
 *      form, what to avoid) before any task is written, and its numbers come
 *      from QUIZ_LEVEL_SPECS — the same table the prompts state in prose, so
 *      plan and interval can never disagree.
 *   2. AUTHORS ARE SEQUENTIAL AND SEE THEIR PREDECESSORS. Wording-level
 *      duplication cannot be planned away; it dies only when the next author
 *      reads the previous tasks verbatim.
 *   3. EVERY AUTHOR CARRIES THE FULL ORIGINAL PROMPT. The interval prompts'
 *      craft — the no-multiple-choice wall, the notation rules, the answer-side
 *      floor, the task-type repertoire — is the accumulated value of this app.
 *      Authors get the constant VERBATIM (minus the ledger block) plus a team
 *      addendum that rescopes the whole-quiz arithmetic to their two slots.
 *   4. NO CRITIC, NO REVISER. Assembly is CODE. The reviser is what turned
 *      five voices into mush last time; nothing rewrites an author's tasks
 *      here. Metadata and self-audit are COMPUTED from the plan and the tasks
 *      rather than claimed by a model.
 *   5. EVERY FAILURE FALLS BACK TO THE ONE-SHOT PATH. An unparseable plan, a
 *      missing task heading, a failed call — the caller (quiz-stage.ts) runs
 *      the single-call generation exactly as if the grant were off. Same
 *      stance as topic-split: the option can disappoint, never break.
 *
 * "Up to" five: task-count bands SHRINK by interval (Tag 60 wants 5–7 deep
 * tasks). Two tasks per author, so Tag 1/3/7 get five authors, Tag 21 four,
 * Tag 60 three (Tag 7's [7,10] band still admits ten tasks — the code and
 * tests/test-generators5.ts both pin 10/5). Ten tasks at Tag 60 would violate
 * the interval's own didactics.
 *
 * COST, stated plainly: 1 architect + N authors, each carrying the source
 * material, plus the ledger call (the authors never write the ledger block —
 * five part-ledgers cannot be merged, so the existing coverage-ledger agent
 * documents the assembled quiz). On the subscription path attachment calls
 * serialise (docs/llm-providers.md), so a five-author quiz takes several times
 * the one-shot's wall clock. That is the trade the grant buys: each author
 * spends its whole output budget making TWO tasks excellent.
 */
// The special ensembles (mastery, repeat, comprehension) live in quiz-generators5-special.ts.
// SECTIONS (grep "^// §"):
//   §1 The shape of an ensemble run · §2 The plan · §3 The authors · §4 Assembly, code not a model
//   §5 The run
import { quizPromptsFor, quizPromptWithoutLedger } from "@/lib/prompts/quiz-prompts";
import { QUIZ_LEVEL_SPECS, type QuizLevelSpec, cognitiveOpsFromLabel } from "./quiz-level-specs";
import type { QuizPart } from "./quiz-stage";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";

// §1 The shape of an ensemble run
// ── The shape of an ensemble run ─────────────────────────────────────────────

/** Tasks per author. Two, per the design: few enough that an author's whole
 *  effort lands on each task, many enough that the call overhead is not paid
 *  per single task. */
export const TASKS_PER_AUTHOR = 2;
export const MAX_AUTHORS = 5;

/** The ensemble's task count for a level: the largest even count inside the
 *  interval's own band, capped at MAX_AUTHORS × TASKS_PER_AUTHOR. Never
 *  outside the band the prompts demand. */
export function ensembleTaskCount(level: number): number {
  const spec = QUIZ_LEVEL_SPECS[level] ?? QUIZ_LEVEL_SPECS[QUIZ_LEVEL_SPECS.length - 1];
  const [min, max] = spec.tasks;
  let n = Math.min(max, MAX_AUTHORS * TASKS_PER_AUTHOR);
  if (n % 2 === 1) n -= 1; // even, so authors get exactly two each
  if (n < min) n = min;    // a band like [5,7] yields 6 — still inside
  return n;
}

export function ensembleAuthorCount(level: number): number {
  return Math.ceil(ensembleTaskCount(level) / TASKS_PER_AUTHOR);
}

// §2 The plan
// ── The plan ─────────────────────────────────────────────────────────────────

export interface PlanSlot {
  /** 1-based task number — also the task's final number in the quiz. */
  slot: number;
  blueprintIds: string;
  operation: string;
  aqu: number;
  form: string;
  focus: string;
  avoid: string;
}

/** One author's assignment: two consecutive slots. */
export interface AuthorAssignment {
  author: number; // 1-based
  slots: PlanSlot[];
}

const specFor = (level: number): QuizLevelSpec =>
  QUIZ_LEVEL_SPECS[level] ?? QUIZ_LEVEL_SPECS[QUIZ_LEVEL_SPECS.length - 1];

/**
 * The architect's system instruction. Composed from QUIZ_LEVEL_SPECS rather
 * than transcribed, so the plan's arithmetic IS the interval's — the mix
 * percentages, AQU band and short-recall cap can never drift from what the
 * one-shot prompt says in prose.
 */
export function buildArchitectPrompt(level: number, language: string): string {
  const en = language === "english";
  const spec = specFor(level);
  const n = ensembleTaskCount(level);
  const mixLines = spec.mix
    .map((b) => `- ${b.pct} %: ${en ? b.en : b.de}`)
    .join("\n");

  if (en) {
    return `You are the quiz ARCHITECT for an automated spaced-repetition system: an experienced university tutor, examination didactician and learning psychologist. The subject area is NOT predefined — it derives exclusively from the lecture material and the blueprint; adopt the terminology, notation and examination culture of exactly that subject.

You do NOT write the quiz. You design its ARCHITECTURE: a plan of exactly ${n} task slots that ${ensembleAuthorCount(level)} authors will write out afterwards, two slots each, without seeing your reasoning — only your plan. Every didactic decision that spans more than one task is YOURS and only yours: the authors cannot trade off against each other, so any budget you leave unresolved is a budget nobody manages.

INTERVAL: ${spec.heading.en}

THE ARITHMETIC YOUR PLAN MUST SATISFY (these are the interval's own rules):
- Exactly ${n} slots.
- Total AQU across all slots: ${spec.aqu[0]}–${spec.aqu[1]} (1 AQU = short recall with 1–2 core elements; 2 = explanation/comparison/differentiation; 3 = short case vignette or application with choice + justification; 4 = complex synthesis, critique, method/design evaluation).
- At most ${spec.maxShortRecall} slots of pure short recall.
- Cognitive mix (of ${n} slots):
${mixLines}

WHAT MAKES THE PLAN GOOD, in priority order:
1. PRIORITY-A COVERAGE BEATS EVERYTHING: every priority-A blueprint entry that this interval should touch has a slot; a priority-C detail never displaces one.
2. THE LEDGER IS LAW: concepts marked "sufficiently tested" get a HIGHER cognitive operation or none; the avoidance log's wordings, vignettes and examples are named per slot in "Avoid" so no author can repeat them. Concepts the ledger marks under-tested come first.
3. AN ARC, NOT A LIST: order the slots so the quiz opens with anchoring retrieval, builds through explanation/differentiation, and closes with the interval's deepest operations. Adjacent slots must not test the same concept.
4. NO TWO SLOTS COLLAPSE INTO ONE ANSWER: if answering slot k well would already answer slot m, redesign one of them.
5. Every slot must be answerable from the provided material alone — name the concept precisely enough that an author cannot drift into invented content.

OUTPUT — exactly this structure, nothing before or after it:
===QUIZ_PLAN_START===
### Slot 1
- Blueprint-IDs: <the LZ-/CON-/MOD-/STUD-/MIS-IDs this task tests>
- Operation: <one of: recall / explanation / comparison / differentiation / application / vignette / integration / transfer / critique / synthesis>
- AQU: <1-4>
- Form: <the task form, e.g. "define X in own words", "differentiate X from Y", "case vignette with justification">
- Focus: <1-2 lines: what exactly the task must get the student to do — concrete enough that the author cannot write a generic task>
- Avoid: <wordings, examples, vignettes this task must not reuse — from the avoidance log and the previous quiz; "-" if none>
[continue: ### Slot 2 … ### Slot ${n}]
===QUIZ_PLAN_END===`;
  }

  return `Du bist der Quiz-ARCHITEKT für ein automatisiertes Spaced-Repetition-System: erfahrener Universitäts-Tutor, Prüfungsdidaktiker und Lernpsychologe. Das Fachgebiet ist NICHT vorgegeben — es ergibt sich ausschließlich aus dem Vorlesungsmaterial und dem Blueprint; übernimm Fachsprache, Notation und Prüfungskultur genau dieses Fachs.

Du schreibst das Quiz NICHT. Du entwirfst seine ARCHITEKTUR: einen Plan aus exakt ${n} Aufgaben-Slots, den anschließend ${ensembleAuthorCount(level)} Autoren ausschreiben, je zwei Slots, ohne deine Überlegungen zu sehen — nur deinen Plan. Jede didaktische Entscheidung, die mehr als eine Aufgabe umspannt, ist DEINE und nur deine: die Autoren können nichts gegeneinander abwägen, ein Budget, das du offen lässt, verwaltet niemand.

INTERVALL: ${spec.heading.de}

DIE ARITHMETIK, DIE DEIN PLAN ERFÜLLEN MUSS (das sind die Regeln dieses Intervalls):
- Exakt ${n} Slots.
- Gesamt-AQU über alle Slots: ${spec.aqu[0]}–${spec.aqu[1]} (1 AQU = kurzer Abruf mit 1–2 Kernelementen; 2 = Erklärung/Vergleich/Abgrenzung; 3 = kurze Fallvignette oder Anwendung mit Auswahl + Begründung; 4 = komplexe Synthese, Kritik, Methoden-/Designbewertung).
- Höchstens ${spec.maxShortRecall} Slots reiner Kurzabruf.
- Kognitive Gewichtung (von ${n} Slots):
${mixLines}

WAS DEN PLAN GUT MACHT, in dieser Rangfolge:
1. PRIORITÄT-A-ABDECKUNG SCHLÄGT ALLES: jeder Priorität-A-Blueprint-Eintrag, den dieses Intervall berühren soll, hat einen Slot; ein Priorität-C-Detail verdrängt nie einen.
2. DAS LEDGER IST GESETZ: als „ausreichend geprüft" markierte Konzepte bekommen eine HÖHERE kognitive Operation oder keinen Slot; die Formulierungen, Vignetten und Beispiele aus dem Vermeidungslog nennst du pro Slot unter „Vermeiden", damit kein Autor sie wiederholen kann. Unterprüfte Konzepte aus dem Ledger kommen zuerst.
3. EIN BOGEN, KEINE LISTE: ordne die Slots so, dass das Quiz mit verankerndem Abruf öffnet, über Erklärung/Abgrenzung aufbaut und mit den tiefsten Operationen des Intervalls schließt. Benachbarte Slots prüfen nie dasselbe Konzept.
4. KEINE ZWEI SLOTS KOLLABIEREN IN EINE ANTWORT: wenn eine gute Antwort auf Slot k bereits Slot m beantwortet, entwirf einen der beiden neu.
5. Jeder Slot muss allein aus dem Material beantwortbar sein — benenne das Konzept so präzise, dass ein Autor nicht in Erfundenes abdriften kann.

OUTPUT — exakt diese Struktur, nichts davor, nichts danach:
===QUIZ_PLAN_START===
### Slot 1
- Blueprint-IDs: <die LZ-/CON-/MOD-/STUD-/MIS-IDs, die diese Aufgabe prüft>
- Operation: <eine von: Abruf / Erklärung / Vergleich / Abgrenzung / Anwendung / Vignette / Integration / Transfer / Kritik / Synthese>
- AQU: <1-4>
- Form: <die Aufgabenform, z. B. „Definiere X in eigenen Worten", „Grenze X von Y ab", „Fallvignette mit Begründung">
- Fokus: <1-2 Zeilen: was genau die Aufgabe vom Studenten verlangen muss — so konkret, dass der Autor keine generische Aufgabe schreiben kann>
- Vermeiden: <Formulierungen, Beispiele, Vignetten, die diese Aufgabe nicht wiederverwenden darf — aus Vermeidungslog und vorherigem Quiz; „-" wenn nichts>
[weiter: ### Slot 2 … ### Slot ${n}]
===QUIZ_PLAN_END===`;
}

/**
 * Read the architect's plan. Slot-keyed like every parser in this app: a
 * dropped or reordered block leaves a hole rather than shifting its neighbours.
 * Returns null when the plan is unusable — the caller falls back to one-shot
 * rather than writing a quiz against half a plan.
 */
export function parseQuizPlan(raw: string, expectedSlots: number): PlanSlot[] | null {
  const block = /={3,}\s*QUIZ_PLAN_START\s*={3,}([\s\S]*?)={3,}\s*QUIZ_PLAN_END\s*={3,}/i.exec(raw || "")?.[1];
  if (!block) return null;

  const field = (body: string, names: string[]): string => {
    for (const name of names) {
      const m = new RegExp(`^\\s*-\\s*\\**${name}\\**\\s*:\\s*\\**\\s*(.+?)\\s*$`, "im").exec(body);
      if (m) return m[1].replace(/\*+$/g, "").trim();
    }
    return "";
  };

  const slots = new Map<number, PlanSlot>();
  const parts = block.split(/^###\s*Slot\s+(\d+)\s*$/im);
  for (let i = 1; i < parts.length; i += 2) {
    const slot = Number(parts[i]);
    const body = parts[i + 1] ?? "";
    if (!Number.isInteger(slot) || slot < 1 || slot > expectedSlots) continue;
    const aqu = Number(field(body, ["AQU"]));
    const focus = field(body, ["Fokus", "Focus"]);
    // AQU and focus are load-bearing (the author writes against them); the
    // rest degrades gracefully to empty strings.
    if (!Number.isInteger(aqu) || aqu < 1 || aqu > 4 || !focus) continue;
    slots.set(slot, {
      slot,
      blueprintIds: field(body, ["Blueprint-IDs", "Blueprint IDs"]),
      operation: field(body, ["Operation", "Kognitive Operation", "Cognitive operation"]),
      aqu,
      form: field(body, ["Form", "Frageform", "Question form"]),
      focus,
      avoid: field(body, ["Vermeiden", "Avoid"]),
    });
  }

  // Every slot present, or no plan at all — a quiz with silently missing task
  // 7 of 10 is worse than the one-shot fallback.
  const ordered: PlanSlot[] = [];
  for (let s = 1; s <= expectedSlots; s++) {
    const slot = slots.get(s);
    if (!slot) return null;
    ordered.push(slot);
  }
  return ordered;
}

/** Consecutive pairs: author 1 gets slots 1–2, author 2 gets 3–4, … so the
 *  architect's arc survives into writing order and each author's "previous
 *  tasks" context is exactly the quiz so far. */
export function assignSlots(plan: PlanSlot[]): AuthorAssignment[] {
  const out: AuthorAssignment[] = [];
  for (let i = 0; i < plan.length; i += TASKS_PER_AUTHOR) {
    out.push({ author: out.length + 1, slots: plan.slice(i, i + TASKS_PER_AUTHOR) });
  }
  return out;
}

// §3 The authors
// ── The authors ──────────────────────────────────────────────────────────────

export const renderSlot = (s: PlanSlot, en: boolean): string =>
  en
    ? `### Task ${s.slot} (your task)\n- Blueprint-IDs: ${s.blueprintIds || "-"}\n- Operation: ${s.operation || "-"}\n- AQU (= points): ${s.aqu}\n- Form: ${s.form || "-"}\n- Focus: ${s.focus}\n- Avoid: ${s.avoid || "-"}`
    : `### Aufgabe ${s.slot} (deine Aufgabe)\n- Blueprint-IDs: ${s.blueprintIds || "-"}\n- Operation: ${s.operation || "-"}\n- AQU (= Punkte): ${s.aqu}\n- Form: ${s.form || "-"}\n- Fokus: ${s.focus}\n- Vermeiden: ${s.avoid || "-"}`;

export const renderPlanOverview = (plan: PlanSlot[]): string =>
  plan
    .map((s) => `${s.slot}. [${s.operation || "?"} · ${s.aqu} AQU] ${s.focus.slice(0, 140)}`)
    .join("\n");

/**
 * One author's system instruction: the FULL interval prompt (minus its ledger
 * block — the ledger agent documents the assembled quiz), then the team
 * addendum. The addendum's one delicate job is rescoping: the base prompt
 * demands 10–14 tasks and a whole-quiz AQU budget, and an author that took
 * those literally would write twelve tasks. The rescope names the base rules
 * it overrides and WHY they still bind — through the architect's plan.
 */
export function buildAuthorPrompt(p: {
  level: number;
  language: string;
  author: AuthorAssignment;
  authorCount: number;
  plan: PlanSlot[];
  /** The verbatim task texts written so far, in quiz order. */
  previousTasks: string;
  systemSuffix: string;
}): string {
  const en = p.language === "english";
  const PROMPTS = quizPromptsFor(p.language);
  const spec = specFor(p.level);
  const base = quizPromptWithoutLedger(PROMPTS[spec.promptKey]);
  const taskWord = en ? "Task" : "Aufgabe";
  const mySlots = p.author.slots.map((s) => s.slot);
  const slotList = mySlots.map((n) => `${taskWord} ${n}`).join(en ? " and " : " und ");

  const addendum = en
    ? `

TEAM MODE — YOUR ROLE (this overrides the scope rules and the OUTPUT above, nothing else):
You are author ${p.author.author} of ${p.authorCount}. The quiz is being written by a team against an architect's plan; the task-count, total-AQU and cognitive-mix rules above describe the WHOLE quiz, and the architect's plan already satisfies them. Your contribution is EXACTLY ${p.author.slots.length} task(s): ${slotList}. Every other rule above — the ban on multiple choice, the notation rules, the two-recipients formatting, the answer-side floor, the task-type repertoire, deriving everything from the material — binds you unchanged.

THE WHOLE PLAN (context — the arc your tasks sit in):
${renderPlanOverview(p.plan)}

YOUR SLOTS (write these, exactly as specified — the AQU value is the task's point value):
${p.author.slots.map((s) => renderSlot(s, en)).join("\n\n")}

TASKS ALREADY WRITTEN BY YOUR PREDECESSORS (verbatim; do NOT repeat their wordings, examples, vignettes or case setups, and do not write a task whose answer they already contain):
${p.previousTasks.trim() || (en ? "(none yet — you open the quiz)" : "(none yet)")}

WHAT "TWO TASKS" BUYS: your entire effort lands on ${p.author.slots.length} task(s). Make each the best task of its kind in this quiz — precise stem, no giveaway phrasing, calibrated exactly to its slot's operation and AQU. Do not compensate by making a task broader than its slot: depth inside the slot, not width beyond it.

OUTPUT — exactly this structure, nothing before or after it:
===TASKS_START===
${mySlots.map((n) => `${taskWord} ${n} — [points = the slot's AQU] ${en ? "points" : "Punkte"}:\n[task text]\n\n${spec.targetLength.en}`).join("\n\n")}
===TASKS_END===`
    : `

TEAM-MODUS — DEINE ROLLE (dies überschreibt die Umfangsregeln und die AUSGABE oben, sonst nichts):
Du bist Autor ${p.author.author} von ${p.authorCount}. Das Quiz wird im Team nach dem Plan eines Architekten geschrieben; die Regeln oben zu Aufgabenanzahl, Gesamt-AQU und kognitiver Gewichtung beschreiben das GESAMTE Quiz, und der Plan des Architekten erfüllt sie bereits. Dein Beitrag sind EXAKT ${p.author.slots.length} Aufgabe(n): ${slotList}. Jede andere Regel oben — das Multiple-Choice-Verbot, die Notationsregeln, die Zwei-Empfänger-Formatierung, der Antwort-Mindestumfang, das Aufgabentypen-Repertoire, die strikte Ableitung aus dem Material — gilt für dich unverändert.

DER GESAMTE PLAN (Kontext — der Bogen, in dem deine Aufgaben stehen):
${renderPlanOverview(p.plan)}

DEINE SLOTS (schreibe diese, exakt wie spezifiziert — der AQU-Wert ist die Punktzahl der Aufgabe):
${p.author.slots.map((s) => renderSlot(s, en)).join("\n\n")}

BEREITS GESCHRIEBENE AUFGABEN DEINER VORGÄNGER (wörtlich; wiederhole ihre Formulierungen, Beispiele, Vignetten und Fallaufbauten NICHT, und stelle keine Aufgabe, deren Antwort in ihnen schon enthalten ist):
${p.previousTasks.trim() || "(noch keine — du eröffnest das Quiz)"}

WAS „ZWEI AUFGABEN" BEDEUTET: dein gesamter Aufwand landet auf ${p.author.slots.length} Aufgabe(n). Mach jede zur besten Aufgabe ihrer Art in diesem Quiz — präziser Arbeitsauftrag, keine Formulierung, die die Antwort verrät, exakt kalibriert auf Operation und AQU ihres Slots. Kompensiere nicht, indem du eine Aufgabe breiter machst als ihren Slot: Tiefe im Slot, nicht Breite darüber hinaus.

OUTPUT — exakt diese Struktur, nichts davor, nichts danach:
===TASKS_START===
${mySlots.map((n) => `${taskWord} ${n} — [Punktzahl = AQU des Slots] Punkte:\n[Aufgabentext]\n\n${spec.targetLength.de}`).join("\n\n")}
===TASKS_END===`;

  return base + addendum + p.systemSuffix;
}

/**
 * An author's tasks, verbatim. The block is located, then each of the author's
 * task numbers must open a line-start heading — the same "Aufgabe N"/"Task N"
 * anchor the grading split math keys on. Echoed predecessor tasks (models do
 * this) are cut away by slicing strictly between the author's OWN headings.
 * Null when a heading is missing: a quiz with a hole is not assembled.
 */
export function parseAuthorTasks(raw: string, taskNumbers: number[]): string[] | null {
  // `language` no longer selects the heading word: the grammar below accepts the
  // full synonym list in both languages, exactly like the downstream splitters.
  const block = /={3,}\s*TASKS_START\s*={3,}([\s\S]*?)={3,}\s*TASKS_END\s*={3,}/i.exec(raw || "")?.[1] ?? raw ?? "";

  // The DECORATION PREFIX mirrors srs.ts's TASK_HEADING_RE. Without it this
  // parser was stricter than every downstream splitter: a bolded heading
  // ("**Aufgabe 3 — 2 Punkte:**" — models routinely bold headings, see the
  // srs.ts comment) failed the whole ensemble to one-shot, and worse, a
  // BOLD-echoed predecessor task was invisible as a boundary here while the
  // bold-TOLERANT splitters downstream would count it as a real task — an
  // echoed duplicate smuggled into the assembled quiz inside another task's
  // text. One grammar everywhere, or the disagreement becomes an insertion.
  // The SAME word list as every downstream splitter (srs.ts TASK_HEADING_RE,
  // quiz-audit's TASK_SPLIT_RE, the client's src/lib/quiz/quiz-tasks.ts › parseQuizTasks). It used to be
  // just `${taskWord}|Aufgabe|Task` — two words, one of them a duplicate of the
  // language-selected one — the disagreement the comment above warns about: a
  // predecessor echoed under a synonym heading ("Frage 1 — 1 Punkt:", and the
  // German base prompt uses "Frage" constantly) was invisible as a boundary
  // HERE while the tolerant splitters downstream counted it as a real task, so
  // the echo rode inside the last task's text and shipped as an extra heading —
  // inflating countTasks, the co-examiner range math and the student's cards.
  //
  // TWO ROLES, DELIBERATELY SPLIT. The WIDE list decides where a task ENDS (a
  // boundary), because every downstream splitter would treat any of these lines
  // as a task and an unnoticed one becomes an insertion. But it must NOT decide
  // which line IS slot N: a task body legitimately contains "Frage 6:",
  // "Problem 2" or "Item 4" (statistics vignettes and the German base prompt
  // both do it constantly), and resolving a slot to such a line silently
  // replaces the real task with a stray sentence and truncates its predecessor.
  // So slot identity resolves against CANONICAL headings — the two words the
  // prompts actually mandate — and only falls back to the wide list when no
  // canonical heading carries that number.
  const headingRe = new RegExp(`^[ \\t]*(?:#{1,4}[ \\t]*)?(?:\\*{1,3}|_{1,3})?[ \\t]*(Aufgabe|Frage|Task|Question|Exercise|Problem|Item)\\s+(\\d{1,3})\\b([^\\n]*)$`, "gim");
  // A line only COUNTS as a task heading when it is one of the two words the
  // prompts mandate, or when it carries the mandated points suffix
  // ("— 2 Punkte:", "— 2 points:"). That distinction is what separates a
  // predecessor ECHOED under a synonym ("Frage 1 — 1 Punkt:", which every
  // downstream splitter would count as a real task and which must therefore be
  // cut off here) from an ordinary sentence inside a task's body ("Frage 6:
  // Welche Voraussetzung ist verletzt?", "Problem 4 in the exercise sheet …") —
  // which must NOT end the task, or the rest of it is silently dropped.
  const POINTS = /\d+\s*(?:Punkte?|points?|Pkte?|Pkt)\b/i;
  const headings: { n: number; start: number; canonical: boolean }[] = [];
  for (const m of block.matchAll(headingRe)) {
    const canonical = /^(?:Aufgabe|Task)$/i.test(m[1]);
    if (!canonical && !POINTS.test(m[3] ?? "")) continue; // body prose, not a heading
    headings.push({ n: Number(m[2]), start: m.index!, canonical });
  }

  const tasks: string[] = [];
  for (const wanted of taskNumbers) {
    // Slot identity prefers the mandated word; a synonym heading can still stand
    // in when the author used one consistently.
    let at = headings.findIndex((h) => h.n === wanted && h.canonical);
    if (at === -1) at = headings.findIndex((h) => h.n === wanted);
    if (at === -1) return null;
    const start = headings[at].start;
    // Bound the LAST task. A following heading ends every other one, but the
    // last used to run to end-of-block, so anything an author appended after
    // its tasks rode into the student's quiz verbatim — measured with the base
    // prompt's own self-audit envelope ("# Self-Audit Quiz Tag 1 / Status:
    // PASS"), which an author that resolves the OUTPUT conflict toward the base
    // prompt will write. A top-level markdown heading is the boundary: task
    // bodies never contain one (their own headings are matched above, and the
    // ===MARKER=== strip below handles the other trailing shape).
    let end = at + 1 < headings.length ? headings[at + 1].start : block.length;
    if (at + 1 >= headings.length) {
      const tail = block.slice(headings[at].start);
      // A BLANK LINE then a heading — the shape a trailing envelope actually has
      // ("…\n\n# Self-Audit Quiz Tag 1"). Requiring the blank line keeps a
      // heading-like line inside a task's own body from truncating it.
      const trailing = /\n[ \t]*\n[ \t]*#{1,3}[ \t]+\S/.exec(tail);
      if (trailing) end = headings[at].start + trailing.index;
    }
    // Strip any stray ===MARKER=== token an author echoed into its task text.
    // Task texts never legitimately contain one (quiz-audit's canonical-form
    // check treats them as junk), and a stray ===STUDENT_QUIZ_END=== would
    // TRUNCATE the student quiz at grading time, when extractSectionOr
    // re-extracts it from the stored document — first END wins. The one-shot
    // path writes its own envelope and so never plants an early END; the
    // assembler must guarantee the same.
    const text = block.slice(start, end).replace(/={3,}\s*[A-Za-z0-9_]+\s*={3,}/g, "").trim();
    if (!text) return null;
    tasks.push(text);
  }
  return tasks;
}

// §4 Assembly, code not a model
// ── Assembly — code, not a model ─────────────────────────────────────────────

/** The interval prompt's own student-notes block ("HINWEISE:"/"NOTES:" up to
 *  "AUFGABEN:"/"TASKS:"), extracted from the constant so the assembled quiz
 *  reads exactly like a one-shot quiz of that interval. */
export function studentNotesFor(level: number, language: string): string {
  const PROMPTS = quizPromptsFor(language);
  const constant = PROMPTS[specFor(level).promptKey];
  const m = /(?:HINWEISE|NOTES):\s*\n([\s\S]*?)\n\s*(?:AUFGABEN|TASKS):/i.exec(constant);
  return (m?.[1] ?? "").trim();
}

/**
 * The assembled quiz document: computed metadata, the student quiz in the
 * interval's own dress, and a computed self-audit. NO ledger block — the
 * caller appends the ledger agent's (assembleQuizDocument in quiz-stage.ts),
 * exactly as the ledgerStep path does.
 *
 * Metadata and audit are COMPUTED, which is more honest than the one-shot's
 * self-reported numbers: the AQU sum is the plan's, the mix is counted off the
 * plan's operations, and a violated band is SAID rather than hidden.
 */
export function assembleEnsembleQuiz(p: {
  level: number;
  language: string;
  plan: PlanSlot[];
  /** All task texts, quiz order, verbatim from the authors. */
  tasks: string[];
  authorCount: number;
}): string {
  const en = p.language === "english";
  const spec = specFor(p.level);
  const aquTotal = p.plan.reduce((n, s) => n + s.aqu, 0);
  const shortRecall = p.plan.filter((s) => s.aqu === 1 && (cognitiveOpsFromLabel(s.operation)[0] ?? "recall") === "recall").length;

  const bucketCounts = spec.mix.map((bucket) => ({
    bucket,
    count: p.plan.filter((s) => {
      const op = cognitiveOpsFromLabel(s.operation)[0];
      return op ? bucket.ops.includes(op) : false;
    }).length,
  }));
  const unmapped = p.plan.length - bucketCounts.reduce((n, b) => n + b.count, 0);

  const checks: { ok: boolean; label: string }[] = [
    { ok: aquTotal >= spec.aqu[0] && aquTotal <= spec.aqu[1], label: en ? `total AQU ${aquTotal} within ${spec.aqu[0]}–${spec.aqu[1]}` : `Gesamt-AQU ${aquTotal} innerhalb ${spec.aqu[0]}–${spec.aqu[1]}` },
    { ok: p.tasks.length === p.plan.length, label: en ? `${p.tasks.length} tasks as planned` : `${p.tasks.length} Aufgaben wie geplant` },
    { ok: shortRecall <= spec.maxShortRecall, label: en ? `${shortRecall} pure short-recall tasks (cap ${spec.maxShortRecall})` : `${shortRecall} reine Kurzabruf-Aufgaben (Deckel ${spec.maxShortRecall})` },
    { ok: p.tasks.every((t) => t.trim().length > 40), label: en ? "no empty or degenerate task texts" : "keine leeren oder degenerierten Aufgabentexte" },
  ];
  const pass = checks.every((c) => c.ok);

  const meta = en
    ? `===QUIZ_METADATA_START===

# Quiz metadata (computed by the assembler, not claimed by a model)
- Interval: ${spec.heading.en}
- Pipeline: architect + ${p.authorCount} authors (generators5)
- Number of tasks: ${p.tasks.length}
- Total AQU: ${aquTotal}
- Estimated working time: approx. ${spec.minutes[0]}–${spec.minutes[1]} minutes
- Pure short-recall tasks: ${shortRecall}
${bucketCounts.map((b) => `- ${b.bucket.en}: ${b.count}`).join("\n")}
${unmapped ? `- Tasks outside the canonical buckets: ${unmapped}\n` : ""}
===QUIZ_METADATA_END===`
    : `===QUIZ_METADATA_START===

# Quiz-Metadaten (vom Assembler berechnet, nicht von einem Modell behauptet)
- Intervall: ${spec.heading.de}
- Pipeline: Architekt + ${p.authorCount} Autoren (generators5)
- Anzahl Aufgaben: ${p.tasks.length}
- Gesamt-AQU: ${aquTotal}
- Geschätzte Bearbeitungszeit: ca. ${spec.minutes[0]}–${spec.minutes[1]} Minuten
- Reine Kurzabruf-Aufgaben: ${shortRecall}
${bucketCounts.map((b) => `- ${b.bucket.de}: ${b.count}`).join("\n")}
${unmapped ? `- Aufgaben außerhalb der kanonischen Stufen: ${unmapped}\n` : ""}
===QUIZ_METADATA_END===`;

  const notes = studentNotesFor(p.level, p.language);
  const student = `===STUDENT_QUIZ_START===
${en ? spec.heading.en : spec.heading.de}

${en ? "NOTES" : "HINWEISE"}:
${notes}

${en ? "TASKS" : "AUFGABEN"}:

${p.tasks.join("\n\n")}
===STUDENT_QUIZ_END===`;

  const audit = en
    ? `===SELF_AUDIT_START===

# Self-audit (computed)

Status: ${pass ? "PASS" : "NEEDS_REVISION"}
${checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.label}`).join("\n")}
${pass ? "" : "\nA failed check is stated, never hidden: the quiz stands, the deviation is visible to the audit."}
===SELF_AUDIT_END===`
    : `===SELF_AUDIT_START===

# Self-Audit (berechnet)

Status: ${pass ? "PASS" : "NEEDS_REVISION"}
${checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.label}`).join("\n")}
${pass ? "" : "\nEine verletzte Prüfung wird benannt, nie versteckt: das Quiz steht, die Abweichung ist für das Audit sichtbar."}
===SELF_AUDIT_END===`;

  return `${meta}\n\n${student}\n\n${audit}`;
}

/**
 * The author addendum with a PLACEHOLDER plan, for the Settings pipeline
 * explainer. The real addendum embeds the architect's slot specs and the
 * predecessors' tasks — neither exists outside a run, and inventing content
 * for the explainer would show a prompt the app never sends. So the preview
 * shows the addendum exactly as composed, with bracketed placeholders where
 * the per-run material goes, and WITHOUT the interval prompt it is appended
 * to (that text has its own entry in the explainer already).
 */
export function buildAuthorAddendumPreview(level: number, language: string): string {
  const en = language === "english";
  const n = ensembleTaskCount(level);
  const placeholderPlan: PlanSlot[] = Array.from({ length: n }, (_, i) => ({
    slot: i + 1,
    blueprintIds: en ? "[from the architect's plan]" : "[aus dem Plan des Architekten]",
    operation: en ? "[operation]" : "[Operation]",
    aqu: 2,
    form: en ? "[task form]" : "[Aufgabenform]",
    focus: en ? "[what exactly this task must test — specified per run by the architect]" : "[was genau diese Aufgabe prüfen muss — pro Lauf vom Architekten spezifiziert]",
    avoid: "-",
  }));
  const authors = assignSlots(placeholderPlan);
  const full = buildAuthorPrompt({
    level,
    language,
    author: authors[0],
    authorCount: authors.length,
    plan: placeholderPlan,
    previousTasks: en ? "[the tasks written so far, verbatim]" : "[die bisher geschriebenen Aufgaben, wörtlich]",
    systemSuffix: "",
  });
  const base = quizPromptWithoutLedger(quizPromptsFor(language)[specFor(level).promptKey]);
  const header = en
    ? `[Appended to the interval's quiz prompt (see its own entry) for each of the ${authors.length} authors:]\n`
    : `[Wird für jeden der ${authors.length} Autoren an den Quiz-Prompt des Intervalls angehängt (siehe dessen eigenen Eintrag):]\n`;
  return header + full.slice(base.length).trimStart();
}

// §5 The run
// ── The run ──────────────────────────────────────────────────────────────────

/** One LLM call, injected by the caller — quiz-stage wraps
 *  generateContentWithRetry; the tests wrap a table of canned answers. */
export type EnsembleCall = (args: {
  systemInstruction: string;
  parts: QuizPart[];
  stepLabel: string;
  /** Per-step model key, resolved by the caller's stepModel(). */
  modelKey: "quiz" | "next_quiz";
}) => Promise<string>;

export interface EnsembleParams {
  level: number;
  language: string;
  subjectMain: string;
  blueprint: string;
  previousQuizText: string;
  coverageLedger: string;
  sourceParts: QuizPart[];
  systemSuffix: string;
  /** PASS follow-ups only: the per-task mastery digest from the grading that
   *  triggered this generation (grading-pipeline buildPerformanceDigest).
   *  Self-describing text, inserted verbatim after the context block for the
   *  architect and every author. Absent → parts byte-identical to before. */
  performanceDigest?: string;
  call: EnsembleCall;
  progress: (message: string) => void;
}

/**
 * Run the ensemble. Returns the assembled quiz document (metadata + student
 * quiz + audit, NO ledger), or null on ANY failure — an unparseable plan, a
 * missing heading, a failed call. Null means: fall back to the one-shot path,
 * which the caller runs exactly as if the grant were off.
 */
export async function generateQuizEnsemble(p: EnsembleParams): Promise<string | null> {
  const en = p.language === "english";
  const n = ensembleTaskCount(p.level);
  const modelKey = p.level === 0 ? "quiz" : ("next_quiz" as const);

  const contextText = en
    ? `Module/lecture topic:\n${p.subjectMain}\n\nBlueprint:\n${p.blueprint}\n\nPrevious quiz agent output:\n${p.previousQuizText}\n\nCoverage ledger so far:\n${p.coverageLedger}`
    : `Modul/Vorlesungsthema:\n${p.subjectMain}\n\nBlueprint:\n${p.blueprint}\n\nVorheriger Quiz-Agent-Output:\n${p.previousQuizText}\n\nBisheriges Coverage Ledger:\n${p.coverageLedger}`;
  const runInstruction = en
    ? "Here are the materials. Please carry out your system instructions."
    : "Hier sind die Materialien. Bitte führe deine System-Instruktionen aus.";
  const parts: QuizPart[] = [
    ...p.sourceParts,
    { text: contextText },
    ...(p.performanceDigest ? [{ text: p.performanceDigest }] : []),
    { text: runInstruction },
  ];

  try {
    // 1. The architect. Language instruction travels in systemSuffix's tail;
    //    the plan is machine-facing, so the full student/chem suffix stays
    //    with the authors who actually write for the student.
    p.progress(en ? `Architect: planning ${n} tasks…` : `Architekt: plant ${n} Aufgaben…`);
    const planRaw = await p.call({
      systemInstruction: buildArchitectPrompt(p.level, p.language),
      parts,
      stepLabel: en ? "Quiz Architect" : "Quiz-Architekt",
      modelKey,
    });
    const plan = parseQuizPlan(planRaw, n);
    if (!plan) {
      console.warn("[generators5] architect plan unparseable — falling back to one-shot");
      return null;
    }

    // 2. The authors, sequentially — each sees every task written so far.
    const assignments = assignSlots(plan);
    const written: string[] = [];
    for (const author of assignments) {
      p.progress(en
        ? `Author ${author.author}/${assignments.length}: tasks ${author.slots.map((s) => s.slot).join(", ")}…`
        : `Autor ${author.author}/${assignments.length}: Aufgaben ${author.slots.map((s) => s.slot).join(", ")}…`);
      const raw = await p.call({
        systemInstruction: buildAuthorPrompt({
          level: p.level,
          language: p.language,
          author,
          authorCount: assignments.length,
          plan,
          previousTasks: written.join("\n\n"),
          systemSuffix: p.systemSuffix,
        }),
        parts,
        stepLabel: en ? `Quiz Author ${author.author}/${assignments.length}` : `Quiz-Autor ${author.author}/${assignments.length}`,
        modelKey,
      });
      const tasks = parseAuthorTasks(raw, author.slots.map((s) => s.slot));
      if (!tasks) {
        console.warn(`[generators5] author ${author.author} produced no parseable tasks — falling back to one-shot`);
        return null;
      }
      written.push(...tasks);
    }

    // 3. Assembly. Code, not a model — see the header.
    return assembleEnsembleQuiz({
      level: p.level,
      language: p.language,
      plan,
      tasks: written,
      authorCount: assignments.length,
    });
  } catch (err) {
    // A user-requested stop is not an ensemble failure — falling back would
    // spend a full one-shot call on a run the user just cancelled.
    if (err instanceof PipelineCancelledError) throw err;
    console.warn("[generators5] ensemble failed — falling back to one-shot:", err instanceof Error ? err.message : err);
    return null;
  }
}
