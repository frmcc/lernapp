// ops · run tonight's Abendkapitel selection by hand against the configured database
/**
 * run-daily-reading.ts — run tonight's Abendkapitel selection by hand.
 *
 *   npx tsx scripts/run-daily-reading.ts --user me@example.com
 *   npx tsx scripts/run-daily-reading.ts --user … --no-deliver   # selection only
 *
 * The code path the daily-reading-run Cloud Scheduler job drives at 18:00
 * through `POST /api/library/daily`, minus the HTTP. Useful for exercising a
 * real evening by hand, and for re-running one that failed.
 *
 * TWO SUBSCRIPTION CALLS. Not free — the shortlist reads the whole catalogue and
 * the judge reads three chapters, so do not loop this while debugging prompts.
 * `--no-deliver` skips only the packaging and upload, not the calls.
 */
import { config as loadEnv } from "dotenv";
import { GoogleGenAI } from "@google/genai";
import { prisma } from "../src/lib/db";
import { runDailyReading, dayStart, revealTime } from "../src/lib/reading/daily-reading";

loadEnv();

const argv = process.argv.slice(2);
const value = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const email = value("user") || process.env.GEMINI_SUBSCRIPTION_EMAILS?.split(/[,|;]/)[0]?.trim();
const deliver = !argv.includes("--no-deliver");

async function main() {
  if (!email) {
    console.error("usage: npx tsx scripts/run-daily-reading.ts --user <email> [--no-deliver]");
    process.exit(2);
  }
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
  if (!user) {
    console.error(`No user ${email} in this database (DATABASE_URL=${process.env.DATABASE_URL ?? "unset"}).`);
    process.exit(2);
  }

  const now = new Date();
  console.log(
    `account ${user.email}\n` +
      `owner's day began ${dayStart(now).toISOString()} · reveal at ${revealTime(now).toISOString()}\n` +
      `${deliver ? "" : "selection only — no EPUB built, nothing uploaded\n"}`,
  );

  const result = await runDailyReading({
    userId: user.id,
    ai: new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }),
    progress: (m) => console.log(`  ${m}`),
    deliver,
    now,
  });

  console.log(`\n${result.status.toUpperCase()} — ${result.detail}`);

  if (result.status === "ready") {
    const reading = await prisma.dailyReading.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: { rationale: true, focusQuestions: true, candidatesJson: true, extractUrl: true, revealAt: true },
    });
    if (reading) {
      console.log(`\nRationale:\n  ${reading.rationale}`);
      const questions: string[] = JSON.parse(reading.focusQuestions || "[]");
      if (questions.length) console.log(`\nFocus questions:\n${questions.map((q, i) => `  ${i + 1}. ${q}`).join("\n")}`);
      const candidates: { label: string }[] = JSON.parse(reading.candidatesJson || "[]");
      if (candidates.length) console.log(`\nShortlist:\n${candidates.map((c) => `  · ${c.label}`).join("\n")}`);
      if (reading.extractUrl) console.log(`\nFile: ${reading.extractUrl}`);
    }
  }

  await prisma.$disconnect();
  process.exit(result.status === "error" ? 1 : 0);
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
