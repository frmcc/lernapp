// @suite conceptlibrary
// Konzept-Lernen team engine — the calibration views (book §6.8, §6.6 rail, App. A „calibration“; P13 S6): the 7/28-day switch,
// bars with their ideal markers, the verdict at its threshold and on each side of its margin, quick items never „sicher“ (K-M3), the
// week's sure-but-wrong count, the sparkline, the forecasts of one module, every module by its name, the rail's mini card; DE and EN.
import * as React from "react";
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptCalibration, ConceptCalibrationMini, type ConceptCalibrationProps } from "../src/components/concepts/ConceptCalibration";
import { CALIBRATION_IDEAL as IDEAL, CALIBRATION_MARGIN, CALIBRATION_MIN_N } from "../src/lib/concepts/concept-calibration";
import type { CalibrationView, ProfilesData } from "../src/lib/concepts/library-views";
import { fmtPercent } from "../src/lib/ui/format";

let failures = 0;
const check = (name: string, ok: boolean) => void (ok ? console.log(`  ✓ ${name}`) : (failures++, console.error(`  ✗ FAIL ${name}`)));
const js = JSON.stringify, eq = (a: unknown, b: unknown) => js(a) === js(b);
const has = (s: string, ...parts: string[]) => parts.every((p) => s.includes(p));
const pc = (n: number) => fmtPercent(n, "german"), pe = (n: number) => fmtPercent(n, "english");
// keeps the narrow no-break space of a German percentage
const plain = (x: string) => x.replace(/<[^>]+>/g, " ").replace(/&quot;/g, "\"").replace(/[ \t\n\r]+/g, " ").trim();
const html = (el: ReactNode) => renderToStaticMarkup(el as ReactElement), ph = (el: ReactNode) => plain(html(el));

// ConceptCalibration called outside React with its one `useState` kept here: a press, then a render again
type P = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<P>;
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
function host(props: Partial<ConceptCalibrationProps>) {
  const slots: unknown[] = [];
  const render = (): ReactNode => {
    let i = 0;
    const prev = internals.H;
    internals.H = { useState: (init: unknown) => {
      const k = i++;
      if (!(k in slots)) slots[k] = init;
      return [slots[k], (v: unknown) => { slots[k] = typeof v === "function" ? (v as (x: unknown) => unknown)(slots[k]) : v; }];
    } };
    try { return ConceptCalibration({ calibration: cal(), moduleCode: "M5", language: "german", ...props }); } finally { internals.H = prev; }
  };
  return render;
}
const buttons = (n: ReactNode, out: El[] = []): El[] => {
  if (Array.isArray(n)) n.forEach((c) => buttons(c as ReactNode, out));
  else if (isValidElement<P>(n)) { if (n.type === "button") out.push(n); buttons(n.props.children, out); }
  return out;
};
const textOf = (n: ReactNode): string => Array.isArray(n) ? n.map((c) => textOf(c as ReactNode)).join("") : typeof n === "string" || typeof n === "number" ? String(n)
  : isValidElement<P>(n) ? textOf(n.props.children) : "";
const button = (n: ReactNode, text: string) => buttons(n).find((b) => textOf(b) === text);

// statistics modules: M5 Statistik II (his answers), M4 Statistik I (another module's, never in M5's panel)
const SN = "Statistik II";
const add = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 864e5).toISOString().slice(0, 10);
const lv = (s: number[], u = [0, 0], g = [0, 0]) => (["sure", "unsure", "guess"] as const).map((confidence, i) => ({ confidence, n: [s, u, g][i][0], right: [s, u, g][i][1] }));
type CM = CalibrationView["modules"][number];
const calMod = (o: Partial<CM> = {}): CM => ({ moduleCode: "M5", moduleName: SN, levels: lv([10, 8], [6, 3], [4, 1]), guessedQuick: { n: 5, right: 2 },
  unflaggedQuick: { n: 20, right: 17 }, sureWrongThisWeek: 2, trend: [0.75, null, 0.5, 0.8].map((sureRate, i) => ({ weekStart: add("2026-10-19", 7 * i), sureRate })), ...o });
