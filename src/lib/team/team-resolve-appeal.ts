// The appeal side of the code role `resolve` (book §4.6 „appeal“, §5.3.7 „Appeal“, §7.18): a CARD_WRONG patch
// staged by code, then checked by the pro re-check with the fact it names — a corrected fact, a removed one or none. Suite: teamnight.
// SECTIONS (grep "^// §"):
//   §1 Patch lines · §2 A patch checked by code · §3 The resolution
import { isUniqueViolation, prisma } from "@/lib/db";
import { personsOf, renderFact, type ClinicalSystem, type FactDraft } from "@/lib/concepts/concept-facts";
import type { ReduceContext, ReduceOutcome } from "@/lib/concepts/concept-team-types";
import { appealKey, patchVerifyKey } from "@/lib/concepts/concept-team-dag";
import { parseJson, readKeyMap } from "@/lib/concepts/concept-team-queue";
import { checkSlots, fragmentAnchor, nameLexicon, nearestHeading, ownText, quoteOnPage } from "@/lib/concepts/concept-anchor";
import { unquote } from "@/lib/concepts/concept-blocks";
import type { KnowledgePage } from "@/lib/concepts/concept-knowledge";
import { keyTextOf } from "@/lib/concepts/concept-item-checks";
import { fixWrongFacts, keepFacts, pagesOfLectures, recheckResults, type FactResult } from "@/lib/team/team-resolve-facts";

/**
 * Code decides, never a model (book §5.3.7 „Appeal“): a PATCH is one slot's edit whose anchor code
 * finds verbatim on the page, with its slots covered (`stagePatches`, at the appeal's reduce: the
 * correction stored `unverified`). The ONE pro re-check (`verify:patch:<attemptId>`) reads the
 * card's fact AND the correction: only when the fact is off its page and the correction is on it
 * does the correction replace it (pro-verified, the old one `retired`, revision `appeal`); a wrong
 * fact without a verified correction is dropped (revision `fix`); a fact the re-check confirms
 * stays. His own attempt is never voided here (its appeal verdict is the appeal reducer's); every
 * other answer the wrong fact counted against no longer counts. The note gets one line per outcome.
 */

// §1 Patch lines

/** One appeal patch as code reads its PATCH line (`F12 | TEXT: … | ANCHOR: "…" [S. 7]`). */
export interface AppealPatch { factId: string; text: string; anchor: string; page: number | null }
/** The `resolve` input of an appeal: its attempt and, when the appeal reducer passed them, its
 *  patches (resolved or as PATCH lines); else they are read from the appeal task's reply. */
export type AppealResolveInput = { attemptId: string; patches?: (AppealPatch | string)[] };
const CAS_TRIES = 3;
const done = (warnings: string[], commits: Record<string, number> = {}): ReduceOutcome => ({ status: "done", followUps: [], warnings, commits });

const PATCH_RE = /^\s*[-•]?\s*([A-Za-z]+\d+)\s*\|\s*TEXT:\s*(.+?)\s*\|\s*ANCHOR:\s*(.+?)\s*$/;
const PAGE_RE = /\[\s*(?:S\.|p\.|Seite|page)\s*(\d+)\s*\]\s*$/i;
/** A PATCH line (`F12 | TEXT: … | ANCHOR: "…" [S. 7]`) with its call-local key resolved; null when
 *  it does not parse or names no fact of the call. */
export function parsePatchLine(line: string, keyMap: Readonly<Record<string, string>>): AppealPatch | null {
  const m = PATCH_RE.exec(line);
  const factId = m ? keyMap[m[1].toUpperCase()] : undefined;
  if (!m || !factId) return null;
  const page = PAGE_RE.exec(m[3]);
  const anchor = unquote(m[3].replace(PAGE_RE, "").trim());
  return m[2].trim() && anchor ? { factId, text: m[2].trim(), anchor, page: page ? Number(page[1]) : null } : null;
}

