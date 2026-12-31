"use client";
// ConceptDayOverview: the Heute desk's own switch ([owner, 2026-11-29]; ConceptDayPlan renders it, hook-free) — DaySwitch, a
// desk switch (role switch, its knob), and ShortStartSwitch („Kurzstart“, `docs/concepts-desk.md › "Kurzstart"`). The file
// keeps its name (root rule 9): its overview block and the „Überblick zuerst“ switch were removed the day they were built
// (owner: the overview is „good for the backend but not for visible“).

import { HelpTip } from "@/components/ui/HelpTip";

/** A desk switch (role switch, its knob; `hint` behind its „?“): `name` is its label from sm and its accessible name,
 *  `short` its label on a phone (part of `name`, WCAG 2.5.3). A tap sends the other state; while a switch's request is out
 *  it is busy and takes no second tap (useConceptBudget › flipSwitch). */
export function DaySwitch({ name, short, hint, language, on, busy, onToggle }: { name: string; short: string; hint: string; language: string; on: boolean; busy: boolean; onToggle: (on: boolean) => void }) {
  return (
    <span className="shrink-0 inline-flex items-center gap-1">
      <HelpTip about={name} language={language}>{hint}</HelpTip>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-busy={busy || undefined}
        aria-label={name}
        onClick={() => { if (!busy) onToggle(!on); }}
        className="shrink-0 h-11 inline-flex items-center gap-2 px-1 rounded-[12px] text-[13px] font-semibold text-ink-600 hover:text-ink-900 cursor-pointer transition-colors"
      >
        <span className="sm:hidden">{short}</span>
        <span className="hidden sm:inline">{name}</span>
        <span aria-hidden="true" className={`w-8 h-[18px] rounded-full relative inline-block transition-colors ${on ? "bg-ink-900" : "bg-[color-mix(in_srgb,var(--foreground)_18%,transparent)]"}`}>
          <span className={`absolute top-1/2 left-[2px] -translate-y-1/2 w-[14px] h-[14px] rounded-full ${on ? "bg-paper-1" : "bg-(--switch-knob)"} shadow-[0_1px_2px_var(--overlay)] transition-transform ${on ? "translate-x-[14px]" : ""}`} />
        </span>
      </button>
    </span>
  );
}

type SwitchProps = { on: boolean; busy: boolean; onToggle: (on: boolean) => void; de: boolean };

/** „Kurzstart“: the day's first Runde is a short one (`concept-rounds.ts › SHORT_FIRST`). */
export function ShortStartSwitch({ de, ...sw }: SwitchProps) {
  return (
    <DaySwitch {...sw} name={de ? "Kurzstart" : "Short start"} short={de ? "Kurzstart" : "Short start"} language={de ? "german" : "english"}
      hint={de ? "Die erste Runde des Tages ist kurz: etwa fünf schnelle Karten, der Rest des Tages bleibt gleich." : "The day's first round is short: about five quick cards; the rest of the day stays the same."} />
  );
}
