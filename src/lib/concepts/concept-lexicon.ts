/**
 * The word lists the Konzept-Lernen team engine checks model output with (docs/concepts-knowledge.md
 * „Quellenbindung (Code-Prüfungen)“, book §5.2.2): connective, direction, negation, qualifier and
 * framing classes, the ONE contrast list, confusable terms, optional head nouns, transliterations.
 * German and English side by side; the module lexicon from the database is
 * `concept-module-lexicon.ts`, the normaliser `concept-normalize.ts`, the checks `concept-anchor.ts`.
 *
 * Match lists are written as `normalizeDe` output (lower case, ä → ae, ß → ss) so callers compare
 * normalised text directly; `tests/test-concept-anchor.ts` pins every entry as a fixed point. Entry
 * syntax (`concept-normalize.ts › findEntries`): a trailing `*` continues a stem („kein*“ = keine,
 * keinerlei); `a|b` are forms of one entry („kann|koenn*“); words joined by one space are
 * adjacent; ` ... ` allows up to 8 words between them (a separable particle: „loes* ... aus“ =
 * „löst … aus“); `-` inside a word allows spaces around it („n-1“ = „n − 1“). Text lists
 * (`ANTONYMS`, `CONFUSABLE_SEED`) keep their printed spelling: they reach the student's screen.
 *
 * Pure data, no imports.
 */

/* ── tokens that carry no content ──────────────────────────────────────────────────────── */

/** Articles (`concept-normalize.ts › stripLeading`); German inflections included. [P9h4, SYS-4] The English „a“ is an article only
 *  before a word: the answer matcher keeps a one-letter label („Blutgruppe A“, „Faktor A“; `concept-term-forms.ts ›
 *  withoutArticle`, `› fromTokens`) — run 9's L17 graded „Blutgruppe B“ correct for „Blutgruppe A“ while this list emptied it. */
export const ARTICLES: readonly string[] = [
  "der", "die", "das", "den", "dem", "des", "ein", "eine", "einen", "einem", "einer", "eines", "the", "a", "an",
];

/** Function words a slot may add or drop without changing what it says. Negations, qualifiers,
 *  direction and sequence words and the meaningful prepositions (bei, unter, ueber, durch, gegen,
 *  ohne, vor, nach, zwischen, seit, bis) are deliberately NOT here: a slot must cover them. [P9h4] A one-letter label is a word
 *  to the answer matcher, never this list's „a“ (`concept-term-forms.ts › fromTokens`). */
export const STOPWORDS: ReadonlySet<string> = new Set([
  ...ARTICLES,
  "und", "oder", "sowie", "bzw", "beziehungsweise", "dass", "als", "wie", "so", "auch", "dabei", "hierbei", "dazu",
  "ist", "sind", "war", "waren", "wird", "werden", "wurde", "wurden", "worden", "sein", "seine", "seiner", "seinen",
  "hat", "haben", "hatte", "hatten", "es", "er", "sie", "ihr", "ihre", "ihren", "man", "sich", "dies", "diese",
  "dieser", "dieses", "diesem", "diesen", "welche", "welcher", "welches", "was", "wer", "von", "vom", "zu", "zum",
  "zur", "im", "in", "ins", "am", "an", "auf", "aus", "mit", "fuer", "um", "z.b", "zb", "u.a", "d.h", "usw", "etc",
  "vs", "sog", "sogenannt", "sogenannte", "sogenannten",
  "of", "to", "on", "at", "by", "with", "from", "and", "or", "is", "are", "was", "were", "be", "been", "being", "it",
  "its", "this", "that", "these", "those", "as", "which", "who", "whom", "whose", "has", "have", "had", "e.g", "i.e",
  "so-called",
]);

/* ── connective classes (checkSlots: RELATION, causal upgrade, direction) ──────────────── */

