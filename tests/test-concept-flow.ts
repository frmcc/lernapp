// @suite conceptflow
/**
 * Konzept-Lernen (v2) in-app flow map tests — `npm run test:conceptflow`. Pure: no DB, no LLM.
 *
 * Born as the sibling of v1's explainer suite (removed 2026-11-29), same two failure modes: a concept_* prompt with no
 * node quietly becomes unreachable from the flow map, and a node naming a stepKey, meterLabel
 * or call count that has drifted from the rest of the app renders a diagram of a pipeline v2
 * does not run. Neither breaks a build.
 *
 * Two engines, two maps: the ladder's `concept-flow-map.ts` and the team engine's
 * `concept-team-flow.ts` (book D32, D70). The suite pins their UNION where a pin is about the
 * app's prompts and keys, and each map on its own where a pin is about its engine.
 *
 * So this suite pins:
 *   1. every concept_* key of QUIZ_PROMPTS_DE/EN and GRADE_PROMPTS_DE/EN is named by a node of
 *      either map and resolves to real, different-per-language text through its own map's
 *      resolver (`conceptFlowPromptText` / `conceptTeamFlowPromptText`); the two id lists are
 *      disjoint and together name exactly the concept_* keys; the team resolver returns a
 *      ladder key's text unchanged,
 *   2. per phase, the ladder's llm nodes' `calls` sum to the fixed call budget (root rule 7);
 *      team nodes carry no call count and stay out of these sums (a team run is capped instead),
 *   3. every `meterLabel` of either map is a real CONCEPT_METER_LABELS entry,
 *   4. every `stepKey` of either map is a real PIPELINE_STEPS key (v2 dispatches through v1's keys),
 *   4b. every team llm node agrees with ROLE_STATIC: a TEAM_ROLES role, its tier's step key, its
 *      meter label, its prompt keys in composition order, a fan-out; a team system node runs as
 *      a CODE_ROLES entry and names no model fields; the construct builder node's tier is
 *      `knowledgeTier("constructBuilder")` (KNOWLEDGE_PRO_TIERS, decision (c)),
 *   5. the upload phase's two llm nodes sit at CONCEPT_UPLOAD_STEPS' step 1 and step 4,
 *   5b. the grade phase's system/llm nodes are CONCEPT_GRADE_STEPS, the llm nodes at step 2 and 4,
 *   6. no client half (`concept-flow-map.ts`, `concept-team-flow.ts` and its stage siblings
 *      `concept-team-flow-<stage>.ts`) carries prompt text,
 *   7. both languages of concept_grade still say ALSO_CARDS never moves the primary score,
 *   8. [P9f] no team node's text names a role's model tier (owner override 2: every role on the
 *      team's flash); the tier fields stay ROLE_STATIC's (4b).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CONCEPT_FLOW_NODES,
  CONCEPT_FLOW_PHASES,
  CONCEPT_FLOW_PROMPT_IDS,
  type ConceptFlowPromptId,
} from "../src/lib/explainer/concept-flow-map";
import {
  CONCEPT_TEAM_FLOW_NODES,
  CONCEPT_TEAM_FLOW_PHASES,
  CONCEPT_TEAM_PROMPT_IDS,
  type ConceptTeamNodePromptId,
} from "../src/lib/explainer/concept-team-flow";
import { conceptFlowPromptText, conceptTeamFlowPromptText } from "../src/lib/explainer/concept-flow-prompts";
import { QUIZ_PROMPTS_DE, QUIZ_PROMPTS_EN } from "../src/lib/prompts/quiz-prompts";
import { GRADE_PROMPTS_DE, GRADE_PROMPTS_EN, CONCEPT_GRADE_PRIMARY_ONLY } from "../src/lib/prompts/grade-prompts";
import { CONCEPT_CALL_BUDGET, CONCEPT_GRADE_STEPS, CONCEPT_METER_LABELS, CONCEPT_UPLOAD_STEPS } from "../src/lib/concepts/concept-contract";
import { CODE_ROLES, FLASH_STEP_KEY, ROLE_STATIC, TEAM_ROLES, knowledgeTier, type TeamRole } from "../src/lib/concepts/concept-team-contract";
import { PIPELINE_STEPS } from "../src/lib/llm/step-models";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

const quizConceptKeys = Object.keys(QUIZ_PROMPTS_DE).filter((k) => k.startsWith("concept_"));
const gradeConceptKeys = Object.keys(GRADE_PROMPTS_DE).filter((k) => k.startsWith("concept_"));
const allConceptKeys = [...quizConceptKeys, ...gradeConceptKeys];

const ladderIdSet = new Set<string>(CONCEPT_FLOW_PROMPT_IDS);
const teamIdSet = new Set<string>(CONCEPT_TEAM_PROMPT_IDS);
/** A key resolves through the resolver of the map whose id list owns it. */
const promptTextOf = (key: string, language: string): string =>
  teamIdSet.has(key)
    ? conceptTeamFlowPromptText(key as ConceptTeamNodePromptId, language)
    : conceptFlowPromptText(key as ConceptFlowPromptId, language);

