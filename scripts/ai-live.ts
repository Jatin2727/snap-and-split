// End-to-end LIVE test with a known answer: renders a receipt image whose every number we know,
// sends it to the real vision model, and compares field by field. Then runs the split assistant
// on the bill the model read. Needs a key in .env; costs well under a cent.
//   npm run ai:live
// The image is a computer-rendered receipt (skewed, textured), NOT a phone photograph. It proves the
// pipeline and the arithmetic; accuracy on real photos is what `npm run ai:check -- test-receipts` measures.
import "dotenv/config";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { assistantTurn, execute } from "../server/assistant.ts";
import { provider } from "../server/llm.ts";
import { parseReceipt } from "../server/parse.ts";
import { summarize } from "../server/usage.ts";
import { fmt } from "../shared/money.ts";
import { computeSplit, receiptComputedTotal } from "../shared/split.ts";
import type { SplitState } from "../shared/types.ts";

if (provider() === "demo") { console.error("No AI key in .env. Nothing was tested."); process.exit(2); }

const TRUTH = {
  merchant: "TRATTORIA ROMA", date: "2026-12-05",
  rows: [
    ["MARGHERITA PIZZA", 1, 349.0], ["PENNE ARRABIATA PASTA", 1, 289.0], ["GARLIC BREAD", 2, 198.0],
    ["TIRAMISU", 1, 220.0], ["CHOC BROWNIE", 1, 180.0], ["FRESH LIME SODA", 3, 270.0],
  ] as [string, number, number][],
  subtotal: 1506.0, discount: 100.0, tax: 70.3, tip: 150.0, total: 1626.3, // 1506 - 100 + 70.30 (5% GST on 1406) + 150
};
const esc = (s: string) => s.replace(/&/g, "&amp;");
const line = (y: number, l: string, r: string, bold = false) =>
  `<text x="40" y="${y}" font-weight="${bold ? 700 : 400}">${esc(l)}</text><text x="560" y="${y}" text-anchor="end" font-weight="${bold ? 700 : 400}">${r}</text>`;