/** RELATION words that only link SUBJECT to VALUE (grounding rule 3): always allowed. */
export const FREE_CONNECTIVES: readonly string[] = [
  "ist|sind|war|waren", "bezeichne*", "bedeute*", "heisst|heissen|hiess", "meint|meinen", "gehoer* zu",
  "umfass*", "enthaelt|enthalten", "besteh* aus", "betriff*|betreffen", "gilt fuer|gelten fuer",
  "betraegt|betragen|betrug", "lieg* bei", ":", "-", "=",
  "is|are|was|were", "means|mean", "refers to|refer to", "includes|include", "consists of|consist of", "equals|equal",
];

/** Who showed, found or coined something (a study's authors). */
export const ATTRIBUTION: readonly string[] = [
  "zeigte*|zeigt|zeigen|gezeigt", "fand|fanden|findet|finden|gefunden", "wies* ... nach|weist ... nach|weisen ... nach|nachgewiesen",
  "belegt*|belegen", "demonstrier*", "beschrieb*|beschreibt|beschreiben", "entwickel*|entwickelt*", "praeg*|gepraegt",
  "postulier*", "formulier*", "schlug* ... vor|schlaegt ... vor|vorgeschlagen",
  "showed|shown|shows|show", "found|finds", "demonstrated|demonstrates", "described|describes", "developed", "coined",
  "proposed|proposes", "postulated", "formulated",
];

/** Change upward. Nouns that are technical terms (Verstärkung, Verstärker, Steigung) are left
 *  out on purpose: they name a thing, not a direction. [P9e, Must 4] „gesteigert*“ reads the
 *  inflected participle („Gesteigerter Abbau“ was a `direction_mismatch` drop). [P9g, Should 2] „mehr“
 *  and the comparative „haeufiger*“ mirror DOWN's „weniger“ and „selten*“ („häufigste“ stays out: a
 *  rank, no change); `NO_DIRECTION` holds their bounds. [P9h2 review, K7] „angehoben*|anheb*“ and „heraufgesetzt*|
 *  heraufsetz*“ mirror DOWN's „abgesenkt*|absenk*“ and „herabgesetzt*“. [P9h4, SYS-7 and the „vermehr*“ check] „vermehrt*|vermehren“
 *  mirrors DOWN's „verminder*“: run 9 dropped p36's „Atopie: vermehrte Bildung von Antikörpern vom IgE-Typ …“ as
 *  `direction_mismatch:up≠none` (the builder's DIRECTION up, the anchor read as directionless), and Psychosomatik prints „vermehrtes
 *  Auftreten bei:“; the noun „Vermehrung“ (a process: Virusvermehrung) stays out like „Verstärkung“. „nach oben“ mirrors DOWN's „nach
 *  unten“ (run 9's L35 graded „nach unten“ wrong for „↓“); `NO_DIRECTION` holds a layout („von oben nach unten“). */
export const DIRECTION_UP: readonly string[] = [
  "steigt|steigen|stieg|stiegen|gestiegen|angestiegen|steigend*", "steiger*|gesteigert*", "anstieg*|ansteig*",
  "erhoeh*", "angehoben*|anheb*", "heraufgesetzt*|heraufsetz*", "zunahme*|zunehm*|zugenommen", "nimm* ... zu|nehmen ... zu|nahm* ... zu", "waechst|wachsen|wuchs|gewachsen",
  "verstaerkt|verstaerken|verstaerkte|verstaerkten", "foerdert|foerdern|foerderte|gefoerdert", "vergroesser*",
  "verbesser*", "beschleunig*", "hoeher*", "groesser*", "positiv*", "mehr", "haeufiger*", "vermehrt*|vermehren", "nach oben", "↑",
  "increas*", "rise|rises|rising|rose|risen", "grow|grows|growing|grew|grown", "enhanc*", "promot*", "higher",
  "greater", "improv*", "accelerat*", "more",
];

