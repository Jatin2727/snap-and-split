// Receipt photo -> structured line items, using Claude vision + a tool the model fills in.

import { z } from "zod";
import { toMinor } from "../shared/money.ts";
import type { Category, Item, Receipt } from "../shared/types.ts";
import { provider, visionExtract } from "./llm.ts";
import { normalizeItems } from "./rag.ts";

const CATEGORIES = ["produce", "dairy", "meat", "bakery", "snacks", "beverages", "alcohol", "household", "personal_care", "pantry", "frozen", "prepared_food", "other"] as const;

const money = { type: "number", description: "Money exactly as printed, in major units with decimals (12.50, not 1250)." };

const SUBMIT_TOOL = {
  name: "submit_receipt",
  description: "Record everything read from the receipt photo. Call this exactly once.",
  input_schema: {
    type: "object" as const,
    properties: {
      is_receipt: { type: "boolean", description: "false when the photo is not a receipt or is unreadable." },
      merchant: { type: "string" },
      date: { type: "string", description: "YYYY-MM-DD, or empty string when not visible." },
      currency: { type: "string", description: "ISO 4217 code inferred from symbols, language and tax names (INR, USD, EUR, GBP...)." },
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            raw_name: { type: "string", description: "The item text exactly as printed, abbreviations included." },
            name: { type: "string", description: "Readable name with abbreviations expanded, e.g. 'Organic bananas'." },
            qty: { type: "number", description: "Units bought; 1 when not shown." },
            total: { ...money, description: "Line total for this row (qty × unit price), as printed. Negative for discount / coupon rows." },
            category: { type: "string", enum: CATEGORIES },
            taxable: { type: "boolean", description: "false only when the receipt marks the row as tax-exempt." },
            is_discount: { type: "boolean", description: "true for coupon, discount or 'savings' rows." },
            confidence: { type: "number", description: "0 to 1: how sure you are about this row's name and total." },
          },
          required: ["raw_name", "name", "qty", "total", "category", "taxable", "is_discount", "confidence"],
        },
      },
      subtotal: { ...money, description: "Printed subtotal before tax and tip; -1 when not printed." },
      tax: { ...money, description: "All taxes added on top of the items (GST, CGST+SGST, VAT, sales tax) summed; 0 when none or when tax is already included in item prices." },
      tip: { ...money, description: "Tip or gratuity; 0 when none." },
      service_charge: { ...money, description: "Service charge, delivery or packing fees; 0 when none." },
      discount: { ...money, description: "Bill-level discount not tied to one row, as a positive number; 0 when none." },
      total: { ...money, description: "Final amount paid as printed (grand total); -1 when not visible." },
      notes: { type: "array", items: { type: "string" }, description: "Short notes about anything smudged, cut off or guessed." },
    },
    required: ["is_receipt", "merchant", "date", "currency", "items", "subtotal", "tax", "tip", "service_charge", "discount", "total", "notes"],
  },
};

const SYSTEM = `You read photos of restaurant and grocery receipts for a bill-splitting app.

Read the photo carefully and call submit_receipt once with everything on it.

Rules:
- One entry per purchased row. Keep the printed order. Do not merge rows and do not invent rows.
- Copy numbers exactly as printed. Never fix or balance the arithmetic yourself: the app checks the sum against the printed total and shows the user any difference, so an honest misread is easier to catch than a "corrected" one.
- raw_name is the printed text. name is the same thing made readable: expand abbreviations ("ORG BNNA" -> "Organic bananas", "GV 2% MLK GL" -> "Great Value 2% milk, gallon"). If you cannot tell what an abbreviation means, keep the printed text as the name and lower the confidence.
- A row like "2 @ 1.50" belongs to the item next to it: qty 2, total 3.00.
- Discounts and coupons printed as their own row are items with a negative total and is_discount true. A single discount on the whole bill goes in the discount field instead.
- Tax that is added on top goes in tax (add CGST + SGST together). If prices already include tax and it is only shown for information, tax is 0.
- Rows that are not purchases (payment method, change given, card numbers, loyalty points, "items sold" counts) are not items.
- If a digit is unreadable, make your best reading, set confidence below 0.5 for that row and explain it in notes.
- If the photo is not a receipt, set is_receipt to false and leave items empty.`;

const Submitted = z.object({
  is_receipt: z.boolean().default(true),
  merchant: z.string().default(""),
  date: z.string().default(""),
  currency: z.string().default("INR"),
  items: z.array(z.object({
    raw_name: z.string().default(""),
    name: z.string().default(""),
    qty: z.coerce.number().default(1),
    total: z.coerce.number(),
    category: z.string().default("other"),
    taxable: z.boolean().default(true),
    is_discount: z.boolean().default(false),
    confidence: z.coerce.number().default(0.8),
  })).default([]),
  subtotal: z.coerce.number().default(-1),
  tax: z.coerce.number().default(0),
  tip: z.coerce.number().default(0),
  service_charge: z.coerce.number().default(0),
  discount: z.coerce.number().default(0),
  total: z.coerce.number().default(-1),
  notes: z.array(z.string()).default([]),
});

