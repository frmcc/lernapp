"use client";
// ConceptCardView: one concept's typed card in the team library — KIND, Kern, its NotebookLM video (ConceptVideoChip), facets with
// page chips, partners, history, memory, depth and its taps, under the due veil; a stored video plays under the header (ConceptVideoPlayer). Also exported: ConceptCardDetail (a v1 card's fields, the ladder row's and a legacy
// concept's), ConceptPageChip (a page link) and ConceptVeilNote („Heute fällig — erst abrufen, dann nachsehen.“ + „Trotzdem zeigen“).

import { PhotoIcon } from "@heroicons/react/24/outline";
import ChemText from "@/components/chem/ChemText";
import { Tip } from "@/components/ui/Tooltip";
import { ConceptDepthDial } from "@/components/concepts/ConceptLevelStepper";
import { ConceptImageChip, ConceptMakeImageChip, ConceptMerkbild } from "@/components/concepts/ConceptMerkbild";
import { ConceptMakeVideoChip, ConceptVideoChip } from "@/components/concepts/ConceptNotebookParts";
import { ConceptVideoPlayer } from "@/components/concepts/ConceptVideoPlayer";
import { planFor, type ConceptCard, type Stufe } from "@/lib/concepts/concept-card";
import type { ConceptImageView } from "@/lib/concepts/concept-image-contract";
import type { ConceptNotebookView, VideoPlayerHost } from "@/lib/concepts/concept-notebook-contract";
import { EDGE_LABEL, FACET_LABEL, KIND_LABEL, MEMORY_STATE_LABEL, label, moduleTag } from "@/lib/concepts/concept-labels";
import { sourceHref } from "@/lib/concepts/runde-results";
import { fmtPercent } from "@/lib/ui/format";
import type { ConceptDetailView, FacetView, MemoryStateView, TrackingRequest } from "@/lib/concepts/library-views";
import type { SourceRef } from "@/lib/concepts/study-views";

const STUFEN: Stufe[] = [1, 2, 3, 4, 5];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** What the due veil does to the material under it (book §6.7, O26): blurred and not selectable. */
const VEIL = "blur-[6px] select-none";
/** A card's quiet text action (its taps sit in every card of a list: one primary action per page stays the Runde's). */
const ACTION = "btn-ghost tap-target";

/** A v1 card's fields (definition, key points, evidence, the plan per Stufe): the ladder row's card detail, moved here verbatim
 *  from ConceptLectureRow.tsx (book §6.7) so the team card can show a legacy concept's under its KIND chip. It reads the ladder's
 *  `language === "german"`; the team card passes `de ? "german" : "english"`. */
