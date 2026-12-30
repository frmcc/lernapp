"use client";
// ConceptFactList: a lecture's facts and lists by concept — tier chip, memory dot, slide source, mute taps, the due veil per concept.
// `data-tap` keys (a group's heading, the mute taps) are the lecture detail's focus homes (`library-sync.ts › detailFocusHomes`).

import { PhotoIcon } from "@heroicons/react/24/outline";
import ChemText from "@/components/chem/ChemText";
import { Tip } from "@/components/ui/Tooltip";
import { ConceptPageChip, ConceptVeilNote } from "@/components/concepts/ConceptCardView";
import { ConceptSourceLine } from "@/components/concepts/ConceptSourceLine";
import { MEMORY_STATE_LABEL, TIER_LABEL, label } from "@/lib/concepts/concept-labels";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { sourceHref } from "@/lib/concepts/runde-results";
import type { ConceptDetailView, FactSetView, FactView, MemoryStateView, TrackingRequest } from "@/lib/concepts/library-views";

/** What the due veil does to the material under it (book §6.7, O26), as on the typed card. */
const VEIL = "blur-[6px] select-none";
const ACTION = "btn-ghost tap-target";
const STATES: MemoryStateView["state"][] = ["new", "learning", "secure", "lapsed", "dormant"];
/** The memory mark by state (book §6.7), read by its shape, not its hue: an empty ring new, a half-filled circle learning (the
 *  fixed ochre --grade-mid, never the accent), a full sage disc secure, a clay donut missed last time, a small dot dormant. */
const DOT: Record<MemoryStateView["state"], string> = {
  new: "border-[1.5px] border-ink-400",
  learning: "border-[1.5px] border-(--grade-mid) bg-[linear-gradient(90deg,var(--grade-mid)_50%,transparent_50%)]",
  secure: "bg-sage-600",
  lapsed: "border-[3px] border-clay-600",
  dormant: "bg-ink-400 scale-[0.6]",
};

