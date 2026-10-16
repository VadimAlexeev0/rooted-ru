// Makes an existing account an admin (plan §6: the admin bootstrap is a CLI
// script, never a credential in the repo). Sign up in the app first, then:
//
//   pnpm --filter @rooted-ru/seed make-admin --database <name-prefix> --email <email>
//
// Needs CLOUDFLARE_ACCOUNT_ID, and CLOUDFLARE_API_TOKEN or a wrangler login.

import { parseArgs } from "node:util";

import { findDatabase, run } from "./d1";

const { values } = parseArgs({
  options: {
    database: { type: "string" },
    email: { type: "string" },
    revoke: { default: false, type: "boolean" },
  },
});
if (!(values.database && values.email)) {
  throw new Error("pass --database <name-prefix> and --email <email>");
}

const database = await findDatabase(values.database);
const [result] = await run(
  database,
  "UPDATE user SET role = ?, updated_at = ? WHERE email = ? AND is_anonymous = 0",
  [values.revoke ? "user" : "admin", Date.now(), values.email.toLowerCase()]
);
if (!result?.meta.changes) {
  throw new Error(`no signed-up account with the email ${values.email}`);
}
console.error(
  `${values.email} is ${values.revoke ? "no longer an admin" : "now an admin"}`
);
