import { CHUNK_LENGTH, TERRAIN_HALF_WIDTH } from './terrain3d';

const CHUNK_SEG_X = 76;
const CHUNK_SEG_Z = 62;
const VERTEX_COUNT = (CHUNK_SEG_X + 1) * (CHUNK_SEG_Z + 1);

const WORKER_SOURCE = `
const PLAYABLE_HALF_WIDTH = 31;
const TERRAIN_HALF_WIDTH = ${TERRAIN_HALF_WIDTH};
const CHUNK_LENGTH = ${CHUNK_LENGTH};
const SEG_X = ${CHUNK_SEG_X};
const SEG_Z = ${CHUNK_SEG_Z};
const VERTEX_COUNT = ${VERTEX_COUNT};

const COLOR_SAND = [0.9098039, 0.8, 0.57254905];
const COLOR_DUNE = [0.80784315, 0.61960787, 0.372549];
const COLOR_CLIFF_BASE = [0.7529412, 0.49411765, 0.2901961];
const COLOR_CLIFF_MID = [0.62352943, 0.36862746, 0.2039216];
const COLOR_CLIFF_HIGH = [0.48235294, 0.2627451, 0.14901961];
const COLOR_CLIFF_CAP = [0.8352941, 0.60784316, 0.38431373];

function lerp3(a, b, tRaw, out) {
  const t = tRaw < 0 ? 0 : tRaw > 1 ? 1 : tRaw;
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
}

function groundHeightAt(x, z, seedPhase) {
  const zp = z + seedPhase;
  const dune1 = Math.sin(x * 0.095 + zp * 0.042) * 0.54;
  const dune2 = Math.cos(x * 0.045 - zp * 0.085) * 0.38;
  const micro = Math.sin(x * 0.23 + zp * 0.19) * 0.16;
  const floorHeight = 0.65 + dune1 + dune2 + micro;

  const absX = Math.abs(x);
  const canyonEdge =
    PLAYABLE_HALF_WIDTH +
    2.5 +
    Math.sin(zp * 0.028) * 3.2 +
    Math.cos(zp * 0.065 + (x > 0 ? 1.7 : 0)) * 1.9;

  if (absX <= canyonEdge) {
    return floorHeight > 0 ? floorHeight : 0;
  }

  const wallDist = absX - canyonEdge;
  const wallFactor = wallDist / 26 > 1 ? 1 : wallDist / 26;
  const smoothRise = wallFactor * wallFactor * (3 - 2 * wallFactor);
  const terrace = Math.floor(smoothRise * 4.5) * 0.24 + smoothRise * 0.76;
  const ridgeNoise =
    Math.sin(zp * 0.07 + x * 0.11) * 2.2 + Math.cos(zp * 0.15 - x * 0.08) * 1.15;

  const total = floorHeight + terrace * 22.0 + ridgeNoise * wallFactor;
  return total > 0 ? total : 0;
}

self.onmessage = function(ev) {
  const { id, zCenter, seedPhase } = ev.data;
  const out = new Float32Array(VERTEX_COUNT * 4);
  const halfW = TERRAIN_HALF_WIDTH;
  const halfL = CHUNK_LENGTH * 0.5;
  const segW = (TERRAIN_HALF_WIDTH * 2) / SEG_X;
  const segL = CHUNK_LENGTH / SEG_Z;
  const rgb = [0, 0, 0];

  let idx = 0;
  for (let iz = 0; iz <= SEG_Z; iz++) {
    const wz = -halfL + iz * segL + zCenter;
    for (let ix = 0; ix <= SEG_X; ix++) {
      const lx = -halfW + ix * segW;
      const h = groundHeightAt(lx, wz, seedPhase || 0);

      if (h < 1.65) {
        lerp3(COLOR_DUNE, COLOR_SAND, (h - 0.1) / 1.55, rgb);
      } else if (h < 7.5) {
        lerp3(COLOR_SAND, COLOR_CLIFF_BASE, Math.pow((h - 1.65) / 5.85, 0.72), rgb);
      } else if (h < 16.5) {
        const strata = Math.sin(h * 1.55) * 0.16;
        lerp3(COLOR_CLIFF_BASE, COLOR_CLIFF_MID, (h - 7.5) / 9.0 + strata, rgb);
        if (Math.sin(h * 2.4) > 0.55) {
          lerp3(rgb, COLOR_CLIFF_HIGH, 0.25, rgb);
        }
      } else {
        lerp3(COLOR_CLIFF_HIGH, COLOR_CLIFF_CAP, (h - 16.5) / 6.5, rgb);
      }

      out[idx++] = h;
      out[idx++] = rgb[0];
      out[idx++] = rgb[1];
      out[idx++] = rgb[2];
    }
  }

  self.postMessage({ id, zCenter, packed: out }, [out.buffer]);
};
`;

