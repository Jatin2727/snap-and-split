// Builds the Android APK.
//   node scripts/android-build.mjs debug      -> android/app/build/outputs/apk/debug/app-debug.apk
//   node scripts/android-build.mjs release    -> android/app/build/outputs/apk/release/app-release.apk
//                                                (signed only when android/keystore.properties exists)
// Add --no-sync to skip rebuilding the web bundle and copying it into the Android project.
//
// Needs Java 21+ and the Android SDK. They are looked for in JAVA_HOME / ANDROID_HOME first, then in
// C:\Android (where the first build machine keeps them). The Gradle wrapper's jar is started directly
// rather than through gradlew.bat, which stops working when the project folder name contains "&".
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const kind = args.includes("release") ? "release" : "debug";
const root = path.resolve(import.meta.dirname, "..");
const android = path.join(root, "android");
const win = process.platform === "win32";
const fail = (msg) => { console.error(`\n${msg}\n`); process.exit(1); };
const run = (cmd, argv, opts = {}) => {
  const r = spawnSync(cmd, argv, { stdio: "inherit", cwd: root, ...opts });
  if (r.status !== 0) fail(`Stopped: "${path.basename(cmd)} ${argv.slice(0, 3).join(" ")} ..." failed.`);
};

if (!fs.existsSync(path.join(android, "gradle", "wrapper", "gradle-wrapper.jar"))) fail("android/ project not found.");

// --- Java 21 or newer
const javaMajor = (home) => {
  const exe = path.join(home, "bin", win ? "java.exe" : "java");
  if (!fs.existsSync(exe)) return 0;
  const out = spawnSync(exe, ["-version"], { encoding: "utf8" });
  return Number((/version "(\d+)/.exec(out.stderr || out.stdout || "") || [])[1] || 0);
};
const javaHome = [process.env.SS_JAVA_HOME, process.env.JAVA_HOME, "C:/Android/jdk-21"].filter(Boolean).find((h) => javaMajor(h) >= 21);
if (!javaHome) fail("Java 21 or newer was not found. Install a JDK 21 (for example Eclipse Temurin) and set JAVA_HOME to it.");

// --- Android SDK
const sdk = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, "C:/Android/sdk"].filter(Boolean).find((d) => fs.existsSync(path.join(d, "platforms")));
if (!sdk) fail("The Android SDK was not found. Install it (Android Studio includes it) and set ANDROID_HOME to its folder.");
// Forward slashes on purpose: in a .properties file a backslash is an escape character.
fs.writeFileSync(path.join(android, "local.properties"), `sdk.dir=${path.resolve(sdk).replaceAll("\\", "/")}\n`);

// --- web bundle -> android/
if (!args.includes("--no-sync")) {
  run(process.execPath, [path.join(root, "node_modules", "vite", "bin", "vite.js"), "build", "--mode", "android"]);
  run(process.execPath, [path.join(root, "node_modules", "@capacitor", "cli", "bin", "capacitor"), "sync", "android"]);
}

// --- Gradle
const env = { ...process.env, JAVA_HOME: path.resolve(javaHome), ANDROID_HOME: path.resolve(sdk), ANDROID_SDK_ROOT: path.resolve(sdk) };
const beside = (name) => path.join(path.dirname(path.resolve(sdk)), name);
// Reuse the Gradle download and library cache kept next to the SDK, when there is one.
if (!env.GRADLE_USER_HOME && fs.existsSync(beside("gradle-home"))) env.GRADLE_USER_HOME = beside("gradle-home");
if (win) {
  // Java keeps its own list of trusted certificates. An antivirus that scans HTTPS (Avast, for one) re-signs
  // downloads with a certificate only Windows knows, and Gradle then fails with "PKIX path building failed".
  // This makes Java trust what Windows trusts. Set SS_JAVA_DEFAULT_TRUST=1 to turn it off.
  if (!process.env.SS_JAVA_DEFAULT_TRUST) env.JAVA_TOOL_OPTIONS = `${env.JAVA_TOOL_OPTIONS || ""} -Djavax.net.ssl.trustStoreType=Windows-ROOT`.trim();
  // Java opens small local sockets in the temp folder. On the first build machine that fails in the Windows
  // profile's own Temp folder ("Unable to establish loopback connection") and works in any other folder, so
  // the build gets a temp folder of its own. Set SS_KEEP_TEMP=1 to use the system one.
  if (!process.env.SS_KEEP_TEMP) { const t = path.join(android, "build", "tmp"); fs.mkdirSync(t, { recursive: true }); env.TEMP = t; env.TMP = t; }
}
const task = kind === "release" ? "assembleRelease" : "assembleDebug";
console.log(`\nBuilding the ${kind} APK (Java: ${env.JAVA_HOME}, SDK: ${env.ANDROID_HOME})\n`);
run(path.join(env.JAVA_HOME, "bin", win ? "java.exe" : "java"),
  ["-Dorg.gradle.appname=gradlew", "-classpath", path.join("gradle", "wrapper", "gradle-wrapper.jar"), "org.gradle.wrapper.GradleWrapperMain", "--no-daemon", "--console=plain", task],
  { cwd: android, env });

// --- result
const out = path.join(android, "app", "build", "outputs", "apk", kind);
const apks = fs.existsSync(out) ? fs.readdirSync(out).filter((f) => f.endsWith(".apk")) : [];
if (!apks.length) fail(`The build finished but no APK was found in ${out}`);
for (const f of apks) console.log(`\n${path.join(out, f)}  (${(fs.statSync(path.join(out, f)).size / 1048576).toFixed(2)} MB)`);
if (kind === "release" && apks.some((f) => f.includes("unsigned"))) {
  console.log("\nThis release APK is NOT signed, so phones will refuse to install it.");
  console.log("Create your signing key and android/keystore.properties (see README, \"Android app\"), then run this again.");
}
