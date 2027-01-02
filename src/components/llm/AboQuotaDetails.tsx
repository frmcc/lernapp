"use client";
// AboQuotaDetails: what a press on the sidebar's quota meter opens — both totals with when they refill, then every login
// of the account with its own 5-hour and weekly share and reset. One floating panel beside the meter that shows; it
// closes on a press outside and on Escape (src/hooks/useEscapeCascade.ts › closeTopmostOverlay via quotaEscape).

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import type { AboQuotaState } from "@/hooks/useAboQuota";
import type { AboQuotaLoginShares, AboQuotaShare, AboQuotaWindowTotal } from "@/lib/llm/gemini-cli-quota-total";
import { EASE_OUT } from "@/lib/ui/motion";
import { barWidth, leftWords, tone, until, when } from "./abo-quota-format";

/** The panel's distance from the sidebar's edge (or the meter), and from the window's. */
const GAP_PX = 10;
const EDGE_PX = 8;
/** A read older than this is named with its time (the server reads anew every ten minutes; a busy login keeps its last). */
const STALE_MS = 20 * 60_000;

/** Puts the panel beside the meter that shows (`data-quota-meter`; the hidden shell's meter has no width): right of the
 *  desktop sidebar with the bottom edges level, or — in the phone menu, where nothing is beside it — above the meter. */
function place(panel: HTMLElement): void {
  const meter = [...document.querySelectorAll<HTMLElement>("[data-quota-meter]")].find((el) => el.getBoundingClientRect().width > 0);
  if (!meter) {
    panel.style.visibility = "hidden";
    return;
  }
  const r = meter.getBoundingClientRect();
  const width = panel.offsetWidth;
  const beside = (meter.closest("aside")?.getBoundingClientRect().right ?? r.right) + GAP_PX;
  const fits = beside + width + EDGE_PX <= window.innerWidth;
  const left = fits ? beside : Math.max(EDGE_PX, Math.min(r.left, window.innerWidth - width - EDGE_PX));
  const bottom = fits ? Math.max(EDGE_PX, window.innerHeight - r.bottom) : window.innerHeight - r.top + GAP_PX;
  panel.style.left = `${left}px`;
  panel.style.bottom = `${bottom}px`;
  panel.style.maxHeight = `${Math.max(160, window.innerHeight - bottom - EDGE_PX)}px`;
  panel.style.visibility = "visible";
}

/** When a total refills: one time while a single login refills, else the next login and the last. */
function refillLine(w: AboQuotaWindowTotal, now: number, de: boolean): string | null {
  if (w.left === null) return de ? "Noch kein Wert gelesen." : "No value read yet.";
  if (!w.nextAt || !w.fullAt) return w.left >= 1 ? (de ? "Voll." : "Full.") : null;
  if (w.nextAt === w.fullAt) return `${de ? "Wieder voll" : "Full again"} ${until(w.nextAt, now, de)} · ${when(w.nextAt, de)}`;
  return de
    ? `Nächstes Konto voll ${until(w.nextAt, now, de)} · alle ${until(w.fullAt, now, de)} (${when(w.fullAt, de)})`
    : `Next account full ${until(w.nextAt, now, de)} · all ${until(w.fullAt, now, de)} (${when(w.fullAt, de)})`;
}

/** All logins together in one window: what is left, a bar, when it refills. */
function WindowTotal({ title, w, now, de, language }: { title: string; w: AboQuotaWindowTotal; now: number; de: boolean; language: string }) {
  const line = refillLine(w, now, de);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-semibold text-ink-900">{title}</span>
        <span className="text-[13px] text-ink-900 tnum">{w.left === null ? "–" : leftWords(w.left, de, language)}</span>
      </div>
      <div
        className="mt-1.5 h-[5px] rounded-full bg-paper-2 overflow-hidden"
        role="meter" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((w.left ?? 0) * 100)}
      >
        {w.left !== null && <div className={`h-full rounded-full ${tone(w.left)}`} style={{ width: `${barWidth(w.left)}%` }} />}
      </div>
      {line && <p className="text-[12px] text-ink-600 mt-1.5 tnum">{line}</p>}
    </div>
  );
}

