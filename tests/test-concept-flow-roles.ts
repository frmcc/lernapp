// @suite conceptflow
/**
 * Konzept-Lernen team flow map completeness (P16; book §9.4 conceptflow, D32, D70) — run by
 * `npm run test:conceptflow` beside `tests/test-concept-flow.ts`. Pure: no DB, no LLM. It never
 * imports the team registry (`src/lib/team/team-registry.ts` loads the database): the roles come
 * from the pure contract (`src/lib/concepts/concept-team-contract.ts › TEAM_ROLES`, `› CODE_ROLES`).
 *
 * The failure it guards against breaks no build: a role the queue runs with no node renders a
 * diagram of a pipeline that does not show what runs (CODE_ROLES `intake` had none before P16), and
 * a node naming a role, prompt or build state nobody has renders one that does not exist.
 *
 * So this suite pins, both ways, through one pure helper (`completenessFindings`):
 *   1. every TEAM_ROLES and CODE_ROLES entry is the role of at least one team node;
 *   2. every team node names a real role: an llm node a TEAM_ROLES entry, a system node a
 *      CODE_ROLES entry or one of the nine IN_STEP nodes (code inside another task's reduce or a
 *      route — each with its reason, never an invented role), a student node none;
 *   3. every promptId is a CONCEPT_TEAM_PROMPT_IDS or CONCEPT_FLOW_PROMPT_IDS key, and every
 *      CONCEPT_TEAM_PROMPT_IDS key is named by a node;
 *   4. every team node is built and every id is unique;
 *   5. IN_STEP stays true: each entry is a role-less system node of the map;
 *   6. the run intake node sits right after the page intake (P16's placement);
 *   7. counter-cases: the helper reports exactly what is wrong with a broken node list — a map
 *      without team_intake, a role nobody has, a role of the wrong kind, a role-less system node
 *      outside IN_STEP, a node not built, a student with a role, an unknown or unnamed prompt, a
 *      twin id, a stale IN_STEP entry — and nothing else.
 */
import { CONCEPT_FLOW_PROMPT_IDS } from "../src/lib/explainer/concept-flow-map";
import { CONCEPT_TEAM_FLOW_NODES, CONCEPT_TEAM_PROMPT_IDS, type ConceptTeamFlowNode } from "../src/lib/explainer/concept-team-flow";
import { CODE_ROLES, TEAM_ROLES } from "../src/lib/concepts/concept-team-contract";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

// §1 The nine in-step system nodes
/**
 * The system nodes that run as no CODE_ROLES entry: each is code inside another task's reduce or
 * inside a route, so a role of its own would be one the queue never runs. The comment above each
 * entry cites where that code lives (`test:docs` checks the anchors).
 */
const IN_STEP: Readonly<Record<string, string>> = {
  // `src/lib/concepts/concept-pages.ts › extractSourcePages` in `src/lib/quiz/concept-team-upload.ts › runTeamUpload`
  team_pages: "the upload request extracts the pages before the run or any task exists",
  // `src/lib/concepts/concept-reader-join.ts › reduceReader` in `src/lib/team/team-knowledge-reducers.ts › readerReducer`
  team_units: "the last reader part's reduce joins the parts and commits the lectures (K1)",
  // `src/lib/concepts/concept-build-reduce.ts › reduceBuild` in `src/lib/team/team-knowledge-reducers.ts › builderReducer`
  team_checks: "each builder reply's reduce anchors and slot-checks its facts as it lands",
  // `src/lib/team/team-code-roles.ts › completeUnits`, called by the builder, verifier and settle reduces
  team_cards: "the unit-complete card commit inside the reduce that leaves a unit with nothing open",
  // `src/lib/team/team-procedure-reducers.ts › procedureReducer`
  team_procedure_items: "the procedure author's reduce checks every number and builds the items",
  // `src/lib/team/team-item-reducers.ts › itemCheckReducer`
  team_items_release: "the item check's reduce releases or retires each draft by its verdict",
  // `src/lib/concepts/concept-attempts.ts › recordAttempt` (`src/lib/concepts/concept-attempt-grade.ts › gradeAnswer`)
  team_code_grade: "the Runde's answer request compares a tap at once, else enqueues one grader (a quick one held)",
  // `src/lib/concepts/concept-attempts.ts › landGrade` in `src/lib/team/team-grade-reducers.ts › microReducer` (and deep, audit)
  team_grade_land: "each grader's reduce lands its answer's result on its own",
  // `src/lib/concepts/concept-mock-submit.ts › submitMock`
  team_mock_score: "the mock's hand-in request compares the taps and enqueues the graders",
};

