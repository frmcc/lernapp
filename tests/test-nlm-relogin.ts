// @suite nlmrelogin
// NotebookLM re-login (nlm-relogin.ts): token and address cleanup, fixed outcomes, the switch, the account card's reads
// (wrapper status, library version, the signed-out shapes), the wrapper patch's contract. No network.
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  classifyRelogin, cleanEmail, cleanOauthToken, isLibraryOutdated, looksSignedOut, NLM_LIBRARY_LATEST, NLM_PROBE_TIMEOUT_MS,
  ownerCardFields, reloginNotebookLm, wrapperAuthStatus,
} from "../src/lib/notebooklm/nlm-relogin";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

const TOKEN = "oauth2_4/0AdeuSample-Token_Value-123456";
const endpoint = { base: "https://nlm.example.test", key: "shared-key", own: false };

async function main() {
  console.log("the pasted key: what a developer-tools copy carries is tolerated, nothing else");
  check("a bare token passes as is", cleanOauthToken(TOKEN) === TOKEN);
  check("whitespace, quotes and a trailing ';' are stripped", cleanOauthToken(`  "${TOKEN}"; `) === TOKEN);
  check("a whole 'oauth_token=…' pair is reduced to the value", cleanOauthToken(`oauth_token=${TOKEN}`) === TOKEN);
  check("inner whitespace is refused", cleanOauthToken("oauth2_4/abc def ghi jkl mno pqr") === null);
  check("too short, too long, not a string: refused", cleanOauthToken("short") === null && cleanOauthToken("x".repeat(5000)) === null && cleanOauthToken(42) === null);

  console.log("the wrapper's answer: a fixed set of outcomes, never its text");
  const ok = classifyRelogin(200, { ok: true, account: "a@b.test", notebooks: 225, persisted: true, operation: "op" });
  check("200 + persisted", ok.outcome === "ok" && ok.notebooks === 225 && ok.persisted && !("reason" in ok));
  const half = classifyRelogin(200, { ok: true, notebooks: 3, persisted: false, reason: "x".repeat(500) });
  check("200 but not persisted carries a clipped reason", half.outcome === "ok" && !half.persisted && half.reason?.length === 200);
  const pinnedOut = classifyRelogin(200, { ok: true, account: "new@example.test", notebooks: 2, persisted: true, traffic_latest: false });
  check("200 + persisted while traffic is pinned (traffic_latest: false) is NOT persisted, and says why",
    pinnedOut.outcome === "ok" && !pinnedOut.persisted && pinnedOut.pinned === true && /pinned/.test(pinnedOut.reason ?? ""), JSON.stringify(pinnedOut));
  const latest = classifyRelogin(200, { ok: true, notebooks: 2, persisted: true, traffic_latest: true });
  check("…traffic on the latest revision (or no word on it) stays persisted",
    latest.outcome === "ok" && latest.persisted && !("pinned" in latest) && ok.outcome === "ok" && !("pinned" in ok));
  const unsaved = classifyRelogin(200, { ok: true, notebooks: 2, persisted: false, reason: "not running on Cloud Run", traffic_latest: false });
  check("…and a write that did not happen keeps its own reason", unsaved.outcome === "ok" && !unsaved.persisted && unsaved.reason === "not running on Cloud Run" && !("pinned" in unsaved));
  check("200 without ok is a failure", classifyRelogin(200, { detail: "?" }).outcome === "failed");
  check("400 = Google refused the token", classifyRelogin(400, { detail: "Google rejected the sign-in token: …" }).outcome === "token_rejected");
  const mismatch = classifyRelogin(409, { detail: "This service belongs to owner@example.test - sign in with that account." });
  check("409 names the account to use", mismatch.outcome === "account_mismatch" && mismatch.account === "owner@example.test");
  check("401/403 = our key, not the login", classifyRelogin(401, {}).outcome === "forbidden" && classifyRelogin(403, null).outcome === "forbidden");
  check("404/405 = the wrapper predates the patch", classifyRelogin(404, { detail: "Not Found" }).outcome === "wrapper_outdated" && classifyRelogin(405, {}).outcome === "wrapper_outdated");
  const bad = classifyRelogin(502, { detail: "The new session could not list notebooks (RPCError)" });
  check("502 = taken, but no working session", bad.outcome === "failed" && bad.httpStatus === 502 && !JSON.stringify(bad).includes("RPCError"));

  console.log("the request: the operator's wrapper, its key, the token in the body");
  let seen: { url: string; init?: RequestInit } | null = null;
  const res = await reloginNotebookLm(endpoint, TOKEN, {
    fetchImpl: async (url, init) => {
      seen = { url, init };
      return new Response(JSON.stringify({ ok: true, notebooks: 1, persisted: true }), { status: 200 });
    },
  });
  const sent = seen as { url: string; init?: RequestInit } | null;
  const headers = (sent?.init?.headers ?? {}) as Record<string, string>;
  check("POST /v1/auth/bootstrap with the shared key", sent?.url === "https://nlm.example.test/v1/auth/bootstrap" && sent?.init?.method === "POST" && headers["X-API-Key"] === "shared-key");
  check("the token travels in the JSON body only", JSON.parse(String(sent?.init?.body)).oauth_token === TOKEN && !sent?.url.includes(TOKEN));
  check("…and the answer is classified", res.outcome === "ok");
  const down = await reloginNotebookLm(endpoint, TOKEN, { fetchImpl: async () => { throw new TypeError("fetch failed"); } });
  check("a network error is 'unreachable', never a throw", down.outcome === "unreachable");
  const hung = await reloginNotebookLm(endpoint, TOKEN, {
    timeoutMs: 30,
    fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }),
  });
  check("a hung wrapper times out as 'unreachable'", hung.outcome === "unreachable");
  const garbled = await reloginNotebookLm(endpoint, TOKEN, { fetchImpl: async () => new Response("<html>", { status: 500 }) });
  check("a non-JSON error page is a plain failure", garbled.outcome === "failed" && garbled.httpStatus === 500);

  console.log("the switch: email and replace travel only when switching; a 409 then means an un-updated wrapper");
  const bodies: Record<string, unknown>[] = [];
  const answer = (status: number, o: unknown) => async (_url: string, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(o), { status });
  };
  const switched = await reloginNotebookLm(endpoint, TOKEN, {
    email: " New.Owner@Example.Test ", replace: true,
    fetchImpl: answer(200, { ok: true, account: "new.owner@example.test", notebooks: 0, persisted: true }),
  });
  check("a switch sends the cleaned address and replace: true", JSON.stringify(bodies[0]) === JSON.stringify({ oauth_token: TOKEN, email: "new.owner@example.test", replace: true }));
  check("…and the ok outcome names the new account", switched.outcome === "ok" && switched.account === "new.owner@example.test");
  await reloginNotebookLm(endpoint, TOKEN, { email: "new.owner@example.test", fetchImpl: answer(200, { ok: true }) });
  await reloginNotebookLm(endpoint, TOKEN, { replace: true, email: "not an address", fetchImpl: answer(200, { ok: true }) });
  check("a renewal (an address without replace, or replace without a valid address) sends the token alone",
    bodies.slice(1).every((b) => JSON.stringify(b) === JSON.stringify({ oauth_token: TOKEN })), JSON.stringify(bodies.slice(1)));
  const ignored = await reloginNotebookLm(endpoint, TOKEN, {
    email: "new.owner@example.test", replace: true,
    fetchImpl: answer(409, { detail: "This service belongs to owner@example.test - sign in with that account." }),
  });
  check("a switch the wrapper answers with 409 (it ignored replace) is 'wrapper_outdated'", ignored.outcome === "wrapper_outdated");
  check("classifyRelogin: 409 while switching → wrapper_outdated, while renewing → account_mismatch",
    classifyRelogin(409, {}, { switching: true }).outcome === "wrapper_outdated" && classifyRelogin(409, {}).outcome === "account_mismatch");
  const shouty = classifyRelogin(200, { ok: true, account: "Owner@Example.TEST", notebooks: 1, persisted: true });
  const junk = classifyRelogin(200, { ok: true, account: "<img src=x>", notebooks: 1, persisted: true });
  check("an ok outcome carries the account cleaned, or none at all", shouty.outcome === "ok" && shouty.account === "owner@example.test"
    && junk.outcome === "ok" && !("account" in junk));

  console.log("addresses: one Google account, lower-cased; anything else refused");
  check("trimmed and lower-cased", cleanEmail("  Owner@Example.Test ") === "owner@example.test");
  check("no @, no dot in the domain, inner space, brackets, too long, not a string: refused",
    [cleanEmail("owner.example.test"), cleanEmail("owner@example"), cleanEmail("own er@example.test"), cleanEmail("<owner@example.test>"),
      cleanEmail(`${"x".repeat(250)}@example.test`), cleanEmail(42), cleanEmail(null)].every((v) => v === null));

  console.log(`the library version: older than ${NLM_LIBRARY_LATEST} (or unknown) is outdated`);
  check("unknown (null, undefined, empty, not a version) is outdated", [null, undefined, "", "unbekannt"].every((v) => isLibraryOutdated(v)));
  check("0.8.0 and 0.8.4 are outdated", isLibraryOutdated("0.8.0") && isLibraryOutdated("0.8.4"));
  check(`${NLM_LIBRARY_LATEST} itself, 0.8.10, 0.9 and 1.0.0 are not (numbers, not strings: 0.8.10 > 0.8.5)`,
    [NLM_LIBRARY_LATEST, "0.8.10", "0.9", "1.0.0", `v${NLM_LIBRARY_LATEST}`].every((v) => !isLibraryOutdated(v)));
  check("a pre-release of the current one is older, a post-release or local build is not",
    isLibraryOutdated(`${NLM_LIBRARY_LATEST}rc1`) && isLibraryOutdated(`${NLM_LIBRARY_LATEST}.dev0`)
    && !isLibraryOutdated(`${NLM_LIBRARY_LATEST}.post1`) && !isLibraryOutdated(`${NLM_LIBRARY_LATEST}+fork`));

  console.log("a signed-out wrapper: the old expired shape and Google's landing page since October 2026");
  const PROD_CSRF = JSON.stringify({ detail: "Failed to initialize NotebookLM client: CSRF token not found in HTML. Final URL: https://notebook.google.com/\nThis may indicate the page structure has changed." });
  check("the exact prod body of 2026-10 (notebooklm-py 0.8.0 on the landing page) reads as signed out", looksSignedOut(PROD_CSRF));
  check("…and the expired shape still does", looksSignedOut(JSON.stringify({ detail: "Authentication expired or invalid. Redirected to: https://accounts.google.com/v3/signin/x Run 'notebooklm login' to re-authenticate." })));
  check("a refused key or a plain 500 does not", !looksSignedOut(JSON.stringify({ detail: "Invalid API key" })) && !looksSignedOut("Internal Server Error"));

  console.log("the account card's read: /v1/auth/status, field by field; 'unpatched' on a 404, null when it cannot say");
  let asked: { url: string; init?: RequestInit } | null = null;
  const status = (o: unknown, code = 200) => async (url: string, init?: RequestInit) => { asked = { url, init }; return new Response(typeof o === "string" ? o : JSON.stringify(o), { status: code }); };
  const full = await wrapperAuthStatus(endpoint, status({ ok: true, account: "Owner@Example.Test", master_token: true, storage_state: true, revision: "r", library: "0.8.5", switch: true }));
  const seenStatus = asked as { url: string; init?: RequestInit } | null;
  check("GET /v1/auth/status with the shared key", seenStatus?.url === "https://nlm.example.test/v1/auth/status" && (seenStatus?.init?.headers as Record<string, string>)["X-API-Key"] === "shared-key");
  check("an updated wrapper: account, library, switch", JSON.stringify(full) === JSON.stringify({ account: "owner@example.test", library: "0.8.5", canSwitch: true }), JSON.stringify(full));
  const before = await wrapperAuthStatus(endpoint, status({ ok: true, account: "owner@example.test", master_token: true }));
  check("a wrapper with only the re-login patch: no library, no switch", JSON.stringify(before) === JSON.stringify({ account: "owner@example.test", library: null, canSwitch: false }));
  const odd = await wrapperAuthStatus(endpoint, status({ ok: true, account: "<script>", library: "0.8.5; rm -rf /", switch: "yes" }));
  const long = await wrapperAuthStatus(endpoint, status({ ok: true, account: null, library: `0.8.5${"a".repeat(40)}` }));
  check("nothing unvalidated passes: a non-address, a non-version, a non-boolean", JSON.stringify(odd) === JSON.stringify({ account: null, library: null, canSwitch: false })
    && typeof long === "object" && long?.library === null, JSON.stringify([odd, long]));
  check("a wrapper without the route (404, 405) is 'unpatched'",
    (await wrapperAuthStatus(endpoint, status({}, 404))) === "unpatched" && (await wrapperAuthStatus(endpoint, status({}, 405))) === "unpatched");
  const hungStatus = await wrapperAuthStatus(endpoint, (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
  }), 30);
  // 8.4 s: the slowest first call after a cold start (2026-10-15…11-01), 4.5 s: a full mint + list; 8 s turned a working login red.
  check("the probe outlasts a cold start plus a cookie re-mint, twice over", NLM_PROBE_TIMEOUT_MS >= 2 * (8_400 + 4_500), String(NLM_PROBE_TIMEOUT_MS));
  check("no answer — a timeout, a network error, a 5xx, a refusal, a non-JSON page — is null, not 'unpatched'", hungStatus === null
    && (await wrapperAuthStatus(endpoint, async () => { throw new TypeError("fetch failed"); })) === null
    && (await wrapperAuthStatus(endpoint, status({ detail: "x" }, 503))) === null && (await wrapperAuthStatus(endpoint, status({}, 403))) === null
    && (await wrapperAuthStatus(endpoint, status("<html>"))) === null);

  console.log("the card's fields (ownerCardFields): a verdict only when the wrapper said something about itself");
  const ADMIN = "Admin@Example.Test";
  const cold = ownerCardFields(null, { expired: false, refused: false, adminEmail: ADMIN });
  check("no answer (a cold start past the budget) → no version fields, no switch: unknown is not outdated",
    JSON.stringify(cold) === JSON.stringify({ account: null }), JSON.stringify(cold));
  const unpatched = ownerCardFields("unpatched", { expired: false, refused: false });
  check("a 404 → outdated, no version, no switch", unpatched.outdated === true && unpatched.library === null
    && unpatched.libraryLatest === NLM_LIBRARY_LATEST && unpatched.canSwitch === false, JSON.stringify(unpatched));
  const current = ownerCardFields({ account: "owner@example.test", library: NLM_LIBRARY_LATEST, canSwitch: true }, { expired: true, refused: false, adminEmail: ADMIN });
  check("an updated wrapper's answer → its account, current, can switch, no guess", JSON.stringify(current) === JSON.stringify({
    account: "owner@example.test", library: NLM_LIBRARY_LATEST, libraryLatest: NLM_LIBRARY_LATEST, outdated: false, canSwitch: true }), JSON.stringify(current));
  const old = ownerCardFields({ account: "owner@example.test", library: null, canSwitch: false }, { expired: false, refused: false });
  check("a wrapper with only the re-login patch → outdated", old.outdated === true && old.canSwitch === false);
  const guessed = ownerCardFields(null, { expired: true, refused: false, adminEmail: ADMIN });
  check("an expired login the wrapper did not name → the admin's address as a guess, never as the account",
    guessed.account === null && guessed.accountGuess === "admin@example.test" && !("outdated" in guessed), JSON.stringify(guessed));
  check("…and no guess while the login works", !("accountGuess" in ownerCardFields(null, { expired: false, refused: false, adminEmail: ADMIN })));
  const refused = ownerCardFields({ account: "owner@example.test", library: "0.8.0", canSwitch: false }, { expired: false, refused: true });
  check("a refused key → no version fields either", !("outdated" in refused) && !("libraryLatest" in refused) && !("canSwitch" in refused));

  console.log("the contract with the wrapper patch (scripts/patch-nlm-wrapper.sh)");
  const script = readFileSync(path.join(process.cwd(), "scripts", "patch-nlm-wrapper.sh"), "utf8");
  check("it serves both routes the app calls", script.includes('@app.post("/v1/auth/bootstrap")') && script.includes('@app.get("/v1/auth/status")'));
  check("it answers with the fields classifyRelogin reads", ["\"notebooks\"", "\"persisted\"", "\"reason\"", "\"account\"", "\"traffic_latest\""].every((f) => script.includes(f)));
  check("its printed rollback names the undo (--to-latest): a pinned service serves no re-login and no redeploy",
    script.includes("--to-revisions=") && script.includes("update-traffic notebooklm-api --to-latest"));
  check("its 409 says 'belongs to <account>', the phrase the app extracts", script.includes("This service belongs to {account}"));
  check("it only ever writes the two login variables", script.includes('"NOTEBOOKLM_MASTER_TOKEN_JSON": master.read_text') && script.includes('"NOTEBOOKLM_STORAGE_STATE_JSON": storage.read_text'));
  check("it refuses an app.py without the API-key middleware", script.includes("_enforce_api_key"));
  const pinned = /^NLM_PY_VERSION="([^"]+)"$/m.exec(script)?.[1];
  check(`it installs the notebooklm-py the card calls current (NLM_PY_VERSION = NLM_LIBRARY_LATEST = ${NLM_LIBRARY_LATEST})`, pinned === NLM_LIBRARY_LATEST, pinned);
  check("its status names the library and the switch, its bootstrap takes replace",
    script.includes('"library"') && script.includes('"switch"') && script.includes("replace: bool"));
}

main().then(
  () => {
    if (failures) { console.error(`\n${failures} NotebookLM re-login check(s) FAILED`); process.exit(1); }
    console.log("\nall NotebookLM re-login checks passed");
    process.exit(0);
  },
  (err) => { console.error(err); process.exit(1); },
);
