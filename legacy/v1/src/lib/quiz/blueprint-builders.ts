/**
 * Ensemble blueprint generation — FIVE builders write the blueprint's ten
 * sections in sequence, each seeing verbatim what is already built, plus a
 * sixth single-purpose ID-LINKER call between the inventory and the
 * synthesis. Admin grant `blueprint4` (default OFF, /admin, no user-facing
 * half; the name predates the team's growth), same shape as `ledgerStep` /
 * `coExaminers5` / `generators5`.
 *
 * WHY THE BLUEPRINT, OF ALL STEPS. The one-shot blueprint is the single
 * largest output this app asks one call to produce: ten mandated sections,
 * 45k characters measured in production, written against one output budget.
 * The sections are not equals — §3 (the concept inventory) is the load-bearing
 * one every quiz agent keys on, while §7–10 are a SYNTHESIS of everything
 * above them — and in a one-shot the model must ration depth across all ten
 * at once. One builder per layer gives each a full output budget, and the
 * synthesis layer gets its inputs as finished text instead of as intentions.
 *
 * THE LESSONS OF generators5 APPLY UNCHANGED (see its header for the history
 * of the deleted 2026-07-31 ensemble):
 *
 *   1. COMPOSITION HAS ONE OWNER — here it is the PROMPT itself. Unlike a
 *      quiz, the blueprint's global structure is not a budget a model must
 *      balance; it is a fixed ten-section skeleton with per-section scope
 *      rules ("6–15 Lernziele", "12–30 Konzepte"). Those rules are already
 *      local, so no architect call is needed: the document's architecture is
 *      the constant, and each builder owns whole sections of it.
 *   2. BUILDERS ARE SEQUENTIAL AND SEE THEIR PREDECESSORS. §2 names concepts
 *      §3 must inventory; §6's confusions point at CON-IDs; §7–10 may only
 *      reference IDs that exist. Cross-references survive exactly because
 *      each builder reads the finished earlier sections verbatim.
 *   3. EVERY BUILDER CARRIES THE FULL ORIGINAL PROMPT. The blueprint prompt's
 *      craft — the no-invention wall, the uncertainty marking, the ID scheme,
 *      the per-section formats — binds every builder verbatim; a team
 *      addendum only rescopes WHICH sections are this builder's to write.
 *   4. ASSEMBLY IS CODE, NOT A MODEL. The parts are concatenated in section
 *      order inside the same ===KERNTHEMA===/===BLUEPRINT=== envelope the
 *      one-shot emits, so `runQuizGeneration`'s KERNTHEMA extraction and every
 *      downstream consumer of the stored blueprint see the shape they have
 *      always seen.
 *   5. EVERY FAILURE FALLS BACK TO THE ONE-SHOT PATH. A missing heading, an
 *      empty part, a failed call — the caller (quiz-generator.ts) runs the
 *      single blueprint call exactly as if the grant were off. The option can
 *      disappoint, never break.
 *
 * COST, stated plainly: six calls instead of one — five builders EACH
 * carrying the source material (unlike the tutor/podcast steps, every layer
 * of the blueprint is an extraction from the material — §7–10 also judge
 * exam-typicality against it) plus the text-only linker. On the subscription
 * provider agy sessions are gated per login (withAgySessionGate, one at a time by
 * default); the calls are sequential here anyway, so they run strictly one after another.
 *
 * SECTIONS (grep "^// §"):
 *   §1 The shape of a build · §2 The builder prompt · §3 Parsing · §4 Assembly, code not a model
 *   §5 The explainer preview · §6 The ID linker · §7 The run
 */
import { quizPromptsFor } from "@/lib/prompts/quiz-prompts";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";

// §1 The shape of a build

/** One builder's slice of the blueprint: whole numbered sections, contiguous,
 *  covering 1–10 exactly once across the stages. */
export interface BlueprintStage {
  /** 1-based position in the build order. */
  index: number;
  /** The `# N.` top-level sections this builder writes. */
  sections: number[];
  title: { de: string; en: string };
}

/** The cut follows the document's own dependency order: frame → inventory →
 *  knowledge stock → synthesis over what now exists.
 *
 *  Nearly one ID family per builder — with ONE deliberate pairing. §6 (MIS)
 *  owns a builder: the misconception bank feeds every later discrimination
 *  task, and deriving confusions is legitimately GENERATIVE work on every
 *  lecture. §5 (STUD) deliberately does NOT: many lectures name few or no
 *  formal studies, and a specialist whose entire mandate is "write the
 *  studies section" — under a team addendum that tells every builder to fill
 *  its budget with substance — faces real pressure to pad passing mentions
 *  into STUD entries or invent rather than write the honest one-liner the
 *  prompt provides for that case. Padded pseudo-studies would seed two
 *  months of quizzes. Paired with §4, the builder has legitimate work and
 *  §5 may honestly stay thin. */
