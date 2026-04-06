/**
 * Circuit Breaker implementation
 * Demonstrates: Circuit Breaker pattern for fault tolerance
 *
 * States:
 * - CLOSED: Normal operation, requests pass through
 * - OPEN: Failures exceeded threshold, requests fail immediately
 * - HALF_OPEN: Testing if service recovered
 */

export enum CircuitState {
  CLOSED = "CLOSED",
  OPEN = "OPEN",
  HALF_OPEN = "HALF_OPEN",
}

export interface CircuitBreakerOptions {
  failureThreshold: number; // Number of failures before opening
  successThreshold: number; // Successes needed to close from half-open
  timeout: number; // Time in ms before trying half-open
  monitorInterval?: number; // Interval to check for state transitions
}

export interface CircuitBreakerStats {
  state: CircuitState;
  failures: number;
  successes: number;
  lastFailureTime?: Date;
  totalRequests: number;
  totalFailures: number;
  totalSuccesses: number;
}

export class CircuitBreaker {
  private state: CircuitState = CircuitState.CLOSED;
  private failures = 0;
  private successes = 0;
  private lastFailureTime?: Date;
  private totalRequests = 0;
  private totalFailures = 0;
  private totalSuccesses = 0;

  constructor(
    private readonly name: string,
    private readonly options: CircuitBreakerOptions,
  ) {}

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    this.totalRequests++;

    if (this.state === CircuitState.OPEN) {
      if (this.shouldAttemptReset()) {
        this.state = CircuitState.HALF_OPEN;
        console.info(
          `[CircuitBreaker:${this.name}] Transitioning to HALF_OPEN`,
        );
      } else {
        throw new CircuitBreakerOpenError(
          `Circuit breaker ${this.name} is OPEN`,
          this.getStats(),
        );
      }
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  private onSuccess(): void {
    this.totalSuccesses++;

    if (this.state === CircuitState.HALF_OPEN) {
      this.successes++;
      if (this.successes >= this.options.successThreshold) {
        this.reset();
        console.info(
          `[CircuitBreaker:${this.name}] Circuit CLOSED after recovery`,
        );
      }
    } else {
      this.failures = 0; // Reset failure count on success in closed state
    }
  }

  private onFailure(): void {
    this.totalFailures++;
    this.failures++;
    this.lastFailureTime = new Date();

    if (this.state === CircuitState.HALF_OPEN) {
      this.state = CircuitState.OPEN;
      this.successes = 0;
      console.info(
        `[CircuitBreaker:${this.name}] Circuit OPEN after half-open failure`,
      );
    } else if (this.failures >= this.options.failureThreshold) {
      this.state = CircuitState.OPEN;
      console.info(
        `[CircuitBreaker:${this.name}] Circuit OPEN after ${this.failures} failures`,
      );
    }
  }

  private shouldAttemptReset(): boolean {
    if (!this.lastFailureTime) return true;
    const elapsed = Date.now() - this.lastFailureTime.getTime();
    return elapsed >= this.options.timeout;
  }

  private reset(): void {
    this.state = CircuitState.CLOSED;
    this.failures = 0;
    this.successes = 0;
  }

  getStats(): CircuitBreakerStats {
    return {
      state: this.state,
      failures: this.failures,
      successes: this.successes,
      ...(this.lastFailureTime
        ? { lastFailureTime: this.lastFailureTime }
        : {}),
      totalRequests: this.totalRequests,
      totalFailures: this.totalFailures,
      totalSuccesses: this.totalSuccesses,
    };
  }

  getState(): CircuitState {
    return this.state;
  }

  forceOpen(): void {
    this.state = CircuitState.OPEN;
    this.lastFailureTime = new Date();
  }

  forceClose(): void {
    this.reset();
  }
}

export class CircuitBreakerOpenError extends Error {
  constructor(
    message: string,
    public readonly stats: CircuitBreakerStats,
  ) {
    super(message);
    this.name = "CircuitBreakerOpenError";
  }
}

// Factory for managing multiple circuit breakers
export class CircuitBreakerRegistry {
  private breakers = new Map<string, CircuitBreaker>();

  getOrCreate(name: string, options: CircuitBreakerOptions): CircuitBreaker {
    if (!this.breakers.has(name)) {
      this.breakers.set(name, new CircuitBreaker(name, options));
    }
    return this.breakers.get(name)!;
  }

  get(name: string): CircuitBreaker | undefined {
    return this.breakers.get(name);
  }

  getAllStats(): Record<string, CircuitBreakerStats> {
    const stats: Record<string, CircuitBreakerStats> = {};
    for (const [name, breaker] of this.breakers) {
      stats[name] = breaker.getStats();
    }
    return stats;
  }
}

export const circuitBreakerRegistry = new CircuitBreakerRegistry();
