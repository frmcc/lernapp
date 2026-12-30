// A reverse key and the names that are the key's (book §5.3.1, check 9; split from `team-item-drafts.ts` along the
// size cap, P9e): what a key may name, its owners, its page forms, its KEY_ALT and the TermKey the quick reducer sets.
/**
 * P8b–P9d built the rules (the key's terms, its ALT and KEY_ALT forms screened module-wide, a homonym key-bound);
 * P9e Should 1 (a, c) and Could 1 add the names the third live run's blind check took for rivals of the same
 * answer: a unit on the key's page named as its SUBJECT (`keyOwnersOnPage`), the title of the key's own slide
 * (`team-item-page-forms.ts › slideForms`: accepted when on record as its synonym, else pending), a table cell restated on another
 * slide (`restatedCells`); P9f Should 2 a rival printed on the key's pages as its alias or a variant
 * (`team-item-page-forms.ts › pageAliases`; both split off along the size cap in P9h6); P9h2
 * (run 7's Must 3) a VALUE key without its own label lead (`valueLead`); P9h3 (run 8's Must 3) a numbered frame's short
 * name and a list heading that is no key (`concept-item-keys.ts › frameShortNames`, `› listHeading`). The quick drafts
 * that read them: `team-item-drafts.ts › quickDrafts`. Pure; suite: teamitemsio.
 */
import type { AcceptForm, LexiconTerm, ModuleLexicon, TermKey } from "@/lib/concepts/concept-item-types";
import { keyTextOf, slotText } from "@/lib/concepts/concept-item-checks";
import { KEY_TERM_WORDS, keyContentWords, memberNamesOf } from "@/lib/concepts/concept-item-terms";
import { sameTermStem } from "@/lib/concepts/concept-item-words";
import { frameShortNames, listHeading, restatesCell } from "@/lib/concepts/concept-item-keys";
import { cleanKeyLabel, countKeyOf } from "@/lib/concepts/concept-item-cues";
import { screenAcceptForms } from "@/lib/concepts/concept-mutations";
import { CONFUSABLE_SEED, SEED_TRANSLATIONS } from "@/lib/concepts/concept-lexicon";
import { compactForm, confusablePair, hasPhrase, normalizeDe, stripLeading } from "@/lib/concepts/concept-normalize";
import { slotTypeOf } from "@/lib/concepts/concept-module-lexicon";
import { headTwin, headWordsOf } from "@/lib/concepts/concept-head-names";
import { aliasParts, plainNameKey, sameTermNames, twinUnitsOf } from "@/lib/concepts/concept-twin-names";
import type { ItemFact } from "@/lib/quiz/team-items-reads";
import { numberKeyOf } from "@/lib/quiz/team-item-numbers";
import type { BuiltDraft, DraftContext, DraftUnit } from "@/lib/team/team-item-drafts";
import { pageAliases, slideForms } from "@/lib/team/team-item-page-forms";
import { sameName } from "@/lib/team/team-item-printed-pairs";
import { isNumberedShortForm } from "@/lib/team/team-item-short-forms";

const compact = (s: string) => compactForm(stripLeading(normalizeDe(s)));
const pageOf = (c: DraftContext, f: Pick<ItemFact, "sourceId" | "page">) => c.pages.get(`${f.sourceId}|${f.page}`) ?? "";

/** What a reverse key may name (P8b 1b, `concept-item-terms.ts › keyTermIssues`): the names of the
 *  concepts, lists and fact subjects the call touched, the module lexicon, the material's language. */
export function keyTermsOf(c: DraftContext): { names: string[]; lexicon: ModuleLexicon; language: "german" | "english" } {
  return {
    names: [...new Set([...[...c.concepts.values()].map((x) => x.name), ...[...c.sets.values()].map((x) => x.name), ...c.conceptFacts.map((f) => f.subject)])],
    lexicon: c.lexicon, language: c.lecture.language === "english" ? "english" : "german",
  };
}

