import { AlertTriangle, ArrowRight, CheckCircle2, Plus, ScanLine, Trash2 } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { fmt, minorDigits, toMinor } from "../../shared/money.ts";
import { receiptComputedTotal } from "../../shared/split.ts";
import type { Item, Receipt } from "../../shared/types.ts";
import { Button, Card, Empty, Header, cx, useApp } from "../ui.tsx";

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "AUD", "CAD", "JPY"];

/** Money field that commits on blur, so typing "12." is not fought by re-formatting. */
function Money({ value, currency, onChange, label, flag }: { value: number | null; currency: string; onChange: (v: number | null) => void; label: string; flag?: boolean }) {
  const d = minorDigits(currency);
  const shown = value == null ? "" : (value / 10 ** d).toFixed(d);
  return (
    <input key={`${shown}-${currency}`} defaultValue={shown} inputMode="decimal" aria-label={label} placeholder="0.00"
      onFocus={(e) => e.target.select()}
      onBlur={(e) => {
        const raw = e.target.value.replace(/[^0-9.\-]/g, "");
        if (raw === "") return onChange(null);
        const n = Number(raw);
        if (Number.isFinite(n)) onChange(toMinor(n, currency)); else e.target.value = shown;
      }}
      className={cx("w-24 rounded-xl border bg-bg px-2.5 py-2 text-right text-sm font-semibold tabular-nums outline-none focus:border-brand", flag ? "border-amber-400 bg-amber-50" : "border-slate-200")} />
  );
}

