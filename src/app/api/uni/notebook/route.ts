export const dynamic = "force-dynamic";
// One upload per file, each fetched from the portal and pushed into NotebookLM
// — a seventeen-file folder is minutes, not seconds.
export const maxDuration = 900;

import { NextRequest, NextResponse, after } from "next/server";
import { prisma } from "@/lib/db";
import { uniGate } from "@/lib/uni/uni-gate";
import { notebookLmGrantedForUser } from "@/lib/access/notebooklm-access";
import { buildNotebook, resolveOrgTarget, resolveTarget, type NotebookScope, type OrgSource } from "@/lib/uni/uni-notebook";
import { hallOrgSources } from "@/lib/concepts/lecture-hall-shelves";
import { berlinParts } from "@/lib/uni/uni-schedule";
import { EVENT_LOOKBACK_MS, EVENT_TAKE, ORG_SCOPE_KEY } from "@/lib/uni/uni-portal-rows";

/** The drawer „Organisatorisches“ as the panel shows it: the same rows and the same Stundenplan window as /api/uni/data. */
async function orgSources(userId: string): Promise<OrgSource[]> {
  const [events, materials] = await Promise.all([
    prisma.uniEvent.findMany({
      where: { userId, start: { gte: new Date(Date.now() - EVENT_LOOKBACK_MS) } },
      orderBy: { start: "asc" },
      take: EVENT_TAKE,
      select: { id: true, uid: true, start: true, end: true, title: true, location: true, description: true },
    }),
    prisma.uniMaterial.findMany({
      where: { userId },
      orderBy: [{ folderName: "asc" }, { firstSeenAt: "desc" }, { did: "desc" }],
      take: 2000,
      select: { did: true, title: true, folderName: true, subfolder: true, filename: true, dateText: true, isNew: true, sizeMb: true, fileType: true, linkUrl: true, gone: true },
    }),
  ]);
  const schedule = events.map((e) => ({ ...e, start: e.start.toISOString(), end: e.end?.toISOString() ?? null }));
  return hallOrgSources(materials, schedule, berlinParts(Date.now()).dayKey);
}

/**
 * "Make a NotebookLM notebook out of this folder / this PDF / everything
 * organisational" (scope "org": the Materialien drawer „Organisatorisches“ in
 * one notebook — its files are worked out here, never taken from the client).
 *
 * Answers 202 immediately and does the work in `after()` — the same shape as
 * /api/podcast/generate, and the panel is already polling /api/uni/data every
 * minute, so the button watches the row rather than a job endpoint.
 *
 * TWO grants, both required: uniPortal (whose material this is) and the
 * NotebookLM grant (whose Google account the notebook lands in). His NotebookLM
 * switch is not asked: it turns off only what runs by itself, and this is his
 * press (owner, 2026-11-25).
 */
export async function POST(req: NextRequest) {
  const gate = await uniGate();
  if ("error" in gate) return gate.error;
  const de = gate.language !== "english";

  if (!(await notebookLmGrantedForUser(gate.userId))) {
    return NextResponse.json(
      { error: de ? "NotebookLM ist für dieses Konto nicht freigeschaltet" : "NotebookLM is not unlocked for this account" },
      { status: 403 },
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const scope: NotebookScope = body.scope === "material" ? "material" : body.scope === "org" ? "org" : "folder";
    const scopeKey = scope === "org" ? ORG_SCOPE_KEY : typeof body.scopeKey === "string" ? body.scopeKey.trim() : "";
    if (!scopeKey || scopeKey.length > 300) {
      return NextResponse.json({ error: "Invalid scopeKey" }, { status: 400 });
    }

    const target = scope === "org"
      ? await resolveOrgTarget(gate.userId, await orgSources(gate.userId), de ? "Organisatorisches" : "Organisational")
      : await resolveTarget(gate.userId, scope, scopeKey);
    if (!target) {
      return NextResponse.json(
        { error: de ? "Hier gibt es keine Dateien, aus denen ein Notebook entstehen könnte" : "There are no files here to build a notebook from" },
        { status: 400 },
      );
    }

    const existing = await prisma.uniNotebook.findUnique({
      where: { userId_scope_scopeKey: { userId: gate.userId, scope, scopeKey } },
      select: { id: true, status: true, sourceSignature: true, updatedAt: true },
    });

    // A run already under way: say so instead of starting a second one. The
    // 20-minute window is the same stale-job idea the podcast route uses — a
    // container that died mid-run must not block the button forever.
    if (existing?.status === "pending" && Date.now() - existing.updatedAt.getTime() < 20 * 60_000) {
      return NextResponse.json({ started: false, reason: de ? "Wird bereits erstellt" : "Already being created" }, { status: 409 });
    }
    // Nothing has changed and a notebook already exists — hand back the link
    // rather than making a duplicate of the same sources.
    if (existing?.status === "ready" && existing.sourceSignature === target.signature) {
      return NextResponse.json({ started: false, reason: de ? "Notebook ist aktuell" : "Notebook is up to date" }, { status: 409 });
    }

    // The unique key means a re-run REPLACES the row: the previous notebook
    // stays in the Google account (never deleted — it may hold the owner's own
    // notes by now), it simply stops being the one this folder points at.
    const row = await prisma.uniNotebook.upsert({
      where: { userId_scope_scopeKey: { userId: gate.userId, scope, scopeKey } },
      update: {
        title: target.title, status: "pending", error: null, notebookId: null, notebookUrl: null,
        sourceSignature: target.signature, sourceCount: 0, completedAt: null, createdAt: new Date(),
      },
      create: {
        userId: gate.userId, scope, scopeKey, title: target.title,
        sourceSignature: target.signature, status: "pending",
      },
      select: { id: true },
    });

    after(async () => {
      await buildNotebook(gate.userId, target, row.id);
    });

    // `total` > `sources`: NotebookLM's per-notebook limit cut the oldest (`NLM_MAX_SOURCES`).
    return NextResponse.json({ started: true, sources: target.dids.length, total: target.total }, { status: 202 });
  } catch (err) {
    console.error("[uni/notebook] failed:", err);
    return NextResponse.json({ error: de ? "Notebook konnte nicht gestartet werden" : "Could not start the notebook" }, { status: 500 });
  }
}
