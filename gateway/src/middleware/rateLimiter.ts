/**
 * Rate Limiter Middleware
 * Demonstrates: Rate Limiting concept
 *
 * Uses token bucket algorithm with Redis backend for distributed rate limiting
 */

import rateLimit from "express-rate-limit";
import RedisStore from "rate-limit-redis";
import { Redis } from "ioredis";
import { Request, Response, NextFunction } from "express";

// Redis client for distributed rate limiting
let redisClient: Redis | null = null;

export function initializeRedisForRateLimiting(client: Redis): void {
  redisClient = client;
}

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

  const baseConfig = {
    windowMs,
    max,
    message: { error: message, retryAfter: Math.ceil(windowMs / 1000) },
    standardHeaders: true, // Return rate limit info in headers
    legacyHeaders: false, // Disable X-RateLimit-* headers
    keyGenerator,
  };

  // Use Redis store for distributed environments
  if (redisClient) {
    return rateLimit({
      ...baseConfig,
      store: new RedisStore({
        sendCommand: (...args: string[]) =>
          redisClient!.call(args[0] as string, ...args.slice(1)) as any,
      }),
    });
  }

  // Fallback to memory store for development
  return rateLimit(baseConfig);
}

/**
 * Strict rate limiter for sensitive endpoints (login, register)
 * Prevents brute force attacks
 */
export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 attempts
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
 * Sliding window rate limiter using Redis
 * More accurate than fixed window for bursty traffic
 */
export async function slidingWindowRateLimit(
  key: string,
  windowMs: number,
  maxRequests: number,
): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {
  if (!redisClient) {
    return {
      allowed: true,
      remaining: maxRequests,
      resetAt: Date.now() + windowMs,
    };
  }

  const now = Date.now();
  const windowStart = now - windowMs;
  const redisKey = `ratelimit:sliding:${key}`;

  // Use Redis sorted set for sliding window
  const multi = redisClient.multi();

  // Remove old entries outside the window
  multi.zremrangebyscore(redisKey, 0, windowStart);

  // Count current entries in window
  multi.zcard(redisKey);

  // Add current request
  multi.zadd(redisKey, now, `${now}-${Math.random()}`);

  // Set expiry
  multi.expire(redisKey, Math.ceil(windowMs / 1000));

  const results = await multi.exec();
  const count = (results?.[1]?.[1] as number) ?? 0;

  return {
    allowed: count < maxRequests,
    remaining: Math.max(0, maxRequests - count - 1),
    resetAt: now + windowMs,
  };
}
