/**
 * Browser-API shim for the Screen Wake Lock: a minimal typing with its feature probe (getWakeLock), read by the
 * Hörsaal (`src/lib/concepts/lecture-hall-pdf.ts`, `src/hooks/useLectureHall.ts`). No React. The Web Speech, silent-WAV
 * and recorder shims served v1's interactive quiz and tutor voice and left with v1 on 2026-11-29.
 */

// --- Minimal Screen Wake Lock typings (not in the default DOM lib everywhere) ---
export interface WakeLockSentinelLike {
  release(): Promise<void>;
  addEventListener(type: "release", listener: () => void): void;
}

export function getWakeLock(): { request(type: "screen"): Promise<WakeLockSentinelLike> } | null {
  if (typeof navigator === "undefined") return null;
  const n = navigator as unknown as {
    wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> };
  };
  return n.wakeLock ?? null;
}
