"use client";
// NotebookLmAccount: the owner's card for the operator's NotebookLM service — its Google account, its library version, renew or switch the login.

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowPathIcon, ArrowsRightLeftIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { CommandBlock } from "@/components/notebooklm/CommandBlock";
import { NotebookLmRelogin } from "@/components/notebooklm/NotebookLmRelogin";
import { CMD_PUSH, cmdLogin, UPDATE_WRAPPER_CMD } from "@/components/notebooklm/nlm-commands";
import { accordion } from "@/lib/ui/motion";

/**
 * ONE Google account at a time runs the operator's wrapper. This card names it, says
 * whether the wrapper's notebooklm-py is current (the October 2026 sign-in break was a
 * library too old for Google's new signed-out page — src/lib/notebooklm/nlm-relogin.ts ›
 * NLM_LIBRARY_LATEST), and offers the two repairs at any time: renew the same account's
 * login, or switch to another account on purpose. Both open NotebookLmRelogin below.
 * NotebookLmStatus renders it for an admin on the operator's service only.
 */

/** What api/notebooklm/status adds for that admin, mirrored here (the route is server code:
 *  src/lib/notebooklm/nlm-relogin.ts › OwnerCardFields). The version fields are absent when the
 *  wrapper said nothing about itself (a refused key, no answer) — that is not the same as outdated. */
export type NlmOwnerInfo = {
  /** As the wrapper named it; null when it did not. */
  account: string | null;
  /** The admin's own address on an expired login the wrapper did not name — a guess, shown as one. */
  accountGuess?: string | null;
  library?: string | null;
  libraryLatest?: string;
  outdated?: boolean;
  canSwitch: boolean;
  /** Notebooks the account lists, when the probe got them. */
  notebooks?: number;
};

type Mode = "renew" | "switch";

