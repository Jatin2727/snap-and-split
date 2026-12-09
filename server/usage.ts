// Every model call is logged here, so the credit budget is visible in one file: CREDITS_LOG.md.
// Raw rows go to logs/ai-usage.jsonl (one JSON object per call); the Markdown file is rebuilt from them.

import fs from "node:fs";
import path from "node:path";

const ROOT = process.env.USAGE_DIR || process.cwd(); // tests point this at a temp folder so fake calls never reach the real log
const JSONL = path.join(ROOT, "logs", "ai-usage.jsonl");
const MANUAL = path.join(ROOT, "logs", "build-usage.json");
const MD = path.join(ROOT, "CREDITS_LOG.md");

// USD per 1M tokens. Cache writes cost 1.25x input; cache reads are listed separately.
const PRICES: Record<string, { in: number; out: number; cacheRead: number }> = {
  "claude-opus-5-5": { in: 4, out: 20, cacheRead: 0.2 },
  "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.1 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, cacheRead: 0.01 },
  "gemini-3.5-flash-lite": { in: 0.3, out: 2.5, cacheRead: 0.03 }, // ai.google.dev pricing page, paid tier, read 2026-12-09
  "gemini-2.5-flash": { in: 0.3, out: 2.5, cacheRead: 0.03 },
  "gemini-2.5-pro": { in: 1.25, out: 10, cacheRead: 0.125 },
};

export interface UsageRow {
  ts: string;
  feature: string;       // receipt_parse | split_assistant | insights
  model: string;
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
  costUsd: number;
  ms: number;
  note?: string;
}

interface UsageLike {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

export function costOf(model: string, u: UsageLike): number {
  const p = PRICES[model] ?? PRICES["claude-opus-5-5"];
  const cost =
    ((u.input_tokens ?? 0) * p.in +
      (u.cache_creation_input_tokens ?? 0) * p.in * 1.25 +
      (u.cache_read_input_tokens ?? 0) * p.cacheRead +
      (u.output_tokens ?? 0) * p.out) / 1_000_000;
  return Math.round(cost * 1e6) / 1e6;
}

export function logUsage(feature: string, model: string, usage: UsageLike, ms: number, note?: string): UsageRow {
  const row: UsageRow = {
    ts: new Date().toISOString(),
    feature,
    model,
    input: usage.input_tokens ?? 0,
    output: usage.output_tokens ?? 0,
    cacheWrite: usage.cache_creation_input_tokens ?? 0,
    cacheRead: usage.cache_read_input_tokens ?? 0,
    costUsd: costOf(model, usage),
    ms,
    ...(note ? { note } : {}),
  };
  try {
    fs.mkdirSync(path.dirname(JSONL), { recursive: true });
    fs.appendFileSync(JSONL, JSON.stringify(row) + "\n");
    writeMarkdown();
  } catch (err) {
    console.error("[usage] could not write the credit log:", err);
  }
  return row;
}

export function readRows(): UsageRow[] {
  if (!fs.existsSync(JSONL)) return [];
  return fs.readFileSync(JSONL, "utf8").split("\n").filter(Boolean).flatMap((l) => {
    try { return [JSON.parse(l) as UsageRow]; } catch { return []; }
  });
}

export function summarize(rows = readRows()) {
  const byFeature: Record<string, { calls: number; input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number }> = {};
  for (const r of rows) {
    const f = (byFeature[r.feature] ??= { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0 });
    f.calls++; f.input += r.input; f.output += r.output; f.cacheRead += r.cacheRead; f.cacheWrite += r.cacheWrite; f.costUsd += r.costUsd;
  }
  const total = Object.values(byFeature).reduce(
    (a, f) => ({ calls: a.calls + f.calls, input: a.input + f.input, output: a.output + f.output, cacheRead: a.cacheRead + f.cacheRead, cacheWrite: a.cacheWrite + f.cacheWrite, costUsd: a.costUsd + f.costUsd }),
    { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0 },
  );
  return { byFeature, total };
}

interface ManualEntry { date: string; tool: string; task: string; tokens: string; cost: string }

const n = (x: number) => x.toLocaleString("en-US");
const usd = (x: number) => `$${x.toFixed(4)}`;

/** Rebuild CREDITS_LOG.md from the raw rows plus the hand-kept build-time entries. */
export function writeMarkdown(): void {
  const rows = readRows();
  const { byFeature, total } = summarize(rows);
  const manual: ManualEntry[] = fs.existsSync(MANUAL) ? JSON.parse(fs.readFileSync(MANUAL, "utf8")) : [];

  const out: string[] = [];
  out.push("# Credits & token log", "");
  out.push("One place for every AI credit this project has spent.", "");
  out.push("- **Section 1** is written automatically by the API server after every model call (`server/usage.ts`).");
  out.push("- **Section 2** is kept by hand for AI tools used while building (coding agent, image, voice, music).");
  out.push("- Raw per-call rows: `logs/ai-usage.jsonl`. Prices are per 1M tokens (see PRICES in server/usage.ts); costs are estimates.", "");
  out.push(`_Last updated: ${new Date().toISOString()}_`, "");

  out.push("## 1. In-app AI calls (automatic)", "");
  out.push("| Feature | Calls | Input tokens | Output tokens | Cache read | Cache write | Est. cost |");
  out.push("|---|---:|---:|---:|---:|---:|---:|");
  for (const [name, f] of Object.entries(byFeature)) {
    out.push(`| ${name} | ${f.calls} | ${n(f.input)} | ${n(f.output)} | ${n(f.cacheRead)} | ${n(f.cacheWrite)} | ${usd(f.costUsd)} |`);
  }
  out.push(`| **Total** | **${total.calls}** | **${n(total.input)}** | **${n(total.output)}** | **${n(total.cacheRead)}** | **${n(total.cacheWrite)}** | **${usd(total.costUsd)}** |`, "");

  out.push("### Last 25 calls", "");
  out.push("| Time (UTC) | Feature | Model | In | Out | Cost | ms | Note |");
  out.push("|---|---|---|---:|---:|---:|---:|---|");
  for (const r of rows.slice(-25).reverse()) {
    out.push(`| ${r.ts.replace("T", " ").slice(0, 19)} | ${r.feature} | ${r.model} | ${n(r.input + r.cacheRead + r.cacheWrite)} | ${n(r.output)} | ${usd(r.costUsd)} | ${r.ms} | ${r.note ?? ""} |`);
  }
  if (rows.length === 0) out.push("| – | no calls yet | | | | | | |");
  out.push("");

  out.push("## 2. Build-time AI usage (manual)", "");
  out.push("| Date | Tool | Task | Tokens / credits | Cost |");
  out.push("|---|---|---|---|---|");
  for (const m of manual) out.push(`| ${m.date} | ${m.tool} | ${m.task} | ${m.tokens} | ${m.cost} |`);
  if (manual.length === 0) out.push("| – | nothing recorded yet | | | |");
  out.push("", "_Add rows to `logs/build-usage.json`; this file is regenerated from it._", "");

  fs.writeFileSync(MD, out.join("\n"));
}
