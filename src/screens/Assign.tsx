import { ArrowRight, Bot, Minus, Plus, SlidersHorizontal, UserPlus, Users, X } from "lucide-react";
import { useState } from "react";
import { fmt } from "../../shared/money.ts";
import { computeSplit, sharersOf } from "../../shared/split.ts";
import { applyTool } from "../../shared/tools.ts";
import { Avatar, Button, Card, Empty, Header, cx, useApp } from "../ui.tsx";

export function Assign() {
  const app = useApp();
  const state = app.state;
  const [name, setName] = useState("");
  const [custom, setCustom] = useState<string | null>(null);
  if (!state) return <Empty icon={<Users size={24} />} title="Nothing to split yet" text="Scan a receipt first, then choose who had what." action={<Button onClick={() => app.go("scan")}>Scan a receipt</Button>} />;

  const c = state.receipt.currency;
  const res = computeSplit(state);
  const run = (tool: string, input: unknown) => {
    const out = applyTool(state, tool, input);
    if (out.ok) app.setState(out.state); else app.toast(out.result, "error");
    return out.ok;
  };

  const addPerson = () => {
    const n = name.trim();
    if (!n) return;
    if (run("add_participant", { name: n })) { app.setFriends([...app.friends, n]); app.sound("tap"); setName(""); }
  };

  const toggle = (itemId: string, personId: string) => {
    const cur = sharersOf(state, itemId);
    const on = cur.some((s) => s.personId === personId);
    if (on && cur.length === 1) return app.toast("At least one person has to pay for each item", "error");
    const next = on ? cur.filter((s) => s.personId !== personId) : [...cur, { personId, weight: 1 }];
    const assignments = { ...state.assignments };
    if (next.length === state.people.length && next.every((s) => s.weight === 1)) delete assignments[itemId];
    else assignments[itemId] = Object.fromEntries(next.map((s) => [s.personId, s.weight]));
    app.sound("tap");
    app.setState({ ...state, assignments });
  };

  const bump = (itemId: string, personId: string, by: number) => {
    const cur = Object.fromEntries(sharersOf(state, itemId).map((s) => [s.personId, s.weight]));
    cur[personId] = Math.max(1, (cur[personId] ?? 1) + by);
    app.setState({ ...state, assignments: { ...state.assignments, [itemId]: cur } });
  };

  return (
    <div className="rise">
      <Header title="Who had what?" subtitle="Everything starts shared by everyone. Tap to change."
        right={<Button variant="soft" className="!px-3 !py-2" onClick={() => app.go("assistant")}><Bot size={16} /> Ask AI</Button>} />

      <Card className="mx-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">People on this bill</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {state.people.map((p, i) => (
            <span key={p.id} className="flex items-center gap-1.5 rounded-full bg-bg py-1 pl-1 pr-2 text-sm font-medium">
              <Avatar name={p.name} index={i} size="sm" /> {p.name}{p.isMe && <span className="text-[10px] text-muted">(you)</span>}
              {!p.isMe && <button aria-label={`Remove ${p.name}`} onClick={() => run("remove_participant", { name: p.name })} className="text-slate-300 hover:text-rose-500"><X size={14} /></button>}
            </span>
          ))}
        </div>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); addPerson(); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a friend by name" aria-label="Friend's name" maxLength={24}
            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-bg px-3 py-2 text-sm outline-none focus:border-brand" />
          <Button type="submit" variant="soft" className="!px-3 !py-2" disabled={!name.trim()}><UserPlus size={16} /> Add</Button>
        </form>
        {state.people.length < 2 && <p className="mt-2 text-xs text-amber-700">Add at least one friend to split with.</p>}
      </Card>

      <div className="mx-5 mt-3 space-y-2.5">
        {state.receipt.items.map((it) => {
          const sharers = sharersOf(state, it.id);
          const everyone = !state.assignments[it.id];
          const open = custom === it.id;
          return (
            <Card key={it.id} className="!p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{it.name || "Unnamed item"}</p>
                  <p className="text-[11px] text-muted">{everyone ? "Shared by everyone" : `${sharers.length} of ${state.people.length} sharing`}{it.qty > 1 && ` · ×${it.qty}`}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={cx("text-sm font-bold tabular-nums", it.total < 0 && "text-success")}>{fmt(it.total, c)}</span>
                  <button aria-label="Custom shares" aria-pressed={open} onClick={() => setCustom(open ? null : it.id)} className={cx("flex h-7 w-7 items-center justify-center rounded-lg", open ? "bg-brand text-white" : "text-slate-400 hover:bg-brand-soft hover:text-brand")}><SlidersHorizontal size={14} /></button>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {state.people.map((p, i) => {
                  const s = sharers.find((x) => x.personId === p.id);
                  return (
                    <span key={p.id} className={cx("flex items-center rounded-full border text-xs font-medium transition", s ? "border-brand bg-brand text-white" : "border-slate-200 bg-white text-slate-400")}>
                      <button aria-pressed={Boolean(s)} onClick={() => toggle(it.id, p.id)} className="flex items-center gap-1.5 py-1 pl-1 pr-2.5">
                        <Avatar name={p.name} index={i} size="sm" /> {p.name}{s && s.weight !== 1 && ` ×${s.weight}`}
                      </button>
                      {open && s && (
                        <span className="mr-1 flex items-center gap-0.5 rounded-full bg-white/20 px-0.5">
                          <button aria-label={`Less for ${p.name}`} onClick={() => bump(it.id, p.id, -1)} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-white/25"><Minus size={11} /></button>
                          <button aria-label={`More for ${p.name}`} onClick={() => bump(it.id, p.id, 1)} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-white/25"><Plus size={11} /></button>
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
              {open && <p className="mt-2 text-[11px] text-muted">Custom shares: use − / + to give someone a bigger portion (e.g. 2 of 3 slices).</p>}
            </Card>
          );
        })}
      </div>

      <Card className="mx-5 mt-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">Who paid the bill?</span>
          <select value={state.payerId ?? ""} onChange={(e) => app.setState({ ...state, payerId: e.target.value || null })} aria-label="Who paid" className="rounded-xl border border-slate-200 bg-bg px-2.5 py-2 text-sm font-medium outline-none focus:border-brand">
            <option value="">Not set</option>
            {state.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <span className="text-sm font-semibold">Tax, tip &amp; fees</span>
          <div className="flex rounded-xl bg-bg p-0.5 text-xs font-semibold">
            {(["proportional", "equal"] as const).map((m) => (
              <button key={m} aria-pressed={state.extrasMode === m} onClick={() => app.setState({ ...state, extrasMode: m })} className={cx("rounded-[10px] px-3 py-1.5 capitalize", state.extrasMode === m ? "bg-white text-brand shadow-sm" : "text-muted")}>{m}</button>
            ))}
          </div>
        </div>
      </Card>

      <Card className="mx-5 mt-3 !bg-ink text-white">
        <p className="text-xs text-white/60">Running totals</p>
        <div className="mt-2 space-y-1.5">
          {res.shares.map((s, i) => (
            <div key={s.personId} className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2"><Avatar name={s.name} index={i} size="sm" /> {s.name}</span>
              <span className="font-bold tabular-nums">{fmt(s.total, c)}</span>
            </div>
          ))}
        </div>
        <Button variant="success" className="mt-4 w-full" disabled={state.people.length === 0} onClick={() => { app.sound("tap"); app.go("settle"); }}>See settlement <ArrowRight size={18} /></Button>
      </Card>
    </div>
  );
}
