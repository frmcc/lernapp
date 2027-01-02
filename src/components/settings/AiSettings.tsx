"use client";
// AiSettings: the „KI“ tab of Settings — where the AI comes from (a subscription, both in turn, or the paid API), its sign-in or key, the model.

import { ArrowPathIcon, CheckCircleIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { AboLoginPanel } from "@/components/settings/AboLoginPanel";
import { AboModelList } from "@/components/settings/AboModelList";
import { ApiKeyPanel } from "@/components/settings/ApiKeyPanel";
import { CodexLoginPanel } from "@/components/settings/CodexLoginPanel";
import { EffortSelect, effortWord } from "@/components/settings/EffortSelect";
import { HelpTip } from "@/components/ui/HelpTip";
import { sourceIsReady, useAiSetup } from "@/hooks/useAiSetup";
import type { UseModelPrefsResult } from "@/hooks/useModelPrefs";
import type { UseSemesterSettingsResult } from "@/hooks/useSemesterSettings";
import type { AiChoice } from "@/lib/llm/ai-source";
import { CODEX_MODELS } from "@/lib/llm/codex-models";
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
  setPairModel: UseModelPrefsResult["setPairModel"];
  setStepModels: UseModelPrefsResult["setStepModels"];
  setAboModels: UseModelPrefsResult["setAboModels"];
  setShowStepCustomize: UseModelPrefsResult["setShowStepCustomize"];
}

