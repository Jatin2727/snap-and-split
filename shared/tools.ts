// The defined functions the AI split assistant is allowed to call.
// The model never edits totals itself: it calls these, and plain code changes the bill.

import { fmt, toMinor } from "./money.ts";
import { norm } from "./match.ts";
import { computeSplit, sharersOf } from "./split.ts";
import type { Clarification, Person, SplitState } from "./types.ts";

export interface ToolDef {
  name: string;
  description: string;
  input_schema: { type: "object"; properties: Record<string, unknown>; required: string[] };
}

const itemIds = { type: "array", items: { type: "string" }, description: "Item ids exactly as listed in the bill, e.g. [\"i2\",\"i5\"]." };
const peopleNames = { type: "array", items: { type: "string" }, description: "Names exactly as listed under People. Use the name marked (you) for 'I' / 'me'." };

export const TOOL_DEFS: ToolDef[] = [
  {
    name: "assign_item",
    description:
      "Change who shares one or more items. mode 'replace' = exactly these people split the item equally; 'add' = these people join the current sharers; 'remove' = these people stop sharing it (use this for 'X skipped / didn't have Y').",
    input_schema: {
      type: "object",
      properties: { item_ids: itemIds, people: peopleNames, mode: { type: "string", enum: ["replace", "add", "remove"] } },
      required: ["item_ids", "people", "mode"],
    },
  },
  {
    name: "split_item_equally",
    description: "Split one or more items equally between the listed participants. Pass an empty participants list to mean everyone on the bill.",
    input_schema: { type: "object", properties: { item_ids: itemIds, participants: peopleNames }, required: ["item_ids", "participants"] },
  },
  {
    name: "exclude_participant",
    description: "Mark one or more people as NOT sharing the given items ('Arjun skipped dessert'). The other sharers stay as they are.",
    input_schema: { type: "object", properties: { item_ids: itemIds, participants: peopleNames }, required: ["item_ids", "participants"] },
  },
  {
    name: "update_item_share",
    description:
      "Split one item unevenly. Give each sharer a weight (e.g. slices eaten, units taken, or percentages). People not listed do not pay for the item.",
    input_schema: {
      type: "object",
      properties: {
        item_id: { type: "string" },
        shares: {
          type: "array",
          items: {
            type: "object",
            properties: { person: { type: "string" }, weight: { type: "number", description: "Positive number." } },
            required: ["person", "weight"],
          },
        },
      },
      required: ["item_id", "shares"],
    },
  },
  {
    name: "reset_items_to_everyone",
    description: "Make one or more items shared equally by everyone again.",
    input_schema: { type: "object", properties: { item_ids: itemIds }, required: ["item_ids"] },
  },
  {
    name: "add_participant",
    description: "Add a new person to the bill. Only when the user clearly introduces someone new.",
    input_schema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
  },
  {
    name: "remove_participant",
    description: "Remove a person from the bill entirely.",
    input_schema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
  },
  {
    name: "set_payer",
    description: "Record who paid the bill, so the others owe that person.",
    input_schema: { type: "object", properties: { person: { type: "string" } }, required: ["person"] },
  },
  {
    name: "set_tip",
    description: "Set the tip. mode 'amount' = value is money in the bill's currency (e.g. 50 or 4.5); mode 'percent' = value is a percentage of the items subtotal.",
    input_schema: {
      type: "object",
      properties: { mode: { type: "string", enum: ["amount", "percent"] }, value: { type: "number" } },
      required: ["mode", "value"],
    },
  },
  {
    name: "set_extras_mode",
    description: "How tax, tip and fees are shared: 'proportional' to what each person ordered (default) or 'equal' between everyone.",
    input_schema: { type: "object", properties: { mode: { type: "string", enum: ["proportional", "equal"] } }, required: ["mode"] },
  },
  {
    name: "update_item",
    description: "Fix a misread item. Pass only the fields to change; total is money in the bill's currency.",
    input_schema: {
      type: "object",
      properties: { item_id: { type: "string" }, name: { type: "string" }, total: { type: "number" } },
      required: ["item_id"],
    },
  },
  {
    name: "add_item",
    description: "Add an item that is missing from the bill. total is money in the bill's currency.",
    input_schema: {
      type: "object",
      properties: { name: { type: "string" }, total: { type: "number" } },
      required: ["name", "total"],
    },
  },
  {
    name: "remove_item",
    description: "Delete an item that should not be on the bill.",
    input_schema: { type: "object", properties: { item_id: { type: "string" } }, required: ["item_id"] },
  },
  {
    name: "remember_note",
    description:
      "Save a lasting fact about this group for future bills, e.g. 'Arjun is vegetarian' or 'Priya never drinks alcohol'. Only for standing preferences the user states, not one-off choices.",
    input_schema: { type: "object", properties: { note: { type: "string" } }, required: ["note"] },
  },
  {
    name: "calculate_split",
    description: "Read the current per-person totals. Call it before describing amounts to the user.",
    input_schema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "ask_clarification",
    description:
      "Ask the user ONE short question instead of guessing. Use whenever an instruction could mean more than one item or person, names someone not on the bill, or leaves out a needed detail. Call it alone, without other tools in the same turn.",
    input_schema: {
      type: "object",
      properties: {
        question: { type: "string" },
        options: { type: "array", items: { type: "string" }, description: "2-4 short answers the user can tap." },
      },
      required: ["question", "options"],
    },
  },
];

