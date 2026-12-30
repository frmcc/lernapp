// NotebookLM re-login from Settings (reloginNotebookLm): the single-use Google oauth_token the owner copied after
// signing in goes to the wrapper's /v1/auth/bootstrap — the same account renewed, or with `replace` another one — and
// the answer becomes one of a fixed set of outcomes; plus what the account card reads (wrapperAuthStatus,
// ownerCardFields, the library version check, looksSignedOut). Callers: api/admin/notebooklm, api/notebooklm/status; the wrapper side is
// scripts/patch-nlm-wrapper.sh. Suite: test:nlmrelogin.
import type { NlmEndpoint } from "./notebooklm-endpoint";

/**
 * WHY A TOKEN AND NOT A PASSWORD. The wrapper's durable credential is a Google
 * master token; it re-mints expired cookies on its own, so "Anmeldung abgelaufen"
 * means the wrapper cannot build a signed-in client: either Google rejected the
 * master token (a re-login, below), or — on notebooklm-py ≤ 0.8.4 — Google's
 * signed-out landing page (update first: NLM_LIBRARY_LATEST, looksSignedOut).
 * A new master token takes ONE human sign-in
 * at accounts.google.com/EmbeddedSetup — Google refuses automated sign-ins — which
 * leaves a single-use `oauth_token` cookie in that browser. A web page cannot read
 * another site's cookie, so the owner copies it (developer tools) and pastes it into
 * the panel (`src/components/notebooklm/NotebookLmRelogin.tsx`); everything after that
 * — exchange, cookie mint, notebook check, writing the new login into the wrapper's
 * own Cloud Run environment — happens server-side.
 *
 * ONE Google account at a time. The owner may renew it whenever he likes, or switch
 * the wrapper to another account on purpose (`replace` + the new address); notebooks
 * and videos made before stay in the old account. There is no official API for a
 * personal NotebookLM, so no "connect with Google" button can replace this.
 *
 * NOTHING from the wrapper reaches the client verbatim (the status route's rule):
 * each answer is reduced to a code plus the few fields a message needs; its strings
 * are a validated address (cleanEmail) or version, or the patch's own short `reason`.
 */

/** Exchange, mint, notebook check and the Cloud Run write — seconds when Google
 *  is quick, but the Admin API write alone can take a while. */
const RELOGIN_TIMEOUT_MS = 120_000;
/**
 * The status probe's budget, for both of its calls (api/notebooklm/status: GET /v1/notebooks and, in parallel,
 * wrapperAuthStatus). The wrapper scales to zero, so the first call after a quiet spell pays a cold start: 6.4–8.4 s
 * measured 2026-10-15…11-01, and a cookie re-mint on top (a full mint + notebook list took 4.1–4.5 s in the
 * bootstraps); twice that sum. The old 8 s cut the 8.4 s one off as "Nicht erreichbar" on a working login, which the
 * owner then renewed — and Google rejected the new login within seconds (2026-11-01).
 */
export const NLM_PROBE_TIMEOUT_MS = 30_000;

/** classifyRelogin's reason when the wrapper wrote the login into its service but the service's traffic is pinned to a
 *  fixed revision (a rollback): the revision it rolled gets no traffic, so the login is gone with the next instance. */
const PINNED_REASON = "traffic is pinned to an older revision";

/**
 * The notebooklm-py the wrapper patch installs (`scripts/patch-nlm-wrapper.sh › NLM_PY_VERSION`, kept equal by
 * test:nlmrelogin). The fork pinned 0.8.0, which builds a fresh client per request and never falls back to the stored
 * master token on a cold start (0.8.1 adds that recovery), and which reads Google's signed-out landing page — served
 * with a 200 since October 2026 instead of a sign-in redirect — as "CSRF token not found" (0.8.5 knows that page).
 */
export const NLM_LIBRARY_LATEST = "0.8.5";

export type ReloginOutcome =
  /** `pinned`: stored, but on a revision that gets no traffic until `update-traffic --to-latest` (so not persisted). */
  | { outcome: "ok"; notebooks: number; persisted: boolean; reason?: string; account?: string; pinned?: true }
  /** Google refused the token: used already, expired (minutes), or mistyped. */
  | { outcome: "token_rejected" }
  /** The wrapper belongs to another Google account than the one signed in. */
  | { outcome: "account_mismatch"; account?: string }
  /** The deployed wrapper has no /v1/auth/bootstrap yet (the fork patch), or — during a switch — ignores `replace`. */
  | { outcome: "wrapper_outdated" }
  /** The wrapper refused this app's key. */
  | { outcome: "forbidden" }
  | { outcome: "unreachable" }
  /** The token was taken but no working session came of it, or anything else. */
  | { outcome: "failed"; httpStatus?: number };

/**
 * What the owner pasted → the bare token, or null. Tolerates what a copy from the
 * developer tools tends to carry: surrounding whitespace or quotes, and a whole
 * `oauth_token=…` pair. Anything with inner whitespace, or too short or long to be
 * a token, is refused before it is sent anywhere.
 */
