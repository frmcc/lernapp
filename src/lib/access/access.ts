// The one access resolver (accessFor, accessForUser): per-user grants, plan and billing,
// plus the Gemini-Abo email gate. Suite: test:access.
import { prisma } from "@/lib/db";
import { BILLED, normalizePlan, type PlanId } from "./plans";

/**
 * Is this address the owner of the personal Google AI subscription?
 *
 * Restored after adfab1e ("Remove legacy env access locking") deleted
 * feature-flags.ts and with it the only email gate on the subscription
 * provider. That commit deliberately moved FEATURE grants from env lists into
 * per-user columns, which is right — but the subscription is not a feature, it
 * is one person's paid account, and a DB grant cannot express "this is my
 * quota". So this one check comes back, and only this one.
 *
 * Read at call time, never cached: the env var is staged by tests and by
 * scripts/dev-local.sh, and a module-load snapshot would freeze whichever
 * value happened to exist first.
 */
export function geminiSubscriptionEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const want = email.trim().toLowerCase();
  return (process.env.GEMINI_SUBSCRIPTION_EMAILS || "")
    .split(/[,|;]/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(want);
}

/**
 * THE access resolver. Every feature gate in the app answers the same way:
 *
 *   effective = the admin's per-user grant
 *               [ OR the user's own preference, where one exists ]
 *
 * One place, one rule — routes and pipelines never re-derive it themselves.
 * `accessFor` is pure (callers who already hold the rows pay no extra query);
 * `accessForUser` does the one lookup for callers that only have a userId.
 * Fails closed: any error resolves to a billed account with nothing extra — a
 * broken lookup must never hand out features or free usage.
 *
 * Account TIERS are gone (see plans.ts): `plan` now says only whether usage is
 * billed. Everything else is granted per person in /admin, because that is how
 * the decisions are actually made.
 */

export interface EffectiveAccess {
  plan: PlanId;
  billed: boolean;
  notebookLm: boolean;
  /** The GRANT alone, without the user's off-switch — the UI needs this to
   *  decide whether to offer the toggle at all. */
  notebookLmGranted: boolean;
  chem: boolean;
  scribble: boolean;
  selfModels: boolean;
  /** A `gemini-cli-*` step the subscription cannot serve FAILS instead of
   *  falling back to the metered API (src/lib/llm/gemini-retry.ts dispatch). */
  subscriptionOnly: boolean;
  /**
   * May this account reach the OWNER'S personal Google AI subscription?
   *
   * THE ONE PREDICATE. Every surface that touches the subscription provider
   * reads this field and nothing else — the model picker (page.tsx), the
   * save-time model allowlist (api/settings), the dispatch gate
   * (geminiCliAllowedForUser) and `subscriptionOnly` below. They used to
   * compute their own answers and drifted apart: after adfab1e removed the
   * email check, "Eigene Modelle" alone opened the owner's personal quota to
   * any paying SaaS user, billed at zero credits — the exact thing AGENTS.md
   * rule 2 forbids ("Subscription providers are personal … the gates are
   * server-side"). One field means they can never disagree again.
   *
   * BOTH halves are required, and they answer different questions: the admin
   * grant says the account may choose its own models at all, the allowlist
   * says whose subscription it would be spending.
   */
  subscriptionProvider: boolean;
  /** The nightly chapter recommendation from the private reading library
   *  (docs/daily-reading.md). Admin grant with NO user-facing half, on purpose:
   *  the library is one person's books, and this is what keeps the feature
   *  single-tenant. */
  dailyReading: boolean;
  /** The Uni-Portal tab — the TraiNex campus-system mirror (src/lib/uni/uni-sync.ts).
   *  Admin grant, no user-facing half. Single-tenant by nature: the sync uses
   *  university credentials the person entered themselves, so the grant only
   *  decides who sees the tab at all. */
  uniPortal: boolean;
  /** Konzept-Lernen (docs/concepts.md): per-concept spaced repetition, the app's only
   *  study engine since v1 left on 2026-11-29. Admin grant, default off; off shows
   *  the „nicht freigeschaltet“ notice (src/components/concepts/ConceptsOffNotice.tsx). */
  concepts: boolean;
  /** Which Konzept-Lernen engine this account runs (docs/concepts-team.md):
   *  "ladder" = the review ladder above (the default), "team" = the queued
   *  agent team. Not a grant but a setting OF the `concepts` grant: "team" only
   *  when the grant is on AND `AppConfig.conceptEngine` says exactly "team".
   *  Admin-only, no user-facing half. Rollback is flipping back to "ladder".
   *  Spelled out rather than imported, so access never depends on the concepts
   *  domain; test:access pins it equal to
   *  src/lib/concepts/concept-contract.ts › ConceptEngine. */
  conceptEngine: "ladder" | "team";
}

