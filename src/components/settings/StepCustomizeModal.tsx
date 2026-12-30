"use client";
// StepCustomizeModal: the per-AI-step model sheet — one model select per pipeline step and, for Konzept-Lernen on the
// Abo, per team role (Flash, Argon or a catalogue pick) — plus, for Gemini-Abo models, the thinking level per step,
// per role and per model. Locked while an AI task runs. The owner never opens it: his one place is /admin › „Modelle“
// (src/app/admin/_components/AdminModelEditor.tsx); Settings shows him the link instead (AdvancedSettings.tsx).

import { AnimatePresence, motion } from "framer-motion";
import { XMarkIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import { PIPELINE_STEPS, modelEffortKey, stepEffortKey } from "@/lib/llm/step-models";
import { TEAM_ROLE_GROUPS, TEAM_ROLE_MODELS, teamRoleStepKey } from "@/lib/team/team-role-picks";
import ModalDialog from "@/components/ui/ModalDialog";
import { aboDefaultEffort, aboModelsWithCurrent, aboShortLabel, hiddenIdsOf, takesAboEffort, type AboSelectableModel } from "@/lib/llm/gemini-cli-exact";
import { groupedModels, offeredModels } from "@/lib/llm/picker-models";
import { canonicalModelId, modelLabel } from "@/lib/llm/gemini-models";
import { aboModelsFor, modelOptionsFor } from "@/components/settings/model-options";
import { EffortSelect, effortWord } from "@/components/settings/EffortSelect";
import { accordion } from "@/lib/ui/motion";
import type { UseBackgroundTasksResult } from "@/hooks/useBackgroundTasks";
import type { UseModelPrefsResult } from "@/hooks/useModelPrefs";

export interface StepCustomizeModalProps {
  language: string;
  setShowStepCustomize: UseModelPrefsResult["setShowStepCustomize"];
  bgTasks: UseBackgroundTasksResult["bgTasks"];
  stepModels: UseModelPrefsResult["stepModels"];
  updateStepModel: UseModelPrefsResult["updateStepModel"];
  subscriptionModels: boolean;
  /** Konzept-Lernen is on for the account: with the Abo, the team roles get a row each. */
  teamRoles?: boolean;
  /** The account's default model: what a step on „Standard“ runs, so its level select knows the model. */
  aiModel?: string;
  /** The Abo's catalogue picks, switched on in /admin (src/lib/llm/gemini-cli-exact.ts). */
  aboModels?: readonly AboSelectableModel[];
}

/** A row: the name, then its selects. With a level select the name takes its own line on a phone. */
const ROW = "flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 min-h-12 rounded-xl border border-(--hairline-card) bg-paper-1";
const MODEL_SELECT = "input-dark w-[128px] h-9 px-2 text-[13px] shrink-0 disabled:opacity-50";
/** …and in a two-line row both selects keep the right edge the one-line rows have. */
const modelSelect = (withLevel: boolean) => `${MODEL_SELECT} ${withLevel ? "max-sm:ml-auto" : ""}`;

export function StepCustomizeModal({
  language, setShowStepCustomize, bgTasks, stepModels, updateStepModel, subscriptionModels, teamRoles = false, aiModel = "", aboModels = [],
}: StepCustomizeModalProps) {
  const de = language === "german";
  // a row restored after a reload runs on the server with its models already chosen: it locks nothing here
  const locked = bgTasks.some((t) => !t.dismissed && t.status === "running" && !t.server);
  /** The thinking levels exist for the Abo only (the dispatcher ignores one for any other model). */
  const levels = subscriptionModels;
  const asModel = de ? "wie Modell" : "as model";
  const nameClass = (withLevel: boolean) => `flex-1 text-[13px] font-medium text-ink-900 truncate ${withLevel ? "max-sm:basis-full" : ""}`;
  /** A step's or a role's own level select, for the model the row runs. */
  const levelSelect = (stepKey: string, model: string, name: string) => (
    <EffortSelect
      language={language} model={model} picks={aboModels} disabled={locked} defaultLabel={asModel}
      value={stepModels[stepEffortKey(stepKey)] || ""}
      onChange={(effort) => updateStepModel(stepEffortKey(stepKey), effort)}
      ariaLabel={`${de ? "Denkstufe" : "Thinking level"} ${name}`}
    />
  );
  const roleModels = aboModelsWithCurrent(aboModels, Object.values(stepModels));
  /** Built-in models the owner hid in /admin: a role still on one keeps seeing it. */
  const hiddenIds = hiddenIdsOf(aboModels);
  return (
    <ModalDialog
      labelledBy="step-customize-title"
      className="card-glass w-full flex flex-col overflow-hidden border border-(--line-soft) max-sm:!rounded-none max-sm:h-full sm:max-w-[600px] sm:max-h-[85dvh]"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="shrink-0 flex justify-between items-start gap-3 px-5 sm:px-8 pt-[max(1.25rem,var(--safe-top))] sm:pt-8 pb-4 border-b border-(--hairline-card)">
        <div>
          <h3 id="step-customize-title" className="font-display text-xl text-ink-900 tracking-[-0.015em]" style={{ fontWeight: 480 }}>
            {language === "german" ? "Pro KI-Schritt" : "Per AI step"}
          </h3>
          <p className="text-[13px] text-ink-600 mt-1.5">
            {language === "german" ? "Modell je Pipeline-Schritt. „Standard“ = Standard-Modell." : "Model per pipeline step. “Default” = the default model."}
            {levels && (de
              ? " Bei Gemini-Abo-Modellen daneben die Denkstufe: „wie Modell“ = die Stufe, die unten für das Modell gilt."
              : " For Gemini subscription models, the thinking level beside it: “as model” = the level set for the model below.")}
          </p>
        </div>
        <Tip label={language === "german" ? "Schließen — Esc" : "Close — Esc"}>
          <button onClick={() => setShowStepCustomize(false)} className="btn-ghost-icon w-8 h-8 flex items-center justify-center cursor-pointer shrink-0">
            <XMarkIcon className="w-4 h-4" />
          </button>
        </Tip>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain custom-scrollbar px-5 sm:px-8 py-6 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
        {/* A task can start or finish while the sheet is open: the notice
            eases in and out instead of shoving the list 28px in one frame. */}
        <AnimatePresence initial={false}>
          {locked && (
            <motion.div key="locked" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
              <div className="pb-4 text-xs font-semibold text-ink-600 flex items-center gap-2" role="status">
                <LockClosedIcon className="w-3.5 h-3.5" />
                {language === "german" ? "Gesperrt, während eine KI-Aktion läuft." : "Locked while an AI task is running."}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="flex items-center gap-3 px-3 pb-1.5">
          <span className="flex-1 caps-label !text-ink-400">{language === "german" ? "Schritt" : "Step"}</span>
          <span className="w-[128px] caps-label !text-ink-400">{language === "german" ? "Modell" : "Model"}</span>
          {levels && <span className="w-[112px] caps-label !text-ink-400 max-sm:hidden">{de ? "Denkstufe" : "Level"}</span>}
        </div>
        <div className="flex flex-col gap-1.5">
          {PIPELINE_STEPS.map(step => {
            const model = stepModels[step.key] || "default";
            const name = language === "german" ? step.de : step.en;
            // The model the step runs: its own pick, else the default model. Only an Abo model has a level.
            const runs = canonicalModelId(model === "default" ? aiModel : model);
            const withLevel = levels && takesAboEffort(runs);
            return (
              <div key={step.key} className={ROW}>
                <span className={nameClass(withLevel)}>{name}</span>
                <select
                  disabled={locked}
                  value={canonicalModelId(model)}
                  onChange={(e) => updateStepModel(step.key, e.target.value)}
                  aria-label={`${language === "german" ? "Modell" : "Model"} ${name}`}
                  className={modelSelect(withLevel)}
                >
                  <option value="default">{language === "german" ? "Standard" : "Default"}</option>
                  {groupedModels(modelOptionsFor(subscriptionModels, [model], aboModels)).map((g) => (
                    <optgroup key={g.group} label={de ? g.de : g.en}>
                      {g.models.map(m => <option key={m.id} value={m.id}>{modelLabel(m, language)}</option>)}
                    </optgroup>
                  ))}
                </select>
                {withLevel && levelSelect(step.key, runs, name)}
              </div>
            );
          })}
        </div>
        {levels && (
          <section className="mt-8" aria-labelledby="model-levels-title">
            <h4 id="model-levels-title" className="font-display text-base text-ink-900 tracking-[-0.01em]" style={{ fontWeight: 480 }}>
              {de ? "Denkstufe je Modell" : "Thinking level per model"}
            </h4>
            <p className="text-[13px] text-ink-600 mt-1.5">
              {de
                ? "Gilt überall, wo das Modell läuft — solange ein Schritt oder eine Rolle keine eigene Stufe hat. Mehr Denken = bessere Antworten, aber langsamer und mehr Kontingent."
                : "Applies wherever the model runs — unless a step or a role has a level of its own. More thinking = better answers, but slower and more quota."}
            </p>
            <div className="flex flex-col gap-1.5 mt-4">
              {aboModelsFor(aboModels, [aiModel, ...Object.values(stepModels)]).map((m) => {
                const name = aboShortLabel(m, language);
                return (
                  <div key={m.id} className={ROW}>
                    <span className={nameClass(false)}>{name}</span>
                    <EffortSelect
                      language={language} model={m.id} picks={aboModels} disabled={locked} className="w-[168px]"
                      defaultLabel={`${de ? "Standard" : "Default"} (${effortWord(aboDefaultEffort(m.id, aboModels), language)})`}
                      value={stepModels[modelEffortKey(m.id)] || ""}
                      onChange={(effort) => updateStepModel(modelEffortKey(m.id), effort)}
                      ariaLabel={`${de ? "Denkstufe" : "Thinking level"} ${name}`}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        )}
        {teamRoles && subscriptionModels && (
          <section className="mt-8" aria-labelledby="team-role-models-title">
            <h4 id="team-role-models-title" className="font-display text-base text-ink-900 tracking-[-0.01em]" style={{ fontWeight: 480 }}>
              {de ? "Konzept-Lernen: Modell je Rolle" : "Konzept-Lernen: model per role"}
            </h4>
            <p className="text-[13px] text-ink-600 mt-1.5">
              {de
                ? "„Standard“ = wie bisher („Themen-Scan“). Argon denkt niedrig, solange du keine Denkstufe wählst; ist sein Kontingent leer, springt Flash ein — und umgekehrt."
                : "“Default” = as before (“Topic scan”). Argon thinks low unless you choose a level; when its quota is out, Flash steps in — and the other way round."}
            </p>
            {TEAM_ROLE_GROUPS.map((group) => (
              <div key={group.en} className="mt-4">
                <div className="px-3 pb-1.5 caps-label !text-ink-400">{de ? group.de : group.en}</div>
                <div className="flex flex-col gap-1.5">
                  {group.roles.map((r) => {
                    const key = teamRoleStepKey(r.role);
                    const name = de ? r.de : r.en;
                    const model = stepModels[key] || "default";
                    const known = model === "default" || TEAM_ROLE_MODELS.some((m) => m.id === canonicalModelId(model)) || roleModels.some((m) => m.id === model);
                    // On „Standard“ the role runs the team's flash (team-models.ts): its level select offers Flash's levels.
                    const runs = model === "default" ? TEAM_ROLE_MODELS[0].id : canonicalModelId(model);
                    return (
                      <div key={key} className={ROW}>
                        <span className={nameClass(true)}>{name}</span>
                        <select
                          disabled={locked}
                          value={canonicalModelId(model)}
                          onChange={(e) => updateStepModel(key, e.target.value)}
                          aria-label={`${de ? "Modell" : "Model"} ${name}`}
                          className={modelSelect(true)}
                        >
                          <option value="default">{de ? "Standard" : "Default"}</option>
                          {offeredModels(TEAM_ROLE_MODELS.map((m) => ({ ...m, hidden: hiddenIds.has(m.id) })), [model]).map((m) => <option key={m.id} value={m.id}>{de ? m.de : m.en}</option>)}
                          {roleModels.map((m) => <option key={m.id} value={m.id}>{aboShortLabel(m, language)}</option>)}
                          {!known && <option value={canonicalModelId(model)}>{canonicalModelId(model)}</option>}
                        </select>
                        {levelSelect(key, runs, name)}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
    </ModalDialog>
  );
}