// §2 The completeness helper (pure)

/** What the helper reads of a node: loose on purpose, so a counter-case can name a role nobody has. */
interface NodeLike {
  id: string;
  kind: string;
  role?: string;
  promptIds?: readonly string[];
  built: boolean;
}

/** The lists a node list is checked against. */
interface MapSpec {
  teamRoles: readonly string[];
  codeRoles: readonly string[];
  teamPromptIds: readonly string[];
  ladderPromptIds: readonly string[];
  inStep: Readonly<Record<string, string>>;
}

type FindingCode =
  | "role-without-node" // a TEAM_ROLES or CODE_ROLES entry no node runs as
  | "llm-role" // an llm node whose role is no TEAM_ROLES entry (or none)
  | "system-role" // a system node whose role is no CODE_ROLES entry
  | "system-role-less" // a role-less system node outside IN_STEP
  | "student-role" // a student node with a role
  | "unknown-kind" // a node of no kind the map renders
  | "prompt-unknown" // a promptId neither id list names
  | "prompt-unnamed" // a CONCEPT_TEAM_PROMPT_IDS key no node names
  | "not-built" // a team node with built false
  | "duplicate-id" // two nodes share an id
  | "in-step-stale"; // an IN_STEP id that is no role-less system node of the list

interface Finding { code: FindingCode; subject: string }

/** Every way `nodes` falls short of a complete team map under `spec`, in a stable order; [] = complete. */
function completenessFindings(nodes: readonly NodeLike[], spec: MapSpec): Finding[] {
  const out: Finding[] = [];
  const teamRoles = new Set(spec.teamRoles);
  const codeRoles = new Set(spec.codeRoles);
  const promptIds = new Set([...spec.teamPromptIds, ...spec.ladderPromptIds]);
  const seen = new Set<string>();
  for (const n of nodes) {
    if (seen.has(n.id)) out.push({ code: "duplicate-id", subject: n.id });
    seen.add(n.id);
    if (!n.built) out.push({ code: "not-built", subject: n.id });
    for (const id of n.promptIds ?? []) if (!promptIds.has(id)) out.push({ code: "prompt-unknown", subject: `${n.id}:${id}` });
    if (n.kind === "llm") {
      if (n.role === undefined || !teamRoles.has(n.role)) out.push({ code: "llm-role", subject: n.id });
    } else if (n.kind === "system") {
      if (n.role === undefined) {
        if (!(n.id in spec.inStep)) out.push({ code: "system-role-less", subject: n.id });
      } else if (!codeRoles.has(n.role)) out.push({ code: "system-role", subject: n.id });
    } else if (n.kind === "student") {
      if (n.role !== undefined) out.push({ code: "student-role", subject: n.id });
    } else out.push({ code: "unknown-kind", subject: n.id });
  }
  const runAs = new Set(nodes.map((n) => n.role).filter((r): r is string => r !== undefined));
  for (const role of [...spec.teamRoles, ...spec.codeRoles]) if (!runAs.has(role)) out.push({ code: "role-without-node", subject: role });
  const named = new Set(nodes.flatMap((n) => [...(n.promptIds ?? [])]));
  for (const id of spec.teamPromptIds) if (!named.has(id)) out.push({ code: "prompt-unnamed", subject: id });
  for (const id of Object.keys(spec.inStep)) {
    const node = nodes.find((n) => n.id === id);
    if (!node || node.kind !== "system" || node.role !== undefined) out.push({ code: "in-step-stale", subject: id });
  }
  return out;
}

const SPEC: MapSpec = {
  teamRoles: TEAM_ROLES,
  codeRoles: CODE_ROLES,
  teamPromptIds: CONCEPT_TEAM_PROMPT_IDS,
  ladderPromptIds: CONCEPT_FLOW_PROMPT_IDS,
  inStep: IN_STEP,
};
const show = (fs: readonly Finding[]): string => fs.map((f) => `${f.code} ${f.subject}`).join(", ") || "(none)";
const same = (fs: readonly Finding[], want: readonly Finding[]): boolean => show(fs) === show(want);
const nodes: readonly ConceptTeamFlowNode[] = CONCEPT_TEAM_FLOW_NODES;
const byId = (id: string): ConceptTeamFlowNode => {
  const n = nodes.find((x) => x.id === id);
  if (!n) throw new Error(`no team node ${id}`);
  return n;
};

