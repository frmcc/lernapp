// What a solve check's flags may excuse beyond the P9d rule (`team-item-acceptance.ts › ambiguityInside`), pure: the
// fourth live run's model check retired forward cues whose second answer was the same one — the core fact restated by a
// list member or expanded on its own slide (R11 „Immunkomplexreaktion“, R12 „Reaktion vom verzögerten Typ“ beside
// „Spät-Typ“) — and a list recall whose second answer was its members named otherwise (R31 „Typ I bis Typ IV“).
// `team-item-acceptance.ts › judgeSolve` reads them, the item check reducer reads the facts (`solveFactIds`). P9f
// Should 2; suite: teamitemsio. [P9g, the fifth live run's Could 1] A sibling that names a finer unit of the core's own
// word is the same answer too (R6: „durch sensibilisierte T-Lymphozyten“ beside „rein zelluläre Reaktion“, the
// lecture defining T-Lymphozyten as „spezifische zelluläre Abwehr“); suite: teamitemsio (P9g). [P9h3, R2] A list its VALUEs
// name within a numbered frame is never excused when the note's other answer is its numbering (`numberedAnswer`). [P9h4]
// Run 9's patterns, on any lecture: a core cue's AMBIGUOUS whose extra facts stand outside the list it asks (`outsideCoreList`,
// SYS-3), a COMPOUND whose parts one fact answers (`oneFactCue`), an OFF_CONTEXT about a line the slide breaks off
// (`truncatedLineOnly`) and a bracketed phrase a note offers (`notePhrases`, SYS-6). [P9h4 review] The COMPOUND excuse reads the
// check's USES and cited keys, the AMBIGUOUS one never excuses a rival on the asked SUBJECT, the OFF_CONTEXT one needs a break-off verb.
// [P9h5] Two moves along the size cap: the body of `team-item-acceptance.ts › ambiguityInside` came here (`insideCoreElement`), §1's
// same-answer tests went to `team-item-same-answer.ts` (`restatesFact`, `oneSubject`, `stemWords`, `sharesStem`, `namesFinerUnit`).
// [P9h5] Run 11's X13 (a bracket „(oder …)“ offers the phrase before it; a set member is read as its own line, never by its „Set · “
// head: `notePhrases`, `team-item-same-answer.ts › ownLine`) and run 10's SYS10-12 (a list recall or a study brief is one task:
// `team-item-same-answer.ts › oneTaskForm`, `ownPartsOnly`).
// SECTIONS (grep "^// §"):
//   §1 the same answer · §2 numbered lists · §3 [P9h4] run 9's patterns · §4 [P9h5] one task
import { sameTermStem } from "@/lib/concepts/concept-item-words";
import { carriesValue } from "@/lib/concepts/concept-mutations";
import { compactForm, normalizeDe, stripLeading } from "@/lib/concepts/concept-normalize";
import { numberedFrame, type FrameLabel } from "@/lib/concepts/concept-numbered-frame";
import { numberingIn } from "@/lib/concepts/concept-item-drafts";
import type { ItemFact, StoredItem } from "@/lib/quiz/team-items-reads";
import { factSectionOf, type SectionFact } from "@/lib/quiz/team-items-context";
import { namesFinerUnit, oneSubject, oneTaskForm, ownLine, restatesFact, sharesStem, stemWords } from "@/lib/team/team-item-same-answer";

// §1 the same answer

