"use client";
// concepts · useConceptSheetUpload: „Übungsblatt hinzufügen“ on a team module card — sheet and Musterlösung, the NDJSON run, its stop, the desk's re-reads

import { useCallback, useEffect, useRef, useState } from "react";
import { sheetRefusalText } from "@/lib/concepts/library-sync";
import { requestTimeout } from "@/lib/concepts/runde-sync";
import { STREAM_TIMEOUT_MS, readNdjsonStream } from "@/lib/jobs/ndjson-stream";

/** What the desk lends the sheet section (`useConceptDesk.ts › useConceptDesk`'s library bundle, through ConceptLibrary and
 *  ConceptModuleCard): the balance after a metered run (hooks rule 7), the credits modal on 402, the deck and the library's
 *  summary read anew. */
export interface SheetHost {
  refreshBalance: () => void;
  openCredits: () => void;
  reloadDeck: () => void;
  reloadLibrary: () => void;
}

export interface UseConceptSheetUploadParams {
  /** The module card's semester and subject, as the summary has them: the module the sheet's tasks map onto (spec J). */
  semester: number;
  subjectMain: string;
  language: string;
  /** Absent: the run goes all the same; nothing else is read anew. */
  sheetHost?: SheetHost;
}

/** One line of the run's progress: the server's latest message of its step (1–4). */
export interface SheetLine { step: number; text: string }
export type SheetPhase = "idle" | "sending" | "done" | "error";

const JSON_POST = { method: "POST", headers: { "Content-Type": "application/json" } } as const;

/** The lines with `text` as step `step`'s — a later message of a step replaces its line —, in step order. */
const withLine = (lines: readonly SheetLine[], step: number, text: string): readonly SheetLine[] =>
  [...lines.filter((l) => l.step !== step), { step, text }].sort((a, b) => a.step - b.step);

/**
 * Called only by ConceptSheetUpload.tsx (hooks rule 2), one per team module card that has a known procedure. Inert until
 * `submit`: no fetch, timer or listener before it.
 *
 * `submit` posts both files with the card's module (multipart, POST /api/concepts/sheet, spec J) and reads the run's NDJSON:
 * `job` names the job „Stoppen“ posts to /api/jobs/cancel, `progress` sets its step's line, `done` and `error` (a stop too,
 * with its own sentence) end it — then the balance and the deck are read anew (a metered run; its items reach the day). A
 * refusal before the run says `library-sync.ts › sheetRefusalText`'s sentence: 402 opens the credits modal, 409 „engine“
 * reads the library and the deck anew (the account is back on the ladder). A stream that breaks off — the network, or the
 * hard cap every NDJSON reader has (`STREAM_TIMEOUT_MS`) — says the sheet is still read in the background (the server's run
 * goes on); no reply at all „Nicht gesendet — nochmal versuchen“. Unmounting the section ends the read, never the run.
 */