export function cleanOauthToken(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let t = raw.trim().replace(/^oauth_token\s*=\s*/i, "").replace(/;$/, "").trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) t = t.slice(1, -1).trim();
  if (t.length < 20 || t.length > 4096 || /\s/.test(t)) return null;
  return t;
}

/**
 * A Google account address → trimmed and lower-cased (Google's addresses ignore case; the wrapper compares casefolded),
 * or null. Used for what the owner types (the account to switch to) and for every address the wrapper names before it
 * reaches a client.
 */
export function cleanEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && /^[^\s@<>()"',;:\\[\]]+@[^\s@<>()"',;:\\[\]]+\.[a-z0-9-]{2,}$/.test(e) ? e : null;
}

/** A version string the wrapper reports → kept only if it looks like one: digits and dots, a short suffix, ≤ 32 chars. */
function cleanVersion(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  return v.length <= 32 && /^\d+(?:\.\d+){0,3}[a-z0-9.+-]{0,12}$/i.test(v) ? v : null;
}

/**
 * Whether the wrapper's notebooklm-py is older than NLM_LIBRARY_LATEST. A missing version counts as outdated: a wrapper
 * before the update answers without one (a wrapper that did not answer at all gets no verdict: ownerCardFields). Numeric parts compare as numbers ("0.8.10" > "0.8.5"), missing ones as 0;
 * on an equal base a pre-release suffix (a, b, rc, dev) is older, any other suffix ("post1", "+local") is not.
 */
export function isLibraryOutdated(v: string | null | undefined): boolean {
  const parse = (s: string) => {
    const m = /^v?(\d+(?:\.\d+)*)(.*)$/i.exec(s.trim());
    return m ? { parts: m[1].split(".").map(Number), pre: /^[.-]?(?:a|b|rc|alpha|beta|dev|pre)\d*/i.test(m[2]) } : null;
  };
  const have = typeof v === "string" ? parse(v) : null;
  const want = parse(NLM_LIBRARY_LATEST);
  if (!have || !want) return true;
  for (let i = 0; i < Math.max(have.parts.length, want.parts.length); i++) {
    const a = have.parts[i] ?? 0, b = want.parts[i] ?? 0;
    if (a !== b) return a < b;
  }
  return have.pre && !want.pre;
}

/**
 * Whether an answer of the wrapper means its Google session is gone. The stable phrases of the expired-session shape
 * ("Authentication expired or invalid. Redirected to: https://accounts.google.com/v3/signin/… Run 'notebooklm login'
 * to re-authenticate."), not the whole string, which carries a volatile redirect URL — and since October 2026 Google's
 * signed-out landing page, which notebooklm-py ≤ 0.8.4 reports as "Failed to initialize NotebookLM client: CSRF token
 * not found in HTML. … This may indicate the page structure has changed." (0.8.5 recognises it as signed out).
 */
export function looksSignedOut(body: string): boolean {
  return /authentication expired|notebooklm login|accounts\.google\.com|re-authenticate|csrf token not found|page structure has changed/i.test(body);
}

/** The wrapper's answer → an outcome. Pure; pinned by test:nlmrelogin. `switching`: the request carried `replace` —
 *  a wrapper that still answers 409 then predates the switch (it ignored the field), so that is "wrapper_outdated".
 *  A write while traffic is pinned (`traffic_latest: false` from the wrapper's own Cloud Run write, added by
 *  scripts/patch-nlm-wrapper.sh) is not persisted: its revision is never served. */
