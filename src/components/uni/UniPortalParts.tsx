"use client";

/**
 * Uni-Portal building blocks used by the panel and its materials view: NotebookButton (the
 * NotebookLM control in a module card's footer and atop the drawer „Organisatorisches“),
 * EmptyState (a tab with nothing to show yet) and ConnectCard (the TraiNex credentials form,
 * connect and change/disconnect).
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  CalendarDaysIcon,
  LinkIcon,
} from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import { accordion } from "@/lib/ui/motion";
import { ARM_CONFIRM_MS, type UniNotebookRow } from "@/lib/uni/uni-portal-rows";

/**
 * The NotebookLM control in a module card's footer — the quiet text button of its neighbours (SY5).
 * Five states, and the one that matters is `stale`: once the folder's material has changed,
 * the link steps aside for an offer to build a fresh notebook. The old one is not deleted —
 * it may hold the owner's own notes by then — it just stops being what this folder points at.
 */
export function NotebookButton({ de, entry, busy, onCreate, createTip }: {
  de: boolean;
  entry: UniNotebookRow | undefined;
  busy: boolean;
  onCreate: () => void;
  /** The tip of the create state; a module card's by default. */
  createTip?: string;
}) {
  // the ring inside the plate, as UniMaterialsView › QUIET: the footer's first action meets the card's clipping corner
  const base = "btn-ghost tap-target focus-visible:outline-offset-[-2px]";
  const pending = busy || entry?.status === "pending";
  if (!pending && entry?.status === "ready" && entry.notebookUrl && !entry.stale) {
    return (
      <Tip label={de ? `Notebook mit ${entry.sourceCount} Quelle(n) öffnen` : `Open the notebook with ${entry.sourceCount} source(s)`}>
        <a href={entry.notebookUrl} target="_blank" rel="noopener noreferrer" className={base}>
          NotebookLM
          <ArrowTopRightOnSquareIcon aria-hidden className="w-3 h-3" strokeWidth={2} />
        </a>
      </Tip>
    );
  }
  const isStale = entry?.status === "ready" && entry.stale;
  const isError = entry?.status === "error";
  // One button in every state — while a notebook is being created it stays a
  // (non-acting) button instead of turning into a span, so a keyboard press on
  // it keeps its focus. Tip, not a native title.
  return (
    <Tip label={
      // A long build (the drawer „Organisatorisches“) counts its uploads on the row: the minute poll shows them.
      pending ? (entry?.status === "pending" && entry.sourceCount > 0
        ? (de ? `Wird erstellt — ${entry.sourceCount} Datei(en) schon drin` : `Being created — ${entry.sourceCount} file(s) in so far`)
        : (de ? "Wird erstellt" : "Being created"))
      : isStale ? (de ? "Das Material hat sich geändert — neues Notebook erstellen (das alte bleibt bestehen)" : "The material changed — create a new notebook (the old one stays)")
      : isError ? (entry?.error ?? (de ? "Erneut versuchen" : "Try again"))
      : (createTip ?? (de ? "NotebookLM-Notebook aus diesem Modul erstellen" : "Create a NotebookLM notebook from this module"))
    }>
      <button
        type="button"
        onClick={() => { if (!pending) onCreate(); }}
        aria-disabled={pending || undefined}
        aria-busy={pending || undefined}
        className={pending ? `${base} is-quiet !cursor-default` : isError ? `${base} !text-(--grade-fail-text)` : base}
      >
        {pending && <ArrowPathIcon aria-hidden className="w-3 h-3 animate-spin" strokeWidth={2} />}
        {pending ? (de ? "NotebookLM entsteht…" : "Creating NotebookLM…")
          : isStale ? (de ? "NotebookLM neu erstellen" : "Recreate NotebookLM")
          : isError ? (de ? "NotebookLM: nochmal" : "NotebookLM: retry")
          : (de ? "NotebookLM erstellen" : "Create NotebookLM")}
      </button>
    </Tip>
  );
}

export function EmptyState({ icon: Icon, title, text }: { icon: typeof CalendarDaysIcon; title: string; text: string }) {
  return (
    <div className="card-surface p-8 text-center">
      <Icon className="w-[26px] h-[26px] text-ink-400 mx-auto" strokeWidth={1.4} />
      <p className="text-[14px] font-semibold text-ink-900 mt-3">{title}</p>
      <p className="text-[12.5px] text-ink-600 mt-1.5 max-w-md mx-auto leading-relaxed">{text}</p>
    </div>
  );
}

/**
 * Credentials form (connect and change/disconnect share it). The password is
 * proven with a live portal login server-side before it is stored, so a typo
 * fails HERE with a clear message, not inside the first background sync.
 */
