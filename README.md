# Snap & Split

**Scan it. Split it. Settle it.** A mobile-first PWA that splits restaurant and grocery bills: photograph the receipt, say who had what, share exact amounts.

One Node.js project holds everything: the React front end (`src/`), the Express back end (`server/`) and the code they share (`shared/`).

## Requirements
- Windows 10/11, macOS or Linux
- Node.js 20 or newer (built and tested on Node 26) and npm
- Optional: Microsoft Edge, only for re-capturing store screenshots

## Open and run in VS Code (Windows)
1. **File → Open Folder…** and choose this folder.
2. Open a terminal with **Ctrl + `** and run:

```powershell
npm install
```
```powershell
npm run build
```
```powershell
npm start
```

3. Open **http://localhost:8787** (landing page) or **http://localhost:8787/app/** (the app).

`npm start` runs the back end, which also serves the built front end, so one terminal is enough.
The same commands are available under **Terminal → Run Task…**, and **F5** starts the API server in the debugger.

### Development mode (hot reload)
```powershell
npm run dev
```
This starts the API on port 8787 and the Vite dev server on port 5173. Open **http://localhost:5173/app/**.

### To use it on your phone
Phone and computer on the same Wi-Fi: open `http://<your-computer-ip>:8787/app/`. The camera button needs HTTPS on most
phones, so over plain Wi-Fi use **Upload** instead, or deploy the app to an HTTPS host.

## Environment variables
Copy `.env.example` to `.env` and set **one** key. `.env` is git-ignored; never commit it.

| Variable | Needed | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | one of these two | Google Gemini (default provider) |
| `ANTHROPIC_API_KEY` | one of these two | Anthropic Claude |
| `GEMINI_MODEL` | no | default `gemini-3.5-flash-lite` |
| `CRUMBS_MODEL` | no | Claude model, default `claude-opus-5-5` |
| `LLM_PROVIDER` | no | `gemini` or `claude`, when both keys are set |
| `PORT` | no | default `8787` |
| `DATA_DIR` | no | where saved bills are stored, default `./data` |

With no key the app runs in **demo mode**: a sample receipt and a rule-based assistant, both labelled in the UI.

## Turning on the real AI
1. Get a Gemini API key from Google AI Studio (https://aistudio.google.com/apikey).
2. Copy `.env.example` to `.env` and paste the key after `GEMINI_API_KEY=`. Never paste it into chat, code or a commit.
3. Restart the server. Settings → AI should now show **Gemini** instead of Demo Mode.
4. Put a few receipt photos in `test-receipts/` (git-ignored) and run `npm run ai:check -- test-receipts`.
   It reads each photo with the real model, checks that rows + tax + tip equal the printed total, runs the
   split assistant on four instructions, and prints the tokens and cost, which are also added to `CREDITS_LOG.md`.
   Optional: next to `bill.jpg` add `bill.expected.json` like `{"total": 688.95, "items": 4}` to check against the paper receipt.

## Voice assistant
On the Assistant screen, tap the microphone, say who had what, then tap **Stop**. What was heard is put in the text box
for you to check; nothing is sent until you press send. The speaker button in the header turns spoken replies on or off.
- Works in Chrome on Android and desktop (Web Speech API). Other browsers show a message and typing still works.
- The microphone only works on a secure page: `http://localhost` on your computer, or **HTTPS** on a phone.
- Speech is turned into text by the browser's own speech service. No API key is used in the browser.

## Commands
| Command | What it does |
|---|---|
| `npm start` | back end + built app + landing page on :8787 |
| `npm run dev` | API and front end with hot reload |
| `npm run build` | build the front end into `dist/` |
| `npm test` | 32 unit tests: split maths, assistant behaviour, Gemini request/response contract (offline) |
| `npm run ai:live` | live end-to-end test on a receipt image with known numbers, then the assistant; needs a key, under 1 cent |
| `npm run ai:voice` | live check of the voice commands (sent as raw speech-to-text) against the real AI |
| `npm run ai:check -- test-receipts` | live check on your own receipt photos; needs a key |
| `npm run e2e` | starts a server on :8799 and runs 24 end-to-end checks (demo mode, no AI spend) |
| `npm run typecheck` | TypeScript check |
| `npm run assets` | regenerate sounds and icons |
| `npm run screenshots` | re-capture store screenshots (server must be running) |

## Project structure
```
shared/    types, integer-cent split engine, the assistant's defined functions
server/    Express API: receipt parsing, assistant, retrieval, usage logging
src/       React + Tailwind PWA (8 screens)
public/    PWA manifest, service worker, icons, sounds
landing/   one-page marketing site (served at /)
brand/     logo, icon, store screenshots, sounds
docs/      store listing (EN/HI/MR), brand kit, promo storyboard
tests/     unit tests
scripts/   dev runner, asset generators, screenshots, e2e check
AI_LOG.md, CREDITS_LOG.md   AI process log and token/credit log
```

## Known limits
- Gemini is verified live for the split assistant and for reading rendered/digital receipt images (`npm run ai:live`). It has not yet been run on a phone photograph of a paper receipt: put real photos in `test-receipts/` and run `npm run ai:check -- test-receipts`.
- The promo video is a storyboard (`docs/promo-video.md`), not a rendered file.
- Saved bills live in the browser's localStorage and in `data/` on the server; there are no user accounts.

## Note for Windows
The npm scripts call their tools as `node node_modules/...` because the `&` in a folder name such as `Snap & Split`
breaks npm's usual command shims on Windows. Nothing to do on your side; it just works from any folder name.

## Deploy (public HTTPS link, installable on a phone)

One Render **Node web service** serves everything: the landing page at `/`, the app at `/app/` and the API at `/api/`. The repository contains a `render.yaml` blueprint with these settings.

| Setting | Value |
|---|---|
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health` |

Environment variables (enter the two secrets in the Render dashboard, never in the repository):

| Variable | Value |
|---|---|
| `NODE_VERSION` | `26.13.0` |
| `NODE_ENV` | `production` |
| `GEMINI_API_KEY` | your key (secret) |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` |
| `BETA_ACCESS_CODE` | a code of at least 8 characters that you share with testers (secret) |

Optional limits: `AI_DAILY_CAP` (300 live AI requests a day in total), `AI_RATE_PER_IP` (30 per visitor per 10 minutes), `AI_RATE_PER_SESSION` (60 per unlocked device per hour).

### Who can use what on a public server
- **Guests** get demo mode: the sample receipt, the rule-based assistant, manual entry and all calculations. They never reach Gemini.
- **Beta testers** enter the access code once in Settings. The server checks it and sets an HttpOnly, Secure, SameSite=Strict cookie that lasts 7 days. Changing `BETA_ACCESS_CODE` cancels every device.
- With no `BETA_ACCESS_CODE` (or one shorter than 8 characters) a production server gives **everyone** demo mode.
- Five wrong codes from one address lock that address out for 15 minutes.
- Saved bills, notes, Insights and the usage figures on the server are shared by all testers, so they are closed to guests. Do not give the code to people who should not see each other's bill history.

### Storage on Render's free plan
No persistent disk is needed. Each person's bills live in their own browser. The server's `data/store.json` (bill history for Insights) and the usage log are erased whenever the service restarts or redeploys, and the free service sleeps after 15 idle minutes, so the first visit afterwards takes up to a minute. Rate-limit counters also reset on restart.

### Install on Android
Open `https://<your-service>.onrender.com/app/` in Chrome, tap the ⋮ menu, then **Install app** (or **Add to Home screen**). The app then opens full screen from its own icon. Saved bills open offline; scanning and the assistant need a connection.
