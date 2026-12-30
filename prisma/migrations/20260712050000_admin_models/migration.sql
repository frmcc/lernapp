-- Admin per-user model pin + owner-managed global non-VIP model defaults.
ALTER TABLE "AppConfig" ADD COLUMN "modelOverride" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "GlobalConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nonVipAiModel" TEXT NOT NULL DEFAULT 'gemini-3.5-flash',
    "nonVipStepModels" TEXT NOT NULL DEFAULT '{}',
    "updatedAt" DATETIME NOT NULL
);
