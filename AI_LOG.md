# AI process log — Snap & Split

Short, honest notes per task: tool and why, prompt summary, what went wrong and how it was caught, what was fixed.
Token and credit numbers live in `CREDITS_LOG.md`.

## 1. Planning the build
- **Tool:** Claude Code (desktop app), Opus 5.5 then Fable 5.2. Picked because one agent can read the brief, write code, run tests and drive a browser.
- **Prompts:** (1) "Analyse the brief PDF and summarise what to build for students/roommates." (2) "Make it 4–4.5 hours." (3) A long product spec: Snap & Split name, indigo palette, 8 screens, defined functions, Hindi + Marathi listing, token-saving rules.
- **What went wrong:** The first plan used a different brand ("Crumbs", tomato red, Spanish listing) and a multi-step assistant loop. The spec arrived mid-build and changed the brand, the stack (Tailwind, Lucide) and asked for one AI call per instruction.
- **Fix:** Kept the already-tested split engine and tool executor; rebranded; rewrote the assistant as a single call that only *chooses* functions while code executes them and writes the reply.

## 2. Split engine and defined functions
- **Tool:** Claude Code. **Prompt summary:** integer minor units, largest-remainder rounding, proportional tax/tip/discount, executor that never throws and returns messages the model can act on.
- **AI mistakes found (by the test suite):**
  - A shell one-liner used to patch a regex dropped its backslashes, turning `\s` into `s`; the text normaliser then deleted every letter "s". Two tests failed right after. Fixed by hand with a proper edit. The same slip happened once more in the reply formatter (`/\.+$/` became `/.+$/`, which would have blanked every reply); caught by reading the grep output before restarting the server.
  - One commit (`3bfacf3`) went in while those two tests were failing, because the commit was chained after a `grep` that succeeded. Fixed in the next commit; tests are now run on their own line before committing.
  - Fuzzy matching matched "sushi" to "Haldiram's namkeen": the apostrophe left a stray token "s" that counted as an abbreviation. Fixed: apostrophes are removed, abbreviations must be ≥ 2 letters and at least 40% of the word.
  - KB expansion produced "Dish soap soap" (DSH → "dish soap" plus SOAP). Fixed the KB entry.
- **Result:** 8 tests pass: no lost cents, totals equal the printed total, the brief's example sentence, ambiguous input asks first.

## 3. Receipt reading (vision)
- **Tool:** Gemini (`gemini-2.5-flash`, REST) or Claude (`claude-opus-5-5`, official SDK), chosen by whichever key is in `.env`. Gemini is the default per the spec; Claude is supported because the SDK code was already written.
- **Prompt summary:** "One entry per printed row, copy numbers exactly, never balance the arithmetic yourself, negative totals for discount rows, lower the confidence when unsure, say when it is not a receipt." Output is forced through a `submit_receipt` function and validated with zod.
- **Not yet verified:** no API key was available during the build, so **neither provider has been called on a real receipt photo**. Demo mode returns a sample receipt. This is the first thing to test once a key is added.
- **Safety nets built in:** low-confidence rows are highlighted; the app compares items + tax + tip against the printed total and shows the difference; every field is editable.

## 4. AI split assistant
- **Tool:** same provider, function calling. 15 defined functions (`assign_item`, `split_item_equally`, `update_item_share`, `exclude_participant`, `set_payer`, `calculate_split`, `ask_clarification`, …).
- **Prompt summary:** explains how people talk about bills (exceptions only, "I" = the user, category words), and when to call `ask_clarification` instead of guessing, with the reason (a wrong split costs someone money).
- **What went wrong:** first replies read like logs ("replace ok — …") with doubled punctuation. Seen in the browser test; reworded the function results.
- **Demo fallback:** a rule-based parser produces the same function calls with no key. It is labelled "Demo rules" in the UI and handles the brief's examples; it is not a substitute for the LLM on free-form speech.

## 5. Retrieval (RAG)
- **What it is:** (a) a 197-entry receipt-abbreviation knowledge base used to expand names the model left as printed; (b) BM25 search over saved bills and group notes, feeding the assistant and the "Ask about your spending" box, with totals computed in code.
- **Honest limit:** lexical search, no embeddings. Enough for a few hundred bills.

