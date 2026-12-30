// @suite conceptknowstore
/**
 * Konzept-Lernen team engine, P9h decision 2 (rule (d)): a fact read from a picture is core only by its TYPE.
 * A file of `npm run test:conceptknowstore`: pure readers first, then the card commit on a throwaway SQLite database
 * (`prisma db push`, no dotenv, no Turso, no model call). Statistics only (root rule 12): the run-6 miss in statistics is
 * a Varianzanalyse Kern whose core became a results-table cell read from a picture („Varianzanalyse: F, df, p“, a
 * criterion filed under a core facet), as Anämien's became the p52 lab cell — a core item that cannot pass.
 *
 * Pinned, each case beside the one the rule rejects, so every check fails with the rule reverted:
 *   §1 the rule (`concept-facts.ts › isCoreFactOf`, `› PICTURE_CORE_TYPES`, `› pictureRead`): from a picture a definition,
 *      an assumption and a formula are core, a criterion, a property or a number under the same core facet are not (no
 *      facet exemption); from the text layer they are.
 *   §2 the builder reduce (`concept-build-reduce.ts › reduceBuild`, `› recore`): a transcript formula is core on T1; the
 *      transcript cell keeps its asked tier (no T1 forcing) and a check that drops it asks no repair, where its text-layer
 *      twin is forced to T1 and asks the Kern's repair; a transcript property filed under definition is no core; on the
 *      figure path the same; a set member released from its set is re-cored only from the text layer.
 *   §3 the stored readers: `team-code-roles.ts › isCoreFact` (the settle, the verifier-drop repair, the first questions),
 *      `concept-fact-rows.ts › hasCoreToAsk`, `› soleCoreFactOf`, `concept-kern-repair.ts › kernCoreGaps` (a Kern left with
 *      the cell is a gap, a figure-pending cell no core he may confirm; [review P9H-COR-2] a T1 set he cannot recall by name
 *      closes none), `concept-settle-rank.ts › fillsCore`. The other paths of a picture read: tests/test-concept-core-paths-p9h.ts.
 *   §4 the settle (`team-knowledge-settle.ts › settleInputOf` → `concept-settle.ts › settleTiers`, `concept-settle-members.ts
 *      › readersOf`): the transcript formula and definition line are the Kerns' cores on top; the cell and the property line
 *      rank as plain facts — on the text layer the cell is on top and the property line rides the core row.
 *   §5 the card commit (`concept-fact-store.ts › commitCardRevision` → `concept-row-reconcile.ts › kernCoreReady`, which reads
 *      each fact's anchorKind): the cell's Kern gets no core row, its text twin's Kern gets one; a transcript definition is
 *      its Kern's only core fact beside a transcript property under definition.
 */
