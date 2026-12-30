"use client";
// concepts · Kontrollfragen und Seminarfolien an einer Vorlesung — und Seminare eines Moduls — anhängen, zuordnen lassen, Fokus an/aus, entfernen

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ATTACH_POLL_MS, ATTACH_SEND_TIMEOUT_MS, attachEnded, attachRefusalText, attachText, onAttachStale, type AttachKind, type AttachStatus, type AttachView,
  type SeminarView,
} from "@/lib/concepts/concept-attach-view";
import { requestTimeout } from "@/lib/concepts/runde-sync";
import { ARM_CONFIRM_MS } from "@/lib/ui/ui-timing";

/** What the library lends the section (`ConceptLibrary.tsx › TeamLibrary`, through the lecture rows): the balance after a
 *  metered mapping (hooks rule 7), the deck and this lecture's detail read anew once the plan may have changed; a module's
 *  seminars read the library anew instead of a lecture (`reloadLibrary`, the module card's host). */
export interface AttachHost {
  refreshBalance: () => void;
  reloadDeck: () => void;
  reloadLecture?: (lectureId: string) => void;
  reloadLibrary?: () => void;
}

export interface UseConceptAttachParams {
  /** The open team lecture: its upload's attachments are the section's. Absent: `module`'s seminars. */
  lectureId?: string;
  /** A module's seminars (owner, 2026-11-05): `/api/concepts/seminar`, always kind seminar, no lecture. */
  module?: { semester: number; subjectMain: string };
  language: string;
  host: AttachHost;
}

/** The PATCH actions of one attachment (`/api/concepts/attach/<id>`). */
type AttachAction = "focus_on" | "focus_off" | "remap" | "retry";
/** A request's answer: the status (0 = no reply) and the JSON body, if any. */
type Reply = { status: number; body: unknown };

const BASE = "/api/concepts/attach";
const SEMINAR_BASE = "/api/concepts/seminar";
const errorOf = (body: unknown): string | null => {
  const e = (body as { error?: unknown } | null)?.error;
  return typeof e === "string" ? e : null;
};
const isView = (body: unknown): body is AttachView =>
  !!body && typeof body === "object" && Array.isArray((body as AttachView).attachments) && typeof (body as AttachView).lectureId === "string";
/** A module's seminar view, of exactly that module. */
const isSeminarView = (body: unknown, semester: number, subjectMain: string): body is SeminarView =>
  !!body && typeof body === "object" && Array.isArray((body as SeminarView).attachments) && (body as SeminarView).scope === "module"
  && (body as SeminarView).semester === semester && (body as SeminarView).subjectMain === subjectMain;

/** The statuses a section last showed, per lecture (a module's seminars: per `module:<semester>|<subject>`), kept across its remounts (another segment, the lecture collapsed): a
 *  mapping that ended meanwhile still reads the host anew on the next mount's first read. */
const shownStatuses = new Map<string, ReadonlyMap<string, AttachStatus>>();

/** One request, never thrown: a lost one answers status 0. `long`: „Anhängen“'s wait (`ATTACH_SEND_TIMEOUT_MS`), else the
 *  shared one (`runde-sync.ts › requestTimeout`). */
