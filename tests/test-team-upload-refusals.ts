// @suite teamupload
/**
 * The Konzept-Lernen team upload's refusals before any spend (D46; docs/concepts-team-upload.md) — run with
 * `npm run test:teamupload` (the harness: tests/team-upload-harness.ts; one upload through the DAG:
 * tests/test-team-upload.ts). A .txt, pasted text and an upload without a file answer 415, a file beside a PDF is named in
 * its refusal, a PDF without a text layer 422 „empty“; a duplicate file is skipped with a notice; nothing is stored.
 * Moved verbatim from tests/test-team-upload.ts (its §1) along the size cap when [P9h6, run-13 S3] that upload gained the
 * open-line gap call's reply. Statistics only (root rule 12).
 */
import { PDFDocument } from "pdf-lib";
import { check, finish, openWorld } from "./team-upload-harness";

async function main() {
  const w = await openWorld("team-upload-refusals-test");
  const { prisma, deck, mkFile } = w;
  try {
    const { TeamUploadRefusal, teamUploadIntake } = await import("../src/lib/quiz/concept-team-intake");
    type QuizGenerationFile = import("../src/lib/quiz/quiz-generator").QuizGenerationFile;

    // §1 refusals before any spend
    console.log("refusals before any spend (D46)");
    {
      const refusedBy = async (files: QuizGenerationFile[], text = "") => {
        try { await teamUploadIntake(files, text, "german"); return null; } catch (err) { return err instanceof TeamUploadRefusal ? err : null; }
      };
      const txt = await refusedBy([mkFile("notizen.txt", new TextEncoder().encode("Die Varianz misst die Streuung."), "text/plain")]);
      check("a .txt answers 415 with „Für Konzept-Lernen bitte als PDF hochladen (Word geht auch).“",
        txt?.status === 415 && txt.text("german") === "Für Konzept-Lernen bitte als PDF hochladen (Word geht auch).", txt?.text("german"));
      check("…and in English", txt?.text("english") === "For Konzept-Lernen please upload a PDF (Word works too).");
      const pasted = await refusedBy([], "Die Varianz ist die mittlere quadrierte Abweichung.");
      check("pasted text is refused too (415), as is an upload without a file", pasted?.status === 415 && (await refusedBy([]))?.status === 415);
      const csv = await refusedBy([mkFile("vl3.pdf", deck), mkFile("daten.csv", new TextEncoder().encode("x;y\n1;2"), "text/csv")]);
      check("with several files the refusal names the one it concerns", csv?.status === 415 && csv.text("german").startsWith("daten.csv: "), csv?.text("german"));
      const blank = await PDFDocument.create();
      for (let i = 0; i < 3; i++) blank.addPage([960, 540]);
      const scan = await refusedBy([mkFile("scan.pdf", await blank.save())]);
      check("a PDF without a text layer is refused before any spend (422 „empty“: no words at all)", scan?.status === 422 && scan.refusal.code === "empty", scan?.refusal.code);
      const twice = await teamUploadIntake([mkFile("a.pdf", deck), mkFile("b.pdf", deck)], "", "german");
      check("a duplicate file is skipped with a notice", twice.sources.length === 1 && twice.notices.length === 1 && twice.stats.pages === 6, twice.notices);
      check("nothing was stored by a refusal", (await prisma.conceptSource.count()) === 0 && (await prisma.conceptRun.count()) === 0);
    }
  } finally {
    w.close();
  }
  finish("refusals");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
