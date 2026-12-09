// Renders the logo SVG to the PNG sizes the PWA manifest and stores need.
import fs from "node:fs";
import sharp from "sharp";
const mark = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5145E5"/><stop offset="1" stop-color="#8B5CF6"/></linearGradient></defs>
  <rect width="64" height="64" rx="${pad ? 0 : 16}" fill="url(#g)"/>
  <g transform="translate(32 32) scale(${pad ? 0.72 : 1}) translate(-32 -32)">
    <path d="M18 13h28v36l-4.7-3.2-4.6 3.2-4.7-3.2-4.7 3.2-4.6-3.2L18 49z" fill="#fff"/>
    <path d="M32 17v29" stroke="#5145E5" stroke-width="2.4" stroke-dasharray="3.2 3.2" stroke-linecap="round"/>
    <path d="M22.5 23h5.5M22.5 29h5.5M22.5 35h5.5M36 23h5.5M36 29h5.5M36 35h5.5" stroke="#C7C3F7" stroke-width="2.4" stroke-linecap="round"/>
  </g></svg>`;
const wordmark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 96">
  <g transform="translate(8 16)">${mark(false).replace(/<\/?svg[^>]*>/g, "")}</g>
  <text x="88" y="52" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="38" font-weight="800" fill="#172033">Snap <tspan fill="#5145E5">&amp;</tspan> Split</text>
  <text x="90" y="76" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="14" font-weight="500" fill="#64748B">Scan it. Split it. Settle it.</text></svg>`;
for (const d of ["public/icons", "brand"]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync("public/icons/icon.svg", mark(false));
fs.writeFileSync("brand/app-icon.svg", mark(false));
fs.writeFileSync("brand/logo.svg", wordmark);
const png = (svg, size, file) => sharp(Buffer.from(svg), { density: 600 }).resize(size, size).png().toFile(file);
await png(mark(false), 192, "public/icons/icon-192.png");
await png(mark(false), 512, "public/icons/icon-512.png");
await png(mark(true), 512, "public/icons/icon-maskable-512.png");
await png(mark(true), 1024, "brand/app-icon-1024.png");
await sharp(Buffer.from(wordmark), { density: 300 }).resize(1260).png().toFile("brand/logo.png");
console.log("icons written");
