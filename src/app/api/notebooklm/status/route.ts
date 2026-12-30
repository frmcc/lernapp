export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { accessFor } from "@/lib/access/access";
import { nlmEndpointFor } from "@/lib/notebooklm/notebooklm-endpoint";
import { looksSignedOut, NLM_PROBE_TIMEOUT_MS, ownerCardFields, wrapperAuthStatus } from "@/lib/notebooklm/nlm-relogin";
import { isAdminEmail } from "@/lib/access/admin";

/**
 * Liveness + auth probe for the NotebookLM wrapper, behind the Settings pill.
 *
 * The wrapper (the owner's fork of gnh1201/notebooklm-rest-api on teng-lin/notebooklm-py)
 * has `/health` and, since scripts/patch-nlm-wrapper.sh, `/v1/auth/status` — but
 * neither proves the Google session works. So the probe is the cheapest real call,
 * `GET /v1/notebooks`, and the classification is done here from what comes back.
 * For the owner's account card (admins on the operator's service only) the route asks
 * `/v1/auth/status` in parallel: the account, the library version, whether it can
 * switch accounts.
 *
 * Why this route exists at all: the wrapper drives a private Google session
 * whose cookie expires, and the only symptom used to be podcasts silently not
 * appearing. `createNotebook()` failing is caught and logged in
 * quiz-generator.ts, the item saves with a null notebook URL, and the upload
 * reports success — so an expired cookie could (and did) go unnoticed for a
 * week. This turns that into a visible state.
 *
 * NOTHING from the wrapper is forwarded verbatim. Its auth error embeds a
 * Google sign-in redirect carrying query parameters, and the request carries
 * our shared key; the client gets a code from a fixed set, and the owner on top
 * validated addresses, a validated version string, flags and two numbers.
 */

type StatusCode =
  | "ok"
  | "auth_expired"
  | "forbidden"
  | "unreachable"
  | "unconfigured"
  | "error";

/** GET /v1/notebooks answers `{ok, items: [...]}` (src/lib/notebooklm/nlm-notebook-ops.ts › listNotebooks). */
function notebookCount(body: string): number | undefined {
  try {
    const items = (JSON.parse(body) as { items?: unknown } | null)?.items;
    return Array.isArray(items) ? items.length : undefined;
  } catch {
    return undefined;
  }
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // The grant, not the user's own on/off switch: someone who has switched the
  // briefs off still deserves to see that the wrapper behind them is healthy.
  const [user, config] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.user.id } }),
    prisma.appConfig.findUnique({ where: { userId: session.user.id } }),
  ]);
  if (!accessFor(user, config).notebookLmGranted) {
    return NextResponse.json({ error: "NotebookLM is not available on this account" }, { status: 403 });
  }

  /* Probe the service this user's podcasts would actually go to: their own
     wrapper if they configured one in Settings, otherwise the operator's.
     Probing the operator's on behalf of someone running their own would report
     a health that has nothing to do with them. */
  const endpoint = nlmEndpointFor(config);
  if (!endpoint) {
    return NextResponse.json({ status: "unconfigured" satisfies StatusCode, own: false });
  }
  const { base, key, own } = endpoint;
  // What the Settings form needs to render itself. The KEY is never included —
  // only whether one is stored.
  const shape = { own, url: own ? base : null, hasKey: !!key };
  // The owner's account card: admins only, and only for the operator's service —
  // nobody else is shown the account, the version or the re-login.
  const ownerView = !own && isAdminEmail(user?.email);
  const authAsked = ownerView ? wrapperAuthStatus(endpoint) : null;

  const ctrl = new AbortController();
  // Long enough for the wrapper's cold start (NLM_PROBE_TIMEOUT_MS): a timeout here reads as "Nicht erreichbar".
  const timer = setTimeout(() => ctrl.abort(), NLM_PROBE_TIMEOUT_MS);
  try {
    const headers = new Headers();
    if (key) headers.set("X-API-Key", key);

    const res = await fetch(`${base}/v1/notebooks`, { headers, signal: ctrl.signal });
    const body = await res.text().catch(() => "");

    let status: StatusCode;
    if (res.ok) {
      status = "ok";
    } else if (res.status === 401 || res.status === 403) {
      // The wrapper turned US away — our shared key is missing or stale. A
      // distinct state from the Google session having expired, and a totally
      // different fix, so it must not collapse into `auth_expired`.
      status = looksSignedOut(body) ? "auth_expired" : "forbidden";
    } else {
      status = looksSignedOut(body) ? "auth_expired" : "error";
    }

    // The HTTP status is safe to pass on (it is our own read of the response);
    // the body is not, so it stays here.
    if (status === "error") {
      console.error(`[notebooklm/status] unexpected ${res.status}: ${body.slice(0, 300)}`);
    }
    // The owner renews (or switches) the login from the account card and has to
    // sign in with the account the wrapper belongs to — ask the wrapper; on an
    // expired login the admin's own address comes as a guess, never as the account.
    // No answer or a refused key sends no version: the wrapper said nothing, which
    // is not the same as outdated (ownerCardFields).
    let owner: Record<string, unknown> = {};
    if (authAsked) {
      owner = {
        ...ownerCardFields(await authAsked, {
          expired: status === "auth_expired", refused: status === "forbidden", adminEmail: user?.email,
        }),
        ...(res.ok ? { notebooks: notebookCount(body) } : {}),
      };
    }
    return NextResponse.json({ status, ...shape, httpStatus: res.ok ? undefined : res.status, ...owner });
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    console.error("[notebooklm/status] probe failed:", err);
    // The probe failed, but /v1/auth/status may have answered: its read still counts.
    const auth = authAsked ? await authAsked : null;
    return NextResponse.json({
      status: "unreachable" satisfies StatusCode,
      ...shape,
      timedOut: aborted || undefined,
      ...(auth ? ownerCardFields(auth, { expired: false, refused: false }) : {}),
    });
  } finally {
    clearTimeout(timer);
  }
}
