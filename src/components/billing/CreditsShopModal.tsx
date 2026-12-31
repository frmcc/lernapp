"use client";
// CreditsShopModal: the credits shop with its own AnimatePresence — buy mode (packs, checkout) and the blocking out-of-credits mode.

import { motion, AnimatePresence } from "framer-motion";
import { overlayMotion } from "@/lib/ui/motion";
import ModalDialog from "@/components/ui/ModalDialog";
import { ArrowPathIcon, XMarkIcon, CloudArrowUpIcon, ExclamationTriangleIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import { HelpTip } from "@/components/ui/HelpTip";
import { Tip } from "@/components/ui/Tooltip";
import { CREDIT_PACKS, PACK_VALUE_LINES, CREDITS_PER_MODULE } from "@/lib/billing/credit-packs";
import type { UseCreditsResult } from "@/hooks/useCredits";

export interface CreditsShopModalProps {
  showCreditsModal: UseCreditsResult["showCreditsModal"];
  language: string;
  tokenBalance: UseCreditsResult["tokenBalance"];
  selectedTier: UseCreditsResult["selectedTier"];
  closeCreditsModal: UseCreditsResult["closeCreditsModal"];
  pendingWork: UseCreditsResult["pendingWork"];
  setSelectedTier: UseCreditsResult["setSelectedTier"];
  currencySymbol: UseCreditsResult["currencySymbol"];
  handleBuyCredits: UseCreditsResult["handleBuyCredits"];
  isRedirectingCheckout: UseCreditsResult["isRedirectingCheckout"];
}

export function CreditsShopModal({
  showCreditsModal, language, tokenBalance, selectedTier, closeCreditsModal, pendingWork, setSelectedTier, currencySymbol,
  handleBuyCredits, isRedirectingCheckout,
}: CreditsShopModalProps) {
  return (
    <>
      {/* Credits shop — design 8a (buy) / 8b (out of credits) */}
      <AnimatePresence>
        {showCreditsModal.isOpen && (() => {
          const de = language === "german";
          const isOut = showCreditsModal.mode === 'out';
          const credits = Math.floor(tokenBalance / 10000);
          const modules = Math.floor(credits / CREDITS_PER_MODULE);
          const selected = CREDIT_PACKS.find(p => p.id === selectedTier) ?? CREDIT_PACKS[2];
          return (
          <motion.div
            {...overlayMotion}
            key="credits-backdrop"
            className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto overscroll-contain"
            onClick={closeCreditsModal}
          >
            <div className="fixed -inset-6 -z-10 bg-(--overlay) backdrop-blur-[3px]" aria-hidden="true" />
            {/* ModalDialog: the same spring as before, plus dialog semantics,
                the Tab trap and focus back to the opener on close. */}
            <ModalDialog
              labelledBy="credits-modal-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[600px] bg-paper-1 border border-(--hairline-card) rounded-[22px] overflow-hidden max-h-[92dvh] overflow-y-auto overscroll-contain custom-scrollbar shadow-(--shadow-e3)"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-7 pt-6 pb-5 border-b border-(--hairline)">
                <div>
                  <h2 id="credits-modal-title" className="font-display text-2xl text-ink-900 tracking-[-0.015em]" style={{ fontWeight: 480 }}>
                    {isOut
                      ? (de ? "Keine Credits mehr." : "You're out of credits.")
                      : (de ? "Credits aufladen" : "Top up credits")}
                  </h2>
                  <p className="text-[13px] text-ink-400 mt-1">
                    {isOut
                      ? (de ? "Deine Module, Vorlesungen und Statistiken bleiben erhalten." : "Your modules, lectures and stats are safe.")
                      : (de ? "Einmalige Pakete, kein Abo. Credits verfallen nie." : "One-time packs, no subscription. Credits never expire.")}
                  </p>
                </div>
                <Tip label={de ? "Schließen — Esc" : "Close — Esc"}>
                  <button
                    onClick={closeCreditsModal}
                    className="btn-ghost-icon w-8 h-8 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <XMarkIcon className="w-4 h-4" strokeWidth={1.8} />
                  </button>
                </Tip>
              </div>

              {/* Queued work banner (8b) */}
              {isOut && pendingWork && (
                <div className="flex items-center gap-3 px-7 py-3 bg-(--accent-wash-softer) border-b border-(--accent-border-soft)">
                  <ExclamationTriangleIcon className="w-4 h-4 text-(--accent-text-strong) shrink-0" strokeWidth={1.6} />
                  <span className="text-[13px] text-ink-600 leading-[1.5]">
                    <span className="font-semibold text-ink-900">{pendingWork}</span>
                    {de ? " wartet. Starte es nach dem Aufladen einfach erneut." : " is waiting. Start it again right after topping up."}
                  </span>
                </div>
              )}

              <div className="px-7 pt-5.5 pb-7 flex flex-col gap-5.5">

                {/* Current balance */}
                <div className="flex items-center justify-between bg-paper-0 border border-(--hairline-card) rounded-[14px] px-4.5 py-3.5">
                  <div>
                    <div className="caps-label">{de ? "Aktueller Stand" : "Current balance"}</div>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="font-display text-[26px] leading-none text-ink-900 tnum" style={{ fontWeight: 520 }}>{credits.toLocaleString(de ? "de-DE" : "en-GB")}</span>
                      <span className="text-[13px] text-ink-600">Credits</span>
                    </div>
                  </div>
                  <span className="text-xs text-ink-400 text-right">
                    {credits === 0
                      ? (de ? "Kein Abo — Credits verfallen nie." : "No subscription — credits never expire.")
                      : (de ? `Reicht für ≈ ${Math.max(1, modules)} neue Module` : `Enough for ≈ ${Math.max(1, modules)} new modules`)}
                  </span>
                </div>

                {/* Packs */}
                <div>
                  <div className="caps-label mb-2.5">{de ? "Paket wählen" : "Choose a pack"}</div>
                  <div className="flex flex-col gap-2">
                    {CREDIT_PACKS.map((pack) => {
                      const isSel = selectedTier === pack.id;
                      return (
                        <button
                          key={pack.id}
                          onClick={() => setSelectedTier(pack.id)}
                          className={`flex items-center gap-3.5 px-4 py-3 rounded-[14px] border text-left transition-[border-color,background-color,box-shadow] duration-200 cursor-pointer ${
                            isSel ? "border-(--accent-border-strong) bg-[color-mix(in_srgb,var(--a-g1)_14%,transparent)]" : "border-(--line-soft) bg-paper-0 hover:border-[color-mix(in_srgb,var(--foreground)_18%,transparent)]"
                          }`}
                          style={isSel ? { boxShadow: "var(--shadow-e1), 0 10px 26px -14px color-mix(in srgb, var(--a-g3) 35%, transparent)" } : undefined}
                        >
                          <span
                            className="w-[18px] h-[18px] rounded-full bg-paper-1 shrink-0 transition-[border-width,border-color] duration-150"
                            style={{ border: isSel ? "5.5px solid var(--a-g2)" : "1.5px solid color-mix(in srgb, var(--foreground) 22%, transparent)" }}
                          />
                          <span className="flex-1 min-w-0">
                            <span className="flex items-center gap-2 flex-wrap">
                              <span className="text-[15px] text-ink-900 tnum tracking-[-0.008em]" style={{ fontWeight: 650 }}>
                                {pack.credits.toLocaleString(de ? "de-DE" : "en-GB")} Credits
                              </span>
                              {pack.popular && (
                                <span className="inline-flex items-center h-5 px-2 rounded-full bg-ink-900 text-(--paper-0) text-[10px] tracking-[0.02em]" style={{ fontWeight: 650 }}>
                                  {de ? "Am beliebtesten" : "Most popular"}
                                </span>
                              )}
                              {pack.bonus && (
                                <span className="inline-flex items-center h-5 px-2 rounded-full bg-(--accent-wash-soft) border border-(--accent-border-soft) text-(--accent-text-strong) text-[10px]" style={{ fontWeight: 650 }}>
                                  {pack.bonus} Bonus
                                </span>
                              )}
                            </span>
                            <span className="block text-[13px] text-ink-400 mt-1">
                              {de ? PACK_VALUE_LINES[pack.id].de : PACK_VALUE_LINES[pack.id].en}
                            </span>
                          </span>
                          <span className="font-display text-[19px] text-ink-900 tnum shrink-0" style={{ fontWeight: 520 }}>
                            {currencySymbol}{pack.price}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* What credits power */}
                <div>
                  <div className="flex items-center gap-1.5 mb-2.5">
                    <div className="caps-label">{de ? "Was Credits antreiben" : "What credits power"}</div>
                    <HelpTip about={de ? "Was Credits antreiben" : "What credits power"} language={language}>
                      {de ? "Credits treiben die KI-Arbeit an (Generieren & Bewerten). Schätzwerte für ein typisches Vorlesungs-PDF mit dem Standard-Modell — Lite ist günstiger, Pro etwas teurer." : "Credits power the AI work (generating & grading). Estimates for a typical lecture PDF on the standard model — Lite costs less, Pro a bit more."}
                    </HelpTip>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5.5 gap-y-2">
                    <div className="flex items-center gap-2">
                      <CloudArrowUpIcon className="w-[15px] h-[15px] text-ink-400 shrink-0" strokeWidth={1.6} />
                      <span className="flex-1 text-[13px] text-ink-600">{de ? "Modul generieren" : "Generate a module"}</span>
                      <span className="text-[13px] font-semibold text-ink-900 tnum">≈ 40</span>
                    </div>
                  </div>
                </div>

                {/* Checkout */}
                <div className="border-t border-(--hairline) pt-5">
                  {/* Busy is working, not unavailable: the face stays accent while
                      Stripe loads (the disabled grey read as "can't buy"), and a
                      second press is swallowed here instead. */}
                  <button
                    onClick={() => { if (!isRedirectingCheckout) handleBuyCredits(selectedTier); }}
                    aria-busy={isRedirectingCheckout || undefined}
                    className={`btn-primary btn-lg w-full tracking-[-0.006em] ${isRedirectingCheckout ? "cursor-wait" : "cursor-pointer"}`}
                  >
                    {isRedirectingCheckout && <ArrowPathIcon className="w-4 h-4 animate-spin" strokeWidth={2} />}
                    {isRedirectingCheckout
                      ? (de ? "Öffne Stripe…" : "Opening Stripe…")
                      : (de ? `Weiter zur Kasse · ${currencySymbol}${selected.price}` : `Continue to checkout · ${currencySymbol}${selected.price}`)}
                  </button>
                  <div className="flex items-center justify-center gap-1.5 mt-3">
                    <LockClosedIcon className="w-3 h-3 text-ink-400" strokeWidth={1.8} />
                    <span className="text-[11px] text-ink-400">
                      {de ? "Sichere Zahlung über Stripe — einmalig, kein Abo." : "Secure checkout via Stripe — one-time payment, no subscription."}
                    </span>
                  </div>
                  {isOut && (
                    <div className="text-center mt-3.5">
                      <button
                        onClick={closeCreditsModal}
                        className="text-[13px] text-ink-600 hover:text-ink-900 transition-colors cursor-pointer"
                        style={{ fontWeight: 550 }}
                      >
                        {de ? "Nicht jetzt — später aufladen" : "Not now — top up later"}
                      </button>
                    </div>
                  )}
                </div>

              </div>
            </ModalDialog>
          </motion.div>
          );
        })()}
      </AnimatePresence>
    </>
  );
}
