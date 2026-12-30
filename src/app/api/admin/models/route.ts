import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { isAdminEmail } from "@/lib/access/admin";
import { isEffortEntry, parseStepModels } from "@/lib/llm/step-models";
import { exactAgyId } from "@/lib/llm/gemini-cli-exact";
import { SELECTABLE_GEMINI_MODEL_IDS, SUBSCRIPTION_MODEL_UPGRADES } from "@/lib/llm/gemini-models";
import { GEMINI_CLI_MODELS } from "@/lib/llm/gemini-cli-models";
import { MUSE_MODELS } from "@/lib/llm/muse-models";
import { USER_GRANTS } from "@/lib/access/plans";
import { grantFlagWrite, type GrantFlagName } from "@/lib/access/admin-grants";
import { forgetTeamModelConfig } from "@/lib/team/team-models";

// Owner-only: set the model each Gemini step uses, either for every non-VIP user
// (the global default) or pinned to an individual user. Gated by ADMIN_EMAILS.

// gemini-cli-* = the owner's subscription provider. Admin-only surface, and
// the dispatch gate additionally restricts execution to allowlisted accounts.
const ALLOWED_MODELS = [
  ...SELECTABLE_GEMINI_MODEL_IDS,
  ...GEMINI_CLI_MODELS.map((m) => m.id),
  // Pinned Abo ids the picker retired: still accepted so a stored value can be
  // re-submitted, and dispatched as their replacement (SUBSCRIPTION_MODEL_UPGRADES).
  ...Object.keys(SUBSCRIPTION_MODEL_UPGRADES),
  // Muse (Meta Model API, Contributor tier): assignable HERE only — Settings keeps
  // an assignment but cannot create one (src/lib/llm/muse-models.ts).
  ...MUSE_MODELS.map((m) => m.id),
];
const GLOBAL_ID = "global";
/** The grant columns set_user_flag may write: exactly the toggles the admin row renders
 *  (src/lib/access/plans.ts › USER_GRANTS), so the two lists cannot drift. */
const FLAGS: readonly GrantFlagName[] = USER_GRANTS.map((g) => g.flag);

/** A model the owner may assign: a built-in id, or any well-formed Gemini-Abo catalogue pick
 *  (src/lib/llm/gemini-cli-exact.ts) — switched on in /admin › „Modelle“ or still stored on an account after
 *  it was switched off there. Owner-only surface; a pick agy does not list fails as a model at dispatch. */
const allowedModel = (model: unknown): model is string =>
  typeof model === "string" && (ALLOWED_MODELS.includes(model) || exactAgyId(model) !== null);

/** Validate + strip a stepModels map to known steps/models (mirrors settings); an account's
 *  thinking levels (effort:… entries, src/lib/llm/step-models.ts) pass through as they are. */
