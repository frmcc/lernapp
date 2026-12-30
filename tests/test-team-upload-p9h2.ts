// @suite teamupload
// Team engine — the Kern core stand-in on a database (P9h2, call 1): the kill books, A1 asks a forward, the end of the item work sweeps.
/**
 * A file of `npm run test:teamupload` (the harness: tests/team-upload-harness.ts). Statistics only (root rule 12).
 *
 * Run 7's ART Kern lost its core item twice (R23, then R31 on its redo) while L40–L42, written
 * by the same first author call, asked both its core facts; „items done“ named its core row without a live item and the
 * Kern bar missed it. ORCHESTRATOR-NOTES „Orchestrator decisions on the seventh run (2026-10-03) → P9h2“, call 1 (with the
 * skeptic's corrections), pinned through `team-item-loop.ts › familyLoop` as the reducers call it:
 *   §1 the kill: a core no redo follows (`deadCores`, here the redo round's) books the first live, unanswered card on its core
 *      facts — its `targets.cores` gains the Kern, nothing else moves — and says so in a `KERN_CORE` line; a re-run writes
 *      nothing and says the same; „items done“ no longer names the core row.
 *   §2 A1: a first round's redone core with no such card asks, in the same re-author, a forward of its first core fact (a sole
 *      one here, so no fact row: drafted on the core row); when the redone core passes, both serve the core row and nothing
 *      is booked; when it dies again, the A1 card is the booking already (its line, no write).
 *   §3 the sweep (skeptic correction 3): a core that died in round 1 before a card on its core facts was live is booked once
 *      the redo round put one live, and a core whose check degraded (still `verifying`, never re-authored) is booked too;
 *      only the sweep's own writes are named, and a Kern whose core was never drafted keeps its need.
 *   §4 [P9h2 review, P9H2-RT-2] the booking's counterparts (`team-item-standin.ts › bookCoreStandIn`, `› kernCards`,
 *      `› sweepStandIns`): a live core item of the Kern, a muted core row and a merged Kern book nothing and say nothing;
 *      a lost CAS re-reads, and after 3 losses the line says so.
 *   §5 [P9h2 review, P9H2-COR-7] the night's re-booking (`› rebookStandIns`): a retired booked card's Kern books its next
 *      live card once; a suspended booking is kept, a Kern with no card left or a live core item writes nothing.
 */
// SECTIONS (grep "    // §"):
//   §1 the kill · §2 A1 · §3 the sweep · §4 the booking's counterparts · §5 the night's re-booking
import { check, finish, openWorld } from "./team-upload-harness";