export const BLUEPRINT_STAGES: BlueprintStage[] = [
  { index: 1, sections: [1, 2], title: { de: "Metadaten + Lernziele", en: "Metadata + learning objectives" } },
  { index: 2, sections: [3], title: { de: "Konzeptinventar", en: "Concept inventory" } },
  { index: 3, sections: [4, 5], title: { de: "Modelle & Studien", en: "Models & studies" } },
  { index: 4, sections: [6], title: { de: "Missverständnisse", en: "Misconceptions" } },
  { index: 5, sections: [7, 8, 9, 10], title: { de: "Landkarte, SRS-Plan, Ledger, Regeln", en: "Exam map, SRS plan, ledger, rules" } },
];

/** Section names as the prompt's skeleton spells them — used only to NAME a
 *  builder's scope in its addendum; the formats themselves stay where they
 *  are, in the original prompt every builder carries. */
const SECTION_NAMES: Record<number, { de: string; en: string }> = {
  1: { de: "Metadaten", en: "Metadata" },
  2: { de: "Zentrale Lernziele", en: "Central learning objectives" },
  3: { de: "Konzeptinventar", en: "Concept inventory" },
  4: { de: "Theorien, Modelle und Mechanismen", en: "Theories, models, and mechanisms" },
  5: { de: "Studien, Experimente und Befunde", en: "Studies, experiments, and findings" },
  6: { de: "Typische Missverständnisse und Verwechslungsgefahren", en: "Typical misconceptions and confusion risks" },
  7: { de: "Priorisierte Prüfungslandkarte", en: "Prioritized exam map" },
  8: { de: "Spiralförmiger SRS-Plan über 5 Intervalle", en: "Spiral SRS plan across 5 intervals" },
  9: { de: "Initiales Coverage Ledger", en: "Initial coverage ledger" },
  10: { de: "Regeln für die Quiz-Agenten", en: "Rules for the quiz agents" },
};

const PART_MARKERS = ["===BLUEPRINT_PART_START===", "===BLUEPRINT_PART_END==="] as const;

// §2 The builder prompt

const sectionList = (stage: BlueprintStage, en: boolean): string =>
  stage.sections.map((n) => `# ${n}. ${en ? SECTION_NAMES[n].en : SECTION_NAMES[n].de}`).join("\n");

/**
 * One builder's system instruction: the FULL blueprint prompt VERBATIM, then
 * the team addendum. The addendum's one delicate job is rescoping the output
 * structure: the base prompt demands all ten sections in one reply, and a
 * builder that took it literally would write the whole document. The rescope
 * names exactly what it overrides (which sections to emit, the output
 * envelope) and states that every content rule still binds.
 */
