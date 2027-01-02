// Konzept-Lernen × Merkbilder (docs/concepts-merkbild.md): the ConceptImage rows — armed when a
// team upload closes (`concept-team-runs.ts › closeRunJob`), on manual Bibliothek requests
// („Merkbild erstellen“ / „Neues Merkbild“ / „Merkbild: nochmal“), read for the Bibliothek and
// Runde answer reveals, and claimed by CAS lease for the background sweep
// (`src/lib/quiz/concept-image-sweep.ts`). No model call, no network, no `$transaction` loops (root rule 5).
// SECTIONS (grep "^// §"): §1 Policy and gate · §2 Arming · §3 User actions · §4 Reads · §5 Worker claims
import type { ConceptImage, Prisma } from "@prisma/client";
import { accessForUser } from "@/lib/access/access";
import { isForeignKeyViolation, isUniqueViolation, prisma } from "@/lib/db";
import {
  IMAGE_POLL_MS,
  IMAGE_POLL_SLOW_MS,
  type ConceptImageActionResult,
  type ConceptImageRef,
  type ConceptImageStatus,
  type ConceptImageView,
  type ConceptImagesResponse,
} from "@/lib/concepts/concept-image-contract";
import { readProjectModules } from "@/lib/concepts/concept-project-scope";
import { unitNameKey } from "@/lib/concepts/concept-reader-join";
import { moduleKeyOf } from "@/lib/concepts/library-sync";
import { aiChoiceOf } from "@/lib/llm/ai-source";

// §1 Policy and gate

export const IMAGE_POLICY = {
  /** A Google run ends after 5 min, one on ChatGPT after 8 (and may wait 3 for its sign-in); with both subscriptions in
   *  turn the one follows the other. */
  leaseMs: 20 * 60_000,
  /** Counted failures before marking `error` (quota / auth waits do not increment attempts). */
  maxAttempts: 3,
  /** Backoff between transient generation failures. */
  retryMs: 15 * 60_000,
  /** Deferral when no subscription login is available or auth fails. */
  authDeferMs: 3_600_000,
  /** Fallback deferral when a quota error names no reset window. */
  quotaDefaultDeferMs: 30 * 60_000,
  /** Max images generated sequentially in one sweep tick so background sweeps never monopolize the Abo gate. */
  batchLimit: 3,
} as const;

/**
 * What the account's own settings say. `shown` = the switch „Merkbilder“ (`AppConfig.conceptImages`, on by default); `made`
 * = the switch, and a subscription is the AI source: only their image generators draw, so on „Bezahlte API“ no picture is
 * ordered or waits for a login, while the stored ones still show.
 */
export async function imageSettings(userId: string): Promise<{ shown: boolean; made: boolean }> {
  const row = await prisma.appConfig.findUnique({ where: { userId }, select: { conceptImages: true, aiModel: true, aiPairModel: true } });
  const shown = row?.conceptImages ?? false;
  return { shown, made: shown && !!row && aiChoiceOf(row) !== "api" };
}

/** The same switch as a filter, for a read that is no place for a query of its own. */
const NOT_SWITCHED_OFF: Prisma.ConceptImageWhereInput = { NOT: { user: { appConfig: { is: { conceptImages: false } } } } };

/** Whether pictures are ordered and made: the personal subscription's gate (root rule 2: concepts + team engine +
 *  subscriptionProvider) and the account's settings. Fails closed. */
export async function imageAccess(userId: string): Promise<boolean> {
  try {
    const access = await accessForUser(userId);
    return access.concepts && access.conceptEngine === "team" && access.subscriptionProvider && (await imageSettings(userId)).made;
  } catch {
    return false;
  }
}

const STATUSES: readonly ConceptImageStatus[] = ["pending", "ready", "error"];
const statusOf = (raw: string): ConceptImageStatus => STATUSES.find((s) => s === raw) ?? "error";
const handleNumber = (handle: string): number => {
  const m = /\d+/.exec(handle);
  return m ? Number(m[0]) : Number.MAX_SAFE_INTEGER;
};
const isRace = (err: unknown): boolean => isUniqueViolation(err) || isForeignKeyViolation(err);

export const imageLeaseFree = (now: Date): Prisma.ConceptImageWhereInput => ({
  OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
});

export const imageDueNow = (now: Date): Prisma.ConceptImageWhereInput => ({
  OR: [{ notBefore: null }, { notBefore: { lte: now } }],
});

