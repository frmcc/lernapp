// Hörsaal-Modus (docs/concepts-hall.md): the browser half — the lecture's PDF read once into memory and drawn slide by slide
// with pdf.js (unpdf's build, loaded only when a hall opens), full screen, and the screen kept awake. Flips draw from a small
// cache of finished renders: the old slide stays until the new one is complete, so a press never shows a blank frame, and
// the next slides are ready before they are needed. No React.

import type { getDocumentProxy } from "unpdf";
import { getWakeLock, type WakeLockSentinelLike } from "@/lib/ui/browser-media";

type PdfDoc = Awaited<ReturnType<typeof getDocumentProxy>>;

/** Rendered slides kept at once: the one on screen, the two after it and the one before (each a few MB of pixels). */
const CACHE_PAGES = 4;
/** Sharper than 2× buys nothing on a laptop and costs memory. */
const MAX_DPR = 2;
/** The slide is small in the hall (the projector shows it big; the AI part below is the focus). */
const SLIDE_SHARE = 0.5;

export type HallLoadFailure = "http" | "not-pdf" | "unreadable";

/** Why the slides could not be shown: the file's request failed (`status`), it is no PDF (a DOCX upload), or pdf.js
 *  could not read it. */
export class HallLoadError extends Error {
  constructor(readonly failure: HallLoadFailure, readonly status = 0) {
    super(`lecture hall: ${failure}${status ? ` (${status})` : ""}`);
  }
}

/** The slides as the hall draws them. */
export interface SlideDeck {
  pageCount: number;
  /** A page rendered to fit the screen at its pixel density, from the cache when it is there. */
  render(page: number): Promise<HTMLCanvasElement>;
  /** Keeps exactly these pages rendered (the one on screen first, then the ones wanted next): any other render is
   *  dropped, the missing ones are rendered one after the other, and a newer call drops what an older one still had queued. */
  warm(pages: readonly number[]): void;
  destroy(): void;
}

function deckOf(doc: PdfDoc): SlideDeck {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  // the largest the hall ever shows a slide: its strip, at most half the screen each way; a smaller box scales it down
  const box = { width: (window.screen.width || window.innerWidth) * SLIDE_SHARE, height: (window.screen.height || window.innerHeight) * SLIDE_SHARE };
  const cache = new Map<number, Promise<HTMLCanvasElement>>(); // insertion order = age
  const release = (job: Promise<HTMLCanvasElement>) => void job.then((c) => { c.width = 0; c.height = 0; }, () => {});
  let destroyed = false;
  let generation = 0;
  let queue: Promise<void> = Promise.resolve();

  const renderPage = async (page: number): Promise<HTMLCanvasElement> => {
    const p = await doc.getPage(page);
    const base = p.getViewport({ scale: 1 });
    const viewport = p.getViewport({ scale: Math.min(box.width / base.width, box.height / base.height) * dpr });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    await p.render({ canvas, viewport }).promise;
    p.cleanup();
    return canvas;
  };

  const render = (page: number): Promise<HTMLCanvasElement> => {
    const hit = cache.get(page);
    if (hit) {
      cache.delete(page); // it becomes the newest
      cache.set(page, hit);
      return hit;
    }
    const job = renderPage(page);
    cache.set(page, job);
    job.catch(() => { if (cache.get(page) === job) cache.delete(page); }); // a failed render is tried again next time
    for (const [old, oldJob] of cache) {
      if (cache.size <= CACHE_PAGES) break;
      cache.delete(old);
      release(oldJob);
    }
    return job;
  };

  const warm = (pages: readonly number[]) => {
    const keep = new Set(pages);
    for (const [page, job] of cache) {
      if (keep.has(page)) continue;
      cache.delete(page); // a slide left behind gives its place to the next ones
      release(job);
    }
    const gen = ++generation;
    for (const page of pages) {
      queue = queue.then(async () => {
        if (destroyed || gen !== generation || page < 1 || page > doc.numPages || cache.has(page)) return;
        await render(page).catch(() => {});
      });
    }
  };

  const destroy = () => {
    destroyed = true;
    for (const job of cache.values()) release(job);
    cache.clear();
    void doc.loadingTask.destroy().catch(() => undefined);
  };

  return { pageCount: doc.numPages, render, warm, destroy };
}

/** The PDF behind `url`, read whole (the lecture hall's network may drop later). A response that is no PDF — a Word
 *  upload — is refused before pdf.js loads. */
export async function openSlideDeck(url: string, signal: AbortSignal): Promise<SlideDeck> {
  const res = await fetch(url, { signal, credentials: "same-origin" });
  if (!res.ok) throw new HallLoadError("http", res.status);
  if (!/application\/pdf/i.test(res.headers.get("content-type") ?? "")) throw new HallLoadError("not-pdf");
  const bytes = new Uint8Array(await res.arrayBuffer());
  let doc: PdfDoc;
  try {
    const { getDocumentProxy } = await import("unpdf");
    doc = await getDocumentProxy(bytes, { verbosity: 0 });
  } catch {
    throw new HallLoadError("unreadable");
  }
  if (signal.aborted) {
    void doc.loadingTask.destroy().catch(() => undefined);
    throw new HallLoadError("unreadable");
  }
  return deckOf(doc);
}

/** Copies a rendered slide onto the visible canvas. A size change clears the canvas, and the copy follows in the same
 *  task, so no blank frame is ever painted. */
export function paintSlide(target: HTMLCanvasElement, slide: HTMLCanvasElement): void {
  if (target.width !== slide.width) target.width = slide.width;
  if (target.height !== slide.height) target.height = slide.height;
  target.getContext("2d")?.drawImage(slide, 0, 0);
}

/** Whether this browser can put the page full screen (iPhone Safari cannot). */
export const fullscreenAvailable = (): boolean => typeof document !== "undefined" && !!document.fullscreenEnabled;

/** Full screen on or off for the whole page (the hall fills it). A refusal (no user gesture) is ignored. */
export function toggleFullscreen(): void {
  const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  void done.catch(() => {});
}

/** Keeps the screen on while the hall is visible (a slide can stay up for minutes); null where the browser has no wake
 *  lock or refuses it. The lock falls when the tab is hidden, so the hall asks again when it comes back. */
export async function keepScreenAwake(): Promise<WakeLockSentinelLike | null> {
  try {
    return (await getWakeLock()?.request("screen")) ?? null;
  } catch {
    return null;
  }
}
