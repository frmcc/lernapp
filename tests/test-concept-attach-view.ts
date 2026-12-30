// @suite conceptattach
// Kontrollfragen und Seminare, the section (spec §1, §2.13; build step 8), part 1: one attached file (ConceptAttachList) and the
// upload's focus (ConceptAttachSummary), rendered with react-dom/server from statistics fixtures in German and English, their
// buttons pressed in the element tree. Part 2 (the section, the wiring, the hook's rules, text pins): tests/test-concept-attach-view-2.ts.
import { createElement as h } from "react";
import { ConceptAttachList, ConceptAttachSummary, type ConceptAttachSummaryProps } from "../src/components/concepts/ConceptAttachList";
import { ATTACH_TEXT, type AttachFocusView } from "../src/lib/concepts/concept-attach-view";
import type { LectureSegment } from "../src/lib/concepts/library-views";
import { C, ITEM, M, QDE, QEN, QUESTIONS, R, SEMINAR, checker, hosts, listOf, noop, tap } from "./concept-attach-view-harness";

const { check, texts, done } = checker();

console.log("§1 one attached file: its questions, parts, practice and unmapped ones, its status and buttons (DE, EN)");
{
  texts([
    ["ready: the questions with slides and concepts, the parts a) b), practice and unmapped said; „Fokus an“, „Neu zuordnen“, „Entfernen“", listOf(ITEM()),
      `${R} ${QDE} Fokus an Neu zuordnen Entfernen`],
    ["…EN", listOf(ITEM(), {}, "english"), `Check questions · Kontrollfragen_Skalen.pdf ${QEN} Focus on Map again Remove`],
    ["no remap hint while none is offered", listOf(ITEM({ questions: [] })),
      `${R} Fokus an Neu zuordnen Entfernen`],
    ["the remap hint: a newer lecture the mapping did not see", listOf(ITEM({ questions: [], remapOffered: true })),
      `${R} Seit der Zuordnung kam eine neue Vorlesung dazu — „Neu zuordnen“ sucht auch dort (zwei KI-Aufrufe). Fokus an Neu zuordnen Entfernen`],
    ["…EN", listOf(ITEM({ questions: [], remapOffered: true }), {}, "english"),
      "Check questions · Kontrollfragen_Skalen.pdf A newer lecture arrived since the mapping — “Map again” searches it too (two AI calls). Focus on Map again Remove"],
    ["a seminar: its remarks (plus, minus: code's reading) with slides and concepts, a seminar-only topic, what was dropped", listOf(SEMINAR),
      "Seminar · SE_04.pdf Laut Seminar wichtig: „Die Skalenniveaus sind klausurrelevant.“ S. 4 → Skalenniveaus Laut Seminar nicht klausurrelevant: „Die Herleitung der Formel ist "
      + "nicht klausurrelevant.“ → Herleitung Nur im Seminar (auf keiner Folie dieser Vorlesung): Variablentypen in JASP (S. 11) 2 Einträge standen nicht wörtlich in der Datei "
      + "und wurden verworfen. Fokus an Neu zuordnen Entfernen"],
    ["…EN", listOf(SEMINAR, {}, "english"),
      "Seminar · SE_04.pdf Important according to the seminar: “Die Skalenniveaus sind klausurrelevant.” p. 4 → Skalenniveaus Not exam-relevant according to the seminar: “Die "
      + "Herleitung der Formel ist nicht klausurrelevant.” → Herleitung Only in the seminar (on no slide of this lecture): Variablentypen in JASP (p. 11) 2 entries were not "
      + "verbatim in the file and dropped. Focus on Map again Remove"],
    ["a Kontrollfragen remark names its file", listOf(ITEM({ questions: [], statements: [{ ...SEMINAR.statements[0] }] })),
      `${R} Laut Kontrollfragen wichtig: „Die Skalenniveaus sind klausurrelevant.“ S. 4 → Skalenniveaus Fokus an Neu zuordnen Entfernen`],
    ["…EN", listOf(ITEM({ questions: [], statements: [{ ...SEMINAR.statements[1] }] }), {}, "english"),
      "Check questions · Kontrollfragen_Skalen.pdf Not exam-relevant according to the check questions: “Die Herleitung der Formel ist nicht klausurrelevant.” → Herleitung "
      + "Focus on Map again Remove"],
    ["the guard: no question hits this lecture", listOf(ITEM({ questions: [QUESTIONS[3]], guardOff: true })),
      `${R} ${ATTACH_TEXT.guard.de} 1. Wie berechnet man ein Konfidenzintervall? Keine Folie dieser Vorlesung beantwortet sie. Fokus an Neu zuordnen Entfernen`],
    ["…EN", listOf(ITEM({ questions: [], guardOff: true }), {}, "english"), `Check questions · Kontrollfragen_Skalen.pdf ${ATTACH_TEXT.guard.en} Focus on Map again Remove`],
    ["focus off: said, the guard not; the switch reads „Fokus aus“", listOf(ITEM({ questions: [], focusOn: false, guardOff: true })),
      `${R} Fokus aus — du lernst diese Vorlesung wieder wie vorher; was du in der Zwischenzeit gelernt hast, bleibt in deinen Wiederholungen. Fokus aus Neu zuordnen Entfernen`],
    ["…EN", listOf(ITEM({ questions: [], focusOn: false }), {}, "english"),
      "Check questions · Kontrollfragen_Skalen.pdf Focus off — you study this lecture as before; what you learned in the meantime stays in your reviews. Focus off Map again Remove"],
    ["L12: focus off while another file of the module still acts: that one acts on", listOf(ITEM({ questions: [], focusOn: false, othersOn: true })),
      `${R} Fokus dieser Datei aus — die anderen angehängten Dateien wirken weiter. Fokus aus Neu zuordnen Entfernen`],
    ["…EN", listOf(ITEM({ questions: [], focusOn: false, othersOn: true }), {}, "english"),
      "Check questions · Kontrollfragen_Skalen.pdf Focus of this file off — the other attached files still apply. Focus off Map again Remove"],
    ["mapping: the line, no switch and no „Neu zuordnen“ before a first mapping", listOf(ITEM({ status: "mapping", questions: [] })),
      `${R} Ordne die Fragen den Folien zu … Entfernen`],
    ["…EN", listOf(ITEM({ status: "mapping", questions: [] }), {}, "english"), "Check questions · Kontrollfragen_Skalen.pdf Mapping the questions to the slides … Remove"],
    ["waiting for free calls; a re-map keeps the old mapping on screen and its switch", listOf(ITEM({ status: "waiting", questions: [QUESTIONS[0]], remapOffered: true })),
      `${R} Wartet auf freie Abo-Aufrufe … 1. Welche fünf Skalenniveaus gibt es? Erläutern Sie jedes kurz. S. 4 S. 5 → Skalenniveaus Fokus an Entfernen`],
    ["…EN", listOf(ITEM({ status: "waiting", questions: [] }), {}, "english"), "Check questions · Kontrollfragen_Skalen.pdf Waiting for free subscription calls … Remove"],
    ["failed: the sentence, „Nochmal versuchen“ and „Neu zuordnen“", listOf(ITEM({ status: "failed", questions: [] })),
      `${R} Zuordnung fehlgeschlagen — an deinem Lernplan hat sich nichts geändert. Nochmal versuchen Neu zuordnen Entfernen`],
    ["…EN", listOf(ITEM({ status: "failed", questions: [] }), {}, "english"),
      "Check questions · Kontrollfragen_Skalen.pdf Mapping failed — your study plan did not change. Try again Map again Remove"],
    ["„Entfernen“ armed", listOf(ITEM({ questions: [] }), { armed: true }), `${R} Fokus an Neu zuordnen Wirklich entfernen? Dein Plan wird wie vorher — Gelerntes bleibt.`],
    ["…EN", listOf(ITEM({ questions: [] }), { armed: true }, "english"),
      "Check questions · Kontrollfragen_Skalen.pdf Focus on Map again Really remove? Your plan goes back to how it was — what you learned stays."],
    ["L12: armed while another file still acts", listOf(ITEM({ questions: [], othersOn: true }), { armed: true }),
      `${R} Fokus an Neu zuordnen Wirklich entfernen? Die anderen angehängten Dateien wirken weiter — Gelerntes bleibt.`],
    ["…EN", listOf(ITEM({ questions: [], othersOn: true }), { armed: true }, "english"),
      "Check questions · Kontrollfragen_Skalen.pdf Focus on Map again Really remove? The other attached files still apply — what you learned stays."],
    ["a refused action under the buttons", listOf(ITEM({ questions: [] }), { error: ATTACH_TEXT.state.de }), `${R} Fokus an Neu zuordnen Entfernen ${ATTACH_TEXT.state.de}`],
  ]);
  const html = M(listOf(ITEM({ status: "failed", questions: [QUESTIONS[0]] }), { error: "x" }));
  check("the status line is the card's focus home (tabindex -1) and holds a polite status region; the error is an alert",
    /data-tap="attach:status:a1" tabindex="-1"/.test(html) && html.includes('role="status"') && html.includes('role="alert"'));
  check("a slide chip opens its slide (the lecture of the slide's upload, its file and page)",
    html.includes('href="/api/concepts/source/L1?source=S1#page=4"'));
  const calls: string[] = [];
  const rec = (name: string) => (...a: unknown[]) => { calls.push(`${name}:${a.join(",")}`); };
  const press = (busy: boolean, focusOn: boolean) => {
    const els = hosts(ConceptAttachList({ item: ITEM({ status: "failed", focusOn }), language: "german", busy, armed: false, error: null,
      onFocus: rec("focus"), onRemap: rec("remap"), onRetry: rec("retry"), onRemove: rec("remove") }));
    for (const k of ["focus", "retry", "remap", "remove"]) (tap(els, `attach:${k}:a1`)?.props.onClick as (() => void) | undefined)?.();
    return els;
  };
  const els = press(false, true);
  check("its buttons: the switch turns the focus off (aria-pressed), retry, remap and remove for this file", JSON.stringify(calls) === JSON.stringify(["focus:a1,false", "retry:a1", "remap:a1", "remove:a1"])
    && tap(els, "attach:focus:a1")?.props["aria-pressed"] === true, calls);
  calls.length = 0;
  press(false, false);
  check("…a switched-off file turns it on", calls[0] === "focus:a1,true", calls);
  calls.length = 0;
  const busy = press(true, true);
  check("…busy: every button waits (aria-disabled, aria-busy, never disabled) and sends nothing", calls.length === 0
    && ["focus", "retry", "remap", "remove"].every((k) => { const p = tap(busy, `attach:${k}:a1`)?.props; return p?.["aria-disabled"] === true && p["aria-busy"] === true && p.disabled === undefined; }), calls);
}

