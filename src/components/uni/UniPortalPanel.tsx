"use client";

/**
 * The Uni-Portal tab — the TraiNex campus-system mirror (uniPortal grant).
 *
 * One snapshot fetch (/api/uni/data) feeds four views: Stundenplan,
 * Materialien, Mitteilungen (TraiNex-Mails), Aktuelles. Sync is one POST that
 * completes server-side; the panel starts it by itself: on open once the mirror
 * is older than `src/lib/uni/uni-portal-rows.ts › STALE_MS` (15 min), on
 * connect, and silently every `src/lib/uni/uni-portal-rows.ts › LIVE_SYNC_MS`
 * (5 min) while the tab is visible and was touched in the last 10 min
 * (`src/lib/ui/recent-touch.ts › TOUCH_WINDOW_MS`; an untouched page goes stale
 * until the next touch, which re-reads at once). So the button, always offered, stays a quiet
 * secondary one (an icon square on phones).
 *
 * Credentials go to /api/uni/credentials and are write-only — this component
 * never sees a stored password, only "configured as <username>"
 * (the NotebookLM OwnWrapper stance).
 */
import { motion, AnimatePresence } from "framer-motion";
import { accordion } from "@/lib/ui/motion";
import UniSchedule from "./UniSchedule";
import UniMaterialsView from "./UniMaterialsView";
import { ConnectCard, EmptyState } from "./UniPortalParts";
import type { useToasts } from "@/components/ui/Toast";
import { useUniPortalData } from "@/hooks/useUniPortalData";
import { isUnread } from "@/lib/uni/uni-material-kinds";
import { isBlockedStatus, type UniTab } from "@/lib/uni/uni-portal-rows";
import {
  ArrowPathIcon,
  CalendarDaysIcon,
  ChevronDownIcon,
  EnvelopeIcon,
  FolderIcon,
  MegaphoneIcon,
  PaperClipIcon,
} from "@heroicons/react/24/outline";