export function buildBlueprintBuilderPrompt(p: {
  language: string;
  stage: BlueprintStage;
  stageCount: number;
  /** The finished parts of all earlier builders, in section order, verbatim. */
  previousParts: string[];
  /** STUDENT_CONTEXT + language instruction — appended after the addendum so
   *  the whole composition mirrors the one-shot's `blueprint + STUDENT_CONTEXT
   *  + languageInstruction`. */
  systemSuffix: string;
}): string {
  const en = p.language === "english";
  const base = quizPromptsFor(p.language).blueprint;
  const s = p.stage;
  const first = s.index === 1;
  const last = s.sections.includes(10);
  const prior = p.previousParts.join("\n\n").trim();

  const addendum = en
    ? `

TEAM MODE — YOUR ROLE (this overrides the output structure above, nothing else):
You are blueprint builder ${s.index} of ${p.stageCount}. The blueprint is being written by a team, in section order; the structure above describes the FINAL document, and the other builders write the other sections. Your output is EXACTLY these section(s), in the formats specified above:
${sectionList(s, true)}
Every content rule above binds you unchanged: only the provided material, no inventions, mark the uncertain as "uncertain", stable IDs, exam relevance before marginal detail. The scope guidelines above (6–15 learning objectives, 12–30 concepts, …) are per section, so the ones for YOUR sections apply to you literally.${first ? `

You also write the ===KERNTHEMA_START=== block, exactly as specified above, BEFORE your sections — you are the first builder, so the core topic is yours to name. In section 2, the CON-/MOD-/STUD-IDs do not exist yet (later builders create them): under "Associated concepts/models/studies", name them descriptively by their subject terms instead.` : `

SECTIONS ALREADY BUILT BY YOUR PREDECESSORS (verbatim — these are FINAL):
${prior || "(none)"}

Do not rewrite, renumber or repeat any of it. When your sections refer to an entry above, use EXACTLY the ID it already carries (LZ-001, CON-004, …); never invent an ID for something that exists and never re-open their numbering. Your sections only ADD.`}${last ? `

Your sections are the SYNTHESIS layer: the priority lists, the interval plan, the initial ledger and the agent rules may only reference IDs that exist in the sections above — every ID you name must be findable there. If something important lacks an entry, it is not yours to create; plan with what exists. And RANK, do not enumerate: the cap above — Priority A holds at most 8–12 truly exam-critical entries — applies to the FINISHED document you now see, however rich it is. Count aliases of one unit (its LZ, CON, MOD, MIS forms) as ONE of those entries, and let everything else be B or C; a map where half the lecture is Priority A prioritizes nothing.` : ""}

WHAT THE TEAM BUYS: your entire output budget lands on your section(s) — the one-shot had to ration ten sections against one reply. Use the room for substance inside the scope guidelines: complete formats, precise wording, no filler.

OUTPUT — exactly this structure, nothing before or after it:${first ? `
===KERNTHEMA_START===
[the core topic, as specified above]
===KERNTHEMA_END===
` : ""}
${PART_MARKERS[0]}
[your section(s), exactly in the formats mandated above]
${PART_MARKERS[1]}`
    : `

TEAM-MODUS — DEINE ROLLE (dies überschreibt die Output-Struktur oben, sonst nichts):
Du bist Blueprint-Autor ${s.index} von ${p.stageCount}. Der Blueprint wird im Team geschrieben, in Abschnittsreihenfolge; die Struktur oben beschreibt das FERTIGE Dokument, die übrigen Abschnitte schreiben die anderen Autoren. Dein Output sind EXAKT diese Abschnitte, in den oben festgelegten Formaten:
${sectionList(s, false)}
Jede inhaltliche Regel oben gilt für dich unverändert: nur das bereitgestellte Material, keine Erfindungen, Unsicheres als „unsicher" markieren, stabile IDs, Prüfungsrelevanz vor Randdetails. Die Umfangsregeln oben (6–15 Lernziele, 12–30 Konzepte, …) sind je Abschnitt formuliert — die für DEINE Abschnitte gelten wörtlich für dich.${first ? `

Du schreibst außerdem den ===KERNTHEMA_START===-Block, exakt wie oben beschrieben, VOR deinen Abschnitten — du bist der erste Autor, das Kernthema zu benennen ist deine Aufgabe. In Abschnitt 2 existieren die CON-/MOD-/STUD-IDs noch nicht (spätere Autoren vergeben sie): benenne unter „Zugehörige Konzepte/Modelle/Studien" die Einträge stattdessen beschreibend mit ihren Fachbegriffen.` : `

BEREITS GEBAUTE ABSCHNITTE DEINER VORGÄNGER (wörtlich — sie sind ENDGÜLTIG):
${prior || "(keine)"}

Schreibe nichts davon um, nummeriere nichts um, wiederhole nichts. Wo deine Abschnitte auf einen Eintrag oben verweisen, verwende EXAKT dessen bestehende ID (LZ-001, CON-004, …); erfinde nie eine ID für etwas, das existiert, und eröffne deren Nummerierung nicht neu. Deine Abschnitte fügen ausschließlich HINZU.`}${last ? `

Deine Abschnitte sind die SYNTHESE-Ebene: Prioritätslisten, Intervallplan, initiales Ledger und Agenten-Regeln dürfen nur IDs referenzieren, die in den Abschnitten oben existieren — jede ID, die du nennst, muss dort auffindbar sein. Fehlt zu etwas Wichtigem ein Eintrag, legst du keinen an; plane mit dem, was existiert. Und: PRIORISIERE, statt aufzuzählen — die Obergrenze oben (Priorität A: höchstens 8–12 wirklich prüfungsentscheidende Einträge) gilt für das FERTIGE Dokument, das du jetzt siehst, so reichhaltig es ist. Zähle Aliasse derselben Einheit (ihre LZ-, CON-, MOD-, MIS-Form) als EINEN dieser Einträge und stufe alles andere als B oder C ein; eine Landkarte, in der die halbe Vorlesung Priorität A ist, priorisiert nichts.` : ""}

WAS DAS TEAM BEDEUTET: dein gesamtes Output-Budget landet auf deinen Abschnitten — der Ein-Schritt-Weg musste zehn Abschnitte gegen eine Antwort rationieren. Nutze den Raum für Substanz innerhalb der Umfangsregeln: vollständige Formate, präzise Formulierungen, kein Füllmaterial.

OUTPUT — exakt diese Struktur, nichts davor, nichts danach:${first ? `
===KERNTHEMA_START===
[nur das Kernthema, wie oben beschrieben]
===KERNTHEMA_END===
` : ""}
${PART_MARKERS[0]}
[deine Abschnitte, exakt in den oben vorgegebenen Formaten]
${PART_MARKERS[1]}`;

  return base + addendum + p.systemSuffix;
}

