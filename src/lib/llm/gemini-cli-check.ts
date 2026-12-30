// Gemini-Abo login check behind Settings › „KI“'s "Prüfen": one `agy models` on the login, under its session gate
// with a bounded wait (underLoginGate, which the dashboard's quota read shares) — and the two reads of Settings › „KI“:
// the whole catalogue (readGeminiCliCatalogue) and one test call on a model (testGeminiCliModel).
// Routes: api/admin/cli-logins, api/admin/abo-models; suites: test:clilogins, test:cliquota, test:cliexact.
import fs from "fs/promises";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import { geminiCliGenerate, geminiCliRelayConfigured } from "./gemini-cli-agent";
import { catalogueIds, newestBaseFor, runAgyModels } from "./gemini-cli-catalogue";
import { catalogueEntries, catalogueModels, type AboModelPick } from "./gemini-cli-exact";
import { BUILTIN_LOGIN_ID, tokenLoginsEnabled, type GeminiCliLogin } from "./gemini-cli-logins";
import { GEMINI_CLI_MODELS, geminiCliModelSpec, geminiCliTier } from "./gemini-cli-models";
import { lastReasonLine } from "./gemini-cli-process";
import { createCliHome, withAgySessionGate, type CliHome } from "./gemini-cli-runtime";

// ── The panel's check ────────────────────────────────────────────────────────

export interface GeminiCliLoginCheck {
  ok: boolean;
  /** One line for the panel: the newest Flash/Pro the account lists, or why not. */
  detail: string;
  /** A running generation held the session gate for the whole wait — nothing
   *  was spawned and nothing learnt. */
  busy?: boolean;
  /** THIS machine cannot test the login at all (a token login on macOS, a
   *  relay-only own login). Says nothing about the login itself, so it must
   *  never be stamped on the row as a failure. */
  untestable?: boolean;
}

/** How long the check queues for the session gate. A panel click must not hang
 *  behind a twenty-minute blueprint; it can simply be clicked again. */
const CHECK_GATE_WAIT_MS = 20_000;

/** Why THIS machine cannot run agy on `login` at all, or null when it can. The
 *  dispatcher's own predicate: where token logins cannot serve, a run could only
 *  fail by construction (macOS agy authenticates via the keychain alone). The
 *  offline suites' GEMINI_CLI_TOKEN_LOGINS=1 lets their stubs answer. */
export function loginUntestable(login: GeminiCliLogin): string | null {
  if (login.token !== null && !tokenLoginsEnabled()) {
    return "Auf diesem Rechner nicht prüfbar — hinzugefügte Logins laufen nur auf dem Server; agy meldet sich auf macOS nur über den Schlüsselbund an.";
  }
  if (login.token === null && process.env.GEMINI_CLI_LOCAL_LOGIN !== "1" && !process.env.GEMINI_CLI_OAUTH_CREDS?.trim()) {
    return geminiCliRelayConfigured()
      ? "Der Server-Login läuft über das Relay — von hier aus nicht prüfbar."
      : "Kein Server-Login eingerichtet (GEMINI_CLI_OAUTH_CREDS fehlt).";
  }
  return null;
}

/**
 * One read-only agy run on `login` for a panel, in the login's own HOME and
 * through its session gate like every spawn, with a bounded wait: "busy" when a
 * generation holds the gate past `waitMs` — the queued slot then turns into a
 * no-op instead of spawning later for nobody. Rejects when the run itself throws.
 */
