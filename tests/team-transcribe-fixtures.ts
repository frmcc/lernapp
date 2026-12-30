/**
 * The fixtures of the transcriber (decision (b) of 2026-09-29): a statistics deck's picture-body
 * pages as the text layer and the picture show them — the running header and the slide number in
 * the layer, the body only in the picture, with the structures the real run tripped on (a subject
 * on a lead-in line, a wrapped short line, a one-word list line, a hedge in a sibling clause, a
 * table row, an axis tick, an illegible word) — and the scripted-fake replies of role
 * `transcriber`: well-formed, positional, decorated and cut off. Used by suite teamtranscribe
 * (tests/test-team-transcribe.ts); the upload wiring feeds `transcriberReply` to
 * `team-fake.ts › scriptedGenerate` as `transcriber:default`. Statistics only (root rule 12).
 */

/** One picture-body page: what its text layer holds, and the lines its picture prints. */
export interface PicturePage { page: number; label: string; layer: string; lines: string[] }

/** The running header every slide of the deck carries (text layer, never the picture's). */
export const RUNNING_HEADER = "Statistik I – Deskriptive Statistik";

/** Three picture-body pages of a statistics deck (file pages 4, 9, 12). */
export const PICTURE_PAGES: readonly PicturePage[] = [
  {
    page: 4, label: "4", layer: `${RUNNING_HEADER}\nStreuung`,
    lines: [
      RUNNING_HEADER,
      "Streuungsmaße",
      "Wichtigster Kennwert der Streuung: Standardabweichung",
      "- Spannweite",
      "- Interquartilsabstand",
      "- Varianz = mittlere quadrierte Abweich-",
      "ung vom Mittelwert",
      "Median: robust, ca. 50 % der Werte darunter",
      "4",
    ],
  },
  {
    page: 9, label: "9", layer: `${RUNNING_HEADER}\n9`,
    lines: [
      "Maß | Formel | robust gegen Ausreißer",
      "Spannweite | x_max - x_min | nein",
      "Interquartilsabstand | Q_3 - Q_1 | ja",
      "Häufigkeit",
      "0",
      "50",
      "s^2 = Σ (x_i - x̄)^2 / [unlesbar]",
    ],
  },
  { page: 12, label: "12", layer: RUNNING_HEADER, lines: [] },
];

/** The lines code keeps of each fixture page (the text layer's lines and the slide number gone). */
export const KEPT_LINES: Readonly<Record<number, string[]>> = {
  4: [
    "Streuungsmaße",
    "Wichtigster Kennwert der Streuung: Standardabweichung",
    "- Spannweite",
    "- Interquartilsabstand",
    "- Varianz = mittlere quadrierte Abweich-",
    "ung vom Mittelwert",
    "Median: robust, ca. 50 % der Werte darunter",
  ],
  9: [
    "Maß | Formel | robust gegen Ausreißer",
    "Spannweite | x_max - x_min | nein",
    "Interquartilsabstand | Q_3 - Q_1 | ja",
    "Häufigkeit",
    "0",
    "50",
    "s^2 = Σ (x_i - x̄)^2 / [unlesbar]",
  ],
  12: [],
};

/** A transcriber reply in the pair's format: one TRANSCRIPT block per page („TEXT: -“ for a page
 *  without writing), then SUMMARY — or, with `summary: false`, cut off before it. `label` writes
 *  another PAGE value (a position, a decorated number). */
export function transcriberReply(pages: readonly { page: number; lines: readonly string[] }[], o: { summary?: boolean; label?: (page: number, i: number) => string } = {}): string {
  const blocks = pages.map((p, i) => [
    "===TRANSCRIPT_START===",
    `PAGE: ${o.label ? o.label(p.page, i) : p.page}`,
    p.lines.length ? ["TEXT:", ...p.lines].join("\n") : "TEXT: -",
    "===TRANSCRIPT_END===",
  ].join("\n"));
  const summary = o.summary === false ? [] : ["===SUMMARY_START===", `PAGES: ${pages.length}`, "===SUMMARY_END==="];
  return [...blocks, ...summary].join("\n");
}

/** The reply of the fixture deck, as a flawless transcriber writes it. */
export const GOOD_REPLY = transcriberReply(PICTURE_PAGES);
