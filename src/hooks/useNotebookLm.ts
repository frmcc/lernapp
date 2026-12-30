"use client";
// notebooklm · useNotebookLm: his NotebookLM switch (saved via /api/settings) — it rules only the automatic Kern videos after a team upload

import { useCallback, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";

export interface UseNotebookLmParams {
  notebookLmEnabled: boolean;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

export function useNotebookLm({ notebookLmEnabled, addToast, language }: UseNotebookLmParams) {
  // Seeded from the server prop, then owned by the toggle — every consumer
  // below reads THIS, so switching it on/off takes effect immediately
  // instead of at the next reload.
  const [nlmEnabled, setNlmEnabled] = useState(notebookLmEnabled);
  const [nlmBusy, setNlmBusy] = useState(false);

  // His NotebookLM switch — same user-preference shape as chemistry mode. Off stops the
  // automatic Kern videos after a team upload (docs/concepts-notebooklm.md); the
  // Bibliothek's own presses need only the grant.
  const toggleNotebookLmMode = useCallback(async () => {
    if (nlmBusy) return;
    setNlmBusy(true);
    const next = !nlmEnabled;
    setNlmEnabled(next); // optimistic
    try {
      const res = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update_notebooklm_mode", notebookLmMode: next }) });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const data = await res.json();
      if (typeof data.notebookLmEnabled === "boolean") setNlmEnabled(data.notebookLmEnabled);
    } catch {
      setNlmEnabled(!next);
      addToast("error", language === "german" ? "NotebookLM-Einstellung konnte nicht gespeichert werden." : "Couldn't save the NotebookLM setting.");
    } finally {
      setNlmBusy(false);
    }
  }, [nlmBusy, nlmEnabled, addToast, language]);

  return { nlmEnabled, nlmBusy, toggleNotebookLmMode };
}

export type UseNotebookLmResult = ReturnType<typeof useNotebookLm>;
