// Konzept-Lernen × NotebookLM (owner, 2026-10-28; docs/concepts-notebooklm.md): the ConceptNotebook rows — armed when a
// team upload closes (one video per Kern concept with his switch on, `concept-team-runs.ts › settleRun`), by his presses
// (a lecture's port, a lecture's Kern videos, one concept's video, „nochmal“: `manual`); read for the Bibliothek; claimed by lease for the sweep (`src/lib/quiz/concept-nlm-sweep.ts`,
// the only caller of NotebookLM). No network and no model call here; no transaction (root rule 5); every query scoped by
// userId but `wakeAuthPaused` (the operator's accounts, after a re-login); IN lists flat (`src/lib/db.ts › readOrParts`
// is for row-sized ORs, none here).
/*
 * The rows are the work queue: `pending` (due when `notBefore` has passed) → a sweep claims it (`leaseUntil`, a compare-and-set)
 * and creates the notebook, uploads the PDF(s) and, for a video, starts the Video Overview → `rendering` → polled until `ready`
 * or `error`. A claim owns its row until `leaseUntil`: every worker write is a compare-and-set on that exact Date
 * (`writeClaimed`), so a sweep that outlived its lease writes nothing; `renewClaim` pushes it forward (the same CAS) before
 * a step that must not run twice. A row's `createdAt` is its last arm (create, „nochmal“, a re-port): the queue's order and
 * the sweep's 3-day give-up count from it. Notebooks are never deleted here. A ready video's file is then brought into
 * the app's storage under the same lease (`claimFetches`; `videoFile`): what the Bibliothek's „Video“ button plays.
 */
// SECTIONS (grep "^// §"): §1 Policy and gate · §2 Arming · §3 His actions · §4 The read · §5 The worker's claims
import type { ConceptNotebook, Prisma } from "@prisma/client";
import { readProjectModules } from "@/lib/concepts/concept-project-scope";
import { isForeignKeyViolation, isUniqueViolation, prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { unitNameKey } from "@/lib/concepts/concept-reader-join";
import { moduleKeyOf } from "@/lib/concepts/library-sync";
import { nlmEndpointForUser } from "@/lib/notebooklm/notebooklm-endpoint";
import { autoVideosOn, awaitsFile, fetchDue, fetchPending, mayRun } from "@/lib/concepts/concept-notebook-auto";
import {
  BRIEF_KINDS,
  MEDIA_KINDS,
  NOTEBOOK_POLL_FAST_MS,
  NOTEBOOK_POLL_MS,
  briefFormatOf,
  type ConceptNotebookActionResult, type ConceptNotebookView, type ConceptNotebooksResponse, type LectureBriefs, type NotebookArmReason, type NotebookStatus,
} from "@/lib/concepts/concept-notebook-contract";

// §1 Policy and gate

export const NOTEBOOK_POLICY = {
  concurrency: 3,              // kickoffs in flight per user across processes (`kickoffsInFlight`; bounded: one Google account)
  leaseMs: 20 * 60_000,        // a claim owns a row this long (from the claim or its last `renewClaim`)
  pollEveryMs: 60_000,         // a rendering row is polled at most this often
  checkBatch: 12, kickBatch: 40,
  maxAttempts: 3, retryMs: 15 * 60_000,
  quotaDeferMs: 5 * 3_600_000, // NotebookLM's usage budget refreshes in 5-hour windows
  authDeferMs: 3_600_000,
  renderGiveUpMs: 3 * 3_600_000, missLimit: 5, staleAfterMs: 3 * 86_400_000,
  titleMax: 100,
} as const;

/** The grants: the NotebookLM grant (his switch rules only the automatic videos: `concept-notebook-auto.ts`),
 *  access.concepts && access.conceptEngine === "team"; false on any error. */
export async function notebookAccess(userId: string): Promise<boolean> {
  try {
    const access = await accessForUser(userId);
    return access.notebookLmGranted && access.concepts && access.conceptEngine === "team";
  } catch {
    return false;
  }
}

/** A NotebookLM service to send to: his own wrapper from Settings, else the operator's NOTEBOOKLM_API_URL (blank in
 *  dev-local unless DEV_LOCAL_REAL_NOTEBOOKLM=1). A database read only, no call. */
export async function notebookService(userId: string): Promise<boolean> {
  return (await nlmEndpointForUser(userId)) !== null;
}

/** What the upload's arming needs: the grants with his switch on, and a service — without one no row could ever be made,
 *  so none is queued. */
export async function notebookGate(userId: string): Promise<boolean> {
  return (await autoVideosOn(userId)) && (await notebookService(userId));
}

const STATUSES: readonly NotebookStatus[] = ["pending", "rendering", "ready", "error", "cancelled"];
const statusOf = (raw: string): NotebookStatus => STATUSES.find((s) => s === raw) ?? "error";
/** The rows „nochmal“ and a re-port queue again: failed, or stopped by „Warteschlange abbrechen“. */
const STOPPED: string[] = ["error", "cancelled"];
/** NotebookLM needs a title per create; over titleMax it is cut with "…" (never trimmed or reworded below it). */
const titleOf = (title: string): string => (title.length > NOTEBOOK_POLICY.titleMax ? `${title.slice(0, NOTEBOOK_POLICY.titleMax - 1)}…` : title);
const handleNumber = (handle: string): number => { const m = /\d+/.exec(handle); return m ? Number(m[0]) : Number.MAX_SAFE_INTEGER; };
/** "Already there" (a parallel arm won the unique key) or "gone meanwhile" (the lecture was deleted): not an error. */
const isRace = (err: unknown): boolean => isUniqueViolation(err) || isForeignKeyViolation(err);
/** Lease free: never claimed, released, or run out. */
export const leaseFree = (now: Date): Prisma.ConceptNotebookWhereInput => ({ OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] });
/** A pending row is due once its deferral has passed. */
export const dueNow = (now: Date): Prisma.ConceptNotebookWhereInput => ({ OR: [{ notBefore: null }, { notBefore: { lte: now } }] });
/** [2026-11-29] A brief is claimable only once its direction is stored (`concept-lecture-brief.ts`): NotebookLM never
 *  makes a brief without one. Every other kind passes. */
