// Whose NotebookLM service a call goes to (nlmEndpointFor, nlmEndpointForUser): the user's
// own wrapper from Settings, else the operator's NOTEBOOKLM_API_URL.
import { prisma } from "@/lib/db";

/**
 * WHOSE NotebookLM service a call goes to.
 *
 * Default is the operator's — the deployment's NOTEBOOKLM_API_URL, which is
 * what every account used before this existed and what almost every account
 * still uses. A user who has put their own wrapper URL into Settings gets
 * theirs instead, so their podcasts land in their own NotebookLM account on a
 * service they host and pay for.
 *
 * ALL OR NOTHING per user. A stored URL is used with the stored key and with
 * NOTHING from the environment: silently pairing someone's own wrapper with the
 * operator's shared key would send that key to a third-party host. The two
 * fields travel together or not at all.
 *
 * `key` is optional on purpose — a wrapper deployed without
 * NOTEBOOKLM_REST_API_KEY still works, so a user can start without one and
 * lock the door afterwards without the app breaking in between.
 */
export interface NlmEndpoint {
  base: string;
  key?: string;
  /** True when this is the user's own service rather than the operator's.
   *  Only for logging and the Settings status line — never a permission. */
  own: boolean;
}

function envEndpoint(): NlmEndpoint | null {
  const url = process.env.NOTEBOOKLM_API_URL?.trim();
  if (!url) return null;
  return { base: url.replace(/\/$/, ""), key: process.env.NOTEBOOKLM_API_KEY?.trim() || undefined, own: false };
}

/** Resolve from an AppConfig row the caller already holds (no extra query). */
export function nlmEndpointFor(cfg: { notebookLmUrl?: string | null; notebookLmKey?: string | null } | null | undefined): NlmEndpoint | null {
  const own = cfg?.notebookLmUrl?.trim();
  if (own) return { base: own.replace(/\/$/, ""), key: cfg?.notebookLmKey?.trim() || undefined, own: true };
  return envEndpoint();
}

/** Same, for callers that only have a userId. Falls back to the operator's
 *  service if the lookup fails — a database hiccup must not silently redirect
 *  someone's podcasts, and the operator's service is where they were going
 *  before anyway. */
export async function nlmEndpointForUser(userId: string): Promise<NlmEndpoint | null> {
  try {
    const cfg = await prisma.appConfig.findUnique({
      where: { userId },
      select: { notebookLmUrl: true, notebookLmKey: true },
    });
    return nlmEndpointFor(cfg);
  } catch (err) {
    console.error("[notebooklm-endpoint] lookup failed, using the operator's service:", err);
    return envEndpoint();
  }
}
