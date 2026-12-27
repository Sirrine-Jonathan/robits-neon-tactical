// ESLint flat config. Deliberately not overly strict: rules that
// catch real bugs are errors, style/quality rules that the
// existing codebase does not yet fully satisfy are warnings, so
// `npm run lint` passes today and the warning count can be driven
// down gradually. See docs/TESTING.md.
import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      "coverage",
      "node_modules",
      "playwright-report",
      "test-results",
      "netlify/functions-build",
      "drizzle",
      "public",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      // Real-bug rules stay errors.
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      // The React Compiler rules in eslint-plugin-react-hooks v7's
      // recommended set are off: this codebase does not use the
      // React Compiler, they flag 39 pre-existing patterns, and
      // they make a full lint run take minutes. Revisit if the
      // compiler is adopted.
      "react-hooks/static-components": "off",
      "react-hooks/use-memo": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/incompatible-library": "off",
      "react-hooks/immutability": "off",
      "react-hooks/globals": "off",
      "react-hooks/refs": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/error-boundaries": "off",
      "react-hooks/purity": "off",
      "react-hooks/set-state-in-render": "off",
      "react-hooks/unsupported-syntax": "off",
      "react-hooks/config": "off",
      "react-hooks/gating": "off",
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      // Existing-code reality: warn, do not block.
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/no-empty-object-type": "warn",
      "@typescript-eslint/no-require-imports": "warn",
      "no-empty": "warn",
      "no-constant-condition": ["warn", { checkLoops: false }],
      "no-useless-assignment": "warn",
      "preserve-caught-error": "warn",
      "@typescript-eslint/ban-ts-comment": "warn",
      "prefer-const": "warn",
    },
  },
  {
    files: ["**/*.{js,jsx,mjs,cjs}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      "no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      // typescript-eslint's recommended set also applies to plain
      // JS files; the base rule above is the one we want there.
      "@typescript-eslint/no-unused-vars": "off",
      "no-empty": "warn",
      "prefer-const": "warn",
    },
  },
  {
    // Browser extension scripts run in the extension context.
    files: ["extension/**/*.js"],
    languageOptions: {
      globals: { chrome: "readonly" },
    },
  },
  {
    // Tests and test setup may use any/fixtures freely.
    files: ["**/*.test.{ts,tsx}", "src/test-setup.ts", "src/mocks/**", "tests/**"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "react-refresh/only-export-components": "off",
    },
  },
);
