-- Stop button for running pipelines (src/lib/pipeline-cancel.ts)
ALTER TABLE "BackgroundJob" ADD COLUMN "cancelRequested" BOOLEAN NOT NULL DEFAULT false;