export function Items() {
  const app = useApp();
  const state = app.state;
  if (!state) return <Empty icon={<ScanLine size={24} />} title="No receipt yet" text="Scan a receipt to see its items here." action={<Button onClick={() => app.go("scan")}>Scan a receipt</Button>} />;

  const r = state.receipt, c = r.currency;
  const setReceipt = (patch: Partial<Receipt>) => app.setState({ ...state, receipt: { ...r, ...patch } });
  const setItem = (id: string, patch: Partial<Item>) => setReceipt({ items: r.items.map((i) => (i.id === id ? { ...i, ...patch, confidence: 1 } : i)) });
  const addItem = () => {
    let n = r.items.length + 1;
    while (r.items.some((i) => i.id === `i${n}`)) n++;
    setReceipt({ items: [...r.items, { id: `i${n}`, name: "", rawName: "", qty: 1, total: 0, category: "other", taxable: true, isDiscount: false, confidence: 1 }] });
  };
  const removeItem = (id: string) => {
    const assignments = { ...state.assignments }; delete assignments[id];
    app.setState({ ...state, assignments, receipt: { ...r, items: r.items.filter((i) => i.id !== id) } });
  };

  const computed = receiptComputedTotal(r);
  const diff = r.total == null ? 0 : computed - r.total;
  const unsure = r.items.filter((i) => i.confidence < 0.6).length;

  return (
    <div className="rise">
      <Header title="Check the items" subtitle={r.source === "ai" ? "Read by AI. Fix anything that looks off." : r.source === "demo" ? "Sample receipt. Edit freely." : "Type in what's on the receipt."} />

      <Card className="mx-5">
        <input value={r.merchant} onChange={(e) => setReceipt({ merchant: e.target.value })} placeholder="Store or restaurant" aria-label="Store or restaurant"
          className="w-full border-0 bg-transparent text-lg font-bold outline-none placeholder:text-slate-300" />
        <div className="mt-2 flex gap-2">
          <input type="date" value={r.date} onChange={(e) => setReceipt({ date: e.target.value })} aria-label="Date" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-bg px-2.5 py-2 text-sm outline-none focus:border-brand" />
          <select value={c} onChange={(e) => setReceipt({ currency: e.target.value })} aria-label="Currency" className="rounded-xl border border-slate-200 bg-bg px-2.5 py-2 text-sm font-medium outline-none focus:border-brand">
            {[...new Set([c, ...CURRENCIES])].map((x) => <option key={x}>{x}</option>)}
          </select>
        </div>
      </Card>

      {unsure > 0 && (
        <div className="mx-5 mt-3 flex gap-2 rounded-2xl bg-amber-50 p-3 text-[13px] text-amber-800">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>The AI wasn't sure about <b>{unsure} highlighted {unsure === 1 ? "row" : "rows"}</b>. Please confirm them against the receipt.</span>
        </div>
      )}
      {r.source === "ai" && r.notes.length > 0 && <p className="mx-6 mt-2 text-xs text-muted">Reader notes: {r.notes.join(" · ")}</p>}

      <Card className="mx-5 mt-3 !p-2">
        {r.items.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted">No items yet. Add the first one below.</p>}
        {r.items.map((it) => {
          const low = it.confidence < 0.6;
          return (
            <div key={it.id} className={cx("flex items-center gap-2 rounded-2xl px-2 py-1.5", low && "bg-amber-50/70")}>
              <div className="min-w-0 flex-1">
                <NameField value={it.name} onChange={(name) => setItem(it.id, { name })} />
                <p className="break-words text-[11px] leading-snug text-muted">
                  {it.qty > 1 && <>×{it.qty} · </>}{it.isDiscount ? "discount" : it.category.replace("_", " ")}
                  {it.rawName && it.rawName.toLowerCase() !== it.name.toLowerCase() && <> · printed “{it.rawName}”</>}
                  {low && <b className="text-amber-700"> · please check</b>}
                </p>
              </div>
              <Money value={it.total} currency={c} label={`Price of ${it.name || "item"}`} flag={low} onChange={(v) => setItem(it.id, { total: v ?? 0, isDiscount: (v ?? 0) < 0 })} />
              <button aria-label={`Delete ${it.name || "item"}`} onClick={() => removeItem(it.id)} className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-300 hover:bg-rose-50 hover:text-rose-500"><Trash2 size={16} /></button>
            </div>
          );
        })}
        <button onClick={addItem} className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-2xl py-2.5 text-sm font-semibold text-brand hover:bg-brand-soft"><Plus size={16} /> Add item</button>
      </Card>

      <Card className="mx-5 mt-3 space-y-2.5">
        {([["Tax", "tax"], ["Tip", "tip"], ["Service / delivery", "serviceCharge"], ["Bill discount", "discount"]] as const).map(([label, key]) => (
          <div key={key} className="flex items-center justify-between">
            <span className="text-sm text-muted">{label}</span>
            <Money value={r[key]} currency={c} label={label} onChange={(v) => setReceipt({ [key]: Math.abs(v ?? 0) })} />
          </div>
        ))}
        <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
          <span className="text-sm font-semibold">Total printed on receipt</span>
          <Money value={r.total} currency={c} label="Printed total" flag={diff !== 0} onChange={(v) => setReceipt({ total: v })} />
        </div>
      </Card>

      <div className={cx("mx-5 mt-3 flex gap-2 rounded-2xl p-3 text-[13px]", diff === 0 ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700")}>
        {diff === 0 ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" />}
        {r.total == null ? (
          <span>Items, tax and tip add up to <b>{fmt(computed, c)}</b>. No printed total to compare against.</span>
        ) : diff === 0 ? (
          <span>Items, tax and tip add up to the printed total, <b>{fmt(computed, c)}</b>.</span>
        ) : (
          <span>The rows add up to <b>{fmt(computed, c)}</b>, which is <b>{fmt(Math.abs(diff), c)} {diff > 0 ? "more" : "less"}</b> than the printed total. Check for a missed or misread row.</span>
        )}
      </div>

      <div className="mx-5 mt-4">
        <Button className="w-full" disabled={r.items.length === 0} onClick={() => { app.sound("tap"); app.go("assign"); }}>Looks right — assign people <ArrowRight size={18} /></Button>
      </div>
    </div>
  );
}

/** Item name that wraps onto extra lines instead of being cut off; grows with its text. */
function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea ref={ref} rows={1} value={value} placeholder="Item name" aria-label="Item name"
      onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, " "))}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
      className="block w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-sm font-medium leading-snug outline-none placeholder:text-slate-300" />
  );
}