async function send(url: string, init: RequestInit = {}, long = false): Promise<Reply> {
  const api = globalThis.AbortSignal;
  try {
    const signal = long ? (typeof api?.timeout === "function" ? api.timeout(ATTACH_SEND_TIMEOUT_MS) : undefined) : requestTimeout(api);
    const res = await fetch(url, { ...init, signal });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch (err) {
    console.error("Kontrollfragen request failed:", err);
    return { status: 0, body: null };
  }
}

/**
 * Called only by ConceptAttach.tsx (hooks rule 2), one per open team lecture's „Überblick“. Reads the section's view on
 * mount (GET /api/concepts/attach) and again every `pollMs` (`ATTACH_POLL_MS`) while a mapping is queued, running or waiting
 * for free calls — only while the page is visible. A mapping that ended (`concept-attach-view.ts › attachEnded`) reads the
 * balance, this lecture's detail and the deck anew (`host`), and once more a poll later (the reducer writes the plan after
 * it records the mapping); so does a focus switch, an attach and a remove. The statuses shown outlive a remount.
 *
 * `attach` posts the form (multipart: lecture, kind, the picked file or the Uni-Portal file's did, language) and waits up to
 * `ATTACH_SEND_TIMEOUT_MS`; `setFocus`, `remap` and `retry` PATCH one attachment; `remove` arms on the first press and
 * DELETEs on a second within ARM_CONFIRM_MS (the arm lapses after it). The cards' requests queue, one at a time, each card
 * busy until its own is answered — another card's press waits its turn, never dropped. A refusal says
 * `› attachRefusalText`'s sentence — the form's under the form, an attachment's on its card —; every refusal but the
 * engine's reads the view anew (a lost POST the server attached anyway shows its file, the form then cleared). The newest
 * answer wins: a write's counts from its answer, a read's from its sending, so a read sent before a write answered never
 * overwrites it. A portal pick preselects the kind its title suggests until he picks one himself. The portal list is read
 * when „Aus dem Uni-Portal“ first opens and kept across later reads that do not ask for it (an older answer still brings it).
 *
 * With `module` instead of a lecture (owner, 2026-11-05): the same, on `/api/concepts/seminar` (the module's view, its form:
 * semester, subject, the file or portal did, language), the kind always „Seminar“, the library read anew instead of a
 * lecture; a 409 of the engine empties the section as a 404 does (no module view answers 404).
 */
export function useConceptAttach({ lectureId = "", module, language, host }: UseConceptAttachParams) {
  const semester = module ? module.semester : null, subjectMain = module?.subjectMain ?? "";
  const seminar = semester !== null;
  const home = seminar ? `module:${semester}|${subjectMain}` : lectureId;
  const [view, setView] = useState<AttachView | SeminarView | null>(null);
  /** The last read failed (null before the first answer); `gone`: the lecture is no team lecture of his (404). */
  const [loadState, setLoadState] = useState<"ok" | "failed" | "gone" | null>(null);
  const [kind, setKind] = useState<AttachKind | null>(seminar ? "seminar" : null);
  const [file, setFile] = useState<File | null>(null);
  const [uniDid, setUniDid] = useState<string | null>(null);
  const [uniOpen, setUniOpen] = useState(false);
  const [uniLoading, setUniLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  /** A card's refused action: its attachment and the sentence. */
  const [cardError, setCardError] = useState<{ id: string; text: string } | null>(null);
  /** The cards with a request queued or under way. */
  const [busyIds, setBusyIds] = useState<readonly string[]>([]);
  const [removeArmedId, setRemoveArmedId] = useState<string | null>(null);

  // Live mirrors for the async paths: the host the last render lent, the statuses last shown, the request order.
  const hostRef = useRef(host);
  useEffect(() => { hostRef.current = host; }, [host]);
  const statusRef = useRef<ReadonlyMap<string, AttachStatus>>(shownStatuses.get(home) ?? new Map());
  const sentRef = useRef(0);
  const appliedRef = useRef(0);
  const sendingRef = useRef(false);
  /** Per card its requests queued or under way; the queue they run in, one at a time. */
  const pendingRef = useRef<ReadonlyMap<string, number>>(new Map());
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  /** He picked the kind himself: a portal pick no longer preselects it. */
  const kindChosenRef = useRef(false);
  const armRef = useRef<{ id: string; at: number } | null>(null);
  /** Mappings that ended: each one more read and host reload a poll later. */
  const [ends, setEnds] = useState(0);

  /** The plan may have changed: the balance, this lecture's detail (a module's seminars: the library), the deck. */
  const reloadHost = useCallback(() => {
    const h = hostRef.current;
    h.refreshBalance();
    if (seminar) h.reloadLibrary?.(); else h.reloadLecture?.(lectureId);
    h.reloadDeck();
  }, [lectureId, seminar]);
  /** An answer that is this section's view: this lecture's (any lecture's for a GET, `isView`) or this module's. */
  const isMine = useCallback((body: unknown, ownOnly: boolean): body is AttachView | SeminarView =>
    (seminar ? isSeminarView(body, semester, subjectMain) : isView(body) && (!ownOnly || body.lectureId === lectureId)), [seminar, semester, subjectMain, lectureId]);
  /** A refusal's sentence; a module's seminars say the engine's own way. */
  const refusalText = useCallback((status: number, error: string | null) =>
    (seminar && status === 409 && error === "engine" ? attachText("seminarEngine", language) : attachRefusalText(status, error, language)), [seminar, language]);

  /** Show a view answered for `seq`, unless a later one was shown (an older one still brings its portal list); a mapping that
   *  ended reloads the host now and once more a poll later. */
  const apply = useCallback((next: AttachView | SeminarView, seq: number) => {
    if (seq < appliedRef.current) {
      if (next.uni !== undefined) setView((prev) => (prev && prev.uni === undefined ? { ...prev, uni: next.uni } : prev));
      return;
    }
    appliedRef.current = seq;
    const ended = attachEnded(statusRef.current, next.attachments);
    statusRef.current = new Map(next.attachments.map((a) => [a.id, a.status]));
    shownStatuses.set(home, statusRef.current);
    setView((prev) => (next.uni === undefined && prev?.uni ? { ...next, uni: prev.uni } : next));
    setLoadState("ok");
    if (ended) { reloadHost(); setEnds((n) => n + 1); }
  }, [home, reloadHost]);

  /** GET the view (with the portal's files when `uni`), the view answered or null; a 404 empties the section. */
  const load = useCallback(async (uni = false): Promise<AttachView | SeminarView | null> => {
    const seq = ++sentRef.current;
    const at = seminar ? `semester=${semester}&subjectMain=${encodeURIComponent(subjectMain)}` : `lectureId=${encodeURIComponent(lectureId)}`;
    const q = `${at}&language=${encodeURIComponent(language)}${uni ? "&uni=1" : ""}`;
    const r = await send(`${seminar ? SEMINAR_BASE : BASE}?${q}`);
    if (isMine(r.body, false) && r.status === 200) { apply(r.body, seq); return r.body; }
    if (seq < appliedRef.current) return null;
    if (r.status === 404 || (seminar && r.status === 409)) {
      statusRef.current = new Map();
      shownStatuses.delete(home);
      setView(null);
      setLoadState("gone");
    } else {
      setLoadState((s) => (s === "ok" ? s : "failed"));
    }
    return null;
  }, [seminar, semester, subjectMain, lectureId, language, home, isMine, apply]);

  // The first read, from a timer: a mount StrictMode undoes at once sends none.
  useEffect(() => {
    const t = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(t);
  }, [load]);

  // A module's study scope was switched („Nur T1“, „Nur Kontrollfragen“): what rests, and what the section says about it,
  // changed on the server without a request of its own (`concept-attach-view.ts › attachStale`).
  useEffect(() => onAttachStale(() => { void load(); }), [load]);

  // The poll: while the server says a mapping is open, read again after its `pollMs` (a hidden page only reschedules).
  const pollMs = view?.pollMs ?? null;
  const pollRef = useRef(pollMs);
  useEffect(() => { pollRef.current = pollMs; }, [pollMs]);
  const polling = pollMs !== null;
  useEffect(() => {
    if (!polling) return;
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible") await load();
      if (!stopped) timer = window.setTimeout(() => { void tick(); }, pollRef.current ?? ATTACH_POLL_MS);
    };
    timer = window.setTimeout(() => { void tick(); }, pollRef.current ?? ATTACH_POLL_MS);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [polling, load]);

  // A mapping that ended: the reducer writes the plan after it records the mapping, so the view and the host once more later.
  useEffect(() => {
    if (!ends) return;
    const t = window.setTimeout(() => { void load().then(() => reloadHost()); }, ATTACH_POLL_MS);
    return () => window.clearTimeout(t);
  }, [ends, load, reloadHost]);

  // „Entfernen“ arms first; the arm lapses after ARM_CONFIRM_MS.
  useEffect(() => {
    if (!removeArmedId) return;
    const t = window.setTimeout(() => { armRef.current = null; setRemoveArmedId(null); }, ARM_CONFIRM_MS);
    return () => window.clearTimeout(t);
  }, [removeArmedId]);

  const pickKind = useCallback((k: AttachKind) => { if (!sendingRef.current) { kindChosenRef.current = true; setKind(k); setFormError(null); } }, []);
  /** A file from his disk replaces a picked portal file. */
  const pickFile = useCallback((f: File | null) => {
    if (sendingRef.current || !f) return;
    setFile(f);
    setUniDid(null);
    setFormError(null);
  }, []);
  /** A portal file replaces a picked one and preselects the kind its title suggests — unless he picked a kind himself. */
  const pickUni = useCallback((did: string, suggested: AttachKind) => {
    if (sendingRef.current) return;
    setUniDid(did);
    setFile(null);
    if (!kindChosenRef.current && !seminar) setKind(suggested);
    setFormError(null);
  }, [seminar]);
  /** „Aus dem Uni-Portal“ opens or closes the portal list; the first opening reads it. */
  const toggleUni = useCallback(async () => {
    const open = !uniOpen;
    setUniOpen(open);
    if (!open || view?.uni) return;
    setUniLoading(true);
    await load(true);
    setUniLoading(false);
  }, [uniOpen, view, load]);

  /** „Anhängen“: kind and a file first (else the form's sentence); refused, its sentence and the view read anew (but for the
   *  engine's: the deck); done — or a lost answer whose re-read shows a new file —, an empty form. */
  const attach = useCallback(async () => {
    if (sendingRef.current) return;
    if (!kind || (!file && !uniDid)) { setFormError(attachText(seminar ? "seminarForm" : "form", language)); return; }
    sendingRef.current = true;
    setSending(true);
    setFormError(null);
    const form = new FormData();
    if (seminar) {
      form.append("semester", String(semester));
      form.append("subjectMain", subjectMain);
    } else {
      form.append("lectureId", lectureId);
      form.append("kind", kind);
    }
    form.append("language", language);
    if (file) form.append("file", file);
    else if (uniDid) form.append("uniDid", uniDid);
    const shown = new Set(statusRef.current.keys());
    const r = await send(seminar ? SEMINAR_BASE : BASE, { method: "POST", body: form }, true);
    const seq = ++sentRef.current;   // after the answer: a read sent while the server wrote never overwrites it
    sendingRef.current = false;
    setSending(false);
    const done = () => {
      setKind(seminar ? "seminar" : null);
      kindChosenRef.current = false;
      setFile(null);
      setUniDid(null);
      setUniOpen(false);
      reloadHost();
    };
    if (r.status === 201) {
      if (isMine(r.body, false)) apply(r.body, seq);
      else void load();
      done();
      return;
    }
    const error = errorOf(r.body);
    setFormError(refusalText(r.status, error));
    if (r.status === 409 && error === "engine") { hostRef.current.reloadDeck(); return; }
    if (r.status === 404 && !seminar) hostRef.current.reloadLecture?.(lectureId);
    const fresh = await load();
    // no answer or a 5xx, yet the server attached it (it never stops a started request): attached after all
    if ((r.status === 0 || r.status >= 500) && fresh?.attachments.some((a) => !shown.has(a.id))) { setFormError(null); done(); }
  }, [kind, file, uniDid, seminar, semester, subjectMain, lectureId, language, isMine, refusalText, apply, reloadHost, load]);

  /** „Prüffragen der Folien nachlesen“ (owner, 2026-11-17): no file — the lecture's own check questions read again and
   *  mapped like a Kontrollfragen file (POST with `deck`); refused, its sentence; a lecture's section only. */
  const readDeck = useCallback(async () => {
    if (sendingRef.current || seminar) return;
    sendingRef.current = true;
    setSending(true);
    setFormError(null);
    const form = new FormData();
    form.append("lectureId", lectureId);
    form.append("deck", "1");
    form.append("language", language);
    const r = await send(BASE, { method: "POST", body: form }, true);
    const seq = ++sentRef.current;   // after the answer: a read sent while the server wrote never overwrites it
    sendingRef.current = false;
    setSending(false);
    if (r.status === 201) {
      if (isMine(r.body, false)) apply(r.body, seq);
      else void load();
      reloadHost();
      return;
    }
    const error = errorOf(r.body);
    setFormError(refusalText(r.status, error));
    if (r.status === 409 && error === "engine") { hostRef.current.reloadDeck(); return; }
    if (r.status === 404) hostRef.current.reloadLecture?.(lectureId);
    void load();
  }, [seminar, lectureId, language, isMine, refusalText, apply, reloadHost, load]);

  /** Each card's busy mark: its requests queued or under way. */
  const pend = useCallback((id: string, step: 1 | -1) => {
    const next = new Map(pendingRef.current);
    const n = (next.get(id) ?? 0) + step;
    if (n > 0) next.set(id, n); else next.delete(id);
    pendingRef.current = next;
    setBusyIds([...next.keys()]);
  }, []);
  /** A PATCH or DELETE of attachment `id`, queued behind the cards' earlier ones; a card with one waiting takes no second
   *  (but a confirmed „Entfernen“); a refusal goes on its card. */
  const act = useCallback((id: string, action: AttachAction | "delete"): Promise<void> => {
    if (pendingRef.current.has(id) && action !== "delete") return queueRef.current;
    pend(id, 1);
    setCardError((e) => (e?.id === id ? null : e));
    const run = async () => {
      const url = `${seminar ? SEMINAR_BASE : BASE}/${encodeURIComponent(id)}`;
      const r = action === "delete"
        ? await send(url, { method: "DELETE" })
        : await send(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, language }) });
      const seq = ++sentRef.current;   // after the answer, as „Anhängen“'s
      pend(id, -1);
      const ok = action === "delete" ? r.status === 200 : r.status === 200 && isMine(r.body, false);
      if (!ok) setCardError({ id, text: refusalText(r.status, errorOf(r.body)) });
      // the PATCH answers the view of the attachment's first topic lecture: this lecture's own is read when it is another
      if (ok && action !== "delete" && isMine(r.body, true)) apply(r.body, seq);
      else await load();
      // the plan changed (a focus switch, a remove; a remove that failed half-way left the file off) — or it may have
      if (action === "focus_on" || action === "focus_off" || action === "delete") reloadHost();
    };
    const turn = queueRef.current.then(run);
    queueRef.current = turn.catch(() => {});
    return turn;
  }, [seminar, language, isMine, refusalText, apply, load, reloadHost, pend]);

  const setFocus = useCallback((id: string, on: boolean) => act(id, on ? "focus_on" : "focus_off"), [act]);
  const remap = useCallback((id: string) => act(id, "remap"), [act]);
  const retry = useCallback((id: string) => act(id, "retry"), [act]);
  /** „Entfernen“: the first press arms the card („Wirklich entfernen?“), a second within ARM_CONFIRM_MS removes it. */
  const remove = useCallback((id: string) => {
    const now = Date.now(), armed = armRef.current;
    if (!armed || armed.id !== id || now - armed.at >= ARM_CONFIRM_MS) {
      armRef.current = { id, at: now };
      setRemoveArmedId(id);
      return;
    }
    armRef.current = null;
    setRemoveArmedId(null);
    void act(id, "delete");
  }, [act]);
  const reload = useCallback(() => { void load(); }, [load]);

  return {
    view, loadState, kind, file, uniDid, uniOpen, uniLoading, sending, formError, cardError, busyIds, removeArmedId,
    pickKind, pickFile, pickUni, toggleUni, attach, readDeck, setFocus, remap, retry, remove, reload,
  };
}

export type UseConceptAttachResult = ReturnType<typeof useConceptAttach>;