export function ConnectCard({ de, onConnected, compact = false, hasMirror = false }: {
  de: boolean;
  onConnected: () => void;
  compact?: boolean;
  hasMirror?: boolean;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  // Which button is working: its spinner sits on IT (a disconnect used to spin
  // the connect button), and it keeps its face while the other one rests.
  const [busy, setBusy] = useState<"save" | "clear" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Disconnecting forgets the stored login — two presses, like every
  // destructive control (IS-17).
  const [clearArmed, setClearArmed] = useState(false);
  useEffect(() => {
    if (!clearArmed) return;
    const timeoutId = window.setTimeout(() => setClearArmed(false), ARM_CONFIRM_MS);
    return () => window.clearTimeout(timeoutId);
  }, [clearArmed]);

  const save = async () => {
    setBusy("save");
    setError(null);
    try {
      const res = await fetch("/api/uni/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", username, password }),
      });
      const body: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || String(res.status));
      setPassword("");
      onConnected();
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed");
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setClearArmed(false);
    setBusy("clear");
    setError(null);
    try {
      const res = await fetch("/api/uni/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear" }),
      });
      if (!res.ok) throw new Error(String(res.status));
      onConnected();
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed");
    } finally {
      setBusy(null);
    }
  };
  // 16px on phones (iOS zooms into smaller fields) and the app's focus ring.
  const field = "w-full text-base sm:text-[13px] px-3 py-2.5 rounded-lg bg-paper-0 border border-(--hairline-card) text-ink-900 outline-none transition-[border-color,box-shadow] focus:border-(--focus-ring) focus:shadow-[0_0_0_3px_var(--focus-halo)]";

  return (
    <div className={compact ? "card-surface p-4" : "card-surface-elevated p-5 sm:p-6 max-w-xl"}>
      {!compact && (
        <>
          <div className="caps-label">TraiNex</div>
          <div className="text-[15px] font-semibold tracking-[-0.01em] text-ink-900 mt-1.5 flex items-center gap-2">
            <LinkIcon className="w-[18px] h-[18px] text-ink-600" strokeWidth={1.6} />
            {de ? "Uni-Portal verbinden" : "Connect the uni portal"}
          </div>
          <p className="text-[12.5px] text-ink-600 mt-2 leading-relaxed">
            {de
              ? "Hinterlege deinen TraiNex-Login. Der Server meldet sich damit im Campus-System an und spiegelt Stundenplan, Materialien und Mitteilungen hierher. Das Passwort wird verschlüsselt gespeichert, nie angezeigt und nie an Dritte geschickt."
              : "Store your TraiNex login. The server signs into the campus system with it and mirrors your schedule, materials and messages here. The password is stored encrypted, never shown and never sent to third parties."}
          </p>
        </>
      )}
      {/* A real form: Enter in either field connects. */}
      <form
        className={`flex flex-col gap-2 ${compact ? "" : "mt-4"}`}
        onSubmit={(e) => { e.preventDefault(); if (!busy && username && password) void save(); }}
      >
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder={de ? "TraiNex-Login" : "TraiNex login"}
          aria-label={de ? "TraiNex-Login" : "TraiNex login"}
          spellCheck={false}
          autoComplete="off"
          className={field}
        />
        <input
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          type="password"
          placeholder={de ? "TraiNex-Passwort" : "TraiNex password"}
          aria-label={de ? "TraiNex-Passwort" : "TraiNex password"}
          spellCheck={false}
          autoComplete="off"
          className={field}
        />
        {/* -mt-2 cancels the column gap while the slot is shut, so the
            buttons ease down instead of jumping. */}
        <AnimatePresence initial={false}>
          {error && (
            <motion.div key="error" variants={accordion} initial="initial" animate="animate" exit="exit" className="-mt-2" style={{ overflow: "hidden" }}>
              <p role="alert" className="pt-2 text-[12px] text-(--grade-fail-text)">{error}</p>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="flex items-center gap-2 mt-1">
          <button
            type="submit"
            disabled={busy !== null || !username || !password}
            aria-busy={busy === "save" || undefined}
            className={`btn-ink btn-sm cursor-pointer ${busy === "save" ? "disabled:cursor-wait" : "disabled:opacity-50 disabled:cursor-default"}`}
          >
            {/* Icon ↔ spinner in one slot: the button keeps its width. */}
            {busy === "save"
              ? <ArrowPathIcon className="w-[13px] h-[13px] animate-spin" strokeWidth={2} />
              : <LinkIcon className="w-[13px] h-[13px]" strokeWidth={2} />}
            {de ? "Verbinden & synchronisieren" : "Connect & sync"}
          </button>
          {compact && (
            <button
              type="button"
              onClick={() => { if (clearArmed) void disconnect(); else setClearArmed(true); }}
              disabled={busy !== null}
              aria-busy={busy === "clear" || undefined}
              className={`btn-sm font-semibold border cursor-pointer ${
                clearArmed || busy === "clear"
                  ? "border-transparent bg-(--grade-fail-wash) text-(--grade-fail-text)"
                  : "border-(--hairline-card) text-ink-600 hover:bg-paper-2"
              } ${busy === "clear" ? "disabled:cursor-wait" : "disabled:opacity-60 disabled:cursor-default"}`}
            >
              {busy === "clear" && <ArrowPathIcon className="w-[13px] h-[13px] animate-spin" strokeWidth={2} />}
              {/* Short on purpose: on a phone the longer "Wirklich trennen?"
                  squeezed the connect button beside it. */}
              {clearArmed ? (de ? "Trennen?" : "Disconnect?") : (de ? "Trennen" : "Disconnect")}
            </button>
          )}
        </div>
        {compact && hasMirror && (
          <p className="text-[11px] text-ink-400 leading-snug">
            {de ? "Trennen löscht nur die Zugangsdaten — die gespiegelten Daten bleiben." : "Disconnecting removes only the credentials — the mirrored data stays."}
          </p>
        )}
      </form>
    </div>
  );
}
