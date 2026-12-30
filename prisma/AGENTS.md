# prisma — schema and migrations, the only schema truth

## Invariants

- `prisma/schema.prisma` is one file by decision (`docs/decisions.md`). Never reorder
  models.
- Migrations are immutable: `prisma/migrations/<YYYYMMDDhhmmss>_<snake_name>/migration.sql`.
  The owner's deploy applies them to prod through `migrate-turso.mjs`. SQL comments there
  are history.
- Never drop or rename a column prod still has.
- Turso caps a statement's expression depth at 100 (local SQLite: 1000, so no suite sees it): an OR
  built from rows (ids, facts, units) goes through `src/lib/db.ts › readOrParts`; IN lists are flat.
- A new model goes into `scripts/backup-turso.ts › TABLES` too — the backup aborts on
  unknown tables.
- A new grant column: `src/lib/access/AGENTS.md`.
- Two dev DB fallbacks: `prisma.config.ts` falls back to prisma/dev.db (the CLI),
  `src/lib/db.ts` to ./dev.db (the runtime).
- `prisma/reconcile-existing-db.sql` and `prisma/reconcile-version.sql` are historical
  provisioning.

## Recipes

`docs/recipes.md › R6` schema change or new table (a grant column: `docs/recipes.md › R1`).
