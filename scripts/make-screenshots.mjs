// Captures real screens of the running app with headless Edge, then lays out store screenshots with captions.
// Needs the server running (npm start) and the app built (npm run build).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

const EDGE = process.env.BROWSER_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = process.env.APP_URL || "http://localhost:8787/app/";
const RAW = "brand/screenshots/raw";
const OUT = "brand/screenshots";
fs.mkdirSync(RAW, { recursive: true });

const shots = ["home", "items", "assign", "assistant", "settle"];
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "snapsplit-shots-"));
for (const s of shots) {
  const file = path.resolve(RAW, `${s}.png`);
  execFileSync(EDGE, [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", `--user-data-dir=${profile}`,
    "--window-size=500,1082", "--force-device-scale-factor=2.5", "--virtual-time-budget=8000",
    `--screenshot=${file}`, `${BASE}?shot=${s}`,
  ], { stdio: "ignore" });
  console.log("captured", s);
}

const W = 1290, H = 2796;
const cards = [
  { shot: "items", file: "store-1-scan.png", title: "Snap any receipt", sub: "AI reads every item, tax and tip in seconds" },
  { shot: "assistant", file: "store-2-assistant.png", title: "Just say who had what", sub: "“Priya and I shared the pizza” — done" },
  { shot: "settle", file: "store-3-settle.png", title: "Settle to the last paisa", sub: "Exact shares, ready to send to the group" },
  { shot: "home", file: "store-4-dashboard.png", title: "Every split in one place", sub: "See who still owes, at a glance" },
];
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
for (const c of cards) {
  const pw = 990, ph = Math.round((pw * 1082) / 500), r = 84;
  const mask = Buffer.from(`<svg width="${pw}" height="${ph}"><rect width="${pw}" height="${ph}" rx="${r}" fill="#fff"/></svg>`);
  const phone = await sharp(path.join(RAW, `${c.shot}.png`)).resize(pw, ph).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5145E5"/><stop offset="1" stop-color="#8B5CF6"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>
    <circle cx="${W - 80}" cy="140" r="340" fill="#ffffff" opacity="0.07"/><circle cx="60" cy="${H - 200}" r="420" fill="#ffffff" opacity="0.05"/>
    <text x="${W / 2}" y="250" text-anchor="middle" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="96" font-weight="800" fill="#fff">${esc(c.title)}</text>
    <text x="${W / 2}" y="350" text-anchor="middle" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="46" font-weight="500" fill="#E4E1FF">${esc(c.sub)}</text>
    <rect x="${(W - pw) / 2 - 18}" y="${470 - 18}" width="${pw + 36}" height="${ph + 36}" rx="${r + 18}" fill="#172033"/>
  </svg>`);
  await sharp(bg).composite([{ input: phone, left: (W - pw) / 2, top: 470 }]).png().toFile(path.join(OUT, c.file));
  console.log("wrote", c.file);
}
fs.rmSync(profile, { recursive: true, force: true });
