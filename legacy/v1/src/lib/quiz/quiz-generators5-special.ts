// Special quiz ensembles (generators5 grant): mastery, repeat and comprehension sheets by an architect
// plus authors, assembled in code. Callers: grading-pipeline.ts, comprehension-quiz.ts. Suite: test:gen5.
import {
  MAX_AUTHORS,
  TASKS_PER_AUTHOR,
  parseQuizPlan,
  assignSlots,
  renderSlot,
  renderPlanOverview,
  parseAuthorTasks,
  type PlanSlot,
  type AuthorAssignment,
  type EnsembleCall,
} from "./quiz-generators5";
import { SPECIAL_SHEET_NOTES } from "@/lib/prompts/grade-special-sheet-notes";
import type { QuizPart } from "./quiz-stage";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";

// ── Special ensembles: MASTERY, REPEAT and COMPREHENSION ─────────────────────
//
// The same team, serving the three quiz shapes that are NOT interval-staged.
// The special prompts (src/lib/prompts/grade-mastery-quiz.prompt.ts,
// grade-retry-quiz-fail.prompt.ts, grade-comprehension-quiz.prompt.ts)
// stay the didactic law exactly as the quiz_tag prompts do above: the
// architect and every author carry the FULL formatted special prompt
// verbatim, and the addenda only rescope the OUTPUT (a plan; N tasks). What
// differs from the staged ensemble, and why:
//
//   • THE BASE PROMPT ARRIVES FORMATTED. mastery/retry carry {SUBJECT} /
//     {NEXT_INTERVAL} / {INTERVAL} placeholders the caller has already
//     resolved — this module never formats, so the text every team member
//     reads is byte-identical to what the one-shot would have received.
//   • THE PARTS ARE THE ONE-SHOT'S PARTS, unchanged and shared by every
//     call: source material, blueprint, ledger, the old quiz, the student's
//     ANSWERS and the chief's output. Both special prompts are written
//     against exactly that input set; slicing it per author would starve
//     the triage/cold-recall rules of their evidence.
//   • ASSEMBLY REPRODUCES THE PROMPT'S OWN TEMPLATE: header line and NOTES
//     paragraph exactly as the prompt's output spec spells them, tasks in
//     slot order, ===STUDENT_QUIZ=== envelope — and NOTHING else. These two
//     shapes carry no metadata, no self-audit and no ledger block, and the
//     save path stores the text as-is; inventing blocks here would change
//     what grading re-reads later.
//   • Task counts follow the ensembleTaskCount rule against the prompts' own
//     bands ("5 bis 7" / "ca. 5 bis 8"): the largest even count inside the
//     band — mastery 6 tasks by 3 authors, repeat 8 by 4, comprehension
//     8 by 4 (band 6–9). The option must
//     not bend the prompts' didactics, only staff them.
//
// Every failure returns null and the caller runs the one-shot call exactly
// as before — the same fall-through stance as the staged ensemble, with the
// same single exception: a user-requested stop is rethrown, never converted
// into a paid fallback.

export type SpecialQuizMode = "mastery" | "repeat" | "comprehension";

/** The prompts' own task bands, restated here the way QUIZ_LEVEL_SPECS
 *  restates the interval bands — pinned against the prompt text by tests. */
export const SPECIAL_TASK_BANDS: Record<SpecialQuizMode, readonly [number, number]> = {
  mastery: [5, 7],
  repeat: [5, 8],
  comprehension: [6, 9],
};

export function specialEnsembleTaskCount(mode: SpecialQuizMode): number {
  const [min, max] = SPECIAL_TASK_BANDS[mode];
  let n = Math.min(max, MAX_AUTHORS * TASKS_PER_AUTHOR);
  if (n % 2 === 1) n -= 1;
  if (n < min) n = min;
  return n;
}

export function specialEnsembleAuthorCount(mode: SpecialQuizMode): number {
  return Math.ceil(specialEnsembleTaskCount(mode) / TASKS_PER_AUTHOR);
}

/**
 * The architect's system instruction: the FULL formatted special prompt, then
 * a planning addendum. Unlike the staged architect (whose arithmetic lives in
 * QUIZ_LEVEL_SPECS), the special architect's constraints live in the base
 * prompt it just read — the addendum's job is only to rescope the output
 * from "write the quiz" to "write the plan", restate the fixed slot count,
 * and demand that the plan ITSELF proves the base rules: the mastery plan
 * must show its cold-recall anchors, the repeat plan its triage targets.
 */
