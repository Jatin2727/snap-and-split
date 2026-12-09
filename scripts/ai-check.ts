// Live check of the REAL AI features. Needs a key in .env and costs a few cents.
//   npm run ai:check                     -> assistant checks only, on the sample bill
//   npm run ai:check -- test-receipts    -> also reads every photo in that folder
// Each photo may have a sidecar "<name>.expected.json" such as {"total": 688.95, "items": 4}
// so the reading is checked against numbers you typed in from the paper receipt.
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { assistantTurn } from "../server/assistant.ts";
import { provider } from "../server/llm.ts";
import { demoReceipt, parseReceipt } from "../server/parse.ts";
import { normalizeItems } from "../server/rag.ts";
import { summarize } from "../server/usage.ts";
import { fmt } from "../shared/money.ts";
import { computeSplit, receiptComputedTotal } from "../shared/split.ts";
import type { SplitState } from "../shared/types.ts";

const who = provider();
if (who === "demo") {
  console.error("No AI key found. Copy .env.example to .env, set GEMINI_API_KEY (or ANTHROPIC_API_KEY), and run this again.\nNothing was tested.");
  process.exit(2);
}
console.log(`Provider: ${who}\n`);
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); ok ? pass++ : fail++; };
const before = summarize().total;

/* ---------- 1. receipt photos ---------- */
const dir = process.argv[2];
if (!dir) console.log("No photo folder given: skipping receipt photos. Run `npm run ai:check -- test-receipts` to include them.\n");
else {
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)) : [];
  if (files.length === 0) console.log(`No .jpg/.png/.webp photos in "${dir}": skipping receipt photos.\n`);
  for (const file of files) {
    console.log(`--- ${file}`);
    try {
      // Same preparation as the app: longest side 1600 px, JPEG.
      const jpeg = await sharp(path.join(dir, file)).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
      const { receipt: r } = await parseReceipt(jpeg.toString("base64"), "image/jpeg");
      const c = r.currency;
      for (const it of r.items) console.log(`   ${it.confidence < 0.6 ? "?" : " "} ${it.name}${it.qty > 1 ? ` x${it.qty}` : ""}  ${fmt(it.total, c)}   [printed: ${it.rawName}]`);
      console.log(`   tax ${fmt(r.tax, c)} · tip ${fmt(r.tip, c)} · service ${fmt(r.serviceCharge, c)} · discount ${fmt(r.discount, c)} · printed total ${r.total === null ? "not found" : fmt(r.total, c)}`);
      if (r.notes.length) console.log(`   notes: ${r.notes.join(" | ")}`);
      check("returned at least one item", r.items.length > 0, `${r.items.length} items, ${r.merchant || "no merchant"}, ${c}`);
      const diff = r.total === null ? null : receiptComputedTotal(r) - r.total;
      check("rows + tax + tip equal the printed total", diff === 0, diff === null ? "no printed total read" : diff === 0 ? "exact" : `off by ${fmt(diff, c)}: the app would show this warning to the user`);
      const sidecar = path.join(dir, file.replace(/\.[^.]+$/, ".expected.json"));
      if (fs.existsSync(sidecar)) {
        const exp = JSON.parse(fs.readFileSync(sidecar, "utf8")) as { total?: number; items?: number };
        if (exp.total !== undefined) check("total matches what you typed in", r.total !== null && Math.abs(r.total / 100 - exp.total) < 0.005, `read ${r.total === null ? "none" : r.total / 100}, expected ${exp.total}`);
        if (exp.items !== undefined) check("item count matches what you typed in", r.items.length === exp.items, `read ${r.items.length}, expected ${exp.items}`);
      } else console.log("   (no .expected.json next to this photo: compare the rows above with the paper receipt by eye)");
      const people = [{ id: "p1", name: "A", isMe: true }, { id: "p2", name: "B", isMe: false }, { id: "p3", name: "C", isMe: false }];
      const split = computeSplit({ receipt: r, people, assignments: {}, payerId: null, extrasMode: "proportional" });
      check("3-way split adds up exactly", split.shares.reduce((a, s) => a + s.total, 0) === split.grandTotal);
    } catch (e) { check("photo was read", false, /unsupported image format/i.test((e as Error).message) ? "this file is not really an image (for example a saved web page renamed .jpg). Save the picture itself and try again" : (e as Error).message); }
    console.log();
  }
}