// §3 The real map

console.log(`the team map (${nodes.length} nodes) is complete under ${TEAM_ROLES.length} TEAM_ROLES and ${CODE_ROLES.length} CODE_ROLES`);
{
  const found = completenessFindings(nodes, SPEC);
  check("the helper finds nothing missing or wrong in CONCEPT_TEAM_FLOW_NODES", found.length === 0, show(found));
}

console.log("every role the queue runs has a node");
{
  for (const role of [...TEAM_ROLES, ...CODE_ROLES]) {
    const at = nodes.filter((n) => n.role === role).map((n) => n.id);
    check(`${role.padEnd(18)} runs in ${at.join(", ") || "(no node)"}`, at.length >= 1);
  }
  check("TEAM_ROLES and CODE_ROLES are disjoint (a node's kind decides which list it must name)",
    TEAM_ROLES.every((r) => !(CODE_ROLES as readonly string[]).includes(r)));
}

console.log("every node runs as a real role of its kind");
{
  const team = new Set<string>(TEAM_ROLES);
  const code = new Set<string>(CODE_ROLES);
  for (const n of nodes) {
    const id = n.id.padEnd(22);
    if (n.kind === "llm") check(`${id} llm → TEAM_ROLES "${n.role ?? "(none)"}"`, n.role !== undefined && team.has(n.role));
    else if (n.kind === "student") check(`${id} student → no role`, n.role === undefined, `role ${n.role}`);
    else if (n.role !== undefined) check(`${id} system → CODE_ROLES "${n.role}"`, code.has(n.role));
    else check(`${id} system → in-step: ${IN_STEP[n.id] ?? "(no reason)"}`, n.id in IN_STEP);
  }
}

console.log("IN_STEP is exactly the role-less system nodes, nine of them");
{
  const roleLess = nodes.filter((n) => n.kind === "system" && n.role === undefined).map((n) => n.id).sort();
  const listed = Object.keys(IN_STEP).sort();
  check(`IN_STEP lists ${listed.length} nodes`, listed.length === 9, listed.join(", "));
  check("… the same set as the map's role-less system nodes", roleLess.join(",") === listed.join(","),
    `map ${roleLess.join(", ")} · IN_STEP ${listed.join(", ")}`);
  check("… every reason is one line of its own", Object.values(IN_STEP).every((r) => r.trim().length > 20 && !r.includes("\n")) &&
    new Set(Object.values(IN_STEP)).size === listed.length);
}

console.log("every promptId is real, and every team prompt id is named");
{
  const known = new Set<string>([...CONCEPT_TEAM_PROMPT_IDS, ...CONCEPT_FLOW_PROMPT_IDS]);
  const unknown = nodes.flatMap((n) => (n.promptIds ?? []).filter((id) => !known.has(id)).map((id) => `${n.id}:${id}`));
  check("no node names a prompt id outside CONCEPT_TEAM_PROMPT_IDS ∪ CONCEPT_FLOW_PROMPT_IDS", unknown.length === 0, unknown.join(", "));
  const named = new Set<string>(nodes.flatMap((n) => n.promptIds ?? []));
  for (const id of CONCEPT_TEAM_PROMPT_IDS) check(`${id.padEnd(26)} is named by a node`, named.has(id));
  check("only llm nodes name prompt ids", nodes.every((n) => n.kind === "llm" || !n.promptIds?.length));
}

console.log("every team node is built; ids are unique");
{
  const unbuilt = nodes.filter((n) => !n.built).map((n) => n.id);
  check(`all ${nodes.length} nodes are built`, unbuilt.length === 0, unbuilt.join(", "));
  const ids = nodes.map((n) => n.id);
  check("no two team nodes share an id", new Set(ids).size === ids.length);
}