## 6. Front end
- **Tool:** Claude Code + Tailwind v4 + Lucide. Tested in the built-in browser at 375×812.
- **What went wrong:**
  - `npm run` scripts failed: the `&` in the folder name `Snap & Split` breaks npm's `.bin` shims on Windows. Scripts now call the entry files with `node` directly.
  - Screens kept the previous screen's scroll position. Fixed by remounting the scroll container per screen.
  - The assistant screen had double bottom padding.

## 7. Brand kit, screenshots, sounds
- **Tools:** no image or audio generator used. Logo/icon are SVG written in code and rasterised with sharp; sounds are synthesised WAVs (`scripts/make-sounds.mjs`). Chosen to spend zero credits and keep assets reproducible.
- **Screenshots:** real app captured with headless Edge (`scripts/make-screenshots.mjs`).
- **What went wrong:** first captures were cropped (headless window is wider than 390 px) and then half-faded (entrance animation frozen mid-way). Found by opening the PNGs. Fixed with a wider capture and a no-motion screenshot mode.
- **Limit:** the sounds were generated but not listened to by a person yet.

## 8. Store listing and landing page
- **Tool:** Claude Code. English written first, then Hindi and Marathi.
- **Limit:** translations are AI-written and unreviewed by a native speaker.

## 9. Promo video
- **Not rendered.** No ffmpeg or video tool on the machine. Delivered a timed storyboard, voiceover script, voice and music briefs and an `.srt` caption file in `docs/`.

## 10. Final packaging and end-to-end check
- **Tool:** Claude Code. **Prompt summary:** "Make the finished project a deliverable local repo: verify config, no secrets, run it, test it end to end, commit, prepare for GitHub. Do not push."
- **Done:** VS Code tasks/launch/settings, `.gitattributes`, lockfile synced (it still listed the removed `concurrently`), README rewritten with Windows steps, `npm run e2e` added (24 checks against a live server in demo mode).
- **What went wrong:** the first version of the e2e script deleted the real `data/` folder when it finished. It was empty at the time, but it would have wiped saved bills later. Fixed: the test now uses its own temporary `DATA_DIR`.
- **Secrets check:** no `.env` in the repo; a pattern scan of every commit for Anthropic, Google and GitHub key formats and private keys found nothing.
- **Still unverified:** real receipt photos (no key), sounds by ear, Hindi/Marathi by a native speaker.

## 11. UI fixes after the browser walkthrough
- **Tool:** Claude Code (Fable 5.2). **Prompt summary:** "Fix only the seven issues found in the visual inspection; no redesign, no backend changes, keep demo mode; test, log, commit, do not push."
- **Fixed:** item names wrap (auto-growing text area instead of a one-line input); nav bar is opaque and the scroll area has more bottom room; "Get started" turns solid white with indigo text once a name is typed; pronouns ("she", "he", "they"…) get "Who do you mean by …?" with the people as quick replies, and the answer re-runs the instruction; every clarification carries quick replies (also when an LLM sends none); the copy error now says "Use Share or Export"; the welcome screen animates position only, never opacity.
- **What went wrong:** my patch script mangled three regexes again (a `$&` in a replacement string pasted source text into the file, and `\n` / `\b` lost their backslashes). Caught by reading the patched lines before running anything; repaired by hand.
- **Verification:** 10 unit tests (2 new) and the 24 end-to-end checks pass. The screens were checked at 375×812 in headless Edge driven over the DevTools protocol, because a WhatsApp share popup was blocking navigation in the in-app browser pane. Measured: no clipped item names, content ends 32–48 px above the nav and Scan button on Items and Settings, no horizontal overflow, no console errors.
- **Still unverified:** Copy succeeding in a normal browser (clipboard is blocked in both test browsers), and the LLM path, which still has no key.