console.log("every concept_* prompt key is named by a node of either map and resolves in both languages");
{
  const named = new Set<string>();
  for (const node of [...CONCEPT_FLOW_NODES, ...CONCEPT_TEAM_FLOW_NODES]) for (const id of node.promptIds ?? []) named.add(id);

  for (const key of allConceptKeys) {
    check(`${key.padEnd(20)} is named by at least one node`, named.has(key));
    const de = promptTextOf(key, "german");
    const en = promptTextOf(key, "english");
    check(
      `${key.padEnd(20)} de ${String(de?.length ?? 0).padStart(6)} · en ${String(en?.length ?? 0).padStart(6)} chars`,
      typeof de === "string" && de.trim().length > 0 && typeof en === "string" && en.trim().length > 0,
      "a key that resolves to nothing renders an empty viewer",
    );
    check(`${key.padEnd(20)} de and en are different texts`, de !== en);
  }

  const shared = [...teamIdSet].filter((k) => ladderIdSet.has(k));
  check("CONCEPT_FLOW_PROMPT_IDS and CONCEPT_TEAM_PROMPT_IDS are disjoint", shared.length === 0, shared.join(", "));
  const idSet = new Set<string>([...ladderIdSet, ...teamIdSet]);
  const keySet = new Set(allConceptKeys);
  check(
    "the two id lists together name exactly the concept_* keys that exist, no more, no less",
    [...idSet].every((k) => keySet.has(k)) && [...keySet].every((k) => idSet.has(k)),
    `ids: ${[...idSet].join(", ")} · keys: ${[...keySet].join(", ")}`,
  );

  // A team node may name a ladder key it shares (concept_language); the panel then resolves it
  // through the team resolver, which must return the very text the ladder map shows.
  for (const key of CONCEPT_FLOW_PROMPT_IDS) {
    check(
      `${key.padEnd(20)} resolves to the same text through the team resolver`,
      (["german", "english"] as const).every((lang) => conceptTeamFlowPromptText(key, lang) === conceptFlowPromptText(key, lang)),
    );
  }
}

console.log("per phase, the ladder's llm nodes' calls sum to the fixed call budget; team nodes stay out");
{
  // Team roles fan out per upload, answer or study day under a run cap, never a fixed budget.
  const counted = CONCEPT_TEAM_FLOW_NODES.filter((n) => "calls" in n).map((n) => n.id);
  check("no team node carries a call count", counted.length === 0, counted.join(", "));

  const budgetByPhase: [string, number][] = [
    ["upload", CONCEPT_CALL_BUDGET.upload],
    ["grade", CONCEPT_CALL_BUDGET.batch],
    ["schedule", CONCEPT_CALL_BUDGET.refill],
  ];
  for (const [phase, budget] of budgetByPhase) {
    const sum = CONCEPT_FLOW_NODES
      .filter((n) => n.phase === phase && n.kind === "llm")
      .reduce((s, n) => s + (n.calls ?? 0), 0);
    check(`phase "${phase}" llm calls sum to the call budget (${budget})`, sum === budget, `got ${sum}`);
  }
}

console.log("every meterLabel and stepKey of either map names something real");
{
  const meterSet = new Set<string>(CONCEPT_METER_LABELS);
  const stepKeySet = new Set(PIPELINE_STEPS.map((s) => s.key));
  for (const node of [...CONCEPT_FLOW_NODES, ...CONCEPT_TEAM_FLOW_NODES]) {
    if (node.meterLabel !== undefined) {
      check(`${node.id.padEnd(14)} meterLabel "${node.meterLabel}" is in CONCEPT_METER_LABELS`, meterSet.has(node.meterLabel));
    }
    if (node.stepKey !== undefined) {
      check(`${node.id.padEnd(14)} stepKey "${node.stepKey}" is a real PIPELINE_STEPS key`, stepKeySet.has(node.stepKey));
    }
  }
  for (const node of CONCEPT_FLOW_NODES) {
    if (node.kind === "llm") {
      check(`${node.id.padEnd(14)} an llm node names its calls, stepKey, meterLabel and prompts`,
        typeof node.calls === "number" && node.calls > 0 &&
        node.stepKey !== undefined && node.meterLabel !== undefined &&
        Boolean(node.promptIds?.length));
    }
  }
}

