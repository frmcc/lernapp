-- Additive only: Merkbilder (mnemonic illustrations) for Konzept-Lernen concepts (docs/concepts-merkbild.md).
-- One new table; a revision without this table works unchanged during the deploy window.
-- No literal below holds a double dash or a semicolon (migrate-turso.mjs strips comments and splits on semicolons).
CREATE TABLE "ConceptImage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "conceptKey" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "manual" BOOLEAN NOT NULL DEFAULT false,
    "imageFile" TEXT,
    "mimeType" TEXT,
    "imageBytes" INTEGER,
    "altText" TEXT NOT NULL DEFAULT '',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "notBefore" DATETIME,
    "leaseUntil" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptImage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ConceptImage_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "ConceptLecture" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ConceptImage_lectureId_conceptId_key" ON "ConceptImage"("lectureId", "conceptId");
CREATE INDEX "ConceptImage_userId_status_notBefore_idx" ON "ConceptImage"("userId", "status", "notBefore");
CREATE INDEX "ConceptImage_userId_conceptId_idx" ON "ConceptImage"("userId", "conceptId");
CREATE INDEX "ConceptImage_userId_lectureId_idx" ON "ConceptImage"("userId", "lectureId");
