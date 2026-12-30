// @suite conceptlibrary
// Konzept-Lernen team engine — exam panel, profile form and list (book §6.8, §6.5, App. A; P13 S6), their exam dates on a phone
// (visual check VIS13-2); the calibration views: tests/test-concept-library-calibration.ts.
import fs from "node:fs";
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptCalibration } from "../src/components/concepts/ConceptCalibration";
import { ConceptExamPanel, type ConceptExamPanelProps } from "../src/components/concepts/ConceptExamPanel";
import { ConceptProfileForm, newProfileDraft, newProfileKey, profileFormId, type ConceptProfileFormProps } from "../src/components/concepts/ConceptProfileForm";
import { ModuleExams } from "../src/components/reviews/ModuleExams";
import { EXAM_FORMAT_LABEL, label } from "../src/lib/concepts/concept-labels";
import { CONCEPT_POLICY as P } from "../src/lib/concepts/concept-policy";
import { DEFAULT_CONTENT_MIX, DEFAULT_STATS_MIX, EXAM_FORMATS, type ModuleProfile as MP } from "../src/lib/concepts/concept-profile";
import type { ConceptModuleSummary, ProfilesData } from "../src/lib/concepts/library-views";
import type { ExamReadinessRow, MockView } from "../src/lib/concepts/study-views";
import { fmtPercent } from "../src/lib/ui/format";

let failures = 0;
const check = (name: string, ok: boolean) => void (ok ? console.log(`  ✓ ${name}`) : (failures++, console.error(`  ✗ FAIL ${name}`)));
const js = JSON.stringify, eq = (a: unknown, b: unknown) => js(a) === js(b);
const has = (s: string, ...parts: string[]) => parts.every((p) => s.includes(p));
const pc = (n: number) => fmtPercent(n, "german"), pe = (n: number) => fmtPercent(n, "english");
// keeps the narrow no-break space
const plain = (x: string) => x.replace(/<[^>]+>/g, " ").replace(/&quot;/g, "\"").replace(/[ \t\n\r]+/g, " ").trim();
const html = (el: ReactNode) => renderToStaticMarkup(el as ReactElement), ph = (el: ReactNode) => plain(html(el));

// hook-free views called through; stateful ones opaque
type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
const OPAQUE = new Set<unknown>([ModuleExams, ConceptCalibration]);
const open1 = (el: El): ReactNode => (typeof el.type === "function" && !OPAQUE.has(el.type) ? (el.type as (p: unknown) => ReactNode)(el.props) : el);
function hosts(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) node.forEach((c) => hosts(c as ReactNode, out));
  else if (isValidElement(node)) {
    const el = node as El, r = open1(el);
    if (r !== el) hosts(r, out);
    else { out.push(el); hosts(el.props.children, out); }
  }
  return out;
}
const textOf = (n: ReactNode): string => typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map((c) => textOf(c as ReactNode)).join("")
  : isValidElement(n) ? ((r) => textOf(r === n ? (n as El).props.children : r))(open1(n as El)) : "";
const find = (tree: ReactNode, ok: (e: El) => boolean) => hosts(tree).find(ok);
const fire = (el: El | undefined, key: string, arg?: unknown) => (el?.props[key] as ((a?: unknown) => void) | undefined)?.(arg);
const btn = (tree: ReactNode, text: string) => find(tree, (e) => e.type === "button" && textOf(e) === text);
const press = (tree: ReactNode, text: string) => fire(btn(tree, text), "onClick");
const byId = (tree: ReactNode, tag: string, suffix: string) => find(tree, (e) => e.type === tag && String(e.props.id ?? "").endsWith(suffix));
const change = (el: El | undefined, value = "") => fire(el, "onChange", { currentTarget: { value } });
const choice = (tree: ReactNode, text: string) => find(find(tree, (e) => e.type === "label" && textOf(e) === text)?.props.children, (e) => e.type === "input");
const isME = (e: El) => e.type === ModuleExams, off = (e?: El) => e?.props.disabled === true;
const tick = () => new Promise((r) => setImmediate(r));
// the form under the <details> summary `summary`; `submit` fakes its fields
const formIn = (tree: ReactNode, summary: string) =>
  find(find(tree, (e) => e.type === "details" && hosts(e.props.children).some((c) => c.type === "summary" && textOf(c) === summary))?.props.children, (e) => e.type === "form");
