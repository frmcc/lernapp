"use client";
// ConceptAttach: „Kontrollfragen & Seminar“ under a team lecture's „Überblick“ — the attached files (ConceptAttachList), the upload's
// focus (ConceptAttachSummary) and the form: Kontrollfragen or Seminar, a PDF or Word file from his disk or the module's Uni-Portal
// files, „Anhängen“. Exports ConceptAttach (calls useConceptAttach) and ConceptAttachSection (the section from the hook's result);
// and a module's seminars (owner, 2026-11-05: the upload menu's „Seminar“ and the module card's „Seminare“): ConceptModuleSeminars
// (calls useConceptAttach with the module) and ConceptSeminarSection.
// A control a render took away never leaves the focus on the page body (`concept-attach-view.ts › attachFocusHomes`).

import { useEffect, useRef, type KeyboardEvent } from "react";
import { CloudArrowDownIcon, DocumentArrowUpIcon } from "@heroicons/react/24/outline";
import { ConceptAttachList, ConceptAttachSummary } from "@/components/concepts/ConceptAttachList";
import { useConceptAttach, type AttachHost, type UseConceptAttachResult } from "@/hooks/useConceptAttach";
import { ATTACH_KINDS, attachDay, attachFocusHomes, attachText, type AttachKind, type AttachUniView, type SeminarView } from "@/lib/concepts/concept-attach-view";
import type { LectureSegment } from "@/lib/concepts/library-views";
import { kindLabel } from "@/lib/uni/uni-material-kinds";

/** PDF or Word, as every Konzept-Lernen file (D46); the server reads the bytes and refuses anything else. */
const ATTACH_ACCEPT = ".pdf,.docx";
const NOTE = "text-[12.5px] leading-snug text-ink-600";

const KIND_TEXT: Record<AttachKind, { de: string; en: string; hintDe: string; hintEn: string }> = {
  kontrollfragen: {
    de: "Kontrollfragen", en: "Check questions",
    hintDe: "Was keine Kontrollfrage berührt, rückt in den Hintergrund — deine T1-Themen und der Kern bleiben, wie sie sind. Hintergrund heißt: keine Wiederholung bis kurz vor der Klausur, dann eine kurze Erkennungsrunde (etwa drei bis anderthalb Wochen vorher). Ist die Klausur schon näher oder steht kein Termin fest, kommt der Hintergrund vorher nicht mehr dran.",
    hintEn: "What no check question touches moves to the background — your T1 topics and the core stay as they are. Background means: no review until shortly before the exam, then one short recognition round (about three to one and a half weeks before). If the exam is already closer or has no date yet, the background does not come up again before it.",
  },
  seminar: {
    de: "Seminar", en: "Seminar",
    hintDe: "Was das Seminar fragt und übt, kommt nach vorn. In den Hintergrund rückt nur, was es ausdrücklich als nicht klausurrelevant bezeichnet.",
    hintEn: "What the seminar asks and practises comes first. Only what it explicitly calls not exam-relevant moves to the background.",
  },
};

/** The Kontrollfragen hint of a strict module (owner, 2026-11-11; `AttachFocusView.strict`). */
const STRICT_HINT = {
  de: "Dieses Modul lernt nur Klausurrelevantes: Was keine Kontrollfrage berührt, ruht ganz — auch T1 und Kern, ohne Erkennungsrunde vor der Klausur. Ausschalten kannst du das in der Bibliothek unter „Prüfung & Profil“.",
  en: "This module studies exam-relevant material only: what no check question touches fully rests — T1 and the core too, with no recognition round before the exam. You can switch it off in the library under “Exam & profile”.",
};

/** „{Titel} · {Vorlesung|Seminar|Übung|Sonstiges} · {TT.MM.}“, the day left out when the portal gives none. */
function uniRowText(u: AttachUniView, language: string): string {
  const day = u.day ? attachDay(u.day, language) : "";
  return [u.title, kindLabel(u.kind, language !== "english"), day].filter(Boolean).join(" · ");
}