/** Change downward (the counterpart of DIRECTION_UP). [P9e, Must 4] „verkuerz*“: „verkürzte Lebensdauer“
 *  states a fall („verlänger*“ stays out: „verlängertes Mark“ names a thing). [P9g, Should 2] „selten*“
 *  and „weniger“: „Asthma weniger häufig bei …“, „erkranken seltener an Asthma“ (run 5 dropped both as
 *  `direction_mismatch`); never in a bound („weniger als 5“, `NO_DIRECTION`). [P9h2, K7] „erniedrig*“, the
 *  counterpart of UP's „erhoeh*“: run 7's arrow key „↓“ (L36, Ferritin) graded „erniedrigt“ wrong. [P9h2 review, K7]
 *  „abgesenkt*|absenk*“, „herabgesetzt*“ and „abgefallen*“: the L36 panel still graded „abgesenkt“ wrong
 *  (`concept-match-shapes.ts › statesArrow` reads these lists). [P9h2 review, RT-1] The lists are shared, so the
 *  knowledge side moves with every word: an anchor holding one states its direction, a slot or the builder's DIRECTION
 *  that keeps it passes (HEAD dropped „erniedrigt“ with DIRECTION down, `direction_mismatch` down≠none), and a slot that
 *  drops it is a `direction_mismatch` (`concept-anchor.ts › checkSlots`: „niedrig“ for „erniedrigt“ with DIRECTION none,
 *  as HEAD drops „hoch“ for „erhöht“); `concept-fact-conflicts.ts`, `concept-cover.ts`' RELATION classes (a RELATION
 *  „sinkt“ is covered by such an anchor) and `concept-mutations.ts` read them too. [P9h4, SYS-7] „nach unten“ and „runter“: run 9's
 *  L35 („In welche Richtung verändert sich … Ferritin …?“, key „↓“) graded both wrong. */
export const DIRECTION_DOWN: readonly string[] = [
  "sinkt|sinken|sank|gesunken|sinkend*|absinken|abgesunken", "senkt|senken|senkte|gesenkt|senkung", "abgesenkt*|absenk*", "herabgesetzt*",
  "abnahme*|abnehm*|abgenommen", "nimm* ... ab|nehmen ... ab|nahm* ... ab", "verringer*", "verminder*", "erniedrig*", "reduzier*", "verkuerz*",
  "abschwaech*|abgeschwaecht", "hemmt|hemmen|hemmte|hemmten|gehemmt", "verschlechter*", "verlangsam*", "ruecklaeufig*",
  "rueckgang", "faellt|abfall*|abgefallen*", "niedriger*", "kleiner*", "geringer*", "negativ*", "selten*", "weniger", "nach unten", "runter", "↓",
  "decreas*", "declin*", "reduc*", "lower|lowers|lowered|lowering", "fall|falls|fell|fallen|falling",
  "drop|drops|dropped", "inhibit*", "smaller", "diminish*", "weaken*", "impair*", "less|fewer", "rarely|rarer",
];

/** Comparison words that bound a number: before one they state a bound, no change (`NO_DIRECTION`). */
const BOUND_WORDS: readonly string[] = ["weniger als", "mehr als", "less than", "more than", "fewer than"];
/** [P9g review] A count spelled out or a share after a bound word („mehr als zwei Gruppen“, „weniger als die Hälfte“,
 *  "more than a third"): a bound like a digit. A multiple („doppelt so viele“, "twice as many") compares: no entry. */
const COUNT_WORDS: readonly string[] = [
  "ein|eine|einer|einem|einen|eins|einmal|zwei*|drei*|vier*|fuenf*|sechs*|sechz*|sieb*|acht|achtzehn|achtzig|neun*|zehn*|elf|zwoelf|zwanzig*",
  "hundert*|tausend*|million*|milliard*|die haelfte|der haelfte|haelfte",
  "a|an|one|once|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety",
  "hundred*|thousand*|million*|billion*|half",
];
/**
 * [P9g, Should 2] Phrases that hold a direction word but state no change; `concept-normalize.ts ›
 * directionsOf` blanks them before it reads DIRECTION_UP and DIRECTION_DOWN: a bound before a number
 * („weniger als 5 %“, „mehr als 30“, "less than 5": one entry per first digit; [P9g review] or a spelled
 * count, `COUNT_WORDS`), „nicht mehr“ and „kein … mehr“ (no longer), „mehr oder weniger“ (a hedge).
 * „weniger als Erwachsene“ compares: a direction. [P9h4] A layout („von oben nach unten“) is none.
 */
