/**
 * 2D Ground-Plane Spatial Hash Grid (X/Z)
 * Replaces O(N^2) unit scans and full-array projectile/explosion checks with local broad-phase queries.
 */
export class SpatialHash<T> {
  private readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly cells = new Map<number, T[]>();
  private readonly pool: T[][] = [];
  private readonly seenSet = new Set<T>();
  private queryCandidatesThisTick = 0;
  private queryCountThisTick = 0;

  constructor(cellSize = 10) {
    this.cellSize = Math.max(2, cellSize);
    this.invCellSize = 1 / this.cellSize;
  }

  private hashCell(cx: number, cz: number): number {
    // Pack signed 16-bit grid coords into a collision-free 32-bit integer key
    return ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);
  }

  public resetTickStats(): void {
    this.queryCandidatesThisTick = 0;
    this.queryCountThisTick = 0;
  }

  public getTickStats(): { queries: number; candidates: number } {
    return {
      queries: this.queryCountThisTick,
      candidates: this.queryCandidatesThisTick,
    };
  }

  public clear(): void {
    for (const bucket of this.cells.values()) {
      bucket.length = 0;
      if (this.pool.length < 512) {
        this.pool.push(bucket);
      }
    }
    this.cells.clear();
  }

  public insert(item: T, x: number, z: number, radius = 0): void {
    const minCx = Math.floor((x - radius) * this.invCellSize);
    const maxCx = Math.floor((x + radius) * this.invCellSize);
    const minCz = Math.floor((z - radius) * this.invCellSize);
    const maxCz = Math.floor((z + radius) * this.invCellSize);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = this.hashCell(cx, cz);
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = this.pool.pop() ?? [];
          this.cells.set(key, bucket);
        }
        bucket.push(item);
      }
    }
  }

  /**
   * Queries all unique entities whose bounding cells overlap the circle (x, z, radius).
   * Writes into the provided `out` array to avoid per-query GC allocations.
   */
  public queryRadius(x: number, z: number, radius: number, out: T[]): T[] {
    out.length = 0;
    this.seenSet.clear();
    this.queryCountThisTick++;

    const minCx = Math.floor((x - radius) * this.invCellSize);
    const maxCx = Math.floor((x + radius) * this.invCellSize);
    const minCz = Math.floor((z - radius) * this.invCellSize);
    const maxCz = Math.floor((z + radius) * this.invCellSize);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.cells.get(this.hashCell(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (!this.seenSet.has(item)) {
            this.seenSet.add(item);
            out.push(item);
          }
        }
      }
    }

    this.queryCandidatesThisTick += out.length;
    return out;
  }

  /**
   * Queries unique entities overlapping a swept segment's AABB (for fast projectiles).
   */
  public querySegment(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    pad: number,
    out: T[]
  ): T[] {
    out.length = 0;
    this.seenSet.clear();
    this.queryCountThisTick++;

    const minX = Math.min(x0, x1) - pad;
    const maxX = Math.max(x0, x1) + pad;
    const minZ = Math.min(z0, z1) - pad;
    const maxZ = Math.max(z0, z1) + pad;

    const minCx = Math.floor(minX * this.invCellSize);
    const maxCx = Math.floor(maxX * this.invCellSize);
    const minCz = Math.floor(minZ * this.invCellSize);
    const maxCz = Math.floor(maxZ * this.invCellSize);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.cells.get(this.hashCell(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (!this.seenSet.has(item)) {
            this.seenSet.add(item);
            out.push(item);
          }
        }
      }
    }

    this.queryCandidatesThisTick += out.length;
    return out;
  }
}
