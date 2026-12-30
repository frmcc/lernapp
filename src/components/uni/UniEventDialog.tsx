"use client";

/**
 * The detail view behind a Stundenplan block: module and kind, date and time,
 * room and building, lecturer, anything else the description says (links
 * clickable, never rendered as HTML), and the module's next dates — each a
 * jump to its week. UniSchedule renders it portaled, inside its own
 * AnimatePresence. What the portal's strings mean is eventInfo's job
 * (src/lib/uni/uni-schedule.ts); this file only lays it out.
 *
 * Escape: a CAPTURE-phase listener consumes the press, so the dashboard's
 * bubble-phase cascade (src/hooks/useEscapeCascade.ts › closeTopmostOverlay) sees defaultPrevented and leaves the rest of the
 * dashboard alone — the same contract PipelineFlow keeps.
 */
import { useEffect, type CSSProperties, type ReactNode } from "react";
import { motion } from "framer-motion";
import { CalendarDaysIcon, ChevronRightIcon, ClockIcon, MapPinIcon, UserIcon, XMarkIcon } from "@heroicons/react/24/outline";
import ModalDialog from "@/components/ui/ModalDialog";
import { Tip } from "@/components/ui/Tooltip";
import { DUR, EASE_OUT, overlayMotion } from "@/lib/ui/motion";
import { addDays, berlinParts, DEFAULT_DURATION_MIN, keyToDate, relativeDay, splitLinks, type CalItem } from "@/lib/uni/uni-schedule";

/** "90 Min." for a lecture, "2 Std." for a round block, "3 Std. 15 Min." past that. */
function duration(min: number, de: boolean): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (min >= 60 && m === 0) return de ? `${h} Std.` : `${h} h`;
  if (min < 180) return de ? `${min} Min.` : `${min} min`;
  return de ? `${h} Std. ${m} Min.` : `${h} h ${m} min`;
}

