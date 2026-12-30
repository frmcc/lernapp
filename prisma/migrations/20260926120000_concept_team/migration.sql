-- Additive only: Konzept-Lernen team engine (docs/concepts-team.md) — 18 new tables, columns on Concept, ConceptLecture, AppConfig.
-- Engine switch AppConfig.conceptEngine defaults to 'ladder' and every new lane column defaults to
-- 'ladder', so every account behaves exactly as before after the deploy. New tables and defaulted or
-- nullable columns only (no UPDATE, DROP, rename or backfill), so the running revision keeps working
-- during the deploy window. Foreign keys only to User and inside the Konzept-Lernen tables, all
-- cascading. References added to existing tables are soft ids. No literal below holds a double dash
-- or a semicolon (migrate-turso.mjs strips comments and splits on semicolons).

-- Concept: birth lane, typed card, unit tier and Kern flag, located pages, build state, depth dial.
-- Team code never writes the ladder columns (level, phase, cycle, both dates, exam columns, tracked):
-- a rollback resumes from them.
ALTER TABLE "Concept" ADD COLUMN "lane" TEXT NOT NULL DEFAULT 'ladder';
ALTER TABLE "Concept" ADD COLUMN "cardKind" TEXT;
ALTER TABLE "Concept" ADD COLUMN "moduleCode" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Concept" ADD COLUMN "tier" TEXT;
ALTER TABLE "Concept" ADD COLUMN "emphasis" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Concept" ADD COLUMN "kern" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Concept" ADD COLUMN "kernLocked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Concept" ADD COLUMN "depthFull" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Concept" ADD COLUMN "pageFrom" INTEGER;
ALTER TABLE "Concept" ADD COLUMN "pageTo" INTEGER;
ALTER TABLE "Concept" ADD COLUMN "cardRev" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Concept" ADD COLUMN "buildState" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Concept" ADD COLUMN "mergedIntoId" TEXT;
ALTER TABLE "Concept" ADD COLUMN "runId" TEXT;
ALTER TABLE "Concept" ADD COLUMN "depth" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Concept" ADD COLUMN "depthPasses" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Concept" ADD COLUMN "depthLastPassAt" DATETIME;
ALTER TABLE "Concept" ADD COLUMN "depthLastDeepAt" DATETIME;
ALTER TABLE "Concept" ADD COLUMN "depthRoute" TEXT;
ALTER TABLE "Concept" ADD COLUMN "depthRoutePartnerId" TEXT;
ALTER TABLE "Concept" ADD COLUMN "depthRouteAt" DATETIME;
ALTER TABLE "Concept" ADD COLUMN "depthLastForm" TEXT;
ALTER TABLE "Concept" ADD COLUMN "dialsAdoptedAt" DATETIME;

-- ConceptLecture: birth lane, lecture or Übungsblatt, the authoritative module code and Teil,
-- line of argument, exam hints, build state and page coverage.
ALTER TABLE "ConceptLecture" ADD COLUMN "lane" TEXT NOT NULL DEFAULT 'ladder';
ALTER TABLE "ConceptLecture" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'lecture';
ALTER TABLE "ConceptLecture" ADD COLUMN "moduleCode" TEXT NOT NULL DEFAULT '';
ALTER TABLE "ConceptLecture" ADD COLUMN "teil" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ConceptLecture" ADD COLUMN "argument" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "ConceptLecture" ADD COLUMN "discipline" TEXT NOT NULL DEFAULT '';
ALTER TABLE "ConceptLecture" ADD COLUMN "examHints" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "ConceptLecture" ADD COLUMN "buildState" TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE "ConceptLecture" ADD COLUMN "buildRunId" TEXT;
ALTER TABLE "ConceptLecture" ADD COLUMN "coverage" TEXT NOT NULL DEFAULT '{}';

