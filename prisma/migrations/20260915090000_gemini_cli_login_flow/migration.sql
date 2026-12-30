-- Gemini-Abo: "Konto hinzufügen" in /admin runs agy's Google login inside the
-- container (src/lib/gemini-cli-login-flow.ts). This table is the hand-off for
-- the pasted authorization code between Cloud Run instances — the paste may
-- land on an instance other than the one holding the waiting agy. It never
-- holds a token; `code` is cleared once consumed.
--
-- Additive only: one new table.
CREATE TABLE "GeminiCliLoginFlow" (
  "id"        TEXT NOT NULL PRIMARY KEY,
  -- waiting | exchanging | done | failed
  "status"    TEXT NOT NULL DEFAULT 'waiting',
  "code"      TEXT,
  "email"     TEXT,
  "error"     TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
