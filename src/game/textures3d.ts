import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

/**
 * Deterministic fast hash for repeatable procedural surface grain & weathering
 */
function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-craft USAF Compass Ghost Grey A-10 Airframe PBR texture set:
 * - Subtle two-tone stealth camo mottling
 * - Recessed sheet-metal panel grid & inspection hatches
 * - Rivet rows, subtle oil grime & gun-soot weathering
 * - Paired linear bump & roughness maps for realistic metallic sheen
 */
export function createAirframeTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 512;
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

  // Base metallic military ghost grey
  ctx.fillStyle = '#8E9CA8';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#7A7A7A';
  rCtx.fillRect(0, 0, size, size);

  // Subtle two-tone USAF tactical camouflage patches
  for (let i = 0; i < 24; i++) {
    const cx = hash2d(i, 1.3) * size;
    const cy = hash2d(i, 7.9) * size;
    const rx = 55 + hash2d(i, 3.1) * 90;
    const ry = 35 + hash2d(i, 5.7) * 70;
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, rx);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(104, 118, 130, 0.34)' : 'rgba(164, 178, 190, 0.25)');
    g.addColorStop(1, 'rgba(142, 156, 168, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, hash2d(i, 2.2) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Brushed aluminum micro-grain (subtle directional streaks)
  for (let y = 0; y < size; y += 2) {
    const v = hash2d(y, 19.4);
    ctx.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(20,28,36,0.04)';
    ctx.fillRect(0, y, size, 1);
    rCtx.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    rCtx.fillRect(0, y, size, 1);
  }

  // Sheet-metal panel lines + recessed grooves + edge wear
  const step = 64;
  for (let x = 0; x < size; x += step) {
    // Panel seam
    ctx.fillStyle = 'rgba(32, 42, 52, 0.55)';
    ctx.fillRect(x, 0, 2, size);
    ctx.fillStyle = 'rgba(220, 232, 242, 0.22)';
    ctx.fillRect(x + 2, 0, 1, size);

    bCtx.fillStyle = '#202020';
    bCtx.fillRect(x, 0, 2, size);
    bCtx.fillStyle = '#A8A8A8';
    bCtx.fillRect(x + 2, 0, 1, size);

    rCtx.fillStyle = '#C8C8C8';
    rCtx.fillRect(x, 0, 3, size);

    // Rivet lines along seams
    for (let y = 6; y < size; y += 10) {
      ctx.fillStyle = 'rgba(42, 52, 62, 0.45)';
      ctx.fillRect(x + 5, y, 2, 2);
      ctx.fillRect(x - 6 < 0 ? size - 6 : x - 6, y, 2, 2);
      bCtx.fillStyle = '#C4C4C4';
      bCtx.fillRect(x + 5, y, 2, 2);
    }
  }

  for (let y = 0; y < size; y += step) {
    ctx.fillStyle = 'rgba(32, 42, 52, 0.5)';
    ctx.fillRect(0, y, size, 2);
    ctx.fillStyle = 'rgba(220, 232, 242, 0.2)';
    ctx.fillRect(0, y + 2, size, 1);

    bCtx.fillStyle = '#262626';
    bCtx.fillRect(0, y, size, 2);
    rCtx.fillStyle = '#BEBEBE';
    rCtx.fillRect(0, y, size, 2);
  }

  // Inspection hatches with warning chevrons & oil streak weathering
  for (let i = 0; i < 6; i++) {
    const hx = Math.floor(hash2d(i, 9.1) * 7) * step + 10;
    const hy = Math.floor(hash2d(i, 4.7) * 7) * step + 12;
    ctx.strokeStyle = 'rgba(30, 38, 46, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(hx, hy, 28, 18);

    // Subtle oil streak trailing backward
    const og = ctx.createLinearGradient(hx, hy + 18, hx, hy + 52);
    og.addColorStop(0, 'rgba(35, 32, 28, 0.25)');
    og.addColorStop(1, 'rgba(35, 32, 28, 0)');
    ctx.fillStyle = og;
    ctx.fillRect(hx + 6, hy + 18, 14, 34);
  }

  // Matte scuff patches in roughness map
  for (let i = 0; i < 40; i++) {
    const sx = hash2d(i, 12.2) * size;
    const sy = hash2d(i, 21.8) * size;
    rCtx.fillStyle = i % 2 === 0 ? 'rgba(210,210,210,0.18)' : 'rgba(40,40,40,0.15)';
    rCtx.beginPath();
    rCtx.arc(sx, sy, 8 + hash2d(i, 8.8) * 18, 0, Math.PI * 2);
    rCtx.fill();
  }

  return {
    map: finalizeTexture(colC, true, maxAnisotropy, 1, 1),
    bumpMap: finalizeTexture(bumpC, false, maxAnisotropy, 1, 1),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy, 1, 1),
  };
}

