"use client";
// llm · useAboQuota: the Abo quota for the sidebar meter and its details — a polled read, the total per window, the details' open state
// (/api/admin/abo-quota on mount and every five minutes while he is there; every login anew on „Aktualisieren“; a minute clock for the countdowns).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AboQuotaView } from "@/lib/llm/gemini-cli-quota";
import { aboQuotaTotal } from "@/lib/llm/gemini-cli-quota-total";
import { touchedWithin } from "@/lib/ui/recent-touch";

/** The countdowns („wieder voll in 3 h 12 min“) move by the minute. */
const CLOCK_MS = 60_000;
/** The meter's poll: half the server's ten-minute cache (`src/lib/llm/gemini-cli-quota.ts › QUOTA_TTL_MS`), so a read is
 *  never much older than that; only while the page shows and was touched lately (src/lib/ui/recent-touch.ts). */
const POLL_MS = 5 * 60_000;
/** Opening the details looks again when the last look is older than this. */
const DETAILS_STALE_MS = 60_000;

/** One GET of the view; null when it failed (the views say so and keep the last one). */
async function fetchAboQuota(refresh: boolean): Promise<AboQuotaView | null> {
  try {
    const res = await fetch(`/api/admin/abo-quota${refresh ? "?refresh=1" : ""}`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as AboQuotaView) : null;
  } catch {
    return null;
  }
}

/** `adminSettings`: the route is the owner's (ADMIN_EMAILS); for anyone else the hook asks nothing and hands back
 *  `aboQuota: null`, so the meter does not render. */
export function useAboQuota({ adminSettings }: { adminSettings: boolean }) {
  const [view, setView] = useState<AboQuotaView | null>(null);
  const [loading, setLoading] = useState(adminSettings);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // The meter's details (src/components/llm/AboQuotaDetails.tsx); Escape closes them through quotaEscape.
  const [detailsOpen, setDetailsOpen] = useState(false);
  const lastLookRef = useRef(0);

  const take = useCallback((data: AboQuotaView | null) => {
    if (data) setView(data);
    setFailed(!data);
    setLoading(false);
    setNow(Date.now());
  }, []);

  /** One look: the server answers from its cache where it can. */
  const look = useCallback((refresh: boolean) => {
    lastLookRef.current = Date.now();
    return fetchAboQuota(refresh);
  }, []);

  // The first look on mount, then the poll; a page that comes back into view after a pause looks at once.
  useEffect(() => {
    if (!adminSettings) return;
    let alive = true;
    const poll = (first: boolean) => {
      if (document.visibilityState !== "visible" || !(first || touchedWithin())) return;
      void look(false).then((data) => {
        if (alive) take(data);
      });
    };
    const onVisible = () => {
      if (Date.now() - lastLookRef.current >= POLL_MS) poll(true);
    };
    poll(true);
    const id = window.setInterval(() => poll(false), POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [adminSettings, look, take]);

  // The countdowns' clock.
  useEffect(() => {
    if (!adminSettings) return;
    const id = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(id);
  }, [adminSettings]);

  /** „Aktualisieren“: every login read anew — a login busy with a generation keeps its last read. */
  const refresh = useCallback(() => {
    setLoading(true);
    void look(true).then(take);
  }, [look, take]);

  const toggleDetails = useCallback(() => {
    setDetailsOpen((open) => !open);
    if (Date.now() - lastLookRef.current >= DETAILS_STALE_MS) void look(false).then(take);
  }, [look, take]);
  const closeDetails = useCallback(() => setDetailsOpen(false), []);
  /** For `src/hooks/useEscapeCascade.ts › closeTopmostOverlay`: closes the details; true when it consumed the press. */
  const quotaEscape = () => {
    if (!detailsOpen) return false;
    setDetailsOpen(false);
    return true;
  };

  // The account's logins as one share per window (the meter's two bars), moving with the clock.
  const total = useMemo(() => (view ? aboQuotaTotal(view, now) : null), [view, now]);

  const aboQuota = adminSettings ? { view, total, loading, failed, now, refresh, detailsOpen, toggleDetails, closeDetails } : null;
  return { aboQuota, quotaEscape };
}

export type UseAboQuotaResult = ReturnType<typeof useAboQuota>;
/** What the meter and its details take as their `aboQuota` prop. */
export type AboQuotaState = NonNullable<UseAboQuotaResult["aboQuota"]>;
