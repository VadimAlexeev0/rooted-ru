import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { defineConfig, mergeConfig } from "vitest/config";
import type { Reporter } from "vitest/node";

import base from "./vitest.config";

// `pnpm test:lifecycle`: the four 90-day learner lives in
// test/lifecycle/*.lifecycle.ts. Each prints its day-by-day report as one
// marked console line, which this reporter saves to .scratch/lifecycle.

const REPORT_MARK = "LIFECYCLE_REPORT ";
const REPORT_DIR = path.join(import.meta.dirname, "../../.scratch/lifecycle");

const lifecycleReports: Reporter = {
  onUserConsoleLog(log) {
    if (!log.content.startsWith(REPORT_MARK)) {
      return;
    }
    const { markdown, name } = JSON.parse(
      log.content.slice(REPORT_MARK.length)
    ) as { markdown: string; name: string };
    mkdirSync(REPORT_DIR, { recursive: true });
    const file = path.join(REPORT_DIR, `${name}.md`);
    writeFileSync(file, markdown);
    process.stdout.write(`\nLifecycle report: ${file}\n`);
  },
};

export default mergeConfig(
  base,
  defineConfig({
    test: {
      include: ["test/lifecycle/**/*.lifecycle.ts"],
      reporters: ["default", lifecycleReports],
      testTimeout: 1_200_000,
    },
  })
);
