// Android app only. This file is loaded only by the Android build (see __NATIVE__ in vite.config.ts);
// the website bundle never includes it.
//
// Android's in-app web view has no Web Speech API, so voice input and spoken replies are provided by
// native plugins and exposed under the same browser names (SpeechRecognition, speechSynthesis). The
// voice code in voice.ts therefore runs unchanged, with the same review-before-send behaviour.
import { App } from "@capacitor/app";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { SpeechRecognition } from "@capacitor-community/speech-recognition";
import { TextToSpeech } from "@capacitor-community/text-to-speech";
import type { PluginListenerHandle } from "@capacitor/core";

interface Result { isFinal: boolean; 0: { transcript: string }; length: 1 }

class NativeRecognition {
  lang = "en-IN"; interimResults = true; continuous = false; maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onresult: ((e: { resultIndex: number; results: Result[] }) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;

  private handles: PluginListenerHandle[] = [];
  private poll = 0;
  private settle = 0;
  private done = false;
  private text = "";

  start(): void { void this.begin(); }

  private async begin(): Promise<void> {
    try {
      if (!(await SpeechRecognition.available()).available) return this.fail("unavailable");
      let perm = (await SpeechRecognition.checkPermissions()).speechRecognition;
      if (perm !== "granted") perm = (await SpeechRecognition.requestPermissions()).speechRecognition;
      if (perm !== "granted") return this.fail("not-allowed");
      if (this.done) return; // cancelled while the permission dialog was open
      this.handles.push(await SpeechRecognition.addListener("partialResults", (d) => {
        const heard = d.matches?.[0] ?? "";
        if (heard) { this.text = heard; this.emit(false); }
        if (this.settle) this.finishSoon(250); // results that arrive after speech ended are the final ones
      }));
      // After speech ends the recogniser still has to deliver its final words; give it time on a slow connection.
      this.handles.push(await SpeechRecognition.addListener("listeningState", (d) => { if (d.status === "stopped") this.finishSoon(1800); }));
      await SpeechRecognition.start({ language: this.lang, maxResults: 1, partialResults: true, popup: false });
      this.onstart?.();
      // The plugin does not report errors (silence, no match, network) in this mode. It does stop listening,
      // so watch for that and finish with whatever was heard; an empty result is reported as "nothing heard".
      this.poll = window.setInterval(() => {
        void SpeechRecognition.isListening().then((s) => { if (!s.listening && !this.settle) this.finishSoon(1200); }).catch(() => this.finishSoon(0));
      }, 700);
    } catch {
      this.fail("start");
    }
  }

  private emit(isFinal: boolean): void {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal, 0: { transcript: this.text }, length: 1 }] });
  }

  private finishSoon(ms: number): void {
    if (this.done) return;
    window.clearTimeout(this.settle);
    this.settle = window.setTimeout(() => this.finish(), ms);
  }

  private finish(): void {
    if (this.done) return;
    this.cleanup();
    if (this.text) this.emit(true);
    this.onend?.();
  }

  private fail(code: string): void {
    if (this.done) return;
    this.cleanup();
    this.onerror?.({ error: code });
    this.onend?.();
  }

  private cleanup(): void {
    this.done = true;
    window.clearInterval(this.poll); window.clearTimeout(this.settle);
    for (const h of this.handles) void h.remove().catch(() => {});
    this.handles = [];
  }

  /** Done speaking: ask the recogniser for its final result, then finish. */
  stop(): void {
    if (this.done) return;
    void SpeechRecognition.stop().catch(() => {});
    this.finishSoon(1500);
  }

  /** Throw the recording away without reporting anything. */
  abort(): void {
    if (this.done) return;
    this.cleanup();
    void SpeechRecognition.stop().catch(() => {});
  }
}

/** Install the native voice bridges. Call once, before the app renders. */
export function installNativeVoice(): void {
  const w = window as unknown as Record<string, unknown>;
  w.SpeechRecognition = NativeRecognition;
  w.webkitSpeechRecognition = NativeRecognition;
  w.SpeechSynthesisUtterance = class { lang = "en-IN"; rate = 1; constructor(public text: string) {} };
  const synth = {
    cancel: () => { void TextToSpeech.stop().catch(() => {}); },
    speak: (u: { text: string; lang?: string; rate?: number }) => {
      // Not every phone has an Indian-English voice installed, so fall back to other English voices.
      const langs = [...new Set([u.lang || "en-IN", "en-US", "en-GB"])];
      const say = (i: number): void => {
        void TextToSpeech.speak({ text: u.text, lang: langs[i], rate: u.rate || 1 }).catch((e: unknown) => {
          if (i + 1 < langs.length && /not supported/i.test(String((e as { message?: string } | null)?.message ?? e))) say(i + 1);
        });
      };
      say(0);
    },
    getVoices: () => [],
  };
  try { Object.defineProperty(window, "speechSynthesis", { configurable: true, value: synth }); } catch { /* keep the web view's own */ }
}

// Closing the share sheet without choosing an app is not a failure.
const cancelled = (e: unknown) => /cancel/i.test(String((e as { message?: string } | null)?.message ?? e));

/** Android share sheet with the summary as text. False when the sheet could not be opened. */
export async function shareText(title: string, text: string): Promise<boolean> {
  try { await Share.share({ title, text, dialogTitle: "Share the split" }); return true; } catch (e) { return cancelled(e); }
}

/**
 * "Export" inside the app. A web view cannot download files, so the summary is written to a text file in the
 * app's cache and handed to the share sheet, where it can be saved to Drive or Files, or sent as an attachment.
 */
export async function shareTextFile(name: string, text: string): Promise<boolean> {
  try {
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, files: [uri], dialogTitle: "Save or send the summary" });
    return true;
  } catch (e) { return cancelled(e); }
}

/** Android back button / back gesture. The handler returns false when there is nowhere to go back to. */
export function onBackButton(handler: () => boolean): () => void {
  let handle: PluginListenerHandle | null = null, off = false;
  void App.addListener("backButton", () => { if (!handler()) void App.minimizeApp(); }).then((h) => { if (off) void h.remove(); else handle = h; });
  return () => { off = true; void handle?.remove(); };
}
