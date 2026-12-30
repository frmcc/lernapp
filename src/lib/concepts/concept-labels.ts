/**
 * The labels the Konzept-Lernen team engine's views share, German and English (book §6.3, §6.5,
 * §6.7, §6.8, Appendix A; D14, D50): item families and integration forms, depths and deep forms,
 * confidence levels, report reasons, what the day plan left out, lanes, build stages, tiers, memory
 * states, exam phases, exam formats, card KINDs with their facets and the graph's edges — plus the
 * lines composed from them (a module's name, the item header, a result's head, the result toast).
 * Hooks and components both read them here: a hook never takes data from a component (ST-folderdata).
 *
 * Pure and client-safe: type imports, plus the policy object the T3 label reads (`concept-policy.ts`, client-safe too).
 * Every map is a Record over its union, so a value added to the union fails the typecheck until it has both texts;
 * `label` reads an unknown key as itself.
 */
import type { CardKind, EdgeType, Tier } from "@/lib/concepts/concept-facts";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import type { Confidence, Depth, DepthForm, IntegrationForm, ItemFamily, ReportReason } from "@/lib/concepts/concept-item-contract";
import { openDepthShare, practiceShares, type ExamFormat, type ModuleProfile } from "@/lib/concepts/concept-profile";
import type { LectureBuildView, LectureDetailView, MemoryStateView } from "@/lib/concepts/library-views";
import type { AttemptView, DroppedWhat, ExamPhase, Lane, RundeItemView } from "@/lib/concepts/study-views";

/** One label in both UI languages. */
export interface LabelText { de: string; en: string }

/** The text of `key` in `map` in the UI language (`de` = language !== "english"); a key the map
 *  does not know (a value the server sends before this client knows it) reads as itself. */
export function label(map: Readonly<Record<string | number, LabelText>>, key: string | number, de: boolean): string {
  const t: LabelText | undefined = map[key];
  return t ? (de ? t.de : t.en) : String(key);
}

/** Header and result labels: the item families, the weekly integration forms and the relearn twin
 *  (`RundeItemView.labelKey` "relearn"). A deep item reads its form, else its depth, and an
 *  integration item its form (`familyLabelOf`); „Tiefenfrage“ and „Verbindungsfrage“ are their fallbacks. */
export const FAMILY_LABEL: Record<ItemFamily | IntegrationForm | "relearn", LabelText> = {
  reverse_cue: { de: "Kurzfrage", en: "Quick recall" },
  forward_cue: { de: "Kurzfrage", en: "Quick recall" },
  set_recall: { de: "Aufzählen", en: "List" },
  statement: { de: "Stimmt das?", en: "True or false?" },
  single_choice: { de: "Einfachwahl", en: "Single choice" },
  case_choice: { de: "Fall zum Ankreuzen", en: "Case to tick" },
  deep: { de: "Tiefenfrage", en: "Deep question" },
  chain: { de: "Studienkette", en: "Study chain" },
  procedure: { de: "Rechnen", en: "Calculate" },
  integration: { de: "Verbindungsfrage", en: "Connection question" },
  retry: { de: "Nachfassen", en: "Retry" },
  why_wrong: { de: "Nachfassen", en: "Retry" },
  duel: { de: "Theorienduell", en: "Theory duel" },
  methods_lens: { de: "Methodenblick", en: "Methods lens" },
  case: { de: "Fall über Module", en: "Cross-module case" },
  study_chain: { de: "Studienkette", en: "Study chain" },
  study_design: { de: "Studie planen", en: "Plan a study" },
  synthesis: { de: "Synthese", en: "Synthesis" },
  long_answer: { de: "Langantwort", en: "Long answer" },
  relearn: { de: "Wiederholung", en: "Relearn" },
};