/** Quoted phrases in a solver's note („…“, “…”, "…", ‚…‘, «…»). */
export const QUOTED = /[„“"‚«]([^„“”"‚‘’«»]{2,80})[“”"‘’»]/g;
const compactName = (s: string) => compactForm(stripLeading(normalizeDe(s)));

/** A CONTEXT fact as the solve judgement reads it: its VALUE; [P9f] its SUBJECT and page where the reducer read them; [P9h4]
 *  its QUALIFIER, ANCHOR and text (`truncatedLineOnly`) and its slide section (`SectionFact`, `outsideCoreList`); [P9h4 review]
 *  its unit, type and facet (`outsideCoreList`'s rivals); [P9h5, X13] its set and RELATION (a member's own line, `ownLine`). */
export type SolveFact = Pick<ItemFact, "value"> & Partial<Pick<ItemFact, "subject" | "sourceId" | "page" | "qualifier" | "anchor" | "text" | "conceptId" | "type" | "facet"
  | "setId" | "relation">> & SectionFact;
/** [P9f] The facts a solve judgement reads: the items' element facts and list members, and every fact its CONTEXT
 *  showed (`F<n>` in the call's keyMap) — a note's second answer or a solver's answer may cite any of them. */
export const solveFactIds = (items: readonly Pick<StoredItem, "secret">[], keyMap: Readonly<Record<string, string>>): string[] => [...new Set([
  ...items.flatMap(({ secret: s }) => (s && "elements" in s ? s.elements.flatMap((e) => e.factIds) : s?.family === "set_recall" ? s.members.flatMap((m) => (m.factId ? [m.factId] : [])) : [])),
  ...Object.entries(keyMap).flatMap(([k, v]) => (/^F\d+$/.test(k) ? [v] : [])),
])];

/**
 * [P9f, the fourth live run's Should 2: R11, R12] Is an AMBIGUOUS note's second answer the same answer — the single
 * core fact restated or expanded on its own slides? Every fact the note cites is the core fact, a fact of its SUBJECT
 * restating it (`restatesFact`: a list member's „Spät-Typ/Reaktion vom verzögerten Typ“), or one of its SUBJECT on
 * its page whose VALUE shares a stem with the core VALUE or a restatement's („Bildung von Antigen-(IgG-)
 * Antikörperkomplexe (Immunkomplexe)“ beside „Immunkomplexreaktion“; „Spätreaktion“ beside „Spät-Typ“), [P9g] or one
 * of its SUBJECT on its page naming a finer unit of a core word (`namesFinerUnit`, `defs`: the definitions of the
 * units the call's facts name); every phrase it quotes is carried by the element or by one of those facts; at least
 * one of either. Another fact of the subject saying something else („spezifische humorale Abwehr“ beside
 * „Antikörperproduktion“; the run's R9: „Reaktion vom verzögerten Typ“ beside the finer sibling) is a second answer. [P9h5, X13] A
 * set member is read as its own line (`ownLine`), never by its „Set · “ head: run 11's L44 („Neurodermitis und atopisches Ekzem – um
 * welches körperliche Leiden handelt es sich?“) stayed live on „Psychosomatose“, the head of „Psychosomatosen · Neurodermitis/
 * atopisches Ekzem — Hauterkrankung“ — the set's name, a second answer. And it reads the alternatives a bracket „(oder …)“ offers
 * (`notePhrases`' bracket rule): „„robust gegen Ausreißer“ (oder Lagemaße)“ offers „Lagemaße“ beside the quote.
 */
export function sameAnswerInside(note: string, item: Pick<StoredItem, "secret">, keyMap: Readonly<Record<string, string>>, facts: ReadonlyMap<string, SolveFact>,
  defs: readonly SolveFact[] = []): boolean {
  const s = item.secret;
  const core = s?.family === "forward_cue" || s?.family === "retry" ? s.elements.filter((e) => e.core && e.kind === "fact") : [];
  const coreId = core.length === 1 && core[0].factIds.length === 1 ? core[0].factIds[0] : null;
  const own = coreId ? facts.get(coreId) : undefined;
  if (!own) return false;
  const cited = [...new Set([...note.matchAll(/(?<![A-Za-z0-9])F\d+(?![0-9])/g)].map((m) => keyMap[m[0]]))];
  const quoted = [...[...note.matchAll(QUOTED)].map((m) => m[1].trim()).filter(Boolean), ...bracketPhrases(note).filter((b) => b.alternative).map((b) => b.phrase)];
  if (!cited.length && !quoted.length) return false;
  const restating = cited.filter((id) => !!id && id !== coreId && restatesFact(facts.get(id), own));
  const answer = stemWords([own.value, ...restating.map((id) => facts.get(id)?.value ?? "")].join(" "));
  const sibling = (x: SolveFact | undefined): x is SolveFact => !!x && oneSubject(x, own) && x.page === own.page && x.sourceId === own.sourceId;
  const expands = (x: SolveFact | undefined) => sibling(x) && (sharesStem(stemWords(x.value), answer) || namesFinerUnit(x, own, defs));
  const same = cited.filter((id) => !!id && (id === coreId || restating.includes(id) || expands(facts.get(id))));
  if (same.length !== cited.length) return false;
  const texts = [ownLine(core[0], facts), ...same.map((id) => facts.get(id)?.value ?? "")];
  return quoted.every((q) => texts.some((t) => carriesValue(t, q)));
}

// §2 numbered lists

/** A note's phrases split into names: at commas, slashes and the words that join a range or a choice. */
const NAME_SPLIT = /\s*(?:[,;/]|\s(?:bis|oder|und|or|and|to)\s)\s*/;

/** [P9h3, R2] The numbered frame of a list its VALUEs name (P9h2's `frame`): the members' `frame`s, else their facts' SUBJECTs
 *  (`facts`), when those are one numbered frame and the labels are none themselves; else null (a list of numbered labels keeps
 *  P9f's rule: its short names „Typ I“ … are its own). */
export function valueNamedFrame(s: { members: readonly { label: string; factId: string | null; frame?: string }[] }, facts: ReadonlyMap<string, SolveFact>): FrameLabel[] | null {
  const tags = s.members.map((m) => (m.frame ?? (m.factId ? facts.get(m.factId)?.subject ?? "" : "")).trim());
  const frames = s.members.length >= 2 && tags.every(Boolean) ? numberedFrame(tags) : null;
  return frames && !numberedFrame(s.members.map((m) => m.label)) ? frames : null;
}

/** [P9h3, R2] Does a text of a solve check — an AMBIGUOUS note, the solver's answer — offer a list its VALUEs name by its
 *  numbering (`concept-item-drafts.ts › numberingIn`: a numbering word, or two of its numbers after the head word)? What it
 *  names, else null; null for any other item. */
export function numberedAnswer(text: string, item: Pick<StoredItem, "secret">, facts: ReadonlyMap<string, SolveFact>): string | null {
  const s = item.secret;
  const frames = s?.family === "set_recall" ? valueNamedFrame(s, facts) : null;
  return frames ? numberingIn(text, frames)?.at ?? null : null;
}

/**
 * [P9h3, R2] The reason a recall of a list its VALUEs name adds when its check retires it for the numbering — the AMBIGUOUS
 * note's other answer (`note`) or the solver's answer that named no member (`answer`) names it (`numberedAnswer`) — so that its
 * one redo asks the names: rule 4's `set_values` („nur nach den Namen der Glieder, nie nach ihren … Zahlen“), read by the redo's
 * REJECTED line (`team-item-acceptance.ts › planRejections` carries the reason). Run 8's R4 „Nenne die vier Arten von
 * Allergien.“ retired on „… entweder als Typ I bis Typ IV oder mit ihren Reaktionsbezeichnungen …“ and its redo L51 asked „nach
 * ihrer Typbezeichnung“. Null when neither text names it.
 */
export function numberingReason(texts: { note?: string; answer?: string }, item: Pick<StoredItem, "secret">, facts: ReadonlyMap<string, SolveFact>): string | null {
  const at = numberedAnswer(texts.note ?? "", item, facts) ?? numberedAnswer(texts.answer ?? "", item, facts);
  return at ? `set_values: „${at}“ — its numbers answer a numbered list too; ask its members' names (MEMBERS), never their numbers` : null;
}

/** [P9f, the fourth live run's R31] Is a list recall's AMBIGUOUS note only about how its members are named — every
 *  phrase it quotes or brackets a member's label, ACCEPT form or VALUE (or a slash part of it), or its label without
 *  the class word („Typ I bis Typ IV“, „Sofort-Typ, Zytotoxische Reaktion, …“ for „Typ-I-Allergie … (Sofort-Typ/…)“)?
 *  One phrase naming no member is another list: never excused. `facts`: the members' facts. [P9h3, R2] A list its VALUEs name
 *  within a numbered frame (P9h2, K5: `concept-item-terms.ts › memberNamesOf`; `valueNamedFrame`) never: a note whose other
 *  answer is the numbering (`numberedAnswer`) retires its recall — run 7's L30 („… über ihre Nummerierung (Typ I bis Typ IV)
 *  oder über ihre deskriptiven Reaktionsbezeichnungen …“, P9h2's excuse) and run 8's R4 („… entweder als Typ I bis Typ IV oder mit
 *  ihren Reaktionsbezeichnungen …“) were each a recall a student answering „Typ I … IV“ fails —, and its SUBJECTs name no member
 *  (P9h2 had them do so). */
export function ambiguityOverForms(note: string, item: Pick<StoredItem, "secret">, facts: ReadonlyMap<string, SolveFact>): boolean {
  const s = item.secret;
  if (s?.family !== "set_recall" || numberedAnswer(note, item, facts)) return false;
  const phrases = [...note.matchAll(QUOTED), ...note.matchAll(/\(([^()]{2,160})\)/g)].flatMap((m) => m[1].split(NAME_SPLIT)).map((p) => p.trim()).filter((p) => /\p{L}/u.test(p));
  const forms = s.members.flatMap((m) => {
    const value = m.factId ? facts.get(m.factId)?.value ?? "" : "";
    const named = [m.label].flatMap((n) => { const parts = n.split("-"); return [n, ...(parts.length >= 3 ? [parts.slice(0, -1).join("-")] : [])]; });
    return [...named, ...m.accept.map((a) => a.form), value, ...value.split(/[/()]/)].map((x) => x.trim()).filter(Boolean);
  });
  const sameName = (a: string, b: string) => compactName(a) === compactName(b) || sameTermStem(a, b);
  return phrases.length > 0 && phrases.every((p) => forms.some((f) => sameName(p, f)));
}

// §3 [P9h4] run 9's patterns

/** The fact keys a solver's note cites (`F12`), each once. */
export const citedKeys = (note: string): string[] => [...new Set([...note.matchAll(/(?<![A-Za-z0-9])F\d+(?![0-9])/g)].map((m) => m[0]))];
/** A bracket that only cites fact keys („(F5, F8, F10)“) or points to a page offers no phrase; nor does one left with an example
 *  marker only once its quotes are out („(z. B. „Wachstum“)“). */
const KEYS_ONLY = /^(?:\s*(?:F\d+|S\.\s*\d+|p\.\s*\d+|Folie\s*\d+|slide\s*\d+)\s*[,;/]?)+$/i;
const MARKER_ONLY = /^(?:z\.\s?b\.|e\.\s?g\.|etwa|vgl\.|cf\.|bzw\.|[\s,;:])*$/i;
/** A bracket that offers its words as an alternative to the phrase before it („… (oder …)“, "… (or …)", „… (bzw. …)“). */
const ALTERNATIVE = /^(?:oder|or|bzw\.?|beziehungsweise)\s+([\s\S]+)$/i;
/** A mark, quote or bracket: where the phrase before a bracket starts (`phraseBefore`). */
const PHRASE_STOP = /[.,;:!?()[\]„“”"‚‘’«»–—]/;
/** The words right before a bracket, back to the nearest mark, quote or bracket (`PHRASE_STOP`) or the note's start. */
function phraseBefore(text: string): string {
  let i = text.length;
  while (i > 0 && !PHRASE_STOP.test(text[i - 1])) i--;
  return text.slice(i).trim();
}
/**
 * [P9h4, SYS-6] The phrases a solver's note offers as an answer: its quoted ones (`QUOTED`) and, where it lists them in brackets,
 * its bracketed ones — run 9's R21 offered „die spezifischen Zelltypen (T-Lymphozyten, Makrophagen, Mikroglia im ZNS) oder
 * übergeordnet Zellen mit CD4-Oberflächenantigen“, both inside its one fact line. A bracket of fact keys or a page is none.
 * [P9h5, X13] A bracket opening with „oder“, "or" or „bzw.“ offers its rest and the phrase right before it (`phraseBefore`): run 11's
 * L15 („Colitis ulcerosa und Morbus Crohn – zu welcher Krankheitsgruppe gehören diese Erkrankungen?“) noted „Psychosomatosen (oder
 * chronisch-entzündliche Darmerkrankungen)“, two answers, and stayed live: the bracket alone was its key's own VALUE.
 */
export function notePhrases(note: string): string[] {
  return [...[...note.matchAll(QUOTED)].map((m) => m[1].trim()).filter(Boolean), ...bracketPhrases(note).map((b) => b.phrase)];
}
/** A note's brackets as `notePhrases` offers them, quotes out; `alternative`: offered by a bracket opening with „oder“, "or", „bzw.“. */
function bracketPhrases(note: string): { phrase: string; alternative: boolean }[] {
  const plain = note.replace(QUOTED, " "), out: { phrase: string; alternative: boolean }[] = [];
  for (const m of plain.matchAll(/\(([^()]{2,160})\)/g)) {
    const b = m[1].trim();
    if (!/\p{L}/u.test(b) || KEYS_ONLY.test(b) || MARKER_ONLY.test(b)) continue;
    const alt = ALTERNATIVE.exec(b), before = alt ? phraseBefore(plain.slice(0, m.index)) : "";
    out.push(...(/\p{L}/u.test(before) ? [{ phrase: before, alternative: true }] : []), { phrase: alt ? alt[1].trim() : b, alternative: !!alt });
  }
  return out;
}

/**
 * Does an AMBIGUOUS note's second answer sit inside the item's single core element (P9d Must 5)?
 * A forward cue with one core fact element; every context fact the note cites (`F…`, through the
 * call's keyMap) is that element's fact and every phrase it quotes is carried by the element's text
 * (`carriesValue`), with at least one of either — two parts of one fact line are no second answer
 * (the live run's R61: „antiretrovirale Therapie“ beside „immer Kombinationen“ in „Therapie:
 * Antiretrovirale Therapie, immer Kombinationen“). [P9h4, SYS-6] A bracketed phrase counts as quoted
 * (`notePhrases`): run 9's R21 offered its line's own cell types in brackets. [P9h5] The body of `team-item-acceptance.ts ›
 * ambiguityInside` (its export, which calls this), moved here along that file's size cap. [P9h5, X13] A set member is read as its
 * own line (`ownLine`, `facts` passed), never by its „Set · “ head: on run 11's L15 the phrase the bracket rule offered,
 * „Psychosomatosen“, was carried by that head alone.
 */
export function insideCoreElement(note: string, item: Pick<StoredItem, "secret">, keyMap: Readonly<Record<string, string>>, facts?: ReadonlyMap<string, SolveFact>): boolean {
  const s = item.secret;
  const core = s?.family === "forward_cue" || s?.family === "retry" ? s.elements.filter((e) => e.core && e.kind === "fact") : [];
  if (core.length !== 1) return false;
  const cited = citedKeys(note).map((k) => keyMap[k]);
  const quoted = notePhrases(note);
  if (!cited.length && !quoted.length) return false;
  return cited.every((id) => !!id && core[0].factIds.includes(id)) && quoted.every((q) => carriesValue(ownLine(core[0], facts), q));
}

/** A word that joins two asks in one cue, normalised. */
const JOINS = /(?<![a-z0-9])(?:und|oder|sowie|and|or)(?![a-z0-9])/;
/**
 * [P9h4, SYS-6] COMPOUND only across facts: does a forward cue of one fact join two asks („… und …“) that fact answers? Then the
 * parts its cue names are parts of one fact line he learns together, one task (quick author rule 11 guards two facts): run 9's R1/R2
 * „IgG – welche Merkmale und Funktionen …?“, R20 „… von welcher Zellreihe gehen sie aus und welches Oberflächenmerkmal tragen sie?“
 * and R21 „HIV – an welche Zielzellen bindet der Erreger und was bewirkt er dort?“ each asked one line, and their redos went live. A
 * cue joining nothing that the check calls compound mixes two concepts: it stays. [P9h4 review, FID-1 / COR-2] `team-item-drafts.ts ›
 * factDraft` gives every element of a forward fact cue its one fact, so the elements alone excused every joined cue: the check (`r`)
 * must have answered from that fact alone — its USES that fact and nothing else, its note citing no other fact (`citedKeys`). „t-Test
 * – was prüft er und wer hat ihn entwickelt?“ with USES F1, F2 („Zwei Fakten: was er prüft (F1) und wer ihn entwickelte (F2)“) stays
 * compound, as the prompt's own „Was ist Blocking und wer zeigte es?“ (zwei Fakten); run 9's R1, R2, R20, R21 and R23 each used their
 * one fact (F11, F12, F11, F7, F13) and cited none other.
 */
export function oneFactCue(item: Pick<StoredItem, "secret" | "text">, r: { note: string; uses: readonly string[] }, keyMap: Readonly<Record<string, string>>): boolean {
  const s = item.secret;
  const ids = s?.family === "forward_cue" || s?.family === "retry" ? s.elements.filter((e) => e.kind === "fact").flatMap((e) => e.factIds) : [];
  if (!ids.length || new Set(ids).size !== 1 || !JOINS.test(normalizeDe(item.text))) return false;
  const itsFact = (k: string) => keyMap[k] === ids[0];
  return r.uses.length > 0 && r.uses.every(itsFact) && citedKeys(r.note).every(itsFact);
}

/** The verbs by which a note says a line breaks off, normalised („bricht … ab“, „abgebrochen“, "breaks off", "truncated"). [P9h4 review,
 *  COR-6] Never „unvollständig“, „Fragment“ or "incomplete" alone: they say an answer lacks something, not that the slide cut its line
 *  („CONTEXT nennt nur das Ergebnis „breite Konfidenzintervalle“ (F1); den Grund nennt er nicht, eine Antwort bliebe unvollständig“, a
 *  complete line's end quoted, was excused). Run 8's R7 and run 9's R31 both say „bricht … ab“. */
const BREAKS_OFF = /\b(?:bricht|brechen)\b[^.;]*\bab\b|\babgebrochen|\babgeschnitten|\bbreaks? off\b|\bcut off\b|\btruncated\b/;
/** Words before a quote that offer it as an example of the missing end („das Bezugswort (z. B. „Wachstum“)“, „das Nomen wie
 *  „Wachstum““), normalised. */
const EXAMPLE_LEAD = /(?:\bz\.? ?b\.?|\bzum beispiel|\betwa|\be\.? ?g\.?|\bsuch as|\bfor example|\b(?:nomen|bezugswort|substantiv|wort|noun|word)\b(?:\s+\S+)?\s+(?:wie|like))\s*\(?\s*$/;
const ending = (text: string, phrase: string): boolean => {
  const [t, q] = [normalizeDe(text).replace(/[\s.,;:…-]+$/, ""), normalizeDe(phrase).replace(/[\s.,;:…-]+$/, "")];
  return !!q && t.endsWith(q) && (t.length === q.length || /[^a-z0-9]/.test(t[t.length - q.length - 1]));
};

/**
 * [P9h4, SYS-6] Is an OFF_CONTEXT note only about a line its slide breaks off — the cue asks nothing the CONTEXT lacks? The note
 * says the line breaks off (`BREAKS_OFF`, a break-off verb), cites none but the item's own facts, quotes the break itself — a phrase one of its
 * facts ends with — and quotes nothing else but the missing end's example (`EXAMPLE_LEAD`). Run 9's R31 „Lymphome – wie lautet die
 * Definition?“ (run 8's R7 on the same p57 line) retired for „Der Text in F6 bricht nach „mit unkontrolliertem“ … ab; das
 * Bezugswort (z. B. „Wachstum“) fehlt“; R19's note also quotes „Krebserkrankungen“, a word of its cue the CONTEXT lacks, and stays.
 */
export function truncatedLineOnly(note: string, item: Pick<StoredItem, "targets">, keyMap: Readonly<Record<string, string>>, facts: ReadonlyMap<string, SolveFact>): boolean {
  if (!BREAKS_OFF.test(normalizeDe(note))) return false;
  const own = item.targets.facts;
  if (!citedKeys(note).every((k) => !!keyMap[k] && own.includes(keyMap[k]))) return false;
  const texts = own.flatMap((id) => { const f = facts.get(id); return f ? [f.value, f.qualifier ?? "", f.anchor ?? "", f.text ?? ""].filter(Boolean) : []; });
  const quotes = [...note.matchAll(QUOTED)].map((m) => ({ q: m[1].trim(), lead: normalizeDe(note.slice(Math.max(0, (m.index ?? 0) - 20), m.index ?? 0)) }));
  const breaks = quotes.filter((x) => texts.some((t) => ending(t, x.q)));
  return breaks.length > 0 && quotes.every((x) => breaks.includes(x) || EXAMPLE_LEAD.test(x.lead));
}

/** One slide section, as two facts' sections compare. */
const sectionKey = (f: SolveFact | undefined): string | null => { const s = factSectionOf(f); return s ? normalizeDe(s) : null; };

/**
 * [P9h4 review, COR-1] Is an extra fact a rival on the asked unit or SUBJECT — of the item's unit or an element's, or of an element's
 * SUBJECT (`oneSubject`), and a definition or on a facet an element sits on? A second definition of „Varianz“ on another slide
 * („Summe der quadrierten Abweichungen geteilt durch n − 1“ under „Streuungsmaße im Überblick“) answers the same ask, whatever its
 * section. Run 9's R25/R33 extra (p49's „Folge“ line: type property, facet course) beside three definition lines is none. A fact of
 * unknown kind counts as one.
 */
function rivalOnAsk(x: SolveFact | undefined, elements: readonly SolveFact[], unitId: string | null): boolean {
  if (!x?.facet || !x.type) return true;
  const asked = (!!unitId && x.conceptId === unitId) || elements.some((e) => (!!e.conceptId && e.conceptId === x.conceptId) || oneSubject(e, x));
  return asked && (x.type === "definition" || x.facet === "definition" || elements.some((e) => e.facet === x.facet));
}

/**
 * [P9h4, SYS-3] Is a core cue's AMBIGUOUS note about facts outside the list it asks? A core recall (FORM core) whose answer's
 * USES cover every element (a used fact restating one counts, `restatesFact`), whose note cites at least one fact beyond its
 * elements, every such fact in a slide section (`team-items-context.ts › factSectionOf`) none of its elements sits in — all
 * sections known —, and whose quoted phrases its elements or those facts carry. Run 9's Anämien core R25 „… wie lautet die
 * Definition?“ (run 8's live L30) and its redo R33 „… welche drei Merkmale umfasst die Definition?“ answered all three lines under
 * „Definition“ and retired for the line under „Folge“ (F14, F13). Run 8's R16 stays: its rivals (F33, F18) stand in the section of
 * its own rule, p19's. [P9h4 review, COR-1] Nor a rival on the asked SUBJECT in another section (`rivalOnAsk`).
 */
export function outsideCoreList(r: { note: string; uses: readonly string[] }, item: Pick<StoredItem, "secret" | "form" | "conceptId">, keyMap: Readonly<Record<string, string>>,
  facts: ReadonlyMap<string, SolveFact>): boolean {
  const s = item.secret;
  if (item.form !== "core" || s?.family !== "forward_cue") return false;
  const elements = s.elements.filter((e) => e.kind === "fact" && e.factIds.length);
  const used = r.uses.map((k) => keyMap[k]).filter(Boolean);
  const covers = (id: string) => used.includes(id) || used.some((u) => restatesFact(facts.get(u), facts.get(id)));
  if (!elements.length || !elements.every((e) => e.factIds.some(covers))) return false;
  const own = new Set(elements.flatMap((e) => e.factIds));
  const cited = citedKeys(r.note).map((k) => keyMap[k]);
  const extra = cited.filter((id) => !own.has(id));
  const list = new Set([...own].map((id) => sectionKey(facts.get(id))));
  if (cited.some((id) => !id) || !extra.length || list.has(null)) return false;
  if (!extra.every((id) => { const sec = sectionKey(facts.get(id)); return sec !== null && !list.has(sec); })) return false;
  const mine = [...own].flatMap((id) => { const f = facts.get(id); return f ? [f] : []; });
  if (extra.some((id) => rivalOnAsk(facts.get(id), mine, item.conceptId))) return false;
  const texts = [...elements.map((e) => e.text), ...extra.map((id) => facts.get(id)?.value ?? "")];
  return [...r.note.matchAll(QUOTED)].every((m) => texts.some((t) => carriesValue(t, m[1].trim())));
}

// §4 [P9h5] one task

/**
 * [P9h5, SYS10-12] Is a list recall's or a study brief's (`team-item-same-answer.ts › oneTaskForm`) AMBIGUOUS only between its own
 * parts? Every fact its note cites is a member's or an element's fact, every phrase it offers (`notePhrases`) is carried by one of
 * them — a member's label, an ACCEPT form or its own line, an element's line (`ownLine`) —, at least one of either, and it offers no
 * numbering of a list its VALUEs name (`numberedAnswer`, P9h3's R2). The item asks for all of them: run 10's study brief R13 retired
 * „für das Vorgehen kann sowohl F1 (drei Auswertungsansätze …) als auch F3 (Beobachtungsstudien …) herangezogen werden“, both its own
 * design facts. A note citing another fact or offering a phrase none of them carries names a second answer.
 */
export function ownPartsOnly(note: string, item: Pick<StoredItem, "secret" | "family" | "form">, keyMap: Readonly<Record<string, string>>,
  facts: ReadonlyMap<string, SolveFact>): boolean {
  const s = item.secret;
  if (!oneTaskForm(item) || !s || numberedAnswer(note, item, facts)) return false;
  const parts = s.family === "set_recall"
    ? s.members.map((m) => ({ ids: m.factId ? [m.factId] : [], texts: [m.label, ...m.accept.map((a) => a.form), ...(m.factId ? [ownLine({ text: "", factIds: [m.factId] }, facts)] : [])] }))
    : "elements" in s ? s.elements.map((e) => ({ ids: e.factIds, texts: [ownLine(e, facts)] })) : [];
  const own = new Set(parts.flatMap((p) => p.ids));
  const cited = citedKeys(note).map((k) => keyMap[k]);
  const quoted = notePhrases(note);
  if (!parts.length || (!cited.length && !quoted.length)) return false;
  return cited.every((id) => !!id && own.has(id)) && quoted.every((q) => parts.some((p) => p.texts.some((t) => !!t.trim() && carriesValue(t, q))));
}
