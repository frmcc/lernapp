export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { parseProjectFields } from "@/lib/concepts/concept-project";
import { createProject, deleteProject, fetchProjects, updateProject, type ProjectWrite } from "@/lib/concepts/concept-project-store";

const NO_STORE = { "Cache-Control": "private, no-store" };
const SHAPE = "Expected {action: \"create\", title, task?, parentSubject?, dueDate?: yyyy-mm-dd | null, minutes?}, {action: \"update\", id, …the same fields, status?: \"active\" | \"done\"} or {action: \"delete\", id}";

/**
 * His Referat projects under the team engine (owner, 2026-11-30; docs/concepts-project.md):
 *
 *   GET                                  → {projects, modules}: each project with its sources and its own day
 *   POST {action:"create", title, …}     → 201 {ok: true, id}; 409 {error:"exists"|"max"}
 *   POST {action:"update", id, …}        → {ok: true, id}; any of title, task, parentSubject, dueDate, minutes, status
 *   POST {action:"delete", id}           → {ok: true, id}; 409 {error:"has_sources"} while it has a source
 *
 * A project is a module of its own (`src/lib/concepts/concept-project-scope.ts`): its sources are uploaded through
 * `/api/concepts/upload` with `projectId`, its Runden start through `/api/concepts/runde` by their key. This route writes
 * the project row only — no memory row, no date, no run, so it kicks nothing.
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), tenant-scoped; a body of another
 * shape 400.
 */
async function gate(): Promise<{ userId: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
  return { userId };
}

export async function GET() {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  try {
    return NextResponse.json(await fetchProjects(g.userId, new Date()), { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/projects] read failed:", err);
    return NextResponse.json({ error: "Failed to read the projects" }, { status: 500 });
  }
}

const answer = (r: ProjectWrite, created = false) =>
  (r.ok ? NextResponse.json({ ok: true, id: r.id }, { status: created ? 201 : 200, headers: NO_STORE }) : NextResponse.json({ error: r.error }, { status: r.status }));

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action, id = typeof body?.id === "string" ? body.id : "";
  try {
    if (action === "create") {
      const fields = parseProjectFields(body, false);
      if (!fields?.title) return NextResponse.json({ error: SHAPE }, { status: 400 });
      return answer(await createProject(g.userId, { ...fields, title: fields.title }), true);
    }
    if (action === "update" && id) {
      const fields = parseProjectFields(body, true), status = body?.status;
      if (!fields || (status !== undefined && status !== "active" && status !== "done")) return NextResponse.json({ error: SHAPE }, { status: 400 });
      return answer(await updateProject(g.userId, id, { ...fields, ...(status ? { status } : {}) }));
    }
    if (action === "delete" && id) return answer(await deleteProject(g.userId, id));
    return NextResponse.json({ error: SHAPE }, { status: 400 });
  } catch (err) {
    console.error("[concepts/projects] write failed:", err);
    return NextResponse.json({ error: "Failed to save the project" }, { status: 500 });
  }
}
