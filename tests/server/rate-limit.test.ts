import { describe, expect, it } from "vitest";
import {
  PeriodBudget,
  Semaphore,
  SlidingWindowLimiter,
} from "../../src/server/security/rate-limit";

function clock(start = 0) {
  let now = start;
  return {
    now: () => now,
    advance(ms: number) {
      now += ms;
    },
  };
}

describe("SlidingWindowLimiter", () => {
  it("allows up to the limit then refuses", () => {
    const time = clock();
    const limiter = new SlidingWindowLimiter({ limit: 3, windowMs: 1000, now: time.now });
    expect(limiter.consume("k").allowed).toBe(true);
    expect(limiter.consume("k").allowed).toBe(true);
    expect(limiter.consume("k").remaining).toBe(0);
    const refused = limiter.consume("k");
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterMs).toBe(1000);
  });

  it("recovers as the window slides", () => {
    const time = clock();
    const limiter = new SlidingWindowLimiter({ limit: 2, windowMs: 1000, now: time.now });
    limiter.consume("k");
    limiter.consume("k");
    expect(limiter.consume("k").allowed).toBe(false);
    time.advance(1001);
    expect(limiter.consume("k").allowed).toBe(true);
  });

  it("isolates keys", () => {
    const limiter = new SlidingWindowLimiter({ limit: 1, windowMs: 1000 });
    expect(limiter.consume("a").allowed).toBe(true);
    expect(limiter.consume("a").allowed).toBe(false);
    expect(limiter.consume("b").allowed).toBe(true);
  });

  it("supports weighted costs and refunds", () => {
    const limiter = new SlidingWindowLimiter({ limit: 5, windowMs: 1000 });
    expect(limiter.consume("k", 4).allowed).toBe(true);
    expect(limiter.consume("k", 4).allowed).toBe(false);
    limiter.refund("k", 4);
    expect(limiter.consume("k", 4).allowed).toBe(true);
  });

  it("sweeps idle buckets instead of growing forever", () => {
    const time = clock();
    const limiter = new SlidingWindowLimiter({ limit: 5, windowMs: 1000, now: time.now });
    for (let i = 0; i < 50; i++) limiter.consume(`key-${i}`);
    expect(limiter.size).toBe(50);
    time.advance(120_000);
    limiter.consume("fresh");
    expect(limiter.size).toBe(1);
  });

  it("validates construction", () => {
    expect(() => new SlidingWindowLimiter({ limit: 0, windowMs: 10 })).toThrow();
    expect(() => new SlidingWindowLimiter({ limit: 1, windowMs: 0 })).toThrow();
  });
});

describe("PeriodBudget", () => {
  it("unlimited when limit is 0", () => {
    const budget = new PeriodBudget(0);
    expect(budget.consume(1_000_000).allowed).toBe(true);
    expect(budget.consume().remaining).toBe(Infinity);
  });

  it("counts down and rolls over", () => {
    const time = clock();
    const budget = new PeriodBudget(2, 1000, time.now);
    expect(budget.consume().remaining).toBe(1);
    expect(budget.consume().allowed).toBe(true);
    expect(budget.consume().allowed).toBe(false);
    time.advance(1001);
    expect(budget.consume().allowed).toBe(true);
  });

  it("reports a snapshot", () => {
    const time = clock();
    const budget = new PeriodBudget(10, 1000, time.now);
    budget.consume(3);
    expect(budget.snapshot()).toEqual({ used: 3, limit: 10, resetsAt: 1000 });
  });
});

describe("Semaphore", () => {
  it("caps concurrency and tracks releases", () => {
    const gate = new Semaphore(2);
    expect(gate.tryAcquire()).toBe(true);
    expect(gate.tryAcquire()).toBe(true);
    expect(gate.tryAcquire()).toBe(false);
    expect(gate.inFlight).toBe(2);
    gate.release();
    expect(gate.tryAcquire()).toBe(true);
    expect(gate.capacity).toBe(2);
  });

  it("never goes negative", () => {
    const gate = new Semaphore(1);
    gate.release();
    expect(gate.inFlight).toBe(0);
  });
});