/** The per-concept depth dial: Erklären → Abgrenzen → Fall → Transfer. */
export const DEPTH_LABEL: Record<Depth, LabelText> = {
  1: { de: "Erklären", en: "Explain" },
  2: { de: "Abgrenzen", en: "Contrast" },
  3: { de: "Fall", en: "Case" },
  4: { de: "Transfer", en: "Transfer" },
};

/** A deep item's form as its label names it, before its depth (VIS11-2: a twin's form follows its
 *  ladder question's operation, `concept-adopt.ts › twinFormOf`): the dial's four, „Kritik“, a worked
 *  contrast „Wiederholung“ (a relearn twin's form), a methods lens and a chain as their families are
 *  called. A form without a name of its own (null) reads its depth. */
export const FORM_LABEL: Record<DepthForm, LabelText | null> = {
  explain: DEPTH_LABEL[1],
  contrast: DEPTH_LABEL[2],
  vignette: DEPTH_LABEL[3],
  transfer: DEPTH_LABEL[4],
  critique: { de: "Kritik", en: "Critique" },
  worked_contrast: FAMILY_LABEL.relearn,
  methods_lens: FAMILY_LABEL.methods_lens,
  chain: FAMILY_LABEL.chain,
  own_example: null,
  operationalise: null,
  design_logic: null,
  interpret_finding: null,
};

/** The three levels in key order (1 · 2 · 3). */
export const CONFIDENCE_LABEL: Record<Confidence, LabelText> = {
  guess: { de: "geraten", en: "guessed" },
  unsure: { de: "unsicher", en: "unsure" },
  sure: { de: "sicher", en: "sure" },
};

/** „Frage melden“, in the order the report menu offers them (the items route's accepted reasons). */
export const REPORT_REASON_LABEL: Record<ReportReason, LabelText> = {
  leak: { de: "Die Antwort steht in der Frage", en: "The answer is in the question" },
  ambiguous: { de: "Zwei Antworten passen", en: "Two answers fit" },
  wrong_key: { de: "Lösung ist falsch", en: "The answer key is wrong" },
  not_in_lecture: { de: "Nicht Stoff der Vorlesung", en: "Not lecture material" },
  slide_differs: { de: "Folie sagt etwas anderes", en: "The slide says otherwise" },
  unclear: { de: "Unverständlich", en: "Unclear" },
  other: { de: "Etwas anderes", en: "Something else" },
};

/** What a filed report answers (the menu's line and the toast before an answer). `removed`: a ticked case (`case_choice`) —
 *  code retires it at once and nothing re-checks it (`concept-case-report.ts › reportItemOrTwin`), so it never says „wird geprüft“. */
export function reportThanks(de: boolean, removed: boolean): string {
  if (removed) return de ? "Danke — die Frage zählt nicht und kommt nicht wieder." : "Thanks — the question doesn't count and won't come back.";
  return de ? "Danke — die Frage zählt nicht und wird geprüft." : "Thanks — the question doesn't count and will be checked.";
}

/** „Heute nicht eingeplant“: „{module}: {count} {what} (≈ {min} Min)“. `sweeps` (recognition sweeps
 *  of sweep-only units in the run-up) is never worded as the T2 reviews. */
