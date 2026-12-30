// @suite teamupload
/**
 * The Konzept-Lernen team upload after P9c (the FID-5 decision: every memory row in the caps;
 * docs/concepts-team.md › "Upload-Ablauf") — fourth file of `npm run test:teamupload` (the harness:
 * tests/team-upload-harness.ts). Statistics only (root rule 12).
 *
 * A five-page deck with three lists goes through the REAL DAG: the Skalenniveaus — four levels named
 * by their SUBJECT, each with its feature (a set he recalls by name whose members are claims) —, the
 * slide's Lagemaße — three bare names under the set's name —, and a course of claims about the
 * Signifikanztest (one SUBJECT, no names: no list he recalls by name). The settle places the two
 * askable sets as one candidate each and writes their tiers (the Lagemaße set over its builder's T3),
 * the course's members as plain facts; the card commit gives each askable set ONE set row, the four
 * levels a fact row each, the bare names none, the course's claims plain rows — and a first fact cue for
 * every row of its own, the bare names left to their list recall (P9c review); the run view reports
 * the rows, the set rows and their studied members. Then the settle stage alone: again over the carded
 * upload (each locked set counted once, at its price), then over an askable set without a place (more
 * figure members than his taps): the set is dropped with its members.
 */
// SECTIONS (grep "    // §"):
//   §1 three lists through the DAG · §2 a set without a place
import { PDFDocument, StandardFonts } from "pdf-lib";
import type { TeamGenerate } from "../src/lib/concepts/concept-team-types";
import { ManualClock, T0, check, finish, openWorld } from "./team-upload-harness";

/* ── the deck ─────────────────────────────────────────────────────────────────────────── */

const SLIDES: { title: string; lines: string[] }[] = [
  { title: "Messen in der Psychologie", lines: ["Vorlesung 2"] },
  { title: "Skalenniveaus", lines: [
    "Das Skalenniveau bestimmt, welche Rechenoperationen zulässig sind.",
    "Nominalskala: Kategorien ohne Rangfolge",
    "Ordinalskala: Rangfolge ohne gleiche Abstände",
    "Intervallskala: gleiche Abstände ohne Nullpunkt",
    "Verhältnisskala: mit natürlichem Nullpunkt",
  ] },
  { title: "Lagemaße", lines: ["Lagemaße:", "Median", "Modus", "Mittelwert", "Der Median halbiert die geordnete Reihe."] },
  { title: "Signifikanztest", lines: ["Der Signifikanztest prüft eine Hypothese an Daten.", "Der Signifikanztest liefert einen p-Wert."] },
  { title: "Literatur", lines: ["Bortz und Schuster (2010): Statistik für Human- und Sozialwissenschaftler."] },
];
const line = (title: string, i: number) => SLIDES.find((s) => s.title === title)?.lines[i] ?? "";
const LEVELS: [string, string][] = SLIDES[1].lines.slice(1).map((l) => l.split(": ") as [string, string]);

async function deck(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const s of SLIDES) {
    const p = doc.addPage([960, 540]);
    p.drawText(s.title, { x: 60, y: 470, size: 30, font });
    s.lines.forEach((l, i) => p.drawText(l, { x: 60, y: 400 - 40 * i, size: 18, font }));
  }
  return doc.save();
}

/* ── the inline replies ───────────────────────────────────────────────────────────────── */

