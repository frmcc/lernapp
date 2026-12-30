/**
 * Billing status per account. That is ALL `User.plan` means now.
 *
 * It used to be a three-tier system (standard / vip / personal) where the tier
 * also decided which FEATURES you got. That was the wrong shape: the tiers were
 * invented for one family, and every real decision — "give this person
 * chemistry mode", "put that one on the psychology prompts" — is per person,
 * not per tier. Features are now explicit per-user grants (the AppConfig
 * `*Override` columns, edited in /admin), resolved in src/lib/access/access.ts.
 *
 * Migration 20260731170000 froze each tier's grants into those columns before
 * this file stopped reading them, so nobody lost access; `vip` collapsed into
 * `standard` because it was always billed.
 *
 * Safe to import from client components: plain data, no server imports.
 */

export type PlanId = "standard" | "personal";

/** `personal` = usage is metered in the ledger (so the cost view stays honest)
 *  but never deducted, and out-of-credits checks pass. */
export const BILLED: Record<PlanId, boolean> = {
  standard: true,
  personal: false,
};

export const PLAN_LABEL: Record<PlanId, { de: string; en: string }> = {
  standard: { de: "Abgerechnet", en: "Billed" },
  personal: { de: "Kostenfrei", en: "Free" },
};

export const PLAN_IDS: PlanId[] = ["standard", "personal"];

/** Anything unknown (old `vip` rows, bad input) is billed — fail closed. */
export function normalizePlan(plan: string | null | undefined): PlanId {
  return plan === "personal" ? "personal" : "standard";
}

/** The per-user feature grants the admin editor renders, grouped by
 *  src/lib/access/admin-grants.ts › GRANT_SECTIONS. `flag` is the AppConfig column
 *  each toggle writes (Konzept-Lernen on also writes the team engine, `› grantFlagWrite`). */
