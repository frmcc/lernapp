"use client";
// TaskQueuePanel: the task queue overlay — one card per background run with its timeline; admins also see each LLM call.

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowPathIcon, CheckIcon, ChevronDownIcon, ExclamationTriangleIcon, QueueListIcon, StopIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { HelpTip } from "@/components/ui/HelpTip";
import ModalDialog from "@/components/ui/ModalDialog";
import type { BgTask, LlmCallRow } from "@/lib/jobs/bg-tasks";
import { accordion, overlayMotion } from "@/lib/ui/motion";
import { ARM_CONFIRM_MS } from "@/lib/ui/ui-timing";

/** The task queue (every account, opened from the tray's list icon): one
 *  card per background run, with each run's timeline behind a toggle. Admins additionally get the metering log's exact per-step
 *  model/backend/token data — "was hat welches Modell gemacht, und wo klemmte es". */
export function TaskQueuePanel({
  tasks, calls, callsLoading, callsError, language, isAdmin, onClose, onRefresh, onStop,
}: {
  tasks: BgTask[];
  calls: LlmCallRow[] | null;
  callsLoading: boolean;
  callsError: boolean;
  language: string;
  isAdmin: boolean;
  onClose: () => void;
  onRefresh: () => void;
  /** The stop button: requests a cancel for a running task's job. */
  onStop: (task: BgTask) => void;
}) {
  const de = language === "german";
  const [openTask, setOpenTask] = useState<string | null>(null);
  // Stop is two presses here too, like the tray's (the house pattern for a
  // destructive control): one tap used to cancel a run outright.
  const [stopArmedId, setStopArmedId] = useState<string | null>(null);
  useEffect(() => {
    if (!stopArmedId) return;
    const timeoutId = window.setTimeout(() => setStopArmedId(null), ARM_CONFIRM_MS);
    return () => window.clearTimeout(timeoutId);
  }, [stopArmedId]);
  const fmtT = (ms: number) => new Date(ms).toLocaleTimeString(de ? "de-DE" : "en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const dur = (t: BgTask) => {
    const end = t.finishedAt ?? Date.now();
    const secs = Math.max(0, Math.round((end - t.startedAt) / 1000));
    return secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`;
  };
  const ordered = [...tasks].reverse();

  return (
    <motion.div
      {...overlayMotion}
      className="fixed inset-0 z-[95] flex items-end md:items-center justify-center p-0 md:p-6 bg-(--overlay) backdrop-blur-[3px]"
      onClick={onClose}
    >
      {/* ModalDialog: dialog semantics, the Tab trap and focus back to the
          tray on close — Tab used to walk the page behind the overlay. */}
      <ModalDialog
        labelledBy="task-queue-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-3xl max-h-[88dvh] md:max-h-[80dvh] bg-paper-1 border border-(--hairline-card) md:rounded-[20px] rounded-t-[20px] shadow-(--shadow-e3) flex flex-col overflow-hidden"
      >
        <div className="flex items-center gap-3 px-5 py-4 border-b border-(--hairline-card)">
          <QueueListIcon className="w-4.5 h-4.5 text-ink-400" strokeWidth={1.6} />
          <h3 id="task-queue-title" className="flex-1 text-[15px] font-semibold text-ink-900">{de ? "Aufgaben" : "Tasks"}</h3>
          {isAdmin && (
            // The label stays (it collapsed to "…" and the button shrank); busy,
            // it is disabled instead of taking a second request.
            <button type="button" onClick={onRefresh} disabled={callsLoading} aria-busy={callsLoading || undefined} className="h-8 px-3 rounded-full border border-(--line-soft) text-[12px] font-semibold text-ink-600 hover:text-ink-900 transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:cursor-wait">
              <ArrowPathIcon className={`w-3 h-3 ${callsLoading ? "animate-spin" : ""}`} strokeWidth={2} />
              {de ? "Aktualisieren" : "Refresh"}
            </button>
          )}
          <button type="button" onClick={onClose} aria-label={de ? "Schließen" : "Close"} className="btn-ghost-icon w-8 h-8 flex items-center justify-center cursor-pointer">
            <XMarkIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-4 space-y-6">
          {/* Per-task timelines */}
          <div>
            <h4 className="caps-label !text-ink-400 mb-2.5">{de ? "Warteschlange & Läufe" : "Queue & runs"}</h4>
            {ordered.length === 0 && (
              <p className="text-[12.5px] text-ink-400">{de ? "Noch keine Hintergrund-Aufgaben." : "No background tasks yet."}</p>
            )}
            <div className="space-y-1.5">
              {ordered.map((t) => {
                const opened = openTask === t.id;
                return (
                  <div key={t.id} className={`rounded-xl border ${t.status === "error" ? "border-(--grade-fail-border)" : "border-(--hairline-card)"} bg-paper-0`}>
                    <button
                      type="button"
                      onClick={() => setOpenTask(opened ? null : t.id)}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left cursor-pointer"
                    >
                      {t.status === "running" ? (
                        <ArrowPathIcon className="w-3.5 h-3.5 shrink-0 text-(--accent-text-strong) animate-spin" strokeWidth={2} />
                      ) : t.status === "error" ? (
                        <ExclamationTriangleIcon className="w-3.5 h-3.5 shrink-0 text-(--grade-fail-text)" strokeWidth={2} />
                      ) : (
                        <CheckIcon className="w-3.5 h-3.5 shrink-0 text-(--grade-pass-accent)" strokeWidth={2.4} />
                      )}
                      <span className="caps-label !text-ink-400 shrink-0">{t.kind === "upload" ? "Upload" : (de ? "Bewertung" : "Grading")}</span>
                      <span className="text-[12.5px] font-semibold text-ink-900 truncate flex-1">{t.label}</span>
                      <span className="text-[11px] text-ink-400 tnum shrink-0">{fmtT(t.startedAt)} · {dur(t)}</span>
                      {t.status === "running" && t.jobId && (
                        // A span with role=button, not a <button> — this row is
                        // already a <button>, and nested buttons are invalid DOM.
                        <span
                          role="button"
                          tabIndex={0}
                          aria-disabled={t.stopping || undefined}
                          aria-label={stopArmedId === t.id
                            ? (de ? "Wirklich stoppen — läuft bis zum Ende des aktuellen Schritts" : "Really stop — runs to the end of the current step")
                            : (de ? "Lauf stoppen" : "Stop this run")}
                          onClick={(e) => { e.stopPropagation(); if (t.stopping) return; if (stopArmedId === t.id) { setStopArmedId(null); onStop(t); } else setStopArmedId(t.id); }}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); if (t.stopping) return; if (stopArmedId === t.id) { setStopArmedId(null); onStop(t); } else setStopArmedId(t.id); } }}
                          className={`shrink-0 inline-flex items-center gap-1 h-6 px-2 rounded-full border text-[11px] font-semibold transition-colors ${
                            t.stopping
                              ? "border-(--line-soft) text-ink-400 cursor-default"
                              : stopArmedId === t.id
                                ? "border-(--grade-fail-border) bg-(--grade-fail-wash) text-(--grade-fail-text) cursor-pointer"
                                : "border-(--grade-fail-border) text-(--grade-fail-text) hover:bg-(--grade-fail-wash) cursor-pointer"
                          }`}
                        >
                          <StopIcon className="w-3 h-3" strokeWidth={2.2} />
                          {t.stopping ? (de ? "Stoppt…" : "Stopping…") : stopArmedId === t.id ? (de ? "Stoppen?" : "Stop?") : (de ? "Stopp" : "Stop")}
                        </span>
                      )}
                      <ChevronDownIcon className={`w-3.5 h-3.5 shrink-0 text-ink-400 transition-transform ${opened ? "rotate-180" : ""}`} strokeWidth={2} />
                    </button>
                    {t.status === "running" && (
                      <p className="px-3.5 pb-3 pt-0.5 text-[11.5px] text-ink-600 truncate">{t.message}</p>
                    )}
                    {/* Opens on the accordion; closes at once — no AnimatePresence
                        here (see the tray: progress patches strand exits). */}
                    {opened && (
                      <motion.div variants={accordion} initial="initial" animate="animate" style={{ overflow: "hidden" }}>
                      <div className="px-3.5 pb-3 pt-1 border-t border-(--hairline-card)">
                        <p className="caps-label !text-ink-400 mb-1.5">{de ? "Verlauf" : "Timeline"}</p>
                        <ol className="space-y-1">
                          {(t.log ?? []).map((l, i) => (
                            <li key={i} className="flex items-start gap-2.5 text-[11.5px] leading-relaxed">
                              <span className="text-ink-400 tnum shrink-0 w-[54px]">{fmtT(l.at)}</span>
                              <span className={/fehlgeschlagen|error|Fehler|nicht verfügbar|aufgebraucht|unterbrochen/i.test(l.text) ? "text-(--grade-fail-text)" : "text-ink-600"}>{l.text}</span>
                            </li>
                          ))}
                          {t.status === "error" && t.error && t.error !== t.log?.[t.log.length - 1]?.text && (
                            <li className="flex items-start gap-2.5 text-[11.5px]">
                              <span className="text-ink-400 tnum shrink-0 w-[54px]">{t.finishedAt ? fmtT(t.finishedAt) : ""}</span>
                              <span className="text-(--grade-fail-text)">{t.error}</span>
                            </li>
                          )}
                        </ol>
                      </div>
                      </motion.div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Metering log — the authoritative who-did-what (admins only) */}
          {isAdmin && (
          <div>
            <div className="flex items-center gap-1.5 mb-2.5">
              <h4 className="caps-label !text-ink-400">{de ? "Modell-Aufrufe (Server-Log)" : "Model calls (server log)"}</h4>
              <HelpTip about={de ? "Modell-Aufrufe (Server-Log)" : "Model calls (server log)"} language={language}>
                {de
                  ? "Backend „Gemini-Abo“ = über dein Abo, 0 Credits. Aufgaben-Timelines gelten für diese Browser-Sitzung; das Server-Log bleibt dauerhaft."
                  : "Backend “Gemini-Abo” = via your subscription, 0 credits. Task timelines are per browser session; the server log is permanent."}
              </HelpTip>
            </div>
            {callsLoading && !calls && <p className="text-[12.5px] text-ink-400">{de ? "Lade…" : "Loading…"}</p>}
            {callsError && !callsLoading && (
              <p className="text-[12.5px] text-(--grade-fail-text)">
                {de ? "Laden fehlgeschlagen — „Aktualisieren“ versucht es erneut." : "Loading failed — “Refresh” retries."}
              </p>
            )}
            {calls && calls.length === 0 && !callsError && <p className="text-[12.5px] text-ink-400">{de ? "Keine Aufrufe protokolliert." : "No calls logged."}</p>}
            {calls && calls.length > 0 && (
              <div className="rounded-xl border border-(--hairline-card) overflow-x-auto custom-scrollbar">
                <table className="w-full text-[11.5px]">
                  <thead>
                    <tr className="text-left border-b border-(--hairline-card)">
                      <th className="px-3 py-2 caps-label !text-ink-400 font-semibold whitespace-nowrap">{de ? "Zeit" : "Time"}</th>
                      <th className="px-3 py-2 caps-label !text-ink-400 font-semibold">{de ? "Schritt" : "Step"}</th>
                      <th className="px-3 py-2 caps-label !text-ink-400 font-semibold">{de ? "Modell" : "Model"}</th>
                      <th className="px-3 py-2 caps-label !text-ink-400 font-semibold">Backend</th>
                      <th className="px-3 py-2 caps-label !text-ink-400 font-semibold text-right whitespace-nowrap">In / Out</th>
                      <th className="px-3 py-2 caps-label !text-ink-400 font-semibold text-right">Credits</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calls.map((c, i) => (
                      <tr key={i} className="border-b border-(--hairline) last:border-0">
                        <td className="px-3 py-1.5 text-ink-400 tnum whitespace-nowrap">{new Date(c.createdAt).toLocaleTimeString(de ? "de-DE" : "en-GB", { hour: "2-digit", minute: "2-digit" })}</td>
                        <td className="px-3 py-1.5 text-ink-900 whitespace-nowrap">{c.action}</td>
                        <td className="px-3 py-1.5 text-ink-600 whitespace-nowrap">{c.model || "—"}</td>
                        <td className="px-3 py-1.5 whitespace-nowrap">
                          <span className={`pill${c.backend === "gemini-cli" || c.backend === "codex" ? " pill-outline" : ""}`}>
                            {c.backend === "gemini-cli" ? "Gemini-Abo" : c.backend === "codex" ? "ChatGPT-Abo" : c.backend || "—"}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 text-ink-600 tnum text-right whitespace-nowrap">{c.inputTokens.toLocaleString("de-DE")} / {c.outputTokens.toLocaleString("de-DE")}</td>
                        <td className="px-3 py-1.5 text-ink-600 tnum text-right">{c.creditsDeducted === 0 ? "0" : Math.round(c.creditsDeducted).toLocaleString("de-DE")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          )}
        </div>
      </ModalDialog>
    </motion.div>
  );
}
