/**
 * Rate Limiter Middleware
 * Demonstrates: Rate Limiting concept
 *
 * Uses token bucket algorithm with in-memory store for rate limiting
 */

import rateLimit from "express-rate-limit";
import { Request, Response, NextFunction } from "express";

/**
 * Standard rate limiter - applies to all routes
 * Demonstrates basic rate limiting with configurable windows
 */
export function createRateLimiter(options: {
  windowMs?: number;
  max?: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
}) {
  const {
    windowMs = 15 * 60 * 1000, // 15 minutes default
    max = 100, // 100 requests per window
    message = "Too many requests, please try again later.",
    keyGenerator = (req: Request) => req.ip ?? "unknown",
  } = options;

  return rateLimit({
    windowMs,
    max,
    message: { error: message, retryAfter: Math.ceil(windowMs / 1000) },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator,
  });
}

/**
 * Strict rate limiter for sensitive endpoints (login, register)
 * Prevents brute force attacks
 */
export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // 20 attempts (more lenient for development)
  message:
    "Too many authentication attempts, please try again after 15 minutes.",
});

/**
 * API rate limiter with user-specific limits
 * Different limits for authenticated vs anonymous users
 */
export function createUserAwareRateLimiter() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const userId = (req as Request & { user?: { id: string } }).user?.id;

    // Authenticated users get higher limits
    const limiter = createRateLimiter({
      max: userId ? 1000 : 100,
      keyGenerator: () => userId ?? req.ip ?? "unknown",
    });

    limiter(req, res, next);
  };
}

/**
 * Sliding window rate limiter (in-memory)
 * More accurate than fixed window for bursty traffic
 */
const slidingWindowStore = new Map<
  string,
  { timestamps: number[]; windowMs: number }
>();

export async function slidingWindowRateLimit(
  key: string,
  windowMs: number,
  maxRequests: number,
): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {
  const now = Date.now();
  const windowStart = now - windowMs;
  const redisKey = `ratelimit:sliding:${key}`;

  let entry = slidingWindowStore.get(redisKey);
  if (!entry) {
    entry = { timestamps: [], windowMs };
    slidingWindowStore.set(redisKey, entry);
  }

  // Remove old entries outside the window
  entry.timestamps = entry.timestamps.filter((t) => t > windowStart);

  const count = entry.timestamps.length;

  if (count < maxRequests) {
    entry.timestamps.push(now);
    return {
      allowed: true,
      remaining: maxRequests - count - 1,
      resetAt: now + windowMs,
    };
  }

  return {
    allowed: false,
    remaining: 0,
    resetAt: (entry.timestamps[0] ?? now) + windowMs,
  };
}

// Cleanup old entries periodically with non-blocking iteration
function cleanupSlidingWindowStore(): void {
  const now = Date.now();
  const entries = Array.from(slidingWindowStore.entries());
  let index = 0;

  function processChunk(): void {
    const chunkSize = 100; // Process 100 entries per tick
    const end = Math.min(index + chunkSize, entries.length);

    while (index < end) {
      const entry = entries[index];
      if (entry) {
        const [key, entryData] = entry;
        entryData.timestamps = entryData.timestamps.filter(
          (t) => t > now - entryData.windowMs,
        );
        if (entryData.timestamps.length === 0) {
          slidingWindowStore.delete(key);
        }
      }
      index++;
    }

    // Continue processing if more entries remain
    if (index < entries.length) {
      setImmediate(processChunk);
    }
  }

  processChunk();
}

setInterval(cleanupSlidingWindowStore, 60000);
