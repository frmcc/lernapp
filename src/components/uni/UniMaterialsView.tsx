"use client";

/**
 * The Uni-Portal Materialien tab (owner, 2026-10-24: „nicht so cluttered … alles kacke sortiert“). One order for every
 * view, the shelves engine's (`src/lib/concepts/lecture-hall-shelves.ts › hallShelves`), here on this term's Stundenplan
 * (`› hallPlanShelves`, owner 2026-11-01: „fehlt Statistik“): this term's modules as cards in code order, each plan
 * module with its card even before TraiNex has a file for it; inside an open card the files by kind (Vorlesungen,
 * Seminare, Übungen, Sonstiges — numbered ones newest first, files gone from the portal last) and one quiet footer line
 * (Alle gelesen, unless the tab's own „Alle als gelesen markieren“ does the same · In Konzept-Lernen
 * hochladen · NotebookLM); above the cards the unread count, with the last sync's delta only where it is a different
 * number; organisational folders and earlier modules in two closed drawers, the first opening on one NotebookLM notebook
 * of all its files (owner 2026-11-25: „all the organisational stuff into a single notebook“; its folders offer none of
 * their own); a search over all of it that opens what it finds. A row is the file — title, date, unread dot — and one
 * tap opens it in a new tab and marks it read; a file the upload reads has one more control, the cloud, which hands that one file to the upload tab (owner 2026-11-01: „bei
 * jedem File direkt ins Upload-Menü“); with Konzept-Lernen on (`hall`) a Vorlesung or Seminar PDF has a second one, the
 * Hörsaal (owner 2026-11-24: the module page is gone, its slides open from here — a deliberate tap: a deck opened there
 * has its „Zum Merken“ written, docs/concepts-hall.md). Components: UniMaterialsView (default) and Drawer. State and handlers arrive from
 * `src/hooks/useUniPortalData.ts › useUniPortalData` through `src/components/uni/UniPortalPanel.tsx`.
 */