export function buildSpecialArchitectPrompt(p: {
  mode: SpecialQuizMode;
  /** The special prompt, ALREADY formatted (SUBJECT/INTERVAL resolved). */
  base: string;
  language: string;
}): string {
  const en = p.language === "english";
  const n = specialEnsembleTaskCount(p.mode);
  const mastery = p.mode === "mastery";

  const duty = p.mode === "comprehension"
    ? (en
      ? `The plan IS the diagnosis: identify the 3–5 load-bearing pillars from blueprint and material and give EVERY pillar at least one slot (name the pillar in its Focus) — including pillars the student has mastered, or the percentage is worthless. Concepts with documented errors, misconceptions or REPEAT verdicts — read the assessment history AND the per-task results of the last assessment, weakest first — get dedicated attack slots whose Focus names the specific weakness and whose Avoid names the old wording it must not reuse. At least two slots demand application or transfer.`
      : `Der Plan IST die Diagnose: Identifiziere aus Blueprint und Material die 3–5 tragenden Säulen und gib JEDER Säule mindestens einen Slot (nenne die Säule im Fokus-Feld) — auch den Säulen, die der Student beherrscht, sonst ist die Prozentzahl wertlos. Konzepte mit dokumentierten Fehlern, Fehlkonzepten oder REPEAT-Entscheidungen — lies die Assessment-Historie UND die Aufgaben-Ergebnisse der letzten Bewertung, schwächste zuerst — bekommen eigene Angriffs-Slots, deren Fokus die konkrete Schwäche benennt und deren Vermeiden die alte Formulierung, die nicht wiederverwendet werden darf. Mindestens zwei Slots verlangen Anwendung oder Transfer.`)
    : mastery
    ? (en
      ? `Mark the 1–2 COLD-RECALL ANCHOR slots rule 2 above demands (Priority-A concepts, from memory, no strong cues) explicitly in their Focus field; plan the remaining slots as the synthesis/transfer arc rules 3–4 describe, including at least one slot that attacks a residual weakness from the grader output if it names any.`
      : `Markiere die 1–2 COLD-RECALL-ANKER-Slots, die Regel 2 oben verlangt (Priorität-A-Konzepte, rein aus dem Gedächtnis, ohne starke Hinweise), explizit in ihrem Fokus-Feld; plane die übrigen Slots als den Synthese-/Transfer-Bogen der Regeln 3–4, darunter mindestens einen Slot, der eine Restschwäche aus dem Grader-Output gezielt angreift, falls er welche nennt.`)
    : (en
      ? `The plan IS the triage: every slot's Focus must name the misconception or gap from the grader's error analysis it attacks (or the foundation it re-secures), and its Avoid field the old wording that must not resurface. A slot that attacks nothing from the analysis needs a reason in its Focus.`
      : `Der Plan IST die Triage: das Fokus-Feld jedes Slots muss das Fehlkonzept oder die Lücke aus der Fehleranalyse des Graders nennen, die er angreift (oder das Fundament, das er neu sichert), und sein Vermeiden-Feld die alte Formulierung, die nicht wieder auftauchen darf. Ein Slot, der nichts aus der Analyse angreift, braucht eine Begründung in seinem Fokus.`);

  const addendum = en
    ? `

TEAM MODE — YOUR ROLE: THE ARCHITECT (this overrides the OUTPUT above, nothing else):
You do NOT write the quiz. A team of authors writes it against YOUR plan; every rule above binds them through it. Plan EXACTLY ${n} tasks — the fixed team size inside the range the rules above allow. ${duty}

OUTPUT — exactly this structure, nothing before or after it:
===QUIZ_PLAN_START===
### Slot 1
- Blueprint-IDs: [the IDs this task tests]
- Operation: [cognitive operation]
- AQU: [1–4 — becomes the task's point value, per the points rule above]
- Form: [task form]
- Focus: [what exactly this task must accomplish]
- Avoid: [wordings/examples that must not appear]
[continue the pattern for all ${n} slots]
===QUIZ_PLAN_END===`
    : `

TEAM-MODUS — DEINE ROLLE: DER ARCHITEKT (dies überschreibt die AUSGABE oben, sonst nichts):
Du schreibst das Quiz NICHT. Ein Team von Autoren schreibt es nach DEINEM Plan; jede Regel oben bindet sie durch ihn. Plane EXAKT ${n} Aufgaben — die feste Teamgröße innerhalb der Spanne, die die Regeln oben erlauben. ${duty}

AUSGABE — exakt diese Struktur, nichts davor, nichts danach:
===QUIZ_PLAN_START===
### Slot 1
- Blueprint-IDs: [die IDs, die diese Aufgabe prüft]
- Operation: [kognitive Operation]
- AQU: [1–4 — wird die Punktzahl der Aufgabe, gemäß der Punktzahl-Regel oben]
- Form: [Aufgabenform]
- Fokus: [was genau diese Aufgabe leisten muss]
- Vermeiden: [Formulierungen/Beispiele, die nicht auftauchen dürfen]
[führe das Muster für alle ${n} Slots fort]
===QUIZ_PLAN_END===`;

  return p.base + addendum;
}

