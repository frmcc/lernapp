/**
 * The rooms of a builder call (P9b Must 1a; split out of `concept-build-reduce.ts › reduceBuild` along its
 * size cap, P9g), pure. In cap order (`capRank`) a plain fact of the reply needs room in its unit ([P9c]
 * every set takes one slot, its members none, as in `concept-settle.ts › settleTiers`), the call, the
 * figure taps when it costs one (`concept-settle.ts › countsAsFigure`) and its builder's tier (never
 * demoted; a Kern's core on top of T1); [P9e, Must 6] in a gap call also its page's room
 * (`BuildContext.gapRoom`): a set takes one place on its first member's page, first (review
 * P9E-RULES-2), then a fact on its page. Over a room it is HELD (`cap_held`, `concept-settle.ts ›
 * heldNote`), never dropped: the upload's settle ranks every fact once. Set members count against their
 * set's cap only (SPEC-06); a pending figure member still fills the taps. The stored facts the call
 * keeps fill the rooms first: stored, not held, not displaced by this call's dedupe (`gone`) and not
 * rewritten by its repair.
 */
import type { CardKind, FactDraft, FactStatus } from "@/lib/concepts/concept-facts";
import { heldNote, type HeldRoom } from "@/lib/concepts/concept-settle";
import type { BuildContext, BuiltSet, BuiltStatus, PageRef, UploadFact } from "@/lib/concepts/concept-knowledge";

/** A reply's fact as the rooms read it (the builder reduce's working fact). */
export interface RoomFact {
  unitId: string | null; newUnitKey: string | null; replacesId: string | null; unitRef: { kind: CardKind; kern: boolean };
  draft: FactDraft; sourceId: string; page: number; order: number; status: BuiltStatus; note: string | null; core: boolean; figureCap: boolean;
}

/** Keep-first order for the call and unit caps: Kern core, T1, a study's design and result,
 *  numbers and sequences, the rest; then page and reply order. */
function capRank(f: RoomFact): number {
  if (f.core) return 0;
  if (f.draft.tier === "T1") return 1;
  if (f.unitRef.kind === "Study" && (f.draft.facet === "design" || f.draft.facet === "result")) return 2;
  if (f.draft.type === "number" || f.draft.type === "sequence") return 3;
  return 4;
}
const byCapRank = (a: RoomFact, b: RoomFact) => capRank(a) - capRank(b) || a.page - b.page || a.order - b.order;
const live = (f: { status: string }) => f.status !== "dropped";
const stored = (s: FactStatus) => s !== "dropped" && s !== "duplicate" && s !== "retired";
/** Stored and in the rooms: a held fact waits for the settle and takes none. */
const admitted = (e: UploadFact) => stored(e.status) && e.status !== "cap_held";

/**
 * Holds every live fact of `facts` (and, in a gap call, every set) that finds no room: status
 * `cap_held`, the room in its note (`heldNote`). `sets`: the reply's sets after dedupe (a dropped one
 * takes no unit slot); `gone`: the stored facts this call displaced. Mutates `facts` in place.
 */
export function holdOverRooms(facts: RoomFact[], sets: readonly BuiltSet[], ctx: Pick<BuildContext, "mode" | "existing" | "existingSets" | "caps" | "gapRoom">,
  gone: ReadonlySet<string>): void {
  const unitIdOf = (f: RoomFact) => f.unitId ?? `new:${f.newUnitKey}`;
  const plain = (f: RoomFact) => live(f) && !f.draft.setKey;
  const rooms = { T1: ctx.caps.t1, T2: ctx.caps.t2, T3: ctx.caps.t3 };
  const kept = ctx.existing.filter((e) => admitted(e) && !gone.has(e.id) && !facts.some((f) => f.replacesId === e.id));
  // [P9e, Must 6] A gap call's room per planned page (`BuildContext.gapRoom`; none off the plan): a set takes one place
  // on its first member's page, first (review P9E-RULES-2), then a fact on its page. Over it: held (`page`).
  const gap = ctx.mode === "gap" ? ctx.gapRoom : undefined;
  const pageKey = (x: PageRef) => `${x.sourceId}|${x.page}`;
  const pageUse = new Map((gap?.pages ?? []).map((p) => [pageKey(p), 0]));
  const setPages = new Map(facts.filter((f) => live(f) && f.draft.setKey).reverse().map((f) => [f.draft.setKey, pageKey(f)]));
  const heldSets = new Set<string>();
  for (const [key, k] of gap ? setPages : []) {
    if ((pageUse.get(k) ?? gap!.perPage) < gap!.perPage) { pageUse.set(k, (pageUse.get(k) ?? 0) + 1); continue; }
    heldSets.add(key as string);
    for (const f of facts.filter((x) => live(x) && x.draft.setKey === key)) { f.status = "cap_held"; f.note = heldNote(f.draft.tier, "page", f.note); }
  }
  const unitUse = new Map<string, number>();
  const bump = (key: string) => unitUse.set(key, (unitUse.get(key) ?? 0) + 1);
  for (const e of kept) if (!e.setMember) bump(e.unitId);
  for (const s of [...(ctx.existingSets ?? []), ...sets.filter((x) => x.status !== "dropped" && !heldSets.has(x.key)).map((x) => ({ unitId: x.unitId ?? `new:${x.newUnitKey}` }))]) bump(s.unitId);
  const tierUse = { T1: 0, T2: 0, T3: 0 };
  for (const e of kept) if (!e.setMember && !(e.tier === "T1" && e.core)) tierUse[e.tier]++;
  let figureUse = kept.filter((e) => e.figureCap ?? e.figure).length + facts.filter((f) => live(f) && f.draft.setKey && f.status === "figure_pending" && f.figureCap).length;
  let callUse = 0;
  for (const f of facts.filter(plain).sort(byCapRank)) {
    const unitKey = unitIdOf(f);
    const figure = f.status === "figure_pending" && f.figureCap;
    const over: HeldRoom | null = (unitUse.get(unitKey) ?? 0) >= (f.unitRef.kern ? ctx.caps.perKernUnit : ctx.caps.perUnit) ? "unit"
      : callUse >= ctx.caps.perBuilderCall ? "call" : gap && (pageUse.get(pageKey(f)) ?? gap.perPage) >= gap.perPage ? "page"
      : figure && figureUse >= ctx.caps.figure ? "figure"
      : !f.core && tierUse[f.draft.tier] >= rooms[f.draft.tier] ? "tier" : null;
    if (over) { f.status = "cap_held"; f.note = heldNote(f.draft.tier, over, f.note); continue; }
    if (gap) pageUse.set(pageKey(f), (pageUse.get(pageKey(f)) ?? 0) + 1);
    bump(unitKey); callUse++;
    if (figure) figureUse++;
    if (!f.core) tierUse[f.draft.tier]++;
  }
}