-- AppConfig: the engine switch (admin-only, resolved by src/lib/access/access.ts), the study
-- calendar (null = defaults) and the Kern cap per upload (null = the policy default, clamped
-- 1 to 6, so the default lives only in CONCEPT_POLICY). conceptACap and conceptDailyCap stay
-- the ladder's.
ALTER TABLE "AppConfig" ADD COLUMN "conceptEngine" TEXT NOT NULL DEFAULT 'ladder';
ALTER TABLE "AppConfig" ADD COLUMN "conceptCalendar" TEXT;
ALTER TABLE "AppConfig" ADD COLUMN "conceptKernCap" INTEGER;

CREATE INDEX "Concept_userId_lane_moduleCode_idx" ON "Concept"("userId", "lane", "moduleCode");

-- One uploaded file (lecture PDF or DOCX, Übungsblatt, Musterlösung), pages extracted once.
CREATE TABLE "ConceptSource" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "uploadId" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'lecture',
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "layout" TEXT NOT NULL DEFAULT 'document',
    "pageCount" INTEGER NOT NULL,
    "textPages" INTEGER NOT NULL DEFAULT 0,
    "semester" INTEGER NOT NULL,
    "subjectMain" TEXT NOT NULL,
    "archiveUrl" TEXT,
    "sha256" TEXT NOT NULL,
    "extractor" TEXT NOT NULL DEFAULT '',
    "stats" TEXT NOT NULL DEFAULT '{}',
    "examLiterature" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConceptSource_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Its pages as extracted: text, table rows, figure and textless flags.
CREATE TABLE "ConceptSourcePage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sourceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "label" TEXT,
    "title" TEXT NOT NULL DEFAULT '',
    "text" TEXT NOT NULL DEFAULT '',
    "tableText" TEXT NOT NULL DEFAULT '',
    "words" INTEGER NOT NULL DEFAULT 0,
    "hasTable" BOOLEAN NOT NULL DEFAULT false,
    "figureHeavy" BOOLEAN NOT NULL DEFAULT false,
    "textless" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "ConceptSourcePage_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "ConceptSource" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Immutable typed-card revisions. Concept.cardRev points at the current one.
CREATE TABLE "ConceptCardRevision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "rev" INTEGER NOT NULL,
    "cardKind" TEXT NOT NULL,
    "card" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "sourceId" TEXT,
    "taskId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConceptCardRevision_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "Concept" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- One anchored, checkable proposition of a concept (anchor verbatim, page code-assigned).
CREATE TABLE "ConceptFact" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "moduleCode" TEXT NOT NULL DEFAULT '',
    "sourceId" TEXT,
    "runId" TEXT,
    "handle" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL DEFAULT 0,
    "type" TEXT NOT NULL,
    "facet" TEXT NOT NULL,
    "tier" TEXT NOT NULL DEFAULT 'T2',
    "subject" TEXT NOT NULL,
    "relation" TEXT NOT NULL DEFAULT '',
    "value" TEXT NOT NULL DEFAULT '',
    "qualifier" TEXT NOT NULL DEFAULT '',
    "direction" TEXT NOT NULL DEFAULT 'none',
    "system" TEXT,
    "variant" TEXT,
    "setId" TEXT,
    "setPos" INTEGER,
    "alsoCalled" TEXT NOT NULL DEFAULT '[]',
    "keySlot" TEXT NOT NULL DEFAULT 'subject',
    "persons" TEXT NOT NULL DEFAULT '{}',
    "subjectFrom" TEXT NOT NULL DEFAULT 'anchor',
    "accept" TEXT NOT NULL DEFAULT '[]',
    "text" TEXT NOT NULL,
    "anchor" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "anchorKind" TEXT NOT NULL DEFAULT 'text',
    "match" TEXT NOT NULL DEFAULT 'exact',
    "status" TEXT NOT NULL DEFAULT 'anchored',
    "risk" BOOLEAN NOT NULL DEFAULT false,
    "framed" BOOLEAN NOT NULL DEFAULT false,
    "unsuitableForms" TEXT NOT NULL DEFAULT '[]',
    "verifiedBy" TEXT,
    "verifyQuote" TEXT,
    "note" TEXT,
    "dupOfId" TEXT,
    "refinesId" TEXT,
    "revFrom" INTEGER NOT NULL DEFAULT 1,
    "revTo" INTEGER,
    "buildTaskId" TEXT,
    "verifyTaskId" TEXT,
    "muted" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptFact_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "Concept" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- A set that IS the construct (stages, phases, criteria). Members are ConceptFact rows.
