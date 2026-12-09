# Credits & token log

One place for every AI credit this project has spent.

- **Section 1** is written automatically by the API server after every model call (`server/usage.ts`).
- **Section 2** is kept by hand for AI tools used while building (coding agent, image, voice, music).
- Raw per-call rows: `logs/ai-usage.jsonl`. Prices are per 1M tokens (see PRICES in server/usage.ts); costs are estimates.

_Last updated: 2026-12-09T10:35:19.789Z_

## 1. In-app AI calls (automatic)

| Feature | Calls | Input tokens | Output tokens | Cache read | Cache write | Est. cost |
|---|---:|---:|---:|---:|---:|---:|
| receipt_parse | 10 | 21,948 | 4,583 | 0 | 0 | $0.0180 |
| split_assistant | 71 | 180,822 | 3,084 | 0 | 0 | $0.0620 |
| **Total** | **81** | **202,770** | **7,667** | **0** | **0** | **$0.0800** |

### Last 25 calls

| Time (UTC) | Feature | Model | In | Out | Cost | ms | Note |
|---|---|---|---:|---:|---:|---:|---|
| 2026-12-09 10:35:19 | split_assistant | gemini-3.5-flash-lite | 2,569 | 56 | $0.0009 | 1048 |  |
| 2026-12-09 10:35:18 | split_assistant | gemini-3.5-flash-lite | 2,555 | 45 | $0.0009 | 1517 |  |
| 2026-12-09 10:35:17 | split_assistant | gemini-3.5-flash-lite | 2,555 | 43 | $0.0009 | 1086 |  |
| 2026-12-09 10:35:16 | split_assistant | gemini-3.5-flash-lite | 2,561 | 76 | $0.0010 | 1096 |  |
| 2026-12-09 10:35:14 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 491 | $0.0019 | 7315 |  |
| 2026-12-09 08:53:45 | split_assistant | gemini-3.5-flash-lite | 2,500 | 46 | $0.0009 | 978 |  |
| 2026-12-09 08:53:44 | split_assistant | gemini-3.5-flash-lite | 2,565 | 38 | $0.0009 | 741 |  |
| 2026-12-09 08:53:44 | split_assistant | gemini-3.5-flash-lite | 2,570 | 32 | $0.0009 | 716 |  |
| 2026-12-09 08:53:43 | split_assistant | gemini-3.5-flash-lite | 2,542 | 10 | $0.0008 | 818 |  |
| 2026-12-09 08:53:42 | split_assistant | gemini-3.5-flash-lite | 2,516 | 31 | $0.0008 | 770 |  |
| 2026-12-09 08:53:41 | split_assistant | gemini-3.5-flash-lite | 2,520 | 23 | $0.0008 | 693 |  |
| 2026-12-09 08:53:41 | split_assistant | gemini-3.5-flash-lite | 2,494 | 43 | $0.0009 | 1015 |  |
| 2026-12-09 08:53:39 | split_assistant | gemini-3.5-flash-lite | 2,422 | 26 | $0.0008 | 797 |  |
| 2026-12-09 08:53:39 | split_assistant | gemini-3.5-flash-lite | 2,344 | 40 | $0.0008 | 1076 |  |
| 2026-12-09 08:53:29 | split_assistant | gemini-3.5-flash-lite | 2,717 | 18 | $0.0009 | 945 |  |
| 2026-12-09 08:53:26 | split_assistant | gemini-3.5-flash-lite | 2,677 | 10 | $0.0008 | 648 |  |
| 2026-12-09 08:53:25 | split_assistant | gemini-3.5-flash-lite | 2,651 | 43 | $0.0009 | 712 |  |
| 2026-12-09 08:53:23 | split_assistant | gemini-3.5-flash-lite | 2,561 | 73 | $0.0010 | 1292 |  |
| 2026-12-09 08:48:14 | split_assistant | gemini-3.5-flash-lite | 2,717 | 27 | $0.0009 | 868 |  |
| 2026-12-09 08:48:10 | split_assistant | gemini-3.5-flash-lite | 2,677 | 10 | $0.0008 | 711 |  |
| 2026-12-09 08:48:08 | split_assistant | gemini-3.5-flash-lite | 2,651 | 43 | $0.0009 | 1057 |  |
| 2026-12-09 08:48:06 | split_assistant | gemini-3.5-flash-lite | 2,561 | 76 | $0.0010 | 1201 |  |
| 2026-12-09 08:47:40 | split_assistant | gemini-3.5-flash-lite | 2,497 | 42 | $0.0009 | 1038 |  |
| 2026-12-09 08:47:38 | split_assistant | gemini-3.5-flash-lite | 2,565 | 47 | $0.0009 | 819 |  |
| 2026-12-09 08:47:38 | split_assistant | gemini-3.5-flash-lite | 2,570 | 32 | $0.0009 | 703 |  |

## 2. Build-time AI usage (manual)

| Date | Tool | Task | Tokens / credits | Cost |
|---|---|---|---|---|
| 2026-12-09 | Claude Code (Opus 5.5, then Fable 5.2) | Plan, scaffold, write app + server + tests, debug, brand assets, docs | ~331k tokens in the session context by the final commit (Max plan: 15% of the 5-hour limit, 13% of the weekly limit used) | Covered by plan; no extra-usage credits spent (0.00) |
| 2026-12-09 | Gemini API, gemini-3.5-flash-lite (in-app + live tests) | Receipt reading and split assistant, live test runs | See section 1: every call is logged automatically with the token counts the API returned | Estimated at Google's published paid-tier price ($0.30 in / $2.50 out per 1M tokens). If the key is on the free tier the amount actually billed is $0 |
| 2026-12-09 | Image / voice / music / video generators | Logo, icon, sounds, promo video | 0: logo, icon and sounds were generated in code; video is a storyboard only | $0.00 |

_Add rows to `logs/build-usage.json`; this file is regenerated from it._
