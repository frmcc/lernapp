"use client";
// ConceptAttachList: one file attached to a team lecture („Kontrollfragen & Seminar“) — its kind and name, the mapping's status, its
// questions with their parts, slides and concepts, the remarks and seminar-only topics, „Fokus an/aus“, „Neu zuordnen“, „Nochmal
// versuchen“ and the armed „Entfernen“ — a module's seminar in the module's words (`scope`). ConceptAttachSummary: the upload's focus — foreground, background, the exam's recognition
// days, the Kern hints. Exports ConceptAttachList and ConceptAttachSummary, both props only (ConceptAttach.tsx renders them).

import { ChevronDownIcon } from "@heroicons/react/24/outline";
import ChemText from "@/components/chem/ChemText";
import { ConceptPageChip } from "@/components/concepts/ConceptCardView";
import { HelpTip } from "@/components/ui/HelpTip";
import {
  attachDay, attachText, type AttachConceptView, type AttachExamView, type AttachFocusView, type AttachItemView, type AttachKind,
  type AttachQuestionView, type AttachSlideView,
} from "@/lib/concepts/concept-attach-view";
import type { LectureSegment } from "@/lib/concepts/library-views";
import { sourceHref } from "@/lib/concepts/runde-results";

const CHOICE = "btn-secondary btn-sm cursor-pointer whitespace-nowrap";
const ROW = "flex flex-wrap items-baseline gap-x-1.5 gap-y-1";

const names = (cs: readonly AttachConceptView[]) => cs.map((c) => c.name).join(", ");
const kindName = (kind: AttachKind, de: boolean) => (kind === "seminar" ? "Seminar" : de ? "Kontrollfragen" : "Check questions");
/** No slide and no concept for the question or any of its parts: no slide of this lecture answers it. */
const unmapped = (q: AttachQuestionView) => !q.slides.length && !q.concepts.length && q.parts.every((p) => !p.slides.length && !p.concepts.length);

/** The slides as page chips (each opens its slide), then „→ {concepts}“. */
function Mapped({ slides, concepts, language }: { slides: readonly AttachSlideView[]; concepts: readonly AttachConceptView[]; language: string }) {
  return (
    <>
      {slides.map((s) => (
        <ConceptPageChip key={`${s.sourceId}:${s.page}`} href={sourceHref({ lectureId: s.lectureId, sourceId: s.sourceId, page: s.page })} page={s.page} language={language} />
      ))}
      {concepts.length > 0 && <span className="min-w-0 text-ink-400">→ {names(concepts)}</span>}
    </>
  );
}