## 12. Real AI integration (Gemini vision + function calling)
- **Tool:** Claude Code (Fable 5.2). **Prompt summary:** "Integrate Gemini for real receipt extraction and the split assistant, validate structured output, keep the deterministic engine and demo fallback, track usage, test with real photos, never expose keys."
- **Starting point:** the Gemini REST calls already existed but had never been executed. There is still **no API key on the build machine**, and no receipt photos were supplied, so nothing in this entry was run against the live API.
- **Hardened:** tool schemas are reduced to the keyword subset Gemini accepts; temperature 0; 60 s timeout; one retry on 429/500/503 and on a malformed function call; clear messages for MAX_TOKENS and safety blocks; upload type and size checks. In the assistant, a question returned together with changes now runs alone, and function names the app does not define are refused, so a bad model answer cannot alter the bill.
- **Tests added (offline):** `tests/gemini.test.ts` replaces the network with a stub shaped like the generateContent API and checks the request (key in a header, never the URL; forced `submit_receipt` call; all 16 function declarations), validation (non-receipt, non-numeric price, unknown category), the executor, error mapping and the usage log. Usage rows from tests go to a temp folder (`USAGE_DIR`) so `CREDITS_LOG.md` only ever holds real calls.
- **What went wrong:** two assertions in my first draft were wrong about my own code (usage field names; the knowledge base re-categorises a row I expected to stay "other"). The test run caught both.
- **Live check:** `npm run ai:check -- test-receipts` is written and exits with "Nothing was tested" when there is no key. It has not been run with one.
- **Honest status:** request shape and model name (`gemini-2.5-flash`) come from my knowledge of the API, not from a successful call. The first live run may still surface a mismatch.

## 13. Live Gemini testing (first real API calls)
- **Tool:** Gemini API, model `gemini-3.5-flash-lite`, called from the app's own server code. Claude Code (Fable 5.2) ran the tests and made the fixes.
- **Setup problems found:** the key had been pasted into `.env.example`, a tracked file, and there was no `.env`. I copied it to the git-ignored `.env` and restored `.env.example` so the key cannot be committed. `test-receipts/Bill.jpg` was a saved ChatGPT web page renamed .jpg, not an image; its `Bill_files/` folder had landed in the project root and is now git-ignored. One real 320×480 receipt thumbnail was inside it and was used as a test image.
- **AI/integration mistakes found by the live run:**
  1. The default model `gemini-2.5-flash` returned HTTP 404 ("no longer available to new users"). Switched to `gemini-3.5-flash-lite`, the model the API itself recommended; price taken from Google's pricing page the same day.
  2. For "Rahul had the bread" Gemini called `add_participant` + `assign_item` instead of asking. Fixed in code, not only in the prompt: a new person is added only when the user says so; otherwise the plan becomes the question "Rahul isn't on this bill. Should I add them?".
  3. For "between everyone" Gemini once sent `participants: [""]`, which failed. Blank names are now dropped and "everyone" means the whole group.
  4. After "Add Rahul", Gemini added him but forgot the bread. The server now sends the original instruction along with the answer.
- **Live results after the fixes:** `npm run ai:live` passes 30 of 30 checks (vision on a rendered, skewed, grainy receipt with known numbers: store, date, 6 rows, quantities, prices, subtotal, CGST+SGST summed, tip, discount, total; then four assistant instructions; then the maths). The receipt thumbnail: all 6 rows, quantities and prices correct; the total is cut off in the image and Gemini reported it as not visible instead of inventing one. One wording slip: "Oranges juice".
- **Not yet proven:** a phone photograph of a crumpled paper receipt. No such photo was available.
- **Usage:** 30 live calls, 74,099 tokens in, 3,387 out, about $0.031 at paid-tier prices (see `CREDITS_LOG.md`; raw rows in `logs/ai-usage.jsonl`).

## 14. Real receipt image and the "Cocktail cola" bug
- **Test:** `test-receipts/freshmart-receipt.png` (1024×1536 PNG of a creased FreshMart receipt) read live by `gemini-3.5-flash-lite`. Store, date, all 7 quantities and amounts, subtotal 471.00, discount 20.00, GST 22.55 and total 473.55 matched the image; the arithmetic on the receipt is consistent.
- **What went wrong (our code, not Gemini):** Gemini returned "Coca-Cola 750ml", then the abbreviation knowledge base rewrote it to "Cocktail cola 750ml" because "coca" passed the fuzzy "is this an abbreviation of cocktail?" test. Found by comparing the output with the image row by row.
- **Fix:** the fuzzy guess now applies only to vowel-dropped shorthand ("mlk", "chkn"), and a name is rewritten only when the KB actually decoded something, so readable names stay exactly as the model wrote them. Regression test added with the seven real item names.

