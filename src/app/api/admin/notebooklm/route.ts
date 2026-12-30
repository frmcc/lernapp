import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { isAdminEmail } from "@/lib/access/admin";
import { prisma } from "@/lib/db";
import { wakeAuthPaused } from "@/lib/concepts/concept-notebook-store";
import { nlmEndpointFor } from "@/lib/notebooklm/notebooklm-endpoint";
import { cleanEmail, cleanOauthToken, reloginNotebookLm } from "@/lib/notebooklm/nlm-relogin";
import { sweepConceptNotebooks } from "@/lib/quiz/concept-nlm-sweep";
import { AUTH_TEXTS } from "@/lib/quiz/concept-nlm-text";

// Owner-only: renew the NotebookLM wrapper's Google login from Settings, or switch it to
// another Google account (src/lib/notebooklm/nlm-relogin.ts). Gated by ADMIN_EMAILS, like
// every admin/* route. Body: {action: "relogin", oauthToken, email?, replace?} — `replace`
// (the switch) needs the new account's address; without it the token renews the same one.
//
// The single-use oauth_token goes to the operator's wrapper and nowhere else — never
// logged, never stored here, never echoed back. The answer is a code from a fixed set
// (reloginNotebookLm), not the wrapper's text.

/** Exchange, cookie mint, notebook check and the wrapper's own Cloud Run write. */
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email || !isAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body: { action?: unknown; oauthToken?: unknown; email?: unknown; replace?: unknown } | null = await req.json().catch(() => null);
  if (body?.action !== "relogin") {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  const token = cleanOauthToken(body.oauthToken);
  if (!token) {
    return NextResponse.json({ error: "That does not look like an oauth_token.", field: "oauthToken" }, { status: 400 });
  }
  const replace = body.replace === true;
  const email = cleanEmail(body.email);
  if (replace && !email) {
    return NextResponse.json({ error: "Switching needs the new account's e-mail address.", field: "email" }, { status: 400 });
  }
  // The operator's service only: someone running their own wrapper renews it there.
  const userId = session.user.id;
  const config = await prisma.appConfig.findUnique({
    where: { userId },
    select: { notebookLmUrl: true, notebookLmKey: true },
  });
  const endpoint = nlmEndpointFor(config);
  if (!endpoint || endpoint.own) {
    return NextResponse.json({ error: "No operator NotebookLM service to renew." }, { status: 409 });
  }
  const result = await reloginNotebookLm(endpoint, token, replace ? { email, replace } : {});
  if (result.outcome === "ok") {
    // The Konzept videos a sign-in failure paused wait no longer (every operator account),
    // and his own sweep starts them — the instance that took the login serves on it at once;
    // the others' run on their next Bibliothek visit or the drain tick.
    const woke = await wakeAuthPaused(AUTH_TEXTS).catch((err) => {
      console.error("[admin/notebooklm] waking the paused rows failed:", err);
      return 0;
    });
    if (woke) console.log(`[admin/notebooklm] ${woke} paused NotebookLM row(s) due again`);
    after(() => sweepConceptNotebooks(userId));
  }
  return NextResponse.json(result);
}
