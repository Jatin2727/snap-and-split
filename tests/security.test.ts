// Public-deployment protection, tested against the real Express app in production mode.
// Google's API is replaced by a stub, so this runs offline and spends nothing.
import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "snapsplit-sec-"));
const CODE = "test-beta-code-123";
const KEY = "test-key-not-real-0123456789";
Object.assign(process.env, {
  SS_NO_LISTEN: "1", NODE_ENV: "production", BETA_ACCESS_CODE: CODE, GEMINI_API_KEY: KEY, GOOGLE_API_KEY: "", LLM_PROVIDER: "",
  ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "", LLM_RETRY_MS: "0", DATA_DIR: TMP, USAGE_DIR: TMP, RENDER: "", TRUST_PROXY_HOPS: "",
});

const { app } = await import("../server/index.ts");
const { resetLimits } = await import("../server/security.ts");
const { demoReceipt } = await import("../server/parse.ts");

// Stub only calls to Google; requests to our own server pass through.
const realFetch = globalThis.fetch;
let googleCalls = 0;
const fnCall = { candidates: [{ content: { parts: [{ functionCall: { name: "set_payer", args: { person: "Priya" } } }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } };
globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
  if (!String(url).includes("googleapis.com")) return realFetch(url as string, init);
  googleCalls++;
  return new Response(JSON.stringify(fnCall), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

const server = app.listen(0);
const B = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); globalThis.fetch = realFetch; fs.rmSync(TMP, { recursive: true, force: true }); });
const setEnv = (o: Record<string, string>) => Object.assign(process.env, o);
beforeEach(() => { resetLimits(); googleCalls = 0; setEnv({ BETA_ACCESS_CODE: CODE, GEMINI_API_KEY: KEY, AI_DAILY_CAP: "", AI_RATE_PER_IP: "", AI_RATE_PER_SESSION: "", API_RATE_PER_MIN: "", ACCESS_MAX_FAILS: "" }); });

const state = () => ({ receipt: demoReceipt(), people: [{ id: "p1", name: "Jatin", isMe: true }, { id: "p2", name: "Priya", isMe: false }], assignments: {}, payerId: null, extrasMode: "proportional" });
const call = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await realFetch(B + url, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text, headers: res.headers };
};
const unlock = async () => {
  const r = await call("POST", "/api/access", { code: CODE });
  assert.equal(r.status, 200);
  return { cookie: r.headers.get("set-cookie")!.split(";")[0], raw: r.headers.get("set-cookie")! };
};
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]).toString("base64");

test("guests get demo mode and never reach the model", async () => {
  const h = await call("GET", "/api/health");
  assert.deepEqual(h.json, { ok: true, provider: "demo", beta: { required: true, granted: false, available: true } });
  const a = await call("POST", "/api/assistant", { state: state(), text: "Priya paid the bill", history: [] });
  assert.equal(a.status, 200);
  assert.equal(a.json.provider, "demo");
  const p = await call("POST", "/api/parse-receipt", { image: JPEG, mediaType: "image/jpeg" });
  assert.equal(p.status, 200);
  assert.equal(p.json.demo, true);
  const sample = await call("POST", "/api/parse-receipt", { image: null });
  assert.equal(sample.json.demo, true);
  assert.equal(googleCalls, 0);
});

test("the access code is checked on the server and granted through a protected cookie", async () => {
  assert.equal((await call("POST", "/api/access", {})).status, 400);
  const wrong = await call("POST", "/api/access", { code: "nope-nope-nope" });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.headers.get("set-cookie"), null);
  const { cookie, raw } = await unlock();
  assert.match(raw, /HttpOnly/); assert.match(raw, /SameSite=Strict/); assert.match(raw, /Secure/); assert.match(raw, /Max-Age=\d+/);
  assert.ok(!raw.includes(CODE), "the cookie does not contain the code");
  const h = await call("GET", "/api/health", undefined, { cookie });
  assert.equal(h.json.provider, "gemini");
  assert.equal(h.json.beta.granted, true);
  const a = await call("POST", "/api/assistant", { state: state(), text: "Priya paid the bill", history: [] }, { cookie });
  assert.equal(a.status, 200);
  assert.equal(a.json.provider, "gemini");
  assert.equal(googleCalls, 1);
  // Forged, tampered and logged-out cookies are guests again.
  for (const bad of ["ss_access=v1.9999999999999.abc.forged", cookie.slice(0, -3) + "AAA", cookie.replace(/v1\.\d+/, "v1.9999999999999")]) {
    assert.equal((await call("GET", "/api/health", undefined, { cookie: bad })).json.provider, "demo");
  }
  const out = await call("DELETE", "/api/access", undefined, { cookie });
  assert.match(out.headers.get("set-cookie")!, /Max-Age=0/);
  // Changing the code cancels every grant already handed out.
  setEnv({ BETA_ACCESS_CODE: "a-different-code-456" });
  assert.equal((await call("GET", "/api/health", undefined, { cookie })).json.provider, "demo");
});

test("wrong codes are locked out after a few tries", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await call("POST", "/api/access", { code: `guess-number-${i}` })).status, 401);
  const locked = await call("POST", "/api/access", { code: CODE });
  assert.equal(locked.status, 429, "even the right code is refused while locked");
  assert.ok(Number(locked.headers.get("retry-after")) > 0);
});

test("no code or a weak code on a public server means demo for everyone", async () => {
  for (const weak of ["", "short"]) {
    setEnv({ BETA_ACCESS_CODE: weak });
    assert.equal((await call("POST", "/api/access", { code: weak || "anything" })).status, 503);
    const h = await call("GET", "/api/health");
    assert.equal(h.json.provider, "demo");
    assert.equal((await call("POST", "/api/assistant", { state: state(), text: "Priya paid", history: [] })).json.provider, "demo");
  }
  assert.equal(googleCalls, 0);
});