export function useConceptSheetUpload({ semester, subjectMain, language, sheetHost }: UseConceptSheetUploadParams) {
  const de = language !== "english"; // German unless the account is English
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<File | null>(null);
  const [solution, setSolution] = useState<File | null>(null);
  const [phase, setPhase] = useState<SheetPhase>("idle");
  const [jobId, setJobId] = useState<string | null>(null);
  const [lines, setLines] = useState<readonly SheetLine[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  // Live mirrors for the guards: a second press before the next render never sends twice.
  const sendingRef = useRef(false);
  const jobRef = useRef<string | null>(null);
  const stoppingRef = useRef(false);
  /** The read under way (one at a time); unmounting the section aborts it — the server's run goes on. */
  const readsRef = useRef(new Set<AbortController>());
  useEffect(() => {
    const reads = readsRef.current;
    return () => { for (const read of reads) read.abort(); };
  }, []);

  const toggle = useCallback(() => setOpen((o) => !o), []);
  /** A picked file replaces the field's; while the run reads them nothing changes. */
  const pickSheet = useCallback((f: File | null) => { if (!sendingRef.current) setSheet(f); }, []);
  const pickSolution = useCallback((f: File | null) => { if (!sendingRef.current) setSolution(f); }, []);

  const submit = useCallback(async () => {
    if (!sheet || !solution || sendingRef.current) return;
    sendingRef.current = true;
    stoppingRef.current = false;
    jobRef.current = null;
    setPhase("sending");
    setJobId(null);
    setLines([]);
    setMessage(null);
    setError(null);
    setStopping(false);
    const read = new AbortController();
    readsRef.current.add(read);
    let timedOut = false as boolean;
    // The hard cap of every NDJSON reader (a hung connection never spins forever): it ends the read, never the run.
    const timer = window.setTimeout(() => { timedOut = true; read.abort(); }, STREAM_TIMEOUT_MS);
    const gone = () => read.signal.aborted && !timedOut; // the section unmounted: quiet, the run goes on
    const fail = (text: string) => { setError(text); setPhase("error"); };
    let streamed = false as boolean, ended = false as boolean;
    try {
      const form = new FormData();
      form.append("semester", String(semester));
      form.append("subjectMain", subjectMain);
      form.append("language", language);
      form.append("sheet", sheet);
      form.append("solution", solution);
      const res = await fetch("/api/concepts/sheet", { method: "POST", body: form, signal: read.signal });
      if (!res.ok) {
        const reply = (await res.json().catch(() => null)) as { error?: unknown } | null;
        if (gone()) return;
        const refusal = typeof reply?.error === "string" ? reply.error : null;
        if (res.status === 402) {
          sheetHost?.openCredits();
          sheetHost?.refreshBalance(); // the balance on screen let him try: show it as the server has it
        } else if (res.status === 409 && refusal === "engine") {
          sheetHost?.reloadLibrary();
          sheetHost?.reloadDeck();
        }
        fail(sheetRefusalText(res.status, refusal, de));
        return;
      }
      streamed = true;
      await readNdjsonStream(res, (evt) => {
        const d = evt.data;
        if (evt.event === "job") {
          if (typeof d.jobId === "string" && d.jobId) {
            jobRef.current = d.jobId;
            setJobId(d.jobId);
          }
        } else if (evt.event === "progress") {
          const text = typeof d.message === "string" ? d.message.trim() : "";
          if (text) setLines((prev) => withLine(prev, typeof d.step === "number" ? d.step : 0, text));
        } else if (evt.event === "done") {
          ended = true;
          setMessage(typeof d.message === "string" && d.message.trim() ? d.message : de ? "Übungsblatt gespeichert." : "Exercise sheet saved.");
          setPhase("done");
        } else if (evt.event === "error") {
          // a stop ends here too, with its own sentence („Gestoppt — …“)
          ended = true;
          fail(typeof d.message === "string" && d.message.trim() ? d.message : sheetRefusalText(500, null, de));
        }
      });
      if (!ended) throw new Error("The exercise sheet's stream ended without its outcome");
    } catch (err) {
      if (gone()) return;
      console.error("The exercise sheet's run broke off:", err);
      if (!streamed) {
        fail(sheetRefusalText(0, null, de)); // no reply: nothing started
        return;
      }
      if (!ended) fail(de ? "Verbindung unterbrochen — das Blatt wird im Hintergrund weiter gelesen." : "Connection lost — the sheet is still being read in the background.");
    } finally {
      window.clearTimeout(timer);
      readsRef.current.delete(read);
      sendingRef.current = false;
      stoppingRef.current = false;
      setStopping(false);
    }
    // The run reached the server and was metered (hooks rule 7); its items and its end reach the day view.
    sheetHost?.refreshBalance();
    sheetHost?.reloadDeck();
  }, [sheet, solution, semester, subjectMain, language, de, sheetHost]);

  /** „Stoppen“ while the run is read and its job is known (POST /api/jobs/cancel, SK-19): the run ends at its next step and the
   *  stream says so. Refused or lost, „Stoppen“ can be pressed again. */
  const stop = useCallback(async () => {
    const id = jobRef.current;
    if (!sendingRef.current || !id || stoppingRef.current) return;
    stoppingRef.current = true;
    setStopping(true);
    let ok = false;
    try {
      const res = await fetch("/api/jobs/cancel", { ...JSON_POST, body: JSON.stringify({ jobId: id }), signal: requestTimeout(globalThis.AbortSignal) });
      ok = res.ok;
    } catch (err) {
      console.error("Failed to stop the exercise sheet:", err);
    }
    if (!ok && sendingRef.current && jobRef.current === id) {
      stoppingRef.current = false;
      setStopping(false);
    }
  }, []);

  /** „Noch ein Blatt“: an empty form again (never while a run is read). */
  const reset = useCallback(() => {
    if (sendingRef.current) return;
    jobRef.current = null;
    setSheet(null);
    setSolution(null);
    setPhase("idle");
    setJobId(null);
    setLines([]);
    setMessage(null);
    setError(null);
    setStopping(false);
  }, []);

  return { open, sheet, solution, phase, jobId, lines, message, error, stopping, toggle, pickSheet, pickSolution, submit, stop, reset };
}

export type UseConceptSheetUploadResult = ReturnType<typeof useConceptSheetUpload>;
