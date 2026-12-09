import assert from "node:assert/strict";
import { test } from "node:test";
import { allocate, toMinor } from "../shared/money.ts";
import { computeSplit } from "../shared/split.ts";
import { applyTool } from "../shared/tools.ts";
import type { SplitState } from "../shared/types.ts";
import { assistantTurn, execute } from "../server/assistant.ts";
import { ruleBasedPlan } from "../server/fallback-nlp.ts";
import { demoReceipt, toReceipt } from "../server/parse.ts";
import { expandName, normalizeItems } from "../server/rag.ts";

const base = (): SplitState => ({
  receipt: { ...demoReceipt(), items: normalizeItems(demoReceipt().items).items },
  people: [{ id: "p1", name: "Jatin", isMe: true }, { id: "p2", name: "Priya", isMe: false }, { id: "p3", name: "Arjun", isMe: false }],
  assignments: {}, payerId: null, extrasMode: "proportional",
});
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const say = (s: SplitState, text: string) => execute(s, ruleBasedPlan(s, text));

test("allocate never loses or invents a cent", () => {
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(allocate(-100, [1, 1, 1]), [-34, -33, -33]);
  for (const total of [1, 7, 999, 159495, 100001]) for (const w of [[1, 1], [1, 2, 3], [5, 1, 1, 1], [0.3, 0.7]]) {
    assert.equal(sum(allocate(total, w)), total);
  }
  assert.equal(toMinor(1.005, "USD"), 101);
  assert.equal(toMinor(19.99, "USD"), 1999);
});

test("demo receipt: totals reconcile with the printed total", () => {
  const res = computeSplit(base());
  assert.equal(res.grandTotal, 159495);
  assert.equal(res.mismatch, 0);
  assert.equal(sum(res.shares.map((s) => s.total)), res.grandTotal);
});

test("KB expands receipt abbreviations", () => {
  assert.equal(expandName("ORG BNNA 1KG").name, "Organic bananas 1kg");
  assert.equal(expandName("CHKN BRST BNLS 500G").category, "meat");
  assert.match(base().receipt.items[3].name, /pizza/i);
});

test("brief example: 'Priya and I shared the pizza, Arjun skipped dessert'", () => {
  const out = say(base(), "Priya and I shared the pizza, Arjun skipped dessert");
  assert.equal(out.clarification, null);
  assert.deepEqual(out.calls.map((c) => c.name), ["assign_item", "exclude_participant"]);
  assert.ok(out.calls.every((c) => c.ok));
  assert.deepEqual(Object.keys(out.state.assignments.i4).sort(), ["p1", "p2"]); // pizza: Jatin + Priya
  assert.deepEqual(Object.keys(out.state.assignments.i7).sort(), ["p1", "p2"]); // ice cream: not Arjun
  const res = computeSplit(out.state);
  assert.equal(sum(res.shares.map((s) => s.total)), 159495);
  assert.ok(res.shares[2].total < res.shares[0].total);
});

test("ambiguous or unknown input asks instead of guessing", () => {
  const s = base();
  s.receipt.items.push({ ...s.receipt.items[3], id: "i11", name: "Frozen pepperoni pizza", rawName: "FRZ PEP PZA" });
  const two = say(s, "Priya had the pizza");
  assert.ok(two.clarification, "two pizzas -> question");
  assert.deepEqual(two.state, s, "nothing changed while asking");
  const stranger = say(base(), "Rahul had the bread");
  assert.match(stranger.clarification!.question, /Rahul/);
  const missing = say(base(), "Priya had the sushi");
  assert.ok(missing.clarification);
});

test("clarification answer is applied on the next turn", async () => {
  const s = base();
  const first = await assistantTurn({ state: s, text: "Rahul had the bread", history: [] });
  assert.ok(first.clarification);
  const second = await assistantTurn({
    state: first.state, text: "Add Rahul",
    history: [{ role: "user", text: "Rahul had the bread" }, { role: "assistant", text: first.reply }],
  });
  assert.equal(second.state.people.length, 4);
  assert.deepEqual(Object.keys(second.state.assignments.i3), [second.state.people[3].id]);
});

