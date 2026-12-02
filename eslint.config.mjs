// ESLint for the whole repository: `npm run lint` from the root.
// Deliberately small: JavaScript's recommended rules plus the two React hook rules
// that catch real bugs (hooks called conditionally, effects with missing inputs).
import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

const unusedVariables = ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }];

export default [
  { ignores: ["**/node_modules/**", "**/dist/**", "**/dist-demo/**", "**/coverage/**"] },
  js.configs.recommended,
  {
    files: ["frontend/**/*.{js,jsx}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: {
        ...globals.browser,
        // Compile-time constant from vite.config.js (true only for sample-data builds).
        __PC_MOCK__: "readonly",
      },
    },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "no-unused-vars": unusedVariables,
    },
  },
  {
    // Node code: the API, its scripts and tests, the Vite config and the frontend's node:test files.
    files: ["backend/**/*.js", "frontend/vite.config.js", "frontend/test/**/*.js", "frontend/src/**/*.test.js", "*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.node },
    },
    rules: {
      "no-unused-vars": unusedVariables,
    },
  },
];
