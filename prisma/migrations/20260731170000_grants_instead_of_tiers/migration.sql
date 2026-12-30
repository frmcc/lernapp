-- Tiers ("standard/vip/personal") are replaced by explicit PER-USER grants.
-- Before the code stops reading User.plan for features, freeze what each tier
-- currently grants into the per-user columns, so nobody silently loses access.
--
-- vip      -> chem, scribble, self-managed models
-- personal -> the same PLUS NotebookLM
-- Both keep their existing per-user overrides (OR, never downgrade).
UPDATE "AppConfig" SET
  "chemOverride"     = 1,
  "scribbleOverride" = 1,
  "modelOverride"    = 1
WHERE "userId" IN (SELECT "id" FROM "User" WHERE "plan" IN ('vip', 'personal'));

UPDATE "AppConfig" SET "notebookLmOverride" = 1
WHERE "userId" IN (SELECT "id" FROM "User" WHERE "plan" = 'personal');

-- A user with a tier but no AppConfig row yet would be missed above; give them
-- one carrying the same grants. (Column list mirrors the schema's NOT NULLs.)
INSERT INTO "AppConfig" ("id", "userId", "currentSemester", "modulePresets", "language", "chemOverride", "scribbleOverride", "modelOverride", "notebookLmOverride", "updatedAt")
SELECT lower(hex(randomblob(12))), u."id", 1, '[]', 'german', 1, 1, 1, CASE WHEN u."plan" = 'personal' THEN 1 ELSE 0 END, ROUND((julianday('now') - 2440587.5)*86400000)
FROM "User" u
WHERE u."plan" IN ('vip', 'personal')
  AND NOT EXISTS (SELECT 1 FROM "AppConfig" c WHERE c."userId" = u."id");

-- From here on `plan` means ONLY: is this account billed? 'vip' was always
-- billed, so it collapses into 'standard'; 'personal' stays the waiver.
UPDATE "User" SET "plan" = 'standard' WHERE "plan" = 'vip';