const fc = (moduleCode: string, kind: "mock" | "paper", date: string, predicted: number, actual: number | null) => ({ moduleCode, kind, date, predicted, actual });
const M4 = calMod({ moduleCode: "M4", moduleName: "Statistik I", levels: lv([30, 12]), guessedQuick: { n: 0, right: 0 }, unflaggedQuick: { n: 0, right: 0 }, sureWrongThisWeek: 7 });
const D28 = calMod({ levels: lv([40, 36], [20, 12], [8, 3]), guessedQuick: { n: 12, right: 3 }, unflaggedQuick: { n: 60, right: 51 }, sureWrongThisWeek: 2 });
const cal = (m: CM[] = [calMod(), M4]): ProfilesData["calibration"] => ({
  d7: { window: "7d", modules: m, forecasts: [fc("M5", "paper", "2026-11-01", 60, 58), fc("M4", "paper", "2026-11-03", 50, 55), fc("M5", "mock", "2026-11-05", 70, 64),
    fc("M5", "mock", "2026-11-08", 70, null)] },
  d28: { window: "28d", modules: [D28], forecasts: [fc("M5", "paper", "2026-10-20", 55, 61)] },
});
const C = (o: Partial<ConceptCalibrationProps> = {}) => ph(host(o)()), CH = (o: Partial<ConceptCalibrationProps> = {}) => html(host(o)());
const v = (s: number[], u?: number[], g?: number[]) => C({ calibration: cal([calMod({ levels: lv(s, u, g) })]) });
const HEAD = "Selbsteinschätzung Wie oft du richtig lagst, wenn du dir sicher warst. 7 Tage 28 Tage";