CREATE TABLE "ConceptFactSet" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "runId" TEXT,
    "handle" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ordered" BOOLEAN NOT NULL DEFAULT false,
    "tier" TEXT NOT NULL DEFAULT 'T2',
    "size" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "page" INTEGER,
    "anchor" TEXT,
    "muted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptFactSet_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "Concept" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- A calculation procedure of a Procedure concept.
CREATE TABLE "ConceptProcedure" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "variants" TEXT NOT NULL DEFAULT '{}',
    "workedExamplePages" TEXT NOT NULL DEFAULT '[]',
    "generatorId" TEXT,
    "paramSpec" TEXT NOT NULL DEFAULT '{}',
    "golden" TEXT NOT NULL DEFAULT 'none',
    "stage" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'active',
    "builtBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptProcedure_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "Concept" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Typed edges across lectures and modules. Both ends cascade with their concept.
CREATE TABLE "ConceptEdge" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    "feature" TEXT NOT NULL DEFAULT '',
    "prediction" TEXT NOT NULL DEFAULT '',
    "why" TEXT NOT NULL DEFAULT '',
    "factIds" TEXT NOT NULL DEFAULT '[]',
    "fromModule" TEXT NOT NULL DEFAULT '',
    "toModule" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "sourceLectureId" TEXT,
    "taskId" TEXT,
    "decidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConceptEdge_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "Concept" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ConceptEdge_toId_fkey" FOREIGN KEY ("toId") REFERENCES "Concept" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Memory state per retrievable unit. ladderDueDate = pristine plan, nextReviewDate = derived.
CREATE TABLE "ConceptMemory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "subjectMain" TEXT NOT NULL,
    "moduleCode" TEXT NOT NULL DEFAULT '',
    "unitKind" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "tier" TEXT NOT NULL DEFAULT 'T2',
    "factType" TEXT,
    "pairKey" TEXT,
    "phase" TEXT NOT NULL DEFAULT 'new',
    "stability" REAL NOT NULL DEFAULT 1,
    "reps" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "stage" INTEGER NOT NULL DEFAULT 0,
    "sweepOnly" BOOLEAN NOT NULL DEFAULT false,
    "muted" BOOLEAN NOT NULL DEFAULT false,
    "lastReviewAt" DATETIME,
    "lastConfidence" TEXT,
    "lastSource" TEXT,
    "lastForm" TEXT,
    "lastCorrect" BOOLEAN,
    "highConfError" BOOLEAN NOT NULL DEFAULT false,
    "ladderDueDate" DATETIME,
    "nextReviewDate" DATETIME,
    "examId" TEXT,
    "windowDay" DATETIME,
    "windowDoneAt" DATETIME,
    "pullDay" DATETIME,
    "pullDoneAt" DATETIME,
    "pullReason" TEXT,
    "ruleVersion" INTEGER NOT NULL DEFAULT 1,
    "prevLadderDueDate" DATETIME,
    "prevRuleVersion" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptMemory_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "Concept" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Every practice item of the team engine. The secret column never leaves the server before grading.
