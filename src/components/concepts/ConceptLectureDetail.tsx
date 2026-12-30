"use client";
// ConceptLectureDetail: one lecture's lazy detail in the team library — Überblick (the lecturer's objectives and check questions,
// argument, exam hints, coverage, what he studies, the Kern line, number conflicts), Konzepte (typed cards), Fakten (by concept) and
// Abbildungen (figure and picture facts to confirm, only while `CONCEPT_POLICY.pictureTaps.on`); under „Überblick“, given a host,
// „Kontrollfragen & Seminar“ (ConceptAttach);
// given `videos`, a T1 concept's NotebookLM video on its card.
// A tap never leaves the focus on the page body: it goes to a home in the detail (`library-sync.ts › detailFocusHomes`).

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { ArrowTopRightOnSquareIcon, ChevronDownIcon, PhotoIcon } from "@heroicons/react/24/outline";
import ChemText from "@/components/chem/ChemText";
import { ConceptAttach } from "@/components/concepts/ConceptAttach";
import { ConceptCardView, ConceptPageChip, ConceptVeilNote } from "@/components/concepts/ConceptCardView";
import { ConceptFactList } from "@/components/concepts/ConceptFactList";
import { ARGUMENT_STEP_LABEL, label } from "@/lib/concepts/concept-labels";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { detailFocusHomes } from "@/lib/concepts/library-sync";
import { sourceHref } from "@/lib/concepts/runde-results";
import type { ConceptImagesHost } from "@/lib/concepts/concept-image-contract";
import type { ConceptNotebookView, VideoPlayerHost } from "@/lib/concepts/concept-notebook-contract";
import type { TeamStudiedView } from "@/lib/concepts/concept-team-contract";
import type { FactView, LectureDetailView, LecturerGoalView, LectureSegment, TrackingRequest } from "@/lib/concepts/library-views";
import type { ConflictTapView, SourceRef } from "@/lib/concepts/study-views";
import type { AttachHost } from "@/hooks/useConceptAttach";

const VEIL = "blur-[6px] select-none";
const CHOICE = "btn-secondary btn-sm cursor-pointer whitespace-nowrap";
const SLIDE_LINK = "btn-link tap-target inline-flex items-center gap-1 text-[12px]";

const SEGMENTS: { key: LectureSegment; de: string; en: string }[] = [
  { key: "overview", de: "Überblick", en: "Overview" },
  { key: "concepts", de: "Konzepte", en: "Concepts" },
  { key: "facts", de: "Fakten", en: "Facts" },
  { key: "figures", de: "Abbildungen", en: "Figures" },
];

function SlideLink({ href, de }: { href: string; de: boolean }) {
  return (
    <a href={href} target="_blank" rel="noopener" className={SLIDE_LINK}>
      {de ? "Folie öffnen" : "Open slide"}
      <ArrowTopRightOnSquareIcon className="w-3 h-3" strokeWidth={2} />
    </a>
  );
}

/** A number conflict of his upload („Welche Angabe gilt?“): each side with its page and verbatim anchor — a slide of another
 *  lecture named („VL 3 · S. 2“; a fact a merge moved in by its own lecture, VIS15-4, whose file its „Folie öffnen“ opens:
 *  the source route looks a source up under the lecture in the link, bug sweep #91) —, side by side from sm up; his choice keeps
 *  that side (`conflict_keep`) and retires its partners. A lone side (its partner already decided) asks whether it holds.
 *  Withheld from teaching until then, so its words show unveiled. */
