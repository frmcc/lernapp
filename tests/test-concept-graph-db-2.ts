// @suite conceptgraphdb
/**
 * P15 slot G — the module graph's reads (`src/lib/concepts/concept-graph-view.ts`: its edges and the merge proposals),
 * the day's merge lines (`src/lib/concepts/concept-library-taps.ts › dayTaps`), number conflicts and figure taps after a
 * merge, a merge revision's „VL m“ (`src/lib/concepts/concept-lecture-detail.ts › fetchLectureDetail`) and GET/POST
 * /api/concepts/graph by its text. A throwaway SQLite (`tests/team-upload-harness.ts › openWorld`); the merged state is
 * seeded as `concept-merge-store.ts`'s writer leaves it. No model call; statistics only.
 */
// SECTIONS (grep "// §"): §1 the module graph · §2 proposals · §3 the day's merge lines · §4 conflicts and figures after a
// merge · §5 merge revisions · §6 the route's text
import fs from "node:fs";
import type { Prisma } from "@prisma/client";
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const SUBJ = "Statistik II", SUBJ6 = "Statistik III";
const T0 = Date.parse("2026-11-02T09:00:00Z");
const at = (d: number) => new Date(T0 + d * 86_400_000);

async function main() {
  const W = await openWorld("concept-graph-db-2-test");
  const { prisma } = W;
  try {
    // [owner, 2026-10-20] the graph is off in the app (`CONCEPT_POLICY.connections`); this file pins it as it comes back when on
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    // [owner, 2026-11-01] so is his „Stimmt“ on figure facts (`CONCEPT_POLICY.pictureTaps`); the moved figure line below needs it on
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.pictureTaps as { on: boolean }).on = true;
    const V = await import("../src/lib/concepts/concept-graph-view");
    const { dayTaps, uploadConflicts } = await import("../src/lib/concepts/concept-library-taps");
    const { fetchLectureDetail } = await import("../src/lib/concepts/concept-lecture-detail");
    const { proposedMergeCount } = await import("../src/lib/concepts/concept-graph-store");
    const { conflictGroups } = await import("../src/lib/concepts/concept-fact-conflicts");
    const { renderTypedCard, serializeTypedCard, toRenderedFact } = await import("../src/lib/concepts/concept-typed-card");
    const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
    const TODAY = studyDayNumber(at(30));
    const A = await W.mkUser(), B = await W.mkUser(), C = await W.mkUser();

    // lectures: M5 VL 1–5 (one upload each, oldest first), M6 VL 1 (older than all), M7 (the cap), M8 (only merged)
    const LEC: [string, string, number, string, string, Partial<Prisma.ConceptLectureUncheckedCreateInput>?][] = [
      ["L1", A, 0, "Streuungsmaße", "M5"], ["L2", A, 1, "Lagemaße", "M5"], ["L3", A, 2, "Intervalle", "M5"], ["L4", A, 3, "Schätzer", "M5"], ["L5", A, 4, "Zusammenfassung", "M5"],
      ["X1", A, -5, "Regression", "M6", { subjectMain: SUBJ6 }], ["Q1", A, 5, "Tests", "M7", { subjectMain: "Statistik IV" }], ["Z1", A, 6, "Rest", "M8", { subjectMain: "Statistik V" }],
      ["B1", B, 0, "Streuungsmaße", "M5"],
    ];
    for (const [id, userId, d, title, moduleCode, o] of LEC) await prisma.conceptLecture.create({ data: { id, userId, uploadId: `up-${id}`, semester: 1, subjectMain: SUBJ, moduleCode,
      title, lane: "team", status: "ready", buildState: "ready", createdAt: at(d), ...o } });
    for (const l of ["L1", "L5"]) await prisma.conceptSource.create({ data: { id: `S-${l}`, userId: A, uploadId: `up-${l}`, ordinal: 0, name: `${l}.pdf`, mimeType: "application/pdf",
      format: "pdf", pageCount: 12, semester: 1, subjectMain: SUBJ, sha256: l } });
    const subjectOf: Record<string, [string, string]> = { X1: [SUBJ6, "M6"], Q1: ["Statistik IV", "M7"], Z1: ["Statistik V", "M8"] };
    const unit = (id: string, lectureId: string, name: string, o: Partial<Prisma.ConceptUncheckedCreateInput> = {}) => {
      const [subjectMain, moduleCode] = subjectOf[lectureId] ?? [SUBJ, "M5"];
      return prisma.concept.create({ data: { id, userId: lectureId === "B1" ? B : A, lectureId, handle: id, name, semester: 1, subjectMain, moduleCode, rank: "A", card: "{}",
        lane: "team", cardKind: "Definition", buildState: "built", cardRev: 1, ...o } });
    };
    const UNITS: [string, string, string, Partial<Prisma.ConceptUncheckedCreateInput>?][] = [
      ["c-sd", "L1", "Standardabweichung"], ["c-var", "L1", "Varianz"], ["c-mw", "L1", "Mittelwert"], ["c-tt", "L2", "t-Test"], ["c-mod", "L2", "Modus"],
      ["c-iqr", "L2", "Interquartilsabstand"], ["c-lad", "L2", "Spannweite", { lane: "ladder", cardKind: null, buildState: "", cardRev: 0 }],
      ["c-tt2", "L3", "t-Test für unabhängige Stichproben", { buildState: "pending" }], ["c-ki", "L3", "Konfidenzintervall"], ["c-avg", "L3", "Durchschnitt"],
      ["c-var2", "L3", "Stichprobenvarianz"], ["c-ki2", "L4", "Konfidenzintervall (95 %)"], ["c-ki3", "L4", "Vertrauensintervall"], ["c-mod2", "L4", "Modalwert"],
      ["c-sd2", "L5", "Standardabweichung (SD)"], ["c-iqr2", "L5", "IQR"], ["c-mw2", "L5", "Arithmetisches Mittel", { mergedIntoId: "c-mw" }],
      ["c-x", "X1", "Residuum"], ["c-x2", "X1", "Bestimmtheitsmaß"], ["c-z", "Z1", "Median", { mergedIntoId: "c-x" }], ["b-sd", "B1", "Standardabweichung"], ["b-var", "B1", "Varianz"],
    ];
    for (const [id, lectureId, name, o] of UNITS) await unit(id, lectureId, name, o);
    const fact = (id: string, conceptId: string, lectureId: string, page: number, text: string, o: Partial<Prisma.ConceptFactUncheckedCreateInput> = {}) =>
      prisma.conceptFact.create({ data: { id, userId: A, conceptId, lectureId, moduleCode: "M5", sourceId: `S-${lectureId}`, handle: id, type: "definition", facet: "definition",
        subject: text.split(":")[0], value: text, text, anchor: text, page, status: "verified", verifiedBy: "flash", ...o } });
    // target c-sd (cardRev 1) and source c-sd2: what „+{k} neue Fakten“ counts
    const FACTS: [string, string, string, number, string, Partial<Prisma.ConceptFactUncheckedCreateInput>?][] = [
      ["t1", "c-sd", "L1", 2, "Wurzel aus der Varianz", { value: "Wurzel aus der Varianz" }],
      ["t2", "c-sd", "L1", 3, "Für 2, 4, 6 gilt s = 2", { facet: "example", value: "s = 2", revFrom: 2 }],
      ["t3", "c-sd", "L1", 4, "Sie ist nie negativ", { facet: "properties", value: "nie negativ", setId: "set-t" }],
      ["s1", "c-sd2", "L5", 2, "SD ist die Quadratwurzel der Varianz", { value: "Wurzel aus der Varianz" }],
      ["s2", "c-sd2", "L5", 3, "Für 2, 4, 6 gilt s = 2", { facet: "example", value: "s = 2" }],
      ["s3", "c-sd2", "L5", 4, "Sie ist nie negativ", { facet: "properties", value: "nie negativ" }],
      ["s4", "c-sd2", "L5", 5, "Wurzel aus der Varianz", { value: "Wurzel aus der Varianz", setId: "set-s", setPos: 1 }],
      ["s5", "c-sd2", "L5", 6, "Sie hat die Einheit der Daten", { facet: "units", setId: "set-s", setPos: 2 }],
      ["s6", "c-sd2", "L5", 7, "Sie reagiert auf Ausreißer", { facet: "threats", status: "unverified" }],
      ["s7", "c-sd2", "L5", 8, "Sie wächst mit der Streuung", { facet: "logic", status: "anchored", match: "fuzzy" }],
      ["s8", "c-sd2", "L5", 9, "Sie ist robust", { facet: "limits", status: "dropped" }],
      ["w1", "c-tt2", "L3", 2, "Zwei Gruppen werden verglichen", { facet: "purpose" }],
    ];
    for (const [id, conceptId, lectureId, page, text, o] of FACTS) await fact(id, conceptId, lectureId, page, text, o);
    type EX = Partial<Prisma.ConceptEdgeUncheckedCreateInput>;
    const edge = (id: string, fromId: string, toId: string, type: string, status: string, d: number, o: EX = {}) => prisma.conceptEdge.create({ data: {
      id, userId: A, fromId, toId, type, status, basis: "source", origin: "linker", fromModule: "M5", toModule: "M5", createdAt: at(d), ...o } });
    // proposals, inserted out of order (P8 first): offerable P1, P6, P7, P8; waiting P2 (pending), P4 (ladder card), P3 (an accepted end), P9 (a merged end)
    for (const [id, from, to, type, d, o] of [
      ["P8", "c-iqr2", "c-iqr", "SAME_AS", 14], ["P1", "c-sd2", "c-sd", "SAME_AS", 10, { why: "Gleicher Begriff in VL 5", basis: "name", origin: "reader" }],
      ["P2", "c-tt2", "c-tt", "EXTENDS", 11], ["P6", "c-var2", "c-x", "SAME_AS", 12, { toModule: "M6" }], ["P7", "c-mod2", "c-mod", "SAME_AS", 13],
      ["P3", "c-ki2", "c-ki", "SAME_AS", 15], ["P4", "c-var", "c-lad", "SAME_AS", 16], ["P9", "c-mw2", "c-avg", "SAME_AS", 17],
    ] as [string, string, string, string, number, EX?][]) await edge(id, from, to, type, "proposed", d, o);
    // edges of the graph: listed ones and hidden ones
    for (const [id, from, to, type, status, d, o] of [
      ["e-conf", "c-sd", "c-var", "CONFUSED_WITH", "active", 20, { feature: "Wurzel statt Quadrat", factIds: js(["t1", "s1"]) }],
      ["e-rival", "c-ki", "c-tt", "RIVAL_OF", "active", 21, { basis: "reasoning", prediction: "Das Intervall schätzt, der Test entscheidet", feature: "Schätzen" }],
      ["e-rival2", "c-mod", "c-tt", "RIVAL_OF", "active", 22, { basis: "reasoning", feature: "Lage statt Entscheidung", why: "x" }],
      ["e-evid", "c-ki", "c-sd", "EVIDENCE_FOR", "proposed", 23, { basis: "reasoning", why: "Die Breite hängt an s" }],
      ["e-dep", "c-ki", "c-var", "DEPENDS_ON", "active", 24, { basis: "builder", factIds: js(["gone-fact"]) }],
      ["e-uses", "c-tt", "c-sd", "USES_METHOD", "active", 25, { basis: "name" }],
      ["e-merging", "c-ki", "c-ki3", "SAME_AS", "accepted", 26, { decidedAt: at(26) }],
      ["e-x", "c-x", "c-var", "EXPLAINS", "active", 27, { fromModule: "M6", why: "Residuen streuen" }],
      ["h-rej", "c-mod", "c-var", "DEPENDS_ON", "rejected", 28], ["h-rem", "c-iqr", "c-var", "EXPLAINS", "removed", 28],
      ["h-app", "c-mw2", "c-mw", "SAME_AS", "applied", 28], ["h-gone", "c-mw2", "c-var", "CONFUSED_WITH", "active", 28],
      ["h-m6", "c-x", "c-x2", "EXPLAINS", "active", 28, { fromModule: "M6", toModule: "M6" }],
    ] as [string, string, string, string, string, number, EX?][]) await edge(id, from, to, type, status, d, o);
    await prisma.conceptEdge.create({ data: { id: "b-conf", userId: B, fromId: "b-sd", toId: "b-var", type: "CONFUSED_WITH", status: "active", basis: "source", origin: "linker",
      fromModule: "M5", toModule: "M5" } });

    // §1 the module graph
    console.log("§1 the module graph");
    const g5 = await V.fetchModuleGraph(A, "M5");
    const lineOf = (e: NonNullable<typeof g5>["edges"][number]) => `${e.id}:${e.state ?? "-"}:${e.basis}:${e.note}`;
    check("edges: active, proposed and merging ones with an end in M5, both ends unmerged, by EDGE_PRIORITY then age",
      js(g5?.edges.map(lineOf)) === js(["e-merging:merging:source:", "e-conf:-:source:Wurzel statt Quadrat", "e-rival:-:reasoning:Das Intervall schätzt, der Test entscheidet",
        "e-rival2:-:reasoning:Lage statt Entscheidung", "e-evid:proposed:reasoning:Die Breite hängt an s", "e-dep:-:source:", "e-uses:-:reasoning:", "e-x:-:source:Residuen streuen"]),
      g5?.edges.map(lineOf));
    const conf = g5?.edges.find((e) => e.id === "e-conf"), ex = g5?.edges.find((e) => e.id === "e-x");
    check("nodes and the first cited fact's slide; none when it is gone",
      js(conf?.from) === js({ conceptId: "c-sd", name: "Standardabweichung", moduleCode: "M5", lectureNo: 1 }) && conf?.type === "CONFUSED_WITH"
      && js(conf?.source) === js({ lectureId: "L1", lectureNo: 1, lectureTitle: "Streuungsmaße", moduleCode: "M5", moduleName: SUBJ, sourceId: "S-L1", page: 2,
        anchor: "Wurzel aus der Varianz", anchorKind: "text" })
      && g5?.edges.find((e) => e.id === "e-dep")?.source === null && js(ex?.from) === js({ conceptId: "c-x", name: "Residuum", moduleCode: "M6", lectureNo: 1 }), [conf, ex]);
    check("hidden: rejected, removed, applied, a merged end, another module's own edge, a proposal, another user's",
      !g5?.edges.some((e) => /^(h-|P|b-)/.test(e.id)) && !("state" in (conf ?? {})));
    const g6 = await V.fetchModuleGraph(A, "M6");
    check("M6: its own edge and the cross-module one; the cross-module proposal too",
      js(g6?.edges.map((e) => e.id)) === js(["e-x", "h-m6"]) && js(g6?.proposals.map((p) => p.id)) === js(["P6"]), g6);
    const gB = await V.fetchModuleGraph(B, "M5");
    check("tenancy: his graph only; unknown, foreign and merged-only codes → null",
      js(gB?.edges.map((e) => e.id)) === js(["b-conf"]) && js(gB?.proposals) === "[]" && (await V.fetchModuleGraph(A, "M9")) === null
      && (await V.fetchModuleGraph(C, "M5")) === null && (await V.fetchModuleGraph(A, "M8")) === null && (await V.fetchModuleGraph(B, "M6")) === null);
    // the cap: 16 nodes in M7, 205 EXPLAINS (oldest first), then 2 CONFUSED_WITH and an EVIDENCE_AGAINST, created last
    for (let i = 0; i < 16; i++) await unit(`q${String(i).padStart(2, "0")}`, "Q1", `Kennwert ${i}`);
    const q = (i: number) => `q${String(i).padStart(2, "0")}`;
    const pairs = Array.from({ length: 16 }, (_, i) => Array.from({ length: 16 }, (_, j) => [i, j])).flat().filter(([i, j]) => i !== j).slice(0, 205);
    for (const [k, [i, j]] of pairs.entries()) await edge(`x${String(k).padStart(3, "0")}`, q(i), q(j), "EXPLAINS", "active", 30 + k / 1000, { fromModule: "M7", toModule: "M7" });
    for (const [id, from, to, type] of [["y1", "q00", "q01", "CONFUSED_WITH"], ["y2", "q02", "q03", "CONFUSED_WITH"], ["y3", "q04", "q05", "EVIDENCE_AGAINST"]]) {
      await edge(id, from, to, type, "active", 40, { fromModule: "M7", toModule: "M7" });
    }
    const g7 = await V.fetchModuleGraph(A, "M7");
    const ids7 = g7?.edges.map((e) => e.id) ?? [];
    check(`at most ${V.GRAPH_EDGES_MAX} edges: the most valuable first, then the oldest; the newest EXPLAINS cut`,
      V.GRAPH_EDGES_MAX === 200 && ids7.length === 200 && js(ids7.slice(0, 4)) === js(["y1", "y2", "y3", "x000"]) && ids7[199] === "x196" && !ids7.includes("x197")
      && !ids7.includes("x204"), ids7.slice(-3));

    // §2 proposals
    console.log("§2 proposals");
    const pline = (p: NonNullable<typeof g5>["proposals"][number]) => `${p.id}:${p.kind}:${p.a.conceptId}>${p.b.conceptId}:${p.waiting ?? "-"}:${p.newFacts}`;
    check("the badge's set, oldest first: a = the older end, b = the other; waiting build | merge; new facts only when offerable",
      js(g5?.proposals.map(pline)) === js(["P1:same_as:c-sd>c-sd2:-:4", "P2:extends:c-tt>c-tt2:build:0", "P6:same_as:c-x>c-var2:-:0", "P7:same_as:c-mod>c-mod2:-:0",
        "P8:same_as:c-iqr>c-iqr2:-:0", "P3:same_as:c-ki>c-ki2:merge:0", "P4:same_as:c-var>c-lad:build:0", "P9:same_as:c-avg>c-mw2:merge:0"])
      && g5?.proposals.length === await proposedMergeCount(A, "M5"), g5?.proposals.map(pline));
    const p1 = g5?.proposals[0];
    check("P1: nodes with their „VL n“, the why, no conflicts, no waiting key",
      js(p1) === js({ id: "P1", kind: "same_as", a: { conceptId: "c-sd", name: "Standardabweichung", moduleCode: "M5", lectureNo: 1 },
        b: { conceptId: "c-sd2", name: "Standardabweichung (SD)", moduleCode: "M5", lectureNo: 5 }, note: "Gleicher Begriff in VL 5", newFacts: 4, conflicts: [] }), p1);
    // 4 = s2 (its twin t2 is above the target's cardRev), s3 (its twin t3 is a list member), s4 + s5 (members are never compared)
    const nf = async () => (await V.fetchModuleGraph(A, "M5"))?.proposals[0].newFacts;
    const turns: [string, Prisma.ConceptFactUncheckedUpdateInput, Prisma.ConceptFactUncheckedUpdateInput, number][] = [
      ["t2", { revFrom: 1 }, { revFrom: 2 }, 3], ["t3", { setId: null }, { setId: "set-t" }, 3], ["s6", { status: "verified" }, { status: "unverified" }, 5],
      ["s7", { match: "exact" }, { match: "fuzzy" }, 5], ["s4", { setId: null }, { setId: "set-s" }, 3], ["t1", { status: "unverified" }, { status: "verified" }, 5],
    ];
    const seen: number[] = [];
    for (const [id, turn, back] of turns) {
      await prisma.conceptFact.update({ where: { id }, data: turn });
      seen.push((await nf()) ?? -1);
      await prisma.conceptFact.update({ where: { id }, data: back });
    }
    check("counter-cases: t2 on the card, t3 loose, s6 verified, s7 exact, s4 loose, t1 not taught", js(seen) === js(turns.map((t) => t[3])) && (await nf()) === 4, seen);

    // §3 the day's merge lines
    console.log("§3 the day's merge lines");
    const taps = await V.mergeTapViews(A);
    check(`≤ ${V.MERGE_TAPS_MAX} offerable, oldest first (waiting P2 out though older than P6), the rest counted`,
      V.MERGE_TAPS_MAX === 3 && js(taps.merges.map((m) => m.proposalId)) === js(["P1", "P6", "P7"]) && taps.more === 1, taps);
    check("a line: target first with its VL, the target's module code, key and name",
      js(taps.merges[0]) === js({ proposalId: "P1", a: "Standardabweichung", b: "Standardabweichung (SD)", lectureA: 1, lectureB: 5, moduleCode: "M5", moduleKey: `1|${SUBJ}`, moduleName: SUBJ })
      && js(taps.merges[1]) === js({ proposalId: "P6", a: "Residuum", b: "Stichprobenvarianz", lectureA: 1, lectureB: 3, moduleCode: "M6", moduleKey: `1|${SUBJ6}`, moduleName: SUBJ6 }),
      taps.merges);
    const day = await dayTaps(A, TODAY);
    check("day taps: merges and mergesMore", js(day.merges) === js(taps.merges) && day.mergesMore === 1);
    const empty = await dayTaps(C, TODAY);
    check("an empty day keeps P13's shape (no mergesMore key)", js(empty) === js({ figures: [], merges: [], kern: [], conflicts: [] }));
    await prisma.conceptEdge.update({ where: { id: "P7" }, data: { status: "rejected", decidedAt: at(29) } });
    const after = await dayTaps(A, TODAY);
    check("„Getrennt lassen“ drops it; mergesMore only when > 0", js(after.merges.map((m) => m.proposalId)) === js(["P1", "P6", "P8"]) && !("mergesMore" in after)
      && (await V.mergeTapViews(A)).more === 0, after.merges);
    await prisma.conceptEdge.create({ data: { id: "b-P", userId: B, fromId: "b-var", toId: "b-sd", type: "SAME_AS", status: "proposed", basis: "name", origin: "reader",
      fromModule: "M5", toModule: "M5" } });
    check("tenancy: his own lines only", js((await V.mergeTapViews(B)).merges.map((m) => m.proposalId)) === js(["b-P"])
      && !(await V.mergeTapViews(A)).merges.some((m) => m.proposalId === "b-P"));

    // §4 conflicts and figures after a merge: c-mw2 (VL 5) merged into c-mw (VL 1)
    console.log("§4 conflicts and figures after a merge");
    const CF = (others: string[], o: Partial<Prisma.ConceptFactUncheckedCreateInput> = {}) => ({ status: "conflicted", note: others.map((x) => `conflict_of:${x}`).join(","), ...o });
    for (const [id, conceptId, lectureId, page, text, o] of [
      ["k-t", "c-mw", "L1", 4, "Stichprobengröße: n ≥ 30", CF(["k-s"])], ["k-s", "c-mw", "L5", 7, "Stichprobengröße: n ≥ 50", CF(["k-t"])],
      ["q1", "c-mw", "L5", 2, "Normalapproximation: ab n = 30", CF(["qr"])], ["q2", "c-mw", "L5", 3, "Normalapproximation: ab n = 50", CF(["qr"])],
      ["qr", "c-mw2", "L5", 1, "Normalapproximation: ab n = 100", { status: "retired", note: "conflict_of:q1,conflict_of:q2" }],
      ["fig-m", "c-mw", "L5", 9, "Die Dichte ist symmetrisch", { status: "figure_pending", anchorKind: "figure", match: "figure" }],
      ["r2", "c-tt", "L2", 5, "Freiheitsgrade: n − 1", { status: "retired", note: "conflict_of:x3" }],
      ["x3", "c-ki", "L3", 6, "Niveau: 95 %", CF(["y3"])], ["y3", "c-ki", "L3", 8, "Niveau: 99 %", CF(["x3"])],
    ] as [string, string, string, number, string, Partial<Prisma.ConceptFactUncheckedCreateInput>][]) await fact(id, conceptId, lectureId, page, text, o);
    // a side: the lecture listing it (its unit's), its own lecture where that differs (VIS15-4), its VL and file, page, anchor
    const side = (factId: string, own: string, lectureNo: number, page: number, anchor: string, unitLecture = "L1") =>
      ({ factId, lectureId: unitLecture, ...(own !== unitLecture ? { slideLectureId: own } : {}), lectureNo, sourceId: `S-${own}`, page, anchor });
    const Q = { id: "q1", moduleCode: "M5", moduleName: SUBJ, lectureId: "L1", lectureNo: 5, subject: "Normalapproximation",
      sides: [side("q1", "L5", 5, 2, "Normalapproximation: ab n = 30"), side("q2", "L5", 5, 3, "Normalapproximation: ab n = 50")] };
    const K = { id: "k-s", moduleCode: "M5", moduleName: SUBJ, lectureId: "L1", lectureNo: 1, subject: "Stichprobengröße",
      sides: [side("k-t", "L1", 1, 4, "Stichprobengröße: n ≥ 30"), side("k-s", "L5", 5, 7, "Stichprobengröße: n ≥ 50")] };
    const X = { id: "x3", moduleCode: "M5", moduleName: SUBJ, lectureId: "L3", lectureNo: 3, subject: "Niveau",
      sides: [side("x3", "L3", 3, 6, "Niveau: 95 %", "L3"), side("y3", "L3", 3, 8, "Niveau: 99 %", "L3")] };
    const day4 = await dayTaps(A, TODAY);
    check("day: a merge conflict is one group, the moved side its own VL 5; a moved fact's old conflict stays one group",
      js(day4.conflicts) === js([Q, K, X]), day4.conflicts);
    check("counter-case: over its unit's upload alone the old conflict splits (the partner read keeps it whole)",
      js(conflictGroups([{ id: "q1", status: "conflicted", note: "conflict_of:qr" }, { id: "q2", status: "conflicted", note: "conflict_of:qr" }])) === js([["q1"], ["q2"]]));
    const [d1, d5, d2, d3] = await Promise.all(["L1", "L5", "L2", "L3"].map((l) => fetchLectureDetail(A, l, at(30))));
    check("either lecture's detail lists both groups, as the day does", js(d1?.conflicts) === js([Q, K]) && js(d5?.conflicts) === js([Q, K]), [d1?.conflicts, d5?.conflicts]);
    check("a group reached only through a decided side elsewhere stays out (L2); its own lecture lists it (L3)",
      js(d2?.conflicts) === "[]" && js(d3?.conflicts) === js([X]) && js(await uploadConflicts(A, "up-L4", 1)) === "[]", [d2?.conflicts, d3?.conflicts]);
    check("a moved figure fact: its unit's lecture opens, its own VL and page name the slide",
      js(day4.figures) === js([{ factId: "fig-m", lectureId: "L1", lectureNo: 5, moduleCode: "M5", page: 9, text: "Die Dichte ist symmetrisch", anchorKind: "figure" }])
      && d1?.figures.some((f) => f.factId === "fig-m") === true && !d5?.figures.some((f) => f.factId === "fig-m"), day4.figures);

    // §5 merge revisions
    console.log("§5 merge revisions");
    const revise = async (conceptId: string, rev: number, reason: string, note: string) => {
      const c = await prisma.concept.findUniqueOrThrow({ where: { id: conceptId } });
      const own = (await prisma.conceptFact.findMany({ where: { conceptId } })).map(toRenderedFact);
      const card = renderTypedCard({ id: c.id, name: c.name, kind: "Definition", tier: "T1", kern: false }, own, [], [], null, rev);
      await prisma.conceptCardRevision.create({ data: { userId: A, conceptId, rev, cardKind: card.kind, card: serializeTypedCard(card), reason, sourceId: "S-L1", note, createdAt: at(rev) } });
    };
    await revise("c-mw", 1, "build", "");
    await revise("c-mw", 2, "merge", "merged_from:c-mw2");
    await revise("c-var", 1, "build", "");
    await revise("c-var", 2, "merge", "merged_from:not-there");
    await revise("c-var", 3, "fix", "merged_from:c-mw2");
    const d1r = await fetchLectureDetail(A, "L1", at(30));
    const revs = (id: string) => d1r?.concepts.find((c) => c.id === id)?.revisions.map((r) => [r.rev, r.reason, r.lectureNo]);
    check("a merge revision names the merged unit's lecture („VL 5“, a merged concept)", js(revs("c-mw")) === js([[2, "merge", 5], [1, "build", 1]]), revs("c-mw"));
    check("counter-cases: a merged unit gone → its source's upload; another reason → as before",
      js(revs("c-var")) === js([[3, "fix", 1], [2, "merge", 1], [1, "build", 1]]), revs("c-var"));

    // §6 the route's text
    console.log("§6 GET/POST /api/concepts/graph");
    const route = fs.readFileSync(new URL("../src/app/api/concepts/graph/route.ts", import.meta.url), "utf8");
    const i = (needle: string) => route.indexOf(needle);
    const order = (...needles: string[]) => needles.every((n, k) => i(n) >= 0 && (k === 0 || i(needles[k - 1]) < i(n)));
    check("force-dynamic, GET and POST", route.startsWith('export const dynamic = "force-dynamic";') && i("export async function GET(req: NextRequest)") > 0
      && i("export async function POST(req: NextRequest)") > 0);
    check("the gate: 401 → 403 (grant) → 409 {error:\"engine\"}; no credit gate",
      order("{ status: 401 }", "!access.concepts", "{ status: 403 }", 'access.conceptEngine !== "team"', '{ error: "engine" }, { status: 409 }')
      && i("402") < 0 && i("canAffordModules") < 0 && i("assertCredits") < 0);
    check("GET: ?module= trimmed, 1–64 → else 400 {error:\"module\"}; unknown → 404 {error:\"module\"}",
      order('(req.nextUrl.searchParams.get("module") ?? "").trim()', "if (!moduleCode || moduleCode.length > MODULE_PARAM_MAX) {", '{ error: "module" }, { status: 400 }')
      && route.includes("const MODULE_PARAM_MAX = 64;") && route.includes('if (!graph) return NextResponse.json({ error: "module" }, { status: 404 });'));
    check("POST: shape 400 → the store → missing 404 {error:\"edge\"} → state 409 {error:\"state\"} → the module graph",
      order("graphRequestOf(await req.json().catch(() => null))", "{ error: GRAPH_SHAPE }, { status: 400 }", 'request.action === "remove_edge" ? await removeEdge(g.userId, request.edgeId, now)',
        'request.action === "merge" ? await acceptMerge(g.userId, request.proposalId, now)', ": await rejectMerge(g.userId, request.proposalId, now);",
        'if (res.status === "missing") return NextResponse.json({ error: "edge" }, { status: 404 });', 'if (res.status === "state") return NextResponse.json({ error: "state" }, { status: 409 });',
        "return await graphResponse(g.userId, res.moduleCode);"));
    check("the kick only when a merge enqueued, inside after(), reason \"tap\", errors logged",
      /if \("enqueued" in res && res\.enqueued\) \{[\s\S]*?after\(async \(\) => \{\s*try \{\s*await startDrainIfIdle\(g\.userId, "tap", origin\);/.test(route)
      && route.includes('console.error("[concepts/graph] kick failed:", err);') && (route.match(/startDrainIfIdle\(/g) ?? []).length === 1);
    check("private, no-store; 500 with fixed texts, never the error's message",
      route.includes('const NO_STORE = { "Cache-Control": "private, no-store" };') && route.includes("return NextResponse.json(graph, { headers: NO_STORE });")
      && route.includes('{ error: "Failed to load the module graph" }, { status: 500 }') && route.includes('{ error: "Failed to save the decision" }, { status: 500 }')
      && !route.includes("err.message") && !route.includes("kickIfStale"));
  } finally {
    W.close();
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptgraphdb (test-concept-graph-db-2.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
