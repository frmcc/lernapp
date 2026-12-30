// At-rest encryption (encryptSecret, decryptSecret) for the TraiNex password and the extra
// Gemini-Abo login tokens; keys derived from NEXTAUTH_SECRET unless overridden.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

/**
 * At-rest encryption for the stored TraiNex password (UniPortalAccount.passwordEnc)
 * — and, under its own key domain, for the agy tokens of the extra Gemini-Abo
 * logins (GeminiCliLogin.tokenEnc, src/lib/llm/gemini-cli-logins.ts).
 *
 * The repo precedent for a stored third-party secret (notebookLmKey) is
 * plaintext-but-write-only. A university password is a step more sensitive —
 * it opens grades, attendance and personal data, and people reuse passwords —
 * so this one is additionally encrypted with a key derived from the
 * deployment's own secret. That protects the DB file/backup/Turso dump layer;
 * it is NOT a vault (anyone holding both DB and env can decrypt, which the
 * running server must be able to do anyway).
 *
 * Key source: UNI_PORTAL_SECRET if set, else NEXTAUTH_SECRET — which exists in
 * every environment already, so the feature needs NO new deploy variable. Read
 * at call time, never cached at module load (the dev-local.sh convention).
 *
 * DOMAIN: each kind of secret derives its own key, so a ciphertext of one kind
 * never opens as the other. The default, "uni-portal", derives exactly the key
 * this module always derived — every stored password still decrypts.
 */

const VERSION = "v1";

function keyBytes(domain: string): Buffer {
  const secret = process.env.UNI_PORTAL_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new Error("uni-crypto: neither UNI_PORTAL_SECRET nor NEXTAUTH_SECRET is set");
  }
  // Domain-separated from every other use of NEXTAUTH_SECRET.
  return createHash("sha256").update(secret + ":" + domain + "-" + VERSION).digest();
}

export function encryptSecret(plain: string, domain = "uni-portal"): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyBytes(domain), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64"), tag.toString("base64"), ct.toString("base64")].join(":");
}

export function decryptSecret(enc: string, domain = "uni-portal"): string {
  const [version, ivB64, tagB64, ctB64] = enc.split(":");
  if (version !== VERSION || !ivB64 || !tagB64 || !ctB64) {
    throw new Error("uni-crypto: unrecognized ciphertext format");
  }
  const decipher = createDecipheriv("aes-256-gcm", keyBytes(domain), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ctB64, "base64")), decipher.final()]).toString("utf8");
}
