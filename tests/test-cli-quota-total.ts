// @suite cliquota
/**
 * The sidebar meter's total (src/lib/llm/gemini-cli-quota-total.ts) — `npx tsx tests/test-cli-quota-total.ts`.
 *
 * aboQuotaTotal folds the logins the asking account dispatches on into ONE share per refill window, the mean of what
 * each has left ([owner, 2026-11-26]: „no matter how many accounts I have connected“). Pinned here, on views built by
 * hand: the mean with its next and last refill; one login; a reset that has passed counts as full; a login whose
 * week is used up counts as empty for the 5 hours until the week's reset; a login that is not the account's is left
 * out and one never read or refused is listed without counting; the Claude and GPT group never counts beside a
 * Gemini one; a line per model (the shape before agy 1.5) is averaged per login; no login at all.
 *
 * Pure: no database, no stub, no clock but NOW. The view itself (the reads, `mine`): tests/test-cli-quota.ts.
 */
import type { AboQuotaLoginView, AboQuotaModel } from "../src/lib/llm/gemini-cli-quota";
import { aboQuotaTotal, quotaWindowKind } from "../src/lib/llm/gemini-cli-quota-total";

type Login = AboQuotaLoginView;
type Line = AboQuotaModel;

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const js = JSON.stringify;
const near = (a: number | null | undefined, b: number) => typeof a === "number" && Math.abs(a - b) < 1e-9;
const NOW = Date.parse("2026-11-03T08:00:00.000Z");

console.log("all logins of the account as one share per window");
const at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();
const line = (window: string, remaining: number, resetAt: string | null = null, label = "Gemini Models"): Line => ({ label, id: null, window, remaining, resetAt });
const login = (email: string, models: Line[] | null, extra: Partial<Login> = {}): Login => ({
  id: email, email, builtin: false, active: true, mine: true, ownerEmail: null,
  quota: models ? { at: at(0), models, raw: null, error: null } : null,
  busy: false, untestable: null, benchedUntil: null, lastError: null, lastErrorAt: null, calls: { day: 0, week: 0 }, ...extra,
});
const totalOf = (...logins: Login[]) => aboQuotaTotal({ at: at(0), logins }, NOW);
check("a window by agy's name: 5h and Session are the session, Weekly the week, a day's window neither",
  js(["5h", "5 hours", "Session", "Weekly", "weekly", "7d", "24h", "daily", "", null].map(quotaWindowKind))
    === js(["session", "session", "session", "week", "week", "week", null, null, null, null]));
const three = totalOf(
  login("a@x.test", [line("5h", 0.9, at(1)), line("weekly", 0.5, at(48))]),
  login("b@x.test", [line("5h", 0.3, at(4)), line("weekly", 0.8, at(100))]),
  login("c@x.test", [line("5h", 1), line("weekly", 1)]),
);
check("three logins: the mean of what is left, the next refill and the last, per window",
  near(three.session.left, 2.2 / 3) && three.session.counted === 3 && three.session.nextAt === at(1) && three.session.fullAt === at(4)
    && near(three.week.left, 2.3 / 3) && three.week.nextAt === at(48) && three.week.fullAt === at(100) && three.others === 0, js(three));
const one = totalOf(login("a@x.test", [line("5h", 0.73, at(2.5)), line("weekly", 0.79, at(118))]));
check("one login: its own shares, one refill time per window",
  near(one.session.left, 0.73) && one.session.nextAt === at(2.5) && one.session.fullAt === at(2.5) && near(one.week.left, 0.79), js(one));
const passed = totalOf(login("a@x.test", [line("5h", 0.1, at(-0.5)), line("weekly", 0.6, at(30))]));
check("a reset that has passed since the read: full again, no refill pending",
  near(passed.session.left, 1) && passed.session.nextAt === null && near(passed.week.left, 0.6) && passed.week.nextAt === at(30), js(passed));
const out = totalOf(
  login("a@x.test", [line("5h", 1), line("weekly", 0, at(30))]),
  login("b@x.test", [line("5h", 0.5, at(2)), line("weekly", 0.6, at(90))]),
);
check("a week used up: empty for the 5 hours until the week's reset, its own 5-hour share kept for the details",
  near(out.session.left, 0.25) && out.session.nextAt === at(2) && out.session.fullAt === at(30) && near(out.week.left, 0.3)
    && out.logins[0].weekOut && near(out.logins[0].session?.left, 1) && !out.logins[1].weekOut, js(out));
const foreign = totalOf(
  login("a@x.test", [line("5h", 0.4, at(1)), line("weekly", 0.4, at(9))]),
  login("paused@x.test", [line("5h", 1), line("weekly", 1)], { mine: false, active: false }),
  login("unread@x.test", null, { busy: true }),
  login("refused@x.test", []),
);
check("not the account's: left out and counted as another; never read or refused: listed, not in the mean",
  near(foreign.session.left, 0.4) && foreign.session.counted === 1 && near(foreign.week.left, 0.4) && foreign.others === 1
    && foreign.logins.map((l) => l.login.email).join() === "a@x.test,unread@x.test,refused@x.test" && foreign.logins[1].session === null, js(foreign));
const groups = totalOf(
  login("a@x.test", [line("5h", 0.2, at(1)), line("5h", 1, null, "Claude and GPT models"), line("weekly", 0.6, at(9)), line("weekly", 1, null, "Claude and GPT models")]),
);
check("the Claude and GPT group never counts beside a Gemini one", near(groups.session.left, 0.2) && near(groups.week.left, 0.6), js(groups));
const perModel = totalOf(login("a@x.test", [
  line("5h", 0.4, at(1), "Gemini 3.8 Flash"), line("5h", 0.8, at(3), "Gemini 4 Argon"), line("Weekly", 0.5, at(50), "Gemini 3.8 Flash"), line("Weekly", 1, null, "Gemini 4 Argon"),
]));
check("a line per model (the shape before agy 1.5): a login's share is their mean, full again when the last one is",
  near(perModel.session.left, 0.6) && perModel.session.fullAt === at(3) && near(perModel.week.left, 0.75) && perModel.week.fullAt === at(50), js(perModel));
const none = totalOf();
check("no login at all: no share, nothing counted", none.session.left === null && none.week.left === null && none.session.counted === 0 && none.logins.length === 0, js(none));

if (failures) { console.error("\nAbo quota total checks FAILED"); process.exit(1); }
console.log("\nall Abo quota total checks passed");