/** One login's share in one window: „73 % frei · voll in 2 h 32 min (Do., 06:34)“. */
function ShareLine({ label, share, now, de, language }: { label: string; share: AboQuotaShare | null; now: number; de: boolean; language: string }) {
  const refill = share?.resetAt ? `${de ? "voll" : "full"} ${until(share.resetAt, now, de)} (${when(share.resetAt, de)})` : null;
  return (
    <>
      <span className="text-ink-500">{label}</span>
      <span className="text-ink-900 tnum">{share ? [leftWords(share.left, de, language), refill].filter(Boolean).join(" · ") : "–"}</span>
    </>
  );
}

/** What is odd about a login's read, or why it has none; null when its two shares say it all. */
function loginNote(s: AboQuotaLoginShares, now: number, de: boolean): string | null {
  const l = s.login;
  if (l.untestable) return l.untestable;
  if (l.quota?.error) return `✕ ${l.quota.error}`;
  if (!l.quota) return l.busy ? (de ? "Gerade belegt — noch nichts gelesen." : "Busy right now — nothing read yet.") : de ? "Noch nicht gelesen." : "Not read yet.";
  if (!s.session && !s.week) return de ? "Kein 5-Stunden- oder Wochenwert gelesen." : "No 5-hour or weekly value read.";
  if (s.weekOut) return de ? "Woche aufgebraucht: zählt bis zu ihrem Reset nicht für die 5 Stunden." : "Week used up: does not count towards the 5 hours until it resets.";
  if (now - Date.parse(l.quota.at) > STALE_MS) return `${l.busy ? (de ? "Gerade belegt — " : "Busy right now — ") : ""}${de ? "Stand" : "as of"} ${when(l.quota.at, de)}`;
  return null;
}

function LoginRow({ s, name, now, de, language }: { s: AboQuotaLoginShares; name: string; now: number; de: boolean; language: string }) {
  const note = loginNote(s, now, de);
  const benched = s.login.benchedUntil && Date.parse(s.login.benchedUntil) > now ? s.login.benchedUntil : null;
  return (
    <div className="py-2.5 first:pt-0 last:pb-0 border-t first:border-t-0 border-(--hairline)">
      <div className="text-[12px] font-semibold text-ink-900 break-all">{name}</div>
      {(s.session || s.week) && (
        <div className="mt-1 grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[12px]">
          <ShareLine label="5 h" share={s.session} now={now} de={de} language={language} />
          <ShareLine label={de ? "Woche" : "Week"} share={s.week} now={now} de={de} language={language} />
        </div>
      )}
      {note && <p className="text-[12px] text-ink-500 mt-1 break-words">{note}</p>}
      {benched && <p className="text-[12px] text-(--grade-fail-text) mt-1">{de ? `Setzt aus bis ${when(benched, de)}` : `Sitting out until ${when(benched, de)}`}</p>}
    </div>
  );
}

export interface AboQuotaDetailsProps {
  aboQuota: AboQuotaState;
  language: string;
  /** Settings › Darstellung „Namen in der Seitenleiste zeigen“: off, the logins are numbered, no address on screen. */
  showName: boolean;
}

/**
 * [owner, 2026-11-26] „I can click on it to see when it resets“. The meter's two totals in full — what is left, when
 * the next login and when all of them are full again — then each login of the account with its own shares and resets,
 * and whatever is odd about its read (busy, an error, a week used up). `src/components/shell/AppSidebar.tsx` mounts it
 * once, outside both sidebar shells, while `aboQuota.detailsOpen`.
 */
