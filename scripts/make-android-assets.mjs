// Renders the Snap & Split mark into the Android launcher icons and splash images.
// Run after `cap add android`:  node scripts/make-android-assets.mjs
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const RES = "android/app/src/main/res";
if (!fs.existsSync(RES)) { console.error("android/ project not found. Run: npm run android:sync"); process.exit(1); }

const GRAD = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5145E5"/><stop offset="1" stop-color="#8B5CF6"/></linearGradient></defs>`;
const GLYPH = `<path d="M18 13h28v36l-4.7-3.2-4.6 3.2-4.7-3.2-4.7 3.2-4.6-3.2L18 49z" fill="#fff"/>
  <path d="M32 17v29" stroke="#5145E5" stroke-width="2.4" stroke-dasharray="3.2 3.2" stroke-linecap="round"/>
  <path d="M22.5 23h5.5M22.5 29h5.5M22.5 35h5.5M36 23h5.5M36 29h5.5M36 35h5.5" stroke="#C7C3F7" stroke-width="2.4" stroke-linecap="round"/>`;
const glyph = (scale) => `<g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${GLYPH}</g>`;
const svg = (body, w = 64, h = 64) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`);

const legacy = svg(`${GRAD}<rect width="64" height="64" rx="14" fill="url(#g)"/>${glyph(1)}`);
const round = svg(`${GRAD}<circle cx="32" cy="32" r="32" fill="url(#g)"/>${glyph(0.82)}`);
// Adaptive icon: Android crops the 108dp layers to a shape and only the middle 66dp is always visible.
const foreground = svg(glyph(0.52));
const background = svg(`${GRAD}<rect width="64" height="64" fill="url(#g)"/>`);

const png = (buf, w, h, file) => sharp(buf, { density: 600 }).resize(w, h, { fit: "fill" }).png().toFile(path.join(RES, file));
const DPI = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
let n = 0;
for (const [d, k] of Object.entries(DPI)) {
  await png(legacy, 48 * k, 48 * k, `mipmap-${d}/ic_launcher.png`);
  await png(round, 48 * k, 48 * k, `mipmap-${d}/ic_launcher_round.png`);
  await png(foreground, 108 * k, 108 * k, `mipmap-${d}/ic_launcher_foreground.png`);
  await png(background, 108 * k, 108 * k, `mipmap-${d}/ic_launcher_background.png`);
  n += 4;
}

// Splash: brand gradient with the receipt mark in the middle, for each screen density and orientation.
const splash = (w, h) => {
  const s = Math.min(w, h) * 0.34, x = (w - s) / 2, y = (h - s) / 2;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${GRAD}<rect width="${w}" height="${h}" fill="url(#g)"/><svg x="${x}" y="${y}" width="${s}" height="${s}" viewBox="0 0 64 64">${GLYPH}</svg></svg>`);
};
const PORT = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] };
for (const [d, [w, h]] of Object.entries(PORT)) {
  await sharp(splash(w, h)).png().toFile(path.join(RES, `drawable-port-${d}/splash.png`));
  await sharp(splash(h, w)).png().toFile(path.join(RES, `drawable-land-${d}/splash.png`));
  n += 2;
}
await sharp(splash(480, 320)).png().toFile(path.join(RES, "drawable/splash.png")); n++;

const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
fs.writeFileSync(path.join(RES, "mipmap-anydpi-v26/ic_launcher.xml"), adaptive);
fs.writeFileSync(path.join(RES, "mipmap-anydpi-v26/ic_launcher_round.xml"), adaptive);
console.log(`${n} Android icon and splash images written`);
