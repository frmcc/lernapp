/**
 * The (lecture, study day) ReviewLog row of Konzept-Lernen (D36, O14): the v1 surfaces that read
 * ReviewLog (Statistik, Abendkapitel, the calendar) see one row per lecture and study day, recomputed
 * from that day's graded attempts after every signal (`concept-memory-store.ts › applyAttemptSignal`)
 * and revision (`concept-memory-replay.ts › reviseAttemptSignal`). Split from `concept-memory-store.ts`
 * along the size cap in the P14 review (round 2).
 *
 * Every query scoped by userId; the row is created with its id, updated on P2002 (D43), deleted when
 * nothing counts any more — never a `$transaction` (root rule 5). No memory date is written here.
 */
import { isUniqueViolation, prisma } from "@/lib/db";
import type { ItemFamily } from "@/lib/concepts/concept-item-contract";
import { PASS_FRACTION } from "@/lib/concepts/concept-ladder";
import { berlinDateOfDay } from "@/lib/concepts/concept-days";
import { DEEP_FAMILIES } from "@/lib/concepts/concept-memory-events";

/** `concept-commit.ts › REVIEW_FEEDBACK_MAX` (a local copy, `=` Mirrors row in src/lib/reviews/AGENTS.md): importing it
 * closed a file cycle once `concept-store.ts › deleteLecture` reaches this file through the re-home's re-render (P16). */
const REVIEW_FEEDBACK_MAX = 1500;

export type ReviewLogResult = "created" | "updated" | "deleted" | "none";

/**
 * The (lecture, study day) ReviewLog row (D36, O14): recomputed from that day's graded
 * attempts on the lecture's items (in-session requeues, RETRYs and disputed audits left out — a
 * disputed grade „zählt nicht“) and created with the
 * id `cl_<lectureId>_<studyDay>`, updated on P2002, deleted when nothing counts any more. level
 * = lowest depth touched − 1 (0 for breadth only); passed = share correct/pass ≥ PASS_FRACTION
 * and no deep fail with a core gap; feedback = a code line (≤ 1,500 chars) naming shaky concepts.
 * completedAt = the latest answer, clamped to the study day's own date (23:59:59.999 Berlin): an answer
 * between 00:00 and 04:00 still belongs to the day before, and Statistik, the Abendkapitel and the done
 * feed date the row by its calendar day (bug sweep #92).
 */
export async function upsertConceptReviewLog(userId: string, lectureId: string, studyDay: number): Promise<ReviewLogResult> {
  const id = `cl_${lectureId}_${studyDay}`;
  const lecture = await prisma.conceptLecture.findFirst({ where: { id: lectureId, userId }, select: { subjectMain: true, title: true } });
  if (!lecture) return "none";
  const rows = await prisma.conceptAttempt.findMany({
    where: { userId, studyDay, status: "graded", climbContext: { not: "in_session" }, audit: { not: "disputed" }, item: { lectureId } },
    select: { verdict: true, coreGap: true, submittedAt: true, item: { select: { family: true, depth: true, conceptId: true } } },
  });
  if (!rows.length) {
    const del = await prisma.reviewLog.deleteMany({ where: { id, userId } });
    return del.count ? "deleted" : "none";
  }
  const deep = rows.filter((r) => DEEP_FAMILIES.has(r.item.family as ItemFamily));
  const depths = deep.map((r) => r.item.depth ?? 1);
  const ok = rows.filter((r) => r.verdict === "correct" || r.verdict === "pass").length;
  const passed = ok / rows.length >= PASS_FRACTION && !deep.some((r) => r.verdict === "fail" && r.coreGap);
  const missed = [...new Set(rows.filter((r) => r.verdict !== "correct" && r.verdict !== "pass").map((r) => r.item.conceptId).filter((x): x is string => !!x))];
  const names = missed.length ? (await prisma.concept.findMany({ where: { userId, id: { in: missed.slice(0, 8) } }, select: { name: true } })).map((c) => c.name) : [];
  const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { language: true } });
  const en = cfg?.language === "english";
  const pct = Math.round((100 * ok) / rows.length);
  const count = (n: number, de: [string, string], enWords: [string, string]) => `${n} ${(en ? enWords : de)[n === 1 ? 0 : 1]}`;
  const [lo, hi] = [Math.min(...depths), Math.max(...depths)];
  const depthPart = deep.length
    ? ` · ${count(deep.length, ["Tiefenfrage", "Tiefenfragen"], ["deep question", "deep questions"])}, ${deep.filter((r) => r.verdict === "pass").length} ${en ? "passed" : "bestanden"} · ${en ? "depth" : "Tiefe"} ${lo === hi ? lo : `${lo}–${hi}`}`
    : "";
  const head = `${en ? "Concept study" : "Konzept-Lernen"}: ${count(rows.length, ["Antwort", "Antworten"], ["answer", "answers"])}, ${ok} ${en ? "correct" : "richtig"} (${pct} %)${depthPart}`;
  const text = names.length ? `${head}\n${en ? "Shaky" : "Wackelig"}: ${names.join(", ")}` : head;
  const data = {
    subjectMain: lecture.subjectMain, subjectSub: lecture.title, level: depths.length ? Math.max(0, Math.min(...depths) - 1) : 0, passed,
    feedback: text.length > REVIEW_FEEDBACK_MAX ? `${text.slice(0, REVIEW_FEEDBACK_MAX - 1)}…` : text,
    completedAt: new Date(Math.min(Math.max(...rows.map((r) => r.submittedAt.getTime())), berlinDateOfDay(studyDay + 1).getTime() - 1)),
    itemId: lectureId, source: "concepts",
  };
  try {
    await prisma.reviewLog.create({ data: { id, userId, ...data } });
    return "created";
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    const res = await prisma.reviewLog.updateMany({ where: { id, userId }, data });
    return res.count ? "updated" : "none";
  }
}
