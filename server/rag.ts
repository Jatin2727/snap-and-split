// Retrieval for Crumbs. Two stores, both searched with BM25 (no embeddings service needed):
//   1. KB      — receipt abbreviations -> readable names (server/kb.ts)
//   2. Memory  — saved bills and "household notes" (data/store.json), used by the assistant and by Insights

import fs from "node:fs";
import path from "node:path";
import { fmt } from "../shared/money.ts";
import { isAbbrev, norm, tokens } from "../shared/match.ts";
import { computeSplit } from "../shared/split.ts";
import { describeSharers } from "../shared/tools.ts";
import type { Category, Item, SplitState } from "../shared/types.ts";
import { KB, type KbEntry } from "./kb.ts";

/* ----------------------------- 1. abbreviation KB ----------------------------- */

const ABBR = new Map<string, KbEntry>();
for (const e of KB) for (const a of e.abbr) if (!ABBR.has(a)) ABBR.set(a, e);

const SIZE = /^\d+([.,]\d+)?(kg|g|gm|gms|ml|l|lt|ltr|oz|lb|lbs|ct|pk|pc|pcs)?$/;

function lookupToken(tok: string): KbEntry | undefined {
  const hit = ABBR.get(tok);
  if (hit) return hit;
  if (tok.length < 3) return undefined;
  // Only guess for tokens that look like shorthand (vowels dropped: "mlk", "chkn"). A normal word or a
  // brand such as "coca" is left alone: guessing turned "Coca-Cola" into "Cocktail cola" on a real receipt.
  if ((tok.match(/[aeiou]/g) ?? []).length > 1) return undefined;
  // Unknown abbreviation: accept a KB word only if exactly one is a plausible expansion.
  const cands = KB.filter((e) => e.kind === "word" && isAbbrev(tok, norm(e.name).split(" ")[0]) && tok.length >= Math.ceil(norm(e.name).split(" ")[0].length / 2));
  return cands.length === 1 ? cands[0] : undefined;
}

export interface Expansion { name: string; category?: Category; matched: number; changed: number; total: number }

/** "ORG BNNA 2LB" -> { name: "Organic bananas 2lb", category: "produce" } */
export function expandName(raw: string): Expansion {
  const toks = tokens(raw);
  let matched = 0;
  let changed = 0; // tokens the KB actually rewrote ("mlk" -> "milk"), not ones it merely recognised
  let category: Category | undefined;
  const out = toks.map((t) => {
    if (SIZE.test(t)) return t;
    const e = lookupToken(t);
    if (!e) return t;
    if (norm(e.name) !== t) changed++;
    matched++;
    if (e.category && !category) category = e.category;
    return e.name;
  });
  const words = toks.filter((t) => !SIZE.test(t)).length;
  const name = out.join(" ");
  return { name: name.charAt(0).toUpperCase() + name.slice(1), category, matched, changed, total: words };
}

/**
 * Retrieval-augmented clean-up of what the vision model read.
 * If the model left a name as printed (or was unsure), use the KB expansion; fill a missing category.
 */
export function normalizeItems(items: Item[]): { items: Item[]; expanded: number } {
  let expanded = 0;
  const next = items.map((item) => {
    const ex = expandName(item.rawName || item.name);
    const untouched = norm(item.name) === norm(item.rawName);
    const out = { ...item };
    // Rewrite the name only when the KB decoded real shorthand; an already readable name stays as the model wrote it.
    if (ex.changed > 0 && ex.matched >= ex.total / 2 && (untouched || item.confidence < 0.6)) {
      out.name = ex.name;
      expanded++;
    }
    if (out.category === "other" && ex.category) out.category = ex.category;
    return out;
  });
  return { items: next, expanded };
}

/* ----------------------------- 2. memory store ----------------------------- */

export interface SavedBill {
  id: string;
  savedAt: string;
  state: SplitState;
}
interface Store { bills: SavedBill[]; notes: { id: string; text: string; at: string }[] }

const STORE = path.join(process.env.DATA_DIR || path.join(process.cwd(), "data"), "store.json");

function load(): Store {
  try { return JSON.parse(fs.readFileSync(STORE, "utf8")) as Store; } catch { return { bills: [], notes: [] }; }
}
function save(s: Store): void {
  fs.mkdirSync(path.dirname(STORE), { recursive: true });
  fs.writeFileSync(STORE, JSON.stringify(s, null, 2));
}

export function saveBill(state: SplitState): SavedBill {
  const s = load();
  const bill: SavedBill = { id: `b${Date.now().toString(36)}`, savedAt: new Date().toISOString(), state };
  s.bills.push(bill);
  save(s);
  return bill;
}
export function listBills(): SavedBill[] { return load().bills.slice().reverse(); }
export function deleteBill(id: string): void { const s = load(); s.bills = s.bills.filter((b) => b.id !== id); save(s); }
export function listNotes() { return load().notes; }
export function addNote(text: string): void {
  const s = load();
  if (s.notes.some((n) => norm(n.text) === norm(text))) return;
  s.notes.push({ id: `n${Date.now().toString(36)}`, text, at: new Date().toISOString() });
  save(s);
}
export function deleteNote(id: string): void { const s = load(); s.notes = s.notes.filter((n) => n.id !== id); save(s); }

