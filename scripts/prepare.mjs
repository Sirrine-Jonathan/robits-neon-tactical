// npm "prepare" step: install the husky pre-commit hook.
//
// Tolerant by design: it must never fail `npm install` on a
// machine without git (Netlify builds, tarball installs) or in CI.
// Set HUSKY=0 to skip hook installation entirely.
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

if (process.env.HUSKY === "0" || process.env.CI) {
  process.exit(0);
}
if (!existsSync(path.join(root, ".git"))) {
  process.exit(0);
}

try {
  execFileSync("npx", ["husky"], { cwd: root, stdio: "inherit" });
  // File snapshots and some archive exports drop the executable
  // bit on hook scripts; restore it so git will actually run it.
  if (process.platform !== "win32") {
    chmodSync(path.join(root, ".husky", "pre-commit"), 0o755);
  }
} catch (error) {
  console.warn(`prepare: husky setup skipped (${error.message})`);
}
