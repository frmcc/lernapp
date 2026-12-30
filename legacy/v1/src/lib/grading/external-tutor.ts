// Hand-off to a third-party tutor (ChatGPT, Gemini, Claude): providers, URL ceiling, fallback role and the prompt builder.
import type { PerTaskAssessment } from "./feedback-parse";

// ── 3rd-party tutor hand-off (result screen) ────────────────────────────────
// Each provider opens a NEW chat carrying the full tutor context. ChatGPT and
// Claude accept a ?q= prefill; Gemini has no such parameter, so it always gets
// clipboard + base URL (the user pastes).
//
// The prompt is NEVER trimmed to a "budget" — the full prompt is what gets
// pre-filled. This single ceiling is the PHYSICAL limit, not a preference:
// the CDNs in front of chatgpt.com and claude.ai reject URLs around 32 KB
// with an error page, and handing the user a 414 tab would be strictly worse
// than the clipboard fallback. Real tutor prompts sit far below this.
export const EXT_TUTOR_MAX_URL_CHARS = 30000;
export type ExternalTutorProvider = "chatgpt" | "gemini" | "claude";
export const EXT_TUTOR_PROVIDERS: Record<ExternalTutorProvider, { label: string; prefill: ((q: string) => string) | null; base: string }> = {
  chatgpt: { label: "ChatGPT", prefill: (q) => `https://chatgpt.com/?q=${q}`, base: "https://chatgpt.com/" },
  gemini:  { label: "Gemini",  prefill: null,                                 base: "https://gemini.google.com/app" },
  claude:  { label: "Claude",  prefill: (q) => `https://claude.ai/new?q=${q}`, base: "https://claude.ai/new" },
};

/** Client copy of the chat route's defaultAssessmentRole — the fallback when
 *  the stored assessment role is missing or still fetching. Language follows
 *  the app setting, like the server's default roles. */
export function defaultAssessmentRoleClient(subject: string, language: string): string {
  return language === "english"
    ? [
        "Role:",
        `You are a calm, precise debrief tutor for the module "${subject}".`,
        "The quiz has been graded. Your single goal is deep understanding: use the examiner's assessment to work out where the student's mental model diverges from the subject, and correct exactly there — with a clear explanation followed by a comprehension check.",
      ].join("\n")
    : [
        "Rolle:",
        `Du bist ein ruhiger, präziser Nachbesprechungs-Tutor für das Modul "${subject}".`,
        "Das Quiz ist bewertet. Dein einziges Ziel ist tiefes Verständnis: Arbeite mit der Bewertung des Prüfers heraus, wo das mentale Modell des Studenten von der Sache abweicht, und korrigiere genau dort — mit klarer Erklärung und anschließender Verständnisprüfung.",
      ].join("\n");
}

/**
 * One self-contained prompt for a 3rd-party AI (ChatGPT/Gemini/Claude): the
 * assessment tutor role + focus task + the student's answer + the examiner's
 * per-task assessment, framed like the in-app chat route so the external AI
 * lands in the same pedagogy. Bilingual framing; the role itself stays German.
 */
