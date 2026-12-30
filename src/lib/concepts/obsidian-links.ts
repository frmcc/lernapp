// concepts · the Obsidian export's link rules: which stored links a note shows, and his own mix-ups (pure)
/**
 * The owner's ask (2026-11-26): his Konzept-Lernen as a tree in his Obsidian vault, with connections that are „not wonky“ —
 * he had the app's visible links switched off because many made no sense to him (`CONCEPT_POLICY.connections`, `.linker`).
 * So a note shows a stored link (`ConceptEdge`) only where something stands behind it, and this file is the one place
 * that decides it. No model call, no write: the export reads what the uploads already stored.
 *
 *   builds on        the Reader's and builders' DEPENDS_ON of one upload (read on two archived runs, 106 links: they
 *                    are prerequisites, „Standardfehler → Standardabweichung“); a linker's only where the slides state it
 *   easily confused  a builder's contrast (it names the difference and cites facts of both sides) · a linker's the slides
 *                    state · the Reader's guess (it names no difference) only as a PAIR: where three or more concepts are
 *                    all marked confusable with each other it is a list of siblings (the four scale levels, the
 *                    members of one enumeration: seen in both archived runs) and not a confusion, so none of those
 *                    pairs is shown (`siblingPairs`)
 *   same concept     a SAME_AS still waiting (two notes of one name link each other; an applied one left one concept)
 *   the other types  only stated on the slides (basis "source") or by a builder — never a model's reasoning alone
 *
 * His own mix-ups come from his graded answers (`ConceptAttempt.confusedWith`), not from a link: `mixUpsOf`. The grader's
 * note on a missed core (`coreGapNote`) is not exported: no view of the app shows it, it is written for the next author.
 */
import type { EdgeBasis, EdgeOrigin, EdgeStatus, EdgeType } from "@/lib/concepts/concept-facts";

/** A stored link as the rules read it. */
export interface StoredLink { fromId: string; toId: string; type: EdgeType; basis: EdgeBasis; origin: EdgeOrigin; status: EdgeStatus; feature: string }
/** What a note says about a link, seen from one of its ends. */
export type LinkRole = "buildsOn" | "neededFor" | "confused" | "same" | "other";
export interface ShownLink { role: LinkRole; type: EdgeType; otherId: string; feature: string }

/** A link counts while it stands: never a rejected or removed one; a proposal only as „same concept“. */
const STANDING: readonly EdgeStatus[] = ["active", "accepted", "applied"];
/** Who may guess: the Reader of one upload and the v1 cards it adopted. Their confusable marks name no difference. */
const GUESSERS: readonly EdgeOrigin[] = ["reader", "legacy"];
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** A guessed confusable mark: no stated difference, nothing on the slides behind it. */
const isGuessedPair = (e: StoredLink) => e.type === "CONFUSED_WITH" && GUESSERS.includes(e.origin) && e.basis !== "source" && !e.feature.trim();

/**
 * The guessed pairs that belong to a list of siblings: both ends share a third concept each of them is marked confusable
 * with. A real confusion is a pair (Median · Mittelwert); three that are all mutually „confusable“ are the members of one
 * enumeration. Keys are `a|b` with a < b. Only guessed pairs are read and only guessed pairs are returned.
 */
export function siblingPairs(links: readonly StoredLink[]): Set<string> {
  const near = new Map<string, Set<string>>();
  const guessed = links.filter((e) => STANDING.includes(e.status) && isGuessedPair(e) && e.fromId !== e.toId);
  for (const e of guessed) {
    for (const [a, b] of [[e.fromId, e.toId], [e.toId, e.fromId]] as const) {
      const set = near.get(a);
      if (set) set.add(b); else near.set(a, new Set([b]));
    }
  }
  const out = new Set<string>();
  for (const e of guessed) {
    const mine = near.get(e.fromId) as Set<string>, theirs = near.get(e.toId) as Set<string>;
    for (const c of mine) if (c !== e.toId && theirs.has(c)) { out.add(pairKey(e.fromId, e.toId)); break; }
  }
  return out;
}