/** The owners of the lexicon terms that name a unit — its own name or that name in another inflection, a
 *  list member of another unit labelled so included (P9d Must 5 (a)): such a term is the unit, never another node. [P9h5,
 *  SYS10-1] So does its adjective where the unit is „X-e H“ (`concept-head-names.ts › headTwin`): run 10's unit „Kategoriale
 *  Variable“ owns its fact „kategorial“ and the list member „kategorial“ (R5 died a homonym of the one). [P9h5, X5] So does one term
 *  (`concept-twin-names.ts › sameTermNames`): run 11's member „Konversionsstörungen/ dissoziative …“. */
export function unitTermOwners(terms: readonly LexiconTerm[], unit: string): string[] {
  const named = (x: string) => compact(x) === compact(unit) || sameTermStem(x, unit) || headTwin(x, unit, null) || sameTermNames(x, unit, plainNameKey);
  return unit && compact(unit) ? terms.filter((t) => [t.label, ...t.forms].some(named)).map((t) => t.ownerId) : [];
}

/**
 * [P9e Should 1 (c)] The units on the fact's page named as its SUBJECT, with every lexicon term naming them
 * (`unitTermOwners`): such a unit owns the key together with the fact's own unit — the live run's IgA (a unit on
 * the Ig-class slide) and „Autoimmunkrankheit“ (a unit beside K34 Immuntoleranz) were retired as homonyms.
 * [P9f, the fourth live run's R1 and R15] A list member keyed by its SUBJECT names the unit of that name wherever
 * the unit stands („Blutzellen · Leukozyten — Zellkern“ names the unit „Leukozyten“ of two slides later), and a
 * member of the key's own unit labelled as the key (`unitFacts`: the ids of that unit's facts; „B-Lymphozyten —
 * spezifische humorale Abwehr“, a T3 member beside the T2 fact „B-Lymphozyten: Antikörperproduktion“) is the
 * key's own line: both name the one thing the key names, never a rival. [P9h5, SYS10-1] So is a unit named „X-e H“ for the SUBJECT
 * „X“ where H is a head noun of the key's list (`concept-head-names.ts › headTwin`; `listNames`: its set's printed name; its unit's
 * name always counts): run 10's member „unabhängig“ names the unit „Unabhängige Variable“, „kategorial“ the unit „Kategoriale Variable“.
 */
export function keyOwnersOnPage(units: readonly DraftUnit[], terms: readonly LexiconTerm[], f: Pick<ItemFact, "sourceId" | "page" | "subject" | "conceptId"> & Partial<Pick<ItemFact, "setId" | "keySlot">>,
  unitFacts: ReadonlySet<string> = new Set(), listNames: readonly string[] = []): string[] {
  const name = slotText(f.subject), member = !!f.setId && f.keySlot === "subject";
  const onPage = (u: DraftUnit) => u.sourceId === f.sourceId && u.pageFrom <= f.page && f.page <= u.pageTo;
  const heads = headWordsOf(units.find((u) => u.id === f.conceptId)?.name, ...listNames);
  const named = units.filter((u) => u.id !== f.conceptId && (member || onPage(u)) && (sameName(u.name, name) || headTwin(name, u.name, heads)));
  const ownMembers = terms.filter((t) => t.ownerKind === "set_member" && unitFacts.has(t.ownerId) && [t.label, ...t.forms].some((x) => sameName(x, name)));
  return [...named.flatMap((u) => [u.id, ...unitTermOwners(terms, u.name)]), ...ownMembers.map((t) => t.ownerId)];
}

/** A fact's other facts of its concept and its set: forms they own are the key's, never another term's (check 9) —
 *  the concept's facts keyed by the same term in another inflection too (P9b: „Leukämie“ / „Leukämien“), and every
 *  lexicon term naming the key's own unit (`unitTermOwners`, P9d Must 5 (a): the Typ-I…IV reverse cues were
 *  retired as homonyms of „4 Arten von Allergien“'s members of the same names) or [P9e] a unit on its page named as
 *  its SUBJECT — [P9f] any unit a member key names, a member of its own unit labelled as the key (`keyOwnersOnPage`); [P9h6] a label
 *  twin of its unit and that twin's facts named as the key (`twinOwners`). */