export const USER_GRANTS: {
  key: "notebookLm" | "chem" | "scribble" | "selfModels" | "subscriptionOnly" | "dailyReading" | "uniPortal" | "concepts";
  flag: "notebookLmOverride" | "chemOverride" | "scribbleOverride" | "modelOverride" | "subscriptionOnlyOverride" | "dailyReadingOverride" | "uniPortalOverride" | "conceptsOverride";
  de: string;
  en: string;
  hint: { de: string; en: string };
}[] = [
  { key: "chem", flag: "chemOverride", de: "Chemie", en: "Chemistry",
    hint: { de: "Formel-Eingabehilfe, Chemie-Zeile der Symbolleiste, Chemie-Darstellung und -Bewertung. Der Nutzer kann Chemie in den Einstellungen selbst an- und abschalten — seine Wahl schlägt diese hier", en: "Formula typing assist, the symbol bar's chemistry row, chemistry rendering and grading. The user can flip chemistry themselves in Settings — their choice beats this one" } },
  { key: "scribble", flag: "scribbleOverride", de: "Scribble", en: "Scribble",
    hint: { de: "Handschriftliche Antworten bei Konzept-Lernen", en: "Handwritten answers in concept learning" } },
  { key: "selfModels", flag: "modelOverride", de: "Eigene Modelle", en: "Own models",
    hint: { de: "Darf Modelle selbst wählen — und pinnt das Konto zugleich auf seine eigene Modellwahl statt auf den Standard", en: "May pick models — and also pins the account to its own choice instead of the default" } },
  { key: "notebookLm", flag: "notebookLmOverride", de: "NotebookLM", en: "NotebookLM",
    hint: { de: "Die Notebook-Knöpfe im Uni-Portal und bei Konzept-Lernen (Team): nach jedem Upload automatisch ein Notebook mit Erklärvideo je Kern-Konzept (eins nach dem anderen), dazu „NotebookLM“ in der Bibliothek (ein Notebook je Vorlesung) und „Video erstellen“ an jedem Konzept. Läuft im NotebookLM-Konto des Betreibers, solange der Nutzer keinen eigenen Dienst eingetragen hat — dort zählt jedes Notebook aufs Notebook-Limit. Der Nutzer kann das Automatische selbst abschalten; seine Knöpfe bleiben", en: "The notebook buttons in the Uni portal and, in concept learning (team): after every upload, automatically one notebook with an explainer video per Kern concept (one after another), plus “NotebookLM” in the library (one notebook per lecture) and “Create video” on any concept. Runs in the operator's NotebookLM account unless the user set up their own service — every notebook there counts against its notebook limit. The user may switch off the automatic part; their buttons stay" } },
  { key: "dailyReading", flag: "dailyReadingOverride", de: "Abendkapitel", en: "Evening chapter",
    hint: { de: "Jeden Abend ein Kapitel aus der eigenen Buch-Bibliothek, ausgewählt aus allen Bewertungen des Tages und als EPUB auf den E-Reader gelegt. Setzt eine indizierte Bibliothek voraus (scripts/index-library.ts) und kostet zwei Abo-Aufrufe pro Abend. Rein persönlich: die Bibliothek ist die Buchsammlung EINER Person — diese Freigabe hat bewusst keine Nutzer-Hälfte", en: "One chapter from the owner's own book library each evening, chosen from all of that day's assessments and delivered to the e-reader as an EPUB. Needs an indexed library (scripts/index-library.ts) and costs two subscription calls per evening. Strictly personal: the library is ONE person's books, so this grant deliberately has no user-facing half" } },
  { key: "uniPortal", flag: "uniPortalOverride", de: "Uni-Portal", en: "Uni portal",
    hint: { de: "Der Uni-Portal-Tab: Stundenplan, Lernmaterial, TraiNex-Mails und Aktuelles der Hochschule, gespiegelt aus dem TraiNex-Campus-System. Der Nutzer hinterlegt seine eigenen TraiNex-Zugangsdaten (verschlüsselt gespeichert); der Server synchronisiert damit. Keine KI-Aufrufe, keine Kosten — die Freigabe entscheidet nur, wer den Tab sieht", en: "The Uni-Portal tab: the university's Stundenplan, learning material, TraiNex mails and news, mirrored from the TraiNex campus system. The user stores their own TraiNex credentials (encrypted); the server syncs with them. No AI calls, no cost — the grant only decides who sees the tab" } },
  { key: "concepts", flag: "conceptsOverride", de: "Konzept-Lernen (v2)", en: "Concept learning (v2)",
    hint: { de: "An: Konzept-Lernen mit dem Agenten-Team — der Upload zerlegt das Material in Fakten mit Folienbeleg; daraus entstehen Karten, Runden, Übungsblatt-Aufgaben und Probeklausuren (docs/concepts.md), abgearbeitet aus einer Warteschlange mit einer Aufrufobergrenze je Lauf. Einschalten stellt das Konto auf die Team-Engine. Aus: das Konto sieht nur „Konzept-Lernen ist noch nicht freigeschaltet“ — das alte Quiz pro Vorlesung (v1) gibt es seit 2026-11-29 nicht mehr", en: "On: concept learning with the agent team — the upload splits the material into facts with slide evidence; from them come cards, rounds, exercise sheet tasks and mock exams (docs/concepts.md), worked off a queue with a call cap per run. Switching it on puts the account on the Team engine. Off: the account sees only “Konzept-Lernen is not switched on yet” — the old one quiz per lecture (v1) is gone since 2026-11-29" } },
  { key: "subscriptionOnly", flag: "subscriptionOnlyOverride", de: "Nur Gemini-Abo (kein API-Fallback)", en: "Gemini subscription only (no API fallback)",
    hint: { de: "Ein Abo-Schritt, den das Gemini-Abo nicht bedienen kann (Kontingent leer, Token abgelaufen, Relay offline, Anhang zu groß), schlägt fehl statt über die bezahlte API zu laufen — es wird nichts berechnet, aber der Lauf bricht ab und muss wiederholt werden. Wirkt nur bei Konten auf der Abo-Freigabeliste und nur für gemini-cli-Modelle; ein bewusst gewähltes API-Modell läuft weiter über die API", en: "A subscription step the Gemini subscription cannot serve (quota gone, token expired, relay offline, attachment too large) FAILS instead of running on the paid API — nothing is billed, but the run aborts and has to be repeated. Only effective for accounts on the subscription allowlist and only for gemini-cli models; a deliberately chosen API model still uses the API" } },
];

/** Didactic prompt profile — sharpens generation for a degree. Per user. */
export const STUDY_PROFILES: { id: string; de: string; en: string }[] = [
  { id: "universal", de: "Universal", en: "Universal" },
  { id: "psych", de: "Psychologie", en: "Psychology" },
];
