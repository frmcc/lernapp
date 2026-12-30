"use client";
// concepts · useLeadNotes: the team lead's notes on „Heute“ — the day's open ones without those he has just read or answered

import { useState } from "react";
import type { ConceptDayView, LeadNoteView } from "@/lib/concepts/study-views";

const NO_NOTES: LeadNoteView[] = [];

/**
 * Composed in useConceptDesk (hooks rule 2). The notes come with the day view (`ConceptDayView.notes`), so they paint in
 * the same frame as the Runden below them. „Gelesen“ takes one off at once and says so to the server; it stays off for as
 * long as the app is open, whatever a day read before the answer still names. A failed post brings it back on his next visit.
 * „Antworten“ takes it off once his words are stored; false keeps the note and what he typed.
 */
export function useLeadNotes({ day }: { day: ConceptDayView | null }) {
  const [read, setRead] = useState<readonly string[]>([]);
  const post = (body: { id: string; read: true } | { id: string; reply: string }) =>
    fetch("/api/concepts/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((res) => res.ok).catch(() => false);
  const markRead = (id: string) => {
    setRead((ids) => [...ids, id]);
    void post({ id, read: true });
  };
  const sendReply = async (id: string, reply: string): Promise<boolean> => {
    const ok = await post({ id, reply });
    if (ok) setRead((ids) => [...ids, id]);
    return ok;
  };
  return { open: (day?.notes ?? NO_NOTES).filter((n) => !read.includes(n.id)), markRead, sendReply };
}

export type LeadNotesBundle = ReturnType<typeof useLeadNotes>;
