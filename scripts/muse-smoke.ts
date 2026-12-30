// dev · one live Muse call against the Meta Model API: key, region, model id, effort, PDF input, usage
/**
 * The one check the offline suite (`npm run test:muse`) cannot make: does Meta accept
 * exactly what production sends — this key, from this machine's country, on the
 * Contributor id, at effort xhigh, streamed, with an inline PDF — and report usage?
 *
 * Usage (repo root):
 *   npx tsx scripts/muse-smoke.ts            text + a generated one-page PDF
 *   npx tsx scripts/muse-smoke.ts --no-pdf   text only
 *
 * Reads ONLY `META_MODEL_API_KEY` from the environment or from `.env` — no other line
 * of `.env` is loaded, so no database credential enters this process — and never
 * prints it. Costs one call at the Contributor rate (a fraction of a cent).
 * The PDF holds a table the prompt refers to: an answer with mean 5 proves it was read.
 */
import fs from "fs";
import path from "path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { MUSE_EFFORT, MUSE_MODELS } from "../src/lib/llm/muse-models";
import { MuseApiError, museGenerate, toMusePayload } from "../src/lib/llm/muse-api";

function keyFromDotEnv(): string {
  try {
    // The LAST assignment wins, as with `source .env` (deploy-gcp.sh) and dotenv (the app):
    // an empty first attempt above the real line must not read as "no key".
    const line = fs
      .readFileSync(path.join(process.cwd(), ".env"), "utf8")
      .split(/\r?\n/)
      .filter((l) => /^\s*(export\s+)?META_MODEL_API_KEY\s*=/.test(l))
      .pop();
    if (!line) return "";
    const v = line.slice(line.indexOf("=") + 1).trim();
    return /^(['"]).*\1$/.test(v) ? v.slice(1, -1) : v;
  } catch {
    return "";
  }
}

async function tablePdf(): Promise<string> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([420, 200]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText("Tabelle 1: Klausurpunkte einer Stichprobe (n = 8)", { x: 30, y: 150, size: 13, font });
  page.drawText("2, 4, 4, 4, 5, 5, 7, 9", { x: 30, y: 115, size: 13, font });
  return Buffer.from(await doc.save()).toString("base64");
}

async function main() {
  if (!process.env.META_MODEL_API_KEY) process.env.META_MODEL_API_KEY = keyFromDotEnv();
  if (!process.env.META_MODEL_API_KEY) {
    console.error("META_MODEL_API_KEY fehlt oder ist leer — als eigene Zeile in .env eintragen: META_MODEL_API_KEY='…'");
    process.exit(1);
  }
  const withPdf = !process.argv.includes("--no-pdf");
  const model = MUSE_MODELS[0].id;
  const question = withPdf
    ? "Nutze die Werte aus Tabelle 1 im angehängten PDF. Berechne Mittelwert, Stichprobenvarianz (n − 1) und Standardabweichung, mit Rechenweg in höchstens fünf Zeilen."
    : "Eine Stichprobe lautet 2, 4, 4, 4, 5, 5, 7, 9. Berechne Mittelwert, Stichprobenvarianz (n − 1) und Standardabweichung, mit Rechenweg in höchstens fünf Zeilen.";
  const parts: { text?: string; inlineData?: { data: string; mimeType: string } }[] = [{ text: question }];
  if (withPdf) parts.push({ inlineData: { data: await tablePdf(), mimeType: "application/pdf" } });
  const built = await toMusePayload({ contents: [{ role: "user", parts }], config: { systemInstruction: "Du bist ein knapper Statistik-Tutor." } });
  if (!built.ok) throw new Error(`payload refused: ${built.reason}`);

  console.log(`→ ${model} · effort ${MUSE_EFFORT} · ${withPdf ? "text + PDF" : "text only"} (xhigh reasons first — this can take a minute)`);
  const t0 = Date.now();
  try {
    const r = await museGenerate(model, built.payload);
    console.log(`✓ served by ${r.servedModel} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    console.log(`  usage: ${r.inputTokens} in (${r.cachedTokens} cached) / ${r.outputTokens} out, of which ${r.reasoningTokens} reasoning`);
    if (!r.inputTokens && !r.outputTokens) console.log("  ⚠ no usage reported — the app would bill nothing for Muse calls");
    console.log(`\n${r.text.slice(0, 600)}${r.text.length > 600 ? " …" : ""}`);
  } catch (err) {
    const e = err instanceof MuseApiError ? err : null;
    console.error(`✗ after ${((Date.now() - t0) / 1000).toFixed(1)} s: ${err instanceof Error ? err.message : String(err)}`);
    if (e) console.error(`  status ${e.status ?? "–"} · code ${e.code ?? "–"} · param ${e.param ?? "–"} · retryable ${e.retryable}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
