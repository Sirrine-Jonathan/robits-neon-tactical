// lint-staged: what the husky pre-commit hook runs, on staged
// files only, so commits stay fast and legacy files are adopted
// gradually (formatted/linted when next touched, not all at once).
//
// Bypass in an emergency: git commit --no-verify
// (or HUSKY=0 git commit ...). See docs/TESTING.md.
import path from "node:path";

const quote = (file) => JSON.stringify(file);

export default {
  "*.{ts,tsx,js,jsx,mjs,cjs}": ["eslint --fix", "prettier --write"],
  "*.{json,md,css,html,yml,yaml}": (files) => {
    // Never hand-format lockfiles (also keeps commits fast).
    const filtered = files.filter((file) => !/(package-lock\.json|deno\.lock)$/.test(file));
    return filtered.length ? `prettier --write ${filtered.map(quote).join(" ")}` : [];
  },
  // Fast unit tests for the changed areas only: vitest finds the
  // test files that import a staged src file (and runs a staged
  // test file itself). --passWithNoTests keeps commits of files
  // with no related tests from failing. Known pre-existing stale
  // failures are listed in docs/TESTING.md; if one blocks you and
  // it is unrelated to your change, commit with --no-verify and
  // say so in the PR.
  "src/**/*.{ts,tsx}": (files) => {
    const relative = files.map((file) => path.relative(process.cwd(), file));
    return `vitest related --run --passWithNoTests ${relative.map(quote).join(" ")}`;
  },
};
