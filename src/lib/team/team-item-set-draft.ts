// The list draft's helpers, pure (book §5.3.1, §5.3.3): what `team-item-drafts.ts › setDraft` and `› namesCueDraft` read of a
// list beyond its cue — its recall's secret members, the member list its cue check reads, KEY_ALTs and targets (`listParts`, with
// [P9h5, SYS10-8] one recall member per position and no recall across a gap: `concept-set-recall.ts › setRecall`), the page forms
// a member inherits from its reverse key, the count words a code-written cue states and a list's printed name without its count;
// [P9h6] whether a list draft's cue gives way to code's names cue (`framedNamesCue`; [P9h6 review COR-2] never again after a redo retired it:
// `retiredSet`, `sameCue`).
// Split from `team-item-drafts.ts` at its size cap (R17); it never value-imports that file (type imports only: ST-graph.cycle).
// Suite: teamitemsio.
import type { AcceptForm, ItemSecret } from "@/lib/concepts/concept-item-types";
import { memberAcceptOf, memberNamesOf } from "@/lib/concepts/concept-item-terms";
import { pluralTitle, titleNamesMember } from "@/lib/concepts/concept-head-names";
import { NAME_PAIRS, NAME_WORD_RE, countOf } from "@/lib/concepts/concept-set-cue-words";
import { normalizeDe, tokensOf } from "@/lib/concepts/concept-normalize";
import { setRecall, type RecallMember, type SetRecall } from "@/lib/concepts/concept-set-recall";
import type { ItemFact, ItemSet } from "@/lib/quiz/team-items-reads";
import type { DraftContext } from "@/lib/team/team-item-drafts";
import { ownIds, reverseKey, translationOf } from "@/lib/team/team-item-keys";
import { valueNamedFrame } from "@/lib/team/team-item-solve";
import { nestedMember } from "@/lib/quiz/team-items-context";

/** [P9h5, SYS10-1] The page forms a member's reverse key holds (`team-item-keys.ts › reverseKey` without ALT: slide, unit and alias
 *  forms, its „X-e H“ names and their bracketed acronyms, screened) where that key is the member's own label: run 10's R11/R16
 *  graded the right „Unabhängige Variable | Abhängige Variable“ 0/2 against „unabhängig | abhängig“, while the reverse keys of the
 *  same facts (L12, L14) held „unabhängige Variable“, „UV“ and „abhängige Variable“, „AV“. */
export function inheritedForms(c: DraftContext, m: ItemFact, label: string): AcceptForm[] {
  const { key } = reverseKey(c, m, []);
  return normalizeDe(key.label) === normalizeDe(label) ? key.accept.filter((a) => a.origin !== "key") : [];
}