console.log("every team node agrees with its role in ROLE_STATIC");
{
  const teamRoleSet = new Set<string>(TEAM_ROLES);
  const codeRoleSet = new Set<string>(CODE_ROLES);
  for (const node of CONCEPT_TEAM_FLOW_NODES) {
    const id = node.id.padEnd(14);
    const modelFree = node.tier === undefined && node.stepKey === undefined && node.meterLabel === undefined &&
      node.fanOut === undefined && !node.promptIds?.length;
    if (node.kind === "student") {
      check(`${id} a student node runs as no role and names no model fields`, node.role === undefined && modelFree);
      continue;
    }
    if (node.kind === "system") {
      check(`${id} a system node runs as a CODE_ROLES entry or none`, node.role === undefined || codeRoleSet.has(node.role), `role ${node.role}`);
      check(`${id} a system node names no model fields`, modelFree);
      continue;
    }
    if (node.role === undefined || !teamRoleSet.has(node.role)) {
      check(`${id} an llm node runs as a TEAM_ROLES entry`, false, `role ${node.role ?? "(none)"}`);
      continue;
    }
    const spec = ROLE_STATIC[node.role as TeamRole];
    const tier = node.tier ?? spec.tier;
    const stepKey = tier === "flash" ? FLASH_STEP_KEY : spec.stepKey;
    check(`${id} stepKey is "${stepKey}" (${node.role}, ${tier})`, node.stepKey === stepKey, `got ${node.stepKey ?? "(none)"}`);
    check(`${id} meterLabel is ROLE_STATIC.${node.role}'s "${spec.meterLabel}"`, node.meterLabel === spec.meterLabel,
      `got ${node.meterLabel ?? "(none)"}`);
    check(`${id} names its fan-out`, node.fanOut !== undefined);
    // The role's keys in composition order; `{family}` is met by any key of that family
    // (a builder node names concept_build_<family>).
    const ids: string[] = node.promptIds ?? [];
    const at = spec.promptKeys.map((k) => {
      const brace = k.indexOf("{");
      return brace < 0 ? ids.indexOf(k) : ids.findIndex((p) => p.startsWith(k.slice(0, brace)));
    });
    check(
      `${id} promptIds carry ${spec.promptKeys.join(" + ")} in order`,
      at.every((i, n) => i >= 0 && (n === 0 || i > at[n - 1])),
      `got ${ids.join(", ") || "(none)"}`,
    );
  }
}

console.log("the construct builder node follows KNOWLEDGE_PRO_TIERS (decision (c) of 2026-09-29)");
{
  // ROLE_STATIC.builder is pro for every family; only the construct family's tier is the constant's.
  const node = CONCEPT_TEAM_FLOW_NODES.find((n) => n.promptIds?.includes("concept_build_construct"));
  check(`the construct builder node runs ${knowledgeTier("constructBuilder")}`, !!node && (node.tier ?? ROLE_STATIC.builder.tier) === knowledgeTier("constructBuilder"),
    `got ${node?.tier ?? "(the builder's)"}`);
}

