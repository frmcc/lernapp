// dev · Konzept-Lernen team walkthrough (P16): its decks — a 12-page statistics lecture, a 4-page follow-up and an Übungsblatt with its Musterlösung (pdf-lib)
/**
 * The walk's PDFs, built with pdf-lib's standard Helvetica (WinAnsi text only: no Σ, √ or x-bar glyph —
 * the formulas are written out in words), so the intake reads every page's text layer. Statistics only
 * (root rule 12). The fixture's replies (`tests/fixtures/concept-team-replies.json`) quote these lines as
 * anchors and as template needles, so a changed line changes the fixture with it: `slideLine` reads them.
 */
import { PDFDocument, StandardFonts } from "pdf-lib";

export interface Slide { title: string; lines: string[] }

/** VL 1 „Lage- und Streuungsmaße“: a title page, ten content pages, the literature. */
export const VL1: readonly Slide[] = [
  { title: "Statistik I", lines: ["Vorlesung 1: Lage- und Streuungsmaße", "Wintersemester, Woche 1"] },
  { title: "Arithmetisches Mittel", lines: [
    "Das arithmetische Mittel ist die Summe aller Messwerte geteilt durch ihre Anzahl.",
    "Es nutzt die Information aller Werte einer Stichprobe.",
    "Einzelne Ausreißer verschieben das arithmetische Mittel deutlich.",
  ] },
  { title: "Median", lines: [
    "Der Median ist der mittlere Wert der der Größe nach geordneten Messwerte.",
    "Bei einer geraden Anzahl mittelt man die beiden mittleren Werte.",
    "Der Median ist robust gegenüber Ausreißern.",
  ] },
  { title: "Modus", lines: [
    "Der Modus ist der häufigste Wert einer Verteilung.",
    "Er ist das einzige Lagemaß für nominalskalierte Daten.",
  ] },
  { title: "Varianz", lines: [
    "Die Varianz ist die mittlere quadrierte Abweichung der Messwerte vom Mittelwert.",
    "Große Abweichungen gehen durch das Quadrieren stärker ein als kleine.",
  ] },
  { title: "Standardabweichung", lines: [
    "Die Standardabweichung ist die Wurzel aus der Varianz.",
    "Die Standardabweichung hat dieselbe Einheit wie die ursprünglichen Messwerte selbst.",
  ] },
  { title: "Spannweite", lines: [
    "Die Spannweite ist die Differenz zwischen dem größten und dem kleinsten Messwert.",
    "Einzelne Ausreißer verändern die Spannweite stark.",
  ] },
  { title: "Interquartilsabstand", lines: [
    "Der Interquartilsabstand ist die Differenz zwischen drittem und erstem Quartil.",
    "Er umfasst die mittleren 50 Prozent der geordneten Messwerte.",
  ] },
  { title: "Varianz berechnen", lines: [
    "Man berechnet die Varianz, wenn man die Streuung metrischer Messwerte beschreiben will.",
    "Formel: Varianz = Summe der quadrierten Abweichungen vom Mittelwert / Anzahl n",
    "Schritt 1: Berechne den Mittelwert der Messwerte.",
    "Schritt 2: Bilde für jeden Messwert die Abweichung vom Mittelwert.",
    "Schritt 3: Quadriere jede Abweichung und bilde die Summe der Quadrate.",
    "Schritt 4: Teile die Summe der Quadrate durch die Anzahl der Messwerte.",
  ] },
  { title: "Beispielrechnung", lines: [
    "Messwerte: 2, 4 und 6.",
    "Mittelwert: (2 + 4 + 6) / 3 = 4.",
    "Quadrierte Abweichungen: 4, 0 und 4; ihre Summe ist 8.",
    "Varianz: 8 / 3 = 2,67 (gerundet).",
  ] },
  { title: "z-Werte", lines: [
    "Ein z-Wert gibt an, um wie viele Standardabweichungen ein Wert vom Mittelwert abweicht.",
    "Man zieht vom Wert den Mittelwert ab und teilt durch die Standardabweichung.",
  ] },
  { title: "Literatur", lines: ["Bortz und Schuster (2010): Statistik für Human- und Sozialwissenschaftler."] },
];

/** VL 2 „Streuung und Normalverteilung“: four pages; page 2 repeats the Standardabweichung of VL 1. */
export const VL2: readonly Slide[] = [
  { title: "Statistik I", lines: ["Vorlesung 2: Streuung und Normalverteilung", "Wintersemester, Woche 1"] },
  { title: "Standardabweichung", lines: [
    "Wiederholung: Die Standardabweichung ist die Wurzel aus der Varianz.",
    "Die Standardabweichung beschreibt die typische Entfernung der Messwerte vom Mittelwert.",
  ] },
  { title: "Normalverteilung", lines: [
    "In einer Normalverteilung liegen etwa 68 Prozent der Werte innerhalb einer Standardabweichung.",
    "Innerhalb von zwei Standardabweichungen liegen dort etwa 95 Prozent der Werte.",
  ] },
  { title: "Literatur", lines: ["Bortz und Schuster (2010): Statistik für Human- und Sozialwissenschaftler, Kapitel 2."] },
];

/** Übungsblatt 1: two independent tasks on the variance procedure of VL 1 (no key of one printed in the other). */
export const SHEET: readonly Slide[] = [
  { title: "Übungsblatt 1", lines: [
    "Aufgabe 1: Berechnen Sie die Varianz der Messwerte 1, 2 und 6.",
    "Aufgabe 2: Berechnen Sie die Varianz der Messwerte 2, 4 und 9.",
    "Runden Sie jeweils auf zwei Nachkommastellen.",
  ] },
];

/** Its Musterlösung, one page per task: every step with its number, the final value printed as cited. */
export const SOLUTION: readonly Slide[] = [
  { title: "Musterlösung zu Aufgabe 1", lines: [
    "Mittelwert: (1 + 2 + 6) / 3 = 3.",
    "Abweichungen vom Mittelwert: -2, -1 und 3.",
    "Quadrierte Abweichungen: 4, 1 und 9; Summe der Quadrate 14.",
    "Varianz: 14 / 3 = 4,67.",
    "Man quadriert die Abweichungen, damit sich positive und negative Abweichungen nicht aufheben.",
  ] },
  { title: "Musterlösung zu Aufgabe 2", lines: [
    "Mittelwert: (2 + 4 + 9) / 3 = 5.",
    "Abweichungen vom Mittelwert: -3, -1 und 4.",
    "Quadrierte Abweichungen: 9, 1 und 16; Summe der Quadrate 26.",
    "Varianz: 26 / 3 = 8,67.",
  ] },
];

/** Line `i` of the slide titled `title` in `deck` (throws on a typo, so a fixture never quotes a missing line). */
export function slideLine(deck: readonly Slide[], title: string, i: number): string {
  const line = deck.find((s) => s.title === title)?.lines[i];
  if (line === undefined) throw new Error(`walkthrough deck: no line ${i} on „${title}“`);
  return line;
}

/** A PDF of the slides: one 960 × 540 page each, the title at 30 pt, each line at 18 pt (≤ 6 lines of ≤ 90 characters). */
export async function deckPdf(slides: readonly Slide[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const s of slides) {
    const page = doc.addPage([960, 540]);
    page.drawText(s.title, { x: 60, y: 470, size: 30, font });
    s.lines.forEach((l, i) => page.drawText(l, { x: 60, y: 400 - 40 * i, size: 18, font }));
  }
  return doc.save();
}
