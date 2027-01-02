"use client";
// StepCustomizeModal: „Je Aufgabe“ — a model of its own for each task of the AI (reading, facts, questions, grading, tutors) and,
// on the Google subscription, its thinking level. Opened from Settings › „KI“ (AiSettings.tsx). Locked while an AI task runs.

import { AnimatePresence, motion } from "framer-motion";
import { XMarkIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import { HelpTip } from "@/components/ui/HelpTip";
import { Tip } from "@/components/ui/Tooltip";
import { stepEffortKey } from "@/lib/llm/step-models";
import { TEAM_ALL_KEY, TEAM_API_MODELS, TEAM_ROLE_DEFAULTS, TEAM_ROLE_GROUPS, TEAM_ROLE_MODELS, teamRoleStepKey } from "@/lib/team/team-role-picks";
import ModalDialog from "@/components/ui/ModalDialog";
import { aiSourceOf } from "@/lib/llm/ai-source";
import { CODEX_MODELS } from "@/lib/llm/codex-models";
import { aboModelsWithCurrent, aboShortLabel } from "@/lib/llm/gemini-cli-exact";
import { canonicalModelId } from "@/lib/llm/gemini-models";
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
  /** The account's default model: its provider is the source, and only that source's models are offered. */
  aiModel: UseModelPrefsResult["aiModel"];
  /** Both subscriptions in turn: the ChatGPT one's model for everything; its models are offered too. */
  pairModel: UseModelPrefsResult["pairModel"];
  /** The subscription's switched-on catalogue picks (src/lib/llm/gemini-cli-exact.ts). */
  aboModels: UseModelPrefsResult["aboModels"];
}

/** A row: the name, then its selects. With a level select the name takes its own line on a phone. */
const ROW = "flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 min-h-12 rounded-xl border border-(--hairline-card) bg-paper-1";
const MODEL_SELECT = "input-dark w-[150px] h-9 px-2 text-[13px] shrink-0 disabled:opacity-50";

export function StepCustomizeModal({
  language, setShowStepCustomize, bgTasks, stepModels, updateStepModel, aiModel, pairModel, aboModels,
}: StepCustomizeModalProps) {
  const de = language === "german";
  // a row restored after a reload runs on the server with its models already chosen: it locks nothing here
  const locked = bgTasks.some((t) => !t.dismissed && t.status === "running" && !t.server);
  const source = aiSourceOf(aiModel), abo = source === "abo";
  const picks = aboModelsWithCurrent(aboModels, Object.values(stepModels));
  const models = abo
    ? [...TEAM_ROLE_MODELS.map((m) => ({ id: m.id, label: de ? m.de : m.en })), ...picks.map((m) => ({ id: m.id, label: aboShortLabel(m, language) }))]
    : (source === "codex" ? CODEX_MODELS : TEAM_API_MODELS).map((m) => ({ id: m.id, label: de ? m.de : m.en }));
  const chatgpt = pairModel ? CODEX_MODELS.map((m) => ({ id: m.id, label: `ChatGPT ${de ? m.de : m.en}` })) : [];
  /** What a task without a pick of its own runs: the model chosen for everything, else the source's first. */
  const all = canonicalModelId(stepModels[TEAM_ALL_KEY] ?? "") || models[0].id;
  const allName = models.find((m) => m.id === all)?.label ?? all;
  return (
    <ModalDialog
      labelledBy="step-customize-title"
      className="card-glass w-full flex flex-col overflow-hidden border border-(--line-soft) max-sm:!rounded-none max-sm:h-full sm:max-w-[600px] sm:max-h-[85dvh]"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="shrink-0 flex justify-between items-start gap-3 px-5 sm:px-8 pt-[max(1.25rem,var(--safe-top))] sm:pt-8 pb-4 border-b border-(--hairline-card)">
        <div className="flex items-center gap-2 min-w-0">
          <h3 id="step-customize-title" className="font-display text-xl text-ink-900 tracking-[-0.015em]" style={{ fontWeight: 480 }}>
            {de ? "Modell je Aufgabe" : "Model per task"}
          </h3>
          <HelpTip about={de ? "Modell je Aufgabe" : "Model per task"} language={language}>
            {de
              ? `Ohne eigene Wahl läuft eine Aufgabe auf dem Modell für alles (${allName}).`
              : `A task without a choice of its own runs on the model for everything (${allName}).`}
            {pairModel && (de
              ? " Solange beide Abos arbeiten, gilt eine Wahl nur für das Abo, zu dem das Modell gehört; das andere nimmt sein Modell für alles."
              : " While both subscriptions work, a choice counts only for the subscription the model belongs to; the other one takes its model for everything.")}
          </HelpTip>
        </div>
        <Tip label={de ? "Schließen — Esc" : "Close — Esc"}>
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
                {de ? "Gesperrt, während eine KI-Aktion läuft." : "Locked while an AI task is running."}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="flex flex-col gap-5">
          {TEAM_ROLE_GROUPS.map((group) => (
            <div key={group.en}>
              <h4 className="px-3 pb-1.5 caps-label !text-ink-400">{de ? group.de : group.en}</h4>
              <div className="flex flex-col gap-1.5">
                {group.roles.map((r) => {
                  const key = teamRoleStepKey(r.role);
                  const name = de ? r.de : r.en;
                  const own = canonicalModelId(stepModels[key] ?? "");
                  // Some tasks start on a model of their own on the subscription (team-role-picks.ts › TEAM_ROLE_DEFAULTS).
                  const preset = abo ? TEAM_ROLE_DEFAULTS[r.role] : undefined;
                  const runs = (aiSourceOf(own) === source ? own : "") || preset?.model || all;
                  return (
                    <div key={key} className={ROW}>
                      <span className={`flex-1 text-[13px] font-medium text-ink-900 truncate ${abo ? "max-sm:basis-full" : ""}`}>{name}</span>
                      <select
                        disabled={locked}
                        value={own || "default"}
                        onChange={(e) => void updateStepModel(key, e.target.value)}
                        aria-label={`${de ? "Modell" : "Model"} ${name}`}
                        className={`${MODEL_SELECT} ${abo ? "max-sm:flex-1" : ""}`}
                      >
                        <option value="default">{preset ? `Standard (${de ? preset.de : preset.en})` : de ? "Wie alles" : "As everything"}</option>
                        {[...models, ...chatgpt].map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                        {own && ![...models, ...chatgpt].some((m) => m.id === own) && <option value={own}>{own}</option>}
                      </select>
                      {abo && (
                        <EffortSelect
                          language={language} model={runs} picks={aboModels} disabled={locked}
                          defaultLabel={preset && !own ? `Standard (${effortWord(preset.effort, language)})` : de ? "wie Modell" : "as model"}
                          value={stepModels[stepEffortKey(key)] ?? ""}
                          onChange={(effort) => void updateStepModel(stepEffortKey(key), effort)}
                          ariaLabel={`${de ? "Denkstufe" : "Thinking level"} ${name}`}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </ModalDialog>
  );
}
