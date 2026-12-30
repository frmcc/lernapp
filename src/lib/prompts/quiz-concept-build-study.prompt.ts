// prompts · concept_build_study — DE+EN pair (family block appended to concept_build for the study builder: facets of KIND Study; docs/concepts-team.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_BUILD_STUDY = {
  de: `FAMILIENBLOCK · STUDIEN
Alle Einheiten dieses Auftrags sind benannte oder beschriebene empirische Studien und Befunde (KIND Study).

FACETTEN (in der Reihenfolge der Karte; der übliche TYPE in Klammern):
- authors (attribution): die Personen und das Jahr genau wie gedruckt — „Watson & Rayner (1920)“, nie nur „Watson“; bei drei und mehr Namen so viele, wie die Seite nennt, mit „et al.“, wenn sie es so schreibt.
- question (property): die Fragestellung der Studie, nur wenn die Seite sie nennt.
- design (design): Experiment, Quasi-Experiment, Korrelationsstudie, Längsschnitt, Querschnitt, Einzelfall — mit dem Wort der Seite; beschreibt sie das Design nur („dieselben Kinder mit 4, 6 und 8 Jahren untersucht“), dann diese Beschreibung, nie ein Etikett, das nicht gedruckt ist.
- sample (number oder design): wer, wie viele, welches Alter — Zahlen nur, wie sie gedruckt sind.
- iv, dv (design): unabhängige und abhängige Variable (UV, AV), wie die Seite sie nennt.
- operationalisation (design): wie eine Variable hergestellt oder gemessen wurde.
- procedure (design oder sequence): was mit den Teilnehmenden geschah, in der Reihenfolge der Seite; eine gedruckte Abfolge von Phasen oder Episoden ist ein geordnetes SET.
- result (result, number oder direction): was gefunden wurde — mit Richtung, wenn die Seite eine nennt; Zahlen nur, wenn gedruckt.
- interpretation (interpretation): was die Vorlesung aus dem Ergebnis schließt.
- critique (critique): die Kritik der Vorlesung selbst — nie Lehrbuchkritik, die du kennst.
- ethics (property oder critique): nur, wenn die Seite ethische Fragen nennt.

KERNFACETTEN: design, result. Bei einer KERN-Einheit kommen sie zuerst und sind T1; geben die Seiten sie nicht her, stehen sie unter EMPTY.

WARNUNGEN:
- Korrelation bleibt Korrelation: Das Ergebnis einer Korrelationsstudie behält die Wörter der Seite („hängt zusammen mit“, „geht einher mit“) — nie „führt zu“, „bewirkt“ oder „erhöht“.
- Ein Ergebnis ohne Richtung auf der Seite bleibt ohne Richtung (DIRECTION none); schreibe kein „mehr“, „stärker“ oder „besser“ hinzu.
- „zeigte“, „fand“, „wies nach“ tragen immer die ganze gedruckte Personengruppe als SUBJECT — „Watson & Rayner zeigten …“, nie „Watson zeigte …“.
- Was eine Studie über ein Konstrukt oder eine Theorie zeigt, gehört als result zu dieser Studie; die Karte des Konstrukts oder der Theorie verweist später darauf.
- Details, die die Seite nicht nennt (Alter, Stichprobengröße, Jahr, Land, Dauer), fehlen — auch bei berühmten Studien, deren Einzelheiten du kennst.

BEISPIELE (Beispiel für die FORM, nicht für den Inhalt — nie übernehmen):
- Watson & Rayner: authors, sample, procedure, result und die Generalisierung als je ein Faktum (Beispiel c unten).
- Kamins Blocking-Experiment: design (die Gruppen und die Phasen, wie die Folie sie nennt) und result (was bei dem hinzugefügten Reiz geschah) je als eigenes Faktum; „Kamin (1969)“ unter authors nur, wenn es gedruckt ist.
- Der Fall H.M.: design Einzelfall, wenn die Folie ihn so nennt; result die berichteten Gedächtnisausfälle mit ihren Einschränkungen; „H.M.“ ist der Fall, keine Autorenangabe — authors nur, wenn die Folie Personen nennt.
- Die Fremde Situation: die gedruckten Episoden als geordnetes SET unter procedure; die Bindungstypen als eigenes SET unter result, wenn die Folie sie aufzählt.`,
  en: `FAMILY BLOCK · STUDIES
All units of this task are named or described empirical studies and findings (KIND Study).

FACETS (in the card's order; the usual TYPE in brackets):
- authors (attribution): the persons and the year exactly as printed — “Watson & Rayner (1920)”, never just “Watson”; with three or more names as many as the page names, with “et al.” when it writes it that way.
- question (property): the study's research question, only when the page names it.
- design (design): experiment, quasi-experiment, correlational study, longitudinal, cross-sectional, single case — in the page's word; if the page only describes the design (“the same children tested at 4, 6 and 8 years”), then that description, never a label that is not printed.
- sample (number or design): who, how many, what age — numbers only as printed.
- iv, dv (design): independent and dependent variable (IV, DV), as the page names them.
- operationalisation (design): how a variable was manipulated or measured.
- procedure (design or sequence): what happened to the participants, in the page's order; a printed series of phases or episodes is an ordered SET.
- result (result, number or direction): what was found — with a direction when the page names one; numbers only when printed.
- interpretation (interpretation): what the lecture concludes from the result.
- critique (critique): the lecture's own criticism — never textbook criticism you happen to know.
- ethics (property or critique): only when the page names ethical issues.

CORE FACETS: design, result. In a KERN unit they come first and are T1; if the pages do not provide them, they go under EMPTY.

WARNINGS:
- Correlation stays correlation: the result of a correlational study keeps the page's words (“is related to”, “goes along with”) — never “leads to”, “causes” or “increases”.
- A result without a direction on the page stays without one (DIRECTION none); never add “more”, “stronger” or “better”.
- “showed”, “found”, “demonstrated” always carry the whole printed group of persons as SUBJECT — “Watson & Rayner showed …”, never “Watson showed …”.
- What a study shows about a construct or a theory belongs to this study as a result; the card of the construct or theory refers to it later.
- Details the page does not give (age, sample size, year, country, duration) are missing — even for famous studies whose details you know.

EXAMPLES (Example of FORM, not content — never reuse):
- Watson & Rayner: authors, sample, procedure, result and the generalisation as one fact each (example c below).
- Kamin's blocking experiment: design (the groups and phases as the slide names them) and result (what happened with the added stimulus) as separate facts; “Kamin (1969)” under authors only when it is printed.
- The case H.M.: design single case when the slide calls it that; result the reported memory deficits with their restrictions; “H.M.” is the case, not an author — authors only when the slide names persons.
- The Strange Situation: the printed episodes as an ordered SET under procedure; the attachment types as a SET of their own under result when the slide lists them.`,
};