export const NO_DIRECTION: readonly string[] = [
  ...BOUND_WORDS.map((bound) => [..."0123456789"].map((digit) => `${bound} ${digit}*`).join("|")),
  ...BOUND_WORDS.map((bound) => COUNT_WORDS.flatMap((w) => w.split("|")).map((w) => `${bound} ${w}`).join("|")),
  "nicht mehr|nie mehr|niemals mehr", "kein* ... mehr", "mehr oder weniger", "von oben nach unten|von unten nach oben",
  "no more|any more", "more or less",
];

/** A cause (never the model's paraphrase of a correlation or an arrow: K-R3). */
export const CAUSAL: readonly string[] = [
  "fuehrt* ... zu|fuehren ... zu|fuehrte* ... zu|gefuehrt", "verursach*", "bewirk*", "loest* ... aus|loesen ... aus|ausgeloest",
  "erzeug*", "ursache*|ursaechlich*", "weil", "deshalb|daher|darum|folglich", "hervorgerufen|ruft* ... hervor", "kausal*",
  "caus*", "lead* to|led to", "result* in", "because", "therefore", "trigger*",
];

/** A relation without a cause. */
export const CORRELATIONAL: readonly string[] = [
  "haeng* ... zusammen|hing* ... zusammen", "zusammenhang*|zusammenhaeng*", "korrel*", "geh* ... einher|ging* ... einher|einhergeh*",
  "assoziier*", "kovari*",
  "correlat*", "associat*", "relationship*", "covar*",
];

/** Order: before / after. */
export const SEQUENCE_BEFORE: readonly string[] = [
  "vor", "vorher", "zuvor", "zuerst", "bevor", "davor", "vorab", "frueher", "vorangeh*|vorausgeh*", "geh* ... voraus",
  "before", "prior", "first", "preced*", "earlier",
];
export const SEQUENCE_AFTER: readonly string[] = [
  "nach", "nachher", "danach", "anschliessend*", "spaeter*", "folgt|folgen|folgte|folgend*", "darauf", "dann", "zuletzt",
  "schliesslich",
  "after", "then", "later", "follow*", "subsequent*", "finally",
];

/** A directed link printed as an arrow (`normalizeDe` writes → ⇒ ➔ ⟶ ↦ as „ -> “): never causal. */
export const ARROW: readonly string[] = ["->", "=>"];

/* ── negation, qualifiers, modality ────────────────────────────────────────────────────── */

/** „nicht nur … sondern auch“ is no negation: `concept-anchor.ts` removes it first. */
export const NEGATION: readonly string[] = [
  "nicht|nichts", "kein*", "weder", "ohne", "nie|niemals", "kaum",
  "not", "no", "never", "without", "neither|nor", "hardly", "cannot", "none",
  "dont|doesnt|didnt|isnt|arent|wasnt|werent|cant|wont",
];

/** Restrictions, frequency, strength and time a slot must keep when the anchor has them. */
export const QUALIFIER: readonly string[] = [
  "teilweise|teils", "nur", "meist|meistens", "haeufig*", "oft", "selten*", "manchmal", "immer", "stets",
  "ueberwiegend*", "vorwiegend*", "tendenziell*", "eher", "vor allem", "insbesondere", "zumindest", "mindestens",
  "hoechstens", "etwa", "ca", "ungefaehr", "bis zu", "voruebergehend*", "dauerhaft*", "kurzfristig*", "langfristig*",
  "schwaecher*", "staerker*",
  "partly|partially", "only", "mostly", "often", "rarely", "sometimes", "always", "usually", "mainly", "at least",
  "at most", "approximately", "temporar*", "permanent*",
];

/** Hedges: a hypothesis stays a hypothesis (verifier rule 3: „Hypothese ≠ Befund“). Whole
 *  words where a stem would catch statistics terms (Wahrscheinlichkeit, Hypothesentest, die
 *  Annahmen des t-Tests, "hypothesis testing" stays one word form); „These“ only as „die/diese
 *  These“ or „These:“, never the English "these". */
