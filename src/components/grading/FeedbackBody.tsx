"use client";
// FeedbackBody: renders a grading brief's markdown-lite (headings, bullets, **bold**, PASS/REPEAT colours, math and chem blocks).

import type { ReactNode } from "react";
import ChemText from "@/components/chem/ChemText";
import { splitChemBlocks, splitChemInline, unescapeChemText } from "@/lib/chem/chem-markup";

/** Colorize standalone PASS/REPEAT verdicts inside feedback text. */
function colorizeVerdicts(text: string, keyPrefix: string): ReactNode[] {
  return text.split(/\b(PASS|BESTANDEN|REPEAT|WIEDERHOLEN)\b/).map((part, i) => {
    if (/^(PASS|BESTANDEN)$/.test(part)) return <span key={`${keyPrefix}-v${i}`} className="font-semibold text-(--grade-pass-text)">{part}</span>;
    if (/^(REPEAT|WIEDERHOLEN)$/.test(part)) return <span key={`${keyPrefix}-v${i}`} className="font-semibold text-(--grade-fail-text)">{part}</span>;
    return <span key={`${keyPrefix}-v${i}`}>{part}</span>;
  });
}

/** Inline markdown-lite: **bold** plus verdict coloring. Chem mode (VIP)
 *  additionally lifts $…$ / \ce{} spans out for KaTeX BEFORE bolding — `*`
 *  inside math must never trigger the bold split. */
function renderFeedbackInline(text: string, keyPrefix: string): ReactNode[] {
  // Math renders for EVERY account (the KaTeX chunk loads lazily; a line
  // without $-markup takes the plain pipeline below unchanged).
  const segs = splitChemInline(text);
  if (segs.some((s) => s.type === "math")) {
    return segs.map((seg, i) => {
      const key = `${keyPrefix}-m${i}`;
      if (seg.type !== "text") return <ChemText key={key} inline text={seg.raw} />;
      return <span key={key}>{renderFeedbackInline(unescapeChemText(seg.content), key)}</span>;
    });
  }
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => {
    const key = `${keyPrefix}-b${i}`;
    if (/^\*\*[^*]+\*\*$/.test(part)) {
      return <strong key={key} className="font-semibold text-ink-900">{colorizeVerdicts(part.slice(2, -2), key)}</strong>;
    }
    return <span key={key}>{colorizeVerdicts(part, key)}</span>;
  });
}

/** The line loop of FeedbackBody, appending to a shared `out` so heading
 *  margins ("first heading gets no mt-4") survive chem-mode block splits. */
function appendFeedbackLines(out: ReactNode[], text: string, bodyCls: string, keyPrefix: string) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  lines.forEach((raw, i) => {
    const line = raw.trim();
    const key = `${keyPrefix}-${i}`;
    if (!line) { out.push(<div key={key} className="h-2.5" aria-hidden="true" />); return; }
    if (/^[-—_]{3,}$/.test(line)) { out.push(<div key={key} className="h-px bg-(--hairline) my-2.5" aria-hidden="true" />); return; }
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (heading) {
      out.push(
        <p key={key} className={`caps-label !text-ink-600 ${out.length === 0 ? "" : "mt-4"} mb-1`}>
          {heading[1].replace(/\*\*/g, "")}
        </p>
      );
      return;
    }
    const bullet = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      const content = bullet[1];
      const kv = content.match(/^([^:*]{2,48}):\s+(.+)$/);
      out.push(
        <div key={key} className={`flex gap-2 ${bodyCls}`}>
          <span className="text-ink-300 shrink-0 select-none">–</span>
          <span className="min-w-0">
            {kv
              ? (<><span className="font-semibold text-ink-900">{kv[1]}:</span>{" "}{renderFeedbackInline(kv[2], key)}</>)
              : renderFeedbackInline(content, key)}
          </span>
        </div>
      );
      return;
    }
    out.push(<p key={key} className={bodyCls}>{renderFeedbackInline(line, key)}</p>);
  });
}

/**
 * Presentational renderer for grading briefs. The pipeline emits markdown-ish
 * text (## headings, "- Label: value" bullets, **bold**) — this renders it as
 * calm typography instead of raw backend output. Dependency-free on purpose.
 *
 * Math/chem markup renders for EVERY account: $$…$$/```smiles blocks are
 * lifted out BEFORE the line loop (they span lines, which the loop can't see)
 * and handed to the lazy KaTeX/SMILES renderer; the text between them flows
 * through the exact markdown-lite pipeline above. Plain text never tokenizes
 * or loads the chunk, so non-formula briefs render byte-identical.
 */
export function FeedbackBody({ text, size = "base" }: { text: string; size?: "base" | "sm" }) {
  const bodyCls = size === "sm" ? "text-xs leading-[1.65] text-ink-600" : "text-sm leading-[1.7] text-ink-700";
  const out: ReactNode[] = [];
  splitChemBlocks(text).forEach((block, bi) => {
    if (block.type === "text") appendFeedbackLines(out, block.content, bodyCls, `fb${bi}`);
    else out.push(<div key={`fb-blk-${bi}`} className={bodyCls}><ChemText text={block.raw} /></div>);
  });
  return <div className="flex flex-col gap-1">{out}</div>;
}