// §3 Parsing

/** A `# N.` top-level heading, tolerant of #-depth and bold decoration the
 *  way this app's other parsers are. Anchored to line starts. */
const headingRe = (n: number) => new RegExp(`^\\s*#{1,3}\\s*\\**\\s*${n}\\s*[.:]`, "im");

/** One word per section that survives any reasonable heading phrasing, both
 *  languages — used ONLY by the foreign-section trim below. A real echo or
 *  overreach reproduces the skeleton's heading text ("# 4. Theorien, Modelle
 *  und Mechanismen"), so its line carries the name; a numbered SUB-heading a
 *  builder writes inside its own content (most plausibly quoting the
 *  lecture's own internal numbering — "### 2. Spannweite und IQR") does not.
 *  Requiring the name is what keeps the trim from truncating legitimate
 *  content at such a line: without it, everything after would be dropped
 *  SILENTLY whenever the required headings happen to sit before the cut —
 *  a wrong blueprint that looks like a right one. */
const SECTION_SIGNATURE: Record<number, RegExp> = {
  1: /Metadaten|Metadata/i,
  2: /Lernziele|learning objectives/i,
  3: /Konzeptinventar|Concept inventory/i,
  4: /Theorien|Theories/i,
  5: /Studien|Studies/i,
  6: /Missverständnisse|misconception/i,
  7: /Prüfungslandkarte|exam map/i,
  8: /SRS/i,
  9: /Ledger/i,
  10: /Regeln|Rules/i,
};

/**
 * One builder's part, verbatim. The fenced block is the contract; without it
 * the whole reply is considered (minus any KERNTHEMA block), because a part
 * that clearly wrote its sections but forgot the fence is worth keeping —
 * the same salvage stance as co-examiners. Then three checks, each of which
 * fails to null (→ the caller falls back to one-shot):
 *   • every owned section heading present,
 *   • the text starts at the FIRST owned heading (echoed predecessor
 *     sections are cut away, like generators5 cuts echoed tasks),
 *   • nothing from a FOREIGN section survives — an overreach into a later
 *     builder's sections or a recap of a predecessor's is cut at that
 *     section's heading. The cut requires number AND name (see
 *     SECTION_SIGNATURE) so it can never fire on a numbered sub-heading
 *     inside legitimate content.
 * Stage 1 must additionally yield a non-empty KERNTHEMA — it becomes the
 * module's derived topic, so a build without one is not usable.
 */
