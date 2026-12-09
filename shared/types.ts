// Shared between the browser app and the API server.
// All money is stored as integers in minor units (cents / paise) to avoid float drift.

export type Category =
  | "produce" | "dairy" | "meat" | "bakery" | "snacks" | "beverages" | "alcohol"
  | "household" | "personal_care" | "pantry" | "frozen" | "prepared_food" | "other";

export interface Item {
  id: string;          // stable id like "i1"
  name: string;        // human readable name ("Organic bananas")
  rawName: string;     // exactly as printed ("ORG BNNA")
  qty: number;         // units bought (1 when unknown)
  total: number;       // line total in minor units; negative for a discount line
  category: Category;
  taxable: boolean;
  isDiscount: boolean; // coupon / discount line
  confidence: number;  // 0..1, how sure the reader was
}

export interface Receipt {
  merchant: string;
  date: string;        // ISO date or "" when unreadable
  currency: string;    // ISO 4217, e.g. "INR", "USD"
  items: Item[];
  subtotal: number | null;  // as printed, when present
  tax: number;
  tip: number;
  serviceCharge: number;
  discount: number;    // receipt-level discount (positive number)
  total: number | null;     // as printed, when present
  notes: string[];     // things the reader was unsure about
  source: "ai" | "demo" | "manual";
}

export interface Person {
  id: string;          // "p1"
  name: string;
  isMe: boolean;
  payId?: string;      // UPI id / payment handle, optional
}

/** itemId -> personId -> weight. A missing or empty entry means "everyone, equally". */
export type Assignments = Record<string, Record<string, number>>;

export interface SplitState {
  receipt: Receipt;
  people: Person[];
  assignments: Assignments;
  payerId: string | null;
  extrasMode: "proportional" | "equal"; // how tax / tip / fees are shared
}

export interface PersonLine {
  itemId: string;
  name: string;
  amount: number;
  sharedWith: number;  // how many people share this item
}

export interface PersonShare {
  personId: string;
  name: string;
  items: number;
  tax: number;
  tip: number;
  fees: number;
  discount: number;
  total: number;
  lines: PersonLine[];
}

export interface SplitResult {
  shares: PersonShare[];
  grandTotal: number;          // what the split adds up to
  itemsTotal: number;
  printedTotal: number | null;
  mismatch: number;            // grandTotal - printedTotal (0 when it reconciles)
  unassignedItemIds: string[]; // items nobody can pay for (no people at all)
  settlements: { from: string; to: string; amount: number }[];
}

export interface ToolCallLog {
  name: string;
  input: unknown;
  ok: boolean;
  result: string;
}

export interface Clarification {
  question: string;
  options: string[];
}
