import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  createAirframeTextures,
  createEnergyGlowTexture,
  createFujiEmblemTexture,
  createInfantryGearBump,
  createPineFoliageTextures,
  createSandstoneRockTextures,
  createSharkMouthTexture,
  createStealthRamTextures,
  createTacticalRingTexture,
  createTankArmorTextures,
  createTankTreadTextures,
  createWingRoundelTexture,
} from './textures3d';

export interface WarthogModel {
  root: THREE.Group;
  gatlingBarrels: THREE.Group;
  turbineFans: THREE.Mesh[];
  wingBombs: THREE.Mesh[];
  afterburners: THREE.Mesh[];
  afterburnerInner: THREE.Mesh[];
  afterburnerDiamonds: THREE.Mesh[];
  exhaustRings: THREE.Mesh[];
  afterburnerHalo: THREE.Mesh[];
  airbrakeFlaps: THREE.Mesh[];
  bombBayGlow: THREE.Mesh;
  afterburnerLight: THREE.PointLight;
  muzzleFlash: THREE.Group;
  muzzleLight: THREE.PointLight;
  hitOverlay: THREE.Mesh;
  groundShadow: THREE.Mesh;
  coreMarker: THREE.Mesh;
  grazeRing: THREE.Mesh;
}

export interface Tank3DModel {
  root: THREE.Group;
  turret: THREE.Group;
  muzzleFlash: THREE.Mesh;
  chargeGlow: THREE.Mesh;
  laserLine: THREE.Line;
  hpBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
  hitFlashMesh: THREE.Mesh;
}

export interface Bunker3DModel {
  root: THREE.Group;
  radarDish: THREE.Group;
  beaconRing: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
  hitFlashMesh: THREE.Mesh;
}

export interface FuelDepot3DModel {
  root: THREE.Group;
  coreGlow: THREE.Mesh;
  beaconRing: THREE.Mesh;
  hitFlashMesh: THREE.Mesh;
}

export interface SupplyPod3DModel {
  root: THREE.Group;
  crate: THREE.Group;
  parachute: THREE.Group;
  beaconRing: THREE.Mesh;
}

export interface Boss3DModel {
  root: THREE.Group;
  turretLeft: THREE.Group;
  turretRight: THREE.Group;
  reactorCore: THREE.Mesh;
  radarDish: THREE.Group;
  shieldRing: THREE.Mesh;
  hitFlashMesh: THREE.Mesh;
  hpBarFill: THREE.Mesh;
}

export interface WingmanDrone3DModel {
  root: THREE.Group;
  thruster: THREE.Mesh;
  leftStrobe: THREE.Mesh;
  rightStrobe: THREE.Mesh;
}

/**
 * Sculpted 3D Mk-82 500-lb General-Purpose Bomb geometry (facing -Z along flight path)
 */
