// Konzept-Lernen × Merkbilder sweep (docs/concepts-merkbild.md): claims due pending ConceptImage
// rows sequentially (manual presses first), yields to class-0 interactive team tasks (grading/appeals) and a sprint's refill,
// draws 1 image per row on the subscription the account runs on (`src/lib/llm/subscription-picture.ts`, never a paid API),
// stores the verified bytes privately in blob storage, and updates the row under CAS lease.
// Callers: api/concepts/images, api/concepts/team/drain, api/concepts/upload (each in `after()`). Never throws.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  IMAGE_POLICY,
  claimDueImages,
  imageAccess,
  writeClaimedImage,
  type ClaimedImage,
} from "@/lib/concepts/concept-image-store";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import { quotaResetAt } from "@/lib/concepts/concept-team-policy";
import {
  extForImageMime,
  type GeminiCliImageResult,
} from "@/lib/llm/gemini-cli-image";
import { isQuotaText } from "@/lib/llm/gemini-cli-quota-text";
import { drawPicture, picturesAllowed } from "@/lib/llm/subscription-picture";
import { deleteFile, uploadFile } from "@/lib/platform/blob-storage";
import { isWorkerService } from "@/lib/platform/service-role";
import { conceptImageBriefFor } from "@/lib/quiz/concept-image-prompt";

export interface ImageSweepResult {
  generated: number;
  deferred: number;
  failed: number;
  yielded: boolean;
}

export interface ImageSweepDeps {
  /** Seam for offline suites: generates image bytes without spawning a CLI. `prompt` is Google's, `chatgpt` the other one. */
  generateImage?: (prompt: string, opts: { userId: string; chatgpt: string }) => Promise<GeminiCliImageResult>;
  /** Seam for offline suites: saves image bytes and returns the storage URL. */
  saveBlob?: (objectPath: string, bytes: Buffer, mimeType: string) => Promise<string>;
  /** Seam for offline suites: deletes an overwritten blob if the extension changed. */
  deleteBlob?: (url: string) => Promise<void>;
  /** Seam for offline suites: overrides `picturesAllowed`. */
  allowCli?: (userId: string) => Promise<boolean>;
}

/** Deterministic per-row storage object path: regenerating overwrites the same path when MIME stays identical. */
export const imagePathOf = (userId: string, rowId: string, ext: ".jpg" | ".png" | ".webp"): string =>
  `users/${userId}/concept-images/${rowId}${ext}`;

/** Users whose Merkbild sweep is currently running in this process. */
const sweepingUsers = new Set<string>();