export const directed: Prisma.ConceptNotebookWhereInput = { OR: [{ kind: { notIn: BRIEF_KINDS } }, { instructions: { not: null } }] };
/** A rendering row is due a poll when never polled or polled at least pollEveryMs ago. */
export const pollDue = (now: Date): Prisma.ConceptNotebookWhereInput =>
  ({ OR: [{ checkedAt: null }, { checkedAt: { lte: new Date(now.getTime() - NOTEBOOK_POLICY.pollEveryMs) } }] });

// §2 Arming

const LECTURE_SELECT = { id: true, title: true, semester: true, subjectMain: true } as const;
type LectureRef = { id: string; title: string; semester: number; subjectMain: string };

/**
 * The videos of these lectures (all of one user): every Kern concept not merged away (owner 2026-11-25: „only the KERN
 * Konzepte for each lecture“), or with `pick` exactly those concepts whatever their tier; most important first (Kern, then
 * emphasis, then K2 before K10) and created in that order, one row each (`manual` = his press), so the sweep (oldest first)
 * starts the most important and a quota cut hits the least important. Per concept: a row for it already → skipped; a row of the same lecture
 * with its name key whose concept is gone or merged (a rebuild) → re-pointed to it; a video of another lecture of the same
 * module with its name key → skipped (a repeat, that video covers it); else a pending row titled „{concept} — {lecture}“
 * (unique per create: two parallel creates with one title fail in NotebookLM). `dryRun` writes nothing and names the
 * lectures a press would create at least one row for (`makeable`), each judged alone: a planned row holds no name key.
 */
