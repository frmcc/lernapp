"use client";

/**
 * The reading library panel — the drag-and-drop face of the Abendkapitel
 * ingestion (docs/daily-reading.md §3). Owner-only (dailyReading grant) and
 * ENGLISH, like the rest of the feature.
 *
 * The shape mirrors the pipeline's split: DROPPING books is instant and free
 * (bytes to storage, a pending row, title from the book's own metadata — the
 * filename never matters), while SUMMARISING is one deliberate "Sync & index"
 * tap that also sweeps the Drive inbox folder. Thirty books dropped at once
 * upload sequentially — one request per book, so one corrupt file costs one
 * book, not the batch — and index in one background run (~40 s per book).
 *
 * `compact` (the team and the classic library): one quiet line — the counts,
 * "Sync & index", "Shelf" — whose shelf (drop zone, note, books) opens on a tap,
 * by itself only for what he does there: while books upload, a note stands, a
 * file is dragged over the line (a drop there uploads). [owner, 2026-11-18] Every
 * arrival finds it folded; books to review or unusable the line names. An upload
 * he starts (the picker, a drop) pins it open until his own tap on "Shelf" closes
 * it, so a finished batch never folds away the books he just added. Off: the full card.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowPathIcon, BookOpenIcon, ChevronDownIcon, CloudArrowUpIcon } from "@heroicons/react/24/outline";
import { accordion } from "@/lib/ui/motion";

interface ShelfBook {
  id: string;
  title: string;
  author: string;
  status: string; // pending | indexed | needs_review | unindexed
  error: string | null;
  chapters: number;
  wordCount: number;
}

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  indexed: { label: "indexed", cls: "text-(--grade-pass-accent)" },
  pending: { label: "waiting for sync", cls: "text-ink-600" },
  needs_review: { label: "needs review", cls: "text-amber-600" },
  unindexed: { label: "unusable", cls: "text-red-600" },
};

export default function ReadingLibraryPanel({ compact = false }: { compact?: boolean }) {
  const [books, setBooks] = useState<ShelfBook[] | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [uploads, setUploads] = useState<{ done: number; total: number; current: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // `compact` only: his own open/closed, null = the shelf follows its reasons (see the header)
  const [shelfOpen, setShelfOpen] = useState<boolean | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Self-scheduling goes through a ref: a callback cannot name itself while it
  // is being declared, and the poll must always call the LATEST refresh.
  const refreshRef = useRef<() => void>(() => {});

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/library/books");
      if (!res.ok) return;
      const data = await res.json();
      setBooks(data.books);
      setSyncing(data.syncing);
      // While a sync runs, keep watching — summaries appear book by book.
      if (pollTimer.current) clearTimeout(pollTimer.current);
      if (data.syncing) pollTimer.current = setTimeout(() => refreshRef.current(), 5_000);
    } catch {
      /* transient — the next poll or interaction retries */
    }
  }, []);
  refreshRef.current = refresh;

  useEffect(() => {
    refresh();
    return () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, [refresh]);

  /** Sequential on purpose — see the header. */
  const uploadFiles = useCallback(
    async (list: FileList | File[]) => {
      setShelfOpen((o) => o ?? true); // compact: his upload pins the shelf (see the header)
      const files = [...list].filter((f) => /\.(epub|pdf)$/i.test(f.name));
      if (!files.length) {
        setNote("Only .epub and .pdf files can join the library.");
        return;
      }
      setNote(null);
      for (let i = 0; i < files.length; i++) {
        setUploads({ done: i, total: files.length, current: files[i].name });
        try {
          const form = new FormData();
          form.append("file", files[i]);
          const res = await fetch("/api/library/books", { method: "POST", body: form });
          if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            setNote(`${files[i].name}: ${body.error ?? `upload failed (${res.status})`}`);
          }
        } catch {
          setNote(`${files[i].name}: upload failed — network`);
        }
      }
      setUploads(null);
      await refresh();
    },
    [refresh],
  );

  // While books upload, leaving the page (a module link in the sidebar or on a card, a reload) asks first: the
  // sequential POSTs die with the page and the remaining files would never go out.
  const uploading = uploads !== null;
  useEffect(() => {
    if (!uploading) return;
    const hold = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [uploading]);

  const startSync = useCallback(async () => {
    setNote(null);
    // Locked from the tap, not from the answer: a second tap while the request is
    // out would race it (the route lets the older one win, but the button should not ask).
    setSyncing(true);
    const res = await fetch("/api/library/sync", { method: "POST" }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (res?.status === 202) {
      setSyncing(true); // again: a shelf read sent before the tap may have answered „not syncing“ meanwhile
      setNote(`Indexing ${body.toIndex} uploaded book(s)${body.inboxListed ? ` and sweeping ${body.inboxListed} in the Drive folder` : ""} — about 40 s per book, on your subscription.`);
    } else {
      setSyncing(false);
      setNote(body.reason ?? body.error ?? "Sync did not start.");
    }
    refresh();
  }, [refresh]);

  const counts = (books ?? []).reduce<Record<string, number>>((m, b) => ({ ...m, [b.status]: (m[b.status] ?? 0) + 1 }), {});
  const pendingCount = counts.pending ?? 0;
  const spinner = <ArrowPathIcon className={`w-[15px] h-[15px] ${syncing ? "animate-spin" : ""}`} strokeWidth={2} />;

  // The picker: compact, the shelf (and its file input) stays mounted while the dialog is open and after the batch.
  const pick = () => { setShelfOpen((o) => o ?? true); fileInput.current?.click(); };
  // The drop zone, the note and the books: the full card's body, the compact line's shelf.
  const shelf = (
    <>
      {/* Drop zone. A keyboard can open the picker too (it was a bare clickable
          div); the highlight survives the drag crossing the icon and text
          (every child fired a dragleave); and a running batch takes no second
          one — two loops raced one progress line. */}
      <div
        role="button"
        tabIndex={uploads ? -1 : 0}
        aria-disabled={uploads ? true : undefined}
        aria-busy={uploads ? true : undefined}
        onDragOver={(e) => { e.preventDefault(); if (!uploads) setDragOver(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false); }}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); if (!uploads) uploadFiles(e.dataTransfer.files); }}
        onClick={() => { if (!uploads) pick(); }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
          e.preventDefault();
          if (!uploads) pick();
        }}
        className={`mt-4 rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
          uploads ? "cursor-wait border-(--line)" : dragOver ? "cursor-pointer border-ink-900 bg-paper-2" : "cursor-pointer border-(--line) hover:bg-paper-2"
        }`}
      >
        <CloudArrowUpIcon className="w-[22px] h-[22px] text-ink-600 mx-auto" strokeWidth={1.5} />
        <div className="text-[13px] font-semibold text-ink-900 mt-2">
          {uploads ? `Uploading ${uploads.done + 1} of ${uploads.total} — ${uploads.current}` : "Drop EPUBs or PDFs here"}
        </div>
        <p className="text-[12px] text-ink-600 mt-0.5">
          DRM-free EPUB or PDF · thirty at a time is fine · titles come from the book itself, the filename never matters.
          Or drop them in the Drive folder — Sync sweeps both.
        </p>
        <input
          ref={fileInput}
          type="file"
          accept=".epub,.pdf,application/epub+zip,application/pdf"
          multiple
          className="hidden"
          onChange={(e) => { if (e.target.files?.length) uploadFiles(e.target.files); e.target.value = ""; }}
        />
      </div>

      <AnimatePresence initial={false}>
        {note && (
          <motion.div key="note" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
            <p className="text-[12px] text-ink-600 pt-3" role="status">{note}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Shelf */}
      {!!books?.length && (
        <div className="mt-4 divide-y divide-(--line)">
          {books.map((b) => {
            const s = STATUS_LABEL[b.status] ?? STATUS_LABEL.pending;
            return (
              <div key={b.id} className="py-2.5 flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[13px] font-medium text-ink-900">{b.title}</span>
                  {b.author && <span className="text-[12px] text-ink-600"> — {b.author}</span>}
                  {b.status === "indexed" && (
                    <span className="text-[12px] text-ink-600"> · {b.chapters} chapters</span>
                  )}
                  {b.error && (b.status === "needs_review" || b.status === "unindexed") && (
                    <div className="text-[12px] text-ink-600 truncate">{b.error}</div>
                  )}
                </div>
                <span className={`text-[12px] font-medium whitespace-nowrap ${s.cls}`}>{s.label}</span>
              </div>
            );
          })}
        </div>
      )}
    </>
  );

  if (compact) {
    const review = counts.needs_review ?? 0, unusable = counts.unindexed ?? 0;
    const open = shelfOpen ?? (uploads !== null || note !== null);
    return (
      <div
        className={`card-surface px-5 py-3 mb-5${dragOver ? " !border-ink-900" : ""}`}
        // a file dragged over the line opens the shelf; a drop the drop zone took already (its preventDefault) is not uploaded twice
        onDragOver={(e) => { e.preventDefault(); if (!uploads) { setDragOver(true); setShelfOpen(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false); }}
        onDrop={(e) => { if (e.nativeEvent.defaultPrevented) return; e.preventDefault(); setDragOver(false); if (!uploads) uploadFiles(e.dataTransfer.files); }}
      >
        <div className="flex items-center gap-x-3 gap-y-2 flex-wrap">
          {/* a phone puts the two buttons on a line of their own */}
          <p className="grow basis-full sm:basis-0 min-w-0 flex items-center gap-2 text-[13px] text-ink-600 tnum">
            <BookOpenIcon className="w-[18px] h-[18px] text-ink-600 shrink-0" strokeWidth={1.6} />
            <span>
              <span className="font-semibold text-ink-900">Evening chapter</span>
              {books === null ? " · Loading…" : ` · ${counts.indexed ?? 0} book${(counts.indexed ?? 0) === 1 ? "" : "s"}`}
              {pendingCount > 0 && ` · ${pendingCount} waiting for sync`}
              {review > 0 && <span className={STATUS_LABEL.needs_review.cls}> · {review} {review === 1 ? "needs" : "need"} review</span>}
              {unusable > 0 && <span className={STATUS_LABEL.unindexed.cls}> · {unusable} unusable</span>}
              {uploads && !open && ` · uploading ${uploads.done + 1} of ${uploads.total}`}
            </span>
          </p>
          <button
            // an open shelf stays open; a closed one opens again for the sync's note
            onClick={() => { setShelfOpen(open || null); void startSync(); }}
            disabled={syncing}
            className="btn-secondary btn-sm whitespace-nowrap cursor-pointer disabled:cursor-default disabled:!bg-paper-2 disabled:!text-ink-600"
          >
            {spinner}
            {syncing ? "Indexing…" : "Sync & index"}
          </button>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? "reading-shelf" : undefined}
            onClick={() => setShelfOpen(!open)}
            className="btn-ghost tap-target whitespace-nowrap"
          >
            Shelf
            <ChevronDownIcon aria-hidden className={`w-3.5 h-3.5 text-ink-400 transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2} />
          </button>
        </div>
        {open && <div id="reading-shelf" className="pb-1">{shelf}</div>}
      </div>
    );
  }

  return (
    <div lang="en" className="card-surface-elevated p-5 sm:p-6 mb-8">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="caps-label">Evening chapter · reading library</div>
          <div className="text-[15px] font-semibold tracking-[-0.01em] text-ink-900 mt-1.5 flex items-center gap-2">
            <BookOpenIcon className="w-[18px] h-[18px] text-ink-600" strokeWidth={1.6} />
            {books === null ? "Loading…" : `${counts.indexed ?? 0} book${(counts.indexed ?? 0) === 1 ? "" : "s"} in the catalogue`}
            {pendingCount > 0 && <span className="text-[13px] font-medium text-ink-600">· {pendingCount} waiting for sync</span>}
          </div>
        </div>
        <button
          onClick={startSync}
          disabled={syncing}
          className={`h-[38px] px-4 rounded-xl text-[13px] font-semibold flex items-center gap-1.5 transition-colors ${
            /* text-paper-0, not text-paper: the palette has no bare `paper`
               token, so the label was inheriting --ink-900 on an --ink-900
               fill — a black button with a black label. */
            syncing ? "bg-paper-2 text-ink-600 cursor-default" : "bg-ink-900 text-paper-0 hover:opacity-90 cursor-pointer"
          }`}
        >
          {spinner}
          {syncing ? "Indexing…" : "Sync & index"}
        </button>
      </div>
      {shelf}
    </div>
  );
}
