// Appearance settings data: per-accent preview dots, swatches and copy for the theme cards.
import type { AppearanceAccent } from "@/lib/ui/appearance";

/**
 * Appearance settings data — per-accent preview/swatch values.
 * These are LITERAL palette values on purpose: the theme cards depict each
 * theme regardless of the active one, and the swatches show every accent's
 * gradient for the CURRENT theme.
 */
export const ACCENT_PREVIEW_DOT: Record<AppearanceAccent, { paper: string; ink: string }> = {
  amber: { paper: "#EF9F1F", ink: "#F2A62E" },
  slate: { paper: "#6E8FB4", ink: "#8BAACC" },
  eucalyptus: { paper: "#619F98", ink: "#80B6B0" },
  heather: { paper: "#9C7EB6", ink: "#AC90C6" },
  graphite: { paper: "#4E4638", ink: "#DED5C3" },
  rose: { paper: "#E2739F", ink: "#EC8FB4" },
  lab: { paper: "#4FA3B2", ink: "#6FB9C6" },
};

export const ACCENT_SWATCH: Record<AppearanceAccent, { paper: [string, string, string]; ink: [string, string, string]; onPaper: string; onInk: string }> = {
  amber: { paper: ["#F7BC5A", "#EF9F1F", "#DE850B"], ink: ["#F9C468", "#F2A62E", "#DE8A0E"], onPaper: "#2A1D07", onInk: "#2A1D07" },
  slate: { paper: ["#97B2D0", "#6E8FB4", "#55779D"], ink: ["#AFC8E2", "#8BAACC", "#6F92B8"], onPaper: "#142638", onInk: "#142638" },
  eucalyptus: { paper: ["#8FC0BA", "#619F98", "#4A8780"], ink: ["#A5D2CD", "#80B6B0", "#649D96"], onPaper: "#0E2421", onInk: "#0E2421" },
  heather: { paper: ["#BBA2CE", "#9C7EB6", "#83659F"], ink: ["#CBB4DD", "#AC90C6", "#9174AB"], onPaper: "#241533", onInk: "#241533" },
  graphite: { paper: ["#6E6455", "#4E4638", "#37312A"], ink: ["#F4EEE1", "#DED5C3", "#C4B8A0"], onPaper: "#F6F3EC", onInk: "#211B12" },
  rose: { paper: ["#F2A9C4", "#E2739F", "#C9537F"], ink: ["#F5BBD1", "#EC8FB4", "#D96D97"], onPaper: "#33101E", onInk: "#33101E" },
  lab: { paper: ["#7FC4CF", "#4FA3B2", "#3A8896"], ink: ["#98D3DC", "#6FB9C6", "#4FA3B2"], onPaper: "#0B2227", onInk: "#0B2227" },
};

/** Accent names and taglines, verbatim from the appearance design handoff (never in the repo); German mirrors the tone. */
export const ACCENT_COPY: Record<AppearanceAccent, { name: string; en: string; de: string }> = {
  amber: { name: "Amber", en: "— the house colour. Lamplight for the last review of the night.", de: "— die Hausfarbe. Lampenlicht für die letzte Wiederholung des Abends." },
  slate: { name: "Slate", en: "— study-hall blue. It steadies attention when the list is long.", de: "— Studiensaal-Blau. Es beruhigt den Blick, wenn die Liste lang ist." },
  eucalyptus: { name: "Eucalyptus", en: "— clinic green, the colour of scrubs and steady hands.", de: "— Klinikgrün, die Farbe von Kitteln und ruhigen Händen." },
  heather: { name: "Heather", en: "— quiet violet from psychology's shelf of the library.", de: "— leises Violett aus dem Psychologie-Regal der Bibliothek." },
  graphite: { name: "Graphite", en: "— no colour at all. Ink, paper, and your own focus.", de: "— gar keine Farbe. Tinte, Papier und dein eigener Fokus." },
  rose: { name: "Rosé", en: "— blush paper, tiny blossoms in the margins. Made for Emma. ♥", de: "— zartrosa Papier, kleine Blüten am Rand. Für Emma gemacht. ♥" },
  lab: { name: "Labor", en: "— cool porcelain, benzene rings in the paper. Chemistry, but make it elegant.", de: "— kühles Porzellan, Benzolringe im Papier. Chemie, aber elegant." },
};