async function armVideos(
  userId: string, lectures: LectureRef[], now: Date, dryRun = false, opts: { manual?: boolean; pick?: string[] } = {},
): Promise<{ created: number; t1: number; makeable: Set<string> }> {
  const byId = new Map(lectures.map((l) => [l.id, l]));
  const ids = [...byId.keys()];
  const makeable = new Set<string>();
  if (!ids.length) return { created: 0, t1: 0, makeable };
  const concepts = await prisma.concept.findMany({
    where: { userId, lectureId: { in: ids }, mergedIntoId: null, ...(opts.pick ? { id: { in: opts.pick } } : { kern: true }) },
    select: { id: true, lectureId: true, name: true, handle: true, kern: true, emphasis: true },
  });
  if (!concepts.length) return { created: 0, t1: 0, makeable };
  concepts.sort((a, b) => Number(b.kern) - Number(a.kern) || b.emphasis - a.emphasis
    || handleNumber(a.handle) - handleNumber(b.handle) || a.handle.localeCompare(b.handle) || (a.id < b.id ? -1 : 1));

  const own = await prisma.conceptNotebook.findMany({
    where: { userId, kind: "video", lectureId: { in: ids } },
    select: { id: true, lectureId: true, conceptId: true, conceptKey: true },
  });
  const rowConceptIds = [...new Set(own.map((r) => r.conceptId).filter(Boolean))];
  const alive = new Set(rowConceptIds.length
    ? (await prisma.concept.findMany({ where: { userId, id: { in: rowConceptIds }, mergedIntoId: null }, select: { id: true } })).map((c) => c.id)
    : []);
  // flat IN lists over the modules' semesters and names (a superset: `holders` keys each row by its exact module)
  const semesters = [...new Set(lectures.map((l) => l.semester))];
  const subjects = [...new Set(lectures.map((l) => l.subjectMain))];
  const others = await prisma.conceptNotebook.findMany({
    where: { userId, kind: "video", lectureId: { notIn: ids }, conceptKey: { not: "" }, lecture: { semester: { in: semesters }, subjectMain: { in: subjects } } },
    select: { lectureId: true, conceptKey: true, lecture: { select: { semester: true, subjectMain: true } } },
  });

  /** module → name key → the lectures holding a video row with it. */
  const holders = new Map<string, Map<string, Set<string>>>();
  const hold = (moduleKey: string, key: string, lectureId: string) => {
    if (!key) return;
    const keys = holders.get(moduleKey) ?? new Map<string, Set<string>>();
    holders.set(moduleKey, keys);
    keys.set(key, (keys.get(key) ?? new Set<string>()).add(lectureId));
  };
  for (const r of others) hold(moduleKeyOf(r.lecture), r.conceptKey, r.lectureId);
  for (const r of own) hold(moduleKeyOf(byId.get(r.lectureId)!), r.conceptKey, r.lectureId);
  const covered = new Set(own.map((r) => r.conceptId));
  const orphans = own.filter((r) => !r.conceptId || !alive.has(r.conceptId));

  let created = 0;
  for (const c of concepts) {
    if (covered.has(c.id)) continue;
    const lecture = byId.get(c.lectureId)!;
    const key = unitNameKey(c.name);
    const at = orphans.findIndex((r) => key && r.lectureId === c.lectureId && r.conceptKey === key);
    if (at >= 0) {
      const [orphan] = orphans.splice(at, 1);
      try {
        if (!dryRun) await prisma.conceptNotebook.updateMany({ where: { id: orphan.id, userId, conceptId: orphan.conceptId }, data: { conceptId: c.id } });
      } catch (err) {
        if (!isRace(err)) throw err;
      }
      covered.add(c.id);
      continue;
    }
    const lectureIds = key ? holders.get(moduleKeyOf(lecture))?.get(key) : undefined;
    if (lectureIds && [...lectureIds].some((id) => id !== c.lectureId)) continue;
    if (dryRun) { makeable.add(c.lectureId); covered.add(c.id); continue; }
    try {
      await prisma.conceptNotebook.create({
        data: {
          userId, lectureId: c.lectureId, kind: "video", conceptId: c.id, conceptKey: key, title: titleOf(`${c.name} — ${lecture.title}`),
          status: "pending", manual: !!opts.manual, createdAt: new Date(now.getTime() + created),
        },
      });
      created++;
    } catch (err) {
      if (!isRace(err)) throw err;
    }
    covered.add(c.id);
    hold(moduleKeyOf(lecture), key, c.lectureId);
  }
  return { created, t1: concepts.length, makeable };
}

/**
 * settleRun's hook: run.kind "upload" and final done|degraded only; gate (his switch on); arms the Kern videos of the
 * lectures with uploadId === run.id. NEVER throws (catch + console.error), returns rows created.
 */