export function parseBuilderPart(raw: string, stage: BlueprintStage): { part: string; kernthema: string | null } | null {
  const text = raw || "";
  const kernthema =
    /={3,}\s*KERNTHEMA_START\s*={3,}([\s\S]*?)={3,}\s*KERNTHEMA_END\s*={3,}/i.exec(text)?.[1]
      ?.split("\n").map((l) => l.trim()).filter(Boolean)[0] ?? null;
  if (stage.index === 1 && !kernthema) return null;

  // ALL fenced blocks, joined — a builder with several sections has been
  // known to wrap each in its own fence, and taking only the first would
  // fail a perfectly complete reply to the one-shot fallback.
  let part: string | undefined = [...text.matchAll(/={3,}\s*BLUEPRINT_PART_START\s*={3,}([\s\S]*?)={3,}\s*BLUEPRINT_PART_END\s*={3,}/gi)]
    .map((m) => m[1].trim()).filter(Boolean).join("\n\n") || undefined;
  if (!part) {
    part = text
      .replace(/={3,}\s*KERNTHEMA_START\s*={3,}[\s\S]*?={3,}\s*KERNTHEMA_END\s*={3,}/gi, "")
      .replace(/={3,}\s*BLUEPRINT(?:_PART)?_(?:START|END)\s*={3,}/gi, "");
  }
  // Envelope markers inside a fenced part are stray echoes either way — and
  // so is a KERNTHEMA block: a later builder that followed the base prompt's
  // "begin with ===KERNTHEMA_START===" INSIDE its fence would otherwise push
  // a SECOND KERNTHEMA block into the assembled body, which the caller's
  // un-/g'd `.replace()` would not strip (it removes only the first).
  part = part
    .replace(/={3,}\s*KERNTHEMA_START\s*={3,}[\s\S]*?={3,}\s*KERNTHEMA_END\s*={3,}/gi, "")
    .replace(/={3,}\s*BLUEPRINT_(?:START|END)\s*={3,}/gi, "")
    .trim();

  // Slice to exactly the owned range: from the first owned heading …
  const firstOwn = headingRe(stage.sections[0]).exec(part);
  if (!firstOwn || firstOwn.index === undefined) return null;
  part = part.slice(firstOwn.index);
  // … to the first FOREIGN SECTION heading, wherever it appears. That covers
  // both directions of scope creep with one rule: an eager builder continuing
  // into the NEXT builder's sections, and one recapping a PREDECESSOR's
  // section after its own content — either would duplicate a section in the
  // assembled document.
  //
  // ASYMMETRIC STRICTNESS, on purpose. Accepting an OWN section (below) needs
  // only the number — a paraphrased heading is still that section. CUTTING at
  // a foreign one additionally requires that section's NAME on the line
  // (SECTION_SIGNATURE): a cut is destructive, so it must only fire on what
  // is demonstrably a section heading, never on a numbered sub-heading inside
  // legitimate content. A nameless foreign echo therefore survives as
  // duplication — visible pollution, chosen over silent loss.
  const own = new Set(stage.sections);
  const anyHeading = /^\s*#{1,3}\s*\**\s*(10|[1-9])\s*[.:][^\n]*/gim;
  for (const m of part.matchAll(anyHeading)) {
    if (!own.has(Number(m[1])) && m.index !== undefined && SECTION_SIGNATURE[Number(m[1])].test(m[0])) {
      part = part.slice(0, m.index);
      break;
    }
  }
  part = part.trim();

  for (const n of stage.sections) {
    if (!headingRe(n).test(part)) return null;
  }
  return { part, kernthema };
}

// §4 Assembly, code not a model

/**
 * The assembled document, in the EXACT envelope the one-shot emits — the
 * caller's KERNTHEMA extraction and strip (quiz-generator.ts) must not be
 * able to tell the difference.
 */
export function assembleBlueprint(p: { kernthema: string; parts: string[] }): string {
  return `===KERNTHEMA_START===\n${p.kernthema}\n===KERNTHEMA_END===\n\n===BLUEPRINT_START===\n\n${p.parts
    .map((s) => s.trim())
    .filter(Boolean)
    .join("\n\n")}\n\n===BLUEPRINT_END===`;
}

// §5 The explainer preview

/**
 * The builder addendum with placeholders, for the Settings pipeline explainer
 * — same stance as generators5's preview: show the addendum exactly as
 * composed, with brackets where the per-run material goes, and WITHOUT the
 * blueprint prompt it is appended to (that text has its own entry already).
 * Builder 2 is shown: it carries the predecessor block, the most informative
 * of the five shapes.
 */
export function buildBuilderAddendumPreview(language: string): string {
  const en = language === "english";
  const stage = BLUEPRINT_STAGES[1];
  const full = buildBlueprintBuilderPrompt({
    language,
    stage,
    stageCount: BLUEPRINT_STAGES.length,
    previousParts: [en ? "[the sections built so far, verbatim]" : "[die bisher gebauten Abschnitte, wörtlich]"],
    systemSuffix: "",
  });
  const base = quizPromptsFor(language).blueprint;
  const header = en
    ? `[Appended to the blueprint prompt (see its own entry) for each of the ${BLUEPRINT_STAGES.length} builders — shown here for builder 2:]\n`
    : `[Wird für jeden der ${BLUEPRINT_STAGES.length} Autoren an den Blueprint-Prompt angehängt (siehe dessen eigenen Eintrag) — hier für Autor 2:]\n`;
  return header + full.slice(base.length).trimStart();
}