function submit(form: El | undefined, values: Record<string, string>) {
  const st = { reset: 0, closed: 0 };
  fire(form, "onSubmit", { preventDefault() {}, currentTarget: { elements: { namedItem: (n: string) => (n in values ? { value: values[n] } : null) }, reset: () => { st.reset++; },
    closest: () => ({ removeAttribute: () => { st.closed++; } }) } });
  return st;
}

const TODAY = "2026-11-10", E = "2026-12-10", MD = "2026-12-02";
const add = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 864e5).toISOString().slice(0, 10);
const dm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const SN = "Statistik II", S2 = { semester: 3, subjectMain: SN }, EXAM = { id: "ex-m5", ...S2, label: "Klausur", date: E };
const MOD = { moduleCode: "M5", moduleName: SN, ...S2, exams: [], dormant: false } as unknown as ConceptModuleSummary;
const prof = (o: Partial<MP> = {}): MP => ({ id: "pr-m5", ...S2, moduleCode: "M5", teil: 0, examId: "ex-m5", formatMix: { sc: 40, open_short: 30, case: 30 }, durationMin: 90,
  aids: ["Taschenrechner"], literature: { slides: true, chapters: [] }, teilScope: "own", software: "r", successorCode: null, hasAltklausur: false, source: "trainex", note: "",
  confirmedAt: "2026-10-20T09:00:00.000Z", ...o });
const MOCK0: ExamReadinessRow["mock"] = { state: "planned", day: MD, availableToday: false, predicted: null, actual: null, rundeId: null, mockId: "mk-m5" };
const row = (o: Partial<ExamReadinessRow> = {}) => ({ moduleCode: "M5", moduleName: SN, ...S2, examId: "ex-m5", label: "Klausur", date: E, readiness: 72,
  projection: { estimate: true }, coverage: { t1Secure: 11, t1Total: 18, kernAtTarget: 2, kernTotal: 3, figurePagesOpen: 1 }, mock: MOCK0, ...o }) as ExamReadinessRow;
const mv = (o: Partial<MockView> = {}): MockView => ({ id: "mk-m5", moduleCode: "M5", ...S2, teil: 0, examId: "ex-m5", day: MD, status: "planned", durationMin: 90,
  predictedScore: null, score: null, pinned: false, ...o });
// the profiles read's calibration: the panel hands it to ConceptCalibration as it is
const CAL: ProfilesData["calibration"] = { d7: { window: "7d", modules: [], forecasts: [] }, d28: { window: "28d", modules: [], forecasts: [] } };

const calls: string[] = [];
const rec = (n: string, ok?: boolean) => (...a: unknown[]) => { calls.push(`${n}(${a.map((x) => js(x)).join(",")})`); return ok === undefined ? undefined : Promise.resolve(ok); };
const H = Object.fromEntries("OpenForm CloseForm Draft SaveProfile ConfirmProfile StartMock ResumeMock AcceptMock MoveMock AddExam UpdateExam DeleteExam PaperMock Reload".split(" ")
  .map((k, i) => [`on${k}`, rec(k, (i > 8 && i < 13) || undefined)])) as Pick<ConceptExamPanelProps, `on${string}` & keyof ConceptExamPanelProps>;
type PP = Partial<ConceptExamPanelProps>;
const pn = (o: PP = {}) => h(ConceptExamPanel, { module: MOD, profiles: [prof()], examRows: [EXAM], readiness: [row()], mocks: [mv()], calibration: CAL, today: TODAY,
  language: "german", loading: false, formOpen: null, drafts: {}, saving: false, formError: null, ...H, ...o });