type Tuple = Pick<FactDraft, "subject" | "relation" | "value" | "qualifier" | "system"> & { setName?: string; pos?: number | null };
const SLOTS = ["value", "qualifier", "subject", "relation"] as const;
export type PatchSlot = (typeof SLOTS)[number];
const flat = (s: string) => s.replace(/\s+/g, " ").trim();
/**
 * The corrected tuple of a patch, when its TEXT differs from the fact's rendering (`renderFact`) in
 * exactly one slot — value first, then qualifier, subject, relation; a slot may also be emptied
 * (a dropped qualifier). Null when no single slot's edit yields the TEXT: code never guesses a
 * tuple from free text.
 */
export function patchedTuple(old: Tuple, text: string): { slot: PatchSlot; tuple: Tuple } | null {
  const t = flat(text);
  const lower = t.toLowerCase();
  if (!t || lower === flat(renderFact(old)).toLowerCase()) return null;
  for (const slot of SLOTS) if (old[slot] && flat(renderFact({ ...old, [slot]: "" })).toLowerCase() === lower) return { slot, tuple: { ...old, [slot]: "" } };
  const MARK = "\u0001";
  for (const slot of SLOTS) {
    const shape = renderFact({ ...old, [slot]: MARK });
    const at = shape.indexOf(MARK);
    if (at < 0) continue;
    const pre = shape.slice(0, at).replace(/\s+/g, " ").trimStart(), post = shape.slice(at + MARK.length).replace(/\s+/g, " ").trimEnd();
    if (pre.length + post.length >= t.length || !lower.startsWith(pre.toLowerCase()) || !lower.endsWith(post.toLowerCase())) continue;
    const mid = t.slice(pre.length, t.length - post.length).trim();
    if (mid && mid.toLowerCase() !== flat(old[slot] ?? "").toLowerCase()) return { slot, tuple: { ...old, [slot]: mid } };
  }
  return null;
}

// §2 A patch checked by code

type PatchOutcome = "corrected" | "removed" | "confirmed" | "unchecked";
const PATCH_LINE: Record<Exclude<PatchOutcome, "unchecked">, { de: string; en: string }> = {
  corrected: { de: "Karte berichtigt: {text} (S. {page}).", en: "Card corrected: {text} (p. {page})." },
  removed: { de: "Die Folie trägt diesen Punkt der Karte nicht — er ist gestrichen.", en: "The slide does not carry this point of the card — it has been removed." },
  confirmed: { de: "Die Folie bestätigt die Karte — sie bleibt, wie sie ist.", en: "The slide confirms the card — it stays as it is." },
};
/** The note a staged correction carries: which appeal proposed it (a repeat finds it by this). */
const stagedNote = (attemptId: string) => `appeal:${attemptId}`;

/**
 * [P9h review P9H-FID-1] How code read a patch's anchor, by the builder reduce's rule (`concept-build-reduce.ts ›
 * reduceBuild`): a quote that stands only in the page's transcript — not in its own layer, `concept-anchor.ts › ownText`
 * — is `image`; one on a textless page or a figure's labels stitched together on a figure-heavy page (`fragmentAnchor`)
 * is `figure`; else its table row or its text. So a picture read stays one through an appeal (`concept-facts.ts ›
 * pictureRead`: core only by its TYPE): a transcript cell corrected and written back as text was a Kern's core again
 * in every core reader of its next card revision.
 */
function patchAnchorKind(anchor: string, page: KnowledgePage, row: string | null): "image" | "figure" | "table_row" | "text" {
  if (!quoteOnPage(anchor, { ...page, text: ownText(page.text), tableText: ownText(page.tableText) })) return "image";
  if (page.textless || (page.figureHeavy && !row && fragmentAnchor(anchor, page))) return "figure";
  return row ? "table_row" : "text";
}

/** A patch checked by code: one slot's edit, the anchor verbatim on the patch's page (or the
 *  fact's, ±1, same source), the slots covered by it (a direction the edit flipped re-read). The
 *  corrected fact's row data, or null; [P9h review] its anchor kind by the builder's rule (`patchAnchorKind`). */
