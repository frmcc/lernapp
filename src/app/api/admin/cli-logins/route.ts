import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { isAdminEmail } from "@/lib/access/admin";
import { prisma } from "@/lib/db";
import {
  BUILTIN_LOGIN_ID,
  builtinCliLogin,
  clearGeminiCliLoginBench,
  invalidateGeminiCliLoginCache,
  normalizeCliToken,
  normalizeLoginEmail,
  sealCliToken,
  type GeminiCliLogin,
} from "@/lib/llm/gemini-cli-logins";
import {
  assignGeminiCliLogin,
  deleteGeminiCliLogin,
  loadGeminiCliLogin,
  recordGeminiCliLoginOutcome,
  setBuiltinCliLoginRemoved,
} from "@/lib/llm/gemini-cli-logins-store";
import { geminiCliLoginsView } from "@/lib/llm/gemini-cli-logins-view";
import { geminiCliBuiltinSource } from "@/lib/llm/gemini-cli-agent";
import { checkGeminiCliLogin } from "@/lib/llm/gemini-cli-check";
import { kickOrigin, resumeAfterAiSetup } from "@/lib/team/team-kick";
import { deliverGeminiCliLoginCode, geminiCliLoginFlowStatus, runGeminiCliLoginFlow } from "@/lib/llm/gemini-cli-login-flow";

// Owner-only: the Google logins modules take turns on (src/lib/llm/gemini-cli-logins.ts), signed in from
// Settings › „KI“. Gated by ADMIN_EMAILS, like every admin/* route. Work that waited for a login starts with it
// (src/lib/team/team-kick.ts › resumeAfterAiSetup).
//
// Tokens go IN and never come back OUT: every response is the token-free view
// the panel renders, never a row. `start_login` mints one on the server
// instead (gemini-cli-login-flow.ts) — the browser only ever sees Google's URL.
//
// [P9i2, SK-11] „Token manuell ersetzen“, „Aktivieren“/„Pausieren“, „Wiederherstellen“
// end a quota bench past 5 min on this instance (clearGeminiCliLoginBench): the
// owner says the login works again, so it need not sit out its named reset.

/** The login flow holds a request open for up to three minutes (the flow's own
 *  ceiling); Cloud Run allows an hour. */
export const maxDuration = 300;

const view = () => geminiCliLoginsView(geminiCliBuiltinSource());
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** The "Für Konto" choice of a request: an existing app account's id, or null
 *  for the shared pool. Undefined = the field is not a string and not null. */