// §2 Arming

const LECTURE_SELECT = { id: true, title: true, semester: true, subjectMain: true } as const;
type LectureRef = { id: string; title: string; semester: number; subjectMain: string };

async function armImages(
  userId: string,
  lectures: LectureRef[],
  now: Date,
  opts: { manual?: boolean; pick?: string[] } = {},
): Promise<{ created: number; candidates: number }> {
  const byId = new Map(lectures.map((l) => [l.id, l]));
  const ids = [...byId.keys()];
  if (!ids.length) return { created: 0, candidates: 0 };

  const concepts = await prisma.concept.findMany({
    where: {
      userId,
      lectureId: { in: ids },
      mergedIntoId: null,
      ...(opts.pick ? { id: { in: opts.pick } } : { kern: true }),
    },
    select: { id: true, lectureId: true, name: true, handle: true, kern: true, emphasis: true },
  });
  if (!concepts.length) return { created: 0, candidates: 0 };

  concepts.sort((a, b) =>
    Number(b.kern) - Number(a.kern)
    || b.emphasis - a.emphasis
    || handleNumber(a.handle) - handleNumber(b.handle)
    || a.handle.localeCompare(b.handle)
    || (a.id < b.id ? -1 : 1));

  const own = await prisma.conceptImage.findMany({
    where: { userId, lectureId: { in: ids } },
    select: { id: true, lectureId: true, conceptId: true, conceptKey: true },
  });
  const rowConceptIds = [...new Set(own.map((r) => r.conceptId).filter(Boolean))];
  const alive = new Set(
    rowConceptIds.length
      ? (await prisma.concept.findMany({
        where: { userId, id: { in: rowConceptIds }, mergedIntoId: null },
        select: { id: true },
      })).map((c) => c.id)
      : [],
  );

  // Deduplicate automatic upload arming against same-module repeats; manual picks always target the chosen concept.
  const holders = new Map<string, Map<string, Set<string>>>();
  const hold = (moduleKey: string, key: string, lectureId: string) => {
    if (!key) return;
    const keys = holders.get(moduleKey) ?? new Map<string, Set<string>>();
    holders.set(moduleKey, keys);
    keys.set(key, (keys.get(key) ?? new Set<string>()).add(lectureId));
  };
  if (!opts.pick) {
    const semesters = [...new Set(lectures.map((l) => l.semester))];
    const subjects = [...new Set(lectures.map((l) => l.subjectMain))];
    const others = await prisma.conceptImage.findMany({
      where: {
        userId,
        lectureId: { notIn: ids },
        conceptKey: { not: "" },
        lecture: { semester: { in: semesters }, subjectMain: { in: subjects } },
      },
      select: { lectureId: true, conceptKey: true, lecture: { select: { semester: true, subjectMain: true } } },
    });
    for (const r of others) hold(moduleKeyOf(r.lecture), r.conceptKey, r.lectureId);
    for (const r of own) {
      const lec = byId.get(r.lectureId);
      if (lec) hold(moduleKeyOf(lec), r.conceptKey, r.lectureId);
    }
  }

  const covered = new Set(own.map((r) => r.conceptId));
  const orphans = own.filter((r) => !r.conceptId || !alive.has(r.conceptId));

  let created = 0;
  for (const c of concepts) {
    if (covered.has(c.id)) continue;
    const lecture = byId.get(c.lectureId);
    if (!lecture) continue;
    const key = unitNameKey(c.name);
    const at = orphans.findIndex((r) => key && r.lectureId === c.lectureId && r.conceptKey === key);
    if (at >= 0) {
      const [orphan] = orphans.splice(at, 1);
      try {
        await prisma.conceptImage.updateMany({
          where: { id: orphan.id, userId, conceptId: orphan.conceptId },
          data: { conceptId: c.id },
        });
      } catch (err) {
        if (!isRace(err)) throw err;
      }
      covered.add(c.id);
      continue;
    }
    if (!opts.pick) {
      const lectureIds = key ? holders.get(moduleKeyOf(lecture))?.get(key) : undefined;
      if (lectureIds && [...lectureIds].some((id) => id !== c.lectureId)) continue;
    }
    try {
      await prisma.conceptImage.create({
        data: {
          userId,
          lectureId: c.lectureId,
          conceptId: c.id,
          conceptKey: key,
          status: "pending",
          manual: !!opts.manual,
          createdAt: new Date(now.getTime() + created),
        },
      });
      created++;
    } catch (err) {
      if (!isRace(err)) throw err;
    }
    covered.add(c.id);
    if (!opts.pick) hold(moduleKeyOf(lecture), key, c.lectureId);
  }
  return { created, candidates: concepts.length };
}

