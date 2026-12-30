// The owner's account sets itself up: the first page load of an address on ADMIN_EMAILS writes the grants, the free plan
// and the first model. Caller: src/app/page.tsx. Suite: test:access.
import { prisma } from "@/lib/db";
import { geminiSubscriptionEmail } from "./access";
import { isAdminEmail } from "./admin";

/**
 * This app has no user management: whoever stands on `ADMIN_EMAILS` owns it and gets everything, every other Google
 * account that signs in sees a notice and nothing else (src/components/concepts/ConceptsOffNotice.tsx).
 *
 * The grants are WRITTEN, not only assumed by the resolver: the clock looks accounts up by the columns
 * (src/lib/team/team-kick.ts › teamUsers), and so do the night runs — an answer given by `accessFor` alone would leave
 * him a desk on which nothing ever happens overnight.
 */
const OWNER_GRANTS = {
  conceptsOverride: true,
  conceptEngine: "team",
  modelOverride: true,
  scribbleOverride: true,
  // A step the subscription cannot serve waits for it; it never moves to the paid API by itself.
  subscriptionOnlyOverride: true,
} as const;

/** The model a fresh owner account starts on: Flash of the subscription if this address may use one, else of the API.
 *  Spelled out rather than imported (this domain sits below llm); test:access pins both to ai-source.ts › SOURCE_MODEL. */
export const FIRST_MODEL = { abo: "gemini-cli-flash-latest", api: "gemini-flash-latest" } as const;

type Grants = { conceptsOverride?: boolean | null; conceptEngine?: string | null; modelOverride?: boolean | null } | null;

/** Does this owner's account still lack something `setUpOwner` writes? */
export function ownerNeedsSetup(user: { email?: string | null; plan?: string | null } | null, config: Grants): boolean {
  if (!user || !isAdminEmail(user.email)) return false;
  return user.plan !== "personal" || !config?.conceptsOverride || config.conceptEngine !== "team" || !config.modelOverride;
}

/** Write it. Safe to repeat, and two tabs opened at once write the same thing; the model is set only the first time, so a
 *  later repair never overrules what he chose. */
export async function setUpOwner(userId: string, email: string, config: Grants): Promise<void> {
  const aiModel = geminiSubscriptionEmail(email) ? FIRST_MODEL.abo : FIRST_MODEL.api;
  await prisma.appConfig.upsert({
    where: { userId },
    update: { ...OWNER_GRANTS, ...(config?.modelOverride ? {} : { aiModel }) },
    create: { userId, currentSemester: 1, modulePresets: "[]", language: "german", aiModel, ...OWNER_GRANTS },
  });
  // Nobody bills him: the app's credits are the bookkeeping of a shop this copy does not run.
  await prisma.user.update({ where: { id: userId }, data: { plan: "personal" } });
}
