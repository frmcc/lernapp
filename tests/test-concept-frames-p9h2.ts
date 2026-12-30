// @suite conceptmatch
/**
 * Konzept-Lernen team engine — a numbered frame recalled by its names (P9h2 K5, the set half), pure; fifth file of conceptmatch.
 * Run 7's Kern set (four members whose SUBJECTs differ only by a Roman number, each VALUE a name) passed its recall L30 with
 * the numbers alone — the P9f short names („Typ I“ …) — while the slide's names behind them failed, and the judges rated it trivia
 * (ORCHESTRATOR-NOTES „Orchestrator decisions on the seventh run (2026-10-03) → P9h2“, K5). Pinned, each beside its unchanged
 * counterpart:
 *   §1 the names: a numbered frame whose VALUEs are names is labelled by them, its SUBJECT kept as `frame` and its VALUE's „/“
 *      names and shortened names as `forms` (`concept-item-terms.ts › memberNamesOf`, `concept-numbered-frame.ts`), accepted by
 *      them (`› memberAcceptOf`); a frame whose VALUEs are no names, SUBJECTs of no one frame and a shared SUBJECT keep theirs.
 *   §2 the recall (`concept-keyed-grade.ts › gradeSet`): the numbers alone recall nothing ([P9h6] partial by their labels, never a hit:
 *      tests/test-concept-sets-p9h6.ts §2); the names do, with or without the
 *      numbers — a separator, a parenthetical either way, a Roman list number; with its `frame` a number is a tag: never an
 *      intrusion, another member's number blocks the line, one may stand beside the name; a list of other names keeps its rules.
 *   §3 the readers: the rows (`concept-fact-rows.ts › memberRowsOf`) and the units named after members
 *      (`concept-settle-members.ts › memberUnitsOf`) read the SUBJECT as before; [P9h3, R2] the solver's note „numbers or names“
 *      is no longer one about naming — it retires the recall (`team-item-solve.ts › ambiguityOverForms`; tests/test-team-items-p9h3.ts §1).
 * Test content: statistics (root rule 12). No model, no database.
 */
// SECTIONS (grep "^// §"):
//   §1 the names · §2 the recall · §3 the readers
import type { AcceptForm, LexiconTerm } from "../src/lib/concepts/concept-item-types";
import { memberAcceptOf, memberNamesOf, type MemberName } from "../src/lib/concepts/concept-item-terms";
import { gradeSet } from "../src/lib/concepts/concept-keyed-grade";
import { splitSetAnswer } from "../src/lib/concepts/concept-set-lines";
import { memberRowsOf } from "../src/lib/concepts/concept-fact-rows";
import { memberUnitsOf } from "../src/lib/concepts/concept-settle-members";
import { ambiguityOverForms } from "../src/lib/team/team-item-solve";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── fixtures: the sums of squares of a factorial ANOVA as a builder writes a numbered list (the number in SUBJECT, the name in VALUE)
type Member = { type: string; keySlot: string; subject: string; relation: string; value: string; accept: AcceptForm[] };
const member = (subject: string, value: string, type = "classification"): Member => ({ type, keySlot: "subject", subject, relation: ":", value, accept: [{ form: subject, origin: "key" }] });
const QS = [member("Typ-I-Quadratsumme", "sequenzielle Quadratsumme"), member("Typ-II-Quadratsumme", "hierarchische Quadratsumme"),
  member("Typ-III-Quadratsumme", "partielle Quadratsumme/eindeutige Quadratsumme")];
