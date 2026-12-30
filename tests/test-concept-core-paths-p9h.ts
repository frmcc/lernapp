// @suite conceptknowstore
/**
 * Konzept-Lernen team engine, P9h decision 2 (rule (d)) on the paths tests/test-concept-core-p9h.ts leaves out — the P9h
 * review's fixes P9H-COR-1 and P9H-FID-1. A file of `npm run test:conceptknowstore`: the builder reduce first (pure), then an
 * appeal's correction on a throwaway SQLite database (`prisma db push`, no dotenv, no Turso, no model call). Statistics only
 * (root rule 12).
 *
 * Pinned, each case beside the one the rule keeps:
 *   §1 the builder reduce (`concept-build-reduce.ts › reduceBuild`, `› readFromPicture`): code knows a picture read before
 *      the anchor kind says so — an anchor with a transcript's illegible mark (dropped `anchor:illegible`), a figure anchor
 *      dropped by a field check before the figure path, a figure's labels stitched together that a slot check drops. Each
 *      such criterion or property keeps its asked tier and asks no repair (the review's probes: each one spent the Kern's
 *      one repair build); a definition read so is still the Kern's core, and its drop asks the repair. [2026-11-06] A missing
 *      slot word, soft elsewhere (`concept-anchor.ts › SOFT_SLOT_REASONS`), still drops on the figure path (stitched labels, a
 *      textless page) and under a flat table read — the night confirms both by code (`concept-tracking.ts › trustFigureFacts`);
 *      a flat table read alone still goes to the verifier.
 *   §2 an appeal's correction (`team-resolve-appeal.ts › stagePatches` → `› patchAnchorKind`): a transcript cell whose
 *      correction code finds only in the page's transcript is staged as `image` and is no core (`team-code-roles.ts ›
 *      isCoreFact`); its text-layer twin is staged as `text` and is one (the review: every correction was written as text).
 */
// SECTIONS (grep "  // §"):
//   §1 The builder reduce · §2 An appeal's correction
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { BuiltFact, KnowledgePage } from "../src/lib/concepts/concept-knowledge";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A results-table cell of the Varianzanalyse Kern, as run 6's p52 lab cell stood for Anämien's core. */
const CELL = "Varianzanalyse: F, df, p";

