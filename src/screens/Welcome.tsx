import { ArrowRight, Bot, ReceiptText, ScanLine } from "lucide-react";
import { useState } from "react";
import { Button, Logo, cx } from "../ui.tsx";

export function Welcome({ initial, onDone }: { initial: string; onDone: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const steps = [
    { icon: ScanLine, title: "Scan it", text: "Photograph any restaurant or grocery receipt." },
    { icon: Bot, title: "Split it", text: "Say who had what. The AI does the assigning." },
    { icon: ReceiptText, title: "Settle it", text: "Exact amounts for everyone, ready to share." },
  ];
  return (
    <div className={cx("welcome grad flex h-full flex-col overflow-y-auto px-6 text-white",
      // In the Android app this screen runs edge to edge, so keep clear of the status and navigation bars.
      __NATIVE__ ? "pb-[calc(env(safe-area-inset-bottom)+2rem)] pt-[max(3rem,calc(env(safe-area-inset-top)+1.5rem))]" : "pb-8 pt-12")}>
      <div className="rise flex items-center gap-3">
        <div className="rounded-2xl bg-white/15 p-1.5 backdrop-blur"><Logo size={44} /></div>
        <div>
          <p className="text-xl font-bold leading-tight">Snap &amp; Split</p>
          <p className="text-xs text-white/75">Scan it. Split it. Settle it.</p>
        </div>
      </div>

      <h1 className="rise mt-10 text-[34px] font-extrabold leading-[1.1] tracking-tight">Fair bills,<br />zero awkward maths.</h1>
      <p className="rise mt-3 text-[15px] text-white/80">For friends and roommates who share dinners, groceries and everything in between.</p>

      <div className="mt-8 space-y-3">
        {steps.map((s, i) => (
          <div key={s.title} className="rise flex items-center gap-3 rounded-2xl bg-white/12 p-3.5 backdrop-blur" style={{ animationDelay: `${i * 70}ms` }}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand"><s.icon size={20} /></span>
            <div><p className="text-sm font-semibold">{s.title}</p><p className="text-xs text-white/75">{s.text}</p></div>
          </div>
        ))}
      </div>

      <form className="mt-auto pt-8" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onDone(name.trim()); }}>
        <label htmlFor="name" className="text-xs font-medium text-white/80">What should we call you?</label>
        <input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your first name" autoComplete="given-name" maxLength={24}
          className="mt-1.5 w-full rounded-2xl border-0 bg-white px-4 py-3.5 text-base font-medium text-ink outline-none ring-white/60 placeholder:text-slate-400 focus:ring-4" />
        <Button type="submit" variant="ghost" disabled={!name.trim()}
          className={cx("mt-3 w-full !border-0 !py-3.5 !text-base disabled:!opacity-100", name.trim() ? "!bg-white !text-brand shadow-xl shadow-black/20" : "!bg-white/25 !text-white/80")}>
          Get started <ArrowRight size={18} />
        </Button>
      </form>
    </div>
  );
}
