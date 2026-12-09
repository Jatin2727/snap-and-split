// Voice input (Web Speech API) and optional spoken replies (SpeechSynthesis) for the split assistant.
// Everything here runs in the browser; no API key is involved. The recognised text is only ever
// handed back to the screen, which sends it through the same /api/assistant call as typed text.
import { useCallback, useEffect, useRef, useState } from "react";

interface SRAlternative { transcript: string }
interface SRResult { isFinal: boolean; 0: SRAlternative; length: number }
interface SREvent { resultIndex: number; results: ArrayLike<SRResult> }
interface SRError { error: string }
interface Recognition {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onstart: (() => void) | null; onresult: ((e: SREvent) => void) | null; onerror: ((e: SRError) => void) | null; onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

const ctor = (): RecognitionCtor | undefined => {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export type VoiceStatus = "idle" | "listening" | "error";
export type VoiceSupport = "ok" | "insecure" | "unsupported";

export function voiceSupport(): VoiceSupport {
  if (!ctor()) return "unsupported";
  if (!window.isSecureContext) return "insecure";
  return "ok";
}

export const SUPPORT_MESSAGE: Record<Exclude<VoiceSupport, "ok">, string> = {
  insecure: "Voice needs a secure page. Open the app over HTTPS (or on localhost), or type your instruction instead.",
  unsupported: "This browser can't do voice input. Use Chrome on Android or desktop, or type your instruction instead.",
};

/** True inside the Android app, where the settings to point people at are the phone's, not a browser's. */
const inApp = () => typeof __NATIVE__ !== "undefined" && __NATIVE__;

/** Plain-language message for each Web Speech error code. */
export function voiceErrorMessage(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return inApp()
        ? "Microphone access is blocked. Allow the microphone for Snap & Split in your phone's Settings > Apps, then tap the mic again. You can also type instead."
        : "Microphone access is blocked. Allow the microphone for this site in your browser's site settings, then tap the mic again. You can also type instead.";
    case "unavailable": return "Voice input isn't available on this phone (it needs a speech service such as Google's). Type instead.";
    case "audio-capture": return "No microphone was found. Check that one is connected, or type instead.";
    case "network": return "Voice recognition needs an internet connection and couldn't reach its service. Check your connection, or type instead.";
    case "no-speech": return "I didn't hear anything. Tap the mic and try again, a little closer to the phone.";
    case "empty": return "I couldn't make out any words. Try again, or type instead.";
    case "language-not-supported": return "English voice input isn't available in this browser. Type instead.";
    default: return "Voice input stopped unexpectedly. Try again, or type instead.";
  }
}

/** Speech-to-text often returns lower-case text with stray spaces; tidy it without changing the words. */
export function cleanTranscript(raw: string): string {
  const t = raw.replace(/\s+/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
}

interface Options { onFinal: (text: string) => void }

/**
 * One recognition session at a time. While listening, `interim` holds the live transcript for display
 * only. Nothing is sent anywhere from here: when the person stops (or goes quiet) `onFinal` receives the
 * complete text; on cancel, on an error or on an empty result it is never called.
 */
export function useVoiceInput({ onFinal }: Options) {
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const rec = useRef<Recognition | null>(null);
  const finalText = useRef("");
  const live = useRef("");
  const cancelled = useRef(false);
  const failed = useRef(false);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  const fail = useCallback((code: string) => { failed.current = true; setError(voiceErrorMessage(code)); setStatus("error"); setInterim(""); }, []);

  const start = useCallback(() => {
    const support = voiceSupport();
    if (support !== "ok") { setError(SUPPORT_MESSAGE[support]); setStatus("error"); return; }
    if (rec.current) return; // already listening: ignore double taps
    const Ctor = ctor()!;
    const r = new Ctor();
    r.lang = /^en\b/i.test(navigator.language || "") ? navigator.language : "en-IN";
    r.interimResults = true;
    r.continuous = false; // one utterance; ends by itself on silence, which is the most reliable mode on Android Chrome
    r.maxAlternatives = 1;
    finalText.current = ""; live.current = ""; cancelled.current = false; failed.current = false;
    r.onresult = (e) => {
      let fin = "", pending = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) fin += `${res[0].transcript} `; else pending += `${res[0].transcript} `;
      }
      finalText.current = fin;
      live.current = `${fin}${pending}`;
      setInterim(cleanTranscript(live.current));
    };
    r.onerror = (e) => { if (e.error !== "aborted") fail(e.error); };
    r.onend = () => {
      rec.current = null;
      if (cancelled.current || failed.current) return;
      // Some browsers end without marking the last words final; what was shown live is what was heard.
      const text = cleanTranscript(finalText.current || live.current);
      setInterim("");
      if (!text) return fail("empty");
      setStatus("idle");
      onFinalRef.current(text);
    };
    rec.current = r;
    setError(""); setInterim(""); setStatus("listening");
    try { r.start(); } catch { rec.current = null; fail("start"); }
  }, [fail]);

