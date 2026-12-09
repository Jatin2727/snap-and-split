// Pure helpers of the voice assistant. The microphone itself cannot be unit-tested.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanTranscript, spokenVersion, voiceErrorMessage } from "../src/lib/voice.ts";
import { applyTool } from "../shared/tools.ts";
import { demoReceipt } from "../server/parse.ts";
import type { SplitState } from "../shared/types.ts";

const MONEY = /[₹$€£]|\d+\.\d\d/;

test("spoken replies never contain amounts, ids or half sentences", () => {
  const s: SplitState = { receipt: demoReceipt(), people: [{ id: "p1", name: "Jatin", isMe: true }, { id: "p2", name: "Priya", isMe: false }], assignments: {}, payerId: null, extrasMode: "proportional" };
  const results = [
    applyTool(s, "set_tip", { mode: "amount", value: 150 }).result,
    applyTool(s, "update_item", { item_id: "i3", total: 65 }).result,
    applyTool(s, "add_item", { name: "Chai", total: 40 }).result,
    applyTool(s, "set_payer", { person: "Priya" }).result,
    applyTool(s, "assign_item", { item_ids: ["i4"], people: ["Priya", "Jatin"] }).result,
  ];
  for (const r of results) {
    const said = spokenVersion(`Done: ${r.replace(/\.+$/, "")}.\nNow: Jatin ₹797.48 · Priya ₹797.47`);
    assert.doesNotMatch(said, MONEY, said);
    assert.doesNotMatch(said, /\bi\d+\b| \.|: \.|,\s*,/, `no ids or holes: ${said}`);
    assert.ok(said.length > 5 && said.length <= 200);
  }
  // A result with no amount is read as shown; one with an amount is skipped and announced as on screen.
  assert.equal(spokenVersion("Done: Priya paid the bill.\nNow: Jatin ₹1.00"), "Done: Priya paid the bill.");
  assert.equal(spokenVersion("Done: Priya paid the bill; Tip is now ₹150.00.\nNow: x"), "Done: Priya paid the bill. The amounts are on screen.");
  assert.equal(spokenVersion("Done: Tip is now ₹150.00.\nNow: x"), "Done. The details are on screen.");
  assert.equal(spokenVersion("Now: Jatin ₹634.74 · Priya ₹634.72"), "The updated shares are on screen.");
  // Questions are read exactly.
  assert.equal(spokenVersion("Rahul isn't on this bill. Should I add them?"), "Rahul isn't on this bill. Should I add them?");
  // Long replies are cut at a clause, not mid-word.
  const long = spokenVersion(`Done: ${Array.from({ length: 12 }, (_, i) => `Item number ${i} is now shared by Jatin, Priya`).join("; ")}.`);
  assert.ok(long.length <= 200 && long.endsWith("The rest is on screen."));
});

test("transcripts are tidied without changing the words; every error has a message with a way forward", () => {
  assert.equal(cleanTranscript("  priya  and i shared   the pizza "), "Priya and i shared the pizza");
  assert.equal(cleanTranscript("   "), "");
  for (const code of ["not-allowed", "service-not-allowed", "audio-capture", "network", "no-speech", "empty", "language-not-supported", "something-new"]) {
    assert.match(voiceErrorMessage(code), /type|try again|tap the mic/i, code);
  }
  assert.match(voiceErrorMessage("not-allowed"), /site settings/);
});
