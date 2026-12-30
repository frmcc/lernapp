"use client";
// EffortSelect: the thinking-level select beside a Gemini-Abo model in the „Pro KI-Schritt“ sheet — the levels the
// model lists, „Standard“ first. Renders nothing for a model that takes no level (the API, Muse).

import { aboEffortChoices, takesAboEffort, type AboSelectableModel, type AgyEffort } from "@/lib/llm/gemini-cli-exact";

const WORDS: Record<AgyEffort, { de: string; en: string }> = {
  low: { de: "niedrig", en: "low" },
  medium: { de: "mittel", en: "medium" },
  high: { de: "hoch", en: "high" },
  xhigh: { de: "sehr hoch", en: "xhigh" },
  max: { de: "max", en: "max" },
};

/** A level in the UI's language („“ → the model's own level, which agy picks). */
export function effortWord(effort: AgyEffort | "", language: string): string {
  if (!effort) return language === "german" ? "Modell-Standard" : "model default";
  return language === "german" ? WORDS[effort].de : WORDS[effort].en;
}

export interface EffortSelectProps {
  language: string;
  /** The model this level applies to, as stored (no level joined). */
  model: string;
  /** The switched-on catalogue picks: each brings its own levels. */
  picks: readonly AboSelectableModel[];
  /** The stored level, or "" for none. */
  value: string;
  /** Called with a level, or "default" to remove the setting. */
  onChange: (effort: string) => void;
  disabled?: boolean;
  /** What „no setting“ reads as in this row („wie Modell“, „Standard (hoch)“). */
  defaultLabel: string;
  ariaLabel: string;
  className?: string;
}

export function EffortSelect({ language, model, picks, value, onChange, disabled, defaultLabel, ariaLabel, className = "w-[112px]" }: EffortSelectProps) {
  if (!takesAboEffort(model)) return null;
  const choices = aboEffortChoices(model, picks);
  // A level stored for another model stays visible (and removable) after the row's model changed.
  const stray = value && !(choices as readonly string[]).includes(value) ? value : null;
  return (
    <select
      disabled={disabled}
      value={value || "default"}
      onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel}
      className={`input-dark h-9 px-2 text-[13px] shrink-0 disabled:opacity-50 ${className}`}
    >
      <option value="default">{defaultLabel}</option>
      {choices.map((e) => <option key={e} value={e}>{effortWord(e, language)}</option>)}
      {stray && <option value={stray}>{stray}</option>}
    </select>
  );
}
