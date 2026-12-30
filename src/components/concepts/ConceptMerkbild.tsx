"use client";
// ConceptMerkbild, ConceptImageChip, ConceptMakeImageChip: Merkbilder on Runde answer reveals and in Bibliothek cards.
// Props only; inline tap-to-enlarge toggle (no modal overlay, no global key listener).

import { useState, type ReactNode } from "react";
import { ArrowPathIcon, ArrowsPointingInIcon, ArrowsPointingOutIcon, ClockIcon, ExclamationCircleIcon, PhotoIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import {
  imageSrcOf,
  type ConceptImageRef,
  type ConceptImageView,
} from "@/lib/concepts/concept-image-contract";

const CHIP_LINK = "btn-link tap-target inline-flex items-center gap-1 text-[12px]";

function Spin() {
  return <ArrowPathIcon aria-hidden className="w-3 h-3 animate-spin shrink-0" strokeWidth={2} />;
}

function clockOf(iso: string | null, de: boolean): string | null {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString(de ? "de-DE" : "en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });
}

/** Displays one stored Merkbild inside a warm paper frame with inline tap-to-enlarge toggle.
 *  Never renders before answer reveal (Runde) and sits inside the card's due-veil block (Bibliothek). */
export function ConceptMerkbild({
  image,
  language,
  compact = false,
}: {
  image: ConceptImageRef;
  language: string;
  compact?: boolean;
}) {
  const de = language !== "english";
  const [expanded, setExpanded] = useState(false);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const key = `${image.id}:${image.rev}`;
  const failed = failedKey === key;

  if (failed) {
    return (
      <p className="mt-2.5 text-[12px] text-ink-400">
        {de ? "Merkbild gerade nicht ladbar." : "Memory image could not be loaded right now."}
      </p>
    );
  }

  const label = de ? "Merkbild" : "Memory image";
  const toggleText = expanded ? (de ? "Kleiner" : "Smaller") : (de ? "Größer" : "Enlarge");
  const frameWidth = expanded
    ? "w-full"
    : compact
      ? "w-full max-w-[260px] sm:max-w-[300px]"
      : "w-full max-w-[320px] sm:max-w-[380px]";

  return (
    <figure className="mt-3 flex flex-col gap-1.5">
      <div className={`flex items-center justify-between gap-2 ${frameWidth}`}>
        <figcaption className="caps-label">{label}</figcaption>
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
          className="btn-link inline-flex items-center gap-1 text-[11.5px] cursor-pointer"
        >
          {expanded
            ? <ArrowsPointingInIcon aria-hidden className="w-3 h-3 shrink-0" strokeWidth={2} />
            : <ArrowsPointingOutIcon aria-hidden className="w-3 h-3 shrink-0" strokeWidth={2} />}
          {toggleText}
        </button>
      </div>
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        aria-label={expanded ? (de ? "Merkbild verkleinern" : "Shrink memory image") : (de ? "Merkbild vergrößern" : "Enlarge memory image")}
        aria-expanded={expanded}
        className={`${frameWidth} block text-left rounded-[12px] overflow-hidden border border-(--hairline-card) bg-paper-1 cursor-pointer transition-all`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- private authenticated route with ?v= cache busting */}
        <img
          src={imageSrcOf(image.id, image.rev)}
          alt={image.alt || label}
          loading="lazy"
          decoding="async"
          onError={() => setFailedKey(key)}
          className={`block w-full aspect-[4/3] ${expanded ? "object-contain" : "object-cover"}`}
        />
      </button>
    </figure>
  );
}

/** Card header chip for an existing ConceptImage row: pending („Merkbild entsteht…“ / „ab HH:MM“),
 *  error („Merkbild: nochmal“), or ready („Neues Merkbild“ when Abo generation is enabled).
 *  Shares `data-tap="merkbild:<conceptId>"` with `ConceptMakeImageChip` for keyboard focus retention. */
export function ConceptImageChip({
  image: img,
  busy = false,
  onRegenerate,
  onRetry,
  language,
}: {
  image: ConceptImageView;
  busy?: boolean;
  onRegenerate?: (conceptId: string) => void;
  onRetry?: (id: string) => void;
  language: string;
}) {
  const de = language !== "english";
  const tap = `merkbild:${img.conceptId}`;
  const pill = (children: ReactNode, busyNow = false) => (
    <span data-tap={tap} tabIndex={-1} aria-busy={busyNow || undefined} className="pill outline-none">
      {children}
    </span>
  );

  if (img.status === "pending") {
    const at = clockOf(img.deferredUntil, de);
    if (at && !img.started) {
      return (
        <Tip label={img.error ?? (de ? `Merkbild wartet — nächster Versuch ab ${at}` : `Memory image paused — next try from ${at}`)} describe>
          {pill(<><ClockIcon aria-hidden className="w-3 h-3 shrink-0" strokeWidth={2} />{de ? `Merkbild ab ${at}` : `Image from ${at}`}</>)}
        </Tip>
      );
    }
    return pill(<><Spin />{de ? "Merkbild entsteht…" : "Image in progress…"}</>, true);
  }

  if (img.status === "error") {
    if (onRetry) {
      const tip = busy
        ? (de ? "Wird erneut versucht" : "Trying again")
        : img.error ?? (de ? "Merkbild erneut erstellen" : "Try creating the memory image again");
      return (
        <Tip label={tip} describe>
          <button
            type="button"
            data-tap={tap}
            onClick={() => { if (!busy) onRetry(img.id); }}
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
            className={busy ? `${CHIP_LINK} !cursor-default` : `${CHIP_LINK} cursor-pointer !text-(--grade-fail-text)`}
          >
            {busy ? <Spin /> : <ExclamationCircleIcon aria-hidden className="w-3 h-3 shrink-0" strokeWidth={2} />}
            {de ? "Merkbild: nochmal" : "Image: retry"}
          </button>
        </Tip>
      );
    }
    return pill(de ? "Merkbild: Fehler" : "Image: failed");
  }

  if (img.ready && onRegenerate) {
    return (
      <Tip label={de ? "Ein neues Merkbild für dieses Konzept erstellen" : "Generate a fresh memory image for this concept"} describe>
        <button
          type="button"
          data-tap={tap}
          onClick={() => { if (!busy) onRegenerate(img.conceptId); }}
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          className={busy ? `${CHIP_LINK} !cursor-default` : `${CHIP_LINK} cursor-pointer`}
        >
          <ArrowPathIcon aria-hidden className={`w-3 h-3 shrink-0 ${busy ? "animate-spin" : ""}`} strokeWidth={2} />
          {de ? "Neues Merkbild" : "New image"}
        </button>
      </Tip>
    );
  }
  return null;
}

/** Card header button „Merkbild erstellen“ while a built concept has no Merkbild yet (Abo enabled only). */
export function ConceptMakeImageChip({
  conceptId,
  busy = false,
  onMake,
  language,
}: {
  conceptId: string;
  busy?: boolean;
  onMake: (conceptId: string) => void;
  language: string;
}) {
  const de = language !== "english";
  return (
    <Tip label={de ? "Ein einprägsames Merkbild nur zu diesem Konzept erstellen" : "Create a memorable visual mnemonic for this concept"} describe>
      <button
        type="button"
        data-tap={`merkbild:${conceptId}`}
        onClick={() => { if (!busy) onMake(conceptId); }}
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        className={busy ? `${CHIP_LINK} !cursor-default` : `${CHIP_LINK} cursor-pointer`}
      >
        {busy ? <Spin /> : <PhotoIcon aria-hidden className="w-3 h-3 shrink-0" strokeWidth={2} />}
        {de ? "Merkbild erstellen" : "Create image"}
      </button>
    </Tip>
  );
}
