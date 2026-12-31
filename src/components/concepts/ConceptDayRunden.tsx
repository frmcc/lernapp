"use client";
// ConceptDayRunden: the day's Runden by module ([owner, 2026-10-24]; ConceptDayPlan renders them, hook-free) — RundeHead, a
// module card's head (its name and lectures once, „{n} Runden · ≈ {Min}“, the exam chips all its Runden share), and RundeRow,
// one Runde: alone in its card, or „Runde {n}“ under the head; with rundenByModule (the cards and their order), ownTopics (a
// Runde's lectures where they differ from its siblings'), sharedExamChips (the chips a card's head says once) and countsText
// (what a Runde holds).

import type { ReactNode } from "react";
import { moduleLabel } from "@/lib/concepts/concept-labels";
import type { RundeSummary } from "@/lib/concepts/study-views";

/** „{q} Karten · {d} Tiefenfragen · {v} Verknüpfungsfragen · {s} Aufzählungen · {p} Rechenaufgaben · {r} Nachfassen“, a zero
 *  part left out (VIS14-1: a calculation — any slot of a procedure unit, its relearn too — is never a card; VIS15-1: an
 *  integration item is never a deep question). */
export function countsText(c: RundeSummary["counts"], de: boolean): string {
  const parts: [number, string, string][] = de
    ? [[c.quick + c.closed, "Karte", "Karten"], [c.deep, "Tiefenfrage", "Tiefenfragen"], [c.integration, "Verknüpfungsfrage", "Verknüpfungsfragen"],
      [c.set, "Aufzählung", "Aufzählungen"], [c.procedure, "Rechenaufgabe", "Rechenaufgaben"], [c.retry, "Nachfassen", "Nachfassen"]]
    : [[c.quick + c.closed, "card", "cards"], [c.deep, "deep question", "deep questions"], [c.integration, "connection item", "connection items"],
      [c.set, "list", "lists"], [c.procedure, "calculation", "calculations"], [c.retry, "retry", "retries"]];
  return parts.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join(" · ");
}

/** A Runde's place in its card: the started ones in the order he started them (without `started`, done before active), then
 *  the planned ones in the server's order. */
const placeOf = (r: RundeSummary, i: number): number[] => (r.state === "planned" ? [1, 0, i] : [0, r.started ?? (r.state === "done" ? -2 : -1), i]);
/** The day's Runden by module (semester + subject, the planner's module): the modules in the order their first Runde comes
 *  from the server (the lead's module on top, finished modules last); inside one by `placeOf`, so a module's numbers count up
 *  as he works through them and a started Runde keeps its number. Two Runden of one module can hold the same lectures by
 *  design (the planner interleaves them, docs/concepts-schedule.md): only this grouping keeps them apart. */
export function rundenByModule(runden: readonly RundeSummary[]): RundeSummary[][] {
  const groups = new Map<string, RundeSummary[]>();
  for (const r of runden) {
    const k = `${r.semester}|${r.subjectMain}`, list = groups.get(k) ?? [];
    list.push(r);
    groups.set(k, list);
  }
  const cmp = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  return [...groups.values()].map((g) => g.map((r, i) => ({ r, p: placeOf(r, i) })).sort((a, b) => cmp(a.p, b.p)).map((x) => x.r));
}

/** A Runde's headline: its first `n` lectures, the rest as „+{k}“. */
function topicLine(topics: readonly string[], n = 2): string {
  const rest = topics.length - n;
  return `${topics.slice(0, n).join(" · ")}${rest > 0 ? ` +${rest}` : ""}`;
}
/** The lectures as they fit: two from sm, one on a phone (then „+k“), so two lines never cut a lecture's name short. */
const topicSpans = (topics: readonly string[]): ReactNode => (topics.length < 2 ? topics[0]
  : <><span className="sm:hidden">{topicLine(topics, 1)}</span><span className="max-sm:hidden">{topicLine(topics)}</span></>);

/** The module small above the lectures (the module alone when none is known); both wrap to two lines rather than cut a
 *  lecture short, every lecture in `title`. */
function headLines(mod: string, topics: readonly string[]): ReactNode {
  return (
    <>
      {topics.length > 0 && mod && <p className="text-[12px] text-ink-400 line-clamp-2 mb-0.5" title={mod}>{mod}</p>}
      <p className="text-[16px] leading-snug font-semibold tracking-[-0.01em] text-ink-900 line-clamp-2" title={topics.length > 0 ? topics.join(" · ") : undefined}>
        {topics.length > 0 ? topicSpans(topics) : mod}
      </p>
    </>
  );
}

/** A numbered Runde's lectures, named (its first, the one with most items, then „+n“) only when no sibling's first is the
 *  same: the planner often gives sibling Runden the same mix on purpose, and then the number alone tells them apart. */
export function ownTopics(r: RundeSummary, card: readonly RundeSummary[]): readonly string[] {
  const first = r.topics?.[0];
  return first && !card.some((x) => x !== r && x.topics?.[0] === first) ? r.topics ?? [] : [];
}

/** The exam flags every Runde of a card carries: its head shows them once, its rows leave them out (a flag that differs
 *  between siblings stays on its own row). */
export type SharedExamChips = { window: boolean; format: boolean };
export function sharedExamChips(runden: readonly RundeSummary[]): SharedExamChips {
  return { window: runden.every((r) => r.examWindow), format: runden.every((r) => r.examFormat) };
}