console.log("§2 the upload's focus: foreground, background, the recognition days, no exam, the capacity, the Kern hints");
{
  const F = (o: Partial<AttachFocusView> = {}): AttachFocusView => ({ fg: [], bg: [], lifted: 0, kernWithout: [], kernSuggest: [], ...o });
  const fg = [C("c1", "Skalenniveaus"), C("c2", "Nominalskala")], bg = [C("c5", "Messgenauigkeit"), C("c6", "Variablentypen")];
  const exam = { sweepFrom: "2027-02-23", sweepTo: "2027-03-05", capacity: 108, waiting: 40, late: false };
  const late = { sweepFrom: "", sweepTo: "", capacity: 0, waiting: 40, late: true };
  const sum = (o: Partial<ConceptAttachSummaryProps> = {}, language = "german") => h(ConceptAttachSummary, { focus: F(), exam: null, noExam: false, language, onSegment: noop, ...o });
  texts([
    ["nothing to say: nothing", sum(), ""],
    ["fg and bg with the exam: „ab {TT.MM.}“, the background names behind a disclosure", sum({ focus: F({ fg, bg }), exam }),
      "Im Fokus (2): Skalenniveaus, Nominalskala — sie kommen zuerst dran, bekommen vor der Klausur sicher eine Auffrischung und zählen in der Probeklausur am meisten. "
      + "Im Hintergrund (2) — bis zur Klausur keine Wiederholung, dann eine kurze Erkennungsrunde ab 23.02. In der Bibliothek bleiben sie; ihre T1-Fakten bleiben im Plan. Messgenauigkeit, Variablentypen"],
    ["…EN", sum({ focus: F({ fg, bg }), exam }, "english"),
      "In focus (2): Skalenniveaus, Nominalskala — they come first, are sure to get a refresh before the exam and count most in the mock exam. "
      + "In the background (2) — no review until the exam, then one short recognition round from 23/02. They stay in the library; their T1 facts stay in the plan. Messgenauigkeit, Variablentypen"],
    ["A1 / C10: how many of its concepts the focus newly scheduled (k of the n)", sum({ focus: F({ fg, lifted: 1 }), exam }),
      "Im Fokus (2, davon 1 neu eingeplant): Skalenniveaus, Nominalskala — sie kommen zuerst dran, bekommen vor der Klausur sicher eine Auffrischung und zählen in der Probeklausur am meisten."],
    ["…EN", sum({ focus: F({ fg, lifted: 1 }), exam }, "english"),
      "In focus (2, 1 newly scheduled): Skalenniveaus, Nominalskala — they come first, are sure to get a refresh before the exam and count most in the mock exam."],
    ["no exam and a background: no recognition round promised, the line that it never comes up", sum({ focus: F({ bg }), noExam: true }),
      "Im Hintergrund (2) — bis zur Klausur keine Wiederholung. In der Bibliothek bleiben sie; ihre T1-Fakten bleiben im Plan. Messgenauigkeit, Variablentypen "
      + "Ohne Klausurtermin kommt der Hintergrund gar nicht mehr dran — trag den Termin unter „Prüfung & Profil“ ein."],
    ["…EN", sum({ focus: F({ bg }), noExam: true }, "english"),
      "In the background (2) — no review until the exam. They stay in the library; their T1 facts stay in the plan. Messgenauigkeit, Variablentypen "
      + "Without an exam date the background never comes up again — enter the date under “Exam & profile”."],
    ["C9 / S3: no study day left in the recognition days (late: past, off, sick or 0 minutes): no NEW round — a sweep placed on today is "
      + "still served —, no date, no capacity line though rows wait", sum({ focus: F({ bg }), exam: late }),
      "Im Hintergrund (2) — vor dieser Klausur keine neue Erkennungsrunde mehr: in den Tagen dafür bleibt kein Lerntag. In der Bibliothek bleiben sie; ihre T1-Fakten bleiben im Plan. "
      + "Messgenauigkeit, Variablentypen"],
    ["…EN", sum({ focus: F({ bg }), exam: late }, "english"),
      "In the background (2) — no new recognition round before this exam any more: no study day is left in the days for it. They stay in the library; their T1 facts stay in the plan. "
      + "Messgenauigkeit, Variablentypen"],
    ["S3: a capacity of 0 for any other reason: no „ab {TT.MM.}“ (the capacity line says the rest)", sum({ focus: F({ bg: bg.slice(0, 1) }), exam: { ...exam, capacity: 0, waiting: 0 } }),
      "Im Hintergrund (1) — bis zur Klausur keine Wiederholung, dann eine kurze Erkennungsrunde. In der Bibliothek bleiben sie; ihre T1-Fakten bleiben im Plan. Messgenauigkeit"],
    ["…EN", sum({ focus: F({ bg: bg.slice(0, 1) }), exam: { ...exam, capacity: 0, waiting: 0 } }, "english"),
      "In the background (1) — no review until the exam, then one short recognition round. They stay in the library; their T1 facts stay in the plan. Messgenauigkeit"],
    ["…late and nothing else to say: nothing", sum({ focus: F(), exam: late }), ""],
    ["the capacity: only when the module's waiting sweeps outnumber it", sum({ focus: F({ bg: bg.slice(0, 1) }), exam: { ...exam, capacity: 24, waiting: 31 } }),
      "Im Hintergrund (1) — bis zur Klausur keine Wiederholung, dann eine kurze Erkennungsrunde ab 23.02. In der Bibliothek bleiben sie; ihre T1-Fakten bleiben im Plan. Messgenauigkeit "
      + "Vor der Klausur passen etwa 24 Erkennungsfragen in die Wiederholungstage (23.02.–05.03.); in diesem Modul warten 31. Was nicht passt, fällt weg."],
    ["…EN", sum({ focus: F(), exam: { ...exam, capacity: 24, waiting: 31 } }, "english"),
      "Before the exam about 24 recognition questions fit into the review days (23/02–05/03); 31 are waiting in this module. What does not fit is dropped."],
    ["…equal: not shown", sum({ focus: F(), exam: { ...exam, capacity: 31, waiting: 31 } }), ""],
    ["Kern without a question, at most two suggestions, the swap button", sum({ focus: F({ fg, kernWithout: [C("k1", "Messen")],
      kernSuggest: [{ ...C("c1", "Skalenniveaus"), questions: 3 }, { ...C("c2", "Nominalskala"), questions: 2 }, { ...C("c3", "Ordinalskala"), questions: 2 }] }) }),
      "Im Fokus (2): Skalenniveaus, Nominalskala — sie kommen zuerst dran, bekommen vor der Klausur sicher eine Auffrischung und zählen in der Probeklausur am meisten. "
      + "Kern ohne Kontrollfrage: Messen — bleibt im Kern. Für den Kern geeignet: Skalenniveaus (3 Kontrollfragen) Für den Kern geeignet: Nominalskala (2 Kontrollfragen) "
      + "Im Reiter Konzepte tauschen"],
    ["…EN", sum({ focus: F({ kernWithout: [C("k1", "Messen")], kernSuggest: [{ ...C("c1", "Skalenniveaus"), questions: 3 }] }) }, "english"),
      "Core without a check question: Messen — stays in the core. Suited to the core: Skalenniveaus (3 check questions) Swap in the Concepts tab"],
    ["a suggestion without a Kern line: not shown", sum({ focus: F({ fg, kernSuggest: [{ ...C("c1", "Skalenniveaus"), questions: 3 }] }) }),
      "Im Fokus (2): Skalenniveaus, Nominalskala — sie kommen zuerst dran, bekommen vor der Klausur sicher eine Auffrischung und zählen in der Probeklausur am meisten."],
  ]);
  const segs: LectureSegment[] = [];
  const els = hosts(ConceptAttachSummary({ focus: F({ kernWithout: [C("k1", "Messen")] }), exam: null, noExam: false, language: "german", onSegment: (s) => { segs.push(s); } }));
  (tap(els, "attach:kern")?.props.onClick as () => void)();
  check("„Im Reiter Konzepte tauschen“ opens „Konzepte“ and writes nothing", JSON.stringify(segs) === JSON.stringify(["concepts"]), segs);
  check("the background's names sit in a <details>", /<details[^>]*><summary[^>]*>.*Im Hintergrund \(2\).*<\/summary><p[^>]*>Messgenauigkeit, Variablentypen<\/p><\/details>/
    .test(M(sum({ focus: F({ bg }), exam }))));
}

done("conceptattach (the section's views, part 1)");
