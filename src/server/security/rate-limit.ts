/**
 * In-memory sliding-window rate limiter.
 *
 * Deliberately dependency-free and predictable: each key keeps a sorted list of
 * request timestamps inside the current window. Memory is bounded by pruning on
 * every touch plus a periodic sweep of idle keys.
 *
 * Single-instance semantics: if you run several proxy processes behind a load
 * balancer, each one enforces its own budget. See docs/DEPLOYMENT.md for notes
 * on running a shared limiter (Redis) when you need a cluster-wide budget.
 */

export interface RateLimitOptions {
  /** Maximum number of allowed events per window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** Clock injection point for tests. */
  now?: () => number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** Milliseconds until the caller may retry. Zero when allowed. */
  retryAfterMs: number;
  limit: number;
}

interface Bucket {
  hits: number[];
  touchedAt: number;
}

export class SlidingWindowLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private lastSweep = 0;

  constructor(options: RateLimitOptions) {
    if (options.limit <= 0) throw new Error("limit must be positive");
    if (options.windowMs <= 0) throw new Error("windowMs must be positive");
    this.limit = options.limit;
    this.windowMs = options.windowMs;
    this.now = options.now ?? Date.now;
  }

  /** Count one event against `key` and report whether it is allowed. */
  consume(key: string, cost = 1): RateLimitResult {
    const now = this.now();
    this.maybeSweep(now);

    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { hits: [], touchedAt: now };
      this.buckets.set(key, bucket);
    }
    const cutoff = now - this.windowMs;
    while (bucket.hits.length > 0 && (bucket.hits[0] as number) <= cutoff) {
      bucket.hits.shift();
    }
    bucket.touchedAt = now;

    if (bucket.hits.length + cost > this.limit) {
      const oldest = bucket.hits[0] ?? now;
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(1, oldest + this.windowMs - now),
        limit: this.limit,
      };
    }
    for (let i = 0; i < cost; i++) bucket.hits.push(now);
    return {
      allowed: true,
      remaining: Math.max(0, this.limit - bucket.hits.length),
      retryAfterMs: 0,
      limit: this.limit,
    };
  }

  /** Release budget that was reserved earlier (e.g. a rejected request). */
  refund(key: string, cost = 1): void {
    const bucket = this.buckets.get(key);
    if (!bucket) return;
    for (let i = 0; i < cost; i++) bucket.hits.pop();
  }

  reset(key?: string): void {
    if (key === undefined) this.buckets.clear();
    else this.buckets.delete(key);
  }

  get size(): number {
    return this.buckets.size;
  }

  private maybeSweep(now: number): void {
    if (now - this.lastSweep < Math.min(this.windowMs, 60_000)) return;
    this.lastSweep = now;
    const cutoff = now - this.windowMs * 2;
    for (const [key, bucket] of this.buckets) {
      if (bucket.touchedAt < cutoff) this.buckets.delete(key);
    }
  }
}

/** Counts events in a fixed calendar-ish period (used for daily budgets). */
export class PeriodBudget {
  private windowStart = 0;
  private used = 0;

  constructor(
    private readonly limit: number,
    private readonly periodMs = 24 * 60 * 60 * 1000,
    private readonly now: () => number = Date.now
  ) {}

  consume(cost = 1): { allowed: boolean; remaining: number; resetsAt: number } {
    const now = this.now();
    if (now - this.windowStart >= this.periodMs) {
      this.windowStart = now;
      this.used = 0;
    }
    const resetsAt = this.windowStart + this.periodMs;
    if (this.limit === 0) {
      return { allowed: true, remaining: Infinity, resetsAt };
    }
    if (this.used + cost > this.limit) {
      return { allowed: false, remaining: Math.max(0, this.limit - this.used), resetsAt };
    }
    this.used += cost;
    return { allowed: true, remaining: this.limit - this.used, resetsAt };
  }

  snapshot(): { used: number; limit: number; resetsAt: number } {
    return {
      used: this.used,
      limit: this.limit,
      resetsAt: this.windowStart + this.periodMs,
    };
  }
}

/** Simple concurrency gate. */
export class Semaphore {
  private active = 0;

  constructor(private readonly max: number) {
    if (max <= 0) throw new Error("max must be positive");
  }

  tryAcquire(): boolean {
    if (this.active >= this.max) return false;
    this.active += 1;
    return true;
  }

  release(): void {
    if (this.active > 0) this.active -= 1;
  }

  get inFlight(): number {
    return this.active;
  }

  get capacity(): number {
    return this.max;
  }
}