export function ConceptCardDetail({ card, language }: { card: ConceptCard; language: string }) {
  const de = language === "german";
  const plans = STUFEN.map((s) => ({ s, line: planFor(card, s) })).filter((p) => p.line);
  return (
    <div className="mt-3 pt-3 border-t border-(--hairline-card) space-y-3 text-[13px] text-ink-700 leading-relaxed">
      {card.definition && <p>{card.definition}</p>}
      {card.keyPoints.length > 0 && (
        <ul className="list-disc pl-5 space-y-1">
          {card.keyPoints.map((p, i) => <li key={i}>{p}</li>)}
        </ul>
      )}
      {card.evidence.length > 0 && (
        <div>
          <p className="caps-label mb-1.5">{de ? "Beleg" : "Evidence"}</p>
          <ul className="list-disc pl-5 space-y-1 text-ink-600">
            {card.evidence.map((p, i) => <li key={i}>{p}</li>)}
          </ul>
        </div>
      )}
      {plans.length > 0 && (
        <div>
          <p className="caps-label mb-1.5">{de ? "Plan je Stufe" : "Plan per Stufe"}</p>
          <div className="space-y-1">
            {plans.map(({ s, line }) => (
              <p key={s}><span className="font-semibold text-ink-900">{de ? "Stufe" : "Stufe"} {s}:</span> {line}</p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** A page as a small link to its slide (`runde-results.ts › sourceHref`): „S. 12“, named „S. 12 — Folie öffnen“ (the visible
 *  text leads its name, WCAG 2.5.3). Inline beside text, so no touch floor (tap-target belongs to isolated controls). `lectureNo`
 *  for a page of another lecture than the detail's (a fact a merge moved in, VIS15-4): „VL 3 · S. 2“. */
export function ConceptPageChip({ href, page, language, lectureNo }: { href: string; page: number; language: string; lectureNo?: number }) {
  const de = language !== "english"; // German unless the account is English
  const text = [lectureNo ? (de ? `VL ${lectureNo}` : `lecture ${lectureNo}`) : "", de ? `S. ${page}` : `p. ${page}`].filter(Boolean).join(" · ");
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      aria-label={de ? `${text} — Folie öffnen` : `${text} — open the slide`}
      className="page-tag hover:!text-ink-900 whitespace-nowrap transition-colors"
    >
      {text}
    </a>
  );
}

/** The due veil's line (book §6.7, O26: retrieval first, then the source): what is due today stays blurred until he chooses to look;
 *  the reveal is per concept and per session, held by the library hook. Neutral, not amber (amber is the earned pass's). Its
 *  concept names the button for the lecture detail's focus (`veil:`, then the revealed heading, `library-sync.ts › detailFocusHomes`). */
export function ConceptVeilNote({ language, onReveal, conceptId }: { language: string; onReveal: () => void; conceptId?: string }) {
  const de = language !== "english"; // German unless the account is English
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] bg-paper-2 px-3 py-1.5">
      <p className="flex-1 min-w-0 text-[12.5px] leading-snug text-ink-600">
        {de ? "Heute fällig — erst abrufen, dann nachsehen." : "Due today — recall first, then look."}
      </p>
      <button type="button" data-tap={conceptId ? `veil:${conceptId}` : undefined} onClick={onReveal} className={ACTION}>{de ? "Trotzdem zeigen" : "Show anyway"}</button>
    </div>
  );
}

/** A day as the views write it: „Do 12.11.“ / "Thu 12 Nov". An ISO day (`MemoryStateView.nextDue`) is read as that calendar day,
 *  an instant (a revision's `at`) as its Berlin day (v2 dates are the start of a Berlin day). The library renders only after the
 *  client's fetch, so no hydration pass reads these. */
function dayParts(iso: string, de: boolean): { wd: string; dm: string } | null {
  const plain = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const date = new Date(plain ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(date.getTime())) return null;
  const timeZone = plain ? "UTC" : "Europe/Berlin";
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, day: "2-digit", month: "2-digit" }).formatToParts(date);
  const dd = parts.find((p) => p.type === "day")?.value ?? "", mm = parts.find((p) => p.type === "month")?.value ?? "";
  const wd = date.toLocaleDateString(de ? "de-DE" : "en-GB", { timeZone, weekday: "short" }).replace(/\.$/, "");
  return { wd, dm: de ? `${dd}.${mm}.` : `${Number(dd)} ${MONTHS_EN[Number(mm) - 1] ?? mm}` };
}

/** „Rev. 2 · 12.11. · ergänzt durch VL 7 · 2 neue Fakten“: a build and a Nachbauen create the typed card, a merge extends it, an
 *  appeal corrects it, a repair or a fix (his taps commit one) „korrigiert“. */
function revisionLine(r: ConceptDetailView["revisions"][number], de: boolean): string {
  const facts = r.newFacts > 0 ? (de ? `${r.newFacts} ${r.newFacts === 1 ? "neuer Fakt" : "neue Fakten"}` : `${r.newFacts} new ${r.newFacts === 1 ? "fact" : "facts"}`) : "";
  const what = r.reason === "build" || r.reason === "backfill"
    ? (de ? "erstellt" : "created")
    : r.reason === "merge"
      ? [r.lectureNo !== null ? (de ? `ergänzt durch VL ${r.lectureNo}` : `extended by lecture ${r.lectureNo}`) : (de ? "ergänzt" : "extended"), facts].filter(Boolean).join(" · ")
      : r.reason === "appeal"
        ? (de ? "nach Einspruch korrigiert" : "corrected after an appeal")
        : (de ? "korrigiert" : "corrected");
  return [de ? `Rev. ${r.rev}` : `Rev ${r.rev}`, dayParts(r.at, de)?.dm ?? "", what].filter(Boolean).join(" · ");
}

/** „Gedächtnis: {state} · nächste Wiederholung {Wd dd.mm.}“ (the next date only while one is planned). */
function memoryLine(m: MemoryStateView, de: boolean): string {
  const next = m.nextDue ? dayParts(m.nextDue, de) : null;
  const state = label(MEMORY_STATE_LABEL, m.state, de);
  return de
    ? `Gedächtnis: ${state}${next ? ` · nächste Wiederholung ${next.wd} ${next.dm}` : ""}`
    : `Memory: ${state}${next ? ` · next review ${next.wd} ${next.dm}` : ""}`;
}

/** Four dots for the recall he has now (`recallNow`, 0–1): one dot per quarter, rounded. */
function RecallDots({ recall, de }: { recall: number; de: boolean }) {
  const r = Math.max(0, Math.min(1, recall));
  const filled = Math.round(r * 4);
  return (
    <span role="img" aria-label={`${de ? "Abruf jetzt" : "Recall now"} ≈ ${fmtPercent(r * 100, de ? "german" : "english")}`} className="inline-flex items-center gap-1">
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={`w-[7px] h-[7px] rounded-full ${i < filled ? "bg-ink-600" : "border border-ink-300"}`} />
      ))}
    </span>
  );
}

