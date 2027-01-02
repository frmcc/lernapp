"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

/**
 * Setup guide (/setup) — how to connect YOUR OWN Google AI or ChatGPT subscription to this server (the sign-in runs on
 * the server itself, Settings › „KI“).
 *
 * Setting up the server itself is SETUP.md in the repository.
 *
 * SECTIONS (grep "^// §"):
 *   §1 Constants and providers · §2 External-AI help prompt · §3 Small parts · §4 The guide
 */

// §1 Constants and providers
type Provider = "chatgpt" | "gemini" | "claude";
const PROVIDERS: Record<Provider, { label: string; prefill: ((q: string) => string) | null; base: string }> = {
  chatgpt: { label: "ChatGPT", prefill: (q) => `https://chatgpt.com/?q=${q}`, base: "https://chatgpt.com/" },
  gemini: { label: "Gemini", prefill: null, base: "https://gemini.google.com/app" },
  claude: { label: "Claude", prefill: (q) => `https://claude.ai/new?q=${q}`, base: "https://claude.ai/new" },
};
// §2 External-AI help prompt
/** Same physical ceiling as the tutor hand-off: the CDNs in front of
 *  chatgpt.com / claude.ai reject URLs around 32 KB. */
const MAX_URL_CHARS = 30000;

/** Self-contained brief for an external AI. It must stand alone — the helper
 *  cannot see this server, so every fact it needs is inlined. */
function buildHelpPrompt(de: boolean): string {
  const shared = de
    ? [
        "Du hilfst mir Schritt für Schritt bei einer technischen Einrichtung. Ich bin KEIN Profi — erkläre in einfachen Worten, immer nur EIN Schritt auf einmal, und warte auf meine Rückmeldung, bevor du weitermachst.",
        "Wenn ein Befehl nötig ist, gib ihn komplett zum Kopieren aus und sag mir genau, wo ich ihn eintippen soll.",
        "Frag nach, wenn dir etwas fehlt, statt zu raten.",
      ]
    : [
        "Help me through a technical setup step by step. I am NOT an expert — explain in plain language, ONE step at a time, and wait for my reply before continuing.",
        "When a command is needed, give it complete and ready to copy, and tell me exactly where to type it.",
        "Ask me for anything you are missing instead of guessing.",
      ];

  const gemini = de
    ? [
        "MEIN ZIEL: Meine Lern-App läuft auf meinem eigenen Linux-Server (in einem Docker-Container) und soll ihre KI-Aufgaben über MEIN Google-AI-Pro-Abo laufen lassen statt über einen bezahlten API-Schlüssel.",
        "",
        "WAS ICH SCHON WEISS:",
        "- Das Werkzeug heißt Antigravity CLI, Befehl `agy`. Es steckt schon im Container der App.",
        "- Angemeldet wird es in der App selbst: Einstellungen, Reiter „KI“, Knopf „Mit Google anmelden“. Die App öffnet eine Google-Seite, ich bestätige dort mit dem Konto, das das Abo hat, und füge den Code innerhalb von etwa einer Minute ein.",
        "- Die Anmeldung liegt danach verschlüsselt in der Datenbank meines Servers. Ich brauche keine Datei und keinen Befehl im Terminal.",
        "- Den Reiter „KI“ sieht nur, wessen Google-Adresse in der .env unter ADMIN_EMAILS steht. Eine Änderung daran gilt erst nach einem neuen Deploy (./deploy-vps.sh).",
        "- Im Reiter „KI“ muss „Google-Abo“ gewählt sein, nicht „Bezahlte API“.",
        "",
        "WAS ICH VON DIR BRAUCHE: Führe mich durch diese Schritte und hilf mir, wenn einer nicht klappt. Frag mich nie nach dem Code, einem Passwort oder einem Wert aus der .env. Fang mit Schritt 1 an.",
      ]
    : [
        "MY GOAL: my study app runs on my own Linux server (in a Docker container) and should do its AI work on MY Google AI Pro subscription instead of a paid API key.",
        "",
        "WHAT I ALREADY KNOW:",
        "- The tool is the Antigravity CLI, command `agy`. It is already inside the app's container.",
        "- It is signed in from the app itself: Settings, tab “AI”, button “Sign in with Google”. The app opens a Google page, I approve there with the account that has the subscription, and paste the code back within about a minute.",
        "- The login is then stored encrypted in my server's database. I need no file and no terminal command.",
        "- Only Google addresses listed in the .env under ADMIN_EMAILS see the tab “AI”. A change there applies after a new deploy (./deploy-vps.sh).",
        "- In the tab “AI”, “Google subscription” must be chosen, not “Paid API”.",
        "",
        "WHAT I NEED FROM YOU: walk me through these steps and help when one fails. Never ask me for the code, a password or a value from the .env. Start with step 1.",
      ];

  return [...shared, "", ...gemini].join("\n");
}

