/**
 * The request bodies of the Konzept-Lernen Runde and tap routes (book §6.1, §6.4; split from the
 * routes and the attempt writer so a suite can pin them, P8 review C08 / RULES-01), pure: an
 * answer's shape (`attemptRequestOf`, the Runde route's 400), its sizes (`attemptRequestRefusal`,
 * the attempt writer's 400/413 — every free-text field has a cap), its sketches (`sketchesOf`),
 * and a tap's action (`tapRequestOf`, own names only, never an inherited key). No query.
 */
import type { Refused } from "@/lib/concepts/concept-attempt-grade";
import { MAX_ATTEMPT_IMAGES, MAX_ATTEMPT_IMAGE_CHARS, type AttemptRequest } from "@/lib/concepts/study-views";

/** Answer text per attempt (a deep answer included). */
export const MAX_ATTEMPT_TEXT = 40_000;
/** A statement's reason, a procedure's self-explanation or interpretation (a few sentences). */
export const MAX_ATTEMPT_REASON = 4_000;
/** A list answer: at most this many lines, each at most `MAX_MEMBER_CHARS`. */
export const MAX_ATTEMPT_MEMBERS = 40;
export const MAX_MEMBER_CHARS = 400;
/** A procedure's number fields: at most this many, each value at most `MAX_FIELD_CHARS`. */
export const MAX_ATTEMPT_FIELDS = 40;
export const MAX_FIELD_CHARS = 200;
/** Ids and short tokens: item, client attempt, chain step, option letter, a field's key. */
const MAX_ID_CHARS = 200;
const IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);

const CONFIDENCES = ["guess", "unsure", "sure"] as const;
/** His taps on a recorded answer (`src/app/api/concepts/attempts/[id]/route.ts`). */
export const TAP_ACTIONS = ["override", "appeal", "regrade", "seen"] as const;
export type TapAction = (typeof TAP_ACTIONS)[number];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const optString = (v: unknown) => v === undefined || v === null || typeof v === "string";
const stringList = (v: unknown) => v === undefined || (Array.isArray(v) && v.every((x) => typeof x === "string"));

/** The answer as `recordAttempt` reads it; null when the body is no object or a field has the wrong
 *  type. Sizes are `attemptRequestRefusal`'s, images and chain steps the attempt writer's. */
export function attemptRequestOf(b: unknown): AttemptRequest | null {
  if (!isObject(b)) return null;
  const fields = b.fields;
  const fieldsOk = fields === undefined || (isObject(fields) && Object.values(fields).every((x) => typeof x === "string"));
  const sketchesOk = b.sketches === undefined || (Array.isArray(b.sketches) && b.sketches.every((s) => isObject(s) && typeof s.label === "string" && typeof s.image === "string"));
  const confidence = b.confidence ?? null;
  if (typeof b.itemId !== "string" || !b.itemId || typeof b.clientAttemptId !== "string" || !b.clientAttemptId.trim()) return null;
  if (![b.stepId, b.text, b.choice, b.reason].every(optString) || !stringList(b.members) || !fieldsOk || !sketchesOk) return null;
  if (b.verdict !== undefined && typeof b.verdict !== "boolean") return null;
  if (confidence !== null && !CONFIDENCES.includes(confidence as (typeof CONFIDENCES)[number])) return null;
  const answerMs = typeof b.answerMs === "number" && Number.isFinite(b.answerMs) && b.answerMs >= 0 ? b.answerMs : 0;
  return {
    itemId: b.itemId, clientAttemptId: b.clientAttemptId, stepId: (b.stepId as string | null) ?? undefined, text: (b.text as string | null) ?? undefined,
    members: b.members as string[] | undefined, choice: (b.choice as string | null) ?? undefined, verdict: b.verdict as boolean | undefined, reason: (b.reason as string | null) ?? undefined,
    fields: fields as Record<string, string> | undefined, sketches: b.sketches as AttemptRequest["sketches"], confidence: confidence as AttemptRequest["confidence"],
    guessed: b.guessed === true, dontKnow: b.dontKnow === true, answerMs,
  };
}

/** Why an answer cannot be stored, or null: 400 without a client attempt id or with an id-sized
 *  field too long; 413 when a text field is over its cap (text, reason, a list line, a number
 *  field) or a list or the fields have too many entries — every one of them is stored, and a
 *  reason goes to the micro-grader. */
export function attemptRequestRefusal(req: AttemptRequest): Refused | null {
  const long = (s: string | null | undefined, max: number) => (s ?? "").length > max;
  if (typeof req.clientAttemptId !== "string" || !req.clientAttemptId.trim() || [req.itemId, req.clientAttemptId, req.stepId, req.choice].some((s) => long(s, MAX_ID_CHARS))) {
    return { ok: false, status: 400, error: "attempt" };
  }
  const members = req.members ?? [], fields = Object.entries(req.fields ?? {});
  const tooLarge = long(req.text, MAX_ATTEMPT_TEXT) || long(req.reason, MAX_ATTEMPT_REASON)
    || members.length > MAX_ATTEMPT_MEMBERS || members.some((m) => long(m, MAX_MEMBER_CHARS))
    || fields.length > MAX_ATTEMPT_FIELDS || fields.some(([k, v]) => long(k, MAX_ID_CHARS) || long(v, MAX_FIELD_CHARS));
  return tooLarge ? { ok: false, status: 413, error: "attempt" } : null;
}

/** A sketch list checked like the ladder's (PNG/JPEG/WebP, base64): ≤ MAX_ATTEMPT_IMAGES,
 *  ≤ MAX_ATTEMPT_IMAGE_CHARS base64 characters in total. */
export function sketchesOf(raw: AttemptRequest["sketches"]): { label: string; data: string; mimeType: string }[] | Refused {
  if (!raw?.length) return [];
  const refuse = (status: 400 | 413, error: string): Refused => ({ ok: false, status, error });
  if (raw.length > MAX_ATTEMPT_IMAGES) return refuse(400, "sketches");
  let total = 0;
  const out: { label: string; data: string; mimeType: string }[] = [];
  for (const s of raw) {
    const m = (s?.image ?? "").match(/^data:([a-z0-9./+-]+);base64,(.+)$/i);
    const mimeType = m ? m[1].toLowerCase() : "image/png";
    const data = (m ? m[2] : s?.image ?? "").replace(/\s+/g, "");
    if (!s?.label?.trim() || !data || !IMAGE_MIMES.has(mimeType) || !/^[A-Za-z0-9+/=]+$/.test(data)) return refuse(400, "sketch");
    if ((total += data.length) > MAX_ATTEMPT_IMAGE_CHARS) return refuse(413, "sketches");
    out.push({ label: s.label.trim().slice(0, 80), data, mimeType });
  }
  return out;
}

/** A tap's action and, for an appeal, its argument; null for anything else — an unknown name, an
 *  inherited one („toString“, „__proto__“) or an appeal without its text. */
export function tapRequestOf(b: unknown): { action: TapAction; text: string | null } | null {
  if (!isObject(b)) return null;
  const action = TAP_ACTIONS.find((a) => a === b.action);
  if (!action || (action === "appeal" && typeof b.text !== "string")) return null;
  return { action, text: action === "appeal" ? (b.text as string) : null };
}
