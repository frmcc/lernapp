// scribbleEnabledForUser: the per-user scribble (handwriting) gate the API routes call.
import { accessForUser } from "./access";

/**
 * Per-user scribble gate for API routes. Thin wrapper over the central
 * access resolver (src/lib/access/access.ts): the admin per-user grant.
 * Fails closed inside the resolver.
 */
export async function scribbleEnabledForUser(userId: string): Promise<boolean> {
  return (await accessForUser(userId)).scribble;
}
