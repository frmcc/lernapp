/*
  Warnings:

  - Made the column `userId` on table `BackgroundJob` required. This step will fail if there are existing NULL values in that column.
  - Made the column `userId` on table `ReviewLog` required. This step will fail if there are existing NULL values in that column.
  - Made the column `userId` on table `SRSItem` required. This step will fail if there are existing NULL values in that column.

*/
-- CreateTable
CREATE TABLE "TokenUsageLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "creditsDeducted" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TokenUsageLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_BackgroundJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "subjectMain" TEXT NOT NULL,
    "subjectSub" TEXT NOT NULL DEFAULT 'Module',
    "itemId" TEXT,
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    "userId" TEXT NOT NULL,
    CONSTRAINT "BackgroundJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_BackgroundJob" ("completedAt", "createdAt", "error", "id", "itemId", "status", "subjectMain", "subjectSub", "type", "updatedAt", "userId") SELECT "completedAt", "createdAt", "error", "id", "itemId", "status", "subjectMain", "subjectSub", "type", "updatedAt", "userId" FROM "BackgroundJob";
DROP TABLE "BackgroundJob";
ALTER TABLE "new_BackgroundJob" RENAME TO "BackgroundJob";
CREATE INDEX "BackgroundJob_userId_idx" ON "BackgroundJob"("userId");
CREATE INDEX "BackgroundJob_status_createdAt_idx" ON "BackgroundJob"("status", "createdAt");
CREATE TABLE "new_ReviewLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subjectMain" TEXT NOT NULL,
    "subjectSub" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "completedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    CONSTRAINT "ReviewLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ReviewLog" ("completedAt", "id", "level", "passed", "subjectMain", "subjectSub", "userId") SELECT "completedAt", "id", "level", "passed", "subjectMain", "subjectSub", "userId" FROM "ReviewLog";
DROP TABLE "ReviewLog";
ALTER TABLE "new_ReviewLog" RENAME TO "ReviewLog";
CREATE INDEX "ReviewLog_userId_idx" ON "ReviewLog"("userId");
CREATE TABLE "new_SRSItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subjectMain" TEXT NOT NULL,
    "subjectSub" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tutorPromptUrl" TEXT,
    "tutorPromptContent" TEXT,
    "semester" INTEGER NOT NULL DEFAULT 1,
    "currentLevel" INTEGER NOT NULL DEFAULT 0,
    "nextReviewDate" DATETIME NOT NULL,
    "quiz1Url" TEXT,
    "quiz2Url" TEXT,
    "quiz3Url" TEXT,
    "quiz4Url" TEXT,
    "quiz5Url" TEXT,
    "quiz6Url" TEXT,
    "quiz7Url" TEXT,
    "sourceMaterialUrl" TEXT,
    "sourceMaterialContent" TEXT,
    "blueprint" TEXT,
    "coverageLedger" TEXT,
    "lastFeedback" TEXT,
    "lastVideoPrompt1" TEXT,
    "lastVideoPrompt2" TEXT,
    "notebookId" TEXT,
    "prePodcastPrompt" TEXT,
    "postPodcastPrompt" TEXT,
    "prePodcastUrl" TEXT,
    "postPodcastUrl" TEXT,
    "videoUrl" TEXT,
    "userId" TEXT NOT NULL,
    CONSTRAINT "SRSItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_SRSItem" ("blueprint", "coverageLedger", "createdAt", "currentLevel", "id", "lastFeedback", "lastVideoPrompt1", "lastVideoPrompt2", "nextReviewDate", "notebookId", "postPodcastPrompt", "postPodcastUrl", "prePodcastPrompt", "prePodcastUrl", "quiz1Url", "quiz2Url", "quiz3Url", "quiz4Url", "quiz5Url", "quiz6Url", "quiz7Url", "semester", "sourceMaterialContent", "sourceMaterialUrl", "subjectMain", "subjectSub", "tutorPromptContent", "tutorPromptUrl", "userId", "videoUrl") SELECT "blueprint", "coverageLedger", "createdAt", "currentLevel", "id", "lastFeedback", "lastVideoPrompt1", "lastVideoPrompt2", "nextReviewDate", "notebookId", "postPodcastPrompt", "postPodcastUrl", "prePodcastPrompt", "prePodcastUrl", "quiz1Url", "quiz2Url", "quiz3Url", "quiz4Url", "quiz5Url", "quiz6Url", "quiz7Url", "semester", "sourceMaterialContent", "sourceMaterialUrl", "subjectMain", "subjectSub", "tutorPromptContent", "tutorPromptUrl", "userId", "videoUrl" FROM "SRSItem";
DROP TABLE "SRSItem";
ALTER TABLE "new_SRSItem" RENAME TO "SRSItem";
CREATE INDEX "SRSItem_userId_idx" ON "SRSItem"("userId");
CREATE INDEX "SRSItem_userId_nextReviewDate_idx" ON "SRSItem"("userId", "nextReviewDate");
CREATE INDEX "SRSItem_tutorPromptUrl_idx" ON "SRSItem"("tutorPromptUrl");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "emailVerified" DATETIME,
    "image" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tokenBalance" REAL NOT NULL DEFAULT 50000
);
INSERT INTO "new_User" ("createdAt", "email", "emailVerified", "id", "image", "name") SELECT "createdAt", "email", "emailVerified", "id", "image", "name" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "TokenUsageLog_userId_idx" ON "TokenUsageLog"("userId");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");
