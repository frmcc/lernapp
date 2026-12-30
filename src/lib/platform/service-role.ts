// Where this one image runs (docs/flat-rate-server.md, docs/infrastructure.md › "The pieces"): the app — on the rented
// server since 2026-11-26, and on Cloud Run as `srs-saas`, the way back, billed per request since then, so after() work
// does not finish there — and `srs-saas-uni-eu`, the worker, billed per request
// (--cpu-throttling): its CPU stops once a response is sent. It gets no GEMINI_API_KEY, no GEMINI_SUBSCRIPTION_EMAILS and
// no NOTEBOOKLM_*: no account may use the Abo there (src/lib/access/access.ts › accessFor), though the stored logins sit
// in the same database. The worker serves the hourly Uni sweep (api/uni/worker), the team tick's gate
// (api/concepts/team/gate) and the TV sticks (api/tv/status). Drain slices and NotebookLM sweeps never start there:
// src/app/api/concepts/team/drain/route.ts answers 404, src/lib/team/team-kick.ts › startDrainIfIdle starts nothing,
// src/lib/quiz/concept-nlm-sweep.ts › sweepConceptNotebooks returns at once.
//
// This copy runs no worker and nothing sets SERVICE_ROLE: every check below answers „the app“. The guards stay because
// the routes and sweeps are built around them.
//
// Read at call time, never snapshotted: suites flip the variables between cases.

/** Cloud Run's name of the original's worker. */
export const WORKER_SERVICE = "srs-saas-uni-eu";
/** SERVICE_ROLE's value on the worker. */
export const WORKER_ROLE = "worker";

/** True on srs-saas-uni-eu: its role marker, or else Cloud Run's own service name. It can never mistake the app for the
 *  worker, because the main service's K_SERVICE is "srs-saas". Locally and on the rented server neither is set, so everything
 *  runs as the app. */
export function isWorkerService(): boolean {
  if ((process.env.SERVICE_ROLE ?? "").trim() === WORKER_ROLE) return true;
  return (process.env.K_SERVICE ?? "").trim() === WORKER_SERVICE;
}
