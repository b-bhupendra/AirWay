import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SoundEngine } from './audio';
import {
  buildMk82BombGeometry,
  buildOrganicPineTierGeometry,
  buildSculptedSoldierGeometries,
  buildStratifiedBoulderGeometry,
  Bunker3DModel,
  Shared3DAssets,
  Tank3DModel,
  WarthogModel,
} from './models3d';
import { fetchGoTerrainChunk } from './goClient';
import { computeMissionGrade } from './ranking';
import { getHighScore, saveHighScore } from './storage';
import {
  applyGoTerrainChunkBuffer,
  CHUNK_LENGTH,
  createCanyonChunkGeometry,
  createDesertTerrainTextures,
  DesertTerrainTextures,
  groundHeightAt,
  PLAYABLE_HALF_WIDTH,
  populateCanyonChunk,
} from './terrain3d';
import {
  BATTLEFIELD_CONFIG,
  GameMode,
  HudSnapshot,
  ProjectedCallout,
  SCORING,
  ScoreBreakdown,
  ThrottleMode,
} from './types';

const AIRCRAFT_BASE_ALTITUDE = 11.5;
const SECTOR_LEN_3D = 64;
const SCROLL_SPEED_3D = 6.6;
const PLAY_LIMIT_X = PLAYABLE_HALF_WIDTH - 2.5;
const BOMB_GRAVITY = 34;
const BOMB_BLAST_RADIUS = 7.2;
const MAX_BOMBS_RACK = 3;
const BOMB_RELOAD_SECONDS = 3.0;
const EVADE_COOLDOWN_SECONDS = 4.2;

const MAX_SOLDIERS = 420;
const MAX_PINES = 220;
const MAX_ROCKS = 180;
const MAX_CRATERS = 110;
const MAX_PROJECTILES = 360;
const MAX_DANMAKU = 320;
const MAX_PICKUPS = 32;
const MAX_BOMBS_ACTIVE = 16;
const MAX_PARTICLES = 640;

// Reusable module-scope math helpers (zero per-frame GC)
const _dummy = new THREE.Object3D();
const _vec3 = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _color = new THREE.Color();
const _zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
const _flightPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -AIRCRAFT_BASE_ALTITUDE);
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

interface Soldier3D {
  x: number;
  z: number;
  vx: number;
  vz: number;
  faction: 'friendly' | 'enemy';
  alive: boolean;
  hp: number;
  facing: number;
  stridePhase: number;
  shootCooldown: number;
}

interface Tank3D {
  id: number;
  x: number;
  z: number;
  hullAngle: number;
  turretAngle: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  shootCooldown: number;
  aaChargeTimer: number;
  targetType: 'aircraft' | 'friendly';
  hitFlash: number;
  muzzleFlash: number;
  smokeTimer: number;
  patrolDir: number;
  patrolSpeed: number;
  patternIndex: number;
  spiralAngle: number;
  model: Tank3DModel | null;
  wreck: THREE.Group | null;
}

interface Prop3D {
  x: number;
  z: number;
  kind: 'pine' | 'rock';
  scale: number;
  rotation: number;
  tint: number;
}

interface Crater3D {
  x: number;
  z: number;
  radius: number;
}

interface Projectile3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  kind: 'gau8' | 'friendly_rifle' | 'enemy_rifle' | 'tank_shell' | 'tank_aa_shell' | 'danmaku_orb';
  life: number;
  maxLife: number;
  grazed?: boolean;
  colorHex?: number;
  radius?: number;
}

interface PickupOrb3D {
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
}

interface Bunker3D {
  id: number;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  hitFlash: number;
  smokeTimer: number;
  flakCooldown: number;
  flakPhase: number;
  model: Bunker3DModel | null;
  wreck: THREE.Group | null;
}

interface Bomb3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface BombShockwave3D {
  mesh: THREE.Mesh;
  progress: number;
  maxRadius: number;
}

interface Particle3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  endSize: number;
  life: number;
  maxLife: number;
  color: number;
  kind: 'fire' | 'smoke' | 'spark' | 'dust' | 'contrail' | 'casing';
}

interface Callout3D {
  id: number;
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface Engine3DCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onGameOver: (breakdown: ScoreBreakdown) => void;
  onContextLost?: (lost: boolean) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class Warthog3DEngine {
  private container: HTMLElement;
  private sound: SoundEngine;
  private callbacks: Engine3DCallbacks;
  private isSoftwareGl: boolean;
  private reducedMotion: boolean;

  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private assets: Shared3DAssets;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private terrainTextures: DesertTerrainTextures;
  private keyLight: THREE.DirectionalLight;
  private keyLightTarget: THREE.Object3D;
  private dustMotes!: THREE.Points;

  // Scrolling sculpted canyon chunks (3 chunks seamlessly recycled ahead of camera)
  private canyonChunks: THREE.Mesh[] = [];
  private chunkCenters: number[] = [];
  private goChunkCache = new Map<number, Float32Array>();
  private goChunkPending = new Set<number>();

  // Extraction line + sector markers group
  private markersGroup: THREE.Group;

  // Player Warthog 3D model + projected ground gun-sight + CCIP parabolic bomb sight
  private warthog: WarthogModel;
  private aimLine: THREE.Line;
  private aimReticle: THREE.Mesh;
  private aimReticleMat: THREE.MeshBasicMaterial;
  private aimLineMat: THREE.LineBasicMaterial;
  private aimPointWorld = new THREE.Vector3();
  private friendlyInSight = false;

  private ccipArcLine!: THREE.Line;
  private ccipArcMat!: THREE.LineBasicMaterial;
  private ccipRing!: THREE.Mesh;
  private ccipRingMat!: THREE.MeshBasicMaterial;
  private ccipTargetWorld = new THREE.Vector3();
  private ccipLocked = false;
  private ccipFriendlyDanger = false;

  // InstancedMesh pools
  private friendlyBodyInst!: THREE.InstancedMesh;
  private friendlyHelmInst!: THREE.InstancedMesh;
  private friendlyRifleInst!: THREE.InstancedMesh;
  private friendlyRingInst!: THREE.InstancedMesh;

  private enemyBodyInst!: THREE.InstancedMesh;
  private enemyHelmInst!: THREE.InstancedMesh;
  private enemyRifleInst!: THREE.InstancedMesh;
  private enemyRingInst!: THREE.InstancedMesh;

  private pineTrunkInst!: THREE.InstancedMesh;
  private pineTier1Inst!: THREE.InstancedMesh;
  private pineTier2Inst!: THREE.InstancedMesh;
  private pineTier3Inst!: THREE.InstancedMesh;
  private rockInst!: THREE.InstancedMesh;
  private craterInst!: THREE.InstancedMesh;

  private projGau8Inst!: THREE.InstancedMesh;
  private projFriendlyInst!: THREE.InstancedMesh;
  private projEnemyInst!: THREE.InstancedMesh;
  private projTankInst!: THREE.InstancedMesh;
  private projAAInst!: THREE.InstancedMesh;
  private projDanmakuCoreInst!: THREE.InstancedMesh;
  private projDanmakuHaloInst!: THREE.InstancedMesh;
  private pickupCoreInst!: THREE.InstancedMesh;
  private pickupHaloInst!: THREE.InstancedMesh;
  private bombInst!: THREE.InstancedMesh;
  private empWaveRing!: THREE.Mesh;

  private particleInst!: THREE.InstancedMesh;

  // Tank, Bunker & Bomb Shockwave container groups
  private tankGroup: THREE.Group;
  private bunkerGroup: THREE.Group;
  private shockwaveGroup: THREE.Group;

  // Loop & lifecycle state
  private frameId = 0;
  private lastTs = 0;
  private running = false;
  private paused = false;
  private disposed = false;

  // Camera & mission progression
  private gameMode: GameMode = 'sortie';
  private cameraZ = 0;
  private camX = 0;
  private finishLineZ = -BATTLEFIELD_CONFIG.TOTAL_SECTORS * SECTOR_LEN_3D - 18;
  private generatedUpToSector = 0;
  private elapsedSeconds = 0;
  private hudSyncTimer = 0;
  private shakeMagnitude = 0;
  private hitStopTimer = 0;
  private fovPunch = 0;
  private camRoll = 0;
  private friendlyFireFlash = 0;
  private nextId = 1;

  // Score, bombing & scroll-hell flow stats
  private enemiesKilled = 0;
  private tanksDestroyed = 0;
  private bunkersDestroyed = 0;
  private bombsDropped = 0;
  private bombDirectHits = 0;
  private enemyByFriendly = 0;
  private grazeCount = 0;
  private bulletsCanceled = 0;
  private combo = 0;
  private maxCombo = 0;
  private comboTimer = 0;
  private flowCharge = 0;
  private focusActive = false;
  private grazePulse = 0;
  private empWaveProgress = -1;
  private friendlyFireCount = 0;
  private bulletsFired = 0;
  private initialFriendlies = 0;
  private highScore = 0;

  // Bomb rack & evade maneuver state
  private bombsReady = MAX_BOMBS_RACK;
  private bombReloadTimer = 0;
  private bombDropCooldown = 0;
  private bombBayPulse = 0;
  private evadeCooldown = 0;
  private evadeRollProgress = -1;
  private evadeRollDir = 1;

  // Aerodynamic aircraft simulation state
  private plane = {
    x: 0,
    y: AIRCRAFT_BASE_ALTITUDE,
    z: 8,
    vx: 0,
    vz: 0,
    hp: 100,
    maxHp: 100,
    hitFlash: 0,
    invulnTimer: 0,
    smokeTimer: 0,
    bankAngle: 0,
    pitchAngle: 0,
    aimAngle: 0,
    speedMultiplier: 1.0,
    throttleMode: 'CRUISE' as ThrottleMode,
    fireCooldown: 0,
    muzzleFlash: 0,
    recoil: 0,
    controlMode: 'keyboard' as 'keyboard' | 'mouse',
  };

  // Simulation pools
  private soldiers: Soldier3D[] = [];
  private tanks: Tank3D[] = [];
  private bunkers: Bunker3D[] = [];
  private bombs: Bomb3D[] = [];
  private bombShockwaves: BombShockwave3D[] = [];
  private props: Prop3D[] = [];
  private craters: Crater3D[] = [];
  private projectiles: Projectile3D[] = [];
  private pickups: PickupOrb3D[] = [];
  private particles: Particle3D[] = [];
  private callouts: Callout3D[] = [];

  // Input state
  private keys = new Set<string>();
  private mouseDown = false;
  private mouseTargetX = 0;
  private mouseTargetZOffset = 8;

  constructor(container: HTMLElement, sound: SoundEngine, callbacks: Engine3DCallbacks) {
    this.container = container;
    this.sound = sound;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // 1. WebGLRenderer setup with software-WebGL guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'crosshair';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.setAttribute('role', 'img');
    this.renderer.domElement.setAttribute(
      'aria-label',
      'TimeOut: Warthog interactive 3D desert canyon close air support battlefield'
    );
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene, Mount Fuji Sunrise-to-Sunset Horizon Haze & Mandatory RoomEnvironment PBR reflections
    this.scene = new THREE.Scene();
    const hazeColor = 0xe8b99b;
    this.scene.background = new THREE.Color(hazeColor);
    this.scene.fog = new THREE.FogExp2(hazeColor, 0.0044);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    // 3. 2.5D Angled Tactical Overhead Perspective Camera
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(320, rect.width || window.innerWidth);
    const h = Math.max(240, rect.height || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 1, 340);
    this.renderer.setSize(w, h, false);

    // 3b. HDR Selective-Threshold Bloom Post-Processing (skipped on software WebGL)
    if (!this.isSoftwareGl) {
      const rt = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        samples: 4,
      });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.36, 0.42, 0.88);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    // 4. Mount Fuji Sunrise-to-Sunset 3-Point Atmospheric Lighting Rig
    const hemi = new THREE.HemisphereLight(0xb8c8f5, 0x9c6244, 1.02);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(0xffdca0, 2.35);
    this.keyLight.position.set(46, 52, 22);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = this.isSoftwareGl ? 1024 : 2048;
    this.keyLight.shadow.mapSize.height = this.isSoftwareGl ? 1024 : 2048;
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 175;
    this.keyLight.shadow.camera.left = -54;
    this.keyLight.shadow.camera.right = 54;
    this.keyLight.shadow.camera.top = 58;
    this.keyLight.shadow.camera.bottom = -58;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.035;
    this.keyLightTarget = new THREE.Object3D();
    this.scene.add(this.keyLightTarget);
    this.keyLight.target = this.keyLightTarget;
    this.scene.add(this.keyLight);

    // Warm soothing sunset coral-rose atmospheric rim light sculpting the stealth jet facets
    const rimLight = new THREE.DirectionalLight(0xf28c80, 0.85);
    rimLight.position.set(-44, 24, -36);
    this.scene.add(rimLight);

    // 5. Shared PBR Assets (with full procedural albedo/bump/roughness maps) & Sculpted Canyon Terrain
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.assets = new Shared3DAssets(this.isSoftwareGl, maxAniso);
    this.terrainTextures = createDesertTerrainTextures(maxAniso);
    this.buildCanyonChunks();
    this.buildSunlitDustMotes();

    // 6. Scene groups & Warthog hero model
    this.markersGroup = new THREE.Group();
    this.scene.add(this.markersGroup);

    this.tankGroup = new THREE.Group();
    this.scene.add(this.tankGroup);

    this.bunkerGroup = new THREE.Group();
    this.scene.add(this.bunkerGroup);

    this.shockwaveGroup = new THREE.Group();
    this.scene.add(this.shockwaveGroup);

    this.warthog = this.assets.buildWarthogModel(!this.isSoftwareGl);
    this.scene.add(this.warthog.root);
    this.scene.add(this.warthog.groundShadow);