export const MODALITY: readonly string[] = [
  "kann|koenn*", "moeglich*", "vermut*", "wahrscheinlich", "vielleicht", "angenommen", "hypothese|hypothesen",
  "die these|diese these|these:|thesen", "postuliert*", "scheint|scheinen",
  "may", "might", "could", "possibly", "presumabl*", "probably", "likely", "hypothesis|hypotheses|hypothesized|hypothesised",
  "perhaps", "suggest*", "assumed",
];

/** Negating prefixes: a slot word inside a longer anchor word is not covered when one of these
 *  stands directly before it („konditioniert“ in „unkonditioniert“). „a“ counts before a stem
 *  of ≥ 6 chars (atypisch, asozial), „an“ before a vowel (anorganisch):
 *  `concept-anchor.ts › negatedInside`. */
export const NEGATING_PREFIXES: readonly string[] = ["un", "nicht", "in", "dis", "de", "anti", "non", "para", "gegen", "miss", "a", "an"];

/* ── framing (K-R2) ────────────────────────────────────────────────────────────────────── */

/** A myth, an outdated view, a criticism or a question near an anchor: the fact is framed
 *  (verifier on pro, never code-teachable). */
export const FRAMING_CUES: readonly string[] = [
  "mythos|mythen", "irrtum|irrtuemer|irrtuemlich*", "irrglaube*", "missverstaendnis*", "fehlannahme*",
  "frueher ... nahm* man an|nahm* man frueher an|frueher ... ging* man davon aus", "galt* lange", "widerleg*",
  "faelschlich*", "veraltet*", "ueberholt*", "kritik:", "frage:", "stimmt das",
  "myth|myths", "misconception*", "it was once thought|was once believed", "refuted", "outdated", "criticism:", "question:",
];

/* ── contrasts, antonyms, confusables ──────────────────────────────────────────────────── */

/** THE contrast list (D12): normalised stems whose swap turns a term into its opposite or its
 *  partner. Matching takes the longest morpheme first (parasympath before sympath,
 *  unkonditioniert before konditioniert). The book's list, then the psychology and statistics
 *  pairs of the student's modules (marked). */
export const CONTRAST_PAIRS: readonly (readonly [string, string])[] = [
  ["positiv", "negativ"], ["parasympath", "sympath"], ["hypo", "hyper"], ["antero", "retro"], ["pro", "retro"],
  ["afferen", "efferen"], ["rinde", "mark"], ["intern", "extern"], ["konvergen", "diskriminan"], ["klassisch", "operant"],
  ["prae", "post"], ["inter", "intra"], ["exzitator", "inhibitor"], ["depolari", "hyperpolari"], ["monozyg", "dizyg"],
  ["primaer", "sekundaer"], ["konditioniert", "unkonditioniert"], ["abhaengig", "unabhaengig"], ["einseitig", "zweiseitig"],
  ["korreliert", "unkorreliert"], ["varianz", "kovarianz"], ["stichprobe", "population"], ["reliab", "valid"],
  ["objektiv", "subjektiv"], ["zunahme", "abnahme"], ["steig", "sink"], ["erhoeh", "senk"], ["foerder", "hemm"],
  ["verstaerk", "abschwaech"], ["frueh", "spaet"], ["vor", "nach"], ["icd", "dsm"], ["zentral", "peripher"],
  ["homo", "hetero"], ["ipsi", "kontra"], ["dorsal", "ventral"], ["medial", "lateral"], ["anterior", "posterior"],
  ["kurzzeit", "langzeit"], ["explizit", "implizit"], ["endogen", "exogen"], ["intrinsisch", "extrinsisch"],
  ["akut", "chronisch"],
  // added: the student's modules (learning, memory, development, methods, statistics)
  ["ucs", "cs"], ["ucr", "cr"], ["cs", "us"], ["cr", "ur"], ["agonist", "antagonist"], ["ionotrop", "metabotrop"],
  ["sensorisch", "motorisch"], ["links", "rechts"], ["assimil", "akkommod"], ["deklarativ", "prozedural"],
  ["episodisch", "semantisch"], ["kristallin", "fluid"], ["habituation", "sensitivierung"], ["querschnitt", "laengsschnitt"],
  ["sensitiv", "spezifi"], ["alpha", "beta"], ["null", "alternativ"], ["fuer", "gegen"],
  ["within", "between"], ["increas", "decreas"], ["for", "against"],
];