export function buildExternalTutorPrompt(args: {
  role: string;
  subject: string;
  label: string;
  questionText?: string;
  /** undefined = answers unavailable (old snapshot without per-task answers). */
  answer?: string;
  hasSketch: boolean;
  sketchDropped: boolean;
  assessment: PerTaskAssessment | null;
  language: string;
}): string {
  const de = args.language === "german";

  const context = de
    ? [
        `WEB-CHAT KONTEXT (überschreibt widersprechende Regeln deiner Rolle):`,
        `- Du chattest als externer TEXT-Chat über das Modul "${args.subject}". Es gibt keine Sprachausgabe und keine Screenshots — steige direkt inhaltlich ein, ohne Begrüßung.`,
        `- PHASE: NACH DER BEWERTUNG. Das Quiz ist abgegeben und vom Prüfer bewertet — es gibt nichts mehr zu schützen. Du darfst Lösungen vollständig erklären.`,
        `- Dein Ziel ist tiefes Verständnis, nicht Punktediskussion: Nutze die Bewertung des Prüfers unten, um die konkrete Fehlvorstellung zu finden und zu korrigieren, und prüfe am Ende, ob die Korrektur wirklich sitzt.`,
        `- Antworte kompakt (Richtwert: unter 8 Sätze, außer der Student bittet um mehr).`,
      ]
    : [
        `WEB CHAT CONTEXT (overrides any conflicting rules in your role above):`,
        `- You are chatting as an external TEXT chat about the module "${args.subject}". There is no voice pipeline and no screenshots — skip greetings and start with the content.`,
        `- PHASE: AFTER GRADING. The quiz has been submitted and graded by the examiner — there is nothing left to protect. You may explain solutions in full.`,
        `- Your goal is deep understanding, not haggling over points: use the examiner's assessment below to locate the concrete misconception, correct exactly there, and finish by checking the correction actually stuck.`,
        `- Keep answers compact (guideline: under 8 sentences unless the student asks for more).`,
      ];

  const focus = [
    de
      ? "FOKUS-AUFGABE — der Student fragt gezielt zu DIESER Aufgabe. Bleib bei ihr, außer er wechselt selbst das Thema."
      : "FOCUS TASK — the student is asking specifically about THIS task. Stay on it unless they change the subject themselves.",
    args.label,
    ...(args.questionText ? [args.questionText] : []),
  ];

  const answerBlock: string[] = [];
  if (args.answer === undefined) {
    answerBlock.push(de
      ? "Die damaligen Antworten des Studenten sind nicht mehr verfügbar — stütze dich auf die Bewertung des Prüfers."
      : "The student's original answers are no longer available — rely on the examiner's assessment.");
  } else {
    answerBlock.push(de ? "Antwort des Studenten zu dieser Aufgabe:" : "The student's answer to this task:");
    answerBlock.push(args.answer.trim() || (de ? "(keine getippte Antwort)" : "(no typed answer)"));
    if (args.hasSketch) {
      answerBlock.push(de
        ? "(Hinweis: Die Antwort wurde ganz oder teilweise als Skizze gezeichnet und kann hier nicht angehängt werden — stütze dich auf die Bewertung des Prüfers.)"
        : "(Note: the answer was fully or partly drawn as a sketch and cannot be attached here — rely on the examiner's assessment.)");
    }
    if (args.sketchDropped) {
      answerBlock.push(de
        ? "(Hinweis: Eine Skizze zur Antwort ist nicht mehr verfügbar — stütze dich auf die Bewertung des Prüfers.)"
        : "(Note: a sketch belonging to this answer is no longer available — rely on the examiner's assessment.)");
    }
  }

  const assessmentBlock = [
    de
      ? "Bewertung des Prüfers zu dieser Aufgabe (nutze sie, um gezielt an den Lücken zu arbeiten):"
      : "Examiner's assessment of this task (use it to work on the gaps):",
    ...(args.assessment?.mastery != null
      ? [de ? `Geschätzte Beherrschung dieser Aufgabe: ${args.assessment.mastery} %` : `Estimated mastery of this task: ${args.assessment.mastery} %`]
      : []),
    args.assessment?.body?.trim() || (de ? "(keine Einzelbewertung zu dieser Aufgabe vorhanden)" : "(no per-task assessment available)"),
  ];

  const closing = de ? "Beginne jetzt mit der Nachbesprechung dieser Aufgabe." : "Begin the debrief of this task now.";
  const critical = de ? "CRITICAL: Antworte ausschließlich auf DEUTSCH." : "CRITICAL: Respond exclusively in ENGLISH.";

  return [
    args.role.trim(),
    context.join("\n"),
    focus.join("\n"),
    answerBlock.join("\n"),
    assessmentBlock.join("\n"),
    closing,
    critical,
  ].join("\n\n");
}