export function classifyRelogin(status: number, body: unknown, opts: { switching?: boolean } = {}): ReloginOutcome {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (status >= 200 && status < 300 && b.ok === true) {
    const notebooks = typeof b.notebooks === "number" && Number.isFinite(b.notebooks) ? b.notebooks : 0;
    const pinned = b.persisted === true && b.traffic_latest === false;
    const persisted = b.persisted === true && !pinned;
    const reason = pinned ? PINNED_REASON : !persisted && typeof b.reason === "string" ? b.reason.slice(0, 200) : undefined;
    const account = cleanEmail(b.account);
    return {
      outcome: "ok", notebooks, persisted,
      ...(reason ? { reason } : {}), ...(account ? { account } : {}), ...(pinned ? { pinned: true as const } : {}),
    };
  }
  if (status === 400) return { outcome: "token_rejected" };
  if (status === 409) {
    if (opts.switching) return { outcome: "wrapper_outdated" };
    const detail = typeof b.detail === "string" ? b.detail : "";
    const account = cleanEmail(detail.match(/belongs to ([^\s@]+@[^\s—]+?)(?:\s|$)/)?.[1]);
    return { outcome: "account_mismatch", ...(account ? { account } : {}) };
  }
  if (status === 401 || status === 403) return { outcome: "forbidden" };
  // FastAPI answers an unknown route with 404 and a known path with the wrong
  // method with 405 — either way the deployed wrapper predates the patch.
  if (status === 404 || status === 405) return { outcome: "wrapper_outdated" };
  return { outcome: "failed", httpStatus: status };
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Hand the token to the wrapper and classify its answer. Never throws; never logs
 *  the token. A switch (`replace` with the new account's `email`) sends both fields;
 *  a renewal sends the token alone, exactly as before the switch existed. */
export async function reloginNotebookLm(
  endpoint: NlmEndpoint,
  oauthToken: string,
  opts: { fetchImpl?: FetchLike; timeoutMs?: number; email?: string | null; replace?: boolean } = {},
): Promise<ReloginOutcome> {
  const doFetch = opts.fetchImpl ?? fetch;
  const email = opts.replace === true ? cleanEmail(opts.email) : null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? RELOGIN_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (endpoint.key) headers["X-API-Key"] = endpoint.key;
    const res = await doFetch(`${endpoint.base}/v1/auth/bootstrap`, {
      method: "POST",
      headers,
      body: JSON.stringify(email ? { oauth_token: oauthToken, email, replace: true } : { oauth_token: oauthToken }),
      signal: ctrl.signal,
    });
    const body: unknown = await res.json().catch(() => null);
    const result = classifyRelogin(res.status, body, { switching: !!email });
    if (result.outcome === "failed") console.error(`[notebooklm/relogin] wrapper answered ${res.status}`);
    return result;
  } catch (err) {
    console.error("[notebooklm/relogin] wrapper unreachable:", err instanceof Error ? err.name : "error");
    return { outcome: "unreachable" };
  } finally {
    clearTimeout(timer);
  }
}

/** What the wrapper's /v1/auth/status tells the account card. */
export type WrapperAuthStatus = {
  /** The Google account its login belongs to; null before the first login. */
  account: string | null;
  /** Its notebooklm-py version; null from a wrapper before the update (it does not report one). */
  library: string | null;
  /** Whether it can switch to another Google account (`replace` on /v1/auth/bootstrap). */
  canSwitch: boolean;
};

/** wrapperAuthStatus's read: the wrapper's answer; "unpatched" — it has no such route (404/405), a wrapper before the
 *  patch, so outdated for sure; or null — no answer to go by, which says nothing about its version. */
export type WrapperAuthRead = WrapperAuthStatus | "unpatched" | null;

/** The wrapper's /v1/auth/status, validated field by field (an address, a version string, a flag — nothing else
 *  leaves). "unpatched" on a 404/405; null on no answer within NLM_PROBE_TIMEOUT_MS, a network error, a refusal, a
 *  5xx or a body that is not JSON. Never throws. */
export async function wrapperAuthStatus(
  endpoint: NlmEndpoint, fetchImpl: FetchLike = fetch, timeoutMs = NLM_PROBE_TIMEOUT_MS,
): Promise<WrapperAuthRead> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${endpoint.base}/v1/auth/status`, {
      headers: endpoint.key ? { "X-API-Key": endpoint.key } : {},
      signal: ctrl.signal,
    });
    // FastAPI's unknown route (404) or wrong method (405), as in classifyRelogin.
    if (res.status === 404 || res.status === 405) return "unpatched";
    if (!res.ok) return null;
    const body: unknown = await res.json().catch(() => null);
    if (!body || typeof body !== "object") return null;
    const b = body as Record<string, unknown>;
    return { account: cleanEmail(b.account), library: cleanVersion(b.library), canSwitch: b.switch === true };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** What the status route adds for the owner's account card (src/components/notebooklm/NotebookLmAccount.tsx ›
 *  NlmOwnerInfo mirrors it). */
export type OwnerCardFields = {
  /** The service's account as the wrapper named it — never a guess. */
  account: string | null;
  /** On an expired login the wrapper did not name: the admin's own address, a hint for whom to sign in with. */
  accountGuess?: string;
  library?: string | null;
  libraryLatest?: string;
  outdated?: boolean;
  canSwitch?: boolean;
};

/**
 * wrapperAuthStatus's read → the card's fields. Pure; pinned by test:nlmrelogin. The version fields come only when
 * the wrapper said something about itself — its answer, or a 404 (no patch, so outdated). No answer (a cold start
 * past the budget, a network error, a 5xx) or a refused key (`refused`: the probe answered 401/403) gives none: the
 * card then shows no verdict, since unknown is not outdated.
 */
export function ownerCardFields(
  auth: WrapperAuthRead, opts: { expired: boolean; refused: boolean; adminEmail?: string | null },
): OwnerCardFields {
  const answered = auth !== null && auth !== "unpatched" ? auth : null;
  const account = answered?.account ?? null;
  const guess = !account && opts.expired ? cleanEmail(opts.adminEmail) : null;
  const known = auth !== null && !opts.refused;
  return {
    account,
    ...(guess ? { accountGuess: guess } : {}),
    ...(known ? {
      library: answered?.library ?? null,
      libraryLatest: NLM_LIBRARY_LATEST,
      outdated: isLibraryOutdated(answered?.library),
      canSwitch: answered?.canSwitch === true,
    } : {}),
  };
}
