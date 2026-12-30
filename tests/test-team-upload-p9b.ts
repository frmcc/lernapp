// @suite teamupload
/**
 * The Konzept-Lernen team upload after P9b (docs/concepts-team.md › "Upload-Ablauf"; the Hämatologie
 * review's Must 1 and Should 8–9, decisions (b) and (c)) — third file of `npm run test:teamupload`
 * (the harness: tests/team-upload-harness.ts). Statistics only (root rule 12).
 *
 * A five-page deck whose fourth slide says what it says in a picture goes through the REAL DAG: the
 * transcriber beside the Reader; the builder of that page waiting for its transcript ([P9h4]: not the read group); the transcript
 * in the page's text („aus Bild gelesen“) and in the builder's request with the page image; an
 * `image` fact verified on pro with its page image; no verify before the settle, then ONE coalesced
 * batch; a Kern core the verifier drops, repaired after the settle in group verify, its fact settled
 * late and verified; c2 after every verify; the run view's studied coverage; the transcriber's cost
 * on its task. Then the settle stage alone over held facts of a unit without a card (and the write of
 * a copy the order-free dedupe displaced), and an upload
 * whose transcriber fails: its captioned picture page is body-sparse, not textless, so the unfound
 * anchor there waits as a figure fact (Should 2, the flag read back from the source's stats), and the
 * run only degrades. The deck and the replies: tests/team-upload-p9b-fixtures.ts.
 */
// SECTIONS (grep "    // §"):
//   §1 a picture slide through the DAG · §2 the settle stage over held facts, displaced copies · §3 a transcriber that fails
import type { TeamGenerate } from "../src/lib/concepts/concept-team-types";
import { ManualClock, T0, check, finish, openWorld } from "./team-upload-harness";
import { BUILD, PICTURE_LINES, READER, REPAIR, SLIDES, TRANSCRIPT, deck, verifierReply } from "./team-upload-p9b-fixtures";

