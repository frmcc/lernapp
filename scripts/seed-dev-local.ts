// dev · seed the isolated dev-local DB and print a session cookie for port 3002
/**
 * Seeds the ISOLATED local verification DB (file:./dev-local.db — never Turso)
 * with a guest user and a few realistic SRS items/logs, then prints a
 * NextAuth session cookie for http://localhost:3002 so the UI can be
 * inspected without Google OAuth. Run:  npx tsx scripts/seed-dev-local.ts
 *
 * `--engine team` (or `--engine ladder`) sets the guest's Konzept-Lernen engine,
 * `AppConfig.conceptEngine` (docs/concepts-team.md). Without the flag a re-seed
 * leaves the stored engine alone and a fresh guest starts on the schema default
 * "ladder" — dark until asked, like every account in prod.
 *
 * `seedWalkthroughGuest` is the team walkthrough's guest (P16,
 * `scripts/concept-team-walkthrough.ts`), seeded into the walk's OWN database:
 * importing this file has no side effect — dotenv, the dev-local client and
 * `main` run only when the file is executed.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { encode } from "next-auth/jwt";
import { config as loadEnv } from "dotenv";
import { encryptSecret } from "../src/lib/platform/uni-crypto";
import type { ConceptEngine } from "../src/lib/concepts/concept-contract";

/** The isolated dev-local database. Absolute path so the CLI (db push), this seed,
 *  and the dev server all hit the same file regardless of how each resolves
 *  relative file: URLs. */
function devLocalPrisma(): PrismaClient {
  const DB_URL = "file:" + path.resolve(process.cwd(), "dev-local.db");
  const adapter = new PrismaBetterSqlite3({ url: DB_URL });
  return new PrismaClient({ adapter });
}

const DAY = 86_400_000;
const GUEST_EMAIL = "guest@local.test";

/**
 * The team walkthrough's guest (P16, `scripts/concept-team-walkthrough.ts`):
 * guest@local.test with a balance of 50,000, Konzept-Lernen granted on engine
 * "team", German — an upsert, so a second call changes nothing. Plan
 * "personal" (metered, never deducted: `src/lib/access/plans.ts › BILLED`),
 * because one module costs more than that balance and the upload, the sheet
 * and every queued call check credits. Only the walk's own database receives
 * it; the dev-local seed below stays as it was.
 */
export async function seedWalkthroughGuest(prisma: PrismaClient): Promise<{ userId: string }> {
  const user = await prisma.user.upsert({
    where: { email: GUEST_EMAIL },
    update: { plan: "personal" },
    create: { email: GUEST_EMAIL, name: "Guest", tokenBalance: 50000, plan: "personal" },
  });
  await prisma.appConfig.upsert({
    where: { userId: user.id },
    update: { language: "german", conceptsOverride: true, conceptEngine: "team" },
    create: { userId: user.id, language: "german", conceptsOverride: true, conceptEngine: "team" },
  });
  return { userId: user.id };
}

/** `--engine <ladder|team>` or `--engine=<…>`; undefined when absent. Anything
 *  else throws before the first write, so a typo never seeds a half-set guest. */
function engineArg(argv: string[]): ConceptEngine | undefined {
  const i = argv.findIndex((a) => a === "--engine" || a.startsWith("--engine="));
  if (i < 0) return undefined;
  const value = argv[i].startsWith("--engine=") ? argv[i].slice("--engine=".length) : argv[i + 1];
  if (value === "ladder" || value === "team") return value;
  throw new Error(`--engine takes "ladder" or "team", got ${JSON.stringify(value ?? "")}`);
}

const QUIZ = `**Aufgabe 1 — Additionsreaktionen**
Erkläre die Markownikow-Regel an der Addition von HBr an Propen. Welche Zwischenstufe entscheidet über das Hauptprodukt?

**Aufgabe 2 — Reaktionsmechanismus**
Skizziere den Mechanismus der elektrophilen Addition von Brom an Ethen (in Worten). Warum entsteht ein anti-Additionsprodukt?

**Aufgabe 3 — Transfer**
Ein Alken entfärbt Bromwasser, ein Alkan nicht. Begründe den Unterschied auf Ebene der Bindungsverhältnisse.`;