export async function armUploadVideos(run: { id: string; userId: string; kind: string }, final: string): Promise<number> {
  if (run.kind !== "upload" || (final !== "done" && final !== "degraded")) return 0;
  try {
    if (!(await notebookGate(run.userId))) return 0;
    const all = await prisma.conceptLecture.findMany({
      where: { userId: run.userId, uploadId: run.id }, select: LECTURE_SELECT, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    // [owner, 2026-11-30] a Referat project's sources get no video by themselves (docs/concepts-project.md)
    const projects = await readProjectModules(run.userId);
    const lectures = projects.size ? all.filter((l) => !projects.has(moduleKeyOf(l))) : all;
    const { created } = await armVideos(run.userId, lectures, new Date());
    if (created) console.log(`[concept-notebook] upload ${run.id}: ${created} Kern video(s) armed`);
    return created;
  } catch (err) {
    console.error(`[concept-notebook] arming the Kern videos of upload ${run.id} failed:`, err);
    return 0;
  }
}

/** „Kern-Videos erstellen“ on a lecture without videos (his press): its own lecture only; no Kern → no_kern; all there →
 *  up_to_date. */
export async function armLectureVideos(userId: string, lectureId: string): Promise<ConceptNotebookActionResult> {
  const lecture = await prisma.conceptLecture.findFirst({ where: { id: lectureId, userId }, select: LECTURE_SELECT });
  if (!lecture) return { armed: 0, reason: "not_found" };
  const { created, t1 } = await armVideos(userId, [lecture], new Date(), false, { manual: true });
  if (created) return { armed: created };
  return { armed: 0, reason: t1 ? "up_to_date" : "no_kern" };
}

/** „Video erstellen“ on one concept's card (his press, any tier): his concept, not merged away, of a ready lecture → one
 *  row; a row for it already, or another lecture's video in the module with its name → up_to_date; else not_found. */
export async function armConceptVideo(userId: string, conceptId: string): Promise<ConceptNotebookActionResult> {
  const concept = await prisma.concept.findFirst({ where: { id: conceptId, userId, mergedIntoId: null }, select: { lectureId: true } });
  const lecture = concept
    ? await prisma.conceptLecture.findFirst({ where: { id: concept.lectureId, userId, status: "ready" }, select: LECTURE_SELECT })
    : null;
  if (!lecture) return { armed: 0, reason: "not_found" };
  const { created } = await armVideos(userId, [lecture], new Date(), false, { manual: true, pick: [conceptId] });
  return created ? { armed: created } : { armed: 0, reason: "up_to_date" };
}

// §3 His actions

/**
 * The Bibliothek's port: one notebook per lecture (his own only), titled exactly like it. ready → up_to_date; pending or
 * rendering → in_progress; error or cancelled → pending again with a fresh count and age (its notebook and step kept, so
 * the sweep resumes); none → created, in the order given. Nothing armed: the most specific reason of the unarmed lectures
 * (in_progress > up_to_date > not_found).
 */
export async function armLectureNotebooks(userId: string, lectureIds: string[]): Promise<ConceptNotebookActionResult> {
  const ids = [...new Set(lectureIds)];
  const lectures = ids.length
    ? await prisma.conceptLecture.findMany({ where: { userId, id: { in: ids } }, select: { id: true, title: true } })
    : [];
  const byId = new Map(lectures.map((l) => [l.id, l]));
  const rows = new Map((lectures.length
    ? await prisma.conceptNotebook.findMany({ where: { userId, kind: "lecture", lectureId: { in: [...byId.keys()] } }, select: { id: true, lectureId: true, status: true } })
    : []).map((r) => [r.lectureId, r]));
  const now = new Date();
  const reasons = new Set<NotebookArmReason>();
  let armed = 0;
  for (const id of ids) {
    const lecture = byId.get(id);
    if (!lecture) { reasons.add("not_found"); continue; }
    const row = rows.get(id);
    if (row) {
      const status = statusOf(row.status);
      if (status === "ready") reasons.add("up_to_date");
      else if (!STOPPED.includes(status)) reasons.add("in_progress");
      else {
        const res = await prisma.conceptNotebook.updateMany({
          where: { id: row.id, userId, status: { in: STOPPED } },
          data: { status: "pending", manual: true, attempts: 0, misses: 0, error: null, notBefore: null, createdAt: new Date(now.getTime() + armed) },
        });
        if (res.count) armed++;
        else reasons.add("in_progress");
      }
      continue;
    }
    try {
      await prisma.conceptNotebook.create({
        data: {
          userId, lectureId: id, kind: "lecture", conceptId: "", conceptKey: "", title: titleOf(lecture.title), status: "pending",
          manual: true, createdAt: new Date(now.getTime() + armed),
        },
      });
      armed++;
    } catch (err) {
      if (isUniqueViolation(err)) reasons.add("in_progress");
      else if (isForeignKeyViolation(err)) reasons.add("not_found");
      else throw err;
    }
  }
  if (armed) return { armed };
  const reason = (["in_progress", "up_to_date", "not_found"] as const).find((r) => reasons.has(r)) ?? "not_found";
  return { armed: 0, reason };
}

/**
 * „nochmal“ on a failed or cancelled row (his own, status error|cancelled) → pending with a fresh count and age (createdAt
 * now: it queues as a new request and the sweep's give-up counts from here); a video or a brief whose PDF is in already
 * (step "uploaded") also forgets its task, so the sweep generates again in the same notebook (a brief keeps its stored
 * direction; one without gets a new call: the route's `concept-lecture-brief.ts › ensureBriefDesigns`). A row at "creating" keeps
 * `startedAt` (its first create attempt): the sweep's adoption of a notebook that create left behind counts from there.
 * False otherwise.
 */
export async function retryNotebook(userId: string, id: string): Promise<boolean> {
  const row = await prisma.conceptNotebook.findFirst({ where: { id, userId, status: { in: STOPPED } }, select: { kind: true, step: true } });
  if (!row) return false;
  const regenerate = MEDIA_KINDS.includes(row.kind) && row.step === "uploaded";
  const res = await prisma.conceptNotebook.updateMany({
    where: { id, userId, status: { in: STOPPED }, step: row.step },
    data: {
      status: "pending", manual: true, attempts: 0, misses: 0, error: null, notBefore: null, createdAt: new Date(),
      ...(regenerate ? { taskId: null, startedAt: null } : {}),
    },
  });
  return res.count === 1;
}

/**
 * „Warteschlange abbrechen“ on a module card: every row of these lectures (his own) not started yet — pending, its lease
 * free — becomes `cancelled`, both kinds. One updateMany on the claim's own conditions, so a parallel claim and this cancel
 * each take a row or leave it; a kickoff under way (a live lease) and a video NotebookLM renders already finish. The
 * sweep never claims a cancelled row, an upload never re-arms one (a row covers its concept: `armVideos`), „nochmal“ or a
 * re-port queues it again. No transaction (root rule 5). Returns how many rows stopped.
 */
export async function cancelWaiting(userId: string, lectureIds: string[], now: Date = new Date()): Promise<number> {
  const ids = [...new Set(lectureIds)];
  if (!ids.length) return 0;
  const res = await prisma.conceptNotebook.updateMany({
    where: { userId, lectureId: { in: ids }, status: "pending", AND: [leaseFree(now)] },
    data: { status: "cancelled", notBefore: null, error: null, leaseUntil: null },
  });
  return res.count;
}

/**
 * „Abgebrochene neu starten“ on a module card: every cancelled row of these lectures (his own) → pending, as „nochmal“
 * makes one (counters cleared, `createdAt` now, a video at step "uploaded" forgets its task). Two updateMany, no
 * transaction. Returns how many rows queue again.
 */
export async function resumeCancelled(userId: string, lectureIds: string[], now: Date = new Date()): Promise<number> {
  const ids = [...new Set(lectureIds)];
  if (!ids.length) return 0;
  const where: Prisma.ConceptNotebookWhereInput = { userId, lectureId: { in: ids }, status: "cancelled" };
  const data: Prisma.ConceptNotebookUpdateManyMutationInput = { status: "pending", manual: true, attempts: 0, misses: 0, error: null, notBefore: null, createdAt: now };
  const regenerated = await prisma.conceptNotebook.updateMany({ where: { ...where, kind: { in: MEDIA_KINDS }, step: "uploaded" }, data: { ...data, taskId: null, startedAt: null } });
  const rest = await prisma.conceptNotebook.updateMany({ where, data });
  return regenerated.count + rest.count;
}

/**
 * The owner renewed (or switched) the operator's NotebookLM sign-in (api/admin/notebooklm): every row a sign-in failure
 * deferred is due again at once instead of waiting out its hour — pending, `notBefore` still ahead, its error one of
 * `authTexts` (the sweep's wordings, `src/lib/quiz/concept-nlm-text.ts › AUTH_TEXTS`, handed in: this domain may not
 * import that one). The one write here across users, limited to accounts on the operator's service (no own wrapper
 * URL) — the only ones that sign-in serves. One updateMany, no transaction; a lease is left alone (its holder's CAS
 * writes win). Returns how many rows woke.
 */
export async function wakeAuthPaused(authTexts: readonly string[], now: Date = new Date()): Promise<number> {
  if (!authTexts.length) return 0;
  const res = await prisma.conceptNotebook.updateMany({
    where: {
      status: "pending", notBefore: { gt: now }, error: { in: [...authTexts] },
      user: { OR: [{ appConfig: { is: null } }, { appConfig: { is: { OR: [{ notebookLmUrl: null }, { notebookLmUrl: "" }] } } }] },
    },
    data: { notBefore: null, error: null },
  });
  return res.count;
}

// §4 The read

const OPEN_RUN = ["queued", "running", "parked"];

/**
 * Every row of the user as the Bibliothek sees it: lectureId → its lecture notebook, conceptId → its video, lectureId →
 * its briefs by format (`briefs`, only when he has one; `designing` while a brief's direction is still written). `makeVideos`:
 * his ready lectures without a video of their own on which „Kern-Videos erstellen“ would create one now (`armVideos`' dry
 * run, each lecture judged alone). `pollMs` is the fast one while a LECTURE notebook's kickoff is due or under way (ready
 * seconds after the press; a video's kickoff only ends in a render of minutes), the slow one while any row is pending or
 * rendering or a finished video's file is being fetched (`watch` on its view once it is stored; `fetch` "asked" while one
 * he pressed „Video ansehen“ on is on its way — the fast poll then —, "failed" after a try that did not work), and also
 * while one of his upload runs is open or closed less than two polls ago: its Kern videos are armed at the close
 * (`concept-team-runs.ts › settleRun`), after the upload's stream has ended.
 */
export async function readNotebooks(userId: string, now: Date = new Date()): Promise<ConceptNotebooksResponse> {
  const rows = await prisma.conceptNotebook.findMany({
    where: { userId },
    select: {
      id: true, kind: true, lectureId: true, conceptId: true, title: true, status: true, notebookUrl: true, error: true, notBefore: true,
      leaseUntil: true, sourceCount: true, updatedAt: true, videoFile: true, notebookId: true, fetchAsked: true, fetchAfter: true, instructions: true,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const lectures: Record<string, ConceptNotebookView> = {};
  const videos: Record<string, ConceptNotebookView> = {};
  const briefs: Record<string, LectureBriefs> = {};
  const withVideo = new Set<string>();
  let busy = false;
  let kicking = false;
  for (const r of rows) {
    const video = r.kind === "video";
    if (video && !r.conceptId) continue;
    const brief = briefFormatOf(r.kind);
    /** a row whose notebook ends in a file the app stores and plays */
    const media = video || !!brief;
    const status = statusOf(r.status);
    if (status === "pending" || status === "rendering") busy = true;
    if (status === "pending" && !media && !(r.notBefore && r.notBefore > now)) kicking = true;
    // a brief whose direction the team still writes: a call of seconds, then the sweep starts it (the fast poll)
    const designing = !!brief && status === "pending" && r.instructions === null;
    if (designing) kicking = true;
    // a ready video without its file: being fetched for his press (or now), or the last try failed (the player says so)
    const fileState = media && status === "ready" && !r.videoFile && r.notebookId
      ? (r.fetchAsked || (r.leaseUntil && r.leaseUntil > now) ? "asked" : r.fetchAfter ? "failed" : null) : null;
    if (fileState === "asked") kicking = true;
    const view: ConceptNotebookView = {
      id: r.id, kind: video ? "video" : brief ? (r.kind as "brief_video" | "brief_audio") : "lecture", lectureId: r.lectureId, conceptId: video ? r.conceptId : null, title: r.title, status,
      url: r.notebookUrl ?? null, error: r.error ?? null,
      deferredUntil: status === "pending" && r.notBefore && r.notBefore > now ? r.notBefore.toISOString() : null,
      ...(status === "pending" && r.leaseUntil && r.leaseUntil > now ? { started: true } : {}),
      ...(designing ? { designing: true } : {}),
      ...(media && status === "ready" && r.videoFile ? { watch: true } : {}),
      ...(fileState ? { fetch: fileState } : {}),
      sourceCount: r.sourceCount, updatedAt: r.updatedAt.toISOString(),
    };
    if (video) { videos[r.conceptId] = view; withVideo.add(r.lectureId); }
    else if (brief) (briefs[r.lectureId] ??= {})[brief] = view;
    else lectures[r.lectureId] = view;
  }
  const bare = await prisma.conceptLecture.findMany({
    where: { userId, status: "ready", ...(withVideo.size ? { id: { notIn: [...withVideo] } } : {}) },
    select: LECTURE_SELECT, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const { makeable } = await armVideos(userId, bare, now, true);
  // a finished video whose file the sweep fetches now: the chip turns into the watch button without a reload (with no
  // service the sweep fetches nothing: no poll for a file that cannot come)
  if (!busy) busy = (await notebookService(userId)) && (await fetchPending(userId, now));
  const uploading = !busy && (await prisma.conceptRun.count({
    where: { userId, kind: "upload", OR: [{ status: { in: OPEN_RUN } }, { completedAt: { gte: new Date(now.getTime() - 2 * NOTEBOOK_POLL_MS) } }] },
  })) > 0;
  return {
    lectures, videos, makeVideos: bare.filter((l) => makeable.has(l.id)).map((l) => l.id),
    // only when he has a brief: an account without one reads exactly as before
    ...(Object.keys(briefs).length ? { briefs } : {}),
    pollMs: kicking ? NOTEBOOK_POLL_FAST_MS : busy || uploading ? NOTEBOOK_POLL_MS : null,
  };
}

/**
 * True when a sweep has work now: a due pending row it may start (notBefore null|≤ now, lease free; an automatic video
 * only with his switch on: `concept-notebook-auto.ts › mayRun`; a brief only once its direction is stored: `directed`), a rendering row whose checkedAt is null or older than
 * pollEveryMs (lease free), or a finished video whose file it may fetch (`concept-notebook-auto.ts › fetchDue`; only
 * with a service to fetch it from — unlike a due pending row, which a sweep without one defers with its reason).
 */
export async function needsSweep(userId: string, now: Date = new Date()): Promise<boolean> {
  const runnable = mayRun(await autoVideosOn(userId));
  const row = await prisma.conceptNotebook.findFirst({
    where: {
      userId,
      AND: [leaseFree(now)],
      OR: [{ status: "pending", AND: [dueNow(now), runnable, directed] }, { status: "rendering", ...pollDue(now) }],
    },
    select: { id: true },
  });
  return row !== null || ((await notebookService(userId)) && (await fetchDue(userId, now)).length > 0);
}

// §5 The worker's claims
// lease = the exact leaseUntil Date written at claim or by the last renewClaim; every write is CAS on {id, leaseUntil: lease}

/** `lease` moves with `renewClaim`; every later write compares against the renewed Date. */
export interface Claimed { row: ConceptNotebook; lease: Date }

/** Claim the candidates one by one (a compare-and-set on the same conditions: a parallel sweep's claim wins, ours skips), then
 *  read the claimed rows back whole, in candidate order. */
async function claim(candidates: string[], where: Prisma.ConceptNotebookWhereInput, now: Date): Promise<Claimed[]> {
  const lease = new Date(now.getTime() + NOTEBOOK_POLICY.leaseMs);
  const won: string[] = [];
  for (const id of candidates) {
    const res = await prisma.conceptNotebook.updateMany({ where: { id, AND: [where] }, data: { leaseUntil: lease } });
    if (res.count) won.push(id);
  }
  if (!won.length) return [];
  const rows = new Map((await prisma.conceptNotebook.findMany({ where: { id: { in: won }, leaseUntil: lease } })).map((r) => [r.id, r]));
  return won.flatMap((id) => { const row = rows.get(id); return row ? [{ row, lease }] : []; });
}

/** Pending rows due now — a lecture's brief first, then oldest first (createdAt asc, id asc) —, at most `limit`, of one `kind` when given — "video" means
 *  every kind that ends in a generated file (a concept's video and a brief, video or audio: `MEDIA_KINDS`; a quota stop
 *  raised by one defers these only) — and only rows `with` or `without` a notebook when given (the notebook limit holds
 *  back the creates only); an automatic video only with `autoOn` (`mayRun`); a brief only once its direction is stored
 *  (`directed`); sets leaseUntil = now + leaseMs. */
export async function claimDue(
  userId: string, now: Date, limit: number, kind?: "video" | "lecture", notebook?: "with" | "without", autoOn = true,
): Promise<Claimed[]> {
  if (limit <= 0) return [];
  const where: Prisma.ConceptNotebookWhereInput = {
    userId, status: "pending", ...(kind === "video" ? { kind: { in: MEDIA_KINDS } } : kind ? { kind } : {}),
    ...(notebook === "with" ? { notebookId: { not: null } } : notebook === "without" ? { notebookId: null } : {}),
    AND: [dueNow(now), leaseFree(now), mayRun(autoOn), directed],
  };
  // [2026-11-29] a lecture's brief goes ahead of everything else that waits: he pressed for it and it is one notebook,
  // while a backlog of Kern videos starts only one every five minutes
  const first = kind === "lecture" ? [] : await prisma.conceptNotebook.findMany({
    where: { ...where, kind: { in: BRIEF_KINDS } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: limit, select: { id: true },
  });
  const rest = first.length >= limit ? [] : await prisma.conceptNotebook.findMany({
    where: { ...where, ...(first.length ? { id: { notIn: first.map((c) => c.id) } } : {}) }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: limit - first.length, select: { id: true },
  });
  return claim([...first, ...rest].map((c) => c.id), where, now);
}

/** Rendering rows due a completion poll (never polled first), at most `limit`; same lease. */
export async function claimChecks(userId: string, now: Date, limit: number): Promise<Claimed[]> {
  if (limit <= 0) return [];
  const where: Prisma.ConceptNotebookWhereInput = { userId, status: "rendering", AND: [pollDue(now), leaseFree(now)] };
  const candidates = await prisma.conceptNotebook.findMany({ where, orderBy: [{ checkedAt: "asc" }, { id: "asc" }], take: limit, select: { id: true } });
  return claim(candidates.map((c) => c.id), where, now);
}

/** Finished videos whose file is to fetch (`concept-notebook-auto.ts › fetchDue`: a Kern's or his own, one account one
 *  download at a time), newest first, at most `limit`; same lease. */
export async function claimFetches(userId: string, now: Date, limit: number): Promise<Claimed[]> {
  if (limit <= 0) return [];
  return claim((await fetchDue(userId, now)).slice(0, limit), { userId, ...awaitsFile(now) }, now);
}

/** One stored file of his — a concept's video or a lecture's brief: its storage URL and what it is (an audio brief is an
 *  MP4 audio file), or null (no such row, another account's, a lecture notebook, not fetched). */
export async function storedMediaOf(userId: string, id: string): Promise<{ file: string; type: "video/mp4" | "audio/mp4" } | null> {
  const row = await prisma.conceptNotebook.findFirst({
    where: { id, userId, kind: { in: MEDIA_KINDS }, videoFile: { not: null } }, select: { videoFile: true, kind: true },
  });
  return row?.videoFile ? { file: row.videoFile, type: row.kind === "brief_audio" ? "audio/mp4" : "video/mp4" } : null;
}

/** One stored video (or brief) of his: the file's storage URL, or null (`storedMediaOf`). */
export async function storedVideoOf(userId: string, id: string): Promise<string | null> {
  return (await storedMediaOf(userId, id))?.file ?? null;
}

/** CAS write while the lease is still ours; `release: true` also clears leaseUntil. Returns false if the lease was lost. */
export async function writeClaimed(c: Claimed, data: Prisma.ConceptNotebookUpdateInput, release = false): Promise<boolean> {
  const fields = (release ? { ...data, leaseUntil: null } : data) as Prisma.ConceptNotebookUpdateManyMutationInput;
  const res = await prisma.conceptNotebook.updateMany({ where: { id: c.row.id, leaseUntil: c.lease }, data: fields });
  return res.count === 1;
}

/** Push a held lease forward to now + leaseMs (CAS on the exact current lease, like writeClaimed) and set `c.lease`.
 *  False if the lease was lost (another sweep re-claimed the row): the caller stops without the step. */
export async function renewClaim(c: Claimed, now: Date): Promise<boolean> {
  const lease = new Date(now.getTime() + NOTEBOOK_POLICY.leaseMs);
  const res = await prisma.conceptNotebook.updateMany({ where: { id: c.row.id, leaseUntil: c.lease }, data: { leaseUntil: lease } });
  if (res.count !== 1) return false;
  c.lease = lease;
  return true;
}

/** Kickoffs in flight for this user in every process: pending rows under a live lease (a kickoff keeps its row pending
 *  until its last write). The sweep claims only while this is below NOTEBOOK_POLICY.concurrency. */
export async function kickoffsInFlight(userId: string, now: Date): Promise<number> {
  return prisma.conceptNotebook.count({ where: { userId, status: "pending", leaseUntil: { gt: now } } });
}