/**
 * `closeRunJob`'s hook: arms 1 Merkbild per Kern concept when a team upload closes `done` or `degraded`.
 * Skips non-Abo accounts and Referat project modules. NEVER throws.
 */
export async function armUploadImages(
  run: { id: string; userId: string; kind: string },
  final: string,
): Promise<number> {
  if (run.kind !== "upload" || (final !== "done" && final !== "degraded")) return 0;
  try {
    if (!(await imageAccess(run.userId))) return 0;
    const all = await prisma.conceptLecture.findMany({
      where: { userId: run.userId, uploadId: run.id },
      select: LECTURE_SELECT,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const projects = await readProjectModules(run.userId);
    const lectures = projects.size ? all.filter((l) => !projects.has(moduleKeyOf(l))) : all;
    const { created } = await armImages(run.userId, lectures, new Date());
    if (created) console.log(`[concept-image] upload ${run.id}: ${created} Kern Merkbild(er) armed`);
    return created;
  } catch (err) {
    console.error(`[concept-image] arming Kern Merkbilder for upload ${run.id} failed:`, err);
    return 0;
  }
}

// §3 User actions

/** „Merkbild erstellen“ on any built concept card of a ready lecture (manual press). */
export async function armConceptImage(userId: string, conceptId: string, now: Date = new Date()): Promise<ConceptImageActionResult> {
  const concept = await prisma.concept.findFirst({
    where: { id: conceptId, userId, mergedIntoId: null },
    select: { lectureId: true },
  });
  const lecture = concept
    ? await prisma.conceptLecture.findFirst({ where: { id: concept.lectureId, userId, status: "ready" }, select: LECTURE_SELECT })
    : null;
  if (!lecture) return { armed: 0, reason: "not_found" };

  const existing = await prisma.conceptImage.findFirst({
    where: { userId, lectureId: lecture.id, conceptId },
    select: { id: true, status: true },
  });
  if (existing) {
    if (existing.status === "error") {
      const ok = await retryConceptImage(userId, existing.id, now);
      return ok ? { armed: 1 } : { armed: 0, reason: "in_progress" };
    }
    return { armed: 0, reason: existing.status === "ready" ? "up_to_date" : "in_progress" };
  }

  const { created } = await armImages(userId, [lecture], now, { manual: true, pick: [conceptId] });
  return created ? { armed: created } : { armed: 0, reason: "up_to_date" };
}

/** „Neues Merkbild“: queues a fresh generation for an existing concept (or creates one if absent).
 *  Keeps the previous `imageFile` until the replacement succeeds, and every read shows it as long as it is there: while
 *  the new one is made, waits for quota, or failed for good. */
export async function regenerateConceptImage(userId: string, conceptId: string, now: Date = new Date()): Promise<ConceptImageActionResult> {
  const existing = await prisma.conceptImage.findFirst({
    where: { userId, conceptId },
    select: { id: true, status: true, notBefore: true, leaseUntil: true },
  });
  if (!existing) return armConceptImage(userId, conceptId, now);
  if (existing.status === "pending" && (!existing.notBefore || existing.notBefore <= now)) {
    return { armed: 0, reason: "in_progress" };
  }
  const res = await prisma.conceptImage.updateMany({
    where: { id: existing.id, userId, AND: [imageLeaseFree(now)] },
    data: {
      status: "pending",
      manual: true,
      attempts: 0,
      error: null,
      notBefore: null,
      leaseUntil: null,
      createdAt: now,
    },
  });
  return res.count === 1 ? { armed: 1 } : { armed: 0, reason: "in_progress" };
}

/** „Merkbild: nochmal“ on a failed row (or a deferred pending row). */
export async function retryConceptImage(userId: string, id: string, now: Date = new Date()): Promise<boolean> {
  const res = await prisma.conceptImage.updateMany({
    where: {
      id,
      userId,
      OR: [{ status: "error" }, { status: "pending", notBefore: { gt: now } }],
      AND: [imageLeaseFree(now)],
    },
    data: {
      status: "pending",
      manual: true,
      attempts: 0,
      error: null,
      notBefore: null,
      leaseUntil: null,
      createdAt: now,
    },
  });
  return res.count === 1;
}

/** Delete one Merkbild row owned by the user; returns the stored `imageFile` URL (if any) for best-effort blob removal. */
export async function deleteConceptImage(userId: string, id: string): Promise<{ deleted: boolean; imageFile: string | null }> {
  const row = await prisma.conceptImage.findFirst({
    where: { id, userId },
    select: { id: true, imageFile: true },
  });
  if (!row) return { deleted: false, imageFile: null };
  const gone = await prisma.conceptImage.deleteMany({ where: { id: row.id, userId } });
  return { deleted: gone.count > 0, imageFile: gone.count > 0 ? row.imageFile : null };
}

// §4 Reads

const OPEN_RUN = ["queued", "running", "parked"];

/** Every ConceptImage row of the account as the Bibliothek sees it. */
export async function readConceptImages(
  userId: string,
  enabled: boolean,
  now: Date = new Date(),
): Promise<ConceptImagesResponse> {
  const rows = await prisma.conceptImage.findMany({
    where: { userId },
    select: {
      id: true,
      lectureId: true,
      conceptId: true,
      status: true,
      imageFile: true,
      altText: true,
      error: true,
      notBefore: true,
      leaseUntil: true,
      updatedAt: true,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  const images: Record<string, ConceptImageView> = {};
  let activePending = false;
  let deferredPending = false;

  for (const r of rows) {
    if (!r.conceptId) continue;
    const status = statusOf(r.status);
    const deferred = status === "pending" && !!r.notBefore && r.notBefore > now;
    const started = status === "pending" && !!r.leaseUntil && r.leaseUntil > now;
    if (status === "pending") {
      if (deferred && !started) deferredPending = true;
      else activePending = true;
    }
    images[r.conceptId] = {
      id: r.id,
      lectureId: r.lectureId,
      conceptId: r.conceptId,
      status,
      ready: !!r.imageFile,
      alt: r.altText,
      rev: String(r.updatedAt.getTime()),
      error: r.error ?? null,
      deferredUntil: deferred && r.notBefore ? r.notBefore.toISOString() : null,
      ...(started ? { started: true } : {}),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  let uploading = false;
  if (enabled && !activePending && !deferredPending) {
    uploading = (await prisma.conceptRun.count({
      where: {
        userId,
        kind: "upload",
        OR: [
          { status: { in: OPEN_RUN } },
          { completedAt: { gte: new Date(now.getTime() - 2 * IMAGE_POLL_SLOW_MS) } },
        ],
      },
    })) > 0;
  }

  const pollMs = enabled
    ? (activePending ? IMAGE_POLL_MS : deferredPending || uploading ? IMAGE_POLL_SLOW_MS : null)
    : null;
  return { enabled, images, pollMs };
}

/** One stored Merkbild of the user for `/api/concepts/images/[id]`; null if missing, foreign, or no file stored yet. */
export async function storedImageOf(userId: string, id: string): Promise<{ file: string; mimeType: string } | null> {
  const row = await prisma.conceptImage.findFirst({
    where: { id, userId, imageFile: { not: null } },
    select: { imageFile: true, mimeType: true },
  });
  if (!row?.imageFile) return null;
  return { file: row.imageFile, mimeType: row.mimeType ?? "image/jpeg" };
}

/**
 * The stored Merkbilder for a set of conceptIds (used by Runde verdict views on answer reveal), whatever became of a newer
 * try. Matches directly by `conceptId` first, then falls back to a stored Merkbild in the same
 * `(semester, subjectMain)` module with the same normalized `conceptKey` so deduplicated repeat
 * lectures still reveal their concept's Merkbild. None while „Merkbilder“ is off.
 */
export async function readyImagesByConcept(
  userId: string,
  conceptIds: readonly string[],
): Promise<Map<string, ConceptImageRef>> {
  const ids = [...new Set(conceptIds.filter(Boolean))];
  const out = new Map<string, ConceptImageRef>();
  if (!ids.length) return out;

  const direct = await prisma.conceptImage.findMany({
    where: { userId, conceptId: { in: ids }, imageFile: { not: null }, ...NOT_SWITCHED_OFF },
    select: { id: true, conceptId: true, altText: true, updatedAt: true },
  });
  for (const r of direct) {
    out.set(r.conceptId, { id: r.id, alt: r.altText, rev: String(r.updatedAt.getTime()) });
  }

  const missing = ids.filter((id) => !out.has(id));
  if (!missing.length) return out;

  const concepts = await prisma.concept.findMany({
    where: { userId, id: { in: missing } },
    select: { id: true, name: true, semester: true, subjectMain: true },
  });
  const keyed = concepts
    .map((c) => ({ id: c.id, key: unitNameKey(c.name), mod: moduleKeyOf(c), semester: c.semester, subjectMain: c.subjectMain }))
    .filter((c) => c.key.length > 0);
  if (!keyed.length) return out;

  const keys = [...new Set(keyed.map((c) => c.key))];
  const semesters = [...new Set(keyed.map((c) => c.semester))];
  const subjects = [...new Set(keyed.map((c) => c.subjectMain))];
  const shared = await prisma.conceptImage.findMany({
    where: {
      userId,
      imageFile: { not: null },
      conceptKey: { in: keys },
      lecture: { semester: { in: semesters }, subjectMain: { in: subjects } },
      ...NOT_SWITCHED_OFF,
    },
    select: {
      id: true,
      conceptKey: true,
      altText: true,
      updatedAt: true,
      lecture: { select: { semester: true, subjectMain: true } },
    },
    orderBy: [{ updatedAt: "desc" }],
  });
  const byModKey = new Map<string, ConceptImageRef>();
  for (const r of shared) {
    const mk = `${moduleKeyOf(r.lecture)}\u0000${r.conceptKey}`;
    if (!byModKey.has(mk)) {
      byModKey.set(mk, { id: r.id, alt: r.altText, rev: String(r.updatedAt.getTime()) });
    }
  }
  for (const c of keyed) {
    const hit = byModKey.get(`${c.mod}\u0000${c.key}`);
    if (hit) out.set(c.id, hit);
  }
  return out;
}

/** True when at least one pending ConceptImage row is due and unleased right now. */
export async function needsImageSweep(userId: string, now: Date = new Date()): Promise<boolean> {
  const row = await prisma.conceptImage.findFirst({
    where: { userId, status: "pending", AND: [imageLeaseFree(now), imageDueNow(now)] },
    select: { id: true },
  });
  return row !== null;
}

/** Count of pending Merkbild rows currently leased across processes. */
export async function imagesInFlight(userId: string, now: Date = new Date()): Promise<number> {
  return prisma.conceptImage.count({
    where: { userId, status: "pending", leaseUntil: { gt: now } },
  });
}

// §5 Worker claims

export interface ClaimedImage {
  row: ConceptImage;
  lease: Date;
}

/** Claim up to `limit` due pending rows via CAS lease: manual clicks first, then oldest first. */
export async function claimDueImages(
  userId: string,
  now: Date = new Date(),
  limit = 1,
): Promise<ClaimedImage[]> {
  if (limit <= 0) return [];
  const where: Prisma.ConceptImageWhereInput = {
    userId,
    status: "pending",
    AND: [imageLeaseFree(now), imageDueNow(now)],
  };
  const candidates = await prisma.conceptImage.findMany({
    where,
    orderBy: [{ manual: "desc" }, { createdAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true },
  });
  if (!candidates.length) return [];

  const lease = new Date(now.getTime() + IMAGE_POLICY.leaseMs);
  const won: string[] = [];
  for (const { id } of candidates) {
    const res = await prisma.conceptImage.updateMany({
      where: { id, AND: [where] },
      data: { leaseUntil: lease },
    });
    if (res.count === 1) won.push(id);
  }
  if (!won.length) return [];
  const rows = new Map(
    (await prisma.conceptImage.findMany({ where: { id: { in: won }, leaseUntil: lease } })).map((r) => [r.id, r]),
  );
  return won.flatMap((id) => {
    const row = rows.get(id);
    return row ? [{ row, lease }] : [];
  });
}

/** CAS write while the lease is still ours; `release: true` clears `leaseUntil`. */
export async function writeClaimedImage(
  claimed: ClaimedImage,
  data: Prisma.ConceptImageUpdateInput,
  release = true,
): Promise<boolean> {
  const fields = (release ? { ...data, leaseUntil: null } : data) as Prisma.ConceptImageUpdateManyMutationInput;
  const res = await prisma.conceptImage.updateMany({
    where: { id: claimed.row.id, leaseUntil: claimed.lease },
    data: fields,
  });
  return res.count === 1;
}
