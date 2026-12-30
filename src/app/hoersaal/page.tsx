import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { prisma } from "@/lib/db";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { hallHref, hallOpenHref } from "@/lib/concepts/lecture-hall";
import { createUniDeck } from "@/lib/concepts/lecture-hall-decks";
import { hallBackHref } from "@/lib/ui/dashboard-tabs";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Hörsaal" };

type Search = { [key: string]: string | string[] | undefined };
const DID = /^\d{1,12}$/;

/**
 * /hoersaal?did=<did> — a portal PDF opened in the Hörsaal (docs/concepts-hall.md › "Opening slides"): its deck made or
 * reopened (`src/lib/concepts/lecture-hall-decks.ts › createUniDeck`), then a redirect to /hoersaal/<deckId>, whose back
 * link returns to the Uni-Portal's tab. Slides are picked in the Uni-Portal's Materialien (owner, 2026-11-24: the module
 * page is gone); without a did (an old bookmark), without `uniPortal` or while the Hörsaal is off (`CONCEPT_POLICY.hall.on`)
 * this goes back there or to the desk. Signed out → the login and back here; without `concepts` → the dashboard. A deck that cannot be made shows the server's reason, the
 * way back and the PDF itself.
 */
export default async function HoersaalPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const did = typeof sp.did === "string" && DID.test(sp.did) ? sp.did : null;
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) redirect(`/login?callbackUrl=${encodeURIComponent(did ? hallOpenHref(did) : "/hoersaal")}`);
  const access = await accessForUser(userId);
  if (!access.concepts) redirect("/");
  if (!did || !access.uniPortal || !CONCEPT_POLICY.hall.on) redirect(hallBackHref(access.uniPortal));

  // `redirect` throws, so it stays outside the catch.
  const outcome = await createUniDeck(userId, did).catch((err: unknown) => {
    console.error("[hoersaal] deck not made:", err);
    return null;
  });
  if (outcome?.ok) redirect(hallHref(outcome.id));

  const config = await prisma.appConfig.findUnique({ where: { userId }, select: { language: true } });
  const de = config?.language !== "english";
  const failed = outcome && !outcome.ok ? outcome : null;
  return (
    <main className="flex-1 flex items-center justify-center px-5 py-16">
      <div className="card-surface-elevated w-full max-w-[440px] px-8 py-10 flex flex-col items-center text-center">
        <p className="caps-label mb-3">{de ? "Hörsaal" : "Lecture hall"}</p>
        <h1 className="font-display text-[24px] tracking-[-0.015em] text-ink-900 leading-tight" style={{ fontWeight: 480 }}>
          {de ? "Die Folien lassen sich gerade nicht öffnen." : "The slides cannot be opened right now."}
        </h1>
        <p className="text-sm text-ink-600 leading-relaxed mt-3 max-w-[320px]">
          {failed?.error ?? (de ? "Etwas ist schiefgegangen. Versuch es gleich noch einmal." : "Something went wrong. Try again in a moment.")}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
          <Link href={hallBackHref(true)} className="btn-primary inline-flex items-center justify-center h-11 px-6 text-sm">
            {de ? "Zurück zu den Materialien" : "Back to the materials"}
          </Link>
          {/* a file the portal no longer has (404) has no PDF to open either */}
          {failed?.status !== 404 && (
            <a href={`/api/uni/file?did=${encodeURIComponent(did)}`} target="_blank" rel="noopener noreferrer"
              className="btn-secondary inline-flex items-center justify-center h-11 px-6 text-sm">
              {de ? "PDF direkt öffnen" : "Open the PDF directly"}
            </a>
          )}
        </div>
      </div>
    </main>
  );
}
