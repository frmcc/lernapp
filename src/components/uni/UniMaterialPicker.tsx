"use client";

/**
 * Picking lecture material straight out of the mirrored Uni-Portal archive,
 * as an alternative source for the upload tab (uniPortal grant only).
 *
 * The point is that nothing travels through the device: only the portal's file
 * IDs are selected here, and /api/quiz fetches the bytes server-side — a phone
 * on mobile data never downloads 20 MB of PDF just to upload it again.
 *
 * Multi-select across folders is the normal case: one lecture is often split
 * over slides + script + exercise sheet, and the generator already treats a
 * set of PDFs as one module (topic-splitting decides the rest).
 *
 * The order is the Materialien tab's (`src/lib/concepts/lecture-hall-shelves.ts ›
 * hallShelves`): modules by code, inside one lectures, seminars and exercises
 * numbered newest first, then the rest by date; NEU means unread
 * (`src/lib/uni/uni-material-kinds.ts › isUnread`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import ModalDialog from "@/components/ui/ModalDialog";
import { accordion, overlayMotion } from "@/lib/ui/motion";
import { isQuizableMaterial, QUIZABLE_MATERIAL_TYPES } from "@/lib/uni/uni-material-types";
import { isUnread } from "@/lib/uni/uni-material-kinds";
import { berlinParts } from "@/lib/uni/uni-schedule";
import { hallShelves } from "@/lib/concepts/lecture-hall-shelves";
import {
  ArrowPathIcon,
  BuildingLibraryIcon,
  CheckIcon,
  ChevronRightIcon,
  DocumentTextIcon,
  FolderIcon,
  FolderOpenIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

export interface UniPick {
  did: string;
  title: string;
  folderName: string;
  fileType: string;
  sizeMb: number | null;
}

interface Row extends UniPick {
  dateText: string;
  subfolder: string;
  isNew: boolean;
  readAt: string | null;
  gone: boolean;
  linkUrl: string | null;
}

export default function UniMaterialPicker({
  language,
  picked,
  onChange,
  onClose,
  max,
}: {
  language: string;
  picked: UniPick[];
  /** React setState shape ON PURPOSE: two taps in the same tick must both
   *  land, and a value-only callback would compute both from the same stale
   *  snapshot — the second silently replacing the first. */
  onChange: (updater: (prev: UniPick[]) => UniPick[]) => void;
  onClose: () => void;
  /** Remaining slots — the route caps a run at ten files in total. */
  max: number;
}) {
  const de = language === "german";
  const locale = de ? "de-DE" : "en-GB";
  const [rows, setRows] = useState<Row[] | null>(null);
  /** Portal files the generator cannot read (.doc, .pptx, …) — counted, not
   *  shown, so a missing file is explained rather than mysterious. */
  const [hidden, setHidden] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set());
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/uni/data");
        if (!res.ok) throw new Error(String(res.status));
        const d = await res.json();
        const all = (d.materials as Row[]).filter((m) => !m.gone && !m.linkUrl);
        // In shelf order; the folders below keep it (first appearance), so do their files.
        setRows(hallShelves(all.filter((m) => isQuizableMaterial(m.fileType)), berlinParts(Date.now()).dayKey).flatMap((f) => f.items));
        setHidden(all.filter((m) => !isQuizableMaterial(m.fileType)).length);
      } catch {
        setError(de ? "Uni-Materialien konnten nicht geladen werden." : "Could not load the uni materials.");
      }
    })();
    // Fine pointers only: on a phone this threw the keyboard over the list.
    if (window.matchMedia("(pointer: fine)").matches) searchRef.current?.focus({ preventScroll: true });
  }, [de]);

  // Escape closes, like every other overlay in the app.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pickedDids = useMemo(() => new Set(picked.map((p) => p.did)), [picked]);
  const atLimit = picked.length >= max;

  const toggle = useCallback((row: Row) => {
    onChange((prev) => {
      if (prev.some((p) => p.did === row.did)) return prev.filter((p) => p.did !== row.did);
      if (prev.length >= max) return prev;
      return [...prev, { did: row.did, title: row.title, folderName: row.folderName, fileType: row.fileType, sizeMb: row.sizeMb }];
    });
  }, [onChange, max]);

  const q = search.trim().toLowerCase();
  const visible = q ? (rows ?? []).filter((r) => `${r.title} ${r.folderName}`.toLowerCase().includes(q)) : (rows ?? []);
  const folders: { name: string; items: Row[] }[] = [];
  for (const r of visible) {
    let f = folders.find((x) => x.name === r.folderName);
    if (!f) { f = { name: r.folderName, items: [] }; folders.push(f); }
    f.items.push(r);
  }

  // The app's overlay law like every other sheet: the warm --overlay scrim,
  // overlayMotion + ModalDialog (spring, Tab trap, focus back to "Aus dem
  // Uni-Portal"), exit via the parent's AnimatePresence. It used to cut in
  // and out on a cool black/30 scrim. One fixed height: sized to its content,
  // it grew once the list loaded and shrank/re-centred on every keystroke.
  return (
    <motion.div
      {...overlayMotion}
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-6 bg-(--overlay) backdrop-blur-[3px]"
      onClick={onClose}
    >
      <ModalDialog
        labelledBy="uni-picker-title"
        onClick={(e) => e.stopPropagation()}
        className="card-glass relative w-full sm:max-w-2xl h-[86dvh] sm:h-[80dvh] flex flex-col overflow-hidden rounded-t-[22px] sm:rounded-[22px]"
      >
        <div className="px-5 sm:px-6 pt-5 pb-3 border-b border-(--hairline)">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="caps-label">HMU · TraiNex</p>
              <h2 id="uni-picker-title" className="text-[17px] font-semibold tracking-[-0.01em] text-ink-900 mt-1 flex items-center gap-2">
                <BuildingLibraryIcon className="w-[18px] h-[18px] text-ink-600" strokeWidth={1.6} />
                {de ? "Material aus dem Uni-Portal" : "Material from the uni portal"}
              </h2>
            </div>
            <button
              onClick={onClose}
              aria-label={de ? "Schließen" : "Close"}
              className="btn-ghost-icon w-8 h-8 -mr-1 flex items-center justify-center cursor-pointer shrink-0"
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>
          <div className="relative mt-3">
            <MagnifyingGlassIcon className="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={de ? "Nach Titel oder Ordner suchen…" : "Search by title or folder…"}
              className="input-inset w-full h-[40px] pl-10 pr-3 !rounded-[12px] text-base sm:text-[13px]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain custom-scrollbar px-5 sm:px-6 py-3">
          {error && <p className="text-[13px] text-(--grade-fail-text) py-6 text-center">{error}</p>}
          {!error && rows === null && (
            <p className="text-[13px] text-ink-600 py-8 text-center flex items-center justify-center gap-2">
              <ArrowPathIcon className="w-4 h-4 animate-spin" strokeWidth={2} />
              {de ? "Lädt…" : "Loading…"}
            </p>
          )}
          {!error && rows !== null && folders.length === 0 && (
            <p className="text-[13px] text-ink-600 py-8 text-center">
              {rows.length === 0
                ? (de ? "Im Uni-Portal liegt noch kein verwendbares Material. Synchronisiere den Uni-Portal-Tab." : "No usable material in the uni portal yet. Sync the Uni-Portal tab.")
                : (de ? "Nichts gefunden." : "Nothing found.")}
            </p>
          )}
          <div className="space-y-1.5">
            {folders.map((f) => {
              const open = openFolders.has(f.name) || !!q;
              const pickedHere = f.items.filter((i) => pickedDids.has(i.did)).length;
              return (
                <div key={f.name} className="rounded-[12px] border border-(--line-soft) overflow-hidden">
                  <button
                    onClick={() => setOpenFolders((prev) => {
                      const next = new Set(prev);
                      if (next.has(f.name)) next.delete(f.name); else next.add(f.name);
                      return next;
                    })}
                    aria-expanded={open}
                    // The box clips at 12 px: the keyboard ring sits inside (inset) and rounds with the box's corners.
                    className={`w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left cursor-pointer hover:bg-(--paper-hover) transition-colors focus-visible:outline-offset-[-2px] ${
                      open ? "rounded-t-[11px]" : "rounded-[11px]"}`}
                  >
                    <ChevronRightIcon className={`w-[13px] h-[13px] text-ink-400 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} strokeWidth={2.2} />
                    {open
                      ? <FolderOpenIcon className="w-[17px] h-[17px] text-ink-600 shrink-0" strokeWidth={1.6} />
                      : <FolderIcon className="w-[17px] h-[17px] text-ink-600 shrink-0" strokeWidth={1.6} />}
                    <span className="text-[13.5px] font-medium text-ink-900 min-w-0 truncate">{f.name}</span>
                    {/* The picked count speaks ink like the picked rows (SY2); amber stays „neu“. */}
                    {pickedHere > 0 && (
                      <span className="h-[18px] px-1.5 rounded-full bg-ink-900 text-paper-1 text-[10px] grid place-items-center shrink-0" style={{ fontWeight: 700 }}>
                        {pickedHere}
                      </span>
                    )}
                    <span className="ml-auto text-[12px] text-ink-400 tnum shrink-0">{f.items.length}</span>
                  </button>
                  {/* Opens on the accordion; a folder a SEARCH force-opens
                      appears already open (typing must not animate every
                      folder per keystroke). */}
                  <AnimatePresence initial={false}>
                  {open && (
                    <motion.div key="items" variants={accordion} initial={q ? false : "initial"} animate="animate" exit="exit" style={{ overflow: "hidden" }}>
                    <div className="border-t border-(--hairline) divide-y divide-(--line)">
                      {f.items.map((r) => {
                        const on = pickedDids.has(r.did);
                        const blocked = !on && atLimit;
                        return (
                          <button
                            key={r.did}
                            onClick={() => toggle(r)}
                            disabled={blocked}
                            aria-pressed={on}
                            className={`w-full px-3.5 py-2.5 pl-9 flex items-center gap-3 text-left transition-colors focus-visible:outline-offset-[-2px] last:rounded-b-[11px] ${
                              blocked ? "opacity-40 cursor-not-allowed" : "cursor-pointer hover:bg-paper-2"
                            }`}
                          >
                            {/* Picked = the ink box and the semibold title (SY2: selected speaks ink); no row fill, so the hover stays its own. */}
                            <span className={`w-[18px] h-[18px] rounded-[6px] border shrink-0 grid place-items-center transition-colors ${
                              on ? "bg-ink-900 border-ink-900" : "border-(--line)"
                            }`}>
                              {/* The check pops with the fill instead of appearing mid-fade. */}
                              <CheckIcon className={`w-3 h-3 text-(--paper-0) transition-[opacity,scale] duration-150 ${on ? "opacity-100 scale-100" : "opacity-0 scale-50"}`} strokeWidth={3} />
                            </span>
                            <DocumentTextIcon className="w-[16px] h-[16px] text-ink-400 shrink-0" strokeWidth={1.6} />
                            <span className="min-w-0 flex-1">
                              <span className={`block text-[13px] truncate ${on ? "text-ink-900 font-semibold" : "text-ink-900 font-medium"}`}>{r.title}</span>
                              <span className="block text-[11.5px] text-ink-400 truncate">
                                {[r.dateText, r.fileType && `${r.fileType}${r.sizeMb != null ? ` (${r.sizeMb.toLocaleString(locale)} MB)` : ""}`].filter(Boolean).join(" · ")}
                              </span>
                            </span>
                            {isUnread(r) && (
                              <span className="h-[17px] px-1.5 rounded-full bg-(--accent-wash) text-ink-900 text-[11px] grid place-items-center shrink-0" style={{ fontWeight: 700 }}>
                                {de ? "NEU" : "NEW"}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    </motion.div>
                  )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>

        <div className="px-5 sm:px-6 py-3.5 border-t border-(--hairline) flex items-center gap-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <p className="text-[12px] text-ink-600 flex-1 min-w-0">
            {hidden > 0 && picked.length === 0
              ? (de
                ? `${hidden} Datei${hidden === 1 ? "" : "en"} ausgeblendet (nur ${QUIZABLE_MATERIAL_TYPES.join(", ")})`
                : `${hidden} file${hidden === 1 ? "" : "s"} hidden (only ${QUIZABLE_MATERIAL_TYPES.join(", ")})`)
              : picked.length === 0
              ? (de ? "Nichts ausgewählt" : "Nothing selected")
              : de
                ? `${picked.length} ${picked.length === 1 ? "Datei" : "Dateien"} ausgewählt${atLimit ? " — Maximum erreicht" : ""}`
                : `${picked.length} file${picked.length === 1 ? "" : "s"} selected${atLimit ? " — limit reached" : ""}`}
          </p>
          {picked.length > 0 && (
            <button
              onClick={() => onChange(() => [])}
              className="btn-ghost"
            >
              {de ? "Leeren" : "Clear"}
            </button>
          )}
          <button
            onClick={onClose}
            className="btn-ink btn-sm cursor-pointer"
          >
            {de ? "Übernehmen" : "Done"}
          </button>
        </div>
      </ModalDialog>
    </motion.div>
  );
}