interface AttachFormProps {
  /** The section's DOM id base. */
  base: string;
  language: string;
  attach: UseConceptAttachResult;
  uniPortal: boolean;
  uniList: AttachUniView[] | undefined;
  /** The kind's radiogroup (a lecture's file); a module's seminar has none. */
  kinds?: boolean;
  /** The line under the kind, null none. */
  hint: string | null;
  /** The submit's words, idle and while it sends. */
  submit: string;
  busy: string;
}

/** The form of a section (a lecture's file or a module's seminar): the kind (a radiogroup: arrow keys move and pick) and its
 *  hint, „Datei wählen (PDF oder Word)“, „Aus dem Uni-Portal“ with the grant (its list read on first opening), the submit
 *  (aria-disabled until a kind and a file are picked, busy while it sends — never `disabled`) and the refusal (an alert). */
function AttachForm({ base, language, attach, uniPortal, uniList, kinds = false, hint, submit, busy }: AttachFormProps) {
  const de = language !== "english"; // German unless the account is English
  const { kind, file, uniDid, uniOpen, uniLoading, sending, formError } = attach;
  const picked = file ? file.name : uniDid ? uniList?.find((u) => u.did === uniDid)?.title ?? null : null;
  const ready = !!kind && (!!file || !!uniDid) && !sending;
  // Arrow keys move between the two kinds and pick (roving focus); a React handler on the group, no document listener.
  const onKindKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = kind ? ATTACH_KINDS.indexOf(kind) : -1;
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = ATTACH_KINDS[(at + step + ATTACH_KINDS.length) % ATTACH_KINDS.length];
    attach.pickKind(next);
    e.currentTarget.querySelector<HTMLElement>(`[data-tap="attach:kind-${next}"]`)?.focus();
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void attach.attach(); }} className="flex flex-col gap-2.5">
      {kinds && <div role="radiogroup" aria-label={de ? "Art der Datei" : "Kind of file"} onKeyDown={onKindKey} className="segmented self-start">
        {ATTACH_KINDS.map((k, i) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            tabIndex={kind === k || (!kind && i === 0) ? 0 : -1}
            data-tap={`attach:kind-${k}`}
            data-active={kind === k || undefined}
            onClick={() => attach.pickKind(k)}
            className="segmented-item whitespace-nowrap"
          >
            {de ? KIND_TEXT[k].de : KIND_TEXT[k].en}
          </button>
        ))}
      </div>}
      {hint && <p className={NOTE}>{hint}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={`${base}-file`}
          type="file"
          accept={ATTACH_ACCEPT}
          data-tap="attach:file"
          className="sr-only peer"
          onChange={(e) => {
            // the pick before the reset: clearing the value clears `files` (and lets the same file be picked again)
            const one = e.target.files?.[0] ?? null;
            e.target.value = "";
            attach.pickFile(one);
          }}
        />
        <label
          htmlFor={`${base}-file`}
          className="btn-secondary btn-sm cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 peer-focus-visible:border-(--focus-ring) peer-focus-visible:shadow-[0_0_0_3px_var(--focus-halo)]"
        >
          <DocumentArrowUpIcon className="w-4 h-4 shrink-0" strokeWidth={1.6} />
          {de ? "Datei wählen (PDF oder Word)" : "Choose a file (PDF or Word)"}
        </label>
        {uniPortal && (
          <button
            type="button"
            data-tap="attach:uni"
            aria-expanded={uniOpen}
            aria-controls={uniOpen ? `${base}-uni` : undefined}
            onClick={() => { void attach.toggleUni(); }}
            className="btn-secondary btn-sm cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
          >
            <CloudArrowDownIcon className="w-4 h-4 shrink-0" strokeWidth={1.6} />
            {de ? "Aus dem Uni-Portal" : "From the Uni-Portal"}
          </button>
        )}
      </div>
      {uniOpen && (
        <div id={`${base}-uni`}>
          {uniLoading ? (
            <p className="text-[13px] text-ink-400 py-1">{de ? "Lädt…" : "Loading…"}</p>
          ) : !uniList ? (
            <p className={NOTE}>{attachText("failedRequest", language)}</p>
          ) : uniList.length === 0 ? (
            <p className={NOTE}>
              {de ? "Im Uni-Portal liegt zu diesem Modul keine PDF- oder Word-Datei." : "The Uni-Portal has no PDF or Word file for this module."}
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {uniList.map((u) => (
                <li key={u.did}>
                  <button
                    type="button"
                    data-tap={`attach:uni-${u.did}`}
                    aria-pressed={uniDid === u.did}
                    onClick={() => attach.pickUni(u.did, u.suggested)}
                    className={`w-full text-left rounded-[12px] border px-3 py-2 text-[12.5px] leading-snug break-words cursor-pointer transition-colors ${
                      uniDid === u.did ? "border-(--accent-border-soft) bg-(--accent-wash-soft) text-ink-900" : "border-(--hairline-card) text-ink-600 hover:bg-paper-2"}`}
                  >
                    {uniRowText(u, language)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {picked && <p className={`${NOTE} break-words`}>{de ? `Gewählt: ${picked}` : `Chosen: ${picked}`}</p>}
      <div className="pt-1">
        <button
          type="submit"
          data-tap="attach:submit"
          aria-disabled={!ready || undefined}
          aria-busy={sending || undefined}
          className={`btn-primary btn-sm whitespace-nowrap ${sending ? "cursor-wait" : ready ? "cursor-pointer" : "cursor-not-allowed opacity-40"}`}
        >
          {sending && <span aria-hidden="true" className="spinner animate-spin shrink-0" />}
          {sending ? busy : submit}
        </button>
      </div>
      {formError && (
        <p data-tap="attach:error" tabIndex={-1} role="alert" className="text-[13px] leading-snug text-(--grade-fail-text) outline-none">{formError}</p>
      )}
    </form>
  );
}

export interface ConceptAttachSectionProps {
  lectureId: string;
  language: string;
  /** `useConceptAttach`'s state and controls. */
  attach: UseConceptAttachResult;
  onSegment: (segment: LectureSegment) => void;
}

/**
 * The section (spec §1): its heading (the last focus home, `attach:heading`); „Lädt…“ before the first read, a failed read
 * with „Nochmal laden“; then, for an upload split into two or three topics, the line that its files count for all of them
 * (the open one in bold); the empty state or one card per attached file, the upload's focus and the form — the kind
 * (a radiogroup: arrow keys move and pick), its hint, „Datei wählen (PDF oder Word)“, „Aus dem Uni-Portal“ with the
 * grant (its list read on first opening, a pick preselects the kind its title suggests), „Anhängen“ (aria-disabled until
 * a kind and a file are picked, busy while it sends — never `disabled`) and the refusal (an alert). At the cap the form
 * gives way to the cap's sentence. A lecture that takes no attachment (404: a rebuilt one): the heading and why.
 */
export function ConceptAttachSection({ lectureId, language, attach, onSegment }: ConceptAttachSectionProps) {
  const de = language !== "english"; // German unless the account is English
  const { loadState, kind, cardError, busyIds, removeArmedId } = attach;
  const view = attach.view && !("scope" in attach.view) ? attach.view : null;
  const base = `concept-attach-${lectureId}`;
  // The focus (the lecture detail's record-and-home pattern, VIS13-1): the `data-tap` key of the control that has it or was just
  // tapped ("" an untagged one), null once it left the section by his hand. A render that took that control away — a mapping's
  // end, „Entfernen“, a sent form — hands the focus to the first of its homes that takes it, so he keeps his place.
  const rootRef = useRef<HTMLElement>(null);
  const focusKey = useRef<string | null>(null);
  useEffect(() => {
    const root = rootRef.current, doc = root?.ownerDocument, active = doc?.activeElement;
    if (!root || !doc || (active && active !== doc.body && active.tagName !== "MAIN")) return;
    for (const key of attachFocusHomes(focusKey.current)) {
      const home = root.querySelector<HTMLElement>(`[data-tap="${CSS.escape(key)}"]`);
      home?.focus({ preventScroll: true });
      if (home && doc.activeElement === home) return; // one that cannot take the focus is passed over
    }
  });
  return (
    <section
      ref={rootRef}
      aria-labelledby={`${base}-heading`}
      className="mt-6 pt-5 border-t border-(--hairline-card)"
      onFocus={(e) => { focusKey.current = e.target.getAttribute("data-tap") ?? ""; }}
      onBlur={(e) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) focusKey.current = null; }}
      // a tap also where a press does not focus its button (Safari)
      onClick={(e) => { const b = (e.target as Element).closest("button"); if (b) focusKey.current = b.getAttribute("data-tap") ?? ""; }}
    >
      <h3 id={`${base}-heading`} data-tap="attach:heading" tabIndex={-1} className="caps-label mb-2 outline-none">
        {de ? "Kontrollfragen & Seminar" : "Check questions & seminar"}
      </h3>
      {loadState === "gone" ? (
        <p className={NOTE}>{attachText("notHere", language)}</p>
      ) : !view ? (
        loadState === "failed" ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <p className={NOTE}>{de ? "Konnte nicht geladen werden." : "Could not be loaded."}</p>
            <button type="button" data-tap="attach:reload" onClick={attach.reload} className="btn-secondary btn-sm cursor-pointer whitespace-nowrap">
              {de ? "Nochmal laden" : "Load again"}
            </button>
          </div>
        ) : (
          <p className="text-[13px] text-ink-400 py-1">{de ? "Lädt…" : "Loading…"}</p>
        )
      ) : (
        <div className="flex flex-col gap-4">
          {view.topics.length >= 2 && (
            // a split upload: its files belong to the upload, so one attached at any topic counts for every topic (owner, 2026-11-05)
            <p className={NOTE}>
              {de ? `Gilt für alle ${view.topics.length} Themen dieser Vorlesung — einmal anhängen reicht: ` : `Counts for all ${view.topics.length} topics of this lecture — attach once: `}
              {view.topics.map((t, i) => (
                <span key={t.id}>
                  {i > 0 && " · "}
                  <span className={t.id === lectureId ? "font-medium text-ink-900" : undefined}>{t.title.trim() || (de ? `Thema ${i + 1}` : `Topic ${i + 1}`)}</span>
                </span>
              ))}
            </p>
          )}
          {view.attachments.length === 0 ? (
            <p className="text-[13px] leading-relaxed text-ink-600">
              {de
                ? "Hast du Kontrollfragen oder Seminarfolien zu dieser Vorlesung? Häng sie an — dann lernst du vor allem, wonach gefragt wird."
                : "Do you have check questions or seminar slides for this lecture? Attach them — then you mainly study what is asked."}
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {view.attachments.map((a) => (
                <ConceptAttachList
                  key={a.id}
                  item={a}
                  language={language}
                  busy={busyIds.includes(a.id)}
                  armed={removeArmedId === a.id}
                  error={cardError?.id === a.id ? cardError.text : null}
                  onFocus={(id, on) => { void attach.setFocus(id, on); }}
                  onRemap={(id) => { void attach.remap(id); }}
                  onRetry={(id) => { void attach.retry(id); }}
                  onRemove={attach.remove}
                />
              ))}
            </div>
          )}
          <ConceptAttachSummary focus={view.focus} exam={view.exam} noExam={view.noExam} language={language} onSegment={onSegment} />
          {view.attachments.length >= view.max ? (
            <p className={NOTE}>{attachText("full", language)}</p>
          ) : (
            <AttachForm
              base={base}
              language={language}
              attach={attach}
              uniPortal={view.uniPortal}
              uniList={view.uni}
              kinds
              hint={kind ? (kind === "kontrollfragen" && view.focus.strict ? (de ? STRICT_HINT.de : STRICT_HINT.en) : de ? KIND_TEXT[kind].hintDe : KIND_TEXT[kind].hintEn) : null}
              submit={de ? "Anhängen" : "Attach"}
              busy={de ? "Wird angehängt …" : "Attaching …"}
            />
          )}
          {/* [owner, 2026-11-17] the lecture's own check questions read again, once per upload (`concept-attach-deck.ts`) */}
          {view.deckOffered && (
            <div className="flex flex-col items-start gap-1.5">
              <button
                type="button"
                data-tap="attach:deck"
                aria-disabled={attach.sending || undefined}
                onClick={() => { if (!attach.sending) void attach.readDeck(); }}
                className={`btn-secondary btn-sm whitespace-nowrap ${attach.sending ? "cursor-wait opacity-60" : "cursor-pointer"}`}
              >
                {de ? "Prüffragen der Folien nachlesen" : "Read the slides' check questions"}
              </button>
              <p className={NOTE}>
                {de
                  ? "Liest die Folien noch einmal und behandelt die Prüffragen des Dozenten — auch Reflexions- und Lernkontrollfragen — wie angehängte Kontrollfragen (drei KI-Aufrufe). Für Vorlesungen, die vor dem neuen Leser hochgeladen wurden."
                  : "Reads the slides once more and treats the lecturer's check questions — reflection and review questions too — like attached check questions (three AI calls). For lectures uploaded before the new reader."}
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export interface ConceptAttachProps {
  /** The open team lecture (its detail's id). */
  lectureId: string;
  language: string;
  /** The library's balance, deck and lecture re-reads (`ConceptLibrary.tsx › TeamLibrary`). */
  host: AttachHost;
  onSegment: (segment: LectureSegment) => void;
}

/** „Kontrollfragen & Seminar“ of one team lecture: ConceptLectureDetail renders it under „Überblick“ when the rows lend a host. */
export function ConceptAttach({ lectureId, language, host, onSegment }: ConceptAttachProps) {
  const attach = useConceptAttach({ lectureId, language, host });
  return <ConceptAttachSection lectureId={lectureId} language={language} attach={attach} onSegment={onSegment} />;
}

export interface ConceptSeminarSectionProps {
  semester: number;
  subjectMain: string;
  language: string;
  /** `useConceptAttach`'s state and controls, with the module. */
  attach: UseConceptAttachResult;
  /** "upload": the upload menu's „Seminar“ (its own heading); "card": inside the module card's „Seminare“ row (none). */
  place: "upload" | "card";
}

/**
 * A module's seminars (owner, 2026-11-05: „not drastically … a good signal on what is important“): „Lädt…“ before the first
 * read, a failed read with „Nochmal laden“; a module without a team lecture says why it waits (still building: so); else
 * what a seminar does, how many of its lectures are still being built (a mapping leaves them out), one card per seminar
 * (ConceptAttachList, the module's words), the foreground of its seminars (ConceptAttachSummary, no background) and the
 * form without a kind: a PDF or Word file or a portal file, „Seminar hochladen“. At the cap the form gives way to the cap's
 * sentence. The engine's refusal (a 409 read): its sentence.
 */
export function ConceptSeminarSection({ semester, subjectMain, language, attach, place }: ConceptSeminarSectionProps) {
  const de = language !== "english"; // German unless the account is English
  const { loadState, cardError, busyIds, removeArmedId } = attach;
  const view: SeminarView | null = attach.view && "scope" in attach.view ? attach.view : null;
  const base = `concept-seminar-${semester}-${subjectMain.replace(/[^\p{L}\p{N}]+/gu, "-")}`;
  // The focus homes: ConceptAttachSection's record-and-home pattern — a mapping's end, „Entfernen“ or a sent form never
  // leaves the focus on the page body.
  const rootRef = useRef<HTMLElement>(null);
  const focusKey = useRef<string | null>(null);
  useEffect(() => {
    const root = rootRef.current, doc = root?.ownerDocument, active = doc?.activeElement;
    if (!root || !doc || (active && active !== doc.body && active.tagName !== "MAIN")) return;
    for (const key of attachFocusHomes(focusKey.current)) {
      const home = root.querySelector<HTMLElement>(`[data-tap="${CSS.escape(key)}"]`);
      home?.focus({ preventScroll: true });
      if (home && doc.activeElement === home) return; // one that cannot take the focus is passed over
    }
  });
  const NOTE_P = "text-[13px] leading-relaxed text-ink-600";
  return (
    <section
      ref={rootRef}
      aria-labelledby={`${base}-heading`}
      className={place === "upload" ? "flex flex-col gap-4" : "flex flex-col gap-4 pt-1"}
      onFocus={(e) => { focusKey.current = e.target.getAttribute("data-tap") ?? ""; }}
      onBlur={(e) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) focusKey.current = null; }}
      onClick={(e) => { const b = (e.target as Element).closest("button"); if (b) focusKey.current = b.getAttribute("data-tap") ?? ""; }}
    >
      <h3 id={`${base}-heading`} data-tap="attach:heading" tabIndex={-1} className={place === "upload" ? "caps-label outline-none" : "sr-only"}>
        {de ? "Seminare dieses Moduls" : "This module's seminars"}
      </h3>
      {loadState === "gone" ? (
        <p className={NOTE}>{attachText("seminarEngine", language)}</p>
      ) : !view ? (
        loadState === "failed" ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <p className={NOTE}>{de ? "Konnte nicht geladen werden." : "Could not be loaded."}</p>
            <button type="button" data-tap="attach:reload" onClick={attach.reload} className="btn-secondary btn-sm cursor-pointer whitespace-nowrap">
              {de ? "Nochmal laden" : "Load again"}
            </button>
          </div>
        ) : (
          <p className="text-[13px] text-ink-400 py-1">{de ? "Lädt…" : "Loading…"}</p>
        )
      ) : (
        <>
          {view.attachments.length === 0 && (
            <p className={NOTE_P}>
              {de
                ? "Ein Seminar übt oft Stoff aus mehreren Vorlesungen und zeigt mit Beispielfragen, wie gut du ihn können sollst. Lade seine Folien hier hoch: Sie gelten für jede Vorlesung des Moduls. Was das Seminar fragt und übt, kommt in deinem Lernplan nach vorn — nichts rückt deswegen in den Hintergrund."
                : "A seminar often practises material from several lectures and shows with example questions how well you should know it. Upload its slides here: they count for every lecture of the module. What the seminar asks and practises comes first in your study plan — nothing moves to the background because of it."}
            </p>
          )}
          {view.lectures === 0 ? (
            <p className={NOTE}>{attachText(view.building > 0 ? "seminarBuilding" : "seminarNoLecture", language)}</p>
          ) : view.building > 0 && (
            <p className={NOTE}>
              {de
                ? `${view.building === 1 ? "Eine Vorlesung wird" : `${view.building} Vorlesungen werden`} noch gebaut — eine Zuordnung jetzt lässt sie aus; ist sie fertig, bietet die Karte „Neu zuordnen“ an.`
                : `${view.building === 1 ? "One lecture is" : `${view.building} lectures are`} still being built — a mapping now leaves it out; once it is done, the card offers “Map again”.`}
            </p>
          )}
          {view.attachments.length > 0 && (
            <div className="flex flex-col gap-3">
              {view.attachments.map((a) => (
                <ConceptAttachList
                  key={a.id}
                  item={a}
                  language={language}
                  scope="module"
                  busy={busyIds.includes(a.id)}
                  armed={removeArmedId === a.id}
                  error={cardError?.id === a.id ? cardError.text : null}
                  onFocus={(id, on) => { void attach.setFocus(id, on); }}
                  onRemap={(id) => { void attach.remap(id); }}
                  onRetry={(id) => { void attach.retry(id); }}
                  onRemove={attach.remove}
                />
              ))}
            </div>
          )}
          <ConceptAttachSummary focus={view.focus} exam={null} noExam={false} language={language} onSegment={() => {}} />
          {view.attachments.length >= view.max ? (
            <p className={NOTE}>{attachText("seminarFull", language)}</p>
          ) : view.lectures > 0 && (
            <AttachForm
              base={base}
              language={language}
              attach={attach}
              uniPortal={view.uniPortal}
              uniList={view.uni}
              hint={null}
              submit={de ? "Seminar hochladen" : "Upload seminar"}
              busy={de ? "Wird hochgeladen …" : "Uploading …"}
            />
          )}
        </>
      )}
    </section>
  );
}

export interface ConceptModuleSeminarsProps {
  semester: number;
  subjectMain: string;
  language: string;
  /** The balance, the deck and the library read anew once a mapping ends (the module card: the desk's library host). */
  host: AttachHost;
  place: "upload" | "card";
}

/** A module's seminars: the upload menu's „Seminar“ and the module card's „Seminare“ render it (one `useConceptAttach` per
 *  mount, here — hooks rule 2). */
export function ConceptModuleSeminars({ semester, subjectMain, language, host, place }: ConceptModuleSeminarsProps) {
  const attach = useConceptAttach({ module: { semester, subjectMain }, language, host });
  return <ConceptSeminarSection semester={semester} subjectMain={subjectMain} language={language} attach={attach} place={place} />;
}
