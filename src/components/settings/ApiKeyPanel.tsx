"use client";
// ApiKeyPanel: the paid Gemini API's key in Settings › „KI“ — paste, check, remove. A stored key is never shown again.

import { useState } from "react";
import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import { HelpTip } from "@/components/ui/HelpTip";
import type { UseAiSetupResult } from "@/hooks/useAiSetup";
import type { GeminiApiKeyView } from "@/lib/llm/gemini-api-key";

const KEY_PAGE = "https://aistudio.google.com/apikey";

export interface ApiKeyPanelProps {
  language: string;
  apiKey: GeminiApiKeyView;
  pending: UseAiSetupResult["pending"];
  check: UseAiSetupResult["check"];
  saveKey: UseAiSetupResult["saveKey"];
  checkKey: UseAiSetupResult["checkKey"];
  removeKey: UseAiSetupResult["removeKey"];
}

export function ApiKeyPanel({ language, apiKey, pending, check, saveKey, checkKey, removeKey }: ApiKeyPanelProps) {
  const de = language === "german";
  const [key, setKey] = useState("");
  const [replacing, setReplacing] = useState(false);
  const stored = apiKey.source !== null;
  const form = !stored || replacing;
  const busy = pending !== null;

  const submit = async () => {
    if (!key.trim() || busy) return;
    if (await saveKey(key)) { setKey(""); setReplacing(false); }
  };

  return (
    <div>
      <div className="flex items-center gap-1.5 mb-3">
        <h5 className="caps-label">{de ? "Dein API-Schlüssel" : "Your API key"}</h5>
        <HelpTip about={de ? "Dein API-Schlüssel" : "Your API key"} language={language}>
          {de
            ? "Den Schlüssel erstellst du bei Google AI Studio; dort hinterlegst du auch die Bezahlung und siehst, was du verbrauchst. Hier wird er verschlüsselt gespeichert und nie wieder angezeigt."
            : "You create the key in Google AI Studio, where you also set up payment and see what you use. Here it is stored encrypted and never shown again."}
        </HelpTip>
      </div>
      {stored && (
        <div className="bg-paper-0 border border-(--hairline) rounded-[14px] px-4 py-3.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-sm font-medium text-ink-900 flex-1 basis-[180px]">
            {apiKey.source === "env"
              ? de ? "Schlüssel aus der .env des Servers" : "Key from the server's .env"
              : de ? "Schlüssel gespeichert" : "Key saved"}
          </span>
          <span className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void checkKey()} className="btn-secondary px-3 py-1.5 text-[13px] cursor-pointer disabled:opacity-50">
              {pending === "check_key" ? (de ? "Prüft …" : "Checking …") : (de ? "Prüfen" : "Check")}
            </button>
            <button type="button" disabled={busy} onClick={() => setReplacing((r) => !r)} className="btn-secondary px-3 py-1.5 text-[13px] cursor-pointer disabled:opacity-50">
              {replacing ? (de ? "Abbrechen" : "Cancel") : (de ? "Ersetzen" : "Replace")}
            </button>
            {apiKey.source === "settings" && (
              <button
                type="button" disabled={busy} className="btn-secondary px-3 py-1.5 text-[13px] cursor-pointer disabled:opacity-50"
                onClick={() => { if (window.confirm(de ? "Den API-Schlüssel entfernen? Er wird vom Server gelöscht." : "Remove the API key? It is deleted from the server.")) void removeKey(); }}
              >
                {de ? "Entfernen" : "Remove"}
              </button>
            )}
          </span>
        </div>
      )}
      {check && (
        <p className={`text-xs mt-2.5 leading-relaxed ${check === "ok" ? "text-(--grade-pass-text)" : check === "refused" ? "text-(--grade-fail-text)" : "text-ink-600"}`} role="status">
          {check === "ok"
            ? de ? "Google nimmt den Schlüssel an." : "Google accepts the key."
            : check === "refused"
              ? de ? "Google lehnt den Schlüssel ab — ersetze ihn durch einen neuen." : "Google rejects the key — replace it with a new one."
              : de ? "Google war gerade nicht erreichbar, der Schlüssel ist also noch ungeprüft." : "Google could not be reached just now, so the key is still unchecked."}
        </p>
      )}
      {apiKey.unreadable && (
        <p className="text-xs mt-2.5 text-(--grade-fail-text) leading-relaxed" role="alert">
          {de
            ? "Der gespeicherte Schlüssel lässt sich nicht mehr öffnen (NEXTAUTH_SECRET auf dem Server wurde geändert). Trag ihn neu ein."
            : "The saved key can no longer be opened (NEXTAUTH_SECRET on the server was changed). Enter it again."}
        </p>
      )}
      {form && (
        <form className={`flex gap-2 ${stored ? "mt-3" : ""}`} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            aria-label={de ? "API-Schlüssel" : "API key"}
            placeholder={de ? "Schlüssel einfügen" : "Paste your key"}
            autoComplete="off"
            spellCheck={false}
            className="input-dark flex-1 min-w-0 px-4 py-2.5 text-base sm:text-sm"
          />
          <button type="submit" disabled={!key.trim() || busy} className="btn-secondary px-4 py-2.5 text-sm cursor-pointer disabled:opacity-40 disabled:cursor-default">
            {pending === "save_key" ? (de ? "Prüft …" : "Checking …") : (de ? "Speichern" : "Save")}
          </button>
        </form>
      )}
      <p className="text-xs text-ink-600 mt-3 leading-relaxed">
        <a href={KEY_PAGE} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-ink-900 underline underline-offset-2">
          {de ? "Google AI Studio öffnen" : "Open Google AI Studio"}
          <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" strokeWidth={2} />
        </a>
      </p>
    </div>
  );
}
