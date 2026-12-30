"use client";

import { useEffect, useRef, useState } from "react";
import type { GeminiCliLoginRowView, GeminiCliLoginsView } from "@/lib/llm/gemini-cli-logins-view";
import { Tip } from "@/components/ui/Tooltip";

/**
 * The Gemini-Abo login pool, rendered inside /admin: the owner's Google
 * accounts that new modules take turns on (src/lib/llm/gemini-cli-logins.ts),
 * grouped by the WEB-APP ACCOUNT each login is reserved for — an account with
 * logins of its own rotates over exactly those, everyone else shares the rest.
 *
 * "Konto hinzufügen" is the whole point: the server runs agy's Google login
 * itself (src/lib/llm/gemini-cli-login-flow.ts), this panel opens the URL it
 * streams back in a popup, and the ONE thing the owner does by hand is paste
 * the code Google shows afterwards — Google's callback page hands it to nobody
 * else. Tokens are write-only here as everywhere: nothing the server returns
 * ever carries one.
 *
 * SECTIONS (grep "^// §"):
 *   §1 Types and styles · §2 Manual how-to and constants · §3 The panel
 *   §4 Konto hinzufügen flow · §5 Manual fallback and row actions
 */

// §1 Types and styles
type Check = { id: string; ok: boolean; detail: string; busy?: boolean; untestable?: boolean };

type LoginPhase = "idle" | "starting" | "waiting" | "exchanging" | "done" | "failed";
type LoginState = {
  phase: LoginPhase;
  flowId?: string;
  url?: string;
  /** Epoch ms when agy stops waiting for the code (its own 60 s). */
  expiresAt?: number;
  email?: string;
  outcome?: "added" | "renewed";
  error?: string;
  popupBlocked?: boolean;
};

const INPUT =
  "w-full rounded-lg border border-(--line-soft) bg-paper-0 text-[13px] text-ink-900 px-2.5 py-1.5 focus:outline-none focus:border-(--focus-ring)";
const SELECT =
  "h-7 rounded-lg border border-(--line-soft) bg-paper-0 text-[12px] text-ink-900 px-2 focus:outline-none focus:border-(--focus-ring) max-w-[240px]";
const BUTTON =
  "h-7 px-2.5 rounded-lg border border-(--line-soft) bg-paper-0 text-[12px] font-semibold text-ink-600 hover:text-ink-900 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default";
const PRIMARY =
  "h-8 px-3.5 rounded-lg text-[13px] font-semibold bg-ink-900 text-(--paper-0) cursor-pointer disabled:opacity-60 disabled:cursor-default";
const BADGE = "shrink-0 h-5 px-2 rounded-full text-[10px] font-semibold grid place-items-center";
const DOT = { ok: "bg-(--grade-pass-text)", error: "bg-(--grade-fail-text)", unknown: "bg-ink-300" } as const;

const SOURCE = {
  token: "Token aus GEMINI_CLI_OAUTH_CREDS",
  keychain: "Schlüsselbund dieses Rechners",
  relay: "über das Relay",
} as const;

// §2 Manual how-to and constants
/** The manual fallback: mint the token on Linux yourself. A fresh HOME leaves
 *  any agy login that machine already has untouched. */
const HOWTO = `curl -fsSL https://antigravity.google/cli/install.sh | bash
export PATH="$HOME/.local/bin:$PATH"
T=$(mktemp -d)
HOME="$T" agy     # im Browser mit dem Google-Konto anmelden, danach beenden
base64 -w0 "$T/.gemini/antigravity-cli/antigravity-oauth-token"; echo`;

const POPUP_NAME = "agy-google-login";
const SHARED = "";