type UserBits = { email?: string | null; plan?: string | null } | null | undefined;
type CfgBits = {
  notebookLmOverride?: boolean | null;
  notebookLmMode?: boolean | null;
  chemOverride?: boolean | null;
  scribbleOverride?: boolean | null;
  modelOverride?: boolean | null;
  chemMode?: boolean | null;
  subscriptionOnlyOverride?: boolean | null;
  dailyReadingOverride?: boolean | null;
  uniPortalOverride?: boolean | null;
  conceptsOverride?: boolean | null;
  conceptEngine?: string | null;
} | null | undefined;

export function accessFor(user: UserBits, cfg: CfgBits): EffectiveAccess {
  const plan = normalizePlan(user?.plan);
  const notebookLmGranted = cfg?.notebookLmOverride ?? false;
  // Computed once and shared by `subscriptionProvider` and `subscriptionOnly`,
  // so the grant and the gate are literally the same boolean.
  const subscriptionProvider = (cfg?.modelOverride ?? false) && geminiSubscriptionEmail(user?.email);
  // Shared the same way by `concepts` and `conceptEngine`: the engine can never
  // say "team" for an account that does not have Konzept-Lernen at all.
  const concepts = cfg?.conceptsOverride ?? false;
  return {
    plan,
    // Billing is the ONLY thing `plan` still decides — no grant can waive it.
    billed: BILLED[plan],
    // NotebookLM: the user preference may only ever turn it OFF.
    notebookLm: notebookLmGranted && (cfg?.notebookLmMode ?? true),
    notebookLmGranted,
    // Chemistry genuinely is two-directional.
    chem: cfg?.chemMode ?? (cfg?.chemOverride ?? false),
    scribble: cfg?.scribbleOverride ?? false,
    // modelOverride is the admin's per-user grant for self-managed models.
    selfModels: cfg?.modelOverride ?? false,
    // Pipeline shape, not a feature the user sees: both add metered calls per run.
    // Whose subscription would this account be spending? The grant alone is
    // not an answer — see the field's doc comment.
    subscriptionProvider,
    // The one grant that REMOVES spend: no metered fallback behind a failed
    // subscription call. AND-ed with `subscriptionProvider` on purpose — for an
    // account that cannot reach the CLI provider at all, this flag would not
    // save money, it would fail EVERY generation. Sharing the one predicate
    // with the dispatch gate is what makes that guarantee hold: the two can
    // never disagree, so this grant is inert for the wrong person rather than
    // destructive.
    subscriptionOnly: (cfg?.subscriptionOnlyOverride ?? false) && subscriptionProvider,
    // Grant-only, no user half and no admin OR-in: it reads a private library and spends subscription quota every evening,
    // so it is switched on for exactly one person, deliberately, in /admin.
    dailyReading: cfg?.dailyReadingOverride ?? false,
    // Same grant shape as dailyReading and for the same reason: the feature
    // mirrors ONE person's university account.
    uniPortal: cfg?.uniPortalOverride ?? false,
    // Grant-only, no admin OR-in: v2 is under construction and changes how the
    // account uploads and studies, so it is switched on per account in /admin.
    concepts,
    // Only the exact value leaves the ladder: a missing row, a null or a stray
    // string is today's engine, so every account stays dark until the owner
    // flips it. Without the grant the column is inert (the row keeps it, so
    // re-granting restores the engine the owner chose).
    conceptEngine: concepts && cfg?.conceptEngine === "team" ? "team" : "ladder",
  };
}

// Exported only so test:access can pin the real object, not a look-alike.
export const FAIL_CLOSED: EffectiveAccess = {
  plan: "standard", billed: true, notebookLm: false, notebookLmGranted: false, chem: false, scribble: false, selfModels: false,
  // Failing closed here keeps the API fallback, so a broken lookup can
  // never turn a working run into a hard failure.
  subscriptionOnly: false,
  // A broken lookup must never hand out the owner's personal quota.
  subscriptionProvider: false,
  // …and must not run the nightly job, which would spend quota on a briefing
  // it could not have read correctly.
  dailyReading: false,
  // …and must not show (or sync) somebody's university account either.
  uniPortal: false,
  // …and must not switch Konzept-Lernen on for an account, nor move it from the
  // ladder to the team engine.
  concepts: false,
  conceptEngine: "ladder",
};

