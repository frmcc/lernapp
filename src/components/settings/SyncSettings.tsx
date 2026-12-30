"use client";
// SyncSettings: the Sync tab of Settings — push notifications with the iOS home-screen hint, and the calendar row that opens the calendar sheet.

import { CalendarDaysIcon, BellIcon, BellSlashIcon } from "@heroicons/react/24/outline";
import type { UseCalendarFeedResult } from "@/hooks/useCalendarFeed";
import type { UseSemesterSettingsResult } from "@/hooks/useSemesterSettings";
import type { UsePushNotificationsResult } from "@/hooks/usePushNotifications";

export interface SyncSettingsProps {
  settingsTab: UseSemesterSettingsResult["settingsTab"];
  language: string;
  pushPermission: UsePushNotificationsResult["pushPermission"];
  pushSubscribed: UsePushNotificationsResult["pushSubscribed"];
  pushBusy: UsePushNotificationsResult["pushBusy"];
  togglePush: UsePushNotificationsResult["togglePush"];
  closeSettingsModal: UseSemesterSettingsResult["closeSettingsModal"];
  setShowCalendarModal: UseCalendarFeedResult["setShowCalendarModal"];
}

export function SyncSettings({
  settingsTab, language, pushPermission, pushSubscribed, pushBusy, togglePush, closeSettingsModal, setShowCalendarModal,
}: SyncSettingsProps) {
  return (
    <section role="tabpanel" className={settingsTab === "sync" ? "space-y-6 tab-panel-in" : "hidden"}>
    {/* IA-12 — notifications live in Settings now (they were the only
        non-navigating "nav item"). The iOS add-to-home-screen guidance,
        previously only a transient error toast, is stated inline. */}
    <div>
      <h5 className="caps-label mb-3">{language === "german" ? "Mitteilungen" : "Notifications"}</h5>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {pushPermission === "granted" && pushSubscribed ? (
            <BellIcon className="w-[18px] h-[18px] shrink-0 text-ink-400" strokeWidth={1.6} />
          ) : (
            <BellSlashIcon className="w-[18px] h-[18px] shrink-0 text-ink-400" strokeWidth={1.6} />
          )}
          <span className="text-sm text-ink-900 font-medium">
            {pushBusy
              ? language === "german" ? "Einen Moment…" : "One moment…"
              : pushPermission === "granted" && pushSubscribed
              ? language === "german" ? "Mitteilungen an" : "Notifications on"
              : pushPermission === "denied"
              ? language === "german" ? "Mitteilungen blockiert" : "Notifications blocked"
              : language === "german" ? "Mitteilungen aus" : "Notifications off"}
          </span>
        </div>
        <button
          onClick={togglePush}
          role="switch"
          aria-checked={pushPermission === "granted" && pushSubscribed}
          aria-busy={pushBusy}
          disabled={pushBusy}
          aria-label={language === "german" ? "Mitteilungen umschalten" : "Toggle notifications"}
          className="shrink-0 cursor-pointer disabled:cursor-wait p-2 -m-2 rounded-full"
        >
          {/* Blocked reads as unavailable (the track mutes) but stays pressable:
              a press re-asks the browser, which may have been unblocked since. */}
          <span className={`w-9 h-[22px] rounded-full relative inline-block transition-[background-color,opacity] ${pushPermission === "granted" && pushSubscribed ? "bg-ink-900" : "bg-[color-mix(in_srgb,var(--foreground)_18%,transparent)]"} ${pushPermission === "denied" && !pushBusy ? "opacity-50" : ""}`}>
            {/* IS-12 — knob pulses in place while the async subscribe/unsubscribe is in flight. */}
            <span className={`absolute top-1/2 left-[3px] -translate-y-1/2 w-4 h-4 rounded-full ${pushPermission === "granted" && pushSubscribed ? "bg-paper-1" : "bg-(--switch-knob)"} shadow-[0_1px_2px_var(--overlay)] transition-transform ${pushBusy ? "animate-pulse" : ""} ${pushPermission === "granted" && pushSubscribed ? "translate-x-[calc(1.25rem-6px)]" : ""}`}></span>
          </span>
        </button>
      </div>
      <p className="text-xs text-ink-600 mt-3 leading-relaxed">
        {language === "german"
          ? "Du bekommst eine, wenn ein Upload fertig oder fehlgeschlagen ist. Auf dem iPhone/iPad zuerst über Teilen → Zum Home-Bildschirm hinzufügen, dann hier aktivieren."
          : "You get one when an upload is done or has failed. On iPhone/iPad, first add the app via Share → Add to Home Screen, then enable it here."}
      </p>
      {pushPermission === "denied" && (
        <p className="text-xs text-(--grade-fail-text) mt-2 leading-relaxed">
          {language === "german"
            ? "In den Browser- oder Systemeinstellungen sind Mitteilungen für diese Seite blockiert."
            : "Notifications are blocked for this site in your browser or system settings."}
        </p>
      )}
    </div>

    {/* IA-14 — a stable home for calendar sync. Its only other entry point lives
        inside the dashboard's "Upcoming" section, so a brand-new or fully-caught-up
        user (no scheduled items) otherwise has no path to it — and no way back to
        unsubscribe or re-copy the URL. */}
    <div>
      <h5 className="caps-label mb-3">{language === "german" ? "Kalender" : "Calendar"}</h5>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <CalendarDaysIcon className="w-[18px] h-[18px] shrink-0 text-ink-400" strokeWidth={1.6} />
          <span className="text-sm text-ink-900 font-medium">
            {language === "german" ? "Geübtes im Kalender" : "Your practice in your calendar"}
          </span>
        </div>
        <button
          onClick={() => { closeSettingsModal(); setShowCalendarModal(true); }}
          className="shrink-0 text-[13px] font-semibold text-(--accent-text) hover:text-(--accent-text-strong) transition-colors cursor-pointer"
        >
          {language === "german" ? "Synchronisieren" : "Sync"}
        </button>
      </div>
      <p className="text-xs text-ink-600 mt-3 leading-relaxed">
        {language === "german"
          ? "Der Erledigt-Kalender zeigt, was du geübt hast. Was als Nächstes kommt, plant die App jeden Tag neu — das steht nur unter „Heute“."
          : "The done calendar shows what you have practised. What comes next is planned anew every day — it is only on “Today”."}
      </p>
    </div>

    </section>
  );
}
