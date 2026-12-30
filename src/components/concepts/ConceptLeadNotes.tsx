"use client";
// ConceptLeadNotes: the head tutor's notes on the Heute desk (engine "team") — each a short message with its reason, „Gelesen“ and „Antworten“.

import { useState } from "react";
import type { LeadNotesBundle } from "@/hooks/useLeadNotes";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";

/**
 * The notepad (owner, 2026-11-28: „a small notepad … to communicate a message to me if it needs to“;
 * docs/concepts-lead.md). The nightly team lead writes at most a few notes; this shows the open ones above the day and
 * renders nothing when there is none — no heading, no empty state. „Warum?“ opens the numbers a note rests on.
 * „Gelesen“ takes it off the desk at once (`src/hooks/useLeadNotes.ts`).
 * [2026-12-30] „Antworten“ opens a field: his words go to the head tutor's next call (docs/concepts-tutors.md) and the note
 * leaves the desk once they are stored — a failed send keeps the note and what he typed.
 */
export function ConceptLeadNotes({ notes, language }: { notes: LeadNotesBundle; language: string }) {
  const de = language !== "english"; // German unless the account is English
  const [why, setWhy] = useState<string | null>(null);
  const [reply, setReply] = useState<{ id: string; text: string; state: "open" | "sending" | "failed" } | null>(null);

  const send = async () => {
    if (!reply || reply.state === "sending" || !reply.text.trim()) return;
    const { id, text } = reply;
    setReply({ id, text, state: "sending" });
    setReply((await notes.sendReply(id, text.trim())) ? null : { id, text, state: "failed" });
  };

  if (!notes.open.length) return null;
  return (
    <section aria-label={de ? "Notizen vom Team" : "Notes from the team"} className="mb-8 space-y-3">
      {notes.open.map((n) => (
        <article key={n.id} data-note={n.topic} className="card-surface px-4 py-3.5 sm:px-5">
          <p className="caps-label mb-1.5">{de ? "Notiz vom Team" : "Note from the team"}</p>
          <p className="text-[15px] leading-relaxed text-ink-900 whitespace-pre-line">{n.text}</p>
          {why === n.id && n.why && <p className="mt-2 text-[13px] leading-snug text-ink-600 whitespace-pre-line">{n.why}</p>}
          <div className="mt-2.5 flex items-center gap-4">
            <button type="button" onClick={() => notes.markRead(n.id)} className="tap-target text-[13px] font-semibold text-(--accent-text-strong) cursor-pointer">
              {de ? "Gelesen" : "Read"}
            </button>
            <button type="button" aria-expanded={reply?.id === n.id} onClick={() => setReply((open) => (open?.id === n.id ? null : { id: n.id, text: "", state: "open" }))} className="tap-target text-[13px] text-ink-600 hover:text-ink-900 cursor-pointer transition-colors">
              {de ? "Antworten" : "Reply"}
            </button>
            {n.why && (
              <button type="button" aria-expanded={why === n.id} onClick={() => setWhy((open) => (open === n.id ? null : n.id))} className="tap-target text-[13px] text-ink-600 hover:text-ink-900 cursor-pointer transition-colors">
                {why === n.id ? (de ? "Weniger" : "Less") : (de ? "Warum?" : "Why?")}
              </button>
            )}
          </div>
          {reply?.id === n.id && (
            <div className="mt-3">
              <textarea autoFocus rows={3} value={reply.text} maxLength={CONCEPT_POLICY.tutor.replyChars} aria-label={de ? "Deine Antwort" : "Your reply"} disabled={reply.state === "sending"}
                onChange={(e) => setReply({ id: n.id, text: e.currentTarget.value, state: "open" })} className="input-inset w-full px-3 py-2.5 text-base sm:text-[14px] leading-[1.5] resize-none" />
              <div className="mt-2 flex items-center gap-4">
                <button type="button" disabled={!reply.text.trim() || reply.state === "sending"} onClick={() => void send()} className="tap-target text-[13px] font-semibold text-(--accent-text-strong) cursor-pointer disabled:opacity-50 disabled:cursor-default">
                  {de ? "Senden" : "Send"}
                </button>
                <p role="status" className="text-[13px] text-ink-600">
                  {reply.state === "failed" ? (de ? "Nicht gesendet. Versuch es noch einmal." : "Not sent. Try again.") : (de ? "Wird heute Nacht gelesen." : "Will be read tonight.")}
                </p>
              </div>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