console.log("[P9f] owner override 2: no team node's text names a role's model tier; the tier fields stay ROLE_STATIC's (4b)");
{
  // Under TEAM_ALL_FLASH every role runs the team's flash: a title „(Pro)“ or a verifier „auf Pro“ would be untrue.
  const tierWord = /\((?:pro|flash)\)|pro-modell|pro model|pro-prüfer|pro verifier|pro-nachprüfung|pro re-check|alle auf pro\b|all on pro\b|(?:wiederholt|einmal) auf pro\b|(?:re-run|once more) on pro\b|prüft pro\b|\bpro (?:checks|confirms)|und pro dort/i;
  const said = CONCEPT_TEAM_FLOW_NODES.filter((n) => [n.title, n.tagline, n.detail, n.fanOut].some((t) => t && (tierWord.test(t.de) || tierWord.test(t.en))));
  check("no team node's title, tagline, detail or fan-out puts a role on pro or names its tier", said.length === 0, said.map((n) => n.id).join(", "));
  check("… the pin reads the old wording („Faktenbauer (Pro)“, „alle auf Pro“, „re-run on pro“, „prüft Pro“), never „pro Kernfacette“ or „zurück auf Pro“",
    ["Faktenbauer (Pro)", "Micro grader (flash)", "nach Seite geordnet; alle auf Pro", "the chunk is re-run on pro.", "prüft Pro den Fakt", "an den Pro-Prüfer"].every((t) => tierWord.test(t))
    && !["ihr erster Kernfakt pro Kernfacette", "ob er zurück auf Pro geht, entscheidest du", "whether it goes back to pro is your call"].some((t) => tierWord.test(t)));
  const llm = CONCEPT_TEAM_FLOW_NODES.filter((n) => n.kind === "llm");
  check("… while every llm node keeps a tier-derived step key (pinned above), so the structure is unchanged", llm.length > 0 && llm.every((n) => n.stepKey !== undefined));
}

console.log("the upload phase's two llm nodes are CONCEPT_UPLOAD_STEPS' step 1 and step 4");
{
  const uploadNodes = CONCEPT_FLOW_NODES.filter((n) => n.phase === "upload");
  check(
    `upload has exactly ${CONCEPT_UPLOAD_STEPS.de.length} nodes, one per CONCEPT_UPLOAD_STEPS entry`,
    uploadNodes.length === CONCEPT_UPLOAD_STEPS.de.length,
    `got ${uploadNodes.length}`,
  );
  const llmPositions = uploadNodes
    .map((n, i) => (n.kind === "llm" ? i + 1 : null))
    .filter((n): n is number => n !== null);
  check(
    "the two llm nodes sit at positions 1 and 4",
    llmPositions.join(",") === "1,4",
    `got ${llmPositions.join(",") || "(none)"}`,
  );
}

console.log("the grade phase's system/llm nodes are CONCEPT_GRADE_STEPS, the llm nodes at step 2 and 4");
{
  // The student nodes (submit, assessment) frame the run; the progress steps are the run itself.
  const gradeNodes = CONCEPT_FLOW_NODES.filter((n) => n.phase === "grade" && n.kind !== "student");
  check(
    `grade has exactly ${CONCEPT_GRADE_STEPS.de.length} system/llm nodes, one per CONCEPT_GRADE_STEPS entry`,
    gradeNodes.length === CONCEPT_GRADE_STEPS.de.length && CONCEPT_GRADE_STEPS.en.length === CONCEPT_GRADE_STEPS.de.length,
    `got ${gradeNodes.map((n) => n.id).join(", ")}`,
  );
  const llmPositions = gradeNodes
    .map((n, i) => (n.kind === "llm" ? i + 1 : null))
    .filter((n): n is number => n !== null);
  check(
    "the two llm nodes (grader, writer) sit at positions 2 and 4",
    llmPositions.join(",") === "2,4",
    `got ${llmPositions.join(",") || "(none)"}`,
  );
}

console.log("every phase has nodes, and every node's phase is a real phase of its own map");
{
  const phaseIds = new Set(CONCEPT_FLOW_PHASES.map((p) => p.id));
  for (const phase of CONCEPT_FLOW_PHASES) {
    check(`phase "${phase.id}" has at least one node`, CONCEPT_FLOW_NODES.some((n) => n.phase === phase.id));
  }
  const orphan = CONCEPT_FLOW_NODES.filter((n) => !phaseIds.has(n.phase)).map((n) => n.id);
  check("no node claims an unknown phase", orphan.length === 0, orphan.join(", "));

  const teamPhaseIds = CONCEPT_TEAM_FLOW_PHASES.map((p) => p.id);
  for (const phase of CONCEPT_TEAM_FLOW_PHASES) {
    check(`team phase "${phase.id}" has at least one node`, CONCEPT_TEAM_FLOW_NODES.some((n) => n.phase === phase.id));
  }
  check("no duplicate team phase ids", new Set(teamPhaseIds).size === teamPhaseIds.length, teamPhaseIds.join(", "));
  const teamOrphan = CONCEPT_TEAM_FLOW_NODES.filter((n) => !teamPhaseIds.includes(n.phase)).map((n) => n.id);
  check("no team node claims a phase the team map does not list", teamOrphan.length === 0, teamOrphan.join(", "));

  // One id space across both maps: a panel that shows either engine never meets a twin.
  const ids = [...CONCEPT_FLOW_NODES, ...CONCEPT_TEAM_FLOW_NODES].map((n) => n.id);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  check("no duplicate node ids across both maps", dupes.length === 0, [...new Set(dupes)].join(", "));
}

