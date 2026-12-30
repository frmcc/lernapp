// @suite nlmopts
/**
 * NotebookLM artifact-option tests — `npm run test:nlmopts`. Pure, no network.
 *
 * What this pins, and why each one has already been wrong once:
 *
 *   • the two podcasts are DIFFERENT shapes — a short Brief before the
 *     material, a full Deep Dive after it. Sending nothing (the old
 *     behaviour) silently gave both the same default.
 *   • the wire value is the enum MEMBER NAME. The wrapper's payload builder
 *     does `audio_format.value`, so a number or a lowercase string reaches
 *     notebooklm-py as an int/str and 500s.
 *   • ANIME and KAWAII never appear. This is exam revision material.
 *   • the style named in the brief matches the style actually requested —
 *     the four prompt templates hardcode "Visueller Stil: Whiteboard", so
 *     randomising the API option without rewriting that line tells the model
 *     one thing and the renderer another.
 */
import {
  VIDEO_STYLE_POOL,
  VIDEO_STYLE_BANNED,
  alignStyleLine,
  audioOptionsFor,
  pickVideoStyle,
  styleLabel,
  videoOptionsFor,
  type VideoStyleName,
} from "../src/lib/notebooklm/nlm-artifact-options";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

console.log("audio: pre is a quick Brief, post is the default-length Deep Dive");
{
  const pre = audioOptionsFor("pre");
  const post = audioOptionsFor("post");
  check("pre  → BRIEF / SHORT", pre.audio_format === "BRIEF" && pre.audio_length === "SHORT",
    JSON.stringify(pre));
  check("post → DEEP_DIVE / DEFAULT", post.audio_format === "DEEP_DIVE" && post.audio_length === "DEFAULT",
    JSON.stringify(post));
  check("the two are not the same shape", JSON.stringify(pre) !== JSON.stringify(post));
}

console.log("\nthe wire format is the enum MEMBER NAME, never a number or lowercase");
{
  // notebooklm-py 0.8.0's AudioFormat/AudioLength/VideoFormat/VideoStyle
  // member names. A value outside these sets is a 400 at the wrapper.
  const AUDIO_FORMATS = ["DEEP_DIVE", "BRIEF", "CRITIQUE", "DEBATE"];
  const AUDIO_LENGTHS = ["SHORT", "DEFAULT", "LONG"];
  const VIDEO_FORMATS = ["EXPLAINER", "BRIEF", "CINEMATIC", "SHORT"];
  const VIDEO_STYLES = ["AUTO_SELECT", "CUSTOM", "CLASSIC", "WHITEBOARD", "KAWAII",
    "ANIME", "WATERCOLOR", "RETRO_PRINT", "HERITAGE", "PAPER_CRAFT"];
  const isName = (v: string) => /^[A-Z][A-Z_]*$/.test(v);

  for (const type of ["pre", "post"] as const) {
    const o = audioOptionsFor(type);
    check(`${type}: values are library member names`, isName(o.audio_format) && isName(o.audio_length));
    check(`${type}: names exist in notebooklm-py`,
      AUDIO_FORMATS.includes(o.audio_format) && AUDIO_LENGTHS.includes(o.audio_length));
  }
  for (const style of VIDEO_STYLE_POOL) {
    const o = videoOptionsFor(style);
    check(`video style ${style}: names exist in notebooklm-py`,
      VIDEO_FORMATS.includes(o.video_format) && VIDEO_STYLES.includes(o.video_style));
  }
}

