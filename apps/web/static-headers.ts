import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { Plugin } from "vite";

import { SECURITY_HEADERS, contentSecurityPolicy } from "./src/lib/csp";
import type { CspEnv } from "./src/lib/csp";

const INLINE_SCRIPT = /<script(?<attrs>[^>]*)>(?<body>[\s\S]*?)<\/script>/gu;
const NONCE = /\snonce="[^"]*"/gu;
// Data blocks such as JSON-LD never run, so the CSP doesn't need them.
const DATA_BLOCK = /\stype="application\/ld\+json"/u;

/** VITE_* values set as `import.meta.env.X` defines (JSON strings). */
function defined(define: Record<string, unknown> | undefined): CspEnv {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(define ?? {})) {
    const name = key.replace(/^import\.meta\.env\./u, "");
    if (name !== key && name.startsWith("VITE_") && typeof value === "string") {
      try {
        const parsed: unknown = JSON.parse(value);
        if (typeof parsed === "string") {
          out[name] = parsed;
        }
      } catch {
        // Not a JSON string literal.
      }
    }
  }
  return out;
}

async function htmlFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return entry.name === "assets" ? [] : htmlFiles(full);
      }
      return entry.name.endsWith(".html") ? [full] : [];
    })
  );
  return nested.flat();
}

/** "/privacy" for privacy.html, "/" for index.html. */
function urlPath(root: string, file: string) {
  const relative = path.relative(root, file).replaceAll(path.sep, "/");
  const page = relative
    .replace(/(?:^|\/)index\.html$/u, "")
    .replace(/\.html$/u, "");
  return `/${page}`;
}

/**
 * Strips the build-time nonce from one prerendered page and returns its
 * `_headers` rule, with a CSP that allows exactly its inline scripts.
 */
async function pageRule(root: string, file: string, env: CspEnv) {
  const source = await readFile(file, "utf-8");
  const html = source.replaceAll(NONCE, "");
  const hashes = new Set<string>();
  for (const match of html.matchAll(INLINE_SCRIPT)) {
    const body = match.groups?.body ?? "";
    if (body.length > 0 && !DATA_BLOCK.test(match.groups?.attrs ?? "")) {
      const digest = createHash("sha256").update(body).digest("base64");
      hashes.add(`'sha256-${digest}'`);
    }
  }
  await writeFile(file, html);
  const headers = {
    ...SECURITY_HEADERS,
    "Content-Security-Policy": contentSecurityPolicy([...hashes], env),
  };
  return [
    urlPath(root, file),
    ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`),
  ].join("\n");
}

/**
 * Prerendered pages are served as static assets, without the Worker, so
 * they can't get a per-request nonce. After the prerender this strips the
 * nonce baked in at build time, hashes each inline script, and writes a
 * Cloudflare `_headers` file giving each page a hash-based CSP plus the
 * same security headers the Worker sends.
 */
export function staticPageHeaders(env: CspEnv): Plugin {
  return {
    apply: "build",
    buildApp: {
      async handler(builder) {
        const client = builder.environments.client?.config.build.outDir;
        if (!client) {
          return;
        }
        const root = path.resolve(builder.config.root, client);
        // Alchemy's deploy passes VITE_* values as `define`s.
        const resolved: CspEnv = {
          ...env,
          ...builder.config.env,
          ...defined(builder.config.define),
        };
        const files = await htmlFiles(root);
        const rules = await Promise.all(
          files.map((file) => pageRule(root, file, resolved))
        );
        if (rules.length > 0) {
          await writeFile(
            path.join(root, "_headers"),
            `${rules.join("\n\n")}\n`
          );
        }
      },
      order: "post",
    },
    // After TanStack's own post-build hook, which runs the prerender.
    enforce: "post",
    name: "rooted-ru:static-page-headers",
  };
}
