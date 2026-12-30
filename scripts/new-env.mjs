// prov · one-time: writes .env from .env.example and generates the secrets a computer can roll itself; --check names what is missing
import crypto from "node:crypto";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

// Node built-ins only, so it runs before `npm ci`. It never prints a value, never replaces one that is there, and
// works on the .env of the folder it is started in (the repo root):
//   node scripts/new-env.mjs           create .env (0600) if there is none, fill the empty generated values
//   node scripts/new-env.mjs --check   exit 1 while a required value is empty; names only

/** What a deploy asks for (deploy-vps.sh); the database pair is written by VPS_DB=first. */
const REQUIRED = ["NEXTAUTH_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "ADMIN_EMAILS", "GEMINI_SUBSCRIPTION_EMAILS", "CONCEPT_TEAM_SECRET"];
const LATER = ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN"];
const VAPID = ["NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"];

const lineOf = (name) => new RegExp(`^${name}=(.*)$`, "m");
/** The value as the shell would read it, trimmed of quotes; "" when the line is missing or empty. */
export const valueIn = (text, name) => (lineOf(name).exec(text)?.[1] ?? "").trim().replace(/^(["'])(.*)\1$/, "$2");

/** Fill every generated value that is still empty. Returns the new text and the names it filled. */
export function fillGenerated(text) {
  const made = [];
  const set = (name, value) => {
    const line = `${name}=${value}`;
    text = lineOf(name).test(text) ? text.replace(lineOf(name), () => line) : `${text.replace(/\n*$/, "\n")}${line}\n`;
    made.push(name);
  };
  if (!valueIn(text, "NEXTAUTH_SECRET")) set("NEXTAUTH_SECRET", crypto.randomBytes(32).toString("hex"));
  if (!valueIn(text, "CONCEPT_TEAM_SECRET")) set("CONCEPT_TEAM_SECRET", crypto.randomBytes(32).toString("hex"));
  // A pair belongs together: made only when neither half is there.
  if (VAPID.every((n) => !valueIn(text, n))) {
    const pair = crypto.createECDH("prime256v1");
    pair.generateKeys();
    // the private half is a number: written without its leading zeros it would be shorter than the 32 bytes web-push wants
    const secret = Buffer.concat([Buffer.alloc(32), pair.getPrivateKey()]).subarray(-32);
    set(VAPID[0], pair.getPublicKey().toString("base64url"));
    set(VAPID[1], secret.toString("base64url"));
  }
  return { text, made };
}

export const missingIn = (text) => REQUIRED.filter((n) => !valueIn(text, n));

function main() {
  const check = process.argv[2] === "--check";
  if (process.argv.length > (check ? 3 : 2)) {
    console.error("Aufruf: node scripts/new-env.mjs [--check]");
    process.exit(2);
  }
  if (!check) {
    if (!fs.existsSync(".env.example")) {
      console.error("ABBRUCH: .env.example fehlt — bitte im Ordner der App starten.");
      process.exit(1);
    }
    const isNew = !fs.existsSync(".env");
    const { text, made } = fillGenerated(fs.readFileSync(isNew ? ".env.example" : ".env", "utf8"));
    if (isNew) fs.writeFileSync(".env", text, { mode: 0o600, flag: "wx" });
    else if (made.length) fs.writeFileSync(".env", text);
    fs.chmodSync(".env", 0o600);
    console.log(`${isNew ? ".env angelegt" : ".env war schon da und bleibt"}${made.length ? `; erzeugt: ${made.join(", ")}` : "; nichts zu erzeugen"}.`);
  }
  if (!fs.existsSync(".env")) {
    console.error("ABBRUCH: .env fehlt — zuerst: node scripts/new-env.mjs");
    process.exit(1);
  }
  const text = fs.readFileSync(".env", "utf8");
  const missing = missingIn(text);
  console.log(missing.length ? `Noch leer: ${missing.join(", ")}` : "Alle Pflichtwerte sind gesetzt.");
  if (LATER.some((n) => !valueIn(text, n))) console.log(`${LATER.join(" und ")}: trägt VPS_DB=first ./deploy-vps.sh ein.`);
  if (!valueIn(text, "VAPID_EMAIL")) console.log("VAPID_EMAIL ist leer: Benachrichtigungen brauchen dort mailto:<deine Adresse>.");
  if (check && missing.length) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main();
