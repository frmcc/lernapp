// @suite muse
/**
 * Muse (Meta Model API) provider tests — run with `npm run test:muse`. No network, no DB:
 * `fetch` is replaced by canned Responses-API streams.
 *
 * What this suite exists to pin:
 *   • every Muse call goes out at effort "xhigh" on a Contributor id, streamed, with no
 *     server-side copy (`store: false`) — the owner's choice, invisible in any ledger;
 *   • the request translation (instructions, PDFs, images) and what it refuses — a PDF
 *     over Meta's 100-page read limit must go to Gemini, never be read half;
 *   • the stream parser (UTF-8 split across chunks, terminal events, usage);
 *   • the dispatch contract: any failure returns null so Gemini Pro takes over, a user
 *     stop is rethrown, a transient error is retried exactly once.
 */
import { PDFDocument } from "pdf-lib";
import { MUSE_API_FALLBACK_MODEL, MUSE_EFFORT, MUSE_MODELS, assignedMuseModels, isMuseModel } from "../src/lib/llm/muse-models";
import {
  MUSE_MAX_OUTPUT_TOKENS,
  MUSE_PDF_PAGE_LIMIT,
  MuseApiError,
  museApiKey,
  museGenerate,
  museRequestBody,
  readMuseStream,
  toMusePayload,
  type MusePayload,
} from "../src/lib/llm/muse-api";
import { generateWithMuse } from "../src/lib/llm/muse-dispatch";
import { generateContentWithRetry } from "../src/lib/llm/gemini-retry";
import { MODEL_PRICING } from "../src/lib/billing/metering";
import { PipelineCancelledError } from "../src/lib/jobs/pipeline-cancel";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const caught = async (fn: () => Promise<unknown>): Promise<unknown> => {
  try { await fn(); return null; } catch (e) { return e; }
};

const MODEL = MUSE_MODELS[0].id;

// ── canned Meta responses ───────────────────────────────────────────────────
type Ev = Record<string, unknown> & { type: string };
const USAGE = { input_tokens: 1200, output_tokens: 900, input_tokens_details: { cached_tokens: 200 }, output_tokens_details: { reasoning_tokens: 700 } };
const responseObj = (text: string | null, usage: object = USAGE) => ({
  status: "completed",
  model: MODEL,
  output: text === null ? [] : [{ type: "reasoning", summary: [] }, { type: "message", role: "assistant", content: [{ type: "output_text", text }] }],
  usage,
});
const completed = (text: string | null, usage: object = USAGE): Ev => ({ type: "response.completed", response: responseObj(text, usage) });
const delta = (d: string): Ev => ({ type: "response.output_text.delta", delta: d });

/** An SSE body cut into `chunk`-byte pieces — small enough to split a UTF-8 character. */
function sse(events: Ev[], chunk = 7, eol = "\n"): ReadableStream<Uint8Array> {
  const text = events.map((e) => `event: ${e.type}${eol}data: ${JSON.stringify(e)}${eol}${eol}`).join("");
  const bytes = new TextEncoder().encode(text);
  let i = 0;
  return new ReadableStream({
    pull(c) {
      if (i >= bytes.length) { c.close(); return; }
      c.enqueue(bytes.slice(i, i + chunk));
      i += chunk;
    },
  });
}
const streamResponse = (events: Ev[]) => new Response(sse(events), { status: 200, headers: { "content-type": "text/event-stream" } });
const errorResponse = (status: number, message: string, extra: { param?: string; retryAfter?: string } = {}) =>
  new Response(JSON.stringify({ error: { message, type: "invalid_request_error", param: extra.param ?? null, code: null } }), {
    status,
    headers: { "content-type": "application/json", ...(extra.retryAfter !== undefined ? { "retry-after": extra.retryAfter } : {}) },
  });

type Call = { url: string; headers: Record<string, string>; body: Record<string, unknown> };
/** Replace fetch with a queue of handlers; every call is recorded. */
function mockFetch(handlers: ((init: RequestInit) => Response | Promise<Response>)[]): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), headers: (init?.headers ?? {}) as Record<string, string>, body: JSON.parse(String(init?.body ?? "{}")) });
    const next = handlers.shift();
    if (!next) throw new Error("unexpected fetch");
    return next(init ?? {});
  }) as typeof fetch;
  return calls;
}