function ConflictBox({ group, lectureId, de, onTrack }: { group: ConflictTapView; lectureId: string; de: boolean; onTrack: (req: TrackingRequest) => void }) {
  const pair = group.sides.length >= 2;
  return (
    <section className="rounded-[14px] border border-(--grade-fail-border) p-3.5 sm:p-4">
      <p className="text-[13px] font-semibold leading-snug text-ink-900">
        {pair
          ? (de ? "Welche Angabe gilt?" : "Which statement holds?")
          : (de ? "Diese Angabe widersprach einer anderen Folie — gilt sie?" : "This statement contradicted another slide — does it hold?")}
      </p>
      {group.subject.trim() && <p className="mt-0.5 text-[12px] text-ink-400">{group.subject}</p>}
      <div className={`mt-3 grid gap-2.5 ${pair ? "sm:grid-cols-2" : ""}`}>
        {group.sides.map((s) => (
          <div key={s.factId} className="min-w-0 rounded-[12px] border border-(--hairline-card) bg-paper-0 p-3 flex flex-col gap-2.5">
            <p className="text-[13px] leading-relaxed text-ink-900 break-words">
              {(s.slideLectureId ?? s.lectureId) !== lectureId && <span className="text-ink-400">{de ? `VL ${s.lectureNo} · ` : `Lecture ${s.lectureNo} · `}</span>}
              {de ? `S. ${s.page}: „` : `p. ${s.page}: “`}<ChemText inline text={s.anchor} />{de ? "“" : "”"}
            </p>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
              <SlideLink href={sourceHref({ lectureId: s.slideLectureId ?? s.lectureId, sourceId: s.sourceId, page: s.page })} de={de} />
              <button type="button" data-tap={`keep:${s.factId}`} onClick={() => onTrack({ target: "fact", id: s.factId, action: "conflict_keep" })} className={CHOICE}>
                {pair ? (de ? "Diese gilt" : "This one holds") : (de ? "Gilt" : "It holds")}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** „{title}: {t1} T1 · {t2} T2 · {s} von {u} Einheiten mit gelerntem Fakt“ — what he studies, never what the slides cover. */
function studiedTopicLine(t: TeamStudiedView["topics"][number], de: boolean): string {
  return de
    ? `${t.title}: ${t.t1} T1 · ${t.t2} T2 · ${t.studiedUnits} von ${t.units} ${t.units === 1 ? "Einheit" : "Einheiten"} mit gelerntem Fakt`
    : `${t.title}: ${t.t1} T1 · ${t.t2} T2 · ${t.studiedUnits} of ${t.units} ${t.units === 1 ? "unit" : "units"} with a studied fact`;
}

/** „{v} Fakten geprüft · {d} verworfen · {t} Seiten ohne Text“, a zero part after the first left out. */
function coverageLine(c: LectureDetailView["coverage"], de: boolean): string {
  const parts = de
    ? [`${c.verifiedFacts} ${c.verifiedFacts === 1 ? "Fakt" : "Fakten"} geprüft`, c.droppedFacts > 0 ? `${c.droppedFacts} verworfen` : "",
      c.textlessPages > 0 ? `${c.textlessPages} ${c.textlessPages === 1 ? "Seite" : "Seiten"} ohne Text` : ""]
    : [`${c.verifiedFacts} ${c.verifiedFacts === 1 ? "fact" : "facts"} verified`, c.droppedFacts > 0 ? `${c.droppedFacts} dropped` : "",
      c.textlessPages > 0 ? `${c.textlessPages} ${c.textlessPages === 1 ? "page" : "pages"} without text` : ""];
  return parts.filter(Boolean).join(" · ");
}

/** „Lernziele des Dozenten“ (owner, 2026-10-15): the objectives his slides print, verbatim, each with the concepts that
 *  serve it (none: the team found no material for it — slides may be missing), then his check questions, folded. */
function LecturerGoals({ goals, de, page }: { goals: LecturerGoalView[]; de: boolean; page: (p: number, sourceId: string | null) => ReactNode }) {
  const objectives = goals.filter((g) => g.kind === "objective"), questions = goals.filter((g) => g.kind === "question");
  return (
    <section>
      {objectives.length > 0 && (
        <>
          <p className="caps-label mb-2">{de ? "Lernziele des Dozenten" : "The lecturer's objectives"}</p>
          <ul className="flex flex-col gap-2.5">
            {objectives.map((g) => (
              <li key={g.key} className="flex flex-col gap-0.5">
                <span className="text-[13px] leading-relaxed text-ink-900 flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                  <span className="min-w-0"><ChemText inline text={g.text} /></span>
                  {page(g.page, g.sourceId)}
                </span>
                <span className={`text-[12px] leading-snug ${g.concepts.length ? "text-ink-400" : "text-ink-600"}`}>
                  {g.concepts.length
                    ? `→ ${g.concepts.join(", ")}`
                    : (de ? "Dazu fand das Team keinen Stoff auf diesen Folien." : "The team found no material for it on these slides.")}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {questions.length > 0 && (
        <details className={objectives.length ? "group/questions mt-3" : "group/questions"}>
          {/* a header like „Lernziele des Dozenten“ above it: caps label, count pill, chevron; the whole row opens it. A control's
              name, so ink-600 (≥ 4.5:1 on the open row in every theme), not the caps label's ink-400 */}
          <summary className="group/qhead list-none [&::-webkit-details-marker]:hidden flex items-center min-h-11 cursor-pointer">
            <span className="caps-label !text-ink-600 group-hover/qhead:!text-ink-900">{de ? "Prüffragen des Dozenten" : "The lecturer's check questions"}</span>
            <span aria-hidden="true" className="ml-2 inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-full bg-paper-2 text-[10px] font-bold tnum text-ink-600">{questions.length}</span>
            <span className="sr-only">{` (${questions.length})`}</span>
            <ChevronDownIcon aria-hidden="true" className="ml-1.5 h-3.5 w-3.5 shrink-0 text-ink-400 transition-transform duration-200 group-open/questions:rotate-180 group-hover/qhead:text-ink-900" strokeWidth={2} />
          </summary>
          <ul className="mt-1 flex flex-col gap-2">
            {questions.map((g) => (
              <li key={g.key} className="text-[13px] leading-relaxed text-ink-600 flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                <span className="min-w-0"><ChemText inline text={g.text} /></span>
                {page(g.page, g.sourceId)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Overview({ detail, de, language, onSegment, onTrack }: {
  detail: LectureDetailView; de: boolean; language: string; onSegment: (s: LectureSegment) => void; onTrack: (req: TrackingRequest) => void;
}) {
  const conflicts = detail.conflicts ?? [];
  const kern = detail.concepts.filter((c) => c.isKern).map((c) => c.name);
  const cov = detail.coverage;
  const coverage = cov.contentPages > 0 || cov.verifiedFacts > 0;
  const studied = detail.studied && (detail.studied.topics.length > 0 || detail.studied.t1UnitsWithout.length > 0) ? detail.studied : null;
  const page = (p: number, sourceId: string | null) => (
    <ConceptPageChip key={p} href={sourceHref({ lectureId: detail.id, sourceId, page: p })} page={p} language={language} />
  );
  const goals = detail.goals ?? [];
  if (!conflicts.length && !kern.length && !goals.length && !detail.argument.length && !detail.examHints.length && !coverage && !studied) {
    return <p className="text-[13px] text-ink-400 py-2">{de ? "Für diese Vorlesung gibt es noch keinen Überblick." : "No overview for this lecture yet."}</p>;
  }
  return (
    <div className="flex flex-col gap-5">
      {/* What waits for his choice first: a day tap on a conflict lands here. */}
      {conflicts.map((g) => <ConflictBox key={g.id} group={g} lectureId={detail.id} de={de} onTrack={onTrack} />)}
      {kern.length > 0 && (
        <button type="button" onClick={() => onSegment("concepts")} className="self-start text-left text-[13px] leading-snug text-ink-600 hover:text-ink-900 cursor-pointer transition-colors">
          {de ? `Kern (${kern.length}): ` : `Core (${kern.length}): `}
          <span className="font-semibold text-ink-900">{kern.join(", ")}</span>
          {de ? " — tippen zum Tauschen" : " — tap to swap"}
        </button>
      )}
      {goals.length > 0 && <LecturerGoals goals={goals} de={de} page={page} />}
      {detail.argument.length > 0 && (
        <ol className="flex flex-col gap-2.5">
          {detail.argument.map((a, i) => (
            <li key={i} className="grid grid-cols-1 sm:grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-0.5">
              <span className="caps-label pt-[3px]">{label(ARGUMENT_STEP_LABEL, a.step, de)}</span>
              <span className="min-w-0 text-[13px] leading-relaxed text-ink-900 flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                <span className="min-w-0"><ChemText inline text={a.text} /></span>
                {a.pages.map((p) => page(p, detail.sourceId ?? null))}
              </span>
            </li>
          ))}
        </ol>
      )}
      {detail.examHints.length > 0 && (
        <section>
          <p className="caps-label mb-2">{de ? "Klausurhinweise" : "Exam hints"}</p>
          <ul className="flex flex-col gap-2">
            {detail.examHints.map((h, i) => (
              <li key={i} className="text-[13px] leading-relaxed text-ink-600 flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                <span className="min-w-0 italic">{de ? "„" : "“"}<ChemText inline text={h.quote} />{de ? "“" : "”"}</span>
                {page(h.page, h.sourceId)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {coverage && (
        <div className="flex flex-col gap-0.5 text-[12.5px] leading-relaxed text-ink-600 tnum">
          <p>{coverageLine(cov, de)}</p>
          {cov.contentPages > 0 && <p>{de ? `Folien abgedeckt ${cov.coveredPages}/${cov.contentPages}` : `Slides covered ${cov.coveredPages}/${cov.contentPages}`}</p>}
        </div>
      )}
      {studied && (
        <section>
          <p className="caps-label mb-2">{de ? "Was du lernst" : "What you study"}</p>
          <ul className="flex flex-col gap-0.5 text-[12.5px] leading-relaxed text-ink-600 tnum">
            {studied.topics.map((t) => (
              <li key={t.lectureId} className={t.lectureId === detail.id ? "text-ink-900" : undefined}>{studiedTopicLine(t, de)}</li>
            ))}
          </ul>
          {studied.t1UnitsWithout.length > 0 && (
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-600">{de ? "Ohne gelernten Fakt" : "No studied fact"}: {studied.t1UnitsWithout.join(", ")}</p>
          )}
        </section>
      )}
    </div>
  );
}

/** Figure facts and facts read from a picture that wait for his „Stimmt“ (≤ 5 per upload, O9): the question, its words, the slide,
 *  and the two answers as the tracking actions of their kind; one he answered this session shows his answer instead, where the
 *  focus goes (`done:`) — an answer taken back brings it to the button he pressed (`fig:`; the keys of „Stimmt nicht“ and its
 *  „Verworfen“ end in `:no`). A picture fact due today stays veiled, and so do its answers: a confirmation needs its words
 *  („Trotzdem zeigen“ first, then the focus on its question). */
function Figures({ detail, facts, de, language, revealed, onReveal, onTrack }: {
  detail: LectureDetailView; facts: ReadonlyMap<string, FactView>; de: boolean; language: string;
  revealed: ReadonlySet<string>; onReveal: (conceptId: string) => void; onTrack: (req: TrackingRequest) => void;
}) {
  return (
    <ul className="flex flex-col gap-3">
      {detail.figures.map((fig) => {
        const fact = facts.get(fig.factId);
        const image = fig.anchorKind === "image";
        const veil = !!fact && fact.dueToday && !revealed.has(fact.conceptId);
        const src = fact?.source;
        // a figure of another lecture (a fact a merge moved in) names it: „Folie 2 (VL 3)“ (VIS15-4)
        const other = src && src.lectureId !== detail.id && src.lectureNo > 0 ? (de ? ` (VL ${src.lectureNo})` : ` (lecture ${src.lectureNo})`) : "";
        const tap = (ok: boolean) => onTrack({ target: "fact", id: fig.factId, action: image ? (ok ? "image_ok" : "image_wrong") : (ok ? "figure_ok" : "figure_wrong") });
        return (
          <li key={fig.factId} className="rounded-[14px] border border-(--hairline-card) bg-paper-0 p-3.5 sm:p-4">
            <p data-tap={fact ? `head:${fact.conceptId}` : undefined} tabIndex={fact ? -1 : undefined} className="flex items-start gap-2 text-[13px] font-semibold leading-snug text-ink-900 outline-none">
              <PhotoIcon className="w-4 h-4 mt-px shrink-0 text-ink-400" strokeWidth={1.8} />
              {image
                ? (de ? `Aus einem Bild gelesen — stimmt das mit Folie ${fig.page}${other}?` : `Read from an image — does this match slide ${fig.page}${other}?`)
                : (de ? `Abbildungs-Fakt — stimmt das mit Folie ${fig.page}${other}?` : `Figure fact — does this match slide ${fig.page}${other}?`)}
            </p>
            {veil && fact && <ConceptVeilNote language={language} conceptId={fact.conceptId} onReveal={() => onReveal(fact.conceptId)} />}
            {fig.text && (
              <p className={`mt-2 text-[13px] leading-relaxed text-ink-900 ${veil ? VEIL : ""}`} aria-hidden={veil || undefined}>
                <ChemText inline text={fig.text} />
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {fig.confirmed !== null ? (
                <p data-tap={`done:${fig.factId}${fig.confirmed ? "" : ":no"}`} tabIndex={-1} className="text-[12.5px] text-ink-600 outline-none">
                  {fig.confirmed ? (de ? "Bestätigt" : "Confirmed") : (de ? "Verworfen" : "Rejected")}
                </p>
              ) : !veil && (
                <>
                  <button type="button" data-tap={`fig:${fig.factId}`} onClick={() => tap(true)} className={CHOICE}>{de ? "Stimmt" : "Correct"}</button>
                  <button type="button" data-tap={`fig:${fig.factId}:no`} onClick={() => tap(false)} className={CHOICE}>{de ? "Stimmt nicht" : "Not correct"}</button>
                </>
              )}
              <span className="ml-auto">
                <SlideLink href={sourceHref({ lectureId: src?.lectureId ?? detail.id, sourceId: src?.sourceId ?? detail.sourceId ?? null, page: fig.page })} de={de} />
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export interface ConceptLectureDetailProps {
  detail: LectureDetailView;
  language: string;
  /** The open segment; „Abbildungen“ shows only while it lists a figure — one he answered this session stays with his answer
   *  (`library-sync.ts › withAnswered`) — and an emptied one falls back to the overview. */
  segment: LectureSegment;
  onSegment: (segment: LectureSegment) => void;
  /** Concept ids whose due veil „Trotzdem zeigen“ lifted this session. */
  revealed: ReadonlySet<string>;
  onReveal: (conceptId: string) => void;
  onTrack: (req: TrackingRequest) => void;
  /** His „Einplanen“ taps the Kern cap refused: concept id → the upload's cap (`useConceptLibrary › capBlocked`). */
  capBlocked: Readonly<Record<string, number>>;
  /** A team lecture's „Kontrollfragen & Seminar“ under „Überblick“ (ConceptAttach); absent: no such section. */
  attachHost?: AttachHost;
  /** NotebookLM's videos by concept id (`useConceptNotebooks`), its busy keys (a video's „nochmal“ out: `retry:<id>`, a
   *  card's „Video erstellen“: `video:<conceptId>`), their „nochmal“ and a card's „Video erstellen“; absent: none. */
  videos?: Readonly<Record<string, ConceptNotebookView>>;
  videoBusy?: ReadonlySet<string>;
  onRetryVideo?: (id: string) => void;
  onMakeVideo?: (conceptId: string) => void;
  /** The stored videos' player („Video ansehen“ on a card: `useConceptNotebooks › player`); absent: the notebook link only. */
  player?: VideoPlayerHost;
  /** Merkbilder (`useConceptImages`): shown inside concept cards under the due veil. */
  images?: ConceptImagesHost | null;
}

export function ConceptLectureDetail({ detail, language, segment, onSegment, revealed, onReveal, onTrack, capBlocked, attachHost, videos, videoBusy, onRetryVideo, onMakeVideo, player, images }: ConceptLectureDetailProps) {
  const de = language !== "english"; // German unless the account is English
  // [owner, 2026-11-01] no „Abbildungen“ while his „Stimmt“ is off (`CONCEPT_POLICY.pictureTaps`): nothing there for him to confirm
  const tabs = SEGMENTS.filter((s) => s.key !== "figures" || (CONCEPT_POLICY.pictureTaps.on && detail.figures.length > 0));
  const seg = tabs.some((t) => t.key === segment) ? segment : "overview";
  const base = `concept-lecture-${detail.id}`;
  // The focus (P13 visual check VIS13-1): the `data-tap` key of the control that has it or was just tapped ("" an untagged
  // one), null once it left the detail by his hand. A render that took that control away — a tap's outcome, the read after
  // it, a refusal taking it back, a card the Kern order moved — hands the focus to the first of its homes that takes it, so
  // he keeps his place: on the page body his next Tab would start at the top of the page, a screen reader at its start.
  const rootRef = useRef<HTMLDivElement>(null);
  const focusKey = useRef<string | null>(null);
  useEffect(() => {
    const root = rootRef.current, doc = root?.ownerDocument, active = doc?.activeElement;
    if (!root || !doc || (active && active !== doc.body && active.tagName !== "MAIN")) return;
    for (const key of detailFocusHomes(focusKey.current, seg)) {
      const home = key === "heading" ? doc.getElementById(`${base}-title`) : root.querySelector<HTMLElement>(`[data-tap="${CSS.escape(key)}"]`);
      home?.focus({ preventScroll: true });
      if (home && doc.activeElement === home) return; // one that cannot take the focus is passed over
    }
  });
  const facts = new Map(detail.facts.map((f) => [f.id, f]));
  const sources = new Map<string, SourceRef>(detail.facts.map((f) => [f.id, f.source]));
  // Arrow keys move between the tabs (roving focus); a React handler on the list, no document listener.
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = tabs.map((t) => t.key), at = keys.indexOf(seg);
    const next = e.key === "ArrowRight" ? keys[(at + 1) % keys.length] : e.key === "ArrowLeft" ? keys[(at - 1 + keys.length) % keys.length]
      : e.key === "Home" ? keys[0] : e.key === "End" ? keys[keys.length - 1] : null;
    if (!next) return;
    e.preventDefault();
    onSegment(next);
    e.currentTarget.querySelector<HTMLElement>(`[data-segment="${next}"]`)?.focus();
  };
  return (
    <div
      ref={rootRef}
      onFocus={(e) => { focusKey.current = e.target.getAttribute("data-tap") ?? ""; }}
      onBlur={(e) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) focusKey.current = null; }}
      // a tap also where a press does not focus its button (Safari)
      onClick={(e) => { const b = (e.target as Element).closest("button"); if (b) focusKey.current = b.getAttribute("data-tap") ?? ""; }}
    >
      <div role="tablist" aria-label={de ? "Ansicht der Vorlesung" : "Lecture view"} onKeyDown={onTabKey} className="segmented">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`${base}-${t.key}`}
            data-segment={t.key}
            data-tap={`tab:${t.key}`}
            aria-selected={t.key === seg}
            aria-controls={`${base}-panel`}
            tabIndex={t.key === seg ? 0 : -1}
            data-active={t.key === seg || undefined}
            onClick={() => onSegment(t.key)}
            className="segmented-item whitespace-nowrap"
          >
            {de ? t.de : t.en}
          </button>
        ))}
      </div>
      <div key={seg} role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-${seg}`} className="mt-4 tab-panel-in">
        {seg === "overview" && <Overview detail={detail} de={de} language={language} onSegment={onSegment} onTrack={onTrack} />}
        {seg === "overview" && attachHost && <ConceptAttach lectureId={detail.id} language={language} host={attachHost} onSegment={onSegment} />}
        {seg === "concepts" && (detail.concepts.length === 0 ? (
          <p className="text-[13px] text-ink-400 py-2">{de ? "Noch keine Konzepte." : "No concepts yet."}</p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {detail.concepts.map((c) => (
              <ConceptCardView
                key={c.id}
                concept={c}
                language={language}
                revealed={revealed.has(c.id)}
                onReveal={onReveal}
                onTrack={onTrack}
                capBlocked={capBlocked[c.id] ?? null}
                lectureId={detail.id}
                sourceId={detail.sourceId ?? null}
                sources={sources}
                video={videos?.[c.id] ?? null}
                videoBusy={!!videos?.[c.id] && !!videoBusy?.has(`retry:${videos[c.id].id}`)}
                onRetryVideo={onRetryVideo}
                onMakeVideo={videos ? onMakeVideo : undefined}
                makeBusy={!!videoBusy?.has(`video:${c.id}`)}
                player={player}
                fetchBusy={!!videos?.[c.id] && !!videoBusy?.has(`fetch:${videos[c.id].id}`)}
                image={images?.images[c.id] ?? null}
                imageBusy={!!images && (images.busy.has(`c:${c.id}`) || (!!images.images[c.id] && images.busy.has(`r:${images.images[c.id].id}`)))}
                onMakeImage={images?.enabled ? images.makeImage : undefined}
                onRegenerateImage={images?.enabled ? images.regenerateImage : undefined}
                onRetryImage={images?.enabled ? images.retryImage : undefined}
              />
            ))}
          </div>
        ))}
        {seg === "facts" && (
          <ConceptFactList facts={detail.facts} sets={detail.sets} concepts={detail.concepts} language={language} revealed={revealed} onReveal={onReveal} onTrack={onTrack}
            lectureId={detail.id} />
        )}
        {seg === "figures" && <Figures detail={detail} facts={facts} de={de} language={language} revealed={revealed} onReveal={onReveal} onTrack={onTrack} />}
      </div>
    </div>
  );
}
