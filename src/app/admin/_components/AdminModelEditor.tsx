"use client";
// /admin › „Modelle“: the editor of ONE config (an account's, or the standard for all) — default model, the team's
// model for all roles and per role with its thinking level, the old quiz's per-step models — plus LevelSelect and the
// shared select, pill and button styles.

import { useId, useState } from "react";
import { effortWord } from "@/components/settings/EffortSelect";
import { aboEffortChoices, aboModelsWithCurrent, aboShortLabel, takesAboEffort, type AboSelectableModel } from "@/lib/llm/gemini-cli-exact";
import { canonicalModelId } from "@/lib/llm/gemini-models";
import { isMuseModel } from "@/lib/llm/muse-models";
import { groupedModels, offeredModels } from "@/lib/llm/picker-models";
import { stepEffortKey } from "@/lib/llm/step-models";
import { TEAM_ROLE_DEFAULTS, TEAM_ROLE_GROUPS, TEAM_ROLE_MODELS, teamRoleStepKey } from "@/lib/team/team-role-picks";

export type StepDef = { key: string; label: string };
/** `hidden`: out of the pickers (removed in the list below) — listed only where it is the current value. */
export type ModelOpt = { id: string; label: string; hidden?: boolean };
export type SaveState = "idle" | "saving" | "saved" | "error";

/**
 * [owner, 2026-11-19] „So many places where you think you set the level, the model and so on — I want everything in
 * one place in the admin panel, and quiz system 1 need not be considered.“ Model and level were set in four places
 * (Settings › „Pro KI-Schritt“, „Standard für alle“, each account's row, a test-level select in „Abo-Modelle“).
 * Since then /admin › „Modelle“ is the one place, and this is its editor. It writes the same `stepModels` map as
 * before (src/lib/llm/step-models.ts), every change at once.
 *
 * What the team runs (src/lib/team/team-models.ts › teamModelFor): a role's own pick, else the pick stored under
 * `TEAM_ALL_KEY` — the old quiz's „Themen-Scan“ key, shown here as „Alle Rollen“ —, else the flash of the default
 * model's provider. The default model itself never reaches a team role: that was the trap of the old layout.
 * The old quiz's steps keep their models (collapsed) and their stored levels, but get no level select here.
 */

/** The stepModels key every team role without its own pick resolves through
 *  (src/lib/concepts/concept-team-contract.ts › FLASH_STEP_KEY, which client code cannot import). */
const TEAM_ALL_KEY = "topic_scan";
const ABO_FLASH = TEAM_ROLE_MODELS[0].id;

export const SELECT =
  "h-8 max-w-full min-w-0 rounded-lg border border-(--line-soft) bg-paper-0 text-[13px] text-ink-900 px-2 focus:outline-none focus:border-(--focus-ring)";
export const PILL = (active: boolean) =>
  `h-7 px-3 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
    active ? "bg-ink-900 text-(--paper-0)" : "bg-paper-2 text-ink-600 hover:text-ink-900"
  }`;
/** The small bordered button beside a control („Auf Team umstellen“, „Modelle einstellen“). */
export const QUIET_BUTTON =
  "h-8 px-2.5 rounded-lg border border-(--line-soft) bg-paper-0 text-[12px] font-semibold text-ink-600 hover:text-ink-900 transition-colors cursor-pointer";
const CAPS = "text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-400";
const NOTE = "text-[11px] text-ink-400 leading-relaxed max-w-[560px]";
/** A labelled control: the name left, its selects right; on a phone the name takes its own line. */
const FIELD = "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-1.5";
const DISCLOSURE = `${CAPS} inline-flex items-center gap-1.5 cursor-pointer hover:text-ink-900 transition-colors`;