export function ownIds(c: DraftContext, f: ItemFact): Set<string> {
  const key = keyTextOf(f);
  return new Set([f.id, f.conceptId, ...(f.setId ? [f.setId] : []), ...twinOwners(c, f, key),
    ...c.conceptFacts.filter((x) => x.conceptId === f.conceptId && (compact(keyTextOf(x)) === compact(key) || sameTermStem(keyTextOf(x), key))).map((x) => x.id),
    ...unitTermOwners(c.lexicon.terms, c.concepts.get(f.conceptId)?.name ?? ""),
    ...keyOwnersOnPage(c.units ?? [], c.lexicon.terms, f, new Set(c.conceptFacts.filter((x) => x.conceptId === f.conceptId).map((x) => x.id)), [c.sets.get(f.setId ?? "")?.name ?? ""])]);
}

/**
 * [P9h6, run 12's S4 (IT12-4, ACC12-3, K12-5)] The owners a twin unit gives a key: each label twin of the key's unit
 * (`concept-twin-names.ts › twinUnitsOf` over `ModuleLexicon.units`, the module's units with their facts' label lists) and the twin's
 * facts named as the key (`sameName`, their lexicon terms). Run 12's R1 and R12 (key „Blutgruppe 0“: the p25 copy of the „4
 * Blutgruppen“ table under „Blutgruppen – das AB0-System“, the p20 copy under „AB0-System“) retired „homonym: Blutgruppe 0“ against each
 * other's member; a same-label member of an unrelated unit stays a homonym. None without the lexicon's units.
 */
export function twinOwners(c: Pick<DraftContext, "lexicon">, f: Pick<ItemFact, "conceptId">, key: string): string[] {
  const units = c.lexicon.units ?? [], unit = units.find((u) => u.id === f.conceptId);
  if (!unit || !compact(key)) return [];
  const twins = new Set(twinUnitsOf(unit, units, plainNameKey)), facts = new Set(units.filter((u) => twins.has(u.id)).flatMap((u) => u.factIds));
  return [...twins, ...c.lexicon.terms.filter((t) => facts.has(t.ownerId) && [t.label, ...t.forms].some((x) => sameName(x, key))).map((t) => t.ownerId)];
}

/**
 * [P9h6, run 12's S4 (IT12-5, ACC12-4); objection C-twin-unfair] What a short numbered key inherits from its long twin: a key that is
 * a numbered short form (`team-item-short-forms.ts › isNumberedShortForm`) of the frame of exactly ONE value-named member — a set
 * member of the key's own unit or of a label twin's (`ModuleLexicon.units`' `frames`) whose list is a numbered frame named by its
 * VALUEs (`concept-item-terms.ts › memberNamesOf`) — takes that frame and the member's VALUE names (`concept-twin-names.ts ›
 * aliasParts`) as accepted page forms; the member and every lexicon term naming its frame (`unitTermOwners`) are the key's own. Run
 * 12's key „Typ I“ (p42 „Allergie-Typen“) beside p37's „Typ-I-Allergie: Sofort-Typ/Anaphylaktische Reaktion“ (both in „4 Arten von
 * Allergien“) graded „Sofort-Typ“ and „anaphylaktische Reaktion“ wrong (no_match), and R3/R26 retired „fits: also Typ-I-Allergie“.
 * One member printed twice (a twin's copy) is one; two members, or none: nothing.
 */
