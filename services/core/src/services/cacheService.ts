// Simple Upstash REST client - more reliable than Redis protocol
// Uses HTTPS instead of TCP port 6379

const UPSTASH_REST_URL = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_REST_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

class UpstashRedis {
  private url: string;
  private token: string;

  constructor(url: string, token: string) {
    this.url = url;
    this.token = token;
  }

  private async command(...args: (string | number)[]): Promise<unknown> {
    const response = await fetch(`${this.url}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    });
    const data = (await response.json()) as { error?: string; result: unknown };
    if (data.error) throw new Error(data.error);
    return data.result;
  }

  async get(key: string): Promise<string | null> {
    return this.command("GET", key) as Promise<string | null>;
  }

  async set(
    key: string,
    value: string,
    ...args: (string | number)[]
  ): Promise<string> {
    return this.command("SET", key, value, ...args) as Promise<string>;
  }

  async del(...keys: string[]): Promise<number> {
    return this.command("DEL", ...keys) as Promise<number>;
  }

  async scan(
    cursor: string,
    ...args: (string | number)[]
  ): Promise<[string, string[]]> {
    const result = (await this.command("SCAN", cursor, ...args)) as [
      string | number,
      string[],
    ];
    return [result[0].toString(), result[1]];
  }

  on(_event: string, _callback: (...args: unknown[]) => void): void {
    // No-op for compatibility
  }
}

// Probabilistic Early Recomputation (PER) Algorithm Implementation
// Prevents cache stampede by probabilistically refreshing cache before expiry

export class CacheService {
  private redis: UpstashRedis | null = null;
  private enabled: boolean = false;

  // Beta factor determines how early the recomputation can happen
  private readonly BETA = 1.0;

  constructor() {
    if (UPSTASH_REST_URL && UPSTASH_REST_TOKEN) {
      this.redis = new UpstashRedis(UPSTASH_REST_URL, UPSTASH_REST_TOKEN);
      this.enabled = true;
      console.log("[CacheService] Using Upstash REST API");
    } else {
      console.warn("[CacheService] Upstash not configured, caching disabled");
    }
  }

  /**
   * Fetch data from cache, or compute it if missing or probabilistically expiring
   * @param key Cache key
   * @param ttlSeconds How long the item should be cached entirely
   * @param computeFn Function to compute the data if cache miss/refresh occurs
   */
  async fetchWithPER<T>(
    key: string,
    ttlSeconds: number,
    computeFn: () => Promise<T>,
  ): Promise<T> {
    // If caching is disabled, just compute
    if (!this.enabled || !this.redis) {
      return computeFn();
    }

    const cachedData = await this.redis.get(key);

    if (cachedData) {
      try {
        const parsed = JSON.parse(cachedData);
        // structure: { value: T, delta: number, expiry: number }
        const { value, delta, expiry } = parsed;

        const now = Date.now();

        // Gap is how much time is left before actual expiration
        const remainingLife = expiry - now;

        // Probabilistic Early Recomputation logic
        // Formula: remainingLife <= -delta * beta * log(random())
        // Since Math.random() is between 0 and 1, log(random) is negative.
        // Therefore, -delta * beta * log(random) gives a positive threshold.
        const threshold = -delta * this.BETA * Math.log(Math.random());

        // If the remaining life of the cache is less than the probabilistic threshold,
        // we "early-refresh" the cache in the background.
        if (remainingLife <= threshold) {
          console.log(`[CacheService] PER Triggered for key: ${key}`);
          // Recompute in background, do not await to avoid blocking the current request
          this.recomputeAndCache(key, ttlSeconds, computeFn).catch((err) => {
            console.error(
              `[CacheService] Background recompute failed for ${key}:`,
              err,
            );
          });
        }

        return value as T;
      } catch (err) {
        console.error(
          `[CacheService] Failed to parse cached data for key: ${key}`,
          err,
        );
        // Fallthrough to compute if parse fails
      }
    }

    // Cache Miss (or parse failure): Synchronous compute
    console.log(`[CacheService] Cache miss for key: ${key}`);
    return this.recomputeAndCache(key, ttlSeconds, computeFn);
  }

  private async recomputeAndCache<T>(
    key: string,
    ttlSeconds: number,
    computeFn: () => Promise<T>,
  ): Promise<T> {
    const start = Date.now();

    // Execute the heavy computation
    const value = await computeFn();

    if (!this.redis) return value;

    const end = Date.now();
    const delta = end - start; // Time taken to compute
    const expiry = Date.now() + ttlSeconds * 1000;

    const payload = {
      value,
      delta,
      expiry,
    };

    // Store in redis with exact TTL
    await this.redis.set(key, JSON.stringify(payload), "EX", ttlSeconds);

    return value;
  }

  async invalidate(key: string): Promise<void> {
    if (!this.redis) return;
    await this.redis.del(key);
  }

  async invalidatePattern(pattern: string): Promise<void> {
    if (!this.redis) return;

    // Collect all keys first, then delete in one batch
    // This reduces round-trips with Upstash REST API
    let cursor = "0";
    const allKeys: string[] = [];

    do {
      const [newCursor, keys] = await this.redis.scan(
        cursor,
        "MATCH",
        pattern,
        "COUNT",
        100,
      );
      allKeys.push(...keys);
      cursor = newCursor;
    } while (cursor !== "0");

    // Delete all keys in a single call
    if (allKeys.length > 0) {
      await this.redis.del(...allKeys);
    }
  }
}

// Export a singleton instance
export const cacheService = new CacheService();