    // 7. Projected 3D Gun-Sight Laser, Ground Reticle & CCIP Parabolic Bomb-Drop Sight
    this.aimLineMat = this.assets.trackMat(
      new THREE.LineBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.45 })
    );
    const aimLineGeo = this.assets.trackGeo(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()])
    );
    this.aimLine = new THREE.Line(aimLineGeo, this.aimLineMat);
    this.scene.add(this.aimLine);

    const retGeo = this.assets.trackGeo(new THREE.RingGeometry(1.15, 1.55, 24));
    retGeo.rotateX(-Math.PI / 2);
    this.aimReticleMat = this.assets.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    this.aimReticle = new THREE.Mesh(retGeo, this.aimReticleMat);
    this.scene.add(this.aimReticle);

    // CCIP Parabolic Trajectory Line (15 vertices from belly to ground impact)
    const ccipPts: THREE.Vector3[] = [];
    for (let i = 0; i < 15; i++) ccipPts.push(new THREE.Vector3());
    const ccipArcGeo = this.assets.trackGeo(new THREE.BufferGeometry().setFromPoints(ccipPts));
    this.ccipArcMat = this.assets.trackMat(
      new THREE.LineBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.55,
      })
    );
    this.ccipArcLine = new THREE.Line(ccipArcGeo, this.ccipArcMat);
    this.scene.add(this.ccipArcLine);

    // CCIP Blast-Radius Ground Ring (matches exact Mk-82 lethal radius)
    const ccipRingGeo = this.assets.trackGeo(new THREE.PlaneGeometry(BOMB_BLAST_RADIUS * 2, BOMB_BLAST_RADIUS * 2));
    ccipRingGeo.rotateX(-Math.PI / 2);
    this.ccipRingMat = this.assets.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        map: this.assets.ringTex,
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.ccipRing = new THREE.Mesh(ccipRingGeo, this.ccipRingMat);
    this.scene.add(this.ccipRing);

    // 8. Initialize InstancedMesh pools for soldiers, pines, rocks, craters, projectiles, particles
    this.initInstancedPools();

    // 9. Pre-warm GPU shaders (skip on software WebGL)
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
  }

  private buildCanyonChunks(): void {
    const terrainMat = this.assets.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.terrainTextures.map,
        bumpMap: this.terrainTextures.bumpMap,
        bumpScale: 0.34,
        roughnessMap: this.terrainTextures.roughnessMap,
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.04,
      })
    );

    for (let i = 0; i < 3; i++) {
      const geo = this.assets.trackGeo(createCanyonChunkGeometry());
      const mesh = new THREE.Mesh(geo, terrainMat);
      mesh.receiveShadow = true;
      const zCenter = 40 - i * CHUNK_LENGTH;
      populateCanyonChunk(mesh, zCenter);
      this.scene.add(mesh);
      this.canyonChunks.push(mesh);
      this.chunkCenters.push(zCenter);
    }
  }

  private buildSunlitDustMotes(): void {
    const count = 160;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = 3 + Math.random() * 18;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = this.assets.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = this.assets.trackMat(
      new THREE.PointsMaterial({
        color: 0xffdfba,
        map: this.assets.glowTex,
        size: 0.92,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.dustMotes = new THREE.Points(geo, mat);
    this.scene.add(this.dustMotes);
  }

  private initInstancedPools(): void {
    const cast = !this.isSoftwareGl;

    // Sculpted Multi-Part Infantry Geometries + Holographic Tactical Ground Ring
    const soldierGeos = buildSculptedSoldierGeometries();
    const bodyGeo = this.assets.trackGeo(soldierGeos.bodyGeo);
    const helmGeo = this.assets.trackGeo(soldierGeos.helmGeo);
    const rifleGeo = this.assets.trackGeo(soldierGeos.rifleGeo);
    const ringGeo = this.assets.trackGeo(new THREE.PlaneGeometry(1.75, 1.75));
    ringGeo.rotateX(-Math.PI / 2);
    ringGeo.translate(0, 0.08, 0);

    const makeInst = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number, shadow = false) => {
      const inst = new THREE.InstancedMesh(geo, mat, count);
      inst.castShadow = shadow;
      inst.receiveShadow = shadow;
      inst.frustumCulled = false;
      inst.count = 0;
      this.scene.add(inst);
      return inst;
    };

    this.friendlyBodyInst = makeInst(bodyGeo, this.assets.matFriendlyBody, MAX_SOLDIERS, cast);
    this.friendlyHelmInst = makeInst(helmGeo, this.assets.matFriendlyHelmet, MAX_SOLDIERS, false);
    this.friendlyRifleInst = makeInst(rifleGeo, this.assets.matRifle, MAX_SOLDIERS, false);
    this.friendlyRingInst = makeInst(ringGeo, this.assets.matFriendlyRing, MAX_SOLDIERS, false);

    this.enemyBodyInst = makeInst(bodyGeo, this.assets.matEnemyBody, MAX_SOLDIERS, cast);
    this.enemyHelmInst = makeInst(helmGeo, this.assets.matEnemyHelmet, MAX_SOLDIERS, false);
    this.enemyRifleInst = makeInst(rifleGeo, this.assets.matRifle, MAX_SOLDIERS, false);
    this.enemyRingInst = makeInst(ringGeo, this.assets.matEnemyRing, MAX_SOLDIERS, false);

    // Organic Multi-Tier Sculpted Desert Conifer Pines
    const trunkGeo = this.assets.trackGeo(new THREE.CylinderGeometry(0.2, 0.36, 1.65, 8));
    trunkGeo.translate(0, 0.82, 0);
    const tier1Geo = this.assets.trackGeo(buildOrganicPineTierGeometry(1.9, 2.35, 2.05));
    const tier2Geo = this.assets.trackGeo(buildOrganicPineTierGeometry(1.42, 2.0, 3.3));
    const tier3Geo = this.assets.trackGeo(buildOrganicPineTierGeometry(0.92, 1.6, 4.42));

    this.pineTrunkInst = makeInst(trunkGeo, this.assets.matPineTrunk, MAX_PINES, cast);
    this.pineTier1Inst = makeInst(tier1Geo, this.assets.matPineFoliage, MAX_PINES, cast);
    this.pineTier2Inst = makeInst(tier2Geo, this.assets.matPineFoliage, MAX_PINES, false);
    this.pineTier3Inst = makeInst(tier3Geo, this.assets.matPineFoliage, MAX_PINES, false);

    // Stratified Angular Sandstone Boulders
    const rockGeo = this.assets.trackGeo(buildStratifiedBoulderGeometry());
    this.rockInst = makeInst(rockGeo, this.assets.matBoulder, MAX_ROCKS, cast);

    // Scorched Craters
    const craterGeo = this.assets.trackGeo(new THREE.PlaneGeometry(2, 2));
    craterGeo.rotateX(-Math.PI / 2);
    this.craterInst = makeInst(craterGeo, this.assets.matCrater, MAX_CRATERS, false);

    // Projectiles
    const gau8Geo = this.assets.trackGeo(new THREE.BoxGeometry(0.18, 0.18, 2.6));
    const rifleBoltGeo = this.assets.trackGeo(new THREE.BoxGeometry(0.11, 0.11, 1.05));
    const tankShellGeo = this.assets.trackGeo(new THREE.SphereGeometry(0.32, 6, 6));
    const aaBoltGeo = this.assets.trackGeo(new THREE.CapsuleGeometry(0.28, 1.5, 4, 6));
    aaBoltGeo.rotateX(Math.PI / 2);

    this.projGau8Inst = makeInst(gau8Geo, this.assets.matTracerGau8, MAX_PROJECTILES, false);
    this.projFriendlyInst = makeInst(rifleBoltGeo, this.assets.matTracerFriendly, MAX_PROJECTILES, false);
    this.projEnemyInst = makeInst(rifleBoltGeo, this.assets.matTracerEnemy, MAX_PROJECTILES, false);
    this.projTankInst = makeInst(tankShellGeo, this.assets.matShellTank, 80, false);
    this.projAAInst = makeInst(aaBoltGeo, this.assets.matShellAA, 80, false);

    // High-contrast 2-layer bullet-hell danmaku orbs (white-hot core + glowing colored halo)
    const danmakuCoreGeo = this.assets.trackGeo(new THREE.SphereGeometry(0.46, 8, 8));
    const danmakuHaloGeo = this.assets.trackGeo(new THREE.SphereGeometry(0.92, 10, 8));
    this.projDanmakuCoreInst = makeInst(danmakuCoreGeo, this.assets.matDanmakuCore, MAX_DANMAKU, false);
    this.projDanmakuHaloInst = makeInst(danmakuHaloGeo, this.assets.matDanmakuHalo, MAX_DANMAKU, false);

    // Magnetized Emerald Repair / Flow / Ordnance Orbs dropped by destroyed tanks & bunkers
    const pickupCoreGeo = this.assets.trackGeo(new THREE.OctahedronGeometry(0.58, 0));
    const pickupHaloGeo = this.assets.trackGeo(new THREE.SphereGeometry(1.08, 10, 8));
    this.pickupCoreInst = makeInst(pickupCoreGeo, this.assets.matPickupCore, MAX_PICKUPS, false);
    this.pickupHaloInst = makeInst(pickupHaloGeo, this.assets.matPickupHalo, MAX_PICKUPS, false);

    // Sculpted 3D Falling Mk-82 Gravity Bombs
    const fallingBombGeo = this.assets.trackGeo(buildMk82BombGeometry());
    this.bombInst = makeInst(fallingBombGeo, this.assets.matBombBody, MAX_BOMBS_ACTIVE, cast);

    // Expanding 3D Flow EMP Pulse shockwave ring on the flight plane
    const empGeo = this.assets.trackGeo(new THREE.RingGeometry(0.84, 1.0, 48));
    empGeo.rotateX(-Math.PI / 2);
    const empMat = this.assets.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.empWaveRing = new THREE.Mesh(empGeo, empMat);
    this.empWaveRing.visible = false;
    this.scene.add(this.empWaveRing);

    // Volumetric 3D Particles
    const partGeo = this.assets.trackGeo(new THREE.IcosahedronGeometry(0.55, 0));
    const partMat = this.assets.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 })
    );
    this.particleInst = makeInst(partGeo, partMat, MAX_PARTICLES, false);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.running || this.paused) return;
    if (
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', ' '].includes(e.key) ||
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)
    ) {
      e.preventDefault();
    }
    this.keys.add(e.code);
    if (
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'].includes(e.code)
    ) {
      this.plane.controlMode = 'keyboard';
    }
    if (e.code === 'KeyE' || e.code === 'KeyQ') {
      this.triggerFlowPulse();
    } else if (e.code === 'KeyF' || e.code === 'KeyB') {
      this.dropBomb();
    } else if (e.code === 'KeyC' || e.code === 'KeyR') {
      this.triggerBarrelRoll();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.running || this.paused) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    _ndc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    _raycaster.setFromCamera(_ndc, this.camera);
    if (_raycaster.ray.intersectPlane(_flightPlane, _vec3)) {
      this.mouseTargetX = THREE.MathUtils.clamp(_vec3.x, -PLAY_LIMIT_X, PLAY_LIMIT_X);
      const relZ = _vec3.z - this.cameraZ;
      this.mouseTargetZOffset = THREE.MathUtils.clamp(relZ, -3.5, 16.5);
      this.plane.controlMode = 'mouse';
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (!this.running || this.paused) return;
    this.sound.unlock();
    if (e.button === 0) {
      this.mouseDown = true;
      this.handlePointerMove(e);
    } else if (e.button === 2) {
      this.dropBomb();
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.button === 0) {
      this.mouseDown = false;
    } else {
      this.mouseDown = false;
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.mouseDown = false;
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost?.(true);
  };

  private handleContextRestored = (): void => {
    this.callbacks.onContextLost?.(false);
  };

  public resize = (): void => {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(240, Math.floor(rect.height));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('resize', this.resize);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  public destroy(): void {
    this.disposed = true;
    this.stop();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('resize', this.resize);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.clearTankMeshes();
    this.clearBunkerMeshes();
    this.clearShockwaves();
    this.clearMarkers();
    this.assets.dispose();
    this.terrainTextures.map.dispose();
    this.terrainTextures.bumpMap.dispose();
    this.terrainTextures.roughnessMap.dispose();
    this.envRT?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private clearTankMeshes(): void {
    while (this.tankGroup.children.length > 0) {
      this.tankGroup.remove(this.tankGroup.children[0]);
    }
  }

  private clearBunkerMeshes(): void {
    while (this.bunkerGroup.children.length > 0) {
      this.bunkerGroup.remove(this.bunkerGroup.children[0]);
    }
  }

  private clearShockwaves(): void {
    for (let i = 0; i < this.bombShockwaves.length; i++) {
      const sw = this.bombShockwaves[i];
      sw.mesh.geometry.dispose();
      (sw.mesh.material as THREE.Material).dispose();
      this.shockwaveGroup.remove(sw.mesh);
    }
    this.bombShockwaves = [];
  }

  private clearMarkers(): void {
    while (this.markersGroup.children.length > 0) {
      const child = this.markersGroup.children[0] as THREE.Mesh;
      child.geometry?.dispose();
      if (child.material && !Array.isArray(child.material)) {
        child.material.dispose();
      }
      this.markersGroup.remove(child);
    }
  }

  public start(mode: GameMode): void {
    this.stop();
    this.gameMode = mode;
    this.sound.unlock();
    this.highScore = getHighScore(mode);

    this.cameraZ = 0;
    this.camX = 0;
    this.finishLineZ = -BATTLEFIELD_CONFIG.TOTAL_SECTORS * SECTOR_LEN_3D - 18;
    this.generatedUpToSector = 0;
    this.elapsedSeconds = 0;
    this.hudSyncTimer = 0;
    this.shakeMagnitude = 0;
    this.friendlyFireFlash = 0;
    this.nextId = 1;

    this.enemiesKilled = 0;
    this.tanksDestroyed = 0;
    this.bunkersDestroyed = 0;
    this.bombsDropped = 0;
    this.bombDirectHits = 0;
    this.enemyByFriendly = 0;
    this.grazeCount = 0;
    this.bulletsCanceled = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.flowCharge = 0;
    this.focusActive = false;
    this.grazePulse = 0;
    this.empWaveProgress = -1;
    this.empWaveRing.visible = false;
    this.friendlyFireCount = 0;
    this.bulletsFired = 0;
    this.initialFriendlies = 0;

    this.bombsReady = MAX_BOMBS_RACK;
    this.bombReloadTimer = 0;
    this.bombDropCooldown = 0;
    this.evadeCooldown = 0;
    this.evadeRollProgress = -1;
    this.evadeRollDir = 1;
    this.ccipLocked = false;
    this.ccipFriendlyDanger = false;

    this.plane = {
      x: 0,
      y: AIRCRAFT_BASE_ALTITUDE,
      z: 9,
      vx: 0,
      vz: 0,
      hp: 100,
      maxHp: 100,
      hitFlash: 0,
      invulnTimer: 0,
      smokeTimer: 0,
      bankAngle: 0,
      pitchAngle: 0,
      aimAngle: 0,
      speedMultiplier: 1.0,
      throttleMode: 'CRUISE',
      fireCooldown: 0,
      muzzleFlash: 0,
      recoil: 0,
      controlMode: 'keyboard',
    };

    this.soldiers = [];
    this.tanks = [];
    this.bunkers = [];
    this.bombs = [];
    this.props = [];
    this.craters = [];
    this.projectiles = [];
    this.pickups = [];
    this.particles = [];
    this.callouts = [];
    this.keys.clear();
    this.mouseDown = false;

    this.clearTankMeshes();
    this.clearBunkerMeshes();
    this.clearShockwaves();
    this.clearMarkers();

    // Reset sculpted canyon chunks cleanly to start at Z=0 & warm Go binary lookahead cache
    for (let i = 0; i < this.canyonChunks.length; i++) {
      const zc = 40 - i * CHUNK_LENGTH;
      this.chunkCenters[i] = zc;
      this.applyCanyonChunk(this.canyonChunks[i], zc);
    }
    this.prefetchGoChunk(40 - this.canyonChunks.length * CHUNK_LENGTH);

    // Build Sector Extraction Finish Line strip for 8-Sector Sortie
    if (mode === 'sortie') {
      this.buildExtractionLineMarker(this.finishLineZ);
    }

    // Spawn initial sectors
    const initialSectors = mode === 'sortie' ? BATTLEFIELD_CONFIG.TOTAL_SECTORS : 3;
    for (let s = 1; s <= initialSectors; s++) {
      this.spawnSector(s);
    }

    // Foreground canyon props
    this.spawnPropsInRange(-8, 28, 14);
    this.syncStaticPropInstances();

    this.resize();
    this.running = true;
    this.paused = false;
    this.lastTs = performance.now();
    this.sound.startAmbience();
    this.emitHudSnapshot();
    this.scheduleNextTick();
  }

  private buildExtractionLineMarker(zPos: number): void {
    const stripGeo = new THREE.PlaneGeometry(PLAYABLE_HALF_WIDTH * 2 + 4, 2.2);
    stripGeo.rotateX(-Math.PI / 2);
    const stripMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(0, groundHeightAt(0, zPos) + 0.35, zPos);
    this.markersGroup.add(strip);
  }

  public setPaused(paused: boolean): void {
    if (!this.running) return;
    this.paused = paused;
    if (paused) {
      this.keys.clear();
      this.mouseDown = false;
      this.sound.stopAmbience();
    } else {
      this.lastTs = performance.now();
      this.sound.startAmbience();
    }
  }

  public stop(): void {
    this.running = false;
    this.paused = false;
    this.sound.stopAmbience();
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.frameId = 0;
    }
    this.keys.clear();
    this.mouseDown = false;
  }

  /**
   * Releases a 500-lb Mk-82 Gravity Bomb from the underwing rack onto the live CCIP parabola.
   */
  public dropBomb(): void {
    if (!this.running || this.paused) return;
    if (this.bombsReady <= 0 || this.bombDropCooldown > 0) return;

    this.bombsReady--;
    this.bombsDropped++;
    this.bombDropCooldown = 0.24;
    this.bombBayPulse = 1.0;
    const p = this.plane;
    const forwardScroll = SCROLL_SPEED_3D * p.speedMultiplier;

    // Slight ventral stealth bay station offset matching the internal Mk-82 rack
    const stationOffset = this.bombsReady === 2 ? -0.46 : this.bombsReady === 1 ? 0.46 : 0;

    this.bombs.push({
      x: p.x + stationOffset * Math.cos(p.aimAngle),
      y: p.y - 0.65,
      z: p.z - 0.4,
      vx: p.vx * 0.42 + Math.sin(p.aimAngle) * 5.2,
      vy: -2.2 - Math.max(0, -p.pitchAngle) * 8,
      vz: -(forwardScroll * 2.15) + p.vz * 0.35 - 10.5,
      life: 0,
    });

    this.sound.playBombDrop();
    this.emitHudSnapshot();
  }

  /**
   * Executes a smooth 360-degree aerodynamic Barrel Roll evade with brief invulnerability frames.
   */
  public triggerBarrelRoll(): void {
    if (!this.running || this.paused) return;
    if (this.evadeCooldown > 0 || this.evadeRollProgress >= 0) return;

    this.evadeRollProgress = 0;
    this.evadeCooldown = EVADE_COOLDOWN_SECONDS;
    this.evadeRollDir = this.plane.vx < -1 ? -1 : this.plane.vx > 1 ? 1 : this.evadeRollDir * -1;
    this.plane.invulnTimer = Math.max(this.plane.invulnTimer, 0.56);
    this.plane.vx += this.evadeRollDir * 14;
    this.sound.playBarrelRoll();
    this.addCallout(this.plane.x, this.plane.y + 2.0, this.plane.z, 'BARREL ROLL', '#38BDF8', 0.95);
    this.emitHudSnapshot();
  }

  /**
   * Triggers a cathartic Flow EMP Pulse when Flow Charge is 100%:
   * Vaporizes every enemy danmaku orb & AA shell on screen into golden score motes (+25 each)
   * and restores +20 Hull Armor with a lush D-Major harmonic bloom.
   */
  public triggerFlowPulse(): void {
    if (!this.running || this.paused || this.flowCharge < 100) return;

    this.flowCharge = 0;
    this.empWaveProgress = 0;
    this.empWaveRing.visible = true;
    this.empWaveRing.position.set(this.plane.x, this.plane.y, this.plane.z);
    this.plane.invulnTimer = Math.max(this.plane.invulnTimer, 1.35);

    const prevHp = this.plane.hp;
    this.plane.hp = Math.min(this.plane.maxHp, this.plane.hp + 20);
    const healed = this.plane.hp - prevHp;

    let canceled = 0;
    const kept: Projectile3D[] = [];
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      if (pr.kind === 'danmaku_orb' || pr.kind === 'tank_aa_shell') {
        canceled++;
        this.bulletsCanceled++;
        for (let k = 0; k < 2; k++) {
          this.particles.push({
            x: pr.x,
            y: pr.y,
            z: pr.z,
            vx: (Math.random() - 0.5) * 5,
            vy: 1.5 + Math.random() * 3.5,
            vz: (Math.random() - 0.5) * 5,
            size: 0.34,
            endSize: 0.08,
            life: 0,
            maxLife: 0.45,
            color: k === 0 ? 0x38bdf8 : 0xfef08a,
            kind: 'spark',
          });
        }
      } else {
        kept.push(pr);
      }
    }
    this.projectiles = kept;

    this.sound.playFlowPulse();
    if (canceled > 0) {
      this.combo += Math.min(12, Math.ceil(canceled / 2));
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.comboTimer = 1;
    }

    const cancelPoints = canceled * SCORING.BULLET_CANCEL;
    const label =
      canceled > 0
        ? `FLOW PULSE · +${cancelPoints.toLocaleString()} CANCEL`
        : healed > 0
          ? `FLOW PULSE · +${healed} HULL`
          : 'FLOW PULSE';
    this.addCallout(this.plane.x, this.plane.y + 2.4, this.plane.z, label, '#38BDF8', 1.28);
    this.emitHudSnapshot();
  }

  private finishCurrentSortie(
    outcome: 'MISSION_COMPLETE' | 'SQUADS_LOST' | 'AIRCRAFT_DESTROYED' | 'SORTIE_ABORTED'
  ): void {
    if (!this.running) return;
    this.stop();

    const survivingFriendlies = this.soldiers.filter((s) => s.faction === 'friendly' && s.alive).length;
    const combatScore = this.computeLiveScore();
    const survivingBonus =
      outcome === 'SORTIE_ABORTED' || outcome === 'AIRCRAFT_DESTROYED'
        ? 0
        : survivingFriendlies * SCORING.SURVIVING_FRIENDLY;
    const finalScore = combatScore + survivingBonus;
    const grade = computeMissionGrade(
      finalScore,
      outcome,
      this.friendlyFireCount,
      this.bunkersDestroyed
    );

    const saved = saveHighScore(this.gameMode, finalScore);
    this.highScore = saved.highScore;

    if (outcome === 'MISSION_COMPLETE') {
      this.sound.playMissionComplete();
    }

    const sectorsCleared =
      this.gameMode === 'sortie'
        ? Math.min(
            BATTLEFIELD_CONFIG.TOTAL_SECTORS,
            Math.max(1, Math.floor(-this.cameraZ / SECTOR_LEN_3D) + 1)
          )
        : Math.max(1, Math.floor(-this.cameraZ / SECTOR_LEN_3D));

    this.callbacks.onGameOver({
      enemiesKilled: this.enemiesKilled,
      tanksDestroyed: this.tanksDestroyed,
      bunkersDestroyed: this.bunkersDestroyed,
      bombsDropped: this.bombsDropped,
      bombDirectHits: this.bombDirectHits,
      enemyByFriendly: this.enemyByFriendly,
      grazeCount: this.grazeCount,
      bulletsCanceled: this.bulletsCanceled,
      maxCombo: this.maxCombo,
      friendlyFireCount: this.friendlyFireCount,
      bulletsFired: this.bulletsFired,
      elapsedSeconds: this.elapsedSeconds,
      survivingFriendlies,
      initialFriendlies: this.initialFriendlies,
      combatScore,
      survivingBonus,
      finalScore,
      grade,
      isNewHighScore: saved.isNew,
      highScore: saved.highScore,
      outcome,
      sectorsCleared,
    });
  }

  private spawnSector(sectorIndex: number): void {
    this.generatedUpToSector = sectorIndex;
    const sectorSouthZ = -(sectorIndex - 1) * SECTOR_LEN_3D - 10;
    const sectorNorthZ = -sectorIndex * SECTOR_LEN_3D - 10;

    // 1. Desert Pines & Faceted Sandstone Boulders
    this.spawnPropsInRange(sectorNorthZ, sectorSouthZ, 18);

    // 2. Hostile Infantry Divisions
    const enemyCount = Math.min(46, 22 + sectorIndex * 3);
    const clusters = 2 + (sectorIndex % 2);
    for (let c = 0; c < clusters; c++) {
      const cx =
        -PLAY_LIMIT_X +
        8 +
        ((c + 0.5) / clusters) * (PLAY_LIMIT_X * 2 - 16) +
        (Math.random() - 0.5) * 8;
      const cz = sectorSouthZ - 16 - Math.random() * (SECTOR_LEN_3D - 26);
      const count = Math.floor(enemyCount / clusters);

      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * 6.2;
        this.soldiers.push({
          x: THREE.MathUtils.clamp(cx + Math.cos(a) * r, -PLAY_LIMIT_X + 1.5, PLAY_LIMIT_X - 1.5),
          z: cz + Math.sin(a) * r * 0.75,
          vx: 0,
          vz: 0,
          faction: 'enemy',
          alive: true,
          hp: 1,
          facing: Math.PI,
          stridePhase: Math.random() * Math.PI * 2,
          shootCooldown: 0.4 + Math.random() * 1.4,
        });
      }
    }

    // 3. Allied NATO Blue Infantry Squads
    const friendlyCount = sectorIndex <= 2 ? 10 : 8;
    for (let c = 0; c < 2; c++) {
      const fx = c === 0 ? -16 + Math.random() * 10 : 6 + Math.random() * 10;
      const fz = sectorSouthZ - 5 - Math.random() * 11;
      const squadSize = Math.floor(friendlyCount / 2);

      for (let i = 0; i < squadSize; i++) {
        const col = i % 3;
        const row = Math.floor(i / 3);
        this.soldiers.push({
          x: THREE.MathUtils.clamp(fx + (col - 1) * 1.7 + (Math.random() - 0.5) * 0.6, -PLAY_LIMIT_X + 2, PLAY_LIMIT_X - 2),
          z: fz + row * 1.6 + (Math.random() - 0.5) * 0.5,
          vx: 0,
          vz: 0,
          faction: 'friendly',
          alive: true,
          hp: 2,
          facing: 0,
          stridePhase: Math.random() * Math.PI * 2,
          shootCooldown: 0.35 + Math.random() * 1.0,
        });
        this.initialFriendlies++;
      }
    }

    // 4. Enemy Armored Main Battle Tanks (with 3D composite models & anti-air turrets)
    const tankCount = sectorIndex === 1 ? 1 : sectorIndex <= 4 ? 2 : 3;
    for (let t = 0; t < tankCount; t++) {
      const tx = THREE.MathUtils.clamp(
        -PLAY_LIMIT_X +
          9 +
          ((t + 0.5) / tankCount) * (PLAY_LIMIT_X * 2 - 18) +
          (Math.random() - 0.5) * 7,
        -PLAY_LIMIT_X + 4,
        PLAY_LIMIT_X - 4
      );
      const tz = sectorSouthZ - 24 - Math.random() * (SECTOR_LEN_3D - 32);

      const model = this.assets.buildTankModel(!this.isSoftwareGl);
      const gy = groundHeightAt(tx, tz);
      model.root.position.set(tx, gy, tz);
      const hullAngle = (Math.random() - 0.5) * 0.4 + Math.PI;
      model.root.rotation.y = hullAngle;
      this.tankGroup.add(model.root);

      this.tanks.push({
        id: this.nextId++,
        x: tx,
        z: tz,
        hullAngle,
        turretAngle: Math.PI,
        hp: 10,
        maxHp: 10,
        alive: true,
        shootCooldown: 1.2 + Math.random() * 1.4,
        aaChargeTimer: 0,
        targetType: 'aircraft',
        hitFlash: 0,
        muzzleFlash: 0,
        smokeTimer: 0,
        patrolDir: Math.random() > 0.5 ? 1 : -1,
        patrolSpeed: 1.2 + Math.random() * 0.8,
        patternIndex: (sectorIndex + t) % 3,
        spiralAngle: Math.random() * Math.PI * 2,
        model,
        wreck: null,
      });
    }

    // 5. Fortified Command Bunkers & Munitions Depots (Prime Mk-82 Bombing Objectives!)
    const bunkerCount = sectorIndex >= 4 ? 2 : 1;
    for (let b = 0; b < bunkerCount; b++) {
      const bx =
        bunkerCount === 1
          ? (Math.random() - 0.5) * (PLAY_LIMIT_X * 1.1)
          : b === 0
            ? -PLAY_LIMIT_X * 0.48 + (Math.random() - 0.5) * 6
            : PLAY_LIMIT_X * 0.48 + (Math.random() - 0.5) * 6;
      const bz = sectorSouthZ - 34 - b * 16 - Math.random() * 10;

      const model = this.assets.buildBunkerModel(!this.isSoftwareGl);
      const gy = groundHeightAt(bx, bz);
      model.root.position.set(bx, gy, bz);
      this.bunkerGroup.add(model.root);

      this.bunkers.push({
        id: this.nextId++,
        x: bx,
        z: bz,
        hp: 22,
        maxHp: 22,
        alive: true,
        hitFlash: 0,
        smokeTimer: 0,
        flakCooldown: 2.2 + Math.random() * 1.4,
        flakPhase: Math.random() * Math.PI * 2,
        model,
        wreck: null,
      });
    }
  }

  private spawnPropsInRange(northZ: number, southZ: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const isPine = Math.random() < 0.54;
      // Place props both on the valley floor and scattered along canyon ledges
      const x = (Math.random() * 2 - 1) * (PLAYABLE_HALF_WIDTH + 6);
      const z = northZ + Math.random() * (southZ - northZ);
      this.props.push({
        x,
        z,
        kind: isPine ? 'pine' : 'rock',
        scale: 0.85 + Math.random() * 0.34,
        rotation: Math.random() * Math.PI * 2,
        tint: Math.random(),
      });
    }
  }

  private computeLiveScore(): number {
    return (
      this.enemiesKilled * SCORING.ENEMY_KILLED +
      this.tanksDestroyed * SCORING.TANK_DESTROYED +
      this.bunkersDestroyed * SCORING.BUNKER_DESTROYED +
      this.bombDirectHits * SCORING.BOMB_DIRECT_HIT +
      this.enemyByFriendly * SCORING.ENEMY_BY_FRIENDLY +
      this.grazeCount * SCORING.GRAZE_BONUS +
      this.bulletsCanceled * SCORING.BULLET_CANCEL +
      this.friendlyFireCount * SCORING.FRIENDLY_FIRE +
      this.bulletsFired * SCORING.BULLET_FIRED +
      Math.floor(this.elapsedSeconds) * SCORING.TIME_PER_SECOND
    );
  }

  // =========================================================================
  // GAME LOOP & SOFTWARE-WEBGL PACING (threejs/SKILL.md §2.3)
  // =========================================================================

  private scheduleNextTick(): void {
    if (!this.running || this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (!this.running || this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (!this.running || this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTs) / 1000;
    this.lastTs = now;
    const dt = Math.min(0.055, Math.max(0.001, rawDt));

    if (!this.paused) {
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      } else {
        this.update(dt);
      }
    }

    this.syncSceneVisuals(dt);
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.running) {
      this.scheduleNextTick();
    }
  }

  private update(dt: number): void {
    this.elapsedSeconds += dt;
    if (this.shakeMagnitude > 0) {
      this.shakeMagnitude = Math.max(0, this.shakeMagnitude - dt * 6);
    }
    if (this.friendlyFireFlash > 0) {
      this.friendlyFireFlash = Math.max(0, this.friendlyFireFlash - dt * 2.2);
    }
    if (this.grazePulse > 0) {
      this.grazePulse = Math.max(0, this.grazePulse - dt * 4.2);
    }
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt / 3.8);
      if (this.comboTimer === 0) {
        this.combo = 0;
      }
    }
    if (this.empWaveProgress >= 0) {
      this.empWaveProgress += dt * 1.9;
      if (this.empWaveProgress >= 1) {
        this.empWaveProgress = -1;
        this.empWaveRing.visible = false;
      }
    }

    // Bomb rack auto-rearm, internal bay glow decay & barrel roll cooldown
    this.bombDropCooldown = Math.max(0, this.bombDropCooldown - dt);
    this.bombBayPulse = Math.max(0, this.bombBayPulse - dt * 2.8);
    if (this.bombsReady < MAX_BOMBS_RACK) {
      this.bombReloadTimer += dt;
      if (this.bombReloadTimer >= BOMB_RELOAD_SECONDS) {
        this.bombReloadTimer -= BOMB_RELOAD_SECONDS;
        this.bombsReady = Math.min(MAX_BOMBS_RACK, this.bombsReady + 1);
      }
    } else {
      this.bombReloadTimer = 0;
    }

    if (this.evadeCooldown > 0) {
      this.evadeCooldown = Math.max(0, this.evadeCooldown - dt);
    }
    if (this.evadeRollProgress >= 0) {
      this.evadeRollProgress += dt / 0.46;
      if (this.evadeRollProgress >= 1) {
        this.evadeRollProgress = -1;
      }
    }

    // 1. Dynamic Airspeed Scroll North (-Z) coupled to Dive Boost / Airbrake Throttle
    const scrollDz = SCROLL_SPEED_3D * this.plane.speedMultiplier * dt;
    this.cameraZ -= scrollDz;
    this.recycleCanyonChunks();

    // Endless mode streaming
    if (this.gameMode === 'endless') {
      const neededSector = Math.floor(-this.cameraZ / SECTOR_LEN_3D) + 3;
      if (this.generatedUpToSector < neededSector) {
        while (this.generatedUpToSector < neededSector) {
          this.spawnSector(this.generatedUpToSector + 1);
        }
        this.pruneOldEntities();
        this.syncStaticPropInstances();
      }
    }

    // 2. Update A-10 Warthog aerodynamic flight, dive/climb, CCIP sight & GAU-8 rotary cannon
    this.updateAircraft(dt, scrollDz);

    // 3. Update active infantry skirmish AI
    this.updateSoldiers(dt);

    // 4. Update enemy armored tanks & fortified command bunkers
    this.updateTanks(dt);
    this.updateBunkers(dt);

    // 5. Update 3D projectiles, falling Mk-82 bombs, magic-pixel hitbox & graze detection
    this.updateProjectiles(dt);
    if (!this.running) return;
    this.updateBombs(dt);

    // 6. Update magnetized Repair / Flow / Ordnance pickups
    this.updatePickups(dt);

    // 7. Update particles, bomb shockwaves & floating callouts
    this.updateEffects(dt);

    // 8. Check extraction finish line or endless squad wipe
    if (this.gameMode === 'sortie' && this.plane.z <= this.finishLineZ) {
      this.finishCurrentSortie('MISSION_COMPLETE');
      return;
    }

    if (this.gameMode === 'endless') {
      const anyFriendlyAlive = this.soldiers.some((s) => s.faction === 'friendly' && s.alive);
      if (!anyFriendlyAlive && this.elapsedSeconds > 5) {
        this.finishCurrentSortie('SQUADS_LOST');
        return;
      }
    }

    // 9. Sync throttled HUD snapshot + projected 3D callouts (~20Hz)
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.05) {
      this.hudSyncTimer = 0;
      this.emitHudSnapshot();
    }
  }

  private applyCanyonChunk(mesh: THREE.Mesh, zCenter: number): void {
    const cached = this.goChunkCache.get(zCenter);
    if (cached && applyGoTerrainChunkBuffer(mesh, zCenter, cached)) {
      this.goChunkCache.delete(zCenter);
      return;
    }
    populateCanyonChunk(mesh, zCenter);
  }

  private prefetchGoChunk(zCenter: number): void {
    if (this.disposed || this.goChunkCache.has(zCenter) || this.goChunkPending.has(zCenter)) {
      return;
    }
    this.goChunkPending.add(zCenter);
    void fetchGoTerrainChunk(zCenter).then((buf) => {
      this.goChunkPending.delete(zCenter);
      if (!buf || this.disposed) return;
      if (this.goChunkCache.size >= 6) {
        const oldestKey = this.goChunkCache.keys().next().value;
        if (oldestKey !== undefined) this.goChunkCache.delete(oldestKey);
      }
      this.goChunkCache.set(zCenter, buf);
    });
  }

  private recycleCanyonChunks(): void {
    for (let i = 0; i < this.canyonChunks.length; i++) {
      if (this.chunkCenters[i] - CHUNK_LENGTH / 2 > this.cameraZ + 55) {
        const minZ = Math.min(...this.chunkCenters);
        const nextZ = minZ - CHUNK_LENGTH;
        this.chunkCenters[i] = nextZ;
        this.applyCanyonChunk(this.canyonChunks[i], nextZ);
        this.prefetchGoChunk(nextZ - CHUNK_LENGTH);
      }
    }
  }

  private pruneOldEntities(): void {
    const cullZ = this.cameraZ + 48;
    this.soldiers = this.soldiers.filter((s) => s.z < cullZ || (s.faction === 'friendly' && s.alive));
    this.props = this.props.filter((p) => p.z < cullZ);
    this.craters = this.craters.filter((c) => c.z < cullZ);

    const keptTanks: Tank3D[] = [];
    for (let i = 0; i < this.tanks.length; i++) {
      const t = this.tanks[i];
      if (t.z > cullZ) {
        if (t.model) this.tankGroup.remove(t.model.root);
        if (t.wreck) this.tankGroup.remove(t.wreck);
      } else {
        keptTanks.push(t);
      }
    }
    this.tanks = keptTanks;

    const keptBunkers: Bunker3D[] = [];
    for (let i = 0; i < this.bunkers.length; i++) {
      const b = this.bunkers[i];
      if (b.z > cullZ) {
        if (b.model) this.bunkerGroup.remove(b.model.root);
        if (b.wreck) this.bunkerGroup.remove(b.wreck);
      } else {
        keptBunkers.push(b);
      }
    }
    this.bunkers = keptBunkers;
  }

  private updateAircraft(dt: number, scrollDz: number): void {
    const p = this.plane;
    p.z -= scrollDz;
    const minZ = this.cameraZ - 3.5;
    const maxZ = this.cameraZ + 16.5;

    // Precision Focus Mode (Hold Shift): crisp micro-dodging + stabilized CCIP + tight cannon spread
    this.focusActive = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speedScale = this.focusActive ? 0.48 : 1.0;
    const maxVx = 38 * speedScale;
    const maxVz = 26 * speedScale;

    let throttleInput = 0;

    if (p.controlMode === 'keyboard') {
      let ix = 0;
      let iz = 0;
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) ix -= 1;
      if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) ix += 1;
      if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) iz -= 1;
      if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) iz += 1;
      throttleInput = -iz; // +1 = Dive Boost, -1 = Airbrake Flare
      if (ix !== 0 && iz !== 0) {
        ix *= 0.7071;
        iz *= 0.7071;
      }

      const targetVx = ix * maxVx;
      const targetVz = iz * maxVz;
      // Masterful crisp aerodynamic responsiveness (zero float, silky damping)
      p.vx = THREE.MathUtils.damp(p.vx, targetVx, 20, dt);
      p.vz = THREE.MathUtils.damp(p.vz, targetVz, 18, dt);
      p.x += p.vx * dt;
      p.z += p.vz * dt;
    } else {
      const targetZ = this.cameraZ + this.mouseTargetZOffset;
      const dx = this.mouseTargetX - p.x;
      const dz = targetZ - p.z;
      const desiredVx = THREE.MathUtils.clamp(dx * (this.focusActive ? 5.6 : 12.2), -maxVx * 1.15, maxVx * 1.15);
      const desiredVz = THREE.MathUtils.clamp(dz * (this.focusActive ? 5.0 : 10.0), -maxVz * 1.1, maxVz * 1.1);
      p.vx = THREE.MathUtils.damp(p.vx, desiredVx, 19, dt);
      p.vz = THREE.MathUtils.damp(p.vz, desiredVz, 18, dt);
      p.x += p.vx * dt;
      p.z += p.vz * dt;

      // Mouse forward position smoothly commands Dive Boost / Airbrake
      const relZNorm = (8.5 - this.mouseTargetZOffset) / 10; // forward -> +1, back -> -1
      throttleInput = THREE.MathUtils.clamp(relZNorm, -1, 1);
    }

    p.x = THREE.MathUtils.clamp(p.x, -PLAY_LIMIT_X, PLAY_LIMIT_X);
    p.z = THREE.MathUtils.clamp(p.z, minZ, maxZ);

    // Masterful Flight Kinematics: Throttle-coupled Airspeed, Pitch Dive/Flare, & Altitude Envelope
    const targetSpeedMult = this.focusActive
      ? 0.82
      : throttleInput > 0.25
        ? 1.0 + throttleInput * 0.38
        : throttleInput < -0.25
          ? 1.0 + throttleInput * 0.3
          : 1.0;
    p.speedMultiplier = THREE.MathUtils.damp(p.speedMultiplier, targetSpeedMult, 6.5, dt);
    p.throttleMode =
      p.speedMultiplier > 1.12 ? 'BOOST' : p.speedMultiplier < 0.86 ? 'BRAKE' : 'CRUISE';

    // Dive lowers altitude slightly for tighter CCIP bomb drops; Airbrake climbs slightly for sightlines
    const targetAlt =
      AIRCRAFT_BASE_ALTITUDE -
      (p.speedMultiplier - 1.0) * 4.8 +
      (this.evadeRollProgress >= 0 ? Math.sin(this.evadeRollProgress * Math.PI) * 1.4 : 0);
    p.y = THREE.MathUtils.damp(p.y, THREE.MathUtils.clamp(targetAlt, 9.2, 13.4), 7, dt);

    // Coordinated Pitch + Roll + Yaw
    const targetPitch = THREE.MathUtils.clamp((1.0 - p.speedMultiplier) * 0.42 + p.vz * 0.005, -0.18, 0.16);
    p.pitchAngle = THREE.MathUtils.damp(p.pitchAngle, targetPitch, 10, dt);

    const targetBank = THREE.MathUtils.clamp(p.vx / (this.focusActive ? 54 : 35), -0.62, 0.62);
    p.bankAngle = THREE.MathUtils.damp(p.bankAngle, targetBank, 14, dt);
    p.aimAngle = p.bankAngle * (this.focusActive ? 0.3 : 0.62);

    // Wingtip sunrise-pearl condensation ribbons during hard banks, dive boost, or barrel roll
    if (
      (Math.abs(p.bankAngle) > 0.2 || p.throttleMode === 'BOOST' || this.evadeRollProgress >= 0) &&
      Math.random() < (this.evadeRollProgress >= 0 ? 0.95 : 0.62)
    ) {
      const span = 3.82 * Math.cos(p.bankAngle);
      [-span, span].forEach((wx) => {
        this.particles.push({
          x: p.x + wx * Math.cos(p.aimAngle),
          y: p.y + (wx < 0 ? 1 : -1) * Math.sin(p.bankAngle) * 1.9,
          z: p.z + 1.65,
          vx: 0,
          vy: 0,
          vz: 2.8 * p.speedMultiplier,
          size: 0.22,
          endSize: 0.68,
          life: 0,
          maxLife: 0.36,
          color: this.evadeRollProgress >= 0 ? 0xbae6fd : 0xfff3e0,
          kind: 'contrail',
        });
      });
    }

    // Twin J-35 afterburner supersonic heat embers & Mach exhaust trail
    const abSpawnChance =
      p.throttleMode === 'BOOST' ? 0.92 : p.throttleMode === 'CRUISE' ? 0.42 : 0.12;
    if (Math.random() < abSpawnChance) {
      const cosAim = Math.cos(p.aimAngle);
      const sinAim = Math.sin(p.aimAngle);
      const cosBank = Math.cos(p.bankAngle);
      const sinBank = Math.sin(p.bankAngle);
      const exhaustZ = 4.65;
      const isBoost = p.throttleMode === 'BOOST';
      ([-0.55, 0.55] as const).forEach((ex) => {
        const localX = ex * cosBank;
        const worldX = p.x + localX * cosAim - exhaustZ * sinAim;
        const worldY = p.y + 0.08 - ex * sinBank;
        const worldZ = p.z + localX * sinAim + exhaustZ * cosAim;
        this.particles.push({
          x: worldX + (Math.random() - 0.5) * 0.14,
          y: worldY + (Math.random() - 0.5) * 0.1,
          z: worldZ,
          vx: -sinAim * (isBoost ? 6.5 : 3.2) + (Math.random() - 0.5) * 0.6,
          vy: (Math.random() - 0.5) * 0.35,
          vz: cosAim * (isBoost ? 14.5 : 8.5),
          size: isBoost ? 0.34 : 0.22,
          endSize: 0.04,
          life: 0,
          maxLife: isBoost ? 0.22 : 0.16,
          color: isBoost ? (Math.random() < 0.42 ? 0x93c5fd : 0xffa73b) : 0xff8a30,
          kind: 'fire',
        });
      });
    }

    p.muzzleFlash = Math.max(0, p.muzzleFlash - dt * 18);
    p.recoil = Math.max(0, p.recoil - dt * 16);
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 5);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);

    // Low-hull battle damage smoke trail
    if (p.hp <= 40) {
      p.smokeTimer -= dt;
      if (p.smokeTimer <= 0) {
        p.smokeTimer = 0.08;
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 1.2,
          y: p.y + 0.4,
          z: p.z + 2.2,
          vx: (Math.random() - 0.5) * 1.5,
          vy: 0.8,
          vz: 4.5,
          size: 0.45,
          endSize: 1.5,
          life: 0,
          maxLife: 0.65,
          color: 0x262b32,
          kind: 'smoke',
        });
      }
    }

    // Compute exact projected ground aim point & check if a friendly is in the line of fire
    const groundRange = 24 + (p.y - 9.2) * 0.9;
    const gx = p.x + Math.sin(p.aimAngle) * groundRange;
    const gz = p.z - Math.cos(p.aimAngle) * groundRange;
    const gy = groundHeightAt(gx, gz);
    this.aimPointWorld.set(gx, gy + 0.14, gz);

    this.friendlyInSight = false;
    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive || s.faction !== 'friendly') continue;
      const dx = s.x - gx;
      const dz = s.z - gz;
      if (dx * dx + dz * dz < 4.2 * 4.2) {
        this.friendlyInSight = true;
        break;
      }
    }

    // Compute Live Parabolic CCIP Bomb Impact Point (Continuously Computed Impact Point)
    const forwardScroll = SCROLL_SPEED_3D * p.speedMultiplier;
    const bVx = p.vx * 0.42 + Math.sin(p.aimAngle) * 5.2;
    const bVy0 = -2.2 - Math.max(0, -p.pitchAngle) * 8;
    const bVz = -(forwardScroll * 2.15) + p.vz * 0.35 - 10.5;
    const dropHeight = Math.max(2, p.y - 0.65 - groundHeightAt(p.x, p.z - 16));
    // Solve 0.5 * g * t^2 - bVy0 * t - dropHeight = 0 for time-to-impact t
    const disc = bVy0 * bVy0 + 2 * BOMB_GRAVITY * dropHeight;
    const tImpact = (bVy0 + Math.sqrt(Math.max(0.01, disc))) / BOMB_GRAVITY;
    const ccipX = THREE.MathUtils.clamp(p.x + bVx * tImpact, -PLAY_LIMIT_X - 2, PLAY_LIMIT_X + 2);
    const ccipZ = p.z - 0.4 + bVz * tImpact;
    const ccipY = groundHeightAt(ccipX, ccipZ);
    this.ccipTargetWorld.set(ccipX, ccipY + 0.18, ccipZ);

    // Check CCIP Lock-On (Bunker or Tank inside blast radius) & Friendly Safety
    this.ccipLocked = false;
    this.ccipFriendlyDanger = false;
    const lockRadSq = (BOMB_BLAST_RADIUS + 2.2) * (BOMB_BLAST_RADIUS + 2.2);
    for (let i = 0; i < this.bunkers.length; i++) {
      const bk = this.bunkers[i];
      if (!bk.alive) continue;
      const dx = bk.x - ccipX;
      const dz = bk.z - ccipZ;
      if (dx * dx + dz * dz <= lockRadSq) {
        this.ccipLocked = true;
        break;
      }
    }
    if (!this.ccipLocked) {
      for (let i = 0; i < this.tanks.length; i++) {
        const tk = this.tanks[i];
        if (!tk.alive) continue;
        const dx = tk.x - ccipX;
        const dz = tk.z - ccipZ;
        if (dx * dx + dz * dz <= BOMB_BLAST_RADIUS * BOMB_BLAST_RADIUS) {
          this.ccipLocked = true;
          break;
        }
      }
    }
    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive || s.faction !== 'friendly') continue;
      const dx = s.x - ccipX;
      const dz = s.z - ccipZ;
      if (dx * dx + dz * dz <= (BOMB_BLAST_RADIUS + 0.8) * (BOMB_BLAST_RADIUS + 0.8)) {
        this.ccipFriendlyDanger = true;
        break;
      }
    }

    // Update 15-point CCIP parabolic trajectory arc geometry
    const arcPos = this.ccipArcLine.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < 15; i++) {
      const frac = i / 14;
      const ti = tImpact * frac;
      const ax = p.x + bVx * ti;
      const ay = Math.max(ccipY + 0.2, p.y - 0.65 + bVy0 * ti - 0.5 * BOMB_GRAVITY * ti * ti);
      const az = p.z - 0.4 + bVz * ti;
      arcPos.setXYZ(i, ax, ay, az);
    }
    arcPos.needsUpdate = true;

    // GAU-8/A Avenger 30mm rotary cannon firing (tighter surgical cadence in Focus Mode)
    const wantsFire = this.keys.has('Space') || this.mouseDown;
    if (wantsFire && p.fireCooldown <= 0) {
      this.fireGau8Round();
      p.fireCooldown = this.focusActive ? 0.054 : 0.062;
    }
  }

  private fireGau8Round(): void {
    const p = this.plane;
    const startX = p.x + Math.sin(p.aimAngle) * 4.4;
    const startY = p.y - 0.25;
    const startZ = p.z - Math.cos(p.aimAngle) * 4.4;

    // Tight surgical dispersion in Focus Mode, broader sweep normally
    const spreadMag = this.focusActive ? 0.24 : 1.05;
    const spreadX = (Math.random() - 0.5) * spreadMag;
    const spreadZ = (Math.random() - 0.5) * spreadMag;
    const tx = this.aimPointWorld.x + spreadX;
    const ty = groundHeightAt(tx, this.aimPointWorld.z + spreadZ);
    const tz = this.aimPointWorld.z + spreadZ;

    const dx = tx - startX;
    const dy = ty - startY;
    const dz = tz - startZ;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const speed = 98;

    this.projectiles.push({
      x: startX,
      y: startY,
      z: startZ,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      vz: (dz / dist) * speed,
      kind: 'gau8',
      life: 0,
      maxLife: (dist / speed) * 1.28,
    });

    this.bulletsFired++;
    p.muzzleFlash = 1;
    p.recoil = 0.32;
    this.sound.playGau8Pulse(this.focusActive);

    // Eject spinning brass casing
    const side = Math.random() > 0.5 ? 1 : -1;
    this.particles.push({
      x: p.x + side * 0.5,
      y: p.y - 0.4,
      z: p.z - 1.4,
      vx: side * (4 + Math.random() * 4) + p.vx * 0.2,
      vy: -3.5,
      vz: 3.5 + Math.random() * 2,
      size: 0.2,
      endSize: 0.14,
      life: 0,
      maxLife: 0.38,
      color: 0xfbbf24,
      kind: 'casing',
    });
  }

  private updateSoldiers(dt: number): void {
    const northBound = this.cameraZ - 72;
    const southBound = this.cameraZ + 28;

    const activeFriendlies: Soldier3D[] = [];
    const activeEnemies: Soldier3D[] = [];

    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive) continue;
      if (s.z < northBound || s.z > southBound) continue;
      if (s.faction === 'friendly') activeFriendlies.push(s);
      else activeEnemies.push(s);
    }

    const updateFaction = (group: Soldier3D[], opps: Soldier3D[], isFriendly: boolean) => {
      for (let i = 0; i < group.length; i++) {
        const s = group[i];
        s.shootCooldown -= dt;

        let best: Soldier3D | null = null;
        let bestDistSq = 22 * 22;
        for (let j = 0; j < opps.length; j++) {
          const opp = opps[j];
          const dx = opp.x - s.x;
          const dz = opp.z - s.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = opp;
          }
        }

        if (best) {
          const dx = best.x - s.x;
          const dz = best.z - s.z;
          const dist = Math.sqrt(bestDistSq) || 1;
          s.facing = Math.atan2(dx, dz) + Math.PI;

          const ideal = isFriendly ? 9.5 : 8.5;
          if (dist > ideal) {
            const spd = isFriendly ? 2.8 : 2.3;
            s.vx = (dx / dist) * spd;
            s.vz = (dz / dist) * spd;
            s.stridePhase += dt * 9;
          } else {
            s.vx *= 0.85;
            s.vz *= 0.85;
          }

          if (dist < 17 && s.shootCooldown <= 0) {
            const spread = (Math.random() - 0.5) * 0.14;
            const angle = Math.atan2(dx, dz) + spread;
            const bSpd = 26;
            const sy = groundHeightAt(s.x, s.z) + 0.72;
            this.projectiles.push({
              x: s.x + Math.sin(angle) * 0.6,
              y: sy,
              z: s.z + Math.cos(angle) * 0.6,
              vx: Math.sin(angle) * bSpd,
              vy: 0,
              vz: Math.cos(angle) * bSpd,
              kind: isFriendly ? 'friendly_rifle' : 'enemy_rifle',
              life: 0,
              maxLife: 0.72,
            });
            s.shootCooldown = isFriendly ? 0.85 + Math.random() * 0.7 : 1.15 + Math.random() * 0.9;
            this.sound.playSkirmishShot();
          }
        } else {
          if (isFriendly) {
            s.facing = 0;
            s.vx *= 0.9;
            s.vz = -3.1;
            s.stridePhase += dt * 8;
          } else {
            s.facing = Math.PI;
            s.vx *= 0.9;
            s.vz = 0.8;
            s.stridePhase += dt * 3.5;
          }
        }

        s.x = THREE.MathUtils.clamp(s.x + s.vx * dt, -PLAY_LIMIT_X + 1, PLAY_LIMIT_X - 1);
        s.z += s.vz * dt;
      }
    };

    updateFaction(activeFriendlies, activeEnemies, true);
    updateFaction(activeEnemies, activeFriendlies, false);
  }

  private updateTanks(dt: number): void {
    const northBound = this.cameraZ - 76;
    const southBound = this.cameraZ + 26;
    const p = this.plane;

    for (let i = 0; i < this.tanks.length; i++) {
      const tank = this.tanks[i];
      const gy = groundHeightAt(tank.x, tank.z);

      if (!tank.alive) {
        if (tank.z > northBound && tank.z < southBound) {
          tank.smokeTimer -= dt;
          if (tank.smokeTimer <= 0) {
            tank.smokeTimer = 0.24;
            this.particles.push({
              x: tank.x + (Math.random() - 0.5) * 0.9,
              y: gy + 1.1,
              z: tank.z + (Math.random() - 0.5) * 0.9,
              vx: 0.8 + Math.random() * 0.8,
              vy: 2.6 + Math.random() * 1.4,
              vz: 0.4,
              size: 0.55,
              endSize: 1.9,
              life: 0,
              maxLife: 1.35,
              color: 0x22262b,
              kind: 'smoke',
            });
          }
        }
        continue;
      }

      if (tank.z < northBound || tank.z > southBound) continue;

      tank.hitFlash = Math.max(0, tank.hitFlash - dt * 8);
      tank.muzzleFlash = Math.max(0, tank.muzzleFlash - dt * 7);
      tank.shootCooldown -= dt;

      // Subtle lateral armor patrol along desert dunes
      tank.x += tank.patrolDir * tank.patrolSpeed * dt;
      if (tank.x < -PLAY_LIMIT_X + 4) tank.patrolDir = 1;
      if (tank.x > PLAY_LIMIT_X - 4) tank.patrolDir = -1;

      if (tank.hp / tank.maxHp < 0.45) {
        tank.smokeTimer -= dt;
        if (tank.smokeTimer <= 0) {
          tank.smokeTimer = 0.16;
          this.particles.push({
            x: tank.x + (Math.random() - 0.5) * 0.8,
            y: gy + 1.4,
            z: tank.z + 0.5,
            vx: 0.7,
            vy: 2.4,
            vz: 0,
            size: 0.45,
            endSize: 1.5,
            life: 0,
            maxLife: 0.9,
            color: 0x2b3036,
            kind: 'smoke',
          });
        }
      }

      // Check if player A-10 is ahead in anti-air engagement cone
      const dxPlane = p.x - tank.x;
      const dzPlane = p.z - tank.z;
      const distPlaneSq = dxPlane * dxPlane + dzPlane * dzPlane;
      const canEngageAircraft =
        tank.z < p.z - 6 && tank.z > this.cameraZ - 58 && distPlaneSq < 56 * 56;

      // Also check nearest living friendly squad
      let nearestFriendly: Soldier3D | null = null;
      let bestDistSq = 28 * 28;
      for (let j = 0; j < this.soldiers.length; j++) {
        const s = this.soldiers[j];
        if (!s.alive || s.faction !== 'friendly') continue;
        const dx = s.x - tank.x;
        const dz = s.z - tank.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          nearestFriendly = s;
        }
      }

      if (tank.aaChargeTimer <= 0) {
        if (canEngageAircraft && (!nearestFriendly || tank.targetType === 'aircraft')) {
          tank.targetType = 'aircraft';
        } else if (nearestFriendly) {
          tank.targetType = 'friendly';
        } else if (canEngageAircraft) {
          tank.targetType = 'aircraft';
        }
      }

      if (tank.targetType === 'aircraft' && canEngageAircraft) {
        const leadX = p.x + p.vx * 0.2;
        const leadZ = p.z - 1.5;
        // Three.js turret barrel points along local -Z -> atan2(dx, dz) + PI aligns -Z toward target
        const desiredAngle = Math.atan2(leadX - tank.x, leadZ - tank.z) + Math.PI;
        let diff = desiredAngle - tank.turretAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        tank.turretAngle += diff * Math.min(1, dt * 3.4);

        if (tank.aaChargeTimer > 0) {
          tank.aaChargeTimer += dt * 2.4;
          if (tank.aaChargeTimer >= 1) {
            const muzzleX = tank.x - Math.sin(tank.turretAngle) * 3.8;
            const muzzleY = gy + 2.2;
            const muzzleZ = tank.z - Math.cos(tank.turretAngle) * 3.8;
            const baseAngle = Math.atan2(p.x - muzzleX, p.z - muzzleZ);
            const currentSector = Math.max(1, Math.floor(-this.cameraZ / SECTOR_LEN_3D) + 1);
            const densityBoost = Math.min(2, Math.floor((currentSector - 1) / 3));

            if (tank.patternIndex === 0) {
              // Pattern 1: 5-Way / 7-Way Aimed Crimson Fan Spread (readable lanes to thread!)
              const count = 5 + densityBoost * 2;
              const half = Math.floor(count / 2);
              const step = 0.21;
              const speed = 15.8;
              for (let k = -half; k <= half; k++) {
                const a = baseAngle + k * step;
                this.projectiles.push({
                  x: muzzleX,
                  y: muzzleY,
                  z: muzzleZ,
                  vx: Math.sin(a) * speed,
                  vy: 0,
                  vz: Math.cos(a) * speed,
                  kind: 'danmaku_orb',
                  life: 0,
                  maxLife: 4.8,
                  colorHex: 0xff2e4c,
                });
              }
            } else if (tank.patternIndex === 1) {
              // Pattern 2: Rotating 8-to-12 Orb Flower Spiral Ring
              const count = 8 + densityBoost * 2;
              tank.spiralAngle += 0.42;
              const speed = 12.6;
              for (let k = 0; k < count; k++) {
                const a = tank.spiralAngle + (k / count) * Math.PI * 2;
                this.projectiles.push({
                  x: muzzleX,
                  y: muzzleY,
                  z: muzzleZ,
                  vx: Math.sin(a) * speed,
                  vy: 0,
                  vz: Math.cos(a) * speed,
                  kind: 'danmaku_orb',
                  life: 0,
                  maxLife: 5.2,
                  colorHex: k % 2 === 0 ? 0xf43f5e : 0xfb7185,
                });
              }
            } else {
              // Pattern 3: Twin Sweeping Golden Curtains + Aimed Center Dart
              const speed = 17.4;
              const offsets = [-0.34, -0.17, 0, 0.17, 0.34];
              offsets.forEach((off, idx) => {
                const a = baseAngle + off;
                const spd = idx === 2 ? speed * 1.15 : speed;
                this.projectiles.push({
                  x: muzzleX,
                  y: muzzleY,
                  z: muzzleZ,
                  vx: Math.sin(a) * spd,
                  vy: 0,
                  vz: Math.cos(a) * spd,
                  kind: 'danmaku_orb',
                  life: 0,
                  maxLife: 4.6,
                  colorHex: idx === 2 ? 0xf59e0b : 0xf97316,
                });
              });
            }

            tank.patternIndex = (tank.patternIndex + 1) % 3;
            tank.muzzleFlash = 1;
            tank.aaChargeTimer = 0;
            tank.shootCooldown = Math.max(1.25, 2.05 - densityBoost * 0.22) + Math.random() * 0.65;
            tank.targetType = nearestFriendly && Math.random() < 0.22 ? 'friendly' : 'aircraft';
            this.sound.playTankAntiAirShot();
          }
        } else if (Math.abs(diff) < 0.3 && tank.shootCooldown <= 0) {
          tank.aaChargeTimer = 0.08;
        }
      } else if (nearestFriendly) {
        tank.aaChargeTimer = 0;
        const desiredAngle =
          Math.atan2(nearestFriendly.x - tank.x, nearestFriendly.z - tank.z) + Math.PI;
        let diff = desiredAngle - tank.turretAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        tank.turretAngle += diff * Math.min(1, dt * 2.8);

        if (Math.abs(diff) < 0.25 && tank.shootCooldown <= 0) {
          const muzzleX = tank.x - Math.sin(tank.turretAngle) * 3.8;
          const muzzleY = gy + 1.5;
          const muzzleZ = tank.z - Math.cos(tank.turretAngle) * 3.8;
          const dist = Math.sqrt(bestDistSq);
          const speed = 21;

          this.projectiles.push({
            x: muzzleX,
            y: muzzleY,
            z: muzzleZ,
            vx: -Math.sin(tank.turretAngle) * speed,
            vy: 0,
            vz: -Math.cos(tank.turretAngle) * speed,
            kind: 'tank_shell',
            life: 0,
            maxLife: Math.min(1.5, dist / speed + 0.08),
          });
          tank.muzzleFlash = 1;
          tank.shootCooldown = 2.3 + Math.random() * 1.2;
          tank.targetType = 'aircraft';
          this.sound.playExplosion('shell');
        }
      } else {
        tank.aaChargeTimer = 0;
      }
    }
  }

  private updateBunkers(dt: number): void {
    const northBound = this.cameraZ - 76;
    const southBound = this.cameraZ + 26;
    const p = this.plane;

    for (let i = 0; i < this.bunkers.length; i++) {
      const b = this.bunkers[i];
      const gy = groundHeightAt(b.x, b.z);

      if (!b.alive) {
        if (b.z > northBound && b.z < southBound) {
          b.smokeTimer -= dt;
          if (b.smokeTimer <= 0) {
            b.smokeTimer = 0.22;
            this.particles.push({
              x: b.x + (Math.random() - 0.5) * 2.2,
              y: gy + 1.2,
              z: b.z + (Math.random() - 0.5) * 2.2,
              vx: 0.8 + Math.random() * 0.9,
              vy: 2.8 + Math.random() * 1.8,
              vz: 0.4,
              size: 0.85,
              endSize: 2.8,
              life: 0,
              maxLife: 1.5,
              color: 0x20242a,
              kind: 'smoke',
            });
          }
        }
        continue;
      }

      if (b.z < northBound || b.z > southBound) continue;
      b.hitFlash = Math.max(0, b.hitFlash - dt * 7);
      b.flakCooldown -= dt;

      // Active radar bunkers fire rhythmic amber defensive flower rings while ahead of the Warthog
      if (b.z < p.z - 8 && b.z > this.cameraZ - 58 && b.flakCooldown <= 0) {
        b.flakPhase += 0.38;
        const count = 8;
        const speed = 11.8;
        for (let k = 0; k < count; k++) {
          const ang = b.flakPhase + (k / count) * Math.PI * 2;
          this.projectiles.push({
            x: b.x,
            y: gy + 3.4,
            z: b.z,
            vx: Math.sin(ang) * speed,
            vy: 0,
            vz: Math.cos(ang) * speed,
            kind: 'danmaku_orb',
            life: 0,
            maxLife: 5.0,
            colorHex: k % 2 === 0 ? 0xf59e0b : 0xfb923c,
          });
        }
        b.flakCooldown = 2.8 + Math.random() * 0.7;
        this.sound.playTankAntiAirShot();
      }
    }
  }

  private updateBombs(dt: number): void {
    const kept: Bomb3D[] = [];
    for (let i = 0; i < this.bombs.length; i++) {
      const b = this.bombs[i];
      b.life += dt;
      b.vy -= BOMB_GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;

      // Subtle trailing wind puff behind falling bomb
      if (Math.random() < 0.65) {
        this.particles.push({
          x: b.x,
          y: b.y + 0.3,
          z: b.z + 0.5,
          vx: (Math.random() - 0.5) * 0.8,
          vy: 0.4,
          vz: 0.6,
          size: 0.2,
          endSize: 0.65,
          life: 0,
          maxLife: 0.28,
          color: 0xe2e8f0,
          kind: 'contrail',
        });
      }

      const gy = groundHeightAt(b.x, b.z);
      if (b.y <= gy + 0.5 || b.life > 3.2) {
        this.detonateBomb(b.x, b.z);
      } else {
        kept.push(b);
      }
    }
    this.bombs = kept;
  }

  private detonateBomb(bx: number, bz: number): void {
    const gy = groundHeightAt(bx, bz);
    this.craters.push({ x: bx, z: bz, radius: 4.8 });
    this.shakeMagnitude = Math.max(this.shakeMagnitude, this.reducedMotion ? 0.45 : 1.75);
    if (!this.reducedMotion) {
      this.fovPunch = -1.6;
    }

    // Expanding 3D golden-amber fiery ground shockwave ring
    const swGeo = new THREE.RingGeometry(0.75, 1.0, 36);
    swGeo.rotateX(-Math.PI / 2);
    const swMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const swMesh = new THREE.Mesh(swGeo, swMat);
    swMesh.position.set(bx, gy + 0.32, bz);
    this.shockwaveGroup.add(swMesh);
    this.bombShockwaves.push({
      mesh: swMesh,
      progress: 0,
      maxRadius: BOMB_BLAST_RADIUS * 1.45,
    });

    let bunkersHit = 0;
    let tanksHit = 0;
    let enemiesHit = 0;
    let friendliesHit = 0;
    const radSq = BOMB_BLAST_RADIUS * BOMB_BLAST_RADIUS;

    // 1. Massive blast damage to Fortified Bunkers (1 bomb = instant obliteration!)
    for (let i = 0; i < this.bunkers.length; i++) {
      const bk = this.bunkers[i];
      if (!bk.alive) continue;
      const dx = bk.x - bx;
      const dz = bk.z - bz;
      if (dx * dx + dz * dz <= (BOMB_BLAST_RADIUS + 2.8) * (BOMB_BLAST_RADIUS + 2.8)) {
        bk.hp -= 26;
        bk.hitFlash = 1;
        bunkersHit++;
        if (bk.hp <= 0) {
          this.destroyBunker(bk, true);
        }
      }
    }

    // 2. Massive blast damage to Armored Tanks
    for (let i = 0; i < this.tanks.length; i++) {
      const tk = this.tanks[i];
      if (!tk.alive) continue;
      const dx = tk.x - bx;
      const dz = tk.z - bz;
      if (dx * dx + dz * dz <= (BOMB_BLAST_RADIUS + 1.6) * (BOMB_BLAST_RADIUS + 1.6)) {
        tk.hp -= 16;
        tk.hitFlash = 1;
        tanksHit++;
        if (tk.hp <= 0) {
          this.destroyTank(tk);
        }
      }
    }

    // 3. Area blast against infantry (including friendly fire caution!)
    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive) continue;
      const dx = s.x - bx;
      const dz = s.z - bz;
      if (dx * dx + dz * dz <= radSq) {
        s.alive = false;
        if (s.faction === 'enemy') {
          this.enemiesKilled++;
          enemiesHit++;
        } else {
          this.friendlyFireCount++;
          friendliesHit++;
        }
      }
    }

    // 4. Concussive blast wave clears nearby danmaku orbs right above the impact!
    const clearRadSq = (BOMB_BLAST_RADIUS * 1.45) * (BOMB_BLAST_RADIUS * 1.45);
    let canceledOrbs = 0;
    this.projectiles = this.projectiles.filter((pr) => {
      if (pr.kind !== 'danmaku_orb') return true;
      const dx = pr.x - bx;
      const dz = pr.z - bz;
      if (dx * dx + dz * dz < clearRadSq) {
        canceledOrbs++;
        this.bulletsCanceled++;
        return false;
      }
      return true;
    });

    const isDirectHeavyStrike = bunkersHit > 0 || tanksHit > 0;
    if (isDirectHeavyStrike) {
      this.bombDirectHits++;
      this.flowCharge = Math.min(100, this.flowCharge + 22);
      this.combo += 4 + enemiesHit;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.comboTimer = 1;
      this.addCallout(
        bx,
        gy + 4.8,
        bz,
        bunkersHit > 0 ? 'DIRECT STRIKE · +40' : `ARMOR SHATTER · +40`,
        '#10B981',
        1.25
      );
    } else if (enemiesHit > 0) {
      this.combo += enemiesHit;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.comboTimer = 1;
      this.flowCharge = Math.min(100, this.flowCharge + Math.min(18, enemiesHit * 3));
      this.addCallout(bx, gy + 3.2, bz, `BLAST x${enemiesHit}`, '#F59E0B', 1.05);
    }

    if (friendliesHit > 0) {
      this.friendlyFireFlash = 1;
      this.combo = 0;
      this.comboTimer = 0;
      this.sound.playFriendlyFireAlert();
      this.addCallout(
        bx,
        gy + 5.6,
        bz,
        `DANGER CLOSE · -${friendliesHit * 500}`,
        '#EF4444',
        1.3
      );
    }

    if (canceledOrbs > 0) {
      this.addCallout(bx, gy + 3.8, bz - 2, `+${canceledOrbs * SCORING.BULLET_CANCEL} FLAK CLEAR`, '#38BDF8', 0.95);
    }

    this.sound.playBombDetonation(bunkersHit > 0);

    // Dramatic 3D mushroom fireball + towering desert dust & smoke column
    for (let i = 0; i < 42; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 14;
      const isSmoke = i > 20;
      const isDust = i > 32;
      this.particles.push({
        x: bx + (Math.random() - 0.5) * 2.4,
        y: gy + (isSmoke ? 1.8 : 0.8),
        z: bz + (Math.random() - 0.5) * 2.4,
        vx: Math.cos(a) * spd * (isDust ? 1.25 : 0.85),
        vy: isDust ? 1.8 + Math.random() * 2.5 : isSmoke ? 4.5 + Math.random() * 6.5 : 3.5 + Math.random() * 9.5,
        vz: Math.sin(a) * spd * (isDust ? 1.25 : 0.85),
        size: isSmoke ? 1.2 : 0.9 + Math.random() * 0.8,
        endSize: isSmoke ? 3.8 : 0.35,
        life: 0,
        maxLife: isSmoke ? 1.25 + Math.random() * 0.55 : 0.55 + Math.random() * 0.3,
        color: isDust
          ? 0xc7a972
          : isSmoke
            ? 0x20242a
            : i % 3 === 0
              ? 0xfef08a
              : i % 3 === 1
                ? 0xf97316
                : 0xdc2626,
        kind: isDust ? 'dust' : isSmoke ? 'smoke' : 'fire',
      });
    }
  }

  private destroyBunker(bunker: Bunker3D, byBomb: boolean): void {
    bunker.alive = false;
    this.bunkersDestroyed++;
    this.combo += 5;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = 1;
    this.flowCharge = Math.min(100, this.flowCharge + 28);
    this.shakeMagnitude = Math.max(this.shakeMagnitude, this.reducedMotion ? 0.45 : 1.6);
    if (!this.reducedMotion) {
      this.hitStopTimer = Math.max(this.hitStopTimer, 0.032);
      this.fovPunch = -2.1;
    }
    if (!byBomb) {
      this.sound.playBombDetonation(true);
    }

    const gy = groundHeightAt(bunker.x, bunker.z);
    this.craters.push({ x: bunker.x, z: bunker.z, radius: 5.2 });
    this.addCallout(bunker.x, gy + 4.4, bunker.z, '+150 BUNKER DESTROYED', '#F59E0B', 1.32);

    // Drop 2 magnetized emerald Repair / Ordnance / Flow Orbs
    [-1.8, 1.8].forEach((ox) => {
      this.pickups.push({
        x: bunker.x + ox,
        y: gy + 2.4,
        z: bunker.z,
        life: 0,
        maxLife: 12,
      });
    });

    if (bunker.model) {
      this.bunkerGroup.remove(bunker.model.root);
      bunker.model = null;
    }
    const wreck = this.assets.buildBunkerWreckModel();
    wreck.position.set(bunker.x, gy, bunker.z);
    this.bunkerGroup.add(wreck);
    bunker.wreck = wreck;
  }

  private updateProjectiles(dt: number): void {
    const remaining: Projectile3D[] = [];

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.life += dt;

      let consumed = false;

      if (p.kind === 'gau8') {
        const groundY = groundHeightAt(p.x, p.z);
        // Check hit against fortified command bunkers
        if (p.y <= groundY + 4.2) {
          for (let bIdx = 0; bIdx < this.bunkers.length; bIdx++) {
            const bk = this.bunkers[bIdx];
            if (!bk.alive) continue;
            if (Math.abs(p.x - bk.x) < 3.9 && Math.abs(p.z - bk.z) < 3.9) {
              bk.hp -= 1;
              bk.hitFlash = 1;
              consumed = true;
              this.spawnSparks(p.x, Math.max(p.y, groundY + 1.8), p.z);
              this.sound.playArmorHit();
              if (bk.hp <= 0) {
                this.destroyBunker(bk, false);
              }
              break;
            }
          }
        }

        // Check hit against tall armored tanks when projectile descends near ground height
        if (!consumed && p.y <= groundY + 3.2) {
          for (let t = 0; t < this.tanks.length; t++) {
            const tank = this.tanks[t];
            if (!tank.alive) continue;
            if (Math.abs(p.x - tank.x) < 2.25 && Math.abs(p.z - tank.z) < 2.55) {
              tank.hp -= 1;
              tank.hitFlash = 1;
              consumed = true;
              this.spawnSparks(p.x, Math.max(p.y, groundY + 1.1), p.z);
              this.sound.playArmorHit();
              if (tank.hp <= 0) {
                this.destroyTank(tank);
              }
              break;
            }
          }
        }

        // Check soldier impacts when round reaches ground elevation
        if (!consumed && p.y <= groundY + 1.8) {
          for (let sIdx = 0; sIdx < this.soldiers.length; sIdx++) {
            const s = this.soldiers[sIdx];
            if (!s.alive) continue;
            const dx = p.x - s.x;
            const dz = p.z - s.z;
            if (dx * dx + dz * dz < 1.35 * 1.35) {
              s.alive = false;
              consumed = true;
              this.spawnSandBurst(s.x, groundY + 0.5, s.z, s.faction === 'friendly' ? 0x38bdf8 : 0xef4444);

              if (s.faction === 'enemy') {
                this.enemiesKilled++;
                this.combo++;
                this.maxCombo = Math.max(this.maxCombo, this.combo);
                this.comboTimer = 1;
                this.flowCharge = Math.min(100, this.flowCharge + 2.6);
                const pan = THREE.MathUtils.clamp((s.x - this.plane.x) / 36, -0.65, 0.65);
                this.sound.playKillChime(this.combo, pan);
                this.addCallout(s.x, groundY + 1.8, s.z, '+5', '#FBBF24', 0.9);
              } else {
                this.friendlyFireCount++;
                this.combo = 0;
                this.comboTimer = 0;
                this.friendlyFireFlash = 1;
                this.shakeMagnitude = Math.max(this.shakeMagnitude, this.reducedMotion ? 0.25 : 0.85);
                this.sound.playFriendlyFireAlert();
                this.addCallout(s.x, groundY + 2.4, s.z, 'FRIENDLY FIRE -500', '#EF4444', 1.25);
              }
              break;
            }
          }
        }

        // Ground impact sand burst
        if (!consumed && p.y <= groundY + 0.15) {
          this.spawnSandBurst(p.x, groundY + 0.25, p.z, 0xc7a972);
          consumed = true;
        }
      } else if (p.kind === 'friendly_rifle') {
        for (let sIdx = 0; sIdx < this.soldiers.length; sIdx++) {
          const s = this.soldiers[sIdx];
          if (!s.alive || s.faction !== 'enemy') continue;
          const dx = p.x - s.x;
          const dz = p.z - s.z;
          if (dx * dx + dz * dz < 0.85 * 0.85) {
            s.alive = false;
            consumed = true;
            this.enemyByFriendly++;
            const gy = groundHeightAt(s.x, s.z);
            this.spawnSandBurst(s.x, gy + 0.5, s.z, 0x38bdf8);
            this.addCallout(s.x, gy + 1.8, s.z, '+10 ASSIST', '#38BDF8', 0.95);
            break;
          }
        }
      } else if (p.kind === 'enemy_rifle') {
        for (let sIdx = 0; sIdx < this.soldiers.length; sIdx++) {
          const s = this.soldiers[sIdx];
          if (!s.alive || s.faction !== 'friendly') continue;
          const dx = p.x - s.x;
          const dz = p.z - s.z;
          if (dx * dx + dz * dz < 0.85 * 0.85) {
            s.hp -= 1;
            consumed = true;
            if (s.hp <= 0) {
              s.alive = false;
              this.spawnSandBurst(s.x, groundHeightAt(s.x, s.z) + 0.5, s.z, 0x94a3b8);
            }
            break;
          }
        }
      } else if (p.kind === 'tank_shell') {
        if (p.life >= p.maxLife) {
          this.detonateTankShell(p.x, p.z);
          consumed = true;
        } else {
          for (let sIdx = 0; sIdx < this.soldiers.length; sIdx++) {
            const s = this.soldiers[sIdx];
            if (!s.alive || s.faction !== 'friendly') continue;
            const dx = p.x - s.x;
            const dz = p.z - s.z;
            if (dx * dx + dz * dz < 1.2 * 1.2) {
              this.detonateTankShell(p.x, p.z);
              consumed = true;
              break;
            }
          }
        }
      } else if (p.kind === 'danmaku_orb') {
        // Rise smoothly from tank/bunker up onto the Warthog's live flight altitude
        p.y = THREE.MathUtils.damp(p.y, this.plane.y, 11, dt);

        const plane = this.plane;
        const dx = p.x - plane.x;
        const dz = p.z - plane.z;
        const distSq = dx * dx + dz * dz;

        // Cull orbs once far behind or outside canyon bounds
        if (p.z > this.cameraZ + 28 || p.z < this.cameraZ - 90 || Math.abs(p.x) > PLAYABLE_HALF_WIDTH + 14) {
          consumed = true;
        } else if (Math.abs(p.y - plane.y) < 2.6) {
          // Magic-Pixel Core Hitbox (forgiving 0.96 radius)
          if (plane.invulnTimer <= 0 && distSq < 0.96 * 0.96) {
            consumed = true;
            this.damageAircraft(15, p.x, p.y, p.z);
            if (!this.running) return;
          } else if (!p.grazed && distSq < 3.45 * 3.45) {
            // Graze Zone! Near-miss sparks, crystalline harmonic chime, +15 score, +9% Flow EMP
            p.grazed = true;
            this.triggerGraze(p.x, p.y, p.z);
          }
        }
      } else if (p.kind === 'tank_aa_shell') {
        // Smoke wake behind ascending flak shell
        if (Math.random() < 0.45) {
          this.particles.push({
            x: p.x,
            y: p.y,
            z: p.z,
            vx: (Math.random() - 0.5) * 0.8,
            vy: 0.4,
            vz: (Math.random() - 0.5) * 0.8,
            size: 0.25,
            endSize: 0.72,
            life: 0,
            maxLife: 0.3,
            color: 0x475569,
            kind: 'smoke',
          });
        }

        const plane = this.plane;
        const dx = p.x - plane.x;
        const dy = p.y - plane.y;
        const dz = p.z - plane.z;
        const horizSq = dx * dx + dz * dz;
        if (plane.invulnTimer <= 0 && horizSq + dy * dy * 1.2 < 1.35 * 1.35) {
          consumed = true;
          this.damageAircraft(20, p.x, p.y, p.z);
          if (!this.running) return;
        } else if (!p.grazed && Math.abs(dy) < 2.6 && horizSq < 3.5 * 3.5) {
          p.grazed = true;
          this.triggerGraze(p.x, p.y, p.z);
        } else if (p.life >= p.maxLife || p.y > plane.y + 4.5) {
          consumed = true;
          this.particles.push({
            x: p.x,
            y: p.y,
            z: p.z,
            vx: 0,
            vy: 0.5,
            vz: 0,
            size: 0.5,
            endSize: 2.0,
            life: 0,
            maxLife: 0.38,
            color: 0x1e242b,
            kind: 'smoke',
          });
        }
      }

      if (!consumed && p.life < p.maxLife) {
        remaining.push(p);
      }
    }

    this.projectiles = remaining;
  }

  private triggerGraze(gx: number, gy: number, gz: number): void {
    this.grazeCount++;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = 1;
    this.grazePulse = 1;
    this.flowCharge = Math.min(100, this.flowCharge + 9);

    const pan = THREE.MathUtils.clamp((gx - this.plane.x) / 14, -0.65, 0.65);
    this.sound.playGraze(this.combo, pan);

    // Crisp cyan-gold graze micro-sparks
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 5;
      this.particles.push({
        x: (gx + this.plane.x) * 0.5,
        y: gy,
        z: (gz + this.plane.z) * 0.5,
        vx: Math.cos(a) * spd,
        vy: 1.2 + Math.random() * 2.5,
        vz: Math.sin(a) * spd,
        size: 0.2,
        endSize: 0.05,
        life: 0,
        maxLife: 0.25,
        color: i % 2 === 0 ? 0x38bdf8 : 0xfef08a,
        kind: 'spark',
      });
    }

    if (this.grazeCount % 2 === 1) {
      this.addCallout(this.plane.x, this.plane.y + 1.9, this.plane.z - 1.2, '+15 GRAZE', '#38BDF8', 0.92);
    }
  }

  private updatePickups(dt: number): void {
    const plane = this.plane;
    const kept: PickupOrb3D[] = [];
    for (let i = 0; i < this.pickups.length; i++) {
      const orb = this.pickups[i];
      orb.life += dt;
      if (orb.life >= orb.maxLife || orb.z > this.cameraZ + 28) continue;

      // Float cleanly up to aircraft flight altitude
      orb.y = THREE.MathUtils.damp(orb.y, plane.y, 5.5, dt);

      const dx = plane.x - orb.x;
      const dz = plane.z - orb.z;
      const distSq = dx * dx + dz * dz;

      // Gentle magnet pull when aircraft swoops nearby
      if (distSq < 12 * 12) {
        const dist = Math.sqrt(distSq) || 1;
        const pullSpeed = 25;
        orb.x += (dx / dist) * pullSpeed * dt;
        orb.z += (dz / dist) * pullSpeed * dt;
      }

      if (distSq < 2.4 * 2.4 && Math.abs(orb.y - plane.y) < 3.8) {
        const prevHp = plane.hp;
        plane.hp = Math.min(plane.maxHp, plane.hp + 15);
        const healed = plane.hp - prevHp;
        this.flowCharge = Math.min(100, this.flowCharge + 20);
        const gainedBomb = this.bombsReady < MAX_BOMBS_RACK;
        if (gainedBomb) {
          this.bombsReady = Math.min(MAX_BOMBS_RACK, this.bombsReady + 1);
        }
        this.sound.playPickup();
        const txt = gainedBomb
          ? healed > 0
            ? `+${healed} HULL · +1 MK-82`
            : '+1 MK-82 · +20% FLOW'
          : healed > 0
            ? `+${healed} HULL · +20% FLOW`
            : '+20% FLOW CHARGE';
        this.addCallout(plane.x, plane.y + 2.2, plane.z, txt, '#10B981', 1.05);
        continue;
      }

      kept.push(orb);
    }
    this.pickups = kept;
  }

  private damageAircraft(amount: number, hx: number, hy: number, hz: number): void {
    const plane = this.plane;
    plane.hp = Math.max(0, plane.hp - amount);
    plane.hitFlash = 1;
    plane.invulnTimer = 0.85;
    this.combo = 0;
    this.comboTimer = 0;
    this.friendlyFireFlash = Math.max(this.friendlyFireFlash, 0.78);
    this.shakeMagnitude = Math.max(this.shakeMagnitude, this.reducedMotion ? 0.3 : 1.15);
    this.spawnSparks(hx, hy, hz);

    // Fair bullet-hell breathing room: clear immediately overlapping danmaku orbs on hit
    this.projectiles = this.projectiles.filter((pr) => {
      if (pr.kind !== 'danmaku_orb') return true;
      const dx = pr.x - plane.x;
      const dz = pr.z - plane.z;
      return dx * dx + dz * dz > 6.5 * 6.5;
    });

    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 7;
      this.particles.push({
        x: hx,
        y: hy,
        z: hz,
        vx: Math.cos(a) * spd,
        vy: (Math.random() - 0.3) * 5,
        vz: Math.sin(a) * spd,
        size: 0.45,
        endSize: 1.2,
        life: 0,
        maxLife: 0.36,
        color: i % 2 === 0 ? 0xfef08a : 0xef4444,
        kind: 'fire',
      });
    }

    if (plane.hp <= 0) {
      this.sound.playExplosion('tank');
      this.emitHudSnapshot();
      this.finishCurrentSortie('AIRCRAFT_DESTROYED');
      return;
    }

    this.sound.playPlayerHit();
    this.addCallout(plane.x, plane.y + 2.2, plane.z, `-${amount} HULL HIT`, '#EF4444', 1.18);
    this.emitHudSnapshot();
  }

  private detonateTankShell(x: number, z: number): void {
    const gy = groundHeightAt(x, z);
    this.craters.push({ x, z, radius: 1.5 });
    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive || s.faction !== 'friendly') continue;
      const dx = s.x - x;
      const dz = s.z - z;
      if (dx * dx + dz * dz < 2.2 * 2.2) {
        s.alive = false;
      }
    }

    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * 5;
      this.particles.push({
        x,
        y: gy + 0.5,
        z,
        vx: Math.cos(a) * spd,
        vy: 2 + Math.random() * 3.5,
        vz: Math.sin(a) * spd,
        size: 0.45,
        endSize: 1.35,
        life: 0,
        maxLife: 0.42,
        color: i % 2 === 0 ? 0xf97316 : 0xb89660,
        kind: 'fire',
      });
    }
  }

  private destroyTank(tank: Tank3D): void {
    tank.alive = false;
    this.tanksDestroyed++;
    this.combo += 3;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = 1;
    this.flowCharge = Math.min(100, this.flowCharge + 18);
    this.shakeMagnitude = Math.max(this.shakeMagnitude, this.reducedMotion ? 0.35 : 1.3);
    this.sound.playExplosion('tank');

    const gy = groundHeightAt(tank.x, tank.z);
    this.craters.push({ x: tank.x, z: tank.z, radius: 3.2 });
    this.addCallout(tank.x, gy + 3.4, tank.z, '+50 TANK DESTROYED', '#F59E0B', 1.2);

    // Drop a magnetized emerald Repair / Flow Orb that floats up to the Warthog's flight plane
    this.pickups.push({
      x: tank.x,
      y: gy + 2.0,
      z: tank.z,
      life: 0,
      maxLife: 11,
    });

    // Swap live tank model for charred wreck
    if (tank.model) {
      this.tankGroup.remove(tank.model.root);
      tank.model = null;
    }
    const wreck = this.assets.buildTankWreckModel();
    wreck.position.set(tank.x, gy, tank.z);
    wreck.rotation.y = tank.hullAngle;
    this.tankGroup.add(wreck);
    tank.wreck = wreck;

    // Volumetric 3D fire & smoke explosion
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * 9.5;
      const isSmoke = i > 13;
      this.particles.push({
        x: tank.x + (Math.random() - 0.5) * 1.2,
        y: gy + 1.0,
        z: tank.z + (Math.random() - 0.5) * 1.2,
        vx: Math.cos(a) * spd,
        vy: isSmoke ? 3.2 + Math.random() * 3.5 : 2.5 + Math.random() * 6.5,
        vz: Math.sin(a) * spd,
        size: isSmoke ? 0.85 : 0.7 + Math.random() * 0.6,
        endSize: isSmoke ? 2.6 : 0.25,
        life: 0,
        maxLife: isSmoke ? 1.0 + Math.random() * 0.4 : 0.48 + Math.random() * 0.25,
        color: isSmoke ? 0x24282e : i % 3 === 0 ? 0xfef08a : i % 3 === 1 ? 0xf97316 : 0xdc2626,
        kind: isSmoke ? 'smoke' : 'fire',
      });
    }
  }

  private spawnSparks(x: number, y: number, z: number): void {
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 8;
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(a) * spd,
        vy: 3 + Math.random() * 5,
        vz: Math.sin(a) * spd,
        size: 0.22,
        endSize: 0.06,
        life: 0,
        maxLife: 0.24,
        color: i % 2 === 0 ? 0xfef08a : 0xf59e0b,
        kind: 'spark',
      });
    }
  }

  private spawnSandBurst(x: number, y: number, z: number, accentHex: number): void {
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 3.5;
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(a) * spd,
        vy: 1.5 + Math.random() * 2.5,
        vz: Math.sin(a) * spd,
        size: 0.3,
        endSize: 0.85,
        life: 0,
        maxLife: 0.34,
        color: i === 0 ? accentHex : 0xc7a972,
        kind: 'dust',
      });
    }
  }

  private addCallout(
    x: number,
    y: number,
    z: number,
    text: string,
    color: string,
    scale = 1
  ): void {
    this.callouts.push({
      id: this.nextId++,
      x,
      y,
      z,
      text,
      color,
      life: 0,
      maxLife: 1.05,
      scale,
    });
  }

  private updateEffects(dt: number): void {
    const keptP: Particle3D[] = [];
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.kind === 'spark' || p.kind === 'casing') {
        p.vy -= 14 * dt;
      } else if (p.kind === 'smoke' || p.kind === 'dust') {
        p.vx *= 0.94;
        p.vz *= 0.94;
      }
      keptP.push(p);
    }
    this.particles = keptP;

    const keptC: Callout3D[] = [];
    for (let i = 0; i < this.callouts.length; i++) {
      const c = this.callouts[i];
      c.life += dt;
      if (c.life >= c.maxLife) continue;
      c.y += 2.6 * dt;
      keptC.push(c);
    }
    this.callouts = keptC;

    // Update expanding Mk-82 detonation shockwave rings
    const keptSw: BombShockwave3D[] = [];
    for (let i = 0; i < this.bombShockwaves.length; i++) {
      const sw = this.bombShockwaves[i];
      sw.progress += dt * 2.1;
      if (sw.progress >= 1) {
        sw.mesh.geometry.dispose();
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaveGroup.remove(sw.mesh);
      } else {
        const easeOut = 1 - Math.pow(1 - sw.progress, 2.5);
        const r = 1.2 + easeOut * sw.maxRadius;
        sw.mesh.scale.set(r, 1, r);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - sw.progress) * 0.9;
        keptSw.push(sw);
      }
    }
    this.bombShockwaves = keptSw;
  }

  // =========================================================================
  // 3D SCENE SYNCHRONIZATION (Zero-GC Instanced Updates + Camera Choreography)
  // =========================================================================

  private syncStaticPropInstances(): void {
    let pineIdx = 0;
    let rockIdx = 0;

    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i];
      const gy = groundHeightAt(prop.x, prop.z);

      if (prop.kind === 'pine' && pineIdx < MAX_PINES) {
        _dummy.position.set(prop.x, gy - 0.08, prop.z);
        _dummy.rotation.set(0, prop.rotation, 0);
        _dummy.scale.setScalar(prop.scale);
        _dummy.updateMatrix();

        this.pineTrunkInst.setMatrixAt(pineIdx, _dummy.matrix);
        this.pineTier1Inst.setMatrixAt(pineIdx, _dummy.matrix);
        this.pineTier2Inst.setMatrixAt(pineIdx, _dummy.matrix);
        this.pineTier3Inst.setMatrixAt(pineIdx, _dummy.matrix);

        // Rich per-instance conifer green variation
        _color.setHSL(0.32 + (prop.tint - 0.5) * 0.05, 0.36, 0.21 + prop.tint * 0.05);
        this.pineTier1Inst.setColorAt(pineIdx, _color);
        _color.setHSL(0.31 + (prop.tint - 0.5) * 0.05, 0.38, 0.27 + prop.tint * 0.05);
        this.pineTier2Inst.setColorAt(pineIdx, _color);
        _color.setHSL(0.3 + (prop.tint - 0.5) * 0.05, 0.4, 0.34 + prop.tint * 0.06);
        this.pineTier3Inst.setColorAt(pineIdx, _color);
        pineIdx++;
      } else if (prop.kind === 'rock' && rockIdx < MAX_ROCKS) {
        _dummy.position.set(prop.x, gy - 0.15, prop.z);
        _dummy.rotation.set(0.15 * prop.tint, prop.rotation, 0.1 * (1 - prop.tint));
        _dummy.scale.set(
          prop.scale * (0.9 + prop.tint * 0.3),
          prop.scale * (0.75 + (1 - prop.tint) * 0.4),
          prop.scale
        );
        _dummy.updateMatrix();
        this.rockInst.setMatrixAt(rockIdx, _dummy.matrix);

        _color.setHSL(0.08 + prop.tint * 0.02, 0.24, 0.46 + prop.tint * 0.12);
        this.rockInst.setColorAt(rockIdx, _color);
        rockIdx++;
      }
    }

    this.pineTrunkInst.count = pineIdx;
    this.pineTier1Inst.count = pineIdx;
    this.pineTier2Inst.count = pineIdx;
    this.pineTier3Inst.count = pineIdx;
    this.rockInst.count = rockIdx;

    this.pineTrunkInst.instanceMatrix.needsUpdate = true;
    this.pineTier1Inst.instanceMatrix.needsUpdate = true;
    this.pineTier2Inst.instanceMatrix.needsUpdate = true;
    this.pineTier3Inst.instanceMatrix.needsUpdate = true;
    if (this.pineTier1Inst.instanceColor) this.pineTier1Inst.instanceColor.needsUpdate = true;
    if (this.pineTier2Inst.instanceColor) this.pineTier2Inst.instanceColor.needsUpdate = true;
    if (this.pineTier3Inst.instanceColor) this.pineTier3Inst.instanceColor.needsUpdate = true;
    this.rockInst.instanceMatrix.needsUpdate = true;
    if (this.rockInst.instanceColor) this.rockInst.instanceColor.needsUpdate = true;
  }

  private syncSceneVisuals(dt: number): void {
    const p = this.plane;

    // 1. 2.5D Angled Tactical Overhead Camera Choreography with subtle Airspeed FOV & Banking Roll
    this.camX = THREE.MathUtils.damp(this.camX, p.x * 0.24, 6.5, dt);
    this.fovPunch = THREE.MathUtils.damp(this.fovPunch, 0, 9, dt);
    const targetFov = 42 + (p.speedMultiplier - 1.0) * 9.5 + this.fovPunch;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeMagnitude > 0.03) {
      shakeX = (Math.random() - 0.5) * this.shakeMagnitude;
      shakeY = (Math.random() - 0.5) * this.shakeMagnitude;
    }

    this.camera.position.set(this.camX + shakeX, 45 + shakeY, this.cameraZ + 38);
    this.camera.lookAt(this.camX * 0.55, 0.5, this.cameraZ - 14);
    if (!this.reducedMotion) {
      this.camRoll = THREE.MathUtils.damp(this.camRoll, -p.bankAngle * 0.08, 7, dt);
      this.camera.rotation.z += this.camRoll;
    }

    // Move shadow-casting golden-hour directional sun & sunlit dust motes along with corridor
    this.keyLight.position.set(this.camX + 46, 52, this.cameraZ + 18);
    this.keyLightTarget.position.set(this.camX, 0, this.cameraZ - 12);
    this.dustMotes.position.set(
      this.camX + Math.sin(this.elapsedSeconds * 0.4) * 2.5,
      0,
      this.cameraZ - 12
    );

    // 2. Sync Composite 3D A-10 Warthog Transform, Pitch/Roll/Barrel-Roll, Underwing Bombs & Gatling
    this.warthog.root.position.set(
      p.x - Math.sin(p.aimAngle) * p.recoil,
      p.y,
      p.z + Math.cos(p.aimAngle) * p.recoil
    );
    this.warthog.root.rotation.order = 'YXZ';
    this.warthog.root.rotation.y = -p.aimAngle;
    const rollExtra =
      this.evadeRollProgress >= 0 ? this.evadeRollProgress * Math.PI * 2 * this.evadeRollDir : 0;
    this.warthog.root.rotation.z = -p.bankAngle - rollExtra;
    this.warthog.root.rotation.x = p.pitchAngle + p.recoil * 0.14;

    // Dynamically display loaded Mk-82 bombs in the flush ventral internal stealth bay
    for (let b = 0; b < this.warthog.wingBombs.length; b++) {
      this.warthog.wingBombs[b].visible = b < this.bombsReady;
    }

    // Spin recessed turbine flameholders & rotary cannon cluster when firing
    for (let f = 0; f < this.warthog.turbineFans.length; f++) {
      this.warthog.turbineFans[f].rotation.y += dt * (20 + p.speedMultiplier * 10);
    }
    if (p.muzzleFlash > 0.05) {
      this.warthog.gatlingBarrels.rotation.z += dt * 38;
    }

    // Throttle-reactive twin J-35 serrated afterburner plumes, pulsing Mach shock diamonds & thermal glow
    const thrustNorm = THREE.MathUtils.clamp((p.speedMultiplier - 0.68) / 0.7, 0.24, 1.65);
    const flicker =
      1 + Math.sin(this.elapsedSeconds * 62) * 0.08 + Math.cos(this.elapsedSeconds * 41) * 0.045;
    const outerLen = thrustNorm * 1.24 * flicker;
    const innerLen = thrustNorm * 1.14 * (2 - flicker * 0.95);
    const radialScale = 0.82 + thrustNorm * 0.28;
    for (let a = 0; a < this.warthog.afterburners.length; a++) {
      this.warthog.afterburners[a].scale.set(radialScale, radialScale, outerLen);
      this.warthog.afterburnerInner[a].scale.set(radialScale * 0.92, radialScale * 0.92, innerLen);
    }

    // Animate 3 pulsing supersonic Mach shock diamonds per engine nozzle
    for (let d = 0; d < this.warthog.afterburnerDiamonds.length; d++) {
      const stage = d % 3;
      const diamond = this.warthog.afterburnerDiamonds[d];
      const wave = 1 + Math.sin(this.elapsedSeconds * 74 - stage * 1.85) * 0.14;
      const taper = (1 - stage * 0.22) * (0.68 + thrustNorm * 0.36) * wave;
      diamond.scale.set(taper, taper, taper * (0.85 + thrustNorm * 0.35));
      diamond.position.z = 4.82 + stage * (0.44 + thrustNorm * 0.32);
    }

    // Incandescent nozzle exit rings & volumetric overhead thermal exhaust bloom
    const ringScale = 0.92 + thrustNorm * 0.14 * flicker;
    for (let r = 0; r < this.warthog.exhaustRings.length; r++) {
      this.warthog.exhaustRings[r].scale.set(ringScale, ringScale, 1);
    }
    for (let h = 0; h < this.warthog.afterburnerHalo.length; h++) {
      this.warthog.afterburnerHalo[h].scale.set(
        0.84 + thrustNorm * 0.26,
        1,
        0.78 + thrustNorm * 0.78 * flicker
      );
    }
    this.assets.matExhaustRing.opacity = THREE.MathUtils.clamp(0.58 + thrustNorm * 0.32, 0.55, 0.98);
    this.assets.matAfterburnerHalo.opacity = THREE.MathUtils.clamp(
      (0.38 + thrustNorm * 0.34) * flicker,
      0.34,
      0.86
    );
    this.assets.matShockDiamond.opacity = THREE.MathUtils.clamp(0.65 + thrustNorm * 0.3, 0.62, 0.98);

    this.warthog.afterburnerLight.intensity = (1.8 + thrustNorm * 2.8) * flicker;
    this.warthog.afterburnerLight.color.setHex(
      p.throttleMode === 'BOOST' ? 0xffc978 : 0xff9b3d
    );

    // Smoothly pitch dorsal flush stealth airbrake panels open when braking
    const targetBrakeAngle = p.throttleMode === 'BRAKE' ? 0.56 : 0;
    for (let af = 0; af < this.warthog.airbrakeFlaps.length; af++) {
      const flap = this.warthog.airbrakeFlaps[af];
      flap.rotation.x = THREE.MathUtils.damp(flap.rotation.x, targetBrakeAngle, 12, dt);
    }

    // Pulse internal stealth weapons bay glow smoothly on Mk-82 release
    const bayMat = this.warthog.bombBayGlow.material as THREE.MeshBasicMaterial;
    bayMat.opacity = this.bombBayPulse * 0.72;

    // Ground drop shadow follows aircraft X/Z on top of desert dunes
    const shadowX = p.x + 3.8;
    const shadowZ = p.z + 2.4;
    this.warthog.groundShadow.position.set(shadowX, groundHeightAt(shadowX, shadowZ) + 0.12, shadowZ);
    this.warthog.groundShadow.rotation.y = -p.aimAngle;
    this.warthog.groundShadow.scale.set(Math.max(0.7, Math.cos(p.bankAngle)), 1, 1);

    const flashActive = p.muzzleFlash > 0.08;
    this.warthog.muzzleFlash.visible = flashActive;
    if (flashActive) {
      this.warthog.muzzleFlash.scale.setScalar(0.85 + p.muzzleFlash * 0.55);
      this.warthog.muzzleFlash.rotation.z = this.elapsedSeconds * 42;
      this.warthog.muzzleLight.intensity = p.muzzleFlash * 7.5;
    } else {
      this.warthog.muzzleLight.intensity = 0;
    }

    const hitMat = this.warthog.hitOverlay.material as THREE.MeshBasicMaterial;
    hitMat.opacity = p.hitFlash > 0.05 ? p.hitFlash * 0.45 : 0;

    // Sync Magic-Pixel Core Hitbox & Graze Zone aura ring (vivid in Focus Mode or on Graze!)
    const coreMat = this.warthog.coreMarker.material as THREE.MeshBasicMaterial;
    const grazeMat = this.warthog.grazeRing.material as THREE.MeshBasicMaterial;
    const corePulse = 1 + Math.sin(this.elapsedSeconds * 10) * 0.1;
    this.warthog.coreMarker.scale.setScalar((this.focusActive ? 1.25 : 0.85) * corePulse);
    coreMat.opacity = this.focusActive ? 0.95 : 0.35 + this.grazePulse * 0.5;
    coreMat.color.setHex(this.focusActive ? 0x38bdf8 : 0xfffbeb);

    this.warthog.grazeRing.rotation.z += dt * (this.focusActive ? 1.8 : 0.6);
    grazeMat.opacity = Math.min(0.85, (this.focusActive ? 0.42 : 0.13) + this.grazePulse * 0.6);
    grazeMat.color.setHex(this.flowCharge >= 100 ? 0xfef08a : 0x38bdf8);

    // Sync expanding 3D Flow EMP Pulse shockwave ring
    if (this.empWaveProgress >= 0) {
      const r = 2 + this.empWaveProgress * 56;
      this.empWaveRing.scale.set(r, 1, r);
      const empMat = this.empWaveRing.material as THREE.MeshBasicMaterial;
      empMat.opacity = Math.max(0, (1 - this.empWaveProgress) * 0.88);
    }

    // 3. Sync 3D Projected Gun-Sight Line, Ground Reticle & CCIP Parabolic Bomb-Drop Reticle
    const linePos = this.aimLine.geometry.attributes.position as THREE.BufferAttribute;
    linePos.setXYZ(0, p.x + Math.sin(p.aimAngle) * 4.5, p.y - 0.3, p.z - Math.cos(p.aimAngle) * 4.5);
    linePos.setXYZ(1, this.aimPointWorld.x, this.aimPointWorld.y, this.aimPointWorld.z);
    linePos.needsUpdate = true;

    this.aimReticle.position.copy(this.aimPointWorld);
    if (this.friendlyInSight) {
      this.aimLineMat.color.setHex(0xef4444);
      this.aimLineMat.opacity = 0.78;
      this.aimReticleMat.color.setHex(0xef4444);
    } else {
      this.aimLineMat.color.setHex(0x1e293b);
      this.aimLineMat.opacity = 0.36;
      this.aimReticleMat.color.setHex(0xf59e0b);
    }

    const hasBombs = this.bombsReady > 0;
    this.ccipArcLine.visible = hasBombs;
    this.ccipRing.visible = hasBombs;
    if (hasBombs) {
      this.ccipRing.position.copy(this.ccipTargetWorld);
      this.ccipRing.rotation.y += dt * (this.ccipLocked ? 2.2 : 0.7);
      const ccipHex = this.ccipFriendlyDanger
        ? 0xef4444
        : this.ccipLocked
          ? 0x10b981
          : 0xf59e0b;
      this.ccipArcMat.color.setHex(ccipHex);
      this.ccipArcMat.opacity = this.ccipLocked ? 0.82 : 0.42;
      this.ccipRingMat.color.setHex(ccipHex);
      this.ccipRingMat.opacity = this.ccipLocked ? 0.85 : this.ccipFriendlyDanger ? 0.8 : 0.44;
    }

    // 4. Sync Active 3D Tanks & Fortified Command Bunkers
    for (let i = 0; i < this.tanks.length; i++) {
      const t = this.tanks[i];
      if (!t.alive || !t.model) continue;
      const gy = groundHeightAt(t.x, t.z);
      t.model.root.position.set(t.x, gy, t.z);
      t.model.turret.rotation.y = t.turretAngle - t.hullAngle;

      const charging = t.aaChargeTimer > 0.05;
      t.model.laserLine.visible = charging;
      t.model.chargeGlow.visible = charging;
      if (charging) {
        t.model.chargeGlow.scale.setScalar(0.6 + t.aaChargeTimer * 1.1);
      }

      t.model.muzzleFlash.visible = t.muzzleFlash > 0.1;
      if (t.muzzleFlash > 0.1) {
        t.model.muzzleFlash.scale.setScalar(0.7 + t.muzzleFlash * 0.8);
      }

      const hMat = t.model.hitFlashMesh.material as THREE.MeshBasicMaterial;
      hMat.opacity = t.hitFlash > 0.08 ? t.hitFlash * 0.42 : 0;

      const ratio = Math.max(0.01, t.hp / t.maxHp);
      t.model.hpBarFill.scale.x = ratio;
      t.model.hpBarFill.position.x = -(1 - ratio) * 1.5;
      (t.model.hpBarFill.material as THREE.MeshBasicMaterial).color.setHex(
        ratio > 0.5 ? 0xef4444 : 0xf59e0b
      );
    }

    for (let i = 0; i < this.bunkers.length; i++) {
      const b = this.bunkers[i];
      if (!b.alive || !b.model) continue;
      b.model.radarDish.rotation.y += dt * 1.65;
      b.model.beaconRing.rotation.z -= dt * 0.65;
      const hMat = b.model.hitFlashMesh.material as THREE.MeshBasicMaterial;
      hMat.opacity = b.hitFlash > 0.08 ? b.hitFlash * 0.48 : 0;

      const ratio = Math.max(0.01, b.hp / b.maxHp);
      b.model.hpBarFill.scale.x = ratio;
      b.model.hpBarFill.position.x = -(1 - ratio) * 2.25;
      (b.model.hpBarFill.material as THREE.MeshBasicMaterial).color.setHex(
        ratio > 0.5 ? 0xf59e0b : 0xef4444
      );
    }

    // 5. Sync Instanced Soldiers (NATO Blue Friendlies & Crimson Enemies)
    let fCount = 0;
    let eCount = 0;
    const minVisZ = this.cameraZ - 85;
    const maxVisZ = this.cameraZ + 32;

    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive || s.z < minVisZ || s.z > maxVisZ) continue;
      const gy = groundHeightAt(s.x, s.z);
      const bob = Math.abs(Math.sin(s.stridePhase)) * 0.12;
      _dummy.position.set(s.x, gy + bob, s.z);
      _dummy.rotation.set(0, s.facing, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();

      if (s.faction === 'friendly' && fCount < MAX_SOLDIERS) {
        this.friendlyBodyInst.setMatrixAt(fCount, _dummy.matrix);
        this.friendlyHelmInst.setMatrixAt(fCount, _dummy.matrix);
        this.friendlyRifleInst.setMatrixAt(fCount, _dummy.matrix);
        _dummy.position.y = gy + 0.06;
        _dummy.updateMatrix();
        this.friendlyRingInst.setMatrixAt(fCount, _dummy.matrix);
        fCount++;
      } else if (s.faction === 'enemy' && eCount < MAX_SOLDIERS) {
        this.enemyBodyInst.setMatrixAt(eCount, _dummy.matrix);
        this.enemyHelmInst.setMatrixAt(eCount, _dummy.matrix);
        this.enemyRifleInst.setMatrixAt(eCount, _dummy.matrix);
        _dummy.position.y = gy + 0.06;
        _dummy.updateMatrix();
        this.enemyRingInst.setMatrixAt(eCount, _dummy.matrix);
        eCount++;
      }
    }

    this.friendlyBodyInst.count = fCount;
    this.friendlyHelmInst.count = fCount;
    this.friendlyRifleInst.count = fCount;
    this.friendlyRingInst.count = fCount;
    this.friendlyBodyInst.instanceMatrix.needsUpdate = true;
    this.friendlyHelmInst.instanceMatrix.needsUpdate = true;
    this.friendlyRifleInst.instanceMatrix.needsUpdate = true;
    this.friendlyRingInst.instanceMatrix.needsUpdate = true;

    this.enemyBodyInst.count = eCount;
    this.enemyHelmInst.count = eCount;
    this.enemyRifleInst.count = eCount;
    this.enemyRingInst.count = eCount;
    this.enemyBodyInst.instanceMatrix.needsUpdate = true;
    this.enemyHelmInst.instanceMatrix.needsUpdate = true;
    this.enemyRifleInst.instanceMatrix.needsUpdate = true;
    this.enemyRingInst.instanceMatrix.needsUpdate = true;

    // 6. Sync Blast Craters
    let cCount = 0;
    for (let i = Math.max(0, this.craters.length - MAX_CRATERS); i < this.craters.length; i++) {
      const c = this.craters[i];
      if (c.z < minVisZ || c.z > maxVisZ) continue;
      _dummy.position.set(c.x, groundHeightAt(c.x, c.z) + 0.1, c.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(c.radius, 1, c.radius);
      _dummy.updateMatrix();
      this.craterInst.setMatrixAt(cCount++, _dummy.matrix);
    }
    this.craterInst.count = cCount;
    this.craterInst.instanceMatrix.needsUpdate = true;

    // 7. Sync 3D Projectiles oriented along velocity vectors + 2-layer Danmaku Orbs
    let gIdx = 0;
    let frIdx = 0;
    let erIdx = 0;
    let tsIdx = 0;
    let aaIdx = 0;
    let dmIdx = 0;

    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      if (pr.kind === 'danmaku_orb') {
        if (dmIdx < MAX_DANMAKU) {
          const pulse = 1 + Math.sin(this.elapsedSeconds * 12 + i) * 0.08;
          _dummy.position.set(pr.x, pr.y, pr.z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.setScalar(pulse);
          _dummy.updateMatrix();
          this.projDanmakuCoreInst.setMatrixAt(dmIdx, _dummy.matrix);
          this.projDanmakuHaloInst.setMatrixAt(dmIdx, _dummy.matrix);
          _color.setHex(pr.colorHex ?? 0xff2e4c);
          this.projDanmakuHaloInst.setColorAt(dmIdx, _color);
          dmIdx++;
        }
        continue;
      }

      _dummy.position.set(pr.x, pr.y, pr.z);
      _vec3.set(pr.vx, pr.vy, pr.vz).normalize();
      _vec3B.set(0, 0, 1);
      _quat.setFromUnitVectors(_vec3B, _vec3);
      _dummy.quaternion.copy(_quat);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();

      if (pr.kind === 'gau8' && gIdx < MAX_PROJECTILES) {
        this.projGau8Inst.setMatrixAt(gIdx++, _dummy.matrix);
      } else if (pr.kind === 'friendly_rifle' && frIdx < MAX_PROJECTILES) {
        this.projFriendlyInst.setMatrixAt(frIdx++, _dummy.matrix);
      } else if (pr.kind === 'enemy_rifle' && erIdx < MAX_PROJECTILES) {
        this.projEnemyInst.setMatrixAt(erIdx++, _dummy.matrix);
      } else if (pr.kind === 'tank_shell' && tsIdx < 80) {
        this.projTankInst.setMatrixAt(tsIdx++, _dummy.matrix);
      } else if (pr.kind === 'tank_aa_shell' && aaIdx < 80) {
        this.projAAInst.setMatrixAt(aaIdx++, _dummy.matrix);
      }
    }

    this.projGau8Inst.count = gIdx;
    this.projFriendlyInst.count = frIdx;
    this.projEnemyInst.count = erIdx;
    this.projTankInst.count = tsIdx;
    this.projAAInst.count = aaIdx;
    this.projDanmakuCoreInst.count = dmIdx;
    this.projDanmakuHaloInst.count = dmIdx;
    this.projGau8Inst.instanceMatrix.needsUpdate = true;
    this.projFriendlyInst.instanceMatrix.needsUpdate = true;
    this.projEnemyInst.instanceMatrix.needsUpdate = true;
    this.projTankInst.instanceMatrix.needsUpdate = true;
    this.projAAInst.instanceMatrix.needsUpdate = true;
    this.projDanmakuCoreInst.instanceMatrix.needsUpdate = true;
    this.projDanmakuHaloInst.instanceMatrix.needsUpdate = true;
    if (this.projDanmakuHaloInst.instanceColor) this.projDanmakuHaloInst.instanceColor.needsUpdate = true;

    // 7b. Sync Magnetized Repair / Flow Pickup Orbs
    let pkIdx = 0;
    for (let i = 0; i < this.pickups.length && pkIdx < MAX_PICKUPS; i++) {
      const pk = this.pickups[i];
      _dummy.position.set(pk.x, pk.y, pk.z);
      _dummy.rotation.set(this.elapsedSeconds * 2.2, this.elapsedSeconds * 3.1, 0);
      const pScale = 1 + Math.sin(this.elapsedSeconds * 8 + i) * 0.12;
      _dummy.scale.setScalar(pScale);
      _dummy.updateMatrix();
      this.pickupCoreInst.setMatrixAt(pkIdx, _dummy.matrix);
      this.pickupHaloInst.setMatrixAt(pkIdx, _dummy.matrix);
      pkIdx++;
    }
    this.pickupCoreInst.count = pkIdx;
    this.pickupHaloInst.count = pkIdx;
    this.pickupCoreInst.instanceMatrix.needsUpdate = true;
    this.pickupHaloInst.instanceMatrix.needsUpdate = true;

    // 7c. Sync 3D Falling Mk-82 Bombs pitching nose-down along velocity vector
    let bIdx = 0;
    for (let i = 0; i < this.bombs.length && bIdx < MAX_BOMBS_ACTIVE; i++) {
      const bm = this.bombs[i];
      _dummy.position.set(bm.x, bm.y, bm.z);
      _vec3.set(bm.vx, bm.vy, bm.vz).normalize();
      _vec3B.set(0, 0, -1);
      _quat.setFromUnitVectors(_vec3B, _vec3);
      _dummy.quaternion.copy(_quat);
      _dummy.scale.setScalar(1.15);
      _dummy.updateMatrix();
      this.bombInst.setMatrixAt(bIdx++, _dummy.matrix);
    }
    this.bombInst.count = bIdx;
    this.bombInst.instanceMatrix.needsUpdate = true;

    // 8. Sync 3D Particles
    let pCount = 0;
    for (let i = 0; i < this.particles.length && pCount < MAX_PARTICLES; i++) {
      const pt = this.particles[i];
      const t = pt.life / pt.maxLife;
      const sz = Math.max(0.05, pt.size + (pt.endSize - pt.size) * t);
      _dummy.position.set(pt.x, pt.y, pt.z);
      _dummy.rotation.set(t * 3, t * 2, 0);
      _dummy.scale.setScalar(sz);
      _dummy.updateMatrix();
      this.particleInst.setMatrixAt(pCount, _dummy.matrix);
      _color.setHex(pt.color);
      this.particleInst.setColorAt(pCount, _color);
      pCount++;
    }
    this.particleInst.count = pCount;
    this.particleInst.instanceMatrix.needsUpdate = true;
    if (this.particleInst.instanceColor) this.particleInst.instanceColor.needsUpdate = true;
    // Silence unused helper warnings cleanly
    void _upVec;
    void _zeroMatrix;
  }

  private projectToScreen(wx: number, wy: number, wz: number): { x: number; y: number } | null {
    _vec3.set(wx, wy, wz).project(this.camera);
    if (_vec3.z > 1) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: ((_vec3.x + 1) * 0.5) * rect.width,
      y: ((-_vec3.y + 1) * 0.5) * rect.height,
    };
  }

  private emitHudSnapshot(): void {
    let enemiesRemaining = 0;
    let friendliesAlive = 0;
    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive) continue;
      if (s.faction === 'enemy') enemiesRemaining++;
      else friendliesAlive++;
    }
    const tanksRemaining = this.tanks.filter((t) => t.alive).length;
    const bunkersRemaining = this.bunkers.filter((b) => b.alive).length;
    const totalLength = BATTLEFIELD_CONFIG.TOTAL_SECTORS * SECTOR_LEN_3D;
    const distance = Math.max(0, -this.cameraZ);
    const currentSector =
      this.gameMode === 'sortie'
        ? Math.min(BATTLEFIELD_CONFIG.TOTAL_SECTORS, Math.floor(distance / SECTOR_LEN_3D) + 1)
        : Math.floor(distance / SECTOR_LEN_3D) + 1;
    const sectorProgress =
      this.gameMode === 'sortie'
        ? Math.min(1, distance / (totalLength + 18))
        : (distance % SECTOR_LEN_3D) / SECTOR_LEN_3D;

    // Project active 3D callouts into lightweight DOM screen coordinates
    const projectedCallouts: ProjectedCallout[] = [];
    for (let i = 0; i < this.callouts.length; i++) {
      const c = this.callouts[i];
      const pos = this.projectToScreen(c.x, c.y, c.z);
      if (!pos) continue;
      const t = c.life / c.maxLife;
      projectedCallouts.push({
        id: c.id,
        screenX: pos.x,
        screenY: pos.y,
        text: c.text,
        color: c.color,
        opacity: t < 0.65 ? 1 : Math.max(0, (1 - t) / 0.35),
        scale: c.scale,
      });
    }

    const holdFireScreenPos = this.friendlyInSight
      ? this.projectToScreen(this.aimPointWorld.x, this.aimPointWorld.y + 1.4, this.aimPointWorld.z)
      : null;

    this.callbacks.onHudUpdate({
      enemiesRemaining,
      tanksRemaining,
      bunkersRemaining,
      bunkersDestroyed: this.bunkersDestroyed,
      friendliesAlive,
      friendlyFireCount: this.friendlyFireCount,
      bulletsFired: this.bulletsFired,
      elapsedSeconds: this.elapsedSeconds,
      enemiesKilled: this.enemiesKilled,
      tanksDestroyed: this.tanksDestroyed,
      enemyByFriendly: this.enemyByFriendly,
      grazeCount: this.grazeCount,
      combo: this.combo,
      comboTimer: this.comboTimer,
      flowCharge: Math.round(this.flowCharge),
      focusActive: this.focusActive,
      bombsReady: this.bombsReady,
      maxBombs: MAX_BOMBS_RACK,
      bombReloadProgress:
        this.bombsReady >= MAX_BOMBS_RACK ? 1 : Math.min(1, this.bombReloadTimer / BOMB_RELOAD_SECONDS),
      ccipLocked: this.ccipLocked,
      airspeedKnots: Math.round(285 * this.plane.speedMultiplier),
      altitudeFt: Math.round(this.plane.y * 45),
      throttleMode: this.plane.throttleMode,
      evadeReady: this.evadeCooldown <= 0,
      evadeProgress:
        this.evadeCooldown <= 0 ? 1 : Math.max(0, 1 - this.evadeCooldown / EVADE_COOLDOWN_SECONDS),
      liveScore: this.computeLiveScore(),
      highScore: Math.max(this.highScore, this.computeLiveScore()),
      currentSector,
      totalSectors: BATTLEFIELD_CONFIG.TOTAL_SECTORS,
      sectorProgress,
      friendlyFireFlash: this.friendlyFireFlash,
      aircraftHp: this.plane.hp,
      aircraftMaxHp: this.plane.maxHp,
      holdFireScreenPos,
      callouts: projectedCallouts,
      gameMode: this.gameMode,
    });
  }
}
