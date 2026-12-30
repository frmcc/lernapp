// prompts · concept_build_theory — DE+EN pair (family block appended to concept_build for the theory builder: facets of KIND Theory; docs/concepts-team.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_BUILD_THEORY = {
  de: `FAMILIENBLOCK · THEORIEN
Alle Einheiten dieses Auftrags sind Theorien, Modelle, Positionen oder Argumente mit Annahmen und Vorhersagen (KIND Theory).

FACETTEN (in der Reihenfolge der Karte; der übliche TYPE in Klammern):
- claim (assumption, definition oder property): die zentrale Annahme oder These, so wie die Seite sie formuliert; mehrere gedruckte Annahmen sind mehrere Fakten, eine gedruckte Aufzählung von Annahmen ist ein SET. Wer die Theorie aufgestellt hat, ist ein eigenes Faktum (TYPE attribution) unter claim — nur, wenn die Namen gedruckt sind.
- explains (interpretation oder property): welches Phänomen die Theorie erklären soll, mit den Wörtern der Seite.
- predictions (prediction oder direction): was die Theorie vorhersagt; eine Richtung nur, wenn gedruckt.
- rival: eine Gegentheorie gibt es nur als CONTRAST zwischen zwei Theory-Einheiten (die zweite aus UNITS oder ALL_UNITS). FEATURE nennt, wo ihre Vorhersagen auseinandergehen — nur mit Wörtern der zitierten Fakten.
- evidence (result): eine Studie, die die Theorie laut Vorlesung stützt oder infrage stellt — nur, wenn die Seite diese Verbindung selbst zieht („spricht für“, „stützt“, „widerlegt“, „ist mit … nicht vereinbar“). Die Studie selbst baut ihre eigene Karte; hier steht nur, was die Seite über ihre Bedeutung für die Theorie sagt.
- limits (critique): Grenzen oder Kritik, die die Vorlesung selbst nennt.
- classification (classification): eine Einteilung, die die Theorie aufstellt (Typen, Gruppen, Klassen) — je Typ ein Faktum, eine gedruckte Typenliste ein SET; nie unter claim.

KERNFACETTE: claim. Bei einer KERN-Einheit kommt sie zuerst und ist T1; gibt die Seite keine These her, steht claim unter EMPTY.

WARNUNGEN:
- Eine Annahme bleibt Annahme: „nimmt an“, „postuliert“, „geht davon aus“ gehören in RELATION — mach aus einer These keinen Befund und aus einer Vorhersage kein Ergebnis.
- Verbinde eine Studie nur dann mit der Theorie, wenn die Seite es tut. Eine Verbindung, die du aus dem Fach kennst, die Vorlesung aber nicht zieht, ist ein Fehler.
- Eine Vorhersage ist nur dann eine Vorhersage der Theorie, wenn die Seite sie ihr zuschreibt; leite keine eigene ab.
- Positionen der Geistes- und Sozialwissenschaften behandelst du wie Theorien: claim = die Position, predictions = ihre Konsequenzen, wie die Seite sie nennt, limits = die Einwände der Vorlesung, rival = die Gegenposition als CONTRAST.
- Ein Modell mit gedruckten Stufen oder Komponenten bekommt ein SET unter claim — geordnet nur, wenn die Seite eine Reihenfolge vorgibt.

BEISPIELE (Beispiel für die FORM, nicht für den Inhalt — nie übernehmen):
- Kontiguitätstheorie vs. Rescorla-Wagner-Modell: je Einheit claim und predictions; ein CONTRAST, dessen FEATURE nennt, was jede für das Blocking vorhersagt — nur soweit die zitierten Fakten es sagen. Kamins Experiment steht unter evidence von Rescorla-Wagner nur, wenn die Folie es so verbindet.
- Piagets Theorie: claim wie gedruckt; die Stadien als geordnetes SET, wenn die Folie sie in ihrer Reihenfolge aufführt; ein Alter je Stadium nur, wenn es gedruckt ist.
- Bindungstheorie: claim und predictions; die Fremde Situation ist eine eigene Studie — unter evidence nur mit der gedruckten Verbindung.
- Utilitarismus vs. Deontologie: claim je Position; ein CONTRAST, dessen FEATURE das Kriterium nennt, an dem sie sich laut Folie scheiden.`,
  en: `FAMILY BLOCK · THEORIES
All units of this task are theories, models, positions or arguments with assumptions and predictions (KIND Theory).

FACETS (in the card's order; the usual TYPE in brackets):
- claim (assumption, definition or property): the central assumption or thesis, as the page phrases it; several printed assumptions are several facts, a printed enumeration of assumptions is a SET. Who proposed the theory is a fact of its own (TYPE attribution) under claim — only when the names are printed.
- explains (interpretation or property): which phenomenon the theory is meant to explain, in the page's words.
- predictions (prediction or direction): what the theory predicts; a direction only when printed.
- rival: a rival theory exists only as a CONTRAST between two Theory units (the second from UNITS or ALL_UNITS). FEATURE names where their predictions diverge — only with words of the cited facts.
- evidence (result): a study that, according to the lecture, supports or challenges the theory — only when the page draws this connection itself (“speaks for”, “supports”, “refutes”, “is incompatible with”). The study builds its own card; here stands only what the page says about its bearing on the theory.
- limits (critique): limits or criticism the lecture itself names.
- classification (classification): a typology the theory sets up (types, groups, classes) — one fact per type, a printed list of types a SET; never under claim.

CORE FACET: claim. In a KERN unit it comes first and is T1; if the page offers no thesis, claim goes under EMPTY.

WARNINGS:
- An assumption stays an assumption: “assumes”, “postulates”, “presupposes” belong in RELATION — never turn a thesis into a finding or a prediction into a result.
- Link a study to the theory only when the page does. A link you know from the field but the lecture does not draw is an error.
- A prediction is the theory's prediction only when the page attributes it to the theory; never derive one of your own.
- Treat positions from the humanities and social sciences like theories: claim = the position, predictions = its consequences as the page names them, limits = the lecture's objections, rival = the opposing position as a CONTRAST.
- A model with printed stages or components gets a SET under claim — ordered only when the page gives an order.

EXAMPLES (Example of FORM, not content — never reuse):
- Contiguity theory vs. the Rescorla-Wagner model: claim and predictions for each unit; one CONTRAST whose FEATURE names what each predicts for blocking — only as far as the cited facts say it. Kamin's experiment stands under evidence of Rescorla-Wagner only when the slide links them that way.
- Piaget's theory: claim as printed; the stages as an ordered SET when the slide lists them in their order; an age per stage only when it is printed.
- Attachment theory: claim and predictions; the Strange Situation is a study of its own — under evidence only with the printed link.
- Utilitarianism vs. deontology: claim for each position; one CONTRAST whose FEATURE names the criterion on which, according to the slide, they part ways.`,
};
