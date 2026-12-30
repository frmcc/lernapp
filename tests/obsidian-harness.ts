// tooling · what the Obsidian export's test files share: the check counter, a stored link, a small world (suite obsidian)
/*
 * tests/test-obsidian.ts (link rules, vault), -notes.ts (a lecture's and a concept's note), -db.ts (the reads and the
 * route on a database) and -sync.ts (the script against a local server) all import this. Statistics content only.
 */
import type { StoredLink } from "../src/lib/concepts/obsidian-links";
import type { VaultWorld } from "../src/lib/concepts/obsidian-vault";

let failed = 0;
export function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failed++; console.error(`  ✗ FAIL ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); }
}
/** Ends a test file: exit 1 with the count when a check failed. */
export function finish(file: string): void {
  if (failed) {
    console.error(`\n✗ obsidian (${file}): ${failed} failed`);
    process.exit(1);
  }
  console.log(`\n✓ obsidian (${file}): all passed`);
}

/** A stored link as the Reader writes one; `o` makes it a builder's, a linker's, a stated one. */
export const link = (fromId: string, toId: string, type: StoredLink["type"], o: Partial<StoredLink> = {}): StoredLink =>
  ({ fromId, toId, type, basis: "reasoning", origin: "reader", status: "active", feature: "", ...o });

export const KERN0 = { new: 0, learning: 0, secure: 0, lapsed: 0, dormant: 0 };
/** Two modules of one semester, three lectures, seven concepts — three of them named „Varianz“ in some spelling. */
export function worldOf(de: boolean): VaultWorld {
  return {
    de,
    modules: [
      { key: "3|Statistik II", semester: 3, name: "Statistik II", code: "M5", exams: [{ label: "Klausur", day: "2027-02-12" }], kern: { ...KERN0, secure: 2, learning: 1 } },
      { key: "3|Analysis I", semester: 3, name: "Analysis I", code: "S:analysis-i", exams: [], kern: { ...KERN0 } },
    ],
    lectures: [
      { id: "l1", moduleKey: "3|Statistik II", no: 1, title: "Streuungsmaße: Varianz/SD?", summary: "Wie stark Werte streuen.", day: "2026-11-02", order: 100, kern: 2, concepts: 4 },
      { id: "l2", moduleKey: "3|Statistik II", no: 2, title: "Schätzen", summary: "", day: "2026-11-09", order: 200, kern: 1, concepts: 1 },
      { id: "l3", moduleKey: "3|Analysis I", no: 1, title: "Folgen", summary: "", day: "2026-11-04", order: 150, kern: 0, concepts: 2 },
    ],
    concepts: [
      { id: "var", lectureId: "l1", name: "Varianz", kern: true, born: 1 }, { id: "sd", lectureId: "l1", name: "Standardabweichung", kern: true, born: 2 },
      { id: "range", lectureId: "l1", name: "Spannweite", kern: false, born: 3 }, { id: "q", lectureId: "l1", name: "Was ist ein Quartil?", kern: false, born: 4 },
      { id: "se", lectureId: "l2", name: "Standardfehler", kern: true, born: 5 },
      { id: "var2", lectureId: "l3", name: "varianz", kern: false, born: 6 }, { id: "var3", lectureId: "l3", name: "Varianz", kern: false, born: 7 },
    ],
  };
}