CREATE TABLE "ConceptItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "subjectMain" TEXT NOT NULL,
    "moduleCode" TEXT NOT NULL DEFAULT '',
    "lectureId" TEXT,
    "conceptId" TEXT,
    "runId" TEXT,
    "family" TEXT NOT NULL,
    "lane" TEXT NOT NULL,
    "depth" INTEGER,
    "form" TEXT,
    "operation" TEXT,
    "cardKind" TEXT,
    "examFormat" TEXT,
    "text" TEXT NOT NULL,
    "payload" TEXT NOT NULL DEFAULT '{}',
    "secret" TEXT NOT NULL,
    "targets" TEXT NOT NULL DEFAULT '{}',
    "cardRev" INTEGER,
    "gradingMode" TEXT NOT NULL DEFAULT 'grounded',
    "status" TEXT NOT NULL DEFAULT 'verifying',
    "holdout" BOOLEAN NOT NULL DEFAULT false,
    "lectureOnly" BOOLEAN NOT NULL DEFAULT false,
    "parentAttemptId" TEXT,
    "legacyQuestionId" TEXT,
    "authorRole" TEXT,
    "authorTaskId" TEXT,
    "checkTaskId" TEXT,
    "promptKey" TEXT,
    "servedModel" TEXT,
    "checkNote" TEXT,
    "rejectReason" TEXT,
    "exposures" INTEGER NOT NULL DEFAULT 0,
    "lastServedAt" DATETIME,
    "expiresDay" INTEGER,
    "reportCount" INTEGER NOT NULL DEFAULT 0,
    "dedupeKey" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ConceptItem_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "ConceptLecture" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- One submitted answer. A pending or ungraded attempt never counts.
CREATE TABLE "ConceptAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "clientAttemptId" TEXT NOT NULL,
    "rundeId" TEXT,
    "mockId" TEXT,
    "runId" TEXT,
    "stepId" TEXT,
    "studyDay" INTEGER NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'practice',
    "climbContext" TEXT NOT NULL DEFAULT 'spaced',
    "requeueIndex" INTEGER NOT NULL DEFAULT 0,
    "formKey" TEXT NOT NULL DEFAULT '',
    "answerMs" INTEGER,
    "answerText" TEXT NOT NULL DEFAULT '',
    "answerPayload" TEXT NOT NULL DEFAULT '{}',
    "sketches" TEXT,
    "confidence" TEXT,
    "guessFlag" BOOLEAN NOT NULL DEFAULT false,
    "gaveUp" BOOLEAN NOT NULL DEFAULT false,
    "examMode" BOOLEAN NOT NULL DEFAULT false,
    "revealedAt" DATETIME,
    "submittedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "priority" INTEGER NOT NULL DEFAULT 0,
    "grader" TEXT NOT NULL DEFAULT 'code',
    "verdict" TEXT,
    "codeResult" TEXT,
    "recall" INTEGER,
    "op" TEXT,
    "mastery" INTEGER,
    "elements" TEXT,
    "coreGap" BOOLEAN,
    "coreGapQuote" TEXT,
    "coreGapNote" TEXT,
    "confusedWith" TEXT,
    "contradicts" TEXT,
    "problem" BOOLEAN,
    "problemNote" TEXT,
    "nextFocus" TEXT,
    "retryPrompt" TEXT,
    "feedback" TEXT,
    "points" REAL,
    "errorRoute" TEXT,
    "transcriptBased" BOOLEAN NOT NULL DEFAULT false,
    "gradeTaskId" TEXT,
    "servedModel" TEXT,
    "cardRev" INTEGER,
    "gradedAt" DATETIME,
    "audit" TEXT NOT NULL DEFAULT 'none',
    "auditTaskId" TEXT,
    "auditResult" TEXT,
    "depthAppliedAt" DATETIME,
    "confidentError" TEXT NOT NULL DEFAULT 'no',
    "appeal" TEXT NOT NULL DEFAULT 'none',
    "appealText" TEXT,
    "appealTaskId" TEXT,
    "appealNote" TEXT,
    "signalSentAt" DATETIME,
    "seen" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConceptAttempt_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ConceptItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Reports and re-checks on an item.