function hhmmBerlin(d: Date): string {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

const AUTH_ERROR_RE = /no gemini-abo login|provider not available|not enabled for this account|not signed in|sign[- ]?in|unauthenticated|authentication|login required|expired token/i;

function isAuthFailure(msg: string): boolean {
  return AUTH_ERROR_RE.test(msg);
}

/** What he waits for right now: a grade or an appeal — [2026-12-30] and the questions a Klausur-Sprint's next Runde lacks
 *  (docs/concepts-sprint.md › "Between two sittings"): both share the pictures' Abo logins. */
async function hasInteractiveTasks(userId: string, now: Date): Promise<boolean> {
  const count = await prisma.conceptTask.count({
    where: {
      userId,
      status: { in: ["queued", "parked"] },
      AND: [
        { OR: [{ priorityClass: { lte: PRIORITY_CLASS.interactive } }, { run: { is: { kind: "sprint" } } }] },
        { OR: [{ notBefore: null }, { notBefore: { lte: now } }] },
      ],
    },
  });
  return count > 0;
}

/**
 * Process up to `IMAGE_POLICY.batchLimit` due Merkbild rows sequentially for one account.
 * Strictly skipped on `uni-worker`, skipped for accounts on no subscription, and yields whenever class-0
 * interactive grading/appeal tasks are queued so live study grading is never delayed.
 */
export async function sweepConceptImages(
  userId: string,
  now: Date = new Date(),
  deps: ImageSweepDeps = {},
): Promise<ImageSweepResult> {
  const out: ImageSweepResult = { generated: 0, deferred: 0, failed: 0, yielded: false };
  const t0 = Date.now();
  const clock = () => new Date(now.getTime() + (Date.now() - t0));

  try {
    if (isWorkerService()) return out;
    if (!(await imageAccess(userId))) return out;
    const allowCli = deps.allowCli ?? picturesAllowed;
    if (!(await allowCli(userId))) return out;

    if (sweepingUsers.has(userId)) return out;
    sweepingUsers.add(userId);

    const generateImage = deps.generateImage ?? ((google, { userId: id, chatgpt }) => drawPicture({ google, chatgpt }, { userId: id }));
    const saveBlob = deps.saveBlob ?? ((objectPath, bytes, mimeType) => uploadFile(objectPath, bytes, mimeType, { exact: true }));
    const deleteBlob = deps.deleteBlob ?? deleteFile;

    try {
      const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { language: true } });
      const en = cfg?.language === "english";
      const language = en ? "english" : "german";

      const write = (c: ClaimedImage, data: Prisma.ConceptImageUpdateInput) =>
        writeClaimedImage(c, data, true).catch((err) => {
          console.error(`[concept-image] write ${c.row.id} failed:`, err);
          return false;
        });

      let batchStop: { notBefore: Date; error: string } | null = null;

      for (let i = 0; i < IMAGE_POLICY.batchLimit; i++) {
        if (batchStop) break;
        if (i > 0 && !(await imageAccess(userId))) break; // switched off while the last picture was made
        if (await hasInteractiveTasks(userId, clock())) {
          out.yielded = true;
          break;
        }
        const [claimed] = await claimDueImages(userId, clock(), 1);
        if (!claimed) break;

        try {
          const brief = await conceptImageBriefFor(userId, claimed.row.conceptId, language);
          if (!brief) {
            await write(claimed, {
              status: "error",
              error: en ? "Concept no longer exists." : "Konzept nicht mehr vorhanden.",
              notBefore: null,
            });
            out.failed++;
            continue;
          }

          const img = await generateImage(brief.prompt, { userId, chatgpt: brief.picturePrompt });
          const ext = extForImageMime(img.mimeType);
          const url = await saveBlob(imagePathOf(userId, claimed.row.id, ext), img.bytes, img.mimeType);
          const oldFile = claimed.row.imageFile;

          const saved = await write(claimed, {
            status: "ready",
            imageFile: url,
            mimeType: img.mimeType,
            imageBytes: img.bytes.length,
            altText: brief.altText,
            attempts: 0,
            error: null,
            notBefore: null,
            completedAt: clock(),
          });

          if (saved) {
            out.generated++;
            if (oldFile && oldFile !== url) {
              await deleteBlob(oldFile).catch((e) =>
                console.warn(`[concept-image] removing replaced blob for ${claimed.row.id} failed:`, e));
            }
          } else {
            // its row (or its lecture) was deleted while the picture was made: no row names this file, nobody else would remove it
            const gone = (await prisma.conceptImage.count({ where: { id: claimed.row.id } })) === 0;
            console.warn(`[concept-image] ${claimed.row.id}: ${gone ? "deleted while its picture was made" : "lease lost after upload"}`);
            if (gone) await deleteBlob(url).catch((e) => console.warn(`[concept-image] removing the file of deleted ${claimed.row.id} failed:`, e));
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const t = clock();
          console.warn(`[concept-image] ${claimed.row.id} failed: ${msg.slice(0, 240)}`);

          if (isQuotaText(msg)) {
            const notBefore = new Date(quotaResetAt(err, t.getTime()) ?? t.getTime() + IMAGE_POLICY.quotaDefaultDeferMs);
            const text = en
              ? `Subscription quota used up until ${hhmmBerlin(notBefore)} — memory image will retry then.`
              : `Abo-Kontingent leer bis ${hhmmBerlin(notBefore)} — Merkbild kommt danach.`;
            await write(claimed, { status: "pending", notBefore, error: text });
            batchStop = { notBefore, error: text };
            out.deferred++;
          } else if (isAuthFailure(msg)) {
            const notBefore = new Date(t.getTime() + IMAGE_POLICY.authDeferMs);
            const text = en
              ? "No subscription account available — memory image paused."
              : "Kein Abo-Konto verfügbar — Merkbild wartet.";
            await write(claimed, { status: "pending", notBefore, error: text });
            batchStop = { notBefore, error: text };
            out.deferred++;
          } else {
            const attempts = claimed.row.attempts + 1;
            if (attempts >= IMAGE_POLICY.maxAttempts) {
              await write(claimed, {
                status: "error",
                attempts,
                notBefore: null,
                error: en ? "Memory image could not be created." : "Merkbild konnte nicht erstellt werden.",
              });
              out.failed++;
            } else {
              const notBefore = new Date(t.getTime() + IMAGE_POLICY.retryMs);
              await write(claimed, {
                status: "pending",
                attempts,
                notBefore,
                error: en
                  ? `Memory image failed — retrying after ${hhmmBerlin(notBefore)}.`
                  : `Merkbild fehlgeschlagen — neuer Versuch ab ${hhmmBerlin(notBefore)}.`,
              });
              out.deferred++;
            }
          }
        }
      }

      if (batchStop) {
        const rest = await claimDueImages(userId, clock(), IMAGE_POLICY.batchLimit);
        for (const c of rest) {
          await write(c, { status: "pending", notBefore: batchStop.notBefore, error: batchStop.error });
          out.deferred++;
        }
      }

      if (out.generated || out.deferred || out.failed) {
        console.log(
          `[concept-image] ${userId}: generated ${out.generated}, deferred ${out.deferred}, failed ${out.failed}${out.yielded ? " (yielded)" : ""}`,
        );
      }
    } finally {
      sweepingUsers.delete(userId);
    }
  } catch (err) {
    console.error(`[concept-image] sweep for ${userId} failed:`, err);
  }
  return out;
}
