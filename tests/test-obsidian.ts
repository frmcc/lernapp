// @suite obsidian
// The Obsidian export, file 1 of 5: which links a note shows, and the vault's names, links and root notes
/*
 * npm run test:obsidian — the owner's ask (2026-11-26): his Konzept-Lernen as a tree of notes in his Obsidian vault, with
 * connections that are „not wonky“, kept current by a script on his Mac. The suite's five files pin:
 *   §1 the link rules — a list of siblings is no confusion, a pair is; what stands behind a link decides (obsidian-links.ts)
 *   §2 the vault — file names, one namespace, links, properties, weeks, his part of a note (obsidian-vault.ts, -user-part.ts)
 *   §3 the notes — a lecture's and a concept's, German and English (test-obsidian-notes.ts)
 *   §4 the reads, §5 the route and its read-only key — on a throwaway SQLite (test-obsidian-db.ts)
 *   §6 the sync script against a local HTTP server (test-obsidian-sync.ts)
 *   §7 the plugin's sync on an in-memory vault, §8 the plugin as a download (test-obsidian-plugin.ts)
 * No dotenv, no Turso, no model call. Statistics only (root rule 12).
 */
import * as K from "../src/lib/concepts/obsidian-links";
import * as U from "../src/lib/concepts/obsidian-user-part";
import * as Vault from "../src/lib/concepts/obsidian-vault";
import { check, finish, link, worldOf } from "./obsidian-harness";

// §1
function linkRules() {
  console.log("§1 the link rules");
  // the four scale levels are all marked confusable with each other; Median and Mittelwert are a pair
  const scales = ["nominal", "ordinal", "intervall", "verhaeltnis"];
  const clique = scales.flatMap((a, i) => scales.slice(i + 1).map((b) => link(a, b, "CONFUSED_WITH")));
  const pair = link("median", "mittelwert", "CONFUSED_WITH");
  const chain = [link("a", "b", "CONFUSED_WITH"), link("b", "c", "CONFUSED_WITH")];   // a–b–c without a–c: two pairs
  const sib = K.siblingPairs([...clique, pair, ...chain]);
  check("every pair of a list of four is a sibling pair", clique.every((e) => sib.has([e.fromId, e.toId].sort().join("|"))) && sib.size === 6, [...sib]);
  check("a pair, and a chain without its third side, are not", !sib.has("median|mittelwert") && !sib.has("a|b") && !sib.has("b|c"));
  check("a builder's contrast inside the list does not count as a guess: it neither makes nor is a sibling pair",
    K.siblingPairs([link("x", "y", "CONFUSED_WITH"), link("y", "z", "CONFUSED_WITH"), link("x", "z", "CONFUSED_WITH", { origin: "builder", basis: "builder", feature: "n − 1" })]).size === 0);
  check("a removed side breaks the list", K.siblingPairs([link("x", "y", "CONFUSED_WITH"), link("y", "z", "CONFUSED_WITH"), link("x", "z", "CONFUSED_WITH", { status: "removed" })]).size === 0);

  const none = new Set<string>();
  check("builds on: the Reader's and a builder's always, a linker's only where the slides state it",
    K.isShownLink(link("a", "b", "DEPENDS_ON"), none) && K.isShownLink(link("a", "b", "DEPENDS_ON", { origin: "builder", basis: "builder" }), none)
    && !K.isShownLink(link("a", "b", "DEPENDS_ON", { origin: "linker" }), none) && K.isShownLink(link("a", "b", "DEPENDS_ON", { origin: "linker", basis: "source" }), none));
  check("easily confused: a builder's contrast, a stated one, a guessed pair — never a guessed sibling pair, never a linker's reasoning",
    K.isShownLink(link("a", "b", "CONFUSED_WITH", { origin: "builder", basis: "builder", feature: "x" }), none) && K.isShownLink(link("a", "b", "CONFUSED_WITH", { origin: "linker", basis: "source", feature: "x" }), none)
    && K.isShownLink(pair, sib) && !K.isShownLink(clique[0], sib) && !K.isShownLink(link("a", "b", "CONFUSED_WITH", { origin: "linker", feature: "x" }), none));
  check("the other types only stated or by a builder; nothing rejected, removed or looping; a SAME_AS also while proposed",
    !K.isShownLink(link("a", "b", "EXPLAINS", { origin: "linker" }), none) && K.isShownLink(link("a", "b", "EXPLAINS", { origin: "linker", basis: "source" }), none)
    && !K.isShownLink(link("a", "b", "DEPENDS_ON", { status: "rejected" }), none) && !K.isShownLink(link("a", "a", "DEPENDS_ON"), none)
    && K.isShownLink(link("a", "b", "SAME_AS", { status: "proposed", basis: "name", origin: "code" }), none) && !K.isShownLink(link("a", "b", "SAME_AS", { status: "applied" }), none));

  const all = [link("sd", "var", "DEPENDS_ON"), link("se", "sd", "DEPENDS_ON"), link("sd", "var", "CONFUSED_WITH"),
    link("var", "sd", "CONFUSED_WITH", { origin: "builder", basis: "builder", feature: "Wurzel" }), link("sd", "gone", "DEPENDS_ON"), ...clique];
  const mine = K.linksOf("sd", all, K.siblingPairs(all), (id) => id !== "gone");
  check("a concept's links from its side: builds on, needed for, one line per partner (the stated difference wins), unknown ends dropped",
    JSON.stringify(mine) === JSON.stringify([{ role: "buildsOn", type: "DEPENDS_ON", otherId: "var", feature: "" }, { role: "neededFor", type: "DEPENDS_ON", otherId: "se", feature: "" },
      { role: "confused", type: "CONFUSED_WITH", otherId: "var", feature: "Wurzel" }]), mine);

  const mix = K.mixUpsOf([{ conceptId: "var", confusedWith: "sd", day: "2026-11-03" }, { conceptId: "var", confusedWith: "sd", day: "2026-11-12" },
    { conceptId: "var", confusedWith: "range", day: "2026-11-20" }, { conceptId: "var", confusedWith: "gone", day: "2026-11-21" }, { conceptId: "var", confusedWith: null, day: "2026-11-22" },
    { conceptId: "sd", confusedWith: "sd", day: "2026-11-22" }], (id) => id !== "gone");
  check("his mix-ups: counted per partner with the last day, the most frequent first; unknown partners, none and itself dropped",
    JSON.stringify([...mix]) === JSON.stringify([["var", [{ otherId: "sd", times: 2, lastDay: "2026-11-12" }, { otherId: "range", times: 1, lastDay: "2026-11-20" }]]]), [...mix]);
}

