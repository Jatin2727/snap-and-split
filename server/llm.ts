// One small interface over whichever LLM key is configured: Gemini, Claude, or none (demo mode).
// Every call is logged to CREDITS_LOG.md through server/usage.ts.

import { AsyncLocalStorage } from "node:async_hooks";
import type { ToolDef } from "../shared/tools.ts";
import { callModel } from "./anthropic.ts";
import { logUsage } from "./usage.ts";

export type Provider = "gemini" | "claude" | "demo";
export interface FnCall { name: string; args: Record<string, unknown> }

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const geminiKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";

/** Run a request in demo mode even though a key is configured (a guest on a public server). */
export const demoScope = new AsyncLocalStorage<boolean>();

/** Which model is configured on this server, ignoring who is asking. */
export function configuredProvider(): Provider { return demoScope.run(false, provider); }

export function provider(): Provider {
  if (demoScope.getStore()) return "demo";
  const want = (process.env.LLM_PROVIDER || "").toLowerCase();
  const hasClaude = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  if (want === "claude" && hasClaude) return "claude";
  if (want === "gemini" && geminiKey()) return "gemini";
  if (geminiKey()) return "gemini";
  if (hasClaude) return "claude";
  return "demo";
}

export class LlmError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

/* ----------------------------- Gemini (REST) ----------------------------- */

interface GeminiPart { text?: string; functionCall?: { name: string; args?: Record<string, unknown> }; inlineData?: { mimeType: string; data: string } }

interface GeminiResponse {
  error?: { message?: string };
  promptFeedback?: { blockReason?: string };
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number };
}

const RETRY_STATUS = new Set([429, 500, 503]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One generateContent call. The key travels in a header, never in the URL, so it cannot end up in logs. */
async function geminiOnce(body: Record<string, unknown>): Promise<{ res: Response; json: GeminiResponse }> {
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": geminiKey() },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(Number(process.env.LLM_TIMEOUT_MS) || 60_000),
    });
  } catch (e) {
    if ((e as Error)?.name === "TimeoutError") throw new LlmError("The AI took too long to answer. Try again.", 504);
    throw new LlmError("Could not reach the AI service. Check your internet connection.", 503);
  }
  return { res, json: (await res.json().catch(() => ({}))) as GeminiResponse };
}

async function gemini(feature: string, body: Record<string, unknown>, note?: string): Promise<GeminiPart[]> {
  const started = Date.now();
  const request = { ...body, generationConfig: { temperature: 0, ...(body.generationConfig as object | undefined) } };
  let { res, json } = await geminiOnce(request);
  // One retry for transient failures and for the model emitting a function call the API could not parse.
  const malformed = () => res.ok && json.candidates?.[0]?.finishReason === "MALFORMED_FUNCTION_CALL";
  if (RETRY_STATUS.has(res.status) || malformed()) {
    if (malformed()) logGeminiUsage(feature, json, Date.now() - started, "malformed function call, retried");
    await sleep(Number(process.env.LLM_RETRY_MS ?? 1200));
    ({ res, json } = await geminiOnce(request));
  }
  if (!res.ok) {
    const msg = json.error?.message || res.statusText;
    if (res.status === 429) throw new LlmError("The AI is busy or out of quota. Wait a few seconds and try again.", 429);
    if (res.status === 400 && /api key/i.test(msg)) throw new LlmError("The Gemini API key is invalid. Check GEMINI_API_KEY in .env.", 401);
    if (res.status === 404) throw new LlmError(`The Gemini model "${GEMINI_MODEL}" is not available for this key. Set GEMINI_MODEL in .env to a current model (for example gemini-3.5-flash-lite). Details: ${msg}`, 502);
    if (res.status === 401 || res.status === 403) throw new LlmError("The Gemini API key is missing or not allowed. Check GEMINI_API_KEY in .env.", 401);
    throw new LlmError(`AI error (${res.status}): ${msg}`, res.status);
  }
  logGeminiUsage(feature, json, Date.now() - started, note);
  const cand = json.candidates?.[0];
  if (!cand?.content?.parts?.length) {
    const why = cand?.finishReason ?? json.promptFeedback?.blockReason ?? "no candidate";
    if (why === "MAX_TOKENS") throw new LlmError("The receipt was too long to read in one go. Photograph it in two parts.");
    if (/SAFETY|BLOCK|PROHIBITED|RECITATION/.test(why)) throw new LlmError("The AI declined to process this. Try a clearer photo or different wording.", 400);
    throw new LlmError(`The AI returned nothing (${why}). Try again.`);
  }
  return cand.content.parts;
}

