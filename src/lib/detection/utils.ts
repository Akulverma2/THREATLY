import crypto from "crypto";

/**
 * Normalizes a URL for consistent caching and comparison.
 *
 * Preservation rules (critical for cache correctness):
 * - Path case is preserved (case-sensitive paths).
 * - Query parameter order is preserved (reordering can invalidate signed URLs).
 * - Duplicate query parameters are preserved.
 * - Meaningful ports are preserved (non-standard only; default 80/443 omitted).
 * - Hash/fragment is ignored for caching purposes.
 * - Protocol is defaulted to http:// when missing.
 */
export function normalizeUrl(input: string): string {
  if (!input) return "";

  let u = input.trim();

  // Ensure protocol
  if (!/^https?:\/\//i.test(u)) {
    u = "http://" + u;
  }

  try {
    const url = new URL(u);

    // Build normalized URL preserving path case and query order/duplicates.
    let normalized = url.protocol + "//" + url.hostname;

    // Preserve meaningful ports (omit only default ports 80/443).
    if (url.port && !((url.protocol === "http:" && url.port === "80") || (url.protocol === "https:" && url.port === "443"))) {
      normalized += ":" + url.port;
    }

    // Preserve path exactly as-is (case-sensitive); keep trailing slash intact.
    normalized += url.pathname;

    // Preserve query string exactly as it appears (order + duplicates).
    if (url.search) {
      normalized += url.search;
    }

    // Ignore hash/fragment for caching.

    return normalized;
  } catch {
    // Fallback for invalid URLs: just trim and lowercase.
    return u.toLowerCase();
  }
}

/**
 * Generates a stable SHA-256 hash for a string.
 */
export function sha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

/**
 * Generates a cache key for a scan input.
 * Includes engine version to ensure cache invalidation on logic changes.
 */
export function getCacheKey(type: string, input: string, version: string): string {
  const normalized = type === "URL" ? normalizeUrl(input) : input.trim();
  return sha256(`${type}:${version}:${normalized}`);
}
