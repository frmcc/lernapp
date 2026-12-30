-- Uni-Portal: the TraiNex campus-system mirror (Stundenplan, Lernmaterial,
-- TraiNex-Mails, Aktuelles) as its own gated sidebar tab. Scraper is
-- src/lib/trainex.ts, orchestration src/lib/uni-sync.ts.
--
-- SINGLE-TENANT BY NATURE: the sync logs into ONE person's university account
-- with credentials that person entered themselves; the grant below only
-- decides who sees the tab. The password column holds an AES-256-GCM
-- ciphertext (src/lib/uni-crypto.ts), never plaintext.
--
-- Additive only: five new tables and one new column. An account without the
-- grant is byte-identical to before.

CREATE TABLE "UniPortalAccount" (
  "id"              TEXT NOT NULL PRIMARY KEY,
  "userId"          TEXT NOT NULL,
  "username"        TEXT NOT NULL,
  "passwordEnc"     TEXT NOT NULL,
  "lastSyncAt"      DATETIME,
  "lastSyncStatus"  TEXT,
  "lastSyncSummary" TEXT NOT NULL DEFAULT '{}',
  "createdAt"       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       DATETIME NOT NULL,
  CONSTRAINT "UniPortalAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "UniPortalAccount_userId_key" ON "UniPortalAccount"("userId");

-- Stundenplan entries, from the portal's own iCal export. uid = ICS UID when
-- present, else a content hash — the upsert key for re-syncs either way.
CREATE TABLE "UniEvent" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "userId"      TEXT NOT NULL,
  "uid"         TEXT NOT NULL,
  "start"       DATETIME NOT NULL,
  "end"         DATETIME,
  "title"       TEXT NOT NULL,
  "location"    TEXT NOT NULL DEFAULT '',
  "description" TEXT NOT NULL DEFAULT '',
  "syncedAt"    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UniEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "UniEvent_userId_uid_key" ON "UniEvent"("userId", "uid");
CREATE INDEX "UniEvent_userId_start_idx" ON "UniEvent"("userId", "start");

-- Lernmaterial archive entries. did = TraiNex's stable file id; the volatile
-- per-session download token (did_sec) is deliberately NOT stored —
-- /api/uni/file re-resolves it live at download time.
CREATE TABLE "UniMaterial" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "userId"      TEXT NOT NULL,
  "did"         TEXT NOT NULL,
  "folderName"  TEXT NOT NULL,
  "title"       TEXT NOT NULL,
  "filename"    TEXT NOT NULL DEFAULT '',
  "fileType"    TEXT NOT NULL DEFAULT '',
  "sizeMb"      REAL,
  "dateText"    TEXT NOT NULL DEFAULT '',
  "uploadedBy"  TEXT NOT NULL DEFAULT '',
  "isNew"       BOOLEAN NOT NULL DEFAULT false,
  "firstSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt"  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "gone"        BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "UniMaterial_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "UniMaterial_userId_did_key" ON "UniMaterial"("userId", "did");
CREATE INDEX "UniMaterial_userId_folderName_idx" ON "UniMaterial"("userId", "folderName");

-- TraiNex-Mails. The portal deletes contents after 6 months and subjects after
-- 12 — this table is what makes them permanent.
CREATE TABLE "UniMessage" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "userId"      TEXT NOT NULL,
  "mid"         TEXT NOT NULL,
  "subject"     TEXT NOT NULL,
  "sender"      TEXT NOT NULL DEFAULT '',
  "senderEmail" TEXT NOT NULL DEFAULT '',
  "dateText"    TEXT NOT NULL DEFAULT '',
  "sentAt"      DATETIME,
  "body"        TEXT NOT NULL DEFAULT '',
  "attachments" TEXT NOT NULL DEFAULT '[]',
  "syncedAt"    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UniMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "UniMessage_userId_mid_key" ON "UniMessage"("userId", "mid");
CREATE INDEX "UniMessage_userId_sentAt_idx" ON "UniMessage"("userId", "sentAt");

-- Aktuelles announcements (the portal's bulletin board).
CREATE TABLE "UniNotice" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "userId"      TEXT NOT NULL,
  "extId"       TEXT NOT NULL,
  "title"       TEXT NOT NULL,
  "body"        TEXT NOT NULL DEFAULT '',
  "author"      TEXT NOT NULL DEFAULT '',
  "dateText"    TEXT NOT NULL DEFAULT '',
  "postedAt"    DATETIME,
  "firstSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt"  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "gone"        BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "UniNotice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "UniNotice_userId_extId_key" ON "UniNotice"("userId", "extId");
CREATE INDEX "UniNotice_userId_postedAt_idx" ON "UniNotice"("userId", "postedAt");

-- The grant. NOT NULL DEFAULT false, so every existing account is unchanged.
ALTER TABLE "AppConfig" ADD COLUMN "uniPortalOverride" BOOLEAN NOT NULL DEFAULT false;
