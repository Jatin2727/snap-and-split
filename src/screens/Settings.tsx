import { ArrowLeft, Cpu, Trash2, Volume2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../lib/api.ts";
import { db } from "../lib/store.ts";
import { Button, Card, Header, Logo, cx, useApp } from "../ui.tsx";

interface Usage { total: { calls: number; input: number; output: number; costUsd: number } }

export function Settings() {
  const app = useApp();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [friend, setFriend] = useState("");
  useEffect(() => { void api.usage().then(setUsage); }, []);
  const p = app.profile;

  return (
    <div className="rise">
      <Header title="Settings" right={<button aria-label="Back" onClick={() => app.go("home")} className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-muted shadow-card"><ArrowLeft size={18} /></button>} />

      <Card className="mx-5 space-y-3">
        <label className="block text-xs font-semibold text-muted">Your name
          <input value={p.name} onChange={(e) => app.setProfile({ ...p, name: e.target.value })} maxLength={24} className="mt-1 w-full rounded-xl border border-slate-200 bg-bg px-3 py-2 text-sm font-medium text-ink outline-none focus:border-brand" />
        </label>
        <label className="block text-xs font-semibold text-muted">Your UPI ID or payment handle (optional)
          <input value={p.payId} onChange={(e) => app.setProfile({ ...p, payId: e.target.value })} placeholder="name@bank" autoCapitalize="none" className="mt-1 w-full rounded-xl border border-slate-200 bg-bg px-3 py-2 text-sm font-medium text-ink outline-none focus:border-brand" />
          <span className="mt-1 block font-normal">Stored only on this device. Added to summaries when you paid, so friends can pay you back.</span>
        </label>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-sm font-semibold"><Volume2 size={16} className="text-brand" /> Sounds</span>
          <button role="switch" aria-checked={p.sounds} aria-label="Sounds" onClick={() => { app.setProfile({ ...p, sounds: !p.sounds }); }}
            className={cx("relative h-7 w-12 rounded-full transition", p.sounds ? "bg-brand" : "bg-slate-300")}>
            <span className={cx("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all", p.sounds ? "left-[22px]" : "left-0.5")} />
          </button>
        </div>
      </Card>

      <Card className="mx-5 mt-3">
        <p className="text-sm font-semibold">Your group</p>
        <p className="text-xs text-muted">These friends are added to every new split.</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {app.friends.length === 0 && <span className="text-xs text-muted">No friends saved yet.</span>}
          {app.friends.map((f) => (
            <span key={f} className="flex items-center gap-1 rounded-full bg-bg px-3 py-1 text-sm font-medium">{f}
              <button aria-label={`Remove ${f}`} onClick={() => app.setFriends(app.friends.filter((x) => x !== f))} className="text-slate-300 hover:text-rose-500"><X size={14} /></button>
            </span>
          ))}
        </div>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (friend.trim()) { app.setFriends([...app.friends, friend.trim()]); setFriend(""); } }}>
          <input value={friend} onChange={(e) => setFriend(e.target.value)} placeholder="Add a friend" aria-label="Friend's name" maxLength={24} className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-bg px-3 py-2 text-sm outline-none focus:border-brand" />
          <Button type="submit" variant="soft" className="!px-3 !py-2" disabled={!friend.trim()}>Add</Button>
        </form>
      </Card>

      <Card className="mx-5 mt-3">
        <p className="flex items-center gap-2 text-sm font-semibold"><Cpu size={16} className="text-brand" /> AI</p>
        <div className="mt-2 space-y-1 text-[13px]">
          <div className="flex justify-between"><span className="text-muted">Provider</span><span className="font-semibold capitalize">{app.provider === "demo" ? "Demo mode (no key)" : app.provider}</span></div>
          <div className="flex justify-between"><span className="text-muted">AI calls so far</span><span className="font-semibold tabular-nums">{usage?.total.calls ?? "–"}</span></div>
          <div className="flex justify-between"><span className="text-muted">Tokens in / out</span><span className="font-semibold tabular-nums">{usage ? `${usage.total.input.toLocaleString()} / ${usage.total.output.toLocaleString()}` : "–"}</span></div>
          <div className="flex justify-between"><span className="text-muted">Estimated cost</span><span className="font-semibold tabular-nums">{usage ? `$${usage.total.costUsd.toFixed(4)}` : "–"}</span></div>
        </div>
        <p className="mt-2 text-xs text-muted">Receipt photos are sent to the AI provider only to read them. Full log: CREDITS_LOG.md.</p>
      </Card>

      <Card className="mx-5 mt-3">
        <div className="flex items-center gap-3">
          <Logo size={40} />
          <div><p className="text-sm font-bold">Snap &amp; Split <span className="font-normal text-muted">v0.1</span></p><p className="text-xs text-muted">Scan it. Split it. Settle it.</p></div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted">Money is calculated in whole paise/cents and rounded so shares always add up to the bill. Snap &amp; Split never moves money: payments happen in your own payment app.</p>
        <Button variant="ghost" className="mt-3 w-full !text-rose-600" onClick={() => { if (confirm("Delete all bills, friends and settings from this device?")) { db.reset(); location.reload(); } }}>
          <Trash2 size={16} /> Reset all data on this device
        </Button>
      </Card>
    </div>
  );
}
