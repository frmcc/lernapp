/**
 * Splitting one upload into one module PER TOPIC.
 *
 * A lecture unit routinely covers two or three self-contained topics, while the
 * quiz built from it has 10–14 tasks. Shared out over two topics that is five
 * tasks each, repeated for two months — so half the exam-relevant material is
 * never asked about. Splitting gives each topic its own module: its own
 * blueprint, its own full quiz, its own Tag 1/3/7/21/60 ladder.
 *
 * The split is PHYSICAL, not a prompt instruction. The scan returns page ranges;
 * this file cuts real PDFs out of them (pdf-lib) and hands each one to the
 * ordinary generation pipeline exactly as if it had been uploaded on its own.
 * Nothing downstream — blueprint, quiz, grading, the coverage ledger — has to
 * know a split happened, and each module's stored source material really is
 * only its own topic's pages.
 *
 * A page that carries both topics (title slide, outline, formula sheet, a slide
 * straddling the boundary) is named under both and lands in BOTH PDFs. That is
 * the intended behaviour, not a rounding error: duplicating a page costs a few
 * tokens, losing it costs the topic that needed it.
 *
 * FAIL-SAFE BY CONSTRUCTION. Every failure mode here — no PDF, an unparseable
 * answer, page numbers out of range, a topic too thin to carry a quiz, coverage
 * that would silently drop pages — returns "no split" and the upload proceeds
 * as one module, exactly as before this file existed. The scan is allowed to
 * decline; it is not allowed to lose material.
 */

import { GoogleGenAI } from "@google/genai";
import { PDFDocument } from "pdf-lib";
import fs from "fs/promises";
import os from "os";
import path from "path";
import crypto from "crypto";
import { quizPromptsFor } from "@/lib/prompts/quiz-prompts";
import { generateContentWithRetry } from "@/lib/llm/gemini-retry";
import { extractSection } from "@/lib/llm/markers";
import type { QuizGenerationFile } from "./quiz-generator";

/** Per-step model key — the scan reads the whole PDF once, so it is worth
 *  being able to point it at a cheaper model than the blueprint. */
export const TOPIC_SCAN_STEP_KEY = "topic_scan";

/** The prompt caps itself at 3; the code enforces it so a runaway answer
 *  cannot turn one upload into eight modules and eight generations. */
export const MAX_TOPICS = 3;
/** A topic thinner than this cannot carry a 10–14 task quiz, which is the whole
 *  reason to split. Below it, the split is refused rather than shipped. */
const MIN_PAGES_PER_TOPIC = 3;
/** Every page must reach at least one topic. A model that quietly drops a
 *  third of the deck would silently delete material from the course. */
const MIN_COVERAGE = 1;

export interface TopicAssignment {
  /** Uploaded file this refers to, by index into the original list. */
  fileIndex: number;
  /** 1-based page numbers, ascending, de-duplicated. */
  pages: number[];
}

export interface TopicPlan {
  title: string;
  files: TopicAssignment[];
}

export interface TopicScanResult {
  split: boolean;
  reason: string;
  topics: TopicPlan[];
}

/** What the scan looked at, so the parser can validate names and page counts. */
export interface ScannedPdf {
  fileIndex: number;
  name: string;
  pageCount: number;
}

const NO_SPLIT = (reason: string): TopicScanResult => ({ split: false, reason, topics: [] });

// ── Parsing ─────────────────────────────────────────────────────────────────

/** "1-24, 30, 32-33" → [1..24, 30, 32, 33]. Tolerates en dashes, spaces and a
 *  reversed range; ignores anything that is not a number. */
export function parsePageList(spec: string, pageCount: number): number[] {
  const pages = new Set<number>();
  for (const chunk of spec.split(/[,;]/)) {
    const range = chunk.trim().match(/^(\d+)\s*[-–—]\s*(\d+)$/);
    if (range) {
      const from = Math.min(Number(range[1]), Number(range[2]));
      const to = Math.max(Number(range[1]), Number(range[2]));
      for (let n = from; n <= to; n++) if (n >= 1 && n <= pageCount) pages.add(n);
      continue;
    }
    const single = chunk.trim().match(/^(\d+)$/);
    if (single) {
      const n = Number(single[1]);
      if (n >= 1 && n <= pageCount) pages.add(n);
    }
  }
  return [...pages].sort((a, b) => a - b);
}

