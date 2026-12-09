# Credits & token log

One place for every AI credit this project has spent.

- **Section 1** is written automatically by the API server after every model call (`server/usage.ts`).
- **Section 2** is kept by hand for AI tools used while building (coding agent, image, voice, music).
- Raw per-call rows: `logs/ai-usage.jsonl`. Prices are per 1M tokens (see PRICES in server/usage.ts); costs are estimates.

_Last updated: 2026-12-09T08:26:30.812Z_

## 1. In-app AI calls (automatic)

| Feature | Calls | Input tokens | Output tokens | Cache read | Cache write | Est. cost |
|---|---:|---:|---:|---:|---:|---:|
| receipt_parse | 5 | 10,998 | 2,204 | 0 | 0 | $0.0088 |
| split_assistant | 25 | 63,101 | 1,183 | 0 | 0 | $0.0219 |
| **Total** | **30** | **74,099** | **3,387** | **0** | **0** | **$0.0307** |

### Last 25 calls

| Time (UTC) | Feature | Model | In | Out | Cost | ms | Note |
|---|---|---|---:|---:|---:|---:|---|
| 2026-12-09 08:25:53 | split_assistant | gemini-3.5-flash-lite | 2,569 | 69 | $0.0009 | 1214 |  |
| 2026-12-09 08:25:52 | split_assistant | gemini-3.5-flash-lite | 2,555 | 46 | $0.0009 | 813 |  |
| 2026-12-09 08:25:51 | split_assistant | gemini-3.5-flash-lite | 2,555 | 43 | $0.0009 | 1120 |  |
| 2026-12-09 08:25:50 | split_assistant | gemini-3.5-flash-lite | 2,561 | 76 | $0.0010 | 766 |  |
| 2026-12-09 08:25:49 | receipt_parse | gemini-3.5-flash-lite | 2,190 | 446 | $0.0018 | 2217 |  |
| 2026-12-09 08:25:15 | split_assistant | gemini-3.5-flash-lite | 2,421 | 62 | $0.0009 | 1382 |  |
| 2026-12-09 08:25:13 | receipt_parse | gemini-3.5-flash-lite | 2,202 | 427 | $0.0017 | 3281 |  |
| 2026-12-09 08:25:07 | split_assistant | gemini-3.5-flash-lite | 2,569 | 56 | $0.0009 | 2543 |  |
| 2026-12-09 08:25:04 | split_assistant | gemini-3.5-flash-lite | 2,555 | 45 | $0.0009 | 1717 |  |
| 2026-12-09 08:25:02 | split_assistant | gemini-3.5-flash-lite | 2,555 | 43 | $0.0009 | 1209 |  |
| 2026-12-09 08:25:01 | split_assistant | gemini-3.5-flash-lite | 2,561 | 76 | $0.0010 | 2631 |  |
| 2026-12-09 08:24:42 | split_assistant | gemini-3.5-flash-lite | 2,475 | 47 | $0.0009 | 723 |  |
| 2026-12-09 08:24:42 | split_assistant | gemini-3.5-flash-lite | 2,421 | 43 | $0.0008 | 1000 |  |
| 2026-12-09 08:24:41 | split_assistant | gemini-3.5-flash-lite | 2,607 | 27 | $0.0008 | 856 |  |
| 2026-12-09 08:24:40 | split_assistant | gemini-3.5-flash-lite | 2,551 | 25 | $0.0008 | 943 |  |
| 2026-12-09 08:24:39 | split_assistant | gemini-3.5-flash-lite | 2,525 | 43 | $0.0009 | 771 |  |
| 2026-12-09 08:24:38 | split_assistant | gemini-3.5-flash-lite | 2,427 | 81 | $0.0009 | 903 |  |
| 2026-12-09 08:24:37 | receipt_parse | gemini-3.5-flash-lite | 2,202 | 427 | $0.0017 | 3047 |  |
| 2026-12-09 08:24:14 | split_assistant | gemini-3.5-flash-lite | 2,483 | 16 | $0.0008 | 654 |  |
| 2026-12-09 08:24:14 | split_assistant | gemini-3.5-flash-lite | 2,450 | 43 | $0.0008 | 801 |  |
| 2026-12-09 08:24:13 | split_assistant | gemini-3.5-flash-lite | 2,637 | 17 | $0.0008 | 872 |  |
| 2026-12-09 08:24:12 | split_assistant | gemini-3.5-flash-lite | 2,581 | 39 | $0.0009 | 1076 |  |
| 2026-12-09 08:24:11 | split_assistant | gemini-3.5-flash-lite | 2,555 | 43 | $0.0009 | 860 |  |
| 2026-12-09 08:24:10 | split_assistant | gemini-3.5-flash-lite | 2,456 | 81 | $0.0009 | 1223 |  |
| 2026-12-09 08:24:09 | receipt_parse | gemini-3.5-flash-lite | 2,202 | 477 | $0.0019 | 2686 |  |

## 2. Build-time AI usage (manual)

| Date | Tool | Task | Tokens / credits | Cost |
|---|---|---|---|---|
| 2026-12-09 | Claude Code (Opus 5.5, then Fable 5.2) | Plan, scaffold, write app + server + tests, debug, brand assets, docs | ~331k tokens in the session context by the final commit (Max plan: 15% of the 5-hour limit, 13% of the weekly limit used) | Covered by plan; no extra-usage credits spent (0.00) |
| 2026-12-09 | Gemini API, gemini-3.5-flash-lite (in-app + live tests) | Receipt reading and split assistant, live test runs | See section 1: every call is logged automatically with the token counts the API returned | Estimated at Google's published paid-tier price ($0.30 in / $2.50 out per 1M tokens). If the key is on the free tier the amount actually billed is $0 |
| 2026-12-09 | Image / voice / music / video generators | Logo, icon, sounds, promo video | 0: logo, icon and sounds were generated in code; video is a storyboard only | $0.00 |

_Add rows to `logs/build-usage.json`; this file is regenerated from it._