/** A list's recall secret as the list draft builds it (`team-item-drafts.ts › setDraft`); `framed`: its members carry `frame`. */
const secretOf = (ms: readonly Member[], framed = false) => {
  const names = memberNamesOf(ms);
  return { ordered: false, members: ms.map((m, i) => ({ label: names[i].label, accept: memberAcceptOf(m, names[i]), position: i + 1, factId: `F-${i + 1}`,
    ...(framed && names[i].frame ? { frame: names[i].frame } : {}) })) };
};
const term = (id: string, label: string, ownerKind: LexiconTerm["ownerKind"] = "concept"): LexiconTerm => ({ id, ownerKind, ownerId: id, label, forms: [], slotType: "term" });
/** The module's units named after the members, and a term of another list. */
const LEX = [term("C-t1", "Typ-I-Quadratsumme"), term("C-t2", "Typ-II-Quadratsumme"), term("C-t3", "Typ-III-Quadratsumme"), term("C-var", "Varianz")];
const hits = (g: ReturnType<typeof gradeSet>) => g.hits.map(Number).join("");

// §1 the names
function names() {
  console.log("P9h2 K5 §1 — a numbered frame is named by its VALUEs");
  const n = memberNamesOf(QS);
  check("memberNamesOf: each member by its VALUE, its numbered SUBJECT as `frame` (before P9h2: „Typ-I-Quadratsumme“ … by SUBJECT)",
    eq(n.map((x) => [x.side, x.label, x.frame]), [["value", "sequenzielle Quadratsumme", "Typ-I-Quadratsumme"], ["value", "hierarchische Quadratsumme", "Typ-II-Quadratsumme"],
      ["value", "partielle Quadratsumme/eindeutige Quadratsumme", "Typ-III-Quadratsumme"]]), n);
  check("…`forms`: a VALUE's „/“ names, and the first part of a name whose head the list shares („partielle“ of „partielle Quadratsumme“)",
    eq(n.map((x) => x.forms), [["sequenzielle"], ["hierarchische"], ["partielle Quadratsumme", "eindeutige Quadratsumme", "partielle", "eindeutige"]]), n.map((x) => x.forms));
  check("memberAcceptOf: the VALUE as the key, its forms as page forms — never the numbered SUBJECT, never another member's form",
    eq(memberAcceptOf(QS[2], n[2]), [{ form: "partielle Quadratsumme/eindeutige Quadratsumme", origin: "key" }, ...["partielle Quadratsumme", "eindeutige Quadratsumme", "partielle", "eindeutige"]
      .map((form) => ({ form, origin: "page" }))]) && !secretOf(QS).members.some((m) => m.accept.some((a) => /Typ/.test(a.form))));
  const heads = memberNamesOf([member("Typ-I-Quadratsumme", "sequenzielle Zerlegung"), member("Typ-II-Quadratsumme", "hierarchische Quadratsumme"),
    member("Typ-III-Quadratsumme", "partielle Zerlegung/partielle Quadratsumme")]);
  check("…two heads the list shares: a first part goes with the other head too („sequenzielle Quadratsumme“ for „sequenzielle Zerlegung“)",
    eq(heads[0].forms, ["sequenzielle", "sequenzielle-Quadratsumme"]) && eq(heads[1].forms, ["hierarchische", "hierarchische-Zerlegung"]), heads.map((x) => x.forms));
  const claims = memberNamesOf(QS.map((m, i) => ({ ...m, value: ["wird schrittweise berechnet", "wird je Effekt bereinigt", "wird für alle Effekte bereinigt"][i] })));
  check("a frame whose VALUEs are no names keeps its numbered labels (P9f R31: its short names stay its recall)",
    eq(claims.map((x) => [x.side, x.label, x.frame ?? null]), QS.map((m) => ["subject", m.subject, null])));
  check("…as do SUBJECTs of no one frame, two equal VALUEs, a set of one and a SUBJECT every member shares (P9c: VALUE labels, no frame)",
    eq(memberNamesOf([QS[0], member("Typ-II-Varianz", "hierarchische Quadratsumme")]).map((x) => x.label), ["Typ-I-Quadratsumme", "Typ-II-Varianz"])
    && eq(memberNamesOf([QS[0], { ...QS[1], value: QS[0].value }]).map((x) => x.side), ["subject", "subject"]) && eq(memberNamesOf([QS[0]]).map((x) => x.label), ["Typ-I-Quadratsumme"])
    && eq(memberNamesOf(["Median", "Modus"].map((v) => member("Lagemaße", v))), ["Median", "Modus"].map((label): MemberName => ({ side: "value", label }))));
}

