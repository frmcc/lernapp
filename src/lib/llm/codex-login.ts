// The ChatGPT subscription's one sign-in: sealed in GlobalConfig, laid out as a private CODEX_HOME for the CLI, and
// written back whenever Codex renews its tokens. Signing in: codex-login-flow.ts. Server only. Suite: codex.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/db";
import { cachedAccessPick, type AccessPickCache } from "@/lib/access/access";
import { decryptSecret, encryptSecret } from "@/lib/platform/uni-crypto";
import { makeCodexHome } from "./codex-config";
import { CodexGenerationError } from "./codex-errors";
import { tokenLoginsEnabled } from "./gemini-cli-logins";

/**
 * WHAT THE CLI DOES WITH ITS SIGN-IN, measured against codex-cli 0.180.0 on 2027-01-02:
 *
 *   • `$CODEX_HOME/auth.json` holds it: { auth_mode: "chatgpt", tokens: { id_token, access_token, refresh_token, … } }.
 *   • It renews the access token by itself when a few minutes are left (at 240 s, not at 600 s) or after a 401, and every
 *     renewal replaces the refresh token too. So the file is read back after each run and every SYNC_MS during one: a
 *     copy that stays behind is a dead sign-in.
 *   • Three runs started on an expired token all sent the SAME refresh token, and a refresh token counts once. So while
 *     the token is about to expire a run has the sign-in to itself (`withCodexSlot`).
 *
 * One directory per sign-in, never one per call: runs must share what one of them renewed. A new sign-in gets a new one
 * (codexLoginId), so a run still on the old one cannot write its tokens over the new.
 */

const GLOBAL_ID = "global";
/** Its own key domain (uni-crypto.ts › DOMAIN). */
const KEY_DOMAIN = "codex-login";
/** Runs at once on the one account: as many as the team queue has lanes for it (src/lib/team/team-drain.ts › teamLanes). */
export const CODEX_SLOTS = 2;
/** An access token with less left than this may be renewed by the next run: longer than a run lasts. */
export const RENEWAL_NEAR_MS = 45 * 60_000;
const SYNC_MS = 5_000;
/** How often a waiting call looks whether it was stopped. */
const WAIT_TICK_MS = 2_000;

/** What a stored sign-in tells: who it is and until when its access token lasts. */
export interface CodexAuth {
  email: string | null;
  plan: string | null;
  expiresMs: number | null;
}

const claimsOf = (jwt: unknown): Record<string, unknown> => {
  try {
    const body = typeof jwt === "string" ? jwt.split(".")[1] : "";
    const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as unknown;
    return claims && typeof claims === "object" ? claims as Record<string, unknown> : {};
  } catch {
    return {};
  }
};

/** Reads an auth.json; null = not a ChatGPT sign-in that can be renewed (an API key's, a half-written file). */
export function readCodexAuth(text: string): CodexAuth | null {
  try {
    const auth = JSON.parse(text) as { auth_mode?: unknown; tokens?: { id_token?: unknown; access_token?: unknown; refresh_token?: unknown } | null };
    const tokens = auth.tokens;
    if (auth.auth_mode !== "chatgpt" || !tokens || typeof tokens.access_token !== "string" || typeof tokens.refresh_token !== "string" || !tokens.refresh_token) return null;
    const id = claimsOf(tokens.id_token);
    const plan = (id["https://api.openai.com/auth"] as { chatgpt_plan_type?: unknown } | undefined)?.chatgpt_plan_type;
    const exp = claimsOf(tokens.access_token).exp;
    return { email: typeof id.email === "string" ? id.email : null, plan: typeof plan === "string" ? plan : null, expiresMs: typeof exp === "number" ? exp * 1000 : null };
  } catch {
    return null;
  }
}

// §1 The stored sign-in

export interface CodexLoginView {
  /** Can a sign-in be made and used here (the Linux server, not a Mac)? */
  supported: boolean;
  signedIn: boolean;
  email: string | null;
  plan: string | null;
  /** ChatGPT refused the sign-in on the last call: it has to be made again. */
  refused: boolean;
  /** Stored, but sealed under another NEXTAUTH_SECRET: it has to be made again. */
  unreadable: boolean;
}

const SELECT = { codexAuthEnc: true, codexLoginId: true, codexEmail: true, codexPlan: true, codexError: true } as const;

