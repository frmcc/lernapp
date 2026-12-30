"use client";
// upload · useUploadPipeline: upload form, focused-run progress screen, file intake, the Hörsaal handover and the handleGenerate stream into the task tray

import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { useToasts } from "@/components/ui/Toast";
import type { UniPick } from "@/components/uni/UniMaterialPicker";
import { handoverDeckOf, hallPdfHref, type HallDeckView } from "@/lib/concepts/lecture-hall";
import type { BgTask } from "@/lib/jobs/bg-tasks";
import { fallbackErrorMsg, STREAM_TIMEOUT_MS, readNdjsonStream } from "@/lib/jobs/ndjson-stream";
import { isSupportedUpload } from "@/lib/quiz/upload-contract";
import { CONCEPT_UPLOAD_DONE_STEP, type ConceptEngine } from "@/lib/concepts/concept-contract";

export interface UseUploadPipelineParams {
  initialModulePresets: string[];
  bgTasks: BgTask[];
  newBgTask: (t: Omit<BgTask, "id" | "startedAt">) => string;
  patchBgTask: (id: string, patch: Partial<BgTask>) => void;
  dismissBgTask: (id: string) => void;
  activeTabRef: RefObject<string>;
  /** The run the progress screen follows, for callbacks and the tray (useBackgroundTasks owns the ref, this hook writes it). */
  uploadFocusRef: RefObject<string | null>;
  /** Opens the upload tab when the Hörsaal hands a deck over (`/?hoersaal=<deckId>`). */
  setActiveTab: Dispatch<SetStateAction<string>>;
  setPendingWork: Dispatch<SetStateAction<string | null>>;
  setShowCreditsModal: Dispatch<SetStateAction<{ isOpen: boolean; mode: "out" | "buy" }>>;
  refreshBalance: () => void;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
  /** The account's engine: the progress screen names its steps from the first moment, before the job event confirms it. */
  conceptEngine?: ConceptEngine;
}

