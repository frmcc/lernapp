import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { isAdminEmail } from "@/lib/access/admin";
import { checkCodexLogin } from "@/lib/llm/codex-dispatch";
import { codexLoginView, removeCodexLogin } from "@/lib/llm/codex-login";
import { cancelCodexLogin, codexLoginFlow, startCodexLogin } from "@/lib/llm/codex-login-flow";
import { forgetSubscriptionPair } from "@/lib/llm/subscription-pair";
import { kickOrigin, resumeAfterAiSetup } from "@/lib/team/team-kick";
import { forgetTeamModelConfig } from "@/lib/team/team-models";

// Owner-only (ADMIN_EMAILS): the ChatGPT account of Settings › „KI“ (src/lib/llm/codex-login.ts).
//   GET                    → { login, flow }: is an account signed in, and the sign-in under way
//   { action: "start" }    → begin a sign-in; answers with OpenAI's address and the one-time code to enter there
//   { action: "cancel" }   → end it
//   { action: "check" }    → one short real call
//   { action: "remove" }   → delete the stored sign-in
// The sign-in itself runs on the server and ends whether or not anyone asks; the page looks with GET. Tokens never leave
// the server: every answer says only whose account it is. Work that waited for an account starts with it.

async function owner(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  return session?.user?.id && isAdminEmail(session.user.email) ? session.user.id : null;
}

const answer = async (more: object = {}) => NextResponse.json({ login: await codexLoginView(), flow: codexLoginFlow(), ...more });

export async function GET() {
  if (!(await owner())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return answer();
}

export async function POST(req: NextRequest) {
  const userId = await owner();
  if (!userId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body: { action?: unknown } | null = await req.json().catch(() => null);
  switch (body?.action) {
    case "start": {
      const origin = kickOrigin(req.headers);
      await startCodexLogin(() => resumeAfterAiSetup(userId, origin));
      return answer();
    }
    case "cancel":
      cancelCodexLogin();
      return answer();
    case "check":
      return answer({ check: await checkCodexLogin() });
    case "remove":
      cancelCodexLogin();
      await removeCodexLogin();
      forgetSubscriptionPair(userId);
      forgetTeamModelConfig(userId);
      return answer();
    default:
      return NextResponse.json({ error: "unknown_action" }, { status: 400 });
  }
}
