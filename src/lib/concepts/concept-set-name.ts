/**
 * A builder SET's NAME held to its page (live-run Could 5, P9d; docs/concepts-knowledge.md
 * „Quellenbindung (Code-Prüfungen)“): the verifier drops a member whose list name the slide never
 * prints (its rule 10: „Der Listenname … fehlt auf der Seite“), so the build reduce
 * (`concept-build-reduce.ts › reduceBuild`) names a set by what its page prints — the builder's
 * NAME when the page prints it outside its members' own SUBJECTs and outside parentheses, else the
 * heading over its first member (the lead-in line, `concept-anchor.ts › nearestHeading`), else the
 * unit's name. „Thrombozytose“ drawn from „Primäre Thrombozytose“ / „Sekundäre Thrombozytose“ and
 * a parenthesis is no printed name; „Granulozyten“ opening the line its members follow is, and so
 * is „B-Symptomatik“ before the parenthesis that lists its members.
 *
 * [P9h5, SYS10-5] A NAME with a parenthetical of its own is matched without it — the page's parentheses are out of the match — and
 * kept whole when its page prints it whole (`printedWhole`): run 10's p28 builder named its set „Zwei Möglichkeiten der Rolle von
 * Variablen im Forschungsprozess (bei Experimenten)“, the slide wraps „(bei ⏎ Experimenten)“, and the set fell back to its unit's
 * name „Unabhängige und abhängige Variable“, so R9 and R11 („… im Experiment“) retired off the context for the slide's own word.
 *
 * [P9f review, P9F-COR-3] An ordered set's POS held to its page too (`orderedMisfits`): the verifier
 * reads an ordered member without its number (P9f Must 3: line order is the order), so a builder's
 * misnumbered steps would pass it and be taught — and graded (`set_recall`'s order) — in the wrong order.
 *
 * [P9h5, SYS10-8] Members of an ordered set that share a POS are alternatives of one position (a fork: run 10's Forschungsprozess
 * goes on from „Wundern, Raten, Fragen“ either to „Theorie“ and „Forschungshypothese“ — confirmatory research — or to
 * „Forschungsfrage“ — exploratory): `orderedMisfits` keeps them, the set's cap and its status count distinct positions
 * (`overPositionCap`, `setStatusOf`), and a set that misses a position is never complete. A position lost after the build (run
 * 10's „8. Datenanalyse“ dropped at its verify, the set kept steps 1–7, 9 and 10 of 10; run 7's HIV course, complete when stored,
 * was drafted without its phase 1) is the drafting's and the measure's (`scripts/concept-team-build-lines.ts`).
 *
 * Pure: raw strings in, `normalizeDe` here.
 */
import { isFigureAnchor, nearestHeading } from "@/lib/concepts/concept-anchor";
import { hasPhrase, normalizeDe, stripQuotes } from "@/lib/concepts/concept-normalize";
import { lineSpan, pageLines } from "@/lib/concepts/concept-page-lines";

/** A member as the check reads it: its ANCHOR, its SUBJECT and the page it was located on (none: unknown). */
export interface SetMemberAnchor { anchor: string; subject: string; page: { text: string; tableText: string; title: string } | undefined }

/** A normalised phrase on word boundaries, for a replace. */
const phraseRe = (n: string) => new RegExp(`(^|[^a-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^a-z0-9])`, "g");

/** The page's words, normalised, with every parenthesis and each member SUBJECT taken out — a
 *  SUBJECT the name itself holds („Varianz“ in „Beispiele für Varianz“) stays. */
function printedOutside(page: NonNullable<SetMemberAnchor["page"]>, subjects: readonly string[], want: string): string {
  let flat = normalizeDe([page.title, page.text, page.tableText].join("\n"));
  for (const sub of subjects) {
    const n = normalizeDe(stripQuotes(sub));
    if (n && !hasPhrase(want, n)) flat = flat.replace(phraseRe(n), "$1 ; ");
  }
  for (let k = 0; k < 2; k++) flat = flat.replace(/\([^()]*\)/g, " ; ");
  return flat;
}

/** A page's words as `printedWhole` reads them: normalised, its parentheses kept, no space inside a bracket („( Fachärzte )“). */
const withParens = (s: string) => normalizeDe(s).replace(/([([])\s+/g, "$1").replace(/\s+([)\]])/g, "$1");

/**
 * [P9h5, SYS10-5] A NAME with a parenthetical of its own (`(…)`, not its whole text) as its page prints it, or null: the name
 * without its parentheticals printed outside the members' SUBJECTs and the page's parentheses (`printedOutside`), and either the
 * whole name printed too — „Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei Experimenten)“ over p28's wrapped
 * „(bei ⏎ Experimenten)“, Psychosomatik's „Psychosomatosen (nach Franz Alexander, 1950)“ — or, when a parenthetical names a member
 * (the members' own list: „Skalenniveaus (Nominalskala, Ordinalskala)“), the name without it, as the page prints it. A
 * parenthetical the page does not print after the name keeps the fallbacks (null).
 */