/* ---------- 2. split assistant with the real model ---------- */
const base = (): SplitState => ({
  receipt: { ...demoReceipt(), items: normalizeItems(demoReceipt().items).items },
  people: [{ id: "p1", name: "Jatin", isMe: true }, { id: "p2", name: "Priya", isMe: false }, { id: "p3", name: "Arjun", isMe: false }],
  assignments: {}, payerId: null, extrasMode: "proportional",
});
const sharers = (s: SplitState, id: string) => Object.keys(s.assignments[id] ?? {}).sort().join(",") || "everyone";
const total = (s: SplitState) => computeSplit(s).shares.reduce((a, x) => a + x.total, 0);
console.log("--- split assistant (sample bill)");
try {
  const a = await assistantTurn({ state: base(), text: "Priya and I shared the pizza, Arjun skipped dessert", history: [] });
  console.log(`   calls: ${a.calls.map((c) => `${c.name}${c.ok ? "" : " (failed)"}`).join(", ") || "none"}\n   reply: ${a.reply.replace(/\n/g, " / ")}`);
  check("pizza shared by Jatin and Priya only", sharers(a.state, "i4") === "p1,p2", sharers(a.state, "i4"));
  check("Arjun removed from the ice cream", !("p3" in (a.state.assignments.i7 ?? { p3: 1 })), sharers(a.state, "i7"));
  check("every function call was valid", a.calls.length > 0 && a.calls.every((c) => c.ok));
  check("shares still add up to the bill", total(a.state) === 159495);

  const b = await assistantTurn({ state: base(), text: "Rahul had the bread", history: [] });
  console.log(`   reply: ${b.reply}`);
  check("someone not on the bill: asks or adds them, never assigns to a stranger silently", Boolean(b.clarification) || b.state.people.some((p) => p.name === "Rahul"));
  if (b.clarification) check("the question changed nothing and has quick replies", JSON.stringify(b.state) === JSON.stringify(base()) && b.clarification.options.length > 0, b.clarification.options.join(" | "));

  const c = await assistantTurn({ state: base(), text: "She had the snacks", history: [] });
  console.log(`   reply: ${c.reply}`);
  check("a pronoun with no referent asks who", Boolean(c.clarification) && JSON.stringify(c.state) === JSON.stringify(base()));

  const d = await assistantTurn({ state: base(), text: "I paid the whole bill and we tipped 10 percent. Split the tax equally.", history: [] });
  console.log(`   calls: ${d.calls.map((x) => x.name).join(", ")}`);
  check("payer, tip and extras mode set in one instruction", d.state.payerId === "p1" && d.state.receipt.tip > 0 && d.state.extrasMode === "equal", `payer ${d.state.payerId}, tip ${d.state.receipt.tip}, mode ${d.state.extrasMode}`);
  check("shares add up after the tip", total(d.state) === computeSplit(d.state).grandTotal);
} catch (e) { check("assistant reachable", false, (e as Error).message); }

/* ---------- 3. usage ---------- */
const after = summarize().total;
console.log(`\nThis run: ${after.calls - before.calls} API calls, ${after.input - before.input} tokens in, ${after.output - before.output} out, about $${(after.costUsd - before.costUsd).toFixed(4)}. Logged in CREDITS_LOG.md.`);
console.log(fail ? `\n${fail} check(s) FAILED, ${pass} passed` : `\nAll ${pass} live checks passed`);
process.exit(fail ? 1 : 0);
