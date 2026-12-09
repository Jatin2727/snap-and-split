// One small interface over whichever LLM key is configured: Gemini, Claude, or none (demo mode).
// Every call is logged to CREDITS_LOG.md through server/usage.ts.

import type { ToolDef } from "../shared/tools.ts";
import { callModel } from "./anthropic.ts";
import { logUsage } from "./usage.ts";

export type Provider = "gemini" | "claude" | "demo";
export interface FnCall { name: string; args: Record<string, unknown> }

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const geminiKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";

export function provider(): Provider {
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

async function gemini(feature: string, body: Record<string, unknown>, note?: string): Promise<GeminiPart[]> {
  const started = Date.now();
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": geminiKey() },
      body: JSON.stringify(body),
    });
  } catch {
    throw new LlmError("Could not reach the AI service. Check your internet connection.", 503);
  }
  const json = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number };
  };
  if (!res.ok) {
    const msg = json.error?.message || res.statusText;
    if (res.status === 429) throw new LlmError("The AI is busy or out of quota. Wait a few seconds and try again.", 429);
    if (res.status === 400 && /api key/i.test(msg)) throw new LlmError("The Gemini API key is invalid. Check GEMINI_API_KEY in .env.", 401);
    if (res.status === 401 || res.status === 403) throw new LlmError("The Gemini API key is missing or not allowed. Check GEMINI_API_KEY in .env.", 401);
    throw new LlmError(`AI error (${res.status}): ${msg}`, res.status);
  }
  const u = json.usageMetadata ?? {};
  logUsage(feature, GEMINI_MODEL, {
    input_tokens: (u.promptTokenCount ?? 0) - (u.cachedContentTokenCount ?? 0),
    cache_read_input_tokens: u.cachedContentTokenCount ?? 0,
    output_tokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
  }, Date.now() - started, note);
  const cand = json.candidates?.[0];
  if (!cand?.content?.parts?.length) throw new LlmError(`The AI returned nothing (${cand?.finishReason ?? "no candidate"}). Try again.`);
  return cand.content.parts;
}

const toGeminiTool = (t: ToolDef) => ({
  name: t.name,
  description: t.description,
  ...(Object.keys(t.input_schema.properties).length ? { parameters: t.input_schema } : {}),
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
