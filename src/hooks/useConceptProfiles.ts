"use client";
// concepts · useConceptProfiles: module profiles, Exam rows, readiness, calibration and paper mocks under engine "team" — the profile form's drafts, „Nur T1“

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { useToasts } from "@/components/ui/Toast";
import { attachStale } from "@/lib/concepts/concept-attach-view";
import { studyDayIso, type ConceptTeamLibraryData } from "@/lib/concepts/concept-contract";
import type { ModuleProfile } from "@/lib/concepts/concept-profile";
import type { ProfilesData, ProfilesRequest } from "@/lib/concepts/library-views";
import { moduleKeyOf, profileRefusalText } from "@/lib/concepts/library-sync";
import { requestTimeout } from "@/lib/concepts/runde-sync";

// useLayoutEffect on the client (the live mirrors are current before the next event), useEffect
// during the SSR pass (silences React's server warning). (PP-1, hooks rule 9)
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface UseConceptProfilesParams {
  /** Granted and engine "team" (the library's summary or the desk's deck is the team's); false keeps every control inert. */
  active: boolean;
  /** The library summary's refetch (useConceptLibrary): a save renames codes, links exams, confirms profiles. */
  fetchLibrary: () => Promise<void>;
  /** useConceptDesk's live deck refetch: the day view's exam rows and windows follow a write. */
  reloadDeckRef: RefObject<(() => Promise<void>) | null>;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
  /** The library's summary as loaded (useConceptLibrary's live mirror): which lectures a module's switch touches. */
  teamRef: RefObject<ConceptTeamLibraryData | null>;
  /** useConceptLibrary's rule for a lecture detail the server changed: an open one re-read quietly, a closed one dropped. */
  staleDetail: (lectureId: string) => void;
}

/** An Exam row as the panel's `ModuleExams` edits it: `id` null = a new one (POST /api/exams, D50). */
export interface ExamInput { id: string | null; semester: number; subjectMain: string; label: string; date: string }

type Sent<T> = { ok: true; body: T } | { ok: false; status: number; error: string | null };

/** A POST of the panel: the reply's body, or its status and `{error}` (0 = no reply). */
async function post<T>(url: string, body: unknown): Promise<Sent<T>> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: requestTimeout(globalThis.AbortSignal) });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
      return { ok: false, status: res.status, error: typeof data?.error === "string" ? data.error : null };
    }
    return { ok: true, body: (await res.json()) as T };
  } catch (err) {
    console.error(`POST ${url} failed:`, err);
    return { ok: false, status: 0, error: null };
  }
}

/** „Profil gespeichert — Übungsformat ab {dd.mm.} angepasst.“: the format counts from today's study day on. */
function savedText(de: boolean): string {
  const [, m, d] = studyDayIso().split("-");
  return de ? `Profil gespeichert — Übungsformat ab ${d}.${m}. angepasst.` : `Profile saved — practice format adjusted from ${d}/${m}.`;
}

/**
 * Called only by useConceptLibrary.ts (hooks rule 2). The library's „Prüfung & Profil“ under engine
 * "team" (book §6.8, D50): GET /api/concepts/profiles on `load()` (the first opening of a module's exam
 * section) and after every Exam write, `refresh()` only once loaded; the profile form's
 * save / confirm and the Altklausur on paper through POST /api/concepts/profiles (`ProfilesData` back);
 * the module's Exam rows through POST /api/exams itself (D50; v1's exam hook, which refetched on focus, left
 * on 2026-11-29), then the profiles, the library summary and the deck. One profile form open at a time
 * (`formOpen`); every form's draft stays in `drafts` across a close; a refused save says why in
 * `formError` (`library-sync.ts › profileRefusalText`), any other refusal in a toast. Every request
 * gives up after `runde-sync.ts › requestTimeout`. Inert while !active: no request, and every control
 * returns first; no timer or listener. [owner, 2026-11-01] „Nur T1 lernen“ (`setT1Only`): POST
 * /api/concepts/scope, then the library summary (the card's chip and switch), the deck (the day's plan) and the module's
 * lecture details (`staleDetail`: their dots and veils) read anew; `t1OnlyBusy` holds the module keys being saved (a second
 * tap there waits), a failure says so in a toast. [owner, 2026-11-11] „Nur Kontrollfragen lernen“ (`setFocusOnly`) and „Nur Folien-Hinweise“
 * (`setGoalsOnly`): the same request with `focusOnly` or `goalsOnly`, the same reloads and the same busy set (while one switch
 * of a module saves, all wait); the open attach sections read anew (`concept-attach-view.ts › attachStale`).
 * [owner, 2026-11-28] „Aufholen“ (`setCatchUp`, `setSemesterCatchUp`) the same way with `catchUp`; switched on, a toast says how
 * many parked facts are back in his rounds (the response's `restored`; none: no toast).
 * [owner, 2026-11-24] „Modul pausieren“ (`setPaused`) the same way with `paused`; `setSemesterPaused` sends it without a
 * subject (every module of that semester), busy under the semester's key („{semester}|“).
 */
