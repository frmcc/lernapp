/**
 * Author names on slides for the anchor checks (K-R1, book §5.2.2): the citation patterns („Name &
 * Name (Jahr)“, „Name et al. (Jahr)“, „Name, Jahr“, and „A & B“ in a Study unit's name), a printed
 * name's surname keys, and when a name stands in a text. `concept-anchor.ts › nameLexicon` builds
 * the upload's lexicon from `authorGroupsIn`; `› checkSlots` and `› anchorAuthorGroups` ask
 * `namePresent`. Split from `concept-anchor.ts` along the size cap (P9b).
 *
 * Pure: raw strings in, `normalizeDe` here.
 */
import { NOT_NAMES, OPTIONAL_HEADS } from "@/lib/concepts/concept-lexicon";
import { foldTransliteration, normalizeDe, stemMatch } from "@/lib/concepts/concept-normalize";
import type { Cover } from "@/lib/concepts/concept-cover";

/** „van der Veer“, „de Houwer“; a German article alone („der Kolmogorov-Smirnov-Test“) is none. */
const PARTICLE = "(?:(?:van|de|du|da|di|del|della|la|le|ten|ter)\\s+(?:(?:der|den)\\s+)?)?";
const SURNAME = "\\p{Lu}[\\p{L}'’]+(?:-\\p{Lu}[\\p{L}'’]+)*";
const NAME = PARTICLE + SURNAME;
const SEP = "\\s*(?:,|&|\\bund\\b|\\band\\b)\\s*";
const ET_AL_SRC = "(?:et\\s*al\\.?|u\\.\\s*a\\.?)";
const YEAR = "(?:1[6-9]\\d{2}|20\\d{2})[a-z]?(?!\\d)";
/** „Name & Name (Jahr)“, „Name und Name (Jahr)“, „Name et al. (Jahr)“, „Name (Jahr)“, „Name, Jahr“. */
const CITATION_RE = new RegExp(`(${NAME}(?:${SEP}${NAME})*)(\\s+${ET_AL_SRC})?(?:\\s*\\(\\s*|\\s*,\\s*)${YEAR}`, "gu");
/** In a Study unit's name the ampersand alone marks authors („Watson & Rayner: Little Albert“). */
const AMPERSAND_RE = new RegExp(`(${NAME}(?:\\s*&\\s*${NAME})+)`, "gu");
const SPLIT_RE = new RegExp(SEP, "u");
const ET_AL = new RegExp(`^${ET_AL_SRC}$`, "i");
/** „et al.“ / „u. a.“ as a member of an author group. */
export const isEtAl = (member: string) => ET_AL.test(member);
/** Hyphen parts that are the thing, not a person („Rescorla-Wagner-Modell“ → Rescorla-Wagner). */
const NOT_NAME_PARTS = new Set([...NOT_NAMES, ...OPTIONAL_HEADS]);

/** The normalised surname keys of a printed name: its capitalised parts (particles and initials out). */
export function surnameKeys(name: string): string[] {
  const parts = name.split(/[\s-]+/).filter(Boolean);
  const upper = parts.filter((p) => /^\p{Lu}/u.test(p));
  return (upper.length ? upper : parts).map((p) => foldTransliteration(normalizeDe(p))).filter((k) => k.length >= 2 && !NOT_NAMES.has(k));
}

/** A printed name without the hyphen parts that name the thing („Rescorla-Wagner-Modell“). */
function cleanName(printed: string): string {
  return printed.split("-").filter((part) => !NOT_NAME_PARTS.has(normalizeDe(part))).join("-").trim();
}

/** The author groups these texts cite (members as printed, „et al.“ kept as a member), each once:
 *  citation patterns in `texts` and in `unitNames`, and „A & B“ without a year in `unitNames`. */
export function authorGroupsIn(texts: readonly string[], unitNames: readonly string[]): string[][] {
  const groups: string[][] = [];
  const seen = new Set<string>();
  const addGroup = (listText: string, etAl: boolean) => {
    const members = listText.split(SPLIT_RE).map((m) => cleanName(m.replace(/\s+/g, " "))).filter((m) => surnameKeys(m).length);
    if (!members.length) return;
    const group = etAl ? [...members, "et al."] : members;
    const key = group.map((m) => surnameKeys(m).join("-")).join("|");
    if (!seen.has(key)) {
      seen.add(key);
      groups.push(group);
    }
  };
  for (const text of [...texts, ...unitNames]) for (const m of (text ?? "").matchAll(CITATION_RE)) addGroup(m[1], !!m[2]);
  for (const text of unitNames) for (const m of text.matchAll(AMPERSAND_RE)) addGroup(m[1], false);
  return groups;
}

/** Does the name stand in the text's cover: every surname key, equal or inflected? */
export function namePresent(name: string, c: Cover): boolean {
  const keys = surnameKeys(name);
  return keys.length > 0 && keys.every((k) => c.set.has(k) || c.list.some((t) => stemMatch(k, t)));
}
