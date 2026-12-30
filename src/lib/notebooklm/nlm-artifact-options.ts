/**
 * NotebookLM artifact options — the pure half, so `npm run test:nlmopts` can
 * pin it without a wrapper, a notebook or a network call.
 *
 * Two things live here that are easy to get wrong somewhere else:
 *
 * 1. **The wire format is the enum MEMBER NAME, never a number.** The wrapper
 *    forwards `options` straight into notebooklm-py, whose payload builders do
 *    `audio_format.value` — so a raw `2` or a lowercase `"brief"` reaches the
 *    library as an int/str and dies with `'int' object has no attribute
 *    'value'` (verified against notebooklm-py 0.8.0). The Frankfurt wrapper
 *    coerces these names back into the enums; the names below are exactly its
 *    accepted vocabulary and must stay in sync with it.
 *
 * 2. **The video style is randomised, and the brief inside the prompt has to
 *    agree with it.** Every generated video prompt carries a hardcoded
 *    "Visueller Stil: Whiteboard" line (it was baked into v1's four video
 *    templates, now in legacy/v1/README.md, so old rows carry it
 *    too). Setting a different
 *    style through the API while that line still says Whiteboard tells the
 *    model one thing and the renderer another — so the line is rewritten to
 *    the style we actually asked for.
 */

/** Audio Overview shape. NotebookLM's own four formats. */
export type AudioFormatName = "DEEP_DIVE" | "BRIEF" | "CRITIQUE" | "DEBATE";
export type AudioLengthName = "SHORT" | "DEFAULT" | "LONG";
export type VideoFormatName = "EXPLAINER" | "BRIEF" | "CINEMATIC" | "SHORT";
export type VideoStyleName =
  | "AUTO_SELECT" | "CLASSIC" | "WHITEBOARD" | "KAWAII" | "ANIME"
  | "WATERCOLOR" | "RETRO_PRINT" | "HERITAGE" | "PAPER_CRAFT";

export type AudioOptions = { audio_format: AudioFormatName; audio_length: AudioLengthName };
export type VideoOptions = { video_format: VideoFormatName; video_style: VideoStyleName };

/**
 * The two podcasts are deliberately NOT the same shape.
 *
 * `pre` runs before the student has studied the material: it is a warm-up, so
 * it is the short Brief format — something to listen to on the way in, not a
 * lecture. `post` runs after the quiz, where the point is consolidation, so it
 * is the full Deep Dive at default length. Before this, both were whatever
 * NotebookLM defaulted to (Deep Dive / default), because the app sent no
 * format at all.
 */
export function audioOptionsFor(podcastType: "pre" | "post"): AudioOptions {
  return podcastType === "pre"
    ? { audio_format: "BRIEF", audio_length: "SHORT" }
    : { audio_format: "DEEP_DIVE", audio_length: "DEFAULT" };
}

/**
 * Styles a study video may be rendered in.
 *
 * ANIME and KAWAII are excluded on purpose: this is revision material for a
 * bachelor's exam, and a cartoon rendering of a statistics lecture undercuts
 * it. AUTO_SELECT is not a style (it hands the choice to Google, which is the
 * thing we are replacing) and CUSTOM is excluded because it *requires* a
 * style_prompt — passing it without one is a hard ValidationError in the
 * library.
 */
export const VIDEO_STYLE_POOL: readonly VideoStyleName[] = [
  "CLASSIC", "WHITEBOARD", "HERITAGE", "PAPER_CRAFT", "WATERCOLOR", "RETRO_PRINT",
] as const;

/** Styles that must never be picked, pinned so the test states the intent. */
export const VIDEO_STYLE_BANNED: readonly VideoStyleName[] = ["ANIME", "KAWAII"] as const;

/**
 * Pick a visual style at random from the pool.
 *
 * `rng` is injectable so the suite can walk the whole range deterministically
 * instead of sampling and hoping.
 */
export function pickVideoStyle(rng: () => number = Math.random): VideoStyleName {
  const i = Math.floor(rng() * VIDEO_STYLE_POOL.length);
  // A rng returning exactly 1 (or a hair under, after rounding) would index
  // past the end and yield undefined — clamp rather than trust the caller.
  return VIDEO_STYLE_POOL[Math.min(Math.max(i, 0), VIDEO_STYLE_POOL.length - 1)];
}

/** The format is fixed: every study video is an explainer. */
export function videoOptionsFor(style: VideoStyleName): VideoOptions {
  return { video_format: "EXPLAINER", video_style: style };
}

/**
 * [owner, 2026-11-29] A lecture's short brief (`src/lib/quiz/concept-nlm-sweep.ts`): NotebookLM's own short formats —
 * the video „Brief“ in a style from the pool, or the audio „Brief“ at its short length (the shape of the `pre` podcast).
 * Apart from `videoOptionsFor` on purpose: a concept's study video stays an explainer.
 */
export type BriefOptions =
  | { type: "video"; options: VideoOptions }
  | { type: "audio"; options: AudioOptions };
export function briefOptionsFor(format: "video" | "audio", style: VideoStyleName): BriefOptions {
  return format === "audio"
    ? { type: "audio", options: { audio_format: "BRIEF", audio_length: "SHORT" } }
    : { type: "video", options: { video_format: "BRIEF", video_style: style } };
}

/** How each style is written in the brief, per UI language. */
const STYLE_LABELS: Record<VideoStyleName, { de: string; en: string }> = {
  AUTO_SELECT: { de: "Automatisch", en: "auto-selected" },
  CLASSIC: { de: "Klassisch", en: "classic" },
  WHITEBOARD: { de: "Whiteboard", en: "whiteboard" },
  KAWAII: { de: "Kawaii", en: "kawaii" },
  ANIME: { de: "Anime", en: "anime" },
  WATERCOLOR: { de: "Aquarell", en: "watercolor" },
  RETRO_PRINT: { de: "Retro-Print", en: "retro print" },
  HERITAGE: { de: "Heritage", en: "heritage" },
  PAPER_CRAFT: { de: "Papercraft", en: "paper craft" },
};

export function styleLabel(style: VideoStyleName, language?: string): string {
  const labels = STYLE_LABELS[style];
  return language === "english" ? labels.en : labels.de;
}

/**
 * Rewrite the brief's style line so it names the style we actually requested.
 *
 * Matches the line in both languages ("- Visueller Stil: X" / "- Visual style:
 * x") anywhere in the prompt, case-insensitively on the label, and leaves
 * everything else — including the "Format: Erklärvideo" line, which already
 * agrees with EXPLAINER — untouched. A prompt without the line (a hand-written
 * one, or a template that stops carrying it) is returned unchanged rather than
 * having a line injected: the API option is what actually decides the render,
 * so this is cosmetic alignment, not a load-bearing instruction.
 */
export function alignStyleLine(prompt: string, style: VideoStyleName, language?: string): string {
  if (!prompt) return prompt;
  const label = styleLabel(style, language);
  return prompt
    .replace(/^([ \t]*[-*]?[ \t]*)Visueller Stil:[ \t]*.*$/gim, `$1Visueller Stil: ${label}`)
    .replace(/^([ \t]*[-*]?[ \t]*)Visual style:[ \t]*.*$/gim, `$1Visual style: ${label}`);
}