export function useConceptProfiles({ active, fetchLibrary, reloadDeckRef, addToast, language, teamRef, staleDetail }: UseConceptProfilesParams) {
  const de = language !== "english"; // German unless the account is English
  const [data, setData] = useState<ProfilesData | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  /** The open form's key (the caller's: a profile id, or module key and Teil for a new one). */
  const [formOpen, setFormOpen] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Readonly<Record<string, ModuleProfile>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  /** [owner, 2026-11-01] The module keys whose „Nur T1“ tap is being saved. */
  const [t1OnlyBusy, setT1OnlyBusy] = useState<ReadonlySet<string>>(() => new Set());
  const t1OnlyBusyRef = useRef<Set<string>>(new Set());

  // Live mirrors for the async paths and the stable controls.
  const activeRef = useRef(active);
  const draftsRef = useRef(drafts);
  useIsoLayoutEffect(() => {
    activeRef.current = active;
    draftsRef.current = drafts;
  }, [active, drafts]);
  /** A GET answered once (`refresh` waits for it); the newest GET's number (an older reply is dropped). */
  const loadedRef = useRef(false);
  const seqRef = useRef(0);
  const savingRef = useRef(false);

  const load = useCallback(async (): Promise<void> => {
    if (!activeRef.current) return;
    const seq = ++seqRef.current;
    setLoading(true);
    try {
      const res = await fetch("/api/concepts/profiles", { signal: requestTimeout(globalThis.AbortSignal) });
      if (!res.ok) throw new Error(`Server returned status ${res.status}`);
      const json = (await res.json()) as ProfilesData;
      if (seq !== seqRef.current) return;
      loadedRef.current = true;
      setData(json);
    } catch (err) {
      console.error("Failed to load the module profiles:", err);
      // Only an empty panel says so; a background refresh keeps what it shows.
      if (seq === seqRef.current && !loadedRef.current) addToast("error", de ? "Prüfungsprofile konnten nicht geladen werden." : "Failed to load the exam profiles.");
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [addToast, de]);

  /** After a mock or another write elsewhere: the panel follows, once it was ever loaded. */
  const refresh = useCallback(() => {
    if (activeRef.current && loadedRef.current) void load();
  }, [load]);

  /** A write's reply in (`ProfilesData`): the panel shows it; an older GET still out is dropped. */
  const took = useCallback((body: ProfilesData) => {
    seqRef.current += 1;
    loadedRef.current = true;
    setData(body);
    setLoading(false);
  }, []);

  const send = useCallback(async (req: ProfilesRequest): Promise<Sent<ProfilesData>> => {
    savingRef.current = true;
    setSaving(true);
    const r = await post<ProfilesData>("/api/concepts/profiles", req);
    savingRef.current = false;
    setSaving(false);
    if (r.ok) took(r.body);
    else if (r.status === 409 && r.error === "engine") void reloadDeckRef.current?.(); // back on the ladder: the desk follows
    return r;
  }, [took, reloadDeckRef]);

  // ---- The profile form

  const openForm = useCallback((key: string, initial: ModuleProfile) => {
    if (!activeRef.current) return;
    setDrafts((prev) => (key in prev ? prev : { ...prev, [key]: initial }));
    setFormOpen(key);
    setFormError(null);
  }, []);
  /** Closes the open form (Escape included); its draft stays for the next opening. */
  const closeForm = useCallback(() => {
    setFormOpen(null);
    setFormError(null);
  }, []);
  const setDraft = useCallback((key: string, profile: ModuleProfile) => {
    if (activeRef.current) setDrafts((prev) => ({ ...prev, [key]: profile }));
  }, []);

  /** „Speichern“ (with `confirm` „Profil bestätigen“): the draft is stored, the form closes and its draft
   *  goes; the summary (codes, profile chips) and the deck (windows, mocks) follow. A refusal stays in the
   *  form as `formError`, the draft untouched. */
  const save = useCallback(async (key: string, confirm = false): Promise<boolean> => {
    const profile = draftsRef.current[key];
    if (!activeRef.current || !profile || savingRef.current) return false;
    const r = await send({ action: "save", profile, confirm });
    if (!r.ok) {
      if (r.status === 409 && r.error === "engine") return false;
      setFormError(profileRefusalText(r.status, r.error, de));
      if (r.status === 404) void load(); // the profile is gone: the panel as it is now
      return false;
    }
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setFormOpen((open) => (open === key ? null : open));
    setFormError(null);
    addToast("success", savedText(de));
    void fetchLibrary();
    void reloadDeckRef.current?.();
    return true;
  }, [send, load, addToast, de, fetchLibrary, reloadDeckRef]);

  /** „Profil bestätigen“ on a stored profile: from now on its format mix counts. */
  const confirmProfile = useCallback(async (id: string): Promise<boolean> => {
    if (!activeRef.current || savingRef.current) return false;
    const r = await send({ action: "confirm", id });
    if (!r.ok) {
      if (!(r.status === 409 && r.error === "engine")) addToast("error", profileRefusalText(r.status, r.error, de));
      return false;
    }
    addToast("success", savedText(de));
    void fetchLibrary();
    void reloadDeckRef.current?.();
    return true;
  }, [send, addToast, de, fetchLibrary, reloadDeckRef]);

  /** „Altklausur auf Papier eintragen“: his forecast and result feed the calibration's forecast list. */
  const paperMock = useCallback(async (m: { moduleCode: string; teil: 0 | 1 | 2; date: string; predicted: number; actual: number }): Promise<boolean> => {
    if (!activeRef.current || savingRef.current) return false;
    const r = await send({ action: "paper_mock", ...m });
    if (!r.ok) {
      if (!(r.status === 409 && r.error === "engine")) addToast("error", profileRefusalText(r.status, r.error, de));
      return false;
    }
    addToast("success", de ? "Altklausur eingetragen." : "Past paper logged.");
    return true;
  }, [send, addToast, de]);

  // ---- Exam rows (D50: POST /api/exams; the server re-plans both engines)

  /** An exam write in flight: a double click on „Eintragen“ stores one Nachprüfung, not two (bug sweep #32). */
  const examBusyRef = useRef(false);
  const examWrite = useCallback(async (body: Record<string, unknown>, deleted: boolean): Promise<boolean> => {
    if (!activeRef.current || examBusyRef.current) return false;
    examBusyRef.current = true;
    let r: Sent<unknown>;
    try { r = await post<unknown>("/api/exams", body); } finally { examBusyRef.current = false; }
    if (!r.ok) {
      addToast("error", de ? "Prüfung konnte nicht gespeichert werden — bitte nochmal versuchen." : "Couldn't save the exam — please try again.");
      if (r.status === 404) void load(); // gone meanwhile: the panel as it is now
      return false;
    }
    addToast("success", deleted ? (de ? "Klausur gelöscht." : "Exam deleted.") : (de ? "Klausur gespeichert." : "Exam saved."));
    void load();
    void fetchLibrary();
    void reloadDeckRef.current?.();
    return true;
  }, [addToast, de, load, fetchLibrary, reloadDeckRef]);

  /** `ModuleExams`' add (no id) and edit. */
  const saveExam = useCallback((exam: ExamInput): Promise<boolean> => examWrite(exam.id
    ? { action: "update", id: exam.id, label: exam.label, date: exam.date }
    : { action: "create", semester: exam.semester, subjectMain: exam.subjectMain, label: exam.label, date: exam.date }, false), [examWrite]);
  /** `ModuleExams`' armed delete. */
  const deleteExam = useCallback((id: string): Promise<boolean> => examWrite({ action: "delete", id }, true), [examWrite]);

  // ---- „Nur T1“ per module (POST /api/concepts/scope; the server re-plans its windows)

  const setScope = useCallback(async (module: { semester: number; subjectMain?: string }, field: "t1Only" | "focusOnly" | "goalsOnly" | "paused" | "catchUp" | "sprint", on: boolean): Promise<boolean> => {
    // a semester (no subject) is busy under „{semester}|“, the prefix of its modules' keys
    const key = module.subjectMain === undefined ? `${module.semester}|` : moduleKeyOf({ semester: module.semester, subjectMain: module.subjectMain });
    if (!activeRef.current || t1OnlyBusyRef.current.has(key)) return false;
    const mark = (busy: boolean) => {
      if (busy) t1OnlyBusyRef.current.add(key); else t1OnlyBusyRef.current.delete(key);
      setT1OnlyBusy(new Set(t1OnlyBusyRef.current));
    };
    mark(true);
    try {
      const r = await post<{ ok: true; restored?: number }>("/api/concepts/scope", { semester: module.semester, ...(module.subjectMain === undefined ? {} : { subjectMain: module.subjectMain }), [field]: on });
      if (!r.ok) {
        if (r.status === 409 && r.error === "engine") void reloadDeckRef.current?.(); // back on the ladder: the desk follows
        else addToast("error", de ? "Nicht gespeichert — nochmal versuchen" : "Not saved — try again");
        return false;
      }
      void reloadDeckRef.current?.();
      attachStale(); // an open lecture's attach section says what rests: it reads anew
      for (const l of teamRef.current?.lectures ?? []) if (module.subjectMain === undefined ? l.semester === module.semester : moduleKeyOf(l) === key) staleDetail(l.id);
      await fetchLibrary(); // the chip and the switch read the stored state before the switch takes taps again
      const back = r.body.restored ?? 0;
      if ((field === "catchUp" || field === "sprint") && on && back > 0) {
        addToast("success", de ? (back === 1 ? "1 geparkter Fakt ist zurück in deinen Runden" : `${back} geparkte Fakten sind zurück in deinen Runden`)
          : (back === 1 ? "1 parked fact is back in your rounds" : `${back} parked facts are back in your rounds`));
      }
      return true;
    } finally {
      mark(false);
    }
  }, [addToast, de, fetchLibrary, reloadDeckRef, teamRef, staleDetail]);
  const setT1Only = useCallback((module: { semester: number; subjectMain: string }, on: boolean) => setScope(module, "t1Only", on), [setScope]);
  const setFocusOnly = useCallback((module: { semester: number; subjectMain: string }, on: boolean) => setScope(module, "focusOnly", on), [setScope]);
  const setGoalsOnly = useCallback((module: { semester: number; subjectMain: string }, on: boolean) => setScope(module, "goalsOnly", on), [setScope]);
  const setPaused = useCallback((module: { semester: number; subjectMain: string }, on: boolean) => setScope(module, "paused", on), [setScope]);
  const setSemesterPaused = useCallback((semester: number, on: boolean) => setScope({ semester }, "paused", on), [setScope]);
  const setCatchUp = useCallback((module: { semester: number; subjectMain: string }, on: boolean) => setScope(module, "catchUp", on), [setScope]);
  const setSprint = useCallback((module: { semester: number; subjectMain: string }, on: boolean) => setScope(module, "sprint", on), [setScope]);
  const setSemesterCatchUp = useCallback((semester: number, on: boolean) => setScope({ semester }, "catchUp", on), [setScope]);

  // ---- „Prüffragen der Folien nachlesen“ for every lecture of a module (POST /api/concepts/seminar with `deck`)

  /** [owner, 2026-11-17] Every ready team lecture of the module has its own check questions read again
   *  (`src/lib/quiz/concept-team-seminar.ts › startDeckAttachModule`): a toast says how many were started, the open attach
   *  sections and the deck read anew; busy with the module's switches. */
  const readDecks = useCallback(async (module: { semester: number; subjectMain: string }): Promise<boolean> => {
    const key = moduleKeyOf(module);
    if (!activeRef.current || t1OnlyBusyRef.current.has(key)) return false;
    const mark = (busy: boolean) => {
      if (busy) t1OnlyBusyRef.current.add(key); else t1OnlyBusyRef.current.delete(key);
      setT1OnlyBusy(new Set(t1OnlyBusyRef.current));
    };
    mark(true);
    try {
      const form = new FormData();
      form.append("semester", String(module.semester));
      form.append("subjectMain", module.subjectMain);
      form.append("deck", "1");
      form.append("language", language);
      const res = await fetch("/api/concepts/seminar", { method: "POST", body: form, signal: requestTimeout(globalThis.AbortSignal) }).catch(() => null);
      const body = res ? ((await res.json().catch(() => null)) as { started?: unknown; error?: unknown } | null) : null;
      if (!res || res.status !== 201 || typeof body?.started !== "number") {
        if (res?.status === 409 && body?.error === "engine") void reloadDeckRef.current?.();
        else addToast("error", typeof body?.error === "string" ? body.error : de ? "Nicht gestartet — nochmal versuchen" : "Not started — try again");
        return false;
      }
      const n = body.started;
      addToast("success", n > 0
        ? (de ? `Die Folien von ${n} ${n === 1 ? "Vorlesung werden" : "Vorlesungen werden"} nachgelesen.` : `Reading the slides of ${n} ${n === 1 ? "lecture" : "lectures"} again.`)
        : de ? "Alle Vorlesungen sind schon nachgelesen." : "Every lecture was read already.");
      attachStale();
      void reloadDeckRef.current?.();
      return true;
    } finally {
      mark(false);
    }
  }, [addToast, de, language, reloadDeckRef]);

  return {
    data, loading, saving, load, refresh, formOpen, drafts, formError, openForm, closeForm, setDraft, save, confirmProfile, paperMock, saveExam, deleteExam,
    setT1Only, setFocusOnly, setGoalsOnly, setPaused, setSemesterPaused, setCatchUp, setSemesterCatchUp, setSprint, readDecks, t1OnlyBusy,
  };
}

export type UseConceptProfilesResult = ReturnType<typeof useConceptProfiles>;
