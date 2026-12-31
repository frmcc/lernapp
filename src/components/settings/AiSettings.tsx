"use client";
// AiSettings: the „KI“ tab of Settings — where the AI comes from (the Google subscription or the paid API), its sign-in or key, and the model.

import { ArrowPathIcon, CheckCircleIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { AboLoginPanel } from "@/components/settings/AboLoginPanel";
import { AboModelList } from "@/components/settings/AboModelList";
import { ApiKeyPanel } from "@/components/settings/ApiKeyPanel";
import { EffortSelect, effortWord } from "@/components/settings/EffortSelect";
import { HelpTip } from "@/components/ui/HelpTip";
import { hasGoogleLogin, useAiSetup } from "@/hooks/useAiSetup";
import type { UseModelPrefsResult } from "@/hooks/useModelPrefs";
import type { UseSemesterSettingsResult } from "@/hooks/useSemesterSettings";
import type { AiSource } from "@/lib/llm/ai-source";
import { aboDefaultEffort, aboModelsWithCurrent, aboShortLabel } from "@/lib/llm/gemini-cli-exact";
import { canonicalModelId } from "@/lib/llm/gemini-models";
import { modelEffortKey } from "@/lib/llm/step-models";
import { TEAM_ALL_KEY, TEAM_API_MODELS, TEAM_ROLE_MODELS } from "@/lib/team/team-role-picks";

export interface AiSettingsProps {
  settingsTab: UseSemesterSettingsResult["settingsTab"];
  language: string;
  stepModels: UseModelPrefsResult["stepModels"];
  updateStepModel: UseModelPrefsResult["updateStepModel"];
  aboModels: UseModelPrefsResult["aboModels"];
  setAiModel: UseModelPrefsResult["setAiModel"];
  setStepModels: UseModelPrefsResult["setStepModels"];
  setAboModels: UseModelPrefsResult["setAboModels"];
  setShowStepCustomize: UseModelPrefsResult["setShowStepCustomize"];
}

export function AiSettings({
  settingsTab, language, stepModels, updateStepModel, aboModels, setAiModel, setStepModels, setAboModels, setShowStepCustomize,
}: AiSettingsProps) {
  const de = language === "german";
  const ai = useAiSetup({ active: settingsTab === "ai", language, setAiModel, setStepModels, setAboModels });
  const { setup } = ai;

  const card = (source: AiSource, title: string, ready: boolean, state: string) => {
    const runs = setup?.source === source && ready;
    const shown = (ai.chosen ?? setup?.source) === source;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={shown}
        aria-busy={ai.pending === "set_source" || undefined}
        disabled={ai.pending !== null}
        onClick={() => void ai.chooseSource(source)}
        className={`text-left rounded-[14px] border px-4 py-3.5 transition-colors cursor-pointer disabled:cursor-wait ${shown ? "border-ink-900 bg-paper-0" : "border-(--hairline) bg-paper-1 hover:bg-paper-0"}`}
      >
        <span className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-ink-900">{title}</span>
          {runs && (
            <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-(--grade-pass-text)">
              <CheckCircleIcon className="w-4 h-4" strokeWidth={2} />
              {de ? "läuft" : "in use"}
            </span>
          )}
        </span>
        <span className={`block text-[11.5px] mt-1 ${ready ? "text-ink-600" : "text-ink-400"}`}>{state}</span>
      </button>
    );
  };

  const body = () => {
    if (!setup) {
      return ai.failed ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-ink-600">{de ? "Die KI-Einstellungen ließen sich nicht laden." : "The AI settings could not be loaded."}</p>
          <button type="button" onClick={() => void ai.load()} className="btn-secondary px-4 py-2 text-sm cursor-pointer">{de ? "Nochmal" : "Try again"}</button>
        </div>
      ) : (
        <p className="text-sm text-ink-400 flex items-center gap-2" role="status">
          <ArrowPathIcon className="w-4 h-4 animate-spin" />
          {de ? "Einen Moment …" : "One moment …"}
        </p>
      );
    }
    const shown = ai.chosen ?? setup.source;
    const googleReady = hasGoogleLogin(setup.logins), keyReady = setup.key.source !== null;
    const abo = setup.source === "abo";
    // One pick for everything; „“ is the source's Flash (src/lib/team/team-models.ts › teamModelFor).
    const all = canonicalModelId(stepModels[TEAM_ALL_KEY] ?? "");
    const value = all === TEAM_ROLE_MODELS[0].id || all === TEAM_API_MODELS[0].id ? "" : all;
    const picks = aboModelsWithCurrent(aboModels, Object.values(stepModels));
    const runs = value || TEAM_ROLE_MODELS[0].id;
    const others = abo
      ? [...TEAM_ROLE_MODELS.slice(1).map((m) => ({ id: m.id, label: de ? m.de : m.en })), ...picks.map((m) => ({ id: m.id, label: aboShortLabel(m, language) }))]
      // Pro is offered per task only: set for everything, the team would run Flash anyway (team-models.ts › TEAM_ALL_FLASH).
      : TEAM_API_MODELS.slice(1).filter((m) => !m.perTaskOnly).map((m) => ({ id: m.id, label: de ? m.de : m.en }));
    return (
      <>
        <div>
          <div className="flex items-center gap-1.5 mb-3">
            <h5 id="ai-source-title" className="caps-label">{de ? "Womit die App arbeitet" : "What the app runs on"}</h5>
            <HelpTip about={de ? "Womit die App arbeitet" : "What the app runs on"} language={language}>
              <b>{de ? "Google-Abo" : "Google subscription"}:</b>{" "}
              {de ? "Über dein eigenes Google-Konto (Antigravity). Kostet nichts extra, hat aber ein Kontingent." : "Through your own Google account (Antigravity). No extra cost, but a quota."}
              <br />
              <b>{de ? "Bezahlte API" : "Paid API"}:</b>{" "}
              {de ? "Mit deinem eigenen Schlüssel von Google AI Studio. Google rechnet nach Verbrauch mit dir ab." : "With your own key from Google AI Studio. Google charges you for what you use."}
            </HelpTip>
          </div>
          <div role="radiogroup" aria-labelledby="ai-source-title" className="grid gap-2 sm:grid-cols-2">
            {card("abo", de ? "Google-Abo" : "Google subscription",
              googleReady, googleReady ? (de ? "Konto angemeldet" : "Account signed in") : (de ? "Noch kein Konto angemeldet" : "No account signed in yet"))}
            {card("api", de ? "Bezahlte API" : "Paid API",
              keyReady, keyReady ? (de ? "Schlüssel hinterlegt" : "Key stored") : (de ? "Noch kein Schlüssel hinterlegt" : "No key stored yet"))}
          </div>
          {shown !== setup.source && (
            <p className="text-xs text-ink-600 mt-3 leading-relaxed" role="status">
              {shown === "abo"
                ? de ? "Melde unten dein Google-Konto an — danach arbeitet die App damit." : "Sign in with your Google account below — the app then runs on it."
                : de ? "Trag unten deinen Schlüssel ein — danach arbeitet die App damit." : "Enter your key below — the app then runs on it."}
            </p>
          )}
          {ai.error && <p className="text-xs mt-3 text-(--grade-fail-text)" role="alert">{ai.error}</p>}
        </div>

        <div className="pt-6 border-t border-(--hairline-card)">
          {shown === "abo"
            ? <AboLoginPanel language={language} logins={setup.logins} onLogins={ai.takeLogins} onSignedIn={() => { if (setup.source !== "abo") void ai.switchTo("abo"); }} />
            : <ApiKeyPanel language={language} apiKey={setup.key} pending={ai.pending} check={ai.check} saveKey={ai.saveKey} checkKey={ai.checkKey} removeKey={ai.removeKey} />}
        </div>

        {shown === setup.source && (abo ? googleReady : keyReady) && (
          <div className="pt-6 border-t border-(--hairline-card)">
            <div className="flex items-center gap-1.5 mb-3">
              <h5 className="caps-label">{de ? "Modell" : "Model"}</h5>
              <HelpTip about={de ? "Modell" : "Model"} language={language}>
                {de
                  ? "Gilt für alles: Vorlesungen lesen, Fragen schreiben, Antworten bewerten. Neue Versionen kommen von selbst."
                  : "Used for everything: reading lectures, writing questions, grading answers. New versions arrive by themselves."}
                {abo && (de ? " Mehr Denken macht die Antworten besser, aber langsamer, und braucht mehr Kontingent." : " More thinking gives better answers, but slower ones, and uses more quota.")}
              </HelpTip>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={de ? "Modell für alles" : "Model for everything"}
                value={value}
                onChange={(e) => void updateStepModel(TEAM_ALL_KEY, e.target.value)}
                className="input-dark h-10 px-3 text-sm min-w-0 flex-1 basis-[180px]"
              >
                <option value="">{de ? "Flash (empfohlen)" : "Flash (recommended)"}</option>
                {others.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                {value && !others.some((m) => m.id === value) && <option value={value}>{value}</option>}
              </select>
              {abo && (
                <EffortSelect
                  language={language} model={runs} picks={aboModels} className="!h-10 w-[190px] max-sm:flex-1"
                  defaultLabel={`${de ? "Denkstufe" : "Thinking"}: ${effortWord(aboDefaultEffort(runs, aboModels), language)}`}
                  value={stepModels[modelEffortKey(runs)] ?? ""}
                  onChange={(effort) => void updateStepModel(modelEffortKey(runs), effort)}
                  ariaLabel={de ? "Denkstufe" : "Thinking level"}
                />
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowStepCustomize(true)}
              className="mt-4 inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-(--line) bg-paper-1 hover:bg-paper-2 text-[13px] font-semibold text-ink-900 transition-colors cursor-pointer"
            >
              {de ? "Je Aufgabe ein eigenes Modell" : "A model of its own per task"}
              <ChevronRightIcon className="w-3.5 h-3.5 text-ink-400" strokeWidth={2} />
            </button>
          </div>
        )}

        {shown === "abo" && abo && googleReady && (
          <AboModelList language={language} picks={setup.picks} hidden={setup.hidden} stepModels={stepModels} onPicks={ai.takePicks} />
        )}
      </>
    );
  };

  return (
    <section role="tabpanel" className={settingsTab === "ai" ? "space-y-7 tab-panel-in" : "hidden"}>
      {body()}
    </section>
  );
}