export const DROPPED_LABEL: Record<DroppedWhat, LabelText> = {
  reviews_t1: { de: "Wiederholungen (T1)", en: "reviews (T1)" },
  reviews_t2: { de: "Wiederholungen (T2)", en: "reviews (T2)" },
  intake: { de: "neue Fakten", en: "new facts" },
  deep_repeat: { de: "Tiefen-Wiederholungen", en: "deep repeats" },
  deep_start: { de: "Tiefe startet, sobald Platz ist", en: "Depth starts as soon as there is room" },
  integration: { de: "Verknüpfungsfragen", en: "connection items" },
  exam_window: { de: "Klausurauffrischungen ohne freien Tag", en: "exam refreshes without a free day" },
  no_item: { de: "Fragen werden noch geschrieben", en: "questions still being written" },
  sweeps: { de: "Klausur-Wiederholungen", en: "exam reviews" },
};
/** DROPPED_LABEL for a count of one („1 neuer Fakt“); `deep_start` is a sentence, not a noun. */
export const DROPPED_ONE_LABEL: Record<DroppedWhat, LabelText> = {
  reviews_t1: { de: "Wiederholung (T1)", en: "review (T1)" },
  reviews_t2: { de: "Wiederholung (T2)", en: "review (T2)" },
  intake: { de: "neuer Fakt", en: "new fact" },
  deep_repeat: { de: "Tiefen-Wiederholung", en: "deep repeat" },
  deep_start: DROPPED_LABEL.deep_start,
  integration: { de: "Verknüpfungsfrage", en: "connection item" },
  exam_window: { de: "Klausurauffrischung ohne freien Tag", en: "exam refresh without a free day" },
  no_item: { de: "Frage wird noch geschrieben", en: "question still being written" },
  sweeps: { de: "Klausur-Wiederholung", en: "exam review" },
};

/** The day's three minute lanes („Heute nach Modul“). */
export const LANE_LABEL: Record<Lane, LabelText> = {
  breadth: { de: "Fakten", en: "Facts" },
  depth: { de: "Tiefe", en: "Depth" },
  format: { de: "Klausur & Rechnen", en: "Exam & calculation" },
};

/** A lecture's six build stages (`LectureBuildView.stages`, the queue badge's dots, in order), worded
 *  as the run view's upload phases read, facts, check, quick, link, depth. */
export const STAGE_LABEL: Record<LectureBuildView["stages"][number]["key"], LabelText> = {
  read: { de: "Lesen", en: "Reading" },
  build: { de: "Karten & Fakten", en: "Cards & facts" },
  verify: { de: "Prüfen", en: "Checking" },
  quick: { de: "Erste Fragen", en: "First questions" },
  link: { de: "Verknüpfen", en: "Linking" },
  deep: { de: "Tiefenfragen", en: "Deep questions" },
};

/**
 * What a fact's tier means under the policy's T3 role (`concept-policy.ts › factRoleOf`; the chip's tip: „T1: Kern der
 * Vorlesung · T2: wichtig · T3: nur in der Bibliothek — wird nicht abgefragt“). [P16, the owner's question of 2026-10-14]
 * Under "library" a T3 fact is on its card and in the library and never asked; only under "sweep" do recognition sweeps
 * ask it before the exam.
 */
export function tierLabels(t3Role: ConceptPolicy["facts"]["t3Role"]): Record<Tier, LabelText> {
  return {
    T1: { de: "Kern der Vorlesung", en: "core of the lecture" },
    T2: { de: "wichtig", en: "important" },
    T3: t3Role === "library" ? { de: "nur in der Bibliothek — wird nicht abgefragt", en: "library only — never asked" } : { de: "nur vor der Klausur", en: "only before the exam" },
  };
}
/** The tiers' labels under `CONCEPT_POLICY.facts.t3Role`. */
export const TIER_LABEL: Record<Tier, LabelText> = tierLabels(CONCEPT_POLICY.facts.t3Role);

/** A memory unit's state (`MemoryStateView.state`): the library's memory dots (grey, amber, sage, clay,
 *  hollow) and the card's „Gedächtnis: {state}“. */
export const MEMORY_STATE_LABEL: Record<MemoryStateView["state"], LabelText> = {
  new: { de: "neu", en: "new" },
  learning: { de: "lernt", en: "learning" },
  secure: { de: "sitzt", en: "secure" },
  lapsed: { de: "zuletzt falsch", en: "missed last time" },
  dormant: { de: "ruht", en: "dormant" },
};

