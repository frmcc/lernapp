/*
  Warnings:

  - You are about to drop the column `quiz1DocId` on the `SRSItem` table. All the data in the column will be lost.
  - You are about to drop the column `quiz2DocId` on the `SRSItem` table. All the data in the column will be lost.
  - You are about to drop the column `quiz3DocId` on the `SRSItem` table. All the data in the column will be lost.
  - You are about to drop the column `quiz4DocId` on the `SRSItem` table. All the data in the column will be lost.
  - You are about to drop the column `quiz5DocId` on the `SRSItem` table. All the data in the column will be lost.
  - You are about to drop the column `sourceMaterialId` on the `SRSItem` table. All the data in the column will be lost.
  - You are about to drop the column `tutorPromptDocId` on the `SRSItem` table. All the data in the column will be lost.
  - Added the required column `userId` to the `PushSubscription` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "User" ADD COLUMN "emailVerified" DATETIME;
ALTER TABLE "User" ADD COLUMN "image" TEXT;

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,
    CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" DATETIME NOT NULL,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "AppConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "currentSemester" INTEGER NOT NULL DEFAULT 1,
    "modulePresets" TEXT NOT NULL DEFAULT '[]',
    "language" TEXT NOT NULL DEFAULT 'german',
    "userId" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AppConfig_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ReviewLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subjectMain" TEXT NOT NULL,
    "subjectSub" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "completedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT,
    CONSTRAINT "ReviewLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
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
    "completedAt" DATETIME,
    "userId" TEXT,
    CONSTRAINT "BackgroundJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_BackgroundJob" ("completedAt", "createdAt", "error", "id", "itemId", "status", "subjectMain", "subjectSub", "type") SELECT "completedAt", "createdAt", "error", "id", "itemId", "status", "subjectMain", "subjectSub", "type" FROM "BackgroundJob";
DROP TABLE "BackgroundJob";
ALTER TABLE "new_BackgroundJob" RENAME TO "BackgroundJob";
CREATE TABLE "new_PushSubscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_PushSubscription" ("auth", "createdAt", "endpoint", "id", "p256dh") SELECT "auth", "createdAt", "endpoint", "id", "p256dh" FROM "PushSubscription";
DROP TABLE "PushSubscription";
ALTER TABLE "new_PushSubscription" RENAME TO "PushSubscription";
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");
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
    "userId" TEXT,
    CONSTRAINT "SRSItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_SRSItem" ("createdAt", "currentLevel", "id", "lastFeedback", "lastVideoPrompt1", "lastVideoPrompt2", "nextReviewDate", "sourceMaterialContent", "subjectMain", "subjectSub", "tutorPromptContent", "userId") SELECT "createdAt", "currentLevel", "id", "lastFeedback", "lastVideoPrompt1", "lastVideoPrompt2", "nextReviewDate", "sourceMaterialContent", "subjectMain", "subjectSub", "tutorPromptContent", "userId" FROM "SRSItem";
DROP TABLE "SRSItem";
ALTER TABLE "new_SRSItem" RENAME TO "SRSItem";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Account_provider_providerAccountId_key" ON "Account"("provider", "providerAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_token_key" ON "VerificationToken"("token");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_identifier_token_key" ON "VerificationToken"("identifier", "token");

-- CreateIndex
CREATE UNIQUE INDEX "AppConfig_userId_key" ON "AppConfig"("userId");