/**
 * Off-main-thread deterministic canyon chunk generator backed by a transferable Float32Array Web Worker.
 * Eliminates HTTP chunk latency and main-thread vertex generation stalls during 2x-speed Fever Mode.
 */
export class TerrainWorkerClient {
  private worker: Worker | null = null;
  private workerUrl: string | null = null;
  private nextReqId = 1;
  private pending = new Map<number, (packed: Float32Array | null) => void>();
  private cache = new Map<string, Float32Array>();
  private inFlightKeys = new Set<string>();
  private seedPhase = 0;

  constructor(initialSeed?: number) {
    if (typeof initialSeed === 'number' && Number.isFinite(initialSeed)) {
      this.setSeed(initialSeed);
    }
    if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
      try {
        const blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
        this.workerUrl = URL.createObjectURL(blob);
        this.worker = new Worker(this.workerUrl);
        this.worker.onmessage = (ev: MessageEvent<{ id: number; zCenter: number; packed: Float32Array }>) => {
          const { id, packed } = ev.data;
          const resolver = this.pending.get(id);
          if (resolver) {
            this.pending.delete(id);
            resolver(packed);
          }
        };
        this.worker.onerror = () => {
          for (const resolve of this.pending.values()) {
            resolve(null);
          }
          this.pending.clear();
          this.disposeWorkerOnly();
        };
      } catch {
        this.worker = null;
      }
    }
  }

  public setSeed(sortieSeed: number): void {
    const nextPhase = ((sortieSeed >>> 0) % 4096) * 0.25;
    if (nextPhase !== this.seedPhase) {
      this.seedPhase = nextPhase;
      this.cache.clear();
      this.inFlightKeys.clear();
    }
  }

  public getSeedPhase(): number {
    return this.seedPhase;
  }

  private cacheKey(zCenter: number): string {
    return `${this.seedPhase.toFixed(2)}:${Math.round(zCenter)}`;
  }

  public takeCached(zCenter: number): Float32Array | null {
    const key = this.cacheKey(zCenter);
    const hit = this.cache.get(key) ?? null;
    if (hit) {
      this.cache.delete(key);
    }
    return hit;
  }

  public prefetch(zCenter: number): void {
    if (!this.worker) return;
    const key = this.cacheKey(zCenter);
    if (this.cache.has(key) || this.inFlightKeys.has(key)) return;
    this.inFlightKeys.add(key);

    const id = this.nextReqId++;
    this.pending.set(id, (packed) => {
      this.inFlightKeys.delete(key);
      if (!packed) return;
      if (this.cache.size >= 8) {
        const oldest = this.cache.keys().next().value;
        if (oldest !== undefined) this.cache.delete(oldest);
      }
      this.cache.set(key, packed);
    });

    this.worker.postMessage({ id, zCenter, seedPhase: this.seedPhase });
  }

  private disposeWorkerOnly(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
  }

  public dispose(): void {
    for (const resolve of this.pending.values()) {
      resolve(null);
    }
    this.pending.clear();
    this.cache.clear();
    this.inFlightKeys.clear();
    this.disposeWorkerOnly();
  }
}
