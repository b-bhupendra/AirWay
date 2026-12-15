import * as THREE from 'three';

export const PLAYABLE_HALF_WIDTH = 31;
export const TERRAIN_HALF_WIDTH = 86;
export const CHUNK_LENGTH = 160;

export interface DesertTerrainTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

let _terrainSeedPhase = 0;

export function setTerrainSeed(sortieSeed: number): void {
  _terrainSeedPhase = ((sortieSeed >>> 0) % 4096) * 0.25;
}

export function getTerrainSeedPhase(): number {
  return _terrainSeedPhase;
}

/**
 * Deterministic sculpted desert canyon terrain height function.
 * - Valley floor (|x| <= 31): gentle rolling golden sand dunes (0 to ~1.45 units).
 * - Outer flanks (|x| > 31): organically stepped sandstone canyon walls rising to +22.5 units.
 */
export function groundHeightAt(x: number, z: number): number {
  const zp = z + _terrainSeedPhase;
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
    return Math.max(0, floorHeight);
  }

  const wallDist = absX - canyonEdge;
  const wallFactor = Math.min(1, wallDist / 26);
  const smoothRise = wallFactor * wallFactor * (3 - 2 * wallFactor);
  const terrace = Math.floor(smoothRise * 4.5) * 0.24 + smoothRise * 0.76;
  const ridgeNoise =
    Math.sin(zp * 0.07 + x * 0.11) * 2.2 + Math.cos(zp * 0.15 - x * 0.08) * 1.15;

  return Math.max(0, floorHeight + terrace * 22.0 + ridgeNoise * wallFactor);
}

/**
 * High-res 1024x1024 paired Desert Sand Albedo + Bump + Roughness PBR texture set.
 * Wind-sculpted sand ripples catch golden-hour raking sunlight with authentic micro-relief.
 */
export function createDesertTerrainTextures(maxAnisotropy: number): DesertTerrainTextures {
  const size = 1024;
  const colC = document.createElement('canvas');
  colC.width = size;
  colC.height = size;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d')!;

  // Sun-baked ochre base
  ctx.fillStyle = '#D9B67A';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7E7E7E';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#DCDCDC';
  rCtx.fillRect(0, 0, size, size);

  // Subtle large-scale dry earth & mineral mottling
  for (let i = 0; i < 36; i++) {
    const cx = ((i * 197) % size);
    const cy = ((i * 353) % size);
    const rad = 85 + (i % 5) * 34;
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, rad);
    g.addColorStop(
      0,
      i % 2 === 0 ? 'rgba(182, 132, 74, 0.22)' : 'rgba(244, 218, 166, 0.18)'
    );
    g.addColorStop(1, 'rgba(217, 182, 122, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp wind-swept sand ripple ridges (both albedo highlight/shadow AND bump height relief!)
  for (let y = 0; y < size; y += 8) {
    const phase = (y / size) * Math.PI * 28;
    const crest = Math.sin(phase) * 0.5 + 0.5;
    const bVal = Math.floor(82 + crest * 118);

    ctx.fillStyle =
      crest > 0.55
        ? 'rgba(250, 229, 184, 0.22)'
        : crest < 0.35
          ? 'rgba(146, 104, 54, 0.17)'
          : 'rgba(217, 182, 122, 0.05)';
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;

    const drawWaveBand = (targetCtx: CanvasRenderingContext2D, thickness: number) => {
      targetCtx.beginPath();
      targetCtx.moveTo(0, y);
      for (let x = 0; x <= size; x += 48) {
        const dy = Math.sin((x / size) * Math.PI * 6 + y * 0.025) * 6.5;
        targetCtx.lineTo(x, y + dy);
      }
      targetCtx.lineTo(size, y + thickness);
      targetCtx.lineTo(0, y + thickness);
      targetCtx.closePath();
      targetCtx.fill();
    };

    drawWaveBand(ctx, 6);
    drawWaveBand(bCtx, 7);

    // Sun-glinted quartz sand crests are slightly less rough than shadowed troughs
    if (crest > 0.7) {
      rCtx.fillStyle = 'rgba(160, 160, 160, 0.28)';
      drawWaveBand(rCtx, 4);
    }
  }

  // Winding armored column tread tracks etched into both albedo and bump map
  const drawTracks = (targetCtx: CanvasRenderingContext2D, stroke: string, width: number) => {
    targetCtx.strokeStyle = stroke;
    targetCtx.lineWidth = width;
    targetCtx.setLineDash([7, 5]);
    [318, 352, 684, 718].forEach((baseX, idx) => {
      targetCtx.beginPath();
      for (let y = 0; y <= size; y += 12) {
        const sway = Math.sin((y / size) * Math.PI * 2 + (idx < 2 ? 0 : 1.3)) * 34;
        if (y === 0) targetCtx.moveTo(baseX + sway, y);
        else targetCtx.lineTo(baseX + sway, y);
      }
      targetCtx.stroke();
    });
    targetCtx.setLineDash([]);
  };

  drawTracks(ctx, 'rgba(116, 84, 42, 0.28)', 9);
  drawTracks(bCtx, 'rgba(34, 34, 34, 0.65)', 9);

  // Fine desert pebbles, mineral quartz sparkles, and arid grit
  for (let i = 0; i < 4800; i++) {
    const px = Math.random() * size;
    const py = Math.random() * size;
    const r = 0.8 + Math.random() * 2.4;
    const mod = i % 4;
    ctx.fillStyle =
      mod === 0
        ? 'rgba(104, 72, 36, 0.3)'
        : mod === 1
          ? 'rgba(252, 236, 198, 0.28)'
          : mod === 2
            ? 'rgba(148, 102, 54, 0.24)'
            : 'rgba(180, 140, 88, 0.22)';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();

    if (mod === 0 || mod === 1) {
      bCtx.fillStyle = mod === 1 ? '#D6D6D6' : '#404040';
      bCtx.fillRect(px, py, 2, 2);
    }
  }

  const wrapTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(7, 8);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: wrapTex(colC, true),
    bumpMap: wrapTex(bumpC, false),
    roughnessMap: wrapTex(roughC, false),
  };
}