async function ownerFromBody(raw: unknown): Promise<string | null | undefined> {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string") return undefined;
  const user = await prisma.user.findUnique({ where: { id: raw }, select: { id: true } });
  return user ? user.id : undefined;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email || !isAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { user } = session;
  const origin = kickOrigin(req.headers);
  const resume = () => resumeAfterAiSetup(user.id, origin).catch((err) => console.error("[admin/cli-logins] waiting work not resumed:", err));

  try {
    const body = await req.json();
    const action = body?.action;
    const id = typeof body?.id === "string" ? body.id : "";

    if (action === "start_login") {
      const ownerUserId = await ownerFromBody(body.forUserId);
      if (ownerUserId === undefined) return fail("Unbekanntes Konto.", 404);
      // NDJSON, one event per line (the app's streaming convention): url →
      // exchanging → done|failed, then the refreshed view. Closing the tab
      // aborts the flow, which kills agy and deletes its HOME.
      const encoder = new TextEncoder();
      const abort = new AbortController();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const push = (obj: unknown) => {
            try { controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`)); } catch { /* reader gone */ }
          };
          runGeminiCliLoginFlow(push, abort.signal, { ownerUserId })
            .catch((err: unknown) => push({ event: "failed", flowId: null, error: `Anmeldung fehlgeschlagen: ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}` }))
            .then(async () => {
              push({ event: "view", view: await view() });
              await resume();
              try { controller.close(); } catch { /* already closed */ }
            });
        },
        cancel() {
          abort.abort();
        },
      });
      return new Response(stream, {
        headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
      });
    }

    if (action === "deliver_code") {
      const flowId = typeof body.flowId === "string" ? body.flowId : "";
      if (!flowId) return fail("flowId fehlt.");
      const result = await deliverGeminiCliLoginCode(flowId, typeof body.code === "string" ? body.code : "");
      return NextResponse.json(result, { status: result.ok ? 200 : 409 });
    }

    if (action === "login_status") {
      const flowId = typeof body.flowId === "string" ? body.flowId : "";
      const row = flowId ? await geminiCliLoginFlowStatus(flowId) : null;
      if (!row) return fail("Unbekannte Anmeldung.", 404);
      return NextResponse.json({ ...row, view: await view() });
    }

    if (action === "add") {
      const email = normalizeLoginEmail(body.email);
      if (!email) return fail("Bitte die E-Mail-Adresse des Google-Kontos angeben.");
      // The server login's own address is welcome: its row supersedes the env
      // token (gemini-cli-logins.ts › supersedesBuiltin) — renewal without a deploy.
      if (await prisma.geminiCliLogin.findUnique({ where: { email }, select: { id: true } })) {
        return fail("Für dieses Konto ist schon ein Login hinterlegt — dort „Token ersetzen“ benutzen.", 409);
      }
      const token = normalizeCliToken(typeof body.token === "string" ? body.token : "");
      if (!token.ok) return fail(token.reason);
      const ownerUserId = await ownerFromBody(body.forUserId);
      if (ownerUserId === undefined) return fail("Unbekanntes Konto.", 404);
      await prisma.geminiCliLogin.create({ data: { email, tokenEnc: sealCliToken(token.token), ownerUserId } });
    } else if (action === "assign") {
      // Reserve a login (or the server login, id "builtin" — kept while it is
      // removed or superseded, for a restore) for one app account, or return
      // it to the shared pool with userId null.
      const ownerUserId = await ownerFromBody(body.userId);
      if (ownerUserId === undefined) return fail("Unbekanntes Konto.", 404);
      if (!id) return fail("Login fehlt.");
      if (!(await assignGeminiCliLogin(id, ownerUserId))) return fail("Unbekannter Login.", 404);
    } else if (action === "replace_token") {
      const token = normalizeCliToken(typeof body.token === "string" ? body.token : "");
      if (!token.ok) return fail(token.reason);
      const updated = await prisma.geminiCliLogin.updateMany({
        where: { id },
        // A new token starts clean: the old one's errors say nothing about it.
        data: { tokenEnc: sealCliToken(token.token), lastOkAt: null, lastErrorAt: null, lastError: null },
      });
      if (!updated.count) return fail("Unbekannter Login.", 404);
      clearGeminiCliLoginBench(id);
    } else if (action === "set_enabled") {
      if (typeof body.enabled !== "boolean") return fail("enabled fehlt.");
      const updated = await prisma.geminiCliLogin.updateMany({ where: { id }, data: { enabled: body.enabled } });
      if (!updated.count) return fail("Unbekannter Login.", 404);
      clearGeminiCliLoginBench(id);
    } else if (action === "delete") {
      // A row with the server login's address removes that account entirely:
      // the env token stays off too (gemini-cli-logins-store.ts › deleteGeminiCliLogin).
      if (!(await deleteGeminiCliLogin(id))) return fail("Unbekannter Login.", 404);
    } else if (action === "remove_builtin" || action === "restore_builtin") {
      // "Entfernen" / "Wiederherstellen" on the server login; its reservation stays.
      await setBuiltinCliLoginRemoved(action === "remove_builtin");
      if (action === "restore_builtin") clearGeminiCliLoginBench(BUILTIN_LOGIN_ID);
    } else if (action === "check") {
      let login: GeminiCliLogin | null;
      try {
        login = id === BUILTIN_LOGIN_ID ? builtinCliLogin() : await loadGeminiCliLogin(id);
      } catch {
        return NextResponse.json({
          check: { id, ok: false, detail: "Das gespeicherte Token lässt sich nicht entschlüsseln (NEXTAUTH_SECRET geändert?) — „Token ersetzen“." },
          view: await view(),
        });
      }
      if (!login) return fail("Unbekannter Login.", 404);
      const result = await checkGeminiCliLogin(login);
      // Only a check that actually ran says anything about the login: a busy
      // gate or a machine that cannot test it (macOS) must not paint it red.
      if (!result.busy && !result.untestable) {
        await recordGeminiCliLoginOutcome(login, result.ok ? null : result.detail, { used: false });
      }
      return NextResponse.json({ check: { id, ...result }, view: await view() });
    } else {
      return fail("Unbekannte Aktion.");
    }

    invalidateGeminiCliLoginCache();
    if (action !== "delete" && action !== "remove_builtin") after(resume);
    return NextResponse.json({ view: await view() });
  } catch (err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err));
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