/** One read of the user and their AppConfig. Throws on a failed query; `null` for no such user. */
async function readAccess(userId: string): Promise<EffectiveAccess | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      plan: true,
      appConfig: {
        select: {
          notebookLmOverride: true, notebookLmMode: true,
          // A column missing from THIS select is written by Settings and then
          // silently ignored by every pipeline — the exact bug d04f38b fixed
          // for notebookLmMode. src/app/page.tsx selects only the grants it shows.
          chemOverride: true, scribbleOverride: true, modelOverride: true,
          chemMode: true,
          subscriptionOnlyOverride: true, dailyReadingOverride: true, uniPortalOverride: true,
          conceptsOverride: true, conceptEngine: true,
        },
      },
    },
  });
  return user ? accessFor(user, user.appConfig) : null;
}

/** A failed lookup is retried once after this long: a transient Turso error („other side closed“) mostly clears. */
const LOOKUP_RETRY_MS = 250;

/**
 * `accessForUser` with a failure told apart (bug sweep 2026-11-26): `failed` when both reads threw — never for a missing
 * user, which is a real answer (FAIL_CLOSED). The hot-path caches store only answers that were read; a failure gets the
 * last answer read, else FAIL_CLOSED for that one call (`› cachedAccessPick`).
 */
export async function lookupAccess(userId: string): Promise<{ access: EffectiveAccess; failed: boolean }> {
  for (let attempt = 0; ; attempt++) {
    try {
      return { access: (await readAccess(userId)) ?? FAIL_CLOSED, failed: false };
    } catch (err) {
      if (attempt === 0) { await new Promise((resolve) => setTimeout(resolve, LOOKUP_RETRY_MS)); continue; }
      console.error("[access] lookup failed twice — failing closed for this call:", err);
      return { access: FAIL_CLOSED, failed: true };
    }
  }
}

export async function accessForUser(userId: string): Promise<EffectiveAccess> {
  return (await lookupAccess(userId)).access;
}

/**
 * Billing gate for the metering hot path (deductCredits runs per Gemini call).
 * Tiny TTL cache so a grading run does one lookup, not fifteen.
 */
const billedCache: AccessPickCache = new Map();
const BILLED_TTL_MS = 60_000;

export type AccessPickCache = Map<string, { value: boolean; exp: number }>;

/** One field of his access through a TTL cache that stores only answers read: a failed lookup returns the last one read
 *  (however old — grants change rarely) or, with none, FAIL_CLOSED's — for this call only, never cached, so one blip no
 *  longer bills him or refuses his Abo for a whole minute (bug sweep 2026-11-26). Also the Abo gate's
 *  (`gemini-cli-agent.ts › geminiCliAllowedForUser`). */
export async function cachedAccessPick(cache: AccessPickCache, userId: string, pick: (a: EffectiveAccess) => boolean, ttlMs: number = BILLED_TTL_MS): Promise<boolean> {
  const hit = cache.get(userId);
  if (hit && hit.exp > Date.now()) return hit.value;
  const { access, failed } = await lookupAccess(userId);
  if (failed) return hit ? hit.value : pick(FAIL_CLOSED);
  cache.set(userId, { value: pick(access), exp: Date.now() + ttlMs });
  return pick(access);
}

export async function billingWaivedForUser(userId: string): Promise<boolean> {
  return !(await cachedAccessPick(billedCache, userId, (a) => a.billed));
}

/**
 * "Gemini-Abo only" for the dispatch hot path — same shape and the same reason
 * as the cache above: the check sits on EVERY `gemini-cli-*` call, and a run
 * makes a dozen of them.
 *
 * Fails closed to `false` (keep the fallback) by way of accessForUser's own
 * FAIL_CLOSED: a lookup that breaks must not convert a working, if metered, run
 * into a hard failure.
 */
const subscriptionOnlyCache: AccessPickCache = new Map();

export async function subscriptionOnlyForUser(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  return cachedAccessPick(subscriptionOnlyCache, userId, (a) => a.subscriptionOnly);
}
