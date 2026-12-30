/**
 * The phone's „Heute“ widget (owner, 2026-11-26: „a widget … that shows what there is still to do today and … when i
 * press … a module … it automatically goes into the round“). His own small Android app draws it; this file is what it
 * reads: GET /api/widget/today (`src/app/api/widget/today/route.ts`) answers `WidgetFeed`, one row per module of
 * today's Runden, in the desk's order (`src/components/concepts/ConceptDayRunden.tsx › rundenByModule`: open modules
 * first, finished ones last), each with the address that opens its next Runde (`src/lib/concepts/widget-link.ts`).
 * The widget only draws: head, rows and wording come from here, so they change without a new APK.
 *
 * The token: the widget makes 32 random bytes itself and opens the app with them (`/#widget=<token>`); he confirms
 * once in the signed-in app (POST /api/widget/pair), and only its SHA-256 is kept (`AppConfig.widgetTokenHash`, one
 * per account). It reads this feed and nothing else.
 *
 * The day comes from the latest team deck read (`src/lib/concepts/widget-cache.ts`: the desk, the page and the widget
 * itself leave it there), so a request answers at once; a copy older than `WIDGET_FRESH_MS` is answered and read anew
 * after the response, none for this study day is read now (11–23 s on his data). Never an activity note or a drain:
 * the widget asks every 30 minutes, all day long. Doc: `docs/concepts-widget.md`.
 */
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { berlinDateOfDay, studyDayNumber, studyDayStart } from "@/lib/concepts/concept-days";
import { moduleLabel } from "@/lib/concepts/concept-labels";
import { fetchConceptDeck } from "@/lib/concepts/concept-queries";
import type { ConceptDayView, RundeSummary } from "@/lib/concepts/study-views";
import { isWidgetToken, widgetModuleKey, widgetPath } from "@/lib/concepts/widget-link";
import { widgetDayOf } from "@/lib/concepts/widget-cache";

/** One module of today. `path` is opened on the app's own address; `done` rows are drawn dimmed. */
export interface WidgetRow {
  title: string;
  detail: string;
  path: string;
  done: boolean;
}

/** GET /api/widget/today. `v` changes only with a shape the widget would misread. */
export interface WidgetFeed {
  v: 1;
  head: string;
  /** Right of the head: what is left („3 Runden · 31 Min.“), "" when nothing is. */
  sub: string;
  rows: WidgetRow[];
  /** Shown instead of the rows when there are none. */
  empty: string;
  /** The end of this study day (ms): the widget drops these rows then, even offline. */
  until: number;
}

const HOUR_MS = 60 * 60 * 1000;

const runden = (n: number, de: boolean) => (de ? `${n} ${n === 1 ? "Runde" : "Runden"}` : `${n} ${n === 1 ? "round" : "rounds"}`);
const minutes = (n: number, de: boolean) => (de ? `${n} Min.` : `${n} min`);

/** The instant the next study day begins (04:00 Berlin, exact on DST nights: the start of the day that holds noon tomorrow). */
export function studyDayEnd(now: Date): Date {
  return studyDayStart(new Date(berlinDateOfDay(studyDayNumber(now) + 1).getTime() + 12 * HOUR_MS));
}

/** A module's row: its open Runde to resume, else what is planned, else done. */
function rowOf(own: readonly RundeSummary[], de: boolean): WidgetRow {
  const first = own[0];
  const title = moduleLabel(first.moduleCode, first.moduleName) || first.subjectMain;
  const left = own.filter((r) => r.state !== "done");
  const active = left.find((r) => r.state === "active");
  if (left.length === 0) return { title, detail: `✓ ${runden(own.length, de)}`, path: "/", done: true };
  const path = widgetPath(widgetModuleKey(first));
  const later = left.length - (active ? 1 : 0);
  if (active) {
    const p = active.progress ? ` · ${active.progress.done}/${active.progress.total}` : "";
    const more = later > 0 ? (de ? ` · noch ${runden(later, de)}` : ` · ${runden(later, de)} more`) : "";
    return { title, detail: `${de ? "Fortsetzen" : "Resume"}${p}${more}`, path, done: false };
  }
  const min = left.reduce((sum, r) => sum + r.estMin, 0);
  return { title, detail: `${runden(left.length, de)} · ${minutes(Math.round(min), de)}`, path, done: false };
}