export function buildMk82BombGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const profile = [
    new THREE.Vector2(0.01, -0.92),
    new THREE.Vector2(0.14, -0.68),
    new THREE.Vector2(0.22, -0.32),
    new THREE.Vector2(0.22, 0.25),
    new THREE.Vector2(0.13, 0.72),
    new THREE.Vector2(0.08, 0.92),
  ];
  const body = new THREE.LatheGeometry(profile, 10);
  body.rotateX(Math.PI / 2);
  parts.push(prepPart(body));

  // Cruciform tail stabilizing fins
  const finH = new THREE.BoxGeometry(0.56, 0.04, 0.36);
  finH.translate(0, 0, 0.74);
  parts.push(prepPart(finH));

  const finV = new THREE.BoxGeometry(0.04, 0.56, 0.36);
  finV.translate(0, 0, 0.74);
  parts.push(prepPart(finV));

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  g.addColorStop(0, 'rgba(24, 16, 8, 0.62)');
  g.addColorStop(0.5, 'rgba(24, 16, 8, 0.28)');
  g.addColorStop(1, 'rgba(24, 16, 8, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCraterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(96, 96, 8, 96, 96, 90);
  g.addColorStop(0, 'rgba(12, 10, 8, 0.94)');
  g.addColorStop(0.32, 'rgba(34, 24, 16, 0.78)');
  g.addColorStop(0.62, 'rgba(84, 58, 34, 0.36)');
  g.addColorStop(1, 'rgba(84, 58, 34, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 192, 192);

  // Radial scorch blast rays
  ctx.save();
  ctx.translate(96, 96);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + (i % 3) * 0.12;
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(20, 15, 10, 0.32)';
    ctx.fillRect(16, -2.5, 42 + (i % 4) * 9, 5);
    ctx.rotate(-a);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Normalize BufferGeometry before merging (non-indexed, ensuring position/normal/uv exist)
 */
function prepPart(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  geo.dispose();
  return g;
}

/**
 * Builds sculpted organic conifer bough geometry (irregular radial branches instead of smooth cone)
 */
export function buildOrganicPineTierGeometry(
  baseRadius: number,
  height: number,
  yOffset: number
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(baseRadius, height, 14, 3, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.sqrt(x * x + z * z);
    if (r > 0.08) {
      const ang = Math.atan2(z, x);
      // 7 organic drooping bough lobes
      const lobe = 1 + Math.sin(ang * 7) * 0.2 + Math.cos(ang * 3 + y * 2) * 0.1;
      const droop = Math.max(0, 1 - (y + height * 0.5) / height) * Math.sin(ang * 7) * 0.24;
      pos.setXYZ(i, x * lobe, y - Math.abs(droop), z * lobe);
    }
  }
  geo.translate(0, yOffset, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds stratified angular sandstone boulder outcrop (replaces smooth Dodecahedron)
 */
export function buildStratifiedBoulderGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1.45, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    // Flatten top slightly like eroded desert mesa rock + terraced strata ledges
    const strata = 1 + Math.sin(y * 5.2) * 0.12 + Math.cos(ang * 3) * 0.14;
    const ny = y > 0.55 ? 0.55 + (y - 0.55) * 0.42 : y * 0.82;
    pos.setXYZ(i, x * 1.24 * strata, ny, z * 1.06 * strata);
  }
  geo.translate(0, 0.52, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds detailed multi-part sculpted infantry geometries (for zero-overhead InstancedMesh rendering)
 */
export function buildSculptedSoldierGeometries(): {
  bodyGeo: THREE.BufferGeometry;
  helmGeo: THREE.BufferGeometry;
  rifleGeo: THREE.BufferGeometry;
} {
  // 1. Armored torso + shoulders + plate carrier + backpack + twin planted boots/legs
  const parts: THREE.BufferGeometry[] = [];

  const leftLeg = new THREE.CapsuleGeometry(0.11, 0.34, 4, 6);
  leftLeg.translate(-0.14, 0.22, 0.04);
  parts.push(prepPart(leftLeg));

  const rightLeg = new THREE.CapsuleGeometry(0.11, 0.34, 4, 6);
  rightLeg.translate(0.14, 0.22, -0.05);
  parts.push(prepPart(rightLeg));

  const torso = new THREE.BoxGeometry(0.56, 0.52, 0.34);
  torso.translate(0, 0.64, 0);
  parts.push(prepPart(torso));

  // Tactical plate carrier chest rig
  const vest = new THREE.BoxGeometry(0.46, 0.38, 0.4);
  vest.translate(0, 0.67, -0.02);
  parts.push(prepPart(vest));

  // Field rucksack backpack
  const pack = new THREE.BoxGeometry(0.38, 0.38, 0.22);
  pack.translate(0, 0.68, 0.24);
  parts.push(prepPart(pack));

  // Left & Right armored shoulder pauldrons
  const shL = new THREE.SphereGeometry(0.15, 7, 6);
  shL.translate(-0.33, 0.8, 0);
  parts.push(prepPart(shL));

  const shR = new THREE.SphereGeometry(0.15, 7, 6);
  shR.translate(0.33, 0.8, -0.06);
  parts.push(prepPart(shR));

  const bodyGeo = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());

  // 2. Sculpted tactical combat helmet with brim & wrap-around goggles
  const hParts: THREE.BufferGeometry[] = [];
  const dome = new THREE.SphereGeometry(0.24, 10, 8);
  dome.scale(1.02, 0.94, 1.08);
  dome.translate(0, 1.06, 0);
  hParts.push(prepPart(dome));

  const brim = new THREE.CylinderGeometry(0.26, 0.27, 0.08, 10);
  brim.translate(0, 1.01, -0.02);
  hParts.push(prepPart(brim));

  const visor = new THREE.BoxGeometry(0.28, 0.08, 0.12);
  visor.translate(0, 1.01, -0.22);
  hParts.push(prepPart(visor));

  const helmGeo = mergeGeometries(hParts, false);
  hParts.forEach((p) => p.dispose());

  // 3. Detailed carbine assault rifle silhouette (stock, receiver, barrel, curved mag)
  const rParts: THREE.BufferGeometry[] = [];
  const receiver = new THREE.BoxGeometry(0.09, 0.14, 0.56);
  receiver.translate(0.28, 0.68, -0.26);
  rParts.push(prepPart(receiver));

  const barrel = new THREE.CylinderGeometry(0.028, 0.032, 0.52, 6);
  barrel.rotateX(Math.PI / 2);
  barrel.translate(0.28, 0.7, -0.74);
  rParts.push(prepPart(barrel));

  const mag = new THREE.BoxGeometry(0.06, 0.22, 0.1);
  mag.rotateX(0.25);
  mag.translate(0.28, 0.54, -0.34);
  rParts.push(prepPart(mag));

  const stock = new THREE.BoxGeometry(0.07, 0.14, 0.24);
  stock.translate(0.28, 0.67, 0.1);
  rParts.push(prepPart(stock));

  const rifleGeo = mergeGeometries(rParts, false);
  rParts.forEach((p) => p.dispose());

  return { bodyGeo, helmGeo, rifleGeo };
}

export class Shared3DAssets {
  public readonly shadowTex: THREE.CanvasTexture;
  public readonly craterTex: THREE.CanvasTexture;
  public readonly glowTex: THREE.CanvasTexture;
  public readonly ringTex: THREE.CanvasTexture;
  private readonly disposableTextures: THREE.Texture[] = [];

  // PBR Materials with procedural Albedo + Bump + Roughness maps
  public readonly matAirframe: THREE.MeshPhysicalMaterial;
  public readonly matAirframeDark: THREE.MeshStandardMaterial;
  public readonly matFacetedRam: THREE.MeshPhysicalMaterial;
  public readonly matFacetedRamLight: THREE.MeshPhysicalMaterial;
  public readonly matIntakeDuct: THREE.MeshStandardMaterial;
  public readonly matVerticalFin: THREE.MeshPhysicalMaterial;
  public readonly matStealthTrim: THREE.MeshStandardMaterial;
  public readonly matNozzleTitanium: THREE.MeshStandardMaterial;
  public readonly matEotsCrystal: THREE.MeshPhysicalMaterial;
  public readonly matSharkMouth: THREE.MeshStandardMaterial;
  public readonly matWingRoundel: THREE.MeshBasicMaterial;
  public readonly matMissileWhite: THREE.MeshStandardMaterial;
  public readonly matOrdnanceOlive: THREE.MeshStandardMaterial;
  public readonly matSteelGunmetal: THREE.MeshStandardMaterial;
  public readonly matCanopy: THREE.MeshPhysicalMaterial;
  public readonly matCanopyFrame: THREE.MeshStandardMaterial;
  public readonly matCockpitHud: THREE.MeshBasicMaterial;
  public readonly matExhaustGlow: THREE.MeshBasicMaterial;
  public readonly matExhaustRing: THREE.MeshBasicMaterial;
  public readonly matAfterburnerOuter: THREE.MeshBasicMaterial;
  public readonly matAfterburnerInner: THREE.MeshBasicMaterial;
  public readonly matShockDiamond: THREE.MeshBasicMaterial;
  public readonly matAfterburnerHalo: THREE.MeshBasicMaterial;
  public readonly matNavRed: THREE.MeshBasicMaterial;
  public readonly matNavGreen: THREE.MeshBasicMaterial;

  public readonly matTankHull: THREE.MeshStandardMaterial;
  public readonly matTankTurret: THREE.MeshStandardMaterial;
  public readonly matTankTrack: THREE.MeshStandardMaterial;
  public readonly matTankRoadWheel: THREE.MeshStandardMaterial;
  public readonly matTankRedAccent: THREE.MeshStandardMaterial;
  public readonly matTankOptic: THREE.MeshPhysicalMaterial;
  public readonly matTankHeadlight: THREE.MeshBasicMaterial;
  public readonly matWreckChar: THREE.MeshStandardMaterial;

  public readonly matFriendlyBody: THREE.MeshStandardMaterial;
  public readonly matFriendlyHelmet: THREE.MeshStandardMaterial;
  public readonly matFriendlyRing: THREE.MeshBasicMaterial;
  public readonly matEnemyBody: THREE.MeshStandardMaterial;
  public readonly matEnemyHelmet: THREE.MeshStandardMaterial;
  public readonly matEnemyRing: THREE.MeshBasicMaterial;
  public readonly matRifle: THREE.MeshStandardMaterial;

  public readonly matPineTrunk: THREE.MeshStandardMaterial;
  public readonly matPineFoliage: THREE.MeshStandardMaterial;
  public readonly matBoulder: THREE.MeshStandardMaterial;
  public readonly matCrater: THREE.MeshBasicMaterial;

  public readonly matTracerGau8: THREE.MeshBasicMaterial;
  public readonly matTracerFriendly: THREE.MeshBasicMaterial;
  public readonly matTracerEnemy: THREE.MeshBasicMaterial;
  public readonly matShellTank: THREE.MeshBasicMaterial;
  public readonly matShellAA: THREE.MeshBasicMaterial;
  public readonly matDanmakuCore: THREE.MeshBasicMaterial;
  public readonly matDanmakuHalo: THREE.MeshBasicMaterial;
  public readonly matPickupCore: THREE.MeshBasicMaterial;
  public readonly matPickupHalo: THREE.MeshBasicMaterial;
  public readonly matBunkerConcrete: THREE.MeshStandardMaterial;
  public readonly matBunkerSteel: THREE.MeshStandardMaterial;
  public readonly matBombBody: THREE.MeshStandardMaterial;
  public readonly matBombBand: THREE.MeshBasicMaterial;

  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];

  constructor(isSoftwareGl: boolean, maxAnisotropy = 4) {
    this.shadowTex = this.trackTex(createSoftShadowTexture());
    this.craterTex = this.trackTex(createCraterTexture());
    this.glowTex = this.trackTex(createEnergyGlowTexture());
    this.ringTex = this.trackTex(createTacticalRingTexture());

    const airTex = createAirframeTextures(maxAnisotropy);
    this.trackTex(airTex.map);
    this.trackTex(airTex.bumpMap);
    if (airTex.roughnessMap) this.trackTex(airTex.roughnessMap);

    const stealthTex = createStealthRamTextures(maxAnisotropy);
    this.trackTex(stealthTex.map);
    this.trackTex(stealthTex.bumpMap);
    if (stealthTex.roughnessMap) this.trackTex(stealthTex.roughnessMap);

    const sharkTex = this.trackTex(createSharkMouthTexture(maxAnisotropy));
    const fujiEmblemTex = this.trackTex(createFujiEmblemTexture(maxAnisotropy));
    void createWingRoundelTexture;

    const tankTex = createTankArmorTextures(maxAnisotropy);
    this.trackTex(tankTex.map);
    this.trackTex(tankTex.bumpMap);
    if (tankTex.roughnessMap) this.trackTex(tankTex.roughnessMap);

    const treadTex = createTankTreadTextures(maxAnisotropy);
    this.trackTex(treadTex.map);
    this.trackTex(treadTex.bumpMap);

    const gearBump = this.trackTex(createInfantryGearBump(maxAnisotropy));

    const rockTex = createSandstoneRockTextures(maxAnisotropy);
    this.trackTex(rockTex.map);
    this.trackTex(rockTex.bumpMap);

    const pineTex = createPineFoliageTextures(maxAnisotropy);
    this.trackTex(pineTex.map);
    this.trackTex(pineTex.bumpMap);

    // Authentic F-35 Have Glass V Dark Metallic Stealth RAM PBR Materials
    this.matAirframe = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: stealthTex.map,
        bumpMap: stealthTex.bumpMap,
        bumpScale: 0.085,
        roughnessMap: stealthTex.roughnessMap,
        metalness: 0.66,
        roughness: 0.38,
        clearcoat: 0.36,
        clearcoatRoughness: 0.28,
      })
    );
    this.matAirframeDark = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x323942,
        metalness: 0.62,
        roughness: 0.44,
      })
    );
    // Crisp flat-shaded Radar-Absorbent (RAM) faceted stealth armor material
    this.matFacetedRam = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x434d5a,
        metalness: 0.72,
        roughness: 0.32,
        clearcoat: 0.44,
        clearcoatRoughness: 0.22,
        flatShading: true,
      })
    );
    // Pale Have Glass V RAM sawtooth edge & intake lip coating
    this.matFacetedRamLight = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x6b7787,
        metalness: 0.56,
        roughness: 0.4,
        clearcoat: 0.3,
        clearcoatRoughness: 0.3,
        flatShading: true,
      })
    );
    // Deep matte-black S-duct radar-blocker intake interior
    this.matIntakeDuct = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x090b10,
        metalness: 0.35,
        roughness: 0.85,
      })
    );
    this.matVerticalFin = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: fujiEmblemTex,
        metalness: 0.62,
        roughness: 0.42,
        clearcoat: 0.26,
        clearcoatRoughness: 0.36,
      })
    );
    this.matStealthTrim = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7b8592,
        metalness: 0.42,
        roughness: 0.52,
      })
    );
    this.matNozzleTitanium = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x262b33,
        metalness: 0.88,
        roughness: 0.28,
      })
    );
    this.matEotsCrystal = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x1e3a5f,
        emissive: 0x0c4a6e,
        emissiveIntensity: 0.35,
        metalness: 0.2,
        roughness: 0.04,
        clearcoat: 1.0,
        ior: 1.76,
      })
    );
    this.matSharkMouth = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: sharkTex,
        metalness: 0.25,
        roughness: 0.52,
      })
    );
    this.matWingRoundel = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: fujiEmblemTex,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
      })
    );
    this.matMissileWhite = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.22, roughness: 0.34 })
    );
    this.matOrdnanceOlive = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x48583e, metalness: 0.18, roughness: 0.72 })
    );
    this.matSteelGunmetal = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x181c22, metalness: 0.9, roughness: 0.24 })
    );
    // Authentic F-35 Metallic Gold-Bronze Radar-Absorbent Bubble Canopy (matches video frames 00:05 - 00:32)
    this.matCanopy = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x9c7b4d,
        emissive: 0x2b1d0d,
        emissiveIntensity: 0.18,
        metalness: 0.32,
        roughness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        iridescence: isSoftwareGl ? 0 : 0.85,
        iridescenceIOR: 1.38,
        iridescenceThicknessRange: [180, 440],
        ior: 1.54,
        transmission: isSoftwareGl ? 0 : 0.32,
        opacity: isSoftwareGl ? 0.82 : 0.9,
        transparent: true,
      })
    );
    this.matCanopyFrame = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2a3038, metalness: 0.68, roughness: 0.32 })
    );
    // Iconic J-35 Glowing Emerald-Jade Holographic Cockpit HUD Combiner (matches video frames 00:17 - 00:24)
    this.matCockpitHud = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.92 })
    );
    this.matExhaustGlow = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffd175 }));
    this.matExhaustRing = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffa73b,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    // Glowing layered Mach thermal outer plume, cerulean inner core, and pulsing shock diamonds
    this.matAfterburnerOuter = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff8a30,
        transparent: true,
        opacity: 0.76,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.matAfterburnerInner = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x60a5fa,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.matShockDiamond = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.matAfterburnerHalo = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff9436,
        map: this.glowTex,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.matNavRed = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    this.matNavGreen = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e }));

    // Cast-Steel Armored Tank Materials
    this.matTankHull = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: tankTex.map,
        bumpMap: tankTex.bumpMap,
        bumpScale: 0.09,
        roughnessMap: tankTex.roughnessMap,
        metalness: 0.38,
        roughness: 0.74,
      })
    );
    this.matTankTurret = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb7c2ae,
        map: tankTex.map,
        bumpMap: tankTex.bumpMap,
        bumpScale: 0.08,
        roughnessMap: tankTex.roughnessMap,
        metalness: 0.45,
        roughness: 0.62,
      })
    );
    this.matTankTrack = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: treadTex.map,
        bumpMap: treadTex.bumpMap,
        bumpScale: 0.14,
        metalness: 0.24,
        roughness: 0.9,
      })
    );
    this.matTankRoadWheel = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2d3330, metalness: 0.55, roughness: 0.48 })
    );
    this.matTankRedAccent = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc81e1e, metalness: 0.16, roughness: 0.54 })
    );
    this.matTankOptic = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xdc2626,
        metalness: 0.2,
        roughness: 0.08,
        clearcoat: 1.0,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.6,
      })
    );
    this.matTankHeadlight = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xfef3c7 }));
    this.matWreckChar = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x242220,
        bumpMap: tankTex.bumpMap,
        bumpScale: 0.12,
        metalness: 0.25,
        roughness: 0.95,
      })
    );

    // Infantry Materials with tactical plate-carrier bump map & holographic ground rings
    this.matFriendlyBody = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0369a1,
        bumpMap: gearBump,
        bumpScale: 0.08,
        metalness: 0.14,
        roughness: 0.82,
      })
    );
    this.matFriendlyHelmet = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.32, roughness: 0.36 })
    );
    this.matFriendlyRing = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        map: this.ringTex,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );

    this.matEnemyBody = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x991b1b,
        bumpMap: gearBump,
        bumpScale: 0.08,
        metalness: 0.14,
        roughness: 0.82,
      })
    );
    this.matEnemyHelmet = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.3, roughness: 0.38 })
    );
    this.matEnemyRing = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        map: this.ringTex,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    this.matRifle = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1b2026, metalness: 0.78, roughness: 0.28 })
    );

    // Desert Conifers & Stratified Sandstone Boulders
    this.matPineTrunk = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5c422c,
        bumpMap: rockTex.bumpMap,
        bumpScale: 0.12,
        metalness: 0.04,
        roughness: 0.94,
      })
    );
    this.matPineFoliage = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: pineTex.map,
        bumpMap: pineTex.bumpMap,
        bumpScale: 0.18,
        metalness: 0.04,
        roughness: 0.86,
      })
    );
    this.matBoulder = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: rockTex.map,
        bumpMap: rockTex.bumpMap,
        bumpScale: 0.18,
        metalness: 0.06,
        roughness: 0.88,
        flatShading: true,
      })
    );
    this.matCrater = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.craterTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );

    // Tracers & Luminous Bullet-Hell Orbs
    this.matTracerGau8 = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    this.matTracerFriendly = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    this.matTracerEnemy = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xf87171 }));
    this.matShellTank = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xf97316 }));
    this.matShellAA = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
    this.matDanmakuCore = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.matDanmakuHalo = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.matPickupCore = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xecfdf5 }));
    this.matPickupHalo = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.matBunkerConcrete = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb9aa92,
        map: rockTex.map,
        bumpMap: rockTex.bumpMap,
        bumpScale: 0.14,
        metalness: 0.08,
        roughness: 0.9,
      })
    );
    this.matBunkerSteel = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b444f,
        bumpMap: airTex.bumpMap,
        bumpScale: 0.08,
        metalness: 0.62,
        roughness: 0.42,
      })
    );
    this.matBombBody = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3f4e36,
        metalness: 0.35,
        roughness: 0.55,
      })
    );
    this.matBombBand = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
  }

  public trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposableGeos.push(g);
    return g;
  }

  public trackMat<T extends THREE.Material>(m: T): T {
    this.disposableMats.push(m);
    return m;
  }

  private trackTex<T extends THREE.Texture>(t: T): T {
    this.disposableTextures.push(t);
    return t;
  }

  /**
   * Builds a continuous, watertight aerospace-lofted 5th-gen stealth fuselage (J-35 twin-engine × F-35 chines)
   * with sharp specular horizontal chine creases, twin aft engine fairings, and exact orthographic blueprint UVs.
   */
  private buildLoftedStealthFuselage(): THREE.BufferGeometry {
    interface FuseStation {
      z: number;
      chineW: number;
      chineY: number;
      topY: number;
      twinBump: number;
      bellyW: number;
      bellyY: number;
    }

    // Authentic 1.45:1 length-to-wingspan 5th-gen stealth longitudinal cross-section loft
    const stations: FuseStation[] = [
      { z: -5.95, chineW: 0.015, chineY: 0.02, topY: 0.03, twinBump: 0.0, bellyW: 0.01, bellyY: 0.01 },
      { z: -5.35, chineW: 0.28, chineY: 0.02, topY: 0.16, twinBump: 0.0, bellyW: 0.16, bellyY: -0.1 },
      { z: -4.55, chineW: 0.56, chineY: 0.03, topY: 0.3, twinBump: 0.0, bellyW: 0.34, bellyY: -0.22 },
      { z: -3.65, chineW: 0.78, chineY: 0.06, topY: 0.43, twinBump: 0.0, bellyW: 0.5, bellyY: -0.32 },
      { z: -2.7, chineW: 0.96, chineY: 0.1, topY: 0.48, twinBump: 0.0, bellyW: 0.64, bellyY: -0.38 },
      { z: -1.75, chineW: 1.48, chineY: 0.12, topY: 0.5, twinBump: 0.04, bellyW: 0.96, bellyY: -0.44 },
      { z: -0.7, chineW: 1.56, chineY: 0.1, topY: 0.62, twinBump: 0.08, bellyW: 1.06, bellyY: -0.47 },
      { z: 0.45, chineW: 1.56, chineY: 0.08, topY: 0.58, twinBump: 0.12, bellyW: 1.08, bellyY: -0.47 },
      { z: 1.65, chineW: 1.48, chineY: 0.06, topY: 0.44, twinBump: 0.22, bellyW: 1.02, bellyY: -0.42 },
      { z: 2.75, chineW: 1.36, chineY: 0.06, topY: 0.3, twinBump: 0.26, bellyW: 0.94, bellyY: -0.34 },
      { z: 3.62, chineW: 1.18, chineY: 0.07, topY: 0.22, twinBump: 0.24, bellyW: 0.84, bellyY: -0.25 },
      { z: 3.92, chineW: 1.06, chineY: 0.08, topY: 0.18, twinBump: 0.18, bellyW: 0.78, bellyY: -0.18 },
    ];

    const uX = (x: number) => (x + 4.2) / 8.4;
    const vZ = (z: number) => 1.0 - (z + 6.2) / 11.0;

    // Generate upper cross-section points from Left (-X) to Right (+X) (9 smooth dorsal points)
    const upperProfile = (st: FuseStation): Array<[number, number, number]> => {
      const w = st.chineW;
      const cy = st.chineY;
      const ty = st.topY;
      const tb = st.twinBump;
      // Muscular sculpted F-35 dorsal deck smoothly splitting into J-35 twin engine humps aft
      const hOuter = cy + (ty - cy) * 0.42 + tb * 0.35;
      const hTwin = cy + (ty - cy) * 0.84 + tb * 1.12;
      const hInner = cy + (ty - cy) * 0.95 + tb * 0.48;
      return [
        [-w, cy, st.z],
        [-w * 0.78, hOuter, st.z],
        [-w * 0.5, hTwin, st.z],
        [-w * 0.22, hInner, st.z],
        [0, ty, st.z],
        [w * 0.22, hInner, st.z],
        [w * 0.5, hTwin, st.z],
        [w * 0.78, hOuter, st.z],
        [w, cy, st.z],
      ];
    };

    // Generate lower faceted stealth belly from Left (-X) to Right (+X) (5 crisp ventral facets)
    const lowerProfile = (st: FuseStation): Array<[number, number, number]> => [
      [-st.chineW, st.chineY, st.z],
      [-st.bellyW, st.bellyY, st.z],
      [0, st.bellyY - 0.03, st.z],
      [st.bellyW, st.bellyY, st.z],
      [st.chineW, st.chineY, st.z],
    ];

    const buildLoftSurface = (
      rings: Array<Array<[number, number, number]>>,
      invertWinding: boolean
    ): THREE.BufferGeometry => {
      const cols = rings[0].length;
      const rows = rings.length;
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const [x, y, z] = rings[r][c];
          positions.push(x, y, z);
          uvs.push(uX(x), vZ(z));
        }
      }

      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
          const a = r * cols + c;
          const b = r * cols + (c + 1);
          const d = (r + 1) * cols + c;
          const e = (r + 1) * cols + (c + 1);
          if (!invertWinding) {
            indices.push(a, d, e, a, e, b);
          } else {
            indices.push(a, e, d, a, b, e);
          }
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    const upperRings = stations.map(upperProfile);
    const lowerRings = stations.map(lowerProfile);

    // Separate upper & lower meshes before merging so the horizontal stealth chine keeps a razor crease!
    const upperGeo = prepPart(buildLoftSurface(upperRings, false));
    const lowerGeo = prepPart(buildLoftSurface(lowerRings, true));

    // Close aft engine bulkhead cleanly
    const lastU = upperRings[upperRings.length - 1];
    const lastL = lowerRings[lowerRings.length - 1];
    const capPos: number[] = [];
    const capUvs: number[] = [];
    const capCenter: [number, number, number] = [0, 0.08, stations[stations.length - 1].z];
    const ringLoop = [...lastU, ...lastL.slice(0, -1).reverse()];
    for (let i = 0; i < ringLoop.length; i++) {
      const p1 = ringLoop[i];
      const p2 = ringLoop[(i + 1) % ringLoop.length];
      capPos.push(
        capCenter[0],
        capCenter[1],
        capCenter[2],
        p2[0],
        p2[1],
        p2[2],
        p1[0],
        p1[1],
        p1[2]
      );
      capUvs.push(0.5, 0.08, uX(p2[0]), vZ(p2[2]), uX(p1[0]), vZ(p1[2]));
    }
    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
    capGeo.setAttribute('uv', new THREE.Float32BufferAttribute(capUvs, 2));
    capGeo.computeVertexNormals();

    const merged = mergeGeometries([upperGeo, lowerGeo, prepPart(capGeo)], false);
    upperGeo.dispose();
    lowerGeo.dispose();
    return merged;
  }

  /**
   * Builds a true 3D supersonic diamond-airfoil swept wing or horizontal stabilator with razor leading/trailing edges
   * and exact orthographic blueprint UV mapping.
   */
  private buildAirfoilWing(
    side: 1 | -1,
    rootX: number,
    tipX: number,
    rootLE: number,
    rootTE: number,
    tipLE: number,
    tipTE: number,
    rootThick: number,
    tipThick: number,
    rootY: number,
    tipY: number
  ): THREE.BufferGeometry {
    const uX = (x: number) => (x + 4.2) / 8.4;
    const vZ = (z: number) => 1.0 - (z + 6.2) / 11.0;

    // 4-point supersonic diamond airfoil chord profile (sharp LE, 32% peak ridge, 68% aft shoulder, sharp TE)
    const chordFracs = [0.0, 0.32, 0.68, 1.0];
    const thickFracs = [0.0, 1.0, 0.42, 0.0];

    const sampleChord = (s: number, upper: boolean): Array<[number, number, number]> => {
      const x = side * THREE.MathUtils.lerp(rootX, tipX, s);
      const zLE = THREE.MathUtils.lerp(rootLE, tipLE, s);
      const zTE = THREE.MathUtils.lerp(rootTE, tipTE, s);
      const yMid = THREE.MathUtils.lerp(rootY, tipY, s);
      const thick = THREE.MathUtils.lerp(rootThick, tipThick, s);
      const sign = upper ? 1 : -1;
      return chordFracs.map((cf, i) => [
        x,
        yMid + sign * thick * 0.5 * thickFracs[i],
        THREE.MathUtils.lerp(zLE, zTE, cf),
      ]);
    };

    const parts: THREE.BufferGeometry[] = [];
    const buildQuadStrip = (
      aRow: Array<[number, number, number]>,
      bRow: Array<[number, number, number]>,
      flip: boolean
    ) => {
      const pos: number[] = [];
      const uvs: number[] = [];
      for (let i = 0; i < aRow.length - 1; i++) {
        const p00 = aRow[i];
        const p01 = aRow[i + 1];
        const p10 = bRow[i];
        const p11 = bRow[i + 1];
        const tris = flip
          ? [p00, p10, p11, p00, p11, p01]
          : [p00, p11, p10, p00, p01, p11];
        tris.forEach(([x, y, z]) => {
          pos.push(x, y, z);
          uvs.push(uX(x), vZ(z));
        });
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.computeVertexNormals();
      return g;
    };

    const rootU = sampleChord(0, true);
    const tipU = sampleChord(1, true);
    const rootL = sampleChord(0, false);
    const tipL = sampleChord(1, false);

    // Ensure outward normals on both left (-1) and right (+1) wings
    const flipUpper = side < 0;
    parts.push(prepPart(buildQuadStrip(rootU, tipU, flipUpper)));
    parts.push(prepPart(buildQuadStrip(rootL, tipL, !flipUpper)));

    // Wingtip end-cap triangles
    const capPos: number[] = [];
    const capUv: number[] = [];
    for (let i = 0; i < chordFracs.length - 1; i++) {
      const u0 = tipU[i];
      const u1 = tipU[i + 1];
      const l0 = tipL[i];
      const l1 = tipL[i + 1];
      const tris = side > 0 ? [u0, l0, l1, u0, l1, u1] : [u0, l1, l0, u0, u1, l1];
      tris.forEach(([x, y, z]) => {
        capPos.push(x, y, z);
        capUv.push(uX(x), vZ(z));
      });
    }
    const capG = new THREE.BufferGeometry();
    capG.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
    capG.setAttribute('uv', new THREE.Float32BufferAttribute(capUv, 2));
    capG.computeVertexNormals();
    parts.push(prepPart(capG));

    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return merged;
  }

  /**
   * Builds a razor-thin supersonic diamond-airfoil canted vertical stabilizer (J-35 / F-35 V-tail)
   * with side-projected UVs matching the vertical tail RAM texture.
   */
  private buildCantedVerticalFin(side: 1 | -1): THREE.BufferGeometry {
    // Root seated on outer aft engine boom, canted outward ~29° to clipped stealth tip
    const rootPts = { x: side * 1.12, y: 0.24, zLE: 1.92, zTE: 3.68, thick: 0.11 };
    const tipPts = { x: side * 2.02, y: 1.76, zLE: 3.12, zTE: 3.96, thick: 0.032 };
    const chordFracs = [0.0, 0.34, 0.72, 1.0];
    const thickFracs = [0.0, 1.0, 0.45, 0.0];

    // Normal perpendicular to canted fin plane (~29° cant)
    const cantRad = 0.51;
    const nx = Math.cos(cantRad);
    const ny = -side * Math.sin(cantRad);

    const sampleSide = (spanS: number, faceSign: 1 | -1): Array<[number, number, number]> => {
      const bx = THREE.MathUtils.lerp(rootPts.x, tipPts.x, spanS);
      const by = THREE.MathUtils.lerp(rootPts.y, tipPts.y, spanS);
      const zLE = THREE.MathUtils.lerp(rootPts.zLE, tipPts.zLE, spanS);
      const zTE = THREE.MathUtils.lerp(rootPts.zTE, tipPts.zTE, spanS);
      const th = THREE.MathUtils.lerp(rootPts.thick, tipPts.thick, spanS);
      return chordFracs.map((cf, i) => {
        const off = faceSign * th * 0.5 * thickFracs[i];
        return [bx + nx * off, by + ny * off, THREE.MathUtils.lerp(zLE, zTE, cf)];
      });
    };

    const parts: THREE.BufferGeometry[] = [];
    const buildFinFace = (faceSign: 1 | -1) => {
      const rRow = sampleSide(0, faceSign);
      const tRow = sampleSide(1, faceSign);
      const pos: number[] = [];
      const uvs: number[] = [];
      for (let i = 0; i < chordFracs.length - 1; i++) {
        const p00 = rRow[i];
        const p01 = rRow[i + 1];
        const p10 = tRow[i];
        const p11 = tRow[i + 1];
        const uv00: [number, number] = [chordFracs[i], 0];
        const uv01: [number, number] = [chordFracs[i + 1], 0];
        const uv10: [number, number] = [chordFracs[i], 1];
        const uv11: [number, number] = [chordFracs[i + 1], 1];

        const verts =
          faceSign > 0
            ? [
                [p00, uv00],
                [p10, uv10],
                [p11, uv11],
                [p00, uv00],
                [p11, uv11],
                [p01, uv01],
              ]
            : [
                [p00, uv00],
                [p11, uv11],
                [p10, uv10],
                [p00, uv00],
                [p01, uv01],
                [p11, uv11],
              ];
        verts.forEach(([pt, uv]) => {
          const p = pt as [number, number, number];
          const u = uv as [number, number];
          pos.push(p[0], p[1], p[2]);
          uvs.push(u[0], u[1]);
        });
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.computeVertexNormals();
      return g;
    };

    parts.push(prepPart(buildFinFace(1)));
    parts.push(prepPart(buildFinFace(-1)));

    // Tip cap
    const tOut = sampleSide(1, 1);
    const tIn = sampleSide(1, -1);
    const capPos: number[] = [];
    const capUv: number[] = [];
    for (let i = 0; i < chordFracs.length - 1; i++) {
      const tris = [tOut[i], tIn[i], tIn[i + 1], tOut[i], tIn[i + 1], tOut[i + 1]];
      tris.forEach(([x, y, z]) => {
        capPos.push(x, y, z);
        capUv.push(0.5, 1.0);
      });
    }
    const capG = new THREE.BufferGeometry();
    capG.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
    capG.setAttribute('uv', new THREE.Float32BufferAttribute(capUv, 2));
    capG.computeVertexNormals();
    parts.push(prepPart(capG));

    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return merged;
  }

  /**
   * Builds a smooth spine-blended aerodynamic 5th-gen teardrop bubble canopy (F-35 / J-35 silhouette)
   */
  private buildLoftedCanopy(): THREE.BufferGeometry {
    const stations = [
      { z: -3.52, halfW: 0.05, baseY: 0.42, archH: 0.03 },
      { z: -3.12, halfW: 0.28, baseY: 0.45, archH: 0.25 },
      { z: -2.62, halfW: 0.42, baseY: 0.47, archH: 0.48 },
      { z: -2.05, halfW: 0.44, baseY: 0.48, archH: 0.56 },
      { z: -1.48, halfW: 0.41, baseY: 0.51, archH: 0.48 },
      { z: -0.96, halfW: 0.32, baseY: 0.55, archH: 0.28 },
      { z: -0.52, halfW: 0.14, baseY: 0.59, archH: 0.06 },
    ];

    const segs = 12;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let r = 0; r < stations.length; r++) {
      const st = stations[r];
      const v = r / (stations.length - 1);
      for (let c = 0; c <= segs; c++) {
        const u = c / segs;
        // Angle from left sill (PI) across crown (PI/2) to right sill (0)
        const ang = Math.PI * (1 - u);
        const x = Math.cos(ang) * st.halfW;
        const y = st.baseY + Math.pow(Math.sin(ang), 0.85) * st.archH;
        positions.push(x, y, st.z);
        uvs.push(u, v);
      }
    }

    const cols = segs + 1;
    for (let r = 0; r < stations.length - 1; r++) {
      for (let c = 0; c < segs; c++) {
        const a = r * cols + c;
        const b = r * cols + (c + 1);
        const d = (r + 1) * cols + c;
        const e = (r + 1) * cols + (c + 1);
        indices.push(a, d, e, a, e, b);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Sculpted Realistic 5th-Gen Twin-Engine J-35 × F-35 Stealth Fighter (facing -Z)
   * Authentic 1.45:1 proportions, continuous aerospace-lofted chined fuselage, supersonic diamond-airfoil wings
   * and stabilators, canted twin V-tails, spine-blended F-35 gold-bronze canopy with J-35 emerald HUD,
   * forward-swept DSI cheek intakes, faceted sapphire EOTS chin prism, and closely-paired J-35 serrated twin nozzles.
   */
  public buildWarthogModel(castShadow: boolean): WarthogModel {
    const root = new THREE.Group();

    const addPart = (geo: THREE.BufferGeometry, mat: THREE.Material, cast = castShadow) => {
      this.trackGeo(geo);
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast;
      m.receiveShadow = true;
      root.add(m);
      return m;
    };

    // 1. Continuous Aerospace-Lofted Chined Stealth Fuselage (Have Glass V blueprint UV mapped)
    addPart(this.buildLoftedStealthFuselage(), this.matAirframe);

    // 2. True Supersonic Diamond-Airfoil Swept Trapezoidal Main Wings (left & right)
    ([-1, 1] as const).forEach((side) => {
      addPart(
        this.buildAirfoilWing(
          side,
          1.34, // rootX
          3.84, // tipX (7.68 wingspan vs 10.6 length -> authentic 1.4:1 fighter stance!)
          -1.44, // rootLE
          1.62, // rootTE
          1.05, // tipLE
          1.84, // tipTE
          0.22, // rootThick
          0.045, // tipThick
          0.08, // rootY
          0.04 // tipY (subtle realistic wing anhedral)
        ),
        this.matAirframe
      );

      // Sleek flush wingtip navigation lens (minimal realistic aircraft strobe)
      const tipLight = addPart(
        new THREE.BoxGeometry(0.06, 0.04, 0.24),
        side < 0 ? this.matNavRed : this.matNavGreen,
        false
      );
      tipLight.position.set(side * 3.84, 0.04, 1.32);
    });

    // 3. True Diamond-Airfoil All-Moving Swept Horizontal Stabilators
    ([-1, 1] as const).forEach((side) => {
      addPart(
        this.buildAirfoilWing(
          side,
          1.12, // rootX
          2.58, // tipX
          2.36, // rootLE
          3.84, // rootTE
          3.36, // tipLE
          4.02, // tipTE
          0.11, // rootThick
          0.032, // tipThick
          0.07, // rootY
          0.06 // tipY
        ),
        this.matAirframe
      );
    });

    // 4. Signature Outward-Canted Twin V-Tail Vertical Stabilizers (razor-thin diamond airfoil)
    ([-1, 1] as const).forEach((side) => {
      addPart(this.buildCantedVerticalFin(side), this.matVerticalFin);
    });

    // 5. Twin-Engine J-35 Forward-Swept DSI (Diverterless Supersonic Inlet) Intakes & Twin Nacelle Trunks
    const buildFacetedQuadPrism = (
      corners: Array<[number, number, number]>,
      thickness: number
    ): THREE.BufferGeometry => {
      // Builds a crisp beveled 4-corner faceted stealth armor plate from top quad + sunken skirt
      const pos: number[] = [];
      const [p0, p1, p2, p3] = corners;
      const b0: [number, number, number] = [p0[0], p0[1] - thickness, p0[2]];
      const b1: [number, number, number] = [p1[0], p1[1] - thickness, p1[2]];
      const b2: [number, number, number] = [p2[0], p2[1] - thickness, p2[2]];
      const b3: [number, number, number] = [p3[0], p3[1] - thickness, p3[2]];
      const pushTri = (
        a: [number, number, number],
        b: [number, number, number],
        c: [number, number, number]
      ) => {
        pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      };
      // Top stealth face
      pushTri(p0, p1, p2);
      pushTri(p0, p2, p3);
      // 4 angled bevel side facets
      pushTri(p0, b0, b1);
      pushTri(p0, b1, p1);
      pushTri(p1, b1, b2);
      pushTri(p1, b2, p2);
      pushTri(p2, b2, b3);
      pushTri(p2, b3, p3);
      pushTri(p3, b3, b0);
      pushTri(p3, b0, p0);

      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      return g;
    };

    ([-1, 1] as const).forEach((side) => {
      const s = side;
      const order = <T,>(arr: [T, T, T, T]): [T, T, T, T] =>
        s > 0 ? arr : [arr[0], arr[3], arr[2], arr[1]];

      // 5a. Prominent Forward-Swept J-35 Caret / DSI Upper Stealth Intake Hood (clearly readable overhead)
      addPart(
        buildFacetedQuadPrism(
          order([
            [s * 0.86, 0.34, -2.56],
            [s * 1.56, 0.23, -2.92], // forward-swept outer caret apex!
            [s * 1.66, 0.16, -1.16],
            [s * 1.06, 0.38, -1.04],
          ]),
          0.11
        ),
        this.matFacetedRam
      );

      // 5b. Crisp Pale-RAM Forward-Swept Intake Lip Trim (catches sunrise light along caret rim)
      addPart(
        buildFacetedQuadPrism(
          order([
            [s * 0.88, 0.355, -2.58],
            [s * 1.58, 0.245, -2.96],
            [s * 1.64, 0.22, -2.74],
            [s * 0.94, 0.35, -2.38],
          ]),
          0.06
        ),
        this.matFacetedRamLight,
        false
      );

      // 5c. Outboard Faceted Cheek Splitter Wall enclosing the intake duct
      const wallShape = new THREE.Shape();
      wallShape.moveTo(0, 0);
      wallShape.lineTo(0.56, 0.16);
      wallShape.lineTo(0.5, -0.38);
      wallShape.lineTo(-0.06, -0.44);
      wallShape.closePath();

      const intakeWallGeo = new THREE.ExtrudeGeometry(wallShape, {
        depth: 1.72,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.02,
        bevelSegments: 1,
      });
      if (side < 0) intakeWallGeo.scale(-1, 1, 1);
      const intakeCowl = addPart(intakeWallGeo, this.matFacetedRam);
      intakeCowl.position.set(s * 0.98, 0.08, -2.76);

      // 5d. Deep Matte-Black S-Duct Radar-Blocker Throat opening
      const duct = addPart(new THREE.BoxGeometry(0.54, 0.4, 0.48), this.matIntakeDuct, false);
      duct.position.set(s * 1.24, -0.02, -2.64);
      duct.rotation.y = s * -0.34;
      duct.rotation.z = s * 0.16;

      // 5e. Sculpted Smooth DSI Supersonic Compression Bump nestled against inner cheek wall
      const dsiBump = addPart(new THREE.SphereGeometry(0.24, 12, 10), this.matStealthTrim, false);
      dsiBump.scale.set(0.62, 0.82, 2.25);
      dsiBump.position.set(s * 1.0, 0.02, -2.5);

      // 5f. Sculpted Twin-Engine J-35 Dorsal Intake Trunk & Engine Nacelle Fairings (link each intake to its nozzle!)
      addPart(
        buildFacetedQuadPrism(
          order([
            [s * 0.98, 0.4, -1.16],
            [s * 1.54, 0.24, -1.22],
            [s * 1.22, 0.34, 1.32],
            [s * 0.56, 0.54, 1.28],
          ]),
          0.12
        ),
        this.matFacetedRam
      );

      // 5g. Rear Twin-Engine Nacelle Faceted Stealth Ridge Armor leading straight into each serrated nozzle
      addPart(
        buildFacetedQuadPrism(
          order([
            [s * 0.26, 0.55, 1.18],
            [s * 0.88, 0.62, 1.35],
            [s * 0.78, 0.49, 3.82],
            [s * 0.24, 0.39, 3.74],
          ]),
          0.14
        ),
        this.matFacetedRam
      );

      // Outer beveled shoulder of each twin engine nacelle
      addPart(
        buildFacetedQuadPrism(
          order([
            [s * 0.88, 0.62, 1.35],
            [s * 1.24, 0.34, 1.4],
            [s * 1.06, 0.28, 3.76],
            [s * 0.78, 0.49, 3.82],
          ]),
          0.12
        ),
        this.matFacetedRamLight
      );
    });

    // 5h. Radar-Absorbent (RAM) Faceted Stealth Armor Panels across Nose, Dorsal Spine & Wings
    ([-1, 1] as const).forEach((side) => {
      const s = side;
      const order = <T,>(arr: [T, T, T, T]): [T, T, T, T] =>
        s > 0 ? arr : [arr[0], arr[3], arr[2], arr[1]];

      // Forward Radome Faceted Chine Cheek Armor Plates
      addPart(
        buildFacetedQuadPrism(
          order([
            [s * 0.08, 0.24, -5.08],
            [s * 0.36, 0.14, -4.92],
            [s * 0.76, 0.19, -3.28],
            [s * 0.26, 0.44, -3.45],
          ]),
          0.07
        ),
        this.matFacetedRam
      );

      // Sawtooth RAM Leading-Edge Wing-Root Facet Panel
      addPart(
        buildFacetedQuadPrism(
          order([
            [s * 1.46, 0.19, -1.24],
            [s * 2.48, 0.16, -0.02],
            [s * 2.24, 0.15, 0.94],
            [s * 1.38, 0.22, 0.74],
          ]),
          0.045
        ),
        this.matFacetedRamLight,
        false
      );

      // Mid-Wing Faceted RAM Avionics Access Diamond
      addPart(
        buildFacetedQuadPrism(
          order([
            [s * 2.38, 0.14, 0.22],
            [s * 3.16, 0.11, 0.86],
            [s * 2.94, 0.1, 1.46],
            [s * 2.18, 0.14, 1.24],
          ]),
          0.032
        ),
        this.matFacetedRam,
        false
      );
    });

    // Raised Sawtooth Dorsal Avionics & Aerial Refueling Stealth Spine Plate (aft of canopy)
    const dorsalDeckShape = new THREE.Shape();
    dorsalDeckShape.moveTo(0, 0.96);
    dorsalDeckShape.lineTo(0.46, 0.44);
    dorsalDeckShape.lineTo(0.38, -0.58);
    dorsalDeckShape.lineTo(0, -0.96);
    dorsalDeckShape.lineTo(-0.38, -0.58);
    dorsalDeckShape.lineTo(-0.46, 0.44);
    dorsalDeckShape.closePath();

    const dorsalDeckGeo = new THREE.ExtrudeGeometry(dorsalDeckShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.035,
      bevelSegments: 1,
    });
    dorsalDeckGeo.rotateX(Math.PI / 2);
    const dorsalDeck = addPart(dorsalDeckGeo, this.matFacetedRam, false);
    dorsalDeck.position.set(0, 0.65, 0.22);

    // Sawtooth RAM dorsal inlay trim diamond
    const dorsalInlayGeo = new THREE.OctahedronGeometry(0.24, 0);
    dorsalInlayGeo.scale(0.95, 0.16, 2.2);
    const dorsalInlay = addPart(dorsalInlayGeo, this.matFacetedRamLight, false);
    dorsalInlay.position.set(0, 0.665, 0.12);

    // 6. Spine-Blended F-35 Gold-Bronze Bubble Canopy + Cockpit Interior + J-35 Emerald HUD
    // Dark recessed cockpit tub & ejection seat headrest
    const cockpitFloor = addPart(new THREE.BoxGeometry(0.58, 0.12, 2.15), this.matCanopyFrame, false);
    cockpitFloor.position.set(0, 0.48, -2.05);

    const headrest = addPart(new THREE.BoxGeometry(0.24, 0.34, 0.18), this.matSteelGunmetal, false);
    headrest.position.set(0, 0.72, -1.62);
    headrest.rotation.x = -0.24;

    const pilotHelm = addPart(new THREE.SphereGeometry(0.145, 10, 8), this.matAirframeDark, false);
    pilotHelm.position.set(0, 0.76, -1.86);

    const pilotVisor = addPart(new THREE.SphereGeometry(0.135, 8, 6), this.matSteelGunmetal, false);
    pilotVisor.position.set(0, 0.76, -1.92);

    // Iconic J-35 Bright Emerald Holographic HUD Combiner Glass (frames 00:17 - 00:24)
    const hudGlass = addPart(new THREE.PlaneGeometry(0.26, 0.22), this.matCockpitHud, false);
    hudGlass.position.set(0, 0.74, -2.55);
    hudGlass.rotation.x = -0.45;

    // Continuous lofted aerodynamic canopy glass
    addPart(this.buildLoftedCanopy(), this.matCanopy, false);

    // Sleek dark stealth canopy arch frame bow (matches F-35/J-35 forward-hinged hoop)
    const bowFrame = addPart(
      new THREE.TorusGeometry(0.41, 0.026, 6, 18, Math.PI),
      this.matCanopyFrame,
      false
    );
    bowFrame.scale.set(1.0, 1.18, 1.0);
    bowFrame.position.set(0, 0.48, -2.58);
    bowFrame.rotation.x = 0.28;

    // 7. Twin Flush Dorsal Stealth Airbrake Panels (tilt smoothly during Airbrake maneuvers)
    const airbrakeFlaps: THREE.Mesh[] = [];
    ([-0.46, 0.46] as const).forEach((ax) => {
      const flap = addPart(new THREE.BoxGeometry(0.38, 0.04, 0.86), this.matAirframeDark, false);
      flap.position.set(ax, 0.56, 0.75);
      airbrakeFlaps.push(flap);
    });

    // 8. Authentic J-35 Closely-Paired Twin Serrated Titanium Exhaust Nozzles & Glowing Mach Afterburners
    const turbineFans: THREE.Mesh[] = [];
    const afterburners: THREE.Mesh[] = [];
    const afterburnerInner: THREE.Mesh[] = [];
    const afterburnerDiamonds: THREE.Mesh[] = [];
    const exhaustRings: THREE.Mesh[] = [];
    const afterburnerHalo: THREE.Mesh[] = [];

    const outerConeGeo = this.trackGeo(new THREE.ConeGeometry(0.37, 2.85, 16, 1, true));
    outerConeGeo.rotateX(Math.PI / 2);
    outerConeGeo.translate(0, 0, 1.42);

    const innerConeGeo = this.trackGeo(new THREE.ConeGeometry(0.21, 1.95, 14));
    innerConeGeo.rotateX(Math.PI / 2);
    innerConeGeo.translate(0, 0, 0.98);

    const diamondGeo = this.trackGeo(new THREE.OctahedronGeometry(0.16, 0));
    diamondGeo.scale(0.86, 0.86, 2.05);

    const ringGeo = this.trackGeo(new THREE.TorusGeometry(0.315, 0.042, 8, 18));

    const haloPlaneGeo = this.trackGeo(new THREE.PlaneGeometry(1.48, 3.25));
    haloPlaneGeo.rotateX(-Math.PI / 2);
    haloPlaneGeo.translate(0, 0, 1.45);

    ([-0.55, 0.55] as const).forEach((ex) => {
      // Convergent-divergent dark titanium turkey-feather nozzle sleeve (tapers realistically aft)
      const nozzleSleeve = addPart(
        new THREE.CylinderGeometry(0.35, 0.43, 0.82, 16),
        this.matNozzleTitanium
      );
      nozzleSleeve.rotation.x = Math.PI / 2;
      nozzleSleeve.position.set(ex, 0.08, 4.18);

      // 12 crisp sawtooth stealth shroud chevrons overlapping the nozzle collar (F-35/J-35 signature)
      for (let pIdx = 0; pIdx < 12; pIdx++) {
        const ang = (pIdx / 12) * Math.PI * 2;
        const chevron = addPart(new THREE.ConeGeometry(0.088, 0.36, 3), this.matFacetedRam, false);
        chevron.rotation.x = Math.PI / 2;
        chevron.rotation.z = ang;
        chevron.position.set(ex + Math.cos(ang) * 0.4, 0.08 + Math.sin(ang) * 0.4, 3.96);
      }

      // Recessed dark inner exhaust chamber & spinning titanium flameholder disc
      const innerTunnel = addPart(
        new THREE.CylinderGeometry(0.3, 0.3, 0.34, 14, 1, true),
        this.matSteelGunmetal,
        false
      );
      innerTunnel.rotation.x = Math.PI / 2;
      innerTunnel.position.set(ex, 0.08, 4.44);

      const turbine = addPart(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 8), this.matSteelGunmetal, false);
      turbine.rotation.x = Math.PI / 2;
      turbine.position.set(ex, 0.08, 4.32);
      turbineFans.push(turbine);

      // Incandescent glowing white-amber afterburner core disc & heated exit lip ring
      const coreDisc = addPart(new THREE.CircleGeometry(0.27, 14), this.matExhaustGlow, false);
      coreDisc.position.set(ex, 0.08, 4.46);

      const exitRing = new THREE.Mesh(ringGeo, this.matExhaustRing);
      exitRing.position.set(ex, 0.08, 4.56);
      root.add(exitRing);
      exhaustRings.push(exitRing);

      // Layered glowing outer amber-orange thermal plume + supersonic cerulean inner jet
      const outerPlume = new THREE.Mesh(outerConeGeo, this.matAfterburnerOuter);
      outerPlume.position.set(ex, 0.08, 4.56);
      root.add(outerPlume);
      afterburners.push(outerPlume);

      const innerPlume = new THREE.Mesh(innerConeGeo, this.matAfterburnerInner);
      innerPlume.position.set(ex, 0.08, 4.56);
      root.add(innerPlume);
      afterburnerInner.push(innerPlume);

      // 3 Supersonic Pulsing Mach Shock Diamonds suspended inside each afterburner plume
      for (let dIdx = 0; dIdx < 3; dIdx++) {
        const diamond = new THREE.Mesh(diamondGeo, this.matShockDiamond);
        const taper = 1 - dIdx * 0.22;
        diamond.scale.set(taper, taper, taper);
        diamond.position.set(ex, 0.08, 4.92 + dIdx * 0.54);
        root.add(diamond);
        afterburnerDiamonds.push(diamond);
      }

      // Volumetric overhead-readable thermal exhaust bloom behind each nozzle
      const halo = new THREE.Mesh(haloPlaneGeo, this.matAfterburnerHalo);
      halo.position.set(ex, 0.1, 4.46);
      root.add(halo);
      afterburnerHalo.push(halo);
    });

    // Dynamic glowing twin-afterburner light illuminating the canted V-tails and serrated engine deck
    const afterburnerLight = new THREE.PointLight(0xff9b3d, 2.8, 14, 1.6);
    afterburnerLight.position.set(0, 0.55, 5.25);
    root.add(afterburnerLight);

    // 9. Authentic F-35 Faceted Chin EOTS Sapphire Optical Prism (matches bottom chin in video frames 00:05 - 00:15)
    const eotsShroud = addPart(new THREE.OctahedronGeometry(0.18, 0), this.matAirframeDark, false);
    eotsShroud.scale.set(1.05, 0.72, 1.65);
    eotsShroud.position.set(0, -0.33, -3.72);

    const eotsWindow = addPart(new THREE.OctahedronGeometry(0.145, 0), this.matEotsCrystal, false);
    eotsWindow.scale.set(0.95, 0.65, 1.35);
    eotsWindow.position.set(0, -0.35, -3.8);

    // 10. Flush Ventral Internal Stealth Weapons Bay + 3 Recessed Mk-82 Ordnance Indicators
    const bayDoorOutline = addPart(new THREE.BoxGeometry(1.42, 0.05, 2.3), this.matAirframeDark, false);
    bayDoorOutline.position.set(0, -0.45, 0.35);

    const bayGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const bombBayGlow = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(1.36, 2.2)), bayGlowMat);
    bombBayGlow.rotation.x = Math.PI / 2;
    bombBayGlow.position.set(0, -0.5, 0.35);
    root.add(bombBayGlow);

    const wingBombs: THREE.Mesh[] = [];
    const bombGeo = this.trackGeo(buildMk82BombGeometry());
    [-0.44, 0, 0.44].forEach((bx) => {
      const bomb = new THREE.Mesh(bombGeo, this.matBombBody);
      bomb.position.set(bx, -0.56, 0.32);
      bomb.scale.setScalar(0.65);
      root.add(bomb);
      wingBombs.push(bomb);
    });

    // 11. Flush Internal F-35A Left Wing-Root GAU-22/A 25mm Rotary Cannon Fairing + Muzzle Starburst
    const gatlingBarrels = new THREE.Group();
    gatlingBarrels.position.set(-0.92, 0.24, -1.65);
    root.add(gatlingBarrels);

    const cannonBlister = addPart(new THREE.CapsuleGeometry(0.09, 0.72, 6, 8), this.matAirframeDark, false);
    cannonBlister.rotation.x = Math.PI / 2;
    cannonBlister.position.set(-0.92, 0.24, -1.35);

    const singleBarrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.018, 0.02, 0.52, 6));
    singleBarrelGeo.rotateX(Math.PI / 2);
    for (let b = 0; b < 4; b++) {
      const a = (b / 4) * Math.PI * 2;
      const bMesh = new THREE.Mesh(singleBarrelGeo, this.matSteelGunmetal);
      bMesh.position.set(Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0);
      gatlingBarrels.add(bMesh);
    }

    const muzzleFlash = new THREE.Group();
    muzzleFlash.position.set(-0.92, 0.24, -2.55);
    muzzleFlash.visible = false;
    root.add(muzzleFlash);

    const flashConeGeo = this.trackGeo(new THREE.ConeGeometry(0.42, 2.05, 8));
    flashConeGeo.rotateX(-Math.PI / 2);
    const flashMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const flashCone = new THREE.Mesh(flashConeGeo, flashMat);
    flashCone.position.z = -0.35;
    muzzleFlash.add(flashCone);

    const glowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        map: this.glowTex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const glowPlaneGeo = this.trackGeo(new THREE.PlaneGeometry(2.2, 2.2));
    const gp1 = new THREE.Mesh(glowPlaneGeo, glowMat);
    gp1.rotation.x = -Math.PI / 2;
    muzzleFlash.add(gp1);

    const muzzleLight = new THREE.PointLight(0xf59e0b, 0, 24, 1.5);
    muzzleLight.position.set(-0.92, 0, -2.85);
    root.add(muzzleLight);

    // Hit-flash sphere when struck
    const hitGeo = this.trackGeo(new THREE.SphereGeometry(2.4, 12, 8));
    const hitMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const hitOverlay = new THREE.Mesh(hitGeo, hitMat);
    hitOverlay.scale.set(1.35, 0.4, 1.8);
    root.add(hitOverlay);

    // Soft radial ground drop-shadow plane
    const shadowGeo = this.trackGeo(new THREE.PlaneGeometry(9.6, 11.4));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const groundShadow = new THREE.Mesh(shadowGeo, shadowMat);

    // Bullet-hell "Magic Pixel" tiny core hitbox indicator
    const coreGeo = this.trackGeo(new THREE.SphereGeometry(0.42, 12, 10));
    const coreMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfffbeb,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      })
    );
    const coreMarker = new THREE.Mesh(coreGeo, coreMat);
    coreMarker.position.set(0, 0.96, -0.35);
    root.add(coreMarker);

    // Crisp holographic Graze Zone aura ring around the aircraft's core hitbox
    const grazeGeo = this.trackGeo(new THREE.PlaneGeometry(6.8, 6.8));
    grazeGeo.rotateX(-Math.PI / 2);
    const grazeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        map: this.ringTex,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const grazeRing = new THREE.Mesh(grazeGeo, grazeMat);
    grazeRing.position.set(0, 0.25, -0.35);
    root.add(grazeRing);

    return {
      root,
      gatlingBarrels,
      turbineFans,
      wingBombs,
      afterburners,
      afterburnerInner,
      afterburnerDiamonds,
      exhaustRings,
      afterburnerHalo,
      airbrakeFlaps,
      bombBayGlow,
      afterburnerLight,
      muzzleFlash,
      muzzleLight,
      hitOverlay,
      groundShadow,
      coreMarker,
      grazeRing,
    };
  }

  /**
   * Sculpted Cast-Steel Main Battle Tank with sloped beveled hull, visible road wheels,
   * ERA cheek bricks, smoke dischargers, commander MG, thermal optic, and 125mm muzzle brake.
   */
  public buildTankModel(castShadow: boolean, elite = false): Tank3DModel {
    const root = new THREE.Group();
    if (elite) {
      root.scale.setScalar(1.24);
      const eliteHalo = new THREE.Mesh(
        this.trackGeo(new THREE.RingGeometry(2.7, 3.25, 24)),
        this.trackMat(
          new THREE.MeshBasicMaterial({
            color: 0xf59e0b,
            transparent: true,
            opacity: 0.78,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        )
      );
      eliteHalo.rotation.x = -Math.PI / 2;
      eliteHalo.position.set(0, 0.14, 0);
      root.add(eliteHalo);
    }

    // 1. Sloped Armored Composite Hull (ExtrudeGeometry side silhouette with angled front glacis)
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-2.05, 0.25);
    hullShape.lineTo(1.92, 0.25);
    hullShape.lineTo(2.18, 0.72);
    hullShape.lineTo(1.52, 1.18);
    hullShape.lineTo(-1.88, 1.18);
    hullShape.lineTo(-2.12, 0.86);
    hullShape.closePath();

    const hullGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(hullShape, {
        depth: 2.25,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.06,
        bevelSegments: 2,
      })
    );
    hullGeo.translate(0, 0, -1.125);
    hullGeo.rotateY(Math.PI / 2);
    const hull = new THREE.Mesh(hullGeo, this.matTankHull);
    hull.castShadow = castShadow;
    hull.receiveShadow = true;
    root.add(hull);

    // 2. Textured Rubber-Cleat Armored Track Runs + 5 Road Wheels per side
    const trackGeo = this.trackGeo(new THREE.BoxGeometry(0.74, 0.8, 4.35));
    const wheelGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.78, 10));
    wheelGeo.rotateZ(Math.PI / 2);

    [-1.34, 1.34].forEach((tx) => {
      const tread = new THREE.Mesh(trackGeo, this.matTankTrack);
      tread.position.set(tx, 0.42, 0);
      tread.castShadow = castShadow;
      tread.receiveShadow = true;
      root.add(tread);

      for (let w = -2; w <= 2; w++) {
        const wheel = new THREE.Mesh(wheelGeo, this.matTankRoadWheel);
        wheel.position.set(tx, 0.34, w * 0.84);
        root.add(wheel);
      }

      // Ballistic Side Armor Skirt Panels
      const skirt = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.18, 0.48, 3.85)),
        this.matTankTurret
      );
      skirt.position.set(tx + (tx < 0 ? -0.34 : 0.34), 0.76, -0.05);
      skirt.castShadow = castShadow;
      root.add(skirt);
    });

    // 3. Rear Engine Louver Deck, Twin External Fuel Drums, Front Glacis Accent & Headlights
    const deck = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.75, 0.14, 1.25)),
      this.matSteelGunmetal
    );
    deck.position.set(0, 1.22, 1.12);
    root.add(deck);

    [-0.68, 0.68].forEach((dx) => {
      const drum = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.62, 10)),
        this.matOrdnanceOlive
      );
      drum.rotation.z = Math.PI / 2;
      drum.position.set(dx, 0.94, 2.24);
      root.add(drum);

      const headlight = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.22, 0.14, 0.12)),
        this.matTankHeadlight
      );
      headlight.position.set(dx * 1.45, 0.94, -1.96);
      root.add(headlight);
    });

    const glacisStripe = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.6, 0.08, 0.32)),
      this.matTankRedAccent
    );
    glacisStripe.position.set(0, 1.14, -1.62);
    glacisStripe.rotation.x = 0.42;
    root.add(glacisStripe);

    // 4. Independent Sculpted Angular Turret Group
    const turret = new THREE.Group();
    turret.position.set(0, 1.22, -0.18);
    root.add(turret);

    // Wedge-shaped composite turret (ExtrudeGeometry top-down polygon)
    const turShape = new THREE.Shape();
    turShape.moveTo(-1.12, -1.15);
    turShape.lineTo(1.12, -1.15);
    turShape.lineTo(1.36, 0.28);
    turShape.lineTo(0.84, 1.48);
    turShape.lineTo(-0.84, 1.48);
    turShape.lineTo(-1.36, 0.28);
    turShape.closePath();

    const turGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(turShape, {
        depth: 0.72,
        bevelEnabled: true,
        bevelThickness: 0.1,
        bevelSize: 0.09,
        bevelSegments: 2,
      })
    );
    turGeo.rotateX(-Math.PI / 2);
    const turretBody = new THREE.Mesh(turGeo, this.matTankTurret);
    turretBody.position.set(0, 0.06, 0);
    turretBody.castShadow = castShadow;
    turretBody.receiveShadow = true;
    turret.add(turretBody);

    // ERA Reactive Armor Brick Blocks along turret cheeks
    [-1.02, 1.02].forEach((bx) => {
      const era = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.24, 0.42, 0.95)),
        this.matTankHull
      );
      era.position.set(bx, 0.44, -0.78);
      era.rotation.y = bx < 0 ? 0.36 : -0.36;
      turret.add(era);

      // Smoke grenade discharger tubes
      const smoke = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.42, 6)),
        this.matSteelGunmetal
      );
      smoke.position.set(bx * 1.15, 0.62, -0.38);
      smoke.rotation.x = 0.65;
      smoke.rotation.z = bx < 0 ? 0.35 : -0.35;
      turret.add(smoke);
    });

    // Commander Cupola + Pintle Machine Gun + Gunner Thermal Sight Optic + Whip Antenna
    const cupola = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.38, 0.42, 0.26, 12)),
      this.matTankHull
    );
    cupola.position.set(0.46, 0.92, 0.26);
    turret.add(cupola);

    const pintleMg = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.04, 0.045, 0.92, 6)),
      this.matSteelGunmetal
    );
    pintleMg.rotation.x = Math.PI / 2;
    pintleMg.position.set(0.48, 1.12, -0.22);
    turret.add(pintleMg);

    const optic = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.34, 0.26, 0.36)),
      this.matTankOptic
    );
    optic.position.set(-0.48, 0.94, -0.58);
    turret.add(optic);

    const antenna = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.018, 0.025, 2.2, 4)),
      this.matSteelGunmetal
    );
    antenna.position.set(-0.78, 1.82, 0.85);
    antenna.rotation.x = 0.14;
    turret.add(antenna);

    // Hostile Red Roof Identification Chevron
    const chev = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.76, 0.08, 0.44)),
      this.matTankRedAccent
    );
    chev.position.set(-0.18, 0.88, -0.18);
    turret.add(chev);

    // Heavy Gun Mantlet + Tapered 125mm Smoothbore Cannon + Bore Evacuator + Muzzle Brake
    const mantlet = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.92, 0.48, 0.56)),
      this.matTankHull
    );
    mantlet.position.set(0, 0.46, -1.42);
    turret.add(mantlet);

    const barrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 3.35, 10));
    barrelGeo.rotateX(Math.PI / 2);
    const barrel = new THREE.Mesh(barrelGeo, this.matSteelGunmetal);
    barrel.position.set(0, 0.46, -2.5);
    barrel.castShadow = castShadow;
    turret.add(barrel);

    const evacGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.72, 10));
    evacGeo.rotateX(Math.PI / 2);
    const evac = new THREE.Mesh(evacGeo, this.matTankHull);
    evac.position.set(0, 0.46, -2.35);
    turret.add(evac);

    const brake = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.32, 0.24, 0.4)),
      this.matSteelGunmetal
    );
    brake.position.set(0, 0.46, -4.18);
    turret.add(brake);

    // Tank Muzzle Flash Sphere
    const mFlashGeo = this.trackGeo(new THREE.SphereGeometry(0.62, 8, 6));
    const mFlashMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfb923c,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const muzzleFlash = new THREE.Mesh(mFlashGeo, mFlashMat);
    muzzleFlash.position.set(0, 0.46, -4.45);
    muzzleFlash.visible = false;
    turret.add(muzzleFlash);

    // Anti-air danmaku charge glow + telegraphed sight laser
    const chargeGeo = this.trackGeo(new THREE.SphereGeometry(0.55, 10, 8));
    const chargeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff2e4c,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const chargeGlow = new THREE.Mesh(chargeGeo, chargeMat);
    chargeGlow.position.set(0, 0.46, -4.4);
    chargeGlow.visible = false;
    turret.add(chargeGlow);

    const laserGeo = this.trackGeo(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.46, -4.4),
        new THREE.Vector3(0, 9.5, -22),
      ])
    );
    const laserMat = this.trackMat(
      new THREE.LineBasicMaterial({ color: 0xff2e4c, transparent: true, opacity: 0.72 })
    );
    const laserLine = new THREE.Line(laserGeo, laserMat);
    laserLine.visible = false;
    turret.add(laserLine);

    // Hit flash highlight shell
    const hitGeo = this.trackGeo(new THREE.BoxGeometry(3.4, 2.0, 4.5));
    const hitMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const hitFlashMesh = new THREE.Mesh(hitGeo, hitMat);
    hitFlashMesh.position.set(0, 1.05, 0);
    root.add(hitFlashMesh);

    // 3D Overhead Armor Integrity Bar
    const hpBarGroup = new THREE.Group();
    hpBarGroup.position.set(0, 3.35, 0);
    root.add(hpBarGroup);

    const barBgGeo = this.trackGeo(new THREE.PlaneGeometry(3.3, 0.36));
    const barBgMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0x0f1419, side: THREE.DoubleSide })
    );
    const barBg = new THREE.Mesh(barBgGeo, barBgMat);
    barBg.rotation.x = -Math.PI / 3;
    hpBarGroup.add(barBg);

    const barFillGeo = this.trackGeo(new THREE.PlaneGeometry(3.1, 0.22));
    const barFillMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
    );
    const hpBarFill = new THREE.Mesh(barFillGeo, barFillMat);
    hpBarFill.rotation.x = -Math.PI / 3;
    hpBarFill.position.set(0, 0.04, 0.04);
    hpBarGroup.add(hpBarFill);

    return {
      root,
      turret,
      muzzleFlash,
      chargeGlow,
      laserLine,
      hpBarFill,
      hpBarGroup,
      hitFlashMesh,
    };
  }

  public buildTankWreckModel(): THREE.Group {
    const group = new THREE.Group();

    const hull = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.7, 0.88, 4.1)),
      this.matWreckChar
    );
    hull.position.set(0, 0.44, 0);
    group.add(hull);

    // Blown-off tilted charred turret resting askew on top of wreck
    const blownTurret = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.92, 1.15, 0.56, 6)),
      this.matWreckChar
    );
    blownTurret.position.set(0.55, 1.02, 0.32);
    blownTurret.rotation.set(0.32, 0.8, -0.45);
    group.add(blownTurret);

    // Glowing internal breach embers
    const ember = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.52, 8, 6)),
      this.matExhaustGlow
    );
    ember.position.set(-0.18, 0.92, -0.2);
    ember.scale.set(1.2, 0.65, 1.2);
    group.add(ember);

    return group;
  }

  /**
   * Fortified Desert Command Bunker & Munitions Depot (High-Value Bombing Objective!)
   * Features octagonal reinforced concrete casemate, armored blast doors, rotating radar dish,
   * twin crimson-striped munitions fuel silos, glowing target-priority perimeter ring, and 3D HP bar.
   */
  public buildBunkerModel(castShadow: boolean): Bunker3DModel {
    const root = new THREE.Group();

    // 1. Sloped Octagonal Reinforced Concrete Foundation & Casemate
    const baseGeo = this.trackGeo(new THREE.CylinderGeometry(3.35, 4.15, 1.9, 8));
    const base = new THREE.Mesh(baseGeo, this.matBunkerConcrete);
    base.position.set(0, 0.95, 0);
    base.castShadow = castShadow;
    base.receiveShadow = true;
    root.add(base);

    // Armored steel cupola roof plate + hazard crimson center cross
    const roof = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(2.5, 2.9, 0.55, 8)),
      this.matBunkerSteel
    );
    roof.position.set(0, 2.1, 0);
    roof.castShadow = castShadow;
    root.add(roof);

    const stripeA = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(3.2, 0.08, 0.55)),
      this.matTankRedAccent
    );
    stripeA.position.set(0, 2.4, 0);
    root.add(stripeA);

    const stripeB = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.55, 0.08, 3.2)),
      this.matTankRedAccent
    );
    stripeB.position.set(0, 2.4, 0);
    root.add(stripeB);

    // Recessed blast bunker slits & armored steel blast door facing south (+Z)
    const door = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.75, 1.35, 0.45)),
      this.matSteelGunmetal
    );
    door.position.set(0, 0.72, 3.55);
    root.add(door);

    // Twin Explosive Fuel / Munitions Silo Tanks beside the bunker
    [-3.85, 3.85].forEach((sx) => {
      const silo = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.95, 0.95, 2.35, 12)),
        this.matBunkerSteel
      );
      silo.position.set(sx, 1.18, -0.55);
      silo.castShadow = castShadow;
      silo.receiveShadow = true;
      root.add(silo);

      const hazardBand = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.99, 0.99, 0.36, 12)),
        this.matTankRedAccent
      );
      hazardBand.position.set(sx, 1.55, -0.55);
      root.add(hazardBand);
    });

    // Rotating Tactical Radar Dish Mast atop bunker
    const radarDish = new THREE.Group();
    radarDish.position.set(0, 2.45, -0.2);
    root.add(radarDish);

    const mast = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.22, 0.3, 1.45, 8)),
      this.matSteelGunmetal
    );
    mast.position.set(0, 0.7, 0);
    radarDish.add(mast);

    const dish = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.8, 0.72, 0.22)),
      this.matAirframe
    );
    dish.position.set(0, 1.45, 0);
    dish.castShadow = castShadow;
    radarDish.add(dish);

    const feedHorn = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.22, 8, 6)),
      this.matBombBand
    );
    feedHorn.position.set(0, 1.45, 0.35);
    radarDish.add(feedHorn);

    // Glowing Amber High-Priority Bomb Target Ground Perimeter Ring
    const ringGeo = this.trackGeo(new THREE.PlaneGeometry(11.4, 11.4));
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        map: this.ringTex,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const beaconRing = new THREE.Mesh(ringGeo, ringMat);
    beaconRing.position.set(0, 0.16, 0);
    root.add(beaconRing);

    // Hit flash highlight shell
    const hitGeo = this.trackGeo(new THREE.CylinderGeometry(4.4, 4.4, 3.2, 8));
    const hitMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const hitFlashMesh = new THREE.Mesh(hitGeo, hitMat);
    hitFlashMesh.position.set(0, 1.5, 0);
    root.add(hitFlashMesh);

    // 3D Overhead Fortification Integrity Bar
    const hpBarGroup = new THREE.Group();
    hpBarGroup.position.set(0, 4.9, 0);
    root.add(hpBarGroup);

    const barBg = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(4.8, 0.44)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: 0x0f1419, side: THREE.DoubleSide }))
    );
    barBg.rotation.x = -Math.PI / 3;
    hpBarGroup.add(barBg);

    const hpBarFill = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(4.55, 0.28)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide }))
    );
    hpBarFill.rotation.x = -Math.PI / 3;
    hpBarFill.position.set(0, 0.05, 0.05);
    hpBarGroup.add(hpBarFill);

    return {
      root,
      radarDish,
      beaconRing,
      hpBarFill,
      hpBarGroup,
      hitFlashMesh,
    };
  }

  public buildBunkerWreckModel(): THREE.Group {
    const group = new THREE.Group();

    const rubble = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(2.8, 4.2, 0.9, 8)),
      this.matWreckChar
    );
    rubble.position.set(0, 0.42, 0);
    group.add(rubble);

    const bentMast = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.16, 0.22, 2.2, 6)),
      this.matWreckChar
    );
    bentMast.position.set(1.1, 0.9, -0.5);
    bentMast.rotation.set(0.55, 0.4, -0.82);
    group.add(bentMast);

    const emberCore = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(1.15, 10, 8)),
      this.matExhaustGlow
    );
    emberCore.position.set(0, 0.72, 0);
    emberCore.scale.set(1.4, 0.45, 1.4);
    group.add(emberCore);

    return group;
  }

  /**
   * Volatile Pressurized Fuel Depot — shoots/bombs trigger staggered chain-reaction explosions.
   */
  public buildFuelDepotModel(castShadow: boolean): FuelDepot3DModel {
    const root = new THREE.Group();

    // Concrete containment pad
    const pad = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(4.4, 0.36, 3.4)),
      this.matBunkerConcrete
    );
    pad.position.set(0, 0.18, 0);
    pad.receiveShadow = true;
    root.add(pad);

    const tankBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc2410c,
        roughness: 0.38,
        metalness: 0.42,
      })
    );
    const hazardMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 0.55,
        roughness: 0.45,
        metalness: 0.2,
      })
    );

    const cylGeo = this.trackGeo(new THREE.CylinderGeometry(0.72, 0.72, 3.1, 12));
    cylGeo.rotateZ(Math.PI / 2);
    const bandGeo = this.trackGeo(new THREE.CylinderGeometry(0.75, 0.75, 0.38, 12));
    bandGeo.rotateZ(Math.PI / 2);

    ([-0.82, 0.82] as const).forEach((zOff) => {
      const tank = new THREE.Mesh(cylGeo, tankBodyMat);
      tank.position.set(0, 1.05, zOff);
      tank.castShadow = castShadow;
      root.add(tank);

      ([-0.9, 0.9] as const).forEach((xOff) => {
        const band = new THREE.Mesh(bandGeo, hazardMat);
        band.position.set(xOff, 1.05, zOff);
        root.add(band);
      });
    });

    const coreMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffedd5,
        transparent: true,
        opacity: 0.92,
      })
    );
    const coreGlow = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.54, 0)), coreMat);
    coreGlow.position.set(0, 1.85, 0);
    root.add(coreGlow);

    const beaconRing = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(2.55, 2.95, 24)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xf97316,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      )
    );
    beaconRing.rotation.x = -Math.PI / 2;
    beaconRing.position.set(0, 0.14, 0);
    root.add(beaconRing);

    const hitFlashMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(4.2, 2.1, 3.2)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xfef08a,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );
    hitFlashMesh.position.set(0, 1.05, 0);
    root.add(hitFlashMesh);

    return { root, coreGlow, beaconRing, hitFlashMesh };
  }

  /**
   * Parachuting Tactical Supply Pod — grants 8-second weapon mutations mid-sortie.
   */
  public buildSupplyPodModel(): SupplyPod3DModel {
    const root = new THREE.Group();
    const crate = new THREE.Group();
    root.add(crate);

    const bodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.32,
        metalness: 0.65,
      })
    );
    const trimMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
      })
    );

    const hexBody = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.95, 0.95, 1.35, 6)), bodyMat);
    crate.add(hexBody);

    const trimTop = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.02, 1.02, 0.22, 6)), trimMat);
    trimTop.position.y = 0.56;
    crate.add(trimTop);

    const trimBot = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.02, 1.02, 0.22, 6)), trimMat);
    trimBot.position.y = -0.56;
    crate.add(trimBot);

    const beaconRing = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(1.45, 1.85, 24)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x10b981,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    beaconRing.rotation.x = -Math.PI / 2;
    root.add(beaconRing);

    // Translucent parachute canopy above crate
    const parachute = new THREE.Group();
    parachute.position.set(0, 2.4, 0);
    root.add(parachute);

    const canopyGeo = this.trackGeo(
      new THREE.SphereGeometry(1.8, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48)
    );
    const canopyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
      })
    );
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    parachute.add(canopy);

    const shroudMat = this.trackMat(new THREE.LineBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.55 }));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const lineGeo = this.trackGeo(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(Math.cos(a) * 1.55, 0.15, Math.sin(a) * 1.55),
          new THREE.Vector3(0, -1.8, 0),
        ])
      );
      parachute.add(new THREE.Line(lineGeo, shroudMat));
    }

    return { root, crate, parachute, beaconRing };
  }

  /**
   * Sector 8 / Endless Periodic Command Fortress Dreadnought Boss
   * Massive twin-turret armored stronghold with central plasma reactor core & rotating flak array.
   */
  public buildCommandFortressBossModel(castShadow: boolean): Boss3DModel {
    const root = new THREE.Group();

    const armorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x292d36,
        roughness: 0.48,
        metalness: 0.58,
      })
    );
    const trimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb91c1c,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.45,
        roughness: 0.42,
        metalness: 0.4,
      })
    );

    // Massive terraced hexagonal armored hull
    const baseHull = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(7.2, 8.6, 2.4, 8)),
      armorMat
    );
    baseHull.position.y = 1.2;
    baseHull.castShadow = castShadow;
    baseHull.receiveShadow = true;
    root.add(baseHull);

    const upperDeck = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(11.4, 1.7, 6.2)),
      armorMat
    );
    upperDeck.position.y = 2.9;
    upperDeck.castShadow = castShadow;
    root.add(upperDeck);

    // Crimson dreadnought armor stripes
    const frontGlacis = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(9.6, 0.55, 1.4)),
      trimMat
    );
    frontGlacis.position.set(0, 2.4, 3.2);
    root.add(frontGlacis);

    // Glowing Central Reactor Core
    const reactorCore = new THREE.Mesh(
      this.trackGeo(new THREE.OctahedronGeometry(1.75, 1)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xf97316,
        })
      )
    );
    reactorCore.position.set(0, 4.3, 0.2);
    root.add(reactorCore);

    // Twin Flanking Heavy AA Flak Turrets
    const buildFlakTurret = (xPos: number) => {
      const tGroup = new THREE.Group();
      tGroup.position.set(xPos, 3.9, 0.4);

      const cupola = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.45, 1.75, 1.25, 8)), armorMat);
      cupola.castShadow = castShadow;
      tGroup.add(cupola);

      const barrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 4.2, 8));
      barrelGeo.rotateX(Math.PI / 2);
      ([-0.42, 0.42] as const).forEach((bx) => {
        const barrel = new THREE.Mesh(barrelGeo, trimMat);
        barrel.position.set(bx, 0.25, 1.9);
        tGroup.add(barrel);
      });

      root.add(tGroup);
      return tGroup;
    };

    const turretLeft = buildFlakTurret(-4.3);
    const turretRight = buildFlakTurret(4.3);

    // Dorsal Command Radar Mast
    const radarDish = new THREE.Group();
    radarDish.position.set(0, 5.8, -1.6);
    const mast = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.24, 0.34, 1.8, 8)), armorMat);
    mast.position.y = -0.6;
    radarDish.add(mast);
    const arrayBar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.8, 0.48, 0.32)), trimMat);
    arrayBar.position.y = 0.35;
    radarDish.add(arrayBar);
    root.add(radarDish);

    // Ground Tactical Danger Ring
    const shieldRing = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(8.9, 9.8, 36)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      )
    );
    shieldRing.rotation.x = -Math.PI / 2;
    shieldRing.position.y = 0.2;
    root.add(shieldRing);

    const hitFlashMesh = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(8.2, 8.8, 4.6, 8)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xfef08a,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );
    hitFlashMesh.position.y = 2.4;
    root.add(hitFlashMesh);

    // Overhead 3D Boss Integrity Bar
    const hpBarGroup = new THREE.Group();
    hpBarGroup.position.set(0, 7.6, 0);
    root.add(hpBarGroup);

    const barBg = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(9.6, 0.65)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: 0x0f1419, side: THREE.DoubleSide }))
    );
    barBg.rotation.x = -Math.PI / 3;
    hpBarGroup.add(barBg);

    const hpBarFill = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(9.2, 0.42)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }))
    );
    hpBarFill.rotation.x = -Math.PI / 3;
    hpBarFill.position.set(0, 0.06, 0.06);
    hpBarGroup.add(hpBarFill);

    return {
      root,
      turretLeft,
      turretRight,
      reactorCore,
      radarDish,
      shieldRing,
      hitFlashMesh,
      hpBarFill,
    };
  }

  /**
   * Autonomous Allied Stealth Wingman Drone (8-second Supply Drop mutation)
   */
  public buildWingmanDroneModel(): WingmanDrone3DModel {
    const root = new THREE.Group();

    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 1.55);
    wingShape.lineTo(1.85, -0.85);
    wingShape.lineTo(0.45, -1.05);
    wingShape.lineTo(0, -0.65);
    wingShape.lineTo(-0.45, -1.05);
    wingShape.lineTo(-1.85, -0.85);
    wingShape.closePath();

    const wingGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.24,
        bevelEnabled: true,
        bevelThickness: 0.05,
        bevelSize: 0.05,
        bevelSegments: 1,
      })
    );
    wingGeo.rotateX(-Math.PI / 2);
    const body = new THREE.Mesh(
      wingGeo,
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          roughness: 0.28,
          metalness: 0.72,
          emissive: 0x0284c7,
          emissiveIntensity: 0.22,
        })
      )
    );
    root.add(body);

    const thruster = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.24, 1.1, 8)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );
    thruster.rotation.x = Math.PI / 2;
    thruster.position.set(0, 0.12, 1.35);
    root.add(thruster);

    const strobeMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    const strobeGeo = this.trackGeo(new THREE.SphereGeometry(0.14, 6, 6));
    const leftStrobe = new THREE.Mesh(strobeGeo, strobeMat);
    leftStrobe.position.set(-1.72, 0.15, 0.78);
    root.add(leftStrobe);

    const rightStrobe = new THREE.Mesh(strobeGeo, strobeMat);
    rightStrobe.position.set(1.72, 0.15, 0.78);
    root.add(rightStrobe);

    return { root, thruster, leftStrobe, rightStrobe };
  }

  public dispose(): void {
    this.disposableTextures.forEach((t) => t.dispose());
    this.disposableGeos.forEach((g) => g.dispose());
    this.disposableMats.forEach((m) => m.dispose());
  }
}
