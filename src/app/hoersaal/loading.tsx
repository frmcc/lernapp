/**
 * Overrides the root loading.tsx (dashboard-shaped, light) for the Hörsaal: /hoersaal?did= makes the deck first (the portal
 * download and the PDF take seconds) and /hoersaal/<id> reads one, so the wait shows the reader's own dark surface (the
 * root of `src/app/hoersaal/[id]/_components/LectureHall.tsx › LectureHall`) and one quiet line — nothing flashes light.
 * A fallback cannot read the account: both lines are here, and the root layout's `<html lang>` shows one.
 */
export default function Loading() {
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-[#0f0e0c] text-[#efe9de] [color-scheme:dark]" aria-busy="true">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(65%_55%_at_64%_32%,rgba(255,231,194,0.055),transparent_72%)]" />
      <p className="relative px-6 text-center text-[13px] text-white/55">
        <span className="[html[lang=en]_&]:hidden">Folien werden vorbereitet…</span>
        <span className="hidden [html[lang=en]_&]:inline">Preparing the slides…</span>
      </p>
    </div>
  );
}
