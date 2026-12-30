import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { prisma } from "@/lib/db";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { deckIdOf, hallHref } from "@/lib/concepts/lecture-hall";
import { openDeck, readDeckMarks } from "@/lib/concepts/lecture-hall-decks";
import { NO_MEMOS } from "@/lib/concepts/lecture-hall-memo";
import { readMemos } from "@/lib/concepts/lecture-hall-memo-store";
import { hallBackHref } from "@/lib/ui/dashboard-tabs";
import LectureHall from "@/app/hoersaal/[id]/_components/LectureHall";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Hörsaal" };

/**
 * /hoersaal/<deckId> — one deck in the Hörsaal-Modus (docs/concepts-hall.md › "The page"): the slide small, its memo beside
 * it (step 2), the „!“/„?“ marks as stored; opening it stamps the deck and marks a uni deck's portal file read. Its back
 * link returns to the Uni-Portal's tab, where its Materialien opened it (without that grant: the desk). Signed out → the
 * login and back here; without the `concepts` grant → the dashboard; while the Hörsaal is off (`CONCEPT_POLICY.hall.on`) →
 * where the back link leads, no deck opened; another account's or an unknown deck → the not-found
 * page.
 */
export default async function HoersaalDeckPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) redirect(`/login?callbackUrl=${encodeURIComponent(hallHref(id))}`);
  const access = await accessForUser(userId);
  if (!access.concepts) redirect("/");
  if (!CONCEPT_POLICY.hall.on) redirect(hallBackHref(access.uniPortal));
  const deckId = deckIdOf(id);
  if (!deckId) notFound();

  const [config, deck] = await Promise.all([
    prisma.appConfig.findUnique({ where: { userId }, select: { language: true } }),
    openDeck(userId, deckId),
  ]);
  if (!deck) notFound();
  const [marks, memos] = await Promise.all([readDeckMarks(userId, deck.id), readMemos(userId, deck.id, access.conceptEngine)]);
  const language = config?.language ?? "german";
  const back = { href: hallBackHref(access.uniPortal), label: access.uniPortal ? "Uni-Portal" : language !== "english" ? "Übersicht" : "Overview" };
  return (
    <LectureHall deck={deck} back={back} initialMarks={marks ?? []}
      initialMemos={memos ?? NO_MEMOS} language={language} />
  );
}
