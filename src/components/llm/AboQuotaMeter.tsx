"use client";
// AboQuotaMeter: the sidebar's quota meter above the identity strip (admins only) — what all subscription logins (Google, ChatGPT) the
// account runs on have left TOGETHER in the 5-hour window and in the week, each with the time until it refills. A press opens
// AboQuotaDetails. Data: useAboQuota (called by the orchestrator), the totals from gemini-cli-quota-total.ts.

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import type { AboQuotaState } from "@/hooks/useAboQuota";
import type { AboQuotaWindowTotal } from "@/lib/llm/gemini-cli-quota-total";
import { fmtPercent } from "@/lib/ui/format";
import { barWidth, span, tone, totalWords } from "./abo-quota-format";

/** md+ with the sidebar collapsed (`side-collapsed:`, src/app/globals.css): a row keeps its share and its bar. */
const FULL = "md:side-collapsed:hidden";

/** One window: its name, what is left and the time until it refills, over a bar; collapsed, the share over the bar. */
function MeterRow({ label, w, pending, now, de, language }: {
  label: string;
  w: AboQuotaWindowTotal | null;
  /** The first read is still on its way. */
  pending: boolean;
  now: number;
  de: boolean;
  language: string;
}) {
  const left = w?.left ?? null;
  const share = left === null ? (pending ? "…" : "–") : fmtPercent(left * 100, language);
  const refill = w?.nextAt ? span(w.nextAt, now, de) : null;
  return (
    <span className="block">
      <span className={`flex items-baseline justify-between gap-2 text-[11px] leading-4 ${FULL}`}>
        <span className="font-semibold text-ink-900 whitespace-nowrap">{label}</span>
        <span className="min-w-0 truncate tnum text-ink-500">
          <span className="font-semibold text-ink-900">{share}</span>
          {left !== null && ` ${de ? "frei" : "left"}`}
          {refill && (
            <>
              {" · "}
              <ArrowPathIcon className="inline w-3 h-3 -mt-px" strokeWidth={1.8} aria-hidden="true" />
              {` ${refill}`}
            </>
          )}
        </span>
      </span>
      <span className="hidden md:side-collapsed:block text-center text-[10px] leading-3 font-semibold tnum text-ink-900">{share}</span>
      <span className="block mt-1 h-1 rounded-full bg-(--hairline-card) overflow-hidden">
        {left !== null && (
          <span className={`block h-full rounded-full transition-[width] duration-[320ms] ${tone(left)}`} style={{ width: `${barWidth(left)}%` }} />
        )}
      </span>
    </span>
  );
}

export interface AboQuotaMeterProps {
  aboQuota: AboQuotaState;
  language: string;
  /** The desktop sidebar shows only its icons: the meter names itself in a tooltip. */
  sidebarCollapsed: boolean;
}

/**
 * [owner, 2026-11-26] „above my icon … always have a place there that shows my 5 hour and weekly usage limit“, the time to
 * the reset in the row itself. Two rows — „5 h“ and „Woche“ — over every login the account dispatches on, however
 * many there are (the mean, `src/lib/llm/gemini-cli-quota-total.ts › aboQuotaTotal`). Nothing renders for an account
 * without any Abo login. The sidebar body mounts twice (desktop aside, phone menu): both meters carry
 * `data-quota-meter`, and the details open beside the one that shows.
 */
export function AboQuotaMeter({ aboQuota, language, sidebarCollapsed }: AboQuotaMeterProps) {
  const de = language !== "english"; // German unless the account is English
  const { view, total, now, detailsOpen, toggleDetails } = aboQuota;
  if (view && !view.unavailable && view.logins.length === 0) return null;
  const pending = !view;
  const week = de ? "Woche" : "Week";
  const summary = `${de ? "5 Stunden" : "5 hours"}: ${totalWords(total?.session ?? null, now, de, language)} · ${week}: ${totalWords(total?.week ?? null, now, de, language)}`;
  const meter = (
    <button
      type="button"
      data-quota-meter
      onClick={toggleDetails}
      aria-expanded={detailsOpen}
      aria-controls="abo-quota-details"
      aria-label={`${de ? "Abo-Kontingent" : "Subscription quota"} — ${summary}`}
      className="mt-3 w-full px-3 py-2 md:side-collapsed:px-1.5 flex flex-col gap-2 text-left cursor-pointer press-row nav-item-idle"
    >
      <MeterRow label="5 h" w={total?.session ?? null} pending={pending} now={now} de={de} language={language} />
      <MeterRow label={week} w={total?.week ?? null} pending={pending} now={now} de={de} language={language} />
    </button>
  );
  return sidebarCollapsed ? <Tip label={summary}>{meter}</Tip> : meter;
}
