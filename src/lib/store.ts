// Local persistence (localStorage) + small helpers shared by the screens.

import { fmt } from "../../shared/money.ts";
import { computeSplit } from "../../shared/split.ts";
import { describeSharers } from "../../shared/tools.ts";
import type { Clarification, Receipt, SplitState, ToolCallLog } from "../../shared/types.ts";

export interface Profile { name: string; payId: string; sounds: boolean }
export interface SavedBill { id: string; savedAt: string; state: SplitState; paid: Record<string, boolean> }
export interface ChatMsg { role: "user" | "assistant"; text: string; calls?: ToolCallLog[]; clarification?: Clarification | null }

const get = <T,>(key: string, fallback: T): T => {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
};
const set = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ } };

export const db = {
  profile: () => get<Profile | null>("ss.profile", null),
  setProfile: (p: Profile) => set("ss.profile", p),
  friends: () => get<string[]>("ss.friends", []),
  setFriends: (f: string[]) => set("ss.friends", [...new Set(f.map((x) => x.trim()).filter(Boolean))]),
  bills: () => get<SavedBill[]>("ss.bills", []),
  setBills: (b: SavedBill[]) => set("ss.bills", b),
  draft: () => get<{ state: SplitState; paid: Record<string, boolean>; chat: ChatMsg[] } | null>("ss.draft", null),
  setDraft: (d: { state: SplitState; paid: Record<string, boolean>; chat: ChatMsg[] } | null) => set("ss.draft", d),
  currentId: () => get<string | null>("ss.currentId", null),
  setCurrentId: (id: string | null) => set("ss.currentId", id),
  reset: () => Object.keys(localStorage).filter((k) => k.startsWith("ss.")).forEach((k) => localStorage.removeItem(k)),
};

export function newState(receipt: Receipt, profile: Profile, friends: string[]): SplitState {
  const names = [profile.name, ...friends.filter((f) => f.toLowerCase() !== profile.name.toLowerCase())];
  return {
    receipt,
    people: names.map((name, i) => ({ id: `p${i + 1}`, name, isMe: i === 0, ...(i === 0 && profile.payId ? { payId: profile.payId } : {}) })),
    assignments: {},
    payerId: null,
    extrasMode: "proportional",
  };
}

export function emptyReceipt(): Receipt {
  return { merchant: "", date: new Date().toISOString().slice(0, 10), currency: "INR", items: [], subtotal: null, tax: 0, tip: 0, serviceCharge: 0, discount: 0, total: null, notes: [], source: "manual" };
}

/** Sample history so the dashboard is not empty on first launch. Marked as demo data in the UI. */
export function demoBills(me: string): SavedBill[] {
  const mk = (id: string, daysAgo: number, merchant: string, rows: [string, number][], tax: number, tip: number, paid: Record<string, boolean>): SavedBill => {
    const date = new Date(Date.now() - daysAgo * 864e5).toISOString();
    const items = rows.map(([name, total], i) => ({ id: `i${i + 1}`, name, rawName: name, qty: 1, total, category: "other" as const, taxable: true, isDiscount: false, confidence: 1 }));
    const sum = rows.reduce((a, r) => a + r[1], 0) + tax + tip;
    return {
      id, savedAt: date, paid,
      state: {
        receipt: { merchant, date: date.slice(0, 10), currency: "INR", items, subtotal: null, tax, tip, serviceCharge: 0, discount: 0, total: sum, notes: [], source: "demo" },
        people: [{ id: "p1", name: me, isMe: true }, { id: "p2", name: "Priya", isMe: false }, { id: "p3", name: "Arjun", isMe: false }],
        assignments: { i1: { p1: 1, p2: 1 } }, payerId: "p1", extrasMode: "proportional",
      },
    };
  };
  return [
    mk("demo1", 2, "Pizza Corner", [["Margherita pizza", 44900], ["Garlic bread", 18900], ["Brownie sundae", 22900], ["Cold coffee ×3", 41700]], 6420, 10000, { p2: true }),
    mk("demo2", 6, "BigBasket groceries", [["Vegetables", 38600], ["Milk & eggs", 21400], ["Rice 5kg", 46500], ["Cleaning supplies", 31200]], 4130, 0, { p2: true, p3: true }),
  ];
}

export function dashboardStats(bills: SavedBill[]) {
  let total = 0, pending = 0;
  const friends = new Set<string>();
  for (const b of bills) {
    const res = computeSplit(b.state);
    total += res.grandTotal;
    for (const s of res.shares) {
      const p = b.state.people.find((x) => x.id === s.personId);
      if (p && !p.isMe) friends.add(p.name.toLowerCase());
      if (s.personId !== b.state.payerId && !b.paid[s.personId]) pending += s.total;
    }
  }
  return { total, pending, friends: friends.size, currency: bills[0]?.state.receipt.currency ?? "INR" };
}

/** Plain-text settlement summary for copy / share / download. */
export function summaryText(state: SplitState, paid: Record<string, boolean> = {}): string {
  const res = computeSplit(state);
  const r = state.receipt, c = r.currency;
  const payer = state.people.find((p) => p.id === state.payerId);
  const out: string[] = [];
  out.push(`🧾 ${r.merchant || "Bill"}${r.date ? ` · ${r.date}` : ""}`, `Total: ${fmt(res.grandTotal, c)}${payer ? ` (paid by ${payer.name})` : ""}`, "");
  for (const s of res.shares) {
    const status = payer ? (s.personId === payer.id ? " — paid the bill" : paid[s.personId] ? " ✅ settled" : ` → owes ${payer.name}`) : "";
    out.push(`${s.name}: ${fmt(s.total, c)}${status}`);
    for (const l of s.lines) out.push(`   • ${l.name}${l.sharedWith > 1 ? ` (1/${l.sharedWith})` : ""} ${fmt(l.amount, c)}`);
    const extras = s.tax + s.tip + s.fees - s.discount;
    if (extras !== 0) out.push(`   • tax, tip & fees ${fmt(extras, c)}`);
  }
  if (payer?.payId) out.push("", `Pay ${payer.name}: ${payer.payId}`);
  out.push("", "Split with Snap & Split — Scan it. Split it. Settle it.");
  return out.join("\n");
}

export { describeSharers };