const T = (o?: PP) => ph(pn(o));
const steps = (o?: PP) => [...html(pn(o)).matchAll(/<li data-step="([a-z]+)"( aria-current="date")?/g)].map((m) => m[1] + (m[2] ? "*" : ""));
const tap = (o: PP, text: string) => { calls.length = 0; press(pn(o), text); return [...calls]; };
const en = { language: "english" }, rd = (o: Partial<ExamReadinessRow>) => ({ readiness: [row(o)] }), mk = (o: Partial<MockView>) => ({ mocks: [mv(o)] });
const pr = (...o: Partial<MP>[]) => ({ profiles: o.map(prof) }), START = [`StartMock({"mockId":"mk-m5","day":"${MD}"})`];
const ALL = ["today*", "runup", "window", "mock", "freeze", "exam", "after"];
const DT = pc(P.memory.dormantTarget * 100), HEAD = "Donnerstag, 10.12.2026 · in 30 Tagen", PS = "Probeklausur starten", PB = "Profil bestätigen", TW = "Tag wählen";

async function main() {
  console.log("§1 timeline");
  const t = T(), near = P.planner.examNearDays, wf = P.window.from, wt = P.window.to, fz = P.depth.freezeDays, st = (d: string) => steps({ today: d });
  check("head, steps, vertical", t.includes(HEAD) && eq(steps(), ALL) && html(pn()).includes('class="flex flex-col sm:flex-row"')
    && T({ today: add(E, -1) }).includes("10.12.2026 · morgen") && T({ today: E }).includes("10.12.2026 · heute"));
  check("dates by the policy", has(t, `Heute ${dm(TODAY)}`, `Klausurformat ${dm(add(E, -near))}`, `Auffrischfenster ${dm(add(E, -wf))}–${dm(add(E, -wt))}`,
    "Probeklausur 02.12.", `keine neuen Tiefen ${dm(add(E, -fz))}`, `Klausur ${dm(E)}`, `danach · ruht (${DT})`) && !/E−|E ·/.test(t));
  check("today marked, else „Heute“", eq(st(add(E, -wf)), ["runup", "window*", ...ALL.slice(3)]) && T({ today: add(E, -wf) }).includes("Auffrischfenster · heute")
    && eq(st(add(E, -9)), ["runup", "window", "today*", ...ALL.slice(3)]) && eq(st(add(E, -near)), ["runup*", ...ALL.slice(2)]));

  console.log("§2 forecast lines");
  check("forecast, „Schätzung“; null", t.includes(`Prognose zum Klausurtag: ${pc(72)} deiner Kernfakten und -konzepte sitzen voraussichtlich Schätzung`)
    && !T(rd({ projection: { estimate: false } as never })).includes("Schätzung") && !T(rd({ readiness: null })).includes("Prognose zum"));
  const stale = { ...MOD, exams: [row({ readiness: 50 })] };
  check("the read's rows over the summary's", T({ module: stale }).includes(`Klausurtag: ${pc(72)}`) && !T({ module: stale }).includes(pc(50))
    && T({ module: stale, readiness: [] }).includes(`Klausurtag: ${pc(50)}`));
  const cov = (c: Partial<ExamReadinessRow["coverage"]>) => T(rd({ coverage: { ...row().coverage, ...c } })), c0 = cov({ t1Total: 0, t1Secure: 0, figurePagesOpen: 0 });
  // [owner, 2026-11-01] „Abbildungsseiten n offen“ only while his „Stimmt“ is on (`CONCEPT_POLICY.pictureTaps`); the app ships it off
  const pictureTaps = P.pictureTaps as { on: boolean };
  pictureTaps.on = true;
  const [tOn, kOn] = [T(), cov({ kernTotal: 0 })];
  pictureTaps.on = false;
  check("coverage", tOn.includes("11/18 T1-Fakten sicher · 2/3 Kernkonzepte auf Zieltiefe · Abbildungsseiten 1 offen") && c0.includes("2/3 Kernkonzepte auf Zieltiefe")
    && !/T1-Fakten|Abbildungsseiten/.test(c0) && !cov({ t1Total: 0, kernTotal: 0, figurePagesOpen: 0 }).includes("Zieltiefe") && kOn.includes("sicher · Abbildungsseiten 1"));
  check("…his „Stimmt“ off, as shipped: no figure pages counted", t.includes("11/18 T1-Fakten sicher · 2/3 Kernkonzepte auf Zieltiefe") && !t.includes("Abbildungsseiten"));
  check("unplaced, sweeps", has(T(rd({ windowUnplaced: 3, sweepsMissed: 4 })), "3 Auffrischungen fanden keinen freien Tag — mehr Zeit oder weniger Kern?",
    "4 Klausur-Wiederholungen nicht geschafft") && has(T(rd({ windowUnplaced: 1, sweepsMissed: 1 })), "1 Auffrischung fand keinen", "1 Klausur-Wiederholung nicht")
    && !/freien Tag|geschafft|T3/.test(t + T(rd({ sweepsMissed: undefined }))));

  console.log("§3 mock card");
  const mockOf = (o?: PP) => (html(pn(o)).match(/data-mock="([a-z]+)"/) ?? [])[1] ?? null;
  check("before its day", mockOf(mk({ status: "ready" })) === "planned"
    && has(t, "geplant für 02.12. (90 Min, Klausurformat)", "früher als geplant — die Prognose ist weniger aussagekräftig")
    && !t.includes(PS) && eq(tap({}, "Jetzt schon starten"), START));
  const pick = formIn(pn(), TW), dayIn = find(pick, (e) => e.type === "input");
  calls.length = 0;
  const moved = submit(pick, { day: "2026-12-05" }), kept = submit(formIn(pn({ onMoveMock: async () => false }), TW), { day: "2026-12-05" });
  ["2026-12-09", TODAY, "2026-02-30"].forEach((day) => submit(pick, { day }));
  await tick();
  check("day picker: T+1…E−2, refused", dayIn?.props.min === add(TODAY, 1) && dayIn?.props.max === add(E, -2)
    && eq(calls, ['MoveMock("mk-m5","2026-12-05")']) && moved.reset + moved.closed === 2 && kept.reset + kept.closed === 0);
  const onDay = { today: MD, ...rd({ mock: { ...MOCK0, availableToday: true } }) }, viewOnly = { today: MD, readiness: [] };
  const eDay = (o: PP) => T({ ...o, today: E });
  check("on its day; exam day", String(btn(pn(onDay), PS)?.props.className).includes("btn-primary") && !!formIn(pn(onDay), TW)
    && !/Jetzt schon|früher als|Ab 02/.test(T(onDay)) && eq(tap(onDay, PS), START) && eq(tap(viewOnly, PS), START)
    && eDay(onDay).includes("geplant für 02.12.") && !/starten|Übernehmen|Tag wählen/.test(eDay(onDay) + eDay(mk({ status: "proposed" }))));
  const prop = mk({ status: "proposed", day: "2026-12-05" });
  check("proposed: weekend, accept", T(prop).includes("Vorschlag: 05.12. (Wochenende) Übernehmen Tag wählen")
    && eq(tap(prop, "Übernehmen"), ['AcceptMock("mk-m5")']) && T(mk({ status: "proposed", day: "2026-12-04" })).includes("Vorschlag: 04.12. Übernehmen")
    && T(mk({ status: "proposed", day: "2026-12-06" })).includes("06.12. (Wochenende)"));
  const run = { ...mk({ status: "running" }), ...rd({ mock: { ...MOCK0, state: "open", rundeId: "rd-mock" } }) }, sub = T(mk({ status: "submitted" }));
  check("running … skipped", eq(tap(run, "Probeklausur fortsetzen"), ['ResumeMock("rd-mock")']) && sub.includes("Abgegeben — wird bewertet")
    && !/starten|fortsetzen|Tag wählen/.test(sub) && T(mk({ status: "graded", score: 64, predictedScore: 70 })).includes(`Ergebnis ${pc(64)} · Prognose ${pc(70)}`)
    && mockOf(mk({ status: "skipped" })) === null && !steps(mk({ status: "skipped" })).includes("mock"));
  check("row mock; minutes", T({ mocks: [] }).includes("(90 Min") && T({ mocks: [], profiles: [] }).includes(`(${P.mock.defaultMinutes} Min,`));

  console.log("§4 Altklausur");
  const altP = pr({ hasAltklausur: true, moduleCode: "M5a" }), AD = "Altklausur auf Papier eintragen", pf = formIn(pn(altP), AD), ALT = { predicted: "100", actual: "64", date: TODAY };
  calls.length = 0;
  const sp = submit(pf, ALT), refused = submit(formIn(pn({ ...altP, onPaperMock: async () => false }), AD), ALT);
  await tick();
  const sent = calls.splice(0);
  [{ predicted: "101" }, { date: add(TODAY, 1) }].forEach((bad) => submit(pf, { ...ALT, ...bad }));
  check("Altklausur", has(textOf(pf), "Prognose (%)", "Ergebnis (%)", "Datum", "Eintragen") && sp.reset + sp.closed === 2
    && find(pf, (e) => e.props.name === "date")?.props.max === TODAY && eq(sent, [`PaperMock({"moduleCode":"M5a","teil":0,"date":"${TODAY}","predicted":100,"actual":64})`]) && calls.length === 0
    && refused.reset + refused.closed === 0);
  check("Altklausur: ticked + linked", !formIn(pn(), AD) && !formIn(pn(pr({ hasAltklausur: true, examId: null })), AD));

  console.log("§5 after the exam");
  const past = { examRows: [{ ...EXAM, date: "2026-10-01" }], readiness: [], mocks: [] }, nf = formIn(pn(past), "Nachprüfung eintragen");
  calls.length = 0;
  const rs = submit(nf, { date: "2027-03-01" });
  submit(nf, { date: TODAY });
  submit(formIn(pn({ ...past, ...en }), "Add a resit"), { date: "2027-03-02" });
  await tick();
  check("resting; Nachprüfung", T(past).includes(`Klausur geschrieben — das Modul ruht (Ziel ${DT}).`)
    && !(t + T({ ...past, examRows: [{ ...EXAM, date: TODAY }] })).includes("geschrieben") && rs.reset === 1 && find(nf, (e) => e.type === "input")?.props.min === add(TODAY, 1)
    && eq(calls, ['AddExam("Nachprüfung","2027-03-01")', 'AddExam("Resit","2027-03-02")']));
  const teil = (t2: string) => ({ ...pr({ teil: 1, examId: "ex-t1" }, { id: "t2", teil: 2, examId: "ex-t2" }), readiness: [], mocks: [],
    examRows: [{ ...EXAM, id: "ex-t1", date: "2026-10-01" }, { ...EXAM, id: "ex-t2", date: t2 }] });
  const sc = pc(P.memory.successorTarget * 100), ahead = T(teil("2027-02-10")), su = (o: PP = {}, x?: Partial<MP>) => T({ ...o, ...pr({ successorCode: "M24", ...x }) }), un = { examId: null };
  check("Teil I kept; successor", has(ahead, `Teil I bleibt für Teil II aktiv (Ziel ${sc}).`, "Klausur · Teil II") && !ahead.includes("geschrieben")
    && su(past).includes(`(Ziel ${sc}).`) && su(past, un).includes(`(Ziel ${DT}).`) && T(teil("2026-10-05")).includes("geschrieben")
    && su().includes(`ruht (${sc})`) && su({}, un).includes(`ruht (${DT})`) && T(pr({}, { id: "pr-s4", semester: 4, examId: null })).includes(`ruht (${sc})`)
    && T(pr({}, { id: "pr-s2", semester: 2, examId: null })).includes(`ruht (${DT})`) && T(pr({}, { id: "pr-s4", semester: 4, moduleCode: "M6", examId: null })).includes(`ruht (${DT})`));

  console.log("§6 profile list");
  const unconf = pr({ confirmedAt: null }), fm0 = pn(pr({ formatMix: {} })), open = pn({ formOpen: "pr-m5", drafts: { "pr-m5": prof({ durationMin: 120, examId: null }) } }), trig = btn(open, "Bearbeiten");
  check("lines; confirm", has(t, `Ganzes Modul · Klausur 10.12.2026: Einfachwahl (SC) ${pc(40)} · Kurze`)
    && T(unconf).includes("10.12.2026: Standard, bis") && eq(tap(unconf, PB), ['ConfirmProfile("pr-m5")']) && off(btn(pn({ ...unconf, saving: true }), PB))
    && !btn(fm0, PB) && ph(fm0).includes("2026: Standard, bis"));
  check("edit seeds, toggles", eq(tap({}, "Bearbeiten"), [`OpenForm("pr-m5",${js(prof())})`]) && eq(tap({ formOpen: "pr-m5" }, "Bearbeiten"), ["CloseForm()"])
    && tap(pr({ moduleCode: "S:x" }), "Bearbeiten")[0]?.includes('"moduleCode":""') === true
    && trig?.props["aria-controls"] === profileFormId("pr-m5") && trig?.props["aria-expanded"] === true && byId(open, "input", "-duration")?.props.value === 120
    && !off(find(open, (e) => e.type === "option" && e.props.value === "ex-m5")));
  const seed0 = prof({ id: null, formatMix: {}, durationMin: null, aids: [], software: null, source: null, confirmedAt: null }), K0 = newProfileKey(MOD, 0);
  const none = T({ profiles: [] }), dmod = { module: { ...MOD, moduleCode: "S:statistik-ii" }, profiles: [] };
  check("none: default, seeds Teil 0", K0 === "new|3|Statistik II|0" && none.includes("Modulprofil Standard, bis du das Klausurformat eingetragen hast Profil ausfüllen")
    && !/fehlt/.test(none) && eq(tap({ profiles: [] }, "Profil ausfüllen"), [`OpenForm("${K0}",${js(seed0)})`]) && eq(newProfileDraft(dmod.module, 2, null), { ...seed0, moduleCode: "", teil: 2, examId: null }) && !T(dmod).includes("S:"));
  const add1 = tap({}, "Teil hinzufügen"), ext = pn({ formOpen: newProfileKey(MOD, 1) });
  check("add a Teil", choice(ext, "Teilklausur I")?.props.checked === true && off(find(ext, (e) => e.props.value === "ex-m5"))
    && eq(add1, [`OpenForm("${newProfileKey(MOD, 1)}",${js({ ...seed0, teil: 1, examId: null })})`]) && !btn(pn(teil("2027-02-10")), "Teil hinzufügen"));
  check("EN panel", has(T({ ...en, ...rd({ windowUnplaced: 3, sweepsMissed: 4 }) }) + T({ ...en, ...prop, ...unconf }) + T({ ...en, ...past }),
    "Thursday, 10 Dec 2026 · in 30 days", "refresh window 30 Nov–8 Dec", `Forecast for exam day: ${pe(72)} of`, "4 exam reviews not reached",
    "Suggestion: 5 Dec (weekend)", `module is dormant (target ${pe(P.memory.dormantTarget * 100)})`, "Default until you enter the exam format",
    `then · dormant (${pe(P.memory.dormantTarget * 100)})`, "exam 10 Dec", "no new depths"));

  console.log("§7 profile form");
  const drafts: MP[] = [];
  const fp = (o: Partial<ConceptProfileFormProps> = {}) => h(ConceptProfileForm, { formKey: "pr-m5", draft: prof(), examRows: [EXAM], language: "german", saving: false, error: null,
    ...H, onDraft: (d: MP) => { drafts.push(d); }, onSave: rec("s"), onClose: rec("c"), ...o });
  const F = (o?: Partial<ConceptProfileFormProps>) => ph(fp(o)), last = () => drafts[drafts.length - 1], d = (o: Partial<MP>) => ({ draft: prof(o) });
  const f2 = F(d({ teil: 2 })), at = "Modulk|Teil ganzes|Klausur —|Dauer|Aufgabenf|Hilfsm|Prüfungsl|Software|Nachf|Teil II p|Altklausur v|Quelle|Hinweis"
    .split("|").map((x) => f2.indexOf(x));
  check("fields in book order", f2.startsWith("Modulprofil Aus TraiNex, Modulhandbuch oder von der Dozentin — bestimmt,") && at.every((i, k) => i > 0 && (k === 0 || i > at[k - 1])));
  change(byId(fp(), "input", "-code"), "M24");
  check("derived code empty", byId(fp(d({ moduleCode: "S:statistik-ii" })), "input", "-code")?.props.value === "" && byId(fp(), "input", "-code")?.props.value === "M5" && last().moduleCode === "M24");
  const half = d({ formatMix: { sc: 40, open_short: 30 } }), fh = F(half);
  const step = (tree: ReactNode, f: string, x: string) => find(tree, (e) => e.props["aria-label"] === `${label(EXAM_FORMAT_LABEL, f, true)}: ${x}${pc(5)}`);
  fire(step(fp(half), "sc", "+"), "onClick");
  check("steppers; sum, rest, 100 %", eq([...html(fp()).matchAll(/data-format="([a-z_]+)"/g)].map((m) => m[1]), [...EXAM_FORMATS])
    && has(fh, `Summe ${pc(70)} — noch ${pc(30)} offen`, `Die Anteile müssen ${pc(100)} ergeben.`) && off(btn(fp(half), PB)) && eq(last().formatMix, { sc: 45, open_short: 30 }));
  fire(step(fp(), "open_short", "−"), "onClick");
  const down = last().formatMix;
  fire(step(fp(d({ formatMix: { sc: 5, case: 95 } })), "sc", "−"), "onClick");
  check("100 %: valid, + off, − steps", F().includes(`Summe ${pc(100)} — noch ${pc(0)} offen`) && !F().includes("müssen")
    && EXAM_FORMATS.every((f) => off(step(fp(), f, "+"))) && eq(down, { sc: 40, open_short: 25, case: 30 }) && eq(last().formatMix, { case: 95 })
    && has(F(d({ formatMix: { sc: 60, case: 50 } })), `Summe ${pc(110)} — noch ${pc(0)} offen`, "müssen"));
  const unk = fp(d({ formatMix: {}, software: null })), fu = ph(unk), mixes: unknown[] = [];
  for (const x of [d({ formatMix: {}, software: null }), d({ formatMix: {}, software: "spss" }), d({})]) { change(choice(fp(x), "Format noch unbekannt")); mixes.push(last().formatMix); }
  check("unknown format: steppers off", choice(unk, "Format noch unbekannt")?.props.checked === true
    && hosts(unk).filter((e) => /: [+−]/.test(String(e.props["aria-label"]))).every(off) && !fu.includes("Summe") && eq(mixes, [DEFAULT_CONTENT_MIX, DEFAULT_STATS_MIX, {}])
    && fu.includes(`Bis dahin gilt der Standard: ${pc(P.format.defaultClosedShare * 100)} deiner Kurzfragen als Einfachwahl, dazu „Stimmt das?“-Aussagen; alles andere offen.`));
  change(choice(fp(d({ teil: 2 })), "Teil II prüft auch Teil I"));
  const cumul = last().teilScope;
  change(choice(fp(d({ teil: 2, teilScope: "cumulative" })), "Teilklausur I"));
  check("Teil II scope", cumul === "cumulative" && last().teil === 1 && last().teilScope === "own" && !/Teil II prüft/.test(F() + F(d({ teil: 1 }))));
  const opts = hosts(byId(fp({ ...d({ examId: null }), takenExamIds: ["ex-m5"] }), "select", "-exam")).filter((e) => e.type === "option");
  change(byId(fp(), "select", "-exam"));
  const me = find(fp(), isME);
  check("exam select, add date", eq(opts.map((e) => [textOf(e), e.props.disabled]), [["— keine —", undefined], ["Klausur · 10.12.2026", true]])
    && last().examId === null && F().includes("Termin eintragen") && me?.props.onAdd === H.onAddExam);
  press(fp(), "Formelsammlung");
  const two = last().aids;
  change(choice(fp(), "Folien + Buchkapitel"));
  const book = last().literature;
  change(byId(fp(d({ literature: { slides: true, chapters: [""] } })), "textarea", "-chapters"), "K4: Lagemaße\n\n  K5 \n");
  check("aids; chapters", eq(two, ["Taschenrechner", "Formelsammlung"]) && eq(book, { slides: true, chapters: [""] })
    && !byId(fp(), "textarea", "-chapters") && eq(last().literature.chapters, ["K4: Lagemaße", "K5"]));
  change(byId(fp(), "select", "-source"), "lecturer");
  const short = fp(d({ durationMin: 9 }));
  check("Quelle; Dauer 10–240; note", last().source === "lecturer" && ph(short).includes("10–240 Minuten") && off(btn(short, "Speichern")) && F(d({ note: "Studien" })).includes("7/300"));
  calls.length = 0;
  press(fp(), PB);
  press(fp(), "Speichern");
  fire(find(fp(), (e) => e.props["aria-label"] === "Schließen"), "onClick");
  check("confirm, save, close", eq(calls, ["s(true)", "s(false)", "c()"]) && btn(fp({ saving: true }), "Speichern")?.props["aria-busy"] === true
    && /<p role="alert"[^>]*>Kürzel vergeben</.test(html(fp({ error: "Kürzel vergeben" }))));
  check("EN form", has(F({ ...en, ...d({ teil: 2, formatMix: { sc: 40, open_short: 30 } }) }), "Module profile", `Sum ${pe(70)} — ${pe(30)} left`, `Shares must add up to ${pe(100)}.`,
    "Part II also covers Part I"));
  const deu = { language: "deutsch" };
  check("„deutsch“ reads German", F(deu).startsWith("Modulprofil Aus") && find(fp(deu), isME)?.props.language === "german" && T(deu).includes(HEAD)
    && find(pn(deu), isME)?.props.language === "german" && find(fp(en), isME)?.props.language === "english");

  console.log("§8 load states, calibration, text pins");
  const sc2 = pn({ examRows: [EXAM, { ...EXAM, id: "ex-m4", semester: 2 }], loading: true }), ed = find(sc2, isME);
  const cold = { profiles: [], examRows: [], readiness: [], mocks: [], calibration: null, module: { ...MOD, exams: [row()] } };
  const lo = pn({ ...cold, loading: true }), fl = pn(cold), flt = ph(fl);
  check("ModuleExams rows", eq(ed?.props.exams, [EXAM]) && ed?.props.onAdd === H.onAddExam && !ph(sc2).includes("geladen"));
  const cl = (o?: PP) => find(pn(o), (e) => e.type === ConceptCalibration)?.props;
  check("its module's calibration", cl()?.moduleCode === "M5" && cl()?.calibration === CAL && cl({ language: "deutsch" })?.language === "deutsch"
    && cl({ calibration: null })?.calibration === null);
  check("unloaded", ph(lo).includes("Prüfung und Profil werden geladen …") && !find(lo, isME) && !find(fl, isME)
    && has(flt, "Profil ließen sich nicht laden. Nochmal laden", HEAD, "geplant für 02.12. (Klausurformat)")
    && !/Modulprofil|Profil ausfüllen|geladen …/.test(flt) && eq(tap(cold, "Nochmal laden"), ["Reload()"]));
  const code = "ExamPanel ProfileForm Calibration".split(" ").map((f) => fs.readFileSync(new URL(`../src/components/concepts/Concept${f}.tsx`, import.meta.url), "utf8"));
  const px = (w: string) => Number(/^\[(\d+)px\]$/.exec(w)?.[1] ?? (/^[\d.]+$/.test(w) ? +w * 4 : /^(sm|md|lg|\d?xl)$/.test(w) ? 384 : 0));
  const wide = code.flatMap((s) => [...s.matchAll(/(?<![\w:-])((?:min-|max-)?w-(\[[^\]\s]+\]|[\w.]+))/g)].filter((m) => px(m[2]) > 343).map((m) => m[1]));
  check("no fetch, listener, hook", code.every((s) => !/\bfetch\(/.test(s) && !s.includes("addEventListener") && !s.includes("@/hooks/") && s.startsWith('"use client";\n')));
  check("no width > 343 px", wide.length === 0 && px("[344px]") > 343 && px("88") > 343 && px("xs") < 343);
  check("policy values only", !/(?:75|85|20) ?%|E−(?:21|10|7)\b/.test(code.join("\n").replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "")));

  console.log("§9 [VIS13-2] the exam dates at 375 px (ModuleExams' own `stack` rendering: tests/test-concept-library-14.ts §7)");
  check("the panel and the profile form stack their ModuleExams (v1's library, which passed nothing, left on 2026-11-29)",
    find(pn(), isME)?.props.stack === true && find(fp(), isME)?.props.stack === true);

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall conceptlibrary exam panel and profile checks passed");
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