// §3 Small parts
function HelpButtons({ de }: { de: boolean }) {
  const [copied, setCopied] = useState<string | null>(null);
  // The 4s hold (time to switch tabs and paste), cleared on a repeat click.
  const copiedTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(copiedTimerRef.current), []);

  const open = async (id: Provider) => {
    const prompt = buildHelpPrompt(de);
    const p = PROVIDERS[id];
    const encoded = encodeURIComponent(prompt);
    const url = p.prefill ? p.prefill(encoded) : null;
    // Gemini has no prefill parameter, and an over-long URL is rejected by the
    // CDN — both cases fall back to clipboard + a plain new chat.
    if (!url || url.length > MAX_URL_CHARS) {
      try {
        await navigator.clipboard.writeText(prompt);
        setCopied(id);
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = window.setTimeout(() => setCopied(null), 4000);
      } catch {
        /* clipboard blocked — the user can still copy from the box below */
      }
      window.open(p.base, "_blank", "noopener,noreferrer");
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="mt-4">
      <p className="text-xs text-ink-600 mb-2">
        {de
          ? "Lass dir dabei helfen — öffnet einen Chat, der schon weiß, worum es geht:"
          : "Get help — opens a chat that already knows what this is about:"}
      </p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(PROVIDERS) as Provider[]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => open(id)}
            className="grid px-3 py-1.5 rounded-full text-xs font-semibold bg-paper-2 text-ink-900 hover:bg-(--accent-wash-soft) hover:text-(--accent-text-strong) transition-colors cursor-pointer"
          >
            {/* One grid cell for both labels — the chip used to grow ~2.5×
                ("Kopiert — einfügen ✓"); the line below says the rest. */}
            <span className={`[grid-area:1/1] ${copied === id ? "invisible" : ""}`}>{PROVIDERS[id].label}</span>
            <span className={`[grid-area:1/1] ${copied === id ? "" : "invisible"}`}>{de ? "✓ Kopiert" : "✓ Copied"}</span>
          </button>
        ))}
      </div>
      {copied && (
        <p className="text-[11px] text-ink-600 mt-2">
          {de
            ? "Der Text liegt in der Zwischenablage — im geöffneten Chat einfügen und abschicken."
            : "The text is on your clipboard — paste it into the chat that opened and send."}
        </p>
      )}
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="relative pl-10 pb-6 last:pb-0">
      <span className="absolute left-0 top-0 w-7 h-7 rounded-full bg-(--accent-wash-soft) text-(--accent-text-strong) text-xs font-bold grid place-items-center">
        {n}
      </span>
      <h4 className="font-semibold text-sm mb-1">{title}</h4>
      <div className="text-sm text-ink-600 leading-relaxed space-y-2">{children}</div>
    </li>
  );
}

