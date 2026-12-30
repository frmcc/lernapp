// Kontrollfragen and seminar slides attached to a team lecture, the client's half: the kinds, the view the section reads,
// its refusal and status sentences in both languages, which one a failed request says, when a mapping ended, and its focus
// homes (docs/concepts-team-upload.md › "Kontrollfragen und Seminare"). No React, no DOM, no fetch, no database, no value
// import: the section's client reads it (`src/hooks/useConceptAttach.ts`). The code checks: `concept-attach.ts`; the focus
// plan: `concept-focus-plan.ts`.

import type { MaterialKind } from "@/lib/uni/uni-material-kinds";

/* ── kinds and polling ── */

/** What an attached file holds: the lecturer's Kontrollfragen (the exam's questions, reworded) or the seminar's slides. */
export const ATTACH_KINDS = ["kontrollfragen", "seminar"] as const;
export type AttachKind = (typeof ATTACH_KINDS)[number];
/** The section re-reads its view this often while a mapping is queued, running or waiting for free calls. */
export const ATTACH_POLL_MS = 8000;
/** „Anhängen“ waits this long for its answer (other requests: `runde-sync.ts › RUNDE_REQUEST_TIMEOUT_MS`): a portal file's
 *  fetch may take two TraiNex runs of a login, its archive pages (`trainex.ts › PAGE_TIMEOUT_MS` each) and the download
 *  (`› BINARY_TIMEOUT_MS`), then the page intake. */
export const ATTACH_SEND_TIMEOUT_MS = 600_000;

/* ── the view (`GET /api/concepts/attach`): never the pages, the raw mapping, a solution page, a hash or a run summary ── */

/** A concept as the section names it. */
export interface AttachConceptView { id: string; name: string }
/** A cited slide: its lecture (the first topic lecture of its upload, for the page link), file and page. */
export interface AttachSlideView { lectureId: string; sourceId: string; page: number }
/** A sub-item a), b) … of a question: its label as printed, the slides and concepts it was mapped to. */
export interface AttachPartView { label: string; slides: AttachSlideView[]; concepts: AttachConceptView[] }
/** One verified question (K1… in reading order): practice gives no focus; no slide and no concept = unmapped. */
export interface AttachQuestionView {
  key: string; text: string; page: number; practice: boolean;
  slides: AttachSlideView[]; concepts: AttachConceptView[]; parts: AttachPartView[];
}
/** A remark of the file on what counts (S1…): `plus` raises, `minus` lowers — code's reading of the quote, never a model's. */
export interface AttachStatementView {
  key: string; quote: string; page: number; weight: "plus" | "minus"; slides: AttachSlideView[]; concepts: AttachConceptView[];
}
/** A seminar topic no slide of the lecture covers. */
export interface AttachExtraView { topic: string; page: number }
/** The state of an attachment's current mapping: its own ready, a run queued or running, parked for calls, or failed. */
export type AttachStatus = "mapping" | "waiting" | "ready" | "failed";
/** One attached file. `remapOffered`: a newer team upload of the module exists that the mapping did not see. `guardOff`:
 *  a Kontrollfragen file none of whose questions hit this lecture — nothing goes to the background. `othersOn`: another
 *  file of the module is on and mapped — its focus acts on without this one. */
export interface AttachItemView {
  /** `deck`: read from the lecture's own slides („Prüffragen der Folien nachlesen“), no file; set only then. */
  deck?: true;
  id: string; kind: AttachKind; name: string; status: AttachStatus; focusOn: boolean; remapOffered: boolean; guardOff: boolean; othersOn: boolean;
  questions: AttachQuestionView[]; statements: AttachStatementView[]; extras: AttachExtraView[]; dropped: number;
}
/** The module's focus as the lecture shows it: foreground and background names, how many foreground concepts the focus newly
 *  scheduled (`lifted`: those with a lifted or added row, never more than the foreground), the Kern concepts no question asks
 *  about, and at most two concepts that would suit the Kern (each with how many questions or parts name it). `strict`: the
 *  module is on a strict switch (owner, 2026-11-11; set only then) — its background rests fully, T1 and Kern with it, and
 *  `kernWithout` names the Kern concepts that rest. `deck`: the lecture's own Lernziele and Prüffragen act („Nur
 *  Folien-Hinweise“; set only then) — `fg` holds what its Prüffragen name too, `kept` what its Lernziele keep as it is. */
