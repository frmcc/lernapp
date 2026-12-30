-- AlterTable
ALTER TABLE "AppConfig" ADD COLUMN "apiToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "AppConfig_apiToken_key" ON "AppConfig"("apiToken");
