"use client";
// KeepWarm: while the app is visible and was touched within TOUCH_WINDOW_MS, one cheap request every KEEP_WARM_PING_MS
// keeps Cloud Run's instance from idling out under him (a long Hörsaal read makes no request). That is the old address
// only: the rented server never sleeps, there the ping is one harmless request. Renders nothing.
import { useEffect } from "react";
import { KEEP_WARM_PING_MS, TOUCH_EVENTS, noteTouch, touchedWithin } from "@/lib/ui/recent-touch";

export function KeepWarm() {
  useEffect(() => {
    const touch = () => noteTouch();
    const onVisible = () => { if (document.visibilityState === "visible") noteTouch(Date.now(), false); };
    for (const e of TOUCH_EVENTS) window.addEventListener(e, touch, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisible);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible" && touchedWithin()) void fetch("/api/auth/session", { cache: "no-store" }).catch(() => undefined);
    }, KEEP_WARM_PING_MS);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      for (const e of TOUCH_EVENTS) window.removeEventListener(e, touch, { capture: true });
    };
  }, []);
  return null;
}
