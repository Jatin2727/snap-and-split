// Contract tests for the Gemini integration. The network is replaced by a stub that answers in the
// shape of the generateContent API, so these run offline and spend nothing. They prove our request
// shape, response handling, validation and usage logging; they do NOT prove the live model's accuracy
// (that is what `npm run ai:check` is for).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";

const USAGE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "snapsplit-usage-"));
Object.assign(process.env, { USAGE_DIR, GEMINI_API_KEY: "test-key-not-real", LLM_PROVIDER: "", ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "", LLM_RETRY_MS: "0" });

const { toGeminiSchema, provider } = await import("../server/llm.ts");
const { parseReceipt, demoReceipt, NotAReceiptError } = await import("../server/parse.ts");
const { assistantTurn } = await import("../server/assistant.ts");
const { normalizeItems } = await import("../server/rag.ts");
const { computeSplit } = await import("../shared/split.ts");
const { TOOL_DEFS } = await import("../shared/tools.ts");
import type { SplitState } from "../shared/types.ts";

interface Seen { url: string; headers: Record<string, string>; body: any }
let seen: Seen[] = [];
let queue: { status?: number; json: unknown }[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init: RequestInit) => {
  seen.push({ url: String(url), headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
  const next = queue.shift();
  if (!next) throw new Error("unexpected extra API call");
  return new Response(JSON.stringify(next.json), { status: next.status ?? 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
beforeEach(() => { seen = []; queue = []; });
after(() => { globalThis.fetch = realFetch; fs.rmSync(USAGE_DIR, { recursive: true, force: true }); });

const usage = { promptTokenCount: 1200, candidatesTokenCount: 300, thoughtsTokenCount: 100 };
const calls = (...fc: { name: string; args?: object }[]) => ({ candidates: [{ content: { parts: fc.map((functionCall) => ({ functionCall })) }, finishReason: "STOP" }], usageMetadata: usage });
const IMG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("fake image bytes ".repeat(8))]).toString("base64"); // JPEG header + filler
const rows = () => fs.readFileSync(path.join(USAGE_DIR, "logs", "ai-usage.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));

const state = (): SplitState => ({
  receipt: { ...demoReceipt(), items: normalizeItems(demoReceipt().items).items },
  people: [{ id: "p1", name: "Jatin", isMe: true }, { id: "p2", name: "Priya", isMe: false }, { id: "p3", name: "Arjun", isMe: false }],
  assignments: {}, payerId: null, extrasMode: "proportional",
});

const submitted = {
  is_receipt: true, merchant: "Cafe Mocha", date: "2026-12-01", currency: "INR",
  items: [
    { raw_name: "MARG PZA", name: "Margherita pizza", qty: 1, total: 349, category: "prepared_food", taxable: true, is_discount: false, confidence: 0.95 },
    { raw_name: "2 @ 90 COLD COFFEE", name: "Cold coffee", qty: 2, total: 180, category: "beverages", taxable: true, is_discount: false, confidence: 0.9 },
    { raw_name: "BRWNE", name: "BRWNE", qty: 1, total: "120.00", category: "not-a-category", taxable: true, is_discount: false, confidence: 0.4 },
    { raw_name: "COUPON", name: "Coupon", qty: 1, total: 50, category: "other", taxable: false, is_discount: true, confidence: 0.9 },
  ],
  subtotal: 599, tax: 29.95, tip: 60, service_charge: 0, discount: 0, total: 688.95, notes: ["Third row is smudged."],
};

test("a key switches the provider from demo to Gemini", () => assert.equal(provider(), "gemini"));

test("schemas are reduced to the subset Gemini accepts", () => {
  const out = toGeminiSchema({ type: "object", additionalProperties: false, $schema: "x", properties: { a: { type: ["number", "null"], default: 1 }, b: { type: "array", items: { type: "string", pattern: "^x" } } }, required: ["a"] }) as any;
  assert.deepEqual(out, { type: "object", properties: { a: { type: "number", nullable: true }, b: { type: "array", items: { type: "string" } } }, required: ["a"] });
  const allowed = new Set(["type", "description", "enum", "format", "nullable", "properties", "required", "items", "minItems", "maxItems", "minimum", "maximum"]);
  const walk = (s: any): void => {
    for (const [k, v] of Object.entries(s)) {
      assert.ok(allowed.has(k), `unsupported schema keyword "${k}"`);
      if (k === "properties") Object.values(v as object).forEach(walk);
      if (k === "items") walk(v);
    }
  };
  for (const t of TOOL_DEFS) walk(toGeminiSchema(t.input_schema)); // every assistant function survives conversion
});

test("receipt photo -> one forced function call -> validated receipt in integer paise", async () => {
  queue.push({ json: calls({ name: "submit_receipt", args: submitted }) });
  const out = await parseReceipt(IMG, "image/jpeg");

  const req = seen[0];
  assert.match(req.url, /models\/gemini-[\w.-]+:generateContent$/);
  assert.ok(!req.url.includes("test-key-not-real"), "the key must never be in the URL");
  assert.equal(req.headers["x-goog-api-key"], "test-key-not-real");
  assert.deepEqual(req.body.contents[0].parts[0], { inlineData: { mimeType: "image/jpeg", data: IMG } });
  assert.deepEqual(req.body.toolConfig.functionCallingConfig, { mode: "ANY", allowedFunctionNames: ["submit_receipt"] });
  assert.equal(req.body.generationConfig.temperature, 0);

  const r = out.receipt;
  assert.equal(out.demo, false);
  assert.equal(r.source, "ai");
  assert.deepEqual(r.items.map((i) => i.total), [34900, 18000, 12000, -5000], "prices in paise; discount row forced negative");
  assert.equal(r.items[1].qty, 2);
  assert.notEqual(r.items[2].category, "not-a-category", "a category outside the allowed list is never passed through");
  assert.ok(r.items[2].confidence < 0.6, "unsure row stays flagged for the user");
  assert.deepEqual([r.subtotal, r.tax, r.tip, r.total], [59900, 2995, 6000, 68895]);

  // The deterministic engine, not the model, does the maths: shares add up to the printed total.
  const split = computeSplit({ ...state(), receipt: r });
  assert.equal(split.shares.reduce((a, s) => a + s.total, 0), 68895);
});

test("receipt answers that fail validation are rejected, never guessed", async () => {
  queue.push({ json: calls({ name: "submit_receipt", args: { ...submitted, is_receipt: false, items: [], notes: ["This is a photo of a cat."] } }) });
  await assert.rejects(parseReceipt(IMG, "image/jpeg"), (e: Error) => e instanceof NotAReceiptError && /cat/.test(e.message));
  queue.push({ json: calls({ name: "submit_receipt", args: { ...submitted, items: [{ name: "Tea", total: "twelve" }] } }) });
  await assert.rejects(parseReceipt(IMG, "image/jpeg"), "a non-numeric price is an error, not a zero");
  await assert.rejects(parseReceipt(IMG, "application/pdf"), /Unsupported image type/);
  assert.equal(seen.length, 2, "an unsupported file never reaches the API");
});

test("assistant: one API call, Gemini's function calls run through the same executor", async () => {
  queue.push({ json: calls(
    { name: "assign_item", args: { item_ids: ["i4"], people: ["Priya", "Jatin"], mode: "replace" } },
    { name: "exclude_participant", args: { item_ids: ["i7"], participants: ["Arjun"] } },
  ) });
  const out = await assistantTurn({ state: state(), text: "Priya and I shared the pizza, Arjun skipped dessert", history: [] });
  assert.equal(seen.length, 1);
  const body = seen[0].body;
  assert.equal(body.toolConfig.functionCallingConfig.mode, "AUTO");
  assert.deepEqual(body.tools[0].functionDeclarations.map((f: any) => f.name), TOOL_DEFS.map((t) => t.name));
  assert.match(body.contents[0].parts[0].text, /Frozen margherita pizza/, "the bill is sent as context");
  assert.equal(out.provider, "gemini");
  assert.deepEqual(Object.keys(out.state.assignments.i4).sort(), ["p1", "p2"]);
  assert.ok(!("p3" in out.state.assignments.i7));
  assert.equal(computeSplit(out.state).shares.reduce((a, s) => a + s.total, 0), 159495);
});

test("assistant: bad structured output cannot change the bill", async () => {
  const before = state();
  // A question mixed with changes: only the question is used.
  queue.push({ json: calls({ name: "assign_item", args: { item_ids: ["i3"], people: ["Priya"] } }, { name: "ask_clarification", args: { question: "Rahul isn't on this bill. Should I add them?" } }) });
  const asked = await assistantTurn({ state: before, text: "Rahul had the bread", history: [] });
  assert.deepEqual(asked.state, before);
  assert.deepEqual(asked.clarification!.options, ["Add Rahul", "No, someone else"]);
  // Invented function, invented item id, unknown person: each fails with a reason, state untouched.
  queue.push({ json: calls({ name: "delete_everything" }, { name: "assign_item", args: { item_ids: ["i99"], people: ["Priya"] } }, { name: "set_payer", args: { person: "Zed" } }) });
  const bad = await assistantTurn({ state: before, text: "do something odd", history: [] });
  assert.deepEqual(bad.state, before);
  assert.deepEqual(bad.calls.map((c) => c.ok), [false, false, false]);
  assert.match(bad.reply, /couldn't do this/);
});

test("API failures become clear messages; transient ones are retried once", async () => {
  queue.push({ status: 503, json: { error: { message: "overloaded" } } }, { json: calls({ name: "set_payer", args: { person: "Priya" } }) });
  const ok = await assistantTurn({ state: state(), text: "Priya paid", history: [] });
  assert.equal(ok.state.payerId, "p2");
  assert.equal(seen.length, 2);

  queue.push({ status: 429, json: { error: { message: "quota" } } }, { status: 429, json: { error: { message: "quota" } } });
  await assert.rejects(assistantTurn({ state: state(), text: "Priya paid", history: [] }), /busy or out of quota/);
  queue.push({ status: 400, json: { error: { message: "API key not valid. Please pass a valid API key." } } });
  await assert.rejects(assistantTurn({ state: state(), text: "Priya paid", history: [] }), (e: Error) => /key is invalid/.test(e.message) && !e.message.includes("test-key-not-real"));
  queue.push({ json: { candidates: [{ finishReason: "MAX_TOKENS" }], usageMetadata: usage } });
  await assert.rejects(parseReceipt(IMG, "image/jpeg"), /too long/);
});

test("every successful call is logged with real token counts, and nothing secret", () => {
  const all = rows();
  assert.ok(all.length >= 5);
  const first = all[0];
  assert.equal(first.feature, "receipt_parse");
  assert.equal(first.input, 1200);
  assert.equal(first.output, 400, "thinking tokens are billed as output");
  assert.ok(first.costUsd > 0);
  const disk = fs.readFileSync(path.join(USAGE_DIR, "logs", "ai-usage.jsonl"), "utf8") + fs.readFileSync(path.join(USAGE_DIR, "CREDITS_LOG.md"), "utf8");
  assert.ok(!disk.includes("test-key-not-real"));
});

test("found in live testing: the model may not add a stranger on its own, and [\"\"] means everyone", async () => {
  // Live Gemini answered "Rahul had the bread" with add_participant + assign_item. Code turns that into a question.
  const before = state();
  queue.push({ json: calls({ name: "add_participant", args: { name: "Rahul" } }, { name: "assign_item", args: { item_ids: ["i3"], people: ["Rahul"], mode: "replace" } }) });
  const asked = await assistantTurn({ state: before, text: "Rahul had the bread.", history: [] });
  assert.deepEqual(asked.state, before);
  assert.equal(asked.clarification!.question, "Rahul isn't on this bill. Should I add them?");
  assert.deepEqual(asked.clarification!.options, ["Add Rahul", "No, someone else"]);
  // Once the user says so, the same calls go through.
  queue.push({ json: calls({ name: "add_participant", args: { name: "Rahul" } }, { name: "assign_item", args: { item_ids: ["i3"], people: ["Rahul"], mode: "replace" } }) });
  const added = await assistantTurn({ state: before, text: "Add Rahul", history: [{ role: "user", text: "Rahul had the bread." }, { role: "assistant", text: asked.reply }] });
  assert.equal(added.state.people.length, 4);
  assert.deepEqual(Object.keys(added.state.assignments.i3), [added.state.people[3].id]);
  // Live Gemini sent participants: [""] for "between everyone".
  const narrowed = state(); narrowed.assignments.i4 = { p1: 1, p2: 1 };
  for (const participants of [[""], ["everyone"], []]) {
    queue.push({ json: calls({ name: "split_item_equally", args: { item_ids: ["i4"], participants } }) });
    const out = await assistantTurn({ state: narrowed, text: "Split the pizza equally between everyone", history: [] });
    assert.ok(out.calls[0].ok, JSON.stringify(participants));
    assert.equal(computeSplit(out.state).shares.filter((s) => s.lines.some((l) => l.itemId === "i4")).length, 3);
  }
});