function printedWhole(name: string, subjects: readonly string[], pages: readonly NonNullable<SetMemberAnchor["page"]>[]): string | null {
  const raw = stripQuotes(name).replace(/\s+/g, " ").trim(), parens = [...raw.matchAll(/\(([^()]*)\)/g)].map((m) => normalizeDe(m[1])).filter(Boolean);
  const bare = raw.replace(/\s*\([^()]*\)/g, " ").replace(/\s+/g, " ").trim(), b = normalizeDe(bare);
  if (!parens.length || !b || /[()]/.test(bare) || !pages.some((p) => hasPhrase(printedOutside(p, subjects, b), b))) return null;
  const member = (z: string) => subjects.some((sub) => { const n = normalizeDe(stripQuotes(sub)); return !!n && hasPhrase(z, n); });
  if (parens.some(member)) return bare;
  return pages.some((p) => hasPhrase(withParens([p.title, p.text, p.tableText].join("\n")), withParens(raw))) ? name : null;
}

/** [P9h5 review, FID-6] A slide title this many pages of the upload carry is a running title (the deck's or a section's subject). */
export const RUNNING_TITLE_PAGES = 4;
/** [P9h5 review, FID-6] The upload's running titles (`RUNNING_TITLE_PAGES`), normalised: run 11's „Psychosomatik“ titles 7 of its 49 slides. */
export function runningTitles(pages: readonly { title: string }[]): Set<string> {
  const count = new Map<string, number>();
  for (const p of pages) { const t = normalizeDe(p.title ?? "").trim(); if (t) count.set(t, (count.get(t) ?? 0) + 1); }
  return new Set([...count].filter(([, n]) => n >= RUNNING_TITLE_PAGES).map(([t]) => t));
}

/**
 * The name a set carries (see the header): `name` when a member's page prints it outside the
 * members' SUBJECTs and parentheses; [P9h5] a name with a parenthetical of its own as its page prints
 * it (`printedWhole`); else the nearest heading line over the first member located on a page; else
 * `unitName`. A set whose members are all figure anchors keeps `name` (the verifier reads it off the
 * picture), and so does a set whose members' pages are unknown. [P9h5 review, FID-6] Never a running title (`running`, `runningTitles`)
 * while another of them is none: run 11's I–IV typology (its builders' NAME and its slide's title „Psychosomatik“, the deck's own name)
 * was named „Psychosomatik“, and the names cue read „Nenne die vier Schritte von „Psychosomatik““ — its unit's name now.
 */
export function printedSetName(name: string, members: readonly SetMemberAnchor[], unitName: string, running: ReadonlySet<string> = new Set()): string {
  const located = members.filter((m): m is SetMemberAnchor & { page: NonNullable<SetMemberAnchor["page"]> } => !!m.page && !isFigureAnchor(m.anchor));
  const want = normalizeDe(stripQuotes(name)), own = (x: string | null | undefined) => !!x && !running.has(normalizeDe(stripQuotes(x)).trim());
  if (!located.length || !want) return name;
  const subjects = members.map((m) => m.subject), pages = [...new Set(located.map((m) => m.page))];
  if (own(name) && pages.some((p) => hasPhrase(printedOutside(p, subjects, want), want))) return name;
  const whole = printedWhole(name, subjects, pages);
  if (own(whole)) return whole as string;
  const heading = nearestHeading(located[0].anchor, located[0].page)?.split("\n")[0]?.trim();
  return [heading, unitName].find(own) ?? (heading || unitName || name);
}

/** A member of an ordered set as `orderedMisfits` reads it: its key, reply order, status, located page and anchor
 *  kind, POS and ANCHOR (`concept-knowledge.ts › BuiltFact`). */
export interface OrderedMember {
  key: string; order: number; status: string; sourceId: string; page: number; anchorKind: string; draft: { pos: number | null; anchor: string };
}

/** [P9h5, the integrator] The step number an anchor prints at its start („3. Summe durch n teilen“, „3) …“), else null. */
const printedStep = (anchor: string): number | null => {
  const m = /^\s*(\d{1,2})\s*[.)]\s/.exec(anchor ?? "");
  return m ? Number(m[1]) : null;
};

