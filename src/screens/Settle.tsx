import { AlertTriangle, Check, CheckCircle2, ChevronDown, Copy, Download, PartyPopper, ReceiptText, Share2, Smartphone } from "lucide-react";
import { useState } from "react";
import { fmt, minorDigits } from "../../shared/money.ts";
import { computeSplit } from "../../shared/split.ts";
import { api } from "../lib/api.ts";
import { db, summaryText } from "../lib/store.ts";
import { Avatar, Button, Card, Empty, Header, cx, useApp } from "../ui.tsx";

/** Older copy method, for web views and browsers that refuse the clipboard API. */
function legacyCopy(text: string): boolean {
  const t = document.createElement("textarea");
  t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
  document.body.appendChild(t); t.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  t.remove();
  return ok;
}

export function Settle() {
  const app = useApp();
  const state = app.state;
  const [open, setOpen] = useState<string | null>(null);
  if (!state) return <Empty icon={<ReceiptText size={24} />} title="No settlement yet" text="Once a bill is split, everyone's amount shows up here." action={<Button onClick={() => app.go("scan")}>Scan a receipt</Button>} />;

  const c = state.receipt.currency;
  const res = computeSplit(state);
  const payer = state.people.find((p) => p.id === state.payerId) ?? null;
  const text = summaryText(state, app.paid);
  const owing = res.shares.filter((s) => s.personId !== payer?.id);
  const allPaid = Boolean(payer) && owing.every((s) => app.paid[s.personId]);
  const existingId = db.currentId();

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); app.toast("Summary copied"); }
    catch { if (legacyCopy(text)) app.toast("Summary copied"); else app.toast("Couldn't copy in this browser. Use Share or Export instead.", "error"); }
  };
  const share = async () => {
    // Android app: the phone's own share sheet (the browser one does not exist inside an app).
    if (__NATIVE__ && (await (await import("../lib/native.ts")).shareText("Snap & Split", text))) return;
    if (!__NATIVE__ && navigator.share) { try { await navigator.share({ title: "Snap & Split", text }); } catch { /* user closed the sheet */ } }
    else { window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener"); }
  };
  const download = async () => {
    const name = `split-${(state.receipt.merchant || "bill").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.txt`;
    if (__NATIVE__) {
      // Android app: a web view cannot download, so the file goes to the share sheet (save to Drive or Files, or send it).
      const native = await import("../lib/native.ts");
      if (!(await native.shareTextFile(name, text)) && !(await native.shareText("Snap & Split", text))) app.toast("Couldn't export on this phone. Use Copy instead.", "error");
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const togglePaid = (id: string) => {
    const next = { ...app.paid, [id]: !app.paid[id] };
    app.setPaid(next);
    if (existingId) app.setBills(app.bills.map((b) => (b.id === existingId ? { ...b, paid: next } : b)));
    const done = Boolean(payer) && owing.every((s) => next[s.personId]);
    app.sound(done ? "success" : "tap");
    if (done) app.toast("All settled up 🎉");
  };
  const finish = () => {
    const id = existingId ?? `b${Date.now().toString(36)}`;
    const bill = { id, savedAt: app.bills.find((b) => b.id === id)?.savedAt ?? new Date().toISOString(), state, paid: app.paid };
    app.setBills(existingId ? app.bills.map((b) => (b.id === id ? bill : b)) : [bill, ...app.bills]);
    if (!existingId) void api.saveBill(state);
    db.setCurrentId(null);
    app.sound("success");
    app.toast(existingId ? "Bill updated" : "Split saved");
    app.setState(null);
    app.go("home");
  };

  return (
    <div className="rise">
      <Header title="Settlement" subtitle={`${state.receipt.merchant || "Bill"}${state.receipt.date ? ` · ${state.receipt.date}` : ""}`} />

      <div className="grad mx-5 rounded-[28px] p-5 text-white shadow-xl shadow-brand/25">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-white/75">Total bill</p>
            <p className="mt-1 text-[34px] font-extrabold leading-none tracking-tight">{fmt(res.grandTotal, c)}</p>
          </div>
          {allPaid && <span className="flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-xs font-semibold"><PartyPopper size={13} /> Settled</span>}
        </div>
        <div className="mt-4 flex items-center justify-between rounded-2xl bg-white/14 px-3 py-2">
          <span className="text-xs text-white/80">Paid by</span>
          <select value={state.payerId ?? ""} onChange={(e) => app.setState({ ...state, payerId: e.target.value || null })} aria-label="Who paid"
            className="rounded-lg border-0 bg-transparent text-sm font-semibold text-white outline-none [&>option]:text-ink">
            <option value="">Choose who paid</option>
            {state.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      </div>

      <div className={cx("mx-5 mt-3 flex gap-2 rounded-2xl p-3 text-[13px]", res.mismatch === 0 ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800")}>
        {res.mismatch === 0 ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" />}
        {res.mismatch === 0
          ? <span>Everyone's share adds up to exactly <b>{fmt(res.grandTotal, c)}</b>{res.printedTotal != null && ", the total on the receipt"}.</span>
          : <span>Shares add up to {fmt(res.grandTotal, c)}, which is {fmt(Math.abs(res.mismatch), c)} {res.mismatch > 0 ? "more" : "less"} than the printed total. <button className="font-semibold underline" onClick={() => app.go("items")}>Review items</button></span>}
      </div>

      <div className="mx-5 mt-3 space-y-2.5">
        {res.shares.map((s, i) => {
          const person = state.people.find((p) => p.id === s.personId)!;
          const isPayer = payer?.id === s.personId;
          const paid = Boolean(app.paid[s.personId]);
          const extras = s.tax + s.tip + s.fees - s.discount;
          const upi = payer?.payId && c === "INR" && !isPayer && !paid
            ? `upi://pay?pa=${encodeURIComponent(payer.payId)}&pn=${encodeURIComponent(payer.name)}&am=${(s.total / 10 ** minorDigits(c)).toFixed(2)}&cu=INR&tn=${encodeURIComponent(state.receipt.merchant || "Snap & Split")}`
            : null;
          return (
            <Card key={s.personId} className="!p-0">
              <button className="flex w-full items-center gap-3 p-3.5 text-left" aria-expanded={open === s.personId} onClick={() => setOpen(open === s.personId ? null : s.personId)}>
                <Avatar name={s.name} index={i} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{s.name}{person.isMe && <span className="ml-1 text-[11px] font-normal text-muted">(you)</span>}</p>
                  <p className={cx("text-[11px] font-medium", isPayer ? "text-brand" : paid ? "text-success" : "text-amber-600")}>
                    {isPayer ? "Paid the bill" : paid ? "Settled" : payer ? `Owes ${payer.name}` : `${s.lines.length} items`}
                  </p>
                </div>
                <span className="text-base font-extrabold tabular-nums">{fmt(s.total, c)}</span>
                <ChevronDown size={16} className={cx("text-slate-300 transition", open === s.personId && "rotate-180")} />
              </button>
              {open === s.personId && (
                <div className="border-t border-slate-100 px-4 pb-3.5 pt-2.5 text-[13px]">
                  {s.lines.map((l) => (
                    <div key={l.itemId} className="flex justify-between py-0.5"><span className="truncate pr-3 text-muted">{l.name}{l.sharedWith > 1 && <span className="text-slate-400"> · 1/{l.sharedWith}</span>}</span><span className="tabular-nums">{fmt(l.amount, c)}</span></div>
                  ))}
                  <div className="mt-1.5 flex justify-between border-t border-dashed border-slate-200 pt-1.5"><span className="text-muted">Items subtotal</span><span className="tabular-nums">{fmt(s.items, c)}</span></div>
                  <div className="flex justify-between"><span className="text-muted">Tax {fmt(s.tax, c)} · tip {fmt(s.tip, c)}{s.fees ? ` · fees ${fmt(s.fees, c)}` : ""}{s.discount ? ` · discount −${fmt(s.discount, c)}` : ""}</span><span className="tabular-nums">{fmt(extras, c)}</span></div>
                  <div className="mt-1 flex justify-between font-bold"><span>Amount owed</span><span className="tabular-nums">{fmt(s.total, c)}</span></div>
                </div>
              )}
              {payer && !isPayer && (
                <div className="flex gap-2 border-t border-slate-100 p-2.5">
                  <button onClick={() => togglePaid(s.personId)} aria-pressed={paid}
                    className={cx("flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition", paid ? "bg-emerald-50 text-emerald-700" : "bg-bg text-ink hover:bg-brand-soft")}>
                    <Check size={14} /> {paid ? "Marked as paid" : "Mark as paid"}
                  </button>
                  {upi && <a href={upi} className="flex items-center justify-center gap-1.5 rounded-xl bg-brand-soft px-3 py-2 text-xs font-semibold text-brand"><Smartphone size={14} /> Pay via UPI</a>}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <div className="mx-5 mt-4 grid grid-cols-3 gap-2.5">
        <Button variant="ghost" className="!px-2" onClick={() => void copy()}><Copy size={16} /> Copy</Button>
        <Button variant="ghost" className="!px-2" onClick={() => void share()}><Share2 size={16} /> Share</Button>
        <Button variant="ghost" className="!px-2" onClick={() => void download()}><Download size={16} /> Export</Button>
      </div>
      <div className="mx-5 mt-3">
        <Button variant="success" className="w-full" onClick={finish}><CheckCircle2 size={18} /> {existingId ? "Save changes" : "Save split & finish"}</Button>
        {!payer && <p className="mt-2 text-center text-xs text-muted">Tip: choose who paid to track who still owes.</p>}
      </div>
    </div>
  );
}
