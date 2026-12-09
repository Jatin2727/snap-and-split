// Protection for a public deployment: beta access code, rate limits, a daily AI cap and request checks.
// Everything here is in memory. That is enough for one small server; the limits reset when it restarts.
// No secret (API key, access code, cookie) is ever logged or sent to the browser.

import crypto from "node:crypto";
import net from "node:net";
import type { NextFunction, Request, Response } from "express";

export class HttpError extends Error {
  constructor(public status: number, message: string, public retryAfter?: number) { super(message); }
}

const num = (name: string, fallback: number) => { const n = Number(process.env[name]); return Number.isFinite(n) && n > 0 ? n : fallback; };

export const isProduction = () => process.env.NODE_ENV === "production" || Boolean(process.env.RENDER);

/** The shared beta code. Shorter than 8 characters counts as not set, so a weak code cannot open live AI. */
const betaCode = () => { const c = (process.env.BETA_ACCESS_CODE || "").trim(); return c.length >= 8 ? c : ""; };

/**
 * Is the access gate on? Always in production: with no code configured nobody gets live AI (fail closed).
 * On a developer machine the gate is on only when a code is set, so local runs and tests behave as before.
 */
export const gateActive = () => isProduction() || betaCode() !== "";

/* ----------------------------- visitor address ----------------------------- */

/**
 * The visitor's address, used only as a rate-limit key.
 * - Not on Render: the socket address (or Express's view when TRUST_PROXY_HOPS is set). Forwarded headers
 *   sent by the visitor are ignored, so they cannot be used to dodge a limit.
 * - On Render: the service is reached only through Render's Cloudflare edge, which writes CF-Connecting-IP.
 *   That is reported by Render users, not something this project could test before deploying, so the first
 *   request logs which source was used (never the address itself) for you to confirm in Render's logs.
 * The value must be a real IP address; anything else falls back to Express's view. A visitor who could fake
 * this would still be held by the per-device limit, the daily cap and the global wrong-code limit.
 */
export function clientIp(req: Request): string {
  const cf = process.env.RENDER ? req.headers["cf-connecting-ip"] : undefined;
  const fromEdge = typeof cf === "string" && net.isIP(cf.trim()) ? cf.trim() : "";
  if (process.env.RENDER && !reported) {
    reported = true;
    const hops = String(req.headers["x-forwarded-for"] ?? "").split(",").filter((x) => x.trim()).length;
    console.log(`[ip] visitor address source: ${fromEdge ? "cf-connecting-ip" : "express req.ip (cf-connecting-ip missing)"}; x-forwarded-for entries: ${hops}`);
  }
  return fromEdge || req.ip || req.socket.remoteAddress || "unknown";
}
let reported = false;

/* ----------------------------- counters ----------------------------- */

interface Bucket { count: number; resetAt: number }
const buckets = new Map<string, Bucket>();

function bucket(key: string, windowMs: number): Bucket {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    if (buckets.size > 20_000) for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    b = { count: 0, resetAt: now + windowMs };
    buckets.set(key, b);
  }
  return b;
}
const secondsLeft = (b: Bucket) => Math.max(1, Math.ceil((b.resetAt - Date.now()) / 1000));

/** Count one event; throws 429 when the limit for this window is already used up. */
function take(key: string, limit: number, windowMs: number, message: string): void {
  const b = bucket(key, windowMs);
  if (b.count >= limit) throw new HttpError(429, message, secondsLeft(b));
  b.count++;
}

/** For tests. */
export function resetLimits(): void { buckets.clear(); daily = { day: "", count: 0 }; }

/* ----------------------------- access grant (cookie) ----------------------------- */

const COOKIE = "ss_access";
const GRANT_DAYS = 7;

const signingKey = () => crypto.createHash("sha256").update(`snapsplit-access-v1|${betaCode()}|${process.env.SESSION_SECRET || ""}`).digest();
const sign = (body: string) => crypto.createHmac("sha256", signingKey()).update(body).digest("base64url");
const sameBytes = (a: string, b: string) => {
  const x = crypto.createHash("sha256").update(a).digest(), y = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(x, y);
};

