// @suite uni
// Uni-Portal, part 4 — the NotebookLM notebooks made from portal material: what counts as „the sources changed“
/*
 * npm run test:uni — pure, no network; `src/lib/uni/uni-notebook.ts › currentSignature` on rows built here (statistics
 * and maths; root rule 12). Moved whole out of tests/test-uni.ts (its size cap) when the scope "org" joined: the
 * Materialien drawer „Organisatorisches“ in one notebook (owner 2026-11-25), cut at NotebookLM's source limit.
 */
import { NLM_MAX_SOURCES, currentSignature, sourceSignature } from "../src/lib/uni/uni-notebook";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

/* ── notebook staleness ───────────────────────────────────────────────── */
console.log("notebook source signature: what counts as 'the folder changed'");
{
  const row = (did: string, folderName: string, dateText: string, sizeMb: number | null = 1, extra: Record<string, unknown> = {}) =>
    ({ did, folderName, dateText, sizeMb, fileType: "PDF", linkUrl: null, gone: false, ...extra }) as Parameters<typeof currentSignature>[0][number];
  const base = [row("1", "M8", "19.08.2026"), row("2", "M8", "20.08.2026")];

  check("stable across order", sourceSignature([base[1], base[0]]) === sourceSignature(base));
  check("a new file changes it", currentSignature([...base, row("3", "M8", "21.08.2026")], "folder", "M8") !== currentSignature(base, "folder", "M8"));
  check("a re-uploaded file (new date) changes it",
    currentSignature([row("1", "M8", "28.08.2026"), base[1]], "folder", "M8") !== currentSignature(base, "folder", "M8"));
  check("a changed size changes it",
    currentSignature([row("1", "M8", "19.08.2026", 2), base[1]], "folder", "M8") !== currentSignature(base, "folder", "M8"));

  // The two fields that must NOT move it: lastSeenAt is rewritten for every
  // row on every sync, and isNew flips the moment the file is opened in
  // TraiNex. Either one in the signature would make every notebook "stale"
  // within the hour, or the moment the owner reads a file.
  check("the portal's unread flag does NOT change it",
    currentSignature([row("1", "M8", "19.08.2026", 1, { isNew: true }), base[1]], "folder", "M8") === currentSignature(base, "folder", "M8"));

  check("another folder's files are ignored",
    currentSignature([...base, row("9", "M9", "01.01.2026")], "folder", "M8") === currentSignature(base, "folder", "M8"));
  check("a taken-down file leaves the set",
    currentSignature([base[0], { ...base[1], gone: true }], "folder", "M8") === currentSignature([base[0]], "folder", "M8"));
  check("LINK rows never count", currentSignature([...base, row("7", "M8", "01.01.2026", null, { fileType: "LINK", linkUrl: "https://x.test" })], "folder", "M8") === currentSignature(base, "folder", "M8"));
  check("a scope with nothing usable yields null", currentSignature(base, "folder", "leer") === null);
  check("material scope covers exactly one file",
    currentSignature(base, "material", "1") === sourceSignature([base[0]]));

  // scope "org": the drawer „Organisatorisches“ in one notebook — the files `hallOrgSources` names, whatever their folder
  const orga = [row("11", "01. Organisation", "01.10.2026"), row("12", "04. Prüfungswesen", "02.10.2026"), row("13", "04. Prüfungswesen", "03.10.2026", null, { fileType: "LINK", linkUrl: "https://x.test" })];
  const org = [{ did: "11", folder: "Organisation", day: "2026-10-01" }, { did: "12", folder: "Prüfungswesen", day: "2026-10-02" }, { did: "13", folder: "Prüfungswesen", day: "2026-10-03" }];
  const all = [...base, ...orga];
  check("org scope: exactly the drawer's usable files, across folders, never a module's",
    currentSignature(all, "org", "org", org) === sourceSignature([orga[0], orga[1]]));
  check("org scope: a new organisational file changes it", currentSignature([...all, row("14", "01. Organisation", "04.10.2026")], "org", "org",
    [...org, { did: "14", folder: "Organisation", day: "2026-10-04" }]) !== currentSignature(all, "org", "org", org));
  check("org scope: a module's new file does not", currentSignature([...all, row("3", "M8", "21.08.2026")], "org", "org", org) === currentSignature(all, "org", "org", org));
  check("org scope without the drawer's files: null", currentSignature(all, "org", "org") === null);
  // one file a day, shuffled into the drawer's order: the cut goes by date, not by position
  const dayOf = (i: number) => new Date(Date.UTC(2025, 0, 1) + i * 86_400_000).toISOString().slice(0, 10);
  const many = Array.from({ length: NLM_MAX_SOURCES + 5 }, (_, i) => (i * 7) % (NLM_MAX_SOURCES + 5))
    .map((d) => row(`${100 + d}`, "01. Organisation", dayOf(d).split("-").reverse().join(".")));
  const manyOrg = many.map((m) => ({ did: m.did, folder: "Organisation", day: m.dateText.split(".").reverse().join("-") }));
  const oldest = ["100", "101", "102", "103", "104"];
  check(`org scope past NotebookLM's ${NLM_MAX_SOURCES} sources: the newest ${NLM_MAX_SOURCES}, the oldest five left out`,
    currentSignature(many, "org", "org", manyOrg) === sourceSignature(many.filter((m) => !oldest.includes(m.did))));
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nuni part 4 (notebook source signatures, folder, file and org scope): all checks passed");