function cleanStepModels(input: unknown): Record<string, string> | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length > 200) return null;
  const clean: Record<string, string> = {};
  for (const [step, model] of entries) {
    if (typeof step !== "string" || typeof model !== "string") continue;
    if (isEffortEntry(step, model) || (step.length <= 60 && !step.startsWith("effort:") && allowedModel(model))) clean[step] = model;
  }
  return clean;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email || !isAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { action, aiModel, stepModels, userId, override } = body;

    if (action === "set_global_nonvip") {
      if (!allowedModel(aiModel)) {
        return NextResponse.json({ error: "Invalid model" }, { status: 400 });
      }
      const clean = cleanStepModels(stepModels);
      if (clean === null) {
        return NextResponse.json({ error: "Invalid stepModels" }, { status: 400 });
      }
      const updated = await prisma.globalConfig.upsert({
        where: { id: GLOBAL_ID },
        update: { nonVipAiModel: aiModel, nonVipStepModels: JSON.stringify(clean) },
        create: { id: GLOBAL_ID, nonVipAiModel: aiModel, nonVipStepModels: JSON.stringify(clean) },
      });
      // Every account without models of its own reads the globals: this instance's next team slice runs the pick, not after 5 min.
      forgetTeamModelConfig();
      return NextResponse.json({
        nonVipAiModel: updated.nonVipAiModel,
        nonVipStepModels: parseStepModels(updated.nonVipStepModels),
      });
    }

    if (action === "set_user_models") {
      if (typeof userId !== "string" || !userId) {
        return NextResponse.json({ error: "Missing userId" }, { status: 400 });
      }
      if (!allowedModel(aiModel)) {
        return NextResponse.json({ error: "Invalid model" }, { status: 400 });
      }
      const clean = cleanStepModels(stepModels);
      if (clean === null) {
        return NextResponse.json({ error: "Invalid stepModels" }, { status: 400 });
      }
      const modelOverride = override === true;
      // Ensure the user exists (and has an AppConfig row) before writing.
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) {
        return NextResponse.json({ error: "Unknown user" }, { status: 404 });
      }
      const updated = await prisma.appConfig.upsert({
        where: { userId },
        update: { aiModel, stepModels: JSON.stringify(clean), modelOverride },
        create: {
          userId,
          currentSemester: 1,
          modulePresets: "[]",
          language: "german",
          aiModel,
          stepModels: JSON.stringify(clean),
          modelOverride,
        },
      });
      // The account's pick (a team role's `team:<role>` too) reaches this instance's next team slice, not after 5 min.
      forgetTeamModelConfig(userId);
      return NextResponse.json({
        userId,
        aiModel: updated.aiModel,
        stepModels: parseStepModels(updated.stepModels),
        modelOverride: updated.modelOverride,
      });
    }

    if (action === "set_user_profile") {
      // Didactic study profile: "universal" (default) or "psych". Admin-only
      // assignment — the user-facing Settings never exposes this.
      if (typeof userId !== "string" || !userId) {
        return NextResponse.json({ error: "Missing userId" }, { status: 400 });
      }
      const profile = body.profile;
      if (profile !== "universal" && profile !== "psych") {
        return NextResponse.json({ error: "Invalid profile" }, { status: 400 });
      }
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) {
        return NextResponse.json({ error: "Unknown user" }, { status: 404 });
      }
      const updated = await prisma.appConfig.upsert({
        where: { userId },
        update: { studyProfile: profile },
        create: { userId, currentSemester: 1, modulePresets: "[]", language: "german", studyProfile: profile },
      });
      return NextResponse.json({ userId, studyProfile: updated.studyProfile });
    }

    if (action === "set_concept_engine") {
      // Konzept-Lernen engine: "ladder" (the resolver's value for a legacy account) or
      // "team" (the agent team, docs/concepts-team.md). Switching the concepts grant ON
      // already writes "team" (set_user_flag below); the admin row calls this only for
      // „Auf Team umstellen“ on a legacy ladder account. Not a grant flag: the resolver
      // runs "team" only while the concepts grant is on (src/lib/access/access.ts).
      if (typeof userId !== "string" || !userId) {
        return NextResponse.json({ error: "Missing userId" }, { status: 400 });
      }
      const engine: unknown = body.engine;
      if (engine !== "ladder" && engine !== "team") {
        return NextResponse.json({ error: "Invalid engine" }, { status: 400 });
      }
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) {
        return NextResponse.json({ error: "Unknown user" }, { status: 404 });
      }
      const updated = await prisma.appConfig.upsert({
        where: { userId },
        update: { conceptEngine: engine },
        create: { userId, currentSemester: 1, modulePresets: "[]", language: "german", conceptEngine: engine },
      });
      return NextResponse.json({ userId, conceptEngine: updated.conceptEngine });
    }

    if (action === "set_user_plan") {
      // `plan` now means ONLY whether usage is billed (src/lib/access/plans.ts).
      // Feature grants live in the per-user *Override columns and are set
      // through set_user_flag — this action never touches them.
      if (typeof userId !== "string" || !userId) {
        return NextResponse.json({ error: "Missing userId" }, { status: 400 });
      }
      const plan = body.plan;
      if (plan !== "standard" && plan !== "personal") {
        return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
      }
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) {
        return NextResponse.json({ error: "Unknown user" }, { status: 404 });
      }
      await prisma.user.update({ where: { id: userId }, data: { plan } });
      return NextResponse.json({ userId, plan });
    }

    if (action === "set_user_flag") {
      // Per-user feature grant (one USER_GRANTS toggle). Effective enablement is env
      // allowlist OR this flag (src/lib/access/access.ts), so the owner can switch a
      // feature on for anyone without a redeploy. Konzept-Lernen ON also writes
      // conceptEngine "team" in the same upsert (src/lib/access/admin-grants.ts ›
      // grantFlagWrite): one switch, on = the team engine, off = one quiz per lecture.
      if (typeof userId !== "string" || !userId) {
        return NextResponse.json({ error: "Missing userId" }, { status: 400 });
      }
      const flag: unknown = body.flag;
      const value = body.value;
      const flagName = FLAGS.find((f) => f === flag);
      if (!flagName || typeof value !== "boolean") {
        return NextResponse.json({ error: "Invalid flag" }, { status: 400 });
      }
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) {
        return NextResponse.json({ error: "Unknown user" }, { status: 404 });
      }
      const data = grantFlagWrite(flagName, value);
      await prisma.appConfig.upsert({
        where: { userId },
        update: data,
        create: { userId, currentSemester: 1, modulePresets: "[]", language: "german", ...data },
      });
      return NextResponse.json({ userId, flag, value, ...data });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err));
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
