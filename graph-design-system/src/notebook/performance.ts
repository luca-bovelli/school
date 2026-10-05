/** Opt-in, bounded diagnostics. Measurements are CPU time unless explicitly labelled GPU. */
export class PerformanceRecorder {
  private samples = new Map<string, number[]>();
  readonly capacity = 1000;
  enabled = false;
  record = (stage: string, milliseconds: number) => {
    if (!this.enabled || !Number.isFinite(milliseconds)) return;
    const values = this.samples.get(stage) || [];
    if (values.length === this.capacity) values.shift();
    values.push(milliseconds);
    this.samples.set(stage, values);
  };
  measure<T>(stage: string, action: () => T): T {
    if (!this.enabled) return action();
    const start = performance.now();
    try {
      return action();
    } finally {
      this.record(stage, performance.now() - start);
    }
  }
  start() {
    this.samples.clear();
    this.enabled = true;
  }
  stop() {
    this.enabled = false;
    return this.snapshot();
  }
  snapshot() {
    return Object.fromEntries(
      [...this.samples].map(([stage, values]) => {
        const sorted = [...values].sort((a, b) => a - b),
          quantile = (p: number) =>
            sorted[
              Math.min(sorted.length - 1, Math.floor(sorted.length * p))
            ] || 0;
        return [
          stage,
          {
            count: values.length,
            median: quantile(0.5),
            p95: quantile(0.95),
            p99: quantile(0.99),
            max: quantile(1),
            mean:
              values.reduce((sum, value) => sum + value, 0) /
              (values.length || 1),
          },
        ];
      }),
    );
  }
}
