/**
 * Overrides the root loading.tsx (dashboard-shaped, with sidebar) for the
 * admin segment: /admin is a sidebar-less max-w-6xl page behind 12 parallel
 * DB queries, so mirror ITS shell — static paper blocks, no shimmer.
 */
export default function Loading() {
  return (
    <div className="min-h-screen px-4 sm:px-8 py-8" aria-busy="true">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="h-8 w-56 rounded-lg bg-paper-2" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="card-surface p-6 space-y-3">
            <div className="h-4 w-40 rounded bg-paper-2" />
            <div className="h-3 rounded bg-paper-2" style={{ width: `${70 - i * 10}%` }} />
          </div>
        ))}
      </div>
    </div>
  );
}