/**
 * The members that leave an ordered set (`concept-build-reduce.ts › reduceBuild`), with a warning each: a POS
 * missing, below 1 or over the set's bound — `size` or [P9h5, SYS10-8] the members' distinct positions, whichever is more;
 * [P9f review] and every member when the POS order contradicts the page's line order — on one page, taken by position, the live
 * members' anchors must start on lines that never go back up (`lineSpan` over `textOf`'s page text; a figure's
 * or a table row's anchor, or one no line holds, is not compared). Released, the members stay plain facts: the
 * set keeps no order its page denies.
 *
 * [P9h5, SYS10-8] Members that share a POS stay as alternatives of that position (before: every member after the first
 * „POS invalid … left the set“, so a fork kept one branch and lost the other): a position's line on a page is the first line any
 * of its alternatives starts on there, and its alternatives stand in any order among themselves. In runs 7–11 every builder
 * reply numbered a fork one position after the other (run 10: POS 2, 3, 4 for Theorie, Forschungshypothese, Forschungsfrage), so
 * the alternative path is latent there. [P9h5, the integrator] A member sharing its POS whose anchor prints another step number
 * (`printedStep`: POS 2 on „3. Summe durch n teilen“) is a misnumbered step, no fork: it leaves the set as before, so no card
 * teaches „2. Summe …“ against the slide's „3.“ (a wrong fact studied is a hard bar).
 */
export function orderedMisfits<T extends OrderedMember>(key: string, members: readonly T[], size: number,
  textOf: (sourceId: string, page: number) => string | undefined): { leave: T[]; warnings: string[] } {
  const leave: T[] = [], warnings: string[] = [];
  const bound = Math.max(size, new Set(members.map((m) => m.draft.pos).filter((p): p is number => p !== null && p >= 1)).size);
  const sharing = (pos: number) => members.filter((m) => m.draft.pos === pos).length > 1;
  for (const f of members.slice().sort((a, b) => a.order - b.order)) {
    const pos = f.draft.pos, printed = printedStep(f.draft.anchor);
    const misnumbered = pos !== null && printed !== null && printed !== pos && sharing(pos);
    if (pos === null || pos < 1 || pos > bound || misnumbered) { leave.push(f); warnings.push(`${f.key}: POS invalid in ordered set ${key} — left the set`); }
  }
  const rest = members.filter((m) => !leave.includes(m)), first = new Map<number, Map<string, number>>();
  for (const f of rest) {
    const text = f.status !== "dropped" && (f.anchorKind === "text" || f.anchorKind === "image") ? textOf(f.sourceId, f.page) : undefined;
    const line = text ? lineSpan(normalizeDe(f.draft.anchor), pageLines(text).norm)?.[0] : undefined, page = `${f.sourceId}|${f.page}`;
    if (line === undefined) continue;
    const at = first.get(f.draft.pos as number) ?? new Map<string, number>();
    at.set(page, Math.min(line, at.get(page) ?? line));
    first.set(f.draft.pos as number, at);
  }
  const last = new Map<string, number>();
  for (const pos of [...first.keys()].sort((a, b) => a - b)) {
    for (const [page, line] of first.get(pos) as Map<string, number>) {
      if (line < (last.get(page) ?? -1)) {
        return { leave: [...leave, ...rest], warnings: [...warnings, `SET ${key}: POS ${pos} stands above an earlier step on its page — the set left its order (${rest.map((m) => m.key).join(", ")})`] };
      }
      last.set(page, line);
    }
  }
  return { leave, warnings };
}

/** [P9h5, SYS10-8] A member as the set's cap and status read it: its POS (null in an unordered set). */
interface Positioned { draft: { pos: number | null } }
/** [P9h5, SYS10-8] The distinct positions of an ordered set's members. */
const positionsOf = (members: readonly Positioned[]): Set<number> => new Set(members.map((m) => m.draft.pos).filter((p): p is number => p !== null));

/**
 * [P9h5, SYS10-8] The live members a set's cap (`caps.setMembersMax`, `concept-build-reduce.ts › reduceBuild`) leaves out, `cap_set`:
 * an unordered set's members after the first `max`; an ordered set's members after its first `max` DISTINCT positions (taken in
 * `members`' order, by POS: alternatives of one position count once), so a fork's branches never cost the set a later step.
 */
export function overPositionCap<T extends Positioned>(members: readonly T[], max: number, ordered: boolean): T[] {
  if (!ordered) return members.slice(max);
  const kept = new Set<number>();
  return members.filter((m) => {
    const pos = m.draft.pos as number;
    if (kept.has(pos)) return false;
    if (kept.size < max) { kept.add(pos); return false; }
    return true;
  });
}

/**
 * [P9h5, SYS10-8] A set's status after dedupe (`concept-build-reduce.ts › reduceBuild`): fewer than 2 live members dropped; an
 * ordered set complete only when its surviving distinct positions are exactly 1 … `size` (a missing position, say a step its
 * slot check or a dedupe dropped, or a position past `size` is partial; before, any `size` members were complete, so alternatives
 * would have filled a missing step's place); an unordered set partial below `size` members.
 */
export function setStatusOf(survivors: readonly Positioned[], size: number, ordered: boolean): "complete" | "partial" | "dropped" {
  if (survivors.length < 2) return "dropped";
  if (!ordered) return survivors.length < size ? "partial" : "complete";
  const at = positionsOf(survivors);
  return at.size === size && [...at].every((p) => p >= 1 && p <= size) ? "complete" : "partial";
}