CREATE TABLE "ConceptItemFlag" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "attemptId" TEXT,
    "kind" TEXT NOT NULL,
    "reason" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "answer" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "resolution" TEXT,
    "taskIds" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" DATETIME,
    CONSTRAINT "ConceptItemFlag_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ConceptItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Constructed answers of known verdict (later-phase tooling).
CREATE TABLE "ConceptCalibrationAnswer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "variant" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "expectedVerdict" TEXT NOT NULL,
    "ownerVerdict" TEXT,
    "results" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConceptCalibrationAnswer_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ConceptItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- A study round or a mock sitting, items frozen at start.
CREATE TABLE "ConceptRunde" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'study',
    "mockId" TEXT,
    "semester" INTEGER NOT NULL,
    "subjectMain" TEXT NOT NULL,
    "studyDay" INTEGER NOT NULL,
    "items" TEXT NOT NULL DEFAULT '[]',
    "queue" TEXT NOT NULL DEFAULT '[]',
    "requeues" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'open',
    "predicted" INTEGER,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" DATETIME,
    "endedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ConceptRunde_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Exam profile of one module and Teil (0 whole module, 1 or 2), linked to Exam by a soft examId.
CREATE TABLE "ConceptModuleProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "subjectMain" TEXT NOT NULL,
    "moduleCode" TEXT NOT NULL,
    "teil" INTEGER NOT NULL DEFAULT 0,
    "examId" TEXT,
    "formatMix" TEXT NOT NULL DEFAULT '{}',
    "durationMin" INTEGER,
    "aids" TEXT NOT NULL DEFAULT '[]',
    "literature" TEXT NOT NULL DEFAULT '{"slides":true,"chapters":[]}',
    "teilScope" TEXT NOT NULL DEFAULT 'own',
    "software" TEXT,
    "successorCode" TEXT,
    "hasAltklausur" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "confirmedAt" DATETIME,
    "windowPlannedFor" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptModuleProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- One mock exam per module and exam. durationMin has no default: the planner writes it from the
-- profile or the policy default.
CREATE TABLE "ConceptMock" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "subjectMain" TEXT NOT NULL,
    "moduleCode" TEXT NOT NULL DEFAULT '',
    "teil" INTEGER NOT NULL DEFAULT 0,
    "examId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'app',
    "plannedDay" DATETIME,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "durationMin" INTEGER NOT NULL,
    "blueprint" TEXT NOT NULL DEFAULT '{}',
    "itemIds" TEXT NOT NULL DEFAULT '[]',
    "rundeId" TEXT,
    "predictedScore" INTEGER,
    "score" INTEGER,
    "startedAt" DATETIME,
    "submittedAt" DATETIME,
    "gradedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConceptMock_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- One unit of team work grouping its tasks (an upload, a Runde's grading, a night).
