"use client";
// AboLoginPanel: the Google accounts of the subscription in Settings › „KI“ — signing one in, and each one's state, check, pause and removal.

import { useEffect, useRef, useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { useAboLogin } from "@/hooks/useAboLogin";
import type { GeminiCliLoginsView } from "@/lib/llm/gemini-cli-logins-view";

export interface AboLoginPanelProps {
  language: string;
  logins: GeminiCliLoginsView;
  onLogins: (view: GeminiCliLoginsView) => void;
  onSignedIn: () => void;
}

const SMALL = "btn-secondary px-3 py-1.5 text-[13px] cursor-pointer disabled:opacity-50";
const ROW = "bg-paper-0 border border-(--hairline) rounded-[14px] px-4 py-3.5";
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const DOT = { ok: "bg-(--grade-pass-text)", error: "bg-(--grade-fail-text)", unknown: "bg-ink-300" } as const;

export function AboLoginPanel({ language, logins, onLogins, onSignedIn }: AboLoginPanelProps) {
  const de = language === "german";
  const { flow, busy, secondsLeft, codeError, delivering, pending, error, checks, start, deliver, act } = useAboLogin({ language, onLogins, onSignedIn });
  const [code, setCode] = useState("");
  const codeRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => { if (flow.phase === "waiting") codeRef.current?.focus(); }, [flow.phase]);

  const own = logins.builtin;
  const ownOn = own.configured && !own.removed && !own.supersededBy;
  const none = !ownOn && logins.logins.length === 0;

  const checkLine = (id: string) => {
    const c = checks[id];
    if (!c) return null;
    const quiet = c.busy || c.untestable;
    return <p className={`text-xs mt-1.5 break-words ${quiet ? "text-ink-600" : c.ok ? "text-(--grade-pass-text)" : "text-(--grade-fail-text)"}`} role="status">{c.detail}</p>;
  };
  const checkButton = (id: string) => (
    <button type="button" disabled={pending !== null} onClick={() => void act(`check:${id}`, { action: "check", id })} className={SMALL}>
      {pending === `check:${id}` ? (de ? "Prüft …" : "Checking …") : (de ? "Prüfen" : "Check")}
    </button>
  );

  return (
    <div>
      <h5 className="caps-label mb-3">{de ? "Dein Google-Konto" : "Your Google account"}</h5>

      {!logins.tokenLoginsActive && (
        <p className="text-xs text-ink-600 mb-3 leading-relaxed">
          {de
            ? "Hier kann kein Konto angemeldet werden: Das geht nur auf dem Server (Linux), nicht auf einem Mac."
            : "No account can be signed in here: that works on the server (Linux) only, not on a Mac."}
        </p>
      )}
      {logins.unavailable && <p className="text-xs text-(--grade-fail-text) mb-3 break-words" role="alert">{de ? "Die Konten ließen sich nicht lesen" : "The accounts could not be read"}: {logins.unavailable}</p>}
      {none && (
        <p className="text-sm text-ink-600 mb-3 leading-relaxed">
          {de
            ? "Melde dich mit dem Google-Konto an, auf dem dein Google-AI-Abo läuft. Alles, was die App liest, schreibt und bewertet, läuft dann darüber."
            : "Sign in with the Google account that holds your Google AI subscription. Everything the app reads, writes and grades then runs on it."}
        </p>
      )}

      <div className="space-y-2">
        {ownOn && (
          <div className={ROW}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="text-sm font-medium text-ink-900 truncate flex-1 basis-[180px]">{own.email}</span>
              {checkButton(own.id)}
            </div>
            <p className="text-xs text-ink-400 mt-1">{de ? "Anmeldung des Servers (.env)" : "The server's own sign-in (.env)"}</p>
            {checkLine(own.id)}
          </div>
        )}
        {logins.logins.map((l) => (
          <div key={l.id} className={ROW}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="flex items-center gap-2 min-w-0 flex-1 basis-[180px]">
                <span className={`h-2 w-2 shrink-0 rounded-full ${l.enabled ? DOT[l.health] : "bg-ink-300"}`} />
                <span className="text-sm font-medium text-ink-900 truncate">{l.email}</span>
              </span>
              <span className="flex flex-wrap gap-2">
                {checkButton(l.id)}
                <button type="button" disabled={pending !== null} onClick={() => void act(`enable:${l.id}`, { action: "set_enabled", id: l.id, enabled: !l.enabled })} className={SMALL}>
                  {l.enabled ? (de ? "Pausieren" : "Pause") : (de ? "Weiter nutzen" : "Resume")}
                </button>
                <button
                  type="button" disabled={pending !== null} className={SMALL}
                  onClick={() => { if (window.confirm(de ? `${l.email} abmelden? Die gespeicherte Anmeldung wird vom Server gelöscht.` : `Sign ${l.email} out? The stored sign-in is deleted from the server.`)) void act(`delete:${l.id}`, { action: "delete", id: l.id }); }}
                >
                  {de ? "Abmelden" : "Sign out"}
                </button>
              </span>
            </div>
            <p className="text-xs text-ink-400 mt-1">
              {!l.enabled ? (de ? "Pausiert" : "Paused") : l.lastUsed ? `${de ? "Zuletzt benutzt" : "Last used"} ${l.lastUsed}` : `${de ? "Angemeldet seit" : "Signed in since"} ${l.added}`}
            </p>
            {l.health === "error" && l.lastError && !checks[l.id] && (
              <p className="text-xs text-(--grade-fail-text) mt-1 break-words">{de ? "Letzter Fehler" : "Last error"} ({l.lastErrorAt}): {l.lastError}</p>
            )}
            {checkLine(l.id)}
          </div>
        ))}
      </div>

      {error && <p className="text-xs text-(--grade-fail-text) mt-3 break-words" role="alert">{error}</p>}

      {(flow.phase === "starting" || flow.phase === "waiting" || flow.phase === "exchanging") ? (
        <ol className={`${ROW} mt-3 text-sm text-ink-900 space-y-2.5 list-decimal pl-9`}>
          <li>
            {de ? "Melde dich im neuen Fenster mit deinem Google-Konto an." : "Sign in with your Google account in the new window."}{" "}
            {flow.url ? (
              <a href={flow.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
                {flow.popupBlocked ? (de ? "Hier öffnen" : "Open it here") : (de ? "Kein Fenster? Hier öffnen" : "No window? Open it here")}
              </a>
            ) : <span className="text-ink-400">{de ? "Verbinde mit Google …" : "Connecting to Google …"}</span>}
          </li>
          <li>{de ? "Drücke auf der letzten Seite „Copy to Clipboard“." : "On the last page, press “Copy to Clipboard”."}</li>
          <li>
            {de ? "Füge den Code hier ein:" : "Paste the code here:"}
            <form className="flex gap-2 mt-2" onSubmit={(e) => { e.preventDefault(); void deliver(code); }}>
              <input
                ref={codeRef}
                value={code}
                disabled={flow.phase !== "waiting" || delivering}
                onChange={(e) => setCode(e.target.value)}
                onPaste={(e) => {
                  // A pasted code goes off at once: the server waits only a few minutes for it.
                  const pasted = e.clipboardData.getData("text").trim();
                  if (!pasted) return;
                  e.preventDefault();
                  setCode(pasted);
                  void deliver(pasted);
                }}
                aria-label="Code"
                autoComplete="off"
                spellCheck={false}
                className="input-dark flex-1 min-w-0 px-3 py-2 text-base sm:text-sm font-mono"
              />
              <button type="submit" disabled={flow.phase !== "waiting" || delivering || !code.trim()} className="btn-secondary px-4 py-2 text-sm cursor-pointer disabled:opacity-40">
                {de ? "Fertig" : "Done"}
              </button>
            </form>
            {flow.phase === "waiting" && secondsLeft !== null && (
              <p className={`text-xs mt-1.5 tnum ${secondsLeft <= 15 ? "text-(--grade-fail-text)" : "text-ink-600"}`}>
                {de ? `Noch ${clock(secondsLeft)} Minuten — danach musst du neu anfangen.` : `${clock(secondsLeft)} minutes left — after that you start again.`}
              </p>
            )}
            {flow.phase === "exchanging" && <p className="text-xs mt-1.5 text-ink-600" role="status">{de ? "Code angekommen, Google prüft ihn …" : "Code received, Google is checking it …"}</p>}
            {codeError && <p className="text-xs mt-1.5 text-(--grade-fail-text)" role="alert">{codeError}</p>}
          </li>
        </ol>
      ) : (
        <>
          <button
            type="button"
            onClick={() => { setCode(""); void start(); }}
            disabled={busy || pending !== null || !logins.tokenLoginsActive}
            className={`${none ? "btn-ink" : "btn-secondary"} mt-3 inline-flex items-center gap-2 px-4 py-2.5 text-sm cursor-pointer disabled:opacity-40 disabled:cursor-default`}
          >
            {!none && <PlusIcon className="w-4 h-4" strokeWidth={2} />}
            {none ? (de ? "Mit Google anmelden" : "Sign in with Google") : (de ? "Weiteres Konto oder neu anmelden" : "Another account, or sign in again")}
          </button>
          {flow.phase === "done" && (
            <p className="text-xs mt-2.5 text-(--grade-pass-text)" role="status">
              {flow.renewed
                ? de ? `${flow.email} ist wieder angemeldet.` : `${flow.email} is signed in again.`
                : de ? `${flow.email} ist angemeldet.` : `${flow.email} is signed in.`}
            </p>
          )}
          {flow.phase === "failed" && <p className="text-xs mt-2.5 text-(--grade-fail-text) break-words" role="alert">{flow.error}</p>}
          {logins.logins.length > 1 && (
            <p className="text-xs text-ink-600 mt-2.5 leading-relaxed">
              {de ? "Mehrere Konten wechseln sich ab; ist eines leer, übernimmt das nächste." : "Several accounts take turns; when one is out of quota, the next takes over."}
            </p>
          )}
        </>
      )}
    </div>
  );
}
