const SYMBOLS: Record<string, string> = {
  INR: "₹", USD: "$", EUR: "€", GBP: "£", JPY: "¥", AUD: "A$", CAD: "C$", SGD: "S$", AED: "AED ",
};
const ZERO_DECIMAL = new Set(["JPY", "KRW", "VND"]);

export function minorDigits(currency: string): number {
  return ZERO_DECIMAL.has(currency) ? 0 : 2;
}

/** 12345 -> "₹123.45" */
export function fmt(minor: number, currency = "INR"): string {
  const d = minorDigits(currency);
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor) / 10 ** d;
  const sym = SYMBOLS[currency] ?? `${currency} `;
  return `${sign}${sym}${abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}

/** 123.45 -> 12345 (rounds half away from zero, safe against 1.005-style float error) */
export function toMinor(major: number, currency = "INR"): number {
  const f = 10 ** minorDigits(currency);
  return Math.sign(major) * Math.round(Math.abs(major) * f + 1e-7);
}

/**
 * Split `total` across `weights` so the parts are integers that add up to `total` exactly.
 * Largest-remainder method; ties go to the earlier index so the result is deterministic.
 */
export function allocate(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return allocate(total, weights.map(() => 1));
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const exact = weights.map((w) => (abs * w) / sum);
  const parts = exact.map((x) => Math.floor(x + 1e-9));
  let left = abs - parts.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, r: x - parts[i] }))
    .sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; left > 0 && k < order.length; k++, left--) parts[order[k].i] += 1;
  return parts.map((p) => sign * p);
}
