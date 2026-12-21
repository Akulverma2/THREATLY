import { describe, test, expect } from "vitest";
import { normalizeUrl, sha256, getCacheKey } from "@/lib/detection/utils";

describe("URL Normalization", () => {
  test("preserves case-sensitive URL paths", () => {
    const a = normalizeUrl("https://example.com/Path/To/File");
    const b = normalizeUrl("https://example.com/path/to/file");
    expect(a).not.toBe(b);
    expect(a).toBe("https://example.com/Path/To/File");
    expect(b).toBe("https://example.com/path/to/file");
  });

  test("preserves trailing slash on paths", () => {
    const withSlash = normalizeUrl("https://example.com/path/");
    const withoutSlash = normalizeUrl("https://example.com/path");
    expect(withSlash).not.toBe(withoutSlash);
    expect(withSlash).toBe("https://example.com/path/");
    expect(withoutSlash).toBe("https://example.com/path");
  });

  test("preserves query parameter order (does not sort)", () => {
    const original = "https://example.com/page?b=2&a=1&c=3";
    expect(normalizeUrl(original)).toBe(original);
  });

  test("preserves duplicate query parameters", () => {
    const original = "https://example.com/page?id=1&id=2&id=3";
    expect(normalizeUrl(original)).toBe(original);
  });

  test("preserves meaningful ports", () => {
    expect(normalizeUrl("https://example.com:8080/path")).toBe("https://example.com:8080/path");
    expect(normalizeUrl("http://example.com:8080/path")).toBe("http://example.com:8080/path");
  });

  test("omits default ports (80 for http, 443 for https)", () => {
    expect(normalizeUrl("https://example.com:443/path")).toBe("https://example.com/path");
    expect(normalizeUrl("http://example.com:80/path")).toBe("http://example.com/path");
  });

  test("defaults missing protocol to http", () => {
    expect(normalizeUrl("example.com/path")).toBe("http://example.com/path");
  });

  test("ignores hash/fragment for caching", () => {
    const withHash = normalizeUrl("https://example.com/page#section");
    const withoutHash = normalizeUrl("https://example.com/page");
    expect(withHash).toBe(withoutHash);
  });

  test("different destinations produce different normalized URLs and cache keys", () => {
    const urls = [
      "https://example.com/path?a=1&b=2",
      "https://example.com/path?b=2&a=1",
      "https://example.com/Path",
      "https://example.com/path/",
      "https://example.com:8080/path",
      "https://example.com/path#section",
    ];

    const normalized = urls.map(u => normalizeUrl(u));
    expect(new Set(normalized).size).toBe(normalized.length);

    const cacheKeys = urls.map(u => getCacheKey("URL", u, "1.0.0"));
    expect(new Set(cacheKeys).size).toBe(cacheKeys.length);
  });

  test("cache key is stable (SHA-256 hex)", () => {
    const key = getCacheKey("URL", "https://example.com/path", "1.0.0");
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).toBe(getCacheKey("URL", "https://example.com/path", "1.0.0"));
  });

  test("different engine versions invalidate cache keys", () => {
    const v1 = getCacheKey("URL", "https://example.com/path", "1.0.0");
    const v2 = getCacheKey("URL", "https://example.com/path", "2.0.0");
    expect(v1).not.toBe(v2);
  });
});

describe("SHA-256 Hashing", () => {
  test("produces deterministic output", () => {
    expect(sha256("test")).toBe(sha256("test"));
  });

  test("produces different output for different inputs", () => {
    expect(sha256("test")).not.toBe(sha256("different"));
  });
});
