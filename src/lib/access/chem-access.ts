// chemEnabledForUser: the per-user chemistry-mode gate the pipelines call.
import { accessForUser } from "./access";

/**
 * Per-user chemistry-mode gate for the pipelines. Thin wrapper over the
 * central access resolver (src/lib/access/access.ts): the user's own chemMode
 * where set, else the admin per-user grant. Fails closed inside the resolver — a broken lookup
 * must never flip a non-chem account onto the chemistry prompts.
 */
export async function chemEnabledForUser(userId: string): Promise<boolean> {
  return (await accessForUser(userId)).chem;
}
