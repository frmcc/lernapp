"use client";
// HelpTip: the small „?“ beside a label — a tap opens what the label means; shut, the page shows only the label.

import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { QuestionMarkCircleIcon } from "@heroicons/react/24/outline";

/** The panel keeps this distance from the viewport's edges, and this one from its „?“. */
const EDGE_PX = 12;
const GAP_PX = 6;

export interface HelpTipProps {
  /** What is explained, as the label beside it reads: the button's accessible name. */
  about: string;
  language: string;
  /** The explanation: plain sentences (inside phrasing content, so no <p> or <div>). */
  children: ReactNode;
  /** The panel's id, for a control that names it in `aria-describedby` (read out even while it is shut). */
  id?: string;
  className?: string;
}

/**
 * The one place for explaining text (`src/components/AGENTS.md › "Explanations"`): a label stands alone and „?“ says the
 * rest to whoever asks. Tip is for naming an icon on hover and never opens on touch; this opens on a press, everywhere.
 * The text is always in the markup, right after its button, so a screen reader reaches it in place and inside a dialog.
 * Open, it sits in the browser's top layer (the Popover API): no scrolling card or modal clips it. It is a `manual`
 * popover, shut by hand — a press elsewhere, the focus moving on, any scroll, Escape — because the browser's own light
 * dismiss misses a tap on iOS and would let one Escape close the dialog behind it too. The Escape is taken by the
 * button's own handler (it has the focus while the panel is open) and marked consumed, so the cascade
 * (`src/hooks/useEscapeCascade.ts`) leaves the layer below alone; no document key listener (ST-keys).
 */
export const HelpTip = memo(function HelpTip({ about, language, children, id, className }: HelpTipProps) {
  const ownId = useId();
  const panelId = id ?? ownId;
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  // Shown and placed before paint: below the „?“ where it fits, else above, slid inside the viewport's side edges.
  useLayoutEffect(() => {
    const button = buttonRef.current, panel = panelRef.current;
    if (!open || !button || !panel) return;
    panel.showPopover?.();
    const at = button.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = panel;
    const below = at.bottom + GAP_PX;
    const top = below + h + EDGE_PX <= window.innerHeight ? below : at.top - GAP_PX - h;
    panel.style.left = `${Math.max(EDGE_PX, Math.min(at.left - EDGE_PX, window.innerWidth - w - EDGE_PX))}px`;
    panel.style.top = `${Math.max(EDGE_PX, top)}px`;
    return () => { if (panel.isConnected) panel.hidePopover?.(); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const t = e.target;
      if (t instanceof Node && (buttonRef.current?.contains(t) || panelRef.current?.contains(t))) return;
      close();
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("scroll", outside, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", close);
    };
  }, [open, close]);

  return (
    <span className={`inline-flex shrink-0 print:hidden ${className ?? ""}`}>
      <button
        ref={buttonRef}
        type="button"
        data-help=""
        aria-label={language !== "english" ? `Erklärung: ${about}` : `What is this? ${about}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={(e) => {
          // Safari focuses no button on a press, and the Escape above needs the focus here.
          e.currentTarget.focus({ preventScroll: true });
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !open) return;
          e.preventDefault();
          close();
        }}
        onBlur={(e) => { if (e.relatedTarget) close(); }}
        className="help-btn tap-target"
      >
        <QuestionMarkCircleIcon aria-hidden="true" className="w-4 h-4" strokeWidth={1.7} />
      </button>
      <span ref={panelRef} id={panelId} role="note" popover="manual" data-open={open || undefined} className="help-pop">
        {children}
      </span>
    </span>
  );
});