console.log("every node is complete enough to render");
{
  const bilingualOk = (b?: { de: string; en: string }) => !b || (b.de.trim().length > 0 && b.en.trim().length > 0);
  for (const node of CONCEPT_FLOW_NODES) {
    check(
      `${node.id.padEnd(14)} has both languages everywhere`,
      bilingualOk(node.title) && bilingualOk(node.tagline) && bilingualOk(node.detail) &&
      node.inputs.every(bilingualOk) && node.outputs.every(bilingualOk),
    );
  }
  for (const node of CONCEPT_TEAM_FLOW_NODES) {
    check(
      `${node.id.padEnd(14)} has both languages everywhere`,
      bilingualOk(node.title) && bilingualOk(node.tagline) && bilingualOk(node.detail) && bilingualOk(node.fanOut) &&
      node.inputs.every(bilingualOk) && node.outputs.every(bilingualOk),
    );
  }
  for (const phase of CONCEPT_TEAM_FLOW_PHASES) {
    check(`team phase "${phase.id}" has both languages`, bilingualOk(phase.title) && bilingualOk(phase.summary));
  }
}

console.log("neither client half carries prompt text");
{
  const MIN_OVERLAP = 41; // "no substring ... longer than 40 chars" — 41 is the first violation length
  const windows = (text: string, len: number): Set<string> => {
    const set = new Set<string>();
    for (let i = 0; i + len <= text.length; i++) set.add(text.slice(i, i + len));
    return set;
  };
  const overlapWith = (source: string, prompt: string): string | null => {
    const promptWindows = windows(prompt, MIN_OVERLAP);
    if (!promptWindows.size) return null;
    for (let i = 0; i + MIN_OVERLAP <= source.length; i++) {
      const w = source.slice(i, i + MIN_OVERLAP);
      if (promptWindows.has(w)) return w;
    }
    return null;
  };

  // The team map's node lists live in stage siblings (`concept-team-flow-<stage>.ts`): every one is a client half.
  const explainerDir = join(__dirname, "..", "src", "lib", "explainer");
  const clientFiles = ["concept-flow-map.ts", ...readdirSync(explainerDir).filter((f) => /^concept-team-flow(-[a-z]+)?\.ts$/.test(f)).sort()];
  check("the client halves include the team map and its knowledge sibling",
    clientFiles.includes("concept-team-flow.ts") && clientFiles.includes("concept-team-flow-knowledge.ts"), clientFiles.join(", "));
  const clientHalves = clientFiles.map((file) => [file, readFileSync(join(explainerDir, file), "utf8")] as const);

  const texts: [string, string][] = [];
  for (const key of quizConceptKeys) {
    texts.push([`QUIZ_PROMPTS_DE.${key}`, (QUIZ_PROMPTS_DE as Record<string, string>)[key]]);
    texts.push([`QUIZ_PROMPTS_EN.${key}`, (QUIZ_PROMPTS_EN as Record<string, string>)[key]]);
  }
  for (const key of gradeConceptKeys) {
    texts.push([`GRADE_PROMPTS_DE.${key}`, (GRADE_PROMPTS_DE as Record<string, string>)[key]]);
    texts.push([`GRADE_PROMPTS_EN.${key}`, (GRADE_PROMPTS_EN as Record<string, string>)[key]]);
  }

  for (const [file, source] of clientHalves) {
    for (const [name, text] of texts) {
      const overlap = overlapWith(source, text);
      check(
        `${file} has no ${name} substring longer than 40 chars`,
        overlap === null,
        overlap ? `found: "${overlap}"` : undefined,
      );
    }
  }
}

console.log("both halves of concept_grade still say ALSO_CARDS never moves the primary score");
{
  check("CONCEPT_GRADE.de (via GRADE_PROMPTS_DE) contains the primary-only sentence",
    GRADE_PROMPTS_DE.concept_grade.includes(CONCEPT_GRADE_PRIMARY_ONLY.de));
  check("CONCEPT_GRADE.en (via GRADE_PROMPTS_EN) contains the primary-only sentence",
    GRADE_PROMPTS_EN.concept_grade.includes(CONCEPT_GRADE_PRIMARY_ONLY.en));
}

console.log(failures === 0 ? "\nAll concept flow map checks passed (ladder + team)." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
