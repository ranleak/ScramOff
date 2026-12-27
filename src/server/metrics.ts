/**
 * Coarse, privacy-preserving operational counters.
 *
 * Design constraint: nothing recorded here can reconstruct what a user browsed.
 * We count *events* and *outcomes*, never hosts, paths, cookies or identifiers.
 */

export class Metrics {
  private readonly counters = new Map<string, number>();
  private readonly startedAt = Date.now();

  increment(name: string, by = 1): void {
    this.counters.set(name, (this.counters.get(name) ?? 0) + by);
  }

  get(name: string): number {
    return this.counters.get(name) ?? 0;
  }

  snapshot(): {
    uptimeSeconds: number;
    startedAt: string;
    counters: Record<string, number>;
  } {
    return {
      uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      startedAt: new Date(this.startedAt).toISOString(),
      counters: Object.fromEntries(
        [...this.counters.entries()].sort(([a], [b]) => a.localeCompare(b))
      ),
    };
  }
}