export function inheritedFrame(c: Pick<DraftContext, "conceptFacts" | "lexicon">, f: Pick<ItemFact, "conceptId">, label: string): { forms: string[]; owners: string[] } {
  const found: { id: string; frame: string; names: string[] }[] = [];
  const sets = new Map<string, ItemFact[]>();
  for (const x of c.conceptFacts) if (x.conceptId === f.conceptId && x.setId) sets.set(x.setId, [...(sets.get(x.setId) ?? []), x]);
  for (const ms of sets.values()) memberNamesOf(ms).forEach((n, i) => { if (n.frame && isNumberedShortForm(label, n.frame)) found.push({ id: ms[i].id, frame: n.frame, names: aliasParts(n.label) }); });
  const units = c.lexicon.units ?? [], unit = units.find((u) => u.id === f.conceptId), twins = new Set(unit ? twinUnitsOf(unit, units, plainNameKey) : []);
  for (const u of units) if (twins.has(u.id)) for (const m of u.frames ?? []) if (isNumberedShortForm(label, m.frame)) found.push({ id: m.factId, frame: m.frame, names: [...m.names] });
  const one = new Map(found.map((m) => [[m.frame, ...m.names].map(compact).join("|"), m]));
  if (one.size !== 1) return { forms: [], owners: [] };
  const m = [...one.values()][0];
  return { forms: [m.frame, ...m.names], owners: [...new Set([...found.map((x) => x.id), ...unitTermOwners(c.lexicon.terms, m.frame)])] };
}

/**
 * [P9h6, run 12's S3 (ACC12-7)] The model's ALT forms a quick reply proved, to persist on their facts: per reverse draft, the forms
 * its key accepted from its cue's ALT with origin „page“ — the ALT stood on the fact's page (`reverseKey`'s page test) and passed the
 * screen —, for a fact keying its SUBJECT; every draft, a retired one too; never a form the fact holds already (any case). Run 12's
 * R17 „Blutserum“ accepted its ALT „Serum“ (p6) and retired; its redo L69 had no ALT and graded „Serum“ wrong for good. A form only
 * another rule accepted (a long twin's frame, `inheritedFrame`) or naming a lexicon term outside the fact's own ids (`ownIds`) is
 * none: written on the fact it becomes a lexicon form of its term, and another key spelled so would turn a homonym. The quick reducer
 * writes them on the fact only (`team-item-reducers.ts › reduceQuick`, CAS), never on a live cue's secret; every later key of the fact
 * holds them (`keyForms`). Pure.
 */
export function persistedAlts(cues: readonly { key: string; form: string; alt: readonly string[] }[], keyMap: Readonly<Record<string, string>>,
  drafts: readonly Pick<BuiltDraft, "ref" | "form" | "draft">[], c: DraftContext): { factId: string; form: AcceptForm }[] {
  const out: { factId: string; form: AcceptForm }[] = [];
  for (const d of drafts) {
    const f = c.facts.get(d.ref), s = d.draft.secret, cue = cues.find((x) => x.form === "reverse" && keyMap[x.key] === d.ref);
    if (d.form !== "reverse" || s?.family !== "reverse_cue" || !f || f.keySlot !== "subject" || !cue?.alt.length) continue;
    const page = normalizeDe(`${pageOf(c, f)}\n${f.anchor}`), alts = new Set(cue.alt.filter((x) => hasPhrase(page, normalizeDe(x))).map(compact));
    const have = new Set([...f.accept, ...out.filter((x) => x.factId === f.id).map((x) => x.form)].map((a) => a.form.toLowerCase()));
    const fresh = s.key.accept.filter((a) => a.origin === "page" && alts.has(compact(a.form)) && !have.has(a.form.toLowerCase()));
    for (const a of screenAcceptForms({ label: s.key.label, own: ownIds(c, f) }, fresh, c.lexicon).kept) {
      if (have.has(a.form.toLowerCase())) continue;
      out.push({ factId: f.id, form: { form: a.form, origin: "page" } });
      have.add(a.form.toLowerCase());
    }
  }
  return out;
}

/** [P9e Should 1 (a)] The VALUE forms of the facts restating a value key's table cell on another slide of its unit
 *  (`concept-item-keys.ts › restatesCell`: „Anti-A und Anti-B“ for „Agglutinin A+B“), with their ids: the same answer. */