async function main() {
  // The database first: `team-resolve-appeal.ts` and `team-code-roles.ts` load src/lib/db.ts, which picks its adapter at load.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-core-paths-p9h-"));
  const dbUrl = `file:${path.join(dir, "paths.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  try {
    const { reduceBuild } = await import("../src/lib/concepts/concept-build-reduce");
    const { applyTranscripts, nameLexicon } = await import("../src/lib/concepts/concept-anchor");
    const { stagePatches } = await import("../src/lib/team/team-resolve-appeal");
    const { isCoreFact } = await import("../src/lib/team/team-code-roles");
    const { prisma } = await import("../src/lib/db");
    const { fr, reply, slide, unit, ctxOf } = await import("./concept-settle-fixtures");

    // §1 The builder reduce
    console.log("the builder reduce: a picture read code knows before the anchor kind says so asks no repair");
    {
      const units = [unit("u-anova", "U1", "Varianzanalyse", "Procedure", 7, { kern: true, tier: "T1", emphasis: 3 }),
        unit("u-eta", "U2", "Eta-Quadrat", "Construct", 7, { kern: true, tier: "T1", emphasis: 2 }),
        unit("u-scat", "U3", "Streudiagramm", "Construct", 8, { kern: true, tier: "T1", emphasis: 1 }), unit("u-rel", "U4", "Reliabilität", "Construct", 9)];
      const pages = [slide(7, "Varianzanalyse", [CELL, "Eta-Quadrat: Anteil erklärter Varianz"]), slide(8, "Streudiagramm", ["Alter", "Punkte", "r = 0,82"], { figureHeavy: true })];
      const build = (pp: KnowledgePage[], facts: Parameters<typeof reply>[0]) => {
        const r = reduceBuild(reply(facts), ctxOf({ units, pages: pp, names: nameLexicon(pp) }));
        return { r, f: (key: string) => r.facts.find((x) => x.key === key) as BuiltFact };
      };
      const shape = (b: ReturnType<typeof build>) => [b.r.facts.map((x) => [x.key, x.status, x.note, x.anchorKind, x.core, x.draft.tier]), b.r.repairUnits];
      // Every builder TIER is T2: a core fact is forced to T1, any other keeps T2.
      const marks = build(pages, [
        fr("F1", "U1", "when", "criterion", "Varianzanalyse", "signifikant wenn", "F größer kritischer Wert", 7, "Signifikant wenn F größer [unlesbar] kritischer Wert", { tier: "T2" }),
        fr("F2", "U2", "definition", "definition", "Eta-Quadrat", ":", "Anteil erklärter Varianz", 7, "Eta-Quadrat: Anteil [unlesbar] Varianz", { tier: "T2" }),
        fr("F3", "U1", "when", "criterion", "Varianzanalyse", ":", "F, df, p; ".repeat(25).trim(), 7, "[Abbildung S. 7: Tabelle Varianzanalyse F df p]", { tier: "T2" }),
      ]);
      check("an anchor with a transcript's illegible mark is a picture read: its criterion dropped `anchor:illegible` is no core at its asked T2",
        marks.f("F1").status === "dropped" && marks.f("F1").note === "anchor:illegible" && !marks.f("F1").core && marks.f("F1").draft.tier === "T2", shape(marks));
      check("…so is a figure anchor's criterion a field check drops before the figure path (field_length)",
        marks.f("F3").status === "dropped" && marks.f("F3").note === "field_length" && !marks.f("F3").core && marks.f("F3").draft.tier === "T2", shape(marks));
      check("…neither asks a repair; the illegible definition is still the Eta-Quadrat Kern's core (T1), and its drop asks that Kern's one repair",
        marks.f("F2").status === "dropped" && marks.f("F2").core && marks.f("F2").draft.tier === "T1" && eq(marks.r.repairUnits, [{ unitId: "u-eta", factKeys: ["F2"] }]), shape(marks));

      // F5's VALUE prints a number the labels lack (number_missing, hard on every path; the wordless original is pinned below).
      const stitched = build(pages, [
        fr("F4", "U3", "definition", "property", "Streudiagramm", ":", "Alter und Punkte", 8, "Alter Punkte", { tier: "T2" }),
        fr("F5", "U3", "definition", "property", "Streudiagramm", ":", "Alter und 30 Punkte", 8, "Alter Punkte", { tier: "T2" }),
      ]);
      check("a figure's labels stitched together on a figure-heavy page: the property its checks pass waits for his tap, no core at T2",
        stitched.f("F4").status === "figure_pending" && stitched.f("F4").anchorKind === "figure" && !stitched.f("F4").core && stitched.f("F4").draft.tier === "T2", shape(stitched));
      check("…the one a slot check drops was read from the figure too: no core at T2, no repair (the figure path is known before the slot checks)",
        stitched.f("F5").status === "dropped" && /^slots:/.test(stitched.f("F5").note ?? "") && !stitched.f("F5").core && stitched.f("F5").draft.tier === "T2"
        && eq(stitched.r.repairUnits, []), shape(stitched));
      const twin = build([slide(8, "Streudiagramm", ["Alter", "Punkte", "r = 0,82"])], [
        fr("F5", "U3", "definition", "property", "Streudiagramm", ":", "Alter und 30 Punkte", 8, "Alter Punkte", { tier: "T2" }),
      ]);
      check("…on a page that is no figure the same drop is a core's (T1) and asks the Kern's repair",
        twin.f("F5").status === "dropped" && twin.f("F5").core && twin.f("F5").draft.tier === "T1" && eq(twin.r.repairUnits, [{ unitId: "u-scat", factKeys: ["F5"] }]), shape(twin));

      console.log("a missing slot word still drops where the night trusts code: the figure path, a flat table read");
      // The original F5: none of its VALUE words stands on the labels.
      const wordless = (pp: KnowledgePage[]) => build(pp, [fr("F5", "U3", "definition", "property", "Streudiagramm", ":", "Gewicht und Körpergröße der Probanden", 8, "Alter Punkte", { tier: "T2" })]);
      const [onFigure, onText] = [wordless(pages), wordless([slide(8, "Streudiagramm", ["Alter", "Punkte", "r = 0,82"])])];
      check("stitched labels with VALUE words on no label: dropped `slots:slot_word_missing`, no core at T2, no repair",
        onFigure.f("F5").status === "dropped" && /^slots:slot_word_missing:value:gewicht,/.test(onFigure.f("F5").note ?? "") && !onFigure.f("F5").core
        && onFigure.f("F5").draft.tier === "T2" && eq(onFigure.r.repairUnits, []), shape(onFigure));
      check("…on a page that is no figure the verifier reads it: anchored, risk, the codes as its note, no repair",
        onText.f("F5").status === "anchored" && onText.f("F5").risk && onText.f("F5").note === "slot_word_missing,slot_word_missing,slot_word_missing"
        && eq(onText.r.repairUnits, []), shape(onText));
      const textless = build([slide(8, "Streudiagramm", ["Alter", "Punkte", "r = 0,82"], { textless: true })],
        [fr("F6", "U3", "definition", "definition", "Streudiagramm", ":", "Punktwolke zweier Merkmale", 8, "Alter Punkte", { tier: "T2" })]);
      check("…on a textless page a definition missing its words is dropped `slots:`: still the Kern's core (T1), it asks the repair",
        textless.f("F6").status === "dropped" && /^slots:slot_word_missing:/.test(textless.f("F6").note ?? "") && textless.f("F6").core && textless.f("F6").draft.tier === "T1"
        && eq(textless.r.repairUnits, [{ unitId: "u-scat", factKeys: ["F6"] }]), shape(textless));
      // A page printing its table flat beside the rows: Paralleltest stands in no row, the anchor in one.
      const table = slide(9, "Reliabilität im Vergleich", ["Kennwert Retest 0,85 Split-half 0,80"], { tableText: "Verfahren | Koeffizient\nRetest | 0,85\nSplit-half | 0,80" });
      const flat = build([table], [
        fr("T1", "U4", "definition", "property", "Paralleltest", ":", "Koeffizient 0,85", 9, "Retest | 0,85", { tier: "T2" }),
        fr("T2", "U4", "definition", "property", "Kennwert", ":", "0,85", 9, "Kennwert Retest 0,85 Split-half", { tier: "T2" }),
      ]);
      const codes = (flat.f("T1").note ?? "").replace(/^slots:/, "").split(",").map((x) => x.split(":")[0]);
      check("a flat table read missing a slot word (slot_word_missing + table_unconfirmed): dropped `slots:`",
        flat.f("T1").status === "dropped" && /^slots:slot_word_missing:subject:paralleltest,/.test(flat.f("T1").note ?? "") && codes.includes("table_unconfirmed"), shape(flat));
      check("…a flat table read alone still goes to the verifier: anchored, risk, note table_unconfirmed",
        flat.f("T2").status === "anchored" && flat.f("T2").risk && flat.f("T2").note === "table_unconfirmed", shape(flat));
    }

    // §2 An appeal's correction
    console.log("an appeal's correction keeps its picture read");
    {
      const SUBJ = "M2 Statistik II";
      const U = (await prisma.user.create({ data: { email: "ida@example.test" } })).id;
      const UP = "up-core-paths-p9h";
      const lecture = await prisma.conceptLecture.create({ data: { userId: U, uploadId: UP, semester: 1, subjectMain: SUBJ, title: "Varianzanalyse", lane: "team", buildState: "ready" } });
      const source = await prisma.conceptSource.create({ data: {
        userId: U, uploadId: UP, ordinal: 0, name: "vl7-anova.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 9, semester: 1, subjectMain: SUBJ, sha256: "p9h-core-paths",
      } });
      // p7 prints the cell on its text layer; p9 shows it only in a picture, read by the transcriber.
      const [p7, p9] = applyTranscripts([
        { sourceId: source.id, page: 7, title: "Varianzanalyse", text: `Varianzanalyse\n${CELL}`, tableText: "", figureHeavy: false, textless: false },
        { sourceId: source.id, page: 9, title: "Varianzanalyse berichten", text: "Varianzanalyse berichten", tableText: "", figureHeavy: false, textless: false },
      ], [{ sourceId: source.id, page: 9, lines: [CELL] }]);
      for (const p of [p7, p9]) await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId: U, page: p.page, title: p.title, text: p.text, words: 8 } });
      const anova = await prisma.concept.create({ data: {
        userId: U, lectureId: lecture.id, semester: 1, subjectMain: SUBJ, handle: "K1", name: "Varianzanalyse", kind: "Procedure", cardKind: "Procedure", rank: "A", card: "{}",
        lane: "team", runId: UP, buildState: "built", kern: true, tier: "T1", pageFrom: 7, pageTo: 9,
      } });
      // The builder missed the p of the cell; the fact is taught (verified), as an appeal finds it.
      const cellFact = (handle: string, page: number, anchorKind: string) => prisma.conceptFact.create({ data: {
        userId: U, conceptId: anova.id, lectureId: lecture.id, runId: UP, sourceId: source.id, handle, type: "criterion", facet: "when", tier: "T2", subject: "Varianzanalyse",
        relation: ":", value: "F, df", text: "Varianzanalyse: F, df", anchor: CELL, page, anchorKind, status: "verified", verifiedBy: "pro", match: "exact", risk: anchorKind !== "text",
      } });
      const [onImage, onText] = [await cellFact("F1", 9, "image"), await cellFact("F2", 7, "text")];
      const staged = await stagePatches({ userId: U }, "attempt-p9h", [onImage, onText].map((f) => ({ factId: f.id, text: CELL, anchor: CELL, page: f.page })));
      const [fromImage, fromText] = await Promise.all(staged.map((id) => prisma.conceptFact.findUniqueOrThrow({ where: { id } })));
      const kern = { kern: true, kind: "Procedure" as const };
      check("the correction of the transcript cell stands only in p9's transcript: staged as an image read (unverified, refining the old fact), no core",
        staged.length === 2 && fromImage.refinesId === onImage.id && fromImage.status === "unverified" && fromImage.value === "F, df, p" && fromImage.anchorKind === "image"
        && !isCoreFact(kern, fromImage), [fromImage.anchorKind, fromImage.value, staged.length]);
      check("…the correction of its text-layer twin stands on p7's own text: staged as text, a core of the Kern", fromText.refinesId === onText.id && fromText.anchorKind === "text"
        && isCoreFact(kern, fromText), fromText.anchorKind);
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