function open(enc: string): string | null {
  try {
    return decryptSecret(enc, KEY_DOMAIN);
  } catch {
    return null;
  }
}

export async function codexLoginView(): Promise<CodexLoginView> {
  const row = await prisma.globalConfig.findUnique({ where: { id: GLOBAL_ID }, select: SELECT });
  const unreadable = !!row?.codexAuthEnc && open(row.codexAuthEnc) === null;
  const signedIn = !!row?.codexAuthEnc && !!row.codexLoginId && !unreadable;
  return { supported: tokenLoginsEnabled(), signedIn, email: signedIn ? row!.codexEmail : null, plan: signedIn ? row!.codexPlan : null, refused: signedIn && !!row!.codexError, unreadable };
}

/** Is there a sign-in a call could use on this machine? */
export async function hasCodexLogin(): Promise<boolean> {
  const view = await codexLoginView();
  return view.supported && view.signedIn;
}

const allowCache: AccessPickCache = new Map();

/** May this account run on the owner's ChatGPT subscription? The same personal gate as the Google one (root rule 2). */
export async function codexAllowedForUser(userId: string | null | undefined): Promise<boolean> {
  return !!userId && cachedAccessPick(allowCache, userId, (a) => a.subscriptionProvider);
}

/** Stores a fresh sign-in in place of any other. */
export async function saveCodexLogin(authText: string): Promise<CodexAuth> {
  const auth = readCodexAuth(authText);
  if (!auth) throw new Error("not a ChatGPT sign-in");
  const data = { codexAuthEnc: encryptSecret(authText, KEY_DOMAIN), codexLoginId: randomUUID(), codexEmail: auth.email, codexPlan: auth.plan, codexError: null };
  await prisma.globalConfig.upsert({ where: { id: GLOBAL_ID }, update: data, create: { id: GLOBAL_ID, ...data } });
  dropOldHomes(data.codexLoginId);
  return auth;
}

export async function removeCodexLogin(): Promise<void> {
  await prisma.globalConfig.updateMany({
    where: { id: GLOBAL_ID },
    data: { codexAuthEnc: null, codexLoginId: null, codexEmail: null, codexPlan: null, codexError: null },
  });
  dropOldHomes(null);
}

// §2 The CODEX_HOME of a sign-in

/** One sign-in's directory and the runs on it. */
export interface CodexHome {
  loginId: string;
  dir: string;
  /** The auth.json as the database holds it. */
  stored: string;
  active: number;
  /** Those of `active` that hold no slot (CodexSlotOptions.beside). */
  beside: number;
  exclusive: boolean;
  /** Settings shows this sign-in as refused. */
  refused: boolean;
  /** The sign-in was replaced or removed: the directory goes with its last run. */
  dropped: boolean;
  waiting: Set<() => void>;
}

/** On globalThis: a route and the drainer may load this file as two modules, and the runs must see each other. */
const state = ((globalThis as { __codexLogin?: { homes: Map<string, CodexHome>; turn: Promise<unknown> } }).__codexLogin ??= { homes: new Map(), turn: Promise.resolve() });

const authFile = (home: CodexHome) => path.join(home.dir, "auth.json");

function writeAuth(home: CodexHome, text: string): void {
  const next = `${authFile(home)}.new`;
  fs.writeFileSync(next, text, { mode: 0o600 });
  fs.renameSync(next, authFile(home));
  home.stored = text;
}

function dropHome(home: CodexHome): void {
  home.dropped = true;
  if (home.active > 0) return;
  state.homes.delete(home.loginId);
  fs.rmSync(home.dir, { recursive: true, force: true });
}

function dropOldHomes(keep: string | null): void {
  for (const home of [...state.homes.values()]) if (home.loginId !== keep) dropHome(home);
}

