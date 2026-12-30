"use client";
// platform · usePushNotifications: Web Push permission, the subscribe/unsubscribe toggle and its busy guard, VAPID key from the server

import { useCallback, useEffect, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";

/**
 * Convert a base64url VAPID public key into the Uint8Array that the Push API
 * needs for `applicationServerKey`. iOS Safari rejects the raw base64 string
 * (the cause of "enabling notifications does nothing on iPhone"); Chrome was
 * lenient, which hid the bug.
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export interface UsePushNotificationsParams {
  vapidPublicKey?: string | null;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

export function usePushNotifications({ vapidPublicKey, addToast, language }: UsePushNotificationsParams) {
  // Push notification state
  const [pushPermission, setPushPermission] = useState<string>("default");
  const [pushSubscribed, setPushSubscribed] = useState(false);
  // IS-12 — in-flight guard: the subscribe/unsubscribe flow awaits a permission
  // prompt + serviceWorker.ready + a network round-trip, so the toggle needs a
  // busy state (disables re-entrant taps, shows the knob mid-travel).
  const [pushBusy, setPushBusy] = useState(false);

  // Check notification permission on mount. Must run in an effect (not a
  // lazy initializer) so SSR markup and the first client render agree.
  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time external API read, SSR-safe
      setPushPermission(Notification.permission);
      if (Notification.permission === "granted" && "serviceWorker" in navigator) {
        navigator.serviceWorker.ready.then((reg) => {
          reg.pushManager.getSubscription().then((sub) => {
            if (sub) setPushSubscribed(true);
          }).catch(() => {});
        }).catch(() => {});
      }
    }
  }, []);

  const subscribeToPush = useCallback(async () => {
    try {
      if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        addToast("error", language === "german" ? "Push wird in diesem Browser nicht unterstützt." : "Push isn't supported in this browser.");
        return;
      }

      // iOS/iPadOS only deliver web push to a PWA added to the Home Screen.
      const nav = window.navigator as Navigator & { standalone?: boolean };
      const isStandalone = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
      const isIosLike = /iphone|ipad|ipod/i.test(nav.userAgent) || (nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1);
      if (isIosLike && !isStandalone) {
        addToast("error", language === "german"
          ? "Auf dem iPhone/iPad zuerst über Teilen → Zum Home-Bildschirm hinzufügen, dann hier Mitteilungen aktivieren."
          : "On iPhone/iPad, add the app to your Home Screen first (Share → Add to Home Screen), then enable notifications here.");
        return;
      }

      const permission = await Notification.requestPermission();
      setPushPermission(permission);
      if (permission !== "granted") {
        addToast("error", language === "german" ? "Mitteilungen wurden nicht erlaubt." : "Notification permission was denied.");
        return;
      }

      // A wedged service worker or a push-subscribe call that never settles (an
      // iOS/Safari quirk) would otherwise leave the toggle stuck on "One moment…"
      // forever. Bound each async step so a hang surfaces as a normal error and
      // the busy state clears — the user can just try again.
      const withTimeout = <T,>(p: Promise<T>, ms: number, what: string): Promise<T> =>
        Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} timed out`)), ms))]);

      const reg = await withTimeout(navigator.serviceWorker.ready, 12000, "service worker ready");
      // Read at runtime from the server prop (works on Cloud Run without needing
      // the var inlined at build time, which is the usual cause of this error).
      const vapidKey = vapidPublicKey;
      if (!vapidKey) {
        // MC-7: "VAPID" is developer jargon — surface the same warm bilingual
        // failure as every other push error and keep the real cause in the console.
        console.error("Push subscribe error: VAPID public key not configured.");
        addToast("error", language === "german" ? "Mitteilungen konnten nicht aktiviert werden." : "Couldn't enable notifications.");
        return;
      }

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await withTimeout(reg.pushManager.subscribe({
          userVisibleOnly: true,
          // iOS requires a Uint8Array here, not the raw base64 string.
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        }), 25000, "push subscribe");
      }

      const subJson = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: subJson.endpoint, keys: subJson.keys }),
      });
      // Only claim success if the SERVER stored the subscription — otherwise the
      // bell would show "on" while no push row exists and nothing ever arrives.
      if (!res.ok) throw new Error(`subscribe failed: HTTP ${res.status}`);
      setPushSubscribed(true);
      addToast("success", language === "german" ? "Mitteilungen aktiviert." : "Notifications enabled.");
    } catch (err) {
      console.error("Push subscribe error:", err);
      addToast("error", language === "german" ? "Mitteilungen konnten nicht aktiviert werden." : "Couldn't enable notifications.");
    }
  }, [addToast, language, vapidPublicKey]);

  const togglePush = useCallback(async () => {
    // IS-12 — ignore re-entrant taps while a subscribe/unsubscribe is in flight.
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushSubscribed) {
        try {
          const reg = await navigator.serviceWorker.ready;
          const sub = await reg.pushManager.getSubscription();
          if (sub) {
            const endpoint = sub.endpoint;
            await sub.unsubscribe();
            const res = await fetch("/api/push/subscribe", {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ endpoint }),
            });
            if (!res.ok) throw new Error(`unsubscribe failed: HTTP ${res.status}`);
          }
          setPushSubscribed(false);
          addToast("success", language === "german" ? "Mitteilungen deaktiviert." : "Notifications disabled.");
        } catch (err) {
          console.error("Push unsubscribe error:", err);
          addToast("error", language === "german" ? "Mitteilungen konnten nicht deaktiviert werden." : "Couldn't disable notifications.");
        }
      } else {
        await subscribeToPush();
      }
    } finally {
      setPushBusy(false);
    }
  }, [pushBusy, pushSubscribed, subscribeToPush, addToast, language]);

  return { pushPermission, pushSubscribed, pushBusy, togglePush };
}

export type UsePushNotificationsResult = ReturnType<typeof usePushNotifications>;