export default function UniPortalPanel({ language, onCreateQuiz, addToast, nlmEnabled = false, hall = false }: {
  language: string;
  /**
   * Hand a portal selection to the upload tab: the dashboard switches tabs,
   * pre-fills the material picker with these file IDs and pre-selects the
   * module. It generates NOTHING — the owner still presses the real button.
   * Optional so the panel keeps working wherever it is mounted without one.
   */
  onCreateQuiz?: (opts: { dids: string[]; suggestedSubject?: string }) => void;
  /** The dashboard's toasts: „Alle als gelesen“ answers with „Rückgängig“. */
  addToast: ReturnType<typeof useToasts>["addToast"];
  /** The NotebookLM grant (his switch rules only what runs by itself, never a press); absent or off, Materialien offers
   *  no notebook. */
  nlmEnabled?: boolean;
  /** Konzept-Lernen is on: a Vorlesung or Seminar PDF in Materialien also opens in the Hörsaal. */
  hall?: boolean;
}) {
  const {
    de, locale, data, today, tab, syncing, syncError, syncBlocked, openMail, setOpenMail, openFolders,
    toggleFolder, materialSearch, setMaterialSearch, notebookBusy, notebookNote, createNotebook, markOpened,
    markAllRead, showConnect, setShowConnect, refresh, sync, openTab,
  } = useUniPortalData({ language, addToast });

  /* ── derived ── */
  const events = data?.events ?? [];
  const materials = data?.materials ?? [];
  const messages = data?.messages ?? [];
  const notices = data?.notices ?? [];
  /** The Materialien badge: files bold on the portal and not read here (`uni-material-kinds.ts › isUnread`). */
  const unreadCount = materials.filter(isUnread).length;

  const busy = syncing || !!data?.syncing;
  /** Before the first read too: the loading header already has the connected shape (no description on a phone). */
  const connected = data?.configured !== false;

  const syncMeta = (() => {
    if (!data?.configured) return null;
    if (busy) return de ? "Synchronisiert mit TraiNex…" : "Syncing with TraiNex…";
    if (!data.lastSyncAt) return de ? "Noch nie synchronisiert" : "Never synced yet";
    const when = new Date(data.lastSyncAt).toLocaleString(locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
    return (de ? "Zuletzt synchronisiert: " : "Last synced: ") + when;
  })();
  /**
   * The LAST sync's own delta. It has been travelling to the client in
   * `summary` all along and was rendered nowhere — a quiet line is all it
   * needs. Deliberately not a push: the hourly sweep runs on the uni worker,
   * which has no VAPID setup, and a delegated sync on that sweep or the Mac
   * agent, so a
   * notification would fire from some syncs and not from others.
   */
  const deltaHint = (n: number | undefined, one: string, many: string) =>
    !n || n < 1 ? null : `${n} ${n === 1 ? one : many} ${de ? "seit der letzten Synchronisierung" : "since the last sync"}`;
  const materialsDelta = de
    ? deltaHint(data?.summary?.newMaterials, "neues Material", "neue Materialien")
    : deltaHint(data?.summary?.newMaterials, "new file", "new files");
  const messagesDelta = de
    ? deltaHint(data?.summary?.newMessages, "neue Mitteilung", "neue Mitteilungen")
    : deltaHint(data?.summary?.newMessages, "new message", "new messages");

  const blocked = syncBlocked || isBlockedStatus(data?.lastSyncStatus);
  const statusIsError = !blocked && !!data?.lastSyncStatus && data.lastSyncStatus !== "ok";
  const blockedHint = (syncing || data?.syncing)
    ? (de
      ? "Sync angefordert — dein Mac übernimmt gleich (TraiNex blockiert Cloud-Zugriffe)…"
      : "Sync requested — your Mac takes over in a moment (TraiNex blocks cloud requests)…")
    : (de
      ? "TraiNex blockiert Cloud-Zugriffe — die Synchronisierung läuft über den Agenten auf deinem Mac und landet in derselben Datenbank."
      : "TraiNex blocks cloud requests — syncing runs via the agent on your Mac and lands in this same database.");

  const TABS: { id: UniTab; label: string; icon: typeof CalendarDaysIcon; count?: number }[] = [
    { id: "plan", label: de ? "Stundenplan" : "Schedule", icon: CalendarDaysIcon },
    { id: "materials", label: de ? "Materialien" : "Materials", icon: FolderIcon, count: unreadCount },
    { id: "mail", label: de ? "Mitteilungen" : "Messages", icon: EnvelopeIcon },
    { id: "news", label: de ? "Aktuelles" : "News", icon: MegaphoneIcon },
  ];

  return (
    <div>
      {/* ── Header ── */}
      {/* A phone gives the plan its first screen: title and an icon square on one row, no description once connected. */}
      <header className="mb-6 sm:mb-8 md:mb-10">
        <p className="caps-label !tracking-[0.14em] mb-3">HMU · TraiNex</p>
        <div className="flex items-center justify-between gap-3 sm:items-end sm:flex-wrap sm:gap-4">
          <div>
            <h1 className={`font-display text-[34px] sm:text-[40px] tracking-[-0.02em] leading-[1.05] text-ink-900 ${connected ? "mb-0 sm:mb-3" : "mb-3"}`} style={{ fontWeight: 470 }}>
              Uni-Portal
            </h1>
            <p className={`text-ink-600 text-sm sm:text-[15px] ${connected ? "hidden sm:block" : ""}`}>
              {de
                ? "Stundenplan, Lernmaterial und Mitteilungen deiner Hochschule — gespiegelt aus dem Campus-System."
                : "Your university's schedule, learning material and messages — mirrored from the campus system."}
            </p>
          </div>
          {/* Maintenance, not the next step: btn-secondary. The syncing face keeps btn-sm, so its corners never go square. */}
          {data?.configured && (
            <button
              onClick={sync}
              disabled={busy}
              className={`btn-sm tap-target max-sm:!w-9 max-sm:!px-0 shrink-0 font-semibold transition-colors ${
                busy ? "bg-paper-2 text-ink-600 border border-transparent cursor-default" : "btn-secondary cursor-pointer"
              }`}
            >
              <ArrowPathIcon className={`w-[15px] h-[15px] text-ink-600 ${busy ? "animate-spin" : ""}`} strokeWidth={2} />
              <span className="max-sm:sr-only">{busy ? (de ? "Synchronisiert…" : "Syncing…") : (de ? "Synchronisieren" : "Sync now")}</span>
            </button>
          )}
        </div>
        {/* The account he is connected as sits on the footer toggle, beside the control it concerns. */}
        {syncMeta && (
          <p className="text-[12px] text-ink-400 mt-2">
            {syncMeta}
          </p>
        )}
        {blocked && (
          <p className="text-[12px] text-ink-600 mt-1.5 max-w-xl leading-relaxed">{blockedHint}</p>
        )}
        {!blocked && (syncError || statusIsError) && (
          <p className="text-[12px] text-(--grade-fail-text) mt-1.5">{syncError ?? data?.lastSyncStatus}</p>
        )}
      </header>

      {data === null ? (
        /* Skeleton in the loaded page's shape — the view switch, then a
           card — static paper blocks like every skeleton in the app: a small
           "Lädt…" card used to give way to tabs + a week grid all at once. */
        <div aria-busy="true">
          <div className="h-[46px] w-full max-w-[640px] rounded-[13px] bg-paper-2 mb-6" />
          <div className="card-surface p-5 space-y-3">
            <div className="h-3 w-40 rounded bg-paper-2" />
            <div className="h-[220px] rounded-xl bg-paper-2" />
          </div>
        </div>
      ) : !data.configured ? (
        <ConnectCard de={de} onConnected={async () => { await refresh(); sync(); }} hasMirror={materials.length + messages.length + events.length > 0} />
      ) : (
        <>
          {/* ── View switch ── */}
          <div className="segmented mb-6" role="tablist" aria-label="Uni-Portal">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                data-active={tab === t.id || undefined}
                onClick={() => openTab(t.id)}
                className="segmented-item whitespace-nowrap flex items-center sm:justify-center gap-1.5"
              >
                <t.icon className="w-[15px] h-[15px]" strokeWidth={1.7} />
                {t.label}
                {!!t.count && (
                  <span className="inline-flex items-center h-[17px] px-1.5 rounded-full bg-(--accent-wash) text-ink-900 text-[11px]" style={{ fontWeight: 700 }}>
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* ── Stundenplan ── */}
          {/* Each view rises in as it opens (.tab-panel-in) instead of
              swapping in one frame. */}
          {tab === "plan" && (
            <section role="tabpanel" className="tab-panel-in">
              {events.length === 0 ? (
                <EmptyState
                  icon={CalendarDaysIcon}
                  title={de ? "Noch keine Termine" : "No events yet"}
                  text={
                    data.summary?.planEmpty !== false
                      ? de
                        ? "Die Hochschule hat deinen Stundenplan noch nicht veröffentlicht. Sobald er im Portal steht, erscheint er hier nach der nächsten Synchronisierung automatisch."
                        : "The university has not published your schedule yet. Once it is in the portal, it appears here automatically after the next sync."
                      : de
                        ? "Im Zeitraum ab heute stehen keine Termine im Plan."
                        : "The plan holds no events from today onward."
                  }
                />
              ) : (
                <UniSchedule events={events} de={de} locale={locale} />
              )}
            </section>
          )}

          {/* ── Materialien ── */}
          {tab === "materials" && (
            <UniMaterialsView
              materials={materials}
              events={events}
              notebooks={data.notebooks ?? []}
              today={today}
              de={de}
              materialSearch={materialSearch}
              setMaterialSearch={setMaterialSearch}
              // Dropped only where it repeats „N neu“ (every unread file came with this sync); a backlog keeps its number.
              materialsDelta={unreadCount === 0 || (data.summary?.newMaterials ?? 0) !== unreadCount ? materialsDelta : null}
              notebookNote={notebookNote}
              openFolders={openFolders}
              toggleFolder={toggleFolder}
              onCreateQuiz={onCreateQuiz}
              nlmEnabled={nlmEnabled}
              notebookBusy={notebookBusy}
              createNotebook={createNotebook}
              markOpened={markOpened}
              markAllRead={markAllRead}
              hall={hall}
            />
          )}

          {/* ── Mitteilungen ── */}
          {tab === "mail" && (
            <section role="tabpanel" className="tab-panel-in">
              {messages.length === 0 ? (
                <EmptyState
                  icon={EnvelopeIcon}
                  title={de ? "Keine Mitteilungen" : "No messages"}
                  text={de ? "TraiNex-Mails deines Studiengangs landen hier — dauerhaft, auch nachdem das Portal sie nach 6 Monaten löscht." : "Your programme's TraiNex mails land here — permanently, even after the portal purges them at 6 months."}
                />
              ) : (
                <>
                {messagesDelta && <p className="text-[12px] text-(--accent-text-strong) mb-3">{messagesDelta}</p>}
                <div className="card-surface divide-y divide-(--line)">
                  {messages.map((m) => {
                    const open = openMail === m.mid;
                    return (
                      <div key={m.mid}>
                        <button
                          onClick={() => setOpenMail(open ? null : m.mid)}
                          className="w-full px-4 py-3 text-left cursor-pointer hover:bg-(--paper-hover) transition-colors press-row"
                          aria-expanded={open}
                        >
                          <div className="flex items-baseline justify-between gap-3">
                            <p className="text-[13.5px] font-semibold text-ink-900 min-w-0 truncate">{m.subject}</p>
                            <span className="text-[11.5px] text-ink-400 whitespace-nowrap shrink-0 tnum">{m.dateText}</span>
                          </div>
                          <p className="text-[12px] text-ink-600 mt-0.5 truncate">
                            {m.sender}{m.senderEmail ? ` · ${m.senderEmail}` : ""}
                            {m.attachments.length > 0 && (
                              <span className="inline-flex items-center gap-0.5 ml-1.5 text-ink-400">
                                <PaperClipIcon className="w-[12px] h-[12px] inline" strokeWidth={1.8} />{m.attachments.length}
                              </span>
                            )}
                          </p>
                        </button>
                        {/* The mail opens on the accordion instead of shoving
                            everything below it down in one frame. */}
                        <AnimatePresence initial={false}>
                        {open && (
                          <motion.div key="body" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
                          <div className="px-4 pb-4 pt-1">
                            <p className="text-[13px] text-ink-900 leading-relaxed whitespace-pre-wrap">{m.body || (de ? "(Inhalt wird bei der nächsten Synchronisierung geladen)" : "(content loads on the next sync)")}</p>
                            {m.attachments.length > 0 && (
                              <div className="mt-3 flex flex-col gap-1.5">
                                {m.attachments.map((a) => {
                                  const idc = a.url.match(/[?&]idc=(\d+)/)?.[1];
                                  return (
                                    <a
                                      key={a.url}
                                      href={idc ? `/api/uni/file?att=${idc}&fn=${encodeURIComponent(a.fn)}` : a.url}
                                      target="_blank"
                                      rel="noopener"
                                      className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-(--accent-text-strong) hover:underline w-fit"
                                    >
                                      <PaperClipIcon className="w-[14px] h-[14px]" strokeWidth={1.8} />
                                      {a.fn.replace(/^\d+rt\d+/, "")}
                                    </a>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                          </motion.div>
                        )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
                </>
              )}
            </section>
          )}

          {/* ── Aktuelles ── */}
          {tab === "news" && (
            <section role="tabpanel" className="tab-panel-in">
              {notices.length === 0 ? (
                <EmptyState
                  icon={MegaphoneIcon}
                  title={de ? "Nichts Aktuelles" : "Nothing current"}
                  text={de ? "Aushänge vom Schwarzen Brett des Portals erscheinen hier." : "Announcements from the portal's bulletin board appear here."}
                />
              ) : (
                <div className="space-y-3">
                  {notices.map((n) => (
                    <article key={n.extId} className={`card-surface p-4 sm:p-5 ${n.gone ? "opacity-60" : ""}`}>
                      <h3 className="text-[15px] font-semibold tracking-[-0.01em] font-sans text-ink-900 leading-snug">{n.title}</h3>
                      <p className="text-[13px] text-ink-900 leading-relaxed whitespace-pre-wrap mt-2">{n.body}</p>
                      <p className="text-[11.5px] text-ink-400 mt-3">
                        {[n.dateText, n.author].filter(Boolean).join(" · ")}
                        {n.gone && <span> · {de ? "nicht mehr ausgehängt" : "taken down"}</span>}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ── Connection footer ── */}
          <div className="mt-8 pt-4 border-t border-(--hairline)">
            <button
              onClick={() => setShowConnect((s) => !s)}
              aria-expanded={showConnect}
              className="tap-target inline-flex items-center gap-1 text-[11px] font-semibold text-ink-600 hover:text-ink-900 transition-colors cursor-pointer"
            >
              <ChevronDownIcon className={`w-3 h-3 transition-transform duration-200 ${showConnect ? "rotate-180" : ""}`} strokeWidth={2.2} />
              {de ? "TraiNex-Zugang ändern oder trennen" : "Change or disconnect the TraiNex link"}
              {data.username && <span className="font-normal"> · {data.username}</span>}
            </button>
            <AnimatePresence initial={false}>
            {showConnect && (
              <motion.div key="connect" variants={accordion} initial="initial" animate="animate" exit="exit" className="-mx-1 px-1" style={{ overflow: "hidden" }}>
              <div className="pt-3 max-w-md">
                <ConnectCard de={de} compact onConnected={async () => { setShowConnect(false); await refresh(); sync(); }} hasMirror />
              </div>
              </motion.div>
            )}
            </AnimatePresence>
          </div>
        </>
      )}
    </div>
  );
}
