/**
 * The page blocks of the Konzept-Lernen team engine's text calls (docs/concepts-team.md): a page's
 * text behind the `concept_team_data` line as `<<<PAGE n>>>` (TITLE, TEXT, TABLE; FILE when a call
 * spans several files), the page texts of refs read once per source through the ComposeContext, and
 * the file names such a call labels its pages with. The builders, the verifier and the linker
 * (`team-knowledge-io.ts`) and the goal reader (`team-goals-io.ts`) compose their pages from here,
 * so every role shows a page the same way.
 *
 * No prompt text: the data line's words come from the pair (`team-prompts.ts › dataBlock`).
 */
import type { ComposeContext } from "@/lib/concepts/concept-team-types";
import { pageKey, type PageRef } from "@/lib/concepts/concept-knowledge";
import { dataBlock, inputBlock } from "@/lib/quiz/team-prompts";
import type { SourceMeta } from "@/lib/quiz/team-knowledge-reads";

/** from…to, both ends included (empty when to < from). */
export const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
/** A page's text layer as the composers read it. */
export type PageText = { text: string; tableText: string };

/** The page texts of refs, one read per source (ctx.pageTexts), keyed `sourceId|page`. */
export async function textsOf(ctx: ComposeContext, refs: readonly PageRef[]): Promise<Map<string, PageText>> {
  const out = new Map<string, PageText>();
  for (const sourceId of new Set(refs.map((r) => r.sourceId))) {
    const texts = await ctx.pageTexts(sourceId, refs.filter((r) => r.sourceId === sourceId).map((r) => r.page));
    for (const [page, t] of texts) out.set(pageKey({ sourceId, page }), t);
  }
  return out;
}

/** One `<<<PAGE n>>>` block behind its data line; FILE only when the call spans several files. */
export function pageBlock(ref: PageRef, t: PageText | undefined, language: string, o: { file?: string; title?: string; attached?: boolean } = {}): string {
  const body = [
    o.file ? `FILE: ${o.file}` : "", o.title?.trim() ? `TITLE: ${o.title.trim()}` : "",
    `TEXT:\n${t?.text.trim() || "-"}`, t?.tableText.trim() ? `TABLE:\n${t.tableText.trim()}` : "", o.attached ? "ATTACHED: yes" : "",
  ].filter(Boolean).join("\n");
  return dataBlock("page", inputBlock(`PAGE ${ref.page}`, body), language);
}

/** File names by source when a call spans more than one source, else none. */
export function fileNames(sources: readonly Pick<SourceMeta, "id" | "name">[], refs: readonly PageRef[]): Map<string, string> {
  return new Set(refs.map((r) => r.sourceId)).size > 1 ? new Map(sources.map((s) => [s.id, s.name])) : new Map();
}
