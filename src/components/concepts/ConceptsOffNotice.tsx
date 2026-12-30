// ConceptsOffNotice: what the desk, the library and the upload tab show an account without the
// Konzept-Lernen grant. Since 2026-11-29 there is nothing to fall back on — the old one-quiz-per-lecture
// engine (v1) is removed (docs/decisions.md) — so the admin switches the grant on in /admin › Konten.
// A server component: no state, no handlers.

export interface ConceptsOffNoticeProps {
  language: string;
}

export function ConceptsOffNotice({ language }: ConceptsOffNoticeProps) {
  const de = language === "german";
  return (
    <section className="max-w-xl mx-auto mt-10 sm:mt-16 rounded-3xl border border-(--hairline-card) bg-(--paper-0) px-6 py-8 sm:px-8 sm:py-10">
      <h1 className="font-display text-[26px] sm:text-[30px] tracking-[-0.02em] leading-[1.1] text-ink-900" style={{ fontWeight: 470 }}>
        {de ? "Konzept-Lernen ist noch nicht freigeschaltet" : "Konzept-Lernen is not switched on yet"}
      </h1>
      <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-ink-600">
        {de
          ? "Für dieses Konto ist Konzept-Lernen nicht aktiv. Sobald es freigeschaltet ist, erscheinen hier dein Tag, deine Bibliothek und das Hochladen."
          : "Konzept-Lernen is not active for this account. Once it is switched on, your day, your library and uploading appear here."}
      </p>
    </section>
  );
}