function restatedCells(c: Pick<DraftContext, "conceptFacts">, f: ItemFact): { forms: string[]; owners: string[] } {
  const same = c.conceptFacts.filter((x) => x.teachable && restatesCell(f, x));
  return { forms: same.map((x) => slotText(x.value)).filter(Boolean), owners: same.map((x) => x.id) };
}

/** Every seed spelling (any discipline) and the seed twins of a translation, compact. */
const SEED_SPELLINGS = new Set(Object.values(CONFUSABLE_SEED).flat(2).map((t) => compact(t)));
const SEED_TWINS = SEED_TRANSLATIONS.map((row) => row.map((t) => compact(t)));

/**
 * The KEY_ALT of a reverse cue or a list member (P8b; stored on the TermKey or the member as
 * `keyAlt`, graded like the label and shown „KEY_ALT (KEY)“ by `concept-match.ts`): only when the
 * material's language differs from the request's (the same language changes nothing), never the
 * key's own spelling, never a paraphrase (> `KEY_TERM_WORDS` content words, review CR-7); screened
 * module-wide like every form (check 9) — another node's name, a contrast with the key or a
 * confusable of the key drops it. A discipline seed passes only as the key's own twin in
 * `SEED_TRANSLATIONS` (review CR-1: an English deck's „standard error“ IS the seed
 * „Standardfehler“, never „Standardabweichung“): that twin is the key's own word, and the known
 * confusables of it are the normal state of a real term, never a reason; any other seed is another
 * term. `keyForms`: the key's label and ACCEPT forms. `warning`: why a given KEY_ALT was not kept.
 */
export function translationOf(c: DraftContext, label: string, own: ReadonlySet<string>, keyAlt: string | null | undefined, keyForms: readonly string[] = [label]): { form: string | null; warning: string | null } {
  const form = slotText(keyAlt);
  if (!form || !compact(form) || compact(form) === compact(label)) return { form: null, warning: null };
  if (c.lecture.language === c.language) return { form: null, warning: `KEY_ALT „${form}“: material and request share ${c.language}` };
  const words = keyContentWords(form);
  if (words > KEY_TERM_WORDS) return { form: null, warning: `KEY_ALT „${form}“: a paraphrase (${words} content words > ${KEY_TERM_WORDS})` };
  const cf = compact(form), keys = new Set(keyForms.map(compact));
  const twin = SEED_TWINS.some((row) => row.includes(cf) && row.some((t) => t !== cf && keys.has(t)));
  if (!twin && SEED_SPELLINGS.has(cf)) return { form: null, warning: `KEY_ALT „${form}“ screened: other_term (a seed term, not the key's twin)` };
  const nf = stripLeading(normalizeDe(form));
  const seeds = twin ? c.lexicon.terms.filter((t) => t.ownerKind === "seed" && [t.label, ...t.forms].some((x) => compact(x) === cf)).map((t) => t.ownerId) : [];
  const rivals = new Set(twin ? c.lexicon.terms.filter((t) => [t.label, ...t.forms].some((x) => confusablePair(nf, stripLeading(normalizeDe(x))))).map((t) => t.id) : []);
  const screen = screenAcceptForms({ label, own: new Set([...own, ...seeds]) }, [{ form, origin: "page" }], { ...c.lexicon, terms: c.lexicon.terms.filter((t) => !rivals.has(t.id)) });
  return screen.kept.length ? { form, warning: null } : { form: null, warning: `KEY_ALT „${form}“ screened: ${screen.dropped.map((d) => d.reason).join(", ")}` };
}

/** [P9h2, K7] A label before a VALUE: one to three words of letters, a colon, then the value itself. */
const LABEL_LEAD = /^\s*(\p{L}[\p{L}-]*(?:\s+\p{L}[\p{L}-]*){0,2})\s*:\s*(?=[\p{L}\d<>≤≥~−-])(.+)$/u;
/** A value that opens with its number (a rounding word, a comparison sign or a minus before it allowed). */
const OPENS_WITH_NUMBER = /^(?:(?:ca\.|circa|etwa|rund|ungefähr|about|approx\.|around|roughly)\s*)?[<>≤≥~]?\s*[-−]?\d/i;