// §2 the recall
function recall() {
  console.log("P9h2 K5 §2 — the recall: the names, with or without their numbers");
  const plain = secretOf(QS), framed = secretOf(QS, true);
  const g = (answer: string, s = plain, lexicon: LexiconTerm[] = []) => gradeSet(answer, s, { lexicon }, { strict: true });
  check("the numbers alone recall no name: „Typ I, Typ II, Typ III“, „Typ 1 …“ and the SUBJECTs are wrong (before P9h2: correct, R31's short names)",
    ["Typ I, Typ II, Typ III", "Typ 1; Typ 2; Typ 3", "Typ-I-Quadratsumme, Typ-II-Quadratsumme, Typ-III-Quadratsumme"].every((a) => g(a).verdict === "wrong" && hits(g(a)) === "000"));
  check("the names are the recall: as printed, shortened („sequenziell“), or by a „/“ name of the member („eindeutige Quadratsumme“)",
    ["sequenzielle Quadratsumme, hierarchische Quadratsumme, partielle Quadratsumme", "sequenziell, hierarchisch, partiell", "sequenziell, hierarchisch, eindeutige Quadratsumme"]
      .every((a) => g(a).verdict === "correct"), ["sequenziell, hierarchisch, partiell"].map((a) => g(a).lines));
  check("…with their numbers: a colon, a parenthetical either way, a spaced dash, a Roman list number, the solver's slide lines",
    ["Typ I: sequenziell; Typ II: hierarchisch; Typ III: partiell", "Typ I (sequenziell), Typ II (hierarchisch), Typ III (partiell)",
      "sequenziell (Typ I), hierarchisch (Typ II), partiell (Typ III)", "Typ I – sequenziell\nTyp II – hierarchisch\nTyp III – partiell", "I. sequenziell\nII. hierarchisch\nIII. partiell",
      "Typ-I-Quadratsumme (sequenzielle Quadratsumme)\nTyp-II-Quadratsumme (hierarchische Quadratsumme)\nTyp-III-Quadratsumme (partielle Quadratsumme/eindeutige Quadratsumme)"]
      .every((a) => g(a).verdict === "correct" && g(a, framed).verdict === "correct"));
  check("splitSetAnswer: a Roman list number of two or more letters goes like an Arabic one („II.“, „IV)“)",
    eq(splitSetAnswer("I. Median\nII. Modus\nIII) Mittelwert\nIV. Spannweite"), ["Median", "Modus", "Mittelwert", "Spannweite"]));
  const subjects = "Typ-I-Quadratsumme, Typ-II-Quadratsumme, Typ-III-Quadratsumme";
  check("with `frame`, a number is its member's tag: the SUBJECTs alone hit nothing, without an intrusion — [P9h6 re-premise] partial by their labels (was: wrong); without `frame` the units' names intrude",
    g(subjects, framed, LEX).verdict === "partial" && hits(g(subjects, framed, LEX)) === "000" && !g(subjects, framed, LEX).intrusions.length && g(subjects, plain, LEX).intrusions.length === 3,
    [g(subjects, framed, LEX).lines.map((l) => l.match.refusal), g(subjects, plain, LEX).intrusions]);
  check("…another member's number blocks its line (without `frame` the name alone counts); its own number may stand beside the name",
    hits(g("Typ II: sequenziell, Typ I: hierarchisch, Typ III: partiell", framed)) === "001" && hits(g("Typ II: sequenziell, Typ I: hierarchisch, Typ III: partiell")) === "111"
    && g("Typ I sequenziell, Typ II hierarchisch, Typ III partiell", framed).verdict === "correct" && g("Typ I sequenziell, Typ II hierarchisch, Typ III partiell").verdict === "wrong");
  const LAGE = { ordered: false, members: ["Median", "Modus", "Mittelwert"].map((label, i) => ({ label, accept: [{ form: label, origin: "key" as const }], position: i + 1, factId: `F-l${i}` })) };
  const lage = (a: string) => hits(gradeSet(a, LAGE, { lexicon: LEX }));
  check("a list of other names: a parenthetical may lead as it may trail („Varianz (Median)“ = „Median (Varianz)“), a separator sets an aside (before: none)",
    lage("Lagemaß (Median), Modus: häufigster Wert") === "110" && lage("Varianz (Median)") === "100" && lage("Median (Varianz)") === "100", [lage("Lagemaß (Median), Modus: häufigster Wert")]);
  check("…never a second member as an aside, and joined members as before („Median – Modus“, „Median: Modus“ none; an arrow joins; „und“ splits)",
    lage("Median – Modus") === "000" && lage("Median: Modus") === "000" && lage("Median: Modus und Mittelwert") === "001" && lage("Median (Modus und Mittelwert)") === "100"
    && lage("Median → Modus → Mittelwert") === "111", [lage("Median – Modus"), lage("Median: Modus")]);
}

