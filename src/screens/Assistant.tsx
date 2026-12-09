import { AlertCircle, ArrowRight, Bot, Check, Mic, Send, Square, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api.ts";
import type { ChatMsg } from "../lib/store.ts";
import { canSpeak, speak, spokenVersion, stopSpeaking, useVoiceInput } from "../lib/voice.ts";
import { Button, Empty, Header, cx, useApp } from "../ui.tsx";

const EXAMPLES = ["Priya and I shared the pizza", "Arjun skipped dessert", "I paid the entire bill", "Split the tax equally"];
const MUTE_KEY = "ss.voiceMuted";

/** What the voice assistant is doing right now; shown as one status line and exposed for tests. */
type Phase = "idle" | "listening" | "heard" | "processing" | "response" | "error";

export function Assistant() {
  const app = useApp();
  const state = app.state;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [heard, setHeard] = useState(false);      // the input holds a voice transcript waiting for the user to check and send
  const [responded, setResponded] = useState(false);
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTE_KEY) === "1");
  const sending = useRef(false);                   // synchronous lock: a double tap or Enter+tap can never submit twice
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  const voice = useVoiceInput({
    // The finished transcript is put in the box for the user to check. It is never sent automatically.
    onFinal: (t) => { setText(t); setHeard(true); setResponded(false); input.current?.focus(); },
  });
  const listening = voice.status === "listening";

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [app.chat.length, busy, listening]);
  useEffect(() => () => stopSpeaking(), []);

  if (!state) return <Empty icon={<Bot size={24} />} title="The assistant needs a bill" text="Scan a receipt, then tell me who had what in plain words." action={<Button onClick={() => app.go("scan")}>Scan a receipt</Button>} />;

  const send = async (raw: string, viaVoice = false) => {
    const msg = raw.trim();
    if (!msg || sending.current || listening) return;
    sending.current = true;
    stopSpeaking();
    setText(""); setHeard(false); setResponded(false);
    const history = app.chat.map((m) => ({ role: m.role, text: m.text }));
    const next: ChatMsg[] = [...app.chat, { role: "user", text: msg }];
    app.setChat(next);
    setBusy(true);
    try {
      const out = await api.assistant(state, msg, history);
      app.setState(out.state);
      app.setChat([...next, { role: "assistant", text: out.reply, calls: out.calls, clarification: out.clarification }]);
      if (out.calls.some((c) => c.ok && c.name !== "ask_clarification" && c.name !== "calculate_split")) app.sound("tap");
      setResponded(true);
      // Spoken replies only answer spoken instructions, and only when not muted.
      if (viaVoice && !muted) speak(spokenVersion(out.reply));
    } catch (e) {
      app.setChat([...next, { role: "assistant", text: `Sorry, that didn't go through: ${(e as Error).message}` }]);
      app.toast("Assistant error", "error");
    } finally { setBusy(false); sending.current = false; }
  };

  const startVoice = () => { stopSpeaking(); setHeard(false); setResponded(false); setText(""); voice.start(); };
  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
    if (m) stopSpeaking();
    app.toast(m ? "Spoken replies off" : "Spoken replies on");
  };

  const last = app.chat[app.chat.length - 1];
  const phase: Phase = voice.status === "error" ? "error" : listening ? "listening" : busy ? "processing" : heard ? "heard" : responded ? "response" : "idle";
  const STATUS: Record<Phase, string> = {
    idle: "",
    listening: "Listening…",
    heard: "Heard you. Check the text, then send.",
    processing: "Working on it…",
    response: last?.clarification ? "I need one answer from you." : "Done. Reply is above.",
    error: "",
  };

  return (
    <div className="flex h-full flex-col" data-voice-phase={phase}>
      <Header title="Split assistant" subtitle="Say or type who had what."
        right={
          <div className="mt-1 flex items-center gap-1.5">
            {canSpeak() && (
              <button type="button" onClick={toggleMute} aria-pressed={!muted} aria-label={muted ? "Turn spoken replies on" : "Turn spoken replies off"}
                className={cx("flex h-8 w-8 items-center justify-center rounded-full transition", muted ? "bg-slate-100 text-slate-400" : "bg-brand-soft text-brand")}>
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
            )}
            <span className={cx("rounded-full px-2.5 py-1 text-[11px] font-semibold", app.provider === "demo" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800")}>{app.provider === "demo" ? "Demo rules" : `AI: ${app.provider}`}</span>
          </div>
        } />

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
              <p className="whitespace-pre-wrap break-words">{m.text}</p>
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

      <div className="border-t border-slate-200/70 bg-white px-4 pb-3 pt-3">
        {voice.status === "error" && (
          <div role="alert" className="mb-2.5 flex items-start gap-2.5 rounded-2xl bg-rose-50 px-3.5 py-3 text-[13px] leading-snug text-rose-800">
            <AlertCircle size={17} className="mt-0.5 shrink-0" />
            <p className="min-w-0 flex-1">{voice.error}</p>
            <button type="button" onClick={voice.dismissError} aria-label="Dismiss" className="-mr-1 -mt-0.5 shrink-0 rounded-full p-1 text-rose-500 hover:bg-rose-100"><X size={15} /></button>
          </div>
        )}

        {listening ? (
          <div className="rounded-3xl bg-brand-soft p-3.5" aria-label="Voice input">
            <div className="flex items-center gap-3">
              <span className="relative flex h-11 w-11 shrink-0 items-center justify-center" aria-hidden>
                <span className="listening-ring absolute inset-0 rounded-full bg-brand/30" />
                <span className="grad relative flex h-11 w-11 items-center justify-center rounded-full text-white"><Mic size={19} /></span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-brand" role="status">Listening…</p>
                <p className={cx("break-words text-sm leading-snug", voice.interim ? "text-ink" : "text-muted")} aria-live="polite">{voice.interim || "Say who had what, then tap Stop."}</p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button type="button" variant="ghost" onClick={voice.cancel} className="!py-2.5"><X size={16} /> Cancel</Button>
              <Button type="button" onClick={voice.stop} className="!py-2.5"><Square size={14} fill="currentColor" /> Stop</Button>
            </div>
          </div>
        ) : (
          <>
            {phase === "heard" && text.length > 28 && (
              <p className="mb-2 break-words rounded-2xl bg-brand-soft px-3.5 py-2.5 text-sm leading-snug text-ink" aria-label="What I heard">“{text}”</p>
            )}
            {STATUS[phase] && <p role="status" className={cx("mb-2 text-center text-xs font-semibold", phase === "heard" ? "text-brand" : "text-muted")}>{STATUS[phase]}</p>}
            {app.chat.length > 0 && !busy && (
              <button onClick={() => app.go("settle")} className="mb-2 flex w-full items-center justify-center gap-1 text-xs font-semibold text-brand">Done? See the settlement <ArrowRight size={13} /></button>
            )}
            <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void send(text, heard); }}>
              <button type="button" aria-label="Speak your instruction" onClick={startVoice} disabled={busy}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand transition active:scale-95 disabled:opacity-40">
                <Mic size={19} />
              </button>
              <input ref={input} value={text} onChange={(e) => { setText(e.target.value); if (!e.target.value.trim()) setHeard(false); }} placeholder="e.g. Priya and I shared the pizza" aria-label="Instruction"
                className={cx("min-w-0 flex-1 rounded-2xl border bg-bg px-4 py-3 text-sm outline-none focus:border-brand", heard ? "border-brand" : "border-slate-200")} />
              <button aria-label="Send" disabled={!text.trim() || busy} className="grad flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white disabled:opacity-40"><Send size={18} /></button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