/** A select's options: the offered models in their groups (Gemini-Abo, paid API, Muse). */
function ModelOptions({ models, current }: { models: ModelOpt[]; current: string }) {
  return (
    <>
      {groupedModels(offeredModels(models, [current])).map((g) => (
        <optgroup key={g.group} label={g.de}>
          {g.models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </optgroup>
      ))}
    </>
  );
}

/**
 * The thinking-level select of a Gemini-Abo model: `none` is what „no own level“ reads as in this row, then the levels
 * the model lists. A stored level the model no longer lists stays visible, so it can be taken away. Renders nothing
 * for a model that takes no level (the API, Muse).
 */
export function LevelSelect({
  model, picks, value, none, label, onChange, className = "",
}: {
  model: string;
  picks: readonly AboSelectableModel[];
  value: string;
  none: string;
  label: string;
  onChange: (effort: string) => void;
  className?: string;
}) {
  if (!takesAboEffort(model)) return null;
  const choices = aboEffortChoices(model, picks);
  const stray = value && !(choices as readonly string[]).includes(value) ? value : null;
  return (
    <select aria-label={label} className={`${SELECT} ${className}`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{none}</option>
      {choices.map((e) => <option key={e} value={e}>{effortWord(e, "german")}</option>)}
      {stray && <option value={stray}>{stray}</option>}
    </select>
  );
}

export function ModelEditor({
  steps, models, picks, hidden, aiModel, stepModels, team, onDefault, onStep,
}: {
  steps: StepDef[];
  models: ModelOpt[];
  /** The switched-on catalogue picks: a role's options beside Flash and Argon, and each one's levels. */
  picks: readonly AboSelectableModel[];
  hidden: readonly string[];
  aiModel: string;
  stepModels: Record<string, string>;
  /** Konzept-Lernen runs the agent team on this account: its roles get their block. */
  team: boolean;
  onDefault: (v: string) => void;
  /** A model pick or a level under its map key; "" removes the entry. */
  onStep: (key: string, v: string) => void;
}) {
  const [rolesOpen, setRolesOpen] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  const id = useId();
  const muse = isMuseModel(aiModel) || Object.values(stepModels).some((m) => isMuseModel(m));
  // The team's „Alle Rollen“ is the old quiz's „Themen-Scan“ key: shown once, in the block that applies.
  const v1Steps = team ? steps.filter((s) => s.key !== TEAM_ALL_KEY) : steps;
  const stepOverrides = v1Steps.filter((s) => stepModels[s.key]).length;
  const roles = TEAM_ROLE_GROUPS.flatMap((g) => g.roles);
  const roleOverrides = roles.filter((r) => stepModels[teamRoleStepKey(r.role)] || stepModels[stepEffortKey(teamRoleStepKey(r.role))]).length;
  const all = stepModels[TEAM_ALL_KEY] ?? "";
  /** What a role without its own pick runs: „Alle Rollen“, else the flash of the default model's provider
   *  (team-models.ts › flashDefault: the Abo's, the paid API's, or a foreign provider's model as it is). */
  const abo = aiModel.startsWith("gemini-cli-");
  const allRuns = canonicalModelId(all || (abo ? ABO_FLASH : aiModel));
  const allDefault = abo ? "Standard (Flash · Gemini-Abo)" : aiModel.startsWith("gemini-") ? "Standard (Flash · bezahlt)" : "Standard (Standardmodell)";
  const rolePicks = aboModelsWithCurrent(picks, Object.values(stepModels));

  return (
    <div className="min-w-0">
      <div className={FIELD}>
        <span className="text-[13px] font-semibold text-ink-900">Standardmodell</span>
        <select aria-label="Standardmodell" className={SELECT} value={aiModel} onChange={(e) => onDefault(e.target.value)}>
          <ModelOptions models={models} current={aiModel} />
        </select>
      </div>
      <p className={NOTE}>
        {team
          ? "Für Konzept-Lernen bestimmt es nur den Anbieter von „Standard“ darunter — die Rollen stellst du dort ein."
          : "Für jeden KI-Schritt, solange unten kein Schritt ein eigenes Modell hat."}
      </p>
      {/* Contributor tier: what the owner agrees to on this account's behalf. */}
      {muse && (
        <p className={`${NOTE} mt-1.5`}>
          Muse · Contributor: Meta darf Prompts und Antworten zum Training nutzen — laut Meta keine personenbezogenen Daten. Kann Meta einen Schritt nicht bedienen, übernimmt Gemini Pro.
        </p>
      )}

      {team && (
        <div role="group" aria-labelledby={`${id}-team`} className="mt-5">
          <div id={`${id}-team`} className={CAPS}>Konzept-Lernen</div>
          <div className={FIELD}>
            <span className="text-[13px] font-semibold text-ink-900">Alle Rollen</span>
            <select aria-label="Modell für alle Rollen" className={SELECT} value={all} onChange={(e) => onStep(TEAM_ALL_KEY, e.target.value)}>
              <option value="">{allDefault}</option>
              <ModelOptions models={models} current={all} />
            </select>
          </div>
          <p className={NOTE}>
            Jede Rolle läuft auf diesem Modell, außer sie hat unten ein eigenes. Die Denkstufe kommt vom Modell (Liste unten), außer eine Rolle hat
            ihre eigene. Ist das Kontingent von Argon leer, springt Flash ein — und umgekehrt.
          </p>
          <button type="button" aria-expanded={rolesOpen} aria-controls={`${id}-roles`} onClick={() => setRolesOpen((o) => !o)} className={`${DISCLOSURE} mt-3`}>
            <span aria-hidden className={`transition-transform ${rolesOpen ? "rotate-90" : ""}`}>▸</span>
            Je Rolle{roleOverrides ? ` (${roleOverrides} eigene)` : ""}
          </button>
          <div id={`${id}-roles`} hidden={!rolesOpen}>
            {rolesOpen && TEAM_ROLE_GROUPS.map((group) => (
              <div key={group.en} className="mt-2.5">
                <div className="text-[11px] text-ink-400">{group.de}</div>
                {group.roles.map((r) => {
                  const key = teamRoleStepKey(r.role);
                  const own = stepModels[key] ?? "";
                  const value = own ? canonicalModelId(own) : "";
                  const known = !own || TEAM_ROLE_MODELS.some((m) => m.id === value) || rolePicks.some((m) => m.id === own);
                  // a role with a default of its own (the brief director: Neon at „mittel“) says so instead of „wie alle Rollen“
                  const preset = abo ? TEAM_ROLE_DEFAULTS[r.role] : undefined;
                  return (
                    <div key={key} className={`${FIELD} border-b border-(--hairline) last:border-b-0`}>
                      <span className="text-[13px] text-ink-900 max-sm:basis-full">{r.de}</span>
                      <span className="flex flex-wrap items-center gap-2 max-sm:ml-auto">
                        <select aria-label={`Modell ${r.de}`} className={`${SELECT} w-[150px]`} value={value} onChange={(e) => onStep(key, e.target.value)}>
                          <option value="">{preset ? `Standard (${preset.de})` : "wie alle Rollen"}</option>
                          {offeredModels(TEAM_ROLE_MODELS.map((m) => ({ ...m, hidden: hidden.includes(m.id) })), [own]).map((m) => <option key={m.id} value={m.id}>{m.de}</option>)}
                          {rolePicks.map((m) => <option key={m.id} value={m.id}>{aboShortLabel(m, "german")}</option>)}
                          {!known && <option value={value}>{value}</option>}
                        </select>
                        <LevelSelect
                          model={value || preset?.model || allRuns} picks={picks} none={preset && !own ? `Standard (${effortWord(preset.effort, "german")})` : "wie Modell"} label={`Denkstufe ${r.de}`} className="w-[112px]"
                          value={stepModels[stepEffortKey(key)] ?? ""} onChange={(effort) => onStep(stepEffortKey(key), effort)}
                        />
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4">
        <button type="button" aria-expanded={stepsOpen} aria-controls={`${id}-steps`} onClick={() => setStepsOpen((o) => !o)} className={DISCLOSURE}>
          <span aria-hidden className={`transition-transform ${stepsOpen ? "rotate-90" : ""}`}>▸</span>
          {team ? "Altes Quiz (v1): Modell je Schritt" : "Modell je Schritt"}{stepOverrides ? ` (${stepOverrides})` : ""}
        </button>
        <div id={`${id}-steps`} hidden={!stepsOpen} className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
          {stepsOpen && v1Steps.map((s) => (
            <label key={s.key} className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[12px] text-ink-600 truncate min-w-0">{s.label}</span>
              <select className={SELECT} value={stepModels[s.key] ?? ""} onChange={(e) => onStep(s.key, e.target.value)}>
                <option value="">Standard</option>
                <ModelOptions models={models} current={stepModels[s.key] ?? ""} />
              </select>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
