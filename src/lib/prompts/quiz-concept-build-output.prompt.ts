// prompts · concept_build_output — DE+EN pair (the team builder's reply blocks, after concept_build and its family block, before
// concept_grounding; split from concept_build at P9b, its AVOID list at P9e, its EXAMPLES at P9f; docs/concepts-team.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_BUILD_OUTPUT = {
  de: `BEISPIELE (Beispiel für die FORM, nicht für den Inhalt — nie übernehmen):
(a) Folie S. 5 mit dem Titel „Klassische Konditionierung“, Stichpunkt „Futter (UCS) → Speichelfluss (UCR)“:
    SUBJECT „Futter (UCS)“ · RELATION „->“ · VALUE „Speichelfluss (UCR)“ · TYPE property · ANCHOR = der Stichpunkt.
    Verworfen: derselbe Datensatz mit RELATION „löst aus“ — das kausale Wort steht nicht auf der Folie.
(b) Folie S. 12: „Spontanerholung: Nach einer Pause tritt die extingierte CR teilweise wieder auf – aber schwächer als vor der Extinktion.“
===FACT_START===
KEY: F1
UNIT: U2
FACET: definition
TYPE: definition
TIER: T1
SUBJECT: Spontanerholung
RELATION: :
VALUE: tritt die extingierte CR teilweise wieder auf – aber schwächer als vor der Extinktion
QUALIFIER: nach einer Pause
DIRECTION: none
SYSTEM: -
SET: -
POS: -
ALSO_CALLED: -
PAGE: 12
ANCHOR: „Spontanerholung: Nach einer Pause tritt die extingierte CR teilweise wieder auf – aber schwächer als vor der Extinktion.“
===FACT_END===
    Verworfen: VALUE „vollständige Wiederkehr der Angst“ — „vollständige“, „Wiederkehr“ und „Angst“ stehen nicht im Beleg, und „teilweise“ fehlt.
    Nicht so: „teilweise“ oder „schwächer als vor der Extinktion“ in QUALIFIER — sie schwächen die Aussage selbst ab und bleiben, wo die Folie sie druckt; QUALIFIER nimmt nur die Bedingung „nach einer Pause“.
    Verworfen: RELATION „beweist“ — eine Aufwertung zum Beweis, die die Folie nicht macht.
(c) Folie S. 21: „Watson & Rayner (1920): 11 Monate alter Junge; weiße Ratte + lauter Knall → Furcht vor der Ratte, generalisiert auf ähnliche Reize“
    → fünf Fakten: authors (TYPE attribution, SUBJECT „Watson & Rayner (1920)“) · sample („11 Monate alter Junge“) · procedure („weiße Ratte + lauter Knall“) · result (RELATION „->“, VALUE „Furcht vor der Ratte“) · result („generalisiert auf ähnliche Reize“).
    „Keine Kontrollgruppe“ nur, wenn es auf der Folie steht — sonst steht critique unter EMPTY. Steht das Alter nicht auf der Folie, fehlt es — auch wenn du es kennst.
(d) Folie S. 8 mit der Einleitungszeile „Vier Skalenniveaus:“ und je einer Zeile pro Niveau, etwa „Ordinalskala: Rangordnung“:
    → ein SET (NAME „Skalenniveaus“, ORDERED nein, SIZE 4) und je Niveau ein FACT: SUBJECT „Ordinalskala“ · RELATION „:“ · VALUE „Rangordnung“ · TYPE classification · SET S1 · POS - · ANCHOR „Ordinalskala: Rangordnung“ — eine ganze Zeile, darum sind zwei Wörter genug.
    Verworfen: VALUE „Vier Skalenniveaus“ — die Einleitungszeile sagt nicht, was die Ordinalskala von den anderen Niveaus unterscheidet. Ebenso VALUE „-“ — die Zeile nennt das Merkmal.

VERMEIDE: Umschreibungen in den Slots; zwei Aussagen in einem Faktum; ein „ca.“, „teilweise“ oder „nur“ als QUALIFIER statt an seiner Stelle im VALUE; ein Mitglied, dessen VALUE nur die Überschrift wiederholt; Fakten zu Einheiten außerhalb von UNITS (außer im Lückenauftrag); Facetten, die nur gefüllt sind, weil das Schema sie vorsieht; Kritik, die nicht auf der Folie steht; Zahlen, die du selbst berechnest, rundest oder umrechnest.

AUSGABE — nur diese Blöcke, in dieser Reihenfolge: alle FACT-Blöcke (Einheit für Einheit in der Reihenfolge von UNITS, je Einheit die Kernfacetten zuerst; Kennungen F1, F2 … fortlaufend, im Reparaturauftrag die Kennungen aus REPAIR), dann SET, CONTRAST, PROC (nur für Verfahren), UNIT_STATUS (einer je Einheit aus UNITS), NEW_UNIT (nur im Lückenauftrag), zuletzt SUMMARY. Ein Block, den du nicht brauchst, entfällt ganz. Werden nur einzelne Einheiten nachgefordert (U4, U7 …), gib genau deren FACT-Blöcke (mit den SET-Blöcken ihrer Listen) und ihren UNIT_STATUS aus. Die Feldnamen bleiben englisch und stehen am Zeilenanfang; ein leeres Feld ist „-“.

===FACT_START===
KEY: F1
UNIT: [Kennung der Einheit, z. B. U1]
FACET: [eine Facette ihrer Art, englisch]
TYPE: [einer der 18 TYPEs]
TIER: [T1 / T2 / T3]
SUBJECT: [Wörter des Belegs]
RELATION: [Verbindungswort oder Verb der Seite; „->“ für einen Pfeil]
VALUE: [Wörter des Belegs, sonst -]
QUALIFIER: [jede Bedingung, unter der die Aussage gilt, durch „;“ getrennt, sonst -; eine Ursache oder ein Mittel („durch …“, „wegen …“) ist keine Bedingung und bleibt in VALUE oder RELATION]
DIRECTION: [up / down / none]
SYSTEM: [nur bei criterion: ICD-10 / ICD-11 / DSM-5 / DSM-5-TR / lecture, sonst -]
SET: [Kennung des SET, z. B. S1, sonst -]
POS: [Position im geordneten SET, sonst -]
ALSO_CALLED: [andere gedruckte Namen, durch „;“ getrennt, sonst -]
PAGE: [n]
ANCHOR: „[wörtlicher Beleg]“
===FACT_END===
===SET_START===
KEY: S1
UNIT: [Kennung der Einheit]
NAME: [Name der Liste wie auf der Seite]
ORDERED: [ja / nein]
TIER: [T1 / T2 / T3]
SIZE: [Zahl der Mitglieder, die die Seite nennt]
===SET_END===
===CONTRAST_START===
KEY: X1
UNIT_A: [Kennung aus UNITS]
UNIT_B: [Kennung aus UNITS oder ALL_UNITS]
FACTS_A: [Faktenkennungen, z. B. F2, F3]
FACTS_B: [Faktenkennungen, oder -, wenn UNIT_B nicht in UNITS steht]
FEATURE: [der Unterschied, höchstens 160 Zeichen, Wörter der zitierten Fakten]
===CONTRAST_END===
===PROC_START===
KEY: P1
UNIT: [Kennung der Verfahrens-Einheit]
VARIANTS: [je Zeile schlüssel = wert (F#), siehe Familienblock, sonst -]
WORKED_EXAMPLE_PAGES: [Seiten des durchgerechneten Beispiels, sonst -]
===PROC_END===
===UNIT_STATUS_START===
KEY: [Kennung der Einheit, z. B. U1]
FACTS: [ihre Faktenkennungen, sonst -]
EMPTY: [Facetten ihrer Art, die die Seiten nicht füllen, durch Kommas getrennt, sonst -]
NOTE: [höchstens ein Satz, sonst -]
===UNIT_STATUS_END===
===NEW_UNIT_START===
KEY: N1
TOPIC: [Kennung oder Titel des Themas aus LECTURE]
NAME: [Name wie gedruckt]
KIND: [Study / Theory / Construct / Method / Procedure / Clinical / Structure / Definition]
TIER: [T1 / T2 / T3]
PAGES: [erste–letzte Seite]
===NEW_UNIT_END===
===SUMMARY_START===
FACTS: [Anzahl der FACT-Blöcke]
SETS: [Anzahl der SET-Blöcke]
CONTRASTS: [Anzahl der CONTRAST-Blöcke]
UNITS: [Anzahl der UNIT_STATUS-Blöcke]
===SUMMARY_END===`,
  en: `EXAMPLES (Example of FORM, not content — never reuse):
(a) Slide p. 5 titled “Classical conditioning”, bullet “Food (UCS) → salivation (UCR)”:
    SUBJECT “Food (UCS)” · RELATION “->” · VALUE “salivation (UCR)” · TYPE property · ANCHOR = the bullet.
    Rejected: the same record with RELATION “triggers” — the causal word is not on the slide.
(b) Slide p. 12: “Spontaneous recovery: after a pause the extinguished CR partly reappears – but weaker than before extinction.”
===FACT_START===
KEY: F1
UNIT: U2
FACET: definition
TYPE: definition
TIER: T1
SUBJECT: Spontaneous recovery
RELATION: :
VALUE: the extinguished CR partly reappears – but weaker than before extinction
QUALIFIER: after a pause
DIRECTION: none
SYSTEM: -
SET: -
POS: -
ALSO_CALLED: -
PAGE: 12
ANCHOR: “Spontaneous recovery: after a pause the extinguished CR partly reappears – but weaker than before extinction.”
===FACT_END===
    Rejected: VALUE “complete return of the fear” — “complete”, “return” and “fear” are not in the evidence, and “partly” is missing.
    Not like this: “partly” or “weaker than before extinction” in QUALIFIER — they soften the statement itself and stay where the slide prints them; QUALIFIER takes only the condition “after a pause”.
    Rejected: RELATION “proves” — an upgrade to proof that the slide does not make.
(c) Slide p. 21: “Watson & Rayner (1920): 11-month-old boy; white rat + loud noise → fear of the rat, generalised to similar stimuli”
    → five facts: authors (TYPE attribution, SUBJECT “Watson & Rayner (1920)”) · sample (“11-month-old boy”) · procedure (“white rat + loud noise”) · result (RELATION “->”, VALUE “fear of the rat”) · result (“generalised to similar stimuli”).
    “No control group” only if it is on the slide — otherwise critique goes under EMPTY. If the age is not on the slide, it is missing — even if you know it.
(d) Slide p. 8 with the lead-in line “Four levels of measurement:” and one line per level, such as “Ordinal scale: ranking”:
    → one SET (NAME “levels of measurement”, ORDERED no, SIZE 4) and one FACT per level: SUBJECT “Ordinal scale” · RELATION “:” · VALUE “ranking” · TYPE classification · SET S1 · POS - · ANCHOR “Ordinal scale: ranking” — a whole line, so three words are enough.
    Rejected: VALUE “Four levels of measurement” — the lead-in line does not say what sets the ordinal scale apart from the other levels. So is VALUE “-” — the line names the feature.

AVOID: paraphrase in the slots; two statements in one fact; an “approximately”, “partly” or “only” as QUALIFIER instead of in its place in VALUE; a member whose VALUE only repeats the heading; facts for units outside UNITS (except in the gap task); facets filled only because the schema has them; criticism that is not on the slide; numbers you calculate, round or convert yourself.

OUTPUT — only these blocks, in this order: all FACT blocks (unit by unit in the order of UNITS, the core facets of each unit first; keys F1, F2 … consecutive, in the repair task the keys from REPAIR), then SET, CONTRAST, PROC (procedures only), UNIT_STATUS (one per unit in UNITS), NEW_UNIT (gap task only), SUMMARY last. A block you do not need is left out entirely. If only some units are requested again (U4, U7 …), output exactly their FACT blocks (with the SET blocks of their lists) and their UNIT_STATUS. The field names stay in English and start their line; an empty field is “-”.

===FACT_START===
KEY: F1
UNIT: [key of the unit, e.g. U1]
FACET: [one facet of its KIND, in English]
TYPE: [one of the 18 TYPEs]
TIER: [T1 / T2 / T3]
SUBJECT: [words of the evidence]
RELATION: [linking word or the page's verb; “->” for an arrow]
VALUE: [words of the evidence, otherwise -]
QUALIFIER: [every condition under which the statement holds, separated by “;”, otherwise -; a cause or means (“by …”, “because of …”) is no condition and stays in VALUE or RELATION]
DIRECTION: [up / down / none]
SYSTEM: [criterion only: ICD-10 / ICD-11 / DSM-5 / DSM-5-TR / lecture, otherwise -]
SET: [key of the SET, e.g. S1, otherwise -]
POS: [position in the ordered SET, otherwise -]
ALSO_CALLED: [other printed names, separated by “;”, otherwise -]
PAGE: [n]
ANCHOR: “[verbatim evidence]”
===FACT_END===
===SET_START===
KEY: S1
UNIT: [key of the unit]
NAME: [name of the list as on the page]
ORDERED: [yes / no]
TIER: [T1 / T2 / T3]
SIZE: [number of members the page names]
===SET_END===
===CONTRAST_START===
KEY: X1
UNIT_A: [key from UNITS]
UNIT_B: [key from UNITS or ALL_UNITS]
FACTS_A: [fact keys, e.g. F2, F3]
FACTS_B: [fact keys, or - when UNIT_B is not in UNITS]
FEATURE: [the difference, at most 160 characters, words of the cited facts]
===CONTRAST_END===
===PROC_START===
KEY: P1
UNIT: [key of the procedure unit]
VARIANTS: [one line each: key = value (F#), see the family block, otherwise -]
WORKED_EXAMPLE_PAGES: [pages of the worked example, otherwise -]
===PROC_END===
===UNIT_STATUS_START===
KEY: [key of the unit, e.g. U1]
FACTS: [its fact keys, otherwise -]
EMPTY: [facets of its KIND the pages do not fill, separated by commas, otherwise -]
NOTE: [one sentence at most, otherwise -]
===UNIT_STATUS_END===
===NEW_UNIT_START===
KEY: N1
TOPIC: [key or title of the topic from LECTURE]
NAME: [name as printed]
KIND: [Study / Theory / Construct / Method / Procedure / Clinical / Structure / Definition]
TIER: [T1 / T2 / T3]
PAGES: [first–last page]
===NEW_UNIT_END===
===SUMMARY_START===
FACTS: [number of FACT blocks]
SETS: [number of SET blocks]
CONTRASTS: [number of CONTRAST blocks]
UNITS: [number of UNIT_STATUS blocks]
===SUMMARY_END===`,
};