export interface AttachFocusView {
  strict?: true; deck?: true; kept?: AttachConceptView[];
  fg: AttachConceptView[]; bg: AttachConceptView[]; lifted: number;
  kernWithout: AttachConceptView[]; kernSuggest: (AttachConceptView & { questions: number })[];
}
/** The module's next exam: the background's recognition days (dates, YYYY-MM-DD, from the first study day), how many sweeps fit
 *  and how many rows still wait for one; `late`: no study day is left in them (the dates "", the capacity 0). */
export interface AttachExamView { sweepFrom: string; sweepTo: string; capacity: number; waiting: number; late: boolean }
/** A PDF or Word file of the module in the Uni-Portal, with the kind its title suggests. */
export interface AttachUniView { did: string; title: string; kind: MaterialKind; day: string | null; suggested: AttachKind }
/** One topic lecture of the upload (the open one too): a file attached at any of them counts for all (owner, 2026-11-05). */
export interface AttachTopicView { id: string; title: string }
/** The section of one lecture. `pollMs` is set while any mapping is open; `max` is the attachment cap of a lecture; `topics`
 *  the upload's topic lectures, oldest first (two or three: the section says the files count for all of them). */
export interface AttachView {
  /** „Prüffragen der Folien nachlesen“ is offered: the upload has no deck row yet and room for one (owner, 2026-11-17). */
  deckOffered?: true;
  lectureId: string; uniPortal: boolean; pollMs: number | null; max: number; topics: AttachTopicView[];
  attachments: AttachItemView[]; focus: AttachFocusView; exam: AttachExamView | null; noExam: boolean;
  uni?: AttachUniView[];
}
/** The seminars of one module (`GET /api/concepts/seminar`, owner 2026-11-05): no lecture, no topics, no background, no exam
 *  line; `max` the cap of a module (`concept-attach.ts › ATTACH_PER_MODULE_MAX`), `lectures` its ready team lectures (none:
 *  nothing to map onto yet), `building` those still being built (a mapping now leaves them out). */
export interface SeminarView {
  scope: "module"; semester: number; subjectMain: string; uniPortal: boolean; pollMs: number | null; max: number;
  lectures: number; building: number; attachments: AttachItemView[]; focus: AttachFocusView; uni?: AttachUniView[];
}

/* ── stale sections ── */

/** The mounted sections' reloads (`src/hooks/useConceptAttach.ts`), called when the server changed what they say without a
 *  request of their own: a module's study scope was switched (`src/hooks/useConceptProfiles.ts`). */
const staleListeners = new Set<() => void>();
/** A mounted section lends its reload; the answer takes it back. */
export function onAttachStale(reload: () => void): () => void {
  staleListeners.add(reload);
  return () => { staleListeners.delete(reload); };
}
/** Every mounted section reads its view anew. */
export function attachStale(): void {
  for (const reload of [...staleListeners]) reload();
}

/* ── sentences ── */

/** One sentence in both UI languages. */
export interface AttachText { readonly de: string; readonly en: string }

/**
 * The section's refusal and status sentences. The refusals answer `POST /api/concepts/attach` (status in the key's comment);
 * a file the page intake refuses answers with the shared `concept-error-text.ts › SOURCE_REFUSAL_TEXT` instead. The
 * numbers restate `concept-attach.ts › ATTACH_PER_UPLOAD_MAX`, `› ATTACH_FILE_MAX_BYTES` and `› ATTACH_PAGES_MAX`
 * (suite conceptattach pins them equal). `{k}` is filled by `attachText`.
 */