/** A facet line's cited fact on that page (its file, its lecture). */
const citedOn = (line: FacetView["lines"][number], page: number, sources?: ReadonlyMap<string, SourceRef>): SourceRef | undefined =>
  line.factIds.map((id) => sources?.get(id)).find((s) => s?.page === page);

/** A facet line's page chip: the file of a cited fact on that page, else the upload's first source. */
function lineHref(line: FacetView["lines"][number], page: number, fallback: { lectureId: string; sourceId: string | null }, sources?: ReadonlyMap<string, SourceRef>): string {
  return sourceHref(citedOn(line, page, sources) ?? { ...fallback, page });
}

/** The „VL n“ a facet line's page chip names: its cited fact's lecture when that is not the card's (a fact a merge moved in). */
function otherLecture(line: FacetView["lines"][number], page: number, lectureId: string, sources?: ReadonlyMap<string, SourceRef>): number | undefined {
  const cited = citedOn(line, page, sources);
  return cited && cited.lectureId !== lectureId && cited.lectureNo > 0 ? cited.lectureNo : undefined;
}

export interface ConceptCardViewProps {
  concept: ConceptDetailView;
  language: string;
  /** „Trotzdem zeigen“ lifted its due veil this session. */
  revealed: boolean;
  onReveal: (conceptId: string) => void;
  /** Its taps: plan / unplan (Kern), mute / unmute (target "concept"). Absent: a read-only card
   *  without the tap row and the cap line. */
  onTrack?: (req: TrackingRequest) => void;
  /** The upload's Kern cap when his last „Einplanen“ of THIS concept was refused, else null. */
  capBlocked: number | null;
  /** Where its facet lines' pages point: the lecture and its upload's first source (`LectureDetailView.sourceId`). */
  lectureId: string;
  sourceId: string | null;
  /** The lecture's facts' sources by fact id: a page chip links its cited fact's file, and a line citing a fact read from a
   *  picture says „aus Bild gelesen“. */
  sources?: ReadonlyMap<string, SourceRef>;
  /** The concept's NotebookLM video (its row; absent or null: none), its „nochmal“ out (`videoBusy`: a spinner) and its
   *  „Video: nochmal“ (absent: a quiet chip). */
  video?: ConceptNotebookView | null;
  videoBusy?: boolean;
  onRetryVideo?: (id: string) => void;
  /** „Video erstellen“ while it has no video (a built team concept; absent: none) and that press out (`makeBusy`). */
  onMakeVideo?: (conceptId: string) => void;
  makeBusy?: boolean;
  /** The videos' player: with it a ready video gets „Video ansehen“ and plays under the card's header (its file fetched on
   *  the press when it is not in the app yet; `fetchBusy`: that press is out); absent: its notebook link. */
  player?: VideoPlayerHost;
  fetchBusy?: boolean;
  /** The concept's Merkbild (visual mnemonic) and its actions (`useConceptImages`). */
  image?: ConceptImageView | null;
  imageBusy?: boolean;
  onMakeImage?: (conceptId: string) => void;
  onRegenerateImage?: (conceptId: string) => void;
  onRetryImage?: (id: string) => void;
}

