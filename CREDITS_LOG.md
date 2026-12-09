# Credits & token log

One place for every AI credit this project has spent.

- **Section 1** is written automatically by the API server after every model call (`server/usage.ts`).
- **Section 2** is kept by hand for AI tools used while building (coding agent, image, voice, music).
- Raw per-call rows: `logs/ai-usage.jsonl`. Prices are per 1M tokens (see PRICES in server/usage.ts); costs are estimates.

_Last updated: 2026-12-09T12:19:08.028Z_

## 1. In-app AI calls (automatic)

| Feature | Calls | Input tokens | Output tokens | Cache read | Cache write | Est. cost |
|---|---:|---:|---:|---:|---:|---:|
| receipt_parse | 20 | 43,848 | 9,312 | 0 | 0 | $0.0364 |
| split_assistant | 88 | 224,315 | 3,882 | 0 | 0 | $0.0770 |
| insights | 2 | 1,096 | 36 | 0 | 0 | $0.0004 |
| **Total** | **110** | **269,259** | **13,230** | **0** | **0** | **$0.1139** |

### Last 25 calls

| Time (UTC) | Feature | Model | In | Out | Cost | ms | Note |
|---|---|---|---:|---:|---:|---:|---|
| 2026-12-09 12:19:08 | insights | gemini-3.5-flash-lite | 548 | 17 | $0.0002 | 1644 |  |
| 2026-12-09 12:18:53 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 25035 |  |
| 2026-12-09 12:18:22 | split_assistant | gemini-3.5-flash-lite | 2,557 | 37 | $0.0009 | 2810 |  |
| 2026-12-09 12:17:35 | insights | gemini-3.5-flash-lite | 548 | 19 | $0.0002 | 1203 |  |
| 2026-12-09 12:17:22 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 3585 |  |
| 2026-12-09 12:17:12 | split_assistant | gemini-3.5-flash-lite | 2,557 | 40 | $0.0009 | 1299 |  |
| 2026-12-09 12:10:52 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 3358 |  |
| 2026-12-09 12:10:42 | split_assistant | gemini-3.5-flash-lite | 2,557 | 40 | $0.0009 | 1775 |  |
| 2026-12-09 12:09:24 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 3059 |  |
| 2026-12-09 12:09:15 | split_assistant | gemini-3.5-flash-lite | 2,557 | 40 | $0.0009 | 3299 |  |
| 2026-12-09 11:58:31 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 9240 |  |
| 2026-12-09 11:58:15 | split_assistant | gemini-3.5-flash-lite | 2,557 | 40 | $0.0009 | 1833 |  |
| 2026-12-09 11:57:29 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 9578 |  |
| 2026-12-09 11:57:06 | split_assistant | gemini-3.5-flash-lite | 2,557 | 41 | $0.0009 | 4278 |  |
| 2026-12-09 11:45:04 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 3833 |  |
| 2026-12-09 11:44:54 | split_assistant | gemini-3.5-flash-lite | 2,557 | 37 | $0.0009 | 1424 |  |
| 2026-12-09 11:35:15 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 3741 |  |
| 2026-12-09 11:35:04 | split_assistant | gemini-3.5-flash-lite | 2,557 | 40 | $0.0009 | 2419 |  |
| 2026-12-09 11:17:09 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 3025 |  |
| 2026-12-09 11:17:00 | split_assistant | gemini-3.5-flash-lite | 2,557 | 40 | $0.0009 | 16153 |  |
| 2026-12-09 11:05:09 | split_assistant | gemini-3.5-flash-lite | 2,569 | 56 | $0.0009 | 1078 |  |
| 2026-12-09 11:05:08 | split_assistant | gemini-3.5-flash-lite | 2,555 | 48 | $0.0009 | 1407 |  |
| 2026-12-09 11:05:06 | split_assistant | gemini-3.5-flash-lite | 2,555 | 43 | $0.0009 | 1085 |  |
| 2026-12-09 11:05:05 | split_assistant | gemini-3.5-flash-lite | 2,561 | 76 | $0.0010 | 1154 |  |
| 2026-12-09 11:05:04 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 481 | $0.0019 | 3277 |  |

## 2. Build-time AI usage (manual)

| Date | Tool | Task | Tokens / credits | Cost |
|---|---|---|---|---|
| 2026-12-09 | Claude Code (Opus 5.5, then Fable 5.2) | Plan, scaffold, write app + server + tests, debug, brand assets, docs | ~331k tokens in the session context by the final commit (Max plan: 15% of the 5-hour limit, 13% of the weekly limit used) | Covered by plan; no extra-usage credits spent (0.00) |
| 2026-12-09 | Gemini API, gemini-3.5-flash-lite (in-app + live tests) | Receipt reading and split assistant, live test runs | See section 1: every call is logged automatically with the token counts the API returned | Estimated at Google's published paid-tier price ($0.30 in / $2.50 out per 1M tokens). If the key is on the free tier the amount actually billed is $0 |
| 2026-12-09 | Image / voice / music / video generators | Logo, icon, sounds, promo video | 0: logo, icon and sounds were generated in code; video is a storyboard only | $0.00 |

_Add rows to `logs/build-usage.json`; this file is regenerated from it._