// §2
function vault() {
  console.log("§2 the vault");
  check("a file name holds no forbidden character, no leading dot, no trailing dot or space, and is cut",
    Vault.noteName(' a/b\\c:d*e?f"g<h>i|j#k^l[m]n ', "x") === "a b c d e f g h i j k l m n" && Vault.noteName("..versteckt.", "x") === "versteckt"
    && Vault.noteName("  ", "x") === "x" && [...Vault.noteName("ä".repeat(300), "x")].length === Vault.NAME_MAX, Vault.noteName(' a/b\\c:d*e?f"g<h>i|j#k^l[m]n ', "x"));
  const w = worldOf(true), names = Vault.vaultNames(w);
  check("module, lecture and concept paths: semester → module → lecture → concept",
    Vault.pathOf(names.modules.get("3|Statistik II")!) === "3. Semester/Statistik II/Statistik II.md"
    && Vault.pathOf(names.lectures.get("l1")!) === "3. Semester/Statistik II/VL 01 · Streuungsmaße Varianz SD/VL 01 · Streuungsmaße Varianz SD.md"
    && Vault.pathOf(names.concepts.get("sd")!) === "3. Semester/Statistik II/VL 01 · Streuungsmaße Varianz SD/Standardabweichung.md", [...names.lectures.values()].map(Vault.pathOf));
  check("one name once in the whole export, case ignored: the older keeps it, the next gets its module, the third module and lecture",
    names.concepts.get("var")!.base === "Varianz" && names.concepts.get("var2")!.base === "varianz (Analysis I)" && names.concepts.get("var3")!.base === "Varianz (Analysis I · VL 01)"
    && new Set([names.start, names.timeline, ...names.modules.values(), ...names.lectures.values(), ...names.concepts.values()].map((r) => r.base.toLowerCase())).size === 2 + 2 + 3 + 7);
  check("a text opens no link and no comment; a link shows the real name where the file's differs",
    Vault.md("a [[b]]\n c %% d") === "a \\[\\[b]] c %\\% d" && Vault.wiki(names.concepts.get("q")!, "Was ist ein Quartil?") === "[[Was ist ein Quartil|Was ist ein Quartil?]]"
    && Vault.wiki(names.concepts.get("sd")!, "Standardabweichung") === "[[Standardabweichung]]" && Vault.wiki({ base: "x", dir: "" }, "a|b [c]") === "[[x|a¦b c]]");
  check("properties: a day stays a date, text is quoted, null is left out",
    Vault.properties([["a", "2026-11-02"], ["b", 'x "y"'], ["c", null], ["d", true], ["e", 3], ["tags", ["lernen/kern"]]]) === '---\na: 2026-11-02\nb: "x \\"y\\""\nd: true\ne: 3\ntags: ["lernen/kern"]\n---');
  check("ISO weeks: a Monday, a Sunday, the year's turn",
    JSON.stringify(Vault.weekOf("2026-11-02")) === JSON.stringify({ year: 2026, week: 45, monday: "2026-11-02", sunday: "2026-11-08" })
    && Vault.weekOf("2026-11-08").week === 45 && Vault.weekOf("2027-01-01").week === 53 && Vault.weekOf("2027-01-01").year === 2026 && Vault.weekOf("2027-01-04").week === 1);

  const note = Vault.closeNote(["# Varianz"], true);
  check("a note ends with his heading and the mark; nothing written reads as nothing", note.endsWith(`## Meine Notizen\n${U.USER_MARK}\n`) && U.userPartOf(note) === "" && U.userPartOf("# x") === "");
  const written = `${note}\nMein Merksatz: durch n − 1.\n`;
  check("what he writes under the mark is his part, and comes back under a rewritten note", U.userPartOf(written) === "\nMein Merksatz: durch n − 1.\n"
    && U.withUserPart(Vault.closeNote(["# Varianz", "neu"], true), written) === `${Vault.closeNote(["# Varianz", "neu"], true)}Mein Merksatz: durch n − 1.\n`
    && U.withUserPart(note, null) === note && U.withUserPart(note, "eine fremde Notiz") === note);
  check("a second rewrite changes nothing more (idempotent)", U.withUserPart(note, U.withUserPart(note, written)) === U.withUserPart(note, written));
  check("a note names its row in its properties; any other note names none",
    U.noteIdOf(Vault.startNote(w, names).body) === "start" && U.noteIdOf("# Meine eigene Notiz\nlernen_id: \"x\"") === null && U.noteIdOf("---\ntitel: x\n---\n") === null);

  const start = Vault.startNote(w, names).body, timeline = Vault.timelineNote(w, names).body, mod = Vault.moduleNote(w.modules[0], w, names).body;
  check("the start note links the timeline and the modules and names the colour tags", start.includes("[[Lernen · Zeitleiste]]") && start.includes("- [[Analysis I]] — 3. Semester")
    && start.includes("`tag:#lernen/sitzt`") && start.includes("`tag:#lernen/falsch`"), start);
  const weeks = timeline.split("\n").filter((l) => l.startsWith("### ") || l.startsWith("- "));
  check("the timeline: weeks oldest first, lectures of both modules by day, the exam in its week",
    JSON.stringify(weeks) === JSON.stringify(["### KW 45 · 02.11.2026 – 08.11.2026", "- 02.11.2026 · [[VL 01 · Streuungsmaße Varianz SD]] · [[Statistik II]]", "- 04.11.2026 · [[VL 01 · Folgen]] · [[Analysis I]]",
      "### KW 46 · 09.11.2026 – 15.11.2026", "- 09.11.2026 · [[VL 02 · Schätzen]] · [[Statistik II]]", "### KW 6 · 08.02.2027 – 14.02.2027", "- 12.02.2027 · **Klausur** [[Statistik II]]"]), weeks);
  check("the module note: its code and name, the exam, its lectures in his order, where the Kern concepts stand",
    mod.includes("# M5 Statistik II") && mod.includes("klausur: 2027-02-12") && mod.includes("- 12.02.2027 · Klausur")
    && mod.indexOf("[[VL 01 · Streuungsmaße Varianz SD]] — hochgeladen am 02.11.2026 · 2 Kern · 4 Konzepte") < mod.indexOf("[[VL 02 · Schätzen]]") && mod.includes("2 sitzt · 1 lernt"), mod);
  check("a derived module code never shows", Vault.moduleNote(w.modules[1], w, names).body.includes("# Analysis I\n"));
  const en = worldOf(false), enNames = Vault.vaultNames(en);
  check("English: the folder, the lecture word, the tags", Vault.pathOf(enNames.lectures.get("l2")!) === "Semester 3/Statistik II/Lecture 02 · Schätzen/Lecture 02 · Schätzen.md"
    && Vault.startNote(en, enNames).body.includes("`tag:#learning/secure`") && Vault.timelineNote(en, enNames).body.includes("### Week 45 · 2026-11-02 – 2026-11-08"));
  check("the graph's colour groups: hubs first, then a concept by its state", JSON.stringify(Vault.graphGroups(true).map((g) => g.query)) === JSON.stringify(["tag:#lernen/modul", "tag:#lernen/vorlesung",
    "tag:#lernen/falsch", "tag:#lernen/lernt", "tag:#lernen/sitzt", "tag:#lernen/neu", "tag:#lernen/ruht"]) && Vault.graphGroups(true).every((g) => Number.isInteger(g.rgb) && g.rgb > 0 && g.rgb <= 0xffffff));
  check("an empty account still gets a start note and a timeline", Vault.startNote({ de: true, modules: [], lectures: [], concepts: [] }, Vault.vaultNames({ de: true, modules: [], lectures: [], concepts: [] })).body.includes("Noch nichts hochgeladen."));
}

linkRules();
vault();
finish("test-obsidian.ts");
