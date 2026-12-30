"use client";
// concepts · useConceptGraph: a team module card's „Zusammenhänge“ — the module graph, „Zusammenführen“, „Getrennt lassen“, „Kein Zusammenhang“

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SheetHost } from "@/hooks/useConceptSheetUpload";
import type { GraphRequest, ModuleGraphView } from "@/lib/concepts/library-views";
import { graphRefusalText } from "@/lib/concepts/library-sync";
import { requestTimeout } from "@/lib/concepts/runde-sync";

// useLayoutEffect on the client (the live mirrors are current before the read's effect), useEffect
// during the SSR pass (silences React's server warning). (PP-1, hooks rule 9)
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface UseConceptGraphParams {
  /** The section may read and send (ConceptGraph: a module with a code); false keeps the hook inert. */
  active: boolean;
  /** The module card's code: GET /api/concepts/graph?module=<code>. */
  moduleCode: string;
  language: string;
  /** The desk's re-reads (`useConceptDesk.ts`' library bundle, the sheet section's host): after a merge, „Getrennt lassen“ or
   *  „Kein Zusammenhang“ the library's summary (the card's „{n} offen“) and the deck (the day's merge lines) are read anew;
   *  absent: only the graph is. */
  host?: SheetHost;
}

const JSON_POST = { method: "POST", headers: { "Content-Type": "application/json" } } as const;

/** A reply that is a module graph (anything else counts as no answer). */
const isGraph = (x: unknown): x is ModuleGraphView =>
  !!x && typeof x === "object" && typeof (x as ModuleGraphView).moduleCode === "string"
  && Array.isArray((x as ModuleGraphView).edges) && Array.isArray((x as ModuleGraphView).proposals);

/**
 * Called only by ConceptGraph.tsx (hooks rule 2), one per open „Zusammenhänge“ of a team module card (book §6.7). Inert while
 * !active: no request, timer or listener; every control returns first.
 *
 * It reads the module's graph once as it turns active (GET /api/concepts/graph?module=, `loading` until that first read is
 * in); a read applies only while no newer read or answer came (an older reply never wins). `merge`, `separate` and
 * `removeEdge` post a `GraphRequest` — one request per proposal or edge at a time (`busy` names them; a second tap meanwhile
 * sends nothing) — and the server's answer becomes the view: an answer for another module (a cross-module proposal's target,
 * an edge's other end) is not this card's, so its own graph is read anew instead; then the library and the deck are read anew
 * (`host`). A refusal or no reply says `library-sync.ts › graphRefusalText`'s sentence in `error` (kept until his next tap,
 * so the re-read never wipes it) and reads the graph, the library and the deck anew. A failed read says so in `error`.
 * Every request gives up after `runde-sync.ts › requestTimeout`.
 */
export function useConceptGraph({ active, moduleCode, language, host }: UseConceptGraphParams) {
  const de = language !== "english"; // German unless the account is English
  const code = moduleCode.trim();
  const [view, setView] = useState<ModuleGraphView | null>(null);
  /** The module whose first read is in (answered or failed): `loading` until it is this card's. */
  const [readFor, setReadFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  // Live mirrors: the desk's host is a new object every render, the language rarely changes — neither re-reads the graph.
  const hostRef = useRef(host);
  const deRef = useRef(de);
  useIsoLayoutEffect(() => {
    hostRef.current = host;
    deRef.current = de;
  }, [host, de]);
  /** Reads and answers, numbered: a reply applies only while it is the newest. */
  const seqRef = useRef(0);
  /** The proposals and edges with a request out (a second tap before the next render sends nothing). */
  const busyRef = useRef<ReadonlySet<string>>(new Set());

  const load = useCallback(async () => {
    if (!active || !code) return;
    const seq = ++seqRef.current;
    let read: ModuleGraphView | null = null, failed = true;
    try {
      const res = await fetch(`/api/concepts/graph?module=${encodeURIComponent(code)}`, { signal: requestTimeout(globalThis.AbortSignal) });
      const json = (await res.json().catch(() => null)) as unknown;
      if (res.ok && isGraph(json)) { read = json; failed = false; }
      else if (res.status === 409 && (json as { error?: unknown } | null)?.error === "engine") {
        // the account is back on the ladder: the library and the deck as the server has them (the card leaves with the summary)
        hostRef.current?.reloadLibrary();
        hostRef.current?.reloadDeck();
      }
    } catch (err) {
      console.error("Failed to load the module graph:", err);
    }
    if (seq !== seqRef.current) return; // a newer read or answer is in
    if (read) setView(read);
    // a refusal's sentence stays: the read it asked for must not wipe it
    else if (failed) setError((e) => e ?? (deRef.current ? "Zusammenhänge konnten nicht geladen werden." : "Couldn't load the connections."));
    setReadFor(code);
  }, [active, code]);

  // The first read as the section turns active (and anew for another module).
  useEffect(() => {
    if (!active) return;
    void load();
  }, [active, load]);

  const send = useCallback(async (id: string, req: GraphRequest) => {
    if (!active || !id || busyRef.current.has(id)) return;
    busyRef.current = new Set([...busyRef.current, id]);
    setBusy(busyRef.current);
    setError(null);
    let status = 0, refusal: string | null = null, answer: ModuleGraphView | null = null;
    try {
      const res = await fetch("/api/concepts/graph", { ...JSON_POST, body: JSON.stringify(req), signal: requestTimeout(globalThis.AbortSignal) });
      status = res.status;
      const json = (await res.json().catch(() => null)) as unknown;
      if (res.ok && isGraph(json)) answer = json;
      else if (!res.ok && typeof (json as { error?: unknown } | null)?.error === "string") refusal = (json as { error: string }).error;
    } catch (err) {
      console.error("Failed to send the graph tap:", err);
    } finally {
      busyRef.current = new Set([...busyRef.current].filter((x) => x !== id));
      setBusy(busyRef.current);
    }
    const ok = status >= 200 && status < 300;
    if (answer && answer.moduleCode === code) {
      ++seqRef.current; // a read still out is older than this answer
      setView(answer);
    } else {
      if (!ok) setError(graphRefusalText(status, refusal, deRef.current));
      await load(); // taken but not this card's graph (or unreadable), refused or unanswered: the graph as the server has it
    }
    hostRef.current?.reloadLibrary();
    hostRef.current?.reloadDeck();
  }, [active, code, load]);

  /** „Zusammenführen“ on a proposal (its edge id). */
  const merge = useCallback((id: string) => send(id, { action: "merge", proposalId: id }), [send]);
  /** „Getrennt lassen“: the proposal is rejected for good. */
  const separate = useCallback((id: string) => send(id, { action: "separate", proposalId: id }), [send]);
  /** „Kein Zusammenhang“ on an edge row. */
  const removeEdge = useCallback((id: string) => send(id, { action: "remove_edge", edgeId: id }), [send]);

  return { view, loading: active && !!code && readFor !== code, error, busy, merge, separate, removeEdge, reload: load };
}

export type UseConceptGraphResult = ReturnType<typeof useConceptGraph>;
