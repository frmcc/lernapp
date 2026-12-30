"use client";
// concepts · useLibraryFold: what the v2 library shows unfolded — the team's module cards, the ladder's lecture and concept rows

import { useCallback, useState } from "react";

/** The set with `id` taken out, or put in when it was not there. */
const flip = (set: ReadonlySet<string>, id: string): Set<string> => {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
};

/**
 * Called only by useConceptLibrary.ts (hooks rule 2). [owner, 2026-11-18] The library arrives folded: a team module card shows
 * its header alone until his tap on its count unfolds it (`toggleModule`, by `library-sync.ts › moduleKeyOf`) or a landing does
 * (`openModule`: a day tap, the exam strip — useConceptLibrary's `openSection`). `collapseAll` (his
 * leaving the tab) folds every card and every ladder row again; it writes nothing that is folded already. The team's lecture
 * rows stay in useConceptLibrary (`openLectures`, read with their lazy detail).
 */
export function useLibraryFold() {
  const [openModules, setOpenModules] = useState<ReadonlySet<string>>(() => new Set());
  const [expandedLectures, setExpandedLectures] = useState<Set<string>>(() => new Set());
  const [expandedConcepts, setExpandedConcepts] = useState<Set<string>>(() => new Set());

  const toggleModule = useCallback((key: string) => setOpenModules((prev) => flip(prev, key)), []);
  const openModule = useCallback((key: string) => setOpenModules((prev) => (prev.has(key) ? prev : new Set(prev).add(key))), []);
  const toggleLecture = useCallback((id: string) => setExpandedLectures((prev) => flip(prev, id)), []);
  const toggleConcept = useCallback((id: string) => setExpandedConcepts((prev) => flip(prev, id)), []);
  const collapseAll = useCallback(() => {
    setOpenModules((prev) => (prev.size ? new Set<string>() : prev));
    setExpandedLectures((prev) => (prev.size ? new Set<string>() : prev));
    setExpandedConcepts((prev) => (prev.size ? new Set<string>() : prev));
  }, []);

  return { openModules, toggleModule, openModule, expandedLectures, toggleLecture, expandedConcepts, toggleConcept, collapseAll };
}

export type UseLibraryFoldResult = ReturnType<typeof useLibraryFold>;
