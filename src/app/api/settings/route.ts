import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { calendarTokenFor } from "@/lib/reviews/calendar-token";
import { accessFor } from "@/lib/access/access";
import { isEffortEntry, parseStepModels } from "@/lib/llm/step-models";
import { geminiCliAllowedForUser } from "@/lib/llm/gemini-cli-agent";
import { isExactAboModel } from "@/lib/llm/gemini-cli-exact";
import { aboExtraModelIds } from "@/lib/llm/gemini-cli-exact-store";
import { GEMINI_CLI_MODELS } from "@/lib/llm/gemini-cli-models";
import { SELECTABLE_GEMINI_MODEL_IDS, SUBSCRIPTION_MODEL_UPGRADES } from "@/lib/llm/gemini-models";
import { DEFAULT_MODEL } from "@/lib/llm/model-resolution";
import { isMuseModel } from "@/lib/llm/muse-models";
import { forgetTeamModelConfig } from "@/lib/team/team-models";

async function getOrCreateConfig(userId: string) {
  return await prisma.appConfig.upsert({
    where: { userId },
    update: {},
    create: {
      userId,
      currentSemester: 1,
      modulePresets: "[]",
      language: "german",
      aiModel: DEFAULT_MODEL
    },
  });
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const config = await getOrCreateConfig(session.user.id);
    const user = await prisma.user.findUnique({ where: { id: session.user.id } });
    const parsedPresets = (() => {
      try {
        const p = JSON.parse(config.modulePresets);
        return Array.isArray(p) ? p : [];
      } catch { return []; }
    })();
    return NextResponse.json({
      currentSemester: config.currentSemester,
      modulePresets: parsedPresets,
      language: config.language,
      aiModel: config.aiModel,
      stepModels: parseStepModels(config.stepModels),
      logo: config.logo,
      showName: config.showName,
      apiToken: config.apiToken,
      // Read-only token for calendar feed URLs — safe to share (unlike apiToken,
      // it can't authorize generate/grade). Signed over the current version so a
      // "reset_calendar_token" bump revokes previously-shared URLs.
      calendarToken: calendarTokenFor(session.user.id, config.calendarTokenVersion),
      tokenBalance: user?.tokenBalance ?? 0,
      // Drives the Settings model picker — same grant the POST guard checks.
      canManageModels: accessFor(user, config).selfModels,
    });
  } catch (err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err));
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { action, presets, language, aiModel, stepModels, logo, showName, chemMode, notebookLmMode, notebookLmUrl, notebookLmKey } = body;
    const userId = session.user.id;
    const config = await getOrCreateConfig(userId); // ensure config exists
    const currentUser = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, plan: true } });
    const userAccess = accessFor(currentUser, config);
    // WHO MAY PICK MODELS: `selfModels` — the same grant the pipelines already
    // use to decide whose model columns are authoritative (VIP plan, the admin
    // per-user pin, or a subscription allowlist). Previously this was
    // admin-AND-wrapper, which tied a model choice to an unrelated proxy
    // feature and hid the picker from every non-admin whose columns the
    // pipeline was honouring anyway — the settings UI and the dispatcher
    // disagreed about who owns the choice. They now read the same flag.
    const canManageModels = userAccess.selfModels;

    if (action === "update_presets") {
      if (!Array.isArray(presets)) {
        return NextResponse.json({ error: "presets must be an array" }, { status: 400 });
      }
      // Bound the blob: string entries only, capped count and length. The UI
      // renders these as a string list, and unbounded/typed junk could bloat
      // the column or break rendering (React "Objects are not valid as a child").
      if (presets.length > 200 || !presets.every((p) => typeof p === "string" && p.length <= 200)) {
        return NextResponse.json({ error: "presets must be at most 200 strings of ≤200 chars" }, { status: 400 });
      }
      const updated = await prisma.appConfig.update({
        where: { userId },
        data: {
          modulePresets: JSON.stringify(presets),
        },
      });
      return NextResponse.json({
        currentSemester: updated.currentSemester,
        modulePresets: JSON.parse(updated.modulePresets),
        language: updated.language,
        aiModel: updated.aiModel
      });
    }

    if (action === "update_language") {
      const ALLOWED_LANGUAGES = ["german", "english"];
      if (!ALLOWED_LANGUAGES.includes(language)) {
        return NextResponse.json({ error: "Invalid language" }, { status: 400 });
      }
      const updated = await prisma.appConfig.update({
        where: { userId },
        data: {
          language: language,
        },
      });
      return NextResponse.json({
        currentSemester: updated.currentSemester,
        modulePresets: JSON.parse(updated.modulePresets),
        language: updated.language,
        aiModel: updated.aiModel
      });
    }

    if (action === "update_aimodel") {
      if (!canManageModels) {
        return NextResponse.json({ error: "Not allowed" }, { status: 403 });
      }
      const ALLOWED_MODELS = [...SELECTABLE_GEMINI_MODEL_IDS,
        // Subscription providers — selectable only by their allowlisted personal accounts.
        // The upgrade map's keys are accepted too: the picker no longer offers those
        // pinned ids, but a client still echoing a stored one back must not 400 (it
        // dispatches as its replacement anyway — SUBSCRIPTION_MODEL_UPGRADES).
        // …and the catalogue picks the owner switched on in /admin (gemini-cli-exact.ts).
        ...(await geminiCliAllowedForUser(session.user.id)
          ? [...GEMINI_CLI_MODELS.map((m) => m.id), ...Object.keys(SUBSCRIPTION_MODEL_UPGRADES), ...(await aboExtraModelIds())]
          : [])];
      // A Muse model is the admin's assignment (Contributor tier: Meta trains on the
      // data): re-saving the one this account already holds is fine, picking one is not.
      const keptMuse = isMuseModel(aiModel) && aiModel === config.aiModel;
      // A catalogue pick switched off again in /admin stays what this account runs until it picks another.
      const keptPick = isExactAboModel(aiModel) && aiModel === config.aiModel;
      if (!ALLOWED_MODELS.includes(aiModel) && !keptMuse && !keptPick) {
        return NextResponse.json({ error: "Invalid AI model" }, { status: 400 });
      }
      const updated = await prisma.appConfig.update({ where: { userId }, data: { aiModel } });
      return NextResponse.json({
        currentSemester: updated.currentSemester,
        modulePresets: JSON.parse(updated.modulePresets),
        language: updated.language,
        aiModel: updated.aiModel,
        stepModels: parseStepModels(updated.stepModels),
      });
    }

    if (action === "update_notebooklm_mode") {
      // ALL users: same shape as chemistry mode. Switching it OFF drops the
      // podcast-brief step from every future generation, which is why it is a
      // user setting and not an admin grant.
      if (typeof notebookLmMode !== "boolean") {
        return NextResponse.json({ error: "notebookLmMode must be a boolean" }, { status: 400 });
      }
      const updated = await prisma.appConfig.update({ where: { userId }, data: { notebookLmMode } });
      return NextResponse.json({
        currentSemester: updated.currentSemester,
        modulePresets: JSON.parse(updated.modulePresets),
        language: updated.language,
        notebookLmEnabled: accessFor(currentUser, updated).notebookLm,
      });
    }

    if (action === "update_notebooklm_endpoint") {
      // BRING YOUR OWN wrapper. Empty/absent url clears BOTH columns and puts
      // this account back on the operator's service — the default state.
      const rawUrl = typeof notebookLmUrl === "string" ? notebookLmUrl.trim() : "";
      const rawKey = typeof notebookLmKey === "string" ? notebookLmKey.trim() : "";

      if (!rawUrl) {
        const cleared = await prisma.appConfig.update({
          where: { userId },
          data: { notebookLmUrl: null, notebookLmKey: null },
        });
        return NextResponse.json({ own: false, hasKey: false, url: null, language: cleared.language });
      }

      // https only, and a real host. A wrapper reached over http would send the
      // shared key in clear; a malformed value would fail deep inside a
      // background worker where the user never sees the error.
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
      }
      if (parsed.protocol !== "https:") {
        return NextResponse.json({ error: "The wrapper URL must be https" }, { status: 400 });
      }

      const updated = await prisma.appConfig.update({
        where: { userId },
        data: {
          notebookLmUrl: parsed.origin,
          // A blank key while keeping the URL means "no key on my wrapper",
          // which is a legitimate (if unlocked) deployment — so it clears
          // rather than silently retaining the previous one.
          notebookLmKey: rawKey || null,
        },
      });
      // The key is NEVER echoed back — only whether one is stored.
      return NextResponse.json({
        own: true,
        url: updated.notebookLmUrl,
        hasKey: !!updated.notebookLmKey,
        language: updated.language,
      });
    }

    if (action === "update_chem_mode") {
      // ALL users: chemistry mode is a personal preference. An explicit
      // true/false wins over the grants in both directions (access.ts).
      if (typeof chemMode !== "boolean") {
        return NextResponse.json({ error: "chemMode must be a boolean" }, { status: 400 });
      }
      const updated = await prisma.appConfig.update({ where: { userId }, data: { chemMode } });
      return NextResponse.json({
        currentSemester: updated.currentSemester,
        modulePresets: JSON.parse(updated.modulePresets),
        language: updated.language,
        chem: accessFor(currentUser, updated).chem,
      });
    }

    if (action === "update_logo") {
      // Home-screen icon choice — a personal preference, available to ALL users.
      if (logo !== "glass" && logo !== "pink") {
        return NextResponse.json({ error: "Invalid logo" }, { status: 400 });
      }
      const updated = await prisma.appConfig.update({ where: { userId }, data: { logo } });
      return NextResponse.json({
        currentSemester: updated.currentSemester,
        modulePresets: JSON.parse(updated.modulePresets),
        language: updated.language,
        aiModel: updated.aiModel,
        logo: updated.logo,
      });
    }

    if (action === "update_show_name") {
      // Whether the sidebar's identity strip names the account — a display preference, ALL users.
      if (typeof showName !== "boolean") {
        return NextResponse.json({ error: "showName must be a boolean" }, { status: 400 });
      }
      const updated = await prisma.appConfig.update({ where: { userId }, data: { showName } });
      return NextResponse.json({ showName: updated.showName });
    }

    if (action === "update_step_models") {
      // ADMIN-only per-step model overrides: JSON map { "<step>": "<model>" }.
      // Only ticked steps with a valid model are kept; a step absent from the map
      // uses the default (aiModel).
      if (!canManageModels) {
        return NextResponse.json({ error: "Not allowed" }, { status: 403 });
      }
      if (typeof stepModels !== "object" || stepModels === null || Array.isArray(stepModels)) {
        return NextResponse.json({ error: "stepModels must be an object map" }, { status: 400 });
      }
      const ALLOWED_MODELS = [...SELECTABLE_GEMINI_MODEL_IDS,
        // Subscription providers — selectable only by their allowlisted personal accounts.
        // The upgrade map's keys are accepted too: the picker no longer offers those
        // pinned ids, but a client still echoing a stored one back must not 400 (it
        // dispatches as its replacement anyway — SUBSCRIPTION_MODEL_UPGRADES).
        // …and the catalogue picks the owner switched on in /admin (gemini-cli-exact.ts).
        ...(await geminiCliAllowedForUser(session.user.id)
          ? [...GEMINI_CLI_MODELS.map((m) => m.id), ...Object.keys(SUBSCRIPTION_MODEL_UPGRADES), ...(await aboExtraModelIds())]
          : [])];
      const entries = Object.entries(stepModels as Record<string, unknown>);
      if (entries.length > 200) {
        return NextResponse.json({ error: "too many steps" }, { status: 400 });
      }
      // The picker re-sends the WHOLE map on every change, so a step the admin put on
      // Muse would be silently dropped by the allowlist below — keep a Muse entry the
      // stored map already holds for that step (see update_aimodel).
      const stored = parseStepModels(config.stepModels);
      const clean: Record<string, string> = {};
      for (const [step, model] of entries) {
        if (typeof step !== "string" || typeof model !== "string") continue;
        // [owner, 2026-11-19] A thinking level (effort:step:… / effort:model:…, step-models.ts): its value is a
        // level, never a model. It only ever reaches the Abo — the dispatcher ignores it for every other model.
        if (isEffortEntry(step, model)) clean[step] = model;
        if (step.length > 60 || step.startsWith("effort:")) continue;
        // A stored Muse assignment or switched-off catalogue pick survives the re-send; neither can be newly picked.
        const kept = (isMuseModel(model) || isExactAboModel(model)) && stored[step] === model;
        if (ALLOWED_MODELS.includes(model) || kept) clean[step] = model;
      }
      const updated = await prisma.appConfig.update({ where: { userId }, data: { stepModels: JSON.stringify(clean) } });
      // [owner, 2026-11-06] A team role's pick (team:<role>) reaches this instance's next team slice, not after 5 min.
      forgetTeamModelConfig(userId);
      return NextResponse.json({
        currentSemester: updated.currentSemester,
        modulePresets: JSON.parse(updated.modulePresets),
        language: updated.language,
        aiModel: updated.aiModel,
        stepModels: parseStepModels(updated.stepModels),
      });
    }



    if (action === "new_semester") {
      const updated = await prisma.appConfig.update({
        where: { userId },
        data: {
          currentSemester: { increment: 1 },
          modulePresets: "[]",
        },
      });
      return NextResponse.json({
        currentSemester: updated.currentSemester,
        modulePresets: JSON.parse(updated.modulePresets),
        language: updated.language,
        aiModel: updated.aiModel
      });
    }

    if (action === "reset_semester") {
      const updated = await prisma.appConfig.update({
        where: { userId },
        data: {
          currentSemester: 1,
          modulePresets: "[]",
        },
      });
      return NextResponse.json({
        currentSemester: updated.currentSemester,
        modulePresets: JSON.parse(updated.modulePresets),
        language: updated.language,
        aiModel: updated.aiModel
      });
    }



    if (action === "generate_api_token") {
      const newToken = `srs_${crypto.randomUUID().replace(/-/g, "")}`;
      const updated = await prisma.appConfig.update({
        where: { userId },
        data: { apiToken: newToken },
      });
      return NextResponse.json({
        currentSemester: updated.currentSemester,
        modulePresets: JSON.parse(updated.modulePresets),
        language: updated.language,
        aiModel: updated.aiModel,
        apiToken: updated.apiToken
      });
    }

    if (action === "reset_calendar_token") {
      // Revoke every previously-shared calendar feed URL by bumping the version
      // the token is signed over, and hand back a fresh URL token.
      const updated = await prisma.appConfig.update({
        where: { userId },
        data: { calendarTokenVersion: { increment: 1 } },
      });
      return NextResponse.json({
        calendarToken: calendarTokenFor(userId, updated.calendarTokenVersion),
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err));
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