let y = 250;
const body = TRUTH.rows.map(([n, q, t]) => { y += 44; return line(y, `${q} x ${n}`, t.toFixed(2)); }).join("");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" font-family="Courier New, monospace" font-size="24" fill="#222">
<rect width="600" height="900" fill="#f6f3ea"/>
<text x="300" y="70" text-anchor="middle" font-size="34" font-weight="700">${TRUTH.merchant}</text>
<text x="300" y="105" text-anchor="middle" font-size="20">MG Road, Pune 411001</text>
<text x="300" y="135" text-anchor="middle" font-size="20">GSTIN 27ABCDE1234F1Z5</text>
<text x="40" y="185">Date: 05/12/2026</text><text x="560" y="185" text-anchor="end">Bill No 4471</text>
<text x="40" y="215">Table 7</text><text x="560" y="215" text-anchor="end">20:41</text>
<line x1="40" x2="560" y1="235" y2="235" stroke="#222" stroke-dasharray="6 5"/>${body}
<line x1="40" x2="560" y1="${y + 22}" y2="${y + 22}" stroke="#222" stroke-dasharray="6 5"/>
${line(y + 60, "SUBTOTAL", TRUTH.subtotal.toFixed(2))}${line(y + 100, "DISCOUNT (FESTIVE)", "-" + TRUTH.discount.toFixed(2))}
${line(y + 140, "CGST 2.5%", "35.15")}${line(y + 180, "SGST 2.5%", "35.15")}${line(y + 220, "TIP", TRUTH.tip.toFixed(2))}
<line x1="40" x2="560" y1="${y + 242}" y2="${y + 242}" stroke="#222"/>
<text x="40" y="${y + 285}" font-size="30" font-weight="700">TOTAL  Rs.</text><text x="560" y="${y + 285}" text-anchor="end" font-size="30" font-weight="700">${TRUTH.total.toFixed(2)}</text>
<text x="40" y="${y + 330}" font-size="20">PAID BY UPI    ITEMS: 9</text>
<text x="300" y="${y + 375}" text-anchor="middle" font-size="20">Thank you! Visit again</text></svg>`;
// Make it less clean: rotate a little, soften, add grain, put it on a dark table.
const receiptPng = await sharp(Buffer.from(svg)).rotate(2.5, { background: "#3b2f2a" }).blur(0.6).toBuffer();
const meta = await sharp(receiptPng).metadata();
const grain = await sharp({ create: { width: meta.width!, height: meta.height!, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 14 } } }).png().toBuffer();
const jpeg = await sharp(receiptPng).composite([{ input: grain, blend: "soft-light" }]).extend({ top: 40, bottom: 40, left: 50, right: 50, background: "#3b2f2a" }).jpeg({ quality: 80 }).toBuffer();
const out = path.join(os.tmpdir(), "snapsplit-live-receipt.jpg");
fs.writeFileSync(out, jpeg);
console.log(`Rendered test receipt: ${out}\n`);

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); ok ? pass++ : fail++; };
const before = summarize().total;

/* ---- vision ---- */
console.log("--- LIVE vision");
const { receipt: r, demo } = await parseReceipt(jpeg.toString("base64"), "image/jpeg");
const c = r.currency, p = (n: number) => Math.round(n * 100);
for (const it of r.items) console.log(`   ${it.id}  ${it.name} x${it.qty}  ${fmt(it.total, c)}  [printed: ${it.rawName}] conf ${it.confidence}`);
console.log(`   merchant "${r.merchant}" · date ${r.date} · ${c} · subtotal ${r.subtotal} · tax ${r.tax} · tip ${r.tip} · service ${r.serviceCharge} · discount ${r.discount} · total ${r.total}`);
check("answer came from the live model, not demo data", demo === false && r.source === "ai");
check("store name", /trattoria roma/i.test(r.merchant), r.merchant);
check("date", r.date === TRUTH.date, r.date);
check("currency", c === "INR", c);
const purchases = r.items.filter((i) => !i.isDiscount);
check("6 purchased rows", purchases.length === 6, String(purchases.length));
check("every line price", TRUTH.rows.every(([, , t], i) => purchases[i]?.total === p(t)), purchases.map((i) => i.total / 100).join(", "));
check("every quantity", TRUTH.rows.every(([, q], i) => purchases[i]?.qty === q), purchases.map((i) => i.qty).join(", "));
check("subtotal", r.subtotal === p(TRUTH.subtotal));
check("tax (CGST + SGST added together)", r.tax === p(TRUTH.tax), String(r.tax / 100));
check("tip", r.tip === p(TRUTH.tip), String(r.tip / 100));
const disc = r.discount + r.items.filter((i) => i.isDiscount).reduce((a, i) => a - i.total, 0);
check("discount (as a bill discount or a discount row)", disc === p(TRUTH.discount), String(disc / 100));
check("printed total", r.total === p(TRUTH.total), String((r.total ?? 0) / 100));
check("rows + tax + tip - discount equal the printed total", receiptComputedTotal(r) === r.total, `${receiptComputedTotal(r) / 100}`);

/* ---- assistant ---- */
console.log("\n--- LIVE split assistant, on the bill the model just read");
const start: SplitState = { receipt: r, people: [{ id: "p1", name: "Jatin", isMe: true }, { id: "p2", name: "Priya", isMe: false }, { id: "p3", name: "Arjun", isMe: false }], assignments: {}, payerId: null, extrasMode: "proportional" };
const id = (re: RegExp) => r.items.find((i) => re.test(i.name + " " + i.rawName))?.id ?? "missing";
const [pizza, pasta, bread, tira, brownie] = [id(/pizza/i), id(/pasta|penne/i), id(/bread/i), id(/tiramisu/i), id(/brownie/i)];
const who = (s: SplitState, item: string) => Object.keys(s.assignments[item] ?? {}).sort().join(",") || "everyone";
const sum = (s: SplitState) => computeSplit(s).shares.reduce((a, x) => a + x.total, 0);
const validIds = (calls: { input: unknown }[]) => calls.every((k) => {
  const a = k.input as Record<string, unknown>;
  const ids = [...((a.item_ids as string[]) ?? []), ...(a.item_id ? [a.item_id as string] : [])];
  return ids.every((x) => r.items.some((i) => i.id === x));
});
let s = start;
const history: { role: "user" | "assistant"; text: string }[] = [];
const say = async (text: string) => {
  const o = await assistantTurn({ state: s, text, history });
  console.log(`\n   > ${text}\n   calls: ${o.calls.map((k) => `${k.name}(${JSON.stringify(k.input)})${k.ok ? "" : " FAILED"}`).join("  ") || "none"}\n   reply: ${o.reply.replace(/\n/g, " / ")}`);
  history.push({ role: "user", text }, { role: "assistant", text: o.reply });
  const prev = s; s = o.state; return { ...o, prev };
};

const a = await say("Priya and I shared the pizza, Arjun skipped dessert.");
check("1. pizza shared by Jatin + Priya only", who(s, pizza) === "p1,p2", who(s, pizza));
check("1. Arjun removed from both desserts", who(s, tira) === "p1,p2" && who(s, brownie) === "p1,p2", `${who(s, tira)} / ${who(s, brownie)}`);
check("1. only predefined functions, all valid, all ids real", a.calls.length > 0 && a.calls.every((k) => k.ok) && validIds(a.calls), a.calls.map((k) => k.name).join(","));

const b = await say("Rahul had the bread.");
check("2. unknown person triggers a clarification", Boolean(b.clarification), b.clarification?.options.join(" | "));
check("2. bill unchanged while asking", JSON.stringify(b.state) === JSON.stringify(b.prev));

const d = await say("Split the pasta equally between everyone.");
check("3. pasta shared by all three", ["everyone", "p1,p2,p3"].includes(who(s, pasta)) && d.calls.every((k) => k.ok) && !d.clarification, who(s, pasta));
check("3. pizza and dessert assignments kept", who(s, pizza) === "p1,p2" && who(s, tira) === "p1,p2");

const e = await say("I paid the entire bill.");
check("4. payer is Jatin (set_payer)", s.payerId === "p1" && e.calls.some((k) => k.name === "set_payer"));

// The follow-up to the clarification, on a fresh copy of the bill: answering "Add Rahul" applies the original instruction.
const q = await assistantTurn({ state: start, text: "Rahul had the bread.", history: [] });
const f = await assistantTurn({ state: q.state, text: "Add Rahul", history: [{ role: "user", text: "Rahul had the bread." }, { role: "assistant", text: q.reply }] });
console.log(`\n   > Add Rahul (answering the question)\n   calls: ${f.calls.map((k) => `${k.name}(${JSON.stringify(k.input)})${k.ok ? "" : " FAILED"}`).join("  ")}`);
const rahul = f.state.people.find((x) => x.name === "Rahul");
check("2b. answering 'Add Rahul' adds him and gives him the bread", Boolean(rahul) && who(f.state, bread) === rahul?.id && sum(f.state) === r.total, who(f.state, bread));

/* ---- invalid calls cannot change the bill (executor, no API call) ---- */
const bad = execute(s, [{ name: "wipe_bill", args: {} }, { name: "assign_item", args: { item_ids: ["i999"], people: ["Priya"] } }, { name: "set_payer", args: { person: "Nobody" } }]);
check("invalid function, item id and person are refused; bill unchanged", bad.calls.every((k) => !k.ok) && JSON.stringify(bad.state) === JSON.stringify(s));

/* ---- deterministic maths on the final state ---- */
console.log("\n--- calculation (code, not the model)");
const res = computeSplit(s);
for (const sh of res.shares) console.log(`   ${sh.name}: items ${fmt(sh.items, c)} · tax ${fmt(sh.tax, c)} · tip ${fmt(sh.tip, c)} · discount ${fmt(sh.discount, c)} · total ${fmt(sh.total, c)}`);
const col = (k: "tax" | "tip" | "discount" | "items" | "total") => res.shares.reduce((x, sh) => x + sh[k], 0);
check("tax shares add up to the printed tax", col("tax") === r.tax, `${col("tax") / 100}`);
check("tip shares add up to the printed tip", col("tip") === r.tip, `${col("tip") / 100}`);
check("discount shares add up to the discount", Math.abs(col("discount")) + r.items.filter((i) => i.isDiscount).reduce((x, i) => x - i.total, 0) === p(TRUTH.discount) || Math.abs(col("discount")) === r.discount, `${col("discount") / 100}`);
check("all shares are whole paise", res.shares.every((sh) => Number.isInteger(sh.total)));
check("shares add up to the printed total exactly", sum(s) === r.total && res.mismatch === 0, `${sum(s) / 100} vs ${(r.total ?? 0) / 100}`);
check("bigger eaters pay more tax (proportional)", res.shares[0].tax > res.shares[2].tax, `${res.shares[0].tax} > ${res.shares[2].tax}`);
check("settlements: Priya and Arjun owe Jatin their shares", res.settlements.length === 2 && res.settlements.every((x) => x.to === "p1"), res.settlements.map((x) => `${x.from}->${x.to} ${x.amount / 100}`).join(", "));

const after = summarize().total;
console.log(`\nThis run: ${after.calls - before.calls} live API calls, ${after.input - before.input} tokens in, ${after.output - before.output} out, about $${(after.costUsd - before.costUsd).toFixed(5)} at paid-tier prices. Logged in CREDITS_LOG.md.`);
console.log(fail ? `\n${fail} check(s) FAILED, ${pass} passed` : `\nAll ${pass} live checks passed`);
process.exit(fail ? 1 : 0);
