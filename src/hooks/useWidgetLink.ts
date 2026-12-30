"use client";
// concepts · useWidgetLink: the phone's „Heute“ widget opens the app on a module's row (its next Runde starts) or to pair itself

import { useEffect, useRef } from "react";
import type { useToasts } from "@/components/ui/Toast";
import type { RundePhase } from "@/lib/concepts/runde-state";
import type { ConceptDayView } from "@/lib/concepts/study-views";
import { hasWidgetLink, nextRundeOf, widgetModuleKey, widgetModuleOf, widgetTokenOf, withoutWidgetLink } from "@/lib/concepts/widget-link";
import { moduleLabel } from "@/lib/concepts/concept-labels";

export interface UseWidgetLinkParams {
  /** The team engine with its grant: only then is there a Runde to open. */
  active: boolean;
  day: ConceptDayView | null;
  phase: RundePhase;
  start: (key: string) => void;
  resume: (rundeId: string) => void;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

/**
 * The widget (`src/lib/concepts/widget-link.ts`) opens the app in two ways, each read once on load and taken out of the
 * address at once, so a reload starts nothing again:
 *  - `/?runde=<semester>|<subjectMain>`: the module's next Runde opens as „Runde starten“ / „Fortsetzen“ would
 *    (`src/lib/concepts/widget-link.ts › nextRundeOf`), as soon as the day is there; nothing left → a toast says so.
 *  - `/#widget=<token>`: he is asked first (a link from anyone else must not pair a stranger's phone with his account);
 *    only his „Verbinden“ posts the token (POST /api/widget/pair). The widget asks the server again by itself.
 */
export function useWidgetLink({ active, day, phase, start, resume, addToast, language }: UseWidgetLinkParams) {
  const de = language !== "english";
  /** The module a row asked for until its Runde opened; undefined until the address was read. */
  const moduleRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (moduleRef.current !== undefined) return;
    // a test harness's window may have no location or history
    const loc = typeof window === "undefined" ? undefined : window.location;
    moduleRef.current = null;
    if (!loc) return;
    const { search, hash, href } = loc;
    moduleRef.current = widgetModuleOf(search);
    const token = widgetTokenOf(hash);
    if (hasWidgetLink(search, hash)) window.history?.replaceState(window.history.state, "", withoutWidgetLink(href));
    if (!token) return;
    const pair = async () => {
      try {
        const res = await fetch("/api/widget/pair", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        addToast("success", de ? "Widget verbunden — es zeigt deinen Tag in wenigen Sekunden." : "Widget connected — it shows your day in a few seconds.");
      } catch (err) {
        console.error("[widget] pairing failed:", err);
        addToast("error", de ? "Das Widget konnte nicht verbunden werden." : "The widget could not be connected.");
      }
    };
    addToast("undo", de ? "Handy-Widget erkannt" : "Phone widget found", { action: { label: de ? "Verbinden" : "Connect", onClick: () => void pair() } });
  }, [addToast, de]);

  useEffect(() => {
    const key = moduleRef.current;
    if (!key || !active || !day || phase !== "idle") return;
    moduleRef.current = null;
    const next = nextRundeOf(day.runden, key);
    if (next?.state === "active" && next.rundeId) resume(next.rundeId);
    else if (next) start(next.key);
    else {
      const own = day.runden.find((r) => widgetModuleKey(r) === key);
      const name = own ? moduleLabel(own.moduleCode, own.moduleName) : key.slice(key.indexOf("|") + 1);
      addToast("success", de ? `${name}: für heute ist nichts mehr offen.` : `${name}: nothing left for today.`);
    }
  }, [active, day, phase, start, resume, addToast, de]);
}

export type UseWidgetLinkResult = ReturnType<typeof useWidgetLink>;