async function main(prisma: PrismaClient) {
  const engine = engineArg(process.argv.slice(2));
  const user = await prisma.user.upsert({
    where: { email: GUEST_EMAIL },
    update: {},
    create: { email: "guest@local.test", name: "Guest", tokenBalance: 50000 },
  });

  await prisma.appConfig.upsert({
    where: { userId: user.id },
    // The guest carries the Uni-Portal grant so its sidebar tab is drivable
    // locally, and Konzept-Lernen (v2, docs/concepts.md)
    // so the v2 upload and library are drivable too. The engine only when asked.
    update: { uniPortalOverride: true, conceptsOverride: true, ...(engine && { conceptEngine: engine }) },
    create: { userId: user.id, language: "german", currentSemester: 2, modulePresets: JSON.stringify(["Chemie", "Biologie"]), uniPortalOverride: true, conceptsOverride: true, ...(engine && { conceptEngine: engine }) },
  });
  if (engine) console.log("ENGINE=" + engine);

  const now = Date.now();
  const items: Array<{ main: string; sub: string; due: number; level: number }> = [
    { main: "Chemie", sub: "Organische Chemie: Alkene & Additionsreaktionen", due: now - 2 * DAY, level: 2 }, // overdue
    { main: "Chemie", sub: "Säure-Base-Gleichgewichte & Puffersysteme", due: now - 3_600_000, level: 0 },      // due today
    { main: "Biologie", sub: "Zellzyklus & Mitose", due: now + 3 * DAY, level: 3 },                            // upcoming
    { main: "Biologie", sub: "Enzymkinetik: Michaelis-Menten", due: now + 12 * DAY, level: 4 },                // later
  ];
  for (const it of items) {
    const existing = await prisma.sRSItem.findFirst({ where: { userId: user.id, subjectSub: it.sub } });
    if (!existing) {
      await prisma.sRSItem.create({
        data: {
          userId: user.id,
          subjectMain: it.main,
          subjectSub: it.sub,
          semester: 2,
          currentLevel: it.level,
          nextReviewDate: new Date(it.due),
          quiz1Url: QUIZ,
          quiz2Url: it.level >= 1 ? QUIZ : null,
          quiz3Url: it.level >= 2 ? QUIZ : null,
          quiz4Url: it.level >= 3 ? QUIZ : null,
          quiz5Url: it.level >= 4 ? QUIZ : null,
          sourceMaterialContent: "Vorlesungsskript (seed) — nur für lokale UI-Verifikation.",
        },
      });
    }
  }

  // Review history for the stats panel: a 5-day streak with mostly passes.
  const logCount = await prisma.reviewLog.count({ where: { userId: user.id } });
  if (logCount === 0) {
    const logs = [
      { d: 1, main: "Chemie", sub: "Säure-Base-Gleichgewichte & Puffersysteme", level: 1, passed: true },
      { d: 2, main: "Biologie", sub: "Zellzyklus & Mitose", level: 2, passed: true },
      { d: 3, main: "Chemie", sub: "Organische Chemie: Alkene & Additionsreaktionen", level: 2, passed: false },
      { d: 4, main: "Biologie", sub: "Enzymkinetik: Michaelis-Menten", level: 3, passed: true },
      { d: 5, main: "Chemie", sub: "Säure-Base-Gleichgewichte & Puffersysteme", level: 0, passed: true },
    ];
    for (const l of logs) {
      await prisma.reviewLog.create({
        data: {
          userId: user.id,
          subjectMain: l.main,
          subjectSub: l.sub,
          level: l.level,
          passed: l.passed,
          completedAt: new Date(now - l.d * DAY),
        },
      });
    }
  }

  // Answered-quiz snapshots (revisit feature) on the overdue Alkene item:
  // one graded regular attempt and one comprehension check, so both revisit
  // entry points can be driven without a live Gemini grading run.
  const ANSWERED_QUIZ = `Aufgabe 1 - 2 Punkte:
Erkläre die Markownikow-Regel an der Addition von HBr an Propen. Welche Zwischenstufe entscheidet über das Hauptprodukt?

Aufgabe 2 - 3 Punkte:
Ein Alken entfärbt Bromwasser, ein Alkan nicht. Begründe den Unterschied auf Ebene der Bindungsverhältnisse.`;
  const COMP_QUIZ = `Aufgabe 1 - 2 Punkte:
Warum verläuft die elektrophile Addition von Brom an Ethen als anti-Addition?

Aufgabe 2 - 2 Punkte:
Nenne die Zwischenstufe der HBr-Addition an Propen und begründe ihre Stabilität.`;
  const feedbackFor = (pass: boolean, m1: number, m2: number) => `# Gesamtbewertung
${pass ? "PASS" : "REPEAT"} — Geschätzte Beherrschung: ${Math.round((m1 + m2) / 2)} %

${pass ? "Solide Leistung — die Kernkonzepte sitzen." : "Die Grundidee ist da, aber zentrale Begründungen fehlen noch."}

---

# Lern- und Nacharbeitsbrief für das nächste Modul
## Schwächste Konzepte oder Themen
- Hyperkonjugative Stabilisierung von Carbenium-Ionen
## Prioritäten für die nächste Lernschleife
1. Zwischenstufen zeichnen und vergleichen

---

# Bewertung pro Aufgabe

## Aufgabe 1
Geschätzte Beherrschung dieser Aufgabe: ${m1} %

**Was der Student gut gemacht hat:** Die Regel wurde korrekt benannt und am Beispiel angewendet.

**Fehlende, vage oder falsche Bestandteile:** Die Stabilität des sekundären Carbenium-Ions wurde nicht hyperkonjugativ begründet.

## Aufgabe 2
Geschätzte Beherrschung dieser Aufgabe: ${m2} %

**Was der Student gut gemacht hat:** Der π-Bindungs-Unterschied wurde sauber herausgearbeitet.

**Fehlende, vage oder falsche Bestandteile:** Der Nachweischarakter der Entfärbung blieb unerwähnt.`;
  const alkene = await prisma.sRSItem.findFirst({
    where: { userId: user.id, subjectSub: "Organische Chemie: Alkene & Additionsreaktionen" },
  });
  if (alkene) {
    await prisma.sRSItem.update({
      where: { id: alkene.id },
      data: {
        lastFeedback: feedbackFor(true, 90, 75),
        lastAnswersJson: JSON.stringify({
          v: 1,
          answeredAt: new Date(now - 2 * DAY).toISOString(),
          level: 1,
          passed: true,
          quizText: ANSWERED_QUIZ,
          tasks: {
            "aufgabe1-0": "Bei der Addition von HBr an Propen wandert das H an das C mit den meisten H-Atomen. Es entsteht das stabilere sekundäre Carbenium-Ion als Zwischenstufe, deshalb ist 2-Brompropan das Hauptprodukt.",
            "aufgabe2-1": "Das Alken hat eine π-Bindung, die als Elektronenpaar-Donor mit Brom reagiert — deshalb entfärbt es Bromwasser. Das Alkan hat nur σ-Bindungen und reagiert nicht.",
          },
          free: "",
          sketches: {},
          sketchesDropped: [],
        }),
        comprehensionScore: 72,
        comprehensionPassed: false,
        comprehensionAt: new Date(now - DAY),
        comprehensionQuizText: COMP_QUIZ,
        comprehensionFeedback: feedbackFor(false, 80, 64),
        comprehensionAnswersJson: JSON.stringify({
          v: 1,
          answeredAt: new Date(now - DAY).toISOString(),
          level: null,
          passed: false,
          score: 72,
          quizText: COMP_QUIZ,
          tasks: {
            "aufgabe1-0": "Weil das Bromonium-Ion die eine Seite abschirmt, greift das Bromid von der Rückseite an.",
            "aufgabe2-1": "Es entsteht ein Carbenium-Ion, das stabilste ist das sekundäre.",
          },
          free: "",
          sketches: {},
          sketchesDropped: [],
        }),
      },
    });
  }

  // ── Uni-Portal sample mirror ─────────────────────────────────────────
  // A fake TraiNex link + a few mirrored rows, so the tab renders all four
  // views locally. The password is a dummy — pressing "Synchronisieren"
  // against the real portal will fail visibly, which is the honest state.
  const uniAccount = await prisma.uniPortalAccount.findUnique({ where: { userId: user.id } });
  if (!uniAccount) {
    await prisma.uniPortalAccount.create({
      data: {
        userId: user.id,
        username: "teststudent",
        passwordEnc: encryptSecret("dummy-not-a-real-password"),
        lastSyncAt: new Date(now - 20 * 60_000),
        lastSyncStatus: "ok",
        lastSyncSummary: JSON.stringify({ events: 4, planEmpty: false, materials: 5, newMaterials: 1, messages: 2, newMessages: 0, notices: 1, ms: 4200 }),
      },
    });
    const at = (d: number, h: number, min = 0) => new Date(now + d * DAY + (h * 60 + min) * 60_000 - (new Date(now).getHours() * 60 + new Date(now).getMinutes()) * 60_000);
    const uniEvents = [
      { uid: "tx-ev-1", start: at(1, 8, 15), end: at(1, 9, 45), title: "Einführung in die Statistik", location: "Raum E.02", description: "Deskriptive Statistik — Lage- und Streuungsmaße" },
      { uid: "tx-ev-2", start: at(1, 10, 15), end: at(1, 11, 45), title: "Methodenlehre I", location: "Hörsaal 1", description: "" },
      { uid: "tx-ev-3", start: at(2, 8, 15), end: at(2, 9, 45), title: "Statistik-Übung (Gruppe B)", location: "Raum E.11", description: "Übungsblatt 1" },
      { uid: "tx-ev-4", start: at(4, 14, 0), end: at(4, 15, 30), title: "Einführungsveranstaltung Studiengang", location: "Aula", description: "" },
    ];
    for (const e of uniEvents) await prisma.uniEvent.create({ data: { userId: user.id, ...e } });
    const uniMaterials = [
      { did: "51372", folderName: "01. Allgemeine Organisation", title: "Verfahrensregelung Stipendien", filename: "Verfahrensregelung_Stipendien.pdf", fileType: "PDF", sizeMb: 0.28, dateText: "19.08.2026", uploadedBy: "Uni, H.", isNew: true },
      { did: "40079", folderName: "01. Allgemeine Organisation", title: "Strukturorganigramm", filename: "Organigramm.pdf", fileType: "PDF", sizeMb: 0.9, dateText: "21.08.2026", uploadedBy: "Uni, H.", isNew: false },
      { did: "60001", folderName: "M8 Statistik-Modul", subfolder: "Allgemein", title: "Skript Regression", filename: "Skript_Regression.pdf", fileType: "PDF", sizeMb: 1.2, dateText: "23.06.2026", uploadedBy: "Prof, X.", isNew: false },
      // the archive subfolder decides Vorlesung vs. Seminar; readAt is the app's own „gelesen“ (src/lib/uni/AGENTS.md)
      { did: "60002", folderName: "M8 Statistik-Modul", subfolder: "Allgemein", title: "VL 2 Varianz", filename: "VL02_Varianz.pdf", fileType: "PDF", sizeMb: 2.1, dateText: "13.10.2026", uploadedBy: "Prof, X.", isNew: true, readAt: new Date(now - 2 * DAY) },
      { did: "70001", folderName: "M8 Statistik-Modul", subfolder: "Seminar", title: "Sitzung 1 z-Werte", filename: "Seminar_01.pdf", fileType: "PDF", sizeMb: 1.0, dateText: "20.10.2026", uploadedBy: "Prof, X.", isNew: true },
    ];
    for (const m of uniMaterials) await prisma.uniMaterial.create({ data: { userId: user.id, ...m } });
    await prisma.uniMessage.create({
      data: {
        userId: user.id, mid: "153785", subject: "Erinnerung Semesterbeitrag WS 2026/27",
        sender: "S. Uni EF", senderEmail: "service@uni.example",
        dateText: "Mi., 19.08.2026 um 11:34 Uhr", sentAt: new Date("2026-08-19T09:34:00.000Z"),
        body: "Liebe Studierende,\n\nbitte überweisen Sie den Semesterbeitrag bis zum 31.08.2026.\n\nViele Grüße\nIhr Studierendenservice",
        attachments: JSON.stringify([{ fn: "Anleitung_Zahlung.pdf", url: "https://www.trainex32.de/hmu24/public/get_mail_attachment.cfm?idc=74656&fn=Anleitung_Zahlung.pdf" }]),
      },
    });
    await prisma.uniMessage.create({
      data: {
        userId: user.id, mid: "153001", subject: "Willkommen im Studiengang",
        sender: "Studiengangsleitung", senderEmail: "",
        dateText: "Mo., 10.08.2026 um 09:00 Uhr", sentAt: new Date("2026-08-10T07:00:00.000Z"),
        body: "Herzlich willkommen!\n\nAlle Informationen zur Einführungswoche finden Sie im Archiv.",
        attachments: "[]",
      },
    });
    await prisma.uniNotice.create({
      data: {
        userId: user.id, extId: "2224", title: "Studienteilnahme gesucht",
        body: "Eine Onlinestudie sucht Teilnehmende. Dauer ca. 60 Minuten.\n\nLink: https://example.org/studie",
        author: "H. Uni", dateText: "12.08.26", postedAt: new Date("2026-08-12T10:00:00.000Z"),
      },
    });
  }

  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET missing from .env");
  const token = await encode({ token: { sub: user.id, name: user.name, email: user.email }, secret, maxAge: 7 * 24 * 3600 });
  console.log("USER_ID=" + user.id);
  console.log("COOKIE=next-auth.session-token=" + token);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  loadEnv();
  const prisma = devLocalPrisma();
  main(prisma).finally(() => prisma.$disconnect());
}
