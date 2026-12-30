"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

/**
 * Setup guide (/setup) — how to connect YOUR OWN Google AI subscription to this server (the sign-in runs on the
 * server itself, /admin › „Gemini-Abo-Logins“), and how to run your own NotebookLM automation.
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
function buildHelpPrompt(topic: "gemini" | "notebooklm", de: boolean): string {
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
        "- Angemeldet wird es in der App selbst: /admin, Abschnitt „Gemini-Abo-Logins“, Knopf „Konto hinzufügen“. Die App zeigt eine Google-Adresse, ich bestätige sie im Browser mit dem Konto, das das Abo hat, und füge den Code innerhalb von etwa einer Minute ein.",
        "- Die Anmeldung liegt danach verschlüsselt in der Datenbank meines Servers. Ich brauche keine Datei und keinen Befehl im Terminal.",
        "- /admin sieht nur, wessen Google-Adresse in der .env unter ADMIN_EMAILS steht. Das Abo benutzen darf nur, wer unter GEMINI_SUBSCRIPTION_EMAILS steht. Eine Änderung daran gilt erst nach einem neuen Deploy (./deploy-vps.sh).",
        "- Als Modell muss eines mit „Gemini-Abo“ im Namen gewählt sein.",
        "",
        "WAS ICH VON DIR BRAUCHE: Führe mich durch diese Schritte und hilf mir, wenn einer nicht klappt. Frag mich nie nach dem Code, einem Passwort oder einem Wert aus der .env. Fang mit Schritt 1 an.",
      ]
    : [
        "MY GOAL: my study app runs on my own Linux server (in a Docker container) and should do its AI work on MY Google AI Pro subscription instead of a paid API key.",
        "",
        "WHAT I ALREADY KNOW:",
        "- The tool is the Antigravity CLI, command `agy`. It is already inside the app's container.",
        "- It is signed in from the app itself: /admin, section “Gemini-Abo-Logins”, button “Konto hinzufügen”. The app shows a Google address, I approve it in the browser with the account that has the subscription, and paste the code back within about a minute.",
        "- The login is then stored encrypted in my server's database. I need no file and no terminal command.",
        "- Only Google addresses listed in the .env under ADMIN_EMAILS see /admin. Only those under GEMINI_SUBSCRIPTION_EMAILS may use the subscription. A change there applies after a new deploy (./deploy-vps.sh).",
        "- The chosen model must have “Gemini-Abo” in its name.",
        "",
        "WHAT I NEED FROM YOU: walk me through these steps and help when one fails. Never ask me for the code, a password or a value from the .env. Start with step 1.",
      ];

  const nlm = de
    ? [
        "MEIN ZIEL: Meine Lern-App erzeugt Regieanweisungen für NotebookLM-Podcasts. Ich möchte, dass daraus automatisch echte Podcasts in MEINEM eigenen NotebookLM-Konto entstehen.",
        "",
        "WAS ICH SCHON WEISS (bitte nicht anzweifeln, das ist verifiziert):",
        "- Es gibt keine offizielle NotebookLM-API für Privatkonten. Der Wrapper ist https://github.com/gnh1201/notebooklm-rest-api, er läuft auf der Bibliothek notebooklm-py.",
        "- Er muss mit dem Zusatz installiert werden: pip install \"notebooklm-py[headless]\" — ohne [headless] fehlt gpsoauth und der Master-Token geht gar nicht.",
        "- WICHTIGSTER PUNKT: Ein normales `notebooklm login` speichert Browser-Cookies. Die funktionieren lokal, werden aber von Google ABGEWIESEN, sobald sie aus einem Rechenzentrum (Cloud Run) kommen — der Dienst meldet dann dauerhaft „Authentication expired ... Redirected to accounts.google.com“, obwohl die Cookies frisch und gültig sind. Cookies erneut hochzuladen behebt das NIE.",
        "- Für Server gilt nur: notebooklm login --master-token --account meine@email.de → ~/.notebooklm/profiles/default/master_token.json",
        "- Dieser Master-Token ist ein Generalschlüssel für das Google-Konto und überlebt Passwortänderungen.",
        "- Beim Hochladen als Umgebungsvariable: der Inhalt ist JSON mit Kommas, ein normales gcloud --update-env-vars zerlegt ihn an den Kommas. Entweder --env-vars-file benutzen (Achtung: --env-vars-file ersetzt ALLE Variablen des Dienstes — die Datei muss auch NOTEBOOKLM_REST_API_KEY enthalten) oder das Trennzeichen umstellen.",
        "- Der Dienst muss mit NOTEBOOKLM_REST_API_KEY geschützt werden: ohne Schlüssel kann jeder, der die Cloud-Run-Adresse kennt, als ich in NotebookLM arbeiten.",
        "",
        "WAS ICH VON DIR BRAUCHE: Erkläre mir zuerst ehrlich, worauf ich mich einlasse (Aufwand, Grenzen, dass so etwas bei Google-Änderungen brechen kann). Dann führe mich Schritt für Schritt durch: Wrapper klonen, mit [headless] installieren, Master-Token erzeugen, auf Cloud Run ausrollen, Token und Schlüssel sicher setzen. Fang mit Schritt 1 an.",
      ]
    : [
        "MY GOAL: my study app generates director's briefs for NotebookLM podcasts. I want those to become real podcasts automatically in MY OWN NotebookLM account.",
        "",
        "WHAT I ALREADY KNOW (verified — please don't second-guess it):",
        "- There is no official NotebookLM API for personal accounts. The wrapper is https://github.com/gnh1201/notebooklm-rest-api, built on the notebooklm-py library.",
        "- It must be installed with the extra: pip install \"notebooklm-py[headless]\" — without [headless] there is no gpsoauth and master-token auth is unavailable.",
        "- MOST IMPORTANT: a plain `notebooklm login` stores browser cookies. Those work locally but Google REJECTS them as soon as they arrive from a datacentre (Cloud Run) — the service then permanently reports 'Authentication expired ... Redirected to accounts.google.com' even though the cookies are fresh and valid. Re-uploading cookies NEVER fixes it.",
        "- For servers only this works: notebooklm login --master-token --account me@example.com → ~/.notebooklm/profiles/default/master_token.json",
        "- That master token is a master key to the Google account and survives password changes.",
        "- When uploading it as an env var: the value is JSON containing commas, and a plain gcloud --update-env-vars splits it at those commas. Use --env-vars-file (note: --env-vars-file replaces ALL of the service's variables — the file must also contain NOTEBOOKLM_REST_API_KEY) or change the delimiter.",
        "- The service must be protected with NOTEBOOKLM_REST_API_KEY: without a key, anyone who learns the Cloud Run address can act as me in NotebookLM.",
        "",
        "WHAT I NEED FROM YOU: first tell me honestly what I am getting into (effort, limits, the fact that this breaks when Google changes things). Then walk me through, step by step: cloning the wrapper, installing with [headless], minting the master token, deploying to Cloud Run, and setting the token and key safely. Start with step 1.",
      ];

  return [...shared, "", ...(topic === "gemini" ? gemini : nlm)].join("\n");
}

// §3 Small parts
function HelpButtons({ topic, de }: { topic: "gemini" | "notebooklm"; de: boolean }) {
  const [copied, setCopied] = useState<string | null>(null);
  // The 4s hold (time to switch tabs and paste), cleared on a repeat click.
  const copiedTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(copiedTimerRef.current), []);

  const open = async (id: Provider) => {
    const prompt = buildHelpPrompt(topic, de);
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

function Code({ children }: { children: string }) {
  return (
    <pre className="bg-paper-2 rounded-lg p-3 text-[11px] overflow-x-auto my-2">
      <code>{children}</code>
    </pre>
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
            ? "Diese App arbeitet mit deinem eigenen Google-AI-Pro-Abo: Fragen und Bewertungen laufen darüber, ohne bezahlten API-Schlüssel. Dafür meldest du dein Konto einmal auf deinem Server an."
            : "This app works on your own Google AI Pro subscription: questions and grading run on it, with no paid API key. For that you sign your account in on your server once."}
        </p>
      </header>

      <section>
        <h2 className="caps-label mb-1">{de ? "Was du brauchst" : "What you need"}</h2>
        <ul className="text-sm text-ink-600 list-disc pl-5 space-y-1 mt-3">
          <li>{de ? "Ein Google-Konto mit Google AI Pro (das Abo, das du sowieso zahlst)" : "A Google account with Google AI Pro (the subscription you already pay for)"}</li>
          <li>{de ? "Zugang zu /admin: deine Adresse steht in der .env unter ADMIN_EMAILS" : "Access to /admin: your address is in the .env under ADMIN_EMAILS"}</li>
          <li>{de ? "Die Freigabe für das Abo: deine Adresse steht dort auch unter GEMINI_SUBSCRIPTION_EMAILS" : "Permission to use the subscription: your address is there under GEMINI_SUBSCRIPTION_EMAILS, too"}</li>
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
                ? "Öffne /admin und dort den Abschnitt „Gemini-Abo-Logins“. Drücke „Konto hinzufügen“ und gib dem Konto einen Namen."
                : "Open /admin and its section “Gemini-Abo-Logins”. Press “Konto hinzufügen” and give the account a name."}
            </p>
          </Step>

          <Step n={2} title={de ? "Bei Google bestätigen" : "Approve at Google"}>
            <p>
              {de
                ? "Öffne die angezeigte Google-Adresse, wähle das Konto mit dem Abo, und füge den Code in der App ein. Du hast dafür etwa eine Minute; danach startest du einfach neu."
                : "Open the Google address it shows, choose the account that has the subscription, and paste the code into the app. You have about a minute; after that, just start again."}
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
                ? "In /admin unter „Modelle“ für dein Konto ein Modell mit „Gemini-Abo“ im Namen als Standard wählen."
                : "In /admin under “Modelle”, choose a model with “Gemini-Abo” in its name as the default for your account."}
            </p>
          </Step>

          <Step n={4} title={de ? "Prüfen, ob es wirkt" : "Check that it works"}>
            <p>
              {de
                ? "Eine kleine Vorlesung hochladen. Im Verbrauchs-Protokoll muss dann bei jedem Schritt 0 Credits stehen."
                : "Upload a small lecture. Every step in the usage log must then show 0 credits."}
            </p>
          </Step>
        </ol>
        <HelpButtons topic="gemini" de={de} />
      </section>

      <section className="border-t border-(--hairline-card) pt-8">
        <h2 className="caps-label mb-2">{de ? "NotebookLM-Podcasts" : "NotebookLM podcasts"}</h2>
        <p className="text-sm text-ink-600 leading-relaxed">
          {de
            ? "Die App schreibt zu jeder Vorlesung zwei Regieanweisungen für NotebookLM — einen kurzen Teaser für den Hinweg und einen Deep Dive für den Rückweg. Diese Texte kannst du IMMER von Hand in NotebookLM einfügen; dafür brauchst du nichts einzurichten."
            : "For every lecture the app writes two director's briefs for NotebookLM — a short teaser for the way there and a deep dive for the way back. You can ALWAYS paste those into NotebookLM by hand; that needs no setup at all."}
        </p>
        <p className="text-sm text-ink-600 leading-relaxed mt-3">
          {de
            ? "Nur wenn die Podcasts automatisch entstehen sollen, braucht es einen kleinen Zusatzdienst mit deinem eigenen NotebookLM-Konto — es gibt keine offizielle Schnittstelle für Privatkonten. Das ist Bastelei und geht kaputt, wenn Google etwas ändert. In den Einstellungen kannst du NotebookLM jederzeit ganz abschalten („NotebookLM an/aus“), wenn du es nicht brauchst."
            : "Only if you want the podcasts created automatically do you need a small extra service using your own NotebookLM account — there is no official interface for personal accounts. It is tinkering, and it breaks when Google changes things. In Settings you can switch NotebookLM off entirely (“NotebookLM on/off”) if you don't need it."}
        </p>

        <ol className="mt-6 space-y-5">
          <Step n={1} title={de ? "Den Dienst holen" : "Get the service"}>
            <p>
              {de
                ? "Der Wrapper ist notebooklm-rest-api (gnh1201), er läuft auf der Bibliothek notebooklm-py. Wichtig ist die Variante mit dem Zusatz [headless] — nur die kann sich später ohne Browser anmelden."
                : "The wrapper is notebooklm-rest-api (gnh1201), built on the notebooklm-py library. What matters is the [headless] extra — only that one can authenticate later without a browser."}
            </p>
            <Code>{`git clone https://github.com/gnh1201/notebooklm-rest-api
cd notebooklm-rest-api
pip install "notebooklm-py[headless]"`}</Code>
          </Step>

          <Step n={2} title={de ? "Master-Token erzeugen (NICHT nur einloggen)" : "Mint a master token (do NOT just log in)"}>
            <p>
              {de
                ? "Das ist der Schritt, an dem fast jeder scheitert. Ein normales `notebooklm login` legt Browser-Cookies ab — die funktionieren auf deinem Rechner, werden aber von Google abgewiesen, sobald sie aus einem Rechenzentrum kommen. Der Dienst meldet dann ewig „Authentication expired“, obwohl die Cookies frisch sind. Für Server gilt nur der Master-Token:"
                : "This is the step almost everyone gets wrong. A plain `notebooklm login` stores browser cookies — they work on your machine but Google rejects them the moment they arrive from a datacentre. The service then reports “Authentication expired” forever even with freshly minted cookies. For servers, only the master token works:"}
            </p>
            <Code>{`notebooklm login --master-token --account deine@email.de`}</Code>
            <p className="text-[12px]">
              {de
                ? "Er landet in ~/.notebooklm/profiles/default/master_token.json. Dieser Token ist ein Generalschlüssel für dein Google-Konto und überlebt sogar Passwortänderungen — nimm im Zweifel ein eigenes Google-Konto dafür."
                : "It lands in ~/.notebooklm/profiles/default/master_token.json. That token is a master key to your Google account and survives even password changes — use a dedicated Google account if in doubt."}
            </p>
          </Step>

          <Step n={3} title={de ? "Ausrollen und Token mitgeben" : "Deploy it with the token"}>
            <p>
              {de
                ? "Als Cloud-Run-Dienst (Quell-Deploy, kein Dockerfile nötig). Den Token als Umgebungsvariable mitgeben — und einen selbst ausgedachten Schlüssel dazu:"
                : "As a Cloud Run service (source deploy, no Dockerfile needed). Hand it the token as an environment variable — plus a key you invent yourself:"}
            </p>
            <Code>{`gcloud run deploy notebooklm-api --source . --region europe-west3
openssl rand -hex 32   # ${de ? "das ist dein Schlüssel" : "this is your key"}`}</Code>
          </Step>

          <Step n={4} title={de ? "Die Tür abschließen" : "Lock the door"}>
            <p>
              {de
                ? "Ohne Schlüssel kann JEDER, der die Adresse kennt, über deinen Dienst als DU in NotebookLM arbeiten. Setze denselben Wert auf beiden Seiten — erst in deiner App, dann im Dienst, sonst entsteht eine Lücke, in der die Aufrufe abgewiesen werden:"
                : "Without a key, ANYONE who learns the address can act as YOU in NotebookLM through your service. Set the same value on both sides — your app first, the service second, or you open a window where calls are refused:"}
            </p>
            <Code>{`# ${de ? "1) in deiner .env, dann ./deploy-vps.sh" : "1) in your .env, then ./deploy-vps.sh"}
NOTEBOOKLM_API_URL=https://notebooklm-api-....run.app
NOTEBOOKLM_API_KEY=<${de ? "dein Schlüssel" : "your key"}>

# ${de ? "2) danach am Dienst" : "2) afterwards, on the service"}
gcloud run services update notebooklm-api --region=europe-west3 \\
  --update-env-vars="NOTEBOOKLM_REST_API_KEY=<${de ? "derselbe Schlüssel" : "the same key"}>"`}</Code>
          </Step>

          <Step n={5} title={de ? "Prüfen" : "Check"}>
            <p>
              {de
                ? "In den Einstellungen unter „Erweitert“ steht im Abschnitt „NotebookLM“ eine Statusanzeige. Grün („Verbunden“) heißt fertig. „Anmeldung abgelaufen“ heißt Schritt 2 wurde mit Cookies statt Master-Token gemacht; „Schlüssel abgelehnt“ heißt die beiden Werte aus Schritt 4 stimmen nicht überein."
                : "Settings → Advanced shows a status pill in the “NotebookLM” section. Green (“Connected”) means done. “Login expired” means step 2 was done with cookies instead of a master token; “Key rejected” means the two values in step 4 don't match."}
            </p>
          </Step>
        </ol>

        <HelpButtons topic="notebooklm" de={de} />
      </section>

      <section className="border-t border-(--hairline-card) pt-8">
        <h2 className="caps-label mb-3">{de ? "Quellen" : "Sources"}</h2>
        <ul className="text-sm space-y-2">
          <li>
            <a className="text-(--accent-text-strong) hover:underline" href="https://antigravity.google/docs/cli/reference" target="_blank" rel="noopener noreferrer">
              {de ? "Antigravity-CLI-Referenz (Google)" : "Antigravity CLI reference (Google)"}
            </a>
          </li>
        </ul>
      </section>
    </main>
  );
}
