"use client";
// ConceptSeminarRow: the module card's „Seminare“ row (owner, 2026-11-05: a seminar uploaded for the whole module, foreground
// only; docs/concepts-attach.md › "Seminare eines Moduls") — a section row like „Übungsblatt hinzufügen“ that opens the
// module's seminars (ConceptModuleSeminars). Shut, nothing is read: the Bibliothek sends no request per module card.

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { ConceptModuleSeminars } from "@/components/concepts/ConceptAttach";
import type { AttachHost } from "@/hooks/useConceptAttach";

export interface ConceptSeminarRowProps {
  semester: number;
  subjectMain: string;
  language: string;
  /** The card's host (the desk's library bundle, `ConceptModuleCard`'s `sheetHost`): the balance, the deck and the library
   *  read anew once a mapping ends; absent: nothing is read anew. */
  host?: AttachHost;
  /** The card's last row (no „Übungsblatt hinzufügen“ below): its press shape takes the card's bottom corners. */
  last?: boolean;
}

const NO_HOST: AttachHost = { refreshBalance: () => {}, reloadDeck: () => {} };

/** „Seminare“: the row (aria-expanded, the card's section-row look and inset ring), then the module's seminars while open. */
export function ConceptSeminarRow({ semester, subjectMain, language, host, last = false }: ConceptSeminarRowProps) {
  const de = language !== "english"; // German unless the account is English
  const [open, setOpen] = useState(false);
  const base = `concept-module-${semester}-${subjectMain.replace(/[^\p{L}\p{N}]+/gu, "-")}`;
  return (
    <div>
      <button
        type="button"
        data-tap="seminar:toggle"
        aria-expanded={open}
        aria-controls={open ? `${base}-seminars` : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`w-full flex items-center gap-2.5 px-5 py-3 border-t border-(--hairline-card) text-left cursor-pointer press-row focus-visible:outline-offset-[-2px] ${last && !open ? "rounded-b-[17px]" : ""}`}
      >
        <span className="caps-label flex-1">{de ? "Seminare" : "Seminars"}</span>
        <ChevronDownIcon className={`w-3.5 h-3.5 text-ink-400 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2} />
      </button>
      {open && (
        <div id={`${base}-seminars`} className="px-5 pb-5 pt-1">
          <ConceptModuleSeminars semester={semester} subjectMain={subjectMain} language={language} host={host ?? NO_HOST} place="card" />
        </div>
      )}
    </div>
  );
}