console.log("the run intake node: system, role intake, upload, right after the page intake");
{
  const at = nodes.findIndex((n) => n.id === "team_intake");
  const intake = byId("team_intake");
  check("team_intake follows team_pages", at > 0 && nodes[at - 1].id === "team_pages", `at ${at}`);
  check("… kind system, role intake, phase upload, built", intake.kind === "system" && intake.role === "intake" && intake.phase === "upload" && intake.built);
  check("… the only node of the role intake", nodes.filter((n) => n.role === "intake").length === 1);
  check("… names no model field", intake.stepKey === undefined && intake.meterLabel === undefined && intake.fanOut === undefined &&
    intake.tier === undefined && !intake.promptIds?.length && !intake.carriesSource);
  // Its three modes, in both languages: rebuild (import), exercise sheet, and the upload mode no upload queues today.
  const has = (de: RegExp, en: RegExp) => de.test(intake.detail.de) && en.test(intake.detail.en);
  check("… its detail tells the three modes in both languages",
    has(/Nachbauen/, /rebuild/) && has(/Übungsblatt/, /exercise sheet/) && has(/Upload-Modus/, /upload mode/));
  // P16-SPEC-04 / COR-03: no upload queues it today (`concept-team-dag.ts › uploadStart` queues readers and c1 only) — the
  // tagline names no upload, the detail says so; counter: P16's first tagline („… Nachprüfung eines Uploads“) is caught.
  const noUploadQueue = (n: Pick<typeof intake, "tagline" | "detail">) =>
    !/upload/i.test(n.tagline.de + n.tagline.en) && /kein Upload/.test(n.detail.de) && /no upload queues/.test(n.detail.en);
  check("… its tagline names no upload and its detail says no upload queues it, DE + EN", noUploadQueue(intake), JSON.stringify(intake.tagline));
  check("… counter: the tagline „… Nachprüfung eines Uploads“ / \"… an upload's re-check\" is caught", !noUploadQueue({ ...intake, tagline: {
    de: "Code öffnet die Warteschlange — Nachbauen, Übungsblatt, Nachprüfung eines Uploads", en: "Code opens the queue — rebuild, exercise sheet, an upload's re-check" } }));
  check("… and the page intake's call cap counts the larger of text and content pages, DE + EN",
    /größeren Zahl aus Text- und Inhaltsseiten/.test(byId("team_pages").detail.de) &&
    /larger of its text and content pages/.test(byId("team_pages").detail.en) &&
    !/30 Textseiten|30 text pages/.test(byId("team_pages").detail.de + byId("team_pages").detail.en));
}

// §4 Counter-cases: the helper reports exactly the defect, nothing else

