"use client";
// CreditsCard: the sidebar credits card — healthy / running low / out, the module estimate and the top-up button; not shown to free accounts.

import type { Dispatch, SetStateAction } from "react";
import { SparklesIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import { CREDITS_PER_MODULE } from "@/lib/billing/credit-packs";

export interface CreditsCardProps {
  isFree: boolean;
  tokenBalance: number;
  language: string;
  setPendingWork: Dispatch<SetStateAction<string | null>>;
  setShowCreditsModal: Dispatch<SetStateAction<{ isOpen: boolean; mode: "out" | "buy" }>>;
}

export function CreditsCard({ isFree, tokenBalance, language, setPendingWork, setShowCreditsModal }: CreditsCardProps) {
  return (
    <>
      {!isFree && (() => {
        const credits = Math.floor(tokenBalance / 10000);
        const state: "out" | "low" | "healthy" =
          credits === 0 ? "out" : credits < 100 ? "low" : "healthy";
        // NO floor. A fresh billed account with 5 credits used to read
        // "≈ 1 Modul" and was then turned away by the entry gate; a
        // balance below one module's cost has to say so.
        const modules = Math.floor(credits / CREDITS_PER_MODULE);
        const pct = Math.max(credits > 0 ? 4 : 0, Math.min(100, (credits / 2400) * 100));
        const de = language === "german";
        return (
          <div className="mt-3 relative overflow-hidden bg-paper-1 border border-hairline-card rounded-[18px] p-4 shadow-(--shadow-e1)">
            {/* State-tinted corner aura — same color-mix glow language as the level nodes. */}
            <div
              aria-hidden="true"
              className="absolute -top-10 -right-10 w-28 h-28 rounded-full pointer-events-none"
              style={{
                background: state === "out"
                  ? "color-mix(in srgb, var(--grade-fail-accent) 7%, transparent)"
                  : "color-mix(in srgb, var(--a-g2) 10%, transparent)",
                filter: "blur(20px)",
              }}
            />
            <div className="relative flex items-center gap-2">
              <span className="caps-label !text-[10px] !tracking-[0.12em] flex-1">Credits</span>
              {state === "healthy" && (
                <SparklesIcon className="w-[15px] h-[15px] text-amber-500" strokeWidth={1.6} />
              )}
              {state === "low" && (
                <span className="inline-flex items-center h-5 px-2 rounded-full bg-(--accent-wash-soft) border border-(--accent-border-soft) text-(--accent-text-strong) text-[10px]" style={{ fontWeight: 650 }}>
                  {de ? "Wird knapp" : "Running low"}
                </span>
              )}
              {state === "out" && (
                <span className="inline-flex items-center h-5 px-2 rounded-full bg-(--grade-fail-wash) text-(--grade-fail-accent) text-[10px]" style={{ fontWeight: 650 }}>
                  {de ? "KI pausiert" : "AI paused"}
                </span>
              )}
            </div>
            <div className="relative flex items-baseline justify-between gap-2 mt-1.5">
              <p className={`font-display text-[30px] leading-[1.1] tnum ${state === "out" ? "text-ink-600" : "text-ink-900"}`} style={{ fontWeight: 520 }}>
                {credits.toLocaleString(de ? "de-DE" : "en-GB")}
              </p>
              {state !== "out" && (
                <Tip label={modules === 0
                  ? (de
                      ? `Ein neues Modul kostet ≈ ${CREDITS_PER_MODULE} Credits inkl. Bewertungen.`
                      : `One new module costs ≈ ${CREDITS_PER_MODULE} credits incl. grading.`)
                  : (de
                      ? `Reicht für ≈ ${modules} ${modules === 1 ? "neues Modul" : "neue Module"} inkl. Bewertungen.`
                      : `Enough for ≈ ${modules} new ${modules === 1 ? "module" : "modules"} incl. grading.`)}>
                  <span className="text-[11px] text-ink-400 tnum whitespace-nowrap shrink-0">
                    {modules === 0
                      ? (de ? "reicht für kein Modul" : "not enough for a module")
                      : <>≈ {modules} {de ? (modules === 1 ? "Modul" : "Module") : (modules === 1 ? "module" : "modules")}</>}
                  </span>
                </Tip>
              )}
            </div>
            <div className="relative h-[5px] rounded-full bg-(--hairline-card) mt-2.5 overflow-hidden">
              {credits > 0 && (
                <div
                  className="h-full rounded-full transition-[width] duration-[320ms] ease-(--ease-cinematic)"
                  style={{ width: `${pct}%`, background: state === "low" ? "var(--a-g2)" : "linear-gradient(90deg, var(--a-g1), var(--a-g2))" }}
                />
              )}
            </div>
            {state === "out" && (
              <p className="relative text-[11px] leading-[1.5] text-ink-400 mt-2">
                {de ? "Deine Module & Vorlesungen bleiben erhalten. Lade auf, um weiter zu generieren & zu bewerten." : "Your modules & lectures stay yours. Top up to keep generating & grading."}
              </p>
            )}
            {state === "low" && (
              <p className="relative text-[11px] leading-[1.5] text-ink-400 mt-2">
                {modules === 0
                  ? (de ? "Reicht nicht mehr für ein ganzes Modul." : "Not enough left for a whole module.")
                  : (de ? `≈ noch ${modules} ${modules === 1 ? "Modul" : "Module"} KI-Arbeit.` : `≈ ${modules} ${modules === 1 ? "module" : "modules"} of AI work left.`)}
              </p>
            )}
            <button
              onClick={() => { setPendingWork(null); setShowCreditsModal({ isOpen: true, mode: 'buy' }); }}
              className={`relative w-full h-9 mt-3 text-xs flex items-center justify-center cursor-pointer transition-colors ${
                state === "healthy"
                  ? "rounded-full bg-(--accent-wash-soft) border border-(--accent-border-soft) text-(--accent-text-strong) hover:bg-(--accent-wash)"
                  : "btn-primary !rounded-full"
              }`}
              style={state === "healthy" ? { fontWeight: 600 } : undefined}
            >
              {de ? "Credits aufladen" : "Top up credits"}
            </button>
          </div>
        );
      })()}
    </>
  );
}
