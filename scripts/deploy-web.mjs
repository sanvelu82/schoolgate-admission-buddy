// Builds the admin website for one school and publishes it to that school's own
// Firebase Hosting (free up to 10 GB stored and 360 MB a day served, per project).
//
//   npm run deploy:web -- <projectId> --build-only       build and check, publish nothing
//   npm run deploy:web -- <projectId> --preview [name]   temporary link for 7 days; the live site is untouched
//   npm run deploy:web -- <projectId>                    publish live (asks you to type the project id)
//
// Settings: the VITE_* values of that school's Firebase project, in `.env.<projectId>`.
// SVV (agenticai-recuitment) uses the existing `.env`. Before building, the script checks
// that every Firebase setting belongs to <projectId>, so a school's website can never be
// built against another school's database. It publishes Hosting only: never functions or rules.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VITE = path.join(root, "node_modules/vite/bin/vite.js");
const FIREBASE = path.join(root, "functions/node_modules/firebase-tools/lib/bin/firebase.js");
const REQUIRED = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_STORAGE_BUCKET",
  "VITE_FIREBASE_MESSAGING_SENDER_ID",
  "VITE_FIREBASE_APP_ID",
  "VITE_FIREBASE_DATABASE_URL",
];

const fail = (msg) => {
  console.error(`\n✖ ${msg}\n`);
  process.exit(1);
};

const args = process.argv.slice(2);
const projectId = args[0];
if (!projectId || projectId.startsWith("-") || !/^[a-z0-9-]{4,40}$/.test(projectId)) {
  fail("Give the school's Firebase project id first, e.g.\n  npm run deploy:web -- agenticai-recuitment --build-only");
}
const buildOnly = args.includes("--build-only");
const previewAt = args.indexOf("--preview");
const preview = previewAt >= 0 ? args[previewAt + 1] && !args[previewAt + 1].startsWith("-") ? args[previewAt + 1] : "preview" : null;
const yes = args.includes("--yes");
if (preview && !/^[a-z0-9-]{1,40}$/.test(preview)) fail(`Preview name "${preview}": use lower-case letters, digits and dashes.`);

// 1. Settings: resolved exactly as `vite build --mode <projectId>` will see them.
const env = loadEnv(projectId, root, "VITE_");
const base = loadEnv("production", root, "VITE_"); // .env alone (SVV)
const missing = REQUIRED.filter((k) => !env[k]?.trim());
if (missing.length) fail(`Missing in .env.${projectId}: ${missing.join(", ")}`);
if (env.VITE_FIREBASE_PROJECT_ID !== projectId) {
  fail(
    `The settings point at "${env.VITE_FIREBASE_PROJECT_ID}", not "${projectId}".\n` +
      `  Create .env.${projectId} with that school's Firebase web settings (Project settings → Your apps).`,
  );
}
if (base.VITE_FIREBASE_PROJECT_ID !== projectId) {
  // Another school: none of its Firebase values may still be SVV's (copied, or inherited from .env).
  const borrowed = REQUIRED.filter((k) => env[k] === base[k]);
  if (borrowed.length) fail(`These values in .env.${projectId} are still SVV's: ${borrowed.join(", ")}`);
}
if (!env.VITE_FIREBASE_DATABASE_URL.includes(projectId)) {
  console.warn(`! VITE_FIREBASE_DATABASE_URL does not mention ${projectId}; check it is this school's database.`);
}
console.log(`School project: ${projectId}`);

// 2. Build.
const run = (cmd, cmdArgs) => {
  const r = spawnSync(process.execPath, [cmd, ...cmdArgs], { cwd: root, stdio: "inherit" });
  if (r.status !== 0) fail(`Stopped: ${path.basename(cmd)} ${cmdArgs.join(" ")} failed.`);
};
fs.rmSync(path.join(root, "dist"), { recursive: true, force: true });
run(VITE, ["build", "--mode", projectId]);

// 3. Check the build really carries this school's settings.
const assets = path.join(root, "dist/assets");
if (!fs.existsSync(path.join(root, "dist/index.html")) || !fs.existsSync(assets)) fail("dist/index.html or dist/assets is missing.");
const bundle = fs.readdirSync(assets).filter((f) => f.endsWith(".js")).map((f) => fs.readFileSync(path.join(assets, f), "utf8")).join("\n");
if (!bundle.includes(`"${env.VITE_FIREBASE_API_KEY}"`) || !bundle.includes(`"${projectId}"`)) {
  fail("The built files do not contain this school's Firebase settings.");
}
console.log(`✔ Built for ${projectId}`);
if (buildOnly) process.exit(0);

// 4. Publish (Hosting only).
if (!fs.existsSync(FIREBASE)) fail("Firebase CLI not found. Run: npm --prefix functions install");
if (preview) {
  run(FIREBASE, ["hosting:channel:deploy", preview, "--expires", "7d", "--project", projectId]);
} else {
  if (!yes) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const typed = (await rl.question(`Publish LIVE to ${projectId}.web.app? Type the project id to confirm: `)).trim();
    rl.close();
    if (typed !== projectId) fail("Not confirmed; nothing published.");
  }
  run(FIREBASE, ["deploy", "--only", "hosting", "--project", projectId]);
}
