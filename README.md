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
| `npm test` | 34 unit tests: split maths, assistant behaviour, Gemini request/response contract, voice replies, public-server protection (offline) |
| `npm run ai:live` | live end-to-end test on a receipt image with known numbers, then the assistant; needs a key, under 1 cent |
| `npm run ai:voice` | live check of the voice commands (sent as raw speech-to-text) against the real AI |
| `npm run ai:check -- test-receipts` | live check on your own receipt photos; needs a key |
| `npm run e2e` | starts a server on :8799 and runs 24 end-to-end checks (demo mode, no AI spend) |
| `npm run typecheck` | TypeScript check |
| `npm run assets` | regenerate sounds and icons |
| `npm run screenshots` | re-capture store screenshots (server must be running) |
| `npm run android:debug` | build the Android debug APK into `apk/` (needs Java 21 and the Android SDK; see "Android app") |
| `npm run android:release` | build the Android release APK into `apk/`, signed with the key in `android/keystore.properties`; without a key it builds the debug APK instead |
| `npm run android:sync` | rebuild the Android web bundle and copy it into `android/` without building an APK |

## Project structure
```
shared/    types, integer-cent split engine, the assistant's defined functions
server/    Express API: receipt parsing, assistant, retrieval, usage logging
src/       React + Tailwind PWA (8 screens)
public/    PWA manifest, service worker, icons, sounds
android/   Android app project (Capacitor); `npm run android:debug` builds the APK
apk/       the finished, installable APK (one file; git-ignored, made by the build)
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

## Android app (APK)

The same React app is also packaged as an installable Android app with [Capacitor](https://capacitorjs.com). The website and the PWA are unchanged; the Android app is a second build of the same source code.

| | Website / PWA | Android app |
|---|---|---|
| Build | `npm run build` → `dist/` | `npm run android:debug` → `dist-android/` → `android/` → APK |
| Server | the address the page came from (`/api/...`) | `https://snap-and-split.onrender.com` (set in `vite.config.ts`; override with `SS_API_BASE`) |
| Beta access | HttpOnly cookie | signed token kept inside the app and sent in an `Authorization` header (an app's pages are a different site, so the website's cookie is not sent) |
| Voice input | browser Web Speech API | Android's speech recogniser, through a native plugin |
| Spoken replies | browser speech synthesis | Android text-to-speech, through a native plugin |
| Share and Export | the browser's share sheet (or a WhatsApp link) and a file download | the phone's share sheet; Export hands it a `.txt` file to save to Drive or Files, or to send |
| Offline | saved bills open after the first visit | the whole app opens; scanning and the assistant still need a connection |

- **Package ID** `com.snapandsplit.app`, version 1.0.0 (code 1), Android 8.0 or newer.
- **No secrets in the app.** The Gemini key stays on the server. The APK contains only the server's public address.
- **Native parts:** speech recognition, text-to-speech, share sheet, file writing and the back button come from Capacitor plugins. Everything else is the same code as the website.
- **Permissions:** Internet and Microphone. There is no Camera or storage permission on purpose: "Take photo" hands over to the phone's own camera app and "Upload" to the system photo picker, and neither needs one.
- **Server:** it must run a version that includes the Android work (it answers cross-origin calls only from the app's own origin, `https://localhost` inside the Android web view; more can be added with `APP_ORIGINS`) and have `GEMINI_API_KEY` and `BETA_ACCESS_CODE` set. Until then the app opens but cannot reach the server.

### Build tools
Java 21 and the Android SDK (platform 37, build-tools 37.0.0). They are not part of the repository. The build script looks in `JAVA_HOME` / `ANDROID_HOME` first, then in `C:\Android\jdk-21` and `C:\Android\sdk`.

### Build
```
npm run android:debug      # apk/SnapAndSplit-1.0.0-debug.apk
npm run android:release    # apk/SnapAndSplit-1.0.0.apk, signed with your own key (see below)
```
Each command rebuilds the web bundle, copies it into `android/` and runs Gradle. It then checks the signature with Android's own `apksigner` and copies the finished file to `apk/` in the project folder. **That folder always holds exactly one file, and it is the one to send to a phone.** (Gradle's working copy stays under `android/app/build/outputs/apk/`.) On Windows the script does two things for you: it lets Java use Windows' own list of trusted certificates (an antivirus that scans HTTPS otherwise makes Gradle fail with "PKIX path building failed"), and it gives the build a temp folder of its own in `android/build/tmp` (Java could not open its local sockets in the Windows profile's Temp folder on the first build machine).

### Debug or release
- **Debug APK:** signed automatically with this PC's debug key. It installs on any phone and is right for testing. It is larger, not optimised, and Google Play does not accept it.
- **Release APK:** optimised and much smaller (about 1.6 MB against 8.5 MB). It must be signed with your own key. A phone refuses an unsigned APK with "App not installed as package appears to be invalid", so without `android/keystore.properties` the release command builds the debug APK instead and says so. (`node scripts/android-build.mjs release --unsigned` still builds the unsigned file, for inspection only.)
- A phone treats the two as different publishers. To switch from one to the other, uninstall the app first (bills saved inside the app go with it).

### Sign the release APK (once)
1. Create your key from the project folder. The password is asked for in the terminal and stays on your PC:
   ```
   C:\Android\jdk-21\bin\keytool.exe -genkeypair -v -keystore android\snapandsplit-release.jks -alias snapandsplit -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Snap and Split"
   ```
2. Create the file `android/keystore.properties` with these four lines:
   ```
   storeFile=snapandsplit-release.jks
   storePassword=YOUR-PASSWORD
   keyAlias=snapandsplit
   keyPassword=YOUR-PASSWORD
   ```
3. Run `npm run android:release`. The signed file appears as `apk/SnapAndSplit-1.0.0.apk`.

Both files are git-ignored and must never be committed or shared. Keep a backup of the `.jks` file and its password: an installed app can only be updated by an APK signed with the same key.

### Install on a phone
Send the file from `apk/` to the phone (USB cable, Google Drive, or send it to yourself), open it from the Files app and allow "Install unknown apps" for that app when asked. Play Protect may offer to scan it; that is normal for an app from outside the Play Store. Then open Snap & Split, go to Settings and enter the beta code to turn on live AI.

If the phone refuses the file:
- **"App not installed as package appears to be invalid"**: the file is not signed, or it was damaged on the way. Check that it is the file from `apk/` and that its size on the phone matches the size on the PC, delete the copy on the phone and send it again.
- **"App not installed as package conflicts with an existing package"**: a copy signed with a different key (debug against release) is already installed. Uninstall it first.
- **"App not installed as app isn't compatible with your phone"**: the phone runs an Android version older than 8.0.

### What is verified
The APK is built, signed (debug) and its contents checked on the build PC. The web part was tested in a desktop browser at phone sizes against a production-mode server, with a stand-in for the native layer. The debug APK has been installed on one phone (reported by its owner). No feature has been checked there yet, and it has not been run on an emulator: the camera hand-over, microphone permission, speech recognition, spoken replies, the share sheet, back gesture, status bar and keyboard behaviour still need a check on a real device.
