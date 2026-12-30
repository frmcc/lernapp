"use client";
// /admin › „Modelle“ › the model list: which models the selects offer (switch on, remove, test) and each
// Gemini-Abo model's thinking level for the config being edited.

import { useState } from "react";
import { effortWord } from "@/components/settings/EffortSelect";
import { LevelSelect } from "@/app/admin/_components/AdminModelEditor";
import type { FloatingModelNow, GeminiCliCatalogueRead, GeminiCliModelTest } from "@/lib/llm/gemini-cli-check";
import { aboDefaultEffort, aboSelectableModels, exactAboModelId, type AboModelPick } from "@/lib/llm/gemini-cli-exact";
import { GEMINI_MODELS, SUBSCRIPTION_MODELS } from "@/lib/llm/gemini-models";
import { MUSE_MODELS } from "@/lib/llm/muse-models";
import { BUILTIN_PICKER_MODELS } from "@/lib/llm/picker-models";
import { modelEffortKey } from "@/lib/llm/step-models";

/**
 * Which Gemini-Abo models the selects offer, without a deploy (src/lib/llm/gemini-cli-exact.ts).
 *
 * Flash and Argon follow new VERSIONS by themselves. Everything else Antigravity lists — a new
 * Gemini family, Claude, GPT — is read here from the server's own `agy models` („Liste lesen“,
 * no quota) and switched on with one tap; from then on it is in every select above and in Settings.
 * „Testen“ sends one short call, because a listed model is not always a servable one.
 *
 * Switching on and removing apply to every account. A row's thinking level belongs to the config
 * the section is editing (`levels`, its stepModels map): it is the model's level wherever it runs
 * there, and the level „Testen“ sends.
 */

const BUTTON =
  "h-8 px-2.5 rounded-lg border border-(--line-soft) bg-paper-0 text-[12px] font-semibold text-ink-600 hover:text-ink-900 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default";
const PRIMARY =
  "h-8 px-3.5 rounded-lg text-[13px] font-semibold bg-ink-900 text-(--paper-0) cursor-pointer disabled:opacity-60 disabled:cursor-default";
const ROW = "flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2 border-b border-(--hairline) last:border-b-0";

type Post = { catalogue?: GeminiCliCatalogueRead; picks?: AboModelPick[]; hidden?: string[]; test?: GeminiCliModelTest; error?: string };
const HEADING = "caps-label !text-ink-400 mt-4 mb-1";