async function main() {
  const w = await openWorld("team-upload-p9h2");
  const { prisma, mkUser } = w;
  try {
    const { familyLoop } = await import("../src/lib/team/team-item-loop");
    const { bookCoreStandIn, rebookStandIns, sweepStandIns } = await import("../src/lib/team/team-item-standin");
    const { kernA1Line, kernStandInLine } = await import("../src/lib/concepts/concept-kern-handover");
    const { targetsOf, unitRefsOf } = await import("../src/lib/concepts/concept-memory-events");
    type Fact = { handle: string; facet: string; type: string; subject: string; relation: string; value: string; row?: boolean; tier?: string };
    const DEF = (subject: string, value: string): Fact => ({ handle: "F1", facet: "definition", type: "definition", subject, relation: "ist", value });
    const AIM = (subject: string, value: string): Fact => ({ handle: "F2", facet: "purpose", type: "property", subject, relation: "prüft", value });
    /** One user with a lecture, a Method Kern with `facts` (each with a T1 fact row unless `row` is false), its core row and an item run. */
    async function kernWorld(name: string, facts: Fact[]) {
      const u = await mkUser();
      const lecture = await prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${name}`, semester: 1, subjectMain: "Statistik I", title: `VL ${name}`, status: "ready", lane: "team", buildState: "facts" } });
      const kern = await prisma.concept.create({ data: {
        userId: u, lectureId: lecture.id, semester: 1, subjectMain: "Statistik I", handle: "K1", name, rank: "A", kind: "Method", cardKind: "Method", card: "{}", lane: "team", kern: true, tier: "T1", buildState: "built", cardRev: 1,
      } });
      const day = new Date("2026-10-15T00:00:00Z");
      const row = (unitKind: string, unitId: string) => prisma.conceptMemory.create({ data: {
        userId: u, conceptId: kern.id, lectureId: lecture.id, semester: 1, subjectMain: "Statistik I", unitKind, unitId, tier: "T1", ladderDueDate: day, nextReviewDate: day,
      } });
      const ids: string[] = [];
      for (const f of facts) {
        const text = `${f.subject} ${f.relation} ${f.value}`;
        const fact = await prisma.conceptFact.create({ data: {
          userId: u, conceptId: kern.id, lectureId: lecture.id, handle: f.handle, type: f.type, facet: f.facet, tier: f.tier ?? "T1", subject: f.subject, relation: f.relation, value: f.value,
          keySlot: "subject", text, anchor: text, page: 7, status: "verified", match: "exact",
        } });
        if (f.row !== false) await row("fact", fact.id);
        ids.push(fact.id);
      }
      await row("core", kern.id);
      const run = await prisma.conceptRun.create({ data: { userId: u, kind: "upload", status: "running", jobId: `up-${name}`, periodKey: `upload:up-${name}`, priorityClass: 1, callCap: 40 } });
      const task = (key: string, role: string, status: string, input: object = {}) => prisma.conceptTask.create({ data: { runId: run.id, userId: u, key, role, priorityClass: 1, status, input: JSON.stringify(input) } });
      const first = await task("qa:a", "author_quick", "done", { lectureId: lecture.id, factIds: ids, setIds: [], studyIds: [], coreIds: [kern.id] });
      let n = 0;
      /** A quick draft of `authorId` on the Kern (`ref`: a fact or the unit), as the reducers store it. */
      const item = (authorId: string, form: string, ref: string, status: string, o: { cores?: string[]; primary?: { kind: string; id: string }; reason?: string } = {}) => prisma.conceptItem.create({ data: {
        userId: u, dedupeKey: `q:${form}:${ref}:${authorId}`, semester: 1, subjectMain: "Statistik I", lectureId: lecture.id, conceptId: kern.id, family: form === "reverse" ? "reverse_cue" : "forward_cue",
        form, lane: "breadth", text: `${name}: Karte ${++n} – ${form}? Ein Satz.`, status, secret: "{}", rejectReason: o.reason ?? null, authorTaskId: authorId,
        targets: JSON.stringify({ facts: form === "core" ? ids : [ref], sets: [], cores: o.cores ?? (form === "core" ? [kern.id] : []), procedures: [], edges: [],
          primary: o.primary ?? (form === "core" ? { kind: "core", id: kern.id } : { kind: "fact", id: ref }) }),
      } });
      const ctx = (selfId: string) => ({ userId: u, language: "german" as const, now: new Date(), run: { id: run.id } as never, served: null, taskId: selfId, warn: () => {} });
      /** `familyLoop` as the task `key` reduces; the task is done afterwards, so a later task can end the item work. */
      const loop = async (key: string) => {
        const self = await prisma.conceptTask.findFirstOrThrow({ where: { runId: run.id, key } });
        const out = await familyLoop(ctx(self.id), { id: self.id, key: self.key, priorityClass: self.priorityClass, priority: self.priority }, []);
        await prisma.conceptTask.update({ where: { id: self.id }, data: { status: "done" } });
        return out;
      };
      const facts$ = () => prisma.conceptFact.findMany({ where: { userId: u }, orderBy: { handle: "asc" } });
      return { u, lecture, kern, ids, run, task, first, item, loop, facts: facts$ };
    }
    const RETRIED = "ambiguous: zwei Antworten passen";
    const view = (it: { id: string; text: string; form: string | null }, f: { page: number; text: string }) => ({ form: it.form ?? "", text: it.text, page: f.page, fact: f.text, id: it.id });

    // §1 the kill
    console.log("P9h2 §1 — the redo round's dead core books the first live card on its core facts");
    {
      const k = await kernWorld("Varianzanalyse", [DEF("Varianzanalyse", "ein Test für den Vergleich mehrerer Mittelwerte"), AIM("Varianzanalyse", "ob sich mehrere Gruppenmittelwerte unterscheiden"),
        { handle: "F3", facet: "properties", type: "property", subject: "Die F-Verteilung", relation: "hat", value: "zwei Freiheitsgrade" }]);
      const [f1, , f3] = k.ids;
      await k.item(k.first.id, "core", k.kern.id, "retired", { reason: RETRIED });
      const aimRev = await k.item(k.first.id, "reverse", k.ids[1], "live");
      const defRev = await k.item(k.first.id, "reverse", f1, "live");
      const defFwd = await k.item(k.first.id, "forward", f1, "live");
      await k.item(k.first.id, "reverse", f3, "retired", { reason: "key_not_term: „zwei Freiheitsgrade“: not a term" });
      await k.task("chk:qa:a:solve:0", "item_check", "reducing");
      const round1 = await k.loop("chk:qa:a:solve:0");
      check("round 1 (run 7's shape): the core is redone, but live cards ask its core facts — no A1 forward, no line, nothing booked yet",
        round1.followUps.length === 1 && eq((round1.followUps[0].input as { redo: { ref: string; form: string }[] }).redo.map((r) => [r.ref, r.form]), [[k.kern.id, "core"]]) && !round1.warnings.length,
        [round1.followUps.map((t) => t.input), round1.warnings]);
      const redo = await k.task("qa:redo:qa:a", "author_quick", "done", round1.followUps[0]?.input ?? {});
      await k.item(redo.id, "core", k.kern.id, "retired", { reason: "off_context: kein Kriterium im CONTEXT" });
      await k.task("chk:qa:redo:qa:a:solve:0", "item_check", "reducing");
      const before = await prisma.conceptItem.findMany({ where: { userId: k.u }, orderBy: { id: "asc" } });
      const out = await k.loop("chk:qa:redo:qa:a:solve:0");
      const after = await prisma.conceptItem.findMany({ where: { userId: k.u }, orderBy: { id: "asc" } });
      const moved = after.filter((i, n) => JSON.stringify(i) !== JSON.stringify(before[n]));
      const facts = await k.facts();
      const line = kernStandInLine("Varianzanalyse", view(defFwd, facts[0]));
      check("the dead core books the first core fact's live forward — over its reverse and the second fact's —, only that card moves, and the line names it",
        moved.length === 1 && moved[0].id === defFwd.id && eq(targetsOf(moved[0].targets).cores, [k.kern.id]) && eq(targetsOf(moved[0].targets).primary, { kind: "fact", id: f1 })
        && out.warnings[0] === line && line.startsWith("Kern core: „Varianzanalyse“ — stand-in: forward „") && line.endsWith(` (item ${defFwd.id}) — its core item retired`), [moved.map((i) => i.id), out.warnings]);
      check("…„items done“ names the row still without a live item, never the core row; the facts' marks are the loop's (core on both core facts)",
        out.warnings.slice(1).length === 1 && out.warnings[1].startsWith("items done: fact row „Die F-Verteilung hat zwei Freiheitsgrade“")
        && facts.slice(0, 2).every((f) => JSON.parse(f.unsuitableForms).includes("core")) && !out.followUps.length, out.warnings);
      const again = await k.loop("chk:qa:redo:qa:a:solve:0");
      const third = await prisma.conceptItem.findMany({ where: { userId: k.u }, orderBy: { id: "asc" } });
      check("a re-run of the deciding task writes nothing and says the same", eq(third, after) && eq(again.warnings, out.warnings), again.warnings);
      check("an answer to the booked card schedules its fact row and the core row (unitRefsOf); the others keep theirs",
        eq(unitRefsOf("forward_cue", targetsOf(third.find((i) => i.id === defFwd.id)!.targets)), [{ kind: "fact", id: f1 }, { kind: "core", id: k.kern.id }])
        && [aimRev, defRev].every((c) => eq(targetsOf(third.find((i) => i.id === c.id)!.targets).cores, [])));
    }

    // §2 A1
    console.log("P9h2 §2 — A1: a redone core with no card on its core facts asks a forward of its first core fact");
    {
      const k = await kernWorld("t-Test", [{ ...DEF("t-Test", "ein Test für den Unterschied zweier Mittelwerte"), row: false }]);
      const [f1] = k.ids;
      await k.item(k.first.id, "core", k.kern.id, "retired", { reason: RETRIED });
      await k.task("chk:qa:a:solve:0", "item_check", "reducing");
      const out = await k.loop("chk:qa:a:solve:0");
      const input = out.followUps[0]?.input as { factIds: string[]; coreIds: string[]; redo: { ref: string; form: string; from?: string }[] } | undefined;
      const f = (await k.facts())[0];
      check("the round-1 loop plans one re-author with the core and A1's forward of its sole core fact (`from` core), and says so",
        out.followUps.length === 1 && eq(input?.factIds, [f1]) && eq(input?.coreIds, [k.kern.id]) && eq(input?.redo.map((r) => [r.ref, r.form, r.from ?? null]), [[k.kern.id, "core", null], [f1, "forward", "core"]])
        && eq(out.warnings, [kernA1Line("t-Test", f.page, f.text)])
        && out.warnings[0] === "Kern core: „t-Test“ — no live item on its core facts: its redo also asks a forward of p7 „t-Test ist ein Test für den Unterschied zweier Mittelwerte“", [input, out.warnings]);
      const redo = await k.task("qa:redo:qa:a", "author_quick", "done", input ?? {});
      // The redo's drafts as `team-item-drafts.ts › quickDrafts` writes them (pinned in teamitemsio): A1's forward on the core row.
      const a1 = await k.item(redo.id, "forward", f1, "live", { cores: [k.kern.id], primary: { kind: "core", id: k.kern.id } });
      const core = await k.item(redo.id, "core", k.kern.id, "live");
      await k.task("chk:qa:redo:qa:a:solve:0", "item_check", "reducing");
      const passed = await k.loop("chk:qa:redo:qa:a:solve:0");
      const kept = await prisma.conceptItem.findUniqueOrThrow({ where: { id: a1.id } });
      check("the redone core passes: nothing is booked, A1's forward stays on the core row (it schedules the core, never nothing), no row is named",
        !passed.warnings.length && kept.version === a1.version && eq(unitRefsOf("forward_cue", targetsOf(kept.targets)), [{ kind: "core", id: k.kern.id }]), passed.warnings);
      await prisma.conceptItem.update({ where: { id: core.id }, data: { status: "retired", rejectReason: "off_context: kein Ziel im CONTEXT" } });
      const died = await k.loop("chk:qa:redo:qa:a:solve:0");
      check("…the redone core dies: A1's forward is the core row's booking already — its line, no write",
        eq(died.warnings, [kernStandInLine("t-Test", view(a1, f))]) && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: a1.id } })).version === a1.version, died.warnings);
    }

    // §3 the sweep
    console.log("P9h2 §3 — the end of the item work books a core that died before a card was live, or whose check degraded");
    {
      const k = await kernWorld("Regression", [DEF("Regression", "ein Modell für den Zusammenhang zweier Variablen"), AIM("Regression", "wie stark ein Prädiktor das Kriterium vorhersagt")]);
      const [f1] = k.ids;
      await k.item(k.first.id, "core", k.kern.id, "retired", { reason: "element_meaning: „Zusammenhang“ is a meaning" });
      await k.item(k.first.id, "reverse", f1, "retired", { reason: RETRIED });
      await k.task("chk:qa:a:solve:0", "item_check", "reducing");
      const first = await k.loop("chk:qa:a:solve:0");
      check("round 1: the core no redo fixes dies while no card on its core facts is live — „no stand-in“; its reverse is re-authored",
        eq(first.warnings, ["Kern core: „Regression“ — no stand-in: no live unanswered item on its core facts"]) && first.followUps.length === 1, first.warnings);
      const redo = await k.task("qa:redo:qa:a", "author_quick", "done", first.followUps[0]?.input ?? {});
      const rev = await k.item(redo.id, "reverse", f1, "verifying");
      await k.task("chk:qa:redo:qa:a:solve:0", "item_check", "reducing");
      const none = await k.loop("chk:qa:redo:qa:a:solve:0");
      check("…while no card on its core facts is live, the end of the item work books nothing and names no Kern (the sweep names its own writes only)",
        !none.warnings.some((x) => x.startsWith("Kern core")) && none.warnings.includes("items done: core row „Regression“ (T1) has no live item"), none.warnings);
      await prisma.conceptItem.update({ where: { id: rev.id }, data: { status: "live" } });
      const done = await k.loop("chk:qa:redo:qa:a:solve:0");
      const named = "items done: fact row „Regression prüft wie stark ein Prädiktor das Kriterium vorhersagt“ (T1) has no live item";
      check("…the redo round put a reverse on a core fact live: the end of the item work books it (the sweep), before the rows are named",
        eq(done.warnings, [kernStandInLine("Regression", view(rev, (await k.facts())[0])), named])
        && eq(targetsOf((await prisma.conceptItem.findUniqueOrThrow({ where: { id: rev.id } })).targets).cores, [k.kern.id]), done.warnings);
      check("…a re-run names no Kern: the sweep names only its own writes", eq((await k.loop("chk:qa:redo:qa:a:solve:0")).warnings, [named]));

      // Its purpose fact is T3: no fact row, so the booking moves the card's primary to the core row (it would schedule nothing).
      const d = await kernWorld("Korrelation", [DEF("Korrelation", "ein Maß für den linearen Zusammenhang"), { ...AIM("Korrelation", "wie eng zwei Variablen gemeinsam variieren"), tier: "T3", row: false }]);
      await d.item(d.first.id, "core", d.kern.id, "verifying");
      const fwd = await d.item(d.first.id, "forward", d.ids[1], "live");
      await d.task("chk:qa:a:solve:0", "item_check", "degraded");
      const degraded = await d.loop("chk:qa:a:solve:0");
      check("a core whose check degraded (still verifying, never re-authored) is booked at the end: its second core fact's live forward; its first fact's row is named",
        eq(degraded.warnings, [kernStandInLine("Korrelation", view(fwd, (await d.facts())[1]), "its core item's check never finished"),
          "items done: fact row „Korrelation ist ein Maß für den linearen Zusammenhang“ (T1) has no live item"]), degraded.warnings);
      check("…its fact has no memory row (T3): the booking moves its primary to the core row, so an answer schedules the core",
        eq(targetsOf((await prisma.conceptItem.findUniqueOrThrow({ where: { id: fwd.id } })).targets), { facts: [d.ids[1]], sets: [], cores: [d.kern.id], procedures: [], edges: [], primary: { kind: "core", id: d.kern.id } }));

      const never = await kernWorld("Kovarianz", [DEF("Kovarianz", "das gemeinsame Streuen zweier Variablen")]);
      const card = await never.item(never.first.id, "forward", never.ids[0], "live");
      await never.task("chk:qa:a:solve:0", "item_check", "reducing");
      const kept = await never.loop("chk:qa:a:solve:0");
      check("a Kern whose core was never drafted keeps its need: nothing is booked, its core row is named",
        eq(targetsOf((await prisma.conceptItem.findUniqueOrThrow({ where: { id: card.id } })).targets).cores, []) && kept.warnings.length === 1
        && kept.warnings[0] === "items done: core row „Kovarianz“ (T1) has no live item", kept.warnings);
    }

    /** A Kern whose core died (its first core fact marked as the loop marks it) with one live forward card on that fact. */
    const deadKern = async (name: string) => {
      const k = await kernWorld(name, [DEF(name, "ein Maß für die Streuung um den Mittelwert")]);
      await prisma.conceptFact.update({ where: { id: k.ids[0] }, data: { unsuitableForms: JSON.stringify(["core"]) } });
      return { ...k, card: await k.item(k.first.id, "forward", k.ids[0], "live") };
    };
    const unmoved = async (c: { id: string; version: number }) => (await prisma.conceptItem.findUniqueOrThrow({ where: { id: c.id } })).version === c.version;

    // §4 the booking's counterparts
    console.log("P9h2 review §4 — the booking's counterparts: a live core item, a muted core row, a merged Kern, a lost CAS");
    {
      const live = await deadKern("Streuung");
      await live.item(live.first.id, "core", live.kern.id, "live");
      const b = await bookCoreStandIn(live.u, live.kern.id);
      check("a live core item of the Kern serves its core row: no booking, no line (the review: deleting that guard left 36 files green)",
        b.line === null && !b.wrote && (await unmoved(live.card)) && !(await sweepStandIns(live.u, [live.lecture.id])).length, b);
      const muted = await deadKern("Spannweite");
      await prisma.conceptMemory.updateMany({ where: { userId: muted.u, unitKind: "core", unitId: muted.kern.id }, data: { muted: true } });
      const m = await bookCoreStandIn(muted.u, muted.kern.id);
      check("a Kern whose core row is muted (studied through its set row) books nothing and says nothing", m.line === null && !m.wrote && (await unmoved(muted.card)), m);
      const merged = await deadKern("Abweichung");
      const into = await prisma.concept.create({ data: { userId: merged.u, lectureId: merged.lecture.id, semester: 1, subjectMain: "Statistik I", handle: "K2", name: "Standardabweichung", rank: "A",
        kind: "Construct", cardKind: "Construct", card: "{}", lane: "team", kern: true, tier: "T1", buildState: "built", cardRev: 1 } });
      await prisma.concept.update({ where: { id: merged.kern.id }, data: { mergedIntoId: into.id } });
      check("the end of the item work sweeps no merged Kern", !(await sweepStandIns(merged.u, [merged.lecture.id])).length && (await unmoved(merged.card)));

      const cas = await deadKern("Quantil");
      const delegate = prisma.conceptItem as unknown as { updateMany: (...a: unknown[]) => Promise<{ count: number }> };
      const real = delegate.updateMany;
      let tries = 0;
      delegate.updateMany = async () => { tries++; return { count: 0 }; };
      const lost = await bookCoreStandIn(cas.u, cas.kern.id).finally(() => { delegate.updateMany = real; });
      check("a lost CAS re-reads the Kern: after 3 losses no booking and the line says so",
        tries === 3 && !lost.wrote && lost.line === "Kern core: „Quantil“ — no stand-in: its card changed under 3 bookings" && (await unmoved(cas.card)), [tries, lost]);
      tries = 0;
      delegate.updateMany = async (...a: unknown[]) => (++tries === 1 ? { count: 0 } : real.apply(prisma.conceptItem, a));
      const second = await bookCoreStandIn(cas.u, cas.kern.id).finally(() => { delegate.updateMany = real; });
      check("…one loss, then the re-read books the card on the second try", tries === 2 && second.wrote && second.line === kernStandInLine("Quantil", view(cas.card, (await cas.facts())[0]))
        && eq(targetsOf((await prisma.conceptItem.findUniqueOrThrow({ where: { id: cas.card.id } })).targets).cores, [cas.kern.id]), [tries, second]);
    }

    // §5 the night's re-booking
    console.log("P9h2 review §5 — the night re-books a Kern whose booked card retired");
    {
      const k = await deadKern("Median");
      const first = await bookCoreStandIn(k.u, k.kern.id);
      const next = await k.item(k.first.id, "reverse", k.ids[0], "live");
      check("nothing retired yet: the night writes nothing", first.wrote && !(await rebookStandIns(k.u)).length && (await unmoved(next)));
      await prisma.conceptItem.update({ where: { id: k.card.id }, data: { status: "suspended" } });
      check("a suspended booking is kept (it may come back live): nothing else is booked", !(await rebookStandIns(k.u)).length && (await unmoved(next)));
      await prisma.conceptItem.update({ where: { id: k.card.id }, data: { status: "retired", rejectReason: "report: item check failed" } });
      const lines = await rebookStandIns(k.u);
      const why = "its stand-in retired";
      check("once it retires, the Kern's next live, unanswered card is booked, its line names it; a second night writes and names nothing",
        eq(lines, [kernStandInLine("Median", view(next, (await k.facts())[0]), why)]) && eq(targetsOf((await prisma.conceptItem.findUniqueOrThrow({ where: { id: next.id } })).targets).cores, [k.kern.id])
        && !(await rebookStandIns(k.u)).length, lines);
      const none = await deadKern("Modus");
      await bookCoreStandIn(none.u, none.kern.id);
      await prisma.conceptItem.update({ where: { id: none.card.id }, data: { status: "retired", rejectReason: "stale: cited fact gone" } });
      const core = await deadKern("Interquartilsabstand");
      await bookCoreStandIn(core.u, core.kern.id);
      const spare = await core.item(core.first.id, "reverse", core.ids[0], "live");
      await core.item(core.first.id, "core", core.kern.id, "live");
      await prisma.conceptItem.update({ where: { id: core.card.id }, data: { status: "retired", rejectReason: "report: fact wrong" } });
      check("…a Kern with no card left, or whose core item is live again, writes nothing", !(await rebookStandIns(none.u)).length && !(await rebookStandIns(core.u)).length && (await unmoved(spare)));
      const gone = await deadKern("Varianzquotient");
      await bookCoreStandIn(gone.u, gone.kern.id);
      const left = await gone.item(gone.first.id, "reverse", gone.ids[0], "live");
      const into = await prisma.concept.create({ data: { userId: gone.u, lectureId: gone.lecture.id, semester: 1, subjectMain: "Statistik I", handle: "K2", name: "F-Quotient", rank: "A",
        kind: "Construct", cardKind: "Construct", card: "{}", lane: "team", kern: true, tier: "T1", buildState: "built", cardRev: 1 } });
      await prisma.concept.update({ where: { id: gone.kern.id }, data: { mergedIntoId: into.id } });
      await prisma.conceptItem.update({ where: { id: gone.card.id }, data: { status: "retired", rejectReason: "report: fact wrong" } });
      check("…nor a merged Kern", !(await rebookStandIns(gone.u)).length && (await unmoved(left)));
    }
  } finally {
    await w.close();
  }
  finish("test-team-upload-p9h2.ts");
}

const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
