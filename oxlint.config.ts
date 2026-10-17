import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";
import react from "ultracite/oxlint/react";
import tanstack from "ultracite/oxlint/tanstack";

export default defineConfig({
  extends: [core, react, tanstack],
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    "packages/db/src/migrations/**",
    // Hand-run QA scripts against a stage (scripts/qa/README.md).
    "scripts/qa/**",
  ],
  overrides: [
    {
      // Metro and Babel only load CommonJS config files, and Metro can't
      // combine blockList patterns that carry the `u` flag.
      files: ["apps/native/*.config.js"],
      rules: {
        "node/global-require": "off",
        "require-unicode-regexp": "off",
        "unicorn/prefer-module": "off",
      },
    },
    {
      // shadcn primitives: the label gets its control from the caller.
      files: ["packages/ui/src/components/**"],
      rules: {
        "jsx-a11y/label-has-associated-control": "off",
      },
    },
  ],
  rules: {
    // shadcn, TanStack and Expo all generate `function` declarations. Enforcing
    // arrow functions would mean rewriting every generated file.
    "func-style": "off",
    "react/function-component-definition": "off",
  },
});