CREATE TABLE "ConceptRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "jobId" TEXT,
    "periodKey" TEXT,
    "label" TEXT NOT NULL DEFAULT '',
    "subjectMain" TEXT,
    "language" TEXT NOT NULL DEFAULT 'german',
    "priorityClass" INTEGER NOT NULL,
    "callCap" INTEGER NOT NULL,
    "callCount" INTEGER NOT NULL DEFAULT 0,
    "dagVersion" INTEGER NOT NULL DEFAULT 1,
    "input" TEXT NOT NULL DEFAULT '{}',
    "summary" TEXT NOT NULL DEFAULT '{}',
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The queue: one agent call or code step as a durable row.
CREATE TABLE "ConceptTask" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "tier" TEXT,
    "groupKey" TEXT,
    "priorityClass" INTEGER NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "deps" TEXT NOT NULL DEFAULT '[]',
    "depsPending" INTEGER NOT NULL DEFAULT 0,
    "onDepFail" TEXT NOT NULL DEFAULT 'skip',
    "input" TEXT NOT NULL DEFAULT '{}',
    "keyMap" TEXT,
    "leadTaskId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "calls" INTEGER NOT NULL DEFAULT 0,
    "parkCount" INTEGER NOT NULL DEFAULT 0,
    "parkReason" TEXT,
    "notBefore" DATETIME,
    "drainerId" TEXT,
    "claimedAt" DATETIME,
    "leaseUntil" DATETIME,
    "deadlineMs" INTEGER,
    "avoidLoginId" TEXT,
    "laneId" TEXT,
    "loginEmail" TEXT,
    "model" TEXT,
    "servedModel" TEXT,
    "provider" TEXT,
    "promptHash" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "credits" REAL NOT NULL DEFAULT 0,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "ms" INTEGER,
    "output" TEXT,
    "parsed" TEXT,
    "reducedAt" DATETIME,
    "reduceTries" INTEGER NOT NULL DEFAULT 0,
    "warnings" TEXT NOT NULL DEFAULT '[]',
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptTask_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ConceptRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- One drainer per user: lease, heartbeat, kick and sitting signals.
CREATE TABLE "ConceptDrainer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "holder" TEXT,
    "baseUrl" TEXT,
    "sliceStartedAt" DATETIME,
    "heartbeatAt" DATETIME,
    "leaseUntil" DATETIME,
    "kickedAt" DATETIME,
    "kickReason" TEXT,
    "lastActiveAt" DATETIME,
    "quotaPauseUntil" DATETIME,
    "slices" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptDrainer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Indexes of the new tables.