import { useMemo, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { accordion } from "@/lib/ui/motion";
import {
  ArrowDownTrayIcon,
  ArrowTopRightOnSquareIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloudArrowUpIcon,
  FolderIcon,
  MagnifyingGlassIcon,
  PresentationChartBarIcon,
} from "@heroicons/react/24/outline";
import { EmptyState, NotebookButton } from "./UniPortalParts";
import { Tip } from "@/components/ui/Tooltip";
import {
  filterShelves, hallDayLabel, hallPlanModules, hallPlanShelves, type HallPlacedMaterial, type HallShelf, type HallShelfItem,
} from "@/lib/concepts/lecture-hall-shelves";
import { hallOpenHref, isPdfMaterial } from "@/lib/concepts/lecture-hall";
import { isUnread, kindLabel } from "@/lib/uni/uni-material-kinds";
import { isQuizableMaterial } from "@/lib/uni/uni-material-types";
import { ORG_SCOPE_KEY, type UniEventRow, type UniMaterialRow, type UniNotebookRow } from "@/lib/uni/uni-portal-rows";

type Shelf = HallShelf<HallPlacedMaterial<UniMaterialRow>>;
type Item = HallShelfItem<HallPlacedMaterial<UniMaterialRow>>;

const NEW_PILL = "inline-flex h-[17px] shrink-0 items-center rounded-full bg-(--accent-wash) px-1.5 text-[11px] font-bold text-ink-900";
/** A footer or header action: the quiet text button (SY5). Its ring sits inside the plate: the first footer action stands at
 *  the card's rounded, clipping corner. */
const QUIET = "btn-ghost tap-target focus-visible:outline-offset-[-2px]";
/** The drawers' keys in the open set: no folder name starts with a NUL. */
const ORG_KEY = "\u0000org";
const EARLIER_KEY = "\u0000earlier";

/** A closed-by-default drawer at the end of the list: „Organisatorisches · 4 Ordner“, „Frühere Module (2)“. */
function Drawer({ label, fresh, open, instant, onToggle, de, children }: {
  label: string; fresh: number; open: boolean; instant: boolean; onToggle: () => void; de: boolean; children: ReactNode;
}) {
  return (
    <div className="mt-3">
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="flex h-11 w-full cursor-pointer items-center gap-2 rounded-[10px] px-1 text-left text-[13px] font-medium text-ink-600 hover:text-ink-900">
        <ChevronRightIcon aria-hidden className={`h-4 w-4 shrink-0 text-ink-400 transition-transform duration-200 ${open ? "rotate-90" : ""}`} strokeWidth={2} />
        <span className="tnum">{label}</span>
        {fresh > 0 && <span className={`ml-1 ${NEW_PILL}`}>{fresh} {de ? "neu" : "new"}</span>}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="body" variants={accordion} initial={instant ? false : "initial"} animate="animate" exit="exit" style={{ overflow: "hidden" }}>
            <div className="space-y-2.5 pt-1">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function UniMaterialsView({
  materials,
  events,
  notebooks,
  today,
  de,
  materialSearch,
  setMaterialSearch,
  materialsDelta,
  notebookNote,
  openFolders,
  toggleFolder,
  onCreateQuiz,
  nlmEnabled,
  notebookBusy,
  createNotebook,
  markOpened,
  markAllRead,
  hall = false,
}: {
  materials: UniMaterialRow[];
  /** The Stundenplan window the panel holds: its coded modules each get a card (`hallPlanModules`). */
  events: UniEventRow[];
  notebooks: UniNotebookRow[];
  /** The Berlin day ("YYYY-MM-DD") the day labels and „Frühere Module“ count from. */
  today: string;
  de: boolean;
  materialSearch: string;
  setMaterialSearch: Dispatch<SetStateAction<string>>;
  materialsDelta: string | null;
  notebookNote: string | null;
  openFolders: Set<string>;
  toggleFolder: (key: string) => void;
  onCreateQuiz?: (opts: { dids: string[]; suggestedSubject?: string }) => void;
  /** NotebookLM is on for this account: a module card's footer offers a folder notebook, the drawer „Organisatorisches“
   *  one of all its files, a row its own notebook's link. */
  nlmEnabled: boolean;
  notebookBusy: Set<string>;
  createNotebook: (scope: "folder" | "material" | "org", scopeKey: string) => Promise<void>;
  markOpened: (m: UniMaterialRow) => void;
  /** No dids: every unread file; dids: those the server still has unread (one opened here may still be downloading). */
  markAllRead: (dids?: string[]) => Promise<void>;
  /** Konzept-Lernen is on: a Vorlesung or Seminar PDF also opens in the Hörsaal (`lecture-hall.ts › hallOpenHref`). */
  hall?: boolean;
}) {
  const plan = useMemo(() => hallPlanModules(events), [events]);
  const shelves = useMemo(() => hallPlanShelves(materials, today, plan), [materials, today, plan]);
  const searching = materialSearch.trim().length > 0;
  const shown = useMemo(() => (searching ? filterShelves(shelves, materialSearch) : shelves), [searching, shelves, materialSearch]);
  const current = shown.filter((s) => s.kind === "module" && !s.earlier);
  const earlier = shown.filter((s) => s.kind === "module" && s.earlier);
  const org = shown.filter((s) => s.kind === "org");
  const unreadTotal = materials.filter(isUnread).length;
  // The drawer's one notebook reads every organisational file the upload can read — never only what a search finds, so the
  // offer stands outside a search. The server works out the same files (`lecture-hall-shelves.ts › hallOrgSources`).
  const orgFiles = shelves.filter((s) => s.kind === "org").flatMap((s) => s.items)
    .filter((m) => !m.gone && !m.linkUrl && isQuizableMaterial(m.fileType)).length;
  const orgEntry = nlmEnabled ? notebooks.find((n) => n.scope === "org") : undefined;
  const orgNotebook = nlmEnabled && !searching && (orgFiles > 0 || (orgEntry?.status === "ready" && !!orgEntry.notebookUrl));
  // A search opens every card and drawer it finds something in, already open (typing must not animate per keystroke).
  const isOpen = (key: string) => searching || openFolders.has(key);
  // A file's own notebook, made before the per-row buttons went: its link stays on the row (nothing new is offered there).
  const fileNotebooks = new Map(nlmEnabled
    ? notebooks.flatMap((n): [string, string][] => (n.scope === "material" && n.status === "ready" && n.notebookUrl ? [[n.scopeKey, n.notebookUrl]] : []))
    : []);

  // Three kinds of row: a file (downloaded through the portal session), a link pointing outward, and a link whose target
  // the university filled in with prose — that one must not look clickable. A file the upload reads also hands itself over.
  const row = (item: Item, numbered: boolean, s: Shelf) => {
    const isLink = item.fileType === "LINK";
    const href = isLink ? item.linkUrl : `/api/uni/file?did=${item.did}`;
    const unread = isUnread(item);
    const type = !isLink && item.fileType && item.fileType !== "PDF" ? item.fileType : "";
    const meta = item.gone ? (de ? "nicht mehr im Portal" : "no longer in the portal")
      : !href ? (de ? "Ziel im Portal fehlerhaft" : "target broken in the portal")
      : [type, hallDayLabel(item.day, today, de) || item.dateText].filter(Boolean).join(" · ");
    const Icon = isLink ? ArrowTopRightOnSquareIcon : ArrowDownTrayIcon;
    const body = (
      <>
        {numbered && <span className="w-10 shrink-0 text-right font-display text-[15px] tnum text-ink-400 sm:w-11">{item.num ?? ""}</span>}
        <span className={`min-w-0 flex-1 line-clamp-2 text-[14px] leading-snug text-ink-900 sm:line-clamp-1 ${unread ? "font-semibold" : ""}`}>{item.label}</span>
        <span className="inline-flex shrink-0 items-center gap-1.5 self-center whitespace-nowrap text-[12px] tnum text-ink-400">
          {unread && <><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-(--a-g2)" /><span className="sr-only">{de ? "neu" : "new"}</span></>}
          {meta}
          {href && <Icon aria-hidden className="h-[14px] w-[14px]" strokeWidth={1.7} />}
        </span>
      </>
    );
    const notebookUrl = fileNotebooks.get(item.did);
    // Nothing is generated here: the upload tab opens with this file and the module, and he presses the real button.
    const upload = onCreateQuiz && !item.gone && !isLink && isQuizableMaterial(item.fileType)
      ? () => onCreateQuiz({ dids: [item.did], suggestedSubject: s.name }) : null;
    // The slides of a lecture or seminar open in the Hörsaal as well: a plain link (never prefetched: following it makes the deck).
    const inHall = hall && !item.gone && !isLink && (item.group === "lecture" || item.group === "seminar") && isPdfMaterial(item.fileType);
    // With a control after it the row keeps a little of its right padding: the control's own box finishes the line.
    const cls = `flex min-h-11 min-w-0 flex-1 items-baseline gap-3 py-2.5 pl-4 sm:gap-4 sm:pl-5 ${notebookUrl || upload || inHall ? "pr-2" : "pr-4 sm:pr-5"} ${item.gone ? "opacity-55" : ""}`;
    return (
      <li key={item.did} className="flex items-center">
        {href ? (
          <a href={href} target="_blank" rel={isLink ? "noopener noreferrer" : "noopener"} onClick={() => markOpened(item)}
            className={`${cls} press-row hover:bg-(--paper-hover) focus-visible:outline-offset-[-2px]`}>
            {body}
          </a>
        ) : (
          <div className={cls}>{body}</div>
        )}
        {notebookUrl && (
          <a href={notebookUrl} target="_blank" rel="noopener noreferrer"
            className={`${upload || inHall ? "mr-1" : "mr-4 sm:mr-5"} shrink-0 text-[11.5px] font-medium text-ink-600 hover:text-ink-900 tap-target`}>
            NotebookLM
          </a>
        )}
        {inHall && (
          <Tip label={de ? "Im Hörsaal öffnen" : "Open in the lecture hall"}>
            <a href={hallOpenHref(item.did)} onClick={() => markOpened(item)}
              aria-label={de ? `„${item.label}“ im Hörsaal öffnen` : `Open “${item.label}” in the lecture hall`}
              className={`btn-ghost-icon tap-target ${upload ? "" : "mr-2 sm:mr-3 "}flex h-9 w-9 shrink-0 items-center justify-center !rounded-full`}>
              <PresentationChartBarIcon aria-hidden className="h-[17px] w-[17px]" strokeWidth={1.6} />
            </a>
          </Tip>
        )}
        {upload && (
          <Tip label={de ? "In den Upload übernehmen" : "Put into the upload"}>
            <button type="button" onClick={upload}
              aria-label={de ? `„${item.label}“ in den Upload übernehmen` : `Put “${item.label}” into the upload`}
              className="btn-ghost-icon tap-target mr-2 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center !rounded-full sm:mr-3">
              <CloudArrowUpIcon aria-hidden className="h-[17px] w-[17px]" strokeWidth={1.6} />
            </button>
          </Tip>
        )}
      </li>
    );
  };

  // A plan module TraiNex has no file for yet (`hallPlanShelves`): its place in the code order, nothing to open.
  const absentCard = (s: Shelf) => (
    <section key={s.name} className="card-surface flex min-h-14 items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5">
      <span className="w-11 shrink-0 whitespace-nowrap font-display text-[19px] leading-none tracking-[-0.02em] tnum text-ink-400 sm:w-12 sm:text-[21px]">{s.code}</span>
      <span className="min-w-0 flex-1">
        <span className="block line-clamp-2 font-display text-[16px] leading-snug text-ink-600 sm:text-[17px]">{s.title}</span>
        <span className="block text-[12px] text-ink-400">{de ? "Noch keine Dateien aus TraiNex" : "No files from TraiNex yet"}</span>
      </span>
    </section>
  );

  const card = (s: Shelf) => {
    if (s.items.length === 0) return absentCard(s);
    const open = isOpen(s.name);
    // What the card shows is what its actions take: under a search, the rows it found.
    const unread = s.items.filter(isUnread);
    const quizable = s.items.filter((m) => !m.gone && !m.linkUrl && isQuizableMaterial(m.fileType));
    const numbered = s.kind === "module";
    // When this card holds every unread file the line above the cards already offers the same mark-read: one button, not
    // two. Under a search it acts on the rows found, so it stays.
    const readAll = unread.length > 0 && (searching || unread.length !== unreadTotal);
    // A folder notebook reads the portal folder of that name: a card made only of files from other folders has none. An
    // organisational folder goes into the drawer's one notebook: its own, made before, keeps its link (nothing new there).
    const folderEntry = nlmEnabled ? notebooks.find((n) => n.scope === "folder" && n.scopeKey === s.name) : undefined;
    const folderNotebook = nlmEnabled && (s.kind === "module"
      ? s.items.some((i) => i.portalFolder === undefined)
      : folderEntry?.status === "ready" && !!folderEntry.notebookUrl);
    const footer = readAll || (!!onCreateQuiz && quizable.length > 0) || folderNotebook;
    return (
      <section key={s.name} className="card-surface overflow-hidden">
        <button type="button" onClick={() => toggleFolder(s.name)} aria-expanded={open}
          className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left press-row hover:bg-(--paper-hover) focus-visible:outline-offset-[-2px] sm:gap-4 sm:px-5">
          <span className="w-11 shrink-0 whitespace-nowrap font-display text-[19px] leading-none tracking-[-0.02em] tnum text-ink-900 sm:w-12 sm:text-[21px]">
            {s.code ?? <FolderIcon aria-hidden className="h-[18px] w-[18px] text-ink-400" strokeWidth={1.6} />}
          </span>
          <span className="min-w-0 flex-1 line-clamp-2 font-display text-[16px] leading-snug text-ink-900 sm:text-[17px]">{s.title}</span>
          {unread.length > 0 && <span className={NEW_PILL}>{unread.length} {de ? "neu" : "new"}</span>}
          <span className="shrink-0 text-[12px] tnum text-ink-400">{s.items.length}</span>
          <ChevronDownIcon aria-hidden className={`h-4 w-4 shrink-0 text-ink-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`} strokeWidth={2} />
        </button>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div key="items" variants={accordion} initial={searching ? false : "initial"} animate="animate" exit="exit" style={{ overflow: "hidden" }}>
              <div className="border-t border-(--hairline) pb-1">
                {s.groups.map((g) => (
                  <div key={g.group} role="group" aria-label={kindLabel(g.group, de, true)}>
                    {/* An organisational folder holds „Sonstiges“ only: no heading. */}
                    {numbered && <p aria-hidden className="caps-label pb-1 pl-[68px] pr-4 pt-3 sm:pl-[80px]">{kindLabel(g.group, de, true)}</p>}
                    <ul>{[...g.items.filter((i) => !i.gone), ...g.items.filter((i) => i.gone)].map((i) => row(i, numbered, s))}</ul>
                  </div>
                ))}
              </div>
              {footer && (
                <div className="flex flex-wrap items-center gap-x-1 gap-y-1 border-t border-(--hairline) py-1.5 pl-1 pr-4 sm:pl-2 sm:pr-5">
                  {readAll && (
                    <button type="button" onClick={() => void markAllRead(s.items.map((m) => m.did))} className={QUIET}>
                      {de ? "Alle gelesen" : "All read"}
                    </button>
                  )}
                  {/* Nothing is generated here: the upload tab opens pre-filled and he presses the real button. */}
                  {onCreateQuiz && quizable.length > 0 && (
                    <button type="button" onClick={() => onCreateQuiz({ dids: quizable.map((m) => m.did), suggestedSubject: s.name })} className={QUIET}>
                      {de ? "In Konzept-Lernen hochladen" : "Upload to Konzept-Lernen"}
                    </button>
                  )}
                  {folderNotebook && (
                    <NotebookButton
                      de={de}
                      // an organisational folder's old notebook: its link only, never an offer to rebuild it
                      entry={s.kind === "org" && folderEntry ? { ...folderEntry, stale: false } : folderEntry}
                      busy={notebookBusy.has(`folder:${s.name}`)}
                      onCreate={() => createNotebook("folder", s.name)}
                    />
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    );
  };

  return (
    <section role="tabpanel" className="tab-panel-in">
      {materials.length === 0 ? (
        <EmptyState
          icon={FolderIcon}
          title={de ? "Noch keine Materialien" : "No materials yet"}
          text={de ? "Nach der ersten Synchronisierung erscheint hier das komplette Archiv deines Studiengangs." : "After the first sync the complete archive of your degree programme appears here."}
        />
      ) : (
        <>
          <div className="relative mb-3">
            <MagnifyingGlassIcon aria-hidden className="w-4 h-4 text-ink-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={materialSearch}
              onChange={(e) => setMaterialSearch(e.target.value)}
              placeholder={de ? "Titel, Modul oder Nummer …" : "Title, module or number …"}
              aria-label={de ? "Material suchen" : "Search material"}
              className="input-dark w-full h-[42px] pl-11 pr-4 !rounded-[12px] text-base sm:text-[13px]"
            />
          </div>
          {/* The panel passes the last sync's delta only when it is not the same number as „N neu“ below. */}
          {materialsDelta && <p className="text-[12px] text-ink-400 mb-1">{materialsDelta}</p>}
          {unreadTotal > 0 && (
            <div className="mb-2 flex items-center gap-2">
              <span className="text-[12.5px] font-semibold tnum text-(--accent-text-strong)">{unreadTotal} {de ? "neu" : "new"}</span>
              <span aria-hidden className="text-ink-400">·</span>
              <button type="button" onClick={() => void markAllRead()} className={`-ml-2 ${QUIET}`}>
                {de ? "Alle als gelesen markieren" : "Mark all as read"}
              </button>
            </div>
          )}
          {/* The note opens its line on the accordion (and is replaced in place on a second start). */}
          <AnimatePresence initial={false}>
            {notebookNote && (
              <motion.p key="notebook-note" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }} className="text-[12px] text-ink-600">
                <span className="block pb-3">{notebookNote}</span>
              </motion.p>
            )}
          </AnimatePresence>
          {searching && shown.length === 0 ? (
            <p className="card-surface px-5 py-8 text-center text-[13.5px] text-ink-600">
              {de ? `Nichts gefunden für „${materialSearch.trim()}“.` : `Nothing found for “${materialSearch.trim()}”.`}
            </p>
          ) : (
            <>
              <div className="space-y-2.5">{current.map(card)}</div>
              {/* The engine's order: earlier modules (nothing unread there), then the organisational folders. */}
              {earlier.length > 0 && (
                <Drawer
                  label={`${de ? "Frühere Module" : "Earlier modules"} (${earlier.length})`}
                  fresh={0}
                  open={isOpen(EARLIER_KEY)} instant={searching} onToggle={() => toggleFolder(EARLIER_KEY)} de={de}
                >
                  {earlier.map(card)}
                </Drawer>
              )}
              {org.length > 0 && (
                <Drawer
                  label={`${de ? "Organisatorisches" : "Organisational"} · ${org.length} ${de ? "Ordner" : org.length === 1 ? "folder" : "folders"}`}
                  fresh={org.reduce((n, s) => n + s.items.filter(isUnread).length, 0)}
                  open={isOpen(ORG_KEY)} instant={searching} onToggle={() => toggleFolder(ORG_KEY)} de={de}
                >
                  {orgNotebook && (
                    <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 pl-[25px]">
                      <span className="text-[12.5px] text-ink-600">
                        {de ? "Alles Organisatorische in einem Notebook" : "Everything organisational in one notebook"}
                        {orgFiles > 0 && <span className="tnum text-ink-400"> · {orgFiles} {de ? (orgFiles === 1 ? "Datei" : "Dateien") : orgFiles === 1 ? "file" : "files"}</span>}
                      </span>
                      <NotebookButton
                        de={de}
                        entry={orgEntry}
                        busy={notebookBusy.has(`org:${ORG_SCOPE_KEY}`)}
                        onCreate={() => createNotebook("org", ORG_SCOPE_KEY)}
                        createTip={de ? "Ein NotebookLM-Notebook aus allen organisatorischen Ordnern erstellen" : "Create one NotebookLM notebook from every organisational folder"}
                      />
                    </div>
                  )}
                  {org.map(card)}
                </Drawer>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