export interface ToolOutcome {
  ok: boolean;
  result: string;
  state: SplitState;
  clarification?: Clarification;
  note?: string;
}

const ME_WORDS = new Set(["me", "i", "myself", "mine", "my", "you", "user"]);

export function findPerson(state: SplitState, name: string): Person | string {
  const n = norm(String(name ?? ""));
  if (!n) return "Empty person name.";
  if (ME_WORDS.has(n)) {
    const me = state.people.find((p) => p.isMe);
    return me ?? "Nobody on the bill is marked as the user ('me').";
  }
  const exact = state.people.filter((p) => norm(p.name) === n);
  if (exact.length === 1) return exact[0];
  const prefix = state.people.filter((p) => norm(p.name).startsWith(n) || n.startsWith(norm(p.name)));
  if (prefix.length === 1) return prefix[0];
  const list = state.people.map((p) => p.name).join(", ") || "(nobody yet)";
  if (exact.length > 1 || prefix.length > 1) return `"${name}" matches more than one person (${list}). Ask the user which one.`;
  return `No person named "${name}" on the bill. People: ${list}. If the user is introducing someone new call add_participant, otherwise ask_clarification.`;
}

function clone(state: SplitState): SplitState {
  return structuredClone(state);
}

function nextId(prefix: string, ids: string[]): string {
  let n = ids.length + 1;
  while (ids.includes(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : v == null ? [] : [v];
}

/** Apply one tool call. Never throws: a bad call returns ok=false with a message the model can act on. */
export function applyTool(prev: SplitState, toolName: string, rawInput: unknown): ToolOutcome {
  let input = { ...((rawInput && typeof rawInput === "object" ? rawInput : {}) as Record<string, unknown>) };
  let name = toolName;
  // Friendly aliases that map onto assign_item.
  if (input.participants !== undefined && input.people === undefined) input.people = input.participants;
  if (input.participant !== undefined && input.person === undefined) input.person = input.participant;
  // Models sometimes send [""] or ["everyone"] for "all of us": blanks are dropped, and for
  // split_item_equally an "everyone" word means the empty list (= everybody on the bill).
  if (Array.isArray(input.people)) {
    let list = input.people.map((p) => String(p ?? "").trim()).filter(Boolean);
    if (name === "split_item_equally" && list.some((p) => /^(everyone|everybody|all|all of us|the group|whole group)$/i.test(p))) list = [];
    input.people = list;
  }
  if (name === "exclude_participant") { name = "assign_item"; input.mode = "remove"; }
  if (name === "split_item_equally") {
    if (asArray(input.people).length === 0) name = "reset_items_to_everyone";
    else { name = "assign_item"; input.mode = "replace"; }
  }
  if (name === "assign_item" && input.mode === undefined) input.mode = "replace";
  const state = clone(prev);
  const fail = (result: string): ToolOutcome => ({ ok: false, result, state: prev });
  const cur = state.receipt.currency;
  const itemById = (id: unknown) => state.receipt.items.find((i) => i.id === String(id));
  const badItems = (ids: unknown[]) => ids.filter((id) => !itemById(id)).map(String);

  switch (name) {
    case "assign_item": {
      const ids = asArray(input.item_ids);
      const mode = String(input.mode);
      if (ids.length === 0) return fail("item_ids is empty.");
      const bad = badItems(ids);
      if (bad.length) return fail(`Unknown item id(s): ${bad.join(", ")}. Use ids from the bill.`);
      if (!["replace", "add", "remove"].includes(mode)) return fail("mode must be replace, add or remove.");
      const people: Person[] = [];
      for (const n of asArray(input.people)) {
        const p = findPerson(state, String(n));
        if (typeof p === "string") return fail(p);
        if (!people.some((x) => x.id === p.id)) people.push(p);
      }
      if (people.length === 0) return fail("people is empty.");
      for (const id of ids.map(String)) {
        const current = sharersOf(state, id);
        let next: Record<string, number>;
        if (mode === "replace") {
          next = Object.fromEntries(people.map((p) => [p.id, 1]));
        } else if (mode === "add") {
          next = Object.fromEntries(current.map((s) => [s.personId, s.weight]));
          for (const p of people) next[p.id] ??= 1;
        } else {
          next = Object.fromEntries(current.filter((s) => !people.some((p) => p.id === s.personId)).map((s) => [s.personId, s.weight]));
          if (Object.keys(next).length === 0) {
            return fail(`Removing them leaves nobody paying for ${itemById(id)!.name}. Ask the user who had it.`);
          }
        }
        const everyone = state.people.length === Object.keys(next).length && Object.values(next).every((w) => w === 1);
        if (everyone) delete state.assignments[id]; else state.assignments[id] = next;
      }
      return { ok: true, state, result: ids.map((id) => `${itemById(id)!.name} is now shared by ${describeSharers(state, String(id))}`).join("; ") };
    }

    case "update_item_share": {
      const item = itemById(input.item_id);
      if (!item) return fail(`Unknown item id "${String(input.item_id)}".`);
      const next: Record<string, number> = {};
      for (const s of asArray(input.shares) as { person?: unknown; participant?: unknown; weight?: unknown }[]) {
        const p = findPerson(state, String(s?.person ?? s?.participant));
        if (typeof p === "string") return fail(p);
        const w = Number(s?.weight);
        if (!Number.isFinite(w) || w < 0) return fail(`Weight for ${p.name} must be a positive number.`);
        if (w > 0) next[p.id] = (next[p.id] ?? 0) + w;
      }
      if (Object.keys(next).length === 0) return fail("At least one person needs a weight above 0.");
      state.assignments[item.id] = next;
      return { ok: true, state, result: `${item.name} is now split ${describeSharers(state, item.id)}` };
    }

    case "reset_items_to_everyone": {
      const ids = asArray(input.item_ids);
      const bad = badItems(ids);
      if (bad.length) return fail(`Unknown item id(s): ${bad.join(", ")}.`);
      for (const id of ids) delete state.assignments[String(id)];
      return { ok: true, state, result: `${ids.map((id) => itemById(id)!.name).join(", ")} ${ids.length > 1 ? "are" : "is"} now shared by everyone` };
    }

    case "add_participant": {
      const nm = String(input.name ?? "").trim();
      if (!nm) return fail("Name is empty.");
      if (state.people.some((p) => norm(p.name) === norm(nm))) return fail(`${nm} is already on the bill.`);
      // Items that were explicitly assigned keep their sharers; "everyone" items now include the new person.
      state.people.push({ id: nextId("p", state.people.map((p) => p.id)), name: nm, isMe: false });
      return { ok: true, state, result: `Added ${nm}. They share every item that is still split between everyone.` };
    }

    case "remove_participant": {
      const p = findPerson(state, String(input.name));
      if (typeof p === "string") return fail(p);
      state.people = state.people.filter((x) => x.id !== p.id);
      for (const id of Object.keys(state.assignments)) {
        delete state.assignments[id][p.id];
        if (Object.keys(state.assignments[id]).length === 0) delete state.assignments[id];
      }
      if (state.payerId === p.id) state.payerId = null;
      return { ok: true, state, result: `Removed ${p.name}. Items only they had are shared by everyone again.` };
    }

    case "set_payer": {
      const p = findPerson(state, String(input.person));
      if (typeof p === "string") return fail(p);
      state.payerId = p.id;
      return { ok: true, state, result: `${p.name} paid the bill.` };
    }

    case "set_tip": {
      const value = Number(input.value);
      if (!Number.isFinite(value) || value < 0) return fail("Tip value must be zero or more.");
      if (input.mode === "percent") {
        if (value > 100) return fail("A tip above 100% looks wrong. Ask the user to confirm.");
        const base = state.receipt.items.reduce((a, i) => a + i.total, 0);
        state.receipt.tip = Math.round((base * value) / 100);
      } else if (input.mode === "amount") {
        state.receipt.tip = toMinor(value, cur);
      } else return fail("mode must be amount or percent.");
      state.receipt.total = null; // the printed total no longer applies once the tip changes
      return { ok: true, state, result: `Tip is now ${fmt(state.receipt.tip, cur)}.` };
    }

    case "set_extras_mode": {
      if (input.mode !== "proportional" && input.mode !== "equal") return fail("mode must be proportional or equal.");
      state.extrasMode = input.mode;
      return { ok: true, state, result: `Tax, tip and fees are now split ${input.mode === "equal" ? "equally" : "in proportion to what each person had"}.` };
    }

    case "update_item": {
      const item = itemById(input.item_id);
      if (!item) return fail(`Unknown item id "${String(input.item_id)}".`);
      if (input.name == null && input.total == null) return fail("Nothing to change: pass name and/or total.");
      if (input.name != null) item.name = String(input.name).trim() || item.name;
      if (input.total != null) {
        const t = Number(input.total);
        if (!Number.isFinite(t)) return fail("total must be a number.");
        item.total = toMinor(t, cur);
        item.confidence = 1;
      }
      return { ok: true, state, result: `${item.id} is now "${item.name}" ${fmt(item.total, cur)}.` };
    }

    case "add_item": {
      const nm = String(input.name ?? "").trim();
      const t = Number(input.total);
      if (!nm || !Number.isFinite(t)) return fail("add_item needs a name and a numeric total.");
      const id = nextId("i", state.receipt.items.map((i) => i.id));
      state.receipt.items.push({ id, name: nm, rawName: nm, qty: 1, total: toMinor(t, cur), category: "other", taxable: true, isDiscount: t < 0, confidence: 1 });
      return { ok: true, state, result: `Added ${id} "${nm}" ${fmt(toMinor(t, cur), cur)}, shared by everyone.` };
    }

    case "remove_item": {
      const item = itemById(input.item_id);
      if (!item) return fail(`Unknown item id "${String(input.item_id)}".`);
      state.receipt.items = state.receipt.items.filter((i) => i.id !== item.id);
      delete state.assignments[item.id];
      return { ok: true, state, result: `Removed "${item.name}".` };
    }

    case "remember_note": {
      const note = String(input.note ?? "").trim();
      if (!note) return fail("Note is empty.");
      return { ok: true, state: prev, result: `Saved for future bills: "${note}"`, note };
    }

    case "calculate_split":
      return { ok: true, state: prev, result: describeSplit(prev) };

    case "ask_clarification": {
      const question = String(input.question ?? "").trim();
      if (!question) return fail("question is empty.");
      let options = asArray(input.options).map(String).filter(Boolean).slice(0, 4);
      if (options.length === 0) {
        // Contextual defaults: "Add <Name>" when the question is about someone not on the bill, else the people.
        const known = new Set(prev.people.map((p) => norm(p.name)));
        const aboutAdding = /not on|isn'?t on|add (?:them|him|her)/i.test(question);
        const SKIP = new Set(["should", "do", "did", "who", "which", "is", "add", "i", "she", "he", "they", "the", "no", "yes"]);
        const stranger = aboutAdding
          ? (question.match(/\b[A-Z][a-z]{1,23}\b/g) ?? []).find((w) => !known.has(norm(w)) && !SKIP.has(w.toLowerCase()))
          : undefined;
        options = stranger ? [`Add ${stranger}`, "No, someone else"] : prev.people.map((p) => p.name).slice(0, 4);
      }
      return { ok: true, state: prev, result: "Question shown to the user.", clarification: { question, options } };
    }

    default:
      return fail(`Unknown tool "${name}".`);
  }
}

export function describeSharers(state: SplitState, itemId: string): string {
  if (state.people.length === 0) return "nobody yet";
  const explicit = state.assignments[itemId];
  if (!explicit || Object.keys(explicit).length === 0) return "everyone";
  const sharers = sharersOf(state, itemId);
  const even = sharers.every((s) => s.weight === sharers[0].weight);
  const nameOf = (id: string) => state.people.find((p) => p.id === id)?.name ?? id;
  return sharers.map((s) => (even ? nameOf(s.personId) : `${nameOf(s.personId)}×${s.weight}`)).join(", ");
}

/** The bill as plain text for the model. Regenerated every turn so it is never stale. */
export function describeState(state: SplitState): string {
  const r = state.receipt;
  const c = r.currency;
  const lines: string[] = [];
  lines.push(`Bill: ${r.merchant || "Unknown merchant"}${r.date ? `, ${r.date}` : ""} (currency ${c})`);
  lines.push("People:");
  if (state.people.length === 0) lines.push("  (nobody added yet)");
  for (const p of state.people) lines.push(`  - ${p.name}${p.isMe ? " (you)" : ""}${state.payerId === p.id ? " [paid]" : ""}`);
  lines.push("Items:");
  for (const i of r.items) {
    const raw = norm(i.rawName) !== norm(i.name) ? ` [printed: ${i.rawName}]` : "";
    lines.push(`  ${i.id}: ${i.name}${raw}${i.qty > 1 ? ` ×${i.qty}` : ""} — ${fmt(i.total, c)} — shared by: ${describeSharers(state, i.id)}`);
  }
  lines.push(`Tax ${fmt(r.tax, c)} | Tip ${fmt(r.tip, c)} | Service ${fmt(r.serviceCharge, c)} | Discount ${fmt(r.discount, c)} | extras split: ${state.extrasMode}`);
  return lines.join("\n");
}

export function describeSplit(state: SplitState): string {
  const res = computeSplit(state);
  const c = state.receipt.currency;
  if (res.shares.length === 0) return "No people on the bill yet.";
  const rows = res.shares.map((s) => `${s.name}: ${fmt(s.total, c)} (items ${fmt(s.items, c)}, tax ${fmt(s.tax, c)}, tip ${fmt(s.tip, c)})`);
  rows.push(`Total: ${fmt(res.grandTotal, c)}`);
  if (res.mismatch !== 0) rows.push(`Warning: this is ${fmt(Math.abs(res.mismatch), c)} ${res.mismatch > 0 ? "more" : "less"} than the printed total.`);
  return rows.join("\n");
}
