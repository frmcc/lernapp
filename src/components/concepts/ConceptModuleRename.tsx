"use client";
// ConceptModuleRename: a module card's inline rename (owner, 2026-11-24) — ModuleRenameForm, the name as a text field with
// „Speichern“ and „Abbrechen“ in the card's header band, and its refusal line. State and the request: useModuleRename.

import type { KeyboardEvent } from "react";

export interface ModuleRenameProps {
  /** The typed name. */
  draft: string;
  /** The rename is being saved: the field and the buttons stay focusable (aria-disabled, aria-busy), taps are ignored. */
  busy: boolean;
  /** The server's refusal in his words, null for none. */
  error: string | null;
  onDraft: (draft: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

/** The form in place of the module's name: Enter saves, Escape cancels (consumed here, so the dashboard's Escape cascade —
 *  `src/hooks/useEscapeCascade.ts` — closes nothing else). `id` names the field for its error line. */
export function ModuleRenameForm({ draft, busy, error, onDraft, onSave, onCancel, de, id }: ModuleRenameProps & { de: boolean; id: string }) {
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    onCancel();
  };
  return (
    <form className="relative z-[1] flex min-w-0 flex-1 flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (!busy) onSave(); }}>
      <input
        // the field opens on his tap on „Umbenennen“: the caret goes where he is about to type
        autoFocus
        type="text"
        value={draft}
        maxLength={200}
        onChange={(e) => onDraft(e.target.value)}
        onKeyDown={onKey}
        data-tap="module-rename-name"
        aria-label={de ? "Neuer Name des Moduls" : "The module's new name"}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id : undefined}
        aria-busy={busy || undefined}
        className="input-dark h-9 min-w-[10rem] flex-1 px-3 text-base sm:text-[14px]"
      />
      <button type="submit" aria-disabled={busy || undefined} className={`btn-secondary btn-sm cursor-pointer whitespace-nowrap ${busy ? "opacity-60" : ""}`}>
        {busy ? (de ? "Speichert …" : "Saving …") : (de ? "Speichern" : "Save")}
      </button>
      <button type="button" aria-disabled={busy || undefined} onClick={() => { if (!busy) onCancel(); }} className="btn-ghost tap-target cursor-pointer whitespace-nowrap">
        {de ? "Abbrechen" : "Cancel"}
      </button>
      {error && <p id={id} role="alert" className="w-full text-[12.5px] leading-snug text-(--grade-fail-text)">{error}</p>}
    </form>
  );
}
