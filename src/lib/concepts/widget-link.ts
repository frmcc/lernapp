// concepts · the phone's „Heute“ widget: the shape of its token and the two links it opens (pure, client-safe)
/**
 * The owner's phone has a home-screen widget (his own small Android app, outside this repo) that
 * lists today's open Runden per module, read from GET /api/widget/today
 * (`src/lib/concepts/widget-feed.ts`). It opens the app in two ways, and this file is the one
 * place that knows their shape:
 *
 *   /?runde=<semester>|<subjectMain>   a row: open that module's next Runde
 *   /#widget=<token>                   „verbinden“: ask the signed-in user to accept the token
 *
 * The token rides in the fragment so it never reaches a server log; the page posts it itself.
 * Both are read once on load and taken out of the address (`src/hooks/useWidgetLink.ts`).
 */
import type { RundeSummary } from "@/lib/concepts/study-views";

/** 32 random bytes as lower-case hex, made on the phone. */
const TOKEN_RE = /^[0-9a-f]{64}$/;
const MODULE_PARAM = "runde";
const TOKEN_FRAGMENT = "widget";
/** A module key is "<semester>|<subjectMain>"; longer than any real one, short enough to bound a URL. */
const MODULE_KEY_MAX = 200;

export function isWidgetToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}

/** The module a Runde belongs to, as the desk's cards group them. */
export function widgetModuleKey(r: Pick<RundeSummary, "semester" | "subjectMain">): string {
  return `${r.semester}|${r.subjectMain}`;
}

/** The address of a module's row. */
export function widgetPath(moduleKey: string): string {
  return `/?${MODULE_PARAM}=${encodeURIComponent(moduleKey)}`;
}

/** The module a row's address names (`location.search`), null without one. */
export function widgetModuleOf(search: string): string | null {
  const key = new URLSearchParams(search).get(MODULE_PARAM);
  return key && key.length <= MODULE_KEY_MAX && key.includes("|") ? key : null;
}

/** The token „verbinden“ carries (`location.hash`), null without a well-formed one. */
export function widgetTokenOf(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, "")).get(TOKEN_FRAGMENT);
  return isWidgetToken(token) ? token : null;
}

/** True when the address carries a row or a token, so the reader knows there is something to take out. */
export function hasWidgetLink(search: string, hash: string): boolean {
  return new URLSearchParams(search).has(MODULE_PARAM) || new URLSearchParams(hash.replace(/^#/, "")).has(TOKEN_FRAGMENT);
}

/** The address without the widget's parts (everything else stays). */
export function withoutWidgetLink(href: string): string {
  const url = new URL(href);
  url.searchParams.delete(MODULE_PARAM);
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ""));
  fragment.delete(TOKEN_FRAGMENT);
  url.hash = fragment.toString();
  return url.toString();
}

/**
 * The Runde a tap on a module's row opens: the one he is in (the earliest started), else the first
 * planned one in the day's order. Null when the module has nothing left today.
 */
export function nextRundeOf(runden: readonly RundeSummary[], moduleKey: string): RundeSummary | null {
  const own = runden.filter((r) => widgetModuleKey(r) === moduleKey);
  const active = own.filter((r) => r.state === "active" && r.rundeId).sort((a, b) => (a.started ?? 0) - (b.started ?? 0));
  return active[0] ?? own.find((r) => r.state === "planned") ?? null;
}
