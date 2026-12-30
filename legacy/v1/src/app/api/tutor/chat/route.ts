export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { currentQuizText } from "@/lib/reviews/srs";
import { extractSectionOr } from "@/lib/llm/markers";
import { assertCredits, deductCredits, InsufficientCreditsError } from "@/lib/billing/metering";
import { SubscriptionOnlyError, apiModelName, isRetiredSubscriptionModel, generateContentWithRetry } from "@/lib/llm/gemini-retry";
import { geminiCliAllowedForUser } from "@/lib/llm/gemini-cli-agent";
import { isGeminiCliModel, geminiCliApiFallbackModel, geminiCliLatestFlashModel } from "@/lib/llm/gemini-cli-models";
import { isMuseModel } from "@/lib/llm/muse-models";
import { chemEnabledForUser } from "@/lib/access/chem-access";
import { accessForUser } from "@/lib/access/access";
import { resolveStepModels } from "@/lib/llm/model-resolution";
import { chemNotationTutorFor } from "@/lib/prompts/chem-prompts";
import { mathNotationTutorFor } from "@/lib/prompts/math-prompts";
import { splitQuizTasks } from "@/lib/quiz/quiz-audit";

/**
 * Live-Tutor chat next to the quiz (SaaS twin of the personal app's route).
 * Same per-module system prompt (tutorPromptContent), same socratic pedagogy,
 * client-held session memory — text-streamed.
 *
 * BILLING: every call is post-paid-metered like the pipelines. Streaming can't
 * go through generateContentWithRetry, so this route calls the SDK stream API
 * directly, reads usageMetadata from the final chunk and settles via the
 * exported deductCredits. assertCredits gates entry (TOCTOU-bounded, same
 * policy as the pipelines).
 */

const DEFAULT_MODEL = process.env.TUTOR_CHAT_MODEL || "gemini-flash-latest";
const MAX_TURNS = 24; // history cap (12 exchanges) — the client also caps
const MAX_MSG_CHARS = 6000;
const MAX_DRAFT_CHARS = 12000;

interface ChatMessage {
  role: "user" | "model";
  text: string;
}

interface ChatRequestBody {
  itemId?: string;
  messages?: ChatMessage[];
  /** Formatted current draft answers (client-built, optional). */
  drafts?: string;
  language?: string;
  /** Which tutor is loaded: "quiz" (pre-grading — guards the assessment, never
   *  reveals answers) or "assessment" (post-grading — works from the examiner's
   *  evaluation toward deep understanding). Defaults to "quiz". */
  phase?: "quiz" | "assessment";
  /** Set when the chat was opened from ONE task's Tutor button — the tutor is
   *  told to concentrate on it, and its question + draft are attached. */
  focusedTask?: { label?: string; questionText?: string; draft?: string; assessment?: string };
  /** Base64 PNG (no data: prefix) of the scribbled answer for the focused task,
   *  sent once at the start of a per-task thread. */
  focusedSketch?: string;
  /** Which quiz sheet the tutor should see. The CURRENT level quiz is wrong in
   *  three situations: right after grading (the slot already holds the freshly
   *  generated follow-up quiz), when revisiting a stored attempt, and in
   *  comprehension mode (own column). "…Answered" variants read the answered-
   *  quiz snapshot so the tutor talks about the sheet the student actually
   *  worked on. Defaults to "current" (legacy behavior). */
  quizContext?: "current" | "lastAnswered" | "comprehensionCurrent" | "comprehensionAnswered";
  /** Voice-line turns only (the bar's Abo toggle): serve this turn on the
   *  Gemini subscription — non-streaming, latest catalogue flash — instead of
   *  the streaming API. Server-gated; ignored for anyone the subscription
   *  provider will not serve. */
  voiceSubscription?: boolean;
  /** Sequential reveal ("Aufgaben nacheinander"): how many tasks the student
   *  has unsealed. When set on a quiz-phase chat, the injected quiz is CUT to
   *  exactly these tasks — the guardrails forbid revealing solutions, but a
   *  later task in the system prompt is a later task the tutor can leak
   *  ("you'll need this for task 7"); with the slice there is nothing to
   *  leak. Absent or out of range → the full sheet, exactly as before. */
  revealedTasks?: number;
}

