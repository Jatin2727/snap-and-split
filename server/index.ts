import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { explainError } from "./anthropic.ts";
import { assistantTurn } from "./assistant.ts";
import { answer, configuredProvider, demoScope, LlmError } from "./llm.ts";
import { NotAReceiptError, parseReceipt } from "./parse.ts";
import { addNote, aggregates, buildChunks, deleteNote, listNotes, saveBill, search } from "./rag.ts";
import { checkState, cleanHistory, countLiveCall, gateActive, grantSession, HttpError, isProduction, liveAllowed, lock, requireAccess, seedDailyCount, shield, unlock } from "./security.ts";
import { readRows, summarize, writeMarkdown } from "./usage.ts";

export const app = express();
const ROOT = process.cwd();
const PORT = Number(process.env.PORT) || 8787;

// Behind Render's proxy the visitor's address and "https" arrive in forwarded headers.
if (process.env.RENDER || process.env.TRUST_PROXY_HOPS) app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS) || 1);
app.disable("x-powered-by");
app.use(shield);

// Receipt photos are large; every other request is a small JSON document.
const bigJson = express.json({ limit: "12mb" });
const smallJson = express.json({ limit: "512kb" });
app.use((req, res, next) => (req.path === "/api/parse-receipt" ? bigJson : smallJson)(req, res, next));

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

/** Live AI for this request, or demo mode? Guests on a public server always get demo mode. */
const isLive = (req: Request) => liveAllowed(req, configuredProvider() !== "demo");

// "provider" is what THIS visitor gets, so the app's Demo / AI badge is always truthful.
app.get("/api/health", (req, res) => res.json({
  ok: true,
  provider: isLive(req) ? configuredProvider() : "demo",
  beta: { required: gateActive(), granted: grantSession(req) !== "", available: configuredProvider() !== "demo" },
}));

// Beta access: the code is checked here on the server and never sent to the browser.
app.post("/api/access", wrap(unlock));
app.delete("/api/access", lock);

// Receipt photo -> structured, validated line items.
app.post("/api/parse-receipt", wrap(async (req, res) => {
  const { image, mediaType } = (req.body ?? {}) as { image?: unknown; mediaType?: unknown };
  if (image != null && typeof image !== "string") throw new HttpError(400, "That upload is not a valid image. Try taking the photo again.");
  const base64 = ((image as string | null | undefined) ?? "").replace(/^data:[^,]+,/, "");
  const type = typeof mediaType === "string" ? mediaType : "image/jpeg";
  // No image = the "Try a sample" button: returns the built-in sample receipt without an AI call.
  const live = Boolean(base64) && isLive(req);
  if (live) countLiveCall(req);
  res.json(await demoScope.run(!live, () => parseReceipt(base64, type)));
}));

// Natural-language instruction -> defined function calls -> updated bill.
app.post("/api/assistant", wrap(async (req, res) => {
  const { state, text, history, notes } = req.body ?? {};
  if (typeof text !== "string" || !text.trim()) throw new HttpError(400, "Send the bill state and an instruction.");
  checkState(state);
  const live = isLive(req);
  if (live) countLiveCall(req);
  const cleanNotes = Array.isArray(notes) ? notes.filter((n) => typeof n === "string").slice(0, 10).map((n) => n.slice(0, 200)) : undefined;
  res.json(await demoScope.run(!live, () => assistantTurn({ state, text: text.trim().slice(0, 1000), history: cleanHistory(history), notes: cleanNotes })));
}));

// Saved bills + notes feed retrieval (RAG) for Insights and the assistant.
// They live in one shared file, so on a public server only beta-code holders may read or write them.
app.post("/api/bills", requireAccess, wrap(async (req, res) => {
  checkState(req.body?.state);
  res.json({ id: saveBill(req.body.state).id });
}));
app.get("/api/notes", requireAccess, (_req, res) => res.json(listNotes()));
app.post("/api/notes", requireAccess, (req, res) => { if (typeof req.body?.text === "string" && req.body.text.trim()) addNote(req.body.text.slice(0, 200)); res.json(listNotes()); });
app.delete("/api/notes/:id", requireAccess, (req, res) => { deleteNote(req.params.id); res.json(listNotes()); });

