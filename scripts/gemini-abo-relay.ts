// relay · Gemini-Abo relay server — inert since 2026-08-25, kept to re-provision (docs/llm-providers.md §3)
/**
 * Gemini-Abo RELAY — INERT, kept as the re-provisioning option
 * (docs/llm-providers.md §3). Prod does not call it: it serves the
 * subscription in-container from a Linux-issued token in
 * GEMINI_CLI_OAUTH_CREDS (docs/llm-providers.md §2). Nothing has run this since 2026-08-25.
 *
 * When GEMINI_CLI_RELAY_URL is set, prod's gemini-cli dispatch POSTs
 * {model, payload} here (through a stable HTTPS tunnel, e.g.
 * `tailscale funnel 3005`) and gets the generated text back; every guardrail
 * of the local path applies unchanged because this simply calls
 * geminiCliGenerate — spawn hardening, tool deny-list, private workdirs,
 * timeouts. If this process is down or its host is asleep, prod's fetch fails
 * and the dispatch takes its normal API fallback (or fails, under
 * subscriptionOnly).
 *
 * Auth: shared bearer secret (GEMINI_CLI_RELAY_SECRET, same value on both
 * sides). Binds 127.0.0.1 only — the tunnel is the sole way in.
 *
 * Run:  npx tsx scripts/gemini-abo-relay.ts        (dotenv loads .env)
 * On a Mac, a LaunchAgent of your own keeps it alive at login.
 */
import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { config as loadEnv } from "dotenv";
loadEnv();

// The relay must execute agy LOCALLY — never relay-to-itself, and spawn("agy")
// must resolve even when launchd starts us with a bare PATH.
process.env.GEMINI_CLI_LOCAL_LOGIN = "1";
process.env.PATH = `${process.env.HOME}/.local/bin:${process.env.PATH ?? ""}`;
// .env carries GEMINI_CLI_OAUTH_CREDS for the PROD deploy — on this machine it
// would flip createCliHome onto the ephemeral-HOME path, where macOS agy
// cannot authenticate (keychain is the only working store here). Clear it, and
// the relay URL with it (belt + braces against any future self-loop).
delete process.env.GEMINI_CLI_OAUTH_CREDS;
delete process.env.GEMINI_CLI_RELAY_URL;

const PORT = parseInt(process.env.GEMINI_CLI_RELAY_PORT || "3005", 10);
const SECRET = (process.env.GEMINI_CLI_RELAY_SECRET || "").trim();
/** Attachment sets are capped at ~32 MB base64 upstream; JSON overhead on top. */
const MAX_BODY_BYTES = 48 * 1024 * 1024;

if (!SECRET) {
  console.error("[Relay] GEMINI_CLI_RELAY_SECRET fehlt in .env — ohne Secret kein Start.");
  process.exit(1);
}

function authorized(header: string | undefined): boolean {
  const got = Buffer.from((header || "").replace(/^Bearer\s+/i, "").trim());
  const want = Buffer.from(SECRET);
  return got.length === want.length && timingSafeEqual(got, want);
}

async function main() {
  // Import AFTER the env pinning above — the module reads env at call time,
  // but keeping the order makes the intent unmissable.
  const { geminiCliGenerate } = await import("../src/lib/llm/gemini-cli-agent");

  const server = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method !== "POST" || req.url !== "/generate") {
      res.writeHead(404).end();
      return;
    }
    if (!authorized(req.headers.authorization)) {
      console.warn("[Relay] 401 — falscher/fehlender Bearer");
      res.writeHead(401).end();
      return;
    }

    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        res.writeHead(413).end("payload too large");
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", async () => {
      if (res.writableEnded) return;
      const t0 = Date.now();
      try {
        const { model, payload } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (typeof model !== "string" || !payload || typeof payload.prompt !== "string") {
          res.writeHead(400).end("bad request shape");
          return;
        }
        payload.systemInstruction = typeof payload.systemInstruction === "string" ? payload.systemInstruction : "";
        payload.attachments = Array.isArray(payload.attachments) ? payload.attachments : [];
        const result = await geminiCliGenerate(model, payload);
        const secs = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`[Relay] served ${model} in ${secs}s (${result.inputTokens} in / ${result.outputTokens} out, ${payload.attachments.length} att)`);
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(result));
      } catch (err) {
        // agy's real reason travels back to prod, where it lands in the
        // [GeminiCLI] failure log — one place to debug, not two.
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[Relay] failed after ${((Date.now() - t0) / 1000).toFixed(1)}s: ${msg.slice(0, 300)}`);
        if (!res.writableEnded) res.writeHead(502, { "Content-Type": "text/plain" }).end(msg.slice(0, 300));
      }
    });
  });

  // Generations legitimately run for many minutes — never let the socket
  // idle-close under a working agy.
  server.requestTimeout = 35 * 60_000;
  server.headersTimeout = 60_000;
  server.listen(PORT, "127.0.0.1", () => {
    console.log(`[Relay] Gemini-Abo-Relay bereit auf 127.0.0.1:${PORT} (Tunnel davor schalten, z. B. \`tailscale funnel ${PORT}\`)`);
  });

  // Graceful shutdown. Without it a restart (code update, `launchctl kickstart
  // -k`) severs whatever generation is in flight: prod sees an empty 502 and
  // pays the API for a step that was seconds from finishing — observed live.
  // server.close() stops accepting NEW connections and lets the running ones
  // finish; the process then exits on its own once no handles remain. The
  // LaunchAgent's ExitTimeOut must be generous enough to allow it (see the
  // plist), otherwise launchd SIGKILLs us mid-generation anyway.
  let closing = false;
  for (const sig of ["SIGTERM", "SIGINT"] as const) {
    process.on(sig, () => {
      if (closing) return; // a second signal must not turn into a hard exit
      closing = true;
      console.log(`[Relay] ${sig} — nehme keine neuen Anfragen mehr an, laufende werden zu Ende gefuehrt.`);
      server.close(() => console.log("[Relay] alle Anfragen fertig — Ende."));
    });
  }
}

main();