// §6 The ID linker
//
// Builder 1 writes §2 before any CON-/MOD-/STUD-/MIS-ID exists, so its
// "Zugehörige Konzepte" lines name concepts descriptively — the one honest
// asymmetry against a one-shot blueprint, whose LZs carry real IDs. The
// linker is a SIXTH, single-purpose call that closes it: it runs after
// builder 4 (§6 — every CON-/MOD-/STUD-/MIS-ID now exists) and BEFORE
// builder 5 (the §7–10 synthesis), so the synthesis layer already reads a
// fully linked §2. tests/test-blueprint4.ts pins that order.
//
// A dedicated module rather than a duty bolted onto builder 5, on purpose:
// the synthesis builder already carries the largest brief of the team (and
// got the Priority-A cap reminder precisely because rich context tempts
// scope inflation) — a mechanical rewrite is a different job for a different
// specialist, the same reasoning that gives the coverage ledger its own
// step.
//
// AN ENHANCEMENT, NEVER A GATE. linkObjectiveIds validates the rewrite —
// same LZ headings in the same order, no invented IDs, no marker junk, no
// gutted or bloated text — and on ANY doubt the ORIGINAL §2 stands. A name
// is honest; a wrong ID is a lie that looks like a link. The build cannot
// fail, and cannot get worse, through this step; only a user stop passes
// through (the call seam's checker throws before the call is made).

/** The ID roster the linker maps against: every §3–6 entry heading, as
 *  "CON-001: Morality" lines. Built from the finished parts by code. */
