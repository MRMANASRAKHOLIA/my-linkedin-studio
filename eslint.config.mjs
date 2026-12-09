import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Underscore-prefixed names are deliberate omissions (destructuring
      // to drop keys, interface-mandated no-op signatures).
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
        },
      ],
      // The codebase types JSON API boundaries loosely on purpose; tsc
      // --noEmit still type-checks everything. Kept visible as a warning.
      "@typescript-eslint/no-explicit-any": "warn",
      // React Compiler is NOT enabled in this app (next.config has no
      // reactCompiler option), so these compiler-constraint rules are
      // advisory only. The flagged patterns are intentional and correct
      // without the compiler: mount guards that setState once (hydration
      // safety for dates/theme), setState inside event subscriptions, and
      // IST wall-clock math during render (identical on server and client
      // by design). Downgraded to warnings to keep real issues visible.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
    },
  },
  // The test harness patches Node's module resolver (CJS require) before
  // any app code loads — require() is the point, not a mistake.
  {
    files: ["tests/helpers/*.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
