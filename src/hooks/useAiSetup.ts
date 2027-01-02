"use client";
// settings · useAiSetup: Settings › „KI“ — the source the app runs on, its sign-ins and API key, and the model list (/api/admin/ai)

import { useCallback, useEffect, useState } from "react";
import type { UseModelPrefsResult } from "@/hooks/useModelPrefs";
import type { AiChoice, AiSource } from "@/lib/llm/ai-source";
import type { CodexLoginView } from "@/lib/llm/codex-login";
import type { ApiKeyCheck, GeminiApiKeyView } from "@/lib/llm/gemini-api-key";
import type { GeminiCliLoginsView } from "@/lib/llm/gemini-cli-logins-view";
import { aboSelectableModels, type AboModelPick } from "@/lib/llm/gemini-cli-exact";
import { pickerConfig } from "@/lib/llm/picker-models";

/** What the route answers (src/app/api/admin/ai/route.ts › view). The key itself is never in it. */
export interface AiSetupView {
  source: AiChoice;
  aiModel: string;
  /** With both subscriptions in turn: the ChatGPT one's model. */
  pairModel: string | null;
  stepModels: Record<string, string>;
  key: GeminiApiKeyView;
  logins: GeminiCliLoginsView;
  codex: CodexLoginView;
  picks: AboModelPick[];
  hidden: string[];
}

export interface UseAiSetupParams {
  /** The tab is open: the first time it is, the view is read. */
  active: boolean;
  language: string;
  setAiModel: UseModelPrefsResult["setAiModel"];
  setPairModel: UseModelPrefsResult["setPairModel"];
  setStepModels: UseModelPrefsResult["setStepModels"];
  setAboModels: UseModelPrefsResult["setAboModels"];
}

/** Can this source serve anything as it is set up now ("both": both can)? */
export function sourceIsReady(view: AiSetupView, source: AiChoice): boolean {
  if (source === "both") return sourceIsReady(view, "abo") && sourceIsReady(view, "codex");
  if (source === "abo") return hasGoogleLogin(view.logins);
  return source === "codex" ? view.codex.supported && view.codex.signedIn : view.key.source !== null;
}

/** Can this Google login pool serve anything? */
function hasGoogleLogin(logins: GeminiCliLoginsView): boolean {
  const own = logins.builtin;
  return (own.configured && !own.removed && !own.supersededBy) || (logins.tokenLoginsActive && logins.logins.some((l) => l.enabled));
}

export function useAiSetup({ active, language, setAiModel, setPairModel, setStepModels, setAboModels }: UseAiSetupParams) {
  const de = language === "german";
  const [setup, setSetup] = useState<AiSetupView | null>(null);
  const [failed, setFailed] = useState(false);
  /** The source whose panel is open while the app still runs on another one: it switches once that one is ready. */
  const [chosen, setChosen] = useState<AiChoice | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<ApiKeyCheck | null>(null);

  const take = useCallback((view: AiSetupView) => {
    setSetup(view);
    setAiModel(view.aiModel);
    setPairModel(view.pairModel);
    setStepModels(view.stepModels);
    setAboModels(pickerConfig(aboSelectableModels(view.picks), view.hidden));
  }, [setAiModel, setPairModel, setStepModels, setAboModels]);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await fetch("/api/admin/ai", { cache: "no-store" });
      if (!res.ok) { setFailed(true); return; }
      take(await res.json() as AiSetupView);
    } catch { setFailed(true); }
  }, [take]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first look at the tab reads the view
    if (active && !setup) void load();
    // Once per opening: a failed read is repeated by his press on „Nochmal“, never in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const errorText = useCallback((code: unknown): string => {
    switch (code) {
      case "key_empty": return de ? "Füge zuerst deinen Schlüssel ein." : "Paste your key first.";
      case "key_shape": return de ? "Das sieht nicht wie ein API-Schlüssel aus. Kopiere ihn noch einmal vollständig." : "That does not look like an API key. Copy it again in full.";
      case "key_refused": return de ? "Google lehnt diesen Schlüssel ab. Prüfe ihn in Google AI Studio — gespeichert wurde nichts." : "Google rejects this key. Check it in Google AI Studio — nothing was saved.";
      case "not_ready": return de ? "Noch nicht bereit — richte es zuerst unten ein." : "Not ready yet — set it up below first.";
      default: return de ? "Das hat nicht geklappt. Versuch es noch einmal." : "That did not work. Please try again.";
    }
  }, [de]);

  /** One POST; true when it went through. */
  const post = useCallback(async (body: { action: string; source?: AiChoice; model?: string; key?: string }): Promise<boolean> => {
    setPending(body.action);
    setError(null);
    setCheck(null);
    try {
      const res = await fetch("/api/admin/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (data.source) take(data as AiSetupView);
      if (data.check) setCheck(data.check as ApiKeyCheck);
      if (!res.ok) { setError(errorText(data.error)); return false; }
      return true;
    } catch {
      setError(de ? "Keine Verbindung zum Server." : "No connection to the server.");
      return false;
    } finally { setPending(null); }
  }, [de, errorText, take]);

  /** A press on a source: it switches when that source is ready, else it only opens its panel. */
  const chooseSource = async (source: AiChoice) => {
    if (!setup || pending) return;
    setError(null);
    if (source === setup.source) { setChosen(null); return; }
    setChosen(source);
    if (sourceIsReady(setup, source) && await post({ action: "set_source", source })) setChosen(null);
  };

  /** He opened that panel to use it, so what he just set up there is what the app runs on. */
  const switchTo = async (source: AiChoice) => {
    if (await post({ action: "set_source", source })) setChosen(null);
  };

  /** An account was signed in on the open panel. For both in turn it takes the two. */
  const signedIn = (side: Exclude<AiSource, "api">) => {
    const target = chosen ?? setup?.source;
    if (!setup || !target || target === setup.source) return;
    if (target === "both" && !sourceIsReady(setup, side === "abo" ? "codex" : "abo")) return;
    void switchTo(target);
  };

  const saveKey = async (key: string): Promise<boolean> => {
    if (!(await post({ action: "save_key", key }))) return false;
    if (setup?.source !== "api") await switchTo("api");
    return true;
  };

  /** The Google logins changed (AboLoginPanel): keep the rest of the view. */
  const takeLogins = useCallback((logins: GeminiCliLoginsView) => setSetup((s) => (s ? { ...s, logins } : s)), []);
  /** The ChatGPT account changed (CodexLoginPanel). */
  const takeCodex = useCallback((codex: CodexLoginView) => setSetup((s) => (s ? { ...s, codex } : s)), []);
  /** The subscription's model list changed (AboModelList). */
  const takePicks = useCallback((picks: AboModelPick[], hidden: string[]) => {
    setSetup((s) => (s ? { ...s, picks, hidden } : s));
    setAboModels(pickerConfig(aboSelectableModels(picks), hidden));
  }, [setAboModels]);

  return {
    setup, failed, load, chosen, pending, error, check, chooseSource, signedIn, saveKey, choosePairModel: (model: string) => post({ action: "set_pair_model", model }),
    checkKey: () => post({ action: "check_key" }), removeKey: () => post({ action: "remove_key" }), takeLogins, takeCodex, takePicks,
  };
}

export type UseAiSetupResult = ReturnType<typeof useAiSetup>;