function defaultTutorRole(subject: string, language: string): string {
  return language === "english"
    ? [
        "Role:",
        `You are a calm, patient tutor for the module "${subject}".`,
        "You help step by step, concise and concrete, guiding the student to help themselves instead of handing out finished solutions.",
      ].join("\n")
    : [
        "Rolle:",
        `Du bist ein ruhiger, geduldiger Tutor für das Modul "${subject}".`,
        "Du hilfst Schritt für Schritt, knapp und konkret, mit Hilfe zur Selbsthilfe statt Fertiglösungen.",
      ].join("\n");
}

function defaultAssessmentRole(subject: string, language: string): string {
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

/** A stored per-module tutor role is valid if it starts with the literal
 *  role line — German generations emit "Rolle:", English ones "Role:". */
function isStoredRole(text: string): boolean {
  return text.startsWith("Rolle:") || text.startsWith("Role:");
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json({ error: "Missing GEMINI_API_KEY." }, { status: 500 });
  }

  let body: ChatRequestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { itemId } = body;
  if (!itemId) return NextResponse.json({ error: "itemId is required" }, { status: 400 });

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const messages: ChatMessage[] = rawMessages
    .filter((m): m is ChatMessage => !!m && (m.role === "user" || m.role === "model") && typeof m.text === "string" && !!m.text.trim())
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, text: m.text.slice(0, MAX_MSG_CHARS) }));

  // Slicing to the last MAX_TURNS can leave a leading `model` turn, which
  // strict Gemini versions reject — history must start with a user turn.
  while (messages.length && messages[0].role === "model") messages.shift();

  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "Last message must be from the user." }, { status: 400 });
  }

  // Tenant-scoped item load — chatting about someone else's module must 404.
  const item = await prisma.sRSItem.findFirst({ where: { id: itemId, userId } });
  if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });

  const appConfig = await prisma.appConfig.findUnique({ where: { userId } });
  // Model resolution through the SAME layer the pipelines use. Reading
  // appConfig.aiModel raw split the brain: a user without self-managed models
  // (admin pin off, non-VIP) followed the global non-VIP defaults in every
  // pipeline step but was billed the stored per-user model in tutor chat.
  const access = await accessForUser(userId);
  const { defaultModel: resolvedModel } = await resolveStepModels(access.selfModels, appConfig);
  const configuredModel = resolvedModel || DEFAULT_MODEL;
  // Gemini-Abo (gemini-cli-*) has no streaming path — the chat streams from
  // the SAME model tier via the API instead (billed normally). Raw gemini-cli-*
  // ids (Antigravity slugs) would 404 at the API.
  // Retired `claude-*` ids are still stored on live rows; apiModelName() serves
  // them as DEFAULT_MODEL, so resolve them HERE too — billing the raw id below
  // would fall through to FALLBACK_PRICING for a call Flash actually served
  // (the same split fixed in generateContentWithRetry).
  // A Muse id (Meta) never serves the chat: an xhigh reasoner thinks for minutes
  // before its first token, and this route streams from the Gemini SDK — the
  // chat runs on the app default instead.
  const aiModel = isGeminiCliModel(configuredModel)
    ? geminiCliApiFallbackModel(configuredModel)
    : isRetiredSubscriptionModel(configuredModel) || isMuseModel(configuredModel)
    ? DEFAULT_MODEL
    : configuredModel;

  // Credits gate BEFORE any model spend (mirrors the pipelines).
  try {
    await assertCredits(userId);
  } catch (err) {
    if (err instanceof InsufficientCreditsError) {
      return NextResponse.json({ error: "Insufficient credits. Please top up your balance." }, { status: 402 });
    }
    throw err;
  }

  const subject = `${item.subjectMain} — ${item.subjectSub}`;
  const language = body.language === "english" ? "english" : "german";
  const phase: "quiz" | "assessment" = body.phase === "assessment" ? "assessment" : "quiz";

  // Chemistry mode (VIP-only): tell the tutor the chat renders LaTeX/mhchem/
  // SMILES. Injected at chat time — covers BOTH phases and every pre-existing
  // module, without baking the flag into the stored tutor prompts.
  const chemEnabled = await chemEnabledForUser(session.user.id);

  // Per-module, per-phase tutor role. Quiz phase uses the stored quiz-taking
  // prompt (also what /tutor/[id] serves); assessment phase uses the post-
  // grading prompt. Items generated before the split have no assessment prompt —
  // fall back to a phase-correct default role rather than the quiz role, whose
  // no-answer rules would fight the debrief.
  const storedQuizRole = (item.tutorPromptContent || "").trim();
  const storedAssessRole = (item.tutorPromptAssessmentContent || "").trim();
  const baseRole =
    phase === "assessment"
      ? (isStoredRole(storedAssessRole) ? storedAssessRole : defaultAssessmentRole(subject, language))
      : (isStoredRole(storedQuizRole) ? storedQuizRole : defaultTutorRole(subject, language));

  // The quiz sheet this chat is about (see ChatRequestBody.quizContext). The
  // snapshots store the student-facing text as answered; the current-level quiz
  // stays the fallback so items graded before the snapshot feature still work.
  const snapshotQuizText = (raw: string | null): string => {
    if (!raw) return "";
    try {
      return ((JSON.parse(raw) as { quizText?: string }).quizText || "").trim();
    } catch {
      return "";
    }
  };
  let fullQuiz: string;
  switch (body.quizContext) {
    case "comprehensionAnswered":
      fullQuiz = snapshotQuizText(item.comprehensionAnswersJson) || item.comprehensionQuizText || "";
      break;
    case "comprehensionCurrent":
      fullQuiz = item.comprehensionQuizText || "";
      break;
    case "lastAnswered":
      fullQuiz = snapshotQuizText(item.lastAnswersJson) || currentQuizText(item);
      break;
    default:
      // Marker-extracted below; legacy quizzes fall back to the full stored text.
      fullQuiz = currentQuizText(item);
  }
  let studentQuiz = extractSectionOr(fullQuiz, "===STUDENT_QUIZ_START===", "===STUDENT_QUIZ_END===", fullQuiz).trim();

  // Sequential reveal: cut the sheet at the first SEALED task, using the same
  // splitter the graders trust (a second grammar would eventually cut inside a
  // task). Quiz phase only — after grading everything is visible anyway, and
  // an assessment debrief must see the sheet the examiner graded.
  const revealedTasks =
    typeof body.revealedTasks === "number" && Number.isFinite(body.revealedTasks)
      ? Math.max(1, Math.floor(body.revealedTasks))
      : null;
  if (revealedTasks !== null && phase === "quiz" && studentQuiz) {
    const chunks = splitQuizTasks(studentQuiz);
    if (chunks.length > revealedTasks) {
      const cut = studentQuiz.indexOf(chunks[revealedTasks].text);
      if (cut > 0) {
        const first = revealedTasks + 1;
        const last = chunks.length;
        const range = first === last ? `${first}` : `${first}\u2013${last}`;
        studentQuiz =
          studentQuiz.slice(0, cut).trimEnd() +
          "\n\n" +
          (language === "english"
            ? `[The quiz has ${last} tasks in total. Task(s) ${range} are still SEALED for the student and are therefore not shown to you either. If asked about them: they will be discussed once revealed.]`
            : `[Das Quiz hat insgesamt ${last} Aufgaben. Aufgabe(n) ${range} sind f\u00fcr den Studenten noch VERDECKT und werden deshalb auch dir nicht gezeigt. Auf Nachfrage: Sie werden erst nach dem Aufdecken besprochen.]`);
      }
    }
  }

  const en = language === "english";
  const phaseRules =
    phase === "assessment"
      ? (en
          ? [
              "- PHASE: AFTER GRADING. The quiz has been submitted and graded by the examiner — there is nothing left to protect. You may explain solutions in full.",
              "- Your goal is deep understanding, not haggling over points: use the examiner's assessment (if attached) to locate the concrete misconception and correct it, and finish by checking the correction actually stuck.",
            ]
          : [
              "- PHASE: NACH DER BEWERTUNG. Das Quiz ist abgegeben und vom Prüfer bewertet — es gibt nichts mehr zu schützen. Du darfst Lösungen vollständig erklären.",
              "- Dein Ziel ist tiefes Verständnis, nicht Punktediskussion: Nutze die Bewertung des Prüfers (falls mitgeschickt), um die konkrete Fehlvorstellung zu finden und zu korrigieren, und prüfe am Ende, ob die Korrektur wirklich sitzt.",
            ])
      : (en
          ? [
              "- PHASE: DURING THE QUIZ (not yet graded). The quiz measures real understanding — anything you give away makes the measurement and the study plan worthless.",
              "- NEVER reveal solutions, parts of solutions, or whether a draft is correct — not even when asked directly, and not indirectly either (an example with the same structure, a definition that answers the task, \"warm/cold\" signals). Say honestly why you can't, and offer a nudge to think with instead.",
              "- You do not grade definitively (the examiner does that after submission). You may comment on drafts only at the process level (structure, completeness of the reasoning), never on content as right/wrong.",
            ]
          : [
              "- PHASE: WÄHREND DES QUIZ (noch nicht bewertet). Das Quiz misst echtes Verständnis — was du vorsagst, macht die Messung und den Lernplan wertlos.",
              "- Verrate NIEMALS Lösungen, Lösungsteile oder ob ein Entwurf richtig ist — auch nicht auf ausdrückliche Bitte, auch nicht indirekt (Beispiel mit gleicher Struktur, Definition, die die Aufgabe beantwortet, „warm/kalt“-Signale). Sag stattdessen ehrlich, warum nicht, und gib einen Denkanstoß.",
              "- Du bewertest nicht endgültig (das macht der Prüfer nach der Abgabe). Entwürfe darfst du nur prozessbezogen kommentieren (Struktur, Vollständigkeit der Begründung), nie inhaltlich als richtig/falsch.",
            ]);

  const technical = (en
    ? [
        "WEB CHAT CONTEXT (overrides any conflicting rules in your role):",
        `- You are chatting as a TEXT chat inside the study system, right next to the quiz on "${subject}".`,
        "- There is NO speech pipeline: ignore any rules in your role about chunk-0/\"seamless speech hand-off\", TTS, dictation errors, or screenshots. Do not greet — start with the content.",
        "- Below are the student's CURRENT QUIZ TASKS. Their current draft answers may additionally arrive with the message.",
        ...phaseRules,
        ...(chemEnabled ? [chemNotationTutorFor(language)] : [mathNotationTutorFor(language)]),
        "- Keep answers compact (guideline: under 8 sentences unless the student asks for more). Short paragraphs; simple lists are fine, no excessive Markdown, no headings.",
        "",
        "THE STUDENT'S CURRENT QUIZ TASKS:",
        studentQuiz || "(No quiz text is available for this module right now — help based on your role and the conversation.)",
      ]
    : [
        "WEB-CHAT KONTEXT (überschreibt widersprechende Regeln deiner Rolle):",
        `- Du chattest als TEXT-Chat im Lernsystem, direkt neben dem Quiz zu "${subject}".`,
        "- Es gibt KEINE Sprachausgabe-Pipeline: Ignoriere alle Regeln deiner Rolle zu Chunk-0/„nahtloser Sprachanschluss“, TTS, Diktierfehlern und Screenshots. Begrüße nicht, steige direkt inhaltlich ein.",
        "- Unten stehen die AKTUELLEN QUIZAUFGABEN des Studenten. In der Nachricht können zusätzlich seine aktuellen Antwort-Entwürfe mitkommen.",
        ...phaseRules,
        ...(chemEnabled ? [chemNotationTutorFor(language)] : [mathNotationTutorFor(language)]),
        "- Antworte kompakt (Richtwert: unter 8 Sätze, außer der Student bittet um mehr). Kurze Absätze; einfache Listen sind erlaubt, kein übertriebenes Markdown, keine Überschriften.",
        "",
        "AKTUELLE QUIZAUFGABEN DES STUDENTEN:",
        studentQuiz || "(Für dieses Modul liegt gerade kein Quiztext vor — hilf anhand deiner Rolle und des Gesprächs.)",
      ]).join("\n");

  const languageInstruction = en
    ? "\n\nCRITICAL: Respond exclusively in ENGLISH."
    : "\n\nCRITICAL: Antworte ausschließlich auf DEUTSCH.";
  const systemInstruction = `${baseRole}\n\n${technical}${languageInstruction}`;

  // Attach current drafts (and, for a per-task chat, the focused task + its
  // scribble) to the LAST user turn — this context changes every message.
  const drafts = (body.drafts || "").trim().slice(0, MAX_DRAFT_CHARS);
  const focused = body.focusedTask;
  const focusSketch =
    typeof body.focusedSketch === "string" && body.focusedSketch.length < 8_000_000
      ? body.focusedSketch
      : "";
  type Part = { text: string } | { inlineData: { data: string; mimeType: string } };
  const contents = messages.map((m, idx) => {
    const parts: Part[] = [];
    const isLast = idx === messages.length - 1;
    if (isLast && focused && (focused.label || focused.questionText)) {
      const q = (focused.questionText || "").trim();
      const d = (focused.draft || "").trim().slice(0, MAX_DRAFT_CHARS);
      const a = (focused.assessment || "").trim().slice(0, MAX_DRAFT_CHARS);
      parts.push({
        text: language === "english"
          ? "FOCUS TASK — the student is asking specifically about THIS task. Stay on it unless they change the subject themselves.\n" +
            `${focused.label || ""}${q ? `\n${q}` : ""}` +
            (d ? `\n\nThe student's current draft answer to this task:\n${d}` : "") +
            (a ? `\n\nExaminer's assessment of this task (use it to work on the gaps):\n${a}` : "")
          : "FOKUS-AUFGABE — der Student fragt gezielt zu DIESER Aufgabe. Bleib bei ihr, außer er wechselt selbst das Thema.\n" +
            `${focused.label || ""}${q ? `\n${q}` : ""}` +
            (d ? `\n\nAktueller Antwort-Entwurf des Studenten zu dieser Aufgabe:\n${d}` : "") +
            (a ? `\n\nBewertung des Prüfers zu dieser Aufgabe (nutze sie, um gezielt an den Lücken zu arbeiten):\n${a}` : ""),
      });
      if (focusSketch) {
        parts.push({ text: language === "english"
          ? "The student's handwritten/scribbled answer to this task (image):"
          : "Handschriftliche/gescribbelte Antwort des Studenten zu dieser Aufgabe (Bild):" });
        parts.push({ inlineData: { data: focusSketch, mimeType: "image/png" } });
      }
    }
    if (isLast && drafts) {
      parts.push({ text: language === "english"
        ? `THE STUDENT'S CURRENT DRAFT ANSWERS (context — use only when needed):\n${drafts}`
        : `AKTUELLE ANTWORT-ENTWÜRFE DES STUDENTEN (Kontext, nur bei Bedarf nutzen):\n${drafts}` });
    }
    parts.push({ text: m.text });
    return { role: m.role, parts };
  });

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  // ── Voice line on the Gemini-Abo ───────────────────────────────────────────
  // The bar's Abo toggle asks for this text turn on the subscription instead of
  // the metered API. Streaming is what forces this route onto the API (the
  // subscription has no streaming path) — but a VOICE turn never needed it: the
  // reply is only spoken once it is COMPLETE, so the whole answer arriving in
  // one flush costs nothing the caller can feel. The turn goes through the
  // normal dispatcher (allowlist gate, subscriptionOnly, API fallback, usage
  // logging all live there, exactly once) as the catalogue's latest flash at
  // the pinned effort, like every subscription call — measured on realistic
  // voice turns, "medium" bought no latency over "high" (the agy handshake
  // dominates short calls), so the pin stands. Same prompts, same contents as
  // the streaming path.
  if (body.voiceSubscription === true && (await geminiCliAllowedForUser(userId))) {
    try {
      const response = await generateContentWithRetry(
        ai,
        geminiCliLatestFlashModel(),
        { contents, config: { systemInstruction, temperature: 0.4 } },
        () => {},
        "tutor_voice",
        userId,
      );
      const text = (response.text || "").trim();
      return new Response(
        text ||
          (language === "english"
            ? "Sorry — the model returned an empty answer. Please try again."
            : "Entschuldige — das Modell hat eine leere Antwort geliefert. Bitte versuch es noch einmal."),
        { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" } },
      );
    } catch (err) {
      // subscriptionOnly reaches the voice line too: the turn fails loudly
      // (error row in the chat, note on the bar) instead of being silently
      // billed — the client's retry path already handles it.
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[tutor-chat] voice subscription turn failed:", msg);
      return NextResponse.json(
        { error: msg.slice(0, 160) },
        { status: err instanceof SubscriptionOnlyError ? 503 : 502 },
      );
    }
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      let inputTokens = 0;
      let outputTokens = 0;
      const streamGemini = async () => {
        const result = await ai.models.generateContentStream({
          model: apiModelName(aiModel),
          contents,
          config: { systemInstruction, temperature: 0.4 },
        });
        let sentAnything = false;
        for await (const chunk of result) {
          const text = chunk.text;
          if (text) {
            sentAnything = true;
            controller.enqueue(encoder.encode(text));
          }
          // usageMetadata arrives on the final chunk(s) — keep the latest.
          if (chunk.usageMetadata) {
            inputTokens = chunk.usageMetadata.promptTokenCount || inputTokens;
            // Bill reasoning ("thinking") tokens too — they are spent output.
            outputTokens =
              (chunk.usageMetadata.candidatesTokenCount || 0) + (chunk.usageMetadata.thoughtsTokenCount || 0) || outputTokens;
          }
        }
        if (!sentAnything) {
          controller.enqueue(encoder.encode(language === "english"
            ? "Sorry — the model returned an empty answer. Please try again."
            : "Entschuldige — das Modell hat eine leere Antwort geliefert. Bitte versuch es noch einmal."));
        }
      };

      try {
        await streamGemini();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[tutor-chat] stream failed:", msg);
        controller.enqueue(encoder.encode(language === "english"
          ? `\n\n⚠️ Connection to the tutor failed (${msg.slice(0, 120)}). Please send your message again.`
          : `\n\n⚠️ Verbindung zum Tutor abgebrochen (${msg.slice(0, 120)}). Bitte schick deine Nachricht noch einmal.`));
      } finally {
        // Settle the meter even on partial streams — tokens were spent.
        // (A Gemini-Abo pick streams from the API tier here, so it is metered too.)
        if (inputTokens > 0 || outputTokens > 0) {
          // Tutor chat streams from the official Gemini API (never the wrapper) — real cost.
          await deductCredits(userId, "tutor_chat", inputTokens, outputTokens, aiModel, "official").catch(() => {});
        }
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Accel-Buffering": "no",
    },
  });
}