const block = (name: string, fields: [string, string | number][]) => [`===${name}_START===`, ...fields.map(([k, v]) => `${k}: ${v}`), `===${name}_END===`].join("\n");
const unit = (key: string, name: string, tier: string, page: number, anchor: string) => block("UNIT", [
  ["KEY", key], ["TOPIC", "T1"], ["NAME", name], ["KIND", "Begriff"], ["KERN", "nein"], ["TRICKY", "nein"], ["TIER", tier], ["PRECISION", "nein"],
  ["SET_LIKE", "nein"], ["PAGES", page], ["ANCHOR", `„${anchor}“`], ["EMPHASIS", "-"], ["DEPENDS_ON", "-"], ["CONFUSABLE_WITH", "-"], ["EXISTING", "-"],
]);
const READER = [
  block("MAP", [["MATERIAL_LANGUAGE", "Deutsch"], ["DISCIPLINE", "statistics"], ["SUBFIELD", "Messtheorie"], ["MODULE_FIT", "ja"],
    ["ARGUMENT", "\n- definition: Das Skalenniveau bestimmt die zulässigen Rechenoperationen [S. 2]"], ["NOTATION", "-"], ["SKIP", "S. 1: Titelfolie; S. 5: Literatur"]]),
  block("TOPIC", [["KEY", "T1"], ["TITLE", "Messen in der Psychologie"], ["SUMMARY", "Skalenniveaus, Lagemaße und der Signifikanztest."]]),
  unit("U1", "Skalenniveau", "T1", 2, line("Skalenniveaus", 0)), unit("U2", "Lagemaße", "T1", 3, "Lagemaße:"),
  unit("U3", "Signifikanztest", "T2", 4, line("Signifikanztest", 0)),
  block("SUMMARY", [["UNITS", 3], ["FIGURES", 0], ["LAST_PAGE_READ", 5]]),
].join("\n");
const fact = (key: string, u: string, facet: string, type: string, tier: string, s: [string, string, string], page: number, anchor: string, set = "-") => block("FACT", [
  ["KEY", key], ["UNIT", u], ["FACET", facet], ["TYPE", type], ["TIER", tier], ["SUBJECT", s[0]], ["RELATION", s[1]], ["VALUE", s[2]], ["QUALIFIER", "-"],
  ["DIRECTION", "none"], ["SYSTEM", "-"], ["SET", set], ["POS", "-"], ["ALSO_CALLED", "-"], ["PAGE", page], ["ANCHOR", `„${anchor}“`],
]);
const setBlock = (key: string, u: string, name: string, tier: string, size: number) => block("SET", [["KEY", key], ["UNIT", u], ["NAME", name], ["ORDERED", "nein"], ["TIER", tier], ["SIZE", size]]);
const BUILD = [
  fact("F1", "U1", "definition", "definition", "T1", ["Skalenniveau", "bestimmt", "welche Rechenoperationen zulässig sind"], 2, line("Skalenniveaus", 0)),
  ...LEVELS.map(([level, feature], i) => fact(`F${i + 2}`, "U1", "properties", "property", "T1", [level, ":", feature], 2, `${level}: ${feature}`, "S1")),
  ...["Median", "Modus", "Mittelwert"].map((name, i) => fact(`F${i + 6}`, "U2", "example", "example", "T1", ["Lagemaße", ":", name], 3, name, "S2")),
  fact("F9", "U2", "properties", "property", "T2", ["Der Median", "halbiert", "die geordnete Reihe"], 3, line("Lagemaße", 4)),
  fact("F10", "U3", "properties", "property", "T2", ["Der Signifikanztest", "prüft", "eine Hypothese an Daten"], 4, line("Signifikanztest", 0), "S3"),
  fact("F11", "U3", "properties", "property", "T2", ["Der Signifikanztest", "liefert", "einen p-Wert"], 4, line("Signifikanztest", 1), "S3"),
  // The builder files the Lagemaße set on T3: the settle places it by its members (T1) and writes that tier.
  setBlock("S1", "U1", "Skalenniveaus", "T1", 4), setBlock("S2", "U2", "Lagemaße", "T3", 3), setBlock("S3", "U3", "Signifikanztest", "T2", 2),
  ...["U1", "U2", "U3"].map((u) => block("UNIT_STATUS", [["KEY", u], ["FACTS", "-"], ["EMPTY", "-"], ["NOTE", "-"]])),
  block("SUMMARY", [["FACTS", 11], ["UNITS", 3]]),
].join("\n");

