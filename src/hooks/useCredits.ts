"use client";
// billing · useCredits: credit balance and its re-read, credits shop / out-of-credits modal, Stripe checkout with the post-checkout poll, currency symbol

import { useCallback, useEffect, useState, type RefObject } from "react";
import type { useToasts } from "@/components/ui/Toast";
import type { CreditTierId } from "@/lib/billing/credit-packs";

export interface UseCreditsParams {
  initialTokenBalance: number;
  languageRef: RefObject<string>;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

export function useCredits({ initialTokenBalance, languageRef, addToast, language }: UseCreditsParams) {
  // SaaS: credit balance (micro-tokens; 10,000 tokens = 1 credit), API token,
  // checkout state and the locale-based currency symbol.
  const [tokenBalance, setTokenBalance] = useState<number>(initialTokenBalance);
  const [showCreditsModal, setShowCreditsModal] = useState<{ isOpen: boolean, mode: 'out' | 'buy' }>({ isOpen: false, mode: 'buy' });
  const [isRedirectingCheckout, setIsRedirectingCheckout] = useState(false);
  const [currencySymbol, setCurrencySymbol] = useState<"$" | "€">("$");
  /** Pack pre-selected in the shop (design default: the most-popular tier). */
  const [selectedTier, setSelectedTier] = useState<CreditTierId>("tier3");
  /** Work that hit the 402 wall — named in the out-of-credits banner. */
  const [pendingWork, setPendingWork] = useState<string | null>(null);

  const closeCreditsModal = useCallback(() => {
    setShowCreditsModal({ isOpen: false, mode: "buy" });
    setPendingWork(null);
  }, []);

  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz && (tz.startsWith('Europe/') || tz.startsWith('Africa/'))) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time client locale read; a lazy initializer would mismatch the SSR markup
        setCurrencySymbol("€");
      }
    } catch { /* fallback: $ */ }
  }, []);

  // Post-checkout confirmation: Stripe redirects back to /?checkout=success,
  // but the webhook credits the account asynchronously — poll settings briefly
  // until the balance moves, then confirm with a toast (8c "After checkout").
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const status = params.get("checkout");
    if (!status) return;
    window.history.replaceState({}, "", window.location.pathname); // clean URL
    if (status !== "success") return;

    let cancelled = false;
    let baseline: number | null = null;
    let attempts = 0;
    const poll = async () => {
      if (cancelled) return;
      attempts += 1;
      try {
        const data = await fetch("/api/settings").then(r => r.json());
        if (cancelled || data.error) return;
        const bal = typeof data.tokenBalance === "number" ? data.tokenBalance : 0;
        if (baseline === null) baseline = bal;
        const base: number = baseline ?? bal;
        if (bal > base) {
          setTokenBalance(bal);
          const de = languageRef.current === "german";
          const added = Math.floor((bal - base) / 10000).toLocaleString(de ? "de-DE" : "en-GB");
          const total = Math.floor(bal / 10000).toLocaleString(de ? "de-DE" : "en-GB");
          addToast("success", de
            ? `Aufladung abgeschlossen — +${added} Credits, neuer Stand ${total}.`
            : `Top-up complete — +${added} credits, new balance ${total}.`);
          return;
        }
        if (attempts >= 5) {
          setTokenBalance(bal);
          const de = languageRef.current === "german";
          addToast("success", de
            ? "Aufladung abgeschlossen — deine Credits erscheinen gleich."
            : "Top-up complete — your credits will appear in a moment.");
          return;
        }
      } catch { /* transient — keep polling */ }
      if (!cancelled && attempts < 5) window.setTimeout(poll, 1500);
    };
    poll();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot on mount; addToast is stable
  }, []);

  /**
   * Re-read the credit balance. Generation and grading both deduct server-side
   * while the stream runs, so the counter in the header (and in the credits
   * modal) was wrong from the end of the first run until the next reload. Called
   * once per finished run — done OR error, because a run that died halfway has
   * still paid for the steps it completed — and never on a timer.
   */
  const refreshBalance = useCallback(() => {
    fetch("/api/settings")
      .then(res => res.json())
      .then(data => { if (!data.error && data.tokenBalance !== undefined) setTokenBalance(data.tokenBalance); })
      .catch(() => { /* keep the last known balance — a stale counter isn't worth a toast */ });
  }, []);

  const handleBuyCredits = async (tier: string) => {
    try {
      setIsRedirectingCheckout(true);
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier })
      });
      const data = await res.json();
      if (data.url) {
        window.location.assign(data.url); // Redirect to Stripe Checkout
      } else {
        console.error("No checkout URL returned:", data);
        addToast("error", language === "german" ? "Checkout konnte nicht gestartet werden." : "Failed to start checkout.");
        setIsRedirectingCheckout(false);
      }
    } catch (e) {
      console.error("Failed to start checkout", e);
      addToast("error", language === "german" ? "Checkout konnte nicht gestartet werden." : "Failed to start checkout.");
      setIsRedirectingCheckout(false);
    }
  };

  return { tokenBalance, setTokenBalance, showCreditsModal, setShowCreditsModal, isRedirectingCheckout, currencySymbol, selectedTier, setSelectedTier, pendingWork, setPendingWork, closeCreditsModal, refreshBalance, handleBuyCredits };
}

export type UseCreditsResult = ReturnType<typeof useCredits>;