/** What the widget shows without rows — the desk's day line (`src/components/concepts/ConceptDesk.tsx › dayLine`). */
function emptyLine(day: ConceptDayView, de: boolean): string {
  if (day.offReason === "weekday") {
    const weekday = new Date(`${day.day}T00:00:00Z`).toLocaleDateString(de ? "de-DE" : "en-GB", { weekday: "long", timeZone: "UTC" });
    return de ? `Heute ist frei — ${weekday}.` : `Day off — ${weekday}.`;
  }
  if (day.offReason === "exam") return de ? "Klausurtag — heute wird nichts abgefragt." : "Exam day — nothing is asked today.";
  if (day.offReason) return de ? "Heute frei genommen." : "You took today off.";
  if (day.runden.length > 0 || (day.budgetMin > 0 && day.doneMin >= day.budgetMin)) {
    return de ? `Für heute geschafft — ${day.doneMin} Min.` : `Done for today — ${day.doneMin} min.`;
  }
  return de ? "Heute ist nichts geplant." : "Nothing planned today.";
}

/** The feed for one day (pure). `day` null: not on the team engine, nothing to list. */
export function widgetFeedOf(day: ConceptDayView | null, de: boolean, now: Date): WidgetFeed {
  const head = de ? "Heute" : "Today", until = studyDayEnd(now).getTime();
  if (!day) return { v: 1, head, sub: "", rows: [], empty: de ? "Öffne die App für deinen Tag." : "Open the app for your day.", until };
  const modules = new Map<string, RundeSummary[]>();
  for (const r of day.runden) {
    const k = widgetModuleKey(r), list = modules.get(k) ?? [];
    list.push(r);
    modules.set(k, list);
  }
  const all = [...modules.values()].map((own) => rowOf(own, de));
  const open = all.filter((r) => !r.done);
  if (open.length === 0) return { v: 1, head, sub: "", rows: [], empty: emptyLine(day, de), until };
  const left = day.runden.filter((r) => r.state !== "done");
  const min = Math.round(left.reduce((sum, r) => sum + r.estMin, 0));
  return { v: 1, head, sub: `${runden(left.length, de)} · ${minutes(min, de)}`, rows: [...open, ...all.filter((r) => r.done)], empty: emptyLine(day, de), until };
}

export function widgetTokenHash(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

/** Whose widget this is, from its `Authorization: Bearer <token>`; null for anything else. */
export async function widgetUserOf(authorization: string | null): Promise<{ userId: string; language: string } | null> {
  const token = (authorization ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!isWidgetToken(token)) return null;
  return prisma.appConfig.findUnique({ where: { widgetTokenHash: widgetTokenHash(token) }, select: { userId: true, language: true } });
}

/** The widget's answer, and the read to run after the response (`after()`) when the answer came from an older copy. */
export interface WidgetRead {
  feed: WidgetFeed;
  refresh: (() => Promise<void>) | null;
}

/** Accounts whose day is being read anew after a response: one read at a time each. */
const REFRESHING = new Set<string>();

/** Reads the day as the desk does; the deck read leaves it in the widget's copy. Never throws. */
async function refreshDay(userId: string): Promise<void> {
  if (REFRESHING.has(userId)) return;
  REFRESHING.add(userId);
  try {
    await fetchConceptDeck(userId, new Date(), "team");
  } catch (err) {
    console.error("[widget] reading the day anew failed:", err);
  } finally {
    REFRESHING.delete(userId);
  }
}

/** Today for the widget: from the latest copy of the day if there is one for this study day, else read now. */
export async function readWidgetFeed(userId: string, de: boolean, now: Date = new Date()): Promise<WidgetRead> {
  const access = await accessForUser(userId);
  if (!access.concepts || access.conceptEngine !== "team") return { feed: widgetFeedOf(null, de, now), refresh: null };
  const copy = widgetDayOf(userId, now);
  if (copy) return { feed: widgetFeedOf(copy.day, de, now), refresh: copy.fresh ? null : () => refreshDay(userId) };
  const day = (await fetchConceptDeck(userId, now, access.conceptEngine)).day ?? null;
  return { feed: widgetFeedOf(day, de, now), refresh: null };
}

/**
 * Pairs a widget with the account (its token's hash replaces the one before). A phone paired with another account
 * before moves here: one token, one account. False when the account has no settings row yet (it gets one on its
 * first settings read; the widget then simply asks again).
 */
export async function pairWidget(userId: string, token: string): Promise<boolean> {
  const hash = widgetTokenHash(token);
  await prisma.appConfig.updateMany({ where: { widgetTokenHash: hash, userId: { not: userId } }, data: { widgetTokenHash: null } });
  const { count } = await prisma.appConfig.updateMany({ where: { userId }, data: { widgetTokenHash: hash } });
  return count > 0;
}