/** The head of a module with two or more Runden: its name and the lectures of all of them once (the open Runden's first),
 *  „{n} Runden · ≈ {Min}“ and the exam chips they all share. */
export function RundeHead({ runden, de }: { runden: readonly RundeSummary[]; de: boolean }) {
  const min = runden.reduce((s, x) => s + x.estMin, 0);
  const topics = [...runden.filter((x) => x.state !== "done"), ...runden.filter((x) => x.state === "done")].flatMap((x) => x.topics ?? []);
  const shared = sharedExamChips(runden);
  return (
    <div className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
      {headLines(moduleLabel(runden[0].moduleCode, runden[0].moduleName), [...new Set(topics)])}
      <p className="text-[13px] text-ink-600 mt-0.5 tnum">{de ? `${runden.length} Runden · ≈ ${min} Min` : `${runden.length} rounds · ≈ ${min} min`}</p>
      <ExamChips win={shared.window} format={shared.format} de={de} />
    </div>
  );
}

/** One Runde: its module and lectures (`headLines`) when it is its module's only one — else „Runde {no}“ of `of` under the
 *  card's head, with its `own` lectures —, what it holds, its exam chips (less the card's `shared` ones) and its one action. */
export function RundeRow({ r, no, of, own, lead, de, onStart, onResume, keyed, shared }: {
  r: RundeSummary; no: number; of: number; own: readonly string[]; lead: boolean; de: boolean; onStart: (key: string) => void;
  onResume: (rundeId: string) => void; keyed: boolean; shared?: SharedExamChips;
}) {
  const counts = countsText(r.counts, de);
  // One primary action on the page: the Runde to do next; any other startable one stays secondary. A numbered line keeps
  // its button beside the text on a phone too; on a phone only the lead spans its card, any other sits at its own width.
  const btn = `${lead ? "btn-primary" : "btn-secondary"} btn-md ${no ? "max-sm:!px-4 shrink-0" : lead ? "w-full sm:w-auto" : "self-start sm:self-auto"} cursor-pointer whitespace-nowrap tnum`;
  // One button for „Runde starten“ and „Fortsetzen“ (the server resumes an open Runde for its key, so a
  // missing id still lands in it): a refetched day turns planned into active under the same element,
  // so the focus stays on it (P10R2-COR-01). The row's key (`data-runde-key`, with `keyRows`) is where the
  // focus lands when he leaves that Runde, else the first row's button (ConceptDesk › leftRundeTarget, VIS14-4).
  const open = r.state === "planned" || r.state === "active";
  const resumeId = r.state === "active" ? r.rundeId : null;
  return (
    <div data-runde-key={keyed ? r.key : undefined}
      className={no ? "border-t border-(--hairline-card) px-4 py-3 sm:px-5 flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1 sm:gap-x-4" : "p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4"}>
      <div className="flex-1 min-w-0">
        {no ? (
          <p className={`text-[14px] leading-snug font-semibold line-clamp-2 ${r.state === "done" ? "text-ink-600" : "text-ink-900"}`} title={own.length ? own.join(" · ") : undefined}>
            {de ? `Runde ${no}` : `Round ${no}`}<span className="sr-only">{de ? ` von ${of}` : ` of ${of}`}</span>
            {own.length > 0 && <span className="font-normal text-ink-600"> · {topicLine(own, 1)}</span>}
          </p>
        ) : headLines(moduleLabel(r.moduleCode, r.moduleName), r.topics ?? [])}
        {/* no hyphenated counts (the base layer hyphenates every p), and „≈ {n} Min“ never split */}
        <p className="text-[13px] text-ink-600 mt-0.5 tnum hyphens-manual">
          {counts && `${counts} · `}<span className="whitespace-nowrap">{`≈ ${r.estMin} ${de ? "Min" : "min"}`}</span>
        </p>
        <ExamChips win={r.examWindow && !shared?.window} format={r.examFormat && !shared?.format} de={de} />
      </div>
      {open && (
        <button type="button" data-lead-action={lead ? "" : undefined} onClick={() => (resumeId ? onResume(resumeId) : onStart(r.key))} className={btn}>
          {r.state === "planned" ? (de ? "Runde starten" : "Start round") : `${de ? "Fortsetzen" : "Resume"}${r.progress ? ` · ${r.progress.done}/${r.progress.total}` : ""}`}
        </button>
      )}
      {r.state === "done" && (
        <p className={`shrink-0 text-[13px] text-ink-600 tnum${no ? " max-sm:basis-full" : ""}`}>
          <span className="text-(--grade-pass-text) font-semibold">✓</span>
          {r.progress && r.progress.total > 0 ? (de ? ` ${r.progress.firstTry}/${r.progress.total} beim ersten Versuch` : ` ${r.progress.firstTry}/${r.progress.total} right first time`) : ""}
        </p>
      )}
    </div>
  );
}

/** „Klausurfenster“ / „Klausurformat“: sentence pills — the day's amber is „Runde starten“ (SY3); none, nothing. */
function ExamChips({ win, format, de }: { win: boolean; format: boolean; de: boolean }) {
  if (!win && !format) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {win && <span className="pill pill-soft">{de ? "Klausurfenster" : "Exam window"}</span>}
      {format && <span className="pill pill-soft">{de ? "Klausurformat" : "Exam format"}</span>}
    </div>
  );
}
