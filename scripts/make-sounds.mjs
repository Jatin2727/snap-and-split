// Generates the in-app sound effects as 16-bit mono WAV files (original, synthesised in code).
// Brand fit: soft sine/triangle tones, quick decay, major intervals — friendly and "fintech clean".
import fs from "node:fs";
const SR = 44100;
function wav(samples) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2));
  return buf;
}
// notes: [{ f: Hz, f2?: glide-to Hz, at: start s, dur: s, gain, decay }]
function render(total, notes) {
  const out = new Float64Array(Math.ceil(total * SR));
  for (const n of notes) {
    let phase = 0;
    for (let i = 0; i < n.dur * SR; i++) {
      const t = i / SR, k = t / n.dur;
      const f = n.f2 ? n.f + (n.f2 - n.f) * k : n.f;
      phase += (2 * Math.PI * f) / SR;
      const env = Math.min(1, t / 0.004) * Math.exp(-t * (n.decay ?? 9)) * Math.min(1, (n.dur - t) / 0.01);
      const idx = Math.floor(n.at * SR) + i;
      if (idx < out.length) out[idx] += (Math.sin(phase) + 0.25 * Math.sin(2 * phase)) * env * (n.gain ?? 0.5);
    }
  }
  return Array.from(out);
}
const sounds = {
  // Button tap: one short, soft high blip.
  tap: render(0.09, [{ f: 880, f2: 1180, at: 0, dur: 0.08, gain: 0.35, decay: 38 }]),
  // Receipt scanned: quick rising two-note "bleep-bloop".
  scan: render(0.34, [{ f: 660, at: 0, dur: 0.14, gain: 0.4, decay: 16 }, { f: 990, at: 0.11, dur: 0.22, gain: 0.4, decay: 12 }]),
  // Bill settled: bright major arpeggio (C6 E6 G6 C7) with a soft tail.
  success: render(0.95, [
    { f: 1046.5, at: 0, dur: 0.5, gain: 0.3, decay: 7 }, { f: 1318.5, at: 0.09, dur: 0.5, gain: 0.3, decay: 7 },
    { f: 1568, at: 0.18, dur: 0.55, gain: 0.3, decay: 6 }, { f: 2093, at: 0.27, dur: 0.66, gain: 0.32, decay: 5 },
  ]),
};
for (const dir of ["public/sounds", "brand/sounds"]) {
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, data] of Object.entries(sounds)) fs.writeFileSync(`${dir}/${name}.wav`, wav(data));
}
console.log("sounds written:", Object.keys(sounds).join(", "));