export async function underLoginGate<T>(login: GeminiCliLogin, run: (home: string) => Promise<T>, waitMs = CHECK_GATE_WAIT_MS): Promise<T | null | "busy"> {
  let abandoned = false;
  const probe = withAgySessionGate(login.token === null ? BUILTIN_LOGIN_ID : login.id, async () => {
    if (abandoned) return null;
    let home: CliHome | null = null;
    try {
      home = await createCliHome(login.token === null ? undefined : login);
      return await run(home.path);
    } finally {
      if (home?.ephemeral) fs.rm(home.path, { recursive: true, force: true }).catch(() => {});
    }
  });
  // A slot that fails after the wait gave up must not surface as an unhandled rejection.
  probe.catch(() => {});
  let timer: NodeJS.Timeout | undefined;
  const waited = new Promise<"busy">((resolve) => { timer = setTimeout(() => resolve("busy"), waitMs); });
  try {
    const out = await Promise.race([probe, waited]);
    if (out === "busy") abandoned = true;
    return out;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Settings › „KI“'s "Prüfen": does this login AUTHENTICATE? One `agy models` — a
 * catalogue fetch that needs a login but opens no conversation, so a bad token
 * fails it in about a second and a good one costs no quota. It proves the
 * login, not every model on it: listed is not servable (see demotedBases).
 * Through underLoginGate: a generation holding the login past CHECK_GATE_WAIT_MS
 * makes it `busy`.
 */
export async function checkGeminiCliLogin(login: GeminiCliLogin): Promise<GeminiCliLoginCheck> {
  const untestable = loginUntestable(login);
  if (untestable) return { ok: false, untestable: true, detail: untestable };
  try {
    const out = await underLoginGate(login, runAgyModels);
    if (out === "busy") {
      return { ok: false, busy: true, detail: "Gerade läuft eine Abo-Generierung — die Prüfung wartet nicht darauf. Gleich nochmal versuchen." };
    }
    if (!out) return { ok: false, detail: "Prüfung abgebrochen." };
    if (out.code === null) return { ok: false, detail: "agy ließ sich nicht starten oder hing länger als 30 s." };
    if (out.code !== 0) {
      const reason = lastReasonLine(out.stderr) || lastReasonLine(out.stdout) || `agy models endete mit Code ${out.code}`;
      return { ok: false, detail: `Anmeldung fehlgeschlagen: ${reason.slice(0, 240)}` };
    }
    const newest = [newestBaseFor(catalogueIds(out.stdout), "flash"), newestBaseFor(catalogueIds(out.stdout), "pro")].filter(Boolean);
    return {
      ok: true,
      detail: newest.length ? `Angemeldet — neueste Modelle: ${newest.join(", ")}` : "Angemeldet, aber agy listet keine Gemini-Modelle.",
    };
  } catch (err) {
    return { ok: false, detail: `Prüfung fehlgeschlagen: ${(err instanceof Error ? err.message : String(err)).slice(0, 240)}` };
  }
}

// ── Settings › „KI“: the catalogue and a model's test call ─────────────────────

/** What one floating id (gemini-cli-models.ts › GEMINI_CLI_MODELS) runs as on the login that answered. */
export interface FloatingModelNow {
  id: string;
  label: string;
  /** „gemini-3.8-flash · high“, or null: the list holds no model of that tier any more. */
  runs: string | null;
}

export interface GeminiCliCatalogueRead {
  ok: boolean;
  /** Every model the answering login lists — Gemini and the other vendors alike — with its levels. */
  models: AboModelPick[];
  floating: FloatingModelNow[];
  /** The Google account whose list this is. */
  login: string | null;
  /** Why not, per login tried; empty when ok. */
  detail: string;
  /** Every login that could have answered was serving a generation. */
  busy?: boolean;
}

/** How long the catalogue read queues per login: a list he taps for, behind at most one short call. */
const CATALOGUE_GATE_WAIT_MS = 10_000;

/**
 * Settings › „KI“ › „Liste lesen“: Antigravity's model list as the first of `logins` that answers gives it —
 * one `agy models` (no conversation, no quota), through that login's gate like every spawn. A login that is busy,
 * signed out or not testable here hands on to the next; all of them failing names each reason.
 */
export async function readGeminiCliCatalogue(logins: readonly GeminiCliLogin[]): Promise<GeminiCliCatalogueRead> {
  const reasons: string[] = [];
  let busy = 0;
  for (const login of logins) {
    const untestable = loginUntestable(login);
    if (untestable) {
      reasons.push(`${login.email}: ${untestable}`);
      continue;
    }
    let out: Awaited<ReturnType<typeof runAgyModels>> | null | "busy";
    try {
      out = await underLoginGate(login, runAgyModels, CATALOGUE_GATE_WAIT_MS);
    } catch (err) {
      reasons.push(`${login.email}: ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}`);
      continue;
    }
    if (out === "busy") {
      busy++;
      reasons.push(`${login.email}: gerade läuft eine Abo-Generierung`);
      continue;
    }
    const models = out && out.code === 0 ? catalogueModels(catalogueEntries(out.stdout)) : [];
    if (!out || !models.length) {
      const why = !out || out.code === null ? "agy ließ sich nicht starten oder hing länger als 30 s"
        : out.code !== 0 ? lastReasonLine(out.stderr) || lastReasonLine(out.stdout) || `agy models endete mit Code ${out.code}`
        : "agy listet keine Modelle";
      reasons.push(`${login.email}: ${why.slice(0, 200)}`);
      continue;
    }
    const ids = catalogueIds(out.stdout);
    const floating = GEMINI_CLI_MODELS.map((m) => {
      const { effort } = geminiCliModelSpec(m.id);
      const base = newestBaseFor(ids, geminiCliTier(m.id), effort);
      return { id: m.id, label: m.label, runs: base ? `${base} · ${effort}` : null };
    });
    return { ok: true, models, floating, login: login.email, detail: "" };
  }
  return {
    ok: false, models: [], floating: [], login: null,
    detail: reasons.length ? reasons.join(" · ") : "Diesem Konto steht kein Gemini-Abo-Login zur Verfügung.",
    ...(busy > 0 && busy === reasons.length ? { busy: true } : {}),
  };
}

export interface GeminiCliModelTest {
  ok: boolean;
  /** The model's reply (its first 200 characters), or why it did not answer. */
  detail: string;
  seconds: number;
  /** What agy served and on which Google account, when it answered. */
  served?: string;
  login?: string | null;
  /** The call never started: its login was serving a generation for the whole wait. */
  busy?: boolean;
}

/** How long a test call may queue for its login before it is dropped unspawned. */
const TEST_START_WAIT_MS = 45_000;
/** agy's own limit for the test's one short answer. */
const TEST_TIMEOUT_MIN = 2;
const TEST_PROMPT = "Antworte mit genau einem kurzen Satz: Nenne deinen Modellnamen und deine Version.";

/**
 * Settings › „KI“ › „Testen“: one short call on `model` for the account `userId` (its login pool, its
 * rotation) — the proof a list cannot give, because listed is not servable (demotedBases). It spends a few tokens of
 * that model's Abo quota and nothing else: no API fallback, no metering, no ladder for a catalogue pick. A call that
 * would still be queued after TEST_START_WAIT_MS is cancelled at the gate, before agy is spawned.
 */
export async function testGeminiCliModel(model: string, userId: string): Promise<GeminiCliModelTest> {
  const started = Date.now();
  const seconds = () => Math.round((Date.now() - started) / 100) / 10;
  let running = false;
  try {
    const res = await geminiCliGenerate(model, { systemInstruction: "", prompt: TEST_PROMPT, attachments: [] }, async () => {
      // Checked as the call takes its gate slot (geminiCliSpawn): one that waited too long ends here.
      if (!running && Date.now() - started > TEST_START_WAIT_MS) throw new PipelineCancelledError();
      running = true;
    }, { userId, timeoutMin: TEST_TIMEOUT_MIN });
    return { ok: true, detail: res.text.trim().replace(/\s+/g, " ").slice(0, 200), seconds: seconds(), served: res.servedModel, login: res.login ?? null };
  } catch (err) {
    if (err instanceof PipelineCancelledError) {
      return { ok: false, busy: true, seconds: seconds(), detail: "Gerade laufen Abo-Generierungen — der Test wartet nicht länger darauf. Später nochmal versuchen." };
    }
    return { ok: false, seconds: seconds(), detail: (err instanceof Error ? err.message : String(err)).slice(0, 400) };
  }
}