app.post("/api/insights", requireAccess, wrap(async (req, res) => {
  const question = String(req.body?.question ?? "").trim().slice(0, 300);
  if (!question) throw new HttpError(400, "Ask a question.");
  const hits = search(buildChunks(), question, 10);
  const stats = aggregates();
  if (!isLive(req)) {
    return res.json({ answer: `Demo mode (no AI key). Exact totals from your saved bills:\n${stats}`, sources: hits.map((h) => h.text) });
  }
  countLiveCall(req);
  const text = await answer(
    "insights",
    "You answer questions about a group's past shared bills in Snap & Split. Use only the totals and records provided. Quote amounts exactly as given; never add numbers up yourself. If the records do not contain the answer, say so. Two or three short sentences, plain text.",
    `<exact_totals>\n${stats}\n</exact_totals>\n<matching_records>\n${hits.map((h) => `- ${h.text}`).join("\n") || "(none matched)"}\n</matching_records>\n\nQuestion: ${question}`,
  );
  res.json({ answer: text, sources: hits.slice(0, 5).map((h) => h.text) });
}));

app.get("/api/usage", requireAccess, (_req, res) => res.json({ ...summarize(), recent: readRows().slice(-20).reverse() }));

app.use("/api", (_req, _res, next) => next(new HttpError(404, "No such API route.")));

// Static: landing page at "/", the built PWA at "/app". Only these folders are served; data/, logs/ and .env never are.
const dist = path.join(ROOT, "dist");
const noCache = (res: Response, file: string) => { if (/(sw\.js|index\.html|manifest\.webmanifest)$/.test(file)) res.setHeader("Cache-Control", "no-cache"); };
app.use("/app", express.static(dist, { setHeaders: noCache }));
app.get(/^\/app(\/.*)?$/, (_req, res) => {
  const index = path.join(dist, "index.html");
  res.setHeader("Cache-Control", "no-cache");
  if (fs.existsSync(index)) res.sendFile(index);
  else res.status(503).send("App not built yet. Run: npm run build");
});
app.use("/", express.static(path.join(ROOT, "landing")));
app.use("/brand", express.static(path.join(ROOT, "brand")));

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    if (err.retryAfter) res.setHeader("Retry-After", String(err.retryAfter));
    return res.status(err.status).json({ error: err.message });
  }
  if (err instanceof NotAReceiptError) return res.status(422).json({ error: err.message });
  if (err instanceof LlmError) return res.status(err.status).json({ error: err.message });
  // Errors from the JSON body reader: too large (413) or not valid JSON (400).
  const status = (err as { status?: number; statusCode?: number })?.status ?? (err as { statusCode?: number })?.statusCode;
  if (status === 413) return res.status(413).json({ error: "That request is too large. Use a smaller photo (under 10 MB)." });
  if (typeof status === "number" && status >= 400 && status < 500 && (err as { type?: string }).type) return res.status(status).json({ error: "That request could not be read." });
  const out = explainError(err);
  console.error("[api]", err instanceof Error ? `${err.name}: ${err.message}` : "unknown error");
  // Never send internal error text to visitors of a public server.
  res.status(out.status).json({ error: out.status >= 500 && isProduction() ? "Something went wrong on the server. Try again." : out.message });
});

if (!process.env.SS_NO_LISTEN) {
  const day = new Date().toISOString().slice(0, 10);
  seedDailyCount(readRows().filter((r) => r.ts.startsWith(day)).length);
  writeMarkdown();
  app.listen(PORT, () => {
    const live = configuredProvider();
    const access = !gateActive() ? "open (local development)" : live === "demo" ? "demo only" : process.env.BETA_ACCESS_CODE && process.env.BETA_ACCESS_CODE.trim().length >= 8 ? "live AI needs the beta code" : "demo only (set BETA_ACCESS_CODE, 8+ characters, to enable live AI)";
    console.log(`Snap & Split  →  http://localhost:${PORT}  (app: /app, AI provider: ${live}, access: ${access})`);
  });
}
