// ops · connect the Uni-Portal without the web UI and run the first sync (.env database)
/**
 * Connects the Uni-Portal WITHOUT the web UI: prompts for the TraiNex login on
 * this terminal (password with muted echo — it never appears on screen, in
 * shell history or anywhere else), proves it with a live portal login from
 * THIS machine's egress, stores it encrypted in the .env database (prod
 * Turso in practice) and runs the first sync.
 *
 * Exists because (a) it connects from THIS machine's egress without any web
 * UI, which helps when a deployment's egress is challenged by Cloudflare — and (b) the
 * local instance's Google login needs a redirect URI the OAuth client may not
 * carry.
 *
 * The target account is the one holding the uniPortal grant. Run:
 *   npm run uni:connect
 */
import { config as loadEnv } from "dotenv";
import { createInterface } from "node:readline";
loadEnv();

function ask(question: string, mute: boolean): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (mute) {
      // Print the prompt once, then swallow the echo of every keystroke.
      const write = (rl as unknown as { _writeToOutput: (s: string) => void });
      process.stdout.write(question);
      write._writeToOutput = (s: string) => {
        if (s.includes("\n") || s.includes("\r")) process.stdout.write("\n");
      };
    }
    rl.question(mute ? "" : question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function main(): Promise<number> {
  const { prisma } = await import("../src/lib/db");
  const { TrainexClient, TrainexError } = await import("../src/lib/uni/trainex");
  const { encryptSecret } = await import("../src/lib/platform/uni-crypto");
  const { runUniSync } = await import("../src/lib/uni/uni-sync");

  const granted = await prisma.user.findMany({
    where: { appConfig: { is: { uniPortalOverride: true } } },
    select: { id: true, email: true },
  });
  if (granted.length === 0) {
    console.error("Kein Konto trägt die Uni-Portal-Freigabe — zuerst in /admin freischalten.");
    return 1;
  }
  const emailArg = process.argv.find((a) => a.includes("@"));
  const target = emailArg ? granted.find((u) => u.email === emailArg) : granted.length === 1 ? granted[0] : null;
  if (!target) {
    console.error(`Mehrere freigeschaltete Konten — Ziel angeben: npm run uni:connect -- <email>\n  ${granted.map((u) => u.email).join("\n  ")}`);
    return 1;
  }
  console.log(`Verbinde das TraiNex-Portal für ${target.email}.`);

  const username = await ask("TraiNex-Login: ", false);
  const password = await ask("TraiNex-Passwort (unsichtbar): ", true);
  if (!username || !password) {
    console.error("Abgebrochen — Login und Passwort werden gebraucht.");
    return 1;
  }

  process.stdout.write("Prüfe Login gegen das Portal… ");
  try {
    await new TrainexClient().login(username, password);
    console.log("ok.");
  } catch (err) {
    console.error(err instanceof TrainexError && err.code === "auth"
      ? "abgelehnt — Login oder Passwort prüfen."
      : `fehlgeschlagen: ${err instanceof Error ? err.message : err}`);
    return 1;
  }

  await prisma.uniPortalAccount.upsert({
    where: { userId: target.id },
    update: { username, passwordEnc: encryptSecret(password), lastSyncStatus: null },
    create: { userId: target.id, username, passwordEnc: encryptSecret(password) },
  });
  console.log("Gespeichert (verschlüsselt). Erste Synchronisierung läuft…");

  const s = await runUniSync(target.id);
  console.log(
    `✓ ${s.events} Termine${s.planEmpty ? " (Stundenplan im Portal noch leer — erscheint automatisch)" : ""}, ` +
    `${s.materials} Materialien (${s.newMaterials} neu), ${s.messages} Mails (${s.newMessages} neu), ` +
    `${s.notices} Aushänge — ${s.ms}ms.\nFertig: Der Uni-Portal-Tab ist jetzt überall gefüllt.`,
  );
  await prisma.$disconnect();
  return 0;
}

main().then((code) => process.exit(code)).catch((err) => { console.error(err); process.exit(1); });
