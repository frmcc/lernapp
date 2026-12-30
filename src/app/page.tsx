import DashboardClient from "@/components/shell/DashboardClient";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { fetchPassRate30 } from "@/lib/reviews/review-query";
import { accessFor } from "@/lib/access/access";
import { prisma } from "@/lib/db";
import { isAdminEmail } from "@/lib/access/admin";
import { pickerConfigFor } from "@/lib/llm/gemini-cli-exact-store";
import { dayStart, cardStatusFor } from "@/lib/reading/daily-reading";
import { fetchConceptDeck } from "@/lib/concepts/concept-queries";
import type { ConceptDeckData } from "@/lib/concepts/concept-contract";
import { dashboardTabOf } from "@/lib/ui/dashboard-tabs";
import type { DailyReadingCardData } from "@/components/reading/DailyReadingCard";

export const dynamic = "force-dynamic";

/** Whether the evening card may show its contents yet. Module-scope on purpose
 *  (same shape as admin's rangeFor): the page is force-dynamic, so reading the
 *  clock per request is correct — it is only the component body that must stay
 *  pure. */
const isRevealed = (revealAt: Date): boolean => revealAt.getTime() <= Date.now();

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
  const [user, config, passRate30] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.user.id }, select: { tokenBalance: true, plan: true, email: true } }),
    prisma.appConfig.findUnique({
      where: { userId: session.user.id },
      // Keep in sync with the select in src/lib/access/access.ts readAccess — a
      // column missing from either one resolves as absent (fails closed).
      select: { language: true, currentSemester: true, modulePresets: true, notebookLmOverride: true, notebookLmMode: true, chemOverride: true, scribbleOverride: true, modelOverride: true, chemMode: true, dailyReadingOverride: true, uniPortalOverride: true, conceptsOverride: true, conceptEngine: true, showName: true },
    }),
    fetchPassRate30(session.user.id),
  ]);

  // One resolver decides every feature prop: env allowlist OR plan OR override
  // (src/lib/access/access.ts) — the page must never disagree with the API gates.
  const access = accessFor(user ?? { email: session.user.email, plan: "standard" }, config);
  // The way back from the Hörsaal (src/lib/ui/dashboard-tabs.ts › hallBackHref): `?tab=` opens that tab on the
  // first render, server and client alike (useAppShell strips the param); „uni“ only with its grant.
  const initialTab = dashboardTabOf((await searchParams).tab, access.uniPortal) ?? "dashboard";

  // Abendkapitel card (owner-only grant). BEFORE revealAt the payload carries
  // no title, author or rationale — the pick must not be readable out of the
  // page source before 20:00; the card refreshes itself when the moment comes.
  //
  // A `skipped` or `error` evening is a STATE, not silence. Both used to fall
  // through this branch and render nothing at all, so a day the owner simply
  // studied after 19:00 looked exactly like a night the subscription call
  // died. The status now travels with the payload and the card names which it
  // was. Only an unrecognised status (a value a future build writes and this
  // one does not know) still renders nothing — a card cannot be honest about a
  // state it cannot name; `cardStatusFor` is that mapping, shared with the lib
  // so it is pinned in one place.
  //
  // The whole branch is inside the `dailyReading` grant: an account without it
  // gets `null`, and the card renders nothing for `null` — there is no empty
  // state here for a non-owner to discover.
  const readDailyReading = async (): Promise<DailyReadingCardData | null> => {
  let dailyReading: DailyReadingCardData | null = null;
  if (access.dailyReading) {
    const row = await prisma.dailyReading.findUnique({
      where: { userId_forDate: { userId: session.user.id, forDate: dayStart() } },
      select: { id: true, status: true, revealAt: true, readAt: true, extractUrl: true, chapterId: true, rationale: true, focusQuestions: true, createdAt: true },
    });
    const status = cardStatusFor(row?.status);
    if (row && status) {
      const revealed = isRevealed(row.revealAt);
      dailyReading = {
        id: row.id,
        status,
        revealAt: row.revealAt.toISOString(),
        revealed,
        readAt: row.readAt?.toISOString() ?? null,
        hasFile: !!row.extractUrl,
        // WHEN the run reached its verdict — the quiet cards speak about that
        // moment, not about "today", because "no assessments today" stops being
        // true the moment the owner studies at 21:00.
        runAt: row.createdAt.toISOString(),
      };
      if (status === "ready" && revealed) {
        // Soft reference — a re-indexed library degrades the card, never the page.
        const chapter = await prisma.libraryChapter.findUnique({
          where: { id: row.chapterId },
          select: { title: true, wordCount: true, book: { select: { title: true, author: true } } },
        });
        let questions: string[] = [];
        try {
          const parsed: unknown = JSON.parse(row.focusQuestions || "[]");
          if (Array.isArray(parsed)) questions = parsed.filter((q): q is string => typeof q === "string");
        } catch { /* corrupted column — card renders without questions */ }
        dailyReading = {
          ...dailyReading,
          bookTitle: chapter?.book.title,
          author: chapter?.book.author,
          chapterTitle: chapter?.title ?? "Tonight's chapter",
          minutes: chapter ? Math.max(1, Math.round(chapter.wordCount / 200)) : undefined,
          rationale: row.rationale || undefined,
          questions,
        };
      }
    }
  }
  return dailyReading;
  };

  // modulePresets is a JSON-string column — parse defensively (a corrupted
  // column must not take down the page; /api/settings degrades the same way).
  let modulePresets: string[] = [];
  try {
    const parsed: unknown = JSON.parse(config?.modulePresets ?? "[]");
    if (Array.isArray(parsed)) modulePresets = parsed.filter((p): p is string => typeof p === "string");
  } catch {
    /* corrupted column — fall back to [] */
  }

  // The pickers' config (/admin › „Modelle“): the Abo's catalogue picks for an Abo account, and what he hid —
  // read beside the evening card, both once the grants are known.
  const [dailyReading, aboModels] = await Promise.all([readDailyReading(), pickerConfigFor(access.subscriptionProvider)]);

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
      vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null}
      notebookLmEnabled={access.notebookLm}
      notebookLmGranted={access.notebookLmGranted}
      scribbleEnabled={access.scribble}
      canManageModels={access.selfModels}
      subscriptionModels={access.subscriptionProvider}
      aboModels={aboModels}
      chemEnabled={access.chem}
      adminSettings={isAdminEmail(user?.email ?? session.user.email)}
      // The RESOLVED answer, not User.plan: accessFor fails closed to billed,
      // so a broken lookup can never label someone free by accident.
      isFree={!access.billed}
      dailyReading={dailyReading}
      dailyReadingGranted={access.dailyReading}
      uniPortalGranted={access.uniPortal}
      conceptsGranted={access.concepts}
      laterConceptDeck={laterConceptDeck}
      conceptEngine={access.conceptEngine}
      initialTab={initialTab}
    />
  );
}
