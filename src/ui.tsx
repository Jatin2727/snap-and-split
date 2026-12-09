import { createContext, useContext, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { SplitState } from "../shared/types.ts";
import type { Beta } from "./lib/api.ts";
import type { ChatMsg, Profile, SavedBill } from "./lib/store.ts";

export type Screen = "welcome" | "home" | "scan" | "items" | "assign" | "assistant" | "settle" | "settings";

export interface Ctx {
  profile: Profile;
  setProfile: (p: Profile) => void;
  friends: string[];
  setFriends: (f: string[]) => void;
  bills: SavedBill[];
  setBills: (b: SavedBill[]) => void;
  state: SplitState | null;
  setState: (s: SplitState | null) => void;
  paid: Record<string, boolean>;
  setPaid: (p: Record<string, boolean>) => void;
  chat: ChatMsg[];
  setChat: (c: ChatMsg[]) => void;
  preview: string | null;
  setPreview: (p: string | null) => void;
  screen: Screen;
  go: (s: Screen) => void;
  toast: (text: string, kind?: "ok" | "error") => void;
  sound: (name: "tap" | "success" | "scan") => void;
  provider: string;
  beta: Beta | null;
  refreshAccess: () => Promise<void>;
}

export const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Button({ variant = "primary", className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "soft" | "ghost" | "success" }) {
  const styles = {
    primary: "grad text-white shadow-lg shadow-brand/25 hover:brightness-110",
    soft: "bg-brand-soft text-brand hover:bg-brand/15",
    ghost: "bg-white text-ink border border-slate-200 hover:bg-slate-50",
    success: "bg-success text-white shadow-lg shadow-success/25 hover:brightness-105",
  }[variant];
  return (
    <button {...rest} className={cx("inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100", styles, className)}>
      {children}
    </button>
  );
}

export function Card({ className, children, onClick }: { className?: string; children: ReactNode; onClick?: () => void }) {
  return <div onClick={onClick} className={cx("rounded-3xl bg-white p-4 shadow-card", onClick && "cursor-pointer transition hover:-translate-y-0.5", className)}>{children}</div>;
}

export function Header({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-6">
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="rise mx-5 mt-10 flex flex-col items-center rounded-3xl border border-dashed border-slate-300 bg-white/60 px-6 py-10 text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">{icon}</div>
      <p className="text-base font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

const COLORS = ["bg-indigo-500", "bg-violet-500", "bg-emerald-500", "bg-amber-500", "bg-rose-500", "bg-sky-500", "bg-fuchsia-500", "bg-teal-500"];
export function Avatar({ name, index, size = "md" }: { name: string; index: number; size?: "sm" | "md" }) {
  return (
    <span className={cx("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white", COLORS[index % COLORS.length], size === "sm" ? "h-6 w-6 text-[10px]" : "h-9 w-9 text-sm")}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-label="Snap & Split logo">
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5145E5" /><stop offset="1" stopColor="#8B5CF6" /></linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#lg)" />
      <path d="M18 13h28v36l-4.7-3.2-4.6 3.2-4.7-3.2-4.7 3.2-4.6-3.2L18 49z" fill="#fff" />
      <path d="M32 17v29" stroke="#5145E5" strokeWidth="2.4" strokeDasharray="3.2 3.2" strokeLinecap="round" />
      <path d="M22.5 23h5.5M22.5 29h5.5M22.5 35h5.5M36 23h5.5M36 29h5.5M36 35h5.5" stroke="#C7C3F7" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export { cx };