function MemoryDot({ state, de }: { state: MemoryStateView["state"]; de: boolean }) {
  return (
    <span className="mt-[5px] shrink-0 inline-flex">
      <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-full ${DOT[state] ?? DOT.new}`} />
      <span className="sr-only">{`${de ? "Gedächtnis" : "Memory"}: ${label(MEMORY_STATE_LABEL, state, de)}`}</span>
    </span>
  );
}

/** „T1“ with the legend as its tip („T1: Kern der Vorlesung · T2: wichtig · T3: nur in der Bibliothek — wird nicht abgefragt“,
 *  `concept-labels.ts › TIER_LABEL` under the policy's T3 role) and in its sr-only text. */
function TierChip({ tier, de }: { tier: 1 | 2 | 3; de: boolean }) {
  const key = `T${tier}`;
  const legend = (["T1", "T2", "T3"] as const).map((t) => `${t}: ${label(TIER_LABEL, t, de)}`).join(" · ");
  return (
    <Tip label={legend}>
      <span className="shrink-0 inline-flex items-center h-[18px] px-1.5 rounded-[6px] bg-paper-2 text-[10px] font-bold tracking-[0.06em] text-ink-600 tnum cursor-default">
        {key}
        <span className="sr-only">{`: ${label(TIER_LABEL, key, de)}`}</span>
      </span>
    </Tip>
  );
}

/** The dots' legend, once above the list (each dot also says its state to a screen reader). */
function Legend({ de }: { de: boolean }) {
  return (
    <p aria-hidden="true" className="flex flex-wrap gap-x-3.5 gap-y-1 text-[11px] text-ink-400">
      {STATES.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className={`w-2.5 h-2.5 rounded-full ${DOT[s]}`} />
          {label(MEMORY_STATE_LABEL, s, de)}
        </span>
      ))}
    </p>
  );
}

interface Group { conceptId: string; name: string; building: boolean; facts: FactView[]; sets: FactSetView[] }

/** Facts and lists in their concepts' order (Kern first, as the detail sends them); anything whose concept the detail does not
 *  list closes the list under „Ohne Konzept“. */
function groupsOf(concepts: ConceptDetailView[], facts: FactView[], sets: FactSetView[], de: boolean): Group[] {
  const byId = new Map<string, Group>();
  for (const c of concepts) byId.set(c.id, { conceptId: c.id, name: c.name, building: !!c.building, facts: [], sets: [] });
  const groupFor = (id: string) => {
    let g = byId.get(id);
    if (!g) byId.set(id, (g = { conceptId: id, name: de ? "Ohne Konzept" : "Without a concept", building: false, facts: [], sets: [] }));
    return g;
  };
  for (const f of facts) groupFor(f.conceptId).facts.push(f);
  for (const s of sets) groupFor(s.conceptId).sets.push(s);
  return [...byId.values()].filter((g) => g.facts.length + g.sets.length > 0);
}

export interface ConceptFactListProps {
  facts: FactView[];
  sets: FactSetView[];
  /** The lecture's concepts: their order, names and build state (a concept still building offers no tap). */
  concepts: ConceptDetailView[];
  language: string;
  /** Concept ids whose due veil „Trotzdem zeigen“ lifted this session. */
  revealed: ReadonlySet<string>;
  onReveal: (conceptId: string) => void;
  /** Mute / unmute (target "fact" or "set"). */
  onTrack: (req: TrackingRequest) => void;
  /** The detail's lecture: a list member's page chip from another one (a list a merge moved in) names its „VL n“ (VIS15-4). */
  lectureId?: string;
}

export function ConceptFactList({ facts, sets, concepts, language, revealed, onReveal, onTrack, lectureId }: ConceptFactListProps) {
  const de = language !== "english"; // German unless the account is English
  const groups = groupsOf(concepts, facts, sets, de);
  if (groups.length === 0) return <p className="text-[13px] text-ink-400 py-2">{de ? "Noch keine Fakten." : "No facts yet."}</p>;
  const muteText = (muted: boolean) => (muted ? (de ? "Wieder abfragen" : "Ask again") : (de ? "Nicht mehr abfragen" : "Stop asking"));
  return (
    <div className="flex flex-col gap-5">
      <Legend de={de} />
      {groups.map((g) => {
        const shown = revealed.has(g.conceptId);
        const veiled = !shown && (g.facts.some((f) => f.dueToday) || g.sets.some((s) => s.dueToday));
        return (
          <section key={g.conceptId} aria-label={g.name}>
            <h3 data-tap={`head:${g.conceptId}`} tabIndex={-1} className="font-display text-[17px] leading-snug tracking-[-0.01em] text-ink-900 outline-none" style={{ fontWeight: 480 }}>{g.name}</h3>
            {veiled && <ConceptVeilNote language={language} conceptId={g.conceptId} onReveal={() => onReveal(g.conceptId)} />}
            <ul className="mt-2.5 flex flex-col gap-2">
              {g.facts.map((f) => {
                const veil = f.dueToday && !shown;
                return (
                  <li key={f.id} className="rounded-[12px] border border-(--hairline-card) bg-paper-0 px-3.5 py-3">
                    <div className="flex items-start gap-2.5">
                      <MemoryDot state={f.memory.state} de={de} />
                      <p className={`flex-1 min-w-0 text-[13px] leading-relaxed ${f.muted ? "text-ink-400" : "text-ink-900"} ${veil ? VEIL : ""}`} aria-hidden={veil || undefined}>
                        <ChemText inline text={f.text} />
                      </p>
                      <TierChip tier={f.tier} de={de} />
                    </div>
                    <div className="pl-5">
                      {f.verified === "unverified" && (
                        <p className="mt-1 text-[11.5px] text-ink-400">{de ? "ungeprüft — noch nicht abgefragt" : "unverified — not asked yet"}</p>
                      )}
                      {/* [owner, 2026-11-01] with his „Stimmt“ off the night confirms it (`CONCEPT_POLICY.pictureTaps`) */}
                      {f.verified === "figure_pending" && (
                        <p className="mt-1 text-[11.5px] text-ink-400">{CONCEPT_POLICY.pictureTaps.on
                          ? (de ? "Abbildungs-Fakt — wartet auf dein „Stimmt“" : "Figure fact — waits for your “correct”")
                          : (de ? "Abbildungs-Fakt — wird über Nacht freigegeben" : "Figure fact — released overnight")}</p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <ConceptSourceLine source={f.source} language={language} />
                        {!g.building && (
                          <button type="button" data-tap={`mute:${f.id}`} onClick={() => onTrack({ target: "fact", id: f.id, action: f.muted ? "unmute" : "mute" })} className={`${ACTION} -mr-3`}>
                            {muteText(f.muted)}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
              {g.sets.map((s) => {
                const veil = s.dueToday && !shown;
                return (
                  <li key={s.id} className="rounded-[12px] border border-(--hairline-card) bg-paper-0 px-3.5 py-3">
                    <div className="flex items-start gap-2.5">
                      <MemoryDot state={s.memory.state} de={de} />
                      <p className={`flex-1 min-w-0 text-[13px] leading-relaxed font-semibold ${s.muted ? "text-ink-400" : "text-ink-900"}`}>
                        {s.name}
                        {s.ordered && <span className="font-normal text-ink-400">{de ? " · in Reihenfolge" : " · in order"}</span>}
                      </p>
                      <TierChip tier={s.tier} de={de} />
                    </div>
                    {/* A list's members, numbered; each with its slide (and „aus Bild gelesen“ where a picture gave it). */}
                    <ol className={`mt-1.5 ml-5 pl-5 list-decimal marker:text-ink-400 flex flex-col gap-1 text-[13px] leading-relaxed ${s.muted ? "text-ink-400" : "text-ink-900"} ${veil ? VEIL : ""}`}
                      aria-hidden={veil || undefined} inert={veil || undefined}>
                      {s.members.map((m, i) => (
                        <li key={i}>
                          <span className="inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                            <span className="min-w-0"><ChemText inline text={m.text} /></span>
                            {m.source.page !== null && (
                              <ConceptPageChip href={sourceHref(m.source)} page={m.source.page} language={language}
                                lectureNo={lectureId !== undefined && m.source.lectureId !== lectureId && m.source.lectureNo > 0 ? m.source.lectureNo : undefined} />
                            )}
                            {m.source.anchorKind === "image" && (
                              <span className="inline-flex items-center gap-1 text-[11.5px] text-ink-600">
                                <PhotoIcon className="w-3.5 h-3.5 text-ink-400" strokeWidth={1.8} />
                                {de ? "aus Bild gelesen" : "read from an image"}
                              </span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ol>
                    {!g.building && (
                      <div className="mt-1.5 pl-5 flex justify-end">
                        <button type="button" data-tap={`mute:${s.id}`} onClick={() => onTrack({ target: "set", id: s.id, action: s.muted ? "unmute" : "mute" })} className={`${ACTION} -mr-3`}>
                          {muteText(s.muted)}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