export function ConceptCardView({ concept: c, language, revealed, onReveal, onTrack, capBlocked, lectureId, sourceId, sources, video, videoBusy, onRetryVideo, onMakeVideo, makeBusy, player, fetchBusy, image, imageBusy, onMakeImage, onRegenerateImage, onRetryImage }: ConceptCardViewProps) {
  const de = language !== "english"; // German unless the account is English
  // Due today and not looked at: the facets — and the partners' „Unterschied“, what an Abgrenzen item asks — stay veiled.
  const veiled = !c.building && c.dueToday && !revealed;
  const veil = veiled ? { className: VEIL, "aria-hidden": true, inert: true } : {};
  const track = (action: TrackingRequest["action"]) => onTrack?.({ target: "concept", id: c.id, action });
  const facetLabels = FACET_LABEL[c.kind] ?? {};
  // The dial where depth is practised (a Kern with a target) or was reached; a concept without one stays plain.
  const depth = c.depth && (c.depth.current > 0 || (c.isKern && c.depth.target > 0)) ? c.depth : null;
  // Its video is open here (one card at a time: `useConceptNotebooks › player`).
  const watching = video?.status === "ready" && player?.open === c.id;
  return (
    <article className="rounded-[14px] border border-(--hairline-card) bg-paper-0 p-3.5 sm:p-4" aria-label={c.name}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <h3 data-tap={`head:${c.id}`} tabIndex={-1} className="min-w-0 mr-0.5 font-display text-[17px] leading-snug tracking-[-0.01em] text-ink-900 break-words outline-none" style={{ fontWeight: 480 }}>{c.name}</h3>
        <span className="pill">{label(KIND_LABEL, c.kind, de)}</span>
        {c.isKern && <span className="pill pill-outline">{de ? "Kern" : "Core"}</span>}
        {video ? <ConceptVideoChip video={video} busy={videoBusy} onRetry={onRetryVideo} language={language} watching={watching} onWatch={player?.toggle} />
          : onMakeVideo && !c.building ? <ConceptMakeVideoChip conceptId={c.id} busy={makeBusy} onMake={onMakeVideo} language={language} /> : null}
        {image ? <ConceptImageChip image={image} busy={imageBusy} onRegenerate={onRegenerateImage} onRetry={onRetryImage} language={language} />
          : onMakeImage && !c.building ? <ConceptMakeImageChip conceptId={c.id} busy={imageBusy} onMake={onMakeImage} language={language} /> : null}
      </div>
      {watching && video && player && <ConceptVideoPlayer video={video} language={language} takePlay={player.takePlay} onFetch={player.fetchAgain} fetchBusy={fetchBusy} />}

      {/* Not built yet: no facets to show and no tap (the tracking route answers 409 „state“ until its build commits). */}
      {c.building ? (
        <p className="mt-2.5 text-[13px] text-ink-400">{de ? "Karte noch nicht gebaut" : "Card not built yet"}</p>
      ) : (
        <>
          {veiled && <ConceptVeilNote language={language} conceptId={c.id} onReveal={() => onReveal(c.id)} />}
          <div {...veil}>
            {c.legacyCard ? (
              <ConceptCardDetail card={c.legacyCard} language={de ? "german" : "english"} />
            ) : (
              <dl className="mt-3 flex flex-col gap-3">
                {c.facets.map((f) => (
                  <div key={f.key}>
                    <dt className="caps-label mb-1">{label(facetLabels, f.key, de)}</dt>
                    {f.lines.length === 0 ? (
                      <dd className="text-[13px] text-ink-400">{de ? "nicht auf den Folien" : "not on the slides"}</dd>
                    ) : (
                      f.lines.map((line, i) => (
                        <dd key={i} className="text-[13px] leading-relaxed text-ink-900 flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                          <span className="min-w-0"><ChemText inline text={line.text} /></span>
                          {line.pages.map((p) => (
                            <ConceptPageChip key={p} href={lineHref(line, p, { lectureId, sourceId }, sources)} page={p} language={language} lectureNo={otherLecture(line, p, lectureId, sources)} />
                          ))}
                          {line.factIds.some((id) => sources?.get(id)?.anchorKind === "image") && (
                            <span className="inline-flex items-center gap-1 text-[11.5px] text-ink-600">
                              <PhotoIcon className="w-3.5 h-3.5 text-ink-400" strokeWidth={1.8} />
                              {de ? "aus Bild gelesen" : "read from an image"}
                            </span>
                          )}
                        </dd>
                      ))
                    )}
                  </div>
                ))}
              </dl>
            )}
            {image?.ready && <ConceptMerkbild image={{ id: image.id, alt: image.alt, rev: image.rev }} language={language} />}
          </div>
          {c.legacyCard && <p className="mt-2 text-[11.5px] text-ink-400">{de ? "Karte wird beim Nachbauen typisiert" : "Card gets typed when rebuilt"}</p>}

          {c.partners.length > 0 && (
            <div className="mt-3.5">
              <div {...veil}>
                <p className="caps-label mb-1">{label(EDGE_LABEL, "CONFUSED_WITH", de)}</p>
                <ul className="flex flex-col gap-1 text-[13px] leading-relaxed text-ink-600">
                  {c.partners.map((p) => {
                    // the module as its code names it, or its name where the code is derived (VIS11-1)
                    const where = [moduleTag(p.moduleCode, p.moduleName), de ? `VL ${p.lectureNo}` : `lecture ${p.lectureNo}`].filter(Boolean).join(" · ");
                    return (
                      <li key={p.conceptId}>
                        <span className="text-ink-900">{p.name}</span> ({where})
                        {p.feature.trim() && <>{" — "}{de ? "Unterschied" : "Difference"}: {p.feature}</>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}

          {c.revisions.length > 0 && (
            <div className="mt-3.5">
              <p className="caps-label mb-1">{de ? "Verlauf" : "History"}</p>
              <ul className="flex flex-col gap-0.5 text-[12px] leading-relaxed text-ink-600 tnum">
                {c.revisions.map((r) => <li key={r.rev}>{revisionLine(r, de)}</li>)}
              </ul>
            </div>
          )}

          {c.memory && (
            <div className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-ink-600 tnum">
              <span>{memoryLine(c.memory, de)}</span>
              {c.memory.recallNow !== null && <RecallDots recall={c.memory.recallNow} de={de} />}
            </div>
          )}
          {depth && <div className="mt-3.5"><ConceptDepthDial depth={depth} language={language} /></div>}

          {/* A muted concept is neither planned nor unplanned (409 „state“): it only comes back. Each tap's key (`kern:`, `mute:`) is
              where the lecture detail puts the focus back when a render took its button (VIS13-1). */}
          {onTrack && <div className="mt-3 -ml-3 flex flex-wrap items-center gap-1">
            {!c.muted && (c.isKern ? (
              <button type="button" data-tap={`kern:${c.id}`} onClick={() => track("unplan")} className={ACTION}>{de ? "Aus dem Kern nehmen" : "Remove from core"}</button>
            ) : (
              <Tip label={de ? "Auch in die Tiefe üben — Erklären, Abgrenzen, Fall." : "Practise in depth too — explain, contrast, case."} describe>
                <button type="button" data-tap={`kern:${c.id}`} onClick={() => track("plan")} className={ACTION}>{de ? "Einplanen" : "Schedule"}</button>
              </Tip>
            ))}
            <button type="button" data-tap={`mute:${c.id}`} onClick={() => track(c.muted ? "unmute" : "mute")} className={ACTION}>
              {c.muted ? (de ? "Wieder abfragen" : "Ask again") : (de ? "Nicht mehr abfragen" : "Stop asking")}
            </button>
          </div>}
          {onTrack && capBlocked !== null && (
            <p role="status" data-tap={`cap:${c.id}`} tabIndex={-1} className="mt-1.5 text-[12.5px] leading-snug text-ink-600 outline-none">
              {de
                ? `Schon ${capBlocked} ${capBlocked === 1 ? "Kernkonzept" : "Kernkonzepte"} in dieser Vorlesung — nimm erst eins heraus.`
                : `Already ${capBlocked} core ${capBlocked === 1 ? "concept" : "concepts"} in this lecture — remove one first.`}
            </p>
          )}
        </>
      )}
    </article>
  );
}
