"use client";
// NotebookLmRelogin: renew the NotebookLM wrapper's Google login from Settings, or switch it to another account — sign in at Google, paste one key, done.

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowTopRightOnSquareIcon, ArrowPathIcon, CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { CommandBlock } from "@/components/notebooklm/CommandBlock";
import { TO_LATEST_CMD, UPDATE_WRAPPER_CMD } from "@/components/notebooklm/nlm-commands";
import { accordion, fadeRise } from "@/lib/ui/motion";

/**
 * The owner's way back from "Anmeldung abgelaufen" without a terminal
 * (src/lib/notebooklm/nlm-relogin.ts has the why). Google hands the new login
 * only to a real browser: the owner signs in at EmbeddedSetup, copies the
 * single-use `oauth_token` cookie Google leaves there — a page cannot read
 * another site's cookie, so this copy is the one manual step — and pastes it
 * here. The wrapper does the rest: exchange, cookie mint, notebook check, and
 * writing the login into its own Cloud Run environment so it survives restarts.
 * Mode "renew" signs the same account in again; "switch" names a new account and
 * sends `replace` (the wrapper then belongs to that one). Admin-only: the account
 * card (NotebookLmAccount) opens it for the operator's service, with a `caution`
 * when the login has not expired (a renewal then only replaces a working one) —
 * shown above the steps until a renewal succeeds.
 */

const EMBEDDED_SETUP_URL = "https://accounts.google.com/EmbeddedSetup";

/** The route's answer (api/admin/notebooklm), mirrored here: the lib that defines it is server code. */
type Outcome =
  | { outcome: "ok"; notebooks: number; persisted: boolean; reason?: string; account?: string; pinned?: true }
  | { outcome: "token_rejected" | "wrapper_outdated" | "forbidden" | "unreachable" | "bad_input" | "bad_email" }
  | { outcome: "account_mismatch"; account?: string }
  | { outcome: "failed"; httpStatus?: number };

type Mode = "renew" | "switch";

/** Loose on purpose — the server's cleanEmail decides; this only keeps the button honest. */
const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