export function useUploadPipeline({ initialModulePresets, bgTasks, newBgTask, patchBgTask, dismissBgTask, activeTabRef, uploadFocusRef, setActiveTab, setPendingWork, setShowCreditsModal, refreshBalance, addToast, language, conceptEngine }: UseUploadPipelineParams) {
  /** Which upload task the upload tab's big progress screen follows; null =
   *  the form is shown (running tasks continue in the tray). */
  const [uploadFocusTaskId, setUploadFocusTaskId] = useState<string | null>(null);
  useEffect(() => { uploadFocusRef.current = uploadFocusTaskId; }, [uploadFocusTaskId, uploadFocusRef]);
  /** EM-1 — persistent record of the last failed upload run (toasts vanish after 5s); `unsure`:
   *  the stream broke before the server confirmed the run, so the upload may have arrived anyway. */
  const [uploadError, setUploadError] = useState<{ text: string; unsure?: boolean } | null>(null);
  /** A failed upload's tray row opens the form with its failure record. */
  const showUploadFailure = (task: BgTask) => setUploadError(task.error ? { text: task.error, unsure: task.streamLost === "unknown" } : null);

  // Pre-selected module: seeded from the server-read presets so the upload
  // tab's select never flashes the "no modules" fallback (EM-5/PP-3).
  const [subjectInput, setSubjectInput] = useState(initialModulePresets[0] ?? "");
  const [textInput, setTextInput] = useState("");
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  /** Lecture material picked from the mirrored Uni-Portal archive. Only the
   *  portal's file IDs travel — /api/concepts/upload fetches the bytes server-side, so a
   *  phone never downloads a PDF just to upload it again. */
  const [uniPicked, setUniPicked] = useState<UniPick[]>([]);
  const [showUniPicker, setShowUniPicker] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  /** IA-8 — generation finished: hold on the success screen (checklist + explicit
   *  next-step fork) instead of auto-yanking to the dashboard on a 3s timer. */
  // Upload-tab progress screen state, derived from the focused task (names
  // kept so the existing screen JSX reads unchanged).
  const focusedUploadTask = uploadFocusTaskId ? bgTasks.find((t) => t.id === uploadFocusTaskId && !t.dismissed) ?? null : null;
  const isGenerating = focusedUploadTask?.status === "running";
  const generationDone = focusedUploadTask?.status === "done";
  const progressStep = focusedUploadTask?.step ?? 0;
  const progressMsg = focusedUploadTask?.message ?? "";

  /** Shared intake for the drop zone and the file picker: keeps supported
   *  types only, skips duplicate names (both paths), reports rejects. */
  const addUploadFiles = (incoming: File[]) => {
    const rejected = incoming.filter((f) => !isSupportedUpload(f.name));
    if (rejected.length > 0) {
      const names = rejected.map((f) => f.name).join(", ");
      addToast("error", language === "german"
        ? `Nicht unterstützt: ${names} — bitte PDF, DOCX, XLSX, CSV oder TXT.`
        : `Not supported: ${names} — please use PDF, DOCX, XLSX, CSV or TXT.`);
    }
    const supported = incoming.filter((f) => isSupportedUpload(f.name));
    if (supported.length > 0) {
      setUploadedFiles((prev) => {
        const existingNames = new Set(prev.map((f) => f.name));
        return [...prev, ...supported.filter((f) => !existingNames.has(f.name))];
      });
    }
  };

  // Hörsaal → upload form (docs/concepts-hall.md): `/?hoersaal=<deckId>`, its „In die SRS-Pipeline“ link, attaches the
  // deck's PDF like a picked file, selects the module when a preset matches its portal folder, and opens this tab — the
  // run starts behind the usual button, exactly like a hand-picked upload. Read once per page load; the parameter leaves
  // the URL at once, so a reload does not attach the file twice.
  const hallHandoverRef = useRef(false);
  useEffect(() => {
    if (hallHandoverRef.current) return;
    hallHandoverRef.current = true;
    const deckId = handoverDeckOf(window.location.search);
    if (!deckId) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("hoersaal");
    window.history.replaceState(window.history.state, "", url);
    void (async () => {
      try {
        const meta = await fetch(`/api/concepts/hall/decks/${encodeURIComponent(deckId)}`);
        if (!meta.ok) throw new Error(String(meta.status));
        const deck = (await meta.json()) as HallDeckView;
        const pdf = await fetch(hallPdfHref(deckId));
        if (!pdf.ok) throw new Error(String(pdf.status));
        const file = new File([await pdf.blob()], deck.fileName, { type: "application/pdf" });
        setUploadedFiles((prev) => (prev.some((f) => f.name === file.name) ? prev : [...prev, file])); // the intake's de-dup by name
        const preset = initialModulePresets.find((p) => p.toLowerCase() === deck.module.trim().toLowerCase());
        if (preset) setSubjectInput(preset);
        setActiveTab("upload");
        addToast("success", language === "german"
          ? `„${deck.fileName}“ aus dem Hörsaal übernommen${preset ? ` · Modul „${preset}“` : ""} — Modul prüfen, dann unten erstellen.`
          : `"${deck.fileName}" carried over from the lecture hall${preset ? ` · module "${preset}"` : ""} — check the module, then create below.`);
      } catch {
        addToast("error", language === "german"
          ? "Die Folien aus dem Hörsaal konnten nicht übernommen werden."
          : "The lecture hall's slides could not be carried over.");
      }
    })();
  }, [addToast, initialModulePresets, language, setActiveTab]);

  const handleGenerate = async () => {
    const subject = subjectInput.trim();
    const content = textInput;
    const files = [...uploadedFiles];
    const uniFiles = [...uniPicked];
    if ((!content.trim() && files.length === 0 && uniFiles.length === 0) || !subject) return;

    // Same-module parallel runs get an ordinal so tray rows stay tellable
    // apart ("Statistik", "Statistik (2)", …).
    const sameLabel = bgTasks.filter((t) => !t.dismissed && t.kind === "upload" && (t.label === subject || t.label.startsWith(subject + " ("))).length;
    const label = sameLabel > 0 ? `${subject} (${sameLabel + 1})` : subject;
    // Register the run and clear the form IMMEDIATELY — uploads are parallel,
    // and the next lecture can be queued while this one streams in the tray.
    const taskId = newBgTask({
      kind: "upload",
      label,
      step: 0,
      totalSteps: CONCEPT_UPLOAD_DONE_STEP,
      message: language === "german" ? "Dein Material wird hochgeladen…" : "Uploading your material…",
      status: "running",
      ...(conceptEngine === "team" ? { engine: "team" as const } : {}),
    });
    setUploadFocusTaskId(taskId); // the big progress screen follows this run
    uploadFocusRef.current = taskId; // now, not in the effect: the tray reads it as this row appears
    setUploadError(null); // a fresh run clears the previous failure record (EM-1)
    setTextInput("");
    setUploadedFiles([]);
    setUniPicked([]);
    // subjectInput stays — batch-uploading a day of lectures into one module.

    // Hard timeout so a hung connection can't leave the task running forever.
    const abortController = new AbortController();
    const timeoutId = window.setTimeout(() => abortController.abort(), STREAM_TIMEOUT_MS);
    let sawDone = false;
    /** The stream's job event: from here on the run goes on server-side even when this
     *  connection dies (every upload route keeps working after a disconnect). */
    let serverJobId: string | undefined;

    /** The form was cleared optimistically at start; on failure hand the
     *  captured material back so a retry is one click (the EM-1 banner and the
     *  top-up modal both promise exactly that). Each field only restores if
     *  the user hasn't started composing something new in it since. */
    const restoreInputs = () => {
      setTextInput((prev) => (prev.trim() ? prev : content));
      setUploadedFiles((prev) => (prev.length ? prev : files));
      setUniPicked((prev) => (prev.length ? prev : uniFiles));
    };

    /** Errors surface on the task (tray) + a toast; the form's PERSISTENT
     *  failure banner (uploadError) belongs to the WATCHED run only — a
     *  background upload's failure must never paint over the unrelated form
     *  or success screen the user is actually looking at. */
    const failTask = (msg: string, cancelled = false) => {
      patchBgTask(taskId, { status: "error", error: msg, message: msg });
      if (uploadFocusRef.current === taskId) setUploadError({ text: msg });
      restoreInputs();
      // A stop the user requested is an outcome, not a failure — no
      // "Generierungsfehler" prefix for the button they just pressed. And it
      // says what a stop costs: spent credits are never refunded (see the
      // tray's confirm).
      addToast(cancelled ? "success" : "error", cancelled
        ? (language === "german"
            ? `„${label}“ gestoppt — verbrauchte Credits werden nicht erstattet.`
            : `"${label}" stopped — credits already spent are not refunded.`)
        : `${language === "german" ? "Generierungsfehler" : "Generation error"} „${label}“: ${msg}`);
    };

    /** The live stream broke without its last event — Safari's „Load failed“ when a locked iPad
     *  or a backgrounded tab cut it, the timeout above, or a silent end. After the job event the
     *  run goes on server-side: the task closes as still building, with no failure banner and no
     *  restored form (a retry would build the lecture twice). Before it nobody knows whether the
     *  upload arrived: an error that says so, the form restored. */
    const loseStream = () => {
      const de = language === "german";
      if (serverJobId) {
        const msg = de
          ? `Die Live-Anzeige ist abgerissen (z. B. Bildschirm gesperrt oder App gewechselt) — dein Upload läuft auf dem Server weiter. Den Stand zeigt „Im Bau“ auf dem Dashboard.`
          : `The live view was cut off (e.g. screen locked or app switched) — your upload carries on on the server. “Building” on the dashboard shows where it stands.`;
        patchBgTask(taskId, { status: "done", streamLost: "running", message: msg });
        if (uploadFocusRef.current !== taskId || activeTabRef.current !== "upload") {
          addToast("success", de
            ? `„${label}“ läuft auf dem Server weiter — nur die Live-Anzeige ist abgerissen.`
            : `"${label}" carries on on the server — only the live view was cut off.`);
        }
        // The done path's auto-tidy: an unwatched row leaves the tray.
        window.setTimeout(() => {
          if (uploadFocusRef.current !== taskId) dismissBgTask(taskId);
        }, 10_000);
        return;
      }
      const msg = de
        ? `Die Verbindung brach ab, bevor der Server den Upload bestätigt hat — vielleicht ist er trotzdem angekommen. Schau unter „Im Bau“ auf dem Dashboard nach, bevor du ihn erneut startest.`
        : `The connection dropped before the server confirmed the upload — it may have arrived anyway. Check “Building” on the dashboard before you start it again.`;
      patchBgTask(taskId, { status: "error", error: msg, message: msg, streamLost: "unknown" });
      if (uploadFocusRef.current === taskId) setUploadError({ text: msg, unsure: true });
      restoreInputs();
      addToast("error", de
        ? `Verbindung abgerissen — ob „${label}“ angekommen ist, ist unklar.`
        : `Connection dropped — unclear whether "${label}" arrived.`);
    };

    try {
      const formData = new FormData();
      formData.append("subjectMain", subject);
      // Topic is auto-derived from the material during generation (blueprint KERNTHEMA).
      formData.append("subjectSub", "");
      formData.append("language", language);
      if (content.trim()) formData.append("content", content);
      files.forEach(file => formData.append("files", file));
      // Portal material travels as IDs only; the server fetches the bytes.
      if (uniFiles.length > 0) formData.append("uniDids", uniFiles.map((f) => f.did).join(","));

      const res = await fetch("/api/concepts/upload", {
        method: "POST",
        body: formData,
        signal: abortController.signal
      });

      if (!res.ok) {
        // Out of credits — open the top-up modal instead of a raw error. The
        // banner names the upload that hit the wall (design 8b).
        if (res.status === 402) {
          const creditsMsg = language === "german" ? "Credits aufgebraucht." : "Out of credits.";
          patchBgTask(taskId, { status: "error", error: creditsMsg, message: creditsMsg });
          restoreInputs(); // "start it again right after topping up" must stay true
          // The blocking top-up modal only interrupts the run the user is
          // WATCHING; a background task's 402 stays in the tray + a toast.
          if (uploadFocusRef.current === taskId && activeTabRef.current === "upload") {
            setPendingWork(subject);
            setShowCreditsModal({ isOpen: true, mode: 'out' });
          } else {
            addToast("error", language === "german"
              ? `Credits aufgebraucht — „${label}“ wurde nicht erstellt.`
              : `Out of credits — "${label}" wasn't created.`);
          }
          return;
        }
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Server returned status ${res.status}`);
      }

      const sawTerminalEvent = await readNdjsonStream(res, (evt) => {
        if (evt.event === "job") {
          serverJobId = typeof evt.data.jobId === "string" ? evt.data.jobId : undefined;
          // Konzept-Lernen's team engine names itself here; the step labels follow it (D23).
          patchBgTask(taskId, {
            jobId: serverJobId,
            ...(evt.data.engine === "team" ? { engine: "team" as const } : {}),
          });
        } else if (evt.event === "progress") {
          const d = evt.data;
          patchBgTask(taskId, {
            ...(typeof d.step === "number" ? { step: d.step } : {}),
            message: d.message ?? "",
          });
        } else if (evt.event === "done") {
          sawDone = true;
          // The server writes a precise done message ("3 Themen erkannt · 14 Konzepte, 8 Fragen —
          // erste morgen fällig"); it is both the tray copy and the toast below.
          const doneMessage = typeof evt.data.message === "string" && evt.data.message
            ? evt.data.message
            : (language === "german" ? "Die Vorlesung ist eingeplant." : "The lecture is scheduled.");
          patchBgTask(taskId, { status: "done", step: CONCEPT_UPLOAD_DONE_STEP, message: doneMessage });
          // Unwatched runs (user moved on) announce themselves — the watched
          // screen already celebrates inline.
          if (uploadFocusRef.current !== taskId || activeTabRef.current !== "upload") addToast("success", doneMessage);
          // Auto-tidy the tray entry when nobody is watching its success
          // screen; a focused screen keeps the entry until the user forks.
          window.setTimeout(() => {
            if (uploadFocusRef.current !== taskId) dismissBgTask(taskId);
          }, 10_000);
        } else if (evt.event === "error") {
          const msg = evt.data.message ?? fallbackErrorMsg(language);
          failTask(msg, evt.data.cancelled === true);
          // The credit wall reached MID-RUN gets the same treatment as the 402
          // above: the blocking top-up modal only for the upload the user is
          // watching, otherwise the tray entry + failTask's toast carry it.
          if (evt.data.code === "insufficient_credits"
              && uploadFocusRef.current === taskId && activeTabRef.current === "upload") {
            setPendingWork(subject);
            setShowCreditsModal({ isOpen: true, mode: 'out' });
          }
        }
      });

      if (!sawTerminalEvent && !sawDone) {
        // Stream died silently (network drop / server restart / HMR). The
        // backend keeps working after a disconnect — results land in the DB.
        loseStream();
      }
    } catch (e) {
      console.error(e);
      // A TypeError is the browser's network failure (Safari: „Load failed“), an AbortError the
      // timeout above: the stream broke, not the run. Anything else is a real failure.
      if (e instanceof TypeError || (e instanceof DOMException && e.name === "AbortError")) loseStream();
      else failTask(e instanceof Error && e.message ? e.message : (language === "german" ? "Verbindung zum Server fehlgeschlagen." : "Failed to connect to server."));
    } finally {
      window.clearTimeout(timeoutId);
      // The run just spent credits (or partially did) — the header counter
      // would otherwise stay stale until a reload.
      refreshBalance();
    }
  };

  return {
    uploadFocusTaskId, setUploadFocusTaskId, uploadError, showUploadFailure, subjectInput, setSubjectInput, textInput,
    setTextInput, uploadedFiles, setUploadedFiles, uniPicked, setUniPicked, showUniPicker, setShowUniPicker, isDragging,
    setIsDragging, focusedUploadTask, isGenerating, generationDone, progressStep, progressMsg, addUploadFiles, handleGenerate,
  };
}

export type UseUploadPipelineResult = ReturnType<typeof useUploadPipeline>;