async function main() {
  const w = await openWorld("team-upload-p9b");
  const { prisma, REG, model, mkUser, mkFile, upload } = w;
  try {
    const { ROLE_STATIC, TEAM_ROLES, knowledgeTier } = await import("../src/lib/concepts/concept-team-contract");
    const { IMAGE_TEXT_MARK } = await import("../src/lib/concepts/concept-anchor");
    const { teamRunView } = await import("../src/lib/concepts/concept-team-view");
    const { readRun } = await import("../src/lib/concepts/concept-team-runs");
    const { readTask } = await import("../src/lib/concepts/concept-team-queue");
    const roleOf = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    const bytes = await deck();
    type Seen = { role: string; system: string; text: string; pdfs: number };
    /** The harness model with this deck's verifier; every request as the model saw it. */
    const world = (clock: ManualClock, script: Record<string, string>) => {
      const base = model(clock, script, { reader: 20_000, transcriber: 15_000, builder: 30_000, verifier: 10_000 });
      const seen: Seen[] = [];
      let verifies = 0;
      const gen: TeamGenerate = async (call) => {
        const role = roleOf.get(call.stepLabel) ?? "?";
        const parts = call.request.contents[0].parts;
        const text = parts.map((p) => ("text" in p ? p.text : "")).join("\n");
        seen.push({ role, system: String(call.request.config.systemInstruction ?? ""), text, pdfs: parts.filter((p) => "inlineData" in p).length });
        if (role !== "verifier") return base.gen(call);
        await call.throwIfCancelled();
        await clock.sleep(10_000);
        return { text: verifierReply(text, ++verifies === 1), served: null };
      };
      return { gen, seen };
    };

    // §1 a picture slide through the DAG
    console.log("a picture slide through the DAG (transcriber → waiting builder → settle → batch verify → late repair → c2)");
    const u = await mkUser();
    const clock = new ManualClock(T0);
    const m = world(clock, { "reader:#1": READER, "transcriber:#1": TRANSCRIPT, "builder:#1": BUILD, "builder:#2": REPAIR });
    const { jobId: runId } = await upload(u, clock, m.gen, { files: [mkFile("vl4-zusammenhang.pdf", bytes)] });
    const tasks = new Map((await prisma.conceptTask.findMany({ where: { runId } })).map((t) => [t.key, t]));
    const run = await prisma.conceptRun.findUnique({ where: { id: runId } });
    const source = await prisma.conceptSource.findFirst({ where: { userId: u, uploadId: runId } });
    const tr = tasks.get(`transcribe:${source?.id}:0`);
    const stats = JSON.parse(source?.stats ?? "{}") as { pictureBodyPages?: number[]; transcribedPages?: number[] };
    check("intake flags slide 4 a picture body; the run starts the transcriber beside the Reader (group read, pro) for exactly that page",
      JSON.stringify(stats.pictureBodyPages) === "[4]" && tr?.role === "transcriber" && tr.groupKey === "read" && tr.status === "done"
      && JSON.stringify(JSON.parse(tr.input).pages) === "[4]" && ROLE_STATIC.transcriber.tier === "pro", { stats, tr: tr?.status });
    const pol = (await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY, f9 = pol.facts;
    const weekly = pol.calendar.weekdayMinutes.reduce((a, x) => a + x, 0), input = JSON.parse(run?.input ?? "{}") as { contentPages?: number; t1Cap?: number; t2Cap?: number };
    check("decision (a): the run carries the intake's content pages (title slide out, picture page in); its T1 and T2 caps are their share of the week",
      input.contentPages === 4 && input.t1Cap === Math.min(f9.t1UploadCeiling, Math.max(f9.t1CapRange[0],
        Math.floor((weekly * 4) / (f9.referencePagesPerUpload * f9.t1BudgetMinutesPerFact)))) && input.t2Cap === f9.t2CapRange[0], input);
    const order = m.seen.map((s) => s.role);
    const bt = tasks.get("build:construct:0");
    check("the builder of the picture page waits for the transcriber tasks reading that page ([P9h4] the read group scoped to page 4), so it runs after the transcript",
      JSON.stringify(JSON.parse(bt?.deps ?? "[]")) === JSON.stringify([`group:read@${source?.id}:4`]) && order.indexOf("transcriber") >= 0 && order.indexOf("transcriber") < order.indexOf("builder"), order);
    const page4 = await prisma.conceptSourcePage.findFirst({ where: { sourceId: source?.id, page: 4 } });
    check("the transcript stands in the page's text below „[aus Bild gelesen]“; the text layer's title is not repeated",
      page4?.text === ["Streudiagramm", IMAGE_TEXT_MARK, ...PICTURE_LINES].join("\n") && JSON.stringify(stats.transcribedPages) === "[4]", page4?.text);
    const build = m.seen.find((s) => s.role === "builder");
    check("the builder's request: the transcript in PAGE 4's TEXT, the page image attached (ATTACHED_PAGES 4, one PDF)",
      !!build && build.text.includes(`${IMAGE_TEXT_MARK}\n${PICTURE_LINES[0]}`) && build.text.includes("ATTACHED_PAGES: 4") && build.pdfs === 1, build?.text.slice(0, 200));

    const facts = await prisma.conceptFact.findMany({ where: { userId: u, runId } });
    const f = (value: string) => facts.find((x) => x.value.startsWith(value));
    const image = f("eine Person mit zwei Messwerten");
    const verifiers = [...tasks.values()].filter((t) => t.role === "verifier");
    const settleVerify = tasks.get("verify:settle:0");
    const imageVerify = verifiers.find((t) => t.id === image?.verifyTaskId);
    const imageCall = m.seen.find((s) => s.role === "verifier" && s.text.includes("steht für eine Person"));
    check("the fact read from the picture: anchorKind image, risk, verified on pro — its verify call carried the page image",
      image?.anchorKind === "image" && image.risk && image.status === "verified" && image.verifiedBy === "pro" && imageVerify?.tier === "pro"
      && JSON.stringify(JSON.parse(imageVerify.input).imagePages) === JSON.stringify([{ sourceId: source?.id, page: 4 }])
      && !!imageCall && imageCall.text.includes("ATTACHED: yes") && imageCall.text.includes("ATTACHED_PAGES: 4") && imageCall.pdfs === 1,
      { image: image && [image.anchorKind, image.status, image.verifiedBy], call: !!imageCall });
    check("no verify before the settle: ONE coalesced batch of the four facts, then the repair's own batch — nothing else",
      verifiers.length === 2 && !!settleVerify && (JSON.parse(settleVerify.input) as { claims: { factId?: string }[] }).claims.filter((c) => c.factId).length === 4
      && verifiers.every((t) => t.key.startsWith("verify:settle:") || t.key.startsWith("verify:repair:")) && tasks.get("settle")?.status === "done", verifiers.map((t) => t.key));
    const core = f("den linearen Zusammenhang zweier Merkmale");
    const units = await prisma.concept.findMany({ where: { userId: u, lecture: { uploadId: runId } } });
    const korrelation = units.find((x) => x.name === "Korrelation");
    const repair = tasks.get(`repair:${korrelation?.id}`);
    const lateVerify = verifiers.find((t) => t.key === `verify:repair:${korrelation?.id}:0`);
    check("the Kern core the verifier dropped gets its one repair AFTER the settle (group verify); the repaired fact is settled late and verified by its own batch",
      repair?.groupKey === "verify" && repair.status === "done" && !!lateVerify && core?.status === "verified" && core.verifyTaskId === lateVerify.id && core.tier === "T1"
      && core.buildTaskId === repair.id, { repair: repair?.groupKey, core: core && [core.status, core.tier] });
    const [firstBuild, repairBuild] = m.seen.filter((s) => s.role === "builder");
    check("the rooms reach the builder prompt: the first call the policy's caps, the repair what its Kern unit has left (F2 kept: one less)",
      firstBuild?.system.includes(`Höchstens ${f9.perKernUnit} Fakten je KERN-Einheit, ${f9.perUnit} je andere Einheit`)
      && !!repairBuild?.system.includes(`Höchstens ${f9.perKernUnit - 1} Fakten je KERN-Einheit, ${f9.perUnit} je andere Einheit und ${Math.min(f9.perBuilderCall, f9.perKernUnit - 1)} in der ganzen Antwort`),
      repairBuild?.system.match(/Höchstens [^.]*/)?.[0]);
    const c2 = tasks.get("c2");
    check("c2 waits for the verify group — the late repair and its batch included — and the run ends done with every card built",
      JSON.stringify(JSON.parse(c2?.deps ?? "[]")) === '["group:verify"]' && c2?.status === "done" && (c2.finishedAt?.getTime() ?? 0) >= (lateVerify?.finishedAt?.getTime() ?? Infinity)
      && run?.status === "done" && units.length === 3 && units.every((x) => x.cardRev === 1 && x.buildState === "built"), { run: run?.status, units: units.map((x) => `${x.name}:${x.buildState}`) });
    check("decision (c): verifier and construct builder on pro — the builder ran without a tier override",
      knowledgeTier("verifier") === "pro" && knowledgeTier("constructBuilder") === "pro" && bt?.tier === null && REG.builder.tierFor?.(await readTask(bt!.id) as never) === "pro");
    const view = await teamRunView(runId, { userId: u, language: "german" });
    const topic = view?.studied?.topics[0];
    check("the run view: studied coverage per topic (T1/T2 teachable facts, units with one), no Reader-T1 unit without a studied fact",
      topic?.title === "Zusammenhangsmaße" && topic.t1 >= 1 && topic.units === 3 && topic.studiedUnits === 3 && view?.studied?.t1UnitsWithout.length === 0
      && view.studied.studiedFacts === facts.filter((x) => x.status === "verified" && x.tier !== "T3").length, view?.studied);
    check("the transcriber's call is on its task and in the run's tokens (pro)", (tr?.calls ?? 0) === 1 && (tr?.inputTokens ?? 0) > 0
      && !!view?.tokens.byRole.some((r) => r.role === "transcriber" && r.tier === "pro" && r.calls === 1 && r.input === tr?.inputTokens), view?.tokens.byRole);

    // §2 the settle stage over held facts
    console.log("the settle stage over held facts of a unit without a card");
    {
      const st = await readTask(tasks.get("settle")!.id);
      const runRec = await readRun(runId);
      const settleCtx = { userId: u, language: "german" as const, now: new Date(clock.now()), run: runRec!, served: null, taskId: st!.id, warn: () => {} };
      const again = await REG.barrier.run(settleCtx, st! as never);
      check("the settle again over a settled, verified upload: nothing moves, nothing left to verify — only c2 (already there)",
        again.followUps.map((t) => t.key).join() === "c2" && again.commits?.written === 0 && again.commits?.dropped === 0, again.commits);
      const lecture = await prisma.conceptLecture.findFirst({ where: { userId: u, uploadId: runId } });
      const unit = { userId: u, lectureId: lecture!.id, semester: 1, subjectMain: "Statistik I", rank: "B", kind: "Definition", cardKind: "Definition",
        card: "{}", lane: "team", tier: "T2", buildState: "pending", runId, pageFrom: 3, pageTo: 3 };
      const rang = await prisma.concept.create({ data: { ...unit, handle: "K9", name: "Rangkorrelation" } });
      const mk = (handle: string, type: string, text: string, status: string, note: string | null = null, o: object = {}) => prisma.conceptFact.create({
        data: { userId: u, conceptId: rang.id, lectureId: lecture!.id, runId, sourceId: source!.id, handle, type, facet: type === "definition" ? "definition" : "properties", tier: "T2",
          subject: "Rangkorrelation", relation: "ist", value: text, text: `Rangkorrelation ist ${text}`, anchor: text, page: 3, status, match: "exact", note, buildTaskId: bt!.id, ...o },
      });
      const plain = await Promise.all(["robust gegenüber Ausreißern", "für ordinale Daten geeignet", "aus Rangplätzen berechnet", "zwischen minus eins und plus eins"]
        .map((t, i) => mk(`F${i + 1}`, "property", t, "anchored")));
      const heldDef = await mk("F5", "definition", "die Korrelation der Rangplätze", "cap_held", "cap_held:T2:unit");
      const heldEx = await mk("F6", "example", "etwa bei Schulnoten", "cap_held", "cap_held:T2:unit");
      const before = new Map((await prisma.conceptFact.findMany({ where: { userId: u, runId, conceptId: { not: rang.id } } })).map((x) => [x.id, `${x.status}:${x.tier}:${x.note}`]));
      const out = await REG.barrier.run(settleCtx, st! as never);
      const byId = new Map((await prisma.conceptFact.findMany({ where: { userId: u, conceptId: rang.id } })).map((x) => [x.id, x]));
      const batch = out.followUps.find((t) => t.role === "verifier");
      const claimed = new Set(((batch?.input ?? {}) as { claims?: { factId?: string }[] }).claims?.map((c) => c.factId) ?? []);
      check("the unit keeps all six: the held definition kept (anchored, `settled:T2`); [P9d] the held example over the unit's room goes to the library (T3), never `cap_unit`",
        byId.get(heldDef.id)?.status === "anchored" && byId.get(heldDef.id)?.note === "settled:T2" && byId.get(heldEx.id)?.status === "anchored" && byId.get(heldEx.id)?.tier === "T3"
        && byId.get(heldEx.id)?.note === "settled:T2" && plain.every((p) => byId.get(p.id)?.status === "anchored"), [...byId.values()].map((x) => `${x.handle}:${x.status}:${x.tier}:${x.note}`));
      check("…the six go to one coalesced verify batch; c2 follows; the carded units' facts are untouched",
        !!batch && claimed.size === 6 && [...plain, heldDef, heldEx].every((p) => claimed.has(p.id)) && out.followUps.some((t) => t.key === "c2")
        && out.commits?.promoted === 2 && out.commits?.dropped === 0
        && (await prisma.conceptFact.findMany({ where: { userId: u, runId, conceptId: { not: rang.id } } })).every((x) => before.get(x.id) === `${x.status}:${x.tier}:${x.note}`), out.commits);
      // Order-free dedupe's write: a builder's stored copy that a better copy displaced becomes its
      // duplicate, and what pointed at it points at the kept copy; a verified fact never moves.
      const { displaceCopies } = await import("../src/lib/team/team-knowledge-settle");
      const loser = await mk("F7", "property", "auf Rangplätzen definiert", "anchored");
      const kept = await mk("F8", "property", "auf Rangplätzen definiert (Spearman)", "anchored");
      const verified = await mk("F10", "property", "unabhängig von der Verteilungsform", "verified");
      const echo = await prisma.conceptFact.update({ where: { id: (await mk("F9", "property", "auf den Rangplätzen definiert", "duplicate")).id }, data: { dupOfId: loser.id } });
      const moved = await displaceCopies(u, { displaced: [{ factId: loser.id, byKey: "F2", note: "duplicate_of:F2", facet: "shown_by" }, { factId: verified.id, byKey: "F2", note: "duplicate", facet: null }] },
        new Map([["F2", kept.id]]));
      const row = async (id: string) => prisma.conceptFact.findUnique({ where: { id } });
      const [l, e, vf] = await Promise.all([row(loser.id), row(echo.id), row(verified.id)]);
      check("displaceCopies: the displaced copy is a duplicate of the kept one (note, reference facet), its duplicates follow; a verified fact stays",
        moved === 1 && l?.status === "duplicate" && l.dupOfId === kept.id && l.note === "duplicate_of:F2" && l.facet === "shown_by" && e?.dupOfId === kept.id
        && vf?.status === "verified" && vf.dupOfId === null, { moved, l: l && [l.status, l.dupOfId === kept.id, l.facet], e: e?.dupOfId === kept.id });
      const taps = f9.figureFactsPerLecture + f9.figureFactsPerPictureBodyPage, box = await prisma.concept.create({ data: { ...unit, handle: "K10", name: "Plots", kern: true } });
      const figs = await Promise.all(Array.from({ length: taps + 1 }, (_, i) => mk(`G${i}`, "property", `P${i}`, "figure_pending", null,
        { conceptId: box.id, anchorKind: "figure", match: "figure", tier: "T3", page: 4, anchor: `[Abbildung S. 4: P${i}]` })));
      await REG.barrier.run(settleCtx, st! as never);
      const got = (await prisma.conceptFact.findMany({ where: { id: { in: figs.map((x) => x.id) } } })).map((x) => `${x.status}:${x.note}`);
      const { uploadFactCaps } = await import("../src/lib/team/team-knowledge-settle");
      check("…the upload's caps: a tap more for its picture-body page, no T3 total (P9e)", got.filter((x) => x === "figure_pending:null").length === taps
        && got.includes("dropped:cap_figure:T3") && uploadFactCaps({ input: { ...runRec!.input, contentPages: 20 } }, []).t3 === Number.POSITIVE_INFINITY, got);
    }

    // §3 a transcriber that fails
    console.log("a transcriber that fails: its page stays a figure page, the run only degrades");
    {
      // Slide 4 with a short caption beside the picture (the Hämatologie slides kept their header):
      // enough words not to be textless, too few for a body — body-sparse, a picture body (Should 2).
      const captioned = await deck(SLIDES.map((x) => (x.picture ? { ...x, lines: ["Lernzeit und Klausurpunkte im Vergleich"] } : x)));
      const v = await mkUser();
      const clock2 = new ManualClock(T0);
      const m2 = world(clock2, { "reader:#1": READER, "transcriber:default": "!throw transcriber down", "builder:#1": BUILD, "builder:#2": REPAIR });
      const { jobId } = await upload(v, clock2, m2.gen, { files: [mkFile("vl4-zusammenhang.pdf", captioned)] });
      const t2 = await prisma.conceptTask.findMany({ where: { runId: jobId } });
      const failed = t2.find((t) => t.role === "transcriber");
      const facts2 = await prisma.conceptFact.findMany({ where: { userId: v, runId: jobId } });
      const pictured = facts2.find((x) => x.value.startsWith("eine Person mit zwei Messwerten"));
      const run2 = await prisma.conceptRun.findUnique({ where: { id: jobId } });
      check("after its attempts the transcriber fails; the builder still ran (the read group ended)",
        failed?.status === "failed" && m2.seen.filter((s) => s.role === "transcriber").length === ROLE_STATIC.transcriber.maxAttempts
        && t2.find((t) => t.key === "build:construct:0")?.status === "done", t2.map((t) => `${t.key}:${t.status}`));
      const src2 = await prisma.conceptSource.findFirst({ where: { userId: v, uploadId: jobId } });
      const p4 = await prisma.conceptSourcePage.findFirst({ where: { sourceId: src2?.id, page: 4 } });
      const flags2 = JSON.parse(src2?.stats ?? "{}") as { bodySparsePages?: number[] };
      check("…the captioned picture page is body-sparse, not textless: the flag lives in its source's stats, the reduce reads it from there",
        p4?.textless === false && !!flags2.bodySparsePages?.includes(4) && !p4.text.includes(IMAGE_TEXT_MARK), { textless: p4?.textless, flags2 });
      check("…the picture's fact waits for his tap (figure_pending — its anchor stands on no text of the body-sparse page; note anchor:not_found) and the run degrades, never fails",
        pictured?.status === "figure_pending" && pictured.anchorKind === "figure" && pictured.note === "anchor:not_found" && run2?.status === "degraded",
        { fact: pictured && [pictured.status, pictured.anchorKind, pictured.note], run: run2?.status });
    }
  } finally {
    w.close();
  }
  finish("P9b");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
