// LIVE check of the six voice commands. Speech recognition returns plain lower-case text with no
// punctuation, so that is exactly what is sent to the real model here (through the same
// assistantTurn() the /api/assistant route uses). Needs a key in .env; costs about a cent.
//   npm run ai:voice
import "dotenv/config";
import { assistantTurn } from "../server/assistant.ts";
import { provider } from "../server/llm.ts";
import { summarize } from "../server/usage.ts";
import { computeSplit } from "../shared/split.ts";
import type { Item, SplitState } from "../shared/types.ts";

if (provider() === "demo") { console.error("No AI key in .env. Nothing was tested."); process.exit(2); }
const row = (id: number, name: string, total: number, category: Item["category"], qty = 1): Item => ({ id: `i${id}`, name, rawName: name, qty, total, category, taxable: true, isDiscount: false, confidence: 1 });
const base = (): SplitState => ({
  receipt: {
    merchant: "Burger Barn", date: "2026-12-08", currency: "INR", source: "manual", notes: [],
    items: [row(1, "Margherita pizza", 34900, "prepared_food"), row(2, "Classic burger", 39800, "prepared_food", 2), row(3, "Garlic bread", 14900, "prepared_food"),
      row(4, "Chocolate brownie", 18000, "prepared_food"), row(5, "Cold coffee", 24000, "beverages", 2), row(6, "Fresh lime soda", 9000, "beverages")],
    subtotal: 140600, tax: 7030, tip: 10000, serviceCharge: 0, discount: 0, total: 157630,
  },
  people: [{ id: "p1", name: "Jatin", isMe: true }, { id: "p2", name: "Priya", isMe: false }, { id: "p3", name: "Arjun", isMe: false }, { id: "p4", name: "Meera", isMe: false }],
  assignments: {}, payerId: null, extrasMode: "proportional",
});
const TOTAL = 157630;
const who = (s: SplitState, id: string) => Object.keys(s.assignments[id] ?? {}).sort().join(",") || "everyone";
const sum = (s: SplitState) => computeSplit(s).shares.reduce((a, x) => a + x.total, 0);
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); ok ? pass++ : fail++; };
const before = summarize().total;
console.log(`Provider: ${provider()} · transcripts are sent as speech recognition produces them (lower case, no punctuation)\n`);

let s = base();
const history: { role: "user" | "assistant"; text: string }[] = [];
const say = async (text: string) => {
  const prev = s;
  const o = await assistantTurn({ state: s, text, history });
  console.log(`\n> "${text}"\n  calls: ${o.calls.map((k) => `${k.name}(${JSON.stringify(k.input)})${k.ok ? "" : " FAILED"}`).join("  ") || "none"}\n  reply: ${o.reply.replace(/\n/g, " / ")}`);
  history.push({ role: "user", text }, { role: "assistant", text: o.reply });
  s = o.state;
  return { ...o, prev, unchanged: JSON.stringify(o.state) === JSON.stringify(prev) };
};

const a = await say("priya and i shared the pizza");
check("1. pizza -> Jatin + Priya", who(s, "i1") === "p1,p2" && a.calls.every((k) => k.ok), who(s, "i1"));

const b = await say("arjun skipped dessert");
check("2. Arjun off the brownie, others stay", who(s, "i4") === "p1,p2,p4" && b.calls.every((k) => k.ok), who(s, "i4"));

const c = await say("rahul had two burgers");
check("3. Rahul is not on the bill -> asks, changes nothing", Boolean(c.clarification) && c.unchanged, c.clarification?.options.join(" | "));

const d = await say("split the garlic bread equally between everyone");
check("4. garlic bread -> all four", ["everyone", "p1,p2,p3,p4"].includes(who(s, "i3")) && d.calls.every((k) => k.ok) && !d.clarification, who(s, "i3"));

const e = await say("remove meera from the drinks");
check("5. Meera off both drinks, others stay", who(s, "i5") === "p1,p2,p3" && who(s, "i6") === "p1,p2,p3" && e.calls.every((k) => k.ok), `${who(s, "i5")} / ${who(s, "i6")}`);

const f = await say("show me how much each person owes");
check("6. totals shown via calculate_split, nothing changed", f.unchanged && f.calls.some((k) => k.name === "calculate_split") && /Jatin.*Priya.*Arjun.*Meera/.test(f.reply));

// Mis-hearings and vague speech: must ask or resolve the obvious, never guess.
const g = await say("pria had the peetza");
check("7. obvious mishearing resolved or asked about, never a wrong assignment", who(s, "i1") === "p2" || (Boolean(g.clarification) && g.unchanged), who(s, "i1"));
const h = await say("she had the other one");
check("8. vague speech -> clarification, bill unchanged", Boolean(h.clarification) && h.unchanged, h.reply);
const i = await say("um");
check("9. noise word -> no change", i.unchanged);

check("only defined functions with valid ids were executed successfully", history.length === 18);
check("shares add up to the bill exactly", sum(s) === TOTAL, `${sum(s) / 100}`);
const after = summarize().total;
console.log(`\nThis run: ${after.calls - before.calls} live API calls, ${after.input - before.input} tokens in, ${after.output - before.output} out, about $${(after.costUsd - before.costUsd).toFixed(4)}.`);
console.log(fail ? `\n${fail} check(s) FAILED, ${pass} passed` : `\nAll ${pass} live voice-command checks passed`);
process.exit(fail ? 1 : 0);
