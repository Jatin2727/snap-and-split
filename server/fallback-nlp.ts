// Demo-mode assistant (no API key): a small rule-based parser that produces the SAME function calls
// the LLM would, so the whole flow can be shown offline. Clearly labelled "demo" in the UI.

import { norm, rank } from "../shared/match.ts";
import { findPerson } from "../shared/tools.ts";
import type { Item, SplitState } from "../shared/types.ts";
import type { Turn } from "./assistant.ts";
import type { FnCall } from "./llm.ts";

const GROUPS: Record<string, (i: Item) => boolean> = {
  dessert: (i) => /ice cream|icrm|cake|brownie|dessert|gulab|kulfi|pastry|sundae|pudding|chocolate/i.test(`${i.name} ${i.rawName}`),
  drinks: (i) => i.category === "beverages" || i.category === "alcohol",
  alcohol: (i) => i.category === "alcohol",
  meat: (i) => i.category === "meat",
  snacks: (i) => i.category === "snacks",
};
const GROUP_ALIASES: Record<string, string> = { desserts: "dessert", drink: "drinks", beverages: "drinks", booze: "alcohol", beer: "alcohol", "non veg": "meat", nonveg: "meat" };

// Words that stand in for a person. Never offer to add these as a new participant.
const PRONOUNS = /^(she|he|they|them|her|him|his|hers|their|theirs|we|us|our|ours|it|someone|somebody|anyone|anybody|nobody|the rest|the others|others|everyone else|that guy|this guy|the girls|the guys|the boys)$/;

const ask = (question: string, options: string[]): FnCall[] => [{ name: "ask_clarification", args: { question, options: options.slice(0, 4) } }];

function findItems(state: SplitState, phrase: string): { ids: string[] } | { ask: FnCall[] } {
  const p = norm(phrase).replace(/^(the|a|an|some|any|all the|all)\s+/, "").replace(/\s+(too|also|as well|equally|evenly)$/, "");
  const items = state.receipt.items.filter((i) => !i.isDiscount);
  const group = GROUPS[GROUP_ALIASES[p] ?? p];
  if (group) {
    const hit = items.filter(group);
    if (hit.length) return { ids: hit.map((i) => i.id) };
  }
  const ranked = rank(p, items, (i) => `${i.name} ${i.rawName}`).filter((c) => c.score >= 0.45);
  if (ranked.length === 0) {
    return { ask: ask(`I couldn't find "${p}" on the bill. Which item do you mean?`, items.slice(0, 4).map((i) => i.name)) };
  }
  const close = ranked.filter((c) => ranked[0].score - c.score < 0.12);
  if (close.length > 1) return { ask: ask(`Which one do you mean by "${p}"?`, close.map((c) => c.value.name)) };
  return { ids: [ranked[0].value.id] };
}