/**
 * Bespoke 1024x1024 Orthographic Top-Down F-35 Have Glass V × J-35 Stealth RAM Blueprint Texture Set
 * Mapped precisely to the lofted airframe UV bounds:
 *   U: x in [-4.2, +4.2]  (width 8.4)
 *   V: z in [-6.2, +4.8]  (length 11.0; v=0 is nose tip -6.2, v=1 is tail +4.8)
 * Features authentic dark gunmetal Have Glass V metallic stealth coating, lighter slate RAM tape borders,
 * crisp radome sawtooth collar, wing leading-edge RAM tape, control-surface seams, dorsal refueling hatch,
 * twin J-35 engine access decks, recessed vents, and low-visibility charcoal tactical markings.
 */
export function createStealthRamTextures(maxAnisotropy: number): PbrTextureSet {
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

  // Coordinate converters matching models3d.ts orthographic UV projection
  const toX = (wx: number) => ((wx + 4.2) / 8.4) * size;
  const toY = (wz: number) => ((wz + 6.2) / 11.0) * size;

  // 1. Base F-35 Have Glass V Dark Metallic Stealth Slate (matches video frames 00:05 - 00:40)
  const baseGrad = ctx.createLinearGradient(0, 0, size, size);
  baseGrad.addColorStop(0, '#555E68');
  baseGrad.addColorStop(0.45, '#4A525C');
  baseGrad.addColorStop(1, '#434B55');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Calibrated satin-metallic stealth finish (low-mid roughness so real sunlight glides across chines)
  rCtx.fillStyle = '#6A6A6A';
  rCtx.fillRect(0, 0, size, size);

  // Subtle metallic stealth paint micro-variation (authentic Have Glass V tonal depth)
  for (let i = 0; i < 60; i++) {
    const cx = hash2d(i, 1.9) * size;
    const cy = hash2d(i, 7.3) * size;
    const rx = 50 + hash2d(i, 3.7) * 140;
    const ry = 40 + hash2d(i, 5.1) * 120;
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, rx);
    g.addColorStop(
      0,
      i % 2 === 0 ? 'rgba(98, 108, 120, 0.22)' : 'rgba(42, 47, 54, 0.25)'
    );
    g.addColorStop(1, 'rgba(74, 82, 92, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, hash2d(i, 2.4) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine aerodynamic airflow streak grain along longitudinal Z axis
  for (let x = 0; x < size; x += 2) {
    const v = hash2d(x, 11.3);
    ctx.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.018)' : 'rgba(10,12,16,0.022)';
    ctx.fillRect(x, 0, 1, size);
    rCtx.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.035)';
    rCtx.fillRect(x, 0, 1, size);
  }

  // Helper: Draw a real F-35/J-35 stealth RAM tape seam (lighter grey dielectric tape + dark panel groove)
  const drawRamPath = (
    pts: Array<[number, number]>,
    tapeWidth: number,
    close = false,
    tapeColor = 'rgba(136, 146, 158, 0.72)'
  ) => {
    const trace = (c: CanvasRenderingContext2D) => {
      c.beginPath();
      pts.forEach(([wx, wz], idx) => {
        if (idx === 0) c.moveTo(toX(wx), toY(wz));
        else c.lineTo(toX(wx), toY(wz));
      });
      if (close) c.closePath();
    };

    // Lighter matte RAM tape band
    trace(ctx);
    ctx.strokeStyle = tapeColor;
    ctx.lineWidth = tapeWidth;
    ctx.lineJoin = 'miter';
    ctx.stroke();

    // Crisp recessed dark panel seam groove in center
    trace(ctx);
    ctx.strokeStyle = 'rgba(26, 30, 36, 0.82)';
    ctx.lineWidth = Math.max(1.2, tapeWidth * 0.18);
    ctx.stroke();

    // Bump recess
    trace(bCtx);
    bCtx.strokeStyle = '#242424';
    bCtx.lineWidth = Math.max(1.8, tapeWidth * 0.25);
    bCtx.stroke();

    // Matte tape roughness contrast
    trace(rCtx);
    rCtx.strokeStyle = '#B8B8B8';
    rCtx.lineWidth = tapeWidth * 1.15;
    rCtx.stroke();
  };

  // Helper: Sawtooth zig-zag RAM radar-deflecting border (iconic F-35 radome & access bay seams)
  const drawSawtoothLine = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    teeth: number,
    ampWorld: number,
    tapeWidth = 8
  ) => {
    const pts: Array<[number, number]> = [];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (let i = 0; i <= teeth * 2; i++) {
      const t = i / (teeth * 2);
      const off = i % 2 === 1 ? ampWorld : -ampWorld * 0.35;
      pts.push([x0 + dx * t + nx * off, z0 + dz * t + nz * off]);
    }
    drawRamPath(pts, tapeWidth, false);
  };

  // 2. Darker Charcoal Dielectric Stealth Radome Cone + Iconic Sawtooth Collar (z < -4.55)
  ctx.fillStyle = '#363C44';
  ctx.fillRect(0, 0, size, toY(-4.52));
  rCtx.fillStyle = '#848484';
  rCtx.fillRect(0, 0, size, toY(-4.52));
  drawSawtoothLine(-0.9, -4.52, 0.9, -4.52, 7, 0.14, 11);

  // Subtle lightning-diverter nose radome ribs
  [-0.22, 0, 0.22].forEach((rx) => {
    ctx.strokeStyle = 'rgba(130, 140, 152, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(toX(0), toY(-5.95));
    ctx.lineTo(toX(rx * 1.8), toY(-4.58));
    ctx.stroke();
  });

  // 3. Forward Fuselage Stealth RAM Cheek Borders & Cockpit Frame Collar
  [-1, 1].forEach((s) => {
    // Nose chine RAM tape edge
    drawRamPath(
      [
        [s * 0.56, -4.5],
        [s * 0.95, -2.75],
        [s * 1.48, -1.75],
        [s * 1.56, -0.7],
      ],
      9
    );

    // Cockpit sill RAM tape frame
    drawRamPath(
      [
        [s * 0.22, -3.55],
        [s * 0.48, -2.65],
        [s * 0.48, -1.35],
        [s * 0.28, -0.55],
      ],
      8
    );

    // Swept Main Wing Leading-Edge RAM Tape + Trailing Flaperon Panel Seams (exact match to wing geometry!)
    drawRamPath(
      [
        [s * 1.32, -1.42],
        [s * 3.85, 1.04],
      ],
      14,
      false,
      'rgba(148, 158, 170, 0.78)'
    );
    // Wingtip stealth trim
    drawRamPath(
      [
        [s * 3.85, 1.04],
        [s * 3.72, 1.84],
      ],
      10,
      false,
      'rgba(148, 158, 170, 0.72)'
    );
    // Wing trailing-edge flaperon & aileron hinge panel seams
    drawRamPath(
      [
        [s * 1.52, 1.15],
        [s * 3.68, 1.42],
      ],
      7
    );
    drawRamPath(
      [
        [s * 2.55, 1.28],
        [s * 2.55, 1.74],
      ],
      5
    );
    // Wing mid-chord stealth structural spar RAM band (iconic F-35 diagonal wing RAM stripe!)
    drawRamPath(
      [
        [s * 1.48, -0.35],
        [s * 3.35, 1.12],
      ],
      9,
      false,
      'rgba(134, 144, 156, 0.58)'
    );

    // Horizontal Stabilator Leading-Edge & Root RAM Tape
    drawRamPath(
      [
        [s * 1.18, 2.38],
        [s * 2.58, 3.36],
        [s * 2.46, 4.0],
      ],
      10,
      false,
      'rgba(146, 156, 168, 0.72)'
    );

    // Twin Engine Nacelle Dorsal Access Deck Panels (F-35 sawtooth hatches over J-35 twin engines!)
    drawRamPath(
      [
        [s * 0.16, 0.15],
        [s * 1.18, 0.15],
        [s * 1.12, 2.85],
        [s * 0.16, 2.85],
      ],
      8
    );
    // Diagonal sawtooth heat-exchanger / avionics hatches on dorsal spine
    drawRamPath(
      [
        [s * 0.3, 0.65],
        [s * 0.96, 0.88],
        [s * 0.92, 1.65],
        [s * 0.28, 1.42],
      ],
      6
    );
    // Dark recessed cooling louver slats aft of wing root
    for (let lv = 0; lv < 5; lv++) {
      const lz = 1.85 + lv * 0.11;
      ctx.fillStyle = 'rgba(20, 24, 30, 0.85)';
      ctx.fillRect(
        toX(s > 0 ? 0.42 : -0.84),
        toY(lz),
        Math.abs(toX(0.84) - toX(0.42)),
        3.5
      );
      bCtx.fillStyle = '#141414';
      bCtx.fillRect(
        toX(s > 0 ? 0.42 : -0.84),
        toY(lz),
        Math.abs(toX(0.84) - toX(0.42)),
        3.5
      );
    }

    // Subtle jet exhaust thermal soot darkening approaching twin nozzles
    const soot = ctx.createLinearGradient(0, toY(2.6), 0, toY(3.95));
    soot.addColorStop(0, 'rgba(22, 24, 28, 0)');
    soot.addColorStop(1, 'rgba(20, 22, 26, 0.52)');
    ctx.fillStyle = soot;
    ctx.fillRect(toX(s > 0 ? 0.12 : -1.16), toY(2.6), toX(1.04) - toX(0), toY(3.95) - toY(2.6));
  });

  // 4. Centerline Aerial Refueling Slipway Diamond Hatch (classic F-35 spine feature!)
  drawRamPath(
    [
      [0, -0.58],
      [0.34, -0.15],
      [0, 0.34],
      [-0.34, -0.15],
    ],
    7,
    true,
    'rgba(148, 158, 170, 0.75)'
  );

  // Sawtooth Engine Bay Cross-Seam ahead of Twin Nozzles
  drawSawtoothLine(-1.2, 3.15, 1.2, 3.15, 6, 0.12, 9);

  // 5. Crisp Low-Visibility Dark Charcoal Star-and-Bar Wing Roundel (authentic F-35 stealth insignia on port wing)
  const drawLowVisStarAndBar = (wx: number, wz: number) => {
    const cx = toX(wx);
    const cy = toY(wz);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(30, 35, 42, 0.58)';
    ctx.fillRect(-46, -9, 92, 18);
    ctx.fillStyle = 'rgba(130, 140, 152, 0.45)';
    ctx.fillRect(-42, -3, 84, 6);
    ctx.fillStyle = 'rgba(30, 35, 42, 0.68)';
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(148, 158, 170, 0.65)';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 15 : 6;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  drawLowVisStarAndBar(-2.55, 0.72);
  drawLowVisStarAndBar(2.55, 0.72);

  // Clean non-repeating clamp wrap for exact orthographic blueprint alignment
  const finalizeBlueprint = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: finalizeBlueprint(colC, true),
    bumpMap: finalizeBlueprint(bumpC, false),
    roughnessMap: finalizeBlueprint(roughC, false),
  };
}

