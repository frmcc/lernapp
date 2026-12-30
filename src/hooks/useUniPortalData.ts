"use client";
// uni · useUniPortalData: the Uni-Portal tab's data — the mirror snapshot, manual, silent and
// delegated sync, the live refresh and sync timers, the tab switch, the Materialien folders,
// „gelesen“ and NotebookLM.

import { useCallback, useEffect, useRef, useState } from "react";
import type { useToasts } from "@/components/ui/Toast";
import { isUnread } from "@/lib/uni/uni-material-kinds";
import { berlinParts } from "@/lib/uni/uni-schedule";
import { onTouchAfterIdle, touchedWithin } from "@/lib/ui/recent-touch";
import {
  DELEGATE_POLL_MS,
  DELEGATE_WAIT_MS,
  LIVE_REFRESH_MS,
  LIVE_SYNC_MS,
  STALE_MS,
  type UniData,
  type UniMaterialRow,
  type UniTab,
} from "@/lib/uni/uni-portal-rows";

/** Which files a „gelesen“ write takes (POST /api/uni/read): these dids, or every unread file of the account. */
type ReadSelection = { dids: string[] } | { all: true };

/** How long a file opened here reads as read before the server has marked it (`/api/uni/file` does, after the download). */
const OPENED_HOLD_MS = 120_000;