## 15. Voice assistant
- **Tool:** Claude Code (Fable 5.2); browser Web Speech API for speech-to-text and SpeechSynthesis for spoken replies; Gemini for understanding (unchanged function schemas and calculation engine).
- **Prompt summary:** "Add a real voice input assistant to the existing screen: mic button with listening indicator, live transcript, stop and cancel, clear errors, typing fallback, never send partial speech, optional spoken replies with mute; prioritise voice → function calling → updated bill."
- **Built:** `src/lib/voice.ts` (recognition hook, error messages, spoken-reply helper) and a rewritten input area in `Assistant.tsx`. The transcript is placed in the text box for review and is never sent automatically. A synchronous lock prevents double submissions. Spoken replies read only the first line of the reply, never the amounts, and only for spoken instructions. Two demo-mode rules added ("remove X from Y", "show how much each person owes").
- **What went wrong:** my first draft dropped the always-visible "See the settlement" link; restored before testing. A long transcript was cut off in the one-line input, so the full text is now shown above it. One check in my own test script had a wrong expected count.
- **Tested:** (1) UI in headless Edge at 375×812 with a *simulated* microphone and the real server + Gemini: 25 checks covering every state, cancel, stop, review-before-send, double submit, mute, five error types, unsupported browser, nav overlap and overflow. (2) `npm run ai:voice`: the six commands plus mis-hearings ("pria had the peetza"), vague speech and a noise word, sent to live Gemini as lower-case unpunctuated text: 11 of 11 pass.
- **Not tested:** a real microphone, real speech recognition accuracy, Android Chrome on a phone, and audible playback. Headless browsers have no speech service, so these need a person with a device.

## 16. Voice assistant readiness audit (final verification status)
- **Tool:** Claude Code (Fable 5.2). **Prompt summary:** "Audit the voice assistant from commit 8663c76 for real-world readiness; separate simulated tests from device tests; commit only if code changes are needed."
- **Defects found by the audit and fixed:**
  1. Spoken replies that contained an amount were read with the number cut out, leaving nonsense ("Done: Tip is now .") and internal ids ("i3"). Results that state an amount are now skipped whole and announced as "on screen"; ids and quote marks are not read.
  2. My fix for (1) added a full stop after spoken questions ("…add them?."). Caught by the new unit test, corrected.
  3. If a phone browser never fires "end" after Stop, the screen would have stayed on "Listening". A 2.5 s fallback now finishes the recording.
  4. Clearing the text box after speaking left the "Heard you" hint on screen.
- **Verified by automated or simulated tests** (headless Edge with a fake `SpeechRecognition` and `speechSynthesis`; the server and Gemini were real):
  - States idle, listening, heard, processing, response, error; Stop, Cancel, mute/unmute.
  - Transcript is reviewed before sending: neither partial nor final speech is sent without a tap on send.
  - Spoken text reaches the real Gemini function-calling flow (`npm run ai:voice`, 11 of 11, including mis-hearings).
  - Double submit and double mic tap do one thing.
  - Five error codes, an empty transcript and an unsupported browser each show a specific message with typing available.
  - Layout at 360, 375, 390, 412 and 430 px in five states each: no horizontal overflow, nothing off-screen, input area clear of the bottom nav, tap targets at least 40 px.
  - No regressions: 23 unit tests, 24 demo-mode end-to-end checks, typed instructions.
- **Verified by reading the code, not by running it:** the insecure-page branch (`isSecureContext` false shows the HTTPS message) and the 2.5 s Stop fallback.
- **NOT verified, needs a physical device and a person:** a real microphone; the browser's permission prompt and its denial; real recognition accuracy and background noise; Android Chrome on a phone; the HTTPS requirement on a phone; audible speech output and whether a phone browser allows speech after the network reply; iOS Safari.
- **Known limitations:** in demo mode a long unpunctuated sentence with several instructions gets "Who do you mean?" (Gemini handles it). Speech-to-text is done by the browser vendor's service, so audio leaves the device. Firefox has no speech recognition, so it shows the typing fallback.

