"use client";
// concepts · useConceptImages: Merkbilder in the team library — status map, polling, create / regenerate / retry

import { useCallback, useEffect, useRef, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";
import {
  IMAGE_POLL_MS,
  type ConceptImageAction,
  type ConceptImageActionReason,
  type ConceptImageActionResult,
  type ConceptImagesHost,
  type ConceptImagesResponse,
} from "@/lib/concepts/concept-image-contract";
import type { LectureBuildView } from "@/lib/concepts/library-views";
import { requestTimeout } from "@/lib/concepts/runde-sync";
import type { BgTask } from "@/lib/jobs/bg-tasks";

export interface UseConceptImagesParams {
  /** Concepts granted, engine "team" and „Merkbilder“ on; false keeps the hook inert (no request, no timer). */
  active: boolean;
  activeTab: string;
  bgTasks: BgTask[];
  deskBuilds: readonly LectureBuildView[] | null;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

const IMAGES_URL = "/api/concepts/images";
const NO_BUSY: ReadonlySet<string> = new Set();
const NO_IDS: ReadonlySet<string> = new Set();
const MIN_POLL_MS = IMAGE_POLL_MS;
const SETTLE_MS = 5_000;
const FIRST_READ_RETRY_MS = 15_000;

type Reply = { status: number; body: unknown };

async function send(init?: RequestInit): Promise<Reply> {
  try {
    const res = await fetch(IMAGES_URL, { ...init, signal: requestTimeout(globalThis.AbortSignal) });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch (err) {
    console.error("Concept images request failed:", err);
    return { status: 0, body: null };
  }
}

const isResponse = (b: unknown): b is ConceptImagesResponse =>
  !!b && typeof b === "object" && typeof (b as ConceptImagesResponse).images === "object"
  && typeof (b as ConceptImagesResponse).enabled === "boolean";

const REASONS: Readonly<Record<ConceptImageActionReason, readonly [string, string, boolean]>> = {
  up_to_date: ["Merkbild ist schon da", "Memory image is already there", false],
  in_progress: ["Merkbild wird schon erstellt", "Memory image is already being created", false],
  not_found: ["Nicht gefunden", "Not found", true],
  no_abo: ["Merkbilder laufen nur über ein Abo (Google oder ChatGPT).", "Memory images only run on a subscription (Google or ChatGPT).", true],
  off: ["Merkbilder sind ausgeschaltet (Einstellungen › Erweitert).", "Memory images are switched off (Settings › Advanced).", true],
};
const isReason = (r: unknown): r is ConceptImageActionReason =>
  typeof r === "string" && Object.prototype.hasOwnProperty.call(REASONS, r);

function armedText(action: ConceptImageAction["action"], de: boolean): string {
  if (action === "regenerate") return de ? "Neues Merkbild wird erstellt" : "Generating a new memory image";
  if (action === "retry") return de ? "Merkbild: neuer Versuch läuft" : "Memory image: trying again";
  return de ? "Merkbild wird erstellt" : "Creating memory image";
}

/**
 * Called only by `useConceptDesk.ts` (hooks rule 2). Reads `GET /api/concepts/images` whenever the
 * library tab is entered or an upload/build settles, polls at `pollMs` while rows are generating on
 * the visible library tab, and exposes `makeImage`, `regenerateImage`, and `retryImage`.
 */
export function useConceptImages({
  active,
  activeTab,
  bgTasks,
  deskBuilds,
  addToast,
  language,
}: UseConceptImagesParams): ConceptImagesHost | null {
  const de = language !== "english";
  const [data, setData] = useState<ConceptImagesResponse | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(NO_BUSY);
  const busyRef = useRef<ReadonlySet<string>>(NO_BUSY);
  const sentRef = useRef(0);
  const appliedRef = useRef(0);
  const staleRef = useRef<number | null>(null);
  const [stale, setStale] = useState(false);

  const activeRef = useRef(active);
  const tabRef = useRef(activeTab);
  useEffect(() => {
    activeRef.current = active;
    tabRef.current = activeTab;
  }, [active, activeTab]);

  const buildsRef = useRef<ReadonlySet<string>>(NO_IDS);
  const leftRef = useRef(new Map<string, number>());

  const load = useCallback(async (): Promise<boolean> => {
    if (!activeRef.current) return false;
    const seq = ++sentRef.current;
    const r = await send();
    if (r.status !== 200 || !isResponse(r.body) || seq < appliedRef.current) return false;
    appliedRef.current = seq;
    if (staleRef.current !== null && seq > staleRef.current) {
      staleRef.current = null;
      setStale(false);
    }
    setData(r.body);
    return true;
  }, []);

  const onLibrary = active && activeTab === "library";
  const doneUploads = bgTasks.filter((t) => t.kind === "upload" && t.status === "done").map((t) => t.id).join(",");
  const buildIds = [...new Set((deskBuilds ?? []).map((b) => b.lectureId))].sort().join(",");
  useEffect(() => {
    const now = Date.now();
    const ids: ReadonlySet<string> = new Set(buildIds ? buildIds.split(",") : []);
    for (const [id, t] of leftRef.current) if (now - t >= SETTLE_MS || ids.has(id)) leftRef.current.delete(id);
    for (const id of buildsRef.current) if (!ids.has(id)) leftRef.current.set(id, now);
    buildsRef.current = ids;
    if (!onLibrary) return;
    const settle = Math.max(0, ...[...leftRef.current.values()].map((t) => t + SETTLE_MS - now));
    const reads = [0, ...(settle > 0 ? [settle] : [])].map((ms) => window.setTimeout(() => { void load(); }, ms));
    return () => reads.forEach((t) => window.clearTimeout(t));
  }, [onLibrary, doneUploads, buildIds, load]);

  const served = typeof data?.pollMs === "number" ? Math.max(MIN_POLL_MS, data.pollMs) : null;
  const pollMs = !active
    ? null
    : (data === null || stale) && onLibrary
      ? Math.min(served ?? FIRST_READ_RETRY_MS, FIRST_READ_RETRY_MS)
      : served;

  useEffect(() => {
    if (pollMs === null) return;
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible" && tabRef.current === "library") await load();
      if (!stopped) timer = window.setTimeout(() => { void tick(); }, pollMs);
    };
    timer = window.setTimeout(() => { void tick(); }, pollMs);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [pollMs, load]);

  const post = useCallback(async (action: ConceptImageAction, key: string) => {
    if (!activeRef.current || busyRef.current.has(key)) return;
    busyRef.current = new Set([...busyRef.current, key]);
    setBusy(busyRef.current);
    const r = await send({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action),
    });
    const body = (r.body ?? null) as (Partial<ConceptImageActionResult> & { error?: unknown }) | null;
    if (r.status === 202) {
      addToast("success", armedText(action.action, de));
    } else if ((r.status === 409 || r.status === 404 || r.status === 403) && isReason(body?.reason)) {
      const [deText, enText, refused] = REASONS[body.reason];
      addToast(refused ? "error" : "success", de ? deText : enText);
    } else {
      addToast("error", de ? "Merkbild: ging nicht — versuch es nochmal." : "Memory image: that did not work — try again.");
    }
    const after = sentRef.current;
    if (!(await load()) && activeRef.current && appliedRef.current <= after) {
      staleRef.current = after;
      setStale(true);
    }
    busyRef.current = new Set([...busyRef.current].filter((k) => k !== key));
    setBusy(busyRef.current);
  }, [addToast, de, load]);

  const makeImage = useCallback((conceptId: string) => {
    void post({ action: "create", conceptId }, `c:${conceptId}`);
  }, [post]);

  const regenerateImage = useCallback((conceptId: string) => {
    void post({ action: "regenerate", conceptId }, `c:${conceptId}`);
  }, [post]);

  const retryImage = useCallback((id: string) => {
    void post({ action: "retry", id }, `r:${id}`);
  }, [post]);

  if (!active || data === null) return null;
  return {
    enabled: data.enabled,
    images: data.images,
    busy,
    makeImage,
    regenerateImage,
    retryImage,
  };
}
