import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { isAdminEmail } from "@/lib/access/admin";
import { geminiCliAllowedForUser, geminiCliConfigured } from "@/lib/llm/gemini-cli-agent";
import { readGeminiCliCatalogue, testGeminiCliModel } from "@/lib/llm/gemini-cli-check";
import { exactAgyId, isAgyEffort, takesAboEffort, withAboEffort } from "@/lib/llm/gemini-cli-exact";
import { aboModelPicks, setAboModel, setModelHidden } from "@/lib/llm/gemini-cli-exact-store";
import { geminiCliLoginPool } from "@/lib/llm/gemini-cli-logins";
import { GEMINI_CLI_MODELS } from "@/lib/llm/gemini-cli-models";

// Owner-only: /admin › „Modelle“ (its model list) — Antigravity's live model list, which of its models the pickers
// offer (src/lib/llm/gemini-cli-exact.ts: no deploy for a new model), and one test call on a model.
// Gated by ADMIN_EMAILS, like every admin/* route.
//   { action: "catalogue" }                         → the list as the admin's first free login gives it
//   { action: "set", id, label, efforts, on }       → switch one listed model on or off
//   { action: "hide", id, hidden }                  → hide a built-in model from every picker, or offer it again
//   { action: "test", model, effort? }              → one short Abo call on a picker model, at a level

/** A test call queues for its login and then runs: far below Cloud Run's hour either way. */
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email || !session.user.id || !isAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const userId = session.user.id;

  try {
    const body = await req.json();
    const action: unknown = body?.action;

    if (action === "catalogue") {
      // The admin's own pool, as a call of his would rotate over it: the list that decides what HE can pick.
      const logins = await geminiCliLoginPool(geminiCliConfigured(), userId);
      return NextResponse.json({ catalogue: await readGeminiCliCatalogue(logins), picks: await aboModelPicks() });
    }

    if (action === "set") {
      if (typeof body.on !== "boolean") return NextResponse.json({ error: "on fehlt." }, { status: 400 });
      const written = await setAboModel({ id: body.id, label: body.label, efforts: body.efforts }, body.on);
      if (!written.ok) return NextResponse.json({ error: written.reason }, { status: 400 });
      return NextResponse.json({ picks: written.picks, hidden: written.hidden });
    }

    if (action === "hide") {
      // A built-in model (the floating Abo ids, the API's, Muse) out of every picker, or back in.
      if (typeof body.hidden !== "boolean") return NextResponse.json({ error: "hidden fehlt." }, { status: 400 });
      const written = await setModelHidden(body.id, body.hidden);
      if (!written.ok) return NextResponse.json({ error: written.reason }, { status: 400 });
      return NextResponse.json({ picks: written.picks, hidden: written.hidden });
    }

    if (action === "test") {
      const model: unknown = body.model;
      // A picker model only: one of the floating ids, or a well-formed catalogue pick.
      const known = typeof model === "string" && (GEMINI_CLI_MODELS.some((m) => m.id === model) || exactAgyId(model) !== null);
      if (!known || !takesAboEffort(model)) return NextResponse.json({ error: "Unbekanntes Modell." }, { status: 400 });
      if (body.effort !== undefined && body.effort !== "" && !isAgyEffort(body.effort)) {
        return NextResponse.json({ error: "Unbekannte Denkstufe." }, { status: 400 });
      }
      // Root rule 2: the Abo serves an account only through the subscription gate — the owner's too.
      if (!(await geminiCliAllowedForUser(userId))) {
        return NextResponse.json({ error: "Das Gemini-Abo ist für dieses Konto nicht freigeschaltet." }, { status: 403 });
      }
      return NextResponse.json({ test: await testGeminiCliModel(withAboEffort(model, body.effort), userId) });
    }

    return NextResponse.json({ error: "Unbekannte Aktion." }, { status: 400 });
  } catch (err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err));
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
