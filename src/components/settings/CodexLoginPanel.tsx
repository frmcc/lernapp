"use client";
// CodexLoginPanel: the ChatGPT account of the subscription in Settings › „KI“ — signing it in with a one-time code, its check and its removal.

import { useState } from "react";
import { ArrowPathIcon, ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import { HelpTip } from "@/components/ui/HelpTip";
import { useCodexLogin } from "@/hooks/useCodexLogin";
import type { CodexCheck } from "@/lib/llm/codex-dispatch";
import type { CodexLoginView } from "@/lib/llm/codex-login";
import type { CodexLoginFlow } from "@/lib/llm/codex-login-flow";

export interface CodexLoginPanelProps {
  language: string;
  login: CodexLoginView;
  onLogin: (login: CodexLoginView) => void;
  onSignedIn: () => void;
}

const SMALL = "btn-secondary px-3 py-1.5 text-[13px] cursor-pointer disabled:opacity-50";
const ROW = "bg-paper-0 border border-(--hairline) rounded-[14px] px-4 py-3.5";
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function failureText(flow: CodexLoginFlow, de: boolean): string {
  switch (flow.error) {
    case "unsupported": return de ? "Die Anmeldung geht nur auf dem Server (Linux), nicht auf einem Mac." : "The sign-in works on the server (Linux) only, not on a Mac.";
    case "no_cli": return de ? "Auf dem Server fehlt die Codex CLI. Spiel die neueste Version der App ein." : "The Codex CLI is missing on the server. Deploy the newest version of the app.";
    case "device_off": return de ? "ChatGPT lässt die Anmeldung mit einem Code noch nicht zu. Schalte sie in ChatGPT in den Einstellungen unter „Sicherheit“ ein und fang dann neu an." : "ChatGPT does not allow signing in with a code yet. Switch it on in ChatGPT's settings under “Security”, then start again.";
    case "expired": return de ? "Der Code ist abgelaufen. Fang neu an." : "The code has expired. Start again.";
    case "no_subscription": return de ? "Das war keine Anmeldung mit einem ChatGPT-Konto. Fang neu an und wähle dein ChatGPT-Konto." : "That was not a sign-in with a ChatGPT account. Start again and choose your ChatGPT account.";
    default: return `${de ? "Die Anmeldung hat nicht geklappt." : "The sign-in did not work."}${flow.detail ? ` (${flow.detail})` : ""}`;
  }
}

function checkText(check: CodexCheck, de: boolean): string {
  if (check.ok) return de ? `ChatGPT antwortet (${check.model}).` : `ChatGPT answers (${check.model}).`;
  switch (check.why) {
    case "busy": return de ? "Das Konto arbeitet gerade für die App. Prüf es, wenn nichts mehr läuft." : "The account is working for the app right now. Check it when nothing is running.";
    case "quota": return de ? "Angemeldet, aber das Kontingent ist gerade aufgebraucht. Die App macht weiter, sobald es wieder frei ist." : "Signed in, but the quota is used up right now. The app goes on as soon as it is free again.";
    case "auth": return de ? "ChatGPT nimmt die Anmeldung nicht mehr an. Melde dich neu an." : "ChatGPT no longer accepts the sign-in. Sign in again.";
    case "plan": return de ? "Dieses Konto kann Codex nicht nutzen." : "This account cannot use Codex.";
    default: return `${de ? "Keine Antwort von ChatGPT." : "No answer from ChatGPT."} (${check.detail})`;
  }
}

export function CodexLoginPanel({ language, login, onLogin, onSignedIn }: CodexLoginPanelProps) {
  const de = language === "german";
  const { flow, running, pending, error, check, act, secondsLeft } = useCodexLogin({ language, onLogin, onSignedIn });
  const [copied, setCopied] = useState(false);
  const busy = pending !== null;
  const again = login.refused || login.unreadable;

  const copy = async (code: string) => {
    try { await navigator.clipboard.writeText(code); setCopied(true); } catch { /* no clipboard: the code stands there to read */ }
  };

  return (
    <div>
      <div className="flex items-center gap-1.5 mb-3">
        <h5 className="caps-label">{de ? "Dein ChatGPT-Konto" : "Your ChatGPT account"}</h5>
        <HelpTip about={de ? "Dein ChatGPT-Konto" : "Your ChatGPT account"} language={language}>
          {de
            ? "Melde dich mit dem ChatGPT-Konto an, auf dem dein Abo läuft. Alles, was die App liest, schreibt und bewertet, läuft dann darüber, bei OpenAI. Ist das Kontingent leer, wartet die App, bis es wieder frei ist. Die Anmeldung liegt verschlüsselt auf deinem Server."
            : "Sign in with the ChatGPT account that holds your subscription. Everything the app reads, writes and grades then runs on it, at OpenAI. When the quota is used up, the app waits until it is free again. The sign-in is stored encrypted on your server."}
        </HelpTip>
      </div>

      {!login.supported && (
        <p className="text-xs text-ink-600 mb-3 leading-relaxed">
          {de ? "Hier kann kein Konto angemeldet werden: Das geht nur auf dem Server (Linux), nicht auf einem Mac." : "No account can be signed in here: that works on the server (Linux) only, not on a Mac."}
        </p>
      )}

      {login.signedIn && (
        <div className={ROW}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="flex items-center gap-2 min-w-0 flex-1 basis-[180px]">
              <span className={`h-2 w-2 shrink-0 rounded-full ${login.refused ? "bg-(--grade-fail-text)" : "bg-(--grade-pass-text)"}`} />
              <span className="text-sm font-medium text-ink-900 truncate">{login.email ?? (de ? "ChatGPT-Konto" : "ChatGPT account")}</span>
              {login.plan && <span className="text-xs text-ink-400 capitalize shrink-0">{login.plan}</span>}
            </span>
            <span className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => void act("check")} className={SMALL}>
                {pending === "check" ? (de ? "Prüft …" : "Checking …") : (de ? "Prüfen" : "Check")}
              </button>
              <button
                type="button" disabled={busy} className={SMALL}
                onClick={() => { if (window.confirm(de ? "Das ChatGPT-Konto abmelden? Die gespeicherte Anmeldung wird vom Server gelöscht." : "Sign the ChatGPT account out? The stored sign-in is deleted from the server.")) void act("remove"); }}
              >
                {de ? "Abmelden" : "Sign out"}
              </button>
            </span>
          </div>
          {login.refused && !check && (
            <p className="text-xs text-(--grade-fail-text) mt-1.5" role="alert">{de ? "ChatGPT nimmt die Anmeldung nicht mehr an. Melde dich neu an." : "ChatGPT no longer accepts the sign-in. Sign in again."}</p>
          )}
          {check && (
            <p className={`text-xs mt-1.5 break-words ${check.ok ? "text-(--grade-pass-text)" : check.why === "busy" || check.why === "quota" ? "text-ink-600" : "text-(--grade-fail-text)"}`} role="status">{checkText(check, de)}</p>
          )}
        </div>
      )}
      {login.unreadable && (
        <p className="text-xs text-(--grade-fail-text) leading-relaxed" role="alert">
          {de
            ? "Die gespeicherte Anmeldung lässt sich nicht mehr öffnen (NEXTAUTH_SECRET auf dem Server wurde geändert). Melde dich neu an."
            : "The stored sign-in can no longer be opened (NEXTAUTH_SECRET on the server was changed). Sign in again."}
        </p>
      )}
      {error && <p className="text-xs text-(--grade-fail-text) mt-3 break-words" role="alert">{error}</p>}

      {running && flow?.url && flow.code ? (
        <ol className={`${ROW} mt-3 text-sm text-ink-900 space-y-3 list-decimal pl-9`}>
          <li>
            {de ? "Kopiere diesen Code:" : "Copy this code:"}
            <span className="flex flex-wrap items-center gap-2 mt-1.5">
              <span className="font-mono text-lg font-semibold tracking-[0.08em] select-all">{flow.code}</span>
              <button type="button" onClick={() => void copy(flow.code!)} className={SMALL}>{copied ? (de ? "Kopiert" : "Copied") : (de ? "Kopieren" : "Copy")}</button>
            </span>
          </li>
          <li>
            {de ? "Öffne die Seite von OpenAI, melde dich mit deinem ChatGPT-Konto an und gib den Code dort ein." : "Open OpenAI's page, sign in with your ChatGPT account and enter the code there."}{" "}
            <a href={flow.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold underline underline-offset-2">
              {de ? "Seite öffnen" : "Open the page"}
              <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" strokeWidth={2} />
            </a>
            <p className="text-xs text-ink-600 mt-1.5 leading-relaxed">
              {de
                ? "Nimmt ChatGPT den Code nicht an, erlaube dort zuerst die Anmeldung mit Gerätecode: Einstellungen › Sicherheit."
                : "If ChatGPT does not take the code, first allow signing in with a device code there: Settings › Security."}
            </p>
          </li>
          <li>
            {de ? "Komm hierher zurück. Mehr ist nicht zu tun." : "Come back here. There is nothing else to do."}
            <p className="text-xs mt-1.5 text-ink-600 tnum flex flex-wrap items-center gap-2" role="status">
              <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" />
              {de ? "Wartet auf deine Anmeldung" : "Waiting for your sign-in"}{secondsLeft !== null && ` · ${de ? "noch" : "left:"} ${clock(secondsLeft)}`}
              <button type="button" disabled={busy} onClick={() => void act("cancel")} className="font-semibold underline underline-offset-2 cursor-pointer">{de ? "Abbrechen" : "Cancel"}</button>
            </p>
          </li>
        </ol>
      ) : (
        <>
          <button
            type="button"
            onClick={() => { setCopied(false); void act("start"); }}
            disabled={busy || running || !login.supported}
            className={`${login.signedIn && !again ? "btn-secondary" : "btn-ink"} mt-3 inline-flex items-center gap-2 px-4 py-2.5 text-sm cursor-pointer disabled:opacity-40 disabled:cursor-default`}
          >
            {pending === "start" || running
              ? de ? "Verbinde mit OpenAI …" : "Connecting to OpenAI …"
              : login.signedIn || login.unreadable ? (de ? "Neu anmelden" : "Sign in again") : (de ? "Mit ChatGPT anmelden" : "Sign in with ChatGPT")}
          </button>
          {flow?.phase === "done" && <p className="text-xs mt-2.5 text-(--grade-pass-text)" role="status">{de ? "Dein ChatGPT-Konto ist angemeldet." : "Your ChatGPT account is signed in."}</p>}
          {flow?.phase === "failed" && <p className="text-xs mt-2.5 text-(--grade-fail-text) break-words" role="alert">{failureText(flow, de)}</p>}
        </>
      )}
    </div>
  );
}
