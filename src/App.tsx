import { Bot, CheckCircle2, Home, ReceiptText, ScanLine, Users, XCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SplitState } from "../shared/types.ts";
import { api, play, type Beta } from "./lib/api.ts";
import { db, demoBills, newState, type ChatMsg, type Profile, type SavedBill } from "./lib/store.ts";
import { Assign } from "./screens/Assign.tsx";
import { Assistant } from "./screens/Assistant.tsx";
import { Dashboard } from "./screens/Dashboard.tsx";
import { Items } from "./screens/Items.tsx";
import { Scan } from "./screens/Scan.tsx";
import { Settings } from "./screens/Settings.tsx";
import { Settle } from "./screens/Settle.tsx";
import { Welcome } from "./screens/Welcome.tsx";
import { AppCtx, cx, type Ctx, type Screen } from "./ui.tsx";

const TABS: { id: Screen; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "scan", label: "Scan", icon: ScanLine },
  { id: "assign", label: "Split", icon: Users },
  { id: "assistant", label: "Assistant", icon: Bot },
  { id: "settle", label: "Settle", icon: ReceiptText },
];

export default function App() {
  const [profile, setProfileS] = useState<Profile | null>(() => db.profile());
  const [friends, setFriendsS] = useState<string[]>(() => db.friends());
  const [bills, setBillsS] = useState<SavedBill[]>(() => db.bills());
  const draft = useMemo(() => db.draft(), []);
  const [state, setStateS] = useState<SplitState | null>(draft?.state ?? null);
  const [paid, setPaid] = useState<Record<string, boolean>>(draft?.paid ?? {});
  const [chat, setChat] = useState<ChatMsg[]>(draft?.chat ?? []);
  const [preview, setPreview] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>(profile ? "home" : "welcome");
  const [toasts, setToasts] = useState<{ id: number; text: string; kind: "ok" | "error" }[]>([]);
  const [provider, setProvider] = useState("…");

  const [beta, setBeta] = useState<Beta | null>(null);
  const refreshAccess = useCallback(() => api.health().then((h) => { setProvider(h.provider); setBeta(h.beta ?? null); }), []);
  useEffect(() => { void refreshAccess(); }, [refreshAccess]);

  // Dev helper for store screenshots: /app/?shot=home|items|assign|assistant|settle seeds a sample split
  // through the real API and opens that screen. Nothing here runs in normal use.
  useEffect(() => {
    const shot = new URLSearchParams(location.search).get("shot") as Screen | null;
    if (!shot) return;
    void (async () => {
      const me: Profile = { name: "Jatin", payId: "", sounds: false };
      db.setProfile(me); setProfileS(me);
      db.setFriends(["Priya", "Arjun"]); setFriendsS(["Priya", "Arjun"]);
      const demo = demoBills(me.name); db.setBills(demo); setBillsS(demo);
      let s = newState((await api.parse(null)).receipt, me, ["Priya", "Arjun"]);
      const msgs: ChatMsg[] = [];
      if (shot !== "items" && shot !== "home") {
        for (const text of ["Priya and I shared the pizza, Arjun skipped dessert", "I paid the entire bill", "Rahul had the bread"]) {
          const out = await api.assistant(s, text, msgs.map((m) => ({ role: m.role, text: m.text })));
          s = out.state;
          msgs.push({ role: "user", text }, { role: "assistant", text: out.reply, calls: out.calls, clarification: out.clarification });
        }
      }
      if (shot !== "home") { setStateS(s); setChat(msgs); if (shot === "settle") setPaid({ p2: true }); }
      setScreen(shot);
    })();
  }, []);
  useEffect(() => { db.setDraft(state ? { state, paid, chat } : null); }, [state, paid, chat]);

  // Android app: the back button steps back through the screens, then sends the app to the background.
  const screenRef = useRef(screen);
  screenRef.current = screen;
  useEffect(() => {
    if (!__NATIVE__) return;
    let off = () => {};
    void import("./lib/native.ts").then((n) => {
      off = n.onBackButton(() => {
        const s = screenRef.current;
        if (s === "home" || s === "welcome") return false;
        setScreen(s === "items" ? "scan" : "home");
        return true;
      });
    });
    return () => off();
  }, []);

  const toast = useCallback((text: string, kind: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 5000 : 2600);
  }, []);

  if (!profile || screen === "welcome") {
    return (
      <Shell bleed>
        <Welcome
          initial={profile?.name ?? ""}
          onDone={(name) => {
            const p: Profile = { name, payId: profile?.payId ?? "", sounds: profile?.sounds ?? true };
            db.setProfile(p); setProfileS(p);
            if (db.bills().length === 0) { const demo = demoBills(name); db.setBills(demo); setBillsS(demo); }
            if (db.friends().length === 0) { db.setFriends(["Priya", "Arjun"]); setFriendsS(["Priya", "Arjun"]); }
            play("tap", p.sounds);
            setScreen("home");
          }}
        />
      </Shell>
    );
  }

  const ctx: Ctx = {
    profile,
    setProfile: (p) => { db.setProfile(p); setProfileS(p); },
    friends,
    setFriends: (f) => { db.setFriends(f); setFriendsS(db.friends()); },
    bills,
    setBills: (b) => { db.setBills(b); setBillsS(b); },
    state,
    setState: (s) => { setStateS(s); if (!s) { setPaid({}); setChat([]); setPreview(null); } },
    paid, setPaid, chat, setChat, preview, setPreview,
    screen,
    go: (s) => { setScreen(s); window.scrollTo(0, 0); },
    toast,
    sound: (n) => play(n, profile.sounds),
    provider,
    beta, refreshAccess,
  };

  const active: Screen = screen === "items" ? "scan" : screen === "settings" ? "home" : screen;
  const View = { home: Dashboard, scan: Scan, items: Items, assign: Assign, assistant: Assistant, settle: Settle, settings: Settings, welcome: Dashboard }[screen];

  return (
    <AppCtx.Provider value={ctx}>
      <Shell>
        <main key={screen} className="no-scrollbar min-h-0 flex-1 overflow-y-auto pb-32"><View /></main>

        <div className={cx("pointer-events-none absolute inset-x-0 z-50 flex flex-col items-center gap-2 px-4", __NATIVE__ ? "top-[calc(env(safe-area-inset-top)+0.75rem)]" : "top-3")}>
          {toasts.map((t) => (
            <div key={t.id} role="status" className={cx("rise pointer-events-auto flex max-w-full items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-medium text-white shadow-xl", t.kind === "error" ? "bg-rose-600" : "bg-ink")}>
              {t.kind === "error" ? <XCircle size={16} /> : <CheckCircle2 size={16} className="text-success" />}
              <span>{t.text}</span>
            </div>
          ))}
        </div>

        <nav className="absolute inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-1.5">
          <div className="grid grid-cols-5">
            {TABS.map((t) => {
              const on = active === t.id;
              const center = t.id === "scan";
              return (
                <button key={t.id} aria-label={t.label} aria-current={on ? "page" : undefined} onClick={() => { ctx.sound("tap"); ctx.go(t.id); }}
                  className={cx("flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition", on ? "text-brand" : "text-slate-400 hover:text-slate-600")}>
                  <span className={cx("flex h-9 w-9 items-center justify-center rounded-2xl transition", center ? "grad -mt-5 h-12 w-12 text-white shadow-lg shadow-brand/30" : on && "bg-brand-soft")}>
                    <t.icon size={center ? 24 : 20} />
                  </span>
                  {t.label}
                </button>
              );
            })}
          </div>
        </nav>
      </Shell>
    </AppCtx.Provider>
  );
}

/** Phone-width column, centred on larger screens. */
function Shell({ children, bleed }: { children: React.ReactNode; bleed?: boolean }) {
  return (
    <div className={cx("mx-auto flex h-full flex-col bg-bg shadow-2xl", !location.search.includes("shot=") && "max-w-[440px]")}>
      {/* In the Android app the page runs under the status bar, so keep the content below it.
          `bleed` screens (the welcome gradient) fill the whole screen and add their own spacing. */}
      <div className={cx("relative flex h-full flex-col overflow-hidden", __NATIVE__ && !bleed && "pt-[env(safe-area-inset-top)]")}>{children}</div>
    </div>
  );
}
