import DashboardClient from "@/components/shell/DashboardClient";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { fetchPassRate30 } from "@/lib/reviews/review-query";
import { accessFor } from "@/lib/access/access";
import { prisma } from "@/lib/db";
import { isAdminEmail } from "@/lib/access/admin";
import { ownerNeedsSetup, setUpOwner } from "@/lib/access/owner-setup";
import { pickerConfigFor } from "@/lib/llm/gemini-cli-exact-store";
import { fetchConceptDeck } from "@/lib/concepts/concept-queries";
import type { ConceptDeckData } from "@/lib/concepts/concept-contract";
import { dashboardTabOf } from "@/lib/ui/dashboard-tabs";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    redirect("/login");
  }

  // The reads kill first-paint flashes: without them the client briefly
  // rendered 0 credits ("KI pausiert"), German UI for English users, a
  // late-popping pass-rate card, a "Semester 1" sidebar eyebrow and an empty
  // upload module list until /api/settings and /api/stats came back.
  // All queries are cheap and independent — run them in parallel.
  const readAccount = () => Promise.all([
    prisma.user.findUnique({ where: { id: session.user.id }, select: { tokenBalance: true, plan: true, email: true } }),
    prisma.appConfig.findUnique({
      where: { userId: session.user.id },
      // Keep in sync with the select in src/lib/access/access.ts readAccess — a
      // column missing from either one resolves as absent (fails closed).
      select: { language: true, currentSemester: true, modulePresets: true, chemOverride: true, scribbleOverride: true, modelOverride: true, chemMode: true, uniPortalOverride: true, conceptsOverride: true, conceptEngine: true, showName: true, conceptImages: true },
    }),
  ]);
  const [account, passRate30] = await Promise.all([readAccount(), fetchPassRate30(session.user.id)]);
  let [user, config] = account;
  // The owner's first visit (an address on ADMIN_EMAILS) sets the account up; every later one reads it as it is.
  if (user?.email && ownerNeedsSetup(user, config)) {
    await setUpOwner(session.user.id, user.email, config);
    [user, config] = await readAccount();
  }

  // One resolver decides every feature prop: env allowlist OR plan OR override
  // (src/lib/access/access.ts) — the page must never disagree with the API gates.
  const access = accessFor(user ?? { email: session.user.email, plan: "standard" }, config);
  // The way back from the Hörsaal (src/lib/ui/dashboard-tabs.ts › hallBackHref): `?tab=` opens that tab on the
  // first render, server and client alike (useAppShell strips the param); „uni“ only with its grant.
  const initialTab = dashboardTabOf((await searchParams).tab, access.uniPortal) ?? "dashboard";

  // modulePresets is a JSON-string column — parse defensively (a corrupted
  // column must not take down the page; /api/settings degrades the same way).
  let modulePresets: string[] = [];
  try {
    const parsed: unknown = JSON.parse(config?.modulePresets ?? "[]");
    if (Array.isArray(parsed)) modulePresets = parsed.filter((p): p is string => typeof p === "string");
  } catch {
    /* corrupted column — fall back to [] */
  }

  // The pickers' config (Settings › „KI“): the subscription's switched-on catalogue models.
  const aboModels = await pickerConfigFor(access.subscriptionProvider);

  // Konzept-Lernen desk (grant `concepts`): today's deck is read server-side. [2026-12-01] The page no longer
  // waits for it: the deck plans his whole day (on a semester of 100 lectures about 170 queries, on a study
  // day's first read its heals as well), and until it was through, the address showed only the loading
  // skeleton. The promise goes to the client as it is — the shell is there at once, the deck follows in the
  // same response and the desk takes it as it lands (its `laterConceptDeck`, src/hooks/useConceptDesk.ts ›
  // useConceptDesk). Begun last, once the page's own reads above are through: the client runs one query at a
  // time (the adapter's lock, src/lib/db.ts), so a read begun beside the plan queues behind the plan's
  // queries and the shell would wait for them after all. Without the grant nothing is queried. A failed read
  // resolves null and degrades to the desk's own fetch, never to a broken page.
  const laterConceptDeck: Promise<ConceptDeckData | null> | null = access.concepts
    ? fetchConceptDeck(session.user.id, new Date(), access.conceptEngine).catch((err) => {
      console.error("[page] concept deck not read — the desk fetches it itself:", err);
      return null;
    })
    : null;

  return (
    <DashboardClient
      userName={session.user.name ?? null}
      userImage={session.user.image ?? null}
      userEmail={session.user.email ?? null}
      initialTokenBalance={user?.tokenBalance ?? 0}
      initialLanguage={config?.language ?? "german"}
      initialSemester={config?.currentSemester ?? 1}
      initialModulePresets={modulePresets}
      initialPassRate30={passRate30}
      initialShowName={config?.showName ?? true}
      scribbleEnabled={access.scribble}
      canManageModels={access.selfModels}
      aboModels={aboModels}
      chemEnabled={access.chem}
      adminSettings={isAdminEmail(user?.email ?? session.user.email)}
      // The RESOLVED answer, not User.plan: accessFor fails closed to billed,
      // so a broken lookup can never label someone free by accident.
      isFree={!access.billed}
      uniPortalGranted={access.uniPortal}
      conceptsGranted={access.concepts}
      laterConceptDeck={laterConceptDeck}
      conceptEngine={access.conceptEngine}
      // null: an account that never has Merkbilder (only the subscription draws them) sees no switch.
      initialConceptImages={access.concepts && access.conceptEngine === "team" && access.subscriptionProvider ? (config?.conceptImages ?? true) : null}
      initialTab={initialTab}
    />
  );
}
