import { ArrowRight, Bot, Check, Mic, MicOff, Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api.ts";
import type { ChatMsg } from "../lib/store.ts";
import { Button, Empty, Header, cx, useApp } from "../ui.tsx";

interface Recognition { lang: string; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null }
const SR = (window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition });
const Speech = SR.SpeechRecognition ?? SR.webkitSpeechRecognition;

const EXAMPLES = ["Priya and I shared the pizza", "Arjun skipped dessert", "I paid the entire bill", "Split the tax equally"];

export function Assistant() {
  const app = useApp();
  const state = app.state;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [app.chat.length, busy]);
  useEffect(() => () => rec.current?.stop(), []);

  if (!state) return <Empty icon={<Bot size={24} />} title="The assistant needs a bill" text="Scan a receipt, then tell me who had what in plain words." action={<Button onClick={() => app.go("scan")}>Scan a receipt</Button>} />;

  const send = async (raw: string) => {
    const msg = raw.trim();
    if (!msg || busy) return;
    setText("");
    const history = app.chat.map((m) => ({ role: m.role, text: m.text }));
    const next: ChatMsg[] = [...app.chat, { role: "user", text: msg }];
    app.setChat(next);
    setBusy(true);
    try {
      const out = await api.assistant(state, msg, history);
      app.setState(out.state);
      app.setChat([...next, { role: "assistant", text: out.reply, calls: out.calls, clarification: out.clarification }]);
      if (out.calls.some((c) => c.ok && c.name !== "ask_clarification" && c.name !== "calculate_split")) app.sound("tap");
    } catch (e) {
      app.setChat([...next, { role: "assistant", text: `Sorry, that didn't go through: ${(e as Error).message}` }]);
      app.toast("Assistant error", "error");
    } finally { setBusy(false); }
  };

  const mic = () => {
    if (!Speech) return app.toast("Voice input isn't supported in this browser. Type instead.", "error");
    if (listening) return rec.current?.stop();
    const r = new Speech();
    r.lang = navigator.language || "en-IN";
    r.interimResults = true;
    r.onresult = (e) => setText(Array.from(e.results).map((x) => x[0].transcript).join(" "));
    r.onend = () => setListening(false);
    r.onerror = () => { setListening(false); app.toast("Couldn't hear that. Check microphone permission.", "error"); };
    rec.current = r;
    setListening(true);
    r.start();
  };

  const last = app.chat[app.chat.length - 1];

  return (
    <div className="flex h-full flex-col">
      <Header title="Split assistant" subtitle="Say who had what, in your own words."
        right={<span className={cx("mt-1 rounded-full px-2.5 py-1 text-[11px] font-semibold", app.provider === "demo" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800")}>{app.provider === "demo" ? "Demo rules" : `AI: ${app.provider}`}</span>} />

      <div className="no-scrollbar flex-1 space-y-3 overflow-y-auto px-5 pb-4">
        {app.chat.length === 0 && (
          <div className="rise rounded-3xl bg-white p-4 shadow-card">
            <p className="text-sm font-semibold">Try saying…</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {EXAMPLES.map((e) => <button key={e} onClick={() => void send(e)} className="rounded-full bg-brand-soft px-3 py-1.5 text-left text-[13px] font-medium text-brand hover:bg-brand/15">“{e}”</button>)}
            </div>
            <p className="mt-3 text-xs text-muted">Items on this bill: {state.receipt.items.filter((i) => !i.isDiscount).map((i) => i.name).join(", ")}.</p>
          </div>
        )}

        {app.chat.map((m, i) => (
          <div key={i} className={cx("rise flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[86%] rounded-3xl px-4 py-2.5 text-sm leading-relaxed", m.role === "user" ? "grad rounded-br-lg text-white" : "rounded-bl-lg bg-white shadow-card")}>
              <p className="whitespace-pre-wrap">{m.text}</p>
              {m.calls && m.calls.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {m.calls.map((c, k) => (
                    <span key={k} title={c.result} className={cx("flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px]", c.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-600")}>
                      {c.ok ? <Check size={10} /> : <X size={10} />}{c.name}()
                    </span>
                  ))}
                </div>
              )}
              {m.clarification && m === last && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {m.clarification.options.map((o) => <button key={o} onClick={() => void send(o)} className="rounded-full border border-brand px-3 py-1 text-[13px] font-semibold text-brand hover:bg-brand-soft">{o}</button>)}
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && <div className="flex justify-start"><div className="rounded-3xl rounded-bl-lg bg-white px-4 py-3 shadow-card"><span className="flex gap-1">{[0, 1, 2].map((d) => <i key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand" style={{ animationDelay: `${d * 120}ms` }} />)}</span></div></div>}
        <div ref={end} />
      </div>

      <div className="border-t border-slate-200/70 bg-white px-4 pb-24 pt-3">
        {app.chat.length > 0 && !busy && (
          <button onClick={() => app.go("settle")} className="mb-2 flex w-full items-center justify-center gap-1 text-xs font-semibold text-brand">Done? See the settlement <ArrowRight size={13} /></button>
        )}
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
          <button type="button" aria-label={listening ? "Stop listening" : "Speak"} aria-pressed={listening} onClick={mic}
            className={cx("flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition", listening ? "animate-pulse bg-rose-500 text-white" : "bg-brand-soft text-brand")}>
            {listening ? <MicOff size={19} /> : <Mic size={19} />}
          </button>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={listening ? "Listening…" : "e.g. Priya and I shared the pizza"} aria-label="Instruction"
            className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-bg px-4 py-3 text-sm outline-none focus:border-brand" />
          <button aria-label="Send" disabled={!text.trim() || busy} className="grad flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white disabled:opacity-40"><Send size={18} /></button>
        </form>
      </div>
    </div>
  );
}