export function NotebookLmRelogin({ de, mode, account, accountGuess, caution, onRenewed }: {
  de: boolean;
  mode: Mode;
  /** The Google account the wrapper belongs to — the one to sign in with when renewing. */
  account: string | null;
  /** When the wrapper did not name it: the admin's own address, named as a guess only. */
  accountGuess: string | null;
  /** Why this renewal is probably not needed (the login has not expired); null when it is. */
  caution: string | null;
  /** Re-probe the status once the new login is in. */
  onRenewed: () => void;
}) {
  const switching = mode === "switch";
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Outcome | null>(null);
  const [copied, setCopied] = useState(false);
  // One reset timer: a second copy restarts the 2 s instead of being cut short
  // by the first one's timeout.
  const copiedTimer = useRef<number | null>(null);
  useEffect(() => () => { if (copiedTimer.current) window.clearTimeout(copiedTimer.current); }, []);

  const ready = !!token.trim() && (!switching || looksLikeEmail(email));
  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/admin/notebooklm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(switching
          ? { action: "relogin", oauthToken: token, email: email.trim(), replace: true }
          : { action: "relogin", oauthToken: token }),
      });
      if (res.status === 400) {
        const d: { field?: string } = await res.json().catch(() => ({}));
        setResult({ outcome: d.field === "email" ? "bad_email" : "bad_input" });
        return;
      }
      if (!res.ok) { setResult({ outcome: "failed", httpStatus: res.status }); return; }
      const data: Outcome = await res.json();
      setResult(data);
      if (data.outcome === "ok") {
        setToken("");
        // The instance that took the login serves on it at once; the status probe
        // may land on another one, so give the new revision a moment.
        window.setTimeout(onRenewed, data.persisted ? 4_000 : 0);
      }
    } catch {
      setResult({ outcome: "unreachable" });
    } finally {
      setBusy(false);
    }
  };

  const who = switching
    ? (looksLikeEmail(email) ? email.trim() : de ? "dem neuen Google-Konto" : "the new Google account")
    : account ?? (de ? "dem Google-Konto des Dienstes" : "the service's Google account");
  const guess = !switching && !account && accountGuess ? (de ? ` (vermutlich ${accountGuess})` : ` (probably ${accountGuess})`) : "";
  const step = (n: number, title: string) => (
    <p className="text-[12px] font-semibold text-ink-900 flex items-center gap-2">
      <span className="w-5 h-5 rounded-full bg-ink-900 text-paper-0 text-[11px] font-bold flex items-center justify-center shrink-0 tnum">{n}</span>
      {title}
    </p>
  );

  return (
    <div className="flex flex-col gap-3.5">
      <p className="caps-label !text-[10px]">
        {switching
          ? de ? "Anderes Google-Konto verbinden" : "Connect another Google account"
          : de ? "Neu anmelden — ohne Terminal" : "Sign in again — no terminal"}
      </p>

      {caution && result?.outcome !== "ok" && (
        <p className="rounded-lg border border-(--hairline-card) bg-paper-1 px-3 py-2.5 text-[12px] text-ink-900 leading-relaxed flex gap-2">
          <ExclamationTriangleIcon className="w-4 h-4 shrink-0 mt-0.5 text-(--grade-fail-text)" strokeWidth={2} />
          <span>{caution}</span>
        </p>
      )}

      {switching && (
        <div className="flex flex-col gap-2">
          <p className="rounded-lg border border-(--hairline-card) bg-paper-0 px-3 py-2.5 text-[11.5px] text-ink-900 leading-relaxed">
            {de
              ? "Fertige Notebooks und Videos bleiben im alten Konto — ihre Links funktionieren weiter, solange du dort angemeldet bist. Neue Notebooks und Videos entstehen im neuen Konto. Google meldet das neue Konto eventuell als Anmeldung auf einem neuen Gerät."
              : "Finished notebooks and videos stay in the old account — their links keep working while you are signed in there. New notebooks and videos go to the new account. Google may report the new account as signed in on a new device."}
          </p>
          {/* 16px on phones, where iOS zooms into smaller fields. */}
          <label className="flex flex-col gap-1">
            <span className="text-[11.5px] font-semibold text-ink-900">{de ? "Neues Google-Konto" : "New Google account"}</span>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="name@gmail.com"
              spellCheck={false}
              className="min-w-0 text-base sm:text-[12px] px-2.5 py-2 rounded-lg bg-paper-0 border border-(--hairline-card) text-ink-900 outline-none transition-[border-color,box-shadow] focus:border-(--focus-ring) focus:shadow-[0_0_0_3px_var(--focus-halo)]"
            />
          </label>
        </div>
      )}

      {/* The oauth_token cookie lives only in the browser tab of step 1, so step 1 moves
          to the Mac with step 2 — only the paste works anywhere. */}
      <p className="text-[11.5px] font-semibold text-ink-900 leading-relaxed">
        {de
          ? "Schritte 1 und 2 am Mac (Chrome oder Safari), im selben Tab — iPad und iPhone haben keine Entwicklertools. Einfügen (Schritt 3) geht überall, auch hier."
          : "Do steps 1 and 2 on a Mac (Chrome or Safari), in the same tab — iPad and iPhone have no developer tools. Pasting (step 3) works anywhere, here too."}
      </p>

      <div className="flex flex-col gap-2">
        {step(1, de ? "Bei Google anmelden" : "Sign in at Google")}
        <p className="text-[11.5px] text-ink-600 leading-relaxed pl-7">
          {de
            ? <>Melde dich mit <strong className="text-ink-900 font-semibold break-all">{who}</strong>{guess} an und klicke am Ende auf „Ich stimme zu“. Danach bleibt die Seite leer oder lädt weiter — das ist richtig so; lass den Tab offen.</>
            : <>Sign in with <strong className="text-ink-900 font-semibold break-all">{who}</strong>{guess} and click “I agree” at the end. The page then stays blank or keeps loading — that is expected; keep the tab open.</>}
        </p>
        <div className="pl-7">
          <a
            href={EMBEDDED_SETUP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold px-3 py-1.5 rounded-lg bg-(--accent-wash) border border-(--accent-border-soft) hover:border-(--accent-border) text-(--accent-text-strong) transition-colors"
          >
            {de ? "Google-Anmeldung öffnen" : "Open the Google sign-in"}
            <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" strokeWidth={2} />
          </a>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {step(2, de ? "Den Einmal-Schlüssel kopieren" : "Copy the one-time key")}
        <div className="text-[11.5px] text-ink-600 leading-relaxed pl-7 flex flex-col gap-1.5">
          <p>
            {de
              ? <>Im selben Tab die Entwicklertools öffnen (<span className="font-mono">⌥⌘I</span>) und in der Zeile <span className="font-mono text-ink-900">oauth_token</span> den Wert kopieren. Er gilt nur wenige Minuten und nur einmal — also gleich weiter zu Schritt 3.</>
              : <>Open the developer tools in that tab (<span className="font-mono">⌥⌘I</span>) and copy the value in the <span className="font-mono text-ink-900">oauth_token</span> row. It works once and only for a few minutes — go straight on to step 3.</>}
          </p>
          <p>
            <span className="font-semibold text-ink-900">Chrome: </span>
            <strong className="text-ink-900 font-semibold">{de ? "Anwendung (Application)" : "Application"} › Cookies › https://accounts.google.com</strong>
          </p>
          <p>
            <span className="font-semibold text-ink-900">Safari: </span>
            {de
              ? <>einmalig <strong className="text-ink-900 font-semibold">Safari › Einstellungen › Erweitert › „Funktionen für Webentwickler anzeigen“</strong> einschalten, dann <strong className="text-ink-900 font-semibold">Entwickler › Webinformationen einblenden › Speicher › Cookies › accounts.google.com</strong></>
              : <>once, turn on <strong className="text-ink-900 font-semibold">Safari › Settings › Advanced › “Show features for web developers”</strong>, then <strong className="text-ink-900 font-semibold">Develop › Show Web Inspector › Storage › Cookies › accounts.google.com</strong></>}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {step(3, de ? "Hier einfügen" : "Paste it here")}
        {/* A real form (Enter renews); 16px on phones, where iOS zooms into
            smaller fields; the busy button keeps its face — working is not
            unavailable. */}
        <form className="pl-7 flex flex-col sm:flex-row gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <input
            value={token}
            onChange={(e) => setToken(e.target.value)}
            type="password"
            placeholder="oauth2_4/…"
            spellCheck={false}
            autoComplete="off"
            aria-label={de ? "oauth_token einfügen" : "Paste the oauth_token"}
            className="flex-1 min-w-0 text-base sm:text-[12px] font-mono px-2.5 py-2 rounded-lg bg-paper-0 border border-(--hairline-card) text-ink-900 outline-none transition-[border-color,box-shadow] focus:border-(--focus-ring) focus:shadow-[0_0_0_3px_var(--focus-halo)]"
          />
          <button
            type="submit"
            disabled={busy || !ready}
            aria-busy={busy || undefined}
            className={`btn-ink btn-sm cursor-pointer shrink-0 ${busy ? "disabled:cursor-wait" : "disabled:opacity-50 disabled:cursor-not-allowed"}`}
          >
            {busy && <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />}
            {busy
              ? switching ? (de ? "Wird verbunden…" : "Connecting…") : (de ? "Wird erneuert…" : "Renewing…")
              : switching ? (de ? "Konto verbinden" : "Connect the account") : (de ? "Anmeldung erneuern" : "Renew the login")}
          </button>
        </form>
        <AnimatePresence initial={false}>
          {busy && (
            <motion.div key="busy-note" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
              <p className="pl-7 text-[11px] text-ink-400" role="status">
                {de
                  ? "Schlüssel eintauschen, Notebooks prüfen, Anmeldung im Dienst speichern — das dauert bis zu einer Minute."
                  : "Exchanging the key, checking the notebooks, storing the login in the service — up to a minute."}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* The verdict rises in (it replaced nothing and simply appeared); a new
          attempt clears it first, so each answer arrives on its own. */}
      {/* The live region stays mounted: one that mounts with its text is
          often never read out. -mt/pt cancel the column gap while it is empty. */}
      <div aria-live="polite" className="-mt-3.5">
      <AnimatePresence initial={false} mode="wait">
        {result && (
          <motion.div key={result.outcome} variants={fadeRise} initial="initial" animate="animate" exit="exit" className="pt-3.5">
            <ReloginResult de={de} switching={switching} result={result} copied={copied} onCopy={(cmd) => {
              navigator.clipboard.writeText(cmd).then(() => {
                setCopied(true);
                if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
                copiedTimer.current = window.setTimeout(() => setCopied(false), 2000);
              }).catch(() => {});
            }} />
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
}

function ReloginResult({ de, switching, result, copied, onCopy }: {
  de: boolean; switching: boolean; result: Outcome; copied: boolean; onCopy: (cmd: string) => void;
}) {
  if (result.outcome === "ok" && result.pinned) {
    // Stored, but on a revision that gets no traffic: the service was rolled back by pinning
    // its traffic, and neither another try nor the terminal push changes that — only this.
    const as = result.account ? (de ? ` als ${result.account}` : ` as ${result.account}`) : "";
    return (
      <div className="flex flex-col gap-2">
        <div className="rounded-lg border border-(--hairline-card) bg-paper-1 px-3 py-2.5 text-[12px] text-ink-900 leading-relaxed flex gap-2">
          <ExclamationTriangleIcon className="w-4 h-4 shrink-0 mt-0.5 text-(--grade-fail-text)" strokeWidth={2} />
          <span>
            {de
              ? `Angemeldet${as} — ${result.notebooks} Notebooks erreichbar, aber nur bis zum nächsten Neustart des Dienstes: Er ist auf eine ältere Version festgelegt (Rollback), und seine neue Version mit dieser Anmeldung bekommt keine Anfragen. Einmal im Terminal (Mac) freigeben, dann „Erneut prüfen“:`
              : `Signed in${as} — ${result.notebooks} notebooks reachable, but only until the service restarts: it is pinned to an older version (a rollback), and its new version with this login gets no requests. Release the pin once, in a terminal (Mac), then “Re-check”:`}
          </span>
        </div>
        <CommandBlock cmd={TO_LATEST_CMD} copied={copied} onCopy={() => onCopy(TO_LATEST_CMD)} />
      </div>
    );
  }
  if (result.outcome === "ok") {
    const n = result.notebooks;
    const as = result.account ? (de ? ` als ${result.account}` : ` as ${result.account}`) : "";
    const keep = switching
      ? (de ? "Noch einmal verbinden, damit sie bleibt." : "Connect once more to make it stick.")
      : (de ? "Zum Festschreiben unten den Terminal-Weg, Schritt 2." : "To make it stick, use the terminal path below, step 2.");
    return (
      <div className={`rounded-lg border px-3 py-2.5 text-[12px] leading-relaxed flex gap-2 ${result.persisted ? "border-(--grade-pass-border) bg-(--grade-pass-wash) text-(--grade-pass-text)" : "border-(--hairline-card) bg-paper-1 text-ink-900"}`}>
        <CheckCircleIcon className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
        <span>
          {result.persisted
            ? (de
                ? `Angemeldet${as} — ${n} Notebooks erreichbar. Die Anmeldung ist im Dienst gespeichert; seine neue Version übernimmt in etwa einer Minute.`
                : `Signed in${as} — ${n} notebooks reachable. The login is stored in the service; its new version takes over in about a minute.`)
            : (de
                ? `Angemeldet${as} — ${n} Notebooks erreichbar, aber nur bis zum nächsten Neustart des Dienstes: gespeichert wurde die Anmeldung nicht (${result.reason ?? "unbekannt"}). ${keep}`
                : `Signed in${as} — ${n} notebooks reachable, but only until the service restarts: the login was not stored (${result.reason ?? "unknown"}). ${keep}`)}
        </span>
      </div>
    );
  }
  const text = (() => {
    switch (result.outcome) {
      case "token_rejected":
        return de
          ? "Google hat den Schlüssel nicht angenommen — er gilt nur einmal und nur wenige Minuten. Schritt 1 wiederholen und frisch kopieren."
          : "Google did not accept the key — it works once and only for a few minutes. Repeat step 1 and copy a fresh one.";
      case "bad_input":
        return de
          ? "Das sieht nicht nach dem oauth_token aus — nur den Wert der Zeile kopieren, ohne Leerzeichen."
          : "That does not look like the oauth_token — copy only the row's value, without spaces.";
      case "bad_email":
        return de ? "Das sieht nicht nach einer E-Mail-Adresse aus." : "That does not look like an e-mail address.";
      case "account_mismatch":
        return de
          ? `Der Dienst gehört zu ${result.account ?? "einem anderen Google-Konto"} — bitte mit diesem Konto anmelden, oder bewusst wechseln: „Anderes Konto verbinden“.`
          : `The service belongs to ${result.account ?? "another Google account"} — please sign in with that one, or switch on purpose: “Connect another account”.`;
      case "forbidden":
        return de
          ? "Der Dienst weist diese App ab (gemeinsamer Schlüssel) — ein anderes Problem als die Anmeldung."
          : "The service refuses this app (shared key) — a different problem from the login.";
      case "unreachable":
        return de ? "Der NotebookLM-Dienst hat nicht geantwortet — gleich noch einmal versuchen." : "The NotebookLM service did not answer — try again in a moment.";
      case "wrapper_outdated":
        return switching
          ? de
            ? "Der NotebookLM-Dienst kann das Konto noch nicht wechseln. Einmalig aktualisieren — im Terminal:"
            : "The NotebookLM service cannot switch accounts yet. Update it once — in a terminal:"
          : de
            ? "Der NotebookLM-Dienst kann das noch nicht. Einmalig aktualisieren (danach nie wieder) — im Terminal:"
            : "The NotebookLM service cannot do this yet. Update it once (never again after that) — in a terminal:";
      default:
        return de
          ? `Google hat den Schlüssel angenommen, aber es entstand keine funktionierende Sitzung${"httpStatus" in result && result.httpStatus ? ` (${result.httpStatus})` : ""}. Noch einmal von Schritt 1 an.`
          : `Google took the key but no working session came of it${"httpStatus" in result && result.httpStatus ? ` (${result.httpStatus})` : ""}. Start again from step 1.`;
    }
  })();
  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-lg border border-(--grade-fail-border) bg-paper-1 px-3 py-2.5 text-[12px] text-ink-900 leading-relaxed flex gap-2">
        <ExclamationTriangleIcon className="w-4 h-4 shrink-0 mt-0.5 text-(--grade-fail-text)" strokeWidth={2} />
        <span>{text}</span>
      </div>
      {result.outcome === "wrapper_outdated" && <CommandBlock cmd={UPDATE_WRAPPER_CMD} copied={copied} onCopy={() => onCopy(UPDATE_WRAPPER_CMD)} />}
    </div>
  );
}