function findPeople(state: SplitState, phrase: string): { names: string[]; everyone: boolean } | { ask: FnCall[] } {
  const p = norm(phrase);
  if (/^(everyone|everybody|all|we all|all of us|the group)$/.test(p)) return { names: [], everyone: true };
  const names: string[] = [];
  for (const part of p.split(/\s*(?:,| and | n | with )\s*/).map((s) => s.trim()).filter(Boolean)) {
    const person = findPerson(state, part);
    if (typeof person === "string") {
      if (PRONOUNS.test(part)) return { ask: ask(`Who do you mean by "${part}"?`, state.people.map((x) => x.name)) };
      if (!/^[a-z][a-z' -]{1,23}$/.test(part)) return { ask: ask("Who do you mean?", state.people.map((x) => x.name)) };
      const pretty = part.charAt(0).toUpperCase() + part.slice(1);
      return { ask: ask(`${pretty} isn't on this bill. Should I add them?`, [`Add ${pretty}`, "No, someone else"]) };
    }
    names.push(person.name);
  }
  return names.length ? { names, everyone: false } : { ask: ask("Who do you mean?", state.people.map((x) => x.name)) };
}

function clauses(text: string): string[] {
  const VERB = /\b(shared|share|split|divide|had|have|ate|got|took|ordered|bought|drank|skipped|skip|paid|pay|didn.?t|did not|tip|add|is|remove|take|drop|exclude|show|tell|owe|owes)\b/i;
  const out: string[] = [];
  for (const sentence of text.split(/[.;!\n]|\bbut\b|\band then\b/i)) {
    let carry = "";
    for (const piece of sentence.split(",")) {
      const cur = carry ? `${carry}, ${piece}` : piece;
      if (VERB.test(piece)) { out.push(cur.trim()); carry = ""; } else carry = cur;
    }
    if (carry.trim()) { if (out.length) out[out.length - 1] += `, ${carry}`; else out.push(carry.trim()); }
  }
  return out.filter(Boolean);
}

function planClause(state: SplitState, raw: string): FnCall[] {
  const c = norm(raw);
  let m: RegExpMatchArray | null;

  if ((m = c.match(/^add (\w+)$/))) return [{ name: "add_participant", args: { name: m[1].charAt(0).toUpperCase() + m[1].slice(1) } }];

  if ((m = c.match(/tip (?:of |is |was |to )?(\d+(?:\.\d+)?)\s*(percent)?/))) {
    return [{ name: "set_tip", args: { mode: m[2] || /%/.test(raw) ? "percent" : "amount", value: Number(m[1]) } }];
  }
  if ((m = c.match(/(?:split|divide|share) (?:the )?(?:tax|tip|extras|fees).*?(proportionally|proportional|equally|evenly)/))) {
    return [{ name: "set_extras_mode", args: { mode: m[1].startsWith("prop") ? "proportional" : "equal" } }];
  }
  // "Show me how much each person owes" / "what does everyone owe": read the totals, change nothing.
  if (/\b(how much|what) (does|do|did|is|are)?.*\b(owe|owes|pay|share|shares)\b|^(show|tell|give)( me)? .*\b(owes?|split|shares?|totals?|breakdown)\b|^(calculate|show)( the)? split$/.test(c)) {
    return [{ name: "calculate_split", args: {} }];
  }
  // "Remove Meera from the drinks" / "take Arjun off the dessert"
  if ((m = c.match(/^(?:remove|take|drop|exclude) (.*?) (?:from|off|out of) (.*)$/))) {
    const who = findPeople(state, m[1]);
    if ("ask" in who) return who.ask;
    const it = findItems(state, m[2]);
    if ("ask" in it) return it.ask;
    return [{ name: "exclude_participant", args: { item_ids: it.ids, participants: who.everyone ? state.people.map((p) => p.name) : who.names } }];
  }
  if ((m = c.match(/^(.*?) paid\b/))) {
    const who = findPeople(state, m[1]);
    if ("ask" in who) return who.ask;
    if (who.names.length !== 1) return ask("Who paid the bill?", state.people.map((p) => p.name));
    return [{ name: "set_payer", args: { participant: who.names[0] } }];
  }
  if ((m = c.match(/^(.*?) (?:is|am|are) (?:a )?(vegetarian|vegan|veg)\b/))) {
    const who = findPeople(state, m[1]);
    if ("ask" in who) return who.ask;
    const meat = state.receipt.items.filter(GROUPS.meat).map((i) => i.id);
    const calls: FnCall[] = who.names.map((n) => ({ name: "remember_note", args: { note: `${n} is ${m![2] === "veg" ? "vegetarian" : m![2]}` } }));
    if (meat.length) calls.push({ name: "exclude_participant", args: { item_ids: meat, participants: who.names } });
    return calls;
  }
  if ((m = c.match(/^(.*?) (?:skipped|skip|passed on|didnt (?:have|eat|drink|want|take)|did not (?:have|eat|drink|want|take)) (.*)$/))) {
    const who = findPeople(state, m[1]);
    if ("ask" in who) return who.ask;
    const it = findItems(state, m[2]);
    if ("ask" in it) return it.ask;
    return [{ name: "exclude_participant", args: { item_ids: it.ids, participants: who.everyone ? state.people.map((p) => p.name) : who.names } }];
  }
  if ((m = c.match(/^(?:split|divide|share) (.*?) (?:equally |evenly )?(?:between|among|amongst|with) (.*)$/))) {
    const it = findItems(state, m[1]);
    if ("ask" in it) return it.ask;
    const who = findPeople(state, m[2]);
    if ("ask" in who) return who.ask;
    return [{ name: "split_item_equally", args: { item_ids: it.ids, participants: who.everyone ? [] : who.names } }];
  }
  if ((m = c.match(/^(?:add|assign|give|put) (.*?) (?:to|on) (.*)$/))) {
    const it = findItems(state, m[1]);
    if ("ask" in it) return it.ask;
    const who = findPeople(state, m[2]);
    if ("ask" in who) return who.ask;
    return who.everyone
      ? [{ name: "split_item_equally", args: { item_ids: it.ids, participants: [] } }]
      : [{ name: "assign_item", args: { item_ids: it.ids, participants: who.names, mode: "replace" } }];
  }
  if ((m = c.match(/^(.*?) (?:shared|share|split|had|have|ate|got|took|ordered|bought|drank) (.*)$/))) {
    const who = findPeople(state, m[1]);
    if ("ask" in who) return who.ask;
    const it = findItems(state, m[2]);
    if ("ask" in it) return it.ask;
    return who.everyone
      ? [{ name: "split_item_equally", args: { item_ids: it.ids, participants: [] } }]
      : [{ name: "assign_item", args: { item_ids: it.ids, participants: who.names, mode: "replace" } }];
  }
  return [];
}

export function ruleBasedPlan(state: SplitState, text: string, history: Turn[] = []): FnCall[] {
  // If we just asked a question, read this message as the answer to it.
  const lastA = [...history].reverse().find((t) => t.role === "assistant");
  const lastU = [...history].reverse().find((t) => t.role === "user");
  if (lastA && lastU && lastA === history[history.length - 1] && /\?$/.test(lastA.text.trim())) {
    const a = norm(text);
    const add = a.match(/^add (\w+)$/);
    if (add) {
      const name = add[1].charAt(0).toUpperCase() + add[1].slice(1);
      const next = { ...state, people: [...state.people, { id: "tmp", name, isMe: false }] };
      return [{ name: "add_participant", args: { name } }, ...ruleBasedPlan(next, lastU.text)];
    }
    const item = state.receipt.items.find((i) => norm(i.name) === a);
    if (item) {
      // Re-run the earlier instruction, with the ambiguous phrase pinned to the chosen item.
      const only = { ...state, receipt: { ...state.receipt, items: [item] } };
      const replan = ruleBasedPlan(only, lastU.text);
      if (replan.length && replan[0].name !== "ask_clarification") return replan;
    }
    const person = findPerson(state, text);
    // "Who do you mean by "she"?" -> "Priya": re-run the earlier instruction with the name filled in.
    const pron = lastA.text.match(/Who do you mean by "([^"]+)"/i);
    if (typeof person !== "string" && pron) {
      const word = pron[1].replace(/[^a-z ]/gi, ""); // pronouns are plain words, so no regex escaping is needed
      const filled = lastU.text.replace(new RegExp(`\\b${word}\\b`, "i"), person.name);
      if (filled !== lastU.text) return ruleBasedPlan(state, filled);
    }
    if (typeof person !== "string" && /who paid/i.test(lastA.text)) return [{ name: "set_payer", args: { participant: person.name } }];
  }

  const plan: FnCall[] = [];
  for (const clause of clauses(text)) {
    const calls = planClause(state, clause);
    if (calls[0]?.name === "ask_clarification") return calls; // ask first, change nothing
    plan.push(...calls);
  }
  return plan;
}
