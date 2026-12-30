// notebookLmEnabledForUser (the grant AND his switch: what runs by itself) and notebookLmGrantedForUser (the grant: his presses).
import { accessForUser } from "./access";

/**
 * Per-user NotebookLM gate for the pipelines. Thin wrapper over the central
 * access resolver (src/lib/access/access.ts), which resolves it from exactly one
 * place: the admin grant `AppConfig.notebookLmOverride`, AND-ed with the
 * user's own `notebookLmMode` off-switch. Fails closed inside the resolver.
 *
 * No env allowlist, no VIP list, no plan — those were deleted with
 * feature-flags.ts. `NOTEBOOKLM_ALLOWED_EMAILS` still exists in .env but
 * grants nothing; it was only the input to the migration script that moved
 * that cohort into AppConfig — applied one-shot, removed 2026-09 (git
 * history). Anyone who "should" have NotebookLM and doesn't needs the grant
 * column set (`AppConfig.notebookLmOverride`).
 */
export async function notebookLmEnabledForUser(userId: string): Promise<boolean> {
  return (await accessForUser(userId)).notebookLm;
}

/**
 * The NotebookLM grant alone, for HIS presses (a Uni-Portal notebook, the Bibliothek's): the user's switch
 * (`notebookLmMode`) turns off only what NotebookLM does by itself (owner, 2026-11-25; Konzept-Lernen's side:
 * `src/lib/concepts/concept-notebook-auto.ts`). Fails closed inside the resolver.
 */
export async function notebookLmGrantedForUser(userId: string): Promise<boolean> {
  return (await accessForUser(userId)).notebookLmGranted;
}
