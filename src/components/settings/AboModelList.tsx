"use client";
// AboModelList: „Weitere Modelle aus deinem Abo“ in Settings › „KI“ — Antigravity's own model list, and which of its models are offered.

import { useState } from "react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { HelpTip } from "@/components/ui/HelpTip";
import { exactAboModelId, type AboModelPick } from "@/lib/llm/gemini-cli-exact";
import type { GeminiCliCatalogueRead, GeminiCliModelTest } from "@/lib/llm/gemini-cli-check";
import { modelEffortKey } from "@/lib/llm/step-models";
import { TEAM_ROLE_MODELS } from "@/lib/team/team-role-picks";

export interface AboModelListProps {
  language: string;
  picks: AboModelPick[];
  hidden: string[];
  stepModels: Record<string, string>;
  onPicks: (picks: AboModelPick[], hidden: string[]) => void;
}

type Answer = { catalogue?: GeminiCliCatalogueRead; picks?: AboModelPick[]; hidden?: string[]; test?: GeminiCliModelTest; error?: string };

const SMALL = "btn-secondary px-3 py-1.5 text-[13px] cursor-pointer disabled:opacity-50 shrink-0";
const ROW = "flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 border-b border-(--hairline) last:border-b-0";

export function AboModelList({ language, picks, hidden, stepModels, onPicks }: AboModelListProps) {
  const de = language === "german";
  const [open, setOpen] = useState(false);
  const [catalogue, setCatalogue] = useState<GeminiCliCatalogueRead | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tests, setTests] = useState<Record<string, GeminiCliModelTest>>({});

  const send = async (key: string, body: Record<string, unknown>): Promise<Answer | null> => {
    setPending(key);
    setError(null);
    try {
      const res = await fetch("/api/admin/abo-models", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data: Answer = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || `${de ? "Fehler" : "Error"} ${res.status}`); return null; }
      if (data.picks) onPicks(data.picks, data.hidden ?? hidden);
      return data;
    } catch {
      setError(de ? "Keine Verbindung zum Server." : "No connection to the server.");
      return null;
    } finally { setPending(null); }
  };
  const readList = async () => {
    const data = await send("catalogue", { action: "catalogue" });
    if (data?.catalogue) setCatalogue(data.catalogue);
  };
  const setModel = (pick: AboModelPick, on: boolean) => send(`set:${pick.id}`, { action: "set", ...pick, on });
  const test = async (model: string) => {
    const data = await send(`test:${model}`, { action: "test", model, effort: stepModels[modelEffortKey(model)] ?? "" });
    if (data?.test) setTests((t) => ({ ...t, [model]: data.test as GeminiCliModelTest }));
  };

  const row = (model: string, name: string, pick?: AboModelPick) => {
    const result = tests[model];
    return (
      <div key={model} className={ROW}>
        <span className="text-sm text-ink-900 min-w-0 flex-1 basis-[180px]">{name}</span>
        <button type="button" className={SMALL} disabled={pending !== null} onClick={() => void test(model)}>
          {pending === `test:${model}` ? (de ? "Testet …" : "Testing …") : (de ? "Testen" : "Test")}
        </button>
        {pick && (
          <button type="button" className={SMALL} disabled={pending !== null} onClick={() => void setModel(pick, false)}>{de ? "Entfernen" : "Remove"}</button>
        )}
        {result && (
          <p className={`basis-full text-xs break-words ${result.ok ? "text-(--grade-pass-text)" : result.busy ? "text-ink-600" : "text-(--grade-fail-text)"}`} role="status">
            {result.ok
              ? `${de ? "Antwortet" : "Answers"} · ${result.seconds.toLocaleString(de ? "de-DE" : "en-GB")} s · ${result.served ?? "?"}`
              : `${result.busy ? "" : de ? "Antwortet nicht: " : "No answer: "}${result.detail}`}
          </p>
        )}
      </div>
    );
  };

  const offered = catalogue?.ok ? catalogue.models.filter((m) => !picks.some((p) => p.id === m.id)) : [];
  return (
    <div className="pt-6 border-t border-(--hairline-card)">
      <div className="flex items-center gap-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 text-[13px] font-semibold text-ink-900 cursor-pointer">
          <ChevronRightIcon className={`w-3.5 h-3.5 text-ink-400 transition-transform ${open ? "rotate-90" : ""}`} strokeWidth={2} />
          {de ? "Weitere Modelle aus deinem Abo" : "More models from your subscription"}
        </button>
        <HelpTip about={de ? "Weitere Modelle aus deinem Abo" : "More models from your subscription"} language={language}>
          {de
            ? "Flash und Argon sind immer dabei. Was dein Abo sonst noch kann, zeigt die Liste — was du einschaltest, steht danach oben zur Auswahl."
            : "Flash and Argon are always there. The list shows what else your subscription offers — whatever you switch on can then be picked above."}
        </HelpTip>
      </div>
      {open && (
        <div className="mt-3">
          <div>
            {TEAM_ROLE_MODELS.map((m) => row(m.id, de ? m.de : m.en))}
            {picks.map((p) => row(exactAboModelId(p.id), p.label, p))}
          </div>
          <button type="button" className={`${SMALL} mt-3`} disabled={pending !== null} onClick={() => void readList()}>
            {pending === "catalogue" ? (de ? "Liest …" : "Reading …") : catalogue ? (de ? "Liste neu laden" : "Reload the list") : (de ? "Liste laden" : "Load the list")}
          </button>
          {catalogue && !catalogue.ok && (
            <p className="text-xs mt-2.5 text-ink-600 break-words" role="status">
              {catalogue.busy
                ? de ? "Das Konto arbeitet gerade — gleich noch einmal versuchen." : "The account is busy right now — try again in a moment."
                : `${de ? "Die Liste ließ sich nicht laden" : "The list could not be loaded"}: ${catalogue.detail}`}
            </p>
          )}
          {error && <p className="text-xs mt-2.5 text-(--grade-fail-text)" role="alert">{error}</p>}
          {catalogue?.ok && (
            <div className="mt-2">
              {offered.length === 0 && <p className="text-xs text-ink-600 py-2">{de ? "Mehr hat dein Abo gerade nicht." : "Your subscription has nothing more right now."}</p>}
              {offered.map((m) => (
                <div key={m.id} className={ROW}>
                  <span className="text-sm text-ink-600 min-w-0 flex-1 basis-[180px]">{m.label}</span>
                  <button type="button" className={SMALL} disabled={pending !== null} onClick={() => void setModel(m, true)}>{de ? "Einschalten" : "Switch on"}</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
