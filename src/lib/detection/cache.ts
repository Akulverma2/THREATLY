import { prisma } from "@/lib/prisma";
import { DETECTION_ENGINE_VERSION, DetectionResult } from "@/lib/detection/base";
import { sha256, normalizeUrl } from "@/lib/detection/utils";

/**
 * Cache entry shape stored in ThreatIntelCache.
 */
interface CacheEntry {
  key: string;
  value: string;
  expiresAt: Date;
}

/**
 * Default TTL for cached detection results: 24 hours.
 */
export const DEFAULT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * DetectionCache wraps ThreatIntelCache with TTL expiration,
 * in-flight deduplication (Promise-based locking), and
 * detection-engine-versioned cache keys.
 *
 * Design constraints:
 * - No Redis or external dependencies.
 * - Never cache transient failures as successful results.
 * - Cache keys are scoped to the detection engine version so a
 *   engine upgrade invalidates stale cache entries.
 * - Cross-user isolation: cache keys do NOT include user id
 *   by design — cached threat-intel verdicts are generic to the
 *   input itself, not to a user. The user association is recorded
 *   separately on the Scan record.
 */
export class DetectionCache {
  private readonly ttlMs: number;
  // In-flight dedup map: key -> Promise<DetectionResult | null>
  private readonly inflight = new Map<string, Promise<DetectionResult | null>>();

  constructor(ttlMs: number = DEFAULT_CACHE_TTL_MS) {
    this.ttlMs = ttlMs;
  }

  /**
   * Compute a versioned cache key from a scan type and raw input.
   * URL inputs are normalized before hashing for consistency.
   */
  public static keyFor(type: string, input: string, version: string = DETECTION_ENGINE_VERSION): string {
    const normalized = type === "URL" ? normalizeUrl(input) : input.trim();
    return sha256(`${type}:${version}:${normalized}`);
  }

  /**
   * Look up a cached detection result by key.
   * Returns null if not found or expired.
   */
  public async get(key: string): Promise<DetectionResult | null> {
    try {
      const row = await prisma.threatIntelCache.findUnique({
        where: { key },
        select: { value: true, expiresAt: true },
      });
      if (!row) return null;

      // Expired?
      if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
        // Best-effort async cleanup
        void this.delete(key);
        return null;
      }

      try {
        return JSON.parse(row.value) as DetectionResult;
      } catch {
        // Corrupt cache entry — delete and miss
        void this.delete(key);
        return null;
      }
    } catch {
      // DB unavailable — degrade gracefully, return null (cache miss)
      return null;
    }
  }

  /**
   * Store a detection result in the cache with TTL.
   * Only successful results should be cached; callers must not pass
   * results derived from transient failures.
   */
  public async set(key: string, value: DetectionResult): Promise<void> {
    const expiresAt = new Date(Date.now() + this.ttlMs);
    try {
      await prisma.threatIntelCache.upsert({
        where: { key },
        update: { value: JSON.stringify(value), expiresAt },
        create: { key, value: JSON.stringify(value), expiresAt },
      });
    } catch {
      // Swallow cache-write errors — cache is a performance optimization,
      // not a correctness requirement.
    }
  }

  /**
   * Delete a cache entry by key.
   */
  public async delete(key: string): Promise<void> {
    try {
      await prisma.threatIntelCache.delete({ where: { key } }).catch(() => {});
    } catch {
      // Ignore delete errors
    }
  }

  /**
   * Wrap an async detection function with cache + in-flight deduplication.
   *
   * If a request for the same key is already in flight, all callers
   * wait for the same promise instead of launching duplicate analysis.
   * Once the first promise resolves, the result is cached and subsequent
   * callers read from cache.
   *
   * Transient failures are NOT cached — the inflight entry is removed
   * so the next caller retries fresh.
   */
  public async wrap<T extends DetectionResult>(
    type: string,
    input: string,
    fn: () => Promise<T>
  ): Promise<T> {
    const key = DetectionCache.keyFor(type, input);

    // Fast path: check cache first
    const cached = await this.get(key);
    if (cached) {
      return cached as T;
    }

    // In-flight dedup: if already computing this key, wait for it
    const inFlight = this.inflight.get(key);
    if (inFlight) {
      const result = await inFlight;
      if (result) return result as T;
      // If the in-flight call returned null/falsy, fall through and retry
    }

    // Mark as in-flight
    const promise = (async () => {
      try {
        const result = await fn();
        // Only cache successful results (non-error, real detection output)
        await this.set(key, result);
        return result;
      } finally {
        // Always remove from inflight map so future calls can retry
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, promise);
    return promise;
  }

  /**
   * Evict all expired cache entries. Intended to be called periodically
   * (e.g., via a cron job or on-demand admin action).
   */
  public async evictExpired(): Promise<number> {
    try {
      const result = await prisma.threatIntelCache.deleteMany({
        where: { expiresAt: { lte: new Date() } },
      });
      return result.count;
    } catch {
      return 0;
    }
  }
}