export default function AdminAboModelsPanel({
  picks, hidden, onPicks, onHidden, levels, onLevel,
}: {
  picks: AboModelPick[];
  /** Built-in models he took out of every picker (src/lib/llm/picker-models.ts). */
  hidden: string[];
  onPicks: (picks: AboModelPick[]) => void;
  onHidden: (hidden: string[]) => void;
  /** The stepModels map of the config being edited: a model's level sits under its `modelEffortKey`. */
  levels: Record<string, string>;
  /** A model's level for that config; "" takes it away. */
  onLevel: (model: string, effort: string) => void;
}) {
  const [catalogue, setCatalogue] = useState<GeminiCliCatalogueRead | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tests, setTests] = useState<Record<string, GeminiCliModelTest>>({});
  const selectable = aboSelectableModels(picks);
  const levelOf = (model: string) => levels[modelEffortKey(model)] ?? "";

  const send = async (key: string, body: Record<string, unknown>): Promise<Post | null> => {
    setPending(key);
    setError(null);
    try {
      const res = await fetch("/api/admin/abo-models", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data: Post = await res.json().catch(() => ({}));
      if (data.picks) onPicks(data.picks);
      if (data.hidden) onHidden(data.hidden);
      if (!res.ok) {
        setError(data.error || `Fehler ${res.status}`);
        return null;
      }
      return data;
    } catch {
      setError("Keine Verbindung zum Server.");
      return null;
    } finally {
      setPending(null);
    }
  };

  const readList = async () => {
    const data = await send("catalogue", { action: "catalogue" });
    if (data?.catalogue) setCatalogue(data.catalogue);
  };
  const setModel = (pick: AboModelPick, on: boolean) => send(`set:${pick.id}`, { action: "set", ...pick, on });
  const setHide = (id: string, hide: boolean) => send(`hide:${id}`, { action: "hide", id, hidden: hide });
  const test = async (model: string) => {
    const data = await send(`test:${model}`, { action: "test", model, effort: levelOf(model) });
    if (data?.test) setTests((t) => ({ ...t, [model]: data.test as GeminiCliModelTest }));
  };

  const now = (id: string): FloatingModelNow | undefined => catalogue?.floating.find((f) => f.id === id);
  const listed = catalogue?.ok ? catalogue.models : [];
  const offered = listed.filter((m) => !picks.some((p) => p.id === m.id));
  /** The floating id that already runs this catalogue model („Flash (neueste)“ for gemini-3.8-flash), if it is offered. */
  const twinOf = (id: string): string | null =>
    catalogue?.floating.find((f) => !hidden.includes(f.id) && f.runs?.startsWith(`${id} `))?.label ?? null;

  /** One picker model: its name, what it runs as or lists, its level, the test, and its off switch. */
  const row = (model: string, name: string, note: React.ReactNode, pick?: AboModelPick, abo = true) => {
    const result = tests[model];
    const usual = aboDefaultEffort(model, selectable);
    return (
      <div key={model} className={ROW}>
        <div className="min-w-0 flex-1 basis-[220px]">
          <div className="text-[13px] font-semibold text-ink-900 truncate">{name}</div>
          <div className="text-[11px] text-ink-400">{note}</div>
          {result && (
            <div className={`text-[11px] mt-0.5 ${result.ok ? "text-(--grade-pass-text)" : result.busy ? "text-ink-600" : "text-(--grade-fail-text)"}`} role="status">
              {result.ok
                ? `Antwortet · ${result.seconds.toLocaleString("de-DE")} s · ${result.served ?? "?"}${result.login ? ` · ${result.login}` : ""} — „${result.detail}“`
                : `${result.busy ? "" : "Antwortet nicht: "}${result.detail}`}
            </div>
          )}
        </div>
        {abo && (
          <LevelSelect
            model={model} picks={selectable} value={levelOf(model)} label={`Denkstufe ${name}`} className="w-[150px]"
            none={usual ? `Standard (${effortWord(usual, "german")})` : "Standard"}
            onChange={(effort) => onLevel(model, effort)}
          />
        )}
        {abo && (
          <button type="button" className={BUTTON} disabled={pending !== null} onClick={() => test(model)}>
            {pending === `test:${model}` ? "Testet…" : "Testen"}
          </button>
        )}
        {pick ? (
          <button type="button" className={BUTTON} disabled={pending !== null} onClick={() => setModel(pick, false)}>
            {pending === `set:${pick.id}` ? "…" : "Entfernen"}
          </button>
        ) : (
          <button type="button" className={BUTTON} disabled={pending !== null} onClick={() => setHide(model, true)}>
            {pending === `hide:${model}` ? "…" : "Entfernen"}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="pt-3">
      <h4 className={HEADING}>Modelle im Gemini-Abo · Denkstufe</h4>
      <p className="text-[11px] text-ink-400 leading-relaxed max-w-[560px] mb-1">
        Die Denkstufe gilt überall, wo das Modell läuft — außer eine Rolle hat oben ihre eigene. Mehr Denken = bessere Antworten, aber langsamer und
        mehr Kontingent. „Testen“ schickt einen kurzen Aufruf auf dieser Stufe.
      </p>
      <div>
        {SUBSCRIPTION_MODELS.filter((f) => !hidden.includes(f.id)).map((f) => {
          const live = now(f.id);
          const note = !catalogue?.ok ? "folgt der neuesten Version"
            : live?.runs ? `läuft gerade als ${live.runs}`
            : "nicht mehr in Antigravitys Liste — Schritte auf diesem Modell schlagen fehl";
          return row(f.id, f.label, note);
        })}
        {picks.map((p) => row(
          exactAboModelId(p.id),
          `${p.label} · Gemini-Abo`,
          `${p.id}${catalogue?.ok && !listed.some((m) => m.id === p.id) ? " · nicht mehr in Antigravitys Liste" : ""}`,
          p,
        ))}
      </div>

      <h4 className={HEADING}>Bezahlte Modelle</h4>
      <div>
        {[...GEMINI_MODELS, ...MUSE_MODELS].filter((m) => !hidden.includes(m.id)).map((m) => row(
          m.id, m.label, m.id.startsWith("muse-") ? "Meta Model API — nur hier zuweisbar" : "Gemini-API — kostet Guthaben", undefined, false,
        ))}
      </div>

      {hidden.length > 0 && (
        <>
          <h4 className={HEADING}>Entfernt</h4>
          <div>
            {BUILTIN_PICKER_MODELS.filter((m) => hidden.includes(m.id)).map((m) => (
              <div key={m.id} className={ROW}>
                <div className="min-w-0 flex-1 basis-[220px] text-[13px] text-ink-600 truncate">{m.label}</div>
                <button type="button" className={BUTTON} disabled={pending !== null} onClick={() => setHide(m.id, false)}>
                  {pending === `hide:${m.id}` ? "…" : "Wieder anzeigen"}
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <h4 className={HEADING}>Neue Modelle</h4>
      <p className="text-[11px] text-ink-400 leading-relaxed max-w-[560px]">
        Flash und Argon folgen neuen Versionen von selbst. Alles andere aus Antigravitys Liste — eine neue Gemini-Familie, Claude, GPT — schaltest du
        hier frei, ohne Deploy. Einschalten und Entfernen gelten für alle Konten; ein entferntes Modell läuft weiter, wo es noch eingestellt ist.
      </p>
      <div className="flex flex-wrap items-center gap-3 mt-2.5">
        <button type="button" className={PRIMARY} disabled={pending !== null} onClick={readList}>
          {pending === "catalogue" ? "Liest…" : catalogue ? "Liste neu lesen" : "Liste lesen"}
        </button>
        <span className="text-[11px] text-ink-400">
          {catalogue?.ok ? `Antigravitys Liste über ${catalogue.login} · ${listed.length} Modelle` : "Fragt Antigravity auf dem Server, welche Modelle dein Abo gerade hat — kostet kein Kontingent."}
        </span>
      </div>
      {catalogue && !catalogue.ok && (
        <p className={`text-[12px] mt-2 ${catalogue.busy ? "text-ink-600" : "text-(--grade-fail-text)"}`} role="status">
          {catalogue.busy ? "Gerade laufen Abo-Generierungen auf jedem Login — gleich nochmal versuchen." : `Die Liste ließ sich nicht lesen: ${catalogue.detail}`}
        </p>
      )}
      {error && <p className="text-[12px] mt-2 text-(--grade-fail-text)" role="alert">{error}</p>}

      {catalogue?.ok && (
        <>
          <h4 className={HEADING}>Noch nicht eingeschaltet</h4>
          {offered.length === 0 && <p className="text-[12px] text-ink-400 py-2">Jedes gelistete Modell ist schon in den Auswahllisten.</p>}
          <div>
            {offered.map((m) => (
              <div key={m.id} className={ROW}>
                <div className="min-w-0 flex-1 basis-[220px]">
                  <div className="text-[13px] font-semibold text-ink-900 truncate">{m.label}</div>
                  <div className="text-[11px] text-ink-400">
                    {m.id}{m.efforts.length ? ` · Denkstufen: ${m.efforts.join(", ")}` : ""}
                    {twinOf(m.id) && ` · läuft schon als „${twinOf(m.id)}“ — einschalten nur, um genau diese Version festzuhalten`}
                  </div>
                </div>
                <button type="button" className={BUTTON} disabled={pending !== null} onClick={() => setModel(m, true)}>
                  {pending === `set:${m.id}` ? "…" : "Einschalten"}
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
