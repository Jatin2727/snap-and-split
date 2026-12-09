import { allocate } from "./money.ts";
import type { PersonShare, SplitResult, SplitState } from "./types.ts";

/** Who shares an item, with weights. No explicit assignment means everyone equally. */
export function sharersOf(state: SplitState, itemId: string): { personId: string; weight: number }[] {
  const explicit = state.assignments[itemId];
  const known = new Set(state.people.map((p) => p.id));
  const entries = explicit
    ? Object.entries(explicit).filter(([id, w]) => known.has(id) && w > 0)
    : [];
  if (entries.length > 0) return entries.map(([personId, weight]) => ({ personId, weight }));
  return state.people.map((p) => ({ personId: p.id, weight: 1 }));
}

/**
 * The whole split, computed in integer minor units.
 * Guarantee: the per-person totals add up to `grandTotal` exactly — no lost or invented cents.
 */
export function computeSplit(state: SplitState): SplitResult {
  const { receipt, people } = state;
  const idx = new Map(people.map((p, i) => [p.id, i]));
  const shares: PersonShare[] = people.map((p) => ({
    personId: p.id, name: p.name, items: 0, tax: 0, tip: 0, fees: 0, discount: 0, total: 0, lines: [],
  }));
  const taxableBase = people.map(() => 0);
  const unassignedItemIds: string[] = [];
  let itemsTotal = 0;

  for (const item of receipt.items) {
    itemsTotal += item.total;
    const sharers = sharersOf(state, item.id);
    if (sharers.length === 0) { unassignedItemIds.push(item.id); continue; }
    const parts = allocate(item.total, sharers.map((s) => s.weight));
    sharers.forEach((s, k) => {
      const i = idx.get(s.personId)!;
      shares[i].items += parts[k];
      if (item.taxable) taxableBase[i] += parts[k];
      shares[i].lines.push({ itemId: item.id, name: item.name, amount: parts[k], sharedWith: sharers.length });
    });
  }

  if (people.length > 0) {
    const equal = people.map(() => 1);
    const byItems = shares.map((s) => Math.max(0, s.items));
    const byTaxable = taxableBase.map((x) => Math.max(0, x));
    const has = (w: number[]) => w.some((x) => x > 0);
    const weightsFor = (preferred: number[]) =>
      state.extrasMode === "equal" ? equal : has(preferred) ? preferred : has(byItems) ? byItems : equal;

    allocate(receipt.tax, weightsFor(byTaxable)).forEach((v, i) => (shares[i].tax = v));
    allocate(receipt.tip, weightsFor(byItems)).forEach((v, i) => (shares[i].tip = v));
    allocate(receipt.serviceCharge, weightsFor(byItems)).forEach((v, i) => (shares[i].fees = v));
    allocate(receipt.discount, weightsFor(byItems)).forEach((v, i) => (shares[i].discount = v));
  }

  for (const s of shares) s.total = s.items + s.tax + s.tip + s.fees - s.discount;

  const grandTotal = shares.reduce((a, s) => a + s.total, 0);
  const printedTotal = receipt.total;
  const mismatch = printedTotal == null ? 0 : grandTotal - printedTotal;

  const settlements: SplitResult["settlements"] = [];
  if (state.payerId && idx.has(state.payerId)) {
    for (const s of shares) {
      if (s.personId !== state.payerId && s.total > 0) {
        settlements.push({ from: s.personId, to: state.payerId, amount: s.total });
      }
    }
  }

  return { shares, grandTotal, itemsTotal, printedTotal, mismatch, unassignedItemIds, settlements };
}

/** Sum of everything on the receipt as read, before any splitting. */
export function receiptComputedTotal(r: SplitState["receipt"]): number {
  return r.items.reduce((a, i) => a + i.total, 0) + r.tax + r.tip + r.serviceCharge - r.discount;
}
