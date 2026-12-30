"use client";
// NotebookLmStatus: health of the NotebookLM wrapper, shown beside his NotebookLM switch.

import { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { accordion } from "@/lib/ui/motion";
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  ArrowPathIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/outline";
import { NotebookLmAccount, type NlmOwnerInfo } from "@/components/notebooklm/NotebookLmAccount";

/**
 * Health of the NotebookLM wrapper, shown beside his NotebookLM switch.
 *
 * The wrapper drives a private Google session whose cookie expires every few
 * weeks. Until this existed the only symptom was podcasts quietly not being
 * created — `createNotebook()` throws, quiz-generator logs and continues, the
 * item saves with a null notebook URL and the upload still reports success.
 * A cookie that expired on 31 July went unnoticed until 6 August.
 *
 * Re-auth needs one interactive Google sign-in. Since 2026-09-23 the owner does
 * it from here, and since 2026-10-28 from the account card (NotebookLmAccount:
 * the Google account, the wrapper's library version, renew or switch at any
 * time); the terminal commands stay there as the fallback.
 *
 * The card is admin-only, and only for the operator's service. Every granted
 * user sees the STATE — a podcast that will not arrive is their business — but
 * the repair needs GCP access, and showing a `gcloud` invocation to someone who
 * cannot run it reads as their fault rather than the operator's.
 */

type StatusCode = "ok" | "auth_expired" | "forbidden" | "unreachable" | "unconfigured" | "error";

/**
 * Bring-your-own wrapper. Default (nothing entered) = the operator's service,
 * which is what every account ran on before this existed. Enter a URL and this
 * account's podcasts are created in YOUR NotebookLM instead.
 *
 * The key is write-only: the server never returns it, so this only ever knows
 * WHETHER one is stored. Re-saving without typing a key clears it, which is
 * why the field says so rather than showing a fake masked value that would
 * make an accidental clear look like a no-op.
 */
function OwnWrapper({ de, own, hasKey, url, onSaved }: {
  de: boolean;
  own: boolean;
  hasKey: boolean;
  url: string | null;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [draftUrl, setDraftUrl] = useState(url ?? "");
  const [draftKey, setDraftKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (clear = false) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_notebooklm_endpoint",
          notebookLmUrl: clear ? "" : draftUrl,
          notebookLmKey: clear ? "" : draftKey,
        }),
      });
      if (!res.ok) {
        const d: { error?: string } = await res.json().catch(() => ({}));
        throw new Error(d.error || String(res.status));
      }
      if (clear) { setDraftUrl(""); setDraftKey(""); setOpen(false); }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 pt-3 border-t border-(--hairline-card)">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-600 hover:text-ink-900 transition-colors cursor-pointer"
      >
        <ChevronDownIcon className={`w-3 h-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`} strokeWidth={2.2} />
        {own
          ? de ? "Eigener NotebookLM-Dienst · aktiv" : "Your own NotebookLM service · active"
          : de ? "Eigenen NotebookLM-Dienst verwenden" : "Use your own NotebookLM service"}
      </button>

      {!open && own && (
        <p className="text-[11px] text-ink-400 mt-1 truncate">{url}</p>
      )}

      <AnimatePresence initial={false}>
      {open && (
        <motion.div key="own" variants={accordion} initial="initial" animate="animate" exit="exit" className="-mx-1 px-1" style={{ overflow: "hidden" }}>
        <div className="pt-2.5 flex flex-col gap-2">
          <p className="text-[11px] text-ink-600 leading-relaxed">
            {de
              ? "Ohne Eintrag laufen deine Notebooks und Videos über den Dienst des Betreibers. Trägst du hier deinen eigenen ein, entstehen sie in DEINEM NotebookLM-Konto. Die Anleitung dazu steht unter /setup."
              : "With nothing entered, your notebooks and videos run on the operator's service. Enter your own and they are created in YOUR NotebookLM account instead. /setup walks through building one."}
          </p>
          <input
            value={draftUrl}
            onChange={(e) => setDraftUrl(e.target.value)}
            placeholder="https://notebooklm-api-….run.app"
            spellCheck={false}
            autoComplete="off"
            className="input-inset w-full text-[12px] font-mono px-2.5 py-2 !rounded-lg"
          />
          <input
            value={draftKey}
            onChange={(e) => setDraftKey(e.target.value)}
            type="password"
            placeholder={hasKey
              ? (de ? "Schlüssel gespeichert — zum Ersetzen neu eingeben" : "Key stored — retype to replace")
              : (de ? "Schlüssel (optional)" : "Key (optional)")}
            spellCheck={false}
            autoComplete="off"
            className="input-inset w-full text-[12px] font-mono px-2.5 py-2 !rounded-lg"
          />
          {hasKey && (
            <p className="text-[10.5px] text-ink-400 leading-snug">
              {de
                ? "Der gespeicherte Schlüssel wird nie zurückgeschickt. Speicherst du mit leerem Feld, wird er gelöscht."
                : "The stored key is never sent back. Saving with the field empty deletes it."}
            </p>
          )}
          {error && <p className="text-[11px] text-(--grade-fail-text)">{error}</p>}
          <div className="flex items-center gap-2">
            <button
              onClick={() => save(false)}
              disabled={busy}
              className="text-[11px] font-semibold px-3 py-1.5 rounded-lg bg-(--accent-wash) border border-(--accent-border-soft) text-(--accent-text-strong) cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              {de ? "Speichern" : "Save"}
            </button>
            {own && (
              <button
                onClick={() => save(true)}
                disabled={busy}
                className="text-[11px] font-semibold px-3 py-1.5 rounded-lg border border-(--hairline-card) text-ink-600 hover:bg-paper-2 cursor-pointer disabled:opacity-60"
              >
                {de ? "Zurück zum Betreiber-Dienst" : "Back to the operator's service"}
              </button>
            )}
          </div>
        </div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}

export default function NotebookLmStatus({
  language,
  isAdmin,
}: {
  language: string;
  isAdmin: boolean;
}) {
  const de = language === "german";
  const [status, setStatus] = useState<StatusCode | null>(null);
  const [own, setOwn] = useState(false);
  const [ownUrl, setOwnUrl] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const [owner, setOwner] = useState<NlmOwnerInfo | null>(null);
  const [checking, setChecking] = useState(true);

  const probe = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/notebooklm/status");
      if (!res.ok) throw new Error(String(res.status));
      // The owner's fields come only to admins on the operator's service (api/notebooklm/status).
      const data: { status: StatusCode; own?: boolean; url?: string | null; hasKey?: boolean } & Partial<NlmOwnerInfo> = await res.json();
      setStatus(data.status);
      setOwn(!!data.own);
      setOwnUrl(data.url ?? null);
      setHasKey(!!data.hasKey);
      setOwner({
        account: data.account ?? null,
        ...(typeof data.accountGuess === "string" ? { accountGuess: data.accountGuess } : {}),
        ...(typeof data.libraryLatest === "string"
          ? { library: data.library ?? null, libraryLatest: data.libraryLatest, outdated: data.outdated !== false }
          : {}),
        canSwitch: data.canSwitch === true,
        ...(typeof data.notebooks === "number" ? { notebooks: data.notebooks } : {}),
      });
    } catch {
      // A failed probe is not the same as a failed wrapper — say nothing
      // rather than accuse the wrapper of being down.
      setStatus(null);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => { probe(); }, [probe]);

  const ok = status === "ok";
  const broken = status !== null && !ok;
  // Only the FIRST check has nothing to show yet. A re-check keeps the last
  // verdict in the pill (it flashed red → grey "Prüfe…" → red and dragged the
  // button sideways) and shows its progress in the button instead.
  const firstCheck = checking && status === null;

  const label = firstCheck
    ? de ? "Prüfe…" : "Checking…"
    : status === "ok" ? de ? "Verbunden" : "Connected"
    : status === "auth_expired" ? de ? "Anmeldung abgelaufen" : "Login expired"
    : status === "forbidden" ? de ? "Schlüssel abgelehnt" : "Key rejected"
    : status === "unreachable" ? de ? "Nicht erreichbar" : "Unreachable"
    : status === "unconfigured" ? de ? "Nicht eingerichtet" : "Not configured"
    : status === "error" ? de ? "Fehler" : "Error"
    : de ? "Unbekannt" : "Unknown";

  return (
    <div className="mt-3">
      {/* Pill + recheck */}
      <div className="flex items-center gap-2 flex-wrap">
        <span
          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-[5px] rounded-lg border ${
            status === null
              ? "border-(--hairline-card) bg-paper-2 text-ink-400"
              : ok
              ? "border-(--grade-pass-border) bg-(--grade-pass-wash) text-(--grade-pass-text)"
              : "border-(--grade-fail-border) bg-(--grade-fail-wash) text-(--grade-fail-text)"
          }`}
        >
          {firstCheck ? (
            <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
          ) : ok ? (
            <CheckCircleIcon className="w-3.5 h-3.5" strokeWidth={2} />
          ) : (
            <ExclamationTriangleIcon className="w-3.5 h-3.5" strokeWidth={2} />
          )}
          {label}
        </span>

        <button
          onClick={probe}
          disabled={checking}
          aria-busy={checking || undefined}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-[5px] rounded-lg border border-(--hairline-card) bg-paper-1 hover:bg-paper-2 text-ink-600 transition-colors cursor-pointer disabled:cursor-wait"
        >
          <ArrowPathIcon className={`w-3 h-3 ${checking ? "animate-spin" : ""}`} strokeWidth={2} />
          {de ? "Erneut prüfen" : "Re-check"}
        </button>
      </div>

      {/* What is wrong, and (for the owner) how to fix it */}
      {broken && (
        <div className="mt-3 rounded-xl border border-(--grade-fail-border) bg-(--grade-fail-wash) px-3.5 py-3">
          <p className="text-[12.5px] text-ink-900 leading-relaxed">
            {status === "auth_expired"
              ? de
                ? "Die Google-Sitzung des NotebookLM-Dienstes ist abgelaufen. Regieanweisungen werden weiter geschrieben — aber es wird kein Notebook mehr angelegt, bis die Anmeldung erneuert ist."
                : "The NotebookLM service's Google session has expired. Director's briefs are still written — but no notebook is created until the login is renewed."
              : status === "forbidden"
              ? de
                ? "Der NotebookLM-Dienst weist diese App ab. Der gemeinsame Schlüssel stimmt nicht — das ist etwas anderes als eine abgelaufene Google-Anmeldung."
                : "The NotebookLM service is refusing this app. The shared key does not match — a different problem from an expired Google login."
              : status === "unconfigured"
              ? de
                ? "Für diese Umgebung ist kein NotebookLM-Dienst hinterlegt."
                : "No NotebookLM service is configured for this environment."
              : de
                ? "Der NotebookLM-Dienst antwortet nicht. Regieanweisungen entstehen weiterhin; Notebooks werden erst wieder angelegt, wenn er erreichbar ist."
                : "The NotebookLM service is not responding. Briefs are still produced; notebooks resume once it is reachable."}
          </p>

          {isAdmin && !own && status === "forbidden" && (
            <p className="mt-3 pt-3 border-t border-(--grade-fail-border) text-[11px] text-ink-600 leading-relaxed">
              {de
                ? "NOTEBOOKLM_API_KEY in dieser App und NOTEBOOKLM_REST_API_KEY im Dienst müssen denselben Wert haben."
                : "NOTEBOOKLM_API_KEY here and NOTEBOOKLM_REST_API_KEY on the service must hold the same value."}
            </p>
          )}
        </div>
      )}

      {/* The owner's account card: the Google account, the library version, renew or
          switch — whenever the operator's service gave an answer of any kind. */}
      {isAdmin && !own && status !== null && status !== "unconfigured" && owner && (
        <NotebookLmAccount de={de} status={status} info={owner} onRenewed={probe} />
      )}

      <OwnWrapper de={de} own={own} hasKey={hasKey} url={ownUrl} onSaved={probe} />
    </div>
  );
}