const SENTENCES = SLIDES.flatMap((s) => s.lines);
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-zäöüß]+/).filter((w) => w.length > 3));
/** The verifier: SUPPORTED with the line of the deck a claim came from — a list name it prints whole, else the sentence sharing most words. */
function verifierReply(text: string): string {
  const blocks = text.split("<<<CLAIM>>>").slice(1);
  return [...blocks.map((b) => {
    const key = /KEY: (C\d+)/.exec(b)?.[1] ?? "C0";
    const claim = /CLAIM: ([^\n]+)/.exec(b)?.[1] ?? "", cw = words(claim);
    const ends = (l: string) => claim.endsWith(l) && !/\p{L}/u.test(claim.charAt(claim.length - l.length - 1));
    const whole = SENTENCES.filter(ends).sort((a, c) => c.length - a.length)[0];
    const best = whole ?? [...SENTENCES].sort((a, c) => [...words(c)].filter((w) => cw.has(w)).length - [...words(a)].filter((w) => cw.has(w)).length)[0];
    return block("VERDICT", [["KEY", key], ["VERDICT", "SUPPORTED"], ["QUOTE", `„${best}“`], ["MISSING", "-"], ["WHY", "steht so auf der Folie"]]);
  }), block("SUMMARY", [["CLAIMS", blocks.length]])].join("\n");
}