test("live AI is limited per visitor, per device and per day", async () => {
  const { cookie } = await unlock();
  const ask = () => call("POST", "/api/assistant", { state: state(), text: "Priya paid the bill", history: [] }, { cookie });
  setEnv({ AI_RATE_PER_IP: "2" });
  assert.equal((await ask()).status, 200); assert.equal((await ask()).status, 200);
  const third = await ask();
  assert.equal(third.status, 429); assert.ok(third.headers.get("retry-after"));
  assert.equal(googleCalls, 2, "a refused request never reaches the model");

  resetLimits(); setEnv({ AI_RATE_PER_IP: "", AI_RATE_PER_SESSION: "1" });
  assert.equal((await ask()).status, 200); assert.equal((await ask()).status, 429);
  const other = await unlock(); // a second device has its own allowance
  assert.equal((await call("POST", "/api/assistant", { state: state(), text: "Priya paid", history: [] }, { cookie: other.cookie })).status, 200);

  resetLimits(); setEnv({ AI_RATE_PER_SESSION: "", AI_DAILY_CAP: "1" });
  assert.equal((await ask()).status, 200);
  const capped = await ask();
  assert.equal(capped.status, 429); assert.match(capped.json.error, /Today's live AI limit/);
  // Demo mode is unaffected by the cap.
  assert.equal((await call("POST", "/api/assistant", { state: state(), text: "Priya paid", history: [] })).status, 200);
});

test("the API as a whole is rate limited per visitor", async () => {
  setEnv({ API_RATE_PER_MIN: "3" });
  for (let i = 0; i < 3; i++) assert.equal((await call("POST", "/api/parse-receipt", { image: null })).status, 200);
  assert.equal((await call("POST", "/api/parse-receipt", { image: null })).status, 429);
  assert.equal((await call("GET", "/api/health")).status, 200, "the health check is never limited");
});

test("shared bills, notes and usage are closed to guests", async () => {
  for (const [m, u, b] of [["POST", "/api/bills", { state: state() }], ["GET", "/api/notes"], ["POST", "/api/notes", { text: "x" }], ["DELETE", "/api/notes/n1"], ["POST", "/api/insights", { question: "total?" }], ["GET", "/api/usage"]] as const) {
    assert.equal((await call(m, u, b)).status, 403, `${m} ${u}`);
  }
  const { cookie } = await unlock();
  assert.equal((await call("GET", "/api/usage", undefined, { cookie })).status, 200);
  assert.ok((await call("POST", "/api/bills", { state: state() }, { cookie })).json.id);
});

test("bad requests get the right status codes", async () => {
  const { cookie } = await unlock();
  const img = (image: unknown, mediaType = "image/jpeg") => call("POST", "/api/parse-receipt", { image, mediaType }, { cookie });
  assert.equal((await img(Buffer.from("this is not an image at all, just text padded out to be long enough ........................................").toString("base64"))).status, 400);
  assert.equal((await img("!!!not base64!!!".repeat(20))).status, 400);
  assert.equal((await img(JPEG, "application/pdf")).status, 415);
  assert.equal((await img({ not: "a string" })).status, 400);
  assert.equal((await img("A".repeat(13 * 1024 * 1024))).status, 413);
  assert.equal(googleCalls, 0, "invalid uploads never reach the model");
  assert.equal((await call("POST", "/api/assistant", "{ not json", { cookie })).status, 400);
  assert.equal((await call("POST", "/api/assistant", { state: state(), text: "" }, { cookie })).status, 400);
  assert.equal((await call("POST", "/api/assistant", { state: { receipt: { items: "x" }, people: [] }, text: "hi" }, { cookie })).status, 400);
  assert.equal((await call("POST", "/api/assistant", { state: { ...state(), people: Array.from({ length: 41 }, (_, i) => ({ id: `p${i}`, name: "A" })) }, text: "hi" }, { cookie })).status, 400);
  assert.equal((await call("POST", "/api/assistant", { state: state(), text: "x".repeat(600_000) }, { cookie })).status, 413);
  assert.equal((await call("GET", "/api/nope")).status, 404);
  assert.equal((await call("POST", "/api/assistant", { state: state(), text: "hi" }, { origin: "https://evil.example" })).status, 403);
  assert.equal(googleCalls, 0);
});

test("responses carry security headers and leak no secrets or private files", async () => {
  const h = await call("GET", "/api/health");
  assert.equal(h.headers.get("x-content-type-options"), "nosniff");
  assert.equal(h.headers.get("x-frame-options"), "DENY");
  assert.match(h.headers.get("strict-transport-security") ?? "", /max-age/);
  assert.equal(h.headers.get("cache-control"), "no-store");
  assert.equal(h.headers.get("x-powered-by"), null);
  for (const r of [h, await call("POST", "/api/access", { code: "wrong-wrong" }), await call("GET", "/api/usage")]) {
    assert.ok(!r.text.includes(CODE) && !r.text.includes(KEY));
  }
  for (const p of ["/.env", "/data/store.json", "/logs/ai-usage.jsonl", "/server/index.ts", "/package.json", "/app/../.env", "/app/%2e%2e/.env"]) {
    const r = await call("GET", p);
    assert.ok(!r.text.includes("GEMINI_API_KEY") && !r.text.includes('"bills"') && !r.text.includes('"dependencies"'), `${p} is not served`);
  }
});