export function NotebookLmAccount({ de, status, info, onRenewed }: {
  de: boolean;
  status: "ok" | "auth_expired" | "forbidden" | "unreachable" | "error";
  info: NlmOwnerInfo;
  /** Re-probe the status once a new login is in. */
  onRenewed: () => void;
}) {
  const outdated = info.outdated === true;
  const latest = info.libraryLatest;
  // An expired login opens the renewal by itself — unless the wrapper is outdated: then the
  // update comes first, since 0.8.5 usually signs itself back in from the stored master token.
  // Derived, not an effect: his own choice (`chosen`) wins once he made one.
  const [chosen, setChosen] = useState<Mode | "closed" | null>(null);
  const auto: Mode | null = status === "auth_expired" && !outdated ? "renew" : null;
  const open: Mode | null = chosen === "closed" ? null : chosen ?? auto;
  const [copied, setCopied] = useState<string | null>(null);
  const copiedTimer = useRef<number | null>(null);
  useEffect(() => () => { if (copiedTimer.current) window.clearTimeout(copiedTimer.current); }, []);

  const copy = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(id);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(null), 2000);
    }).catch(() => {});
  };
  const toggle = (m: Mode) => setChosen(open === m ? "closed" : m);
  const login = cmdLogin(info.account ?? info.accountGuess ?? "you@gmail.com");
  // Renewing is for "Anmeldung abgelaufen" only: any other state says so before the steps, without blocking them.
  // 2026-11-01 a cold start read as "Nicht erreichbar", the owner renewed a working login, and Google rejected the
  // new one within seconds — the service was signed out by the repair.
  const caution = status === "auth_expired" ? null
    : status === "ok"
      ? de
        ? "Die Anmeldung funktioniert gerade. Neu anmelden ersetzt sie und ist nur nötig, wenn oben „Anmeldung abgelaufen“ steht — verwirft Google die neue, ist der Dienst danach abgemeldet."
        : "The login works right now. Signing in again replaces it and is only needed when “Login expired” shows above — if Google rejects the new one, the service is signed out afterwards."
    : status === "unreachable"
      ? de
        ? "Der Dienst hat gerade nicht geantwortet — das sagt nichts über die Anmeldung. Erst oben „Erneut prüfen“: Neu anmelden würde eine funktionierende Anmeldung ersetzen."
        : "The service did not answer just now — that says nothing about the login. Use “Re-check” above first: signing in again would replace a working login."
    : status === "forbidden"
      ? de
        ? "Der Dienst weist den Schlüssel dieser App ab — das ist keine abgelaufene Google-Anmeldung, neu anmelden hilft dagegen nicht."
        : "The service refuses this app's key — that is not an expired Google login, and signing in again does not help."
      : de
        ? "Der Dienst meldet einen Fehler, der nicht nach abgelaufener Anmeldung aussieht. Erst oben „Erneut prüfen“: Neu anmelden würde eine womöglich funktionierende Anmeldung ersetzen."
        : "The service reports an error that does not look like an expired login. Use “Re-check” above first: signing in again would replace a login that may still work.";

  return (
    <div className="mt-3 rounded-xl border border-(--hairline-card) bg-paper-1 px-3.5 py-3">
      <p className="caps-label !text-[10px]">{de ? "Google-Konto des Dienstes" : "The service's Google account"}</p>
      <p className="mt-1 text-[12.5px] font-semibold text-ink-900 break-all">{info.account ?? (de ? "unbekannt" : "unknown")}</p>
      {!info.account && info.accountGuess && (
        <p className="text-[11px] text-ink-600 break-all">
          {de ? `vermutlich ${info.accountGuess} (deine Anmeldeadresse)` : `probably ${info.accountGuess} (your sign-in address)`}
        </p>
      )}
      {status === "ok" && typeof info.notebooks === "number" && (
        <p className="text-[11px] text-ink-600 tnum">
          {de ? `${info.notebooks} Notebooks erreichbar` : `${info.notebooks} notebooks reachable`}
        </p>
      )}

      {latest && (
        <p className="mt-2 text-[11.5px] text-ink-600 leading-relaxed">
          {de ? "Dienst: " : "Service: "}
          <span className="font-mono text-ink-900">notebooklm-py {info.library ?? (de ? "(ohne Versionsangabe)" : "(no version reported)")}</span>
          {" — "}
          {outdated
            ? <><strong className="font-semibold text-(--grade-fail-text)">{de ? "veraltet" : "outdated"}</strong>{de ? ` (aktuell ${latest})` : ` (current ${latest})`}</>
            : <span className="text-(--grade-pass-text) font-semibold">{de ? "aktuell" : "current"}</span>}
        </p>
      )}

      {outdated && latest && (
        <div className="mt-2 flex flex-col gap-2">
          {status === "auth_expired" && (
            <p className="text-[12px] font-semibold text-ink-900 leading-relaxed">
              {de
                ? "Erst aktualisieren — danach meldet sich der Dienst mit dem gespeicherten Schlüssel meist von selbst wieder an. Nur wenn nicht: neu anmelden."
                : "Update first — afterwards the service usually signs itself back in with the stored key. Only if it does not: sign in again."}
            </p>
          )}
          <p className="text-[11px] text-ink-600 leading-relaxed">
            {de
              ? `Das behebt Googles Änderung vom Oktober, durch die die Anmeldung als „Fehler“ erschien; mit ${latest} erneuert der Dienst abgelaufene Sitzungen meist selbst. Einmal im Terminal (Mac), danach „Erneut prüfen“:`
              : `It fixes Google's October change that made the login show as “Error”; with ${latest} the service usually renews expired sessions by itself. Once, in a terminal (Mac), then “Re-check”:`}
          </p>
          <CommandBlock cmd={UPDATE_WRAPPER_CMD} copied={copied === "update"} onCopy={() => copy(UPDATE_WRAPPER_CMD, "update")} />
        </div>
      )}

      {/* The two repairs, at any time. The switch needs the updated wrapper (it ignores the
          request otherwise), so it says why it is off instead of failing later. */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => toggle("renew")}
          aria-expanded={open === "renew"}
          className="btn-secondary btn-sm cursor-pointer whitespace-nowrap"
        >
          <ArrowPathIcon className="w-3.5 h-3.5" strokeWidth={2} />
          {de ? "Neu anmelden" : "Sign in again"}
        </button>
        <button
          type="button"
          onClick={() => toggle("switch")}
          disabled={!info.canSwitch}
          aria-expanded={open === "switch"}
          aria-describedby={info.canSwitch ? undefined : "nlm-switch-why"}
          className="btn-secondary btn-sm cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <ArrowsRightLeftIcon className="w-3.5 h-3.5" strokeWidth={2} />
          {de ? "Anderes Konto verbinden" : "Connect another account"}
        </button>
        {!info.canSwitch && (
          <span id="nlm-switch-why" className="text-[11px] text-ink-400">
            {latest
              ? de ? "geht nach dem Aktualisieren" : "works after the update"
              : de ? "geht, sobald der Dienst Auskunft gibt" : "works once the service answers"}
          </span>
        )}
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div key={open} variants={accordion} initial="initial" animate="animate" exit="exit" className="-mx-1 px-1" style={{ overflow: "hidden" }}>
            <div className="mt-3 pt-3.5 border-t border-(--hairline-card)">
              {/* A success pins the panel open (`chosen`), so its verdict stays readable
                  after the re-probe has turned the status green. */}
              <NotebookLmRelogin de={de} mode={open} account={info.account} accountGuess={info.accountGuess ?? null} caution={open === "renew" ? caution : null} onRenewed={() => { setChosen(open); onRenewed(); }} />
              {open === "renew" && (
                <details className="group/term mt-4 pt-3 border-t border-(--hairline-card)">
                  <summary className="cursor-pointer select-none list-none flex items-center gap-1.5 text-[11px] font-semibold text-ink-600 hover:text-ink-900">
                    <ChevronDownIcon className="w-3.5 h-3.5 transition-transform group-open/term:rotate-180" strokeWidth={2} />
                    {de ? "Stattdessen im Terminal (Mac)" : "Use the terminal instead (Mac)"}
                  </summary>
                  <p className="caps-label !text-[10px] mt-3 mb-2">
                    {de ? "1 · Master-Token lokal neu erzeugen" : "1 · Mint a fresh master token locally"}
                  </p>
                  <CommandBlock cmd={login} copied={copied === "login"} onCopy={() => copy(login, "login")} />
                  <p className="text-[11px] text-ink-600 mt-2 leading-relaxed">
                    {de
                      ? "Öffnet ein Browserfenster für die Google-Anmeldung; der Rest läuft von selbst."
                      : "Opens a browser window for the Google sign-in; the rest runs by itself."}
                  </p>
                  <p className="caps-label !text-[10px] mt-3 mb-2">
                    {de ? "2 · Neue Anmeldung hochladen" : "2 · Push the fresh login"}
                  </p>
                  <CommandBlock cmd={CMD_PUSH} copied={copied === "push"} onCopy={() => copy(CMD_PUSH, "push")} />
                  <p className="text-[11px] text-ink-600 mt-2.5 leading-relaxed">
                    {de
                      ? "Der Befehl liest zuerst alle Variablen des laufenden Dienstes und tauscht nur Token und Cookies aus — denn --env-vars-file ersetzt ALLE Variablen. Nie auf den Token allein kürzen: Ohne NOTEBOOKLM_STORAGE_STATE_JSON startet der Dienst nicht, ohne NOTEBOOKLM_REST_API_KEY passt der Schlüssel dieser App nicht mehr."
                      : "The command first reads every variable of the running service and swaps only the token and cookies — --env-vars-file replaces ALL variables. Never trim it to the token alone: without NOTEBOOKLM_STORAGE_STATE_JSON the service cannot start, without NOTEBOOKLM_REST_API_KEY this app's key no longer matches."}
                  </p>
                  <p className="text-[11px] text-ink-600 mt-2.5 leading-relaxed">
                    {de
                      ? "Danach oben auf „Erneut prüfen“ tippen. Ein einfaches `notebooklm login` reicht NICHT — solche Cookies werden abgewiesen, sobald sie aus einem Rechenzentrum kommen. Bestehende Module bekommen dadurch kein Notebook mehr, nur neue Uploads."
                      : "Then hit “Re-check” above. A plain `notebooklm login` is NOT enough — those cookies are rejected once they arrive from a datacentre. This gives no notebook to existing modules, only to new uploads."}
                  </p>
                </details>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