/** Direction antonyms as printed (the mutation `direction_flip` swaps them in statement text). */
export const ANTONYMS: readonly (readonly [string, string])[] = [
  ["steigt", "sinkt"], ["steigen", "sinken"], ["gestiegen", "gesunken"], ["erhöht", "verringert"], ["erhöhen", "verringern"],
  ["fördert", "hemmt"], ["fördern", "hemmen"], ["gefördert", "gehemmt"], ["positiv", "negativ"], ["positive", "negative"],
  ["positiven", "negativen"], ["positiver", "negativer"], ["nimmt zu", "nimmt ab"], ["nehmen zu", "nehmen ab"],
  ["zunehmen", "abnehmen"], ["Zunahme", "Abnahme"], ["Anstieg", "Rückgang"], ["verstärkt", "vermindert"],
  ["höher", "niedriger"], ["höhere", "niedrigere"], ["mehr", "weniger"], ["größer", "kleiner"], ["stärker", "schwächer"],
  ["beschleunigt", "verlangsamt"], ["aktiviert", "deaktiviert"], ["exzitatorisch", "inhibitorisch"],
  ["increases", "decreases"], ["increase", "decrease"], ["increased", "decreased"], ["rises", "falls"],
  ["higher", "lower"], ["more", "less"], ["positive", "negative"], ["promotes", "inhibits"], ["enhances", "reduces"],
  ["excitatory", "inhibitory"],
];

/** Seed disciplines of `CONFUSABLE_SEED` (the Reader's DISCIPLINE vocabulary). */
export type SeedDiscipline = "psychology" | "statistics" | "medicine" | "biology";

/** Biopsychology groups: ions, hormones, transmitters, brain structures. */
const BIO_CONFUSABLES: readonly (readonly string[])[] = [
  ["Kalium", "Kalzium", "Natrium"], ["Cortisol", "Cortison", "Corticosteron"], ["Adrenalin", "Noradrenalin"],
  ["Glutamat", "Glutamin"], ["Dopamin", "Dobutamin"], ["Thalamus", "Hypothalamus", "Epithalamus", "Subthalamus"],
  ["Mesencephalon", "Metencephalon", "Myelencephalon", "Diencephalon", "Telencephalon"], ["Pons", "Pars"],
  ["Striatum", "Stratum"],
  ["potassium", "calcium", "sodium"], ["cortisol", "cortisone", "corticosterone"], ["glutamate", "glutamine"],
];

/** Terms one or two edits apart that are different things (K-B7): the matcher treats every pair
 *  inside a group as a minimal pair, never as a typo. Printed spelling. */
export const CONFUSABLE_SEED: Readonly<Record<SeedDiscipline, readonly (readonly string[])[]>> = {
  psychology: BIO_CONFUSABLES,
  medicine: BIO_CONFUSABLES,
  biology: BIO_CONFUSABLES,
  statistics: [
    ["t", "F", "z", "r", "χ²"], ["Varianz", "Kovarianz"], ["Median", "Modus"], ["Standardabweichung", "Standardfehler"],
    ["Alpha-Fehler", "Beta-Fehler"], ["Effektstärke", "Teststärke"], ["Konfidenzintervall", "Konfidenzniveau"],
    ["Nullhypothese", "Alternativhypothese"],
    ["variance", "covariance"], ["median", "mode"], ["standard deviation", "standard error"], ["effect size", "power"],
  ],
};

/** A `CONFUSABLE_SEED` term and its other-language twins (P8b review CR-1): the only seed a KEY_ALT
 *  may name is its key's own twin („standard error“ ↔ „Standardfehler“), every other seed is
 *  another term. Terms spelled alike in both languages (Median, Thalamus) need no row. Normalised. */