function readCookie(req: Request, name: string): string {
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

/**
 * Origins of the installed Android app. Its pages are served from inside the app ("https://localhost" is
 * Capacitor's fixed address, not a real web server), so the browser treats the API as another site.
 * Cookies are not sent in that situation; the app carries the same signed grant as a bearer token instead.
 */
const appOrigins = () => ["https://localhost", "capacitor://localhost", ...(process.env.APP_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean)];
export const isAppOrigin = (origin: unknown) => typeof origin === "string" && appOrigins().includes(origin);

/** The session id inside a valid, unexpired grant; "" otherwise. Changing BETA_ACCESS_CODE cancels every grant. */
export function grantSession(req: Request): string {
  if (!betaCode()) return "";
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : readCookie(req, COOKIE);
  const [v, exp, sid, sig] = token.split(".");
  if (v !== "v1" || !exp || !sid || !sig) return "";
  if (!sameBytes(sig, sign(`v1.${exp}.${sid}`))) return "";
  return Number(exp) > Date.now() ? sid : "";
}

function setGrant(req: Request, res: Response, value: string, maxAgeSec: number): void {
  const secure = isProduction() || req.secure ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${COOKIE}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${secure}`);
}

/** POST /api/access: check the code on the server and hand out a temporary grant. */
export async function unlock(req: Request, res: Response): Promise<void> {
  const code = betaCode();
  if (!code) throw new HttpError(503, "Live AI is not switched on for this server. Demo mode still works.");
  const ip = clientIp(req);
  const mine = bucket(`fail:ip:${ip}`, 15 * 60_000);
  const all = bucket("fail:all", 60 * 60_000);
  if (mine.count >= num("ACCESS_MAX_FAILS", 5)) throw new HttpError(429, "Too many wrong codes. Wait a while before trying again.", secondsLeft(mine));
  if (all.count >= num("ACCESS_MAX_FAILS_GLOBAL", 100)) throw new HttpError(429, "Access checks are paused for a while. Try again later.", secondsLeft(all));
  const given = typeof req.body?.code === "string" ? req.body.code.trim().slice(0, 200) : "";
  if (!given) throw new HttpError(400, "Enter the beta access code.");
  if (!sameBytes(given, code)) {
    mine.count++; all.count++;
    await new Promise((r) => setTimeout(r, 400)); // slows guessing
    throw new HttpError(401, "That access code is not right.");
  }
  const body = `v1.${Date.now() + GRANT_DAYS * 864e5}.${crypto.randomBytes(12).toString("base64url")}`;
  const token = `${body}.${sign(body)}`;
  // The website gets an HttpOnly cookie and never sees the token. Only the installed app receives it in the reply.
  if (isAppOrigin(req.headers.origin)) { res.json({ granted: true, token }); return; }
  setGrant(req, res, token, GRANT_DAYS * 86400);
  res.json({ granted: true });
}

/** DELETE /api/access */
export function lock(req: Request, res: Response): void {
  setGrant(req, res, "", 0);
  res.json({ granted: false });
}

/** Shared data (saved bills, notes, usage) is only for people holding the beta code on a public server. */
export function requireAccess(req: Request, _res: Response, next: NextFunction): void {
  if (gateActive() && !grantSession(req)) return next(new HttpError(403, "This needs beta access. Enter the beta code in Settings."));
  next();
}

/* ----------------------------- live AI: who, how often, how much per day ----------------------------- */

let daily = { day: "", count: 0 };
const today = () => new Date().toISOString().slice(0, 10);

/** Start today's count from calls already in the usage log, so a restart does not reset the cap. */
export function seedDailyCount(callsToday: number): void { daily = { day: today(), count: callsToday }; }

/** May this request use the real model? Guests on a gated server may not: they get demo mode. */
export function liveAllowed(req: Request, configured: boolean): boolean {
  return configured && (!gateActive() || grantSession(req) !== "");
}

/** Call once for every request that is about to reach the real model. Throws 429 when a limit is hit. */
export function countLiveCall(req: Request): void {
  if (daily.day !== today()) daily = { day: today(), count: 0 };
  if (daily.count >= num("AI_DAILY_CAP", 300)) throw new HttpError(429, "Today's live AI limit for this beta has been reached. Demo mode still works; live AI is back tomorrow.", 3600);
  take(`ai:ip:${clientIp(req)}`, num("AI_RATE_PER_IP", 30), 10 * 60_000, "You're sending AI requests too quickly. Wait a few minutes and try again.");
  const sid = grantSession(req);
  if (sid) take(`ai:sid:${sid}`, num("AI_RATE_PER_SESSION", 60), 60 * 60_000, "You've reached this hour's AI limit. Try again later.");
  daily.count++;
}

/* ----------------------------- every request ----------------------------- */

/** Security headers, a general per-visitor limit on the API, and a same-origin check on writes. */
export function shield(req: Request, res: Response, next: NextFunction): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
  if (isProduction()) res.setHeader("Strict-Transport-Security", "max-age=15552000");
  if (!req.path.startsWith("/api/")) return next();
  res.setHeader("Cache-Control", "no-store");
  const fromApp = isAppOrigin(req.headers.origin);
  if (fromApp) {
    // Cross-origin access for the installed app only, and without cookies (no Allow-Credentials).
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin as string);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "content-type, authorization");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Max-Age", "600");
    if (req.method === "OPTIONS") { res.status(204).end(); return; }
  }
  try {
    if (req.path !== "/api/health") take(`api:${clientIp(req)}`, num("API_RATE_PER_MIN", 120), 60_000, "Too many requests. Slow down and try again in a minute.");
    const origin = req.headers.origin;
    if (origin && !fromApp && req.method !== "GET" && req.method !== "HEAD") {
      const allowed = [req.headers.host, process.env.RENDER ? req.headers["x-forwarded-host"] : undefined, process.env.RENDER_EXTERNAL_HOSTNAME].filter(Boolean);
      let host = "";
      try { host = new URL(origin).host; } catch { /* malformed origin */ }
      if (!allowed.includes(host)) throw new HttpError(403, "This request came from another site and was blocked.");
    }
    next();
  } catch (err) { next(err); }
}

/* ----------------------------- payload checks ----------------------------- */

const MEDIA = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/** Reject anything that is not a real, reasonably sized image before it is sent to the model. */
export function checkImage(base64: string, mediaType: string): void {
  if (!MEDIA.has(mediaType)) throw new HttpError(415, "Unsupported image type. Use a JPEG or PNG photo.");
  if (base64.length > 14_000_000) throw new HttpError(413, "That photo is too large. Retake it or upload a smaller one (under 10 MB).");
  if (base64.length < 100 || !/^[A-Za-z0-9+/]+=*$/.test(base64.slice(0, 4000))) throw new HttpError(400, "That upload is not a valid image. Try taking the photo again.");
  const head = Buffer.from(base64.slice(0, 24), "base64");
  const hex = head.toString("hex"), ascii = head.toString("latin1");
  const real = hex.startsWith("ffd8ff") || hex.startsWith("89504e47") || ascii.startsWith("GIF8") || (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP");
  if (!real) throw new HttpError(400, "That upload is not a valid image. Try taking the photo again.");
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The bill sent with an assistant request must have the expected shape and a sane size. */
export function checkState(state: unknown): void {
  const bad = () => new HttpError(400, "Send the bill state and an instruction.");
  if (!isObj(state) || !isObj(state.receipt) || !Array.isArray(state.receipt.items) || !Array.isArray(state.people) || !isObj(state.assignments ?? {})) throw bad();
  if (state.receipt.items.length > 300 || state.people.length > 40) throw new HttpError(400, "That bill is too large for the assistant.");
  for (const p of state.people) if (!isObj(p) || typeof p.id !== "string" || typeof p.name !== "string" || p.name.length > 60) throw bad();
  for (const i of state.receipt.items) if (!isObj(i) || typeof i.id !== "string" || typeof i.name !== "string" || i.name.length > 200 || typeof i.total !== "number" || !Number.isFinite(i.total)) throw bad();
}

export function cleanHistory(history: unknown): { role: "user" | "assistant"; text: string }[] {
  if (!Array.isArray(history)) return [];
  return history.filter((h) => isObj(h) && typeof h.text === "string" && (h.role === "user" || h.role === "assistant"))
    .slice(-20).map((h) => ({ role: h.role as "user" | "assistant", text: (h.text as string).slice(0, 2000) }));
}