test("payer, tip, weights, exclusions keep the bill consistent", () => {
  let s = say(base(), "I paid the entire bill").state;
  assert.equal(s.payerId, "p1");
  assert.equal(computeSplit(s).settlements.length, 2);
  s = applyTool(s, "update_item_share", { item_id: "i1", shares: [{ participant: "Priya", weight: 2 }, { participant: "me", weight: 1 }] }).state;
  s = applyTool(s, "set_tip", { mode: "percent", value: 10 }).state;
  const res = computeSplit(s);
  assert.equal(sum(res.shares.map((x) => x.total)), res.grandTotal);
  assert.equal(res.grandTotal, 151900 + 7595 + 15190);
  const bad = applyTool(s, "exclude_participant", { item_ids: ["i2"], participants: ["Jatin", "Priya", "Arjun"] });
  assert.equal(bad.ok, false, "cannot leave an item with nobody paying");
  assert.equal(applyTool(s, "assign_item", { item_ids: ["zz"], participants: ["Priya"] }).ok, false);
});

test("receipt JSON is validated; non-receipts are rejected", () => {
  assert.throws(() => toReceipt({ is_receipt: false, items: [] }, "ai"));
  const r = toReceipt({ merchant: "Cafe", currency: "usd", items: [{ raw_name: "LATTE", name: "Latte", total: "4.50" }, { raw_name: "COUPON", name: "Coupon", total: 1, is_discount: true }], tax: 0.36, total: 3.86 }, "ai");
  assert.equal(r.currency, "USD");
  assert.equal(r.items[0].total, 450);
  assert.equal(r.items[1].total, -100);
  assert.equal(r.subtotal, null);
});

test("pronouns are never offered as new participants; the answer fills them in", async () => {
  for (const word of ["She", "He", "They"]) {
    const out = say(base(), `${word} had the snacks`);
    assert.ok(out.clarification, `${word} -> question`);
    assert.doesNotMatch(out.clarification!.question, /isn't on this bill/);
    assert.deepEqual(out.clarification!.options, ["Jatin", "Priya", "Arjun"]);
  }
  const first = await assistantTurn({ state: base(), text: "She had the snacks", history: [] });
  const second = await assistantTurn({
    state: first.state, text: "Priya",
    history: [{ role: "user", text: "She had the snacks" }, { role: "assistant", text: first.reply }],
  });
  assert.deepEqual(Object.keys(second.state.assignments.i6), ["p2"]);
});

test("clarifications always carry quick replies, including 'Add Rahul'", () => {
  assert.deepEqual(say(base(), "Rahul had the bread").clarification!.options, ["Add Rahul", "No, someone else"]);
  // An LLM that forgets to send options still gets contextual ones.
  const noOpts = applyTool(base(), "ask_clarification", { question: "Rahul isn't on this bill. Should I add them?" });
  assert.deepEqual(noOpts.clarification!.options, ["Add Rahul", "No, someone else"]);
  const which = applyTool(base(), "ask_clarification", { question: "Who paid the bill?" });
  assert.deepEqual(which.clarification!.options, ["Jatin", "Priya", "Arjun"]);
});

test("KB leaves readable names and brands alone (real receipt: 'Coca-Cola' became 'Cocktail cola')", () => {
  const row = (name: string) => ({ id: "x", name, rawName: name, qty: 1, total: 100, category: "other" as const, taxable: true, isDiscount: false, confidence: 1 });
  for (const name of ["Coca-Cola 750ml", "Tomato (1 kg)", "Amul Milk 1L", "Lay's Classic 52g", "Paneer 200g", "Whole Wheat Bread", "Banana (1 kg)"]) {
    assert.equal(normalizeItems([row(name)]).items[0].name, name);
  }
  assert.equal(normalizeItems([row("Coca-Cola 750ml")]).items[0].category, "beverages");
  // Real shorthand is still decoded.
  assert.match(normalizeItems([row("ORG BNNA 1KG")]).items[0].name, /Organic bananas/i);
  assert.match(normalizeItems([row("CHKN BRST BNLS 500G")]).items[0].name, /Chicken breast/i);
});

test("voice-style commands in demo mode: remove from, show what everyone owes", () => {
  const s = base();
  const removed = say(s, "Remove Arjun from the snacks");
  assert.deepEqual(removed.calls.map((c) => [c.name, c.ok]), [["exclude_participant", true]]);
  assert.ok(!("p3" in removed.state.assignments.i6));
  for (const q of ["Show me how much each person owes", "How much does everyone owe?", "show the split"]) {
    const shown = say(s, q);
    assert.deepEqual(shown.calls.map((c) => c.name), ["calculate_split"], q);
    assert.deepEqual(shown.state, s, "asking for totals changes nothing");
  }
  assert.ok(say(s, "Remove Meera from the drinks").clarification, "Meera is not on this bill -> ask");
});
