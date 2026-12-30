// Konzept-Lernen × Merkbilder, the client's half (docs/concepts-merkbild.md): what
// `GET /api/concepts/images` answers, what its POST takes, and the lightweight ref
// carried on Runde answer verdicts (`VerdictView.image`, `DeepGradeView.image`).
// Pure: no React, no DOM, no fetch, no database, no value imports.

/** pending (queued, running, or deferred until `deferredUntil`) → ready | error. */
export type ConceptImageStatus = "pending" | "ready" | "error";

/** Lightweight ref carried on Runde answer verdicts (only after answer reveal, never on sealed mock answers). */
export interface ConceptImageRef {
  id: string;
  alt: string;
  /** Cache-busting revision token (`updatedAt` ms) so regeneration refreshes the image immediately. */
  rev: string;
}

/** One ConceptImage row as the Bibliothek sees it (never storage URLs, never leaseUntil). */
export interface ConceptImageView {
  id: string;
  lectureId: string;
  conceptId: string;
  status: ConceptImageStatus;
  /** True when image bytes are stored to display via `imageSrcOf(id, rev)` — an earlier picture too, while a new one is
   *  made (`status` pending) or after its tries failed (`status` error). */
  ready: boolean;
  alt: string;
  rev: string;
  /** User-facing text in the account's language, or null. */
  error: string | null;
  /** ISO timestamp while a pending row waits for quota, sign-in, or retry backoff. */
  deferredUntil: string | null;
  /** True while a sweep holds a live lease and is actively generating this row. */
  started?: boolean;
  updatedAt: string;
}

/** `GET /api/concepts/images`. */
export interface ConceptImagesResponse {
  /** Whether pictures can be made: the personal subscription, chosen as the AI source, and „Merkbilder“ on. */
  enabled: boolean;
  /** conceptId → its Merkbild row. */
  images: Record<string, ConceptImageView>;
  /** Poll interval while rows are actively generating or an upload recently closed; null when idle. */
  pollMs: number | null;
}

/** `POST /api/concepts/images`. */
export type ConceptImageAction =
  | { action: "create"; conceptId: string }
  | { action: "regenerate"; conceptId: string }
  | { action: "retry"; id: string }
  | { action: "delete"; id: string };

export type ConceptImageActionReason = "up_to_date" | "in_progress" | "not_found" | "no_abo" | "off";

export interface ConceptImageActionResult {
  armed: number;
  reason?: ConceptImageActionReason;
}

/** Poll interval while a Merkbild is actively being generated (typically 45–90 s). */
export const IMAGE_POLL_MS = 15_000;
/** Slower poll while pending rows are deferred or waiting for a recent upload to close. */
export const IMAGE_POLL_SLOW_MS = 60_000;

/** Authenticated app route serving the private image bytes (never a direct bucket URL). */
export const imageSrcOf = (id: string, rev?: string): string =>
  `/api/concepts/images/${encodeURIComponent(id)}${rev ? `?v=${encodeURIComponent(rev)}` : ""}`;

/** The Bibliothek's Merkbild state and actions handed down from `useConceptDesk` (`src/hooks/useConceptImages.ts`). */
export interface ConceptImagesHost {
  enabled: boolean;
  images: Record<string, ConceptImageView>;
  busy: ReadonlySet<string>;
  makeImage: (conceptId: string) => void;
  regenerateImage: (conceptId: string) => void;
  retryImage: (id: string) => void;
}
