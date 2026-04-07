/**
 * Throttler Middleware
 * Demonstrates: Throttling concept
 *
 * Unlike rate limiting (which rejects excess requests), throttling
 * delays/queues requests to smooth out traffic spikes.
 */

import { Request, Response, NextFunction } from "express";

interface ThrottleOptions {
  maxConcurrent: number; // Max concurrent requests
  queueSize: number; // Max queued requests
  processingTime: number; // Expected processing time in ms
  timeout: number; // Max time to wait in queue
}

const defaultOptions: ThrottleOptions = {
  maxConcurrent: 10,
  queueSize: 100,
  processingTime: 1000,
  timeout: 30000,
};

// In-memory tracking
const activeRequests = new Map<string, number>();
const requestQueues = new Map<string, Array<() => void>>();

/**
 * Token Bucket Throttler
 * Allows bursts up to bucket size, then limits to refill rate
 */
export class TokenBucketThrottler {
  private tokens: number;
  private lastRefill: number;

  constructor(
    private readonly bucketSize: number = 10,
    private readonly refillRate: number = 1, // tokens per second
    private readonly refillInterval: number = 1000,
  ) {
    this.tokens = bucketSize;
    this.lastRefill = Date.now();
  }

  async acquire(): Promise<boolean> {
    this.refill();

    if (this.tokens > 0) {
      this.tokens--;
      return true;
    }

    return false;
  }

  private refill(): void {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    const tokensToAdd =
      Math.floor(elapsed / this.refillInterval) * this.refillRate;

    if (tokensToAdd > 0) {
      this.tokens = Math.min(this.bucketSize, this.tokens + tokensToAdd);
      this.lastRefill = now;
    }
  }

  getAvailableTokens(): number {
    this.refill();
    return this.tokens;
  }
}

/**
 * Concurrency throttler - limits concurrent requests
 * Useful for protecting downstream services
 */
export function createConcurrencyThrottler(
  options: Partial<ThrottleOptions> = {},
) {
  const opts = { ...defaultOptions, ...options };

  return async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    const key = `throttle:${req.path}`;

    const current = activeRequests.get(key) ?? 0;

    if (current >= opts.maxConcurrent) {
      // Check queue
      const queue = requestQueues.get(key) ?? [];

      if (queue.length >= opts.queueSize) {
        res.status(503).json({
          error: "Service temporarily unavailable",
          message: "Too many requests in progress, please try again later",
        });
        return;
      }

      // Add to queue with timeout
      const queued = await new Promise<boolean>((resolve) => {
        const timeout = setTimeout(() => {
          const q = requestQueues.get(key);
          if (q) {
            const idx = q.indexOf(release);
            if (idx > -1) q.splice(idx, 1);
          }
          resolve(false);
        }, opts.timeout);

        const release = (): void => {
          clearTimeout(timeout);
          resolve(true);
        };

        queue.push(release);
        requestQueues.set(key, queue);
      });

      if (!queued) {
        res.status(503).json({
          error: "Request timeout",
          message: "Request waited too long in queue",
        });
        return;
      }
    }

    // Increment active count
    activeRequests.set(key, (activeRequests.get(key) ?? 0) + 1);

    // Cleanup on response finish
    res.on("finish", () => {
      const active = activeRequests.get(key) ?? 1;
      activeRequests.set(key, active - 1);

      // Release next queued request
      const queue = requestQueues.get(key);
      if (queue && queue.length > 0) {
        const release = queue.shift();
        if (release) release();
      }
    });

    next();
  };
}

/**
 * Create throttler middleware using token bucket
 */
export function createTokenBucketThrottler(
  keyGenerator: (req: Request) => string,
  bucketSize: number = 10,
  refillRate: number = 1,
) {
  const buckets = new Map<string, TokenBucketThrottler>();

  return async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    const key = keyGenerator(req);

    if (!buckets.has(key)) {
      buckets.set(key, new TokenBucketThrottler(bucketSize, refillRate));
    }

    const bucket = buckets.get(key)!;
    const allowed = await bucket.acquire();

    if (!allowed) {
      res.status(429).json({
        error: "Throttled",
        message: "Request rate exceeded, please slow down",
        availableIn: Math.ceil(1000 / refillRate),
      });
      return;
    }

    next();
  };
}