export const SEED_TRANSLATIONS: readonly (readonly string[])[] = [
  ["varianz", "variance"], ["kovarianz", "covariance"], ["modus", "mode"], ["standardabweichung", "standard deviation"],
  ["standardfehler", "standard error"], ["alpha-fehler", "alpha error", "type i error", "type 1 error"],
  ["beta-fehler", "beta error", "type ii error", "type 2 error"], ["effektstaerke", "effect size"], ["teststaerke", "power", "statistical power"],
  ["konfidenzintervall", "confidence interval"], ["konfidenzniveau", "confidence level"], ["nullhypothese", "null hypothesis"],
  ["alternativhypothese", "alternative hypothesis"], ["kalium", "potassium"], ["kalzium", "calcium"], ["natrium", "sodium"],
  ["cortison", "cortisone"], ["corticosteron", "corticosterone"], ["adrenalin", "adrenaline", "epinephrine"],
  ["noradrenalin", "noradrenaline", "norepinephrine"], ["glutamat", "glutamate"], ["glutamin", "glutamine"], ["dopamin", "dopamine"],
  ["dobutamin", "dobutamine"],
];

/** Trailing head nouns a key may lose („Blocking“ = „Blocking-Effekt“, K-B4) unless the head
 *  alone separates two lexicon terms. Normalised. */
export const OPTIONAL_HEADS: readonly string[] = [
  "phase", "stadium", "stufe", "effekt", "fehler", "theorie", "modell", "prinzip", "stoerung", "test", "verfahren",
  "hypothese", "paradigma",
  "stage", "effect", "error", "theory", "model", "principle", "disorder", "procedure", "hypothesis", "paradigm",
];

/* ── names and procedure variants ──────────────────────────────────────────────────────── */

/** Spellings of one name across transliterations; the first is the folded form. */
export const TRANSLITERATIONS: readonly (readonly string[])[] = [
  ["pawlow", "pavlov", "pawlov"], ["wygotski", "vygotsky", "vygotskij", "wygotskij"],
  ["tschebyschow", "chebyshev", "tschebyscheff", "tschebyschew", "tschebyschef"], ["kolmogorow", "kolmogorov"],
  ["smirnow", "smirnov"], ["markow", "markov"], ["ljapunow", "lyapunov"], ["lurija", "luria"],
  ["leontjew", "leontiev", "leontjev"], ["bechterew", "bekhterev"], ["sokolow", "sokolov"],
];

/** Capitalised words a citation pattern („X (1969)“) catches that are no author. Normalised. */
export const NOT_NAMES: ReadonlySet<string> = new Set([
  "studie", "studien", "untersuchung", "experiment", "experimente", "befund", "befunde", "theorie", "modell", "revision",
  "ausgabe", "auflage", "version", "stand", "quelle", "quellen", "abbildung", "abb", "tabelle", "folie", "folien",
  "kapitel", "buch", "artikel", "review", "metaanalyse", "replikation", "publikation", "jahr", "jahre", "seit", "bis",
  "ab", "im", "von", "in", "nach", "vor", "um", "ca", "siehe", "vgl", "dsm", "icd", "januar", "februar", "maerz",
  "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember", "sommer", "winter",
  "wintersemester", "sommersemester", "semester", "klausur", "vorlesung", "stichprobe", "kohorte", "welle",
  "study", "studies", "review", "edition", "figure", "table", "chapter", "since", "from", "the", "see",
]);

/** Words that state a procedure variant (`concept-facts.ts › PROCEDURE_VARIANTS`): a PROC
 *  variant counts only when its cited fact's anchor holds one. */
export const VARIANT_CUES: readonly string[] = [
  "n-1", "korrigiert*", "welch", "ungleiche* varianz*", "zweiseitig*", "einseitig*", "gerichtet*|ungerichtet*",
  "aequivalenzhypothese", "regressionshypothese", "wahre* wert*", "spearman", "rang*",
  "corrected", "unequal variance*", "two-tailed|two-sided", "one-tailed|one-sided", "directional", "true score*",
  "rank*",
];
