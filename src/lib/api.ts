import type { Clarification, Receipt, SplitState, ToolCallLog } from "../../shared/types.ts";

// The website calls its own server ("" = same origin, access kept in an HttpOnly cookie).
// The Android app calls the server by its HTTPS address and carries its access grant as a bearer token,
// because cookies are not sent from an app's built-in pages to another site.
const API = __API_BASE__;
// Not an "ss." key on purpose: "Reset" in Settings clears those, and on the website it leaves the access cookie alone.
const TOKEN_KEY = "snapsplit.access";
const auth = (): Record<string, string> => {
  if (!__NATIVE__) return {};
  try { const t = localStorage.getItem(TOKEN_KEY); return t ? { authorization: `Bearer ${t}` } : {}; } catch { return {}; }
};

async function post<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API + url, { method: "POST", headers: { "content-type": "application/json", ...auth() }, body: JSON.stringify(body) });
  } catch {
    throw new Error(navigator.onLine === false
      ? "You're offline. Scanning and the assistant need an internet connection."
      : "Can't reach the Snap & Split server. It may be waking up; try again in a few seconds.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json as T;
}

/** beta.required: this server asks for a code before live AI. granted: this device has entered it. available: a live model is configured. */
export interface Beta { required: boolean; granted: boolean; available: boolean }
export interface Health { provider: string; beta?: Beta }

export const api = {
  health: () => fetch(`${API}/api/health`, { headers: auth() }).then((r) => r.json() as Promise<Health>).catch((): Health => ({ provider: "offline" })),
  unlock: async (code: string) => {
    const out = await post<{ granted: boolean; token?: string }>("/api/access", { code });
    if (__NATIVE__ && out.token) { try { localStorage.setItem(TOKEN_KEY, out.token); } catch { /* storage blocked */ } }
    return out;
  },
  lock: async () => {
    if (__NATIVE__) { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } return null; }
    return fetch(`${API}/api/access`, { method: "DELETE" }).catch(() => null);
  },
  parse: (image: string | null, mediaType = "image/jpeg") => post<{ receipt: Receipt; expanded: number; demo: boolean }>("/api/parse-receipt", { image, mediaType }),
  assistant: (state: SplitState, text: string, history: { role: string; text: string }[]) =>
    post<{ state: SplitState; reply: string; calls: ToolCallLog[]; clarification: Clarification | null; provider: string }>("/api/assistant", { state, text, history }),
  saveBill: (state: SplitState) => post<{ id: string }>("/api/bills", { state }).catch(() => null),
  insights: (question: string) => post<{ answer: string; sources: string[] }>("/api/insights", { question }),
  usage: () => fetch(`${API}/api/usage`, { headers: auth() }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
};

/** Downscale a photo in the browser: smaller upload, fewer image tokens, same legibility. */
export async function compressImage(file: File, maxSide = 1600): Promise<{ dataUrl: string; base64: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That file isn't an image we can open. Use a JPEG or PNG photo."));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    return { dataUrl, base64: dataUrl.split(",")[1] };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const cache: Record<string, HTMLAudioElement> = {};
export function play(name: "tap" | "success" | "scan", enabled: boolean) {
  if (!enabled) return;
  try {
    const a = (cache[name] ??= new Audio(`${import.meta.env.BASE_URL}sounds/${name}.wav`));
    a.currentTime = 0;
    void a.play().catch(() => {});
  } catch { /* audio not available */ }
}
