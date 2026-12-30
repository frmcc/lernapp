"use client";
// ConceptScopeSwitch: a module's study-scope switch in the team library's „Prüfung & Profil“ (ConceptModuleCard) — „Modul
// pausieren“, „Aufholen“, „Klausur-Sprint“, „Nur T1 lernen“, „Nur Kontrollfragen lernen“, „Nur Lernziele & Prüffragen der Folien lernen“, each with its line.
// Exports T1OnlySwitch (the name its first switch gave it; `kind` picks the text) and sprintNote (the sprint's line: its phase).

import { dayMonth } from "@/components/concepts/ConceptExamStrip";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { SprintState } from "@/lib/concepts/study-views";

const SPRINT_DAYS = CONCEPT_POLICY.sprint.days;

/** The module's study-scope switches (`src/lib/concepts/concept-t1-only.ts`): the pause (owner, 2026-11-24), „Nur T1“, and the
 *  two strict ones (owner, 2026-11-11) — his attached Kontrollfragen, the slides' own Lernziele and Prüffragen —, and
 *  „Aufholen“ (owner, 2026-11-28; `note`: how many parked facts it brings back — `src/lib/concepts/concept-catch-up.ts`). */
const SCOPE_TEXT = {
  paused: {
    de: "Modul pausieren", en: "Pause module",
    hintDe: "Dieses Modul kommt nicht mehr in deine täglichen Runden: keine Wiederholungen, keine neuen Fakten. Nichts geht verloren — beim Ausschalten ist alles wieder da.",
    hintEn: "This module no longer appears in your daily rounds: no reviews, no new facts. Nothing is lost — switch it off and everything is back.",
  },
  catchUp: {
    de: "Aufholen", en: "Catch up",
    hintDe: "Wenn du im Rückstand bist: Fakten, die geparkt wurden, bevor du sie je beantwortet hast, kommen zurück in deine Runden — und solange der Schalter an ist, wird hier nichts mehr geparkt. Pro Tag startet weiter nur, was in deine Lernzeit passt; der Rest wartet. Was andere Schalter oder Kontrollfragen ruhen lassen, ruht weiter.",
    hintEn: "If you have fallen behind: facts that were parked before you ever answered them return to your rounds — and while the switch is on nothing here is parked. Each day still starts only what fits your study time; the rest waits. What other switches or check questions rest stays at rest.",
  },
  sprint: {
    de: "Klausur-Sprint", en: "Exam sprint",
    hintDe: `Du lernst dieses Modul erst in den letzten ${SPRINT_DAYS} Tagen vor der Klausur, dafür so viel am Tag, wie du willst. Bis dahin kommt es nicht in deine Runden; neue Vorlesungen werden trotzdem vorbereitet. Im Sprint kommt zuerst, was du zum Bestehen brauchst: Kernkonzepte, die wichtigsten Fakten und was du falsch hattest. Er steht auf „Heute“ in einem eigenen Bereich und zählt nicht zu deiner täglichen Lernzeit.`,
    hintEn: `You study this module only in the last ${SPRINT_DAYS} days before the exam, but as much a day as you like. Until then it stays out of your rounds; new lectures are still prepared. In the sprint, what you need to pass comes first: core concepts, the most important facts and what you got wrong. It has its own section on “Today” and does not count towards your daily study time.`,
  },
  t1: {
    de: "Nur T1 lernen", en: "Study T1 only",
    hintDe: "Nur die Kernpunkte der Vorlesung werden abgefragt — T2 ruht, bis du es ausschaltest. Was deine Kontrollfragen in den Fokus rücken, bleibt.",
    hintEn: "Only the lecture's core points are asked — T2 rests until you switch it off. What your check questions put in focus stays.",
  },
  focus: {
    de: "Nur Kontrollfragen lernen", en: "Study check questions only",
    hintDe: "In jeder Vorlesung mit angehängten Kontrollfragen wird nur noch abgefragt, was sie berühren. Der Rest ruht ganz — auch T1 und Kern, ohne Erkennungsrunde vor der Klausur. Vorlesungen ohne Kontrollfragen laufen weiter wie bisher.",
    hintEn: "In every lecture with attached check questions only what they touch is asked. The rest fully rests — T1 and the core too, with no recognition round before the exam. Lectures without check questions go on as before.",
  },
  goals: {
    de: "Nur Lernziele & Prüffragen der Folien lernen", en: "Study the slides' objectives & check questions only",
    hintDe: "Zählt, was der Dozent auf den Folien selbst vorgibt: Lernziele und Prüffragen (Kontroll-, Lernkontroll-, Reflexionsfragen, Quiz). In jeder Vorlesung mit solchen Hinweisen ruht der Rest ganz — auch T1 und Kern, ohne Erkennungsrunde vor der Klausur. Vorlesungen ohne Hinweise laufen weiter wie bisher.",
    hintEn: "What the lecturer states on the slides counts: learning objectives and check questions (review, reflection, quiz). In every lecture with such cues the rest fully rests — T1 and the core too, with no recognition round before the exam. Lectures without cues go on as before.",
  },
} as const;