async function pdfWithPages(n: number): Promise<string> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < n; i++) doc.addPage([200, 200]);
  return Buffer.from(await doc.save()).toString("base64");
}
const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const statsPrompt = "Berechne Mittelwert und Varianz von 2, 4, 4, 4, 5, 5, 7, 9.";

async function main() {
  delete process.env.META_MODEL_API_KEY;

  console.log("models: Contributor ids, effort xhigh, priced, admin-assigned only");
  {
    check(`MUSE_EFFORT is "xhigh" (the top level Contributor accepts; "max" is Standard-only)`, MUSE_EFFORT === "xhigh", MUSE_EFFORT);
    for (const m of MUSE_MODELS) {
      check(`${m.id} routes to Meta`, isMuseModel(m.id));
      check(`${m.id} is a Contributor id`, m.id.endsWith("-contributor"));
      check(`${m.id} is priced (else it bills at the $4/$18 fallback)`, !!MODEL_PRICING[m.id]);
      check(`${m.id} labels name the effort in both languages`, m.label.includes(MUSE_EFFORT) && m.labelEn.includes(MUSE_EFFORT));
    }
    check("gemini ids do not route to Meta", !isMuseModel("gemini-pro-latest") && !isMuseModel("gemini-cli-flash-latest") && !isMuseModel(null));
    check("the fallback is a priced Gemini API id", !isMuseModel(MUSE_API_FALLBACK_MODEL) && !!MODEL_PRICING[MUSE_API_FALLBACK_MODEL], MUSE_API_FALLBACK_MODEL);
    check("Settings lists no Muse model the account does not hold", assignedMuseModels(["gemini-flash-latest", undefined]).length === 0);
    check("Settings lists the Muse model the admin assigned", assignedMuseModels(["default", MODEL]).map((m) => m.id).join() === MODEL);
  }

  console.log("request translation");
  {
    const pdf3 = await pdfWithPages(3);
    const r = await toMusePayload({
      contents: [{ role: "user", parts: [{ text: statsPrompt }, { inlineData: { data: pdf3, mimeType: "application/pdf;charset=UTF-8" } }, { inlineData: { data: PNG_1PX, mimeType: "image/png" } }] }],
      config: { systemInstruction: "Du bist Statistik-Tutor." },
    });
    check("text + PDF + image is servable", r.ok, r.ok ? "" : r.reason);
    if (r.ok) {
      const parts = r.payload.input[0].content;
      check("system instruction → instructions", r.payload.instructions === "Du bist Statistik-Tutor.");
      check("one user message, parts in order", r.payload.input.length === 1 && r.payload.input[0].role === "user" && parts.map((p) => p.type).join() === "input_text,input_file,input_image", parts.map((p) => p.type).join());
      const file = parts[1] as { filename?: string; file_data?: string };
      check("PDF → input_file data URL (media type without parameters)", file.filename === "material-1.pdf" && file.file_data === `data:application/pdf;base64,${pdf3}`);
      check("PNG → input_image data URL", (parts[2] as { image_url?: string }).image_url === `data:image/png;base64,${PNG_1PX}`);
    }
    const si = await toMusePayload({ contents: [{ role: "user", parts: [{ text: "x" }] }], config: { systemInstruction: { parts: [{ text: "a" }, { text: "b" }] }, temperature: 0.4 } });
    check("Content-shaped system instruction joins its parts; temperature passes", si.ok && si.payload.instructions === "a\nb" && si.payload.temperature === 0.4);
    const turns = await toMusePayload({ contents: [{ role: "user", parts: [{ text: "q" }] }, { role: "model", parts: [{ text: "a" }] }, { role: "user", parts: [{ text: "q2" }] }] });
    check("a model turn → assistant output_text", turns.ok && turns.payload.input[1].role === "assistant" && turns.payload.input[1].content[0].type === "output_text");

    const refused: [string, Parameters<typeof toMusePayload>[0], RegExp][] = [
      ["audio", { contents: [{ role: "user", parts: [{ inlineData: { data: "AAAA", mimeType: "audio/mpeg" } }] }] }, /audio\/mpeg/],
      ["a File-API part", { contents: [{ role: "user", parts: [{ fileData: { fileUri: "https://x", mimeType: "application/pdf" } }] }] }, /File-API/],
      ["an untranslated config field", { contents: [{ role: "user", parts: [{ text: "x" }] }], config: { responseMimeType: "application/json" } }, /responseMimeType/],
      ["an attachment in a model turn", { contents: [{ role: "model", parts: [{ inlineData: { data: PNG_1PX, mimeType: "image/png" } }] }] }, /model turn/],
      ["an empty request", { contents: [] }, /empty/],
    ];
    for (const [what, req, reason] of refused) {
      const res = await toMusePayload(req);
      check(`refuses ${what}`, !res.ok && reason.test(res.reason), res.ok ? "accepted" : res.reason);
    }
    const over = await toMusePayload({ contents: [{ role: "user", parts: [{ inlineData: { data: await pdfWithPages(MUSE_PDF_PAGE_LIMIT + 1), mimeType: "application/pdf" } }] }] });
    check(`refuses a ${MUSE_PDF_PAGE_LIMIT + 1}-page PDF (Meta would read ${MUSE_PDF_PAGE_LIMIT} and drop the rest)`, !over.ok && /101-page/.test(over.reason), over.ok ? "accepted" : over.reason);
    const edge = await toMusePayload({ contents: [{ role: "user", parts: [{ inlineData: { data: await pdfWithPages(MUSE_PDF_PAGE_LIMIT), mimeType: "application/pdf" } }] }] });
    check(`accepts exactly ${MUSE_PDF_PAGE_LIMIT} pages`, edge.ok);
    const opaque = await toMusePayload({ contents: [{ role: "user", parts: [{ inlineData: { data: Buffer.from("no pdf").toString("base64"), mimeType: "application/pdf" } }] }] });
    check("an unparseable PDF is left to Meta (only a KNOWN overlong one is refused)", opaque.ok);
  }

  const payload: MusePayload = { instructions: "Du bist Statistik-Tutor.", input: [{ role: "user", content: [{ type: "input_text", text: statsPrompt }] }] };

  console.log("request body");
  {
    const b = museRequestBody(MODEL, payload);
    check(`reasoning.effort = "${MUSE_EFFORT}"`, (b.reasoning as { effort?: string }).effort === MUSE_EFFORT);
    check("streamed, not stored, output cap at the model maximum", b.stream === true && b.store === false && b.max_output_tokens === MUSE_MAX_OUTPUT_TOKENS);
    check("model, instructions and input carried", b.model === MODEL && b.instructions === payload.instructions && b.input === payload.input);
    check("no instructions field when there are none", !("instructions" in museRequestBody(MODEL, { ...payload, instructions: "" })));
  }

  console.log("stream parsing");
  {
    const text = "Mittelwert 5, Varianz σ² = 4 — Größe über Schätzung.";
    const r = await readMuseStream(sse([delta("ignored"), completed(text)]), MODEL);
    check("the completed output is the text", r.text === text, r.text);
    check("usage mapped (output includes reasoning)", r.inputTokens === 1200 && r.outputTokens === 900 && r.reasoningTokens === 700 && r.cachedTokens === 200);
    check("served model read off the response", r.servedModel === MODEL);
    const byDeltas = await readMuseStream(sse([delta("Mittel"), delta("wert ü"), delta("ber σ²"), completed(null)], 3), MODEL);
    check("deltas split mid-character reassemble", byDeltas.text === "Mittelwert über σ²", byDeltas.text);
    const crlf = await readMuseStream(sse([delta("a"), completed(null)], 5, "\r\n"), MODEL);
    check("CRLF event framing", crlf.text === "a");
    const untyped = new Response(`event: response.completed\ndata: ${JSON.stringify({ response: responseObj("ok") })}\n\n`).body!;
    check("event name taken from the event: line when the JSON has no type", (await readMuseStream(untyped, MODEL)).text === "ok");

    const failing: [string, Ev[], (e: MuseApiError) => boolean][] = [
      ["response.incomplete", [{ type: "response.incomplete", response: { incomplete_details: { reason: "max_output_tokens" } } }], (e) => e.code === "incomplete" && !e.retryable && /max_output_tokens/.test(e.message)],
      ["response.failed (server)", [{ type: "response.failed", response: { error: { code: "server_error", message: "boom" } } }], (e) => e.retryable],
      ["response.failed (policy)", [{ type: "response.failed", response: { error: { code: "content_policy_violation", message: "no" } } }], (e) => !e.retryable],
      ["an error event", [{ type: "error", code: "server_shutting_down", message: "bye" }], (e) => e.retryable && /bye/.test(e.message)],
      ["a stream without a terminal event", [delta("half")], (e) => e.code === "truncated" && e.retryable],
      ["an empty completion", [completed("  ")], (e) => e.code === "empty"],
    ];
    for (const [what, events, ok] of failing) {
      const e = await caught(() => readMuseStream(sse(events), MODEL));
      check(`${what} throws`, e instanceof MuseApiError && ok(e), e instanceof Error ? e.message : String(e));
    }
  }

  console.log("the call");
  {
    check("no key → no call", (await caught(() => museGenerate(MODEL, payload))) instanceof MuseApiError && museApiKey() === "");
    process.env.META_MODEL_API_KEY = "test-key";
    let calls = mockFetch([() => streamResponse([completed("ok")])]);
    const r = await museGenerate(MODEL, payload);
    check("POST /v1/responses with the bearer key", calls.length === 1 && calls[0].url.endsWith("/v1/responses") && calls[0].headers.Authorization === "Bearer test-key");
    check("the body carries the pinned effort", (calls[0].body.reasoning as { effort?: string }).effort === MUSE_EFFORT && r.text === "ok");

    process.env.META_MODEL_API_KEY = `b64:${Buffer.from("LLM|123|test").toString("base64")}`;
    calls = mockFetch([() => streamResponse([completed("ok")])]);
    await museGenerate(MODEL, payload);
    check("a b64: key (deploy-gcp.sh's form) is decoded", calls[0].headers.Authorization === "Bearer LLM|123|test", calls[0].headers.Authorization);
    process.env.META_MODEL_API_KEY = "test-key";

    mockFetch([() => errorResponse(401, "Invalid API key")]);
    let e = await caught(() => museGenerate(MODEL, payload));
    check("401 → not retryable, envelope message kept", e instanceof MuseApiError && e.status === 401 && !e.retryable && /Invalid API key/.test(e.message));
    mockFetch([() => errorResponse(429, "slow down", { retryAfter: "3" })]);
    e = await caught(() => museGenerate(MODEL, payload));
    check("429 → retryable with Retry-After", e instanceof MuseApiError && e.retryable && e.retryAfterMs === 3000);
    mockFetch([() => { throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } }); }]);
    e = await caught(() => museGenerate(MODEL, payload));
    check("a dropped connection → retryable network error", e instanceof MuseApiError && e.code === "network" && e.retryable && /ECONNRESET/.test(e.message));
    mockFetch([() => new Response(JSON.stringify(responseObj("json")), { status: 200, headers: { "content-type": "application/json" } })]);
    check("a JSON body instead of SSE is read as the finished response", (await museGenerate(MODEL, payload)).text === "json");
    mockFetch([(init) => new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))))]);
    e = await caught(() => museGenerate(MODEL, payload, { timeoutMs: 50 }));
    check("the deadline aborts a hung call", e instanceof MuseApiError && e.code === "timeout", e instanceof Error ? e.message : String(e));

    // Last in this block: the dropped field stays dropped for the rest of the process.
    calls = mockFetch([() => errorResponse(400, "max_output_tokens must be <= 65536", { param: "max_output_tokens" }), () => streamResponse([completed("ok")]), () => streamResponse([completed("ok")])]);
    await museGenerate(MODEL, payload);
    await museGenerate(MODEL, payload);
    check("a 400 naming an optional field re-sends once without it", calls.length === 3 && "max_output_tokens" in calls[0].body && !("max_output_tokens" in calls[1].body));
    check("…and the field stays off afterwards", !("max_output_tokens" in calls[2].body) && (calls[2].body.reasoning as { effort?: string }).effort === MUSE_EFFORT);
  }

  const req = { contents: [{ role: "user", parts: [{ text: statsPrompt }] }], config: { systemInstruction: "Du bist Statistik-Tutor." } };
  const dispatch = (progress: string[], extra: Partial<Parameters<typeof generateWithMuse>[0]> = {}) =>
    generateWithMuse({ modelName: MODEL, request: req, progressCallback: (m) => progress.push(m), stepLabel: "Blueprint", ...extra });

  console.log("dispatch: served, retried once, or handed to Gemini");
  {
    delete process.env.META_MODEL_API_KEY;
    let progress: string[] = [];
    check("no key → null (Gemini takes over)", (await dispatch(progress)) === null && progress.some((m) => /Muse ist nicht eingerichtet — Gemini übernimmt \(Blueprint\)/.test(m)), progress.join(" | "));
    progress = [];
    await dispatch(progress, { language: "english" });
    check("…said in the run's language", progress.some((m) => /Muse is not set up — Gemini takes over/.test(m)), progress.join(" | "));

    process.env.META_MODEL_API_KEY = "test-key";
    let calls = mockFetch([]);
    progress = [];
    const audio = await generateWithMuse({ modelName: MODEL, request: { contents: [{ role: "user", parts: [{ inlineData: { data: "AAAA", mimeType: "audio/wav" } }] }] }, progressCallback: (m) => progress.push(m), stepLabel: "Blueprint" });
    check("an unservable request → null without a call", audio === null && calls.length === 0);

    calls = mockFetch([() => streamResponse([completed("Varianz 4")])]);
    progress = [];
    const ok = await dispatch(progress);
    const usage = (ok as unknown as { usageMetadata?: Record<string, number> } | null)?.usageMetadata;
    check("served: the text", ok?.text === "Varianz 4");
    check("served: Gemini-shaped usage (thoughts apart)", usage?.promptTokenCount === 1200 && usage?.thoughtsTokenCount === 700 && usage?.candidatesTokenCount === 200);
    check("served: the progress line names model and effort", progress.some((m) => m.includes(MUSE_MODELS[0].label) && m.includes("Blueprint")), progress.join(" | "));

    calls = mockFetch([() => errorResponse(401, "Invalid API key")]);
    check("a hard error → null after ONE call", (await dispatch([])) === null && calls.length === 1);
    calls = mockFetch([() => errorResponse(503, "overloaded", { retryAfter: "0" }), () => streamResponse([completed("zweiter Versuch")])]);
    progress = [];
    const second = await dispatch(progress);
    check("a transient error is retried once", second?.text === "zweiter Versuch" && calls.length === 2 && progress.some((m) => /neuer Versuch/.test(m)));
    calls = mockFetch([() => errorResponse(503, "overloaded", { retryAfter: "0" }), () => errorResponse(503, "overloaded", { retryAfter: "0" })]);
    check("…and only once", (await dispatch([])) === null && calls.length === 2);

    calls = mockFetch([]);
    const stop = await caught(() => dispatch([], { throwIfCancelled: async () => { throw new PipelineCancelledError(); } }));
    check("a user stop is rethrown, not turned into a fallback", stop instanceof PipelineCancelledError && calls.length === 0);
  }

  console.log("generateContentWithRetry: the fallback lands on Gemini Pro");
  {
    const seen: string[] = [];
    const ai = { models: { generateContent: async (args: { model: string }) => { seen.push(args.model); return { text: "Gemini", usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }; } } };
    delete process.env.META_MODEL_API_KEY;
    const viaGemini = await generateContentWithRetry(ai as never, MODEL, req as never, () => {}, "Blueprint");
    check(`no key → ${MUSE_API_FALLBACK_MODEL}`, viaGemini.text === "Gemini" && seen.join() === MUSE_API_FALLBACK_MODEL, seen.join());
    process.env.META_MODEL_API_KEY = "test-key";
    mockFetch([() => streamResponse([completed("Muse")])]);
    seen.length = 0;
    const viaMuse = await generateContentWithRetry(ai as never, MODEL, req as never, () => {}, "Blueprint");
    check("key set → served by Muse, Gemini never called", viaMuse.text === "Muse" && seen.length === 0);
    delete process.env.META_MODEL_API_KEY;
  }

  console.log(failures ? `\n${failures} FAILED` : "\nall passed");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