export function AboQuotaDetails({ aboQuota, language, showName }: AboQuotaDetailsProps) {
  const de = language !== "english"; // German unless the account is English
  const { view, total, loading, failed, now, refresh, closeDetails } = aboQuota;
  const panelRef = useRef<HTMLDivElement | null>(null);

  // A press outside the panel and outside a meter (whose own press toggles) closes; a resized window moves the panel.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target && (panelRef.current?.contains(target) || target.closest("[data-quota-meter]"))) return;
      closeDetails();
    };
    const onResize = () => {
      if (panelRef.current) place(panelRef.current);
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", onResize);
    };
  }, [closeDetails]);

  const count = total?.logins.length ?? 0;
  const others = total?.others ?? 0;
  // With both subscriptions in use a row says whose quota it is: the same address can stand for a Google and a ChatGPT account.
  const mixed = !!total?.logins.some((s) => s.login.provider === "chatgpt") && total.logins.some((s) => !s.login.provider);
  const nameOf = (s: AboQuotaLoginShares, i: number) =>
    `${mixed ? `${s.login.provider === "chatgpt" ? "ChatGPT" : "Google"} · ` : ""}${showName ? s.login.email : `${de ? "Konto" : "Account"} ${i + 1}`}`;
  return (
    <motion.div
      ref={(el) => {
        panelRef.current = el;
        if (el) place(el);
      }}
      id="abo-quota-details"
      role="group"
      aria-label={de ? "Abo-Kontingent im Einzelnen" : "Subscription quota in detail"}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: EASE_OUT }}
      className="print:hidden fixed z-[60] w-[320px] max-w-[calc(100vw-16px)] overflow-y-auto custom-scrollbar rounded-[18px] bg-paper-1 border border-hairline-card shadow-(--shadow-e3) p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="caps-label">{de ? "Abo-Kontingent" : "Subscription quota"}</h2>
          {total && (
            <p className="text-[12px] text-ink-500 mt-1">
              {count === 1 ? (de ? "Ein Konto" : "One account") : de ? `${count} Konten zusammen` : `${count} accounts together`}
              {others > 0 && (de ? ` · ${others} nicht mitgezählt (pausiert oder gerade nicht benutzt)` : ` · ${others} not counted (paused or not in use)`)}
            </p>
          )}
        </div>
        <Tip label={de ? "Jetzt neu lesen" : "Read again now"}>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="w-8 h-8 -m-1 shrink-0 flex items-center justify-center rounded-[10px] text-ink-400 hover:text-ink-900 hover:bg-paper-2 transition-colors cursor-pointer disabled:cursor-wait"
          >
            <ArrowPathIcon className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} strokeWidth={1.8} />
          </button>
        </Tip>
      </div>
      {failed && <p className="text-[12px] text-(--grade-fail-text) mt-3">{de ? "Konnte nicht geladen werden — gleich nochmal versuchen." : "Could not be loaded — try again in a moment."}</p>}
      {view?.unavailable && <p className="text-[12px] text-(--grade-fail-text) mt-3 break-words">{de ? "Logins nicht lesbar" : "Logins unreadable"}: {view.unavailable}</p>}
      {!total && loading && <p className="text-[12px] text-ink-500 mt-3">{de ? "Liest die Kontingente …" : "Reading the quotas …"}</p>}
      {total && count === 0 && !view?.unavailable && (
        <p className="text-[12px] text-ink-500 mt-3">{de ? "Kein Abo-Konto, das die App gerade benutzt." : "No subscription account the app uses right now."}</p>
      )}
      {total && count > 0 && (
        <>
          <div className="mt-4 space-y-4">
            <WindowTotal title={de ? "5 Stunden" : "5 hours"} w={total.session} now={now} de={de} language={language} />
            <WindowTotal title={de ? "Woche" : "Week"} w={total.week} now={now} de={de} language={language} />
          </div>
          <div className="mt-4 pt-3.5 border-t border-(--hairline)">
            {total.logins.map((s, i) => (
              <LoginRow key={s.login.id} s={s} name={nameOf(s, i)} now={now} de={de} language={language} />
            ))}
          </div>
        </>
      )}
    </motion.div>
  );
}
