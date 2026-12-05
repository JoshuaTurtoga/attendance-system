/**
 * Builds the static Next.js bundle (`out/`) for Capacitor Android without
 * disturbing server-only files used by the web deployment (`src/proxy.ts`,
 * `src/app/api`, and dynamic `[classId]` routes).
 *
 * Usage:
 *   node scripts/build-mobile.mjs           # build static export + cap sync android
 *   node scripts/build-mobile.mjs --no-sync # build static export only
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const stageDir = path.join(rootDir, ".capacitor-build-stage");

const serverOnlyEntries = [
  { src: path.join(rootDir, "src", "proxy.ts"), key: "proxy.ts" },
  { src: path.join(rootDir, "src", "app", "api"), key: "api" },
  {
    src: path.join(rootDir, "src", "app", "(portal)", "instructor", "classes", "[classId]"),
    key: "classId",
  },
];

const moved = [];

function moveEntry(from, to) {
  try {
    fs.renameSync(from, to);
  } catch (err) {
    if (err && (err.code === "EPERM" || err.code === "EXDEV" || err.code === "EBUSY")) {
      fs.cpSync(from, to, { recursive: true });
      fs.rmSync(from, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } else {
      throw err;
    }
  }
}

function restoreAll() {
  for (let i = moved.length - 1; i >= 0; i--) {
    const { src, dest } = moved[i];
    if (fs.existsSync(dest)) {
      moveEntry(dest, src);
    }
  }
  moved.length = 0;
  if (fs.existsSync(stageDir)) {
    fs.rmSync(stageDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

process.on("SIGINT", () => {
  restoreAll();
  process.exit(130);
});
process.on("SIGTERM", () => {
  restoreAll();
  process.exit(143);
});

const skipSync = process.argv.includes("--no-sync");

function runCommand(cmd, args, extraEnv = {}) {
  const isWin = process.platform === "win32";
  const result = spawnSync(cmd, args, {
    cwd: rootDir,
    stdio: "inherit",
    shell: isWin,
    env: { ...process.env, ...extraEnv },
  });
  if (result.status !== 0) {
    throw new Error(`Command failed: ${cmd} ${args.join(" ")} (exit ${result.status ?? "unknown"})`);
  }
}

try {
  // Clean previous Next.js build cache so static export is always fresh
  const nextDir = path.join(rootDir, ".next");
  if (fs.existsSync(nextDir)) {
    fs.rmSync(nextDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
  const outDir = path.join(rootDir, "out");
  if (fs.existsSync(outDir)) {
    fs.rmSync(outDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }

  fs.mkdirSync(stageDir, { recursive: true });

  for (const entry of serverOnlyEntries) {
    if (fs.existsSync(entry.src)) {
      const dest = path.join(stageDir, entry.key);
      moveEntry(entry.src, dest);
      moved.push({ src: entry.src, dest });
    }
  }

  console.log("\n[build-mobile] Building static Next.js bundle for Capacitor...\n");
  runCommand("npx", ["next", "build"], {
    CAPACITOR_BUILD: "true",
    NEXT_PUBLIC_CAPACITOR_BUILD: "true",
  });
} finally {
  restoreAll();
}

if (!skipSync && fs.existsSync(path.join(rootDir, "android"))) {
  console.log("\n[build-mobile] Syncing static bundle to Android project...\n");
  runCommand("npx", ["cap", "sync", "android"]);
}

console.log("\n[build-mobile] Done.\n");
