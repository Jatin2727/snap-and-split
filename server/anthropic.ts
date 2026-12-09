import Anthropic from "@anthropic-ai/sdk";
import { logUsage } from "./usage.ts";

export const MODEL = process.env.CRUMBS_MODEL || "claude-opus-5-5";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | null = null;

/** True when a credential is available. Without one the app runs in demo mode. */
export function hasKey(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

function getClient(): Anthropic {
  return (client ??= new Anthropic());
}

type Params = Omit<Anthropic.MessageCreateParamsNonStreaming, "model">;

// Set to false the first time the API rejects the fallback beta, so we only pay that round trip once.
let useFallbacks = true;

/**
 * One model call, with usage logged to CREDITS_LOG.md.
 * Refusal fallbacks are requested by default (a policy decline is re-run on a fallback model inside the
 * same call); if this account or SDK does not accept the beta, the call is retried without it.
 */
export async function callModel(feature: string, params: Params, note?: string): Promise<Anthropic.Message> {
  const c = getClient();
  const started = Date.now();
  const body = { model: MODEL, ...params };
  let message: Anthropic.Message;

  if (useFallbacks) {
    try {
      message = (await c.beta.messages.create({
        ...(body as unknown as Anthropic.Beta.MessageCreateParamsNonStreaming),
        betas: [FALLBACK_BETA],
        // "default" routes by refusal category, so there is no model list to maintain.
        ...({ fallbacks: "default" } as object),
      })) as unknown as Anthropic.Message;
    } catch (err) {
      if (!(err instanceof Anthropic.BadRequestError)) throw err;
      console.warn("[ai] fallback beta rejected, continuing without it:", err.message);
      useFallbacks = false;
      message = await c.messages.create(body);
    }
  } else {
    message = await c.messages.create(body);
  }

  logUsage(feature, message.model || MODEL, message.usage, Date.now() - started, note);
  return message;
}

/** Turn an SDK error into a short message that is safe to show in the app. */
export function explainError(err: unknown): { status: number; message: string } {
  if (err instanceof Anthropic.AuthenticationError) return { status: 401, message: "The AI key is missing or invalid. Check ANTHROPIC_API_KEY in .env." };
  if (err instanceof Anthropic.PermissionDeniedError) return { status: 403, message: "This AI key is not allowed to use the model." };
  if (err instanceof Anthropic.RateLimitError) return { status: 429, message: "The AI is busy right now. Wait a few seconds and try again." };
  if (err instanceof Anthropic.BadRequestError) return { status: 400, message: `The AI rejected the request: ${err.message}` };
  if (err instanceof Anthropic.APIConnectionError) return { status: 503, message: "Could not reach the AI service. Check your internet connection." };
  if (err instanceof Anthropic.APIError) return { status: err.status ?? 500, message: `AI error: ${err.message}` };
  return { status: 500, message: err instanceof Error ? err.message : "Unexpected server error." };
}

export type { Anthropic };