// §3 the readers
function readers() {
  console.log("P9h2 K5 §3 — the rows, the units named after members and the solver's note read the SUBJECT");
  const rows = memberRowsOf(QS);
  check("memberRowsOf: every member askable, and each keeps its fact row — the pairing of its number with its name is a claim of its own (as before P9h2)",
    eq(rows, { askable: [true, true, true], row: [true, true, true] }) && eq(memberRowsOf(QS.map((m) => ({ ...m, value: "" }))).row, [false, false, false]));
  const part = (id: string, m: Member, page: number) => ({ id, setId: "S-qs", type: m.type, facet: "definition", figure: false, unitId: "U-list", sourceId: "S1", page,
    slots: { subject: m.subject, relation: m.relation, value: m.value, keySlot: m.keySlot } });
  const units = [{ id: "U-list", kern: false, name: "Quadratsummen", sourceId: "S1", pageFrom: 5, pageTo: 5 },
    ...QS.map((m, i) => ({ id: `U-t${i + 1}`, kern: false, name: m.subject, sourceId: "S1", pageFrom: 6 + i, pageTo: 6 + i }))];
  const named = memberUnitsOf(units, new Map([["S-qs", QS.map((m, i) => part(`F-${i + 1}`, m, 5))]]), () => "U-list");
  check("memberUnitsOf: the units „Typ-I-Quadratsumme“ … beside the list are its members' units, by their SUBJECT (`frame`), as before P9h2",
    eq([...named.keys()].sort(), ["U-t1", "U-t2", "U-t3"]) && [...named.values()].every((x) => x.setId === "S-qs"), [...named.entries()]);
  const facts = new Map(QS.map((m, i) => [`F-${i + 1}`, { subject: m.subject, value: m.value }]));
  const note = "Die Typen können entweder über die Nummerierung (Typ I bis Typ III) oder über die Bezeichnungen (sequenziell, hierarchisch, partiell) genannt werden.";
  check("[P9h3, R2] ambiguityOverForms: the solver's note „numbers or names“ retires the recall — its other answer is the numbering (P9h2 excused run 7's L30 note)",
    !ambiguityOverForms(note, { secret: { family: "set_recall", ...secretOf(QS) } }, facts)
    && ambiguityOverForms(note.replace("über die Nummerierung (Typ I bis Typ III) oder ", ""), { secret: { family: "set_recall", ...secretOf(QS) } }, facts));
  check("…a note naming another list is none, and SUBJECTs of no numbered frame name no member",
    !ambiguityOverForms(`${note} Auch „Varianz“ wäre möglich.`, { secret: { family: "set_recall", ...secretOf(QS) } }, facts)
    && !ambiguityOverForms(note, { secret: { family: "set_recall", ...secretOf(QS) } }, new Map([...facts].map(([k, f]) => [k, { ...f, subject: "Quadratsumme" }]))));
}

names();
recall();
readers();
if (failures) {
  console.error(`\nconceptmatch (P9h2 frames): ${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nconceptmatch (P9h2 frames): all checks passed (names, recall, readers)");
