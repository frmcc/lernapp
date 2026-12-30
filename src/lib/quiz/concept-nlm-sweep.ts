// The Konzept NotebookLM sweep (owner, 2026-10-28; sweepConceptNotebooks): polls the rendering videos, fetches a finished
// one's file (concept-nlm-fetch.ts), then kicks
// off the due ConceptNotebook rows — notebook, lecture PDF(s), for a video one Video Overview of ONE concept, for a
// lecture's brief ([owner, 2026-11-29]) one short video or audio from its stored direction. Callers:
// api/concepts/notebooks, api/concepts/team/drain, api/concepts/upload (each inside `after()`). Never throws.
/*
 * The rows are the queue (`concept-notebook-store.ts`): a claim leases a row, every write is a compare-and-set on that
 * lease (`writeClaimed`), and a kickoff renews it (`renewClaim`) before each upload and right before the generate, so
 * two sweeps of one user never work a row twice, however slow the wrapper. A kickoff resumes where the row's `step`
 * says ("" → create; "creating" → adopt the notebook a create left behind without an answer, else create; "created" →
 * upload; "uploaded" → generate), so a crash or a deferral never makes a second notebook. A notebook the account no
 * longer lists (deleted in NotebookLM) is forgotten and the row starts over.
 *
 * Kickoffs are claimed one at a time by a pool of NOTEBOOK_POLICY.concurrency workers (at most kickBatch per sweep),
 * a video only when none of his is in flight and his last started VIDEO_GAP_MS ago, an automatic one only with his
 * switch on, an automatic one of no Kern never (`concept-notebook-auto.ts`, owner 2026-11-25: a burst is what the
 * account flags), and only while the user has fewer than `concurrency` kickoffs in flight in ANY process (`kickoffsInFlight`): one
 * kickoff can take minutes (uploads, the ready-wait, the generate), so a whole batch claimed up front would outlive its
 * lease. A quota or sign-in failure STOPs the pool; the rest of the batch is then claimed and deferred with the same
 * time and text, so the next sweep does not spend one more create + upload per minute just to hear the same refusal.
 * Narrower: the notebook limit holds back only the rows still needing a notebook, a VIDEO row's quota refusal only the
 * videos (a lecture notebook, his explicit port, asks for no video). No such wait counts as a failure, so no wait alone
 * ever ends a row. Without any NotebookLM service the due rows wait with that reason; during a sign-in or wrapper
 * outage (one account listing tells) a render whose poll fails stays rendering.
 *
 * Copy is the user's language (AppConfig.language; the texts: `concept-nlm-text.ts`). Notebooks are never deleted,
 * except an empty shell no file got into. Nothing here is a model call: no meter, no Abo lane, only the NotebookLM
 * account's own budget.
 */
import type { Prisma } from "@prisma/client";
import { isUniqueViolation, prisma } from "@/lib/db";
import {
  claimChecks, claimDue, kickoffsInFlight, NOTEBOOK_POLICY, notebookAccess, renewClaim, writeClaimed, type Claimed,
} from "@/lib/concepts/concept-notebook-store";
import { autoVideosOn, retireNonKernAuto, videoSlotFree } from "@/lib/concepts/concept-notebook-auto";
import { MEDIA_KINDS, briefFormatOf } from "@/lib/concepts/concept-notebook-contract";
import { briefOptionsFor, pickVideoStyle, videoOptionsFor } from "@/lib/notebooklm/nlm-artifact-options";
import {
  asLimitError, isAuthError, isNotebookLimitError, isQuotaError, listNotebooks, listSources, listVideoArtifacts, NlmHttpError,
  notebookListed, notebookUrlOf, pollArtifactOnce, startBrief, startVideo, waitForSources,
} from "@/lib/notebooklm/nlm-notebook-ops";
import { createNotebook, deleteNotebook, uploadFile, type NlmTarget } from "@/lib/notebooklm/notebooklm";
import { nlmEndpointForUser } from "@/lib/notebooklm/notebooklm-endpoint";
import { downloadFile } from "@/lib/platform/blob-storage";
import { isWorkerService } from "@/lib/platform/service-role";
import { briefInputOf, lectureFilesFor, videoBriefFor } from "@/lib/quiz/concept-nlm-brief";
import { fetchVideos } from "@/lib/quiz/concept-nlm-fetch";
import { reasonOf, say, TEXT, type Pair } from "@/lib/quiz/concept-nlm-text";

