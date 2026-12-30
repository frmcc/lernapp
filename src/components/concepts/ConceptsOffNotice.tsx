// ConceptsOffNotice: what the desk, the library and the upload tab show an account without the
// Konzept-Lernen grant. Since 2026-11-29 there is nothing to fall back on — the old one-quiz-per-lecture
// engine (v1) is removed (docs/decisions.md). The owner's account gets the grant by itself
// (src/lib/access/owner-setup.ts), so whoever reads this signed in with an address that is not on ADMIN_EMAILS.
// A server component: no state, no handlers.

export interface ConceptsOffNoticeProps {
  language: string;
}

export function ConceptsOffNotice({ language }: ConceptsOffNoticeProps) {
  const de = language === "german";
  return (
    <section className="max-w-xl mx-auto mt-10 sm:mt-16 rounded-3xl border border-(--hairline-card) bg-(--paper-0) px-6 py-8 sm:px-8 sm:py-10">
      <h1 className="font-display text-[26px] sm:text-[30px] tracking-[-0.02em] leading-[1.1] text-ink-900" style={{ fontWeight: 470 }}>
        {de ? "Dieses Google-Konto ist hier nicht freigeschaltet" : "This Google account is not set up here"}
      </h1>
      <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-ink-600">
        {de
          ? "Die App gehört zu einer anderen Google-Adresse. Melde dich mit der Adresse an, die beim Einrichten des Servers als Besitzer eingetragen wurde. Wenn es diese hier sein soll, muss sie in der Datei .env auf dem Server unter ADMIN_EMAILS stehen."
          : "The app belongs to a different Google address. Sign in with the address that was entered as the owner when the server was set up. If it should be this one, it has to be in the server's .env file under ADMIN_EMAILS."}
      </p>
    </section>
  );
}