/** The per-mode target-length line, exactly as the base prompt's template
 *  spells it — the one piece of the output spec the authors must reproduce. */
const SPECIAL_TARGET_LENGTH: Record<SpecialQuizMode, { de: string; en: string }> = {
  comprehension: {
    de: "Zielumfang: [passend zur Punktzahl, z. B. ca. 3–5 Sätze bei Abruf, ca. 8–12 Sätze bei Anwendung/Synthese]",
    en: "Target length: [matched to the points, e.g. approx. 3–5 sentences for recall, approx. 8–12 sentences for application/synthesis]",
  },
  mastery: {
    de: "Zielumfang: [passend zur Punktzahl, z. B. ca. 3–5 Sätze bei Abruf, ca. 8–12 Sätze bei Synthese]",
    en: "Target length: [matched to the points, e.g. approx. 3–5 sentences for recall, approx. 8–12 sentences for synthesis]",
  },
  repeat: {
    de: "Zielumfang: ca. 4–6 Sätze oder strukturierte Stichpunkte.",
    en: "Target length: approx. 4–6 sentences or structured bullet points.",
  },
};

/**
 * One special author's system instruction: the FULL formatted special prompt,
 * then the team addendum — the same rescope the staged authors get, minus
 * the staged-only rules it must not claim to override (there is no ledger
 * block and no cognitive-mix table in these prompts).
 */
