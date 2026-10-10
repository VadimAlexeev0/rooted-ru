/**
 * Parses a comma-separated origin allow-list such as
 * `"https://rootedrussian.com, exp://"` into trimmed, de-duplicated entries.
 */
export function parseOrigins(value: string): string[] {
  const origins = value
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  return [...new Set(origins)];
}