/**
 * [P9h2, K7] A VALUE key printed after its own label is what follows the label. Run 7's L15 keyed
 * „Lebensdauer: 120 Tage“ (Erythrozyten, slot other): „120 Tage“ met a hard closer term to the
 * Thrombozyten's „5 - 12 Tage“, „ca. 120 Tage“ no match, and R3's cue was retired for naming the label
 * noun (answer_in_cue „Lebensdauer“). A rest that opens with its one number makes a number key
 * (`reverseKey`: `numberKeyOf` on the whole line, so the label's words stay words he may add); a rest in
 * parentheses stays `cleanKeyLabel`'s („negativ: (Rh-, d)“), a SUBJECT key its line. Null when no lead.
 */
export function valueLead(f: Pick<ItemFact, "keySlot">, raw: string): { rest: string; number: boolean } | null {
  const m = f.keySlot === "value" ? LABEL_LEAD.exec(raw) : null;
  if (!m) return null;
  const rest = m[2].trim();
  return { rest, number: OPENS_WITH_NUMBER.test(rest) && (rest.match(/\d+(?:[.,]\d+)?/g) ?? []).length === 1 };
}

/** A fact's ACCEPT forms that name its key (P9b Must 8): a subject key's page forms and verified
 *  equivalents; a value key's verified equivalents only — its page forms are ALSO_CALLED names of
 *  SUBJECT („Bluteiweiße“ is no answer to „wie viel Prozent?“), names a cue may use. */
const keyForms = (f: Pick<ItemFact, "keySlot" | "accept">): AcceptForm[] => f.accept.filter((a) => a.origin !== "key" && (f.keySlot === "subject" || a.origin !== "page"));

/** A reverse cue's TermKey (book §5.3.1): the key, its forms (`keyForms`) and the model's ALT forms
 *  that stand on the fact's page (ALT forms off the page stay `pending`), both screened module-wide
 *  (check 9), and its KEY_ALT (`translationOf`); persons for an attribution, the printed number
 *  for a number key. P9b Must 10: the unit's own name in another inflection („Leukämie“ for the
 *  key „Leukämien“) is a page form of the key — graded right, one candidate line with it. P9d
 *  Should 10: the label cleaned (`cleanKeyLabel`: „negativ: (Rh-, d)“ → „negativ“ with the page
 *  forms „Rh-“, „d“; „2 Agglutinogene“ → „Agglutinogene“) — a count key names its class, so every
 *  lexicon term of the class's name (a unit „Agglutinogene“ beside it) is the key's own, no homonym
 *  (review P9D-FID-8: the live run's correct L15 was retired so). A homonym stays key-bound: no
 *  re-author fixes it (`team-item-acceptance.ts › planRejections`). P9e: a slide title on record as the
 *  key's synonym (`slideForms`) and a cell restated on another slide (`restatedCells`) are page forms
 *  of the key, their lexicon owners the key's own — the blind check named them as rivals of the same
 *  answer; any other title of the key's slide stays `pending` (review P9E-COR-2). P9f Should 2: a rival printed on the
 *  key's pages as its alias joins the forms, a variant of its term the pending ones (`pageAliases`). [P9h2, K7] A
 *  VALUE key's label lead goes before the cleaning, and a rest that opens with its number is a number key (`valueLead`).
 *  [P9h3, R3] A numbered frame's member gets its short name — its frame's peers: its set's members, the module's terms —
 *  (`concept-item-keys.ts › frameShortNames`), a SUBJECT list heading is no key (`› listHeading`, `key_not_term`). [P9h6, run 12's S3
 *  and S4] The names printed beside the key as its equal (`team-item-page-forms.ts › pageAliases`), and a short numbered key's long
 *  twin's frame and VALUE names (`inheritedFrame`), its member then the key's own. [P9h6 review GEN-1] `printed`: the accepted forms only a
 *  printed equal gave (`team-item-printed-pairs.ts › cueKey` keeps them out of a cue's leak check). */