export function useUniPortalData({ language, addToast }: { language: string; addToast: ReturnType<typeof useToasts>["addToast"] }) {
  const de = language === "german";
  const locale = de ? "de-DE" : "en-GB";
  const [data, setData] = useState<UniData | null>(null);
  /** The Berlin day („YYYY-MM-DD“) of the last read — the Materialien day labels and „Frühere Module“ count from it.
   *  Set with each read, never during a render. */
  const [today, setToday] = useState("");
  const [tab, setTab] = useState<UniTab>("plan");
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncBlocked, setSyncBlocked] = useState(false);
  const [openMail, setOpenMail] = useState<string | null>(null);
  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set());
  const [materialSearch, setMaterialSearch] = useState("");
  /** Scopes whose "create" request is in flight, so a double tap cannot start
   *  two runs before the server's own guard has a row to see. */
  const [notebookBusy, setNotebookBusy] = useState<Set<string>>(new Set());
  const [notebookNote, setNotebookNote] = useState<string | null>(null);
  const [showConnect, setShowConnect] = useState(false);
  const autoSynced = useRef(false);
  const syncingRef = useRef(false);
  // The server's CURRENT snapshot (without the `opened` overlay), read inside the
  // delegated-sync wait loop (the callback's closure would hold the mount-time
  // value) and by a card's „Alle gelesen“.
  const dataRef = useRef<UniData | null>(null);
  /** Files opened here that the server has not marked yet (did → when): a read during the download keeps them read, so
   *  the unread dot does not come back meanwhile. Dropped once the server no longer has the file unread, or after
   *  OPENED_HOLD_MS (a failed download shows the dot again). */
  const opened = useRef(new Map<string, number>());

  // Signature of the last payload rendered. A background poll that brings
  // nothing new must not call setData at all — no re-render, no chance of a
  // flicker, and open folders/mails/scroll stay exactly as they are.
  const signature = useRef<string>("");

  const refresh = useCallback(async (): Promise<UniData | null> => {
    try {
      const res = await fetch("/api/uni/data");
      if (!res.ok) return null;
      const d: UniData = await res.json();
      dataRef.current = d;
      setToday(berlinParts(Date.now()).dayKey);
      const now = Date.now();
      for (const [did, at] of opened.current) {
        if (now - at > OPENED_HOLD_MS || !d.materials.some((m) => m.did === did && isUnread(m))) opened.current.delete(did);
      }
      const shown: UniData = opened.current.size === 0 ? d : {
        ...d,
        materials: d.materials.map((m) => {
          const at = opened.current.get(m.did);
          return at === undefined ? m : { ...m, readAt: new Date(at).toISOString() };
        }),
      };
      const sig = JSON.stringify(shown);
      if (sig !== signature.current) {
        signature.current = sig;
        setData(shown);
      }
      return d;
    } catch {
      return null;
    }
  }, []);

  const sync = useCallback(async () => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    setSyncError(null);
    setSyncBlocked(false);
    try {
      const before = dataRef.current?.lastSyncAt ?? null;
      const res = await fetch("/api/uni/sync", { method: "POST" });
      if (res.status === 202) {
        // This server's egress is blocked (never production in europe-west3)
        // and no uni worker took the sync — the request is now marked in the
        // DB, and the hourly uni-portal-sync sweep or the optional Mac agent
        // serves it. Only the agent is quick enough for this wait, hence the
        // message below. Watch for lastSyncAt to move; the mirror updates the
        // moment it does.
        setSyncBlocked(true);
        const deadline = Date.now() + DELEGATE_WAIT_MS;
        let served = false;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, DELEGATE_POLL_MS));
          const d = await refresh();
          if (d?.lastSyncAt && d.lastSyncAt !== before) { served = true; break; }
        }
        if (served) {
          setSyncBlocked(false);
        } else {
          setSyncError(de
            ? "Der Mac-Agent hat nicht reagiert — läuft er? (npm run uni:agent bzw. der launchd-Job)"
            : "The Mac agent did not respond — is it running? (npm run uni:agent or the launchd job)");
        }
      } else if (!res.ok) {
        const body: { error?: string; code?: string } = await res.json().catch(() => ({}));
        setSyncBlocked(body.code === "blocked");
        setSyncError(body.error ?? (de ? "Synchronisierung fehlgeschlagen" : "Sync failed"));
      }
    } catch {
      setSyncError(de ? "Synchronisierung fehlgeschlagen — Netzwerk" : "Sync failed — network");
    } finally {
      await refresh();
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [refresh, de]);

  /**
   * A sync nobody sees: no spinner, no status flapping, no error banner. Used
   * by the live loop below, where a failure is not news — the next tick tries
   * again and the manual button still reports properly.
   */
  const silentSync = useCallback(async () => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    try {
      await fetch("/api/uni/sync", { method: "POST" });
    } catch {
      /* transient — the next tick retries */
    } finally {
      syncingRef.current = false;
      await refresh();
    }
  }, [refresh]);

  const openTab = useCallback((next: UniTab) => setTab(next), []);

  /** Opens or closes a Materialien card or drawer (keyed by folder name, a drawer by its own key). */
  const toggleFolder = useCallback((key: string) =>
    setOpenFolders((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    }), []);

  /** Rows flip in place before the server answers. The signature is reset, so the next read renders the server's truth
   *  even when it equals the last snapshot — a refused write snaps back instead of staying painted. */
  const patchRead = useCallback((hit: (m: UniMaterialRow) => boolean, readAt: string | null) => {
    signature.current = "";
    setData((d) => d && { ...d, materials: d.materials.map((m) => (hit(m) ? { ...m, readAt } : m)) });
  }, []);

  /**
   * The app's „gelesen“ through POST /api/uni/read (`src/lib/uni/uni-material-read.ts › markMaterialsRead`): `{ all: true }`
   * every unread file, `{ dids }` those files, `read: false` the undo. Optimistic, then a re-read. Answers the dids the
   * server really flipped (what an undo sends back), or null when nothing was stored. Keepalive: a link row's mark rides
   * along while the new tab takes the focus.
   */
  const markRead = useCallback(async (sel: ReadSelection, read = true): Promise<string[] | null> => {
    const wanted = "dids" in sel ? new Set(sel.dids) : null;
    if (!read) wanted?.forEach((did) => opened.current.delete(did)); // an undo is never held read
    patchRead((m) => (wanted ? wanted.has(m.did) && (m.readAt === null) === read : isUnread(m)), read ? new Date().toISOString() : null);
    try {
      const res = await fetch("/api/uni/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(read ? sel : { ...sel, read: false }),
        keepalive: true,
      });
      if (!res.ok) return null;
      const body: { changed?: string[] } = await res.json().catch(() => ({}));
      return body.changed ?? [];
    } catch {
      return null;
    } finally {
      await refresh();
    }
  }, [patchRead, refresh]);

  /** A row was opened: it reads as read at once. A file is marked by the server once it has downloaded (`/api/uni/file`),
   *  `opened` holds it read until then; a link row never reaches the server, so it posts its own mark. */
  const markOpened = useCallback((m: UniMaterialRow) => {
    if (!isUnread(m)) return;
    if (m.fileType === "LINK") { void markRead({ dids: [m.did] }); return; }
    const at = Date.now();
    opened.current.set(m.did, at);
    patchRead((x) => x.did === m.did, new Date(at).toISOString());
  }, [markRead, patchRead]);

  /** „Alle als gelesen“ — every unread file, or those of one card's rows (`dids`) the SERVER still has unread, so a file
   *  whose download is running is marked too — with „Rückgängig“ in the toast. The undo sends back exactly the dids this
   *  flipped, so a file read before stays read. */
  const markAllRead = useCallback(async (dids?: string[]) => {
    const notSaved = () => addToast("error", de ? "Nicht gespeichert — bitte nochmal versuchen." : "Not saved — please try again.");
    const unread = new Set(dataRef.current?.materials.filter(isUnread).map((m) => m.did));
    const mine = dids?.filter((did) => unread.has(did));
    if (mine?.length === 0) return;
    const changed = await markRead(mine ? { dids: mine } : { all: true });
    if (changed === null) { notSaved(); return; }
    if (changed.length === 0) return;
    const n = changed.length;
    addToast("undo", de ? `${n} ${n === 1 ? "Datei" : "Dateien"} als gelesen markiert.` : `${n} file${n === 1 ? "" : "s"} marked as read.`, {
      action: {
        label: de ? "Rückgängig" : "Undo",
        onClick: () => { void markRead({ dids: changed }, false).then((back) => { if (back === null) notSaved(); }); },
      },
    });
  }, [markRead, addToast, de]);

  /** Starts a NotebookLM notebook for a folder, a file or everything organisational (scope "org", whose files the server
   *  works out), keyed the way the server keys it; the answer lands in `notebookNote`, the notebook's state in the next
   *  snapshot. */
  const createNotebook = useCallback(async (scope: "folder" | "material" | "org", scopeKey: string) => {
    const id = `${scope}:${scopeKey}`;
    setNotebookBusy((prev) => new Set(prev).add(id));
    try {
      const res = await fetch("/api/uni/notebook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, scopeKey }),
      });
      const body: { error?: string; reason?: string; sources?: number; total?: number } = await res.json().catch(() => ({}));
      if (res.status === 202) {
        const n = body.sources ?? 0;
        // NotebookLM's per-notebook limit cut the oldest files (`src/lib/uni/uni-notebook.ts › NLM_MAX_SOURCES`).
        const cut = (body.total ?? 0) > n
          ? (de ? ` (die neuesten ${n} von ${body.total} — mehr nimmt ein NotebookLM-Notebook nicht)` : ` (the newest ${n} of ${body.total} — a NotebookLM notebook takes no more)`)
          : "";
        const wait = n > 20 ? (de ? "Das dauert einige Minuten." : "This takes a few minutes.") : (de ? "Das dauert einen Moment." : "This takes a moment.");
        setNotebookNote(de
          ? `Notebook wird erstellt — ${n} ${n === 1 ? "Datei wird" : "Dateien werden"} hochgeladen${cut}. ${wait}`
          : `Creating the notebook — uploading ${n} file${n === 1 ? "" : "s"}${cut}. ${wait}`);
      } else {
        setNotebookNote(body.error ?? body.reason ?? (de ? "Notebook konnte nicht gestartet werden" : "Could not start the notebook"));
      }
    } catch {
      setNotebookNote(de ? "Notebook konnte nicht gestartet werden — Netzwerk" : "Could not start the notebook — network");
    } finally {
      setNotebookBusy((prev) => { const n = new Set(prev); n.delete(id); return n; });
      await refresh();
    }
  }, [de, refresh]);

  useEffect(() => {
    (async () => {
      const d = await refresh();
      // Stale mirror → sync in the background, once per mount.
      if (d?.configured && !autoSynced.current && !d.syncing) {
        const last = d.lastSyncAt ? new Date(d.lastSyncAt).getTime() : 0;
        if (Date.now() - last > STALE_MS) {
          autoSynced.current = true;
          sync();
        }
      }
    })();
  }, [refresh, sync]);

  /**
   * Live loop while the tab is open and touched in the last 10 min (a page nobody
   * touches stops polling, so it never keeps the server up; the first touch
   * re-reads at once): sync every 5 minutes and re-read the mirror every
   * minute, both SILENTLY. Two rules keep it seamless:
   *   • nothing runs while the page is hidden (no background portal traffic,
   *     and no burst of state updates the moment you come back);
   *   • coming back visible re-reads immediately and syncs only if the mirror
   *     has actually gone stale — so switching apps for 20 seconds costs
   *     nothing.
   * Combined with the signature check in refresh(), a tick that finds nothing
   * new touches no React state at all.
   */
  useEffect(() => {
    if (!data?.configured) return;
    const visible = () => typeof document === "undefined" || document.visibilityState === "visible";

    const refreshTimer = setInterval(() => { if (visible() && touchedWithin()) refresh(); }, LIVE_REFRESH_MS);
    const syncTimer = setInterval(() => {
      if (!visible() || !touchedWithin()) return;
      const last = dataRef.current?.lastSyncAt ? new Date(dataRef.current.lastSyncAt).getTime() : 0;
      // Another device (or the hourly schedule) may have synced in the
      // meantime — then this tick has nothing to do.
      if (Date.now() - last >= LIVE_SYNC_MS - 30_000) silentSync();
    }, LIVE_SYNC_MS);

    const onVisible = () => {
      if (!visible()) return;
      refresh();
      const last = dataRef.current?.lastSyncAt ? new Date(dataRef.current.lastSyncAt).getTime() : 0;
      if (Date.now() - last > LIVE_SYNC_MS) silentSync();
    };
    document.addEventListener("visibilitychange", onVisible);
    // the first touch after an idle stretch: re-read the mirror now (never a sync, which would swallow a first tap on
    // „Synchronisieren“ — the 5-minute timer syncs on its own while he is there)
    const offWake = onTouchAfterIdle(() => { if (visible()) refresh(); });
    return () => {
      clearInterval(refreshTimer);
      clearInterval(syncTimer);
      document.removeEventListener("visibilitychange", onVisible);
      offWake();
    };
  }, [data?.configured, refresh, silentSync]);

  return {
    de,
    locale,
    data,
    today,
    tab,
    syncing,
    syncError,
    syncBlocked,
    openMail,
    setOpenMail,
    openFolders,
    toggleFolder,
    materialSearch,
    setMaterialSearch,
    notebookBusy,
    notebookNote,
    createNotebook,
    markOpened,
    markAllRead,
    showConnect,
    setShowConnect,
    refresh,
    sync,
    openTab,
  };
}

export type UseUniPortalDataResult = ReturnType<typeof useUniPortalData>;