/** Where a module stands against its next exam (the exam strip's chips, the panel's timeline). */
export const EXAM_PHASE_LABEL: Record<ExamPhase, LabelText> = {
  term: { de: "Semester", en: "term" },
  runup: { de: "Klausurformat", en: "exam format" },
  window: { de: "Auffrischfenster", en: "refresh window" },
  freeze: { de: "keine neuen Tiefen", en: "no new depths" },
  eve: { de: "Tag vor der Klausur", en: "day before the exam" },
  examDay: { de: "Klausur", en: "exam" },
  dormant: { de: "ruht", en: "dormant" },
};

/**
 * The profile form's line under the format shares [owner, 2026-11-24]: what the mix does to his practice once confirmed —
 * how many of a produced fact's quick reviews he ticks in term and in the week before the exam (`concept-profile.ts ›
 * practiceShares`; a single choice never comes twice in a row, so a draw share p is p / (1 + p) of the reviews) and what
 * it leaves of a new upload's depth-4 slots (`› openDepthShare`). Null when it changes neither.
 */
export function practiceNote(formatMix: ModuleProfile["formatMix"], de: boolean, percent: (v: number) => string): string | null {
  const F = CONCEPT_POLICY.format, prof = { formatMix, confirmedAt: "confirmed" };
  const ticked = (cap: number, weight: number) => { const c = practiceShares(prof, { cap, weight }, F).closed; return (c / (1 + c)) * 100; };
  const term = ticked(F.termClosedMax, F.examShareTerm), exam = ticked(F.runupClosedMax, 1), open = openDepthShare(prof);
  const depth = open <= 0 ? (de ? "Neue Vorlesungen bekommen keine Transferfragen." : "New lectures get no transfer questions.")
    : open <= 0.5 ? (de ? "Neue Vorlesungen bekommen höchstens halb so viele Transferfragen." : "New lectures get at most half as many transfer questions.") : "";
  if (exam <= 0) return depth || null;
  const quick = de
    ? `So übst du damit: Von den Kurzfragen zu einem Fakt, den du schon einmal selbst beantwortet hast, kreuzt du im Semester etwa ${percent(term)} an, in der Woche vor der Klausur etwa ${percent(exam)} — nie zweimal hintereinander.`
    : `How you practise with it: of the quick items on a fact you have answered yourself once, you tick about ${percent(term)} in term and about ${percent(exam)} in the week before the exam — never twice in a row.`;
  return depth ? `${quick} ${depth}` : quick;
}

/** The nine exam formats in `concept-profile.ts › EXAM_FORMATS` order: the profile form's steppers
 *  („Aufgabenformat (Anteil an Punkten)“) and a mock result's lines per format. */
export const EXAM_FORMAT_LABEL: Record<ExamFormat, LabelText> = {
  sc: { de: "Einfachwahl (SC)", en: "Single choice" },
  mc: { de: "Mehrfachwahl (MC)", en: "Multiple choice" },
  kprim: { de: "Kprim", en: "Kprim" },
  statement: { de: "Richtig/Falsch-Aussagen", en: "True/false statements" },
  open_short: { de: "Kurze offene Fragen", en: "Short open questions" },
  case: { de: "Fallaufgaben", en: "Case questions" },
  open_long: { de: "Lange offene Fragen", en: "Long open questions" },
  calc: { de: "Rechnen", en: "Calculation" },
  output: { de: "Output lesen (SPSS)", en: "Reading output (SPSS)" },
};

/** A typed card's KIND chip. */
export const KIND_LABEL: Record<CardKind, LabelText> = {
  Study: { de: "Studie", en: "Study" },
  Theory: { de: "Theorie", en: "Theory" },
  Construct: { de: "Konstrukt", en: "Construct" },
  Method: { de: "Methode", en: "Method" },
  Procedure: { de: "Verfahren", en: "Procedure" },
  Clinical: { de: "Klinisches Bild", en: "Clinical picture" },
  Structure: { de: "Struktur", en: "Structure" },
  Definition: { de: "Definition", en: "Definition" },
};

/** Each KIND's facets in the typed card's render order: every key of `concept-facts.ts ›
 *  KIND_FACETS` (conceptui pins the coverage; an unknown facet reads as its key). */
