// @suite helptip
// The „?“ beside a label ([owner, 2026-12-30]: explanations are hidden until asked for): src/components/ui/HelpTip.tsx shut — its
// button's name and state, the text in the markup but not on screen, a control's `aria-describedby` that reaches it — the CSS that
// hides it, and the settings switches as its users: name, „?“ and switch, no paragraph. No DOM library, no network.
import fs from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdvancedSettings } from "../src/components/settings/AdvancedSettings";
import { T1OnlySwitch } from "../src/components/concepts/ConceptScopeSwitch";
import { HelpTip } from "../src/components/ui/HelpTip";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const noop = () => {};
/** The markup without the shut panels: what stands on screen. */
const onScreen = (html: string) => html.replace(/<span id="[^"]*" role="note" popover="manual" class="help-pop">.*?<\/span>/g, "");

console.log("§1 the button and its shut panel");
{
  const tip = (language: string) => renderToStaticMarkup(h(HelpTip, { about: "Median", language, id: "m-help", children: "Der mittlere Wert der sortierten Reihe." }));
  const de = tip("german"), en = tip("english");
  check("the button names what it explains, German unless the account is English", de.includes('aria-label="Erklärung: Median"') && tip("deutsch").includes('aria-label="Erklärung: Median"')
    && en.includes('aria-label="What is this? Median"'), de);
  check("shut: aria-expanded false, the panel named in aria-controls, not marked open", de.includes('aria-expanded="false"') && de.includes('aria-controls="m-help"') && !de.includes("data-open"), de);
  check("the text is in the markup all the same, right after its button (a screen reader's place for it)",
    /<\/button><span id="m-help" role="note" popover="manual" class="help-pop">Der mittlere Wert der sortierten Reihe\.<\/span><\/span>$/.test(de), de);
  check("a plain button, never a submit; not printed", de.includes('type="button"') && de.includes("print:hidden"));
}

console.log("§2 the CSS: hidden unless open");
{
  const css = fs.readFileSync("src/app/globals.css", "utf8");
  check("`.help-pop:not([data-open])` is display: none", /\.help-pop:not\(\[data-open\]\) \{\s*display: none;/.test(css));
}

console.log("§3 its users: a switch is its name, „?“ and the switch");
{
  const sw = renderToStaticMarkup(h(T1OnlySwitch, { on: false, busy: false, onChange: noop, de: true, base: "m" }));
  const id = /aria-describedby="([^"]*)"/.exec(sw)?.[1] ?? "";
  check("a scope switch: its explanation describes the switch, but does not stand on screen", id !== "" && sw.includes(`<span id="${id}" role="note"`)
    && sw.includes("T2 ruht") && !onScreen(sw).includes("T2 ruht") && onScreen(sw).includes("Nur T1 lernen"), onScreen(sw));
  const noted = renderToStaticMarkup(h(T1OnlySwitch, { on: true, busy: false, onChange: noop, de: true, base: "m", kind: "sprint", note: "Startet am 12.01." }));
  const both = (/aria-describedby="([^"]*)"/.exec(noted)?.[1] ?? "").split(" ");
  check("…its note (his state) does, and describes the switch too", onScreen(noted).includes("Startet am 12.01.") && both.length === 2 && both.every((x) => noted.includes(`id="${x}"`)), both.join(" "));
  const adv = (language: string) => renderToStaticMarkup(h(AdvancedSettings, { language, settingsTab: "advanced", chemEnabled: false, chemBusy: false, toggleChemMode: async () => {},
    conceptImages: true, conceptImagesBusy: false, toggleConceptImages: async () => {} } as never));
  for (const language of ["german", "english"]) {
    const html = adv(language);
    check(`the settings' „Erweitert“ (${language}): two switches, two „?“, no paragraph`, (html.match(/data-help=""/g) ?? []).length === 2 && (html.match(/role="switch"/g) ?? []).length === 2
      && !/<p[ >]/.test(onScreen(html)), onScreen(html).slice(0, 300));
  }
}

if (failures) { console.error(`\nhelptip: ${failures} check(s) FAILED`); process.exit(1); }
console.log("\nhelptip: all checks passed");
