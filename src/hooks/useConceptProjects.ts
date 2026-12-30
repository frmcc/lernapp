"use client";
// concepts · useConceptProjects: the Referat section — his projects and their own day, the form's writes, a source's upload run

import { useCallback, useEffect, useRef, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";
import type { ProjectDraft, ProjectStatus, ProjectsResponse } from "@/lib/concepts/concept-project";
import { STREAM_TIMEOUT_MS, readNdjsonStream } from "@/lib/jobs/ndjson-stream";

export interface UseConceptProjectsParams {
  /** The `concepts` grant on the team engine: only then is there a project to read. */
  active: boolean;
  activeTab: string;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
  /** After a source's upload (a metered run, hooks rule 7). */
  refreshBalance: () => void;
  /** 402 on a source's upload: the credits modal. */
  openCredits: () => void;
}

/** The section re-reads itself this often while it is open and something of it is still in work. */
const POLL_MS = 60_000;
const JSON_POST = { method: "POST", headers: { "Content-Type": "application/json" } } as const;

/** Is something of the projects still in work — a source building, a question being written? */
const inWork = (d: ProjectsResponse | null): boolean =>
  !!d?.projects.some((p) => p.status === "active" && (p.sources.some((s) => s.buildState === "building" || s.buildState === "facts") || (p.day?.writing ?? 0) > 0));

/**
 * Called only by DashboardClient (hooks rule 2). Inert without `active`, and until the Referat tab is opened: no fetch
 * and no timer before it (docs/concepts-project.md).
 *
 * The section reads GET /api/concepts/projects when its tab opens, after each of its own writes, and every minute while
 * the tab is open and a source builds or a question is still written. Writes post {action} to the same route. A source
 * goes to POST /api/concepts/upload with `projectId` — the lecture upload's own run (multipart, NDJSON), ONE request per
 * picked file, so each source is a run with its own caps: its lines are shown under the project until the stream ends
 * (`done{continued}`: the team goes on in the background), then the section and the balance are read anew. Leaving the
 * page ends the read, never a run that was taken. A source is deleted through the lecture delete.
 */
export function useConceptProjects({ active, activeTab, addToast, language, refreshBalance, openCredits }: UseConceptProjectsParams) {
  const de = language !== "english"; // German unless the account is English
  const [data, setData] = useState<ProjectsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  /** The write under way: "create", a project's id, or the id of a source being deleted. */
  const [saving, setSaving] = useState<string | null>(null);
  /** A source's upload under way, by project id: the run's latest line. */
  const [uploading, setUploading] = useState<Readonly<Record<string, string>>>({});
  const readsRef = useRef(new Set<AbortController>());
  const sendingRef = useRef(new Set<string>());
  useEffect(() => {
    const reads = readsRef.current;
    return () => { for (const read of reads) read.abort(); };
  }, []);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/concepts/projects", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setData((await res.json()) as ProjectsResponse);
      setFailed(false);
    } catch (err) {
      console.error("Failed to read the projects:", err);
      setFailed(true);
    }
  }, []);

  // The tab's read: once as it opens (a task of its own, so the read's state lands outside the effect), then every
  // minute while something of it is in work.
  const open = active && activeTab === "referat";
  const working = inWork(data) || Object.keys(uploading).length > 0;
  useEffect(() => {
    if (!open) return;
    const first = window.setTimeout(() => void reload(), 0);
    return () => window.clearTimeout(first);
  }, [open, reload]);
  useEffect(() => {
    if (!open || !working) return;
    const poll = window.setInterval(() => void reload(), POLL_MS);
    return () => window.clearInterval(poll);
  }, [open, working, reload]);

  /** One write; true when the server took it. A refusal says why in a toast. */
  const write = useCallback(async (tag: string, body: Record<string, unknown>): Promise<boolean> => {
    setSaving(tag);
    try {
      const res = await fetch("/api/concepts/projects", { ...JSON_POST, body: JSON.stringify(body) });
      if (!res.ok) {
        const reply = (await res.json().catch(() => null)) as { error?: unknown } | null;
        const why = reply?.error;
        addToast("error", why === "exists" ? (de ? "Ein Referat mit diesem Titel gibt es schon." : "A project with this title already exists.")
          : why === "max" ? (de ? "Mehr Referate lassen sich nicht anlegen — lösche ein leeres oder schließe eines ab." : "No more projects can be added — delete an empty one or finish one.")
          : why === "has_sources" ? (de ? "Dieses Referat hat Quellen und bleibt — schließe es ab, statt es zu löschen." : "This project has sources and stays — finish it instead of deleting it.")
          : (de ? "Nicht gespeichert — bitte versuche es erneut." : "Not saved — please try again."));
        return false;
      }
      await reload();
      return true;
    } catch (err) {
      console.error("Failed to save the project:", err);
      addToast("error", de ? "Nicht gespeichert — bitte versuche es erneut." : "Not saved — please try again.");
      return false;
    } finally {
      setSaving(null);
    }
  }, [addToast, de, reload]);

  const create = useCallback((draft: ProjectDraft) => write("create", { action: "create", ...draft }), [write]);
  const update = useCallback((id: string, patch: Partial<ProjectDraft> & { status?: ProjectStatus }) => write(id, { action: "update", id, ...patch }), [write]);
  const remove = useCallback((id: string) => write(id, { action: "delete", id }), [write]);

  /** One file as ONE source of a project — its own upload run, with its own caps (several files in one request would be
   *  one lecture upload sharing one cap set). Follows the run's lines until its stream ends; true when the run was taken. */
  const sendSource = useCallback(async (projectId: string, file: File, onLine: (text: string) => void): Promise<boolean> => {
    const read = new AbortController();
    readsRef.current.add(read);
    let timedOut = false as boolean, streamed = false as boolean, ended = false as boolean, taken = false as boolean;
    const timer = window.setTimeout(() => { timedOut = true; read.abort(); }, STREAM_TIMEOUT_MS);
    const gone = () => read.signal.aborted && !timedOut; // the page left: quiet, the run goes on
    try {
      const form = new FormData();
      form.append("projectId", projectId);
      form.append("language", language);
      form.append("files", file);
      const res = await fetch("/api/concepts/upload", { method: "POST", body: form, signal: read.signal });
      if (!res.ok) {
        const reply = (await res.json().catch(() => null)) as { error?: unknown } | null;
        if (gone()) return false;
        if (res.status === 402) openCredits();
        const why = typeof reply?.error === "string" && res.status !== 402 && res.status !== 409 ? reply.error
          : res.status === 402 ? (de ? "Das Guthaben reicht für diese Quelle nicht." : "The balance does not cover this source.")
          : (de ? "Die Quelle ließ sich nicht hochladen." : "The source could not be uploaded.");
        addToast("error", `${file.name}: ${why}`);
        return false;
      }
      streamed = true;
      await readNdjsonStream(res, (evt) => {
        const d = evt.data, text = typeof d.message === "string" ? d.message.trim() : "";
        if (evt.event === "job") taken = true;
        else if (evt.event === "progress" && text) onLine(text);
        else if (evt.event === "done") ended = true;
        else if (evt.event === "error") {
          ended = true;
          taken = false;
          addToast("error", `${file.name}: ${text || (de ? "Die Quelle ließ sich nicht verarbeiten." : "The source could not be processed.")}`);
        }
      });
      if (!ended) throw new Error("The source's stream ended without its outcome");
    } catch (err) {
      if (gone()) return false;
      console.error("The source's upload broke off:", err);
      // a stream that broke off after the run was taken: the team reads on in the background
      if (!streamed) addToast("error", `${file.name}: ${de ? "nicht gesendet — bitte versuche es erneut." : "not sent — please try again."}`);
    } finally {
      window.clearTimeout(timer);
      readsRef.current.delete(read);
    }
    return taken;
  }, [addToast, de, language, openCredits]);

  /** Sends the picked files as sources of a project, each as a run of its own, all at once (the team's queue takes them
   *  one after another), and shows the runs' lines under the project until every stream has ended. */
  const addSources = useCallback(async (projectId: string, files: readonly File[]) => {
    if (!files.length || sendingRef.current.has(projectId)) return;
    sendingRef.current.add(projectId);
    const line = (text: string) => setUploading((u) => ({ ...u, [projectId]: text }));
    let open = files.length;
    const many = (n: number) => (de ? `${n} von ${files.length} Quellen werden gelesen …` : `${n} of ${files.length} sources are being read …`);
    line(files.length === 1 ? (de ? "Wird hochgeladen …" : "Uploading …") : many(open));
    let taken = 0;
    try {
      const results = await Promise.all(files.map(async (file) => {
        const ok = await sendSource(projectId, file, (text) => { if (files.length === 1) line(text); });
        open -= 1;
        if (files.length > 1 && open > 0) line(many(open));
        return ok;
      }));
      taken = results.filter(Boolean).length;
    } finally {
      sendingRef.current.delete(projectId);
      setUploading((u) => Object.fromEntries(Object.entries(u).filter(([id]) => id !== projectId)));
    }
    if (taken > 0) {
      addToast("success", de ? `${taken} ${taken === 1 ? "Quelle" : "Quellen"} aufgenommen — das Team baut daraus Konzepte und Fragen.`
        : `${taken} ${taken === 1 ? "source" : "sources"} added — the team builds concepts and questions from ${taken === 1 ? "it" : "them"}.`);
    }
    refreshBalance();
    void reload();
  }, [addToast, de, refreshBalance, reload, sendSource]);

  /** Deletes one source of a project (the lecture delete, as the Bibliothek's); true when it is gone. */
  const removeSource = useCallback(async (lectureId: string): Promise<boolean> => {
    setSaving(lectureId);
    try {
      const res = await fetch(`/api/concepts/lectures/${encodeURIComponent(lectureId)}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
      await reload();
      return true;
    } catch (err) {
      console.error("Failed to delete the source:", err);
      addToast("error", de ? "Die Quelle ließ sich nicht löschen." : "The source could not be deleted.");
      return false;
    } finally {
      setSaving(null);
    }
  }, [addToast, de, reload]);

  return { projects: active ? { data, failed, saving, uploading, reload, create, update, remove, addSources, removeSource } : null };
}

export type UseConceptProjectsResult = ReturnType<typeof useConceptProjects>;
export type ConceptProjectsBundle = NonNullable<UseConceptProjectsResult["projects"]>;
