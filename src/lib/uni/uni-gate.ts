// uniGate: the check every /api/uni/* route passes — signed in AND holding the uniPortal grant.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { accessFor } from "@/lib/access/access";

/**
 * The one gate every /api/uni/* route passes: signed in AND holding the
 * uniPortal grant. Checked here and not only in the UI — hiding the tab would
 * leave the sync one hand-written URL away (the api/pipeline stance).
 *
 * Returns the guard-helper shape of api/library/reading's ownedReading():
 * either the context or a ready-made error response.
 */
export async function uniGate(): Promise<
  { userId: string; language: string } | { error: NextResponse }
> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const [user, config] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.user.id }, select: { email: true, plan: true } }),
    prisma.appConfig.findUnique({ where: { userId: session.user.id } }),
  ]);
  const access = accessFor(user ?? { email: session.user.email, plan: "standard" }, config);
  if (!access.uniPortal) {
    return { error: NextResponse.json({ error: "Uni-Portal is not unlocked for this account" }, { status: 403 }) };
  }
  return {
    userId: session.user.id,
    language: config?.language === "english" ? "english" : "german",
  };
}