type Lang = "german" | "english";
type Data = Prisma.ConceptNotebookUpdateInput;
const P = NOTEBOOK_POLICY;
/** A video the generate (or a notebook the create) may have started although its answer never came: adopted when it is
 *  at most this much older than the kickoff (for a notebook: its first create attempt); Google's clock and ours differ. */
const ADOPT_SLACK_MS = 10 * 60_000;
/** …and a notebook only when made at least this long before this kickoff: a younger one may be another row's create still
 *  waiting for its answer (titles repeat). Over a create's FETCH_TIMEOUT_MS (120 s) plus skew; an orphan is older anyway. */
const ORPHAN_MIN_AGE_MS = 150_000;
/** Archives a sweep keeps for rows of one lecture claimed close together (its videos, its lecture row). */
const FILE_CACHE = 2 * P.concurrency;
/** Users whose kickoffs run in this instance right now: a second sweep (the Bibliothek's GET every minute, the drain
 *  tick) still polls, but leaves the kickoffs to the running one. The fast path only: the cap across instances is the
 *  database's count of leased pending rows (`kickoffsInFlight`), and the leases keep rows apart. */
const kicking = new Set<string>();

/** A failure this file names itself: its text, whether a retry can help, and fields the failure write carries. */
class SweepFail extends Error {
  constructor(readonly text: Pair, readonly permanent = false, readonly patch: Data = {}) {
    super(text.en);
  }
}

type Stop = { kind: "quota" | "auth" | "limit" | "service"; notBefore: Date; error: string };

/** Run `fn` over items with at most `n` in flight; `halted` is asked before each start. */
async function pool<T>(next: () => Promise<T | null>, n: number, fn: (item: T) => Promise<void>, halted: () => boolean): Promise<void> {
  const worker = async () => {
    while (!halted()) {
      const item = await next();
      if (item === null) return;
      await fn(item).catch((err) => console.error("[concept-nlm] row step failed:", err));
    }
  };
  await Promise.all(Array.from({ length: n }, worker));
}

