/**
 * A personal switch on the Heute desk (2026-11-29: a short first Runde makes the start easier, as an option;
 * docs/concepts-desk.md › "Kurzstart"). Off by default, and it changes nothing of what is planned, when it is due or how
 * it is graded:
 *
 *   shortStart     `AppConfig.conceptShortStart` — the day's first Runde is a short one until any Runde was started
 *                  (`concept-rounds.ts › groupIntoRounds`, `› SHORT_FIRST`): the same planned items, split differently
 *
 * A second switch, „Überblick zuerst“ (`AppConfig.conceptOverviewFirst`), was removed the day it was built (owner: the
 * overview is „good for the backend but not for visible“); its column stays, unread. The table below keeps the shape of
 * „one name, one column“ for the next switch.
 *
 * One read, once per plan (`concept-plan-queries.ts › fetchDayPlan`): the desk, a Runde's start, the widget and
 * the summary's next Runde all plan through it, so they can never disagree about the split. An unmigrated database (a
 * column missing) reads every switch as off (logged) — the desk is never taken down by a switch; any other failure throws
 * as the reads beside it do. One write per tap, on his own settings row (POST /api/concepts/desk-switch).
 */
import { prisma } from "@/lib/db";
import { isMissingColumn } from "@/lib/concepts/concept-project-scope";
import type { DeskSwitchName } from "@/lib/concepts/study-views";

const COLUMN = { shortStart: "conceptShortStart" } as const satisfies Record<DeskSwitchName, string>;
/** The switches' names, as the route takes them. */
export const DESK_SWITCH_NAMES = Object.keys(COLUMN) as DeskSwitchName[];
export type DeskSwitches = Record<DeskSwitchName, boolean>;
const ALL_OFF: DeskSwitches = { shortStart: false };

/** His switches as stored; no settings row yet, or an unmigrated database: every switch off. */
export async function readDeskSwitches(userId: string): Promise<DeskSwitches> {
  try {
    const row = await prisma.appConfig.findUnique({ where: { userId }, select: { conceptShortStart: true } });
    return { shortStart: row?.conceptShortStart === true };
  } catch (err) {
    if (!isMissingColumn(err)) throw err;
    console.error("[concept-desk-switches] a switch's column is missing (an unmigrated database), reading every switch as off:", err);
    return { ...ALL_OFF };
  }
}

/** POST /api/concepts/desk-switch's body: `{name: a switch's name, on: boolean}`, nothing else; null for any other shape. */
export function parseDeskSwitchRequest(body: unknown): { name: DeskSwitchName; on: boolean } | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const name = DESK_SWITCH_NAMES.find((n) => n === b.name);
  return name && typeof b.on === "boolean" && Object.keys(b).length === 2 ? { name, on: b.on } : null;
}

/** Stores the switch: one write on his settings row, which a first switch creates. */
export async function setDeskSwitch(userId: string, name: DeskSwitchName, on: boolean): Promise<void> {
  const data = { [COLUMN[name]]: on } as { conceptShortStart: boolean };
  await prisma.appConfig.upsert({ where: { userId }, update: data, create: { userId, ...data } });
}