/** The sprint switch's line while it is on: when it starts, that it runs, or why nothing comes of it. */
export function sprintNote(s: SprintState, paused: boolean, de: boolean): string {
  if (s.phase === "waits") return de ? `Startet am ${dayMonth(s.startIso, true)} (Klausur am ${dayMonth(s.examIso, true)}).` : `Starts on ${dayMonth(s.startIso, false)} (exam on ${dayMonth(s.examIso, false)}).`;
  if (s.phase === "runs") {
    return s.examIso ? (de ? `Läuft — Klausur am ${dayMonth(s.examIso, true)}.` : `Running — exam on ${dayMonth(s.examIso, false)}.`)
      : de ? `Läuft schon, weil kein Klausurtermin eingetragen ist. Trag ihn unten ein, dann startet der Sprint ${SPRINT_DAYS} Tage vorher.` : `Running already because no exam date is entered. Enter it below and the sprint starts ${SPRINT_DAYS} days before it.`;
  }
  return paused ? (de ? "Das Modul ist pausiert — der Sprint startet erst, wenn du die Pause ausschaltest." : "The module is paused — the sprint only starts once you switch the pause off.")
    : (de ? "Hier ist keine Klausur mehr offen — trag den nächsten Termin unten ein, dann zählt der Sprint dafür." : "No exam is ahead here — enter the next date below and the sprint counts for it.");
}

/** „Nur T1 lernen“ (owner, 2026-11-01; `src/lib/concepts/concept-t1-only.ts`): a desk switch's markup
 *  (`ConceptDayOverview.tsx › DaySwitch`), with its line below; while his tap is being saved it stays focusable (aria-disabled, aria-busy). */
export function T1OnlySwitch({ on, busy, onChange, de, base, kind = "t1", note }: { on: boolean; busy: boolean; onChange: (on: boolean) => void; de: boolean; base: string; kind?: keyof typeof SCOPE_TEXT; note?: string }) {
  const id = `${base}-${kind}-only`, t = SCOPE_TEXT[kind];
  return (
    <div className="mb-3 pb-3 border-b border-(--hairline-card)">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={id}
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        data-tap={`${kind}-only`}
        onClick={() => { if (!busy) onChange(!on); }}
        className={`w-full min-h-11 flex items-center justify-between gap-3 px-1 rounded-[12px] text-left text-[13px] font-semibold text-ink-600 hover:text-ink-900 cursor-pointer transition-colors ${busy ? "opacity-60" : ""}`}
      >
        <span>{de ? t.de : t.en}</span>
        <span aria-hidden="true" className={`w-8 h-[18px] rounded-full relative inline-block shrink-0 transition-colors ${on ? "bg-ink-900" : "bg-[color-mix(in_srgb,var(--foreground)_18%,transparent)]"}`}>
          <span className={`absolute top-1/2 left-[2px] -translate-y-1/2 w-[14px] h-[14px] rounded-full ${on ? "bg-paper-1" : "bg-(--switch-knob)"} shadow-[0_1px_2px_var(--overlay)] transition-transform ${on ? "translate-x-[14px]" : ""}`} />
        </span>
      </button>
      <p id={id} className="px-1 text-[12.5px] leading-snug text-ink-600">
        {de ? t.hintDe : t.hintEn}
        {note && <span data-tap={`${kind}-note`} className="block mt-1 font-semibold text-ink-900 tnum">{note}</span>}
      </p>
    </div>
  );
}
