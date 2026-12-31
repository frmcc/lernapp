// @suite conceptattach
// Kontrollfragen und Seminare, the section (spec §1, §2.13; build step 8), part 2: ConceptAttachSection from a faked hook result
// (loading, the empty state, the form, the Uni-Portal list, the cap, a refusal), the wiring through ConceptLectureDetail and
// ConceptTeamLectureRow, the pure rules the hook reads (`concept-attach-view.ts › attachRefusalText`, `› attachEnded`, `› attachDay`)
// and text pins on the new files (≤ 343 px, no fetch in a view). Part 1: tests/test-concept-attach-view.ts.
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { ConceptAttachSection, type ConceptAttachSectionProps } from "../src/components/concepts/ConceptAttach";
import { ConceptLectureDetail, type ConceptLectureDetailProps } from "../src/components/concepts/ConceptLectureDetail";
import { ConceptTeamLectureRow, type LectureRows } from "../src/components/concepts/ConceptLectureRow";
import type { UseConceptAttachResult } from "../src/hooks/useConceptAttach";
import { ATTACH_TEXT, attachDay, attachEnded, attachRefusalText, type AttachStatus, type AttachView } from "../src/lib/concepts/concept-attach-view";
import type { ConceptLectureSummary, LectureDetailView, LectureSegment } from "../src/lib/concepts/library-views";
import { ITEM, M, R, SEMINAR, T, checker, noop } from "./concept-attach-view-harness";

const { check, texts, done } = checker();