export function AiSettings({
  settingsTab, language, stepModels, updateStepModel, aboModels, setAiModel, setPairModel, setStepModels, setAboModels, setShowStepCustomize,
}: AiSettingsProps) {
  const de = language === "german";
  const ai = useAiSetup({ active: settingsTab === "ai", language, setAiModel, setPairModel, setStepModels, setAboModels });
  const { setup } = ai;

  /** Of both subscriptions one is enough to go on working. */
  const usable = (source: AiChoice) => !!setup && (source === "both" ? sourceIsReady(setup, "abo") || sourceIsReady(setup, "codex") : sourceIsReady(setup, source));

  const card = (source: AiChoice, title: string, yes: string, no: string) => {
    const ready = !!setup && sourceIsReady(setup, source), state = ready ? yes : no;
    const runs = setup?.source === source && usable(source);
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
        <span className="block text-sm font-semibold text-ink-900">{title}</span>
        {runs ? (
          <span className="flex items-center gap-1 mt-1 text-[11.5px] font-semibold text-(--grade-pass-text)">
            <CheckCircleIcon className="w-4 h-4" strokeWidth={2} />
            {de ? "läuft" : "in use"}
          </span>
        ) : <span className={`block text-[11.5px] mt-1 ${ready ? "text-ink-600" : "text-ink-400"}`}>{state}</span>}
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
    const ready = usable(setup.source);
    const both = setup.source === "both", abo = both || setup.source === "abo";
    // One pick for everything; „“ is the source's first model (src/lib/team/team-models.ts › teamModelFor).
    const all = canonicalModelId(stepModels[TEAM_ALL_KEY] ?? "");
    const own = { abo: TEAM_ROLE_MODELS, both: TEAM_ROLE_MODELS, codex: CODEX_MODELS, api: TEAM_API_MODELS }[setup.source];
    const first = de ? own[0].de : own[0].en;
    const value = all === own[0].id ? "" : all;
    const picks = aboModelsWithCurrent(aboModels, Object.values(stepModels));
    const runs = value || TEAM_ROLE_MODELS[0].id;
    const others = abo
      ? [...TEAM_ROLE_MODELS.slice(1).map((m) => ({ id: m.id, label: de ? m.de : m.en })), ...picks.map((m) => ({ id: m.id, label: aboShortLabel(m, language) }))]
      // Pro is offered per task only: set for everything, the team would run Flash anyway (team-models.ts › TEAM_ALL_FLASH).
      : own.slice(1).filter((m) => !("perTaskOnly" in m)).map((m) => ({ id: m.id, label: de ? m.de : m.en }));
    return (
      <>
        <div>
          <div className="flex items-center gap-1.5 mb-3">
            <h5 id="ai-source-title" className="caps-label">{de ? "Womit die App arbeitet" : "What the app runs on"}</h5>
            <HelpTip about={de ? "Womit die App arbeitet" : "What the app runs on"} language={language}>
              <b>{de ? "Google-Abo" : "Google subscription"}:</b>{" "}
              {de ? "Über dein eigenes Google-Konto (Antigravity). Kostet nichts extra, hat aber ein Kontingent." : "Through your own Google account (Antigravity). No extra cost, but a quota."}
              <br />
              <b>{de ? "ChatGPT-Abo" : "ChatGPT subscription"}:</b>{" "}
              {de
                ? "Über dein eigenes ChatGPT-Konto (Codex von OpenAI). Kostet nichts extra, teilt sich aber das Kontingent mit deinem ChatGPT. Merkbilder zeichnet es auch; ein Bild verbraucht mehrmals so viel Kontingent wie ein Text."
                : "Through your own ChatGPT account (OpenAI's Codex). No extra cost, but it shares its quota with your ChatGPT. It draws memory pictures too; a picture uses several times the quota of a text."}
              <br />
              <b>{de ? "Beide Abos" : "Both subscriptions"}:</b>{" "}
              {de
                ? "Google und ChatGPT arbeiten nebeneinander und wechseln sich ab. Was mehr Kontingent übrig hat, bekommt mehr zu tun. Ist eines leer, macht das andere weiter."
                : "Google and ChatGPT work side by side and take turns. The one with more quota left gets more to do. When one is used up, the other goes on."}
              <br />
              <b>{de ? "Bezahlte API" : "Paid API"}:</b>{" "}
              {de ? "Mit deinem eigenen Schlüssel von Google AI Studio. Google rechnet nach Verbrauch mit dir ab." : "With your own key from Google AI Studio. Google charges you for what you use."}
            </HelpTip>
          </div>
          <div role="radiogroup" aria-labelledby="ai-source-title" className="grid gap-2 sm:grid-cols-2">
            {card("abo", de ? "Google-Abo" : "Google subscription",
              de ? "Konto angemeldet" : "Account signed in", de ? "Noch kein Konto angemeldet" : "No account signed in yet")}
            {card("codex", de ? "ChatGPT-Abo" : "ChatGPT subscription",
              de ? "Konto angemeldet" : "Account signed in", de ? "Noch kein Konto angemeldet" : "No account signed in yet")}
            {card("both", de ? "Beide Abos" : "Both subscriptions",
              de ? "Google und ChatGPT im Wechsel" : "Google and ChatGPT in turn", de ? "Google und ChatGPT im Wechsel" : "Google and ChatGPT in turn")}
            {card("api", de ? "Bezahlte API" : "Paid API",
              de ? "Schlüssel hinterlegt" : "Key stored", de ? "Noch kein Schlüssel hinterlegt" : "No key stored yet")}
          </div>
          {shown !== setup.source && (
            <p className="text-xs text-ink-600 mt-3 leading-relaxed" role="status">
              {shown === "abo"
                ? de ? "Melde unten dein Google-Konto an — danach arbeitet die App damit." : "Sign in with your Google account below — the app then runs on it."
                : shown === "both"
                  ? de ? "Melde unten beide Konten an — danach wechseln sie sich ab." : "Sign in with both accounts below — they then take turns."
                : shown === "codex"
                  ? de ? "Melde unten dein ChatGPT-Konto an — danach arbeitet die App damit." : "Sign in with your ChatGPT account below — the app then runs on it."
                  : de ? "Trag unten deinen Schlüssel ein — danach arbeitet die App damit." : "Enter your key below — the app then runs on it."}
            </p>
          )}
          {shown === "both" && both && ready && !sourceIsReady(setup, "both") && (
            <p className="text-xs text-ink-600 mt-3 leading-relaxed" role="status">
              {sourceIsReady(setup, "abo")
                ? de ? "Gerade arbeitet nur das Google-Abo: Das ChatGPT-Konto ist nicht angemeldet." : "Only the Google subscription works right now: the ChatGPT account is not signed in."
                : de ? "Gerade arbeitet nur das ChatGPT-Abo: Das Google-Konto ist nicht angemeldet." : "Only the ChatGPT subscription works right now: the Google account is not signed in."}
            </p>
          )}
          {ai.error && <p className="text-xs mt-3 text-(--grade-fail-text)" role="alert">{ai.error}</p>}
        </div>

        {(shown === "abo" || shown === "both") && (
          <div className="pt-6 border-t border-(--hairline-card)">
            <AboLoginPanel language={language} logins={setup.logins} onLogins={ai.takeLogins} onSignedIn={() => ai.signedIn("abo")} />
          </div>
        )}
        {(shown === "codex" || shown === "both") && (
          <div className="pt-6 border-t border-(--hairline-card)">
            <CodexLoginPanel language={language} login={setup.codex} onLogin={ai.takeCodex} onSignedIn={() => ai.signedIn("codex")} />
          </div>
        )}
        {shown === "api" && (
          <div className="pt-6 border-t border-(--hairline-card)">
            <ApiKeyPanel language={language} apiKey={setup.key} pending={ai.pending} check={ai.check} saveKey={ai.saveKey} checkKey={ai.checkKey} removeKey={ai.removeKey} />
          </div>
        )}

        {shown === setup.source && ready && (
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
            {both && <p className="text-xs font-semibold text-ink-600 mb-1.5">Google</p>}
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={`${de ? "Modell für alles" : "Model for everything"}${both ? " (Google)" : ""}`}
                value={value}
                onChange={(e) => void updateStepModel(TEAM_ALL_KEY, e.target.value)}
                className="input-dark h-10 px-3 text-sm min-w-0 flex-1 basis-[180px]"
              >
                <option value="">{`${first} (${de ? "empfohlen" : "recommended"})`}</option>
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
            {both && (
              <>
                <p className="text-xs font-semibold text-ink-600 mt-3 mb-1.5">ChatGPT</p>
                <select
                  aria-label={`${de ? "Modell für alles" : "Model for everything"} (ChatGPT)`}
                  value={setup.pairModel ?? CODEX_MODELS[0].id}
                  disabled={ai.pending !== null}
                  onChange={(e) => void ai.choosePairModel(e.target.value)}
                  className="input-dark h-10 px-3 text-sm w-full"
                >
                  {CODEX_MODELS.map((m, i) => <option key={m.id} value={m.id}>{`${de ? m.de : m.en}${i === 0 ? ` (${de ? "empfohlen" : "recommended"})` : ""}`}</option>)}
                </select>
              </>
            )}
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

        {shown === setup.source && abo && ready && (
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