## 17. Public deployment readiness: beta access code, rate limits, Render setup
- **Tool:** Claude Code (Fable 5.2). **Prompt summary:** "Make the existing PWA safe to put on a public HTTPS link on Render and installable on Android. Security first. Do not push or deploy."
- **Problem found in the audit:** every AI endpoint was open, so anyone with the link could spend the Gemini key; saved bills, notes and usage figures were readable by any visitor.
- **What was built (`server/security.ts`, wired in `server/index.ts`):**
  - Guests get demo mode. Live Gemini needs `BETA_ACCESS_CODE`, checked on the server with a constant-time comparison; success sets a signed HttpOnly, Secure, SameSite=Strict cookie for 7 days. No code configured in production means demo for everyone.
  - Five wrong codes per address per 15 minutes, then 429. Live AI limited per address, per unlocked device and by a daily total. A general per-address limit on the whole API.
  - Shared bills, notes, Insights and usage return 403 to guests.
  - Uploads must be a real JPEG, PNG, WebP or GIF (file signature checked) under 10 MB; bill payloads are shape- and size-checked. Correct 400, 401, 403, 404, 413, 415, 429 responses; internal error text is not sent to visitors in production.
  - Security headers, same-origin check on writes, `trust proxy` on Render.
- **App changes:** a beta-code field and install instructions in Settings; the demo notice points guests to Settings; honest offline message; `render.yaml`; manifest `id`; service-worker cache bumped.
- **Unchanged:** function schemas, the calculation engine, the voice assistant, receipt prompts. Local development without `NODE_ENV=production` behaves as before.
- **Tests actually run:**
  - Unit: 32 of 32 (9 new security tests against the real Express app in production mode, Google stubbed).
  - End-to-end demo mode: 24 of 24.
  - Clean copy of the repository, Render's exact build command, started with `NODE_ENV=production`: 29 of 29 browser checks at phone size. These covered manifest, icons, service worker, Chrome's installability check, guest demo, wrong and right code, a live Gemini instruction, a real receipt photo read through the gated server (total 473.55), offline behaviour, and 7 screens at 360, 375, 390, 412 and 430 px.
  - The key and the test code appear in no built file, no tracked file and no server log line.
- **A mistake of mine:** the first production run showed "demo only" because my shell command failed to load the key into the test copy. Fixed the command, not the app.
- **NOT done / NOT verified:** nothing is pushed or deployed. Not tested on Render itself, so the visitor-address header behind Render's proxy, the cold start and HTTPS cookies there are unverified. No physical Android test: install prompt, standalone launch, camera, microphone and spoken replies on a phone are unverified.
- **Known limitations:** limits are in memory and reset on restart; testers share one bill history; `npm audit` reports one high-severity advisory in the `zod` dependency that was not changed here.

## 18. Final pre-deployment security audit
- **Tool:** Claude Code (Fable 5.2). **Prompt summary:** "Resolve the zod advisory, verify proxy handling, scan for secrets, run everything, report PASS or FAIL. Do not push."
- **zod advisory (GHSA-mrhx-c7xc-m3w5):** the vulnerable package was the project's own direct dependency `zod@3.25.76` (also used by `@anthropic-ai/sdk`). No patched 3.x release exists; the fix is 4.6.6 or later. Upgraded to `zod@4.6.7` because the SDK declares support for `^4.0.0` and the project uses only basic schema features in `server/parse.ts`. `npm audit --omit=dev` now reports 0 vulnerabilities. A real receipt was re-read through live Gemini after the upgrade: 12 of 12 checks.
- **Left as is:** `npm audit` still flags `sharp` (image library). It is a development tool used only by asset and test scripts, is never loaded by the server and never sees visitor uploads. Its fix is a breaking upgrade.
- **Visitor address:** forwarded headers from visitors are ignored off Render (new test: rotating five fake address headers does not dodge a limit or the wrong-code lockout). On Render the edge's `CF-Connecting-IP` is used only if it is a valid IP address. This behaviour is reported by Render users, not verified by me, so the first request logs which source was used (never the address) for checking in Render's logs. Device limit, daily cap and the global wrong-code limit do not depend on it.
- **Secret scan:** `.env` is ignored and was never committed; the Gemini key value appears in no tracked file, no commit in history and no built file; no key-shaped strings anywhere in history.
- **Tests run:** 33 unit tests, 24 end-to-end checks, production build, production start with health check, static routes and guest refusals: all pass.
- **Not verified:** anything on Render itself or on a physical phone.
