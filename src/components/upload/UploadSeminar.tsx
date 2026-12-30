"use client";
// UploadSeminar: the upload menu's tag (owner, 2026-11-05: „upload a seminar tagged as seminar in the upload menu for a module“;
// docs/concepts-attach.md › "Seminare eines Moduls"). Exports UploadKindSwitch (the „Vorlesung | Seminar“ radiogroup under the
// module) and UploadSeminar (the seminar side: the chosen module's seminars, ConceptModuleSeminars). A seminar never becomes a
// lecture: it is mapped onto every team lecture of the module and only brings forward what it asks.

import type { KeyboardEvent } from "react";
import { ConceptModuleSeminars } from "@/components/concepts/ConceptAttach";
import type { AttachHost } from "@/hooks/useConceptAttach";

/** What the upload menu takes: a lecture (the concepts or quiz pipeline) or a seminar of the module. */
export type UploadKind = "lecture" | "seminar";
const KINDS: readonly UploadKind[] = ["lecture", "seminar"];

export interface UploadKindSwitchProps {
  kind: UploadKind;
  onKind: (kind: UploadKind) => void;
  language: string;
}

/** „Vorlesung | Seminar“: a radiogroup (arrow keys move and pick, roving focus; a React handler, no document listener). */
export function UploadKindSwitch({ kind, onKind, language }: UploadKindSwitchProps) {
  const de = language !== "english"; // German unless the account is English
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = KINDS[(KINDS.indexOf(kind) + step + KINDS.length) % KINDS.length];
    onKind(next);
    e.currentTarget.querySelector<HTMLElement>(`[data-tap="upload:kind-${next}"]`)?.focus();
  };
  return (
    <div className="flex flex-col gap-2">
      <span id="upload-kind-label" className="caps-label">{de ? "Was lädst du hoch?" : "What are you uploading?"}</span>
      <div role="radiogroup" aria-labelledby="upload-kind-label" onKeyDown={onKey} className="segmented self-start">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            tabIndex={kind === k ? 0 : -1}
            data-tap={`upload:kind-${k}`}
            data-active={kind === k || undefined}
            onClick={() => onKind(k)}
            className="segmented-item whitespace-nowrap"
          >
            {k === "lecture" ? (de ? "Vorlesung" : "Lecture") : "Seminar"}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface UploadSeminarProps {
  language: string;
  /** The upload menu's semester and module (its preset): the module the seminar belongs to. */
  semester: number;
  subjectMain: string;
  /** The balance after a metered mapping (hooks rule 7); absent: none is read. */
  refreshBalance?: () => void;
}

const noop = () => {};

/** The seminar side of the upload menu: without a module „Wähle oben ein Modul.“, else that module's seminars (read anew per
 *  module) and where they live in the Bibliothek. */
export function UploadSeminar({ language, semester, subjectMain, refreshBalance }: UploadSeminarProps) {
  const de = language !== "english"; // German unless the account is English
  if (!subjectMain.trim()) return <p className="text-[13px] leading-relaxed text-ink-600">{de ? "Wähle oben ein Modul." : "Choose a module above."}</p>;
  const host: AttachHost = { refreshBalance: refreshBalance ?? noop, reloadDeck: noop };
  return (
    <div className="flex flex-col gap-3">
      <ConceptModuleSeminars key={`${semester}|${subjectMain}`} semester={semester} subjectMain={subjectMain} language={language} host={host} place="upload" />
      <p className="text-[12.5px] leading-snug text-ink-400">
        {de ? "Du findest die Seminare auch in der Bibliothek, beim Modul unter „Seminare“." : "You also find the seminars in the library, on the module under “Seminars”."}
      </p>
    </div>
  );
}