export const ATTACH_TEXT = {
  /** 400 */ form: { de: "Wähle Kontrollfragen oder Seminar und eine Datei.", en: "Choose check questions or seminar, and a file." },
  /** 409 */ notTeam: { de: "Anhängen geht nur bei Vorlesungen aus Konzept-Lernen.", en: "Attaching works only for lectures from Konzept-Lernen." },
  /** 409 */ building: {
    de: "Die Vorlesung wird noch gebaut — häng die Datei an, wenn sie fertig ist.",
    en: "The lecture is still being built — attach the file once it is done.",
  },
  /** 409 */ full: { de: "An einer Vorlesung hängen höchstens 4 Dateien.", en: "A lecture holds at most 4 attached files." },
  /** 403 */ uniGrant: { de: "Das Uni-Portal ist für dein Konto nicht freigeschaltet.", en: "The Uni-Portal is not enabled for your account." },
  /** 404 */ uniGone: { de: "Diese Datei gibt es im Uni-Portal nicht (mehr).", en: "This file is not (or no longer) in the Uni-Portal." },
  /** 502 */ uniDown: {
    de: "Das Uni-Portal ist gerade nicht erreichbar — versuch es gleich noch einmal.",
    en: "The Uni-Portal cannot be reached right now — try again in a moment.",
  },
  /** 413 */ tooLarge: { de: "Höchstens 25 MB.", en: "At most 25 MB." },
  /** 415 */ format: { de: "Nur PDF oder Word (.docx).", en: "Only PDF or Word (.docx)." },
  /** 413 */ pages: { de: "Zu viele Seiten: höchstens 40.", en: "Too many pages: at most 40." },
  /** 422 */ lecture: {
    de: "Das ist die Vorlesung selbst — häng Kontrollfragen oder Seminarfolien an.",
    en: "This is the lecture itself — attach check questions or seminar slides.",
  },
  /** 409 */ duplicate: { de: "Diese Datei hängt schon an dieser Vorlesung.", en: "This file is already attached to this lecture." },
  // „Prüffragen der Folien nachlesen“ (owner, 2026-11-17; `concept-attach-deck.ts`)
  /** 409 */ deckDuplicate: {
    de: "Die Prüffragen dieser Folien sind schon gelesen — „Neu zuordnen“ ordnet sie neu zu; zum erneuten Lesen erst „Entfernen“.",
    en: "This deck's check questions were read already — “Map again” maps them anew; to read them again, remove them first.",
  },
  /** 409 */ deckNoPages: { de: "Diese Vorlesung hat keine Seite mit Text.", en: "This lecture has no page with text." },
  mapping: { de: "Ordne die Fragen den Folien zu …", en: "Mapping the questions to the slides …" },
  waiting: { de: "Wartet auf freie Abo-Aufrufe …", en: "Waiting for free subscription calls …" },
  failed: { de: "Zuordnung fehlgeschlagen — an deinem Lernplan hat sich nichts geändert.", en: "Mapping failed — your study plan did not change." },
  retry: { de: "Nochmal versuchen", en: "Try again" },
  guard: {
    de: "Keine Kontrollfrage trifft eine Folie dieser Vorlesung — nichts rückt in den Hintergrund.",
    en: "No check question hits a slide of this lecture — nothing moves to the background.",
  },
  focusOff: {
    de: "Fokus aus — du lernst diese Vorlesung wieder wie vorher; was du in der Zwischenzeit gelernt hast, bleibt in deinen Wiederholungen.",
    en: "Focus off — you study this lecture as before; what you learned in the meantime stays in your reviews.",
  },
  // focus off while another file of the module still acts (`AttachItemView.othersOn`)
  focusOffOthers: {
    de: "Fokus dieser Datei aus — die anderen angehängten Dateien wirken weiter.",
    en: "Focus of this file off — the other attached files still apply.",
  },
  lifted: { de: "davon {k} neu eingeplant", en: "{k} newly scheduled" },
  // the section's own words for an answer that is no sentence for him (`attachRefusalText`)
  notSent: { de: "Nicht gesendet — nochmal versuchen", en: "Not sent — try again" },
  engine: { de: "Kontrollfragen gibt es nur mit der Team-Engine.", en: "Check questions need the team engine." },
  state: { de: "Gerade nicht möglich — neu geladen.", en: "Not possible right now — reloaded." },
  gone: { de: "Nicht mehr da — neu geladen.", en: "No longer there — reloaded." },
  failedRequest: { de: "Das hat nicht geklappt — bitte versuche es nochmal.", en: "That didn't work — please try again." },
  // a seminar of the whole module (owner, 2026-11-05; `POST /api/concepts/seminar`, status in the comment); `seminarFull`
  // restates `concept-attach.ts › ATTACH_PER_MODULE_MAX`
  /** 400 */ seminarForm: { de: "Wähle ein Modul und eine Datei.", en: "Choose a module and a file." },
  /** 409 */ seminarNoLecture: {
    de: "In diesem Modul gibt es noch keine Vorlesung aus Konzept-Lernen — lade zuerst eine Vorlesung hoch, dann ordnet sich das Seminar ihr zu.",
    en: "This module has no Konzept-Lernen lecture yet — upload a lecture first, then the seminar maps onto it.",
  },
  /** 409 */ seminarBuilding: {
    de: "Die Vorlesungen dieses Moduls werden noch gebaut — lade das Seminar hoch, sobald eine fertig ist.",
    en: "This module's lectures are still being built — upload the seminar once one is done.",
  },
  /** 409 */ seminarFull: { de: "Ein Modul hat höchstens 16 Seminare.", en: "A module holds at most 16 seminars." },
  /** 422 */ seminarLecture: {
    de: "Das ist eine Vorlesung dieses Moduls — lade hier die Folien des Seminars hoch.",
    en: "This is one of the module's lectures — upload the seminar's slides here.",
  },
  /** 409 */ seminarDuplicate: { de: "Dieses Seminar ist für das Modul schon hochgeladen.", en: "This seminar is already uploaded for the module." },
  seminarEngine: { de: "Seminare gibt es nur mit der Team-Engine.", en: "Seminars need the team engine." },
  seminarFocusOff: {
    de: "Fokus aus — du lernst das Modul wieder wie vorher; was du in der Zwischenzeit gelernt hast, bleibt in deinen Wiederholungen.",
    en: "Focus off — you study the module as before; what you learned in the meantime stays in your reviews.",
  },
  // the section of a lecture that takes no attachment (GET 404: a rebuilt lecture, an exercise sheet)
  notHere: {
    de: "Hier lässt sich nichts anhängen — Kontrollfragen und Seminare hängen nur an Vorlesungen, die du mit Konzept-Lernen hochgeladen hast (nicht an nachgebauten).",
    en: "Nothing can be attached here — check questions and seminars attach only to lectures you uploaded with Konzept-Lernen (not to rebuilt ones).",
  },
} as const satisfies Record<string, AttachText>;
export type AttachTextKey = keyof typeof ATTACH_TEXT;

