/**
 * Retry utility with exponential backoff
 * Demonstrates: Livelock prevention through backoff strategies
 */

export interface RetryOptions {
  maxRetries: number;
  baseDelay: number; // Initial delay in ms
  maxDelay: number; // Maximum delay cap in ms
  backoffMultiplier: number; // Multiplier for exponential backoff
  jitter: boolean; // Add randomness to prevent thundering herd
  retryableErrors?: string[]; // Error names/codes to retry
}

export const defaultRetryOptions: RetryOptions = {
  maxRetries: 3,
  baseDelay: 100,
  maxDelay: 10000,
  backoffMultiplier: 2,
  jitter: true,
};

/**
 * Calculate delay with exponential backoff and optional jitter
 * Jitter helps prevent livelock by desynchronizing retry attempts
 */
export function calculateBackoffDelay(
  attempt: number,
  options: RetryOptions,
): number {
  // Exponential backoff: baseDelay * (multiplier ^ attempt)
  let delay = options.baseDelay * Math.pow(options.backoffMultiplier, attempt);

  // Cap at max delay
  delay = Math.min(delay, options.maxDelay);

  // Add jitter (±25% randomness) to prevent synchronized retries (livelock)
  if (options.jitter) {
    const jitterRange = delay * 0.25;
    delay = delay + (Math.random() * jitterRange * 2 - jitterRange);
  }

  return Math.floor(delay);
}

/**
 * Retry wrapper with exponential backoff
 * Prevents livelock by:
 * 1. Exponentially increasing delays between retries
 * 2. Adding jitter to desynchronize concurrent retries
 * 3. Capping max retries to prevent infinite loops
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: Partial<RetryOptions> = {},
): Promise<T> {
  const opts = { ...defaultRetryOptions, ...options };
  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= opts.maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      // Check if error is retryable
      if (opts.retryableErrors && opts.retryableErrors.length > 0) {
        const isRetryable = opts.retryableErrors.some(
          (code) =>
            lastError?.name === code || lastError?.message.includes(code),
        );
        if (!isRetryable) throw lastError;
      }

      // Don't delay after last attempt
      if (attempt < opts.maxRetries) {
        const delay = calculateBackoffDelay(attempt, opts);
        console.info(
          `[Retry] Attempt ${attempt + 1}/${opts.maxRetries + 1} failed, ` +
            `retrying in ${delay}ms: ${lastError.message}`,
        );
        await sleep(delay);
      }
    }
  }

  throw lastError ?? new Error("Retry failed with unknown error");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Deadlock/Livelock detection utilities
 */
export interface LivelockDetector {
  recordAttempt(resourceId: string): boolean; // Returns true if livelock suspected
  reset(resourceId: string): void;
}

export function createLivelockDetector(
  windowMs: number = 5000,
  maxAttemptsInWindow: number = 10,
): LivelockDetector {
  const attempts = new Map<string, number[]>();

  return {
    recordAttempt(resourceId: string): boolean {
      const now = Date.now();
      const resourceAttempts = attempts.get(resourceId) ?? [];

      // Clean old attempts outside window
      const recentAttempts = resourceAttempts.filter((t) => now - t < windowMs);
      recentAttempts.push(now);
      attempts.set(resourceId, recentAttempts);

      // Livelock suspected if too many attempts in window
      return recentAttempts.length >= maxAttemptsInWindow;
    },

    reset(resourceId: string): void {
      attempts.delete(resourceId);
    },
  };
}