export default function UniEventDialog({ item, related, nowMs, todayKey, de, locale, onClose, onJump }: {
  item: CalItem;
  /** The module's next occurrences (upcomingOfModule). */
  related: CalItem[];
  nowMs: number;
  todayKey: string;
  de: boolean;
  locale: string;
  onClose: () => void;
  onJump: (item: CalItem) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const { info } = item;
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  const longDate = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const shortDate = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

  const endKey = item.endMs === null ? item.startKey : berlinParts(item.endMs).dayKey;
  const endMs = item.endMs ?? item.startMs + DEFAULT_DURATION_MIN * 60_000;
  // An all-day end is exclusive (the next midnight), so its last day is one earlier.
  const lastDay = item.allDay ? (item.endMs === null ? item.startKey : addDays(endKey, -1)) : endKey;

  let dateLine: string;
  let timeLine: string;
  if (item.allDay) {
    dateLine = lastDay > item.startKey
      ? longDate.formatRange(keyToDate(item.startKey), keyToDate(lastDay))
      : longDate.format(keyToDate(item.startKey));
    timeLine = de ? "Ganztägig" : "All day";
  } else {
    dateLine = longDate.format(keyToDate(item.startKey));
    if (item.endMs === null) {
      timeLine = `${de ? "ab" : "from"} ${time.format(item.startMs)}`;
    } else {
      timeLine = endKey === item.startKey
        ? `${time.format(item.startMs)}–${time.format(item.endMs)}`
        : `${time.format(item.startMs)} – ${shortDate.format(keyToDate(endKey))}, ${time.format(item.endMs)}`;
      timeLine += ` · ${duration(Math.round((item.endMs - item.startMs) / 60_000), de)}`;
    }
  }

  const running = item.allDay
    ? item.startKey <= todayKey && todayKey <= lastDay
    : nowMs >= item.startMs && nowMs < endMs;
  const over = item.allDay ? lastDay < todayKey : nowMs >= endMs;
  const status = running
    ? item.allDay ? (de ? "Heute" : "Today") : (de ? "Läuft gerade" : "In progress")
    : over ? (de ? "Vorbei" : "Over") : relativeDay(todayKey, item.startKey, de);
  const kicker = [info.code, info.kind].filter(Boolean).join(" · ");

  return (
    <motion.div
      {...overlayMotion}
      // Anchored near the top, not centred: stepping to another event through
      // "Nächste Termine" changes the card's height, and a centred card then
      // re-centred — its header jumped under the finger.
      className="fixed inset-0 z-[80] flex items-start justify-center p-4 pt-[max(1rem,10dvh)] bg-(--overlay) backdrop-blur-[3px]"
      onClick={onClose}
    >
      <ModalDialog
        labelledBy="uni-event-title"
        onClick={(e) => e.stopPropagation()}
        className="card-glass w-full max-w-md overflow-hidden flex flex-col max-h-[85dvh] border border-(--line-soft)"
      >
        <div className="uni-mod-wash px-5 pt-3.5 pb-5 border-b border-(--hairline-card)" style={{ "--mod": `var(--mod-${item.slot})` } as CSSProperties}>
          <div className="flex items-center gap-2">
            <span className="uni-mod-dot" />
            <span className={`text-[11px] font-semibold ${running ? "text-(--accent-text-strong)" : "text-ink-600"}`}>{status}</span>
            <Tip label={de ? "Schließen — Esc" : "Close — Esc"}>
              <button
                type="button"
                onClick={onClose}
                className="ml-auto -mr-2 w-8 h-8 flex items-center justify-center rounded-[10px] text-ink-600 hover:text-ink-900 hover:bg-(--hairline) transition-colors cursor-pointer shrink-0"
              >
                <XMarkIcon className="w-4 h-4" />
              </button>
            </Tip>
          </div>
          {kicker && <p className="caps-label mt-2">{kicker}</p>}
          <h3
            id="uni-event-title"
            className={`font-display text-[22px] leading-[1.2] tracking-[-0.015em] text-ink-900 break-words ${kicker ? "mt-1" : "mt-1.5"}`}
            style={{ fontWeight: 480 }}
          >
            {/* The slash stays at the line's end, never opening the next one. */}
            {info.name.split(" / ").join(" / ")}
          </h3>
        </div>

        {/* Keyed by event: the next event's details fade in rather than swap. */}
        <motion.div
          key={item.event.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: DUR.base, ease: EASE_OUT } }}
          className="px-5 py-4 overflow-y-auto overscroll-contain custom-scrollbar space-y-5"
        >
          <ul className="space-y-2.5">
            <DetailRow icon={CalendarDaysIcon}>{dateLine}</DetailRow>
            <DetailRow icon={ClockIcon}>{timeLine}</DetailRow>
            {info.room || info.building ? (
              <DetailRow icon={MapPinIcon}>
                {info.room ? info.room.split(" - ").join(" · ") : info.building}
                {info.room && info.building && <span className="block text-[12px] text-ink-600 mt-0.5">{info.building}</span>}
              </DetailRow>
            ) : info.roomMissing && (
              <DetailRow icon={MapPinIcon}>
                <span className="text-ink-400">{de ? "Kein Raum angegeben" : "No room given"}</span>
              </DetailRow>
            )}
            {info.lecturer && <DetailRow icon={UserIcon}>{info.lecturer}</DetailRow>}
          </ul>

          {info.note && (
            <div>
              <p className="caps-label mb-1.5">{de ? "Beschreibung" : "Description"}</p>
              <p className="text-[13px] text-ink-900 leading-relaxed whitespace-pre-wrap break-words">
                {splitLinks(info.note).map((part, i) =>
                  part.href ? (
                    <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" className="text-(--accent-text-strong) underline underline-offset-2 break-all">
                      {part.text}
                    </a>
                  ) : (
                    <span key={i}>{part.text}</span>
                  )
                )}
              </p>
            </div>
          )}

          {related.length > 0 && (
            <div>
              <p className="caps-label mb-1.5">{de ? "Nächste Termine dieses Moduls" : "Next dates of this module"}</p>
              <div className="rounded-[12px] border border-(--hairline-card) divide-y divide-(--line) overflow-hidden">
                {related.map((it) => {
                  const extra = [it.info.name !== info.name ? it.info.name : "", it.info.kind, it.info.roomShort].filter(Boolean).join(" · ");
                  return (
                    <button
                      key={it.event.id}
                      type="button"
                      onClick={() => onJump(it)}
                      className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left cursor-pointer press-row hover:bg-(--paper-hover)"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-medium text-ink-900 tnum">
                          {shortDate.format(keyToDate(it.startKey))}
                          {it.allDay ? "" : ` · ${time.format(it.startMs)}${it.endMs !== null ? `–${time.format(it.endMs)}` : ""}`}
                        </span>
                        {extra && <span className="block text-[11px] text-ink-600 truncate">{extra}</span>}
                      </span>
                      <ChevronRightIcon className="w-3.5 h-3.5 text-ink-400 shrink-0" strokeWidth={2} />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </motion.div>
      </ModalDialog>
    </motion.div>
  );
}

function DetailRow({ icon: Icon, children }: { icon: typeof ClockIcon; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 text-[13px] text-ink-900 leading-snug">
      <Icon className="w-[17px] h-[17px] text-ink-400 shrink-0 mt-px" strokeWidth={1.7} />
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}