/** A sentence of `ATTACH_TEXT` in `language` (English for "english", German for any other), `{k}` filled. */
export function attachText(key: AttachTextKey, language: string, k?: number): string {
  const t: AttachText = ATTACH_TEXT[key];
  const s = language === "english" ? t.en : t.de;
  return k === undefined ? s : s.replaceAll("{k}", String(k));
}

/** Every sentence of `ATTACH_TEXT` in both languages: a refusal the server worded for him. */
const SENTENCES: ReadonlySet<string> = new Set(Object.values(ATTACH_TEXT).flatMap((t: AttachText) => [t.de, t.en]));

/**
 * What the section says to a refused or lost request (`POST /api/concepts/attach`, `PATCH` / `DELETE
 * /api/concepts/attach/<id>`): no reply at all (status 0) `notSent`; 409 „engine“ `engine`, 409 „state“ (a re-map while a
 * mapping is open, a retry with nothing failed) `state`; a 404 that is no sentence (the lecture or the file is gone) `gone`;
 * the server's own sentence where it is one of `ATTACH_TEXT` or a 422 (the page intake's shared
 * `concept-error-text.ts › SOURCE_REFUSAL_TEXT`); anything else (401, 403 of the grant, 400 of a malformed id, a 5xx)
 * `failedRequest`. The callers read the view anew after `state` and `gone`.
 */
export function attachRefusalText(status: number, error: string | null, language: string): string {
  const own = typeof error === "string" && SENTENCES.has(error);
  const key: AttachTextKey | null = status === 0 ? "notSent"
    : status === 409 && error === "engine" ? "engine"
      : status === 409 && error === "state" ? "state"
        : status === 404 && !own ? "gone" : null;
  if (key) return attachText(key, language);
  return error && (own || status === 422) ? error : attachText("failedRequest", language);
}

/** A "YYYY-MM-DD" day as the section writes it: „23.02.“ in German, "23/02" in English ("" for anything else). */
export function attachDay(day: string, language: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return "";
  return language === "english" ? `${m[2]}/${m[1]}` : `${m[2]}.${m[1]}.`;
}

/** A mapping ended since the last view: an attachment `before` showed queued, running or waiting is now ready or failed —
 *  the plan may have changed (the section then reads the balance, the lecture and the deck anew). A new or gone one is none. */
export function attachEnded(before: ReadonlyMap<string, AttachStatus>, next: readonly Pick<AttachItemView, "id" | "status">[]): boolean {
  return next.some((a) => (a.status === "ready" || a.status === "failed") && (before.get(a.id) === "mapping" || before.get(a.id) === "waiting"));
}

/* ── focus homes ── */

/**
 * Where the focus goes when the section renders without the control that had it — a run's end, „Entfernen“, a refusal
 * (the record-and-home pattern of `library-sync.ts › sheetFocusHomes`). `lost` is that control's `data-tap` key: the
 * section's own are `attach:<control>` and, for one attachment's, `attach:<control>:<id>`; null or another section's key:
 * nowhere. Best first: the control itself, its attachment's status line (`attach:status:<id>`), the section's heading.
 */
export function attachFocusHomes(lost: string | null): string[] {
  if (lost === null || !lost.startsWith("attach:")) return [];
  const parts = lost.split(":");
  const own = parts.length >= 3 && parts[2] ? [lost, `attach:status:${parts.slice(2).join(":")}`] : [lost];
  return [...new Set([...own, "attach:heading"])];
}
