"use client";
// settings · useAboLogin: signing a Google account in for the subscription, and the stored logins' actions (/api/admin/cli-logins)

import { useEffect, useRef, useState } from "react";
import type { GeminiCliLoginsView } from "@/lib/llm/gemini-cli-logins-view";

export type LoginCheck = { id: string; ok: boolean; detail: string; busy?: boolean; untestable?: boolean };

export interface LoginFlow {
  phase: "idle" | "starting" | "waiting" | "exchanging" | "done" | "failed";
  flowId?: string;
  url?: string;
  /** Epoch ms when the server stops waiting for the code. */
  expiresAt?: number;
  email?: string;
  renewed?: boolean;
  error?: string;
  popupBlocked?: boolean;
}

export interface UseAboLoginParams {
  language: string;
  /** Every answer carries the whole pool; the caller's copy is replaced by it. */
  onLogins: (view: GeminiCliLoginsView) => void;
  /** An account was signed in. */
  onSignedIn: () => void;
}

const ROUTE = "/api/admin/cli-logins";
const POPUP_NAME = "google-login";

const post = (body: Record<string, unknown>) =>
  fetch(ROUTE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function useAboLogin({ language, onLogins, onSignedIn }: UseAboLoginParams) {
  const de = language === "german";
  const lost = de ? "Die Verbindung zum Server ist abgerissen — starte die Anmeldung noch einmal." : "The connection to the server was lost — start the sign-in again.";
  const offline = de ? "Keine Verbindung zum Server." : "No connection to the server.";

  const [flow, setFlow] = useState<LoginFlow>({ phase: "idle" });
  const [codeError, setCodeError] = useState<string | null>(null);
  const [delivering, setDelivering] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, LoginCheck>>({});
  const popupRef = useRef<Window | null>(null);

  // The countdown ticks only while the server waits for the code.
  useEffect(() => {
    if (flow.phase !== "waiting") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [flow.phase]);

  /** Opened inside the click, or the browser blocks it: Google's address arrives a moment later over the stream. */
  const openPopup = (): Window | null => {
    let w: Window | null = null;
    try { w = window.open("", POPUP_NAME, "popup=yes,width=520,height=800"); } catch { w = null; }
    if (w) {
      try {
        w.document.open();
        w.document.write(`<!doctype html><title>Google</title><body style="font:15px system-ui;padding:32px;color:#333">${de ? "Verbinde mit Google …" : "Connecting to Google …"}</body>`);
        w.document.close();
      } catch { /* a reused window that already left our origin — it is sent on below */ }
    }
    return w;
  };

  const onEvent = (msg: Record<string, unknown>) => {
    switch (msg.event) {
      case "url": {
        const url = String(msg.url);
        const popup = popupRef.current;
        let opened = false;
        if (popup && !popup.closed) {
          try { popup.location.replace(url); opened = true; } catch { opened = false; }
        }
        setFlow({ phase: "waiting", flowId: String(msg.flowId), url, expiresAt: Date.parse(String(msg.expiresAt)), popupBlocked: !opened });
        setNow(Date.now());
        break;
      }
      case "exchanging":
        setFlow((f) => ({ ...f, phase: "exchanging" }));
        break;
      case "done":
        setFlow({ phase: "done", email: String(msg.email), renewed: msg.outcome === "renewed" });
        try { popupRef.current?.close(); } catch { /* already closed */ }
        popupRef.current = null;
        onSignedIn();
        break;
      case "failed":
        setFlow({ phase: "failed", error: String(msg.error) });
        break;
      case "view":
        if (msg.view) onLogins(msg.view as GeminiCliLoginsView);
        break;
    }
  };

  const start = async () => {
    setError(null);
    setCodeError(null);
    const popup = openPopup();
    popupRef.current = popup;
    setFlow({ phase: "starting", popupBlocked: !popup });
    let flowId: string | undefined;
    let settled = false;
    try {
      const res = await post({ action: "start_login" });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        setFlow({ phase: "failed", error: data.error || `${de ? "Fehler" : "Error"} ${res.status}` });
        try { popup?.close(); } catch { /* fine */ }
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          let msg: Record<string, unknown>;
          try { msg = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
          if (msg.event === "url") flowId = String(msg.flowId);
          if (msg.event === "done" || msg.event === "failed") settled = true;
          onEvent(msg);
        }
      }
    } catch { /* the stream broke: the server's own record decides below */ }
    if (settled) return;
    // A stream that ended without a verdict (the phone slept while he was on Google's page): ask how it went.
    try {
      const data = flowId ? await (await post({ action: "login_status", flowId })).json() : {};
      if (data.view) onLogins(data.view as GeminiCliLoginsView);
      if (data.status === "done") {
        setFlow({ phase: "done", email: data.email });
        onSignedIn();
      } else setFlow({ phase: "failed", error: data.error || lost });
    } catch { setFlow({ phase: "failed", error: lost }); }
  };

  const deliver = async (code: string) => {
    if (flow.phase !== "waiting" || !flow.flowId || !code.trim()) return;
    setDelivering(true);
    setCodeError(null);
    try {
      const res = await post({ action: "deliver_code", flowId: flow.flowId, code });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setFlow((f) => (f.phase === "waiting" ? { ...f, phase: "exchanging" } : f));
      else {
        setCodeError(data.reason || data.error || (de ? "Der Code kam nicht an." : "The code did not arrive."));
        if (data.status === "failed") setFlow({ phase: "failed", error: data.reason });
      }
    } catch { setCodeError(offline); } finally { setDelivering(false); }
  };

  /** One action on a stored login; the answer's view replaces ours. */
  const act = async (key: string, body: Record<string, unknown>): Promise<boolean> => {
    setPending(key);
    setError(null);
    try {
      const res = await post(body);
      const data = await res.json().catch(() => ({}));
      if (data.view) onLogins(data.view as GeminiCliLoginsView);
      if (data.check) setChecks((c) => ({ ...c, [data.check.id]: data.check as LoginCheck }));
      if (!res.ok) { setError(data.error || `${de ? "Fehler" : "Error"} ${res.status}`); return false; }
      return true;
    } catch { setError(offline); return false; } finally { setPending(null); }
  };

  const secondsLeft = flow.expiresAt ? Math.max(0, Math.ceil((flow.expiresAt - now) / 1000)) : null;
  const busy = flow.phase === "starting" || flow.phase === "waiting" || flow.phase === "exchanging";
  return { flow, busy, secondsLeft, codeError, delivering, pending, error, checks, start, deliver, act };
}

export type UseAboLoginResult = ReturnType<typeof useAboLogin>;
