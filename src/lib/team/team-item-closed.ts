// The closed author's code decisions, pure (book §5.3.1, §7.10; split from `team-item-drafts.ts`
// along the size cap): a closed reply turned into single-choice and statement drafts whose key
// option, verdict, mutation and correction code sets from the fact and its code candidates — each
// with the authoring checks' reasons — and the call-local citations a model line carries. A draft
// books on its fact's memory row, or on its set's for a member without one (P9c,
// `team-items-reads.ts › bookingOf`). The reducers (`team-item-reducers.ts`) write what these
// decide. Suite: teamitemsio.
import type { MutationCandidate } from "@/lib/concepts/concept-item-types";
import { modelLine } from "@/lib/concepts/concept-item-checks";
import { checkClosedDraft, checkStatementDraft } from "@/lib/concepts/concept-item-drafts";
import { bookingOf, type ItemFact } from "@/lib/quiz/team-items-reads";
import type { ClosedTarget } from "@/lib/quiz/team-items-io";
import type { ClosedReply } from "@/lib/quiz/team-items-parse";
import { base, closedDedupe, issueReasons, pagesOf, targets, type BuiltDraft, type DraftContext } from "@/lib/team/team-item-drafts";
import { unpaced } from "@/lib/team/team-pace";

/** A model line's call-local citations („[F31]“, „[F3, F7]“) out, the fact ids they name kept. */
export function citations(text: string, keyMap: Readonly<Record<string, string>>): { text: string; factIds: string[] } {
  const ids = [...text.matchAll(/\[((?:F\d+)(?:\s*,\s*F\d+)*)\]/gi)].flatMap((m) => m[1].split(",").map((k) => keyMap[k.trim().toUpperCase()])).filter(Boolean);
  return { text: text.replace(/\s*\[(?:F\d+)(?:\s*,\s*F\d+)*\]/gi, "").trim(), factIds: [...new Set(ids)] };
}

/**
 * The drafts of a closed reply (book §5.3.1, §7.10): a single choice keeps the key option code's
 * fact carries and one option per candidate the call offered (the model never invents one; a
 * repeated or unknown candidate is a check-11 issue), WHY lines through `checkModelText` (a failing
 * one becomes „Laut Folie: …“); a statement's verdict and mutation come from its BASIS (only one
 * BASIS_ALLOWED), its CORRECTION through the same check, its reason element the true fact.
 * `answered`: the TARGET keys a draft came from.
 */
export function* closedDraftSteps(reply: ClosedReply, scope: readonly ClosedTarget[], keyMap: Readonly<Record<string, string>>, c: DraftContext): Generator<void, { drafts: BuiltDraft[]; warnings: string[]; answered: Set<string> }, void> {
  const drafts: BuiltDraft[] = [], warnings: string[] = [], answered = new Set<string>();
  for (const item of reply.items) {
    yield;
    const t = scope.find((x) => x.key === item.key);
    if (!t || !keyMap[item.key]) { warnings.push(`ITEM ${item.key}: not asked`); continue; }
    if (item.format !== t.input.format) { warnings.push(`ITEM ${item.key}: FORMAT ${item.format} ≠ ${t.input.format}`); continue; }
    answered.add(item.key);
    const f = t.fact, concept = c.concepts.get(f.conceptId), pages = pagesOf(c, [f]);
    const cited = (ids: readonly string[]) => ids.map((id) => c.facts.get(id)).filter((x): x is ItemFact => !!x);
    const b = { ...base(c, concept, "author_closed"), dedupeKey: closedDedupe(t.input.format, f.id, c.taskId), form: null, targets: targets({ facts: [f.id], primary: bookingOf(f, c.facts.values()) }) };
    const candOf = (k: string): MutationCandidate | undefined => t.candidates.find((x) => x.id === keyMap[k]);
    if (t.input.format === "sc") {
      const options = item.distractors.map((d) => {
        const cand = candOf(d.candidate);
        const why = citations(d.why, keyMap);
        // Cited: what the WHY names and where the candidate comes from — never the key's own fact (that is the truth).
        const line = cand ? modelLine("why", why.text, cited([...new Set([...why.factIds, ...cand.factIds])].filter((id) => id !== f.id)), { extra: [cand.value], truth: [f], language: c.language }).text : null;
        return { d, cand, whyWrong: line };
      });
      const repeated = options.filter((o, i) => o.cand && options.findIndex((x) => x.cand?.id === o.cand?.id) !== i).map((o) => `closed_source: ${o.d.candidate} twice`);
      const issues = checkClosedDraft({
        stem: item.stem, key: item.answer, distractors: options.map((o) => ({ candidateId: o.cand?.id ?? o.d.candidate, text: o.d.text })), fact: f, candidates: t.candidates,
        pages, names: c.names, variant: !!f.variant, keyForms: f.accept.map((a) => a.form),
      });
      const missing = t.candidates.filter((x) => !options.some((o) => o.cand?.id === x.id)).map((x) => `closed_count: no option for ${x.kind}`);
      drafts.push({
        ref: f.id, form: "sc", facts: [f.id], reasons: [...issueReasons(issues), ...repeated, ...missing], checkFamily: "single_choice",
        draft: { ...b, family: "single_choice", text: item.stem, secret: {
          family: "single_choice", factId: f.id, options: [
            { text: item.answer, correct: true, source: "fact", candidateId: null, factIds: [f.id], mutation: null, whyWrong: null },
            ...options.filter((o) => o.cand).map((o) => ({ text: o.d.text, correct: false, source: (["sibling_value", "author_swap", "set_neighbour"].includes(o.cand!.kind) ? "partner" : "mutation") as "partner" | "mutation",
              candidateId: o.cand!.id, factIds: o.cand!.factIds, mutation: o.cand!.kind, whyWrong: o.whyWrong })),
          ] } },
      });
      continue;
    }
    const allowed = t.input.basisAllowed;
    const cand = item.basis === "TRUE" ? null : candOf(item.basis) ?? null;
    const basisOk = item.basis === "TRUE" ? allowed?.true !== false : !!cand && (allowed?.candidateIds ?? []).includes(cand.id);
    const issues = checkStatementDraft({ text: item.statement, fact: f, basis: cand ?? "true", pages, names: c.names, variant: !!f.variant });
    const corr = citations(item.correction, keyMap);
    const correction = modelLine("correction", corr.text, cited([f.id, ...corr.factIds]), { truth: [f], extra: cand ? [cand.value] : [], language: c.language }).text ?? f.text;
    drafts.push({
      ref: f.id, form: "statement", facts: [f.id], reasons: [...(basisOk ? [] : [`statement_mutation: BASIS ${item.basis} not allowed`]), ...issueReasons(issues)], checkFamily: "statement",
      draft: { ...b, family: "statement", text: item.statement, secret: {
        family: "statement", verdict: cand ? "false" : "true", factId: f.id, mutation: cand?.kind ?? null, correction: { text: correction, factIds: [f.id] },
        elements: [{ id: "E1", text: f.text, factIds: [f.id], core: true, kind: "fact" }] } },
    });
  }
  return { drafts, warnings, answered };
}
/** The same drafts in one stretch (the suites, the exam reducers); the closed author's reducer takes the steps an item at a time
 *  (`team-pace.ts › paced`), so a night's call over a large module never holds the event loop for its whole reply. */
export const closedDrafts = (...a: Parameters<typeof closedDraftSteps>) => unpaced(closedDraftSteps(...a));