/**
 * Builds a higher-resolution sculpted desert canyon chunk mesh covering [zCenter - CHUNK_LENGTH/2, zCenter + CHUNK_LENGTH/2].
 */
export function createCanyonChunkGeometry(): THREE.PlaneGeometry {
  const segX = 76;
  const segZ = 62;
  const geom = new THREE.PlaneGeometry(TERRAIN_HALF_WIDTH * 2, CHUNK_LENGTH, segX, segZ);
  geom.rotateX(-Math.PI / 2);

  const count = geom.attributes.position.count;
  const colors = new Float32Array(count * 3);
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geom;
}

const _sandColor = new THREE.Color('#E8CC92');
const _duneShade = new THREE.Color('#CE9E5F');
const _cliffBase = new THREE.Color('#C07E4A');
const _cliffMid = new THREE.Color('#9F5E34');
const _cliffHigh = new THREE.Color('#7B4326');
const _cliffCap = new THREE.Color('#D59B62');
const _tmpColor = new THREE.Color();

export function populateCanyonChunk(mesh: THREE.Mesh, zCenter: number): void {
  mesh.position.set(0, 0, zCenter);
  const geom = mesh.geometry as THREE.PlaneGeometry;
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const col = geom.attributes.color as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const wz = lz + zCenter;
    const h = groundHeightAt(lx, wz);
    pos.setY(i, h);

    // Rich Sedona-style terracotta geological stratification across canyon mesas
    if (h < 1.65) {
      const t = Math.min(1, Math.max(0, (h - 0.1) / 1.55));
      _tmpColor.copy(_duneShade).lerp(_sandColor, t);
    } else if (h < 7.5) {
      const t = (h - 1.65) / 5.85;
      _tmpColor.copy(_sandColor).lerp(_cliffBase, Math.pow(t, 0.72));
    } else if (h < 16.5) {
      const t = (h - 7.5) / 9.0;
      const strataBand = Math.sin(h * 1.55) * 0.16;
      _tmpColor.copy(_cliffBase).lerp(_cliffMid, Math.min(1, Math.max(0, t + strataBand)));
      if (Math.sin(h * 2.4) > 0.55) {
        _tmpColor.lerp(_cliffHigh, 0.25);
      }
    } else {
      const t = Math.min(1, (h - 16.5) / 6.5);
      _tmpColor.copy(_cliffHigh).lerp(_cliffCap, t);
    }

    col.setXYZ(i, _tmpColor.r, _tmpColor.g, _tmpColor.b);
  }

  pos.needsUpdate = true;
  col.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
}

/**
 * Applies a packed little-endian Float32Array [y, r, g, b, ...] streamed from the Go terrain engine
 * directly into a Three.js canyon chunk mesh with zero intermediate object allocations.
 */
export function applyGoTerrainChunkBuffer(
  mesh: THREE.Mesh,
  zCenter: number,
  packed: Float32Array
): boolean {
  const geom = mesh.geometry as THREE.PlaneGeometry;
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const col = geom.attributes.color as THREE.BufferAttribute;
  if (packed.length !== pos.count * 4) {
    return false;
  }

  mesh.position.set(0, 0, zCenter);
  for (let i = 0; i < pos.count; i++) {
    const base = i * 4;
    pos.setY(i, packed[base]);
    col.setXYZ(i, packed[base + 1], packed[base + 2], packed[base + 3]);
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return true;
}