/** Match a file name the model echoed back against the real uploads. Exact
 *  match first, then case/extension-insensitive, then "Datei 2"/"File 2" by
 *  position — models rename things, and a mismatch here would silently drop a
 *  whole file from a topic. */
function resolveFile(nameRaw: string, pdfs: ScannedPdf[]): ScannedPdf | null {
  const name = nameRaw.trim().replace(/^[„"'»]|[""'«]$/g, "").trim();
  const exact = pdfs.find((f) => f.name === name);
  if (exact) return exact;
  const loose = name.toLowerCase().replace(/\.pdf$/, "");
  const fuzzy = pdfs.find((f) => f.name.toLowerCase().replace(/\.pdf$/, "") === loose);
  if (fuzzy) return fuzzy;
  const positional = name.match(/(?:datei|file|dokument|document)\s*(\d+)/i);
  if (positional) return pdfs[Number(positional[1]) - 1] ?? null;
  // A single PDF needs no name to be unambiguous.
  return pdfs.length === 1 ? pdfs[0] : null;
}

/**
 * Parse the scan's answer into a plan, or into a reasoned refusal. Pure — the
 * validation rules are the interesting part and they are all testable without
 * an LLM (tests/test-topic-split.ts).
 */
export function parseTopicScan(raw: string, pdfs: ScannedPdf[]): TopicScanResult {
  const block = extractSection(raw, "===TOPIC_SPLIT_START===", "===TOPIC_SPLIT_END===") || raw || "";
  const decision = block.match(/^\s*DECISION:\s*(.+)$/im)?.[1]?.trim().toUpperCase() ?? "";
  const reason = block.match(/^\s*REASON:\s*(.+)$/im)?.[1]?.trim() ?? "";
  if (!/^SPLIT\b/.test(decision)) return NO_SPLIT(reason || "the scan saw one topic");

  const topics: TopicPlan[] = [];
  for (const line of block.split("\n")) {
    const topic = line.match(/^\s*TOPIC\s*\|\s*(.+?)\s*$/i);
    if (topic) {
      topics.push({ title: topic[1].replace(/^\[|\]$/g, "").trim().slice(0, 120), files: [] });
      continue;
    }
    const file = line.match(/^\s*FILE\s*\|\s*(.+?)\s*\|\s*(.+?)\s*$/i);
    if (!file || !topics.length) continue;
    const target = resolveFile(file[1], pdfs);
    if (!target) continue;
    const pages = parsePageList(file[2], target.pageCount);
    if (!pages.length) continue;
    const current = topics[topics.length - 1];
    const existing = current.files.find((f) => f.fileIndex === target.fileIndex);
    if (existing) existing.pages = [...new Set([...existing.pages, ...pages])].sort((a, b) => a - b);
    else current.files.push({ fileIndex: target.fileIndex, pages });
  }

  const usable = topics.filter((t) => t.files.length && t.title);
  if (usable.length < 2) return NO_SPLIT(reason || "the scan named fewer than two usable topics");
  if (usable.length > MAX_TOPICS) return NO_SPLIT(`the scan named ${usable.length} topics (max ${MAX_TOPICS})`);

  // Each topic must carry enough pages to be worth its own quiz.
  const thin = usable.find((t) => t.files.reduce((n, f) => n + f.pages.length, 0) < MIN_PAGES_PER_TOPIC);
  if (thin) return NO_SPLIT(`topic "${thin.title}" would get fewer than ${MIN_PAGES_PER_TOPIC} pages`);

  // …and between them the topics must account for EVERY page of every PDF the
  // scan touched. A page assigned to nobody is material the course loses.
  for (const pdf of pdfs) {
    const covered = new Set<number>();
    for (const t of usable) for (const f of t.files) if (f.fileIndex === pdf.fileIndex) f.pages.forEach((p) => covered.add(p));
    // ZERO coverage is the worst case, not an exemption. This used to `continue`
    // — "a file the scan left to every topic" — but the catch-all it pointed at
    // (buildTopicUploads below) re-attaches only `mimeType !== "application/pdf"`,
    // so a PDF the scan never named reached NO topic: not the blueprint, not
    // quiz 1, not the archive. The prompt's own carve-out is narrower than the
    // comment assumed — "Dateien OHNE SEITEN (Bilder, Textmaterial) musst du
    // nicht zuordnen", while for PDFs it demands "Ordne JEDE Seite mindestens
    // einem Thema zu. Nichts darf verlorengehen." Everything in `pdfs` is a
    // paginated PDF, so an unmentioned one is a scan that lost material, and
    // this module declines rather than loses (see the header).
    // The order also read backwards: partial coverage refused, total absence
    // passed.
    if (covered.size < pdf.pageCount * MIN_COVERAGE) {
      const missing = pdf.pageCount - covered.size;
      return NO_SPLIT(covered.size === 0
        ? `"${pdf.name}" was assigned to no topic at all`
        : `${missing} page(s) of "${pdf.name}" were assigned to no topic`);
    }
  }

  return { split: true, reason, topics: usable };
}

// ── The scan call ───────────────────────────────────────────────────────────

export interface TopicScanParams {
  ai: GoogleGenAI;
  language: string;
  subjectMain: string;
  files: QuizGenerationFile[];
  textContent: string;
  /** The same parts the blueprint gets — file bytes included. */
  sourceParts: ({ text: string } | { inlineData: { data: string; mimeType: string } })[];
  stepModel: (step: string) => string;
  progress: (message: string) => void;
  userId: string;
}

/** Page counts for the uploaded PDFs, read locally — the scan's page numbers
 *  are validated against these, never trusted. */
export async function scannablePdfs(files: QuizGenerationFile[]): Promise<ScannedPdf[]> {
  const out: ScannedPdf[] = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (f.mimeType !== "application/pdf") continue;
    try {
      const bytes = f.base64 ? Buffer.from(f.base64, "base64") : await fs.readFile(f.path);
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      out.push({ fileIndex: i, name: f.name || path.basename(f.path), pageCount: doc.getPageCount() });
    } catch (err) {
      console.warn(`[topic-split] cannot read "${f.name}" as a PDF — it will not be split:`, err instanceof Error ? err.message : err);
    }
  }
  return out;
}

/**
 * Ask whether this upload holds more than one topic. NEVER THROWS: any failure
 * is a "no split", because a scan that cannot answer must not cost the user
 * their upload.
 */
export async function scanTopics(p: TopicScanParams, pdfs: ScannedPdf[]): Promise<TopicScanResult> {
  if (pdfs.length === 0) return NO_SPLIT("no PDF to split");
  const en = p.language === "english";
  const PROMPTS = quizPromptsFor(p.language);
  // The scan needs to know what the files are CALLED to name pages in them,
  // and how long they are so it cannot invent page 90 of an 80-page deck.
  const inventory = pdfs.map((f) => `- ${f.name}: ${f.pageCount} ${en ? "pages" : "Seiten"}`).join("\n");
  const contextText = en
    ? `Module/lecture topic:\n${p.subjectMain}\n\nUploaded PDF files:\n${inventory}${p.textContent.trim() ? `\n\nAdditional text material:\n${p.textContent.slice(0, 4000)}` : ""}`
    : `Modul/Vorlesungsthema:\n${p.subjectMain}\n\nHochgeladene PDF-Dateien:\n${inventory}${p.textContent.trim() ? `\n\nZusätzliches Textmaterial:\n${p.textContent.slice(0, 4000)}` : ""}`;
  const runInstruction = en
    ? "Here are the materials. Please carry out your system instructions."
    : "Hier sind die Materialien. Bitte führe deine System-Instruktionen aus.";

  try {
    const res = await generateContentWithRetry(
      p.ai,
      p.stepModel(TOPIC_SCAN_STEP_KEY),
      {
        contents: [{ role: "user", parts: [...p.sourceParts, { text: contextText }, { text: runInstruction }] }],
        config: { systemInstruction: PROMPTS.topic_scan },
      },
      p.progress,
      "Themen-Scan",
      p.userId,
      undefined,
      { language: p.language },
    );
    const plan = parseTopicScan(res.text || "", pdfs);
    console.log(`[topic-split] ${plan.split ? `SPLIT into ${plan.topics.length}: ${plan.topics.map((t) => t.title).join(" | ")}` : "no split"} — ${plan.reason}`);
    return plan;
  } catch (err) {
    console.warn("[topic-split] scan failed — continuing as one module:", err instanceof Error ? err.message : err);
    return NO_SPLIT("the scan call failed");
  }
}

// ── Cutting the PDFs ────────────────────────────────────────────────────────

/**
 * Build one upload per topic: the assigned pages of every PDF, cut and merged
 * into a single new file, plus every non-PDF upload (images, scans of unknown
 * type) handed to each topic unchanged — those cannot be paginated, and a
 * duplicate costs less than a loss.
 *
 * Returns null if any topic ends up without a file, which would otherwise send
 * an empty upload into the generation pipeline.
 */
export async function buildTopicUploads(
  plan: TopicScanResult,
  files: QuizGenerationFile[],
): Promise<{ title: string; files: QuizGenerationFile[] }[] | null> {
  if (!plan.split) return null;
  const dir = path.join(os.tmpdir(), "srs-topic-split");
  await fs.mkdir(dir, { recursive: true });

  const sources = new Map<number, PDFDocument>();
  const loadSource = async (index: number): Promise<PDFDocument> => {
    const cached = sources.get(index);
    if (cached) return cached;
    const f = files[index];
    const bytes = f.base64 ? Buffer.from(f.base64, "base64") : await fs.readFile(f.path);
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    sources.set(index, doc);
    return doc;
  };

  const assignedIndexes = new Set(plan.topics.flatMap((t) => t.files.map((f) => f.fileIndex)));
  const out: { title: string; files: QuizGenerationFile[] }[] = [];

  try {
    for (const topic of plan.topics) {
      const merged = await PDFDocument.create();
      for (const assignment of topic.files) {
        const source = await loadSource(assignment.fileIndex);
        // pdf-lib is 0-based; the scan (and every human) counts from 1.
        const copied = await merged.copyPages(source, assignment.pages.map((n) => n - 1));
        copied.forEach((page) => merged.addPage(page));
      }
      if (merged.getPageCount() === 0) {
        console.warn(`[topic-split] topic "${topic.title}" produced an empty PDF — abandoning the split`);
        return null;
      }
      const safeTitle = topic.title.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 60) || "Thema";
      const outPath = path.join(dir, `${crypto.randomUUID()}-${safeTitle.replace(/\s+/g, "_")}.pdf`);
      const bytes = Buffer.from(await merged.save());
      await fs.writeFile(outPath, bytes);

      const topicFiles: QuizGenerationFile[] = [{
        name: `${safeTitle}.pdf`,
        path: outPath,
        mimeType: "application/pdf",
        base64: bytes.toString("base64"),
      }];
      // Anything the scan could not paginate goes to every topic untouched —
      // including a PDF. The mimeType exclusion that used to sit here assumed
      // every PDF was assignable, but `scannablePdfs` drops any file pdf-lib
      // cannot load (encrypted, malformed), so such a file is in NEITHER the
      // coverage check above NOR this catch-all and vanished from every module.
      // A scannable PDF the scan simply failed to mention can no longer reach
      // this point at all — parseTopicScan declines the split for that case — so
      // dropping the exclusion cannot smuggle a paginated deck in whole.
      files.forEach((f, i) => { if (!assignedIndexes.has(i)) topicFiles.push(f); });
      out.push({ title: topic.title, files: topicFiles });
    }
    console.log(`[topic-split] cut ${out.length} PDFs: ${out.map((t) => `${t.title} (${t.files[0].name})`).join(", ")}`);
    return out;
  } catch (err) {
    console.error("[topic-split] cutting failed — continuing as one module:", err instanceof Error ? err.message : err);
    return null;
  }
}
