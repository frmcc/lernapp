"use client";
// reviews · useCalendarFeed: API and calendar tokens, the token generator, the calendar-sync modal flags and the feed link query strings

import { useState } from "react";
import type { useToasts } from "@/components/ui/Toast";

export interface UseCalendarFeedParams {
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

export function useCalendarFeed({ addToast, language }: UseCalendarFeedParams) {
  const [apiToken, setApiToken] = useState<string>("");
  // Read-only token used only in calendar feed URLs (safe to share; unlike
  // apiToken it can't authorize generate/grade). Supplied by GET /api/settings.
  const [calendarToken, setCalendarToken] = useState<string>("");

  const handleGenerateApiToken = async () => {
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_api_token" })
      });
      const data = await res.json();
      if (data.apiToken) {
        setApiToken(data.apiToken);
      } else if (data.error) {
        addToast("error", `${language === "german" ? "Fehler" : "Error"}: ${data.error}`);
      }
    } catch (e) {
      console.error("Failed to generate token", e);
      addToast("error", language === "german" ? "Token konnte nicht generiert werden." : "Failed to generate the API token.");
    }
  };

  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [calendarUrlCopied, setCalendarUrlCopied] = useState(false);

  // Calendar feeds authenticate via ?token=. Fall back to apiToken so behaviour
  // is never worse than before if settings hasn't loaded.
  const calendarLinkToken = calendarToken || apiToken;
  const calTokenAnd = calendarLinkToken ? `&token=${calendarLinkToken}` : "";
  const calTokenOnly = calendarLinkToken ? `?token=${calendarLinkToken}` : "";

  return { apiToken, setApiToken, setCalendarToken, handleGenerateApiToken, showCalendarModal, setShowCalendarModal, calendarUrlCopied, setCalendarUrlCopied, calendarLinkToken, calTokenAnd, calTokenOnly };
}

export type UseCalendarFeedResult = ReturnType<typeof useCalendarFeed>;
