# Credits & token log

One place for every AI credit this project has spent.

- **Section 1** is written automatically by the API server after every model call (`server/usage.ts`).
- **Section 2** is kept by hand for AI tools used while building (coding agent, image, voice, music).
- Raw per-call rows: `logs/ai-usage.jsonl`. Prices are per 1M tokens (see PRICES in server/usage.ts); costs are estimates.

_Last updated: 2026-12-09T08:38:14.910Z_

## 1. In-app AI calls (automatic)

| Feature | Calls | Input tokens | Output tokens | Cache read | Cache write | Est. cost |
|---|---:|---:|---:|---:|---:|---:|
| receipt_parse | 9 | 19,758 | 4,092 | 0 | 0 | $0.0162 |
| split_assistant | 37 | 93,821 | 1,825 | 0 | 0 | $0.0327 |
| **Total** | **46** | **113,579** | **5,917** | **0** | **0** | **$0.0489** |

### Last 25 calls

| Time (UTC) | Feature | Model | In | Out | Cost | ms | Note |
|---|---|---|---:|---:|---:|---:|---|
| 2026-12-09 08:38:14 | split_assistant | gemini-3.5-flash-lite | 2,569 | 56 | $0.0009 | 792 |  |
| 2026-12-09 08:38:14 | split_assistant | gemini-3.5-flash-lite | 2,555 | 33 | $0.0008 | 905 |  |
| 2026-12-09 08:38:13 | split_assistant | gemini-3.5-flash-lite | 2,555 | 43 | $0.0009 | 1015 |  |
| 2026-12-09 08:38:12 | split_assistant | gemini-3.5-flash-lite | 2,561 | 76 | $0.0010 | 780 |  |
| 2026-12-09 08:38:11 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 2286 |  |
| 2026-12-09 08:38:07 | split_assistant | gemini-3.5-flash-lite | 2,569 | 56 | $0.0009 | 853 |  |
| 2026-12-09 08:38:06 | split_assistant | gemini-3.5-flash-lite | 2,555 | 45 | $0.0009 | 1239 |  |
| 2026-12-09 08:38:05 | split_assistant | gemini-3.5-flash-lite | 2,555 | 43 | $0.0009 | 984 |  |
| 2026-12-09 08:38:04 | split_assistant | gemini-3.5-flash-lite | 2,561 | 76 | $0.0010 | 1205 |  |
| 2026-12-09 08:38:02 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 3887 |  |
| 2026-12-09 08:35:14 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 3135 |  |
| 2026-12-09 08:34:59 | split_assistant | gemini-3.5-flash-lite | 2,569 | 59 | $0.0009 | 914 |  |
| 2026-12-09 08:34:58 | split_assistant | gemini-3.5-flash-lite | 2,555 | 36 | $0.0009 | 1164 |  |
| 2026-12-09 08:34:57 | split_assistant | gemini-3.5-flash-lite | 2,555 | 43 | $0.0009 | 1018 |  |
| 2026-12-09 08:34:56 | split_assistant | gemini-3.5-flash-lite | 2,561 | 76 | $0.0010 | 806 |  |
| 2026-12-09 08:34:55 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 472 | $0.0018 | 4913 |  |
| 2026-12-09 08:25:53 | split_assistant | gemini-3.5-flash-lite | 2,569 | 69 | $0.0009 | 1214 |  |
| 2026-12-09 08:25:52 | split_assistant | gemini-3.5-flash-lite | 2,555 | 46 | $0.0009 | 813 |  |
| 2026-12-09 08:25:51 | split_assistant | gemini-3.5-flash-lite | 2,555 | 43 | $0.0009 | 1120 |  |
| 2026-12-09 08:25:50 | split_assistant | gemini-3.5-flash-lite | 2,561 | 76 | $0.0010 | 766 |  |
| 2026-12-09 08:25:49 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 446 | $0.0018 | 2217 |  |
| 2026-12-09 08:25:15 | split_assistant | gemini-3.5-flash-lite | 2,421 | 62 | $0.0009 | 1382 |  |
| 2026-12-09 08:25:13 | receipt_parse | gemini-3.5-flash-lite | 2,202 | 427 | $0.0017 | 3281 |  |
| 2026-12-09 08:25:07 | split_assistant | gemini-3.5-flash-lite | 2,569 | 56 | $0.0009 | 2543 |  |
| 2026-12-09 08:25:04 | split_assistant | gemini-3.5-flash-lite | 2,555 | 45 | $0.0009 | 1717 |  |

## 2. Build-time AI usage (manual)

| Date | Tool | Task | Tokens / credits | Cost |
|---|---|---|---|---|
| 2026-12-09 | Claude Code (Opus 5.5, then Fable 5.2) | Plan, scaffold, write app + server + tests, debug, brand assets, docs | ~331k tokens in the session context by the final commit (Max plan: 15% of the 5-hour limit, 13% of the weekly limit used) | Covered by plan; no extra-usage credits spent (0.00) |
| 2026-12-09 | Gemini API, gemini-3.5-flash-lite (in-app + live tests) | Receipt reading and split assistant, live test runs | See section 1: every call is logged automatically with the token counts the API returned | Estimated at Google's published paid-tier price ($0.30 in / $2.50 out per 1M tokens). If the key is on the free tier the amount actually billed is $0 |
| 2026-12-09 | Image / voice / music / video generators | Logo, icon, sounds, promo video | 0: logo, icon and sounds were generated in code; video is a storyboard only | $0.00 |

_Add rows to `logs/build-usage.json`; this file is regenerated from it._
