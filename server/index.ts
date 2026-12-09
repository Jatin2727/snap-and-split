import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { explainError } from "./anthropic.ts";
import { assistantTurn } from "./assistant.ts";
import { answer, LlmError, provider } from "./llm.ts";
import { NotAReceiptError, parseReceipt } from "./parse.ts";
import { addNote, aggregates, buildChunks, deleteNote, listNotes, saveBill, search } from "./rag.ts";
import { readRows, summarize, writeMarkdown } from "./usage.ts";

const app = express();
const ROOT = process.cwd();
const PORT = Number(process.env.PORT) || 8787;
app.use(express.json({ limit: "12mb" }));

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

app.get("/api/health", (_req, res) => res.json({ ok: true, provider: provider() }));

// Receipt photo -> structured, validated line items.
app.post("/api/parse-receipt", wrap(async (req, res) => {
  const { image, mediaType } = req.body as { image?: string; mediaType?: string };
  if (provider() !== "demo" && (!image || typeof image !== "string")) return res.status(400).json({ error: "No image received." });
  const out = await parseReceipt((image ?? "").replace(/^data:[^,]+,/, ""), mediaType || "image/jpeg");
  res.json(out);
}));

// Natural-language instruction -> defined function calls -> updated bill.
app.post("/api/assistant", wrap(async (req, res) => {
  const { state, text, history, notes } = req.body ?? {};
  if (!state?.receipt || typeof text !== "string" || !text.trim()) return res.status(400).json({ error: "Send the bill state and an instruction." });
  res.json(await assistantTurn({ state, text: text.trim().slice(0, 1000), history: Array.isArray(history) ? history : [], notes }));
}));

// Saved bills + notes feed retrieval (RAG) for Insights and the assistant.
app.post("/api/bills", wrap(async (req, res) => {
  if (!req.body?.state?.receipt) return res.status(400).json({ error: "No bill to save." });
  res.json({ id: saveBill(req.body.state).id });
}));
app.get("/api/notes", (_req, res) => res.json(listNotes()));
app.post("/api/notes", (req, res) => { if (req.body?.text) addNote(String(req.body.text).slice(0, 200)); res.json(listNotes()); });
app.delete("/api/notes/:id", (req, res) => { deleteNote(req.params.id); res.json(listNotes()); });

app.post("/api/insights", wrap(async (req, res) => {
  const question = String(req.body?.question ?? "").trim().slice(0, 300);
  if (!question) return res.status(400).json({ error: "Ask a question." });
  const hits = search(buildChunks(), question, 10);
  const stats = aggregates();
  if (provider() === "demo") {
    return res.json({ answer: `Demo mode (no AI key). Exact totals from your saved bills:\n${stats}`, sources: hits.map((h) => h.text) });
  }
  const text = await answer(
    "insights",
    "You answer questions about a group's past shared bills in Snap & Split. Use only the totals and records provided. Quote amounts exactly as given; never add numbers up yourself. If the records do not contain the answer, say so. Two or three short sentences, plain text.",
    `<exact_totals>\n${stats}\n</exact_totals>\n<matching_records>\n${hits.map((h) => `- ${h.text}`).join("\n") || "(none matched)"}\n</matching_records>\n\nQuestion: ${question}`,
  );
  res.json({ answer: text, sources: hits.slice(0, 5).map((h) => h.text) });
}));

app.get("/api/usage", (_req, res) => res.json({ ...summarize(), recent: readRows().slice(-20).reverse() }));

// Static: landing page at "/", the built PWA at "/app".
const dist = path.join(ROOT, "dist");
app.use("/app", express.static(dist));
app.get(/^\/app(\/.*)?$/, (_req, res) => {
  const index = path.join(dist, "index.html");
  if (fs.existsSync(index)) res.sendFile(index);
  else res.status(503).send("App not built yet. Run: npm run build");
});
app.use("/", express.static(path.join(ROOT, "landing")));
app.use("/brand", express.static(path.join(ROOT, "brand")));

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof NotAReceiptError) return res.status(422).json({ error: err.message });
  if (err instanceof LlmError) return res.status(err.status).json({ error: err.message });
  const { status, message } = explainError(err);
  console.error("[api]", err);
  res.status(status).json({ error: message });
});

writeMarkdown();
app.listen(PORT, () => {
  console.log(`Snap & Split  →  http://localhost:${PORT}  (app: /app, AI provider: ${provider()})`);
});
