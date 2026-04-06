import Redis from "ioredis";

// Probabilistic Early Recomputation (PER) Algorithm Implementation
// Prevents cache stampede by probabilistically refreshing cache before expiry

export class CacheService {
  private redis: Redis;

  // Beta factor determines how early the recomputation can happen
  // Higher beta = recomputation happens earlier
  private readonly BETA = 1.0;

  constructor() {
    const host = process.env.REDIS_HOST ?? "localhost";
    const port = parseInt(process.env.REDIS_PORT ?? "6379", 10);
    this.redis = new Redis({ host, port });

    this.redis.on("error", (err) => {
      console.error("[CacheService] Redis error:", err);
    });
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
    computeFn: () => Promise<T>
  ): Promise<T> {
    const cachedData = await this.redis.get(key);

    if (cachedData) {
      try {
        const parsed = JSON.parse(cachedData);
        // structure: { value: T, delta: number, expiry: number }
        const { value, delta, expiry } = parsed;

        const now = Date.now();
        const ttlMs = ttlSeconds * 1000;
        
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
          this.recomputeAndCache(key, ttlSeconds, computeFn).catch(err => {
            console.error(`[CacheService] Background recompute failed for ${key}:`, err);
          });
        }

        return value as T;
      } catch (err) {
        console.error(`[CacheService] Failed to parse cached data for key: ${key}`, err);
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
    computeFn: () => Promise<T>
  ): Promise<T> {
    const start = Date.now();
    
    // Execute the heavy computation
    const value = await computeFn();
    
    const end = Date.now();
    const delta = end - start; // Time taken to compute
    const expiry = Date.now() + (ttlSeconds * 1000);

    const payload = {
      value,
      delta,
      expiry
    };

    // Store in redis with exact TTL
    await this.redis.set(key, JSON.stringify(payload), "EX", ttlSeconds);
    
    return value;
  }

  async invalidate(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async invalidatePattern(pattern: string): Promise<void> {
    // Note: In production, avoid heavy keys usage. Using scan is better.
    let cursor = "0";
    do {
      const [newCursor, keys] = await this.redis.scan(
        cursor,
        "MATCH",
        pattern,
        "COUNT",
        100
      );
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
      cursor = newCursor;
    } while (cursor !== "0");
  }
}

// Export a singleton instance
export const cacheService = new CacheService();
