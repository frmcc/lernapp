"use client";
// ModalDialog: shared dialog chrome for overlays — dialog semantics, a Tab trap, focus restore.

import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "framer-motion";
import { modalPanel } from "@/lib/ui/motion";

/**
 * AX-1 — shared dialog chrome for the app's overlays: real dialog semantics
 * (role/aria-modal/aria-labelledby), initial focus on the panel, a Tab trap,
 * and focus restored to the opener on close. Escape stays with the caller's
 * handler — the dashboard's global ordered one (src/hooks/useEscapeCascade.ts › closeTopmostOverlay) for its overlays,
 * PipelineFlow's own capture-phase one for its stack. The visuals stay whatever
 * `className` says.
 *
 * Lived in the dashboard file until the pipeline explainer needed the same chrome;
 * importing it from there would have been a cycle (DashboardClient imports the
 * explainer), so it moved out whole rather than being copied.
 */
/** How many ModalDialogs are open. While any is, the page behind stays put:
 *  phones scroll the window, and a drag on a scrim or a dialog header used to
 *  scroll the page underneath. A count, so a nested dialog closing doesn't
 *  unlock its parent's page; an attribute + CSS rule (html[data-dialog-open]),
 *  so it never fights TutorPanel's own inline root lock (MT-12b). */
let openDialogs = 0;

export default function ModalDialog({
  labelledBy,
  className,
  onClick,
  children,
}: {
  labelledBy: string;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    openDialogs += 1;
    root.setAttribute("data-dialog-open", "");
    return () => {
      openDialogs -= 1;
      if (openDialogs === 0) root.removeAttribute("data-dialog-open");
    };
  }, []);
  useEffect(() => {
    const opener = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);
  const trapTab = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab" || !panelRef.current) return;
    const focusables = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );
    if (focusables.length === 0) {
      e.preventDefault();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panelRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };
  return (
    <motion.div
      {...modalPanel}
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      tabIndex={-1}
      onKeyDown={trapTab}
      onClick={onClick}
      className={`outline-none ${className ?? ""}`}
    >
      {children}
    </motion.div>
  );
}
