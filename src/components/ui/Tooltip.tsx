"use client";
// Tip: the hover and keyboard tooltip; suppressed on touch-only devices.

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** True when the primary pointer can't hover (touch phones/tablets). Tooltips are
 *  a hover/keyboard affordance; on touch they only flash a box over the control
 *  and can swallow the tap (needing a second one), so we suppress them there. */
const noHover = () => typeof window !== "undefined" && window.matchMedia("(hover: none)").matches;

/** Hover intent before the first bubble opens. */
const OPEN_DELAY_MS = 400;
/** Skip-delay: within this window after a bubble closes, the next one opens at
 *  once and without the rise, so scanning a row of icon buttons pays the hover
 *  intent once, not on every hop. Module state on purpose: one pointer, one
 *  warm window for every Tip on the page. */
const SKIP_DELAY_MS = 300;
let lastClosedAt = 0;
const isWarm = () => Date.now() - lastClosedAt < SKIP_DELAY_MS;
/** The bubble keeps this distance from the viewport's side edges. */
const EDGE_PX = 8;

type TipPos = { x: number; y: number; below: boolean; instant: boolean };

/**
 * CRAFT.md §4 — the ink tooltip. Never native `title`.
 * Portal-based (overflow:hidden can't clip it), 400ms hover intent,
 * 140ms fade + 2px rise (CSS .tip-bubble), flips below near the top edge,
 * slides along a side edge instead of hanging off-screen, and follows its
 * control through scrolling. Moving on to a neighbouring control within
 * 300ms opens its bubble at once. Keyboard focus shows it immediately; a
 * mouse click's focus does not. Touch never opens one: a touch press only
 * dismisses (MT-4), so a single tap just activates the control. The wrapper
 * is `display: contents`, so it adds no box; events bubble through it from
 * the real control, and the label is mirrored into aria-label — but only
 * onto interactive controls, since ARIA ignores aria-label on generic
 * divs/spans (AX-9). `describe` is for controls that carry their own visible
 * text ("Nachziehen", "Abo"): that text stays their name — WCAG 2.5.3, voice
 * control says what it sees — and the label becomes their description.
 */
export function Tip({ label, children, side, describe }: {
  label: string;
  children: ReactNode;
  side?: "top" | "bottom";
  describe?: boolean;
}) {
  const [pos, setPos] = useState<TipPos | null>(null);
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const bubbleRef = useRef<HTMLSpanElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const openRef = useRef(false);

  const anchorEl = useCallback(
    () => (wrapRef.current?.firstElementChild as HTMLElement | null) ?? null,
    []
  );
  const clear = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);
  const hide = useCallback(() => {
    clear();
    if (openRef.current) lastClosedAt = Date.now();
    openRef.current = false;
    setPos(null);
  }, [clear]);
  /** The anchor's bubble position, or null once it has left the viewport. */
  const measure = useCallback((instant: boolean): TipPos | null => {
    const el = anchorEl();
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.bottom < 0 || r.top > window.innerHeight) return null;
    const below = side === "bottom" || (side !== "top" && r.top < 72);
    return { x: r.left + r.width / 2, y: below ? r.bottom : r.top, below, instant };
  }, [anchorEl, side]);
  const show = useCallback((instant: boolean) => {
    const next = measure(instant);
    if (!next) return;
    openRef.current = true;
    setPos(next);
  }, [measure]);
  const schedule = useCallback((e: React.PointerEvent) => {
    // Hover only: a touch press also fires pointerenter (hybrid laptops too).
    if (e.pointerType === "touch" || noHover()) return;
    clear();
    if (isWarm()) {
      show(true);
      return;
    }
    timerRef.current = window.setTimeout(() => show(false), OPEN_DELAY_MS);
  }, [clear, show]);
  // Show on focus, but only for real keyboard focus: a mouse click focuses the
  // button too (Chrome), and the bubble it had just dismissed popped straight
  // back up under the cursor. :focus-visible is the browser's own verdict.
  const showOnFocus = useCallback((e: React.FocusEvent) => {
    if (noHover() || !(e.target instanceof Element) || !e.target.matches(":focus-visible")) return;
    show(isWarm());
  }, [show]);

  // Any press dismisses a shown tooltip; touch/pen never open one, so a single
  // tap just activates the control (no black box, no double-tap).
  const handlePointerDown = useCallback(() => {
    hide();
  }, [hide]);

  // Keep the bubble inside the viewport: centred on its control where it fits,
  // slid along the side edge where it doesn't. Measured before paint, so a long
  // label on an edge control never flashes off-screen first.
  useLayoutEffect(() => {
    const el = bubbleRef.current;
    if (!el || !pos) return;
    const half = el.offsetWidth / 2;
    const min = EDGE_PX + half;
    const max = window.innerWidth - EDGE_PX - half;
    el.style.left = `${max < min ? window.innerWidth / 2 : Math.min(Math.max(pos.x, min), max)}px`;
  }, [pos]);

  // While open, the bubble follows its control through any scroll or resize
  // (one measure per frame) and closes once the control leaves the viewport —
  // a position:fixed bubble used to hang where the control had been.
  const open = pos !== null;
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const follow = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const next = measure(true);
        if (!next) {
          hide();
          return;
        }
        setPos((p) => (!p || (p.x === next.x && p.y === next.y && p.below === next.below) ? p : { ...next, instant: p.instant }));
      });
    };
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [open, measure, hide]);

  // AX-14 (WCAG 1.4.13, dismissible): while a tooltip is showing on a focused
  // control, Escape hides it without moving focus off the control. Registered
  // only while `pos` is set so it never shadows Escape elsewhere.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open, hide]);

  useEffect(() => clear, [clear]);

  // Mirror the label into aria-label when the control doesn't bring its own.
  // Track ownership so we KEEP it in sync when the label changes (toggle buttons
  // like speak/stop or pause/resume swap their tooltip text) without clobbering
  // an aria-label the control set itself.
  const ownsAriaRef = useRef(false);
  const descId = useId();
  useEffect(() => {
    const el = anchorEl();
    if (!el) return;
    // ARIA ignores aria-label on generic elements (bare div/span) — only
    // mirror onto controls that actually expose it (AX-9). Data that lives on
    // generic elements needs its own text alternative at the call site.
    if (!el.matches("a,button,input,select,textarea,summary,[role],[tabindex]")) return;
    if (describe) {
      const ids = (el.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean);
      if (!ids.includes(descId)) el.setAttribute("aria-describedby", [...ids, descId].join(" "));
      return;
    }
    if (!el.getAttribute("aria-label") || ownsAriaRef.current) {
      el.setAttribute("aria-label", label);
      ownsAriaRef.current = true;
    }
  }, [anchorEl, label, describe, descId]);

  return (
    <>
      <span
        ref={wrapRef}
        style={{ display: "contents" }}
        onPointerEnter={schedule}
        onPointerLeave={hide}
        onPointerDown={handlePointerDown}
        onFocus={showOnFocus}
        onBlur={hide}
      >
        {children}
        {/* The description's source: hidden, yet aria-describedby still reads it. */}
        {describe && <span id={descId} hidden>{label}</span>}
      </span>
      {pos && typeof document !== "undefined" && createPortal(
        <span
          ref={bubbleRef}
          role="tooltip"
          className="tip-bubble"
          data-below={pos.below || undefined}
          data-instant={pos.instant || undefined}
          style={{ left: pos.x, top: pos.y }}
        >
          {label}
        </span>,
        document.body
      )}
    </>
  );
}