/** „{n}. {Fragentext}“ with its slides and concepts; practice or unmapped said; its parts „a) {Label} — S. 57 → …“. */
function Question({ q, n, de, language, whole }: { q: AttachQuestionView; n: number; de: boolean; language: string; whole: boolean }) {
  return (
    <li className="flex flex-col gap-1">
      <p className={`text-[13px] leading-relaxed text-ink-900 ${ROW}`}>
        <span className="min-w-0"><span className="tnum">{n}.</span> <ChemText inline text={q.text} /></span>
        <Mapped slides={q.slides} concepts={q.concepts} language={language} />
      </p>
      {q.practice ? (
        <p className="text-[12px] leading-snug text-ink-600">{de ? "Nur Übung — kein Fokus" : "Practice only — no focus"}</p>
      ) : unmapped(q) && (
        <p className="text-[12px] leading-snug text-ink-600">
          {whole
            ? (de ? "Keine Vorlesung dieses Moduls behandelt sie." : "No lecture of this module covers it.")
            : de ? "Keine Folie dieser Vorlesung beantwortet sie." : "No slide of this lecture answers it."}
        </p>
      )}
      {q.parts.length > 0 && (
        <ul className="pl-4 flex flex-col gap-1">
          {q.parts.map((p, i) => (
            <li key={`${i}:${p.label}`} className={`text-[12.5px] leading-relaxed text-ink-600 ${ROW}`}>
              <span className="min-w-0">{String.fromCharCode(97 + (i % 26))}) <ChemText inline text={p.label} />{p.slides.length > 0 ? " —" : ""}</span>
              <Mapped slides={p.slides} concepts={p.concepts} language={language} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export interface ConceptAttachListProps {
  item: AttachItemView;
  language: string;
  /** "module": a seminar of the whole module (owner, 2026-11-05) — the module's words; absent: a lecture's file. */
  scope?: "module";
  /** A request of this card is under way: its buttons wait. */
  busy: boolean;
  /** „Entfernen“ was pressed once: the next press removes the file. */
  armed: boolean;
  /** Its last action's refusal, said under its buttons. */
  error: string | null;
  onFocus: (id: string, on: boolean) => void;
  onRemap: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
}

/**
 * One attached file: „{Kontrollfragen|Seminar} · {Datei}“ (the card's focus home, `attach:status:<id>`) with the mapping's
 * status (polite) — queued or running, waiting for free calls, failed with „Nochmal versuchen“ —; once mapped „Fokus aus“ or
 * the guard said (off and the remove's arm say so when another file of the module still acts, `othersOn`), the remap hint,
 * the questions (practice and unmapped ones said), the remarks and the seminar-only topics.
 * „Fokus an/aus“ (aria-pressed) once a mapping exists, „Neu zuordnen“ unless a mapping runs, „Entfernen“ armed first. Buttons
 * are aria-disabled while a request runs, never `disabled`, so a focused one keeps the focus.
 */
export function ConceptAttachList({ item: a, language, scope, busy, armed, error, onFocus, onRemap, onRetry, onRemove }: ConceptAttachListProps) {
  const de = language !== "english"; // German unless the account is English
  const whole = scope === "module"; // a seminar of the whole module
  const open = a.status === "mapping" || a.status === "waiting";
  const mapped = a.status === "ready" || a.questions.length > 0 || a.statements.length > 0 || a.extras.length > 0;
  const who = a.kind === "seminar" ? (de ? "Seminar" : "the seminar") : de ? "Kontrollfragen" : "the check questions";
  const press = (fn: () => void) => () => { if (!busy) fn(); };
  const wait = { "aria-disabled": busy || undefined, "aria-busy": busy || undefined };
  return (
    <article className="rounded-[14px] border border-(--hairline-card) bg-paper-0 p-3.5 sm:p-4">
      <div data-tap={`attach:status:${a.id}`} tabIndex={-1} className="outline-none">
        <p className="text-[13px] font-semibold leading-snug text-ink-900 break-words">{kindName(a.kind, de)} · {a.name}</p>
        <div role="status">
          {open && (
            <p className="mt-1 flex items-start gap-2 text-[12.5px] leading-snug text-ink-600">
              <span aria-hidden="true" className={`mt-[6px] w-[6px] h-[6px] rounded-full shrink-0 ${a.status === "mapping" ? "live-dot" : "bg-ink-600"}`} />
              <span className="min-w-0">{attachText(a.status === "mapping" ? "mapping" : "waiting", language)}</span>
            </p>
          )}
          {a.status === "failed" && <p className="mt-1 text-[12.5px] leading-snug text-(--grade-fail-text)">{attachText("failed", language)}</p>}
        </div>
      </div>
      {mapped && !a.focusOn && <p className="mt-2 text-[12.5px] leading-snug text-ink-600">{attachText(a.othersOn ? "focusOffOthers" : whole ? "seminarFocusOff" : "focusOff", language)}</p>}
      {mapped && a.focusOn && a.guardOff && <p className="mt-2 text-[12.5px] leading-snug text-ink-600">{attachText("guard", language)}</p>}
      {a.remapOffered && !open && (
        <p className="mt-2 text-[12.5px] leading-snug text-ink-600">
          {whole
            ? (de
              ? "Seit der Zuordnung ist eine Vorlesung des Moduls fertig geworden — „Neu zuordnen“ bezieht sie ein, falls das Seminar sie behandelt (zwei KI-Aufrufe)."
              : "A lecture of the module was finished since the mapping — “Map again” includes it in case the seminar covers it (two AI calls).")
            : de
              ? "Seit der Zuordnung kam eine neue Vorlesung dazu — „Neu zuordnen“ sucht auch dort (zwei KI-Aufrufe)."
              : "A newer lecture arrived since the mapping — “Map again” searches it too (two AI calls)."}
        </p>
      )}
      {a.questions.length > 0 && (
        <ol className="mt-3 flex flex-col gap-2.5">
          {a.questions.map((q, i) => <Question key={q.key} q={q} n={i + 1} de={de} language={language} whole={whole} />)}
        </ol>
      )}
      {a.statements.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5">
          {a.statements.map((s) => (
            <li key={s.key} className={`text-[12.5px] leading-relaxed text-ink-600 ${ROW}`}>
              <span className="min-w-0">
                {de
                  ? `Laut ${who} ${s.weight === "plus" ? "wichtig" : "nicht klausurrelevant"}: „`
                  : `${s.weight === "plus" ? "Important" : "Not exam-relevant"} according to ${who}: “`}
                <ChemText inline text={s.quote} />{de ? "“" : "”"}
              </span>
              <Mapped slides={s.slides} concepts={s.concepts} language={language} />
            </li>
          ))}
        </ul>
      )}
      {a.extras.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1">
          {a.extras.map((x, i) => (
            <li key={`${i}:${x.topic}`} className="text-[12.5px] leading-relaxed text-ink-600 break-words">
              {whole
                ? (de ? "Nur im Seminar (in keiner Vorlesung des Moduls): " : "Only in the seminar (in no lecture of the module): ")
                : de ? "Nur im Seminar (auf keiner Folie dieser Vorlesung): " : "Only in the seminar (on no slide of this lecture): "}
              <ChemText inline text={x.topic} />{de ? ` (S. ${x.page})` : ` (p. ${x.page})`}
            </li>
          ))}
        </ul>
      )}
      {a.dropped > 0 && (
        <p className="mt-2 text-[12px] leading-snug text-ink-400 tnum">
          {de
            ? `${a.dropped} ${a.dropped === 1 ? "Eintrag stand" : "Einträge standen"} nicht wörtlich in der Datei und ${a.dropped === 1 ? "wurde" : "wurden"} verworfen.`
            : `${a.dropped} ${a.dropped === 1 ? "entry was" : "entries were"} not verbatim in the file and dropped.`}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {mapped && (
          <button type="button" data-tap={`attach:focus:${a.id}`} aria-pressed={a.focusOn} {...wait} onClick={press(() => onFocus(a.id, !a.focusOn))} className={CHOICE}>
            {a.focusOn ? (de ? "Fokus an" : "Focus on") : (de ? "Fokus aus" : "Focus off")}
          </button>
        )}
        {a.status === "failed" && (
          <button type="button" data-tap={`attach:retry:${a.id}`} {...wait} onClick={press(() => onRetry(a.id))} className={CHOICE}>
            {attachText("retry", language)}
          </button>
        )}
        {!open && (
          <button type="button" data-tap={`attach:remap:${a.id}`} {...wait} onClick={press(() => onRemap(a.id))} className={CHOICE}>
            {de ? "Neu zuordnen" : "Map again"}
          </button>
        )}
        <button
          type="button"
          data-tap={`attach:remove:${a.id}`}
          {...wait}
          onClick={press(() => onRemove(a.id))}
          className={armed
            ? "inline-flex items-center min-h-8 px-3 py-1 rounded-[10px] bg-(--grade-fail-wash) text-(--grade-fail-text) text-xs font-semibold text-left cursor-pointer"
            : "btn-ghost tap-target cursor-pointer whitespace-nowrap"}
        >
          {!armed ? (de ? "Entfernen" : "Remove")
            : a.othersOn
              ? (de ? "Wirklich entfernen? Die anderen angehängten Dateien wirken weiter — Gelerntes bleibt." : "Really remove? The other attached files still apply — what you learned stays.")
              : (de ? "Wirklich entfernen? Dein Plan wird wie vorher — Gelerntes bleibt." : "Really remove? Your plan goes back to how it was — what you learned stays.")}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-[12.5px] leading-snug text-(--grade-fail-text)">{error}</p>}
    </article>
  );
}

export interface ConceptAttachSummaryProps {
  focus: AttachFocusView;
  /** The lecture's next exam (its recognition days), null without one. */
  exam: AttachExamView | null;
  /** No exam and a background: it never comes up again. */
  noExam: boolean;
  language: string;
  /** „Im Reiter Konzepte tauschen“ opens the detail's „Konzepte“. */
  onSegment: (segment: LectureSegment) => void;
}

/**
 * The upload's focus (spec §1 „Summary block“): „Im Fokus“ with how many of its concepts it newly scheduled, „Im Hintergrund“
 * with its names behind a disclosure; what either means is behind its „?“ (HelpTip), with an exam, the first recognition day („ab …“ only with a capacity) — or that no
 * study day is left for a new round (`late`: no capacity line); no exam said; the capacity when the sweeps still waiting for
 * the exam outnumber the recognition days; the Kern concepts no question asks about with at most two that would suit the Kern
 * and „Im Reiter Konzepte tauschen“ — this section writes nothing. Nothing to say: nothing rendered. [owner, 2026-11-11]
 * In a strict module (`focus.strict`: „Nur Kontrollfragen“ or „Nur Folien-Hinweise“) the background reads „Ruht“: no review,
 * no recognition round, T1 and Kern with it — so no exam or capacity line. With the lecture's own signals (`focus.deck`) the
 * section says so, and names what its Lernziele keep (`focus.kept`).
 */
export function ConceptAttachSummary({ focus, exam, noExam, language, onSegment }: ConceptAttachSummaryProps) {
  const de = language !== "english"; // German unless the account is English
  const { fg, bg, lifted, kernWithout, kernSuggest } = focus;
  const strict = !!focus.strict;
  const late = !!exam?.late;
  const over = !strict && !!exam && !late && exam.waiting > exam.capacity;
  const kept = focus.kept ?? [];
  if (!fg.length && !bg.length && !kept.length && !kernWithout.length && !noExam && !over) return null;
  const from = exam && !late && exam.capacity > 0 ? attachDay(exam.sweepFrom, language) : "";
  // no exam: the no-exam line says the rest; late: no study day is left in the recognition days (past, off, sick or 0 minutes)
  // — „neue“: a sweep the night already placed on today (E − 11) is still served
  const when = strict ? (de
    ? "Dieses Modul lernt nur Klausurrelevantes: keine Wiederholung und keine Erkennungsrunde, auch nicht für T1 und Kern."
    : "This module studies exam-relevant material only: no review and no recognition round, not for T1 or the core either.") : de
    ? (late ? "Vor dieser Klausur keine neue Erkennungsrunde mehr: in den Tagen dafür bleibt kein Lerntag."
      : !exam ? "Bis zur Klausur keine Wiederholung."
        // „ab 23.02.“ ends the sentence with the date's own point
        : `Bis zur Klausur keine Wiederholung, dann eine kurze Erkennungsrunde${from ? ` ab ${from}` : "."}`)
    : (late ? "No new recognition round before this exam any more: no study day is left in the days for it."
      : !exam ? "No review until the exam." : `No review until the exam, then one short recognition round${from ? ` from ${from}` : ""}.`);
  const count = (n: number) => (lifted > 0 ? `${n}, ${attachText("lifted", language, lifted)}` : String(n));
  return (
    <section className="flex flex-col gap-2 text-[12.5px] leading-relaxed text-ink-600">
      {focus.deck && (
        <p>
          {de
            ? "Die Lernziele und Prüffragen dieser Folien zählen wie Kontrollfragen („Nur Folien-Hinweise“ ist für das Modul an)."
            : "This deck's own objectives and check questions count like check questions (“Slide cues only” is on for the module)."}
        </p>
      )}
      {fg.length > 0 && (
        <p>
          <span className="font-semibold text-ink-900">{de ? `Im Fokus (${count(fg.length)}): ` : `In focus (${count(fg.length)}): `}</span>
          {names(fg)}
          <HelpTip about={de ? "Im Fokus" : "In focus"} language={language} className="ml-1 align-middle">
            {de
              ? "Sie kommen zuerst dran, bekommen vor der Klausur sicher eine Auffrischung und zählen in der Probeklausur am meisten."
              : "They come first, are sure to get a refresh before the exam and count most in the mock exam."}
          </HelpTip>
        </p>
      )}
      {kept.length > 0 && (
        <p>
          <span className="font-semibold text-ink-900">{de ? `Durch Lernziele gedeckt (${kept.length}): ` : `Covered by objectives (${kept.length}): `}</span>
          {names(kept)}
          {de ? " — bleiben im Plan wie bisher." : " — stay in the plan as before."}
        </p>
      )}
      {bg.length > 0 && (
        // the „?“ stands beside the disclosure, not in its summary: a press on it must not open the names
        <div className="flex items-start gap-1.5">
          <details className="group/bg min-w-0">
            <summary className="list-none [&::-webkit-details-marker]:hidden flex items-center gap-1.5 cursor-pointer hover:text-ink-900">
              <span className="font-semibold text-ink-900">{strict ? (de ? `Ruht (${bg.length})` : `Resting (${bg.length})`) : de ? `Im Hintergrund (${bg.length})` : `In the background (${bg.length})`}</span>
              <ChevronDownIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-400 transition-transform duration-200 group-open/bg:rotate-180" strokeWidth={2} />
            </summary>
            <p className="mt-1 text-ink-900">{names(bg)}</p>
          </details>
          <HelpTip about={strict ? (de ? "Ruht" : "Resting") : de ? "Im Hintergrund" : "In the background"} language={language}>
            {when}
            {strict ? (de ? " In der Bibliothek bleiben sie." : " They stay in the library.")
              : de ? " In der Bibliothek bleiben sie; ihre T1-Fakten bleiben im Plan." : " They stay in the library; their T1 facts stay in the plan."}
          </HelpTip>
        </div>
      )}
      {noExam && !strict && (
        <p>
          {de
            ? "Ohne Klausurtermin kommt der Hintergrund gar nicht mehr dran — trag den Termin unter „Prüfung & Profil“ ein."
            : "Without an exam date the background never comes up again — enter the date under “Exam & profile”."}
        </p>
      )}
      {exam && over && (
        <p className="tnum">
          {de
            ? `Vor der Klausur passen etwa ${exam.capacity} Erkennungsfragen in die Wiederholungstage (${attachDay(exam.sweepFrom, language)}–${attachDay(exam.sweepTo, language)}); in diesem Modul warten ${exam.waiting}. Was nicht passt, fällt weg.`
            : `Before the exam about ${exam.capacity} recognition questions fit into the review days (${attachDay(exam.sweepFrom, language)}–${attachDay(exam.sweepTo, language)}); ${exam.waiting} are waiting in this module. What does not fit is dropped.`}
        </p>
      )}
      {kernWithout.length > 0 && (
        <div className="flex flex-col gap-1">
          <p>
            {focus.deck ? (de ? "Kern ohne Hinweis der Folien: " : "Core without a slide cue: ") : de ? "Kern ohne Kontrollfrage: " : "Core without a check question: "}
            <span className="font-semibold text-ink-900">{names(kernWithout)}</span>
            {strict ? (de ? " — ruht mit." : " — rests too.") : de ? " — bleibt im Kern." : " — stays in the core."}
          </p>
          {kernSuggest.slice(0, 2).map((s) => (
            <p key={s.id} className="tnum">
              {de
                ? `Für den Kern geeignet: ${s.name} (${s.questions} ${s.questions === 1 ? "Kontrollfrage" : "Kontrollfragen"})`
                : `Suited to the core: ${s.name} (${s.questions} ${s.questions === 1 ? "check question" : "check questions"})`}
            </p>
          ))}
          <button type="button" data-tap="attach:kern" onClick={() => onSegment("concepts")} className={`mt-1 self-start ${CHOICE}`}>
            {de ? "Im Reiter Konzepte tauschen" : "Swap in the Concepts tab"}
          </button>
        </div>
      )}
    </section>
  );
}