console.log("counter-cases: the helper reports exactly what a broken node list lacks");
{
  // Made-up nodes carry statistics names: a t-test, a mean check, a variance author, a regression chart.
  const sys = (id: string, role?: string): NodeLike => ({ id, kind: "system", built: true, ...(role ? { role } : {}) });
  const cases: { name: string; list: readonly NodeLike[]; spec?: MapSpec; want: Finding[] }[] = [
    {
      name: "a map without team_intake: CODE_ROLES intake has no node",
      list: nodes.filter((n) => n.id !== "team_intake"),
      want: [{ code: "role-without-node", subject: "intake" }],
    },
    {
      name: "a node whose role nobody has (llm, \"nobody\")",
      list: nodes.map((n) => (n.id === "team_reader" ? { ...n, role: "nobody" } : n)),
      want: [{ code: "llm-role", subject: "team_reader" }, { code: "role-without-node", subject: "reader" }],
    },
    {
      name: "a system node whose role nobody has",
      list: [...nodes, sys("team_t_test", "nobody")],
      want: [{ code: "system-role", subject: "team_t_test" }],
    },
    {
      name: "an llm node with no role at all",
      list: nodes.map((n) => (n.id === "team_link_cross" ? { ...n, role: undefined } : n)),
      want: [{ code: "llm-role", subject: "team_link_cross" }],
    },
    {
      name: "an llm node running as a code role",
      list: [...nodes, { id: "team_variance_author", kind: "llm", role: "plan_week", built: true }],
      want: [{ code: "llm-role", subject: "team_variance_author" }],
    },
    {
      name: "a system node running as an LLM role",
      list: nodes.map((n) => (n.id === "team_plan_week" ? { ...n, role: "author_integration" } : n)),
      want: [{ code: "system-role", subject: "team_plan_week" }, { code: "role-without-node", subject: "plan_week" }],
    },
    {
      name: "a role-less system node outside IN_STEP",
      list: [...nodes, sys("team_mean_check")],
      want: [{ code: "system-role-less", subject: "team_mean_check" }],
    },
    {
      name: "a code-role node losing its role (team_intake) leaves intake without a node and itself outside IN_STEP",
      list: nodes.map((n) => (n.id === "team_intake" ? { ...n, role: undefined } : n)),
      want: [{ code: "system-role-less", subject: "team_intake" }, { code: "role-without-node", subject: "intake" }],
    },
    {
      name: "a node with built false",
      list: nodes.map((n) => (n.id === "team_verify" ? { ...n, built: false } : n)),
      want: [{ code: "not-built", subject: "team_verify" }],
    },
    {
      name: "a student node with a role",
      list: nodes.map((n) => (n.id === "team_runde" ? { ...n, role: "grader_micro" } : n)),
      want: [{ code: "student-role", subject: "team_runde" }],
    },
    {
      name: "a node of a kind the map does not render",
      list: [...nodes, { id: "team_regression", kind: "chart", built: true }],
      want: [{ code: "unknown-kind", subject: "team_regression" }],
    },
    {
      name: "a prompt id neither list names",
      list: nodes.map((n) => (n.id === "team_depth" ? { ...n, promptIds: [...(n.promptIds ?? []), "concept_anova_author"] } : n)),
      want: [{ code: "prompt-unknown", subject: "team_depth:concept_anova_author" }],
    },
    {
      name: "a team prompt id no node names (the integrator dropped, its role kept)",
      list: nodes.map((n) => (n.id === "team_integration" ? { ...n, promptIds: (n.promptIds ?? []).filter((id) => id !== "concept_integrator") } : n)),
      want: [{ code: "prompt-unnamed", subject: "concept_integrator" }],
    },
    {
      name: "a ladder key named by a team node is fine (concept_language), an unknown one is not",
      list: nodes.map((n) => (n.id === "team_quick" ? { ...n, promptIds: ["concept_language", "concept_median"] } : n)),
      want: [{ code: "prompt-unknown", subject: "team_quick:concept_median" }, { code: "prompt-unnamed", subject: "concept_quick_author" }],
    },
    {
      name: "two nodes sharing an id",
      list: [...nodes, byId("team_mock_assemble")],
      want: [{ code: "duplicate-id", subject: "team_mock_assemble" }],
    },
    {
      name: "a stale IN_STEP entry (a node gone, a node that gained a role)",
      list: nodes,
      spec: { ...SPEC, inStep: { ...IN_STEP, team_variance: "a node that no longer exists", team_intake: "gained its code role" } },
      want: [{ code: "in-step-stale", subject: "team_variance" }, { code: "in-step-stale", subject: "team_intake" }],
    },
    {
      name: "an IN_STEP list missing a node it should hold",
      list: nodes,
      spec: { ...SPEC, inStep: Object.fromEntries(Object.entries(IN_STEP).filter(([id]) => id !== "team_grade_land")) },
      want: [{ code: "system-role-less", subject: "team_grade_land" }],
    },
  ];
  for (const c of cases) {
    const found = completenessFindings(c.list, c.spec ?? SPEC);
    check(c.name, same(found, c.want), `got ${show(found)} · want ${show(c.want)}`);
  }
}

console.log("edge cases: an empty map, and a map that is only the role nodes");
{
  const empty = completenessFindings([], { ...SPEC, inStep: {} });
  const roles = [...TEAM_ROLES, ...CODE_ROLES];
  check(`an empty map misses all ${roles.length} roles, in TEAM_ROLES then CODE_ROLES order`,
    empty.filter((f) => f.code === "role-without-node").map((f) => f.subject).join(",") === roles.join(","));
  check(`… and all ${CONCEPT_TEAM_PROMPT_IDS.length} team prompt ids, and nothing else`,
    empty.filter((f) => f.code === "prompt-unnamed").length === CONCEPT_TEAM_PROMPT_IDS.length &&
    empty.length === roles.length + CONCEPT_TEAM_PROMPT_IDS.length);
  const withRoles = nodes.filter((n) => n.role !== undefined);
  const lean = completenessFindings(withRoles, SPEC);
  check("dropping the in-step and student nodes leaves every role covered; only IN_STEP turns stale",
    lean.every((f) => f.code === "in-step-stale") && lean.length === Object.keys(IN_STEP).length, show(lean));
}

console.log(failures === 0 ? "\nAll team flow map completeness checks passed." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