/** The stored sign-in's directory, made on first use and brought up to date with the database while no run uses it. */
async function currentHome(): Promise<CodexHome> {
  const run = state.turn.then(async () => {
    const row = await prisma.globalConfig.findUnique({ where: { id: GLOBAL_ID }, select: SELECT });
    const text = row?.codexAuthEnc ? open(row.codexAuthEnc) : null;
    dropOldHomes(text ? row!.codexLoginId : null);
    if (!tokenLoginsEnabled() || !text || !row?.codexLoginId) throw new CodexGenerationError("plan", "subscription provider not available: no ChatGPT account is signed in (Settings › „KI“)");
    let home = state.homes.get(row.codexLoginId);
    if (!home) {
      home = { loginId: row.codexLoginId, dir: await makeCodexHome(), stored: "", active: 0, beside: 0, exclusive: false, refused: false, dropped: false, waiting: new Set() };
      state.homes.set(home.loginId, home);
    }
    home.refused = !!row.codexError;
    // Renewed by another process (a deploy's old and new container overlap): only while nothing here runs on it.
    if (home.active === 0 && home.stored !== text) writeAuth(home, text);
    return home;
  });
  state.turn = run.catch(() => {});
  return run;
}

/** Codex may have renewed its tokens: what the file holds goes back into the database, unless the sign-in was replaced. */
export async function keepRenewedAuth(home: CodexHome): Promise<void> {
  const text = await fs.promises.readFile(authFile(home), "utf8").catch(() => null);
  if (!text || text === home.stored || !readCodexAuth(text)) return;
  await prisma.globalConfig.updateMany({ where: { id: GLOBAL_ID, codexLoginId: home.loginId }, data: { codexAuthEnc: encryptSecret(text, KEY_DOMAIN) } });
  home.stored = text;
}

/** Settings says whether ChatGPT took the sign-in the last time; written only when that changes. */
export async function noteCodexOutcome(home: CodexHome, refusedWith: string | null): Promise<void> {
  if (home.refused === (refusedWith !== null)) return;
  home.refused = refusedWith !== null;
  await prisma.globalConfig.updateMany({ where: { id: GLOBAL_ID, codexLoginId: home.loginId }, data: { codexError: refusedWith?.slice(0, 300) ?? null } })
    .catch((err) => console.warn("[Codex] could not note the sign-in's state:", err instanceof Error ? err.message : err));
}

// §3 Slots

/** The next run may renew the tokens: it has to be alone. An unknown end counts as far away (a 401 renews then). */
const nearRenewal = (home: CodexHome): boolean => {
  const until = readCodexAuth(home.stored)?.expiresMs;
  return until != null && until - Date.now() < RENEWAL_NEAR_MS;
};

const taken = (home: CodexHome, beside = false): boolean => home.exclusive || (!beside && home.active - home.beside >= CODEX_SLOTS) || (home.active > 0 && nearRenewal(home));

export interface CodexSlotOptions {
  throwIfCancelled?: () => Promise<void>;
  /** Told once when the call has to wait for another one. */
  onQueued?: () => void;
  /** Do not wait: answer null instead. */
  noWait?: boolean;
  /** Needs no free slot and takes none, only a sign-in nobody is renewing: a question that runs no model (codex-quota.ts),
   *  a picture (codex-image.ts). */
  beside?: boolean;
}

/** Runs `run` on the stored sign-in, at most CODEX_SLOTS at once and alone while its tokens are about to be renewed. */
export async function withCodexSlot<T>(o: CodexSlotOptions, run: (home: CodexHome) => Promise<T>): Promise<T | null> {
  let home = await currentHome();
  for (let told = false; taken(home, o.beside);) {
    if (o.noWait) return null;
    if (!told) { told = true; o.onQueued?.(); }
    const here = home;
    await new Promise<void>((resolve) => {
      const done = () => { clearTimeout(timer); here.waiting.delete(done); resolve(); };
      const timer = setTimeout(done, WAIT_TICK_MS);
      here.waiting.add(done);
    });
    await o.throwIfCancelled?.();
    // Signed in anew while this call waited: it runs on the new sign-in.
    if (home.dropped) home = await currentHome();
  }
  home.active++;
  if (o.beside) home.beside++;
  home.exclusive = nearRenewal(home);
  let syncing: Promise<void> = Promise.resolve();
  const sync = () => { syncing = syncing.then(() => keepRenewedAuth(home)).catch((err) => console.warn("[Codex] could not store the renewed sign-in:", err instanceof Error ? err.message : err)); return syncing; };
  const timer = setInterval(() => void sync(), SYNC_MS);
  try {
    return await run(home);
  } finally {
    clearInterval(timer);
    await sync();
    home.active--;
    if (o.beside) home.beside--;
    home.exclusive = false;
    if (home.dropped) dropHome(home);
    for (const wake of [...home.waiting]) wake();
  }
}
