"use client";
// concepts · useConceptBudget: the day view's „Tagesbudget“ under engine "team" — weekday minutes, a day off, the Kern cap, proposals, the desk switches

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";
import type { BudgetRequest } from "@/lib/concepts/library-views";
import { budgetDraftOf, raisedWeekdays } from "@/lib/concepts/library-sync";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { requestTimeout } from "@/lib/concepts/runde-sync";
import type { ConceptDayView, DeskSwitchName } from "@/lib/concepts/study-views";

// useLayoutEffect on the client (the live mirrors are current before the next event), useEffect
// during the SSR pass (silences React's server warning). (PP-1, hooks rule 9)
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface UseConceptBudgetParams {
  /** Granted and engine "team" (useConceptDesk); false keeps every control inert. */
  active: boolean;
  /** The deck's day view: its weekdays, Kern cap and proposals seed the editor. */
  day: ConceptDayView | null;
  /** Forced, coalesced deck refetch (useConceptDesk): the day as planned after a change. */
  fetchDeck: () => Promise<void>;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

type Draft = { weekdays: number[]; kernCap: number };

/** Minutes of one weekday: whole, 0 („frei“) up to the calendar's day maximum. */
const clampMinutes = (min: number): number => Math.min(CONCEPT_POLICY.calendar.maxDayMinutes, Math.max(0, Math.round(min)));
/** The Kern cap's stepper: whole, within the policy's bounds (1–6, O20). */
const clampKernCap = (cap: number): number => Math.min(CONCEPT_POLICY.kern.capMax, Math.max(CONCEPT_POLICY.kern.capMin, Math.round(cap)));

/** The fields of the draft that differ from the day (none: nothing to send). */
function changedOf(draft: Draft, day: Pick<ConceptDayView, "weekdays" | "kernCap">): BudgetRequest {
  const patch: BudgetRequest = {};
  if (draft.weekdays.length !== day.weekdays.length || draft.weekdays.some((m, i) => m !== day.weekdays[i])) patch.weekdays = draft.weekdays;
  if (draft.kernCap !== day.kernCap) patch.kernCap = draft.kernCap;
  return patch;
}

/**
 * Called only by useConceptDesk.ts (hooks rule 2). The day view's „Tagesbudget“ under engine "team"
 * (book §6.6 items 10–11, §5.4.4): the editor's draft starts from the day (`library-sync.ts ›
 * budgetDraftOf`) — Mo–So minutes (0 = „frei“, at most the calendar's day maximum) and the Kern cap
 * (`CONCEPT_POLICY.kern` bounds); „Speichern“ posts only the fields that changed to POST
 * /api/concepts/budget, „Heute doch lernen“ `{offToday: false}`; either refetches the deck and says
 * „Tagesbudget gespeichert.“ (or that it failed; the draft stays). A proposal („Vorschlag: ab …“) is the
 * day's first unless he set it aside this session („Nicht jetzt“); „Anpassen“ only opens the editor
 * with its week (`› raisedWeekdays`) — he saves it himself, never this hook. Every request gives up
 * after `runde-sync.ts › requestTimeout`. Inert while !active: no request, every control returns
 * first; no timer or listener.
 */
export function useConceptBudget({ active, day, fetchDeck, addToast, language }: UseConceptBudgetParams) {
  const de = language !== "english"; // German unless the account is English
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  /** Proposals he set aside this session („Nicht jetzt“). */
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());

  // Live mirrors for the async paths and the stable controls.
  const activeRef = useRef(active);
  const dayRef = useRef(day);
  const openRef = useRef(open);
  const draftRef = useRef(draft);
  useIsoLayoutEffect(() => {
    activeRef.current = active;
    dayRef.current = day;
    openRef.current = open;
    draftRef.current = draft;
  }, [active, day, open, draft]);
  const savingRef = useRef(false);

  /** POST /api/concepts/budget; the deck follows a stored change. A 409 {error:"engine"} (the account
   *  went back to the ladder) only refetches the deck: its desk follows. */
  const send = useCallback(async (patch: BudgetRequest): Promise<boolean> => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    let status = 0, error: string | null = null;
    try {
      const res = await fetch("/api/concepts/budget", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch), signal: requestTimeout(globalThis.AbortSignal),
      });
      status = res.status;
      const body = res.ok ? null : ((await res.json().catch(() => null)) as { error?: unknown } | null);
      if (typeof body?.error === "string") error = body.error;
    } catch (err) {
      console.error("Failed to save the daily budget:", err);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    if (status >= 200 && status < 300) {
      addToast("success", de ? "Tagesbudget gespeichert." : "Daily budget saved.");
      void fetchDeck();
      return true;
    }
    if (status === 409 && error === "engine") { void fetchDeck(); return false; }
    addToast("error", de ? "Tagesbudget konnte nicht gespeichert werden — versuch es nochmal." : "Couldn't save the daily budget — try again.");
    return false;
  }, [addToast, de, fetchDeck]);

  /** „Tagesbudget“ opens the editor on the day's values, or closes it (its draft goes). */
  const onToggle = useCallback(() => {
    const d = dayRef.current;
    if (!activeRef.current || !d) return;
    if (openRef.current) {
      setOpen(false);
      setDraft(null);
      return;
    }
    setDraft(budgetDraftOf(d));
    setOpen(true);
  }, []);

  const edit = useCallback((change: (draft: Draft) => Draft) => {
    const d = dayRef.current;
    if (!activeRef.current || !d) return;
    setDraft((prev) => change(prev ?? budgetDraftOf(d)));
  }, []);
  /** A weekday's stepper (0 = Monday … 6 = Sunday). */
  const onWeekday = useCallback((i: number, min: number) => {
    if (!Number.isInteger(i) || i < 0 || i > 6 || !Number.isFinite(min)) return;
    edit((x) => ({ ...x, weekdays: x.weekdays.map((m, k) => (k === i ? clampMinutes(min) : m)) }));
  }, [edit]);
  /** „Kernkonzepte je Vorlesung“ (1–6). */
  const onKernCap = useCallback((cap: number) => {
    if (Number.isFinite(cap)) edit((x) => ({ ...x, kernCap: clampKernCap(cap) }));
  }, [edit]);

  /** „Speichern“: what changed goes out; nothing changed closes the editor without a request. */
  const onSave = useCallback(async (): Promise<boolean> => {
    const d = dayRef.current, x = draftRef.current;
    if (!activeRef.current || !d || !x) return false;
    const patch = changedOf(x, d);
    const done = Object.keys(patch).length === 0 || (await send(patch));
    if (done) {
      setOpen(false);
      setDraft(null);
    }
    return done;
  }, [send]);

  /** „Heute doch lernen“ (false): a day off given back. The route refuses true since „Heute frei nehmen“ went. */
  const onOffToday = useCallback(async (off: boolean): Promise<boolean> => {
    if (!activeRef.current) return false;
    return send({ offToday: off });
  }, [send]);

  /** „Anpassen“ on a proposal: the editor opens with its week — saving stays his tap. */
  const onAdjust = useCallback((id: string) => {
    const d = dayRef.current;
    const p = d?.proposals.find((x) => x.id === id);
    if (!activeRef.current || !d || !p) return;
    setDraft({ weekdays: raisedWeekdays(d.weekdays, p.minutesDelta, CONCEPT_POLICY.calendar.maxDayMinutes), kernCap: d.kernCap });
    setOpen(true);
  }, []);
  /** „Nicht jetzt“: the proposal stays aside this session. */
  const onDismissProposal = useCallback((id: string) => {
    if (activeRef.current) setDismissed((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, []);

  // [2026-11-29] His desk switches „Überblick zuerst“ and „Kurzstart“ (`src/lib/concepts/concept-desk-switches.ts`): their own
  // request, never the budget's (that one re-plans windows and mocks). A switch shows the state he chose at once and the
  // deck's once it is read again; one request at a time for both.
  const [switchWant, setSwitchWant] = useState<{ name: DeskSwitchName; on: boolean } | null>(null);
  const switchBusyRef = useRef(false);
  /** POST /api/concepts/desk-switch `{name, on}`, then the deck; a failure says so and the switch falls back to the day's. */
  const flipSwitch = useCallback(async (name: DeskSwitchName, on: boolean): Promise<boolean> => {
    if (!activeRef.current || switchBusyRef.current) return false;
    switchBusyRef.current = true;
    setSwitchWant({ name, on });
    let status = 0, error: string | null = null;
    try {
      const res = await fetch("/api/concepts/desk-switch", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, on }), signal: requestTimeout(globalThis.AbortSignal),
      });
      status = res.status;
      const body = res.ok ? null : ((await res.json().catch(() => null)) as { error?: unknown } | null);
      if (typeof body?.error === "string") error = body.error;
      if (res.ok || (status === 409 && error === "engine")) await fetchDeck();
    } catch (err) {
      console.error(`Failed to switch the desk switch ${name}:`, err);
    } finally {
      switchBusyRef.current = false;
      setSwitchWant(null);
    }
    if (status >= 200 && status < 300) return true;
    if (!(status === 409 && error === "engine")) {
      const label = de ? "„Kurzstart“" : "“Short start”";
      addToast("error", de ? `${label} ließ sich nicht umschalten — versuch es nochmal.` : `Couldn't switch ${label} — try again.`);
    }
    return false;
  }, [addToast, de, fetchDeck]);
  const onShortStart = useCallback((on: boolean) => flipSwitch("shortStart", on), [flipSwitch]);
  /** A switch's state as its control reads it: his tap while its request is out, else the deck's flag. */
  const switchOn = (name: DeskSwitchName, stored: boolean): boolean => !!day && active && (switchWant?.name === name ? switchWant.on : stored);
  const switchBusy = switchWant !== null; // its request is out: no second tap

  const first = active ? day?.proposals[0] ?? null : null;
  const shown = !!day && active;
  return {
    open: shown && open,
    draftWeekdays: shown ? draft?.weekdays ?? day.weekdays : [],
    draftKernCap: shown ? draft?.kernCap ?? day.kernCap : CONCEPT_POLICY.kern.capDefault,
    saving,
    proposal: first && !dismissed.has(first.id) ? first : null,
    onToggle, onWeekday, onKernCap, onSave, onOffToday, onAdjust, onDismissProposal,
    /** „Kurzstart“ as its switch on the day reads it (the deck's flag, or his tap while out). */
    shortStart: { on: switchOn("shortStart", day?.shortStart === true), busy: switchBusy, onToggle: onShortStart },
  };
}

export type UseConceptBudgetResult = ReturnType<typeof useConceptBudget>;