export class NotAReceiptError extends Error {}

export function toReceipt(raw: unknown, source: Receipt["source"]): Receipt {
  const d = Submitted.parse(raw);
  if (!d.is_receipt || d.items.length === 0) {
    throw new NotAReceiptError(d.notes[0] || "That photo does not look like a readable receipt. Try again with the whole receipt in frame and good light.");
  }
  const currency = /^[A-Z]{3}$/.test(d.currency.toUpperCase()) ? d.currency.toUpperCase() : "INR";
  const items: Item[] = d.items.map((it, i) => ({
    id: `i${i + 1}`,
    name: it.name.trim() || it.raw_name.trim() || `Item ${i + 1}`,
    rawName: it.raw_name.trim() || it.name.trim(),
    qty: it.qty > 0 ? it.qty : 1,
    total: toMinor(it.is_discount ? -Math.abs(it.total) : it.total, currency),
    category: ((CATEGORIES as readonly string[]).includes(it.category) ? it.category : "other") as Category,
    taxable: it.taxable,
    isDiscount: it.is_discount,
    confidence: Math.min(1, Math.max(0, it.confidence)),
  }));
  return {
    merchant: d.merchant.trim(),
    date: /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : "",
    currency,
    items,
    subtotal: d.subtotal >= 0 ? toMinor(d.subtotal, currency) : null,
    tax: toMinor(Math.max(0, d.tax), currency),
    tip: toMinor(Math.max(0, d.tip), currency),
    serviceCharge: toMinor(Math.max(0, d.service_charge), currency),
    discount: toMinor(Math.abs(d.discount), currency),
    total: d.total >= 0 ? toMinor(d.total, currency) : null,
    notes: d.notes,
    source,
  };
}

const MEDIA = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export async function parseReceipt(imageBase64: string, mediaType: string): Promise<{ receipt: Receipt; expanded: number; demo: boolean }> {
  if (provider() === "demo" || !imageBase64) {
    const { items, expanded } = normalizeItems(demoReceipt().items);
    return { receipt: { ...demoReceipt(), items }, expanded, demo: true };
  }
  if (!MEDIA.has(mediaType)) throw new Error(`Unsupported image type ${mediaType}. Use a JPEG or PNG photo.`);
  if (!/^[A-Za-z0-9+/]+=*$/.test(imageBase64.slice(0, 4000))) throw new Error("That upload is not a valid image. Try taking the photo again.");
  if (imageBase64.length > 14_000_000) throw new Error("That photo is too large. Retake it or upload a smaller one (under 10 MB).");

  const raw = await visionExtract("receipt_parse", SYSTEM, SUBMIT_TOOL, imageBase64, mediaType, "Read this receipt and call submit_receipt.");
  const receipt = toReceipt(raw, "ai");
  const { items, expanded } = normalizeItems(receipt.items);
  return { receipt: { ...receipt, items }, expanded, demo: false };
}

/** Sample bill used in demo mode (no API key) and in tests. Abbreviated on purpose to exercise the KB. */
export function demoReceipt(): Receipt {
  const row = (id: number, rawName: string, total: number, category: Category, qty = 1): Item => ({
    id: `i${id}`, name: rawName, rawName, qty, total, category, taxable: true, isDiscount: false, confidence: 0.9,
  });
  return {
    merchant: "FreshMart",
    date: new Date().toISOString().slice(0, 10),
    currency: "INR",
    items: [
      row(1, "AMUL MLK 1LTR", 13200, "dairy", 2),
      row(2, "ORG BNNA 1KG", 8900, "produce"),
      row(3, "BRD WW LG", 5500, "bakery"),
      row(4, "FRZ MARG PZA", 34900, "frozen"),
      row(5, "CHKN BRST BNLS 500G", 28500, "meat"),
      row(6, "HALDIRAM NMKN 400G", 11000, "snacks"),
      row(7, "CHOC ICRM 500ML", 24000, "frozen"),
      row(8, "DSH SOAP 500ML", 9900, "household"),
      row(9, "TP 6 PK", 21000, "household"),
      { ...row(10, "COUPON SAVE", -5000, "other"), isDiscount: true },
    ],
    subtotal: 151900,
    tax: 7595,
    tip: 0,
    serviceCharge: 0,
    discount: 0,
    total: 159495,
    notes: ["Demo mode: add GEMINI_API_KEY or ANTHROPIC_API_KEY to .env to read real photos."],
    source: "demo",
  };
}