async function checkedPatch(userId: string, patch: AppealPatch) {
  const old = await prisma.conceptFact.findFirst({ where: { id: patch.factId, userId } });
  if (!old?.sourceId) return null;
  const set = old.setId ? await prisma.conceptFactSet.findFirst({ where: { id: old.setId, userId }, select: { name: true } }) : null;
  const base: Tuple = { subject: old.subject, relation: old.relation, value: old.value, qualifier: old.qualifier, system: old.system as ClinicalSystem | null, ...(set ? { setName: set.name, pos: old.setPos } : {}) };
  const edit = patchedTuple(base, patch.text);
  if (!edit) return null;
  const pages = (await pagesOfLectures(userId, [old.lectureId])).filter((p) => p.sourceId === old.sourceId);
  const want = [...new Set([patch.page, old.page, old.page - 1, old.page + 1].filter((p): p is number => typeof p === "number"))];
  const names = nameLexicon(pages);
  for (const page of want.map((n) => pages.find((p) => p.page === n)).filter((p): p is KnowledgePage => !!p)) {
    const on = quoteOnPage(patch.anchor, page);
    if (!on) continue;
    const flip = old.direction === "up" ? "down" : old.direction === "down" ? "up" : "none";
    for (const direction of [...new Set([old.direction, "none", flip])] as FactDraft["direction"][]) {
      const check = checkSlots({ ...edit.tuple, direction }, patch.anchor, {
        names, pageText: page.text, pageTitle: page.title, heading: nearestHeading(patch.anchor, page), tableText: page.tableText, ...(on.row ? { tableRow: on.row } : {}),
      });
      if (!check.ok) continue;
      const keyChanged = (old.keySlot === "value" ? "value" : "subject") === edit.slot;
      const next = { ...old, ...edit.tuple, direction };
      return {
        old,
        data: {
          subject: next.subject, relation: next.relation, value: next.value, qualifier: next.qualifier, direction, subjectFrom: check.subjectFrom, anchor: patch.anchor, page: page.page,
          anchorKind: patchAnchorKind(patch.anchor, page, on.row), match: on.row ? "table_row" : on.level, text: renderFact(edit.tuple),
          accept: keyChanged ? JSON.stringify([{ form: keyTextOf({ keySlot: old.keySlot === "value" ? "value" : "subject", subject: next.subject, value: next.value }), origin: "key" }]) : old.accept,
          persons: old.type === "attribution" && edit.slot === "subject" ? JSON.stringify(personsOf(next.subject, names.groups) ?? {}) : old.persons,
        },
      };
    }
  }
  return null;
}

/**
 * The corrections of an appeal's PATCH lines, staged for the pro re-check (book §5.3.7 „Appeal“:
 * only a verified patch creates a revision): each patch code accepts (`checkedPatch`) becomes a
 * fact refining the old one, `unverified` (never served, never a card fact until verified) — once
 * per appeal, a repeat finds it. Its id joins the old facts in the ONE `verify:patch:<attemptId>`
 * (`team-resolve.ts › appealPatchTasks`); `resolveAppeal` verifies or drops it by that check.
 */