function logGeminiUsage(feature: string, json: GeminiResponse, ms: number, note?: string) {
  const u = json.usageMetadata;
  if (!u) return;
  logUsage(feature, GEMINI_MODEL, {
    input_tokens: (u.promptTokenCount ?? 0) - (u.cachedContentTokenCount ?? 0),
    cache_read_input_tokens: u.cachedContentTokenCount ?? 0,
    output_tokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
  }, ms, note);
}

/**
 * Gemini function declarations accept an OpenAPI-style subset of JSON Schema. Keep only the keywords it
 * documents, and turn `type: ["x", "null"]` into `nullable`, so a schema edit elsewhere cannot break the call.
 */
const GEMINI_KEYS = new Set(["type", "description", "enum", "format", "nullable", "properties", "required", "items", "minItems", "maxItems", "minimum", "maximum"]);
export function toGeminiSchema(schema: unknown): unknown {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return schema;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema as Record<string, unknown>)) {
    if (!GEMINI_KEYS.has(k)) continue;
    if (k === "type" && Array.isArray(v)) {
      const real = v.filter((t) => t !== "null");
      out.type = real[0] ?? "string";
      if (real.length !== v.length) out.nullable = true;
    } else if (k === "properties" && v && typeof v === "object") {
      out.properties = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([name, s]) => [name, toGeminiSchema(s)]));
    } else if (k === "items") out.items = toGeminiSchema(v);
    else if (k === "enum" && Array.isArray(v)) out.enum = [...v];
    else out[k] = v;
  }
  return out;
}

const toGeminiTool = (t: ToolDef) => ({
  name: t.name,
  description: t.description,
  ...(Object.keys(t.input_schema.properties).length ? { parameters: toGeminiSchema(t.input_schema) } : {}),
});

/* ----------------------------- public API ----------------------------- */

/** Vision: read an image and return the arguments of one forced function call. */
export async function visionExtract(feature: string, system: string, tool: ToolDef, imageBase64: string, mediaType: string, prompt: string): Promise<unknown> {
  if (provider() === "gemini") {
    const parts = await gemini(feature, {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: mediaType, data: imageBase64 } }, { text: prompt }] }],
      tools: [{ functionDeclarations: [toGeminiTool(tool)] }],
      toolConfig: { functionCallingConfig: { mode: "ANY", allowedFunctionNames: [tool.name] } },
    });
    const call = parts.find((p) => p.functionCall)?.functionCall;
    if (!call) throw new LlmError(parts.map((p) => p.text ?? "").join(" ").trim() || "The AI could not read this image.");
    return call.args ?? {};
  }
  const message = await callModel(feature, {
    max_tokens: 16000,
    output_config: { effort: "medium" },
    system,
    tools: [tool],
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: mediaType as "image/jpeg", data: imageBase64 } },
        { type: "text", text: prompt },
      ],
    }],
  });
  if (message.stop_reason === "refusal") throw new LlmError("The AI declined to read this image.");
  if (message.stop_reason === "max_tokens") throw new LlmError("The receipt was too long to read in one go. Photograph it in two parts.");
  const use = message.content.find((b) => b.type === "tool_use");
  if (!use || use.type !== "tool_use") {
    throw new LlmError(message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(" ").trim() || "The AI could not read this image.");
  }
  return use.input;
}

/** One call: the model picks which defined functions to run for an instruction. */
export async function planCalls(feature: string, system: string, user: string, tools: ToolDef[]): Promise<{ calls: FnCall[]; text: string }> {
  if (provider() === "gemini") {
    const parts = await gemini(feature, {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      tools: [{ functionDeclarations: tools.map(toGeminiTool) }],
      toolConfig: { functionCallingConfig: { mode: "AUTO" } },
    });
    return {
      calls: parts.flatMap((p) => (p.functionCall ? [{ name: p.functionCall.name, args: p.functionCall.args ?? {} }] : [])),
      text: parts.map((p) => p.text ?? "").join("").trim(),
    };
  }
  const message = await callModel(feature, {
    max_tokens: 8000,
    output_config: { effort: "low" },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    tools,
    messages: [{ role: "user", content: user }],
  });
  if (message.stop_reason === "refusal") throw new LlmError("The AI declined that request. Try rephrasing who had what.", 400);
  return {
    calls: message.content.flatMap((b) => (b.type === "tool_use" ? [{ name: b.name, args: (b.input ?? {}) as Record<string, unknown> }] : [])),
    text: message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim(),
  };
}

/** Plain text answer (used by Insights). */
export async function answer(feature: string, system: string, user: string): Promise<string> {
  if (provider() === "gemini") {
    const parts = await gemini(feature, { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }] });
    return parts.map((p) => p.text ?? "").join("").trim();
  }
  const message = await callModel(feature, { max_tokens: 4000, output_config: { effort: "low" }, system, messages: [{ role: "user", content: user }] });
  return message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
}