async function main() {
  console.log("§1 the 7/28-day switch");
  const render = host({}), first = render(), d7 = ph(first);
  const pressed = (n: ReactNode) => buttons(n).filter((b) => b.props["aria-pressed"] === true).map(textOf);
  (button(first, "28 Tage")?.props.onClick as () => void)();
  const second = render(), d28 = ph(second);
  check("7 Tage first, then 28 Tage", d7.startsWith(HEAD) && eq(pressed(first), ["7 Tage"]) && eq(pressed(second), ["28 Tage"])
    && has(d28, `sicher → ${pc(90)} richtig (40)`, `Kurzfragen „geraten“ → ${pc(25)} richtig (12)`, `20.10. · Altklausur · Prognose ${pc(55)} · Ergebnis ${pc(61)}`)
    && !/\(10\)|05\.11\./.test(d28) && has(d7, `sicher → ${pc(80)} richtig (10)`, "05.11."));

  console.log("§2 bars and ideal markers");
  const c7h = CH();
  check("three levels, share right, n", has(d7, `sicher → ${pc(80)} richtig (10)`, `unsicher → ${pc(50)} richtig (6)`, `geraten → ${pc(25)} richtig (4)`)
    && c7h.indexOf('data-level="sure"') < c7h.indexOf('data-level="unsure"') && c7h.indexOf('data-level="unsure"') < c7h.indexOf('data-level="guess"'));
  check("bar widths, ideal markers from the policy", has(c7h, 'style="width:80%"', 'style="width:50%"', 'style="width:25%"')
    && eq([...c7h.matchAll(/data-ideal="([\d.]+)"/g)].map((m) => +m[1] / 100), [IDEAL.sure, IDEAL.unsure, IDEAL.guess])
    && has(c7h, `left:${IDEAL.sure * 100}%`, `left:${IDEAL.guess * 100}%`));
  const zeroLevel = C({ calibration: cal([calMod({ levels: lv([14, 12], [6, 3]) })]) });
  check("a level without answers", zeroLevel.includes("geraten → noch keine Antworten") && !zeroLevel.includes("geraten → 0"));

  console.log("§3 the verdict");
  const few = v([10, 8], [5, 3], [4, 1]), at = v([10, 8], [6, 3], [4, 1]);
  check(`threshold ${CALIBRATION_MIN_N}`, CALIBRATION_MIN_N === 20 && few.includes("Noch zu wenige Antworten (19) für eine Aussage.") && !/ (sicher|unsicher|geraten) → |Gut kal/.test(few)
    && at.includes("Gut kalibriert") && at.includes(`sicher → ${pc(80)} richtig (10)`));
  // mean promise − share right: 0.9 − 0.8 = 0.10 is still „gut“ (the margin itself), 0.9 − 0.75 = 0.15 over it
  check(`margin ${CALIBRATION_MARGIN}: good at the edge, over beyond`, CALIBRATION_MARGIN === 0.1 && v([20, 16]).includes("Gut kalibriert") && v([20, 15]).includes("Etwas zu sicher")
    && !v([20, 16]).includes("zu sicher"));
  // 0.3 − 9/20 = −0.15 under it, 0.3 − 8/20 = −0.10 still „gut“
  check("under: guesses mostly right", v([0, 0], [0, 0], [20, 9]).includes("Unterschätzt dich") && v([0, 0], [0, 0], [20, 8]).includes("Gut kalibriert")
    && v([0, 0], [20, 15]).includes("Unterschätzt dich"));
  const none = C({ calibration: cal([]) });
  check("a module without answers", has(none, "Noch zu wenige Antworten (0) für eine Aussage.", "Sicher und falsch diese Woche: 0") && !none.includes("Kurzfragen"));

  console.log("§4 quick items, the week, the sparkline");
  const blank = CH({ calibration: cal([calMod({ trend: calMod().trend.map((w) => ({ ...w, sureRate: null })) })]) });
  check("quick items never „sicher“ (K-M3)", has(d7, `Kurzfragen „geraten“ → ${pc(40)} richtig (5)`, `Kurzfragen ohne „geraten“ → ${pc(85)} richtig (20)`)
    && !/sicher → \S+\s?% (richtig )?\((5|20)\)/.test(d7) && !C({ calibration: cal([calMod({ guessedQuick: { n: 0, right: 0 } })]) }).includes("Kurzfragen „geraten“"));
  check("sure and wrong this week (this module only)", d7.includes("Sicher und falsch diese Woche: 2") && !d7.includes("diese Woche: 7"));
  check("4-week sparkline", (c7h.match(/<div data-week=/g) ?? []).length === 4 && has(c7h, 'style="height:75%"', 'style="height:2px"', 'style="height:50%"', 'style="height:80%"')
    && c7h.includes("Woche ab 19.10.: " + pc(75)) && !blank.includes("data-week=")
    // a week whose „sicher“ answers all failed keeps a visible stub; a week without one stays flat
    && CH({ calibration: cal([calMod({ trend: calMod().trend.map((w, i) => ({ ...w, sureRate: i === 2 ? 0 : w.sureRate })) })]) }).includes('style="height:6%"'));

  console.log("§5 forecasts");
  check("this module's, Ergebnis once graded", has(d7, `01.11. · Altklausur · Prognose ${pc(60)} · Ergebnis ${pc(58)}`, `05.11. · Probeklausur · Prognose ${pc(70)} · Ergebnis ${pc(64)}`,
    `08.11. · Probeklausur · Prognose ${pc(70)}`) && !/08\.11\.[^·]+·[^·]+·[^·]+·/.test(d7) && !d7.includes("03.11."));
  check("nothing before the read", html(h(ConceptCalibration, { calibration: null, moduleCode: "M5", language: "german" })) === "");

  console.log("§6 every module, by its name");
  const derived = calMod({ moduleCode: "S:statistik-i", moduleName: "Statistik I" }), all = C({ moduleCode: undefined, calibration: cal([calMod(), derived]) });
  check("titles by moduleLabel, never a derived key", all.startsWith(`${HEAD} M5 Statistik II`) && all.includes("Statistik I sicher →") && !all.includes("S:")
    && has(C({ moduleCode: undefined }), "Statistik I", "Sicher und falsch diese Woche: 7", "03.11."));

  console.log("§7 the rail's mini card");
  const mini = (c: { n: number; right: number } | null, language = "german") => html(h(ConceptCalibrationMini, { calibration7d: c, language }));
  check("„Bei „sicher“ … · 7 Tage“, its ideal marker", plain(mini({ n: 12, right: 9 })).includes(`Bei „sicher“ ${pc(75)} richtig · 7 Tage`)
    && has(mini({ n: 12, right: 9 }), "width:75%", `left:${IDEAL.sure * 100}%`));
  check("hidden at null and at 0", mini(null) === "" && mini({ n: 0, right: 0 }) === "");

  console.log("§8 English");
  const en = C({ language: "english" });
  check("EN", has(en + plain(mini({ n: 12, right: 9 }, "english")), "Calibration How often you were right when you felt sure. 7 days 28 days",
    `sure → ${pe(80)} right (10)`, `guessed → ${pe(25)} right (4)`, "Well calibrated", `Quick items "guessed" → ${pe(40)} right (5)`, `Quick items without "guessed" → ${pe(85)} right (20)`,
    "Sure but wrong this week: 2", `1 Nov · Past paper · Forecast ${pe(60)} · Result ${pe(58)}`, `5 Nov · Mock exam · Forecast ${pe(70)} · Result ${pe(64)}`,
    `When "sure" ${pe(75)} right · 7 days`) && C({ language: "english", calibration: cal([calMod({ levels: lv([20, 15]) })]) }).includes("A bit overconfident")
    && C({ language: "english", calibration: cal([calMod({ levels: lv([0, 0], [0, 0], [20, 9]) })]) }).includes("Underconfident")
    && C({ language: "english", calibration: cal([calMod({ levels: lv([1, 1]) })]) }).includes("Too few answers yet (1) to say."));
  check("„deutsch“ reads German", C({ language: "deutsch" }).startsWith(HEAD));

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall conceptlibrary calibration checks passed");
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