export async function stagePatches(ctx: Pick<ReduceContext, "userId">, attemptId: string, patches: readonly AppealPatch[]): Promise<string[]> {
  const staged: string[] = [];
  for (const patch of patches) {
    const known = await stagedOf(ctx.userId, patch.factId, attemptId);
    if (known) { staged.push(known.id); continue; }
    const p = await checkedPatch(ctx.userId, patch);
    if (!p) continue;
    const o = p.old;
    const rev = (await prisma.concept.findFirst({ where: { id: o.conceptId, userId: ctx.userId }, select: { cardRev: true } }))?.cardRev ?? 0;
    for (let n = 1; ; n++) {
      try {
        staged.push((await prisma.conceptFact.create({
          data: {
            userId: ctx.userId, conceptId: o.conceptId, lectureId: o.lectureId, moduleCode: o.moduleCode, sourceId: o.sourceId, runId: o.runId, handle: `${o.handle}a${n}`, ordinal: o.ordinal,
            type: o.type, facet: o.facet, tier: o.tier, system: o.system, variant: o.variant, setId: o.setId, setPos: o.setPos, alsoCalled: o.alsoCalled, keySlot: o.keySlot, risk: o.risk,
            framed: o.framed, ...p.data, status: "unverified", verifiedBy: null, note: stagedNote(attemptId), refinesId: o.id, revFrom: rev + 1,
          },
          select: { id: true },
        })).id);
        break;
      } catch (err) {
        if (!isUniqueViolation(err) || n >= 20) throw err;
      }
    }
  }
  return [...new Set(staged)];
}

/** The correction an appeal staged for a fact (null when code accepted none). */
const stagedOf = (userId: string, factId: string, attemptId: string) =>
  prisma.conceptFact.findFirst({ where: { userId, refinesId: factId, note: stagedNote(attemptId) }, select: { id: true, status: true, text: true, page: true } });

/** A staged correction the re-check did not verify is dropped (CAS on its staged status). */
async function discardStaged(userId: string, id: string, why: string): Promise<void> {
  await prisma.conceptFact.updateMany({ where: { id, userId, status: "unverified" }, data: { status: "dropped", note: `appeal: ${why}`.slice(0, 500), version: { increment: 1 } } });
}

// §3 The resolution

/** The appeal's patches: from the input, else from its appeal task's reply and key map. */
async function patchesOf(userId: string, runId: string, input: AppealResolveInput): Promise<AppealPatch[]> {
  const given = input.patches ?? [];
  const appeal = await prisma.conceptTask.findFirst({ where: { runId, userId, key: appealKey(input.attemptId) }, select: { id: true, parsed: true } });
  const keyMap = appeal ? await readKeyMap(appeal.id) : {};
  const parsed = parseJson<{ patches?: unknown; reply?: { patches?: unknown } } | null>(appeal?.parsed, null);
  const lines = given.length ? given : ((Array.isArray(parsed?.patches) ? parsed.patches : Array.isArray(parsed?.reply?.patches) ? parsed.reply.patches : []) as unknown[]);
  const out = lines.flatMap((l) => (typeof l === "string" ? [parsePatchLine(l, keyMap)] : l && typeof l === "object" ? [l as AppealPatch] : [])).filter((p): p is AppealPatch => !!p?.factId);
  return out.filter((p, i) => out.findIndex((q) => q.factId === p.factId) === i);
}

/**
 * `resolve` in mode appeal (after `verify:patch:<attemptId>`, the pro re-check of the patched facts
 * and of their staged corrections): per patch — the old fact confirmed (the card stays, the
 * correction dropped); off its page with a correction the re-check verified (corrected: the
 * correction pro-verified, the old fact retired, revision `appeal`); off its page without one
 * (removed: dropped, revision `fix`); or no usable answer on the old fact (unchecked: nothing
 * changes). A correction nobody verified is never stamped pro. Then one code line per outcome on
 * the appeal's note.
 */
