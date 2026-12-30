"use client";
// ConceptSourceLine, ConceptSources: where a verdict or a fact stands in his material — the verbatim anchor, the slide and lecture, the
// „Folie öffnen“ link (a calculation's Musterlösung quote: its page, no link); ConceptSources lists a result's quotes, one line each.

import { ArrowTopRightOnSquareIcon, PhotoIcon } from "@heroicons/react/24/outline";
import ChemText from "@/components/chem/ChemText";
import { moduleTag } from "@/lib/concepts/concept-labels";
import { sourceHref } from "@/lib/concepts/runde-results";
import type { SourceRef } from "@/lib/concepts/study-views";

export interface ConceptSourceLineProps {
  source: SourceRef;
  language: string;
  /** Quote the verbatim anchor above the slide line (the Runde's verdicts; the library's fact rows leave it out). */
  withAnchor?: boolean;
  /** The quote's size: „lead“ the one sentence a result is about, „body“ each of several (a list's members). */
  quoteSize?: "lead" | "body";
}

/** [design pass 2026-12-30] The slide's sentence is what he reads after an answer, so it is set as the text of the result —
 *  the display face in full ink — and its slide line as the caption; before, it was 13 px grey italics under a 22 px label. */
const QUOTE_SIZE = { lead: "text-[18px] sm:text-[19px] leading-[1.45]", body: "text-[16px] leading-[1.5]" } as const;

export function ConceptSourceLine({ source, language, withAnchor = false, quoteSize = "lead" }: ConceptSourceLineProps) {
  const de = language !== "english"; // German unless the account is English
  const { page, anchor, anchorKind } = source;
  // A figure anchor names the drawing, not the slide's text: its slide and link only, no words (D6).
  const quote = withAnchor && anchor && anchorKind !== "figure" && (
    <p className={`font-display ${QUOTE_SIZE[quoteSize]} text-ink-900 whitespace-pre-wrap wrap-anywhere`}>
      {de ? "„" : "“"}<ChemText inline text={anchor} />{de ? "“" : "”"}
    </p>
  );
  // Under a quote the caption stands on a verdict's tinted surface, where ink-400 reads 3.9–4.3:1 (measured in all six palettes).
  const caption = `text-[11.5px] leading-relaxed ${withAnchor ? "text-ink-600" : "text-ink-400"}`;
  // A calculation's PDF is its Musterlösung (D6): „Musterlösung S. n“, no link — a sheet has no lecture.
  if (source.sheet) {
    return (
      <div className="flex flex-col gap-1.5 min-w-0">
        {quote}
        <p className={caption}>
          {de ? `Musterlösung${page !== null ? ` S. ${page}` : ""}` : `Model solution${page !== null ? ` p. ${page}` : ""}`}
        </p>
      </div>
    );
  }
  // An unknown page still names the lecture.
  const where = page === null
    ? (de ? "Seite unbekannt" : "page unknown")
    : anchorKind === "figure"
      ? (de ? `Abbildung auf Folie ${page}` : `Figure on slide ${page}`)
      : (de ? `Folie ${page}` : `Slide ${page}`);
  const lecture = [de ? `VL ${source.lectureNo}` : `lecture ${source.lectureNo}`, source.lectureTitle.trim()].filter(Boolean).join(" ");
  // Decision (b): an anchor the transcriber read off a picture is labelled as such beside the link.
  const fromImage = anchorKind === "image"
    ? (page === null ? (de ? "aus Bild gelesen" : "read from an image") : (de ? `aus Bild gelesen · S. ${page}` : `read from an image · p. ${page}`))
    : null;
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      {quote}
      <p className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 ${caption}`}>
        {/* the module by its code, by its name where the code is derived (VIS11-1) */}
        <span className="min-w-0">{[where, moduleTag(source.moduleCode, source.moduleName), lecture].filter(Boolean).join(" · ")}</span>
        {/* Ink, not the accent: the line also sits under a miss, and amber is the earned pass's. The one text link (SY5), as
            ConceptLectureDetail's „Folie öffnen“. */}
        <a
          href={sourceHref(source)}
          target="_blank"
          rel="noopener"
          className="btn-link tap-target inline-flex items-center gap-1"
        >
          {de ? "Folie öffnen" : "Open slide"}
          <ArrowTopRightOnSquareIcon className="w-3 h-3" strokeWidth={2} />
        </a>
        {fromImage && (
          <span className="inline-flex items-center gap-1 text-ink-600">
            <PhotoIcon className="w-3.5 h-3.5 text-ink-400" strokeWidth={1.8} />
            {fromImage}
          </span>
        )}
      </p>
    </div>
  );
}

export interface ConceptSourcesProps {
  sources: readonly SourceRef[];
  language: string;
}

/** What the PDF says under a result (D6, [owner, 2026-10-23]): every quote with its slide, in the server's
 *  order (key fact first), under a hairline; nothing when there is none. */
export function ConceptSources({ sources, language }: ConceptSourcesProps) {
  if (!sources.length) return null;
  return (
    <div className="pt-3.5 mt-0.5 border-t border-(--hairline) flex flex-col gap-4">
      {sources.map((s, i) => <ConceptSourceLine key={i} source={s} language={language} withAnchor quoteSize={sources.length > 1 ? "body" : "lead"} />)}
    </div>
  );
}