/** Count words a code-written cue states its count by, 2–12 (larger counts as digits). */
export const SPOKEN_COUNTS = {
  german: ["", "", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"],
  english: ["", "", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"],
} as const;
/** A list's printed name without a leading count („4 Arten von Allergien“ → „Arten von Allergien“) or a closing colon; [P9h5 review, COR-5]
 *  an article before the count goes with it („Die drei Hauptgütekriterien“ → „Hauptgütekriterien“: X11's names cue read „Nenne die drei
 *  drei …“, the cue check passing it, the count stated twice the same). */
export const listTitleOf = (name: string): string => {
  const t = name.replace(/\s+/g, " ").replace(/[\s:]+$/, "").trim();
  const m = /^((?:die|the)\s+)?(\S+)\s+(\S.*)$/i.exec(t);
  return m && countOf(normalizeDe(m[2])) !== null ? m[3].trim() : t;
};

/** A recall's secret member (`ItemSecret` set_recall). */
type SecretMember = Extract<ItemSecret, { family: "set_recall" }>["members"][number];
/** What a list's draft holds beyond its cue: the recall (`setRecall`), its secret members, the members its cue check holds to leaks
 *  (`SetCueSpec.members`), the facts it targets and the warnings for the items run. */
export interface ListParts { recall: SetRecall; secret: SecretMember[]; checkMembers: { label: string; value?: string; frame?: string }[]; factIds: string[]; warnings: string[] }

/**
 * A list's draft parts over its askable members (`team-items-reads.ts › askableMembers`; `given`: the cue's KEY_ALTs). Members by
 * their LABEL (`memberNamesOf` over all of them: P9c's shared SUBJECT names the set, the VALUEs the members) with their ACCEPT forms
 * (`memberAcceptOf`) and the page forms their reverse key holds (`inheritedForms`, [P9h5, SYS10-1]); a KEY_ALT per recall member in
 * MEMBERS order (review CR-2: screened by `translationOf`; a count other than the recall's keeps none). [P9h5, SYS10-8] The secret is
 * the recall (`concept-set-recall.ts › setRecall`): members sharing a POS are ONE secret member — named by the first in member order,
 * accepting its own forms and every alternative's label and forms, a `frame` or KEY_ALT only when single — and an ordered recall
 * across a position gap keeps only its longest run of consecutive positions (complete false, the recall's warning first): run 10's
 * Forschungsprozess as stored at P9h4 (POS 8 „Datenanalyse“ dropped) recalls 1–7, never 1–7, 9, 10 „in der richtigen Reihenfolge“
 * (R12/R17: „Schritt 8 … fehlt“). The cue check's member list keeps EVERY askable member's label, inside the run or not, and the kept
 * KEY_ALTs (no member named, check 1); the targets are the recall's facts with their alternatives. Unordered lists and ordered ones
 * without a shared POS or gap draft as P9h5a's. [P9h6 review GEN-2] A single member printed under a lead that is not its own label is
 * `nested` (`team-items-context.ts › nestedMember`): only then, or with a hierarchy word, a bracket names it beside its parent.
 */
export function listParts(c: DraftContext, s: ItemSet, members: readonly ItemFact[], given: readonly (string | null)[]): ListParts {
  const recall = setRecall(s, members), n = recall.members.length;
  const names = memberNamesOf(members), labels = names.map((x) => x.label);
  const accepts = members.map((m, i) => { const own = memberAcceptOf(m, names[i]), seen = new Set(own.map((a) => a.form.toLowerCase()));
    return [...own, ...inheritedForms(c, m, labels[i]).filter((a) => !seen.has(a.form.toLowerCase()) && !!seen.add(a.form.toLowerCase()))]; });
  const warnings: string[] = recall.warning ? [recall.warning] : [];
  if (given.length && given.length !== n) warnings.push(`KEY_ALT: ${given.length} names for ${n} members, none kept`);
  else if (given.length && c.lecture.language === c.language) warnings.push(`KEY_ALT: material and request share ${c.language}`);
  const alts = recall.members.map((r, k) => {
    if (given.length !== n || c.lecture.language === c.language || !given[k] || r.also.length) return null;
    const m = members[r.at], t = translationOf(c, labels[r.at], ownIds(c, m), given[k], memberAcceptOf(m, names[r.at]).map((a) => a.form));
    if (t.warning) warnings.push(t.warning);
    return t.form;
  });
  /** An alternative's forms after the recall member's own, each once. */
  const merged = (r: RecallMember): AcceptForm[] => {
    const out = [...accepts[r.at]], seen = new Set(out.map((a) => a.form.toLowerCase()));
    for (const a of r.also.flatMap((j) => accepts[j])) if (!seen.has(a.form.toLowerCase())) { seen.add(a.form.toLowerCase()); out.push(a); }
    return out;
  };
  return {
    recall, warnings,
    secret: recall.members.map((r, k) => ({ label: labels[r.at], accept: r.also.length ? merged(r) : accepts[r.at], position: r.position, factId: members[r.at].id,
      ...(alts[k] ? { keyAlt: alts[k] as string } : {}), ...(!r.also.length && names[r.at].frame ? { frame: names[r.at].frame } : {}),
      ...(!r.also.length && nestedMember(members[r.at]) ? { nested: true as const } : {}) })),
    checkMembers: [...members.map((m, i) => ({ label: labels[i], value: m.value, ...(names[i].frame ? { frame: names[i].frame } : {}) })), ...alts.flatMap((a) => (a ? [{ label: a }] : []))],
    factIds: recall.members.flatMap((r) => [r.at, ...r.also]).sort((a, b) => a - b).map((i) => members[i].id),
  };
}

/** [P9h6 review COR-2] The cue texts a redo of list `id` says were retired (`team-items-reads.ts › RedoRequest`: its set rows). */
export const retiredSet = (redo: readonly { ref: string; form: string; text: string }[], id: string): string[] =>
  redo.filter((r) => r.ref === id && r.form === "set").map((r) => r.text);
/** [P9h6 review COR-2] One cue text, spacing and case aside (`team-item-drafts.ts › setDraft`, `› namesCueDraft`: code's names cue retired before). */
export const sameCue = (a: string, b: string): boolean => normalizeDe(a).replace(/\s+/g, " ").trim() === normalizeDe(b).replace(/\s+/g, " ").trim();

/** [P9h6] Does a cue ask its members' names — a names word (`concept-set-cue-words.ts › NAME_WORD_RE`: „benenn…“, „…bezeichnung(en)“,
 *  „…namen“, „heißt/heißen“, "names") anywhere, its first word too („Benenne …“), or a names pair (`NAME_PAIRS`: „nennt man“)?
 *  Normalised words, hyphens out. */
export function asksNames(text: string): boolean {
  const w = tokensOf(normalizeDe(text)).map((t) => t.replace(/-/g, ""));
  return w.some((t, i) => NAME_WORD_RE.test(t) || NAME_PAIRS.has(`${t} ${w[i + 1] ?? ""}`));
}

/** [P9h6] What code's names cue reads of a list (`team-item-drafts.ts › namesCueText`'s arguments as `› namesCueDraft` reads them): its
 *  printed name without its count (`title`), whether that is a plural noun phrase in the material's language (`plural`), and a member
 *  the title names (`leak`: a names cue would give it away, the author's cue stays). */
export interface NamesCueReading { title: string; plural: boolean; leak: string | null }

/**
 * [P9h6, run-12 S2 (IT12-1, ACC12-2, K12-2)] A list draft whose members its VALUEs name within a numbered frame — every secret member
 * carries `frame`, the frames are one numbered frame and the labels none (`team-item-solve.ts › valueNamedFrame` over the secret) —
 * and whose author's cue asks no names (`asksNames`) is drafted with code's names cue at draft time (0 calls), not only after a redo
 * died at code (P9h4's `namesCueDraft`): what that cue reads (`NamesCueReading`), else null. Whether such a recall stayed fair hung on
 * the blind solver's note — run 7's L30 and run 8's R4 on paper, run 9's R6 retired, run 12's L21 „Nenne die vier Arten von
 * Allergien.“ live while the slide's labels „Typ I–IV“ graded 0 of 4: the Kern „4 Arten von Allergien“ was never both live and fair.
 * A cue with a names word („Wie heißen …?“, „Benenne …“, „… nach ihrer Typbezeichnung …“: its own check decides) and a list of no
 * frame (run 11's Selye phases, run 10's lists) keep the author's.
 */
export function framedNamesCue(c: Pick<DraftContext, "lecture">, s: Pick<ItemSet, "name">, members: readonly ItemFact[], secret: ListParts["secret"], text: string): NamesCueReading | null {
  if (!valueNamedFrame({ members: secret }, new Map()) || asksNames(text)) return null;
  const title = listTitleOf(s.name), raw = s.name.replace(/\s+/g, " ").replace(/[\s:]+$/, "").trim();
  return { title, plural: pluralTitle(title, c.lecture.language === "english" ? "english" : "german", title !== raw),
    leak: memberNamesOf(members).find((n) => titleNamesMember(title, n.label))?.label ?? null };
}