export async function resolveAppeal(ctx: ReduceContext, runId: string, input: AppealResolveInput): Promise<ReduceOutcome> {
  const { userId } = ctx;
  const attempt = await prisma.conceptAttempt.findFirst({ where: { id: input.attemptId, userId }, select: { id: true } });
  if (!attempt) return done([`resolve: attempt ${input.attemptId} is gone`]);
  const [patches, facts] = await Promise.all([patchesOf(userId, runId, input), recheckResults(userId, runId, patchVerifyKey(input.attemptId), ctx.language)]);
  const outcomes: { outcome: PatchOutcome; text?: string; page?: number; factId?: string }[] = [];
  const verified: FactResult[] = [], corrected: FactResult[] = [], removed: FactResult[] = [];
  for (const patch of patches) {
    const r = facts.get(patch.factId);
    const staged = await stagedOf(userId, patch.factId, input.attemptId);
    const check = staged ? facts.get(staged.id) : undefined;
    if (!r || r.result === null) {
      if (staged) await discardStaged(userId, staged.id, "unchecked");
      outcomes.push({ outcome: "unchecked" });
    } else if (r.result) {
      if (staged) await discardStaged(userId, staged.id, "the slide confirms the card");
      outcomes.push({ outcome: "confirmed" });
    } else if (staged && (staged.status === "verified" || check?.result === true)) {
      if (check?.result === true) verified.push(check);
      corrected.push(r);
      outcomes.push({ outcome: "corrected", text: staged.text, page: staged.page, factId: staged.id });
    } else {
      if (staged) await discardStaged(userId, staged.id, check?.result === false ? `not on the slide: ${check.note ?? "-"}` : "correction unchecked");
      removed.push(r);
      outcomes.push({ outcome: "removed" });
    }
  }
  const en = ctx.language === "english";
  const kept = await keepFacts(userId, verified);
  const a = await fixWrongFacts(ctx, corrected, "appeal", { keep: input.attemptId, retired: new Set(corrected.map((c) => c.factId)), note: en ? "corrected on appeal" : "Korrektur aus Einspruch" });
  const b = await fixWrongFacts(ctx, removed, "fix", { keep: input.attemptId, note: en ? "removed on appeal" : "Nach Einspruch gestrichen" });
  const lines = outcomes.flatMap((o) => (o.outcome === "unchecked" ? [] : [PATCH_LINE[o.outcome][en ? "en" : "de"].replace("{text}", o.text ?? "").replace("{page}", String(o.page ?? ""))]));
  const patchedFact = outcomes.find((o) => o.outcome === "corrected")?.factId ?? null;
  if (lines.length) await appendAppealNote(userId, input.attemptId, [...new Set(lines)].join(" "), outcomes.some((o) => o.outcome === "corrected" || o.outcome === "removed"), patchedFact);
  const tally = (o: PatchOutcome) => outcomes.filter((x) => x.outcome === o).length;
  return done(patches.length ? [] : [`resolve: appeal ${input.attemptId} has no readable patch`], {
    corrected: tally("corrected"), removed: tally("removed"), confirmed: tally("confirmed"), unchecked: tally("unchecked"), verified: kept.kept, voided: a.voided + b.voided, revisions: a.revisions + b.revisions,
  });
}

/** The appeal note as the appeal reducer stores it and `concept-attempt-views.ts › attemptView` reads it. */
interface AppealNote { reason?: string; before?: number; after?: number; state?: string; pageSupport?: unknown; cardPatched?: boolean; factId?: string }

/**
 * One code line after the appeal's own reason, once, in the note's JSON (CAS on `version`): the
 * card-patched flag when a fact was corrected or removed, and the corrected fact (the view shows its
 * page as the source). A note that is no JSON (never written by this engine) keeps its text as reason.
 */
async function appendAppealNote(userId: string, attemptId: string, line: string, cardPatched: boolean, factId: string | null): Promise<void> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const a = await prisma.conceptAttempt.findFirst({ where: { id: attemptId, userId }, select: { appealNote: true, version: true } });
    if (!a) return;
    const raw = a.appealNote?.trim() ?? "";
    const parsed = parseJson<AppealNote | null>(raw, null);
    const note: AppealNote = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : raw ? { reason: raw } : {};
    if ((note.reason ?? "").includes(line)) return;
    const next: AppealNote = {
      ...note, reason: [note.reason?.trim(), line].filter(Boolean).join(" "),
      ...(cardPatched ? { cardPatched: true } : {}), ...(factId ? { factId } : {}),
    };
    const cas = await prisma.conceptAttempt.updateMany({ where: { id: attemptId, userId, version: a.version }, data: { appealNote: JSON.stringify(next), version: { increment: 1 } } });
    if (cas.count) return;
  }
}

