// @suite conceptlibrary
// [owner, 2026-11-24] „Umbenennen“ on a module card. §1 the hook (`useModuleRename`) through useConceptDesk in a fake DOM (as
// tests/test-concept-library-17.ts): the form opens with the module's name, the request carries the trimmed name, a refusal
// stays in the form in his words, a rename reads the library and the day anew, moves the upload preset and keeps the card
// unfolded under its new key; an unchanged name sends nothing; a module that is gone closes the form. §2 the card: the pencil
// beside the name above the band's fold toggle, the form in the name's place, its refusal line, Enter and Escape.
// react-dom/client under act, a recording fetch; statistics content (root rule 12). The server's half: suite conceptrename.
import React, { act, createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptModuleCard, type ConceptModuleCardProps } from "../src/components/concepts/ConceptModuleCard";
import { ModuleRenameForm } from "../src/components/concepts/ConceptModuleRename";
import { useConceptDesk, type UseConceptDeskParams, type UseConceptDeskResult } from "../src/hooks/useConceptDesk";
import type { ConceptTeamLibraryData } from "../src/lib/concepts/concept-contract";
import type { ConceptModuleSummary } from "../src/lib/concepts/library-views";
import { dayView, params, teamDeck } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (v: unknown) => JSON.stringify(v);

// ── the fake DOM (tests/test-concept-library-13.ts's): timers never fire, effects run under act ──
const noop = (): void => {};
let timerSeq = 0;
const win = { setTimeout: () => ++timerSeq, setInterval: () => ++timerSeq, clearTimeout: noop, clearInterval: noop, addEventListener: noop, removeEventListener: noop,
  HTMLIFrameElement: class {}, event: undefined, document: {} as unknown };