CREATE INDEX "ConceptSource_userId_uploadId_idx" ON "ConceptSource"("userId", "uploadId");
CREATE INDEX "ConceptSourcePage_userId_idx" ON "ConceptSourcePage"("userId");
CREATE UNIQUE INDEX "ConceptSourcePage_sourceId_page_key" ON "ConceptSourcePage"("sourceId", "page");
CREATE INDEX "ConceptCardRevision_userId_idx" ON "ConceptCardRevision"("userId");
CREATE UNIQUE INDEX "ConceptCardRevision_conceptId_rev_key" ON "ConceptCardRevision"("conceptId", "rev");
CREATE INDEX "ConceptFact_conceptId_status_idx" ON "ConceptFact"("conceptId", "status");
CREATE INDEX "ConceptFact_userId_lectureId_idx" ON "ConceptFact"("userId", "lectureId");
CREATE INDEX "ConceptFact_userId_moduleCode_status_idx" ON "ConceptFact"("userId", "moduleCode", "status");
CREATE INDEX "ConceptFact_runId_idx" ON "ConceptFact"("runId");
CREATE UNIQUE INDEX "ConceptFact_conceptId_handle_key" ON "ConceptFact"("conceptId", "handle");
CREATE INDEX "ConceptFactSet_userId_lectureId_idx" ON "ConceptFactSet"("userId", "lectureId");
CREATE UNIQUE INDEX "ConceptFactSet_conceptId_handle_key" ON "ConceptFactSet"("conceptId", "handle");
CREATE UNIQUE INDEX "ConceptProcedure_conceptId_handle_key" ON "ConceptProcedure"("conceptId", "handle");
CREATE INDEX "ConceptEdge_userId_status_idx" ON "ConceptEdge"("userId", "status");
CREATE INDEX "ConceptEdge_userId_fromModule_status_idx" ON "ConceptEdge"("userId", "fromModule", "status");
CREATE INDEX "ConceptEdge_toId_idx" ON "ConceptEdge"("toId");
CREATE UNIQUE INDEX "ConceptEdge_fromId_toId_type_key" ON "ConceptEdge"("fromId", "toId", "type");
CREATE INDEX "ConceptMemory_userId_nextReviewDate_idx" ON "ConceptMemory"("userId", "nextReviewDate");
CREATE INDEX "ConceptMemory_userId_semester_subjectMain_idx" ON "ConceptMemory"("userId", "semester", "subjectMain");
CREATE INDEX "ConceptMemory_conceptId_idx" ON "ConceptMemory"("conceptId");
CREATE UNIQUE INDEX "ConceptMemory_unitKind_unitId_key" ON "ConceptMemory"("unitKind", "unitId");
CREATE INDEX "ConceptItem_userId_status_family_idx" ON "ConceptItem"("userId", "status", "family");
CREATE INDEX "ConceptItem_userId_semester_subjectMain_idx" ON "ConceptItem"("userId", "semester", "subjectMain");
CREATE INDEX "ConceptItem_conceptId_idx" ON "ConceptItem"("conceptId");
CREATE INDEX "ConceptItem_lectureId_idx" ON "ConceptItem"("lectureId");
CREATE UNIQUE INDEX "ConceptItem_userId_dedupeKey_key" ON "ConceptItem"("userId", "dedupeKey");
CREATE INDEX "ConceptAttempt_userId_submittedAt_idx" ON "ConceptAttempt"("userId", "submittedAt");
CREATE INDEX "ConceptAttempt_userId_status_idx" ON "ConceptAttempt"("userId", "status");
CREATE INDEX "ConceptAttempt_userId_studyDay_idx" ON "ConceptAttempt"("userId", "studyDay");
CREATE INDEX "ConceptAttempt_itemId_idx" ON "ConceptAttempt"("itemId");
CREATE INDEX "ConceptAttempt_rundeId_idx" ON "ConceptAttempt"("rundeId");
CREATE UNIQUE INDEX "ConceptAttempt_userId_clientAttemptId_key" ON "ConceptAttempt"("userId", "clientAttemptId");
CREATE INDEX "ConceptItemFlag_userId_status_idx" ON "ConceptItemFlag"("userId", "status");
CREATE INDEX "ConceptItemFlag_itemId_idx" ON "ConceptItemFlag"("itemId");
CREATE INDEX "ConceptCalibrationAnswer_userId_variant_idx" ON "ConceptCalibrationAnswer"("userId", "variant");
CREATE INDEX "ConceptRunde_userId_studyDay_idx" ON "ConceptRunde"("userId", "studyDay");
CREATE UNIQUE INDEX "ConceptRunde_userId_key_key" ON "ConceptRunde"("userId", "key");
CREATE INDEX "ConceptModuleProfile_userId_moduleCode_idx" ON "ConceptModuleProfile"("userId", "moduleCode");
CREATE UNIQUE INDEX "ConceptModuleProfile_userId_semester_subjectMain_teil_key" ON "ConceptModuleProfile"("userId", "semester", "subjectMain", "teil");
CREATE INDEX "ConceptMock_userId_plannedDay_idx" ON "ConceptMock"("userId", "plannedDay");
CREATE UNIQUE INDEX "ConceptMock_userId_examId_kind_key" ON "ConceptMock"("userId", "examId", "kind");
CREATE INDEX "ConceptRun_userId_status_idx" ON "ConceptRun"("userId", "status");
CREATE INDEX "ConceptRun_jobId_idx" ON "ConceptRun"("jobId");
CREATE UNIQUE INDEX "ConceptRun_userId_kind_periodKey_key" ON "ConceptRun"("userId", "kind", "periodKey");
CREATE INDEX "ConceptTask_userId_status_depsPending_priorityClass_priority_idx" ON "ConceptTask"("userId", "status", "depsPending", "priorityClass", "priority");
CREATE INDEX "ConceptTask_runId_status_idx" ON "ConceptTask"("runId", "status");
CREATE INDEX "ConceptTask_status_leaseUntil_idx" ON "ConceptTask"("status", "leaseUntil");
CREATE UNIQUE INDEX "ConceptTask_runId_key_key" ON "ConceptTask"("runId", "key");
CREATE UNIQUE INDEX "ConceptDrainer_userId_key" ON "ConceptDrainer"("userId");
