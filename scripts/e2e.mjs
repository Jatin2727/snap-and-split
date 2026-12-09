// Final end-to-end check against a real running server: starts it on a spare port, walks the whole
// flow through the HTTP API (sample receipt -> assistant -> clarification -> save -> insights) and
// checks the static pages and assets. Usage: npm run e2e
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const PORT = 8799, B = `http://localhost:${PORT}`;
// Keep the test hermetic: demo provider, no keys, no AI spend.
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "snapsplit-e2e-")); // never touches your real data/
const env = { ...process.env, DATA_DIR, PORT: String(PORT), GEMINI_API_KEY: "", GOOGLE_API_KEY: "", ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "", LLM_PROVIDER: "" };
const srv = spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", "server/index.ts"], { env, stdio: "ignore" });
let failed = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? `  (${extra})` : ""}`); if (!cond) failed++; };
const post = (p, body) => fetch(B + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, json: await r.json() }));
try {
  for (let i = 0; i < 40; i++) { try { await fetch(`${B}/api/health`); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
  const health = await (await fetch(`${B}/api/health`)).json();
  ok("server starts, health endpoint", health.ok === true, `provider=${health.provider}`);

  const parsed = (await post("/api/parse-receipt", { image: null })).json;
  const r = parsed.receipt;
  ok("receipt -> structured items", r.items.length === 10 && r.currency === "INR" && r.total === 159495);
  ok("abbreviations expanded", /bananas/i.test(r.items[1].name) && r.items[1].rawName === "ORG BNNA 1KG");

  let state = { receipt: r, people: [{ id: "p1", name: "Jatin", isMe: true }, { id: "p2", name: "Priya", isMe: false }, { id: "p3", name: "Arjun", isMe: false }], assignments: {}, payerId: null, extrasMode: "proportional" };
  const hist = [];
  const say = async (text) => { const o = (await post("/api/assistant", { state, text, history: hist })).json; state = o.state; hist.push({ role: "user", text }, { role: "assistant", text: o.reply }); return o; };

  const a1 = await say("Priya and I shared the pizza, Arjun skipped dessert");
  ok("instruction -> defined functions", a1.calls.map((c) => c.name).join() === "assign_item,exclude_participant" && a1.calls.every((c) => c.ok));
  ok("pizza shared by Jatin + Priya only", Object.keys(state.assignments.i4).sort().join() === "p1,p2");
  const a2 = await say("Rahul had the bread");
  ok("unclear instruction asks, changes nothing", Boolean(a2.clarification) && state.people.length === 3, a2.reply);
  const a3 = await say("Add Rahul");
  ok("clarification answer applied", state.people.length === 4 && Object.keys(state.assignments.i3).length === 1);
  await say("I paid the entire bill");
  ok("payer set", state.payerId === "p1");
  const a5 = await say("Split the tax equally");
  ok("extras mode changed", state.extrasMode === "equal");
  const totals = [...a5.reply.matchAll(/₹([\d,]+\.\d\d)/g)].map((m) => Math.round(Number(m[1].replace(/,/g, "")) * 100));
  ok("shares add up to the receipt total", totals.reduce((x, y) => x + y, 0) === 159495, a5.reply.split("\n").pop());

  ok("bad request rejected", (await post("/api/assistant", { text: "" })).status === 400);
  ok("bill saved", Boolean((await post("/api/bills", { state })).json.id));
  ok("insights answers from saved bills", /FreshMart|bills/.test((await post("/api/insights", { question: "How much did we spend at FreshMart?" })).json.answer));
  ok("usage endpoint", (await (await fetch(`${B}/api/usage`)).json()).total.calls >= 0);

  for (const [name, path, type] of [
    ["landing page", "/", "text/html"], ["app shell", "/app/", "text/html"], ["PWA manifest", "/app/manifest.webmanifest", ""],
    ["service worker", "/app/sw.js", "javascript"], ["app icon", "/app/icons/icon-192.png", "image/png"],
    ["tap sound", "/app/sounds/tap.wav", "audio"], ["success sound", "/app/sounds/success.wav", "audio"],
    ["store screenshot", "/brand/screenshots/store-1-scan.png", "image/png"], ["logo", "/brand/logo.svg", "image/svg"],
  ]) {
    const res = await fetch(B + path);
    ok(`serves ${name}`, res.status === 200 && (res.headers.get("content-type") || "").includes(type), path);
  }
  const html = await (await fetch(`${B}/app/`)).text();
  const js = html.match(/\/app\/assets\/[^"]+\.js/)?.[0];
  ok("app bundle loads", Boolean(js) && (await fetch(B + js)).status === 200, js);
} finally {
  srv.kill();
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll end-to-end checks passed");
process.exit(failed ? 1 : 0);