export function buildIdRoster(parts: string[]): string {
  const lines: string[] = [];
  for (const part of parts) {
    for (const m of part.matchAll(/^#{2,4}\s*((?:CON|MOD|STUD|MIS)-\d{3})\s*:\s*([^\n]*)/gim)) {
      lines.push(`${m[1].toUpperCase()}: ${m[2].trim()}`);
    }
  }
  return lines.join("\n");
}

/** The linker's system instruction — a MAPPING task, deliberately not a
 *  rewrite. "Return §2 changed only in these lines" is a precision rewrite,
 *  and precision rewrites are where mid-tier executors drift: they
 *  paraphrase while looking compliant. So the model never touches §2 at
 *  all: it answers the multiple-choice question "which roster ID is this
 *  name?", one line per name, and CODE performs the substitution — the
 *  section stays byte-identical by construction, and one bad mapping is
 *  skipped without costing the good ones. */
export function buildLinkerPrompt(language: string): string {
  const en = language === "english";
  return en
    ? `You are the ID LINKER of a blueprint-writing team. Section 2 (central learning objectives) was written BEFORE the concept inventory existed, so its "Associated concepts/models/studies" lines name concepts descriptively. Every ID now exists, and you are given the full roster.

YOUR ONLY TASK: for each concept NAME that appears in section 2's "Associated concepts/models/studies" lines, find the roster entry it refers to, and output ONE mapping line per name:

Name -> ID

RULES:
- Map ONLY names from those association lines, and ONLY to IDs from the roster. NEVER invent an ID.
- If no roster entry clearly matches a name, simply OMIT that name — no guessing, no closest-fit.
- Copy each name EXACTLY as it is written in section 2 (the substitution is mechanical).
- One mapping per line, nothing else on the line.

OUTPUT — exactly this structure, nothing before or after it:
===ID_MAP_START===
[one "Name -> ID" line per matched name]
===ID_MAP_END===`
    : `Du bist der ID-LINKER eines Blueprint-Teams. Abschnitt 2 (zentrale Lernziele) wurde geschrieben, BEVOR das Konzeptinventar existierte — seine Zeilen „Zugehörige Konzepte/Modelle/Studien" nennen Konzepte deshalb beschreibend. Inzwischen existiert jede ID, und du bekommst die vollständige Liste.

DEINE EINZIGE AUFGABE: Finde für jeden Konzept-NAMEN aus den „Zugehörige Konzepte/Modelle/Studien"-Zeilen von Abschnitt 2 den Listeneintrag, den er meint, und gib pro Name EINE Zuordnungszeile aus:

Name -> ID

REGELN:
- Ordne NUR Namen aus diesen Zeilen zu, und NUR IDs aus der Liste. Erfinde NIEMALS eine ID.
- Passt kein Listeneintrag eindeutig zu einem Namen, LASS den Namen einfach WEG — kein Raten, kein „am ehesten".
- Übernimm jeden Namen EXAKT so, wie er in Abschnitt 2 geschrieben steht (die Ersetzung erfolgt mechanisch).
- Eine Zuordnung pro Zeile, sonst nichts auf der Zeile.

AUSGABE — exakt diese Struktur, nichts davor, nichts danach:
===ID_MAP_START===
[eine „Name -> ID"-Zeile pro zugeordnetem Namen]
===ID_MAP_END===`;
}

/**
 * Apply the model's name→ID map to §2 — code does the surgery, so the
 * section is byte-identical by construction everywhere except the exact
 * substitutions made here, and each mapping stands or falls alone:
 *   • a pair whose ID is not in the roster is skipped (never invented),
 *   • a pair whose name does not occur in any association line is skipped,
 *   • names are applied longest-first so "Utility" can never clobber the
 *     middle of "Utilitarianism",
 *   • only the text of association lines is touched, one substitution per
 *     name per line, rendered as "CON-001 (Name)" so the original wording
 *     stays visible even if a mapping was semantically wrong.
 * Returns the linked section, or null when nothing applied — the caller
 * keeps the original either way it likes.
 */
export function applyIdMap(objectives: string, mapRaw: string, roster: string): string | null {
  const block = /={3,}\s*ID_MAP_START\s*={3,}([\s\S]*?)={3,}\s*ID_MAP_END\s*={3,}/i.exec(mapRaw || "")?.[1] ?? mapRaw ?? "";
  const known = new Set([...roster.matchAll(/\b((?:CON|MOD|STUD|MIS)-\d{3})\b/g)].map((m) => m[1].toUpperCase()));

  const pairs = new Map<string, string>();
  const conflicted = new Set<string>();
  for (const line of block.split("\n")) {
    const m = /^\s*[-*]?\s*(.+?)\s*(?:->|→|=>)\s*((?:CON|MOD|STUD|MIS)-\d{3})\s*$/i.exec(line);
    if (!m) continue;
    const name = m[1].replace(/^["'„«]|["'“»]$/g, "").trim();
    const id = m[2].toUpperCase();
    if (!name || !known.has(id)) continue;
    // A name mapped twice to DIFFERENT ids is ambiguous — drop it entirely.
    if (pairs.has(name) && pairs.get(name) !== id) { conflicted.add(name); continue; }
    pairs.set(name, id);
  }
  for (const name of conflicted) pairs.delete(name);
  if (pairs.size === 0) return null;

  const assocRe = /Zugehörige Konzepte|Associated concepts/i;
  const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const byLength = [...pairs.entries()].sort((a, b) => b[0].length - a[0].length);

  let applied = 0;
  const lines = objectives.split("\n").map((line) => {
    if (!assocRe.test(line)) return line;
    let out = line;
    for (const [name, id] of byLength) {
      if (out.toUpperCase().includes(id)) continue; // already linked
      // Word boundaries, unicode-aware. Longest-first ordering alone does NOT
      // make this safe: the replacement writes the name BACK into the line as
      // "CON-012 (Kovarianz)", so a later, shorter name that is a substring of
      // an earlier one matched inside text this loop had just inserted —
      //   "…: Kovarianz, Varianz"  ->  "…: CON-012 (KoCON-011 (Varianz)), Varianz"
      // — and whether it happened depended only on which name the model wrote
      // first. `\b` is ASCII-only in JS, so it would not hold for German names
      // either; `\p{L}\p{N}` lookarounds with the `u` flag do.
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, "iu");
      if (re.test(out)) {
        out = out.replace(re, () => `${id} (${name})`);
        applied++;
      }
    }
    return out;
  });

  return applied > 0 ? lines.join("\n") : null;
}

// §7 The run

/** One LLM call, injected by the caller — quiz-generator wraps
 *  generateContentWithRetry; the tests wrap canned answers. The parts are the
 *  caller's one-shot blueprint parts, identical for every builder — UNLESS
 *  `userText` is set: then the call carries exactly that text as its only
 *  user part and NO source material (the linker transforms already-written
 *  sections; shipping the PDF again would buy nothing). */
export type BlueprintBuilderCall = (args: {
  systemInstruction: string;
  stepLabel: string;
  userText?: string;
}) => Promise<string>;

export interface BlueprintEnsembleParams {
  language: string;
  systemSuffix: string;
  call: BlueprintBuilderCall;
  progress: (message: string) => void;
}

/**
 * Run the build. Returns the assembled raw blueprint document (KERNTHEMA
 * envelope included, exactly one-shot-shaped), or null on ANY failure — a
 * missing heading, an empty part, a failed call. Null means: fall back to
 * the one-shot path, which the caller runs exactly as if the grant were off.
 */
export async function generateBlueprintEnsemble(p: BlueprintEnsembleParams): Promise<string | null> {
  const en = p.language === "english";
  try {
    const parts: string[] = [];
    let kernthema: string | null = null;
    for (const stage of BLUEPRINT_STAGES) {
      p.progress(en
        ? `Blueprint builder ${stage.index}/${BLUEPRINT_STAGES.length}: ${stage.title.en}…`
        : `Blueprint-Autor ${stage.index}/${BLUEPRINT_STAGES.length}: ${stage.title.de}…`);
      const raw = await p.call({
        systemInstruction: buildBlueprintBuilderPrompt({
          language: p.language,
          stage,
          stageCount: BLUEPRINT_STAGES.length,
          previousParts: parts,
          systemSuffix: p.systemSuffix,
        }),
        stepLabel: en ? `Blueprint · Author ${stage.index}/${BLUEPRINT_STAGES.length}` : `Blueprint · Autor ${stage.index}/${BLUEPRINT_STAGES.length}`,
      });
      const parsed = parseBuilderPart(raw, stage);
      if (!parsed) {
        console.warn(`[blueprint4] builder ${stage.index} (§${stage.sections.join(",")}) produced no usable part — falling back to one-shot`);
        return null;
      }
      if (parsed.kernthema && !kernthema) kernthema = parsed.kernthema;
      parts.push(parsed.part);

      // Once §6 is written every CON-/MOD-/STUD-/MIS-ID exists — link §2
      // BEFORE the synthesis stage runs, so it reads a fully ID-linked
      // document. Enhancement, never a gate: any wobble keeps the
      // original §2 and the build goes on.
      if (stage.sections.includes(6)) {
        try {
          // The module's OWN tolerant matcher, not a second stricter grammar.
          // `headingRe` accepts `#`..`###` and bold decoration — and
          // parseBuilderPart ACCEPTED builder 1's part on exactly that basis —
          // while this line demanded a bare `# 2.`, so a builder that wrote
          // "## 2." or "# **2.**" passed validation and then silently skipped
          // the linker: no call, no warning, §2 left with names instead of IDs.
          const split = headingRe(2).exec(parts[0]);
          if (split) {
            const sectionOne = parts[0].slice(0, split.index).trimEnd();
            const objectives = parts[0].slice(split.index).trim();
            const roster = buildIdRoster(parts.slice(1));
            if (roster) {
              p.progress(en ? "Blueprint linker: wiring the IDs…" : "Blueprint-Linker: verknüpft die IDs…");
              const rewritten = await p.call({
                systemInstruction: buildLinkerPrompt(p.language),
                stepLabel: en ? "Blueprint · ID Linker" : "Blueprint · ID-Linker",
                userText: en
                  ? `THE ID ROSTER (sections 3–6, final):\n${roster}\n\nSECTION 2, verbatim:\n${objectives}`
                  : `DIE ID-LISTE (Abschnitte 3–6, endgültig):\n${roster}\n\nABSCHNITT 2, wörtlich:\n${objectives}`,
              });
              const linked = applyIdMap(objectives, rewritten, roster);
              if (linked) {
                parts[0] = `${sectionOne}\n\n${linked}`;
              } else {
                console.warn("[blueprint4] linker map yielded no applicable pairs — keeping the original §2 (names, not IDs)");
              }
            } else {
              console.warn("[blueprint4] no ID roster in sections 3–6 — skipping the linker, §2 keeps names");
            }
          } else {
            console.warn("[blueprint4] could not locate the §2 heading in builder 1's part — skipping the linker");
          }
        } catch (err) {
          if (err instanceof PipelineCancelledError) throw err;
          console.warn("[blueprint4] linker failed — keeping the original §2:", err instanceof Error ? err.message : err);
        }
      }
    }
    if (!kernthema) return null;
    return assembleBlueprint({ kernthema, parts });
  } catch (err) {
    // A user-requested stop is not an ensemble failure — falling back would
    // spend a full one-shot call on a run the user just cancelled.
    if (err instanceof PipelineCancelledError) throw err;
    console.warn("[blueprint4] ensemble failed — falling back to one-shot:", err instanceof Error ? err.message : err);
    return null;
  }
}
