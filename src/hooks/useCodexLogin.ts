"use client";
// settings · useCodexLogin: signing the ChatGPT account in with a one-time code, its check and its removal (/api/admin/codex-login)

import { useCallback, useEffect, useRef, useState } from "react";
import type { CodexCheck } from "@/lib/llm/codex-dispatch";
import type { CodexLoginView } from "@/lib/llm/codex-login";
import type { CodexLoginFlow } from "@/lib/llm/codex-login-flow";

export interface UseCodexLoginParams {
  language: string;
  /** Every answer says how the stored sign-in stands; the caller's copy is replaced by it. */
  onLogin: (login: CodexLoginView) => void;
  /** The account was signed in. */
  onSignedIn: () => void;
}

interface Answer { login?: CodexLoginView; flow?: CodexLoginFlow | null; check?: CodexCheck }

const ROUTE = "/api/admin/codex-login";
/** How often the page asks whether the code was entered at OpenAI. */
const POLL_MS = 2_500;

export function useCodexLogin({ language, onLogin, onSignedIn }: UseCodexLoginParams) {
  const de = language === "german";
  const [flow, setFlow] = useState<CodexLoginFlow | null>(null);
  const [pending, setPending] = useState<"start" | "cancel" | "check" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<CodexCheck | null>(null);
  const [now, setNow] = useState(() => Date.now());
  /** The sign-in this page has watched: only its end counts as „just signed in“, not one from before. */
  const watched = useRef<string | null>(null);

  const take = useCallback((data: Answer) => {
    if (data.login) onLogin(data.login);
    const next = data.flow ?? null;
    if (next?.phase === "starting" || next?.phase === "waiting") watched.current = next.id;
    const seen = !!next && next.id === watched.current;
    setFlow(seen ? next : null);
    setNow(Date.now());
    if (seen && next.phase === "done") { watched.current = null; onSignedIn(); }
  }, [onLogin, onSignedIn]);

  const latestTake = useRef(take);
  useEffect(() => { latestTake.current = take; }, [take]);

  const look = useCallback(async () => {
    try {
      const res = await fetch(ROUTE, { cache: "no-store" });
      if (res.ok) latestTake.current(await res.json() as Answer);
    } catch { /* offline for a moment: the next look tells */ }
  }, []);

  // A sign-in begun before the panel was closed goes on at the server: pick it up again.
  useEffect(() => { void look(); }, [look]);

  const running = flow?.phase === "starting" || flow?.phase === "waiting";
  useEffect(() => {
    if (!running) return;
    const poll = setInterval(() => void look(), POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [running, look]);

  const act = async (action: "start" | "cancel" | "check" | "remove") => {
    setPending(action);
    setError(null);
    setCheck(null);
    try {
      const res = await fetch(ROUTE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      if (!res.ok) { setError(de ? "Das hat nicht geklappt. Versuch es noch einmal." : "That did not work. Please try again."); return; }
      const data = await res.json() as Answer;
      // A start that failed at once was never „waiting“: it is this page's all the same.
      if (action === "start" && data.flow) watched.current = data.flow.id;
      take(data);
      if (data.check) setCheck(data.check);
    } catch {
      setError(de ? "Keine Verbindung zum Server." : "No connection to the server.");
    } finally { setPending(null); }
  };

  return { flow, running, pending, error, check, act, secondsLeft: flow?.expiresAt ? Math.max(0, Math.round((flow.expiresAt - now) / 1000)) : null };
}

export type UseCodexLoginResult = ReturnType<typeof useCodexLogin>;