/**
 * High-Craft Canted V-Tail Vertical Stabilizer Stealth RAM Texture (matches J-35 & F-35 tail markings)
 */
export function createFujiEmblemTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Have Glass V gunmetal vertical fin finish
  ctx.fillStyle = '#4B535D';
  ctx.fillRect(0, 0, size, size);

  // Subtle metallic tonal variation
  const g = ctx.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, 'rgba(120, 132, 146, 0.18)');
  g.addColorStop(1, 'rgba(30, 35, 42, 0.24)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Lighter stealth RAM leading-edge & tip strips
  ctx.fillStyle = 'rgba(148, 158, 170, 0.65)';
  ctx.fillRect(0, 0, 18, size);
  ctx.fillRect(0, 0, size, 14);

  // Crisp rudder hinge seam line
  ctx.strokeStyle = 'rgba(24, 28, 34, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(size * 0.68, 14);
  ctx.lineTo(size * 0.62, size);
  ctx.stroke();

  // Horizontal stealth structural RAM band
  ctx.strokeStyle = 'rgba(142, 152, 164, 0.58)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(18, size * 0.45);
  ctx.lineTo(size * 0.65, size * 0.45);
  ctx.stroke();

  // Low-visibility stencil tail code "JF-35"
  ctx.fillStyle = 'rgba(28, 33, 40, 0.68)';
  ctx.font = 'bold 28px monospace';
  ctx.fillText('JF35', 52, size * 0.64);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Iconic USAF Warthog Nose Shark-Mouth Decal Texture (transparent canvas for crisp fuselage wrap)
 */
export function createSharkMouthTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  // Dark olive/charcoal nose background band
  ctx.fillStyle = '#53606C';
  ctx.fillRect(0, 0, w, h);

  // Fierce crimson shark jaw
  ctx.fillStyle = '#B91C1C';
  ctx.beginPath();
  ctx.moveTo(22, 64);
  ctx.quadraticCurveTo(128, 22, 234, 64);
  ctx.quadraticCurveTo(128, 114, 22, 64);
  ctx.closePath();
  ctx.fill();

  ctx.lineWidth = 3;
  ctx.strokeStyle = '#181C20';
  ctx.stroke();

  // Sharp jagged white teeth rows
  ctx.fillStyle = '#F8FAFC';
  const teeth = 9;
  for (let i = 0; i < teeth; i++) {
    const t0 = 36 + (i / teeth) * 184;
    const t1 = 36 + ((i + 0.5) / teeth) * 184;
    const t2 = 36 + ((i + 1) / teeth) * 184;

    // Upper teeth
    ctx.beginPath();
    ctx.moveTo(t0, 48);
    ctx.lineTo(t1, 66);
    ctx.lineTo(t2, 48);
    ctx.closePath();
    ctx.fill();

    // Lower teeth
    ctx.beginPath();
    ctx.moveTo(t0 + 4, 86);
    ctx.lineTo(t1, 69);
    ctx.lineTo(t2 - 4, 86);
    ctx.closePath();
    ctx.fill();
  }

  // Twin fierce angled eyes above jaw
  [78, 178].forEach((ex, idx) => {
    ctx.save();
    ctx.translate(ex, 26);
    ctx.rotate(idx === 0 ? 0.25 : -0.25);
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  return finalizeTexture(canvas, true, maxAnisotropy, 1, 1);
}

/**
 * Wing Insignia Star-and-Bar & Panel Accent Texture
 */
export function createWingRoundelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Low-visibility tactical charcoal star-and-bar insignia
  ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
  ctx.fillRect(28, 48, 200, 32);
  ctx.fillStyle = 'rgba(186, 200, 214, 0.65)';
  ctx.fillRect(34, 58, 188, 12);

  ctx.fillStyle = 'rgba(30, 41, 59, 0.82)';
  ctx.beginPath();
  ctx.arc(128, 64, 34, 0, Math.PI * 2);
  ctx.fill();

  // 5-point star
  ctx.fillStyle = 'rgba(203, 213, 225, 0.8)';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 28 : 11;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = 128 + Math.cos(a) * r;
    const py = 64 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  return finalizeTexture(c, true, maxAnisotropy, 1, 1);
}

/**
 * Heavy Cast-Steel Desert-Olive Armored Tank PBR Texture Set
 * - Layered desert-olive & dusty ochre camo bands
 * - Welded steel plate seams, bolts, scratched paint edges & dust buildup
 */
export function createTankArmorTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 512;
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

  // Base dark tactical olive-drab armor
  ctx.fillStyle = '#4B5445';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#A8A8A8';
  rCtx.fillRect(0, 0, size, size);

  // Disruptive desert/charcoal camo bands
  const camoColors = ['rgba(128, 108, 76, 0.42)', 'rgba(42, 48, 40, 0.45)', 'rgba(94, 102, 82, 0.36)'];
  for (let i = 0; i < 22; i++) {
    const cx = hash2d(i, 4.1) * size;
    const cy = hash2d(i, 8.7) * size;
    ctx.fillStyle = camoColors[i % camoColors.length];
    ctx.beginPath();
    ctx.ellipse(
      cx,
      cy,
      45 + hash2d(i, 2.5) * 85,
      25 + hash2d(i, 6.2) * 55,
      hash2d(i, 1.9) * Math.PI,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Cast steel pitting & dust speckle
  for (let i = 0; i < 3600; i++) {
    const px = hash2d(i, 0.7) * size;
    const py = hash2d(i, 9.3) * size;
    const v = hash2d(i, 5.1);
    ctx.fillStyle = v > 0.65 ? 'rgba(205, 178, 132, 0.14)' : 'rgba(22, 26, 22, 0.16)';
    ctx.fillRect(px, py, 2, 2);
    bCtx.fillStyle = v > 0.5 ? '#969696' : '#6A6A6A';
    bCtx.fillRect(px, py, 2, 2);
  }

  // Heavy armor plate welds & hex bolts
  const grid = 128;
  for (let x = 0; x < size; x += grid) {
    ctx.fillStyle = 'rgba(20, 24, 20, 0.68)';
    ctx.fillRect(x, 0, 3, size);
    ctx.fillStyle = 'rgba(186, 194, 176, 0.25)';
    ctx.fillRect(x + 3, 0, 1, size);

    bCtx.fillStyle = '#202020';
    bCtx.fillRect(x, 0, 3, size);

    for (let y = 12; y < size; y += 22) {
      ctx.fillStyle = 'rgba(30, 34, 30, 0.7)';
      ctx.beginPath();
      ctx.arc(x + 10, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = '#E0E0E0';
      bCtx.beginPath();
      bCtx.arc(x + 10, y, 2.5, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  for (let y = 0; y < size; y += grid) {
    ctx.fillStyle = 'rgba(20, 24, 20, 0.65)';
    ctx.fillRect(0, y, size, 3);
    bCtx.fillStyle = '#222222';
    bCtx.fillRect(0, y, size, 3);
  }

  // Chipped metallic edge scratches (shiny low roughness!)
  for (let i = 0; i < 45; i++) {
    const sx = hash2d(i, 15.1) * size;
    const sy = hash2d(i, 3.9) * size;
    const len = 8 + hash2d(i, 7.2) * 26;
    const ang = hash2d(i, 11.4) * Math.PI;
    ctx.strokeStyle = 'rgba(180, 188, 186, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    ctx.stroke();

    rCtx.strokeStyle = '#383838';
    rCtx.lineWidth = 2;
    rCtx.beginPath();
    rCtx.moveTo(sx, sy);
    rCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    rCtx.stroke();
  }

  return {
    map: finalizeTexture(colC, true, maxAnisotropy, 1, 1),
    bumpMap: finalizeTexture(bumpC, false, maxAnisotropy, 1, 1),
    roughnessMap: finalizeTexture(roughC, false, maxAnisotropy, 1, 1),
  };
}

/**
 * Heavy Rubber-Cleat Tank Tread Texture + Bump Map
 */
export function createTankTreadTextures(maxAnisotropy: number): PbrTextureSet {
  const w = 128;
  const h = 256;
  const colC = document.createElement('canvas');
  colC.width = w;
  colC.height = h;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = w;
  bumpC.height = h;
  const bCtx = bumpC.getContext('2d')!;

  ctx.fillStyle = '#1E2124';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, w, h);

  // Horizontal steel track links & twin rubber road pads with desert sand dust in grooves
  for (let y = 0; y < h; y += 16) {
    // Dusty sand trapped between track links
    ctx.fillStyle = '#6E5A3E';
    ctx.fillRect(0, y, w, 3);
    bCtx.fillStyle = '#181818';
    bCtx.fillRect(0, y, w, 3);

    // Raised metallic track shoe
    ctx.fillStyle = '#2B3036';
    ctx.fillRect(4, y + 3, w - 8, 12);
    bCtx.fillStyle = '#B0B0B0';
    bCtx.fillRect(4, y + 3, w - 8, 12);

    // Twin raised rubber cleats
    ctx.fillStyle = '#191C20';
    ctx.fillRect(14, y + 5, 42, 8);
    ctx.fillRect(72, y + 5, 42, 8);
    bCtx.fillStyle = '#F2F2F2';
    bCtx.fillRect(14, y + 5, 42, 8);
    bCtx.fillRect(72, y + 5, 42, 8);
  }

  return {
    map: finalizeTexture(colC, true, maxAnisotropy, 1, 4),
    bumpMap: finalizeTexture(bumpC, false, maxAnisotropy, 1, 4),
  };
}

/**
 * Woven Tactical Fabric / Plate-Carrier Gear Texture for Infantry
 */
export function createInfantryGearBump(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // MOLLE webbing horizontal straps & ballistic vest pouches
  for (let y = 8; y < size; y += 16) {
    ctx.fillStyle = '#B8B8B8';
    ctx.fillRect(0, y, size, 6);
    ctx.fillStyle = '#484848';
    ctx.fillRect(0, y + 6, size, 2);
  }
  for (let x = 0; x < size; x += 24) {
    ctx.fillStyle = '#505050';
    ctx.fillRect(x, 0, 2, size);
  }
  return finalizeTexture(c, false, maxAnisotropy, 1, 1);
}

/**
 * Stratified Desert Sandstone Rock Albedo & Bump Texture Set
 */
export function createSandstoneRockTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 256;
  const colC = document.createElement('canvas');
  colC.width = size;
  colC.height = size;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d')!;

  ctx.fillStyle = '#B99268';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Horizontal sedimentary rock strata bands
  for (let y = 0; y < size; y += 4) {
    const wave = Math.sin(y * 0.14) * 0.5 + 0.5;
    const tone = Math.floor(150 + wave * 42);
    ctx.fillStyle = `rgba(${tone}, ${Math.floor(tone * 0.72)}, ${Math.floor(tone * 0.48)}, 0.45)`;
    ctx.fillRect(0, y, size, 4);

    const bVal = Math.floor(90 + wave * 90);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fillRect(0, y, size, 3);
  }

  // Cracks & pitted sandstone grain
  for (let i = 0; i < 1200; i++) {
    const px = hash2d(i, 3.3) * size;
    const py = hash2d(i, 8.1) * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(82, 54, 30, 0.25)' : 'rgba(235, 206, 165, 0.2)';
    ctx.fillRect(px, py, 2, 2);
    bCtx.fillStyle = i % 2 === 0 ? '#3E3E3E' : '#C8C8C8';
    bCtx.fillRect(px, py, 2, 2);
  }

  return {
    map: finalizeTexture(colC, true, maxAnisotropy, 1, 1),
    bumpMap: finalizeTexture(bumpC, false, maxAnisotropy, 1, 1),
  };
}

/**
 * Conifer Pine-Needle Bough Texture & Bump Map
 */
export function createPineFoliageTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 256;
  const colC = document.createElement('canvas');
  colC.width = size;
  colC.height = size;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d')!;

  ctx.fillStyle = '#3A5334';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, size, size);

  // Layered needle clusters radiating downward
  for (let i = 0; i < 650; i++) {
    const x = hash2d(i, 1.7) * size;
    const y = hash2d(i, 6.4) * size;
    const ang = Math.PI * 0.5 + (hash2d(i, 4.9) - 0.5) * 1.3;
    const len = 8 + hash2d(i, 9.2) * 14;
    const bright = hash2d(i, 2.8);

    ctx.strokeStyle =
      bright > 0.65
        ? 'rgba(116, 152, 92, 0.72)'
        : bright > 0.3
          ? 'rgba(72, 104, 62, 0.75)'
          : 'rgba(34, 52, 32, 0.8)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();

    bCtx.strokeStyle = bright > 0.5 ? '#DFDFDF' : '#303030';
    bCtx.lineWidth = 2.2;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();
  }

  return {
    map: finalizeTexture(colC, true, maxAnisotropy, 2, 2),
    bumpMap: finalizeTexture(bumpC, false, maxAnisotropy, 2, 2),
  };
}

/**
 * Luminous radial energy glow sprite texture for danmaku orbs, explosions, and pickups
 */
export function createEnergyGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.28, 'rgba(255, 255, 255, 0.85)');
  g.addColorStop(0.62, 'rgba(255, 255, 255, 0.25)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Crisp holographic tactical unit ground ring texture (soft glow + compass ticks)
 */
export function createTacticalRingTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Soft radial halo
  const g = ctx.createRadialGradient(64, 64, 34, 64, 64, 60);
  g.addColorStop(0, 'rgba(255, 255, 255, 0)');
  g.addColorStop(0.45, 'rgba(255, 255, 255, 0.22)');
  g.addColorStop(0.65, 'rgba(255, 255, 255, 0.92)');
  g.addColorStop(0.8, 'rgba(255, 255, 255, 0.25)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // 4 cardinal tactical notches
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.fillRect(62, 6, 4, 14);
  ctx.fillRect(62, 108, 4, 14);
  ctx.fillRect(6, 62, 14, 4);
  ctx.fillRect(108, 62, 14, 4);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