console.log("§3 the section: loading, the empty state, the form, the Uni-Portal list, the cap, a refusal (the hook's result faked)");
{
  const VIEW = (o: Partial<AttachView> = {}): AttachView => ({ lectureId: "L1", uniPortal: false, pollMs: null, max: 4, topics: [{ id: "L1", title: "Skalenniveaus" }],
    attachments: [], focus: { fg: [], bg: [], lifted: 0, kernWithout: [], kernSuggest: [] }, exam: null, noExam: false, ...o });
  const RESULT = (o: Partial<UseConceptAttachResult> = {}): UseConceptAttachResult => ({ view: VIEW(), loadState: "ok", kind: null, file: null, uniDid: null, uniOpen: false,
    uniLoading: false, sending: false, formError: null, cardError: null, busyIds: [], removeArmedId: null, pickKind: noop, pickFile: noop, pickUni: noop,
    toggleUni: async () => {}, attach: async () => {}, setFocus: async () => {}, remap: async () => {}, retry: async () => {}, remove: noop, reload: noop, ...o });
  const sec = (o: Partial<UseConceptAttachResult> = {}, language = "german", x: Partial<ConceptAttachSectionProps> = {}) =>
    h(ConceptAttachSection, { lectureId: "L1", language, attach: RESULT(o), onSegment: noop, ...x });
  const EMPTY_DE = "Kontrollfragen & Seminar Hast du Kontrollfragen oder Seminarfolien zu dieser Vorlesung? Häng sie an — dann lernst du vor allem, wonach gefragt wird.";
  const EMPTY_EN = "Check questions & seminar Do you have check questions or seminar slides for this lecture? Attach them — then you mainly study what is asked.";
  const SPLIT = [{ id: "L1", title: "Nominalskala" }, { id: "L2", title: "Ordinalskala" }, { id: "L3", title: "Intervallskala" }];
  const SCOPE_DE = "Gilt für alle 3 Themen dieser Vorlesung — einmal anhängen reicht: Nominalskala · Ordinalskala · Intervallskala";
  const SCOPE_EN = "Counts for all 3 topics of this lecture — attach once: Nominalskala · Ordinalskala · Intervallskala";
  // S3: static and true in every state — the round's days named, no round when the exam is nearer or has no date; EN „core“
  const HINT_DE = "Was keine Kontrollfrage berührt, rückt in den Hintergrund — deine T1-Themen und der Kern bleiben, wie sie sind. Hintergrund heißt: "
    + "keine Wiederholung bis kurz vor der Klausur, dann eine kurze Erkennungsrunde (etwa drei bis anderthalb Wochen vorher). Ist die Klausur schon näher "
    + "oder steht kein Termin fest, kommt der Hintergrund vorher nicht mehr dran.";
  const HINT_EN = "What no check question touches moves to the background — your T1 topics and the core stay as they are. Background means: no review "
    + "until shortly before the exam, then one short recognition round (about three to one and a half weeks before). If the exam is already closer or "
    + "has no date yet, the background does not come up again before it.";
  const SEM_DE = "Was das Seminar fragt und übt, kommt nach vorn. In den Hintergrund rückt nur, was es ausdrücklich als nicht klausurrelevant bezeichnet.";
  const SEM_EN = "What the seminar asks and practises comes first. Only what it explicitly calls not exam-relevant moves to the background.";
  // no kind picked: the „?“ beside the kinds explains both
  const FORM_DE = `Kontrollfragen Seminar Kontrollfragen: ${HINT_DE} Seminar: ${SEM_DE} Datei wählen (PDF oder Word)`;
  const FORM_EN = `Check questions Seminar Check questions: ${HINT_EN} Seminar: ${SEM_EN} Choose a file (PDF or Word)`;
  const uni = [{ did: "d1", title: "Lern- und Kontrollfragen Skalen", kind: "exercise" as const, day: "2026-10-23", suggested: "kontrollfragen" as const },
    { did: "d2", title: "SE 04 Messen", kind: "seminar" as const, day: null, suggested: "seminar" as const }];
  texts([
    ["before the first read: „Lädt…“", sec({ view: null, loadState: null }), "Kontrollfragen & Seminar Lädt…"],
    ["a failed first read: „Nochmal laden“", sec({ view: null, loadState: "failed" }), "Kontrollfragen & Seminar Konnte nicht geladen werden. Nochmal laden"],
    ["…EN", sec({ view: null, loadState: "failed" }, "english"), "Check questions & seminar Could not be loaded. Load again"],
    ["L9: a lecture that takes no attachment (404, a rebuilt one): the heading and why", sec({ view: null, loadState: "gone" }), `Kontrollfragen & Seminar ${ATTACH_TEXT.notHere.de}`],
    ["…EN", sec({ view: null, loadState: "gone" }, "english"), `Check questions & seminar ${ATTACH_TEXT.notHere.en}`],
    ["empty: the invitation (the heading's „?“) and the form (no portal without the grant)", sec(), `${EMPTY_DE} ${FORM_DE} Anhängen`],
    ["…EN", sec({}, "english"), `${EMPTY_EN} ${FORM_EN} Attach`],
    ["the grant: „Aus dem Uni-Portal“", sec({ view: VIEW({ uniPortal: true }) }), `${EMPTY_DE} ${FORM_DE} Aus dem Uni-Portal Anhängen`],
    ["Kontrollfragen picked: its hint", sec({ kind: "kontrollfragen" }), `${EMPTY_DE} Kontrollfragen Seminar ${HINT_DE} Datei wählen (PDF oder Word) Anhängen`],
    ["…EN", sec({ kind: "kontrollfragen" }, "english"), `${EMPTY_EN} Check questions Seminar ${HINT_EN} Choose a file (PDF or Word) Attach`],
    ["Seminar picked: its hint", sec({ kind: "seminar" }), `${EMPTY_DE} Kontrollfragen Seminar Was das Seminar fragt und übt, kommt nach vorn. In den Hintergrund rückt nur, `
      + "was es ausdrücklich als nicht klausurrelevant bezeichnet. Datei wählen (PDF oder Word) Anhängen"],
    ["…EN", sec({ kind: "seminar" }, "english"), `${EMPTY_EN} Check questions Seminar What the seminar asks and practises comes first. Only what it explicitly calls not `
      + "exam-relevant moves to the background. Choose a file (PDF or Word) Attach"],
    ["the portal list: „{Titel} · {Art} · {TT.MM.}“, a picked one named", sec({ view: VIEW({ uniPortal: true, uni }), uniOpen: true, uniDid: "d1", kind: "kontrollfragen" }),
      `${EMPTY_DE} Kontrollfragen Seminar ${HINT_DE} Datei wählen (PDF oder Word) Aus dem Uni-Portal Lern- und Kontrollfragen Skalen · Übung · 23.10. SE 04 Messen · Seminar `
      + "Gewählt: Lern- und Kontrollfragen Skalen Anhängen"],
    ["…EN", sec({ view: VIEW({ uniPortal: true, uni }), uniOpen: true }, "english"),
      `${EMPTY_EN} ${FORM_EN} From the Uni-Portal Lern- und Kontrollfragen Skalen · Exercise · 23/10 SE 04 Messen · Seminar Attach`],
    ["…empty", sec({ view: VIEW({ uniPortal: true, uni: [] }), uniOpen: true }),
      `${EMPTY_DE} ${FORM_DE} Aus dem Uni-Portal Im Uni-Portal liegt zu diesem Modul keine PDF- oder Word-Datei. Anhängen`],
    ["…EN", sec({ view: VIEW({ uniPortal: true, uni: [] }), uniOpen: true }, "english"),
      `${EMPTY_EN} ${FORM_EN} From the Uni-Portal The Uni-Portal has no PDF or Word file for this module. Attach`],
    ["…being read", sec({ view: VIEW({ uniPortal: true }), uniOpen: true, uniLoading: true }), `${EMPTY_DE} ${FORM_DE} Aus dem Uni-Portal Lädt… Anhängen`],
    ["…its read failed", sec({ view: VIEW({ uniPortal: true }), uniOpen: true }), `${EMPTY_DE} ${FORM_DE} Aus dem Uni-Portal ${ATTACH_TEXT.failedRequest.de} Anhängen`],
    ["sending: „Wird angehängt …“", sec({ kind: "seminar", sending: true }),
      `${EMPTY_DE} Kontrollfragen Seminar Was das Seminar fragt und übt, kommt nach vorn. In den Hintergrund rückt nur, was es ausdrücklich als nicht klausurrelevant `
      + "bezeichnet. Datei wählen (PDF oder Word) Wird angehängt …"],
    ["…EN", sec({ sending: true }, "english"), `${EMPTY_EN} ${FORM_EN} Attaching …`],
    ["a refusal under the form", sec({ formError: ATTACH_TEXT.pages.de }), `${EMPTY_DE} ${FORM_DE} Anhängen Zu viele Seiten: höchstens 40.`],
    ["at the cap: the cap's sentence, no form", sec({ view: VIEW({ attachments: [1, 2, 3, 4].map((i) => ITEM({ id: `a${i}`, questions: [] })) }) }),
      `${EMPTY_DE} ${Array(4).fill(`${R} Fokus an Neu zuordnen Entfernen`).join(" ")} An einer Vorlesung hängen höchstens 4 Dateien.`],
    // owner 2026-11-05: Kontrollfragen come for the whole lecture, the upload was split — one file counts for every topic
    ["a split upload: the line that its files count for all its topics, above the form", sec({ view: VIEW({ topics: SPLIT }) }),
      `${EMPTY_DE} ${SCOPE_DE} ${FORM_DE} Anhängen`],
    ["…EN", sec({ view: VIEW({ topics: SPLIT }) }, "english"),
      `${EMPTY_EN} ${SCOPE_EN} ${FORM_EN} Attach`],
    ["…and above the cards once a file hangs (opened at another topic: the same line, the same card)", sec({ view: VIEW({ lectureId: "L2", topics: SPLIT, attachments: [ITEM({ questions: [] })] }) }, "german", { lectureId: "L2" }),
      `${EMPTY_DE} ${SCOPE_DE} ${R} Fokus an Neu zuordnen Entfernen ${FORM_DE} Anhängen`],
    ["…a topic without a title by its place", sec({ view: VIEW({ topics: [SPLIT[0], { id: "L2", title: " " }] }) }),
      `${EMPTY_DE} Gilt für alle 2 Themen dieser Vorlesung — einmal anhängen reicht: Nominalskala · Thema 2 ${FORM_DE} Anhängen`],
  ]);
  check("…the open topic in bold, the others plain; one topic: no line", /<span class="font-medium text-ink-900">Nominalskala<\/span>/.test(M(sec({ view: VIEW({ topics: SPLIT }) })))
    && !/font-medium text-ink-900">Ordinalskala/.test(M(sec({ view: VIEW({ topics: SPLIT }) }))) && !T(sec()).includes("Gilt für alle"));
  const states = [VIEW(), VIEW({ exam: { sweepFrom: "", sweepTo: "", capacity: 0, waiting: 3, late: true } }), VIEW({ noExam: true }),
    VIEW({ exam: { sweepFrom: "2027-02-23", sweepTo: "2027-03-05", capacity: 108, waiting: 3, late: false } })];
  check("S3: the Kontrollfragen hint is the same in every exam state (none read yet, late, no exam, days ahead), DE and EN",
    states.every((view) => T(sec({ kind: "kontrollfragen", view })).includes(HINT_DE) && T(sec({ kind: "kontrollfragen", view }, "english")).includes(HINT_EN)));
  const withCard = M(sec({ view: VIEW({ attachments: [ITEM({ questions: [] }), SEMINAR] }), busyIds: ["a2"], removeArmedId: "a1", cardError: { id: "a2", text: "Nein." } }));
  check("one card per file: busy, armed and its refusal reach only their own card", (withCard.match(/aria-busy="true"/g) ?? []).length === 3
    && withCard.includes("Wirklich entfernen?") && (withCard.match(/Wirklich entfernen\?/g) ?? []).length === 1 && withCard.indexOf("Nein.") > withCard.indexOf("SE_04.pdf"));
  const form = M(sec({ kind: "seminar", view: VIEW({ uniPortal: true, uni }), uniOpen: true, uniDid: "d2" }));
  check("the kinds are a radiogroup (the picked one checked and in the tab order), the file input takes PDF and Word",
    form.includes('role="radiogroup"') && /role="radio" aria-checked="false" tabindex="-1" data-tap="attach:kind-kontrollfragen"/.test(form)
    && /role="radio" aria-checked="true" tabindex="0" data-tap="attach:kind-seminar"/.test(form) && form.includes('accept=".pdf,.docx"'));
  check("…no kind picked: the first one is in the tab order", /aria-checked="false" tabindex="0" data-tap="attach:kind-kontrollfragen"/.test(M(sec())));
  check("„Anhängen“ waits until a kind and a file are picked (aria-disabled, never disabled); a picked portal file is pressed",
    /data-tap="attach:submit" aria-disabled="true"/.test(M(sec({ kind: "seminar" }))) && !/data-tap="attach:submit" aria-disabled/.test(form)
    && !/<button[^>]* disabled=""/.test(form) && /data-tap="attach:uni-d2" aria-pressed="true"/.test(form));
  check("the heading is the section's last focus home; the refusal is an alert that takes a programmatic focus",
    /<h3 id="concept-attach-L1-heading" data-tap="attach:heading" tabindex="-1"/.test(form)
    && /data-tap="attach:error" tabindex="-1" role="alert"/.test(M(sec({ formError: "x" }))));
}

console.log("§4 the wiring: the detail renders the section under „Überblick“ only with a host; the row lends it to team lectures only");
{
  const D = { id: "L1", sourceId: "S1", argument: [], examHints: [], coverage: { verifiedFacts: 0, droppedFacts: 0, textlessPages: 0, contentPages: 0, coveredPages: 0, figurePages: 0 },
    concepts: [], facts: [], sets: [], figures: [] } as unknown as LectureDetailView;
  const host = { refreshBalance: noop, reloadDeck: noop, reloadLecture: noop };
  const det = (segment: LectureSegment, o: Partial<ConceptLectureDetailProps> = {}) => T(h(ConceptLectureDetail, { detail: D, language: "german", segment, onSegment: noop,
    revealed: new Set<string>(), onReveal: noop, onTrack: noop, capBlocked: {}, ...o }));
  check("„Überblick“ with a host: the section after the overview (its first read pending)",
    det("overview", { attachHost: host }) === "Überblick Konzepte Fakten Für diese Vorlesung gibt es noch keinen Überblick. Kontrollfragen & Seminar Lädt…", det("overview", { attachHost: host }));
  check("…without a host: the overview as before", det("overview") === "Überblick Konzepte Fakten Für diese Vorlesung gibt es noch keinen Überblick.", det("overview"));
  check("…another segment: none", det("concepts", { attachHost: host }) === "Überblick Konzepte Fakten Noch keine Konzepte.", det("concepts", { attachHost: host }));
  const lecture = (generation: "team" | "ladder") => ({ id: "L1", uploadId: "U1", semester: 3, subjectMain: "Statistik I", moduleCode: "M2", lectureNo: 1, title: "Skalenniveaus",
    status: "ready", createdAt: "2026-10-02T08:00:00.000Z", hasSource: false, generation, counts: { kern: 1, concepts: 2, facts: 2, sets: 0, figuresOpen: 0 }, build: null,
    rebuildable: false }) as unknown as ConceptLectureSummary;
  const rows = (attachHost?: LectureRows["attachHost"]): LectureRows => ({ details: { L1: D }, loadingDetails: new Set<string>(), openLectures: new Set(["L1"]), onToggle: noop,
    segments: {}, onSegment: noop, builds: null, revealed: new Set<string>(), onReveal: noop, onTrack: noop, capBlocked: {}, onRebuild: noop, onRetryBuild: noop,
    confirmingDeleteId: null, onDelete: noop, ...(attachHost ? { attachHost } : {}) });
  const row = (generation: "team" | "ladder", r: LectureRows) => T(h(ConceptTeamLectureRow, { lecture: lecture(generation), uploadTopics: 1, language: "german", rows: r }));
  check("a team lecture's open detail gets the rows' host", row("team", rows(host)).includes("Kontrollfragen & Seminar"), row("team", rows(host)));
  check("…a ladder lecture's does not; rows without a host lend none", !row("ladder", rows(host)).includes("Kontrollfragen & Seminar") && !row("team", rows()).includes("Kontrollfragen"));
}

console.log("§5 the rules the hook reads: a refusal's sentence, a mapping's end, the day");
{
  const de = (k: keyof typeof ATTACH_TEXT) => ATTACH_TEXT[k].de;
  const cases: [string, string, string][] = [
    ["no reply", attachRefusalText(0, null, "german"), de("notSent")],
    ["409 engine", attachRefusalText(409, "engine", "german"), de("engine")],
    ["409 state (a mapping open, nothing failed)", attachRefusalText(409, "state", "english"), ATTACH_TEXT.state.en],
    ["404 that is no sentence: gone", attachRefusalText(404, "Not found", "german"), de("gone")],
    ["404 of the portal: its own sentence", attachRefusalText(404, ATTACH_TEXT.uniGone.de, "german"), de("uniGone")],
    ["a refusal the server worded (409 the cap, in English)", attachRefusalText(409, ATTACH_TEXT.full.en, "english"), ATTACH_TEXT.full.en],
    ["422 of the page intake: its shared sentence", attachRefusalText(422, "Die Datei hat keinen lesbaren Text.", "german"), "Die Datei hat keinen lesbaren Text."],
    ["403 of the grant gate (no sentence)", attachRefusalText(403, "Konzept-Lernen is not unlocked for this account", "german"), de("failedRequest")],
    ["403 of the portal grant", attachRefusalText(403, ATTACH_TEXT.uniGrant.de, "german"), de("uniGrant")],
    ["400 of a malformed id", attachRefusalText(400, "Invalid id", "english"), ATTACH_TEXT.failedRequest.en],
    ["a 5xx", attachRefusalText(500, "Internal Server Error", "german"), de("failedRequest")],
  ];
  check("attachRefusalText: the section's own words where the answer is no sentence for him", cases.every(([, got, want]) => got === want), cases.filter(([, got, want]) => got !== want));
  const before = new Map<string, AttachStatus>([["a", "mapping"], ["b", "waiting"], ["c", "ready"], ["d", "mapping"]]);
  const ended = (next: [string, AttachStatus][]) => attachEnded(before, next.map(([id, status]) => ({ id, status })));
  check("attachEnded: a queued, running or waiting mapping now ready or failed — never a new, unchanged or still open one",
    ended([["a", "ready"]]) && ended([["b", "failed"]]) && ended([["d", "failed"], ["c", "ready"]]) && !ended([["c", "ready"], ["a", "mapping"], ["b", "waiting"]])
    && !ended([["e", "ready"]]) && !ended([]) && !ended([["c", "failed"]]));
  check("attachDay: „23.02.“, \"23/02\", nothing for a malformed day",
    attachDay("2027-02-23", "german") === "23.02." && attachDay("2027-02-23", "english") === "23/02" && attachDay("23.02.2027", "german") === "");
}

console.log("§6 text pins: the views are props only, nothing wider than a phone's 343 px, the hook has no listener");
{
  const text = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
  for (const f of ["components/concepts/ConceptAttach.tsx", "components/concepts/ConceptAttachList.tsx", "hooks/useConceptAttach.ts"]) {
    const s = text(f);
    const widths = [...s.matchAll(/\b(?:min-w|max-w|w|basis)-\[(\d+)px\]|\b(?:min-w|max-w|w|basis)-(\d+)\b|grid-cols-\[(\d+)px/g)].map((m) => (m[1] ? +m[1] : m[2] ? +m[2] * 4 : +m[3]));
    // (a byte limit stood here until 2026-11-30: file size is the size guard's, which never fails a suite — scripts/size-ratchet.ts)
    check(`${f}: "use client", no addEventListener, ≤ 343 px`, s.startsWith("\"use client\";") && !s.includes("addEventListener")
      && widths.every((w) => w <= 343), `${Math.max(0, ...widths)} px`);
  }
  const list = text("components/concepts/ConceptAttachList.tsx"), section = text("components/concepts/ConceptAttach.tsx");
  check("the views fetch nothing; the list imports no hook, the section only its own (useConceptAttach)", !/\bfetch\(/.test(list) && !/\bfetch\(/.test(section)
    && !list.includes("@/hooks/") && [...section.matchAll(/^import (?!type )[^;]*"@\/hooks\/([^"]+)"/gm)].map((m) => m[1]).join() === "useConceptAttach");
  const detail = text("components/concepts/ConceptLectureDetail.tsx");
  check("ConceptLectureDetail: the host a type import, the section one line under „Überblick“",
    detail.includes('import type { AttachHost } from "@/hooks/useConceptAttach";')
    && detail.includes('{seg === "overview" && attachHost && <ConceptAttach lectureId={detail.id} language={language} host={attachHost} onSegment={onSegment} />}'));
  const library = text("components/concepts/ConceptLibrary.tsx").replace(/\s+/g, " ");
  check("ConceptLibrary lends every team row the host: the desk's balance and deck, the lecture's detail read quietly",
    library.includes("attachHost: { refreshBalance: () => cl.sheetHost.refreshBalance(), reloadDeck: () => cl.sheetHost.reloadDeck(), reloadLecture: (id) => { void cl.loadDetail(id, true); } },"));
}

done("conceptattach (the section's views, part 2)");
