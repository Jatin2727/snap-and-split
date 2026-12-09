// Starts the API server and the Vite dev server together.
// (npm's .bin shims break when the project path contains "&", so we call the entry files with node.)
import { spawn } from "node:child_process";
const run = (args) => spawn(process.execPath, args, { stdio: "inherit" });
const kids = [run(["node_modules/tsx/dist/cli.mjs", "watch", "server/index.ts"]), run(["node_modules/vite/bin/vite.js"])];
const stop = () => kids.forEach((k) => k.kill());
process.on("SIGINT", stop); process.on("SIGTERM", stop);
kids.forEach((k) => k.on("exit", stop));
