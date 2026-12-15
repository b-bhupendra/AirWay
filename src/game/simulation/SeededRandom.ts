/**
 * Deterministic Seeded PRNG (Mulberry32)
 * Guarantees identical sector layouts, squad compositions, and upgrade drafts for a given seed.
 */
export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = (Math.trunc(seed) >>> 0) || 0x9e3779b9;
  }

  /** Returns a float in [0, 1). */
  public next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a float in [min, max). */
  public range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Returns an integer in [min, max] inclusive. */
  public int(min: number, max: number): number {
    if (max <= min) return min;
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Picks one item deterministically from a non-empty array. */
  public pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length) % items.length];
  }

  /** Derives an independent child RNG for a specific sector or subsystem. */
  public fork(salt: number): SeededRandom {
    const mixed = Math.imul((this.state ^ (salt >>> 0)) >>> 0, 0x45d9f3b) >>> 0;
    return new SeededRandom(mixed ^ (salt * 2654435761));
  }
}