export function buildSpecialAuthorPrompt(p: {
  mode: SpecialQuizMode;
  base: string;
  language: string;
  author: AuthorAssignment;
  authorCount: number;
  plan: PlanSlot[];
  previousTasks: string;
  systemSuffix: string;
}): string {
  const en = p.language === "english";
  const taskWord = en ? "Task" : "Aufgabe";
  const mySlots = p.author.slots.map((s) => s.slot);
  const slotList = mySlots.map((n) => `${taskWord} ${n}`).join(en ? " and " : " und ");
  const target = en ? SPECIAL_TARGET_LENGTH[p.mode].en : SPECIAL_TARGET_LENGTH[p.mode].de;

  const addendum = en
    ? `

TEAM MODE — YOUR ROLE (this overrides the task count and the OUTPUT above, nothing else):
You are author ${p.author.author} of ${p.authorCount}. The quiz is being written by a team against an architect's plan; the task-count range above describes the WHOLE quiz, and the plan already satisfies it. Your contribution is EXACTLY ${p.author.slots.length} task(s): ${slotList}. Every other rule above — the ban on multiple choice, the triage/anchor duties, the no-repetition rule, the notation rules, deriving everything from the material — binds you unchanged, through your slots.

THE WHOLE PLAN (context — the arc your tasks sit in):
${renderPlanOverview(p.plan)}

YOUR SLOTS (write these, exactly as specified — the AQU value is the task's point value):
${p.author.slots.map((s) => renderSlot(s, en)).join("\n\n")}

TASKS ALREADY WRITTEN BY YOUR PREDECESSORS (verbatim; do NOT repeat their wordings, examples, vignettes or case setups, and do not write a task whose answer they already contain):
${p.previousTasks.trim() || "(none yet — you open the quiz)"}

WHAT THE TEAM BUYS: your entire effort lands on ${p.author.slots.length} task(s). Make each the best task of its kind in this quiz — precise stem, no giveaway phrasing, calibrated exactly to its slot. Depth inside the slot, not width beyond it.

OUTPUT — exactly this structure, nothing before or after it:
===TASKS_START===
${mySlots.map((n) => `${taskWord} ${n} — [points = the slot's AQU] points:\n[task text]\n\n${target}`).join("\n\n")}
===TASKS_END===`
    : `

TEAM-MODUS — DEINE ROLLE (dies überschreibt die Aufgabenanzahl und die AUSGABE oben, sonst nichts):
Du bist Autor ${p.author.author} von ${p.authorCount}. Das Quiz wird im Team nach dem Plan eines Architekten geschrieben; die Aufgaben-Spanne oben beschreibt das GESAMTE Quiz, und der Plan erfüllt sie bereits. Dein Beitrag sind EXAKT ${p.author.slots.length} Aufgabe(n): ${slotList}. Jede andere Regel oben — das Multiple-Choice-Verbot, die Triage-/Anker-Pflichten, das Wiederholungsverbot, die Notationsregeln, die strikte Ableitung aus dem Material — gilt für dich unverändert, durch deine Slots hindurch.

DER GESAMTE PLAN (Kontext — der Bogen, in dem deine Aufgaben stehen):
${renderPlanOverview(p.plan)}

DEINE SLOTS (schreibe diese, exakt wie spezifiziert — der AQU-Wert ist die Punktzahl der Aufgabe):
${p.author.slots.map((s) => renderSlot(s, en)).join("\n\n")}

BEREITS GESCHRIEBENE AUFGABEN DEINER VORGÄNGER (wörtlich; wiederhole ihre Formulierungen, Beispiele, Vignetten und Fallaufbauten NICHT, und stelle keine Aufgabe, deren Antwort in ihnen schon enthalten ist):
${p.previousTasks.trim() || "(noch keine — du eröffnest das Quiz)"}

WAS DAS TEAM BEDEUTET: dein gesamter Aufwand landet auf ${p.author.slots.length} Aufgabe(n). Mach jede zur besten Aufgabe ihrer Art in diesem Quiz — präziser Arbeitsauftrag, keine Formulierung, die die Antwort verrät, exakt kalibriert auf ihren Slot. Tiefe im Slot, nicht Breite darüber hinaus.

OUTPUT — exakt diese Struktur, nichts davor, nichts danach:
===TASKS_START===
${mySlots.map((n) => `${taskWord} ${n} — [Punktzahl = AQU des Slots] Punkte:\n[Aufgabentext]\n\n${target}`).join("\n\n")}
===TASKS_END===`;

  return p.base + addendum + p.systemSuffix;
}

/** The three shapes' quiz headers, exactly as the prompts' output templates
 *  spell them — assembly must be indistinguishable from a compliant one-shot
 *  reply. The NOTES line comes from SPECIAL_SHEET_NOTES, the prompts' own
 *  constant: it was copied here once and then drifted, keeping "Beantworte
 *  alle Fragen handschriftlich" / "Answer all questions by hand" long after
 *  the prompts had dropped it — under the grant that stale sentence reached
 *  the examiners and the tutor with the stored sheet. One constant now, so
 *  the two spellings cannot come apart again. */
const SPECIAL_SHEET: Record<SpecialQuizMode, {
  de: { header: (interval: string) => string; notes: string };
  en: { header: (interval: string) => string; notes: string };
}> = {
  mastery: {
    de: {
      header: (interval) => `QUIZ ${interval} — LANGZEIT-MASTERY: COLD RECALL, SYNTHESE & TRANSFER`,
      notes: SPECIAL_SHEET_NOTES.german.mastery,
    },
    en: {
      header: (interval) => `QUIZ ${interval} — LONG-TERM MASTERY: COLD RECALL, SYNTHESIS & TRANSFER`,
      notes: SPECIAL_SHEET_NOTES.english.mastery,
    },
  },
  comprehension: {
    de: {
      header: () => "VERSTÄNDNIS-CHECK — SÄULEN & SCHWACHSTELLEN",
      notes: SPECIAL_SHEET_NOTES.german.comprehension,
    },
    en: {
      header: () => "COMPREHENSION CHECK — PILLARS & WEAK SPOTS",
      notes: SPECIAL_SHEET_NOTES.english.comprehension,
    },
  },
  repeat: {
    de: {
      header: () => "QUIZ WIEDERHOLUNG — BACK TO BASICS",
      notes: SPECIAL_SHEET_NOTES.german.repeat,
    },
    en: {
      header: () => "QUIZ REPEAT — BACK TO BASICS",
      notes: SPECIAL_SHEET_NOTES.english.repeat,
    },
  },
};

/** Code-side assembly of the special sheet — header, notes, tasks in slot
 *  order, the ===STUDENT_QUIZ=== envelope, and nothing else. */
export function assembleSpecialQuiz(p: {
  mode: SpecialQuizMode;
  language: string;
  /** The resolved interval label ("Tag 180") — used by the mastery header. */
  intervalLabel: string;
  tasks: string[];
}): string {
  const en = p.language === "english";
  const sheet = en ? SPECIAL_SHEET[p.mode].en : SPECIAL_SHEET[p.mode].de;
  const notesWord = en ? "NOTES" : "HINWEISE";
  const tasksWord = en ? "TASKS" : "AUFGABEN";
  return [
    "===STUDENT_QUIZ_START===",
    sheet.header(p.intervalLabel),
    "",
    `${notesWord}:`,
    sheet.notes,
    "",
    `${tasksWord}:`,
    "",
    p.tasks.map((t) => t.trim()).join("\n\n"),
    "===STUDENT_QUIZ_END===",
  ].join("\n");
}

export interface SpecialEnsembleParams {
  mode: SpecialQuizMode;
  /** The special prompt, ALREADY formatted with its placeholders. */
  base: string;
  language: string;
  intervalLabel: string;
  /** The one-shot's user parts, passed to EVERY call unchanged. */
  parts: QuizPart[];
  systemSuffix: string;
  call: EnsembleCall;
  progress: (message: string) => void;
}

/**
 * Architect → authors → code assembly for the two special shapes. Same
 * fall-through contract as generateQuizEnsemble: null on ANY failure (the
 * caller runs the one-shot exactly as if the grant were off), and a
 * user-requested stop is rethrown, never converted into a fallback.
 */
export async function generateSpecialQuizEnsemble(p: SpecialEnsembleParams): Promise<string | null> {
  const en = p.language === "english";
  const n = specialEnsembleTaskCount(p.mode);
  try {
    p.progress(en ? "Quiz architect: planning the tasks…" : "Quiz-Architekt: plant die Aufgaben…");
    const planRaw = await p.call({
      systemInstruction: buildSpecialArchitectPrompt({ mode: p.mode, base: p.base, language: p.language }),
      parts: p.parts,
      stepLabel: en ? "Quiz Architect" : "Quiz-Architekt",
      modelKey: "next_quiz",
    });
    const plan = parseQuizPlan(planRaw, n);
    if (!plan) {
      console.warn(`[generators5:${p.mode}] architect plan unparseable — falling back to one-shot`);
      return null;
    }

    const assignments = assignSlots(plan);
    const written: string[] = [];
    for (const author of assignments) {
      p.progress(en
        ? `Quiz author ${author.author}/${assignments.length} is writing…`
        : `Quiz-Autor ${author.author}/${assignments.length} schreibt…`);
      const raw = await p.call({
        systemInstruction: buildSpecialAuthorPrompt({
          mode: p.mode, base: p.base, language: p.language,
          author, authorCount: assignments.length, plan,
          previousTasks: written.join("\n\n"), systemSuffix: p.systemSuffix,
        }),
        parts: p.parts,
        stepLabel: `${en ? "Quiz Author" : "Quiz-Autor"} ${author.author}/${assignments.length}`,
        modelKey: "next_quiz",
      });
      const tasks = parseAuthorTasks(raw, author.slots.map((s) => s.slot));
      if (!tasks) {
        console.warn(`[generators5:${p.mode}] author ${author.author} unparseable — falling back to one-shot`);
        return null;
      }
      written.push(...tasks);
    }

    return assembleSpecialQuiz({ mode: p.mode, language: p.language, intervalLabel: p.intervalLabel, tasks: written });
  } catch (err) {
    if (err instanceof PipelineCancelledError) throw err;
    console.warn(`[generators5:${p.mode}] ensemble failed — falling back to one-shot:`, err instanceof Error ? err.message : err);
    return null;
  }
}