// SECTIONS (grep "  // §"):
//   §1 The rule · §2 The builder reduce · §3 The stored readers · §4 The settle · §5 The card commit
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { CardKind } from "../src/lib/concepts/concept-facts";
import type { BuiltFact, KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import type { UploadState } from "../src/lib/team/team-code-roles";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The slide lines: a formula, the results-table cell, a definition and a property filed under definition. */
const FORMULA = "F = MQ zwischen / MQ innerhalb";
const CELL = "Varianzanalyse: F, df, p";
const ETA_DEF = "Eta-Quadrat: Anteil erklärter Varianz";
const ETA_PROP = "Eta-Quadrat: ab 0,14 groß";
const LINES = [FORMULA, CELL, ETA_DEF, ETA_PROP];

async function main() {
  // The database first: `team-code-roles.ts`, `team-knowledge-settle.ts` and the fact store load src/lib/db.ts, which picks its
  // adapter at load.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-core-p9h-"));
  const dbUrl = `file:${path.join(dir, "core.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  try {
    const { PICTURE_CORE_TYPES, isCoreFactOf, pictureRead } = await import("../src/lib/concepts/concept-facts");
    const { reduceBuild } = await import("../src/lib/concepts/concept-build-reduce");
    const { applyTranscripts, nameLexicon } = await import("../src/lib/concepts/concept-anchor");
    const { hasCoreToAsk, soleCoreFactOf } = await import("../src/lib/concepts/concept-fact-rows");
    const { kernCoreGaps } = await import("../src/lib/concepts/concept-kern-repair");
    const { fillsCore } = await import("../src/lib/concepts/concept-settle-rank");
    const { settleTiers } = await import("../src/lib/concepts/concept-settle");
    const { isCoreFact } = await import("../src/lib/team/team-code-roles");
    const { settleInputOf } = await import("../src/lib/team/team-knowledge-settle");
    const { commitCardRevision } = await import("../src/lib/concepts/concept-fact-store");
    const { prisma } = await import("../src/lib/db");
    const { fr, reply, slide, unit, ctxOf } = await import("./concept-settle-fixtures");

    // §1 The rule
    console.log("the rule: from a picture only a definition, an assumption or a formula is core");
    {
      const at = (kind: CardKind, facet: string, type: string, picture: boolean) => isCoreFactOf(kind, { facet, type, setMember: false, pictureRead: picture });
      check("PICTURE_CORE_TYPES (definition, assumption, formula) and pictureRead (a transcript line or the figure path, never the text layer or a table row)",
        eq([...PICTURE_CORE_TYPES].sort(), ["assumption", "definition", "formula"]) && pictureRead("image") && pictureRead("figure")
        && !pictureRead("text") && !pictureRead("table_row") && !pictureRead(null) && !pictureRead(undefined) && !at("Procedure", "when", "criterion", true));
      check("isCoreFactOf from a picture: a formula, a definition and an assumption of a core facet are core; a criterion, a number and a property under the same core facets are not",
        at("Procedure", "formula", "formula", true) && at("Construct", "definition", "definition", true) && at("Theory", "claim", "assumption", true)
        && !at("Procedure", "when", "criterion", true) && !at("Procedure", "formula", "number", true) && !at("Construct", "definition", "property", true)
        && !at("Theory", "claim", "property", true));
      check("…the flag alone decides: the same criterion and property are core from the text layer (and without the flag), not from a picture; the older rules still bind",
        at("Procedure", "when", "criterion", false) && at("Construct", "definition", "property", false) && isCoreFactOf("Procedure", { facet: "when", type: "criterion", setMember: false })
        && !at("Procedure", "when", "criterion", true) && !at("Construct", "definition", "property", true)
        && !isCoreFactOf("Construct", { facet: "definition", type: "definition", setMember: true, pictureRead: true })
        && !isCoreFactOf("Construct", { facet: "definition", type: "definition", setMember: false, outline: true, pictureRead: true }) && !at("Construct", "definition", "example", true));
    }

    // §2 The builder reduce
    console.log("the builder reduce: a transcript cell is no core, its text-layer twin is");
    const picturePages = applyTranscripts([slide(7, "Varianzanalyse", [], { bodySparse: true, pictureBody: true })], [{ sourceId: "S", page: 7, lines: LINES }]);
    const textPages = [slide(7, "Varianzanalyse", LINES)];
    const units = [unit("u-anova", "U1", "Varianzanalyse", "Procedure", 7, { kern: true, tier: "T1", emphasis: 3 }),
      unit("u-eta", "U2", "Eta-Quadrat", "Construct", 7, { kern: true, tier: "T1", emphasis: 2 })];
    const build = (pages: KnowledgePage[], facts: Parameters<typeof reply>[0], extra: Parameters<typeof reply>[1] = {}) => {
      const r = reduceBuild(reply(facts, extra), ctxOf({ units, pages, names: nameLexicon(pages) }));
      return { r, f: (key: string) => r.facts.find((x) => x.key === key) as BuiltFact };
    };
    {
      // Every builder TIER is T2: a core fact is forced to T1, any other keeps T2.
      const facts = [
        fr("F1", "U1", "formula", "formula", "F", "=", "MQ zwischen / MQ innerhalb", 7, FORMULA, { tier: "T2" }),
        fr("F2", "U1", "when", "criterion", "Varianzanalyse", ":", "F, df, p", 7, CELL, { tier: "T2" }),
        fr("F3", "U2", "definition", "definition", "Eta-Quadrat", ":", "Anteil erklärter Varianz", 7, ETA_DEF, { tier: "T2" }),
        fr("F4", "U2", "definition", "property", "Eta-Quadrat", ":", "ab 0,14 groß", 7, ETA_PROP, { tier: "T2" }),
        // A number the anchor does not print: the slot check drops it (number_missing; since 2026-11-06 a missing word only marks risk).
        fr("F5", "U1", "when", "criterion", "Varianzanalyse", ":", "F, df (2, 27), p", 7, CELL, { tier: "T2" }),
      ];
      const pic = build(picturePages, facts), txt = build(textPages, facts);
      const shape = (b: typeof pic) => b.r.facts.map((x) => [x.key, x.status, x.note, x.anchorKind, x.core, x.draft.tier]);
      check("a transcript formula of a Kern is core on T1; the transcript cell „Varianzanalyse: F, df, p“ under the core facet when keeps its asked T2 (no T1 forcing)",
        pic.f("F1").anchorKind === "image" && pic.f("F1").core && pic.f("F1").draft.tier === "T1"
        && pic.f("F2").anchorKind === "image" && pic.f("F2").status === "anchored" && !pic.f("F2").core && pic.f("F2").draft.tier === "T2", shape(pic));
      check("…on the text layer the same cell is core and forced to T1", txt.f("F2").anchorKind === "text" && txt.f("F2").core && txt.f("F2").draft.tier === "T1"
        && !pic.f("F2").core, shape(txt));
      check("a check that drops the transcript cell asks no repair; the text-layer twin's drop asks the Kern's one repair",
        pic.f("F5").status === "dropped" && pic.f("F5").anchorKind === "image" && !pic.f("F5").core && pic.r.repairUnits.length === 0
        && txt.f("F5").status === "dropped" && txt.f("F5").core && eq(txt.r.repairUnits, [{ unitId: "u-anova", factKeys: ["F5"] }]), [shape(pic), pic.r.repairUnits, txt.r.repairUnits]);
      check("a transcript property filed under definition is no core (asked T2) beside the transcript definition, which is (T1); from the text layer both are",
        pic.f("F3").core && pic.f("F3").draft.tier === "T1" && !pic.f("F4").core && pic.f("F4").draft.tier === "T2" && pic.f("F4").anchorKind === "image"
        && txt.f("F4").core && txt.f("F4").draft.tier === "T1", [shape(pic), shape(txt)]);

      // The figure path (a figure anchor: his tap first): the same TYPE rule.
      const fig = build(textPages, [
        fr("F8", "U1", "when", "criterion", "Varianzanalyse", ":", "F, df, p", 7, "[Abbildung S. 7: Tabelle Varianzanalyse F df p]", { tier: "T2" }),
        fr("F9", "U1", "formula", "formula", "F", "=", "MQ zwischen / MQ innerhalb", 7, "[Abbildung S. 7: F = MQ zwischen / MQ innerhalb]", { tier: "T2" }),
      ]);
      check("on the figure path (a figure anchor, his tap first) the cell is no core either and keeps T2; the formula is core on T1",
        fig.f("F8").anchorKind === "figure" && fig.f("F8").status === "figure_pending" && !fig.f("F8").core && fig.f("F8").draft.tier === "T2"
        && fig.f("F9").anchorKind === "figure" && fig.f("F9").core && fig.f("F9").draft.tier === "T1", shape(fig));

      // `recore`: a member its set releases (the other member has no SUBJECT) is re-cored only from the text layer.
      const members = [fr("F6", "U1", "when", "criterion", "Varianzanalyse", ":", "F, df, p", 7, CELL, { tier: "T2", set: "S1" }),
        fr("F7", "U1", "worked_example", "example", "-", ":", "F(2, 27) = 4,1", 7, "F(2, 27) = 4,1", { tier: "T2", set: "S1" })];
      const sets = { sets: [{ key: "S1", unit: "U1", name: "Bericht", ordered: "no", size: "2", tier: "T2" }] };
      const rp = build(picturePages, members, sets), rt = build(textPages, members, sets);
      check("recore: the transcript cell released from its set stays no core at T2; the text-layer cell released the same way becomes core on T1",
        rp.f("F7").status === "dropped" && rp.f("F6").draft.setKey === null && !rp.f("F6").core && rp.f("F6").draft.tier === "T2" && rp.f("F6").anchorKind === "image"
        && rt.f("F6").draft.setKey === null && rt.f("F6").core && rt.f("F6").draft.tier === "T1", [shape(rp), shape(rt)]);
    }

    // §3 The stored readers
    console.log("the stored readers: isCoreFact, hasCoreToAsk, soleCoreFactOf, kernCoreGaps, fillsCore");
    {
      const pages = new Map([["S|7", { title: "Varianzanalyse", text: ["Varianzanalyse", ...LINES].join("\n") }], ["S|9", { title: "Varianzanalyse (Grafik)", text: "Varianzanalyse (Grafik)" }]]);
      const row = (id: string, o: { facet: string; type: string; subject: string; value: string; anchor: string; anchorKind: string; status?: string; page?: number; setId?: string | null }) => ({
        id, conceptId: "anova", sourceId: "S", page: o.page ?? 7, facet: o.facet, type: o.type, setId: o.setId ?? null, subject: o.subject, value: o.value, anchor: o.anchor,
        anchorKind: o.anchorKind, status: o.status ?? "verified", muted: false,
      });
      const cell = (id: string, anchorKind: string, o: { status?: string; page?: number } = {}) =>
        row(id, { facet: "when", type: "criterion", subject: "Varianzanalyse", value: "F, df, p", anchor: CELL, anchorKind, ...o });
      const formula = (id: string, anchorKind: string, o: { status?: string; page?: number } = {}) =>
        row(id, { facet: "formula", type: "formula", subject: "F", value: "MQ zwischen / MQ innerhalb", anchor: FORMULA, anchorKind, ...o });
      const cellImg = cell("c-img", "image"), cellTxt = cell("c-txt", "text"), cellFig = cell("c-fig", "figure", { status: "figure_pending", page: 9 });
      const formulaImg = formula("f-img", "image"), formulaFig = formula("f-fig", "figure", { status: "figure_pending", page: 9 });
      const anova = { kern: true, kind: "Procedure" as CardKind };
      check("isCoreFact: a Kern's stored transcript cell and its figure-path cell are no core; the text-layer twin and the transcript and figure formula are",
        !isCoreFact(anova, cellImg, pages.get("S|7")) && !isCoreFact(anova, cellFig, pages.get("S|9")) && isCoreFact(anova, cellTxt, pages.get("S|7"))
        && isCoreFact(anova, formulaImg, pages.get("S|7")) && isCoreFact(anova, formulaFig, pages.get("S|9")));
      check("hasCoreToAsk: a Kern with only the transcript cell has no core to ask, with its text-layer twin it has",
        !hasCoreToAsk("Procedure", [cellImg], pages) && hasCoreToAsk("Procedure", [cellTxt], pages));
      check("soleCoreFactOf: beside the transcript formula the transcript cell does not count — the formula is the only core fact; the text twin counts",
        soleCoreFactOf("Procedure", [cellImg, formulaImg], pages) === "f-img" && soleCoreFactOf("Procedure", [cellTxt, formulaImg], pages) === null);
      const kern = [{ id: "anova", name: "Varianzanalyse", kind: "Procedure" as CardKind, kern: true }];
      const live = (f: { status: string; muted: boolean }) => !f.muted && (f.status === "anchored" || f.status === "verified");
      const gaps = (facts: ReturnType<typeof row>[]) => kernCoreGaps(kern, facts, [], pages, live).map((g) => ({ unit: g.unitId, waiting: g.waiting.map((p) => p.page) }));
      // A T1 set of two criteria he recalls by name (a set row): from transcripts no core, from the text layer one.
      const named = (id: string, subject: string, value: string) =>
        ({ ...row(id, { facet: "when", type: "criterion", subject, value, anchor: `${subject}: ${value}`, anchorKind: "image" }), setId: "S-cells" });
      const cellSet = [named("s1", "Normalverteilung", "in jeder Gruppe"), named("s2", "Varianzhomogenität", "gleiche Varianzen")];
      const setGaps = (facts: ReturnType<typeof row>[]) => kernCoreGaps(kern, facts, [{ id: "S-cells", unitId: "anova", tier: "T1" }], pages, live).map((g) => g.unitId);
      check("kernCoreGaps: a Kern left with the transcript cell is a gap (run 6's Anämien was never warned), so is one whose T1 set holds only transcript cells; text closes both",
        eq(gaps([cellImg]), [{ unit: "anova", waiting: [] }]) && eq(gaps([cellTxt]), []) && eq(setGaps(cellSet), ["anova"])
        && eq(setGaps(cellSet.map((f) => ({ ...f, anchorKind: "text" }))), []), [gaps([cellImg]), gaps([cellTxt]), setGaps(cellSet)]);
      const twins = [cell("t1", "text"), cell("t2", "text")].map((f) => ({ ...f, setId: "S-cells" }));
      check("[review P9H-COR-2] …a T1 set he cannot recall by name (two cells of one SUBJECT) has no set row, so it stands in for no core: a gap on the text layer too",
        eq(setGaps(twins), ["anova"]), setGaps(twins));
      check("…a figure-pending cell is no core he may confirm (no page waits), a figure-pending formula is (p9)",
        eq(gaps([cellFig]), [{ unit: "anova", waiting: [] }]) && eq(gaps([formulaFig]), [{ unit: "anova", waiting: [9] }]), [gaps([cellFig]), gaps([formulaFig])]);
      const member = (o: { anchorKind?: string; figure?: boolean; picture?: boolean; type?: string; facet?: string } = {}) =>
        ({ facet: o.facet ?? "when", type: o.type ?? "criterion", outline: false, ...o });
      check("fillsCore: a set of picture cells under a core facet is no set-like core — by the settle's figure or picture flag or a stored row's anchorKind",
        !fillsCore("Procedure", [member({ picture: true }), member({ picture: true })]) && !fillsCore("Procedure", [member({ figure: true }), member({ figure: true })])
        && !fillsCore("Procedure", [member({ anchorKind: "image" }), member({ anchorKind: "figure" })]));
      check("…text-layer cells are, and so are transcript definitions of a Construct",
        fillsCore("Procedure", [member({ anchorKind: "text" }), member()]) && fillsCore("Construct", [member({ facet: "definition", type: "definition", picture: true })])
        && !fillsCore("Construct", [member({ facet: "definition", type: "property", picture: true })]));
    }

    // §4 The settle
    console.log("the settle: the cores on top come from a definition, an assumption or a formula only");
    {
      const settleOf = (anchorKind: string) => {
        const page = { ...(anchorKind === "text" ? textPages[0] : picturePages[0]) };
        const u = (id: string, name: string, kind: CardKind, lectureId: string) => ({ id, handle: id, name, kind, kern: true, tier: "T1" as const, emphasis: 2, rank: "A", lectureId,
          moduleCode: "M2", sourceId: "S", pageFrom: 7, pageTo: 7, precision: false, pagesUnverified: false, buildState: "pending", cardRev: 0 });
        const row = (id: string, conceptId: string, facet: string, type: string, subject: string, value: string, anchor: string, tier: string, setId: string | null = null) => ({
          id, conceptId, sourceId: "S", page: 7, facet, type, tier, status: "anchored", note: null, anchorKind, text: `${subject}: ${value}`, setId, subject, relation: ":", value,
          qualifier: "", keySlot: "subject", anchor, muted: false, match: "exact", framed: false, risk: anchorKind !== "text",
        });
        const us = [u("anova", "Varianzanalyse", "Procedure", "L1"), u("eta", "Eta-Quadrat", "Construct", "L2")];
        const state = {
          uploadId: "up", units: us, unitById: new Map(us.map((x) => [x.id, x])), pages: [page], pageByKey: new Map([["S|7", page]]), names: nameLexicon([page]),
          sets: [{ id: "Def", unitId: "eta", ordered: false, name: "Definition", tier: "T1" as const }],
          facts: [
            row("fF", "anova", "formula", "formula", "F", "MQ zwischen / MQ innerhalb", FORMULA, "T1"),
            row("fC", "anova", "when", "criterion", "Varianzanalyse", "F, df, p", CELL, "T2"),
            row("fD", "eta", "definition", "definition", "Eta-Quadrat", "Anteil erklärter Varianz", ETA_DEF, "T1", "Def"),
            row("fP", "eta", "definition", "property", "Eta-Quadrat", "ab 0,14 groß", ETA_PROP, "T2", "Def"),
          ],
        } as unknown as UploadState;
        const x = settleInputOf({ input: {} }, state, () => false, []);
        return settleTiers(x.facts, x.units, x.caps, { sets: x.sets });
      };
      const pic = settleOf("image"), txt = settleOf("text");
      const show = (s: typeof pic) => ({ tiers: s.tiers, core: s.counts.core, slots: s.slots });
      check("from transcripts the formula and the definition line are the Kerns' cores on top; the cell and the property line take plain slots inside the caps",
        pic.counts.core === 2 && pic.tiers.fF === "T1" && pic.tiers.fD === "T1" && pic.slots.T1 + pic.slots.T2 === 2 && !!pic.tiers.fC && pic.tiers.fC !== "T3"
        && !!pic.tiers.fP && pic.tiers.fP !== "T3", show(pic));
      check("…from the text layer the cell is a core on top as well, and the property line, a core line too, rides the core row (library only): only the layer differs",
        txt.counts.core === 3 && txt.tiers.fC === "T1" && txt.tiers.fP === "T3" && txt.slots.T1 + txt.slots.T2 === 0 && pic.counts.core < txt.counts.core, show(txt));
    }

    // §5 The card commit
    console.log("the card commit: a core row only for a core he can be asked");
    {
      const now = new Date("2026-10-14T10:00:00Z");
      const SUBJ = "M2 Statistik II";
      const U = (await prisma.user.create({ data: { email: "dora@example.test" } })).id;
      const UP = "up-core-p9h";
      const lecture = await prisma.conceptLecture.create({ data: { userId: U, uploadId: UP, semester: 1, subjectMain: SUBJ, title: "Varianzanalyse", lane: "team", buildState: "facts" } });
      const source = await prisma.conceptSource.create({ data: {
        userId: U, uploadId: UP, ordinal: 0, name: "vl7-anova.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 2, semester: 1, subjectMain: SUBJ, sha256: "p9h-core",
      } });
      for (const [i, title] of ["Varianzanalyse", "Varianzanalyse berichten"].entries()) {
        await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId: U, page: i + 7, title, text: [title, ...LINES].join("\n"), words: 30 } });
      }
      const base = { userId: U, lectureId: lecture.id, semester: 1, subjectMain: SUBJ, rank: "A", card: "{}", lane: "team", runId: UP, buildState: "pending", kern: true, tier: "T1" };
      const kernUnit = (handle: string, name: string, kind: CardKind) =>
        prisma.concept.create({ data: { ...base, handle, name, kind, cardKind: kind, pageFrom: 7, pageTo: 8 } });
      const [anova, ancova, eta] = [await kernUnit("K1", "Varianzanalyse", "Procedure"), await kernUnit("K2", "Kovarianzanalyse", "Procedure"), await kernUnit("K3", "Eta-Quadrat", "Construct")];
      let n = 0;
      const fact = (conceptId: string, o: { facet: string; type: string; subject: string; value: string; anchor: string; anchorKind: string; tier: string; page: number }) =>
        prisma.conceptFact.create({ data: {
          userId: U, conceptId, lectureId: lecture.id, runId: UP, sourceId: source.id, handle: `F${++n}`, type: o.type, facet: o.facet, tier: o.tier, subject: o.subject,
          relation: ":", value: o.value, text: `${o.subject}: ${o.value}`, anchor: o.anchor, page: o.page, anchorKind: o.anchorKind, status: "verified", verifiedBy: "pro",
          match: "exact", risk: o.anchorKind !== "text",
        } });
      // As the builder reduce leaves them: the transcript cell at its asked T2, the text-layer cell forced to T1.
      const cImg = await fact(anova.id, { facet: "when", type: "criterion", subject: "Varianzanalyse", value: "F, df, p", anchor: CELL, anchorKind: "image", tier: "T2", page: 7 });
      const cTxt = await fact(ancova.id, { facet: "when", type: "criterion", subject: "Kovarianzanalyse", value: "F, df, p", anchor: CELL, anchorKind: "text", tier: "T1", page: 8 });
      const eDef = await fact(eta.id, { facet: "definition", type: "definition", subject: "Eta-Quadrat", value: "Anteil erklärter Varianz", anchor: ETA_DEF, anchorKind: "image", tier: "T1", page: 7 });
      const eProp = await fact(eta.id, { facet: "definition", type: "property", subject: "Eta-Quadrat", value: "ab 0,14 groß", anchor: ETA_PROP, anchorKind: "image", tier: "T2", page: 7 });
      for (const id of [anova.id, ancova.id, eta.id]) await commitCardRevision(U, id, "build", null, now);
      const rows = async (conceptId: string) => (await prisma.conceptMemory.findMany({ where: { userId: U, conceptId }, orderBy: [{ unitKind: "asc" }, { unitId: "asc" }] }))
        .map((r) => `${r.unitKind}:${r.unitId === conceptId ? "unit" : r.unitId}:${r.tier}`);
      const [ra, rc, re] = [await rows(anova.id), await rows(ancova.id), await rows(eta.id)];
      check("a Kern whose only core-facet fact is the transcript cell gets no core row (its cell a fact row); the text twin's Kern gets its core row, which carries the cell",
        eq(ra, [`fact:${cImg.id}:T2`]) && eq(rc, ["core:unit:T1"]) && !rc.some((r) => r.includes(cTxt.id)), { ra, rc });
      check("…a transcript definition is its Kern's only core fact beside a transcript property filed under definition: the core row carries it, the property keeps its row",
        re.includes("core:unit:T1") && re.includes(`fact:${eProp.id}:T2`) && !re.some((r) => r.includes(eDef.id)), re);
    }
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
