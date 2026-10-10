import { defineConfig } from "drizzle-kit";

// Only `drizzle-kit generate` is used. Alchemy's D1 resource applies the
// migrations directory on deploy, so there is no push or migrate step here.
export default defineConfig({
  dialect: "sqlite",
  out: "./src/migrations",
  schema: "./src/schema/index.ts",
});