// §3 The panel
export default function AdminCliLoginsPanel({ initial }: { initial: GeminiCliLoginsView }) {
  const [view, setView] = useState(initial);
  const [pending, setPending] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, Check>>({});
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [replacing, setReplacing] = useState<string | null>(null);
  const [replacement, setReplacement] = useState("");
  /** "Für Konto": the app account a new login is reserved for; "" = shared. */
  const [forUserId, setForUserId] = useState<string>(SHARED);

  const [login, setLogin] = useState<LoginState>({ phase: "idle" });
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [delivering, setDelivering] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const popupRef = useRef<Window | null>(null);
  const codeInputRef = useRef<HTMLInputElement | null>(null);

  // The countdown ticks only while agy is waiting for the code.
  useEffect(() => {
    if (login.phase !== "waiting") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [login.phase]);

  useEffect(() => {
    if (login.phase === "waiting") codeInputRef.current?.focus();
  }, [login.phase]);

  /** One POST. The view in the answer replaces ours wholesale — the server is
   *  the only source of truth about the pool and whose turn it is. */
  const send = async (key: string, body: Record<string, unknown>): Promise<boolean> => {
    setPending(key);
    setError(null);
    try {
      const res = await fetch("/api/admin/cli-logins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (data.view) setView(data.view);
      if (data.check) setChecks((c) => ({ ...c, [data.check.id]: data.check }));
      if (!res.ok) {
        setError(data.error || `Fehler ${res.status}`);
        return false;
      }
      return true;
    } catch {
      setError("Keine Verbindung zum Server.");
      return false;
    } finally {
      setPending(null);
    }
  };

  // §4 Konto hinzufügen flow

  /** Opened synchronously in the click, or the browser blocks it: the URL
   *  arrives a moment later over the stream and is set on this window. */
  const openPopup = (): Window | null => {
    let w: Window | null = null;
    try {
      w = window.open("", POPUP_NAME, "popup=yes,width=520,height=800");
    } catch {
      w = null;
    }
    if (w) {
      try {
        w.document.open();
        w.document.write('<!doctype html><title>Google-Anmeldung</title><body style="font:15px system-ui;padding:32px;color:#333">Verbinde mit Google …</body>');
        w.document.close();
      } catch {
        /* a reused window that already left our origin — it gets navigated below */
      }
    }
    return w;
  };

  const handleEvent = (msg: Record<string, unknown>) => {
    switch (msg.event) {
      case "url": {
        const url = String(msg.url);
        const popup = popupRef.current;
        let opened = false;
        if (popup && !popup.closed) {
          try {
            popup.location.replace(url);
            opened = true;
          } catch {
            try { popup.location.href = url; opened = true; } catch { opened = false; }
          }
        }
        setLogin({ phase: "waiting", flowId: String(msg.flowId), url, expiresAt: Date.parse(String(msg.expiresAt)), popupBlocked: !opened });
        setNow(Date.now());
        break;
      }
      case "exchanging":
        setLogin((l) => ({ ...l, phase: "exchanging" }));
        break;
      case "done":
        setLogin({ phase: "done", email: String(msg.email), outcome: msg.outcome as LoginState["outcome"] });
        try { popupRef.current?.close(); } catch { /* already closed */ }
        popupRef.current = null;
        break;
      case "failed":
        setLogin({ phase: "failed", error: String(msg.error) });
        break;
      case "view":
        if (msg.view) setView(msg.view as GeminiCliLoginsView);
        break;
    }
  };

  const startLogin = async () => {
    setError(null);
    setCode("");
    setCodeError(null);
    const popup = openPopup();
    popupRef.current = popup;
    setLogin({ phase: "starting", popupBlocked: !popup });
    try {
      const res = await fetch("/api/admin/cli-logins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_login", forUserId: forUserId || null }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        setLogin({ phase: "failed", error: data.error || `Fehler ${res.status}` });
        try { popup?.close(); } catch { /* fine */ }
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          try {
            handleEvent(JSON.parse(line) as Record<string, unknown>);
          } catch {
            /* not one of ours */
          }
        }
      }
      // A stream that ended without a verdict: the server's row still has one.
      setLogin((l) => {
        if (l.phase === "done" || l.phase === "failed" || l.phase === "idle") return l;
        void (async () => {
          const r = await fetch("/api/admin/cli-logins", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "login_status", flowId: l.flowId }),
          });
          const data = await r.json().catch(() => ({}));
          if (data.view) setView(data.view);
          if (data.status === "done") setLogin({ phase: "done", email: data.email, outcome: "added" });
          else setLogin({ phase: "failed", error: data.error || "Die Verbindung zum Server ist abgerissen — nochmal starten." });
        })();
        return l;
      });
    } catch {
      setLogin((l) => (l.phase === "done" ? l : { phase: "failed", error: "Die Verbindung zum Server ist abgerissen — nochmal starten." }));
    }
  };

  const deliver = async (raw: string) => {
    if (login.phase !== "waiting" || !login.flowId || !raw.trim()) return;
    setDelivering(true);
    setCodeError(null);
    try {
      const res = await fetch("/api/admin/cli-logins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deliver_code", flowId: login.flowId, code: raw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCodeError(data.reason || data.error || "Der Code konnte nicht übermittelt werden.");
        if (data.status === "failed") setLogin({ phase: "failed", error: data.reason });
      } else {
        setLogin((l) => (l.phase === "waiting" ? { ...l, phase: "exchanging" } : l));
      }
    } catch {
      setCodeError("Keine Verbindung zum Server.");
    } finally {
      setDelivering(false);
    }
  };

  // §5 Manual fallback and row actions

  const add = async () => {
    if (await send("add", { action: "add", email, token, forUserId: forUserId || null })) {
      setEmail("");
      setToken("");
    }
  };

  const replace = async (id: string) => {
    if (await send(`replace:${id}`, { action: "replace_token", id, token: replacement })) {
      setReplacing(null);
      setReplacement("");
    }
  };

  const own = view.builtin;
  const ownAddress = own.email.trim().toLowerCase();

  /** A row with the server login's address is that account: deleting it keeps
   *  the .env token off too (gemini-cli-logins-store.ts › deleteGeminiCliLogin). */
  const remove = (id: string, address: string) => {
    const account = own.configured && address === ownAddress
      ? " Der Server-Login aus der .env bleibt ebenfalls aus, bis du ihn wiederherstellst."
      : "";
    if (window.confirm(`Login ${address} entfernen? Das gespeicherte Token wird gelöscht.${account}`)) {
      void send(`delete:${id}`, { action: "delete", id });
    }
  };

  const removeBuiltin = () => {
    if (window.confirm(`Server-Login ${own.email} entfernen? Er bleibt aus der Rotation, bis du ihn wiederherstellst oder das Konto über „Konto hinzufügen“ neu anmeldest.`)) {
      void send("remove_builtin", { action: "remove_builtin" });
    }
  };

  const assign = (id: string, userId: string) => {
    void send(`assign:${id}`, { action: "assign", id, userId: userId || null });
  };

  const ownOn = own.configured && !own.removed && !own.supersededBy;
  /** Removed and no row stands in: one muted line with "Wiederherstellen". */
  const ownRemovedLine = own.configured && own.removed && !view.logins.some((l) => l.email === ownAddress);
  const activeCount = (ownOn ? 1 : 0) + view.logins.filter((l) => l.enabled).length;
  const flowBusy = login.phase === "starting" || login.phase === "waiting" || login.phase === "exchanging";
  const secondsLeft = login.expiresAt ? Math.max(0, Math.ceil((login.expiresAt - now) / 1000)) : null;
  const accountLabel = (id: string | null) => (id ? view.accounts.find((a) => a.id === id)?.email ?? id : "Geteilt");
  const forAccount = view.accounts.find((a) => a.id === forUserId) ?? null;

  /** The pools as the dispatcher builds them: shared first, then one group per
   *  account that owns something. */
  const groups: { key: string; title: string; note: string | null; warn: boolean; builtin: boolean; logins: GeminiCliLoginRowView[] }[] = [];
  groups.push({
    key: "shared",
    title: "Geteilt",
    note: "für jedes freigeschaltete Konto, das keine eigenen Logins hat",
    warn: false,
    builtin: ownOn && !own.ownerUserId,
    logins: view.logins.filter((l) => !l.ownerUserId),
  });
  const ownerIds = new Set<string>(view.logins.filter((l) => l.ownerUserId).map((l) => l.ownerUserId!));
  if (ownOn && own.ownerUserId) ownerIds.add(own.ownerUserId);
  for (const account of view.accounts) {
    if (!ownerIds.has(account.id)) continue;
    groups.push({
      key: account.id,
      title: account.email,
      note: account.allowlisted
        ? "nur dieses Konto — es benutzt ausschließlich diese Logins"
        : "steht NICHT auf GEMINI_SUBSCRIPTION_EMAILS — dieses Konto erreicht das Abo erst, wenn die Adresse dort steht (Deploy)",
      warn: !account.allowlisted,
      builtin: ownOn && own.ownerUserId === account.id,
      logins: view.logins.filter((l) => l.ownerUserId === account.id),
    });
  }
  for (const id of ownerIds) {
    if (view.accounts.some((a) => a.id === id)) continue;
    groups.push({ key: id, title: id, note: "Konto existiert nicht mehr", warn: true, builtin: ownOn && own.ownerUserId === id, logins: view.logins.filter((l) => l.ownerUserId === id) });
  }

  const turnBadges = (id: string) => {
    const next = view.turns.some((t) => t.nextLoginId === id);
    const last = view.turns.some((t) => t.lastLoginId === id);
    return (
      <>
        {next && <span className={`${BADGE} bg-(--accent-wash) text-(--accent-text-strong)`}>Nächstes Modul</span>}
        {last && <span className={`${BADGE} bg-paper-2 text-ink-600`}>Letztes Modul</span>}
      </>
    );
  };

  const assignSelect = (id: string, current: string | null) => (
    <Tip describe label="Für welches Konto dieser Login reserviert ist">
    <select
      className={SELECT}
      value={current ?? SHARED}
      disabled={pending !== null}
      aria-label="Für Konto"
      onChange={(e) => assign(id, e.target.value)}
    >
      <option value={SHARED}>Geteilt</option>
      {view.accounts.map((a) => (
        <option key={a.id} value={a.id}>{a.email}{a.allowlisted ? "" : " (nicht freigeschaltet)"}</option>
      ))}
    </select>
    </Tip>
  );

  const checkButton = (id: string) => (
    <button
      type="button"
      className={BUTTON}
      disabled={pending !== null}
      onClick={() => void send(`check:${id}`, { action: "check", id })}
    >
      {pending === `check:${id}` ? "Prüft…" : "Prüfen"}
    </button>
  );

  const checkLine = (id: string) => {
    const c = checks[id];
    if (!c) return null;
    const tone = c.busy || c.untestable ? "text-ink-400" : c.ok ? "text-(--grade-pass-text)" : "text-(--grade-fail-text)";
    return (
      <p className={`text-[11px] mt-1 break-words ${tone}`}>
        {c.busy || c.untestable ? "" : c.ok ? "✓ " : "✗ "}
        {c.detail}
      </p>
    );
  };

  const outcomeLine = () => {
    if (login.phase !== "done") return null;
    const where = forAccount ? ` — reserviert für ${forAccount.email}` : " — geteilt";
    return login.outcome === "renewed"
      ? `✓ ${login.email} — Token erneuert${where}.`
      : `✓ ${login.email} hinzugefügt${where}; das nächste Modul, das an der Reihe ist, läuft darauf.`;
  };

  const builtinRow = (
    <div className="rounded-[12px] border border-(--line-soft) bg-paper-0 px-3.5 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`h-2 w-2 rounded-full ${DOT[checks[own.id] && !checks[own.id].busy && !checks[own.id].untestable ? (checks[own.id].ok ? "ok" : "error") : "unknown"]}`}
        />
        <span className="text-[13px] font-medium text-ink-900 truncate">{own.email}</span>
        <span className={`${BADGE} bg-(--grade-pass-wash) text-(--grade-pass-text)`}>Server-Login</span>
        {turnBadges(own.id)}
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {assignSelect(own.id, own.ownerUserId)}
          {checkButton(own.id)}
          <button type="button" className={BUTTON} disabled={pending !== null} onClick={removeBuiltin}>
            Entfernen
          </button>
        </span>
      </div>
      <p className="text-[11px] text-ink-400 mt-1">
        {own.source ? SOURCE[own.source] : "eingerichtet"}
        {view.tokenLoginsActive && " · erneuern: oben „Konto hinzufügen“ mit diesem Konto"}
      </p>
      {checkLine(own.id)}
    </div>
  );

  const loginRow = (l: GeminiCliLoginRowView) => (
    <div
      key={l.id}
      className={`rounded-[12px] border border-(--line-soft) bg-paper-0 px-3.5 py-2.5 ${l.enabled ? "" : "opacity-70"}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${DOT[l.health]}`} />
        <span className="text-[13px] font-medium text-ink-900 truncate">{l.email}</span>
        {!l.enabled && <span className={`${BADGE} bg-paper-2 text-ink-600`}>Pausiert</span>}
        {turnBadges(l.id)}
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {assignSelect(l.id, l.ownerUserId)}
          {checkButton(l.id)}
          <button
            type="button"
            className={BUTTON}
            disabled={pending !== null}
            onClick={() => void send(`enable:${l.id}`, { action: "set_enabled", id: l.id, enabled: !l.enabled })}
          >
            {l.enabled ? "Pausieren" : "Aktivieren"}
          </button>
          <button
            type="button"
            className={BUTTON}
            disabled={pending !== null}
            onClick={() => {
              setReplacing(replacing === l.id ? null : l.id);
              setReplacement("");
            }}
          >
            Token manuell ersetzen
          </button>
          <button type="button" className={BUTTON} disabled={pending !== null} onClick={() => remove(l.id, l.email)}>
            Entfernen
          </button>
        </span>
      </div>
      <p className="text-[11px] text-ink-400 mt-1">
        {l.id === own.supersededBy && "ersetzt den Server-Login · "}hinzugefügt {l.added}
        {l.lastUsed && <> · zuletzt benutzt {l.lastUsed}</>}
        {l.lastOk && <> · zuletzt OK {l.lastOk}</>}
      </p>
      {l.health === "error" && l.lastError && (
        <p className="text-[11px] text-(--grade-fail-text) mt-0.5 break-words">
          Fehler {l.lastErrorAt}: {l.lastError}
        </p>
      )}
      {checkLine(l.id)}
      {replacing === l.id && (
        <div className="mt-2 space-y-1.5">
          <textarea
            className={`${INPUT} font-mono text-[12px] min-h-[64px]`}
            placeholder="Neues Token — base64 oder roh"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className={PRIMARY}
              disabled={pending !== null || !replacement.trim()}
              onClick={() => void replace(l.id)}
            >
              {pending === `replace:${l.id}` ? "Speichert…" : "Token speichern"}
            </button>
            <button type="button" className={BUTTON} onClick={() => setReplacing(null)}>
              Abbrechen
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <p className="text-[12px] text-ink-600 leading-relaxed max-w-3xl">
        Jedes neue Modul nimmt den nächsten aktiven Login seines Pools: Modul 1 den ersten, Modul 2 den nächsten, dann
        wieder von vorn. Ein App-Konto mit eigenen Logins benutzt ausschließlich diese — nie die geteilten, nie den
        Server-Login, außer er ist ihm zugeordnet. Bewertungen und Abendkapitel starten auf dem Login mit
        den wenigsten laufenden Aufrufen (Gleichstand: wer als Nächstes dran ist), ohne die Reihenfolge zu verschieben.
        Scheitert ein Login schnell (Limit erreicht, Token abgelaufen), übernimmt sofort der nächste desselben Pools — der
        gescheiterte setzt dann 5 Minuten aus; mit einem zweiten Login im Pool bei „Resets in …“ bis dahin + 2 Minuten,
        bei leerem Kontingent oder Guthaben ohne Zeitangabe 30 Minuten. Pausieren und wieder Aktivieren, „Token manuell
        ersetzen“ oder „Wiederherstellen“ beendet das.
      </p>

      {error && <p className="text-[12px] rounded-lg px-3 py-2 bg-(--grade-fail-wash) text-(--grade-fail-text)">{error}</p>}
      {view.unavailable && (
        <p className="text-[12px] rounded-lg px-3 py-2 bg-(--grade-fail-wash) text-(--grade-fail-text) break-words">
          Logins nicht lesbar ({view.unavailable}) — ist die Migration schon auf dieser Datenbank?
        </p>
      )}
      {!view.tokenLoginsActive && (
        <p className="text-[12px] rounded-lg px-3 py-2 bg-paper-2 text-ink-600">
          Diese Instanz benutzt hinzugefügte Logins nicht und kann auch keine anlegen: agy meldet sich auf macOS nur über
          den Schlüsselbund an. Zuordnen, Pausieren und Entfernen geht hier trotzdem — hinzugefügt und abgewechselt wird
          auf dem Server.
        </p>
      )}

      {/* Konto hinzufügen — the guided login */}
      <div className="rounded-[12px] border border-(--accent-border) bg-paper-1 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={PRIMARY}
            disabled={flowBusy || !view.tokenLoginsActive || pending !== null}
            onClick={() => void startLogin()}
          >
            {login.phase === "starting" ? "Startet…" : flowBusy ? "Anmeldung läuft…" : "Konto hinzufügen"}
          </button>
          <label className="flex items-center gap-1.5 text-[12px] text-ink-600">
            <span className="whitespace-nowrap">für</span>
            <select className={SELECT} value={forUserId} disabled={flowBusy} onChange={(e) => setForUserId(e.target.value)}>
              <option value={SHARED}>alle freigeschalteten Konten (geteilt)</option>
              {view.accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.email}{a.allowlisted ? "" : " (nicht freigeschaltet)"}</option>
              ))}
            </select>
          </label>
          <span className="text-[12px] text-ink-600">
            Mit dem Google-Konto anmelden — das Token holt sich der Server selbst. Ein schon hinterlegtes Konto bekommt
            so ein frisches Token und wandert zum gewählten Konto.
          </span>
        </div>
        {forAccount && !forAccount.allowlisted && (
          <p className="text-[11.5px] text-(--grade-fail-text)">
            {forAccount.email} steht nicht auf GEMINI_SUBSCRIPTION_EMAILS — der Login wird gespeichert, aber das Konto
            erreicht das Abo erst, wenn die Adresse dort steht (Deploy).
          </p>
        )}

        {(login.phase === "waiting" || login.phase === "exchanging" || login.phase === "starting") && (
          <ol className="text-[12.5px] text-ink-900 space-y-1.5 list-decimal pl-5">
            <li>
              Im Fenster mit dem Google-Konto anmelden.
              {login.popupBlocked && login.url && (
                <>
                  {" "}
                  Das Fenster wurde blockiert —{" "}
                  <a href={login.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                    Google-Anmeldung hier öffnen
                  </a>
                  .
                </>
              )}
              {login.phase === "starting" && <span className="text-ink-400"> (Verbinde mit Google …)</span>}
            </li>
            <li>Auf der Seite danach „Copy to Clipboard“ drücken.</li>
            <li>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <input
                  ref={codeInputRef}
                  className={`${INPUT} max-w-md font-mono text-[12px]`}
                  placeholder="Code hier einfügen"
                  value={code}
                  disabled={login.phase !== "waiting" || delivering}
                  onChange={(e) => setCode(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData("text");
                    if (pasted.trim()) {
                      e.preventDefault();
                      setCode(pasted.trim());
                      void deliver(pasted);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void deliver(code);
                  }}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className={BUTTON}
                  disabled={login.phase !== "waiting" || delivering || !code.trim()}
                  onClick={() => void deliver(code)}
                >
                  {delivering ? "Sende…" : "Fertig"}
                </button>
                {login.phase === "waiting" && secondsLeft !== null && (
                  <span className={`text-[11px] tnum ${secondsLeft <= 15 ? "text-(--grade-fail-text)" : "text-ink-400"}`}>
                    noch {secondsLeft} s — so lange wartet agy auf den Code
                  </span>
                )}
                {login.phase === "exchanging" && <span className="text-[11px] text-ink-600">Code erhalten — Google tauscht ihn gegen das Token…</span>}
              </div>
              {codeError && <p className="text-[11px] text-(--grade-fail-text) mt-1">{codeError}</p>}
            </li>
          </ol>
        )}

        {login.phase === "done" && (
          <p className="text-[12.5px] text-(--grade-pass-text)">{outcomeLine()}</p>
        )}
        {login.phase === "failed" && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[12.5px] text-(--grade-fail-text) break-words">✗ {login.error}</p>
            <button type="button" className={BUTTON} onClick={() => void startLogin()} disabled={!view.tokenLoginsActive}>
              Nochmal
            </button>
          </div>
        )}
      </div>

      {/* The pools — shared first, then one group per account that owns logins */}
      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g.key} className="space-y-1.5">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-1">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-600">{g.title}</span>
              {g.note && <span className={`text-[11px] ${g.warn ? "text-(--grade-fail-text)" : "text-ink-400"}`}>{g.note}</span>}
            </div>
            {g.builtin && builtinRow}
            {g.logins.map(loginRow)}
            {!g.builtin && g.logins.length === 0 && (
              <p className="text-[11px] text-ink-400 px-1">
                {own.configured
                  ? "Nichts geteilt — ein Konto ohne eigene Logins erreicht das Abo hier nicht."
                  : "Kein Server-Login eingerichtet (GEMINI_CLI_OAUTH_CREDS) und nichts geteilt."}
              </p>
            )}
          </div>
        ))}
        {ownRemovedLine && (
          <div className="flex flex-wrap items-center gap-2 px-1">
            <span className="text-[11px] text-ink-400">Server-Login {own.email} (aus der .env) entfernt</span>
            <button
              type="button"
              className={BUTTON}
              disabled={pending !== null}
              onClick={() => void send("restore_builtin", { action: "restore_builtin" })}
            >
              {pending === "restore_builtin" ? "Stellt her…" : "Wiederherstellen"}
            </button>
          </div>
        )}
        {!view.unavailable && activeCount === 1 && (
          <p className="text-[11px] text-ink-400 px-1">Nur ein aktiver Login — es gibt noch nichts abzuwechseln.</p>
        )}
      </div>

      <details className="rounded-[12px] border border-(--line-soft) bg-paper-1 p-3.5 text-[12px] text-ink-600">
        <summary className="cursor-pointer font-semibold text-ink-900">Manuell: Token selbst einfügen (Notweg)</summary>
        <div className="mt-2.5 space-y-2.5">
          <p className="leading-relaxed">
            Nur nötig, wenn „Konto hinzufügen“ oben nicht geht. Das Token muss unter Linux entstehen — die Google Cloud
            Shell reicht; der frische <code>HOME</code> lässt einen dort schon vorhandenen agy-Login unberührt. Der Login
            landet beim oben gewählten Konto ({accountLabel(forUserId || null)}).
          </p>
          <pre className="overflow-x-auto rounded-lg bg-paper-2 px-3 py-2 text-[11.5px] leading-relaxed">{HOWTO}</pre>
          <input
            type="email"
            className={INPUT}
            placeholder="konto@gmail.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="off"
          />
          <textarea
            className={`${INPUT} font-mono text-[12px] min-h-[76px]`}
            placeholder="Inhalt von antigravity-oauth-token — base64 (Befehl oben) oder roh"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={PRIMARY}
              disabled={pending !== null || !email.trim() || !token.trim()}
              onClick={() => void add()}
            >
              {pending === "add" ? "Speichert…" : "Token hinzufügen"}
            </button>
            <span className="text-[11px] text-ink-400">
              Wird verschlüsselt gespeichert und nie wieder angezeigt. Der macOS-Schlüsselbund und{" "}
              <code>~/.gemini/oauth_creds.json</code> sind die falschen Dateien und werden abgelehnt.
            </span>
          </div>
        </div>
      </details>
    </div>
  );
}
