"use client";
// GradingLiveRegion: the one polite screen-reader live region of the shell — the focused upload's progress. Konzept-Lernen's
// grading announces itself in its own views (the Runde's `liveText`).

export interface GradingLiveRegionProps {
  isGenerating: boolean;
  progressMsg: string;
}

export function GradingLiveRegion({ isGenerating, progressMsg }: GradingLiveRegionProps) {
  return (
    <>
      {/* AX-5 — one polite live region: the focused upload's progress is announced to screen readers. */}
      <div className="sr-only" role="status" aria-live="polite">
        {isGenerating ? progressMsg : ""}
      </div>
    </>
  );
}
