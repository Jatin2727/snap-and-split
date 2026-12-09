import { ChevronRight, Clock, Plus, ScanLine, Search, Settings as Gear, Sparkles, Users, Wallet } from "lucide-react";
import { useState } from "react";
import { fmt } from "../../shared/money.ts";
import { computeSplit } from "../../shared/split.ts";
import { api } from "../lib/api.ts";
import { dashboardStats, db } from "../lib/store.ts";
import { Button, Card, Empty, Logo, useApp } from "../ui.tsx";

export function Dashboard() {
  const app = useApp();
  const stats = dashboardStats(app.bills);
  const [q, setQ] = useState("");
  const [ans, setAns] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const ask = async () => {
    if (!q.trim() || busy) return;
    setBusy(true);
    try { setAns((await api.insights(q.trim())).answer); } catch (e) { app.toast((e as Error).message, "error"); } finally { setBusy(false); }
  };

  return (
    <div className="rise">
      <div className="flex items-center justify-between px-5 pt-6">
        <div className="flex items-center gap-2.5">
          <Logo size={38} />
          <div>
            <p className="text-xs text-muted">{hello},</p>
            <p className="text-lg font-bold leading-tight">{app.profile.name} 👋</p>
          </div>
        </div>
        <button aria-label="Settings" onClick={() => app.go("settings")} className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-muted shadow-card hover:text-brand"><Gear size={19} /></button>
      </div>

      <div className="grad mx-5 mt-5 rounded-[28px] p-5 text-white shadow-xl shadow-brand/25">
        <p className="text-xs font-medium text-white/75">Total group expenses</p>
        <p className="mt-1 text-[34px] font-extrabold leading-none tracking-tight">{fmt(stats.total, stats.currency)}</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white/14 p-3">
            <p className="flex items-center gap-1.5 text-[11px] text-white/75"><Wallet size={13} /> Pending payments</p>
            <p className="mt-0.5 text-lg font-bold">{fmt(stats.pending, stats.currency)}</p>
          </div>
          <div className="rounded-2xl bg-white/14 p-3">
            <p className="flex items-center gap-1.5 text-[11px] text-white/75"><Users size={13} /> Active friends</p>
            <p className="mt-0.5 text-lg font-bold">{stats.friends}</p>
          </div>
        </div>
      </div>

      <div className="mx-5 mt-4 grid grid-cols-2 gap-3">
        <Button onClick={() => { app.sound("tap"); db.setCurrentId(null); app.setState(null); app.go("scan"); }}><Plus size={18} /> New split</Button>
        <Button variant="soft" onClick={() => { app.sound("tap"); app.go("scan"); }}><ScanLine size={18} /> Scan receipt</Button>
      </div>

      {app.state && (
        <Card className="mx-5 mt-4 flex items-center gap-3 !bg-brand-soft" onClick={() => app.go("assign")}>
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-brand"><Clock size={18} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Continue your split</p>
            <p className="truncate text-xs text-muted">{app.state.receipt.merchant || "Untitled bill"} · {app.state.receipt.items.length} items</p>
          </div>
          <ChevronRight size={18} className="text-brand" />
        </Card>
      )}

      <Card className="mx-5 mt-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold"><Sparkles size={15} className="text-accent" /> Ask about your spending</p>
        <form className="mt-2.5 flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="How much did we spend on groceries?" aria-label="Question about spending"
            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-bg px-3 py-2 text-sm outline-none focus:border-brand" />
          <button aria-label="Ask" disabled={busy} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-white disabled:opacity-50"><Search size={17} /></button>
        </form>
        {busy && <p className="mt-2 animate-pulse text-xs text-muted">Searching your saved bills…</p>}
        {ans && !busy && <p className="mt-2.5 whitespace-pre-wrap rounded-xl bg-bg p-3 text-[13px] leading-relaxed">{ans}</p>}
      </Card>

      <div className="mt-6 flex items-center justify-between px-5">
        <h2 className="text-base font-bold">Recent splits</h2>
        <span className="text-xs text-muted">{app.bills.length} total</span>
      </div>
      {app.bills.length === 0 ? (
        <Empty icon={<ScanLine size={24} />} title="No splits yet" text="Scan your first receipt and it will show up here." action={<Button onClick={() => app.go("scan")}>Scan a receipt</Button>} />
      ) : (
        <div className="mx-5 mt-3 space-y-2.5">
          {app.bills.map((b) => {
            const res = computeSplit(b.state);
            const open = res.shares.filter((s) => s.personId !== b.state.payerId && !b.paid[s.personId]).length;
            return (
              <Card key={b.id} className="flex items-center gap-3 !p-3.5" onClick={() => { db.setCurrentId(b.id); app.setState(b.state); app.setPaid(b.paid); app.setChat([]); app.go("settle"); }}>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-lg">🧾</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{b.state.receipt.merchant || "Bill"}{b.state.receipt.source === "demo" && <span className="ml-1.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-muted">sample</span>}</p>
                  <p className="text-xs text-muted">{new Date(b.savedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · {b.state.people.length} people</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold">{fmt(res.grandTotal, b.state.receipt.currency)}</p>
                  <p className={open ? "text-[11px] font-medium text-amber-600" : "text-[11px] font-medium text-success"}>{open ? `${open} pending` : "Settled"}</p>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