async function main() {
  const w = await openWorld("team-upload-p9c");
  const { prisma, REG, model, mkUser, mkFile, upload } = w;
  try {
    const { ROLE_STATIC, TEAM_ROLES } = await import("../src/lib/concepts/concept-team-contract");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    const { teamRunView } = await import("../src/lib/concepts/concept-team-view");
    const { readRun } = await import("../src/lib/concepts/concept-team-runs");
    const { readTask } = await import("../src/lib/concepts/concept-team-queue");
    const roleOf = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    const clock = new ManualClock(T0);
    const base = model(clock, { "reader:#1": READER, "builder:#1": BUILD }, { reader: 20_000, builder: 30_000, verifier: 10_000 });
    const gen: TeamGenerate = async (call) => {
      if (roleOf.get(call.stepLabel) !== "verifier") return base.gen(call);
      await call.throwIfCancelled();
      await clock.sleep(10_000);
      return { text: verifierReply(call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n")), served: null };
    };

    // §1 three lists through the DAG
    console.log("three lists through the DAG: two askable sets placed as one each, a course of claims as plain facts");
    const u = await mkUser();
    const { jobId: runId } = await upload(u, clock, gen, { files: [mkFile("vl2-messen.pdf", await deck())] });
    const run = await prisma.conceptRun.findUnique({ where: { id: runId } });
    const units = await prisma.concept.findMany({ where: { userId: u, lecture: { uploadId: runId } } });
    const facts = await prisma.conceptFact.findMany({ where: { userId: u, runId } });
    const sets = await prisma.conceptFactSet.findMany({ where: { userId: u, conceptId: { in: units.map((x) => x.id) } } });
    const setOf = (name: string) => sets.find((x) => x.name === name);
    const membersOf = (name: string) => facts.filter((f) => f.setId === setOf(name)?.id);
    const [skalen, lage, test] = ["Skalenniveaus", "Lagemaße", "Signifikanztest"].map(membersOf);
    const knowledge = await prisma.conceptTask.findMany({ where: { runId, role: { in: ["reader", "builder", "barrier", "verifier"] } } });
    check("the knowledge half ends done, every unit carded; no Kern unit (the Skalenniveau's definition is a plain fact the band places first)",
      knowledge.length >= 6 && knowledge.every((t) => t.status === "done") && units.length === 3 && units.every((x) => x.cardRev === 1 && !x.kern)
      && facts.find((f) => f.type === "definition")?.tier === "T1", { run: run?.status, tasks: knowledge.map((t) => `${t.key}:${t.status}`), units: units.map((x) => `${x.name}:${x.kern}:${x.cardRev}`) });
    check("three live sets with their members, every member verified", sets.length === 3 && sets.every((x) => x.status === "complete") && skalen.length === 4 && lage.length === 3
      && test.length === 2 && [...skalen, ...lage, ...test].every((f) => f.status === "verified"), { sets: sets.map((x) => `${x.name}:${x.status}:${x.tier}`), facts: facts.map((f) => `${f.handle}:${f.status}:${f.tier}`) });
    check("set tiers written: the askable sets on T1 — the Lagemaße set over its builder's T3 — with every member at that tier; the course's claims keep their own T2",
      setOf("Skalenniveaus")?.tier === "T1" && setOf("Lagemaße")?.tier === "T1" && [...skalen, ...lage].every((f) => f.tier === "T1") && test.every((f) => f.tier === "T2"),
      sets.map((x) => `${x.name}:${x.tier}`));
    const memory = await prisma.conceptMemory.findMany({ where: { userId: u, conceptId: { in: units.map((x) => x.id) } } });
    const rowOf = (id: string) => memory.find((m) => m.unitId === id && !m.muted);
    check("ONE set row for each askable set at its tier; none for the course of claims",
      rowOf(setOf("Skalenniveaus")!.id)?.unitKind === "set" && rowOf(setOf("Skalenniveaus")!.id)?.tier === "T1" && rowOf(setOf("Lagemaße")!.id)?.tier === "T1"
      && !rowOf(setOf("Signifikanztest")!.id), memory.map((m) => `${m.unitKind}:${m.tier}`));
    check("a fact row for each level of the Skalenniveaus (named by SUBJECT, a claim of its own); none for a bare name of the Lagemaße",
      skalen.every((f) => rowOf(f.id)?.unitKind === "fact") && lage.every((f) => !rowOf(f.id)), { skalen: skalen.map((f) => !!rowOf(f.id)), lage: lage.map((f) => !!rowOf(f.id)) });
    check("rows for the members of the set that is not askable: the course's claims are plain facts with rows of their own", test.every((f) => rowOf(f.id)?.unitKind === "fact" && rowOf(f.id)?.tier === "T2"),
      test.map((f) => rowOf(f.id)?.tier ?? "none"));
    const qa = await prisma.conceptTask.findMany({ where: { runId, key: { startsWith: "qa:" } }, select: { input: true } });
    const asked = new Set(qa.flatMap((t) => (JSON.parse(t.input) as { factIds?: string[] }).factIds ?? []));
    check("[P9c review] first questions for every row of its own: each level of the Skalenniveaus and each claim of the course a fact cue; a bare name of the Lagemaße none (its list recall asks it)",
      skalen.every((f) => asked.has(f.id)) && test.every((f) => asked.has(f.id)) && lage.every((f) => !asked.has(f.id)), [...asked]);
    const view = await teamRunView(runId, { userId: u, language: "german" });
    const studied = view?.studied;
    const t1 = memory.filter((m) => m.tier === "T1" && !m.muted), t2 = memory.filter((m) => m.tier === "T2" && !m.muted);
    check("the run view: the rows of each studied tier by kind and their slots (a set row facts.setRowSlots), the topic's set rows and their studied members",
      studied?.rows.T1.set === 2 && studied.rows.T1.fact === t1.filter((m) => m.unitKind === "fact").length && studied.rows.T2.fact === t2.filter((m) => m.unitKind === "fact").length
      && studied.rows.T1.slots === t1.length - 2 + 2 * CONCEPT_POLICY.facts.setRowSlots && studied.topics[0]?.sets === 2 && studied.topics[0]?.setMembers === 7
      && studied.studiedFacts === facts.filter((f) => f.status === "verified" && f.tier !== "T3").length, studied);

    // §2 a set without a place
    console.log("the settle stage over a set without a place: the set is dropped with its members");
    {
      const st = await readTask((await prisma.conceptTask.findFirst({ where: { runId, key: "settle" } }))!.id);
      const runRec = await readRun(runId);
      const settleCtx = { userId: u, language: "german" as const, now: new Date(clock.now()), run: runRec!, served: null, taskId: st!.id, warn: () => {} };
      const locked = await REG.barrier.run(settleCtx, st! as never);
      const median = facts.filter((f) => f.text.startsWith("Der Median halbiert"));
      check("the settle again over the carded upload: every set row locked and counted ONCE at its price — T1 slots = definition 1 + Skalenniveaus 2 + 4 claims + Lagemaße 2 + the median fact 1 ([P9d] the claims rank apart from their row, so the first settle gives the median fact T1); nothing moves",
        median.length === 1 && median[0].tier === "T1" && locked.commits?.sets === 2 && locked.commits?.setsDropped === 0
        && locked.commits?.slotsT1 === 1 + 2 * CONCEPT_POLICY.facts.setRowSlots + 4 + 1 && locked.commits?.written === 0,
        { commits: locked.commits, median: median.map((f) => f.tier) });
      const lecture = await prisma.conceptLecture.findFirst({ where: { userId: u, uploadId: runId } });
      const source = await prisma.conceptSource.findFirst({ where: { userId: u, uploadId: runId } });
      const box = await prisma.concept.create({ data: { userId: u, lectureId: lecture!.id, semester: 1, subjectMain: "Statistik I", rank: "B", kind: "Definition", cardKind: "Definition",
        card: "{}", lane: "team", tier: "T2", buildState: "pending", runId, pageFrom: 3, pageTo: 3, handle: "K9", name: "Boxplot" } });
      const taps = CONCEPT_POLICY.facts.figureFactsPerLecture;
      const names = ["Median", "Quartil", "Antenne", "Ausreißer", "Box", "Spannweite", "Whisker"].slice(0, taps + 1);
      const figureSet = await prisma.conceptFactSet.create({ data: { userId: u, conceptId: box.id, lectureId: lecture!.id, runId, handle: "S9", name: "Boxplot", tier: "T2", size: names.length, status: "complete" } });
      const members = await Promise.all(names.map((name, i) => prisma.conceptFact.create({
        data: { userId: u, conceptId: box.id, lectureId: lecture!.id, runId, sourceId: source!.id, handle: `F${i + 1}`, type: "example", facet: "example", tier: "T2", subject: "Boxplot",
          relation: ":", value: name, keySlot: "value", text: `Boxplot: ${name}`, anchor: `[Abbildung S. 3: ${name}]`, page: 3, status: "figure_pending", anchorKind: "figure", match: "figure", setId: figureSet.id, setPos: null },
      })));
      const out = await REG.barrier.run(settleCtx, st! as never);
      const after = await prisma.conceptFactSet.findUnique({ where: { id: figureSet.id } });
      const rows = await prisma.conceptFact.findMany({ where: { id: { in: members.map((m) => m.id) } } });
      check("an askable set of more figure members than his taps finds no place: ConceptFactSet dropped, every member dropped cap_figure:T2",
        after?.status === "dropped" && rows.every((f) => f.status === "dropped" && f.note === "cap_figure:T2") && out.commits?.setsDropped === 1,
        { set: after?.status, rows: rows.map((f) => `${f.status}:${f.note}`), commits: out.commits });
      check("…the carded units' sets keep their tiers and status", (await prisma.conceptFactSet.findMany({ where: { id: { in: sets.map((x) => x.id) } } }))
        .every((x) => x.status === "complete" && x.tier === sets.find((y) => y.id === x.id)?.tier));
      const again = await REG.barrier.run(settleCtx, st! as never);
      check("…a second settle: nothing moves, nothing is dropped again", again.commits?.written === 0 && again.commits?.setsDropped === 0, again.commits);
    }
  } finally {
    w.close();
  }
  finish("P9c");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