export const FACET_LABEL: Record<CardKind, Readonly<Record<string, LabelText>>> = {
  Study: {
    authors: { de: "Autoren", en: "Authors" },
    question: { de: "Fragestellung", en: "Research question" },
    design: { de: "Design", en: "Design" },
    sample: { de: "Stichprobe", en: "Sample" },
    iv: { de: "UV (unabhängige Variable)", en: "IV (independent variable)" },
    dv: { de: "AV (abhängige Variable)", en: "DV (dependent variable)" },
    operationalisation: { de: "Operationalisierung", en: "Operationalisation" },
    procedure: { de: "Ablauf", en: "Procedure" },
    result: { de: "Ergebnis (Richtung)", en: "Result (direction)" },
    interpretation: { de: "Interpretation", en: "Interpretation" },
    critique: { de: "Kritik laut Vorlesung", en: "Critique per the lecture" },
    ethics: { de: "Ethik", en: "Ethics" },
  },
  Theory: {
    claim: { de: "Annahmen", en: "Assumptions" },
    explains: { de: "Erklärt", en: "Explains" },
    predictions: { de: "Vorhersagen", en: "Predictions" },
    rival: { de: "Rivale & wo sie sich unterscheiden", en: "Rival & where they differ" },
    evidence: { de: "Befunde dafür/dagegen", en: "Evidence for/against" },
    limits: { de: "Grenzen", en: "Limits" },
    classification: { de: "Einteilung", en: "Classification" },
  },
  Construct: {
    definition: { de: "Definition", en: "Definition" },
    measured_by: { de: "Wie gemessen", en: "How it is measured" },
    conditions: { de: "Bedingungen", en: "Conditions" },
    direction: { de: "Wirkrichtung", en: "Direction of effect" },
    shown_by: { de: "Gezeigt durch", en: "Shown by" },
    example: { de: "Beispiel", en: "Example" },
    non_example: { de: "Gegenbeispiel", en: "Non-example" },
    distinction: { de: "Abgrenzung", en: "Distinction" },
  },
  Method: {
    definition: { de: "Definition", en: "Definition" },
    purpose: { de: "Wofür", en: "Purpose" },
    logic: { de: "Logik", en: "Logic" },
    steps: { de: "Schritte", en: "Steps" },
    strengths: { de: "Stärken", en: "Strengths" },
    threats: { de: "Schwächen & typische Fehlschlüsse", en: "Weaknesses & typical fallacies" },
    example: { de: "Beispiel", en: "Example" },
    criteria: { de: "Kriterien", en: "Criteria" },
  },
  Procedure: {
    when: { de: "Wann einsetzen", en: "When to use" },
    assumptions: { de: "Voraussetzungen", en: "Assumptions" },
    steps: { de: "Schritte", en: "Steps" },
    formula: { de: "Formel", en: "Formula" },
    variant: { de: "Variante laut Vorlesung", en: "Variant per the lecture" },
    worked_example: { de: "Rechenbeispiel", en: "Worked example" },
    output: { de: "Output lesen", en: "Reading the output" },
    misreadings: { de: "Typische Fehldeutungen", en: "Typical misreadings" },
  },
  Clinical: {
    definition: { de: "Definition", en: "Definition" },
    criteria: { de: "Kriterien", en: "Criteria" },
    time_criterion: { de: "Zeitkriterium", en: "Time criterion" },
    differential: { de: "Differenzialdiagnosen", en: "Differential diagnoses" },
    course: { de: "Verlauf", en: "Course" },
    factors: { de: "Biopsychosoziale Faktoren", en: "Biopsychosocial factors" },
    epidemiology: { de: "Epidemiologie", en: "Epidemiology" },
    example: { de: "Beispiele", en: "Examples" },
  },
  Structure: {
    location: { de: "Lage", en: "Location" },
    function: { de: "Funktion", en: "Function" },
    properties: { de: "Eigenschaften", en: "Properties" },
    pathway: { de: "Bahn / Abfolge", en: "Pathway / sequence" },
    transmitter: { de: "Transmitter", en: "Transmitter" },
    lesion: { de: "Läsion / Ausfall", en: "Lesion / deficit" },
  },
  Definition: {
    definition: { de: "Definition", en: "Definition" },
    properties: { de: "Merkmale", en: "Features" },
    example: { de: "Beispiel", en: "Example" },
    distinction: { de: "Abgrenzung", en: "Distinction" },
  },
};