const doc = { nodeType: 9, visibilityState: "visible", activeElement: null, body: null, defaultView: win, addEventListener: noop, removeEventListener: noop };
win.document = doc;
const store = new Map<string, string>();
const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
for (const [k, v] of Object.entries({ window: win, document: doc, localStorage, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });

// ── a recording fetch: the team summary, the desk's reads, the rename ──
type Call = { method: string; url: string; body?: unknown };
type Reply = { status: number; body: unknown };
let calls: Call[] = [];
const toasts: string[] = [], presets: string[] = [];
const S3 = { semester: 3, subjectMain: "Statistik II" }, M1 = { semester: 1, subjectMain: "Mathematik I" };
const summaryOf = (name: string) => ({ engine: "team", modules: [{ ...M1, moduleCode: "MA1", moduleName: "Mathematik I" }, { semester: 3, subjectMain: name, moduleCode: "M5", moduleName: name }],
  lectures: [{ id: "L1", uploadId: "U1", semester: 3, subjectMain: name }, { id: "L9", uploadId: "U9", ...M1 }] }) as unknown as ConceptTeamLibraryData;
let summary = summaryOf("Statistik II");
let renameReply: () => Reply = () => ({ status: 500, body: {} });
const quietDay = dayView({ building: [], pendingIds: [], pendingGrades: 0, results: [] });
const reply = (c: Call): Reply => {
  if (c.url === "/api/concepts/module" && c.method === "POST") return renameReply();
  if (c.url === "/api/concepts/library") return { status: 200, body: summary };
  if (c.url === "/api/concepts/deck") return { status: 200, body: teamDeck(quietDay) };
  if (c.url === "/api/concepts/profiles") return { status: 200, body: { profiles: [], exams: [], readiness: [], calibration: { d7: null, d28: null }, mocks: [] } };
  if (c.url === "/api/concepts/queue") return { status: 200, body: { lectures: [], pendingGrades: 0, ungraded: 0, background: { queued: 0, parked: 0, waiting: null } } };
  return { status: 404, body: { error: "Not Found" } };
};
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const c: Call = { method: init?.method ?? "GET", url: String(input), ...(typeof init?.body === "string" ? { body: JSON.parse(init.body) as unknown } : {}) };
  calls.push(c);
  const r = reply(c);
  return new Response(JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;
const drain = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
async function step(fn: () => unknown): Promise<void> {
  calls = [];
  const error = console.error;
  console.error = noop;
  try { await act(async () => { await fn(); await drain(); }); } finally { console.error = error; }
}
const box = () => ({ nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop }) as unknown as Element;

let out: UseConceptDeskResult | null = null, root: Root | null = null;
const lib = () => { if (!out?.conceptLibrary) throw new Error("no library bundle"); return out.conceptLibrary; };
const seenOut = (r: UseConceptDeskResult) => { out = r; };
function Probe({ p }: { p: UseConceptDeskParams }) { seenOut(useConceptDesk(p)); return null; }
async function mount() {
  const p = params({ activeTab: "library", activeTabRef: { current: "library" }, initialConceptDeck: teamDeck(quietDay), addToast: (_v, m) => toasts.push(m), setActiveTab: noop,
    renamePreset: (from, to) => void presets.push(`${from}→${to}`) });
  const r = (root = createRoot(box()));
  await step(() => r.render(h(Probe, { p })));
}

async function hook() {
  console.log("§1 the hook: the form's state and the request");
  await mount();
  const posts = () => calls.filter((c) => c.method === "POST");
  check("nothing is being renamed on arrival", lib().rename.editing === null && lib().rename.busy === false);
  await step(() => lib().toggleModule("3|Statistik II"));
  await step(() => lib().rename.open(S3));
  check("the pencil opens the form on that card with the module's name, no request", js(lib().rename.editing) === js({ key: "3|Statistik II", draft: "Statistik II", error: null }) && calls.length === 0);
  await step(() => lib().rename.setDraft("Statistik II"));
  await step(() => lib().rename.save(S3, "  Statistik   II "));
  check("the name it has (spaces aside): the form closes, nothing is sent", lib().rename.editing === null && posts().length === 0);
  await step(() => lib().rename.open(S3));
  await step(() => lib().rename.setDraft("Mathematik I"));
  renameReply = () => ({ status: 409, body: { error: "taken" } });
  await step(() => lib().rename.save(S3, "Mathematik I"));
  check("a refusal stays in the form in his words: the typed name kept, no reload, no preset moved, no toast",
    js(lib().rename.editing) === js({ key: "3|Statistik II", draft: "Mathematik I", error: "In diesem Semester gibt es schon ein Modul mit diesem Namen." })
    && js(posts().map((c) => [c.url, c.body])) === js([["/api/concepts/module", { semester: 3, subjectMain: "Statistik II", name: "Mathematik I" }]])
    && !calls.some((c) => c.url === "/api/concepts/library") && presets.length === 0 && toasts.length === 0, [lib().rename.editing, calls]);
  for (const [error, text] of [["busy", "Für dieses Modul läuft gerade etwas (Runde, Upload oder Aufbau) — danach umbenennen."], ["code_taken", "Der Modulcode des neuen Namens gehört schon zu einem anderen Modul."],
    ["name", "Bitte einen Namen eingeben (höchstens 200 Zeichen)."], ["x", "Nicht gespeichert — nochmal versuchen."]] as const) {
    renameReply = () => ({ status: error === "name" ? 400 : 409, body: { error } });
    await step(() => lib().rename.save(S3, "Stochastik"));
    check(`…„${error}“ reads „${text.slice(0, 36)}…“`, lib().rename.editing?.error === text, lib().rename.editing);
  }
  await step(() => lib().rename.setDraft("Statistik 2"));
  check("typing again clears the refusal", js(lib().rename.editing) === js({ key: "3|Statistik II", draft: "Statistik 2", error: null }));
  renameReply = () => { summary = summaryOf("M5 Statistik 2"); return { status: 200, body: { ok: true, subjectMain: "M5 Statistik 2" } }; };
  await step(() => lib().rename.save(S3, "  M5   Statistik 2 "));
  check("renamed: the request carries the trimmed name; the library and the day are read anew, the upload preset follows, the form closes with a toast",
    js(posts()[0]?.body) === js({ semester: 3, subjectMain: "Statistik II", name: "M5 Statistik 2" }) && calls.some((c) => c.url === "/api/concepts/library")
    && calls.some((c) => c.url === "/api/concepts/deck") && js(presets) === js(["Statistik II→M5 Statistik 2"]) && lib().rename.editing === null
    && js(toasts) === js(["Umbenannt in „M5 Statistik 2“."]) && lib().team?.modules.some((m) => m.subjectMain === "M5 Statistik 2") === true, [calls.map((c) => c.url), presets, toasts]);
  check("…the card stays unfolded under its new key", lib().openModules.has("3|M5 Statistik 2"), [...lib().openModules]);
  const NEW = { semester: 3, subjectMain: "M5 Statistik 2" };
  await step(() => lib().rename.open(NEW));
  renameReply = () => ({ status: 404, body: { error: "not_found" } });
  await step(() => lib().rename.save(NEW, "Statistik III"));
  check("a module that is gone (renamed on another device): the form closes and the library is read anew", lib().rename.editing === null && calls.some((c) => c.url === "/api/concepts/library"));
  await act(async () => { root?.unmount(); });
}

// ── §2 the card, called as React renders it ──
type P = Record<string, unknown>;
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
function callWith<T>(H: Record<string, unknown>, fn: () => T): T { const prev = internals.H; internals.H = H; try { return fn(); } finally { internals.H = prev; } }
const FAKE = { useRef: (v: unknown) => ({ current: v }), useEffect: noop, useLayoutEffect: noop, useState: (v: unknown) => [v, noop], useCallback: (f: unknown) => f };
/** The host elements of a tree by type, components called through. */
function hosts(node: ReactNode, type: string, found: ReactElement<P>[] = []): ReactElement<P>[] {
  if (Array.isArray(node)) { node.forEach((n) => hosts(n as ReactNode, type, found)); return found; }
  if (!isValidElement<P>(node)) return found;
  if (node.type === type) found.push(node);
  if (typeof node.type === "function") return hosts(callWith(FAKE, () => (node.type as (p: P) => ReactNode)(node.props)), type, found);
  return hosts(node.props.children as ReactNode, type, found);
}
const buttons = (node: ReactNode) => hosts(node, "button");
const MOD: ConceptModuleSummary = { moduleCode: "M5", moduleName: "Statistik II", ...S3, lectureCount: 2, exams: [], profile: "missing", openProposals: 0, dormant: false,
  predecessor: null, backfillable: 0, backfill: null };
const cardProps = (o: Partial<ConceptModuleCardProps> = {}): ConceptModuleCardProps => ({ module: MOD, lectures: [], language: "german", sections: { exam: false, lectures: true },
  onSection: noop, focused: false, exam: "EXAM", onRebuildAll: noop, onFillProfile: noop, rows: {} as ConceptModuleCardProps["rows"], ...o });
function card() {
  console.log("§2 the card: the pencil and the form");
  const fold = { onToggleOpen: noop };
  const shut = renderToStaticMarkup(h(ConceptModuleCard, cardProps({ ...fold, open: false })));
  // „Umbenennen“ (owner, 2026-11-24): a pencil beside the name, above the stretched toggle; the form in the name's place
  const seen: string[] = [];
  const renameOff = { onOpen: () => void seen.push("open"), form: null };
  const form = { draft: "M5 Statistik 2", busy: false, error: null as string | null, onDraft: (v: string) => void seen.push(`draft:${v}`), onSave: () => void seen.push("save"), onCancel: () => void seen.push("cancel") };
  const pencil = renderToStaticMarkup(h(ConceptModuleCard, cardProps({ ...fold, open: false, rename: renameOff })));
  const editing = renderToStaticMarkup(h(ConceptModuleCard, cardProps({ ...fold, open: false, rename: { ...renameOff, form } })));
  const refused = renderToStaticMarkup(h(ConceptModuleCard, cardProps({ rename: { ...renameOff, form: { ...form, busy: true, error: "In diesem Semester gibt es schon ein Modul mit diesem Namen." } } })));
  check("rename offered: a pencil named „M5 Statistik II umbenennen“ above the band's toggle; without the prop none",
    /<button type="button" data-tap="module-rename" aria-label="M5 Statistik II umbenennen" class="[^"]*relative z-\[1\]/.test(pencil) && pencil.includes(">M5 Statistik II</h2>")
    && !shut.includes("module-rename") && renderToStaticMarkup(h(ConceptModuleCard, cardProps({ rename: renameOff, language: "english" }))).includes('aria-label="Rename M5 Statistik II"'));
  check("…while renaming: the name's field with „Speichern“ and „Abbrechen“ in the heading's place (no heading, no pencil), the fold toggle kept",
    /<form class="relative z-\[1\][^"]*"><input[^>]*value="M5 Statistik 2"/.test(editing) && editing.includes('aria-label="Neuer Name des Moduls"') && editing.includes(">Speichern</button>")
    && editing.includes(">Abbrechen</button>") && !editing.includes("</h2>") && !editing.includes('data-tap="module-rename"') && editing.includes('data-tap="module-fold"'));
  check("…a refusal is the form's alert line, named by the field; while it saves the buttons read busy",
    /aria-invalid="true" aria-describedby="concept-module-3-Statistik-II-rename-error"/.test(refused)
    && refused.includes('<p id="concept-module-3-Statistik-II-rename-error" role="alert"') && refused.includes("gibt es schon ein Modul mit diesem Namen.") && refused.includes(">Speichert …</button>")
    && (refused.match(/aria-disabled="true"/g) ?? []).length === 2);
  const tapsOf = (o: Partial<ConceptModuleCardProps>) => buttons(h(ConceptModuleCard, cardProps(o)));
  (tapsOf({ rename: renameOff }).find((b) => b.props["data-tap"] === "module-rename")?.props.onClick as (() => void) | undefined)?.();
  check("the pencil's tap opens the form, nothing else", js(seen) === js(["open"]));
  const formOf = (o: Partial<typeof form>) => h(ModuleRenameForm, { ...form, ...o, de: true, id: "x" });
  const input = hosts(formOf({}), "input")[0], formEl = hosts(formOf({}), "form")[0];
  let stopped = 0;
  const key = (k: string) => (input.props.onKeyDown as (e: unknown) => void)({ key: k, preventDefault: () => { stopped++; }, stopPropagation: () => { stopped++; } });
  seen.length = 0;
  key("a"); key("Enter");
  (input.props.onChange as (e: unknown) => void)({ target: { value: "Statistik 3" } });
  (formEl.props.onSubmit as (e: unknown) => void)({ preventDefault: noop });
  key("Escape");
  check("the form: typing reports the draft, Enter (the form's submit) saves, Escape cancels and is consumed there (the dashboard's Escape cascade closes nothing else)",
    js(seen) === js(["draft:Statistik 3", "save", "cancel"]) && stopped === 2, [seen, stopped]);
  seen.length = 0;
  const busyForm = formOf({ busy: true });
  (hosts(busyForm, "form")[0].props.onSubmit as (e: unknown) => void)({ preventDefault: noop });
  (buttons(busyForm).find((b) => b.props.type === "button")?.props.onClick as () => void)();
  check("…while it saves, neither „Speichern“ nor „Abbrechen“ does anything", seen.length === 0);
}

async function main() {
  await hook();
  card();
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptlibrary (-19, „Umbenennen“): all checks passed");
  process.exit(0);
}
main().catch((err) => { console.error(err); process.exit(1); });
