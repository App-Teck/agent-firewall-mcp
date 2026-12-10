import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * One lint configuration for the whole workspace. `pnpm lint` at the root
 * lints everything; `pnpm lint` inside a workspace lints just that workspace
 * with these same rules.
 */
export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/coverage/**",
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.strict,

  {
    languageOptions: { globals: globals.node },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      eqeqeq: ["error", "always"],
      // This codebase is class-based by convention , so
      // stateless helpers are static classes rather than loose functions.
      "@typescript-eslint/no-extraneous-class": ["error", { allowStaticOnly: true }],
      "no-console": ["error", { allow: ["error", "log"] }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
    },
  },

  // Type-aware rules for application and test source. These catch the bugs
  // that matter most here: a promise that is never awaited can skip a
  // fail-closed check entirely.
  {
    files: ["**/src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/require-await": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "separate-type-imports" },
      ],
      "@typescript-eslint/consistent-type-exports": "error",
      "@typescript-eslint/only-throw-error": "error",
      "@typescript-eslint/prefer-promise-reject-errors": "error",
    },
  },

  // Tests reject with arbitrary values on purpose, to prove the code under
  // test fails closed on them.
  {
    files: ["**/*.test.ts", "**/*.test-util.ts"],
    rules: {
      "@typescript-eslint/prefer-promise-reject-errors": "off",
      "@typescript-eslint/only-throw-error": "off",
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },

  // The landing page script runs in the browser as a classic script.
  {
    files: ["web/**/*.js"],
    languageOptions: { globals: globals.browser, sourceType: "script" },
  },
);