/** The steps of a lecture's line of argument (the lecture detail's „Überblick“, the Obsidian export's lecture note): an
 *  empirical lecture runs phenomenon → application, a non-empirical one question → conclusion. */
export const ARGUMENT_STEP_LABEL: Record<LectureDetailView["argument"][number]["step"], LabelText> = {
  phenomenon: { de: "Phänomen", en: "Phenomenon" },
  theory: { de: "Theorie", en: "Theory" },
  study: { de: "Studie", en: "Study" },
  method: { de: "Methode", en: "Method" },
  application: { de: "Anwendung", en: "Application" },
  question: { de: "Frage", en: "Question" },
  position: { de: "Position", en: "Position" },
  argument: { de: "Argument", en: "Argument" },
  objection: { de: "Einwand", en: "Objection" },
  conclusion: { de: "Schluss", en: "Conclusion" },
};

/** The module graph's edge groups and the card's partner rows. */
export const EDGE_LABEL: Record<EdgeType, LabelText> = {
  CONFUSED_WITH: { de: "Verwechslungsgefahr", en: "Easily confused with" },
  DEPENDS_ON: { de: "Baut auf", en: "Builds on" },
  SAME_AS: { de: "Dasselbe", en: "Same" },
  EXTENDS: { de: "Erweitert", en: "Extends" },
  RIVAL_OF: { de: "Rivalisierende Theorien", en: "Rival theories" },
  EVIDENCE_FOR: { de: "Belege dafür", en: "Evidence for" },
  EVIDENCE_AGAINST: { de: "Belege dagegen", en: "Evidence against" },
  EXPLAINS: { de: "Erklärt", en: "Explains" },
  USES_METHOD: { de: "Methodenblick", en: "Methods lens" },
};

/** The prefix of a module code `src/lib/concepts/concept-facts.ts › moduleCodeOf` derives from the
 *  subject's name („S:statistik-i“) when neither the name nor a profile gives one (D37): a key the
 *  views never show (VIS11-1). A copy for the client (that file is server code); conceptui pins the two equal. */
export const DERIVED_MODULE_PREFIX = "S:";

/** A module where a view names it by its code alone (the Runde's header, a result's head, a toast, a
 *  source line, „Im Bau“): the code he knows it by, else its name — a derived key never shows
 *  (VIS11-1); "" when neither is known. */
export function moduleTag(code: string, name?: string | null): string {
  const c = code.trim();
  return c && !c.startsWith(DERIVED_MODULE_PREFIX) ? c : (name ?? "").trim();
}

/** A module with its name (the day's Runden, „Heute nach Modul“): „M5 Statistik II“; the name alone
 *  where its code is derived (VIS11-1) or the name already starts with the code, the code alone
 *  without a name. */
export function moduleLabel(code: string, name?: string | null): string {
  const tag = moduleTag(code), n = (name ?? "").trim();
  if (!tag || !n || tag === n) return tag || n;
  const leads = n.slice(0, tag.length).toLowerCase() === tag.toLowerCase() && !/[\p{L}\p{N}]/u.test(n.charAt(tag.length));
  return leads ? n : `${tag} ${n}`;
}

/** What an item or a result is called: a relearn twin „Wiederholung“; a deep item by its form where
 *  the form has a name (`FORM_LABEL`, VIS11-2), else by its depth (Erklären · Abgrenzen · Fall ·
 *  Transfer), without either „Tiefenfrage“; an integration item by its form, without one
 *  „Verbindungsfrage“; everything else by its family. */