/** Does the export show this link at all (`siblings` = `siblingPairs` over every link around it)? */
export function isShownLink(e: StoredLink, siblings: ReadonlySet<string>): boolean {
  if (e.fromId === e.toId) return false;
  if (e.type === "SAME_AS") return e.status === "proposed" || e.status === "active" || e.status === "accepted";
  if (!STANDING.includes(e.status)) return false;
  const stated = e.basis === "source", linker = e.origin === "linker";
  if (e.type === "DEPENDS_ON") return linker ? stated : true;
  if (e.type === "CONFUSED_WITH") {
    if (e.origin === "builder" || stated) return true;
    return isGuessedPair(e) && !siblings.has(pairKey(e.fromId, e.toId));
  }
  return stated || e.origin === "builder";
}

/** The order a note lists its links in. */
const ROLE_ORDER: readonly LinkRole[] = ["buildsOn", "neededFor", "confused", "same", "other"];

/**
 * The links one concept's note shows, each seen from that concept: a DEPENDS_ON it starts is „builds on“, one that ends
 * at it „needed for“. One line per partner and role (a stated difference wins over none), in `ROLE_ORDER`, then as stored.
 * `known` = the concepts that have a note (a merged or foreign end shows nothing).
 */
export function linksOf(conceptId: string, links: readonly StoredLink[], siblings: ReadonlySet<string>, known: (id: string) => boolean): ShownLink[] {
  const out = new Map<string, ShownLink>();
  for (const e of links) {
    if (e.fromId !== conceptId && e.toId !== conceptId) continue;
    if (!isShownLink(e, siblings)) continue;
    const otherId = e.fromId === conceptId ? e.toId : e.fromId;
    if (!known(otherId)) continue;
    const role: LinkRole = e.type === "DEPENDS_ON" ? (e.fromId === conceptId ? "buildsOn" : "neededFor")
      : e.type === "CONFUSED_WITH" ? "confused" : e.type === "SAME_AS" ? "same" : "other";
    const key = `${role}|${role === "other" ? e.type : ""}|${otherId}`;
    const had = out.get(key);
    if (!had || (!had.feature && e.feature.trim())) out.set(key, { role, type: e.type, otherId, feature: e.feature.trim() });
  }
  return [...out.values()].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
}

/** One graded answer of his that mixed its concept up with another (`day` = its study day, "yyyy-mm-dd"). */
export interface AnswerTrace { conceptId: string; confusedWith: string | null; day: string }
/** His own mix-ups of one concept: the partner, how often, and the last day (ISO). */
export interface MixUp { otherId: string; times: number; lastDay: string }

/** Per concept: whom his graded answers mixed it up with, the most frequent first (then the latest, then the id). */
export function mixUpsOf(traces: readonly AnswerTrace[], known: (id: string) => boolean): Map<string, MixUp[]> {
  const byPair = new Map<string, MixUp & { conceptId: string }>();
  for (const t of traces) {
    if (!t.confusedWith || t.confusedWith === t.conceptId || !known(t.confusedWith)) continue;
    const key = `${t.conceptId}|${t.confusedWith}`, had = byPair.get(key);
    if (had) { had.times++; if (t.day > had.lastDay) had.lastDay = t.day; }
    else byPair.set(key, { conceptId: t.conceptId, otherId: t.confusedWith, times: 1, lastDay: t.day });
  }
  const out = new Map<string, MixUp[]>();
  for (const { conceptId, ...m } of byPair.values()) out.set(conceptId, [...(out.get(conceptId) ?? []), m]);
  for (const list of out.values()) list.sort((a, b) => b.times - a.times || (a.lastDay < b.lastDay ? 1 : a.lastDay > b.lastDay ? -1 : 0) || (a.otherId < b.otherId ? -1 : 1));
  return out;
}