/** `spaced` (always, but in the suites of the sweep's other mechanics): a video only when `videoSlotFree`. */
export async function sweepConceptNotebooks(userId: string, now: Date = new Date(), spaced = true): Promise<{ kicked: number; checked: number }> {
  const out = { kicked: 0, checked: 0 };
  const t0 = Date.now();
  /** The sweep's clock: the caller's `now`, advanced by the time this sweep has been running. */
  const clock = () => new Date(now.getTime() + (Date.now() - t0));
  /** `stop` halts every kickoff; `videos` (a video row's quota refusal) only the videos; `creates` (the notebook limit)
   *  only the rows without a notebook. */
  const halt: { stop: Stop | null; videos: Stop | null; creates: Stop | null } = { stop: null, videos: null, creates: null };
  try {
    // srs-saas-uni-eu: CPU throttled after each response — a sweep there would defer operator-service rows with
    // TEXT.noService, or start kickoffs on a user's own wrapper that freeze mid-flight
    if (isWorkerService()) return out;
    if (!(await notebookAccess(userId))) return out;
    // Automatic videos: only with his switch on, only of a Kern (the old rule armed every T1 concept: those never started
    // are cancelled, his own presses untouched).
    const autoOn = await autoVideosOn(userId);
    const retired = await retireNonKernAuto(userId, now);
    if (retired) console.log(`[concept-nlm] ${userId}: ${retired} automatic non-Kern video(s) cancelled`);
    const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { language: true } });
    const language: Lang = cfg?.language === "english" ? "english" : "german";
    const en = language === "english";
    const write = (c: Claimed, data: Data) => writeClaimed(c, data, true).catch((err) => {
      console.error(`[concept-nlm] write ${c.row.id} failed:`, err);
      return false;
    });
    /** Claim up to `limit` due rows (of a kind, or without a notebook) and defer them with the stop's time and text. */
    const deferDue = async (stop: Stop, limit: number, kind?: "video", notebook?: "without"): Promise<number> => {
      const rows = await claimDue(userId, clock(), limit, kind, notebook, autoOn);
      for (const c of rows) await write(c, { notBefore: stop.notBefore, error: stop.error });
      return rows.length;
    };
    const ep: NlmTarget = (await nlmEndpointForUser(userId)) ?? undefined;
    if (!ep) {
      // Neither his own wrapper nor the operator's (dev-local's default): rows armed before stay pending, so they wait an
      // hour with the reason instead of reading as „entsteht…“ for good (arming needs a service: `notebookGate`).
      const n = await deferDue({ kind: "service", notBefore: new Date(clock().getTime() + P.authDeferMs), error: say(TEXT.noService, en) }, P.kickBatch);
      if (n) console.log(`[concept-nlm] ${userId}: no NotebookLM service, ${n} row(s) deferred`);
      return out;
    }

    // ── 1. Completion polls ───────────────────────────────────────────────────────────────────────────────────
    /** „Video fehlgeschlagen: …“ — or, for a lecture's brief, „Brief fehlgeschlagen: …“. */
    const failedText = (c: Claimed, error: string): string => (briefFormatOf(c.row.kind) ? TEXT.briefFailed : TEXT.renderFailed)(error.slice(0, 100), en);
    /** A render the account's budget killed: back to pending in the same notebook after the quota window, unless
     *  that already happened maxAttempts times. */
    const quotaRender = (c: Claimed, error: string | undefined): Data => {
      const attempts = c.row.attempts + 1;
      if (attempts >= P.maxAttempts) return { status: "error", attempts, error: error ? failedText(c, error) : say(briefFormatOf(c.row.kind) ? TEXT.briefDropped : TEXT.dropped, en) };
      const notBefore = new Date(clock().getTime() + P.quotaDeferMs);
      return { status: "pending", step: "uploaded", taskId: null, startedAt: null, attempts, misses: 0, notBefore, error: TEXT.quota(notBefore, en) };
    };
    /** Whether the wrapper and its sign-in answer at all: one account listing per sweep, asked only when an overdue
     *  render's poll failed. Only then is that render „Kein Abschluss“ (a notebook gone from a working account; a 401 or
     *  502 per notebook cannot tell); during an outage it stays rendering, and a sign-in failure is the kickoffs' STOP. */
    let accountUp: Promise<boolean> | null = null;
    const wrapperUp = () => (accountUp ??= listNotebooks(ep).then(() => true, (e) => {
      if (isAuthError(e)) halt.stop ??= { kind: "auth", notBefore: new Date(clock().getTime() + P.authDeferMs), error: say(TEXT.auth, en) };
      return false;
    }));
    const checkOne = async (c: Claimed) => {
      const row = c.row;
      const t = clock();
      const overdue = !!row.startedAt && t.getTime() - row.startedAt.getTime() > P.renderGiveUpMs;
      if (!row.notebookId || !row.taskId) {
        await write(c, { status: "ready", completedAt: t, checkedAt: t, error: say(TEXT.unchecked, en) });
        out.checked++;
        return;
      }
      let data: Data;
      try {
        const poll = await pollArtifactOnce(row.notebookId, row.taskId, ep);
        if (poll.state === "completed") data = { status: "ready", completedAt: t, error: null, misses: 0 };
        else if (poll.state === "failed") {
          data = isQuotaError(poll.error) ? quotaRender(c, poll.error) : { status: "error", error: failedText(c, poll.error ?? "?") };
        } else if (poll.state === "not_found") {
          // NotebookLM silently drops a video after a quota refusal: it just stops being listed.
          data = row.misses + 1 >= P.missLimit ? quotaRender(c, undefined) : { misses: row.misses + 1 };
        } else data = overdue ? { status: "error", error: say(TEXT.noFinish, en) } : { misses: 0 };
      } catch (err) {
        console.warn(`[concept-nlm] poll ${row.id} failed: ${err instanceof Error ? err.message : String(err)}`);
        data = overdue && (await wrapperUp()) ? { status: "error", error: say(TEXT.noFinish, en) } : {};
      }
      await write(c, { ...data, checkedAt: t });
      out.checked++;
    };
    const checks = await claimChecks(userId, now, P.checkBatch);
    let ci = 0;
    await pool(async () => (ci < checks.length ? checks[ci++] : null), P.concurrency, checkOne, () => false);

    // ── 1b. The finished videos' files into the app's storage (concept-nlm-fetch.ts); its sign-in failure is the STOP too
    if ((await fetchVideos(userId, ep, clock)).signedOut) halt.stop ??= { kind: "auth", notBefore: new Date(clock().getTime() + P.authDeferMs), error: say(TEXT.auth, en) };

    // ── 2. Kickoffs ───────────────────────────────────────────────────────────────────────────────────────────
    /** Archive bytes shared by rows of one lecture claimed close together: at most FILE_CACHE urls kept, the least
     *  recently used out first (a running row holds its own blobs, so evicting never hurts it); a failed download is
     *  never kept, so a sibling claimed later tries again. */
    const files = new Map<string, Promise<Buffer>>();
    const download = (url: string): Promise<Buffer> => {
      const hit = files.get(url);
      if (hit) { files.delete(url); files.set(url, hit); return hit; }
      const p = downloadFile(url);
      files.set(url, p);
      p.catch(() => { if (files.get(url) === p) files.delete(url); });
      while (files.size > FILE_CACHE) files.delete(files.keys().next().value as string);
      return p;
    };

    /** One row from where its step stands to rendering (video, brief) or ready (lecture). Throws on a failure. */
    const kick = async (c: Claimed): Promise<Claimed | null> => {
      const row = c.row;
      const kickedOff = clock();
      const lecture = await prisma.conceptLecture.findFirst({
        where: { id: row.lectureId, userId },
        select: { userId: true, title: true, uploadId: true, coverage: true, subjectMain: true, moduleCode: true, sourceMaterialContent: true },
      });
      if (!lecture) return null; // deleted: its rows cascade
      const concept = row.kind === "video" && row.conceptId
        ? await prisma.concept.findFirst({ where: { id: row.conceptId, lectureId: row.lectureId }, select: { name: true, handle: true, pageFrom: true, pageTo: true, card: true } })
        : null;
      if (row.kind === "video" && !concept) throw new SweepFail(TEXT.gone, true);
      // a lecture's brief ([owner, 2026-11-29]): the whole lecture's files, its stored direction as the instruction
      const brief = briefFormatOf(row.kind);
      if (brief && !row.instructions) throw new SweepFail(TEXT.noDesign, true); // never claimed without one (`directed`)

      let notebookId = row.notebookId;
      // Deleted in NotebookLM meanwhile (by him, after „alte Notebooks löschen“, or our own empty-shell delete whose
      // write never landed): forget it and start over in a fresh notebook. A listing that does not answer keeps the id.
      if (notebookId && !(await notebookListed(notebookId, ep).catch(() => true))) {
        console.warn(`[concept-nlm] ${row.id}: notebook ${notebookId} is no longer listed — starting over`);
        if (!(await writeClaimed(c, { notebookId: null, notebookUrl: null, step: "", taskId: null, sourceCount: 0, startedAt: null }))) return null;
        notebookId = null;
      }
      const resumed = !!notebookId;
      let step = notebookId ? row.step || "created" : "";
      let sourceCount = row.sourceCount;
      let partial: string | null = null;
      if (step !== "uploaded") {
        const sources = await lectureFilesFor(lecture, concept?.handle);
        if (!sources.length) throw new SweepFail(TEXT.noFile, true);
        // A resumed notebook that lists sources is never uploaded into again: its files got in before the crash (the
        // wrapper renames them, so only their count tells a part). A listing that fails goes to fail(), never reads as
        // empty: uploading again into a notebook that holds the files would double them.
        const there = notebookId ? await listSources(notebookId, ep) : [];
        if (there.length) {
          sourceCount = there.length;
          if (there.length < sources.length) partial = TEXT.partial(sources.length - there.length, sources.length, en);
        } else {
          // The files first: an archive that cannot be read must not leave a fresh, empty notebook behind.
          const blobs = await Promise.allSettled(sources.map((f) => download(f.url)));
          const firstMiss = blobs.find((b): b is PromiseRejectedResult => b.status === "rejected");
          if (firstMiss && blobs.every((b) => b.status === "rejected")) throw firstMiss.reason;
          if (!notebookId && row.step === "creating") {
            // A create may have landed although its answer never came (a timeout, a crash, a lost lease): adopt that
            // notebook — exactly this title, owned, no source, dated between the first create attempt (`startedAt`, which
            // no re-arm resets) and this kickoff, held by no row — before making a second. A listing that fails goes to
            // fail(): never create blind. An undated one is never taken: it cannot be shown to be an orphan.
            const since = (row.startedAt ?? row.createdAt).getTime() - ADOPT_SLACK_MS, until = kickedOff.getTime() - ORPHAN_MIN_AGE_MS;
            const fits = (await listNotebooks(ep)).filter((n) => n.isOwner && n.title.trim() === row.title.trim() && n.sourcesCount === 0
              && !!n.createdAt && Date.parse(n.createdAt) >= since && Date.parse(n.createdAt) < until);
            const held = new Set(fits.length
              ? (await prisma.conceptNotebook.findMany({ where: { notebookId: { in: fits.map((n) => n.id) } }, select: { notebookId: true } })).map((r) => r.notebookId)
              : []);
            const hit = fits.filter((n) => !held.has(n.id)).sort((a, b) => Date.parse(b.createdAt ?? "") - Date.parse(a.createdAt ?? ""))[0];
            try {
              if (hit && !(await writeClaimed(c, { notebookId: hit.id, notebookUrl: notebookUrlOf(hit.id), step: "created" }))) return null;
              if (hit) { notebookId = hit.id; step = "created"; }
            } catch (err) {
              if (!isUniqueViolation(err)) throw err; // `notebookId` is unique: another row took it a moment ago, make our own
            }
          }
          if (!notebookId) {
            // the marker a resume adopts by; its first write dates the attempt the adoption window starts from
            if (!(await writeClaimed(c, row.step === "creating" ? { step: "creating" } : { step: "creating", startedAt: clock() }))) return null;
            try {
              notebookId = await createNotebook(row.title, ep);
            } catch (err) {
              throw (await asLimitError(err, ep)) ?? err; // the wrapper's bare 500 at the notebook cap
            }
            step = "created";
            if (!(await writeClaimed(c, { notebookId, notebookUrl: notebookUrlOf(notebookId), step }))) {
              console.error(`[concept-nlm] ${row.id}: lease lost after the create — notebook ${notebookId} is untracked`);
              return null;
            }
          }
          let uploaded = 0;
          let lastErr: unknown = firstMiss?.reason ?? null;
          for (const [i, f] of sources.entries()) {
            const blob = blobs[i];
            if (blob.status === "rejected") continue;
            if (!(await renewClaim(c, clock()))) return null; // another sweep owns the row now: not one more file
            try {
              await uploadFile(notebookId, "", blob.value, f.name, ep);
              uploaded++;
            } catch (err) {
              lastErr = err;
              console.warn(`[concept-nlm] ${row.id}: ${f.name} not uploaded: ${err instanceof Error ? err.message : String(err)}`);
            }
          }
          if (!uploaded) {
            // An empty shell is litter in the owner's account; delete it only when it really lists no source.
            const empty = (await listSources(notebookId, ep).catch(() => null))?.length === 0;
            const gone = empty && (await deleteNotebook(notebookId, ep).catch(() => false));
            if (gone && !(await writeClaimed(c, { notebookId: null, notebookUrl: null, step: "" }))) return null;
            throw lastErr ?? new Error("no file uploaded");
          }
          sourceCount = uploaded;
          if (uploaded < sources.length) partial = TEXT.partial(sources.length - uploaded, sources.length, en);
        }
        step = "uploaded";
        if (!(await writeClaimed(c, { step, sourceCount }))) return null;
      }

      if (!MEDIA_KINDS.includes(row.kind) || (!concept && !brief)) {
        await write(c, { status: "ready", completedAt: clock(), error: partial, notBefore: null });
        return c;
      }

      const ready = await waitForSources(notebookId as string, ep);
      if (ready === "failed") throw new SweepFail(TEXT.unreadable);
      if (ready === "empty") throw new SweepFail(TEXT.noSources, false, { step: "created" });
      // The one step that cannot be repeated: a fresh lease for the adopt-listing and the generate, or neither when
      // another sweep re-claimed the row meanwhile (it would start a second video and spend the budget twice).
      if (!(await renewClaim(c, clock()))) return null;
      const kickedAt = clock();
      const live = (v: { failed: boolean; createdAt: string | null }) =>
        !v.failed && (!v.createdAt || Date.parse(v.createdAt) >= kickedAt.getTime() - ADOPT_SLACK_MS);
      // A resumed row (it was already "uploaded" when claimed) may have a video in flight from a generate whose
      // answer never came; adopt it instead of starting a duplicate. Any non-failed video of this notebook counts.
      /** what this row's notebook generates: a Video Overview, or an audio brief's Audio Overview */
      const made = brief === "audio" ? "audio" as const : "video" as const;
      let taskId: string | undefined = resumed && row.step === "uploaded"
        ? (await listVideoArtifacts(notebookId as string, ep, made).catch(() => [])).find((v) => !v.failed)?.id
        : undefined;
      const style = pickVideoStyle();
      if (!taskId) {
        try {
          if (brief) {
            // NotebookLM's short format with the stored direction; a refused format ends the row — never an explainer
            // (or a full-length podcast) in a brief's place
            ({ taskId } = await startBrief(notebookId as string, row.instructions as string, language, ep, briefOptionsFor(brief, style)));
          } else if (concept) {
            ({ taskId } = await startVideo(notebookId as string, videoBriefFor(briefInputOf(concept, lecture), language, style), language, ep, videoOptionsFor(style)));
          }
        } catch (err) {
          if (brief && err instanceof NlmHttpError && err.status === 400 && !isQuotaError(err) && !isAuthError(err)) throw new SweepFail(TEXT.briefFormat, true);
          if (!(err instanceof NlmHttpError && err.status === 0)) throw err;
          // Timed out on our side: the wrapper may still have started it (its client retries a 429 internally).
          taskId = (await listVideoArtifacts(notebookId as string, ep, made).catch(() => [])).find(live)?.id;
          if (!taskId) throw err;
        }
      }
      if (!taskId) {
        await write(c, { status: "ready", completedAt: clock(), error: say(brief ? TEXT.briefUnchecked : TEXT.unchecked, en), notBefore: null });
        return c;
      }
      const t = clock();
      await write(c, { status: "rendering", taskId, style: made === "video" ? style : null, startedAt: t, checkedAt: t, misses: 0, error: null, notBefore: null });
      return c;
    };

    /** The failure write: STOP classes defer this row (attempts unchanged) and halt the pool; anything else retries later. */
    const fail = async (c: Claimed, err: unknown) => {
      const t = clock();
      const patch = err instanceof SweepFail ? err.patch : {};
      let data: Data;
      if (err instanceof SweepFail && err.permanent) data = { status: "error", error: say(err.text, en) };
      else if (isNotebookLimitError(err)) {
        // Only a create's refusal, and mostly asLimitError's guess: a wait, never an end (a misread costs an hour; a real cap
        // clears once he deletes old notebooks). Rows that have a notebook need no create and keep going.
        const notBefore = new Date(t.getTime() + P.authDeferMs);
        halt.creates ??= { kind: "limit", notBefore, error: say(TEXT.limit, en) };
        data = { status: "pending", notBefore, error: say(TEXT.limit, en) };
      } else if (isQuotaError(err)) {
        const notBefore = new Date(t.getTime() + P.quotaDeferMs);
        const stop: Stop = { kind: "quota", notBefore, error: TEXT.quota(notBefore, en) };
        // A video's refusal (a brief's too) is the video budget's: lecture rows (no video asked) go on. Any other row's stops the batch.
        if (MEDIA_KINDS.includes(c.row.kind)) halt.videos ??= stop;
        else halt.stop ??= stop;
        data = { status: "pending", notBefore, error: stop.error };
      } else if (isAuthError(err)) {
        const notBefore = new Date(t.getTime() + P.authDeferMs);
        halt.stop ??= { kind: "auth", notBefore, error: say(TEXT.auth, en) };
        data = { status: "pending", notBefore, error: say(TEXT.auth, en) };
      } else {
        const attempts = c.row.attempts + 1;
        const notBefore = new Date(t.getTime() + P.retryMs);
        data = attempts < P.maxAttempts
          ? { status: "pending", attempts, notBefore, error: TEXT.retry(notBefore, en) }
          : { status: "error", attempts, error: err instanceof SweepFail ? say(err.text, en) : TEXT.failed(reasonOf(err, en), en) };
      }
      console.warn(`[concept-nlm] ${c.row.kind} ${c.row.id}: ${err instanceof Error ? err.message : String(err)}`);
      await write(c, { ...patch, ...data });
    };

    const kickOne = async (c: Claimed) => {
      const t = clock();
      // A row that keeps failing (a counted failure since its last arm, an error still on it) is given up staleAfterMs
      // after that arm: `createdAt`, which every re-arm („nochmal“, a re-port) resets. Quota, sign-in, limit and
      // no-service waits count no attempt: such a row waits until its cause clears, however long that takes.
      if (c.row.error && c.row.attempts > 0 && t.getTime() - c.row.createdAt.getTime() > P.staleAfterMs) {
        await write(c, { status: "error", error: say(TEXT.stale, en), notBefore: null });
        return;
      }
      try {
        if (await kick(c)) out.kicked++;
      } catch (err) {
        await fail(c, err).catch((e) => console.error(`[concept-nlm] ${c.row.id}: failure not recorded:`, e));
      }
    };

    let claimed = 0;
    let claiming: Promise<unknown> = Promise.resolve();
    /** Claims are serialised: two workers asking at once must not race for the same oldest row. */
    const nextDue = (): Promise<Claimed | null> => {
      const p = claiming.then(async (): Promise<Claimed | null> => {
        if (halt.stop || claimed >= P.kickBatch) return null;
        // The cap holds across processes: this user's kickoffs in flight anywhere, this pool's own included.
        if ((await kickoffsInFlight(userId, clock())) >= P.concurrency) return null;
        // a video only one at a time, VIDEO_GAP_MS after the last one started; a lecture notebook never waits for that
        const videos = !halt.videos && (!spaced || (await videoSlotFree(userId, clock())));
        const [c] = await claimDue(userId, clock(), 1, videos ? undefined : "lecture", halt.creates ? "with" : undefined, autoOn);
        if (c) claimed++;
        return c ?? null;
      }).catch((err) => {
        console.error("[concept-nlm] claim failed:", err);
        return null;
      });
      claiming = p;
      return p;
    };
    if (kicking.has(userId)) {
      console.log(`[concept-nlm] ${userId}: checked ${out.checked}, kickoffs already running here`);
      return out;
    }
    kicking.add(userId);
    try {
      await pool(nextDue, P.concurrency, kickOne, () => !!halt.stop);
    } finally {
      kicking.delete(userId);
    }

    // The rest of this batch waits for the same window instead of hearing the same refusal one by one: after a
    // video's quota refusal the due videos, after the notebook limit the rows without a notebook, after a STOP every due row.
    const rest = () => Math.max(0, P.kickBatch - claimed);
    if (halt.videos) claimed += await deferDue(halt.videos, rest(), "video");
    if (halt.creates) claimed += await deferDue(halt.creates, rest(), undefined, "without");
    if (halt.stop) claimed += await deferDue(halt.stop, rest());
    const stopped = [halt.stop && `, stopped (${halt.stop.kind}) until ${halt.stop.notBefore.toISOString()}`,
      halt.videos && `, videos stopped (quota) until ${halt.videos.notBefore.toISOString()}`,
      halt.creates && `, creates stopped (limit) until ${halt.creates.notBefore.toISOString()}`].filter(Boolean).join("");
    console.log(`[concept-nlm] ${userId}: checked ${out.checked}, kicked ${out.kicked}${stopped}`);
  } catch (err) {
    console.error(`[concept-nlm] sweep for ${userId} failed:`, err);
  }
  return out;
}
