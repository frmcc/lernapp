"use client";
// CalendarSyncModal: the calendar sync sheet — subscribe in Apple or Google Calendar, the optional done calendar, the one-time .ics download.

import { CalendarDaysIcon, DocumentTextIcon, DocumentDuplicateIcon, CheckIcon, XMarkIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import type { useToasts } from "@/components/ui/Toast";
import { Tip } from "@/components/ui/Tooltip";
import ModalDialog from "@/components/ui/ModalDialog";
import type { UseCalendarFeedResult } from "@/hooks/useCalendarFeed";

export interface CalendarSyncModalProps {
  language: string;
  setShowCalendarModal: UseCalendarFeedResult["setShowCalendarModal"];
  calendarLinkToken: UseCalendarFeedResult["calendarLinkToken"];
  calTokenAnd: UseCalendarFeedResult["calTokenAnd"];
  addToast: ReturnType<typeof useToasts>["addToast"];
  setCalendarUrlCopied: UseCalendarFeedResult["setCalendarUrlCopied"];
  calendarUrlCopied: UseCalendarFeedResult["calendarUrlCopied"];
  calTokenOnly: UseCalendarFeedResult["calTokenOnly"];
}

/** The "Kopiert" hold, cleared on every new copy: a second click 1.5s after
 *  the first used to be cut short by the first click's timer. */
let copiedTimer: number | undefined;

export function CalendarSyncModal({
  language, setShowCalendarModal, calendarLinkToken, calTokenAnd, addToast, setCalendarUrlCopied, calendarUrlCopied,
  calTokenOnly,
}: CalendarSyncModalProps) {
  return (
    <ModalDialog
      labelledBy="calendar-modal-title"
      className="card-glass p-6 md:p-8 max-w-[560px] w-full border border-(--line-soft) max-h-[85dvh] overflow-y-auto overscroll-contain custom-scrollbar"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between mb-2">
        <h3 id="calendar-modal-title" className="font-display text-xl text-ink-900 tracking-[-0.015em]" style={{ fontWeight: 480 }}>
          {language === "german" ? "Kalender-Sync" : "Calendar sync"}
        </h3>
        <Tip label={language === "german" ? "Schließen — Esc" : "Close — Esc"}>
          <button onClick={() => setShowCalendarModal(false)} className="btn-ghost-icon w-8 h-8 flex items-center justify-center cursor-pointer shrink-0">
            <XMarkIcon className="w-4 h-4" />
          </button>
        </Tip>
      </div>

      <p className="text-sm text-ink-600 mb-7 leading-relaxed">
        {language === "german"
          ? "Der Erledigt-Kalender unten zeigt, was du geübt hast. Der Kalender mit den kommenden Wiederholungen ist leer: Was als Nächstes kommt, plant die App jeden Tag neu unter „Heute“."
          : "The done calendar below shows what you have practised. The calendar of upcoming reviews is empty: what comes next is planned anew every day on “Today”."}
      </p>

      {!calendarLinkToken ? (
        <div className="bg-(--accent-wash-soft) border border-(--accent-border-soft) text-(--accent-text-strong) p-4 rounded-xl text-sm leading-relaxed mb-2 flex items-start gap-2.5">
          <ExclamationTriangleIcon className="w-5 h-5 shrink-0 mt-0.5 text-amber-500" strokeWidth={1.6} />
          <span>
            {language === "german"
              ? <>Bitte generiere zuerst einen API-Token in den <strong className="font-semibold">Einstellungen</strong>, um den Kalender-Sync zu aktivieren.</>
              : <>Please generate an API token in <strong className="font-semibold">Settings</strong> first to enable calendar sync.</>}
          </span>
        </div>
      ) : (
        <>
      {/* Apple Calendar */}
      <div className="mb-5">
        <h3 className="caps-label mb-2.5">Apple Calendar (Mac/iPhone)</h3>
        <a
          href={`webcal://${typeof window !== 'undefined' ? window.location.host : 'localhost:3000'}/api/calendar?lang=${language}${calTokenAnd}`}
          className="btn-secondary flex items-center justify-center gap-2 w-full py-3.5 text-sm"
        >
          <CalendarDaysIcon className="w-4 h-4 text-ink-600" />
          {language === "german" ? "In Apple Kalender abonnieren" : "Subscribe in Apple Calendar"}
        </a>

      </div>

      {/* Google Calendar */}
      <div className="mb-5">
        <h3 className="caps-label mb-2.5">Google Calendar</h3>
        <div className="flex gap-2">
          <input
            readOnly
            value={`${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}/api/calendar?lang=${language}${calTokenAnd}`}
            className="input-dark flex-1 px-4 py-2.5 text-xs font-mono truncate"
          />
          {/* Confirms only once the copy SUCCEEDED (a failure used to show
              "Kopiert!" beside its own error toast); the icon cross-pops and
              both labels share one grid cell, so the URL field never shrinks. */}
          <button
            onClick={() => {
              navigator.clipboard.writeText(`${window.location.origin}/api/calendar?lang=${language}${calTokenAnd}`)
                .then(() => {
                  setCalendarUrlCopied(true);
                  window.clearTimeout(copiedTimer);
                  copiedTimer = window.setTimeout(() => setCalendarUrlCopied(false), 2000);
                })
                .catch(() => addToast("error", language === "german" ? "Kopieren fehlgeschlagen." : "Copy failed."));
            }}
            className="btn-secondary px-4 py-2.5 text-xs font-medium flex items-center gap-2 cursor-pointer shrink-0"
          >
            <span className="grid w-4 h-4">
              <DocumentDuplicateIcon className={`[grid-area:1/1] w-4 h-4 transition-[opacity,scale] duration-150 ${calendarUrlCopied ? "opacity-0 scale-50" : ""}`} />
              <CheckIcon className={`[grid-area:1/1] w-4 h-4 text-(--grade-pass-text) transition-[opacity,scale] duration-150 ${calendarUrlCopied ? "" : "opacity-0 scale-50"}`} />
            </span>
            <span className="grid" aria-live="polite">
              <span className={`[grid-area:1/1] ${calendarUrlCopied ? "invisible" : ""}`}>{language === "german" ? "Kopieren" : "Copy"}</span>
              <span className={`[grid-area:1/1] ${calendarUrlCopied ? "" : "invisible"}`}>{language === "german" ? "Kopiert!" : "Copied!"}</span>
            </span>
          </button>
        </div>
        <p className="text-xs text-ink-400 mt-2.5 ml-1 leading-relaxed">
          {language === "german"
            ? "Google Kalender → Weitere Kalender (+) → Per URL → URL oben einfügen."
            : "Google Calendar → Other calendars (+) → From URL → Paste the URL above."}
        </p>
      </div>

      {/* Done Calendar */}
      <div className="mb-5">
        <h3 className="caps-label mb-2.5">
          {language === "german" ? "Erledigt-Kalender (optional)" : "Done calendar (optional)"}
        </h3>
        <a
          href={`webcal://${typeof window !== 'undefined' ? window.location.host : 'localhost:3000'}/api/calendar/done${calTokenOnly}`}
          className="flex items-center justify-center gap-2 w-full py-2.5 bg-(--grade-pass-wash) hover:bg-(--grade-pass-wash-strong) rounded-xl text-xs font-medium text-(--grade-pass-text) transition-colors border border-(--grade-pass-border)"
        >
          <CalendarDaysIcon className="w-4 h-4" />
          {language === "german" ? "Erledigt-Kalender abonnieren" : "Subscribe to done calendar"}
        </a>
        <p className="text-[10px] text-ink-400 mt-2.5 ml-1 leading-relaxed">
          {language === "german"
            ? "Deine erledigten Wiederholungen erscheinen als Kalendereinträge."
            : "Your completed reviews appear as calendar entries."}
        </p>
      </div>

      {/* One-time download fallback */}
      <div className="pt-5 border-t border-(--hairline-card)">
        <a
          href={`/api/calendar${calTokenOnly}`}
          download="srs-reviews.ics"
          className="flex items-center justify-center gap-1.5 w-full py-1 text-xs text-ink-400 hover:text-ink-600 transition-colors"
          style={{ fontWeight: 550 }}
        >
          <DocumentTextIcon className="w-3.5 h-3.5" strokeWidth={1.6} />
          {language === "german" ? ".ics-Datei herunterladen (Einmal-Import)" : "Download .ics file (one-time import)"}
        </a>
      </div>
        </>
      )}
    </ModalDialog>
  );
}