export function familyLabelOf(x: { family: ItemFamily; integrationForm?: IntegrationForm | null; labelKey?: string | null; depth?: Depth | null; depthForm?: DepthForm | null }, de: boolean): string {
  if (x.labelKey === "relearn") return label(FAMILY_LABEL, "relearn", de);
  if (x.family === "deep") {
    // a form this client does not know reads its depth
    const form = x.depthForm ? FORM_LABEL[x.depthForm] ?? null : null;
    if (form) return de ? form.de : form.en;
    if (x.depth) return label(DEPTH_LABEL, x.depth, de);
  }
  if (x.family === "integration" && x.integrationForm) return label(FAMILY_LABEL, x.integrationForm, de);
  return label(FAMILY_LABEL, x.family, de);
}

/** The deep card's label: the name the code-decided header allows (the concept's, K-U7; a twin's
 *  ladder title, VIS11-3), else the family label (`headerConcept` is null wherever a name would leak). */
export function itemHeaderLabel(item: Pick<RundeItemView, "family" | "integrationForm" | "labelKey" | "depth" | "depthForm" | "headerConcept">, de: boolean): string {
  return item.headerConcept ?? familyLabelOf(item, de);
}

/** A result's head „{module} · {family}“ (the day's „Neue Ergebnisse“, the toast, the desk's live
 *  line): the module as `moduleTag` names it, the family as `familyLabelOf` reads the answer's label
 *  (its depth and form); a part nobody knows is left out. */
export function resultHeadOf(l: AttemptView["label"], de: boolean): string {
  return [moduleTag(l.moduleCode, l.moduleName), familyLabelOf(l, de)].filter(Boolean).join(" · ");
}

/** An answer's verdict in a word and its tone (D6, [owner, 2026-10-23]): „Richtig“, „Teilweise richtig“ (a
 *  quick answer), „Nicht ganz“ — the result's headline, the summary's micro rows, the rail, the day's results,
 *  the toast, the live line and an appeal's ruling say this, never a percentage or what was missing; a pro grade
 *  its second grading disputes counts for nothing: „Zählt nicht“, never the verdict it lost; null while it has
 *  none (pending, ungraded, sealed, voided, a quick „Weiß ich nicht“). */
export function verdictWordOf(a: Pick<AttemptView, "state" | "countsAs" | "verdict" | "deep">, de: boolean): { text: string; tone: "pass" | "mid" | "fail" } | null {
  const word = (tone: "pass" | "mid" | "fail") => ({
    tone, text: tone === "pass" ? (de ? "Richtig" : "Correct") : tone === "mid" ? (de ? "Teilweise richtig" : "Partly correct") : (de ? "Nicht ganz" : "Not quite"),
  });
  if (a.deep?.audit === "disputed") return { tone: "mid", text: de ? "Zählt nicht" : "Doesn't count" };
  if (a.deep) return word(a.deep.verdict === "pass" ? "pass" : "fail");
  if (a.state !== "graded" || a.verdict?.result === "dont_know") return null;
  if (a.verdict) return word(a.verdict.result === "correct" ? "pass" : a.verdict.result === "partial" ? "mid" : "fail");
  return word(a.countsAs === "correct" || a.countsAs === "weak" ? "pass" : "fail");
}

/** The toast when a grade lands off the dashboard: „Ergebnis da: {module} · {family} — {verdict word}“
 *  (`verdictWordOf`; without one the part after „ — “ is left out). */
export function resultToastText(a: Pick<AttemptView, "label" | "state" | "countsAs" | "verdict" | "deep">, de: boolean): string {
  const word = verdictWordOf(a, de);
  return `${de ? "Ergebnis da" : "Result ready"}: ${resultHeadOf(a.label, de)}${word ? ` — ${word.text}` : ""}`;
}