export function reverseKey(c: DraftContext, f: ItemFact, alt: readonly string[], keyAlt: string | null = null): { key: TermKey; reasons: string[]; warnings: string[]; printed: string[] } {
  const raw = keyTextOf(f), lead = valueLead(f, raw), clean = cleanKeyLabel(lead?.rest ?? raw), label = clean.label;
  const unitName = c.concepts.get(f.conceptId)?.name ?? "";
  const slides = slideForms(c, f, unitName), cells = restatedCells(c, f), aliases = pageAliases(c, f, label);
  const inherited = lead?.number || slotTypeOf(f) === "number" ? { forms: [], owners: [] } : inheritedFrame(c, f, label);   // [P9h6, S4]
  const own = new Set([...ownIds(c, f), ...(countKeyOf(raw)?.rest ? unitTermOwners(c.lexicon.terms, label) : []), ...slides.owners, ...cells.owners, ...aliases.owners,
    ...inherited.owners]);
  const page = normalizeDe(`${pageOf(c, f)}\n${f.anchor}`);
  const translation = translationOf(c, label, own, keyAlt, [label, ...keyForms(f).map((a) => a.form)]);
  const extra = alt.filter((a) => compact(a) && compact(a) !== compact(label) && compact(a) !== compact(translation.form ?? ""));
  const onPage = extra.filter((a) => hasPhrase(page, normalizeDe(a)));
  const unitForm: AcceptForm[] = unitName && sameTermStem(unitName, label) ? [{ form: unitName, origin: "page" }] : [];
  const peers = [...c.conceptFacts.filter((x) => !!f.setId && x.setId === f.setId).map((x) => slotText(x.subject)), ...c.lexicon.terms.map((t) => t.label)];
  const shorts = frameShortNames(label, peers), sure = [...clean.forms, ...onPage, ...slides.forms, ...cells.forms, ...shorts, ...inherited.forms];
  const forms: AcceptForm[] = [{ form: label, origin: "key" }, ...keyForms(f), ...unitForm,
    ...[...clean.forms, ...onPage, ...slides.forms, ...cells.forms, ...aliases.forms, ...shorts, ...inherited.forms].map((form) => ({ form, origin: "page" as const }))];
  const seen = new Set<string>();
  const screen = screenAcceptForms({ label, own }, forms.filter((a) => !seen.has(compact(a.form)) && !!seen.add(compact(a.form))), c.lexicon);
  const offPage = [...extra.filter((a) => !onPage.includes(a)), ...slides.pending, ...aliases.pending].filter((t) => !forms.some((x) => compact(x.form) === compact(t)));   // [P9h6]
  const pending = screenAcceptForms({ label, own }, offPage.map((form) => ({ form, origin: "page" as const })), c.lexicon).kept.map((a) => a.form);
  const slotType = lead?.number ? "number" : slotTypeOf(f);
  const number = slotType === "number" ? numberKeyOf(f, c.lecture.language) : null;
  const key: TermKey = {
    label, ownerId: f.id, slotType, accept: screen.kept, pending, ...(translation.form ? { keyAlt: translation.form } : {}),
    ...(f.type === "attribution" && f.keySlot === "subject" && f.persons ? { persons: f.persons } : {}), ...(number ? { number } : {}),
  };
  const heading = f.keySlot === "subject" && listHeading(slotText(f.subject), slotText(f.value));
  const reasons = [...(screen.homonym ? [`homonym: ${screen.homonym.label}`] : []), ...(heading ? [`key_not_term: „${label}“ heads a list of its parts — the whole answers its cue`] : [])];
  const other = new Set([label, ...keyForms(f).map((a) => a.form), ...unitForm.map((a) => a.form), ...sure].map(compact));   // [P9h6 review GEN-1]
  const printed = aliases.printed.filter((t) => !other.has(compact(t)) && key.accept.some((a) => compact(a.form) === compact(t)));
  return { key, reasons, warnings: translation.warning ? [translation.warning] : [], printed };
}
