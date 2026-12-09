import { Camera, FlaskConical, ImageUp, Info, PencilLine } from "lucide-react";
import { useRef, useState } from "react";
import { api, compressImage } from "../lib/api.ts";
import { db, emptyReceipt, newState } from "../lib/store.ts";
import { Button, Card, Header, useApp } from "../ui.tsx";

export function Scan() {
  const app = useApp();
  const cam = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const read = async (base64: string | null) => {
    setBusy(true); setError(null);
    try {
      const out = await api.parse(base64);
      db.setCurrentId(null);
      app.setState(newState(out.receipt, app.profile, app.friends));
      app.setPaid({}); app.setChat([]);
      app.sound("scan");
      app.toast(out.demo ? (base64 && app.beta?.required && app.beta.available && !app.beta.granted ? "Demo receipt loaded. Enter the beta code in Settings to read real photos." : "Demo receipt loaded (no AI key set)") : `Read ${out.receipt.items.length} items${out.expanded ? `, expanded ${out.expanded} short names` : ""}`);
      app.go("items");
    } catch (e) {
      setError((e as Error).message);
      app.toast("Couldn't read that receipt", "error");
    } finally { setBusy(false); }
  };

  const onPick = async (f: File | undefined) => {
    if (!f) return;
    try {
      const img = await compressImage(f);
      app.setPreview(img.dataUrl);
      await read(img.base64);
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <div className="rise">
      <Header title="Scan receipt" subtitle="Restaurant or grocery, printed or handwritten totals." />
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void onPick(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void onPick(e.target.files?.[0]); e.target.value = ""; }} />

      <div className="mx-5">
        <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded-[28px] border-2 border-dashed border-brand/30 bg-white">
          {app.preview ? (
            <img src={app.preview} alt="Receipt preview" className="h-full w-full object-contain" />
          ) : (
            <div className="px-8 text-center">
              <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-3xl bg-brand-soft text-brand"><Camera size={30} /></div>
              <p className="font-semibold">Snap the whole receipt</p>
              <p className="mt-1 text-sm text-muted">Flat surface, good light, totals visible.</p>
            </div>
          )}
          {busy && (
            <div className="absolute inset-0 bg-ink/45">
              <div className="scanline" />
              <p className="absolute inset-x-0 bottom-5 text-center text-sm font-semibold text-white">Reading items, tax and tip…</p>
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="mt-3 flex gap-2 rounded-2xl bg-rose-50 p-3 text-sm text-rose-700">
            <Info size={16} className="mt-0.5 shrink-0" /><span>{error} You can retry, pick another photo or enter the items yourself.</span>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button disabled={busy} onClick={() => { app.sound("tap"); cam.current?.click(); }}><Camera size={18} /> Take photo</Button>
          <Button variant="soft" disabled={busy} onClick={() => { app.sound("tap"); file.current?.click(); }}><ImageUp size={18} /> Upload</Button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Button variant="ghost" disabled={busy} onClick={() => { app.sound("tap"); app.setPreview(null); void read(null); }}><FlaskConical size={17} /> Try a sample</Button>
          <Button variant="ghost" disabled={busy} onClick={() => { db.setCurrentId(null); app.setPreview(null); app.setState(newState(emptyReceipt(), app.profile, app.friends)); app.go("items"); }}><PencilLine size={17} /> Enter manually</Button>
        </div>

        {app.provider === "demo" && (
          <Card className="mt-4 flex gap-2.5 !bg-amber-50 !p-3.5 text-[13px] text-amber-800 !shadow-none">
            <Info size={16} className="mt-0.5 shrink-0" />
            {app.beta?.required && app.beta.available
              ? <span><b>Demo mode.</b> Photos return a sample receipt until you enter the beta code. <button className="font-semibold underline" onClick={() => app.go("settings")}>Enter it in Settings</button> to read real receipts.</span>
              : <span><b>Demo mode.</b> No AI key is set on the server, so photos return a sample receipt. Add <code>GEMINI_API_KEY</code> to <code>.env</code> to read real receipts.</span>}
          </Card>
        )}
      </div>
    </div>
  );
}
