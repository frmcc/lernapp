// StatsSkeleton: the Statistik tab's loading placeholder — the final layout's gaps, surfaces and sections, in grey.
// Also exports STAT_STRIP_EDGES, the stat strip's inner hairlines (StatsPanel draws the same cells).

/** The stat strip's inner hairlines, per cell: a cross on the phone's 2×2, three verticals on lg's one row. */
export const STAT_STRIP_EDGES = ["border-r border-b lg:border-b-0", "border-b lg:border-b-0 lg:border-r", "border-r", ""] as const;

/**
 * Mirrors the final layout EXACTLY — same wrapper gaps, same surfaces, same
 * section count — so nothing shifts at the skeleton→data handoff (LS-7/EL-5).
 * `semesterRow`: multi-semester users get a filter chip row once data lands.
 * `v1Charts`: the forecast and the level mix read v1 lectures only — without
 * one the panel leaves both out, so the skeleton never shows them either. A cold
 * start does not know the hidden modules yet: StatsPanel passes this browser's
 * last resolved flag (`stats:v1Charts`), a guess only on a first visit.
 */
export function StatsSkeleton({ de, semesterRow, v1Charts }: { de: boolean; semesterRow: boolean; v1Charts: boolean }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label={de ? "Statistiken werden geladen" : "Loading statistics"}>
      {/* PP-12: multi-semester users get a filter chip row once data lands —
          reserve its exact height (chip = 30px) here so nothing shifts down.
          `semesterRow` derives from the `items` prop, known before the fetch. */}
      {semesterRow && (
        <div className="flex items-center gap-2 -mb-1 pb-1" aria-hidden="true">
          <div className="h-[30px] w-28 rounded-[10px] bg-paper-2" />
          <div className="h-[30px] w-20 rounded-[10px] bg-paper-2" />
          <div className="h-[30px] w-20 rounded-[10px] bg-paper-2" />
        </div>
      )}
      {/* The stat strip: label row, value line box (34 / 40 px), sub-line. */}
      <div className="card-surface grid grid-cols-2 lg:grid-cols-4">
        {STAT_STRIP_EDGES.map((edge, i) => (
          <div key={i} className={`p-5 border-(--hairline-card) ${edge}`}>
            <div className="h-4 flex items-center"><div className="w-20 h-2.5 rounded-full bg-paper-2" /></div>
            <div className="w-14 h-[34px] lg:h-10 rounded-lg bg-paper-2 mt-2.5" />
            <div className="h-4 mt-1.5 flex items-center"><div className="w-24 h-2 rounded-full bg-paper-0" /></div>
          </div>
        ))}
      </div>
      <div className="card-surface p-5 md:px-6 md:py-5.5">
        <div className="w-56 h-3 rounded-full bg-paper-2 mb-6" />
        <div className="h-28 rounded-xl bg-paper-0" />
      </div>
      <div className={`grid grid-cols-1 ${v1Charts ? "lg:grid-cols-2 " : ""}gap-3.5`}>
        <div className="card-surface p-5 md:px-6 md:py-5.5">
          <div className="w-48 h-3 rounded-full bg-paper-2 mb-6" />
          <div className="flex flex-col gap-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i}>
                <div className="w-32 h-2.5 rounded-full bg-paper-2 mb-2" />
                <div className="w-full h-[7px] rounded-full bg-paper-2" />
              </div>
            ))}
          </div>
        </div>
        {v1Charts && (
          <div className="card-surface p-5 md:px-6 md:py-5.5">
            <div className="w-48 h-3 rounded-full bg-paper-2 mb-6" />
            <div className="flex items-end gap-1.5 h-[150px]">
              {[35, 60, 20, 80, 45, 25, 70, 40, 55, 30, 65, 22, 50, 38].map((h, i) => (
                <div key={i} className="flex-1 rounded-t-md bg-paper-2" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        )}
      </div>
      {v1Charts && (
        <div className="card-surface p-5 md:px-6 md:py-5.5">
          <div className="w-48 h-3 rounded-full bg-paper-2 mb-6" />
          <div className="flex items-end gap-3 sm:gap-3.5 h-[130px]">
            {[40, 65, 85, 55, 30, 20, 12].map((h, i) => (
              <div key={i} className="flex-1 rounded-t-lg bg-paper-2" style={{ height: `${h}%` }} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