  /** Finish speaking: the recogniser delivers what it has, then `onFinal` runs. */
  const stop = useCallback(() => {
    const r = rec.current;
    if (!r) return;
    try { r.stop(); } catch { /* not started yet */ }
    // Some mobile browsers occasionally never fire "end" after stop(). Finish by hand so the screen cannot stay on "Listening".
    window.setTimeout(() => { if (rec.current !== r) return;
      const finish = r.onend;
      r.onend = null; r.onerror = null; // detach first so a late event cannot deliver the transcript twice
      try { r.abort(); } catch { /* ignore */ }
      finish?.();
    }, 2500);
  }, []);
  /** Throw the recording away. */
  const cancel = useCallback(() => {
    cancelled.current = true;
    try { rec.current?.abort(); } catch { /* already stopped */ }
    rec.current = null;
    setInterim(""); setError(""); setStatus("idle");
  }, []);
  const dismissError = useCallback(() => { setError(""); setStatus("idle"); }, []);

  useEffect(() => () => { cancelled.current = true; try { rec.current?.abort(); } catch { /* ignore */ } }, []);

  return { status, interim, error, start, stop, cancel, dismissError };
}

/* ----------------------------- spoken replies ----------------------------- */

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

/**
 * The part of an assistant reply that is read aloud: its first line only (the confirmation or the
 * question), never the "Now: …" line with everyone's amounts, and nothing long. The words are taken
 * from the reply itself, so what is spoken always matches what is shown.
 */
export function spokenVersion(reply: string): string {
  const first = (reply.split("\n")[0] ?? "").trim();
  if (!first || /^now:/i.test(first)) return "The updated shares are on screen.";
  const MONEY = /[₹$€£]\s?[\d,]+(\.\d+)?|\b\d+\.\d{2}\b/;
  const lead = first.match(/^(Done|I couldn't do this):\s*/i)?.[0] ?? "";
  // A reply is a list of results joined by ";". A result that states an amount is not read out (and is not
  // rewritten either: cutting the number out of a sentence would make it say something the screen does not).
  const clauses = first.slice(lead.length).replace(/\.+$/, "").split(/;\s*/);
  const sayable = clauses.filter((c) => !MONEY.test(c)).map((c) => c.replace(/\bi\d+\b\s*/g, "").replace(/["“”]/g, "").replace(/\s+/g, " ").trim()).filter(Boolean);
  if (sayable.length === 0) return "Done. The details are on screen.";
  let plain = `${lead}${sayable.join("; ")}`;
  if (!/[.?!]$/.test(plain)) plain += ".";
  if (sayable.length < clauses.length) plain += " The amounts are on screen.";
  if (plain.length <= 170) return plain;
  const cut = plain.slice(0, 150).replace(/[;,.][^;,.]*$/, "");
  return `${cut || plain.slice(0, 120)}. The rest is on screen.`;
}

export function speak(text: string): void {
  if (!canSpeak() || !text) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-IN";
  u.rate = 1.03;
  window.speechSynthesis.speak(u);
}
export const stopSpeaking = () => { if (canSpeak()) window.speechSynthesis.cancel(); };