console.log("\nvideo: always an explainer, style randomised, never anime or kawaii");
{
  check("pool excludes the banned styles",
    !VIDEO_STYLE_POOL.some((s) => (VIDEO_STYLE_BANNED as readonly string[]).includes(s)),
    VIDEO_STYLE_POOL.join(","));
  check("pool excludes AUTO_SELECT (that hands the choice back to Google)",
    !(VIDEO_STYLE_POOL as readonly string[]).includes("AUTO_SELECT"));
  check("pool excludes CUSTOM (it requires a style_prompt — hard ValidationError without one)",
    !(VIDEO_STYLE_POOL as readonly string[]).includes("CUSTOM"));
  check("pool is non-trivial", VIDEO_STYLE_POOL.length >= 4, `${VIDEO_STYLE_POOL.length} styles`);

  // Walk the whole rng range rather than sampling and hoping.
  const seen = new Set<VideoStyleName>();
  let outOfPool = 0;
  for (let i = 0; i < 1000; i++) {
    const style = pickVideoStyle(() => i / 1000);
    if (!VIDEO_STYLE_POOL.includes(style)) outOfPool++;
    seen.add(style);
  }
  check("every rng value in [0,1) yields a pooled style", outOfPool === 0, `${outOfPool} escaped`);
  check("every pooled style is reachable", seen.size === VIDEO_STYLE_POOL.length,
    `${seen.size}/${VIDEO_STYLE_POOL.length}`);
  // A rng that returns exactly 1 would index past the end — clamped, not undefined.
  check("rng edge 1.0 is clamped, not undefined", VIDEO_STYLE_POOL.includes(pickVideoStyle(() => 1)));
  check("rng edge 0 is the first style", pickVideoStyle(() => 0) === VIDEO_STYLE_POOL[0]);
  check("the real Math.random path returns a pooled style",
    VIDEO_STYLE_POOL.includes(pickVideoStyle()));

  for (const style of VIDEO_STYLE_POOL) {
    check(`${style}: format stays EXPLAINER`, videoOptionsFor(style).video_format === "EXPLAINER");
  }
}

console.log("\nthe brief's style line is rewritten to the style actually requested");
{
  const DE = [
    "SYSTEM-KONFIGURATION & STIL-VORGABEN:",
    "- Sprache: Deutsch",
    "- Visueller Stil: Whiteboard",
    "- Format: Erklärvideo",
    "- Pacing & Tonality: Absolut kein Füllgelaber.",
  ].join("\n");
  const EN = [
    "SYSTEM CONFIGURATION & STYLE GUIDELINES:",
    "- Language: English",
    "- Visual style: whiteboard",
    "- Format: explainer video",
  ].join("\n");

  const de = alignStyleLine(DE, "WATERCOLOR", "german");
  check("DE line rewritten", de.includes("- Visueller Stil: Aquarell"), de);
  check("DE no longer claims Whiteboard", !de.includes("Visueller Stil: Whiteboard"));
  check("DE format line untouched (it already agrees with EXPLAINER)",
    de.includes("- Format: Erklärvideo"));
  check("DE language line untouched", de.includes("- Sprache: Deutsch"));
  check("DE line count unchanged", de.split("\n").length === DE.split("\n").length);

  const en = alignStyleLine(EN, "RETRO_PRINT", "english");
  check("EN line rewritten", en.includes("- Visual style: retro print"), en);
  check("EN format line untouched", en.includes("- Format: explainer video"));

  // Idempotent: aligning twice with the same style must not stack labels.
  check("aligning twice is stable", alignStyleLine(de, "WATERCOLOR", "german") === de);
  // Re-aligning to a different style replaces, never appends.
  const re = alignStyleLine(de, "HERITAGE", "german");
  check("re-aligning replaces the label",
    re.includes("- Visueller Stil: Heritage") && !re.includes("Aquarell"));

  // A brief without the line is returned untouched — the API option decides
  // the render, so this is cosmetic alignment, not a load-bearing directive.
  const bare = "Erstelle ein Video über Regressionsanalyse.";
  check("a brief with no style line is unchanged", alignStyleLine(bare, "CLASSIC", "german") === bare);
  check("empty prompt survives", alignStyleLine("", "CLASSIC") === "");

  // Both templates in a single prompt (VIDEO_1 + VIDEO_2 concatenated).
  const both = `${DE}\n\n---\n\n${DE}`;
  const bothAligned = alignStyleLine(both, "PAPER_CRAFT", "german");
  check("every occurrence is rewritten",
    (bothAligned.match(/Visueller Stil: Papercraft/g) || []).length === 2 &&
    !bothAligned.includes("Visueller Stil: Whiteboard"));

  check("labels differ per language",
    styleLabel("WATERCOLOR", "german") === "Aquarell" && styleLabel("WATERCOLOR", "english") === "watercolor");
  check("an unknown language falls back to German (the app's default UI language)",
    styleLabel("WATERCOLOR", undefined) === "Aquarell");
}

console.log(failures === 0 ? "\nAll artifact-option tests passed." : `\n${failures} test(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
