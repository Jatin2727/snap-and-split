# Promo video — production-ready storyboard (9:16, 24 seconds)

**Status: storyboard and assets only. The video file itself has not been rendered** (no ffmpeg or video tool on the build
machine). Everything needed to cut it in CapCut / an AI video tool in ~15 minutes is below.

Format 1080×1920, 30 fps. Captions burned in, bottom third, white on indigo pill, max 5 words per card.
Screen footage: record the real app on a phone (or use `brand/screenshots/raw/*.png` as stills with a slow push-in).

| Time | Visual | Voiceover | Caption |
|---|---|---|---|
| 0:00–0:03 | Friends at a table, long receipt, confused faces (AI-generated clip or stock). Logo sting. | "Dinner was great. The bill? Not so much." | Splitting bills is painful |
| 0:03–0:08 | Phone snaps the receipt → scan line → items appear (`raw/items.png`). Play `scan.wav`. | "Snap the receipt. Snap & Split reads every item, tax and tip." | Snap the receipt |
| 0:08–0:14 | Assistant screen: the sentence types in, function chips tick (`raw/assistant.png`). | "Then just say it: Priya and I shared the pizza, Arjun skipped dessert." | Just say who had what |
| 0:14–0:19 | Settlement screen, amounts count up, "Mark as paid" tapped (`raw/settle.png`). Play `success.wav`. | "Everyone gets their exact share, down to the last paisa." | Exact to the last paisa |
| 0:19–0:24 | Gradient end card: logo, tagline, "Try it free". | "Snap & Split. Scan it. Split it. Settle it." | Scan it. Split it. Settle it. |

**Voiceover (full, 46 words, ~21 s at a relaxed pace):**
Dinner was great. The bill? Not so much. Snap the receipt. Snap & Split reads every item, tax and tip. Then just say it: Priya and I shared the pizza, Arjun skipped dessert. Everyone gets their exact share, down to the last paisa. Snap & Split. Scan it. Split it. Settle it.

**Voice direction (for a TTS tool):** warm, upbeat, Indian-English, mid-20s, conversational, slight smile; no announcer tone.
**Music brief (for a music generator):** 24 s, 110 BPM, light lo-fi pop with plucky synth and soft claps, positive and modern,
no vocals, gentle rise into 0:14, clean button ending at 0:23. Duck −8 dB under the voice.
**Captions file:** `docs/promo-captions.srt`.