/* ----------------------------- BM25 ----------------------------- */

export interface Chunk { id: string; kind: "bill" | "item" | "note"; text: string }

const STOP = new Set("a an the of and or to in on for with is was were did do does how much many what who we our us i me my by at it this that from have had has".split(" "));
const terms = (s: string) => tokens(s).filter((t) => !STOP.has(t)).map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t));

export function search(chunks: Chunk[], query: string, k = 8): (Chunk & { score: number })[] {
  const q = [...new Set(terms(query))];
  if (q.length === 0 || chunks.length === 0) return [];
  const docs = chunks.map((c) => terms(c.text));
  const avg = docs.reduce((a, d) => a + d.length, 0) / docs.length || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  const k1 = 1.4, b = 0.75, N = docs.length;
  return chunks
    .map((c, i) => {
      const d = docs[i];
      let score = 0;
      for (const t of q) {
        const f = d.filter((x) => x === t || (t.length >= 4 && x.startsWith(t))).length;
        if (!f) continue;
        const idf = Math.log(1 + (N - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
        score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avg));
      }
      return { ...c, score };
    })
    .filter((c) => c.score > 0)
    .sort((a, b2) => b2.score - a.score)
    .slice(0, k);
}

/** Flatten saved bills and notes into searchable text chunks. */
export function buildChunks(): Chunk[] {
  const s = load();
  const chunks: Chunk[] = [];
  for (const n of s.notes) chunks.push({ id: n.id, kind: "note", text: `Note: ${n.text}` });
  for (const bill of s.bills) {
    const st = bill.state, r = st.receipt, c = r.currency;
    const date = r.date || bill.savedAt.slice(0, 10);
    const res = computeSplit(st);
    chunks.push({
      id: bill.id, kind: "bill",
      text: `Bill ${date} at ${r.merchant || "unknown store"}: total ${fmt(res.grandTotal, c)}. ` +
        res.shares.map((p) => `${p.name} owed ${fmt(p.total, c)}`).join("; ") +
        (st.payerId ? `. Paid by ${st.people.find((p) => p.id === st.payerId)?.name}.` : "."),
    });
    for (const it of r.items) {
      chunks.push({
        id: `${bill.id}:${it.id}`, kind: "item",
        text: `${date} ${r.merchant}: ${it.name} (${it.category.replace("_", " ")}) ${fmt(it.total, c)} — shared by ${describeSharers(st, it.id)}`,
      });
    }
  }
  return chunks;
}

/** Notes that matter for the bill being split right now (matched on people and item names). */
export function relevantNotes(state: SplitState, k = 5): string[] {
  const notes = listNotes();
  if (notes.length === 0) return [];
  const query = [...state.people.map((p) => p.name), ...state.receipt.items.map((i) => `${i.name} ${i.category}`)].join(" ");
  const hits = search(notes.map((n) => ({ id: n.id, kind: "note" as const, text: n.text })), query, k);
  // Notes are few and short: if nothing matched lexically, still pass the most recent ones.
  return (hits.length ? hits.map((h) => h.text) : notes.slice(-3).map((n) => n.text));
}

/** Exact numbers for Insights, computed in code so the model never has to add things up. */
export function aggregates(): string {
  const s = load();
  if (s.bills.length === 0) return "No saved bills yet.";
  const byCur: Record<string, { total: number; cat: Record<string, number>; person: Record<string, number>; month: Record<string, number>; store: Record<string, number>; bills: number }> = {};
  for (const bill of s.bills) {
    const st = bill.state, c = st.receipt.currency;
    const a = (byCur[c] ??= { total: 0, cat: {}, person: {}, month: {}, store: {}, bills: 0 });
    const res = computeSplit(st);
    const month = (st.receipt.date || bill.savedAt).slice(0, 7);
    a.bills++; a.total += res.grandTotal;
    a.month[month] = (a.month[month] ?? 0) + res.grandTotal;
    a.store[st.receipt.merchant || "unknown"] = (a.store[st.receipt.merchant || "unknown"] ?? 0) + res.grandTotal;
    for (const it of st.receipt.items) a.cat[it.category] = (a.cat[it.category] ?? 0) + it.total;
    for (const p of res.shares) a.person[p.name] = (a.person[p.name] ?? 0) + p.total;
  }
  const out: string[] = [];
  for (const [c, a] of Object.entries(byCur)) {
    const list = (o: Record<string, number>) => Object.entries(o).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${fmt(v, c)}`).join(", ");
    out.push(`[${c}] ${a.bills} bills, total ${fmt(a.total, c)}`);
    out.push(`  per person: ${list(a.person)}`);
    out.push(`  per category (items only): ${list(a.cat)}`);
    out.push(`  per month: ${list(a.month)}`);
    out.push(`  per store: ${list(a.store)}`);
  }
  return out.join("\n");
}
