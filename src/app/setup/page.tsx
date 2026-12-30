import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import SetupGuide from "@/app/setup/_components/SetupGuide";

export const dynamic = "force-dynamic";

/**
 * /setup — the guide for connecting your own Google AI
 * subscription. Login-gated (it is written for this app's users, and the help
 * prompts describe its internals), but deliberately available to EVERY signed-in
 * account: the people who need it are precisely those who do not have admin.
 */
export default async function SetupPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const config = await prisma.appConfig.findUnique({
    where: { userId: session.user.id },
    select: { language: true },
  });

  return <SetupGuide language={config?.language ?? "german"} />;
}