// §4 The guide
export default function SetupGuide({ language }: { language: string }) {
  const de = language !== "english";

  return (
    <main className="max-w-3xl mx-auto px-5 py-10 space-y-10">
      <header>
        <Link href="/" className="text-xs text-ink-600 hover:text-ink-900">
          {de ? "← Zurück zur App" : "← Back to the app"}
        </Link>
        <h1 className="text-2xl font-bold mt-3 mb-2">
          {de ? "Eigene KI anbinden" : "Connect your own AI"}
        </h1>
        <p className="text-sm text-ink-600 leading-relaxed">
          {de
            ? "Diese App arbeitet mit deinem eigenen Google-AI-Pro-Abo: Fragen und Bewertungen laufen darüber, ohne bezahlten API-Schlüssel. Dafür meldest du dein Konto einmal auf deinem Server an. Ein ChatGPT-Abo geht genauso (unten). Wer lieber nach Verbrauch zahlt, trägt an derselben Stelle einen eigenen API-Schlüssel ein."
            : "This app works on your own Google AI Pro subscription: questions and grading run on it, with no paid API key. For that you sign your account in on your server once. A ChatGPT subscription works too (below). If you would rather pay for what you use, enter an API key of your own in the same place."}
        </p>
      </header>

      <section>
        <h2 className="caps-label mb-1">{de ? "Was du brauchst" : "What you need"}</h2>
        <ul className="text-sm text-ink-600 list-disc pl-5 space-y-1 mt-3">
          <li>{de ? "Ein Google-Konto mit Google AI Pro oder ein ChatGPT-Abo (das Abo, das du sowieso zahlst)" : "A Google account with Google AI Pro, or a ChatGPT subscription (the one you already pay for)"}</li>
          <li>{de ? "Den Reiter „KI“ in den Einstellungen: Du siehst ihn, wenn deine Adresse in der .env unter ADMIN_EMAILS steht" : "The tab “AI” in Settings: you see it when your address is in the .env under ADMIN_EMAILS"}</li>
        </ul>
      </section>

      <section>
        <h2 className="caps-label mb-4">{de ? "Der Kern in einem Satz" : "The core idea in one sentence"}</h2>
        <p className="text-sm text-ink-600 leading-relaxed bg-paper-2 rounded-xl p-4">
          {de
            ? "Das Google-Werkzeug „agy“ läuft auf deinem Server und meldet sich wie ein Mensch an: Es zeigt eine Google-Adresse, du bestätigst im Browser und bringst den Code zurück. Die Anmeldung bleibt verschlüsselt in deiner eigenen Datenbank."
            : "Google's `agy` tool runs on your server and logs in like a person: it shows a Google address, you approve in the browser and bring the code back. The login stays encrypted in your own database."}
        </p>
      </section>

      <section>
        <h2 className="caps-label mb-4">{de ? "Schritt für Schritt" : "Step by step"}</h2>
        <ol className="mt-4">
          <Step n={1} title={de ? "Anmeldung starten" : "Start the sign-in"}>
            <p>
              {de
                ? "Öffne die Einstellungen, Reiter „KI“, und drücke „Mit Google anmelden“. Es geht ein Fenster von Google auf."
                : "Open Settings, tab “AI”, and press “Sign in with Google”. A window from Google opens."}
            </p>
          </Step>

          <Step n={2} title={de ? "Bei Google bestätigen" : "Approve at Google"}>
            <p>
              {de
                ? "Wähle dort das Konto mit dem Abo, kopiere am Ende den Code und füge ihn in der App ein. Du hast dafür etwa eine Minute; danach startest du einfach neu."
                : "Choose the account that has the subscription there, copy the code at the end and paste it into the app. You have about a minute; after that, just start again."}
            </p>
            <p className="text-[12px]">
              {de
                ? "Der Code gehört nur in dieses Feld, nie in einen Chat."
                : "The code belongs only in that field, never in a chat."}
            </p>
          </Step>

          <Step n={3} title={de ? "Modell wählen" : "Choose the model"}>
            <p>
              {de
                ? "Im selben Reiter unter „Modell“. Flash ist voreingestellt und reicht; ändern musst du nichts."
                : "In the same tab under “Model”. Flash is preset and is enough; you need not change anything."}
            </p>
          </Step>

          <Step n={4} title={de ? "Prüfen, ob es wirkt" : "Check that it works"}>
            <p>
              {de
                ? "Drücke beim angemeldeten Konto „Prüfen“. Danach lädst du eine kleine Vorlesung hoch: Nach ein paar Minuten kommen die ersten Fragen."
                : "Press “Check” at the signed-in account. Then upload a small lecture: the first questions arrive after a few minutes."}
            </p>
          </Step>
        </ol>
        <HelpButtons de={de} />
      </section>

      <section>
        <h2 className="caps-label mb-4">{de ? "Mit ChatGPT statt Google" : "With ChatGPT instead of Google"}</h2>
        <ol className="mt-4">
          <Step n={1} title={de ? "ChatGPT-Abo wählen" : "Choose ChatGPT subscription"}>
            <p>{de ? "Einstellungen, Reiter „KI“, „ChatGPT-Abo“, dann „Mit ChatGPT anmelden“. Die App zeigt dir einen Code." : "Settings, tab “AI”, “ChatGPT subscription”, then “Sign in with ChatGPT”. The app shows you a code."}</p>
          </Step>
          <Step n={2} title={de ? "Code bei OpenAI eingeben" : "Enter the code at OpenAI"}>
            <p>
              {de
                ? "Öffne den Link daneben, melde dich mit deinem ChatGPT-Konto an und gib den Code dort ein. Nimmt ChatGPT ihn nicht an, erlaube in ChatGPT zuerst die Anmeldung mit Gerätecode: Einstellungen › Sicherheit."
                : "Open the link beside it, sign in with your ChatGPT account and enter the code there. If ChatGPT does not take it, first allow signing in with a device code in ChatGPT: Settings › Security."}
            </p>
          </Step>
          <Step n={3} title={de ? "Fertig" : "Done"}>
            <p>{de ? "Die App merkt es von selbst und arbeitet ab dann mit deinem ChatGPT-Abo. Drück zur Probe „Prüfen“. Hast du beide Abos, wähle „Beide Abos“ und melde beide Konten an: Dann wechseln sie sich ab." : "The app notices by itself and runs on your ChatGPT subscription from then on. Press “Check” to try it. If you have both subscriptions, choose “Both subscriptions” and sign in with both accounts: they then take turns."}</p>
          </Step>
        </ol>
      </section>

      <section className="border-t border-(--hairline-card) pt-8">
        <h2 className="caps-label mb-3">{de ? "Quellen" : "Sources"}</h2>
        <ul className="text-sm space-y-2">
          <li>
            <a className="text-(--accent-text-strong) hover:underline" href="https://antigravity.google/docs/cli/reference" target="_blank" rel="noopener noreferrer">
              {de ? "Antigravity-CLI-Referenz (Google)" : "Antigravity CLI reference (Google)"}
            </a>
          </li>
          <li>
            <a className="text-(--accent-text-strong) hover:underline" href="https://learn.chatgpt.com/docs/auth" target="_blank" rel="noopener noreferrer">
              {de ? "Anmeldung der Codex CLI (OpenAI)" : "Codex CLI sign-in (OpenAI)"}
            </a>
          </li>
        </ul>
      </section>
    </main>
  );
}
