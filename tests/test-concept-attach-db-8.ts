// @suite conceptattachdb
/**
 * Kontrollfragen and seminar slides attached to a team upload, part 8 — §10d the Uni-Portal files the attach section offers
 * (spec §2.13 „uni“, `concept-attach-queries.ts › uniOptionsFor`), run with `npm run test:conceptattachdb`; split off
 * tests/test-concept-attach-db-4.ts at its size cap. A throwaway SQLite through `prisma db push`, no dotenv, no Turso, no
 * model call, no portal; statistics only (root rule 12).
 *   §10d the portal list: PDF and Word, the module's folders, at most 12, preselected, the question lists, seminars and
 *       exercises before the lectures (a seminar survives the cap in a 13-lecture module); a folder by its code or its title.
 */
import { check, failures, openDb, world } from "./concept-attach-db-harness";

const js = (x: unknown) => JSON.stringify(x);

async function main() {
  const db = await openDb("concept-attach-db-8");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptattachdb (tests/test-concept-attach-db-8.ts: the Uni-Portal list): all checks passed");
}

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  const { uniOptionsFor } = await import("../src/lib/concepts/concept-attach-queries");
  const { yyyymmddOfDay } = await import("../src/lib/concepts/concept-days");

  console.log("§10d the Uni-Portal list");
  const w = await world(prisma, "attach-portal");
  const { T, userId } = w;
  const iso = (day: number) => yyyymmddOfDay(day).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");

  // the Uni-Portal mirror: the module's folder (code M5), another module, a code-less folder by name
  const mat = (did: string, folderName: string, title: string, fileType = "PDF", extra: Record<string, unknown> = {}) =>
    prisma.uniMaterial.create({ data: { userId, did, folderName, title, fileType, dateText: "26.10.2026", ...extra } });
  await mat("101", "M5 Statistik II", "Seminar 2 Skalenniveaus");
  await mat("102", "M5 Statistik II", "Daten Übung 1", "XLSX");
  await mat("103", "M5 Statistik II", "VL3 Lern- und Kontrollfragen", "DOCX");
  await mat("104", "M5 Statistik II", "Skript online", "LINK", { linkUrl: "https://example.test/skript" });
  await mat("105", "M5 Statistik II", "VL0 Alt", "PDF", { gone: true });
  await mat("106", "M5 Statistik II", "Übungsblatt 2 Varianz");
  for (let n = 1; n <= 13; n++) await mat(String(110 + n), "M5 Statistik II", `VL${n} Statistik Thema ${n}`);
  await mat("201", "M8 Methoden", "VL1 Versuchsplanung");
  await mat("301", "Methodenlehre", "Verständnisfragen Sitzung 4", "PDF");
  await mat("302", "Methodenlehre", "Sitzung 5 Stichproben", "pdf");

  // §10d the portal list
  const day = iso(T);
  const m5 = await uniOptionsFor(userId, { moduleCode: "M5", subjectMain: "Statistik II" }, day);
  const allowed = new Set(["101", "103", "106", ...Array.from({ length: 13 }, (_, i) => String(111 + i))]);
  check("the module's folder: PDF and Word only, never a spreadsheet, a link, a gone file or another module's; at most 12",
    m5.length === 12 && m5.every((x) => allowed.has(x.did)), m5.map((x) => x.did));
  const q = m5.find((x) => x.did === "103"), sem = m5.find((x) => x.did === "101"), ex = m5.find((x) => x.did === "106");
  check("a title of questions preselects Kontrollfragen and comes first, though its shelf files it behind 13 lectures and a seminar as an exercise; kind and day from the shelf",
    q?.suggested === "kontrollfragen" && q.day === "2026-10-26" && q.kind === "exercise" && m5[0]?.did === "103", [q, m5[0]]);
  check("in a module of 13 lectures the seminar and the other exercise survive the cap: question list, seminar, exercise, then the lectures in the shelf's order (newest number first) up to 12; VL1–VL4 cut",
    js(m5.map((x) => x.did)) === js(["103", "101", "106", ...Array.from({ length: 9 }, (_, i) => String(123 - i))]) &&
    sem?.kind === "seminar" && sem.suggested === "seminar" && ex?.kind === "exercise" && ex.suggested === "seminar", m5.map((x) => [x.did, x.kind]));
  const byCode = await uniOptionsFor(userId, { moduleCode: "M 8", subjectMain: "Forschungsmethoden" }, day);
  const byName = await uniOptionsFor(userId, { moduleCode: "", subjectMain: "Methodenlehre" }, day);
  check("a folder by its code (spaces and case aside) or by its title", js(byCode.map((x) => x.did)) === js(["201"]) &&
    js(byName.map((x) => x.did).sort()) === js(["301", "302"]) && byName.find((x) => x.did === "301")?.suggested === "kontrollfragen" &&
    byName.find((x) => x.did === "302")?.suggested === "seminar", [byCode, byName]);
}

main().catch((err) => { console.error(err); process.exit(1); });
