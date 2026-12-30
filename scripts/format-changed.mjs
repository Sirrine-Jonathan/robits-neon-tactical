// Format (or check) only the files changed in the working tree,
// or, when a base ref is given, the files changed since that ref.
//
//   npm run format                 # write formatting for changed files
//   npm run format:check           # check changed files, fail if unformatted
//   npm run format:check -- dev    # check files changed vs the dev branch
//
// This is the gradual-adoption path (docs/TESTING.md): the repo is
// not reformatted in one giant commit. Files get formatted when
// they are next touched (the pre-commit hook does this for staged
// files), and untouched legacy files are not checked. To format a
// specific file on demand: npx prettier --write <path>.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv[2] === "--check" ? "--check" : "--write";
const base = process.argv.slice(2).find((arg) => !arg.startsWith("--"));

const FORMATTABLE = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|css|html|yml|yaml)$/;
const NEVER_FORMAT = new Set(["package-lock.json", "deno.lock"]);

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

let changed;
if (base) {
  // Files changed on this branch relative to the merge base, plus
  // anything still uncommitted, so a PR can be checked end to end.
  const mergeBase = git(["merge-base", base, "HEAD"])[0];
  changed = [
    ...git(["diff", "--name-only", "--diff-filter=ACMRT", mergeBase, "HEAD"]),
    ...git(["diff", "--name-only", "--diff-filter=ACMRT", "HEAD"]),
    ...git(["ls-files", "--others", "--exclude-standard"]),
  ];
} else {
  changed = [
    ...git(["diff", "--name-only", "--diff-filter=ACMRT", "HEAD"]),
    ...git(["ls-files", "--others", "--exclude-standard"]),
  ];
}

const files = [...new Set(changed)].filter(
  (file) =>
    FORMATTABLE.test(file) &&
    !NEVER_FORMAT.has(path.basename(file)) &&
    existsSync(path.join(root, file)),
);

if (files.length === 0) {
  console.log("format: no changed formattable files; nothing to do.");
  process.exit(0);
}

console.log(`format: prettier ${mode} on ${files.length} changed file(s):`);
for (const file of files) console.log(`  ${file}`);

try {
  execFileSync("npx", ["prettier", mode, ...files], { cwd: root, stdio: "inherit" });
} catch {
  // Prettier already printed which files differ (check mode).
  process.exit(1);
}
