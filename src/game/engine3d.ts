import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SoundEngine } from './audio';
import {
  Boss3DModel,
  buildMk82BombGeometry,
  buildOrganicPineTierGeometry,
  buildSculptedSoldierGeometries,
  buildStratifiedBoulderGeometry,
  Bunker3DModel,
  FuelDepot3DModel,
  Shared3DAssets,
  SupplyPod3DModel,
  Tank3DModel,
  WarthogModel,
  WingmanDrone3DModel,
} from './models3d';
import { applyCosmeticLoadoutToAssets, DEFAULT_EQUIPPED_COSMETICS } from './progression';
import {
  computeUpgradeModifiers,
  rollUpgradeDraftOptions,
  RunUpgradeModifiers,
  shouldOfferUpgradeDraft,
} from './progression/upgradeDraft';
import { computeMissionGrade } from './ranking';
import { EncounterDirector } from './encounters/EncounterDirector';
import { FixedClock } from './simulation/FixedClock';
import { SeededRandom } from './simulation/SeededRandom';
import { SpatialHash } from './simulation/SpatialHash';
import {
  evaluateStarRating,
  getEndlessRecords,
  getHighScore,
  saveEndlessRecords,
  saveHighScore,
} from './storage';
import {
  applyGoTerrainChunkBuffer,
  CHUNK_LENGTH,
  createCanyonChunkGeometry,
  createDesertTerrainTextures,
  DesertTerrainTextures,
  groundHeightAt,
  PLAYABLE_HALF_WIDTH,
  populateCanyonChunk,
  setTerrainSeed,
} from './terrain3d';
import { TerrainWorkerClient } from './terrainWorkerClient';
import {
  ActionLogEvent,
  ActiveDirective,
  BATTLEFIELD_CONFIG,
  BunkerRole,
  EdgeChevron,
  EquippedCosmetics,
  GameMode,
  GameSettings,
  getComboTier,
  GraphicsQuality,
  HudSnapshot,
  OverdriveChoiceKind,
  PerfTelemetry,
  PickupKind,
  ProjectedCallout,
  RunUpgradeId,
  RunUpgradeOption,
  SCORING,
  ScoreBreakdown,
  SectorMedal,
  SectorMedalRecord,
  SectorObjectiveSnapshot,
  SoldierRole,
  SquadState,
  TankRole,
  ThrottleMode,
  WeaponMutationKind,
} from './types';

const AIRCRAFT_BASE_ALTITUDE = 11.5;
const SECTOR_LEN_3D = 68;
const SCROLL_SPEED_3D = 6.8;
const PLAY_LIMIT_X = PLAYABLE_HALF_WIDTH - 2.5;
const BOMB_GRAVITY = 34;
const BOMB_BLAST_RADIUS = 7.4;
const MAX_BOMBS_RACK = 3;
const BOMB_RELOAD_SECONDS = 2.8;
const EVADE_COOLDOWN_SECONDS = 4.0;
const COMBO_GRACE_SECONDS = 4.6;
const FEVER_DURATION_SECONDS = 6.0;
const MUTATION_DURATION_SECONDS = 8.0;
const WEAPONS_JAM_DURATION = 1.5;

const MAX_SOLDIERS = 420;
const MAX_PINES = 220;
const MAX_ROCKS = 180;
const MAX_CRATERS = 120;
const MAX_PROJECTILES = 420;
const MAX_DANMAKU = 360;
const MAX_PICKUPS = 40;
const MAX_BOMBS_ACTIVE = 28;
const MAX_PARTICLES = 680;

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

const DAY_HAZE = new THREE.Color(0xe8b99b);
const FEVER_HAZE = new THREE.Color(0x3a1c5c);
const DAY_KEY = new THREE.Color(0xffdca0);
const FEVER_KEY = new THREE.Color(0xd8b4fe);
const DAY_RIM = new THREE.Color(0xf28c80);
const FEVER_RIM = new THREE.Color(0xf472b6);

interface Soldier3D {
  x: number;
  z: number;
  vx: number;
  vz: number;
  faction: 'friendly' | 'enemy';
  role: SoldierRole;
  squadId: number;
  squadState: SquadState;
  alive: boolean;
  hp: number;
  facing: number;
  stridePhase: number;
  shootCooldown: number;
}

interface Tank3D {
  id: number;
  sector: number;
  role: TankRole;
  x: number;
  z: number;
  hullAngle: number;
  turretAngle: number;
  hp: number;
  maxHp: number;
  elite: boolean;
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

interface Bunker3D {
  id: number;
  sector: number;
  role: BunkerRole;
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

interface FuelDepot3D {
  id: number;
  sector: number;
  x: number;
  z: number;
  hp: number;
  alive: boolean;
  hitFlash: number;
  model: FuelDepot3DModel | null;
}

interface SupplyPod3D {
  id: number;
  x: number;
  y: number;
  z: number;
  mutation: WeaponMutationKind;
  alive: boolean;
  life: number;
  model: SupplyPod3DModel | null;
}

interface Boss3D {
  id: number;
  sector: number;
  name: string;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  hitFlash: number;
  smokeTimer: number;
  attackCooldown: number;
  spiralPhase: number;
  patternIdx: number;
  patrolDir: number;
  model: Boss3DModel | null;
}

interface PendingChainPop {
  x: number;
  z: number;
  delay: number;
  step: number;
  depotId?: number;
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
  kind:
    | 'gau8'
    | 'laser_bolt'
    | 'friendly_rifle'
    | 'enemy_rifle'
    | 'tank_shell'
    | 'tank_aa_shell'
    | 'danmaku_orb';
  life: number;
  maxLife: number;
  grazed?: boolean;
  colorHex?: number;
  radius?: number;
  damage?: number;
}

interface PickupOrb3D {
  x: number;
  y: number;
  z: number;
  kind: PickupKind;
  life: number;
  maxLife: number;
}

interface Bomb3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  isClusterMini?: boolean;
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

interface SectorStats {
  sector: number;
  tanksDestroyed: number;
  maxCombo: number;
  shotsFired: number;
  shotsHit: number;
  evaluated: boolean;
}

export interface RivalMarkerInfo {
  callsign: string;
  score: number;
}

export interface Engine3DCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onGameOver: (breakdown: ScoreBreakdown) => void;
  onUpgradeDraft?: (sectorCleared: number, options: RunUpgradeOption[]) => void;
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
  private terrainWorker: TerrainWorkerClient;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private keyLightTarget: THREE.Object3D;
  private dustMotes!: THREE.Points;

  // Scrolling sculpted canyon chunks (3 chunks seamlessly recycled ahead of camera)
  private canyonChunks: THREE.Mesh[] = [];
  private chunkCenters: number[] = [];

  // Scene groups
  private markersGroup: THREE.Group;
  private tankGroup: THREE.Group;
  private bunkerGroup: THREE.Group;
  private depotGroup: THREE.Group;
  private supplyGroup: THREE.Group;
  private bossGroup: THREE.Group;
  private shockwaveGroup: THREE.Group;

  // Player aircraft & autonomous Wingman Drone
  private warthog: WarthogModel;
  private wingmanDrone: WingmanDrone3DModel;
  private wingmanFireCooldown = 0;

  // Ground gun-sight & CCIP bomb sight
  private aimLine: THREE.Line;
  private aimReticle: THREE.Mesh;
  private aimReticleMat: THREE.MeshBasicMaterial;
  private aimLineMat: THREE.LineBasicMaterial;
  private aimPointWorld = new THREE.Vector3();
  private friendlyInSight = false;
  private friendlyWarnChirpCooldown = 0;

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
  private projLaserInst!: THREE.InstancedMesh;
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
  private extractionBarrierMesh!: THREE.Mesh;
  private particleInst!: THREE.InstancedMesh;

  // Cosmetic visual state
  private equippedCosmetics: EquippedCosmetics = { ...DEFAULT_EQUIPPED_COSMETICS };
  private trailColorHex = 0xfff3e0;
  private plumeLightHex = 0xff9b3d;
  private plumeBoostHex = 0xffc978;

  // Progression & rival context injected from App
  private baseMultiplier = 1.0;
  private activeDirectives: ActiveDirective[] = [];
  private rivalMarker: RivalMarkerInfo | null = null;
  private rivalLinePassed = false;
  private pbLinePassed = false;
  private sortieSeed = 1337;
  private sortieToken: string | null = null;

  // Loop, Fixed Timestep Clock & Spatial Indexing
  private fixedClock = new FixedClock(1 / 60, 4, 0.1);
  private encounterDirector = new EncounterDirector(1337, PLAY_LIMIT_X, SECTOR_LEN_3D);
  private currentPatternTitle = 'Infantry Advance';
  private soldierHash = new SpatialHash<Soldier3D>(10);
  private tankHash = new SpatialHash<Tank3D>(12);
  private bunkerHash = new SpatialHash<Bunker3D>(14);
  private depotHash = new SpatialHash<FuelDepot3D>(12);
  private soldierQueryBuf: Soldier3D[] = [];
  private tankQueryBuf: Tank3D[] = [];
  private bunkerQueryBuf: Bunker3D[] = [];
  private depotQueryBuf: FuelDepot3D[] = [];
  private frameId = 0;
  private lastTs = 0;
  private running = false;
  private paused = false;
  private disposed = false;

  // Run-Specific Upgrades, Pickups, Settings & Perf Telemetry
  private runId = '';
  private selectedUpgrades: RunUpgradeId[] = [];
  private upgradeMods: RunUpgradeModifiers = computeUpgradeModifiers([]);
  private shieldTimer = 0;
  private overdriveTimer = 0;
  private recycledSurvivingAllies = 0;
  private graphicsQuality: GraphicsQuality = 'balanced';
  private particleCap = MAX_PARTICLES;
  private perfTelemetry: PerfTelemetry = {
    simStepMs: 0,
    droppedSteps: 0,
    activeSoldiers: 0,
    activeTanks: 0,
    activeBunkers: 0,
    activeProjectiles: 0,
    spatialQueries: 0,
    spatialCandidates: 0,
  };
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchMoveActive = false;
  private touchFiring = false;

  // Camera & mission progression
  private gameMode: GameMode = 'sortie';
  private cameraZ = 0;
  private camX = 0;
  private finishLineZ = -BATTLEFIELD_CONFIG.TOTAL_SECTORS * SECTOR_LEN_3D - 18;
  private generatedUpToSector = 0;
  private activeSectorNumber = 1;
  private gateHolding = false;
  private elapsedSeconds = 0;
  private hudSyncTimer = 0;
  private shakeMagnitude = 0;
  private hitStopTimer = 0;
  private fovPunch = 0;
  private camRoll = 0;
  private friendlyFireFlash = 0;
  private nextId = 1;

  // Score, real combo multiplier, fever, jam & mutations
  private liveScore = 0;
  private enemiesKilled = 0;
  private tanksDestroyed = 0;
  private bunkersDestroyed = 0;
  private bossesDestroyed = 0;
  private bombsDropped = 0;
  private bombDirectHits = 0;
  private enemyByFriendly = 0;
  private grazeCount = 0;
  private diveBoostGrazes = 0;
  private doubleBunkerBombHits = 0;
  private bulletsCanceled = 0;
  private chainPops = 0;
  private feverIgnitions = 0;
  private supplyDropsCollected = 0;
  private combo = 0;
  private maxCombo = 0;
  private lastComboTierMult = 1.0;
  private comboTimer = 0;
  private comboGraceTailTimer = 0;
  private cannonHeat = 0;
  private cannonOverheated = false;
  private cannonOverheatTimer = 0;
  private flowCharge = 0;
  private feverActive = false;
  private feverRemaining = 0;
  private feverBlend = 0;
  private overdriveChoiceActive = false;
  private overdriveChoiceTimer = 0;
  private activeOverdriveKind: OverdriveChoiceKind | null = null;
  private activeOverdriveTimer = 0;
  private weaponsJamTimer = 0;
  private weaponMutation: WeaponMutationKind | null = null;
  private mutationTimer = 0;
  private focusActive = false;
  private grazePulse = 0;
  private empWaveProgress = -1;
  private friendlyFireCount = 0;
  private bulletsFired = 0;
  private shotsHit = 0;
  private accuracyBonusTotal = 0;
  private initialFriendlies = 0;
  private highScore = 0;
  private bestEndlessDistance = 0;
  private bestEndlessSector = 0;
  private lastDamageSource: string | null = null;
  private subtitleCue: string | null = null;
  private subtitleTimer = 0;
  private gateHoldSubtitleSent = false;
  private reduceFlashes = false;
  private isDailySortie = false;
  private dailyDateKey: string | null = null;
  private slowFrameAccum = 0;
  private qualityAutoDowngraded = false;

  // Diegetic HUD recency timers
  private lastHullChangeAt = -10;
  private lastFlowChangeAt = -10;
  private sectorBanner: { title: string; subtitle: string; medal?: SectorMedal } | null = null;
  private sectorBannerTimer = 0;
  private sectorStatsMap = new Map<number, SectorStats>();
  private sectorMedals: SectorMedalRecord[] = [];
  private actionLog: ActionLogEvent[] = [];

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
  private fuelDepots: FuelDepot3D[] = [];
  private supplyPods: SupplyPod3D[] = [];
  private bosses: Boss3D[] = [];
  private pendingChains: PendingChainPop[] = [];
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

    this.terrainWorker = new TerrainWorkerClient(this.sortieSeed);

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

    // 2. Scene, Mount Fuji Sunrise-to-Sunset Horizon Haze & RoomEnvironment PBR reflections
    this.scene = new THREE.Scene();
    this.scene.background = DAY_HAZE.clone();
    this.scene.fog = new THREE.FogExp2(DAY_HAZE.getHex(), 0.0044);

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

    this.keyLight = new THREE.DirectionalLight(DAY_KEY.getHex(), 2.35);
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

    this.rimLight = new THREE.DirectionalLight(DAY_RIM.getHex(), 0.85);
    this.rimLight.position.set(-44, 24, -36);
    this.scene.add(this.rimLight);

    // 5. Shared PBR Assets & Sculpted Canyon Terrain
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.assets = new Shared3DAssets(this.isSoftwareGl, maxAniso);
    this.terrainTextures = createDesertTerrainTextures(maxAniso);
    this.buildCanyonChunks();
    this.buildSunlitDustMotes();

    // 6. Scene groups, Warthog hero model & Wingman Drone
    this.markersGroup = new THREE.Group();
    this.scene.add(this.markersGroup);

    this.tankGroup = new THREE.Group();
    this.scene.add(this.tankGroup);

    this.bunkerGroup = new THREE.Group();
    this.scene.add(this.bunkerGroup);

    this.depotGroup = new THREE.Group();
    this.scene.add(this.depotGroup);

    this.supplyGroup = new THREE.Group();
    this.scene.add(this.supplyGroup);

    this.bossGroup = new THREE.Group();
    this.scene.add(this.bossGroup);

    this.shockwaveGroup = new THREE.Group();
    this.scene.add(this.shockwaveGroup);

    this.warthog = this.assets.buildWarthogModel(!this.isSoftwareGl);
    this.scene.add(this.warthog.root);
    this.scene.add(this.warthog.groundShadow);

    this.wingmanDrone = this.assets.buildWingmanDroneModel();
    this.wingmanDrone.root.visible = false;
    this.scene.add(this.wingmanDrone.root);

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

    const ccipRingGeo = this.assets.trackGeo(
      new THREE.PlaneGeometry(BOMB_BLAST_RADIUS * 2, BOMB_BLAST_RADIUS * 2)
    );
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

    // 8. Initialize InstancedMesh pools
    this.initInstancedPools();

    // 9. Apply initial cosmetic loadout & pre-warm GPU shaders
    this.setCosmeticLoadout(this.equippedCosmetics);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
  }

  public setCosmeticLoadout(equipped: EquippedCosmetics): void {
    this.equippedCosmetics = { ...equipped };
    const visual = applyCosmeticLoadoutToAssets(this.assets, equipped);
    this.trailColorHex = visual.trailHex;
    this.plumeLightHex = visual.plumeLightHex;
    this.plumeBoostHex = visual.plumeBoostHex;
  }

  public setProgressionContext(opts: {
    baseMultiplier: number;
    activeDirectives: ActiveDirective[];
    rivalMarker?: RivalMarkerInfo | null;
  }): void {
    this.baseMultiplier = Math.max(1.0, Math.min(3.0, opts.baseMultiplier || 1.0));
    this.activeDirectives = opts.activeDirectives.map((d) => ({ ...d }));
    this.rivalMarker = opts.rivalMarker ?? null;
  }

  public setSortieSession(seed: number, token: string | null): void {
    this.sortieSeed = Math.max(1, Math.floor(seed) || 1337);
    this.sortieToken = token;
    setTerrainSeed(this.sortieSeed);
    this.terrainWorker.setSeed(this.sortieSeed);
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

    const enemyTriGeo = this.assets.trackGeo(new THREE.CircleGeometry(1.12, 3));
    enemyTriGeo.rotateX(-Math.PI / 2);
    enemyTriGeo.translate(0, 0.09, 0);

    this.enemyBodyInst = makeInst(bodyGeo, this.assets.matEnemyBody, MAX_SOLDIERS, cast);
    this.enemyHelmInst = makeInst(helmGeo, this.assets.matEnemyHelmet, MAX_SOLDIERS, false);
    this.enemyRifleInst = makeInst(rifleGeo, this.assets.matRifle, MAX_SOLDIERS, false);
    this.enemyRingInst = makeInst(enemyTriGeo, this.assets.matEnemyRing, MAX_SOLDIERS, false);

    const trunkGeo = this.assets.trackGeo(new THREE.CylinderGeometry(0.2, 0.36, 1.65, 8));
    trunkGeo.translate(0, 0.82, 0);
    const tier1Geo = this.assets.trackGeo(buildOrganicPineTierGeometry(1.9, 2.35, 2.05));
    const tier2Geo = this.assets.trackGeo(buildOrganicPineTierGeometry(1.42, 2.0, 3.3));
    const tier3Geo = this.assets.trackGeo(buildOrganicPineTierGeometry(0.92, 1.6, 4.42));

    this.pineTrunkInst = makeInst(trunkGeo, this.assets.matPineTrunk, MAX_PINES, cast);
    this.pineTier1Inst = makeInst(tier1Geo, this.assets.matPineFoliage, MAX_PINES, cast);
    this.pineTier2Inst = makeInst(tier2Geo, this.assets.matPineFoliage, MAX_PINES, false);
    this.pineTier3Inst = makeInst(tier3Geo, this.assets.matPineFoliage, MAX_PINES, false);

    const rockGeo = this.assets.trackGeo(buildStratifiedBoulderGeometry());
    this.rockInst = makeInst(rockGeo, this.assets.matBoulder, MAX_ROCKS, cast);

    const craterGeo = this.assets.trackGeo(new THREE.PlaneGeometry(2, 2));
    craterGeo.rotateX(-Math.PI / 2);
    this.craterInst = makeInst(craterGeo, this.assets.matCrater, MAX_CRATERS, false);

    // Projectiles
    const gau8Geo = this.assets.trackGeo(new THREE.BoxGeometry(0.18, 0.18, 2.6));
    const laserGeo = this.assets.trackGeo(new THREE.BoxGeometry(0.26, 0.26, 4.2));
    const laserMat = this.assets.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.96,
      })
    );
    const rifleBoltGeo = this.assets.trackGeo(new THREE.BoxGeometry(0.11, 0.11, 1.05));
    const tankShellGeo = this.assets.trackGeo(new THREE.SphereGeometry(0.32, 6, 6));
    const aaBoltGeo = this.assets.trackGeo(new THREE.CapsuleGeometry(0.28, 1.5, 4, 6));
    aaBoltGeo.rotateX(Math.PI / 2);

    this.projGau8Inst = makeInst(gau8Geo, this.assets.matTracerGau8, MAX_PROJECTILES, false);
    this.projLaserInst = makeInst(laserGeo, laserMat, MAX_PROJECTILES, false);
    this.projFriendlyInst = makeInst(rifleBoltGeo, this.assets.matTracerFriendly, MAX_PROJECTILES, false);
    this.projEnemyInst = makeInst(rifleBoltGeo, this.assets.matTracerEnemy, MAX_PROJECTILES, false);
    this.projTankInst = makeInst(tankShellGeo, this.assets.matShellTank, 80, false);
    this.projAAInst = makeInst(aaBoltGeo, this.assets.matShellAA, 80, false);

    const danmakuCoreGeo = this.assets.trackGeo(new THREE.SphereGeometry(0.46, 8, 8));
    const danmakuHaloGeo = this.assets.trackGeo(new THREE.SphereGeometry(0.92, 10, 8));
    this.projDanmakuCoreInst = makeInst(danmakuCoreGeo, this.assets.matDanmakuCore, MAX_DANMAKU, false);
    this.projDanmakuHaloInst = makeInst(danmakuHaloGeo, this.assets.matDanmakuHalo, MAX_DANMAKU, false);

    const pickupCoreGeo = this.assets.trackGeo(new THREE.OctahedronGeometry(0.58, 0));
    const pickupHaloGeo = this.assets.trackGeo(new THREE.SphereGeometry(1.08, 10, 8));
    this.pickupCoreInst = makeInst(pickupCoreGeo, this.assets.matPickupCore, MAX_PICKUPS, false);
    this.pickupHaloInst = makeInst(pickupHaloGeo, this.assets.matPickupHalo, MAX_PICKUPS, false);

    const fallingBombGeo = this.assets.trackGeo(buildMk82BombGeometry());
    this.bombInst = makeInst(fallingBombGeo, this.assets.matBombBody, MAX_BOMBS_ACTIVE, cast);

    const empGeo = this.assets.trackGeo(new THREE.RingGeometry(0.84, 1.0, 48));
    empGeo.rotateX(-Math.PI / 2);
    const empMat = this.assets.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.empWaveRing = new THREE.Mesh(empGeo, empMat);
    this.empWaveRing.visible = false;
    this.scene.add(this.empWaveRing);

    const barrierGeo = this.assets.trackGeo(new THREE.BoxGeometry(PLAYABLE_HALF_WIDTH * 2 + 6, 2.2, 0.65));
    const barrierMat = this.assets.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );
    this.extractionBarrierMesh = new THREE.Mesh(barrierGeo, barrierMat);
    this.extractionBarrierMesh.visible = false;
    this.scene.add(this.extractionBarrierMesh);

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

  private handlePointerUp = (): void => {
    this.mouseDown = false;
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

    this.terrainWorker.dispose();
    this.clearDynamicGroups();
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

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }
  }

  private clearDynamicGroups(): void {
    this.clearGroup(this.tankGroup);
    this.clearGroup(this.bunkerGroup);
    this.clearGroup(this.depotGroup);
    this.clearGroup(this.supplyGroup);
    this.clearGroup(this.bossGroup);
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

  /**
   * 0-Second Instant Re-Launch: Resets pools & terrain in-place without reloading WebGL assets.
   */
  public instantRelaunch(): void {
    this.start(this.gameMode, {
      isDaily: this.isDailySortie,
      dailyDateKey: this.dailyDateKey,
      forcedSeed: this.isDailySortie ? this.sortieSeed : undefined,
    });
  }

  public start(
    mode: GameMode,
    opts?: { isDaily?: boolean; dailyDateKey?: string | null; forcedSeed?: number }
  ): void {
    this.stop();
    this.gameMode = mode;
    this.isDailySortie = Boolean(opts?.isDaily);
    this.dailyDateKey = opts?.dailyDateKey ?? null;
    if (typeof opts?.forcedSeed === 'number' && Number.isFinite(opts.forcedSeed)) {
      this.sortieSeed = Math.floor(opts.forcedSeed);
      this.terrainWorker.setSeed(this.sortieSeed);
    }
    this.sound.unlock();
    this.sound.setFeverMode(false);
    this.highScore = getHighScore(mode);
    const endlessRec = getEndlessRecords();
    this.bestEndlessDistance = endlessRec.bestDistance;
    this.bestEndlessSector = endlessRec.bestSector;

    this.cameraZ = 0;
    this.camX = 0;
    this.finishLineZ = -BATTLEFIELD_CONFIG.TOTAL_SECTORS * SECTOR_LEN_3D - 18;
    this.generatedUpToSector = 0;
    this.activeSectorNumber = 1;
    this.gateHolding = false;
    this.elapsedSeconds = 0;
    this.hudSyncTimer = 0;
    this.shakeMagnitude = 0;
    this.friendlyFireFlash = 0;
    this.nextId = 1;

    this.fixedClock.reset();
    this.encounterDirector = new EncounterDirector(this.sortieSeed, PLAY_LIMIT_X, SECTOR_LEN_3D);
    this.currentPatternTitle = 'Infantry Advance';
    this.runId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `run-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    this.selectedUpgrades = [];
    this.upgradeMods = computeUpgradeModifiers([]);
    this.shieldTimer = 0;
    this.overdriveTimer = 0;
    this.recycledSurvivingAllies = 0;
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchMoveActive = false;
    this.touchFiring = false;

    this.liveScore = 0;
    this.enemiesKilled = 0;
    this.tanksDestroyed = 0;
    this.bunkersDestroyed = 0;
    this.bossesDestroyed = 0;
    this.bombsDropped = 0;
    this.bombDirectHits = 0;
    this.enemyByFriendly = 0;
    this.grazeCount = 0;
    this.diveBoostGrazes = 0;
    this.doubleBunkerBombHits = 0;
    this.bulletsCanceled = 0;
    this.chainPops = 0;
    this.feverIgnitions = 0;
    this.supplyDropsCollected = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.lastComboTierMult = 1.0;
    this.comboTimer = 0;
    this.comboGraceTailTimer = 0;
    this.cannonHeat = 0;
    this.cannonOverheated = false;
    this.cannonOverheatTimer = 0;
    this.flowCharge = 0;
    this.feverActive = false;
    this.feverRemaining = 0;
    this.feverBlend = 0;
    this.overdriveChoiceActive = false;
    this.overdriveChoiceTimer = 0;
    this.activeOverdriveKind = null;
    this.activeOverdriveTimer = 0;
    this.weaponsJamTimer = 0;
    this.weaponMutation = null;
    this.mutationTimer = 0;
    this.focusActive = false;
    this.grazePulse = 0;
    this.empWaveProgress = -1;
    this.empWaveRing.visible = false;
    this.extractionBarrierMesh.visible = false;
    this.wingmanDrone.root.visible = false;
    this.friendlyFireCount = 0;
    this.bulletsFired = 0;
    this.shotsHit = 0;
    this.accuracyBonusTotal = 0;
    this.initialFriendlies = 0;
    this.rivalLinePassed = false;
    this.pbLinePassed = false;
    this.lastHullChangeAt = -10;
    this.lastFlowChangeAt = -10;
    this.sectorBanner = null;
    this.sectorBannerTimer = 0;
    this.sectorStatsMap.clear();
    this.sectorMedals = [];
    this.actionLog = [];
    this.lastDamageSource = null;
    this.subtitleCue = null;
    this.subtitleTimer = 0;
    this.gateHoldSubtitleSent = false;
    this.slowFrameAccum = 0;
    this.qualityAutoDowngraded = false;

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
    this.fuelDepots = [];
    this.supplyPods = [];
    this.bosses = [];
    this.pendingChains = [];
    this.bombs = [];
    this.props = [];
    this.craters = [];
    this.projectiles = [];
    this.pickups = [];
    this.particles = [];
    this.callouts = [];
    this.keys.clear();
    this.mouseDown = false;

    this.clearDynamicGroups();
    this.clearShockwaves();
    this.clearMarkers();

    // Reset scene lighting to Mount Fuji sunrise gold
    (this.scene.background as THREE.Color).copy(DAY_HAZE);
    (this.scene.fog as THREE.FogExp2).color.copy(DAY_HAZE);
    this.keyLight.color.copy(DAY_KEY);
    this.rimLight.color.copy(DAY_RIM);

    // Reset sculpted canyon chunks & warm Web Worker cache
    setTerrainSeed(this.sortieSeed);
    for (let i = 0; i < this.canyonChunks.length; i++) {
      const zc = 40 - i * CHUNK_LENGTH;
      this.chunkCenters[i] = zc;
      this.applyCanyonChunk(this.canyonChunks[i], zc);
    }
    this.terrainWorker.prefetch(40 - this.canyonChunks.length * CHUNK_LENGTH);
    this.terrainWorker.prefetch(40 - (this.canyonChunks.length + 1) * CHUNK_LENGTH);

    // Build extraction & holographic ghost/rival lines
    if (mode === 'sortie') {
      this.buildFloorMarker(this.finishLineZ, 0xf59e0b, 2.4, 'EXTRACTION');
    } else if (this.bestEndlessDistance > 60) {
      const pbZ = -(this.bestEndlessDistance / 10);
      this.buildFloorMarker(pbZ, 0x38bdf8, 1.8, 'PB');
    }

    if (this.highScore > 600) {
      const pbScoreZ = -Math.min(
        BATTLEFIELD_CONFIG.TOTAL_SECTORS * SECTOR_LEN_3D - 28,
        Math.max(48, (this.highScore / 14000) * BATTLEFIELD_CONFIG.TOTAL_SECTORS * SECTOR_LEN_3D)
      );
      this.buildFloorMarker(pbScoreZ, 0x38bdf8, 1.5, 'PB_SCORE');
    }
    if (this.rivalMarker && this.rivalMarker.score > 400) {
      const rivalZ = -Math.min(
        BATTLEFIELD_CONFIG.TOTAL_SECTORS * SECTOR_LEN_3D - 14,
        Math.max(66, (this.rivalMarker.score / 14000) * BATTLEFIELD_CONFIG.TOTAL_SECTORS * SECTOR_LEN_3D)
      );
      this.buildFloorMarker(rivalZ, 0xfbbf24, 1.65, 'RIVAL');
    }

    // Stream only the first 2 sectors upfront (bounded active world in BOTH Sortie & Endless!)
    for (let s = 1; s <= 2; s++) {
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

  private buildFloorMarker(zPos: number, hexColor: number, width: number, tag: string): void {
    const stripGeo = new THREE.PlaneGeometry(PLAYABLE_HALF_WIDTH * 2 + 4, width);
    stripGeo.rotateX(-Math.PI / 2);
    const stripMat = new THREE.MeshBasicMaterial({
      color: hexColor,
      transparent: true,
      opacity: tag === 'EXTRACTION' ? 0.72 : 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(0, groundHeightAt(0, zPos) + 0.35, zPos);
    strip.userData.markerTag = tag;
    this.markersGroup.add(strip);
  }

  public setPaused(paused: boolean): void {
    if (!this.running) return;
    this.paused = paused;
    if (paused) {
      this.keys.clear();
      this.mouseDown = false;
      this.touchFiring = false;
      this.touchMoveActive = false;
      this.touchMoveX = 0;
      this.touchMoveZ = 0;
      this.sound.stopAmbience();
    } else {
      this.lastTs = performance.now();
      this.sound.startAmbience();
    }
  }

  /**
   * Applies graphics quality tier & accessibility settings without affecting simulation physics.
   */
  public applySettings(settings: GameSettings): void {
    this.graphicsQuality = settings.graphicsQuality;
    this.reducedMotion = settings.reducedMotion;
    this.reduceFlashes = settings.reduceFlashes;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

    if (this.isSoftwareGl || settings.graphicsQuality === 'performance') {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.particleCap = 220;
      if (this.bloomPass) this.bloomPass.enabled = false;
    } else if (settings.graphicsQuality === 'balanced') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.renderer.shadowMap.enabled = true;
      this.particleCap = 440;
      if (this.bloomPass) this.bloomPass.enabled = true;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.renderer.shadowMap.enabled = true;
      this.particleCap = MAX_PARTICLES;
      if (this.bloomPass) this.bloomPass.enabled = true;
    }
    this.resize();
  }

  /** First-class multitouch movement vector [-1..1, -1..1]. */
  public setTouchMoveVector(vx: number, vz: number, active: boolean): void {
    this.touchMoveActive = active;
    this.touchMoveX = THREE.MathUtils.clamp(vx, -1, 1);
    this.touchMoveZ = THREE.MathUtils.clamp(vz, -1, 1);
    if (active) {
      this.plane.controlMode = 'keyboard';
    }
  }

  /** First-class multitouch fire toggle. */
  public setTouchFiring(firing: boolean): void {
    this.touchFiring = firing;
  }

  /** Applies the pilot's chosen between-sector upgrade and resumes combat. */
  public applySelectedUpgrade(upgradeId: RunUpgradeId): void {
    this.selectedUpgrades.push(upgradeId);
    this.upgradeMods = computeUpgradeModifiers(this.selectedUpgrades);

    const maxBombs = MAX_BOMBS_RACK + this.upgradeMods.extraBombSlots;
    this.plane.maxHp = 100 + this.upgradeMods.extraMaxHp;

    if (upgradeId === 'composite_armor') {
      this.plane.hp = Math.min(this.plane.maxHp, this.plane.hp + 30);
      this.lastHullChangeAt = this.elapsedSeconds;
    } else if (upgradeId === 'extra_pylon') {
      this.bombsReady = maxBombs;
    } else if (upgradeId === 'escort_beacon') {
      // Deploy 4 fresh allied reinforcements ahead of the aircraft
      for (let i = 0; i < 4; i++) {
        this.soldiers.push({
          x: THREE.MathUtils.clamp(this.plane.x + (i - 1.5) * 3.2, -PLAY_LIMIT_X + 2, PLAY_LIMIT_X - 2),
          z: this.plane.z - 12 - (i % 2) * 2.5,
          vx: 0,
          vz: 0,
          faction: 'friendly',
          role: i === 0 ? 'heavy' : 'rifle',
          squadId: 9000 + this.activeSectorNumber,
          squadState: 'ADVANCE',
          alive: true,
          hp: 2,
          facing: 0,
          stridePhase: i * 1.1,
          shootCooldown: 0.4,
        });
        this.initialFriendlies++;
      }
    }

    this.sound.playPickup();
    this.addCallout(
      this.plane.x,
      this.plane.y + 2.8,
      this.plane.z - 2,
      `UPGRADE ONLINE`,
      '#34D399',
      1.25
    );
    this.setPaused(false);
    this.emitHudSnapshot();
  }

  public stop(): void {
    this.running = false;
    this.paused = false;
    this.sound.setFeverMode(false);
    this.sound.stopAmbience();
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.frameId = 0;
    }
    this.keys.clear();
    this.mouseDown = false;
    this.touchFiring = false;
    this.touchMoveActive = false;
  }

  private getOrCreateSectorStats(sector: number): SectorStats {
    let st = this.sectorStatsMap.get(sector);
    if (!st) {
      st = {
        sector,
        tanksDestroyed: 0,
        maxCombo: 0,
        shotsFired: 0,
        shotsHit: 0,
        evaluated: false,
      };
      this.sectorStatsMap.set(sector, st);
    }
    return st;
  }

  private logAction(e: ActionLogEvent['e'], v?: number): void {
    if (this.actionLog.length >= 120) return;
    this.actionLog.push({
      t: Math.round(this.elapsedSeconds * 10) / 10,
      e,
      ...(v !== undefined ? { v } : {}),
    });
  }

  /**
   * Real Scoring Engine: applies live Combo Multiplier + Canyon Skim (x1.5) + Account Base Multiplier.
   */
  private awardPoints(basePoints: number, applyMultipliers = true): number {
    if (basePoints <= 0) return 0;
    if (!applyMultipliers) {
      const pts = Math.round(basePoints * this.baseMultiplier);
      this.liveScore += pts;
      return pts;
    }
    const comboMult = getComboTier(this.combo).multiplier;
    const skimMult = this.plane.throttleMode === 'BOOST' ? 1.5 : 1.0;
    const pts = Math.round(basePoints * comboMult * skimMult * this.baseMultiplier);
    this.liveScore += pts;
    return pts;
  }

  private pushSubtitle(text: string, duration = 2.4): void {
    this.subtitleCue = text;
    this.subtitleTimer = Math.max(duration, 1.2);
  }

  private bumpCombo(delta: number): void {
    this.combo += delta;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = 1;
    this.comboGraceTailTimer = 0;
    const secStats = this.getOrCreateSectorStats(this.activeSectorNumber);
    secStats.maxCombo = Math.max(secStats.maxCombo, this.combo);

    const tier = getComboTier(this.combo);
    if (tier.multiplier > this.lastComboTierMult && tier.title) {
      this.lastComboTierMult = tier.multiplier;
      this.pushSubtitle(`COMBO TIER · ${tier.title} (${tier.multiplier.toFixed(1)}x)`, 2.0);
      this.addCallout(
        this.plane.x,
        this.plane.y + 3.0,
        this.plane.z - 1.5,
        `${tier.title} · ${tier.multiplier.toFixed(1)}x`,
        '#FBBF24',
        1.25
      );
    }
  }

  private addFlowCharge(delta: number): void {
    if (this.feverActive || this.overdriveChoiceActive) return;
    const prev = this.flowCharge;
    this.flowCharge = Math.min(100, this.flowCharge + delta * this.upgradeMods.flowGainMult);
    if (this.flowCharge !== prev) {
      this.lastFlowChangeAt = this.elapsedSeconds;
    }
    // Open brief 1.25s slow-mo Overdrive tactical choice at 100% Flow!
    if (this.flowCharge >= 100 && !this.feverActive && !this.overdriveChoiceActive) {
      this.openOverdriveChoice();
    }
  }

  private openOverdriveChoice(): void {
    this.overdriveChoiceActive = true;
    this.overdriveChoiceTimer = 1.25;
    this.flowCharge = 100;
    this.lastFlowChangeAt = this.elapsedSeconds;
    this.pushSubtitle('OVERDRIVE READY · CHOOSE [1] RAPID · [2] SALVO · [3] SHIELD', 1.8);
    this.sound.playPickup();
    this.emitHudSnapshot();
  }

  /** Applies the player's chosen 3-way Overdrive specialization and ignites Akatsuki Fever. */
  public chooseOverdrive(kind: OverdriveChoiceKind): void {
    if (!this.running) return;
    this.overdriveChoiceActive = false;
    this.overdriveChoiceTimer = 0;
    this.activeOverdriveKind = kind;
    this.cannonHeat = 0;
    this.cannonOverheated = false;
    this.cannonOverheatTimer = 0;

    if (kind === 'rapid') {
      this.activeOverdriveTimer = 8.0;
      this.overdriveTimer = Math.max(this.overdriveTimer, 8.0);
      this.pushSubtitle('OVERDRIVE: RAPID CANNON — 2X FIRE RATE & ZERO HEAT (8s)', 2.4);
    } else if (kind === 'salvo') {
      this.activeOverdriveTimer = 8.0;
      this.bombsReady = MAX_BOMBS_RACK + this.upgradeMods.extraBombSlots;
      this.pushSubtitle('OVERDRIVE: MK-82 SALVO — UNLIMITED INSTANT BOMBS (8s)', 2.4);
    } else {
      this.activeOverdriveTimer = 10.0;
      this.shieldTimer = Math.max(this.shieldTimer, 10.0);
      this.pushSubtitle('OVERDRIVE: AEGIS SHIELD — FLAK IMMUNE BARRIER (10s)', 2.4);
    }

    this.igniteAkatsukiFever(kind);
  }

  private triggerFriendlyJam(x: number, y: number, z: number): void {
    this.friendlyFireCount++;
    this.combo = 0;
    this.lastComboTierMult = 1.0;
    this.comboTimer = 0;
    this.comboGraceTailTimer = 0;
    this.weaponsJamTimer = WEAPONS_JAM_DURATION;
    this.friendlyFireFlash = this.reduceFlashes ? 0.25 : 1;
    this.shakeMagnitude = Math.max(this.shakeMagnitude, this.reducedMotion ? 0.25 : 0.85);
    this.sound.playWeaponsJam();
    this.logAction('jam');
    this.pushSubtitle('FRIENDLY FIRE — WEAPONS JAMMED 1.5s & COMBO RESET', 2.2);
    this.addCallout(x, y + 2.4, z, 'WEAPONS JAM · 1.5s', '#EF4444', 1.25);
  }

  /**
   * Releases a 500-lb Mk-82 Gravity Bomb (or 5-bomblet Cluster Spread during Cluster mutation).
   */
  public dropBomb(): void {
    if (!this.running || this.paused) return;
    if (this.weaponsJamTimer > 0) {
      this.sound.playFriendlyWarning();
      return;
    }
    const salvoFree = this.activeOverdriveKind === 'salvo' && this.activeOverdriveTimer > 0;
    if ((!salvoFree && this.bombsReady <= 0) || this.bombDropCooldown > 0) return;

    if (!salvoFree) {
      this.bombsReady--;
    }
    this.bombsDropped++;
    this.bombDropCooldown = salvoFree ? 0.14 : 0.24;
    this.bombBayPulse = 1.0;
    const p = this.plane;
    const forwardScroll = SCROLL_SPEED_3D * p.speedMultiplier;
    const stationOffset = this.bombsReady === 2 ? -0.46 : this.bombsReady === 1 ? 0.46 : 0;

    if (this.weaponMutation === 'cluster_mk82') {
      // 5-bomblet tactical carpet spread!
      const spreads = [
        { dx: 0, dz: 0 },
        { dx: -3.2, dz: -1.8 },
        { dx: 3.2, dz: -1.8 },
        { dx: -2.0, dz: 2.2 },
        { dx: 2.0, dz: 2.2 },
      ];
      spreads.forEach((sp, idx) => {
        this.bombs.push({
          x: p.x + stationOffset * Math.cos(p.aimAngle),
          y: p.y - 0.65,
          z: p.z - 0.4,
          vx: p.vx * 0.42 + Math.sin(p.aimAngle) * 5.2 + sp.dx * 1.15,
          vy: -2.2 - Math.max(0, -p.pitchAngle) * 8,
          vz: -(forwardScroll * 2.15) + p.vz * 0.35 - 10.5 + sp.dz * 1.15,
          life: 0,
          isClusterMini: idx > 0,
        });
      });
    } else {
      this.bombs.push({
        x: p.x + stationOffset * Math.cos(p.aimAngle),
        y: p.y - 0.65,
        z: p.z - 0.4,
        vx: p.vx * 0.42 + Math.sin(p.aimAngle) * 5.2,
        vy: -2.2 - Math.max(0, -p.pitchAngle) * 8,
        vz: -(forwardScroll * 2.15) + p.vz * 0.35 - 10.5,
        life: 0,
      });
    }

    this.sound.playBombDrop();
    this.emitHudSnapshot();
  }

  public triggerBarrelRoll(): void {
    if (!this.running || this.paused) return;
    if (this.evadeCooldown > 0 || this.evadeRollProgress >= 0) return;

    this.evadeRollProgress = 0;
    this.evadeCooldown = EVADE_COOLDOWN_SECONDS * this.upgradeMods.evadeCooldownMult;
    this.evadeRollDir = this.plane.vx < -1 ? -1 : this.plane.vx > 1 ? 1 : this.evadeRollDir * -1;
    const invulnDuration = 0.56 + (1 - this.upgradeMods.evadeCooldownMult) * 0.45;
    this.plane.invulnTimer = Math.max(this.plane.invulnTimer, invulnDuration);
    this.plane.vx += this.evadeRollDir * 14;
    this.sound.playBarrelRoll();
    this.addCallout(this.plane.x, this.plane.y + 2.0, this.plane.z, 'BARREL ROLL', '#38BDF8', 0.95);
    this.emitHudSnapshot();
  }

  private igniteAkatsukiFever(kind: OverdriveChoiceKind = 'rapid'): void {
    this.feverActive = true;
    this.feverRemaining = FEVER_DURATION_SECONDS;
    this.feverIgnitions++;
    this.flowCharge = 100;
    this.lastFlowChangeAt = this.elapsedSeconds;
    this.plane.invulnTimer = Math.max(this.plane.invulnTimer, 1.2);
    this.sound.setFeverMode(true);
    this.sound.playFeverIgnite();
    this.logAction('fever');
    if (!this.reducedMotion) {
      this.fovPunch = 3.2;
    }
    const kindLabel = kind === 'rapid' ? 'RAPID OVERDRIVE' : kind === 'salvo' ? 'SALVO OVERDRIVE' : 'AEGIS OVERDRIVE';
    this.addCallout(
      this.plane.x,
      this.plane.y + 2.8,
      this.plane.z - 1.5,
      `AKATSUKI FEVER · ${kindLabel}!`,
      '#C084FC',
      1.35
    );
    this.emitHudSnapshot();
  }

  /**
   * Triggers Flow EMP Blast (manually via [E] at 100% / during Fever, or automatically at Fever finale).
   */
  public triggerFlowPulse(fromFeverFinale = false): void {
    if (!this.running || this.paused) return;
    if (!fromFeverFinale && !this.feverActive && this.flowCharge < 100) return;

    this.feverActive = false;
    this.feverRemaining = 0;
    this.flowCharge = 0;
    this.lastFlowChangeAt = this.elapsedSeconds;
    this.sound.setFeverMode(false);

    this.empWaveProgress = 0;
    this.empWaveRing.visible = true;
    this.empWaveRing.position.set(this.plane.x, this.plane.y, this.plane.z);
    this.plane.invulnTimer = Math.max(this.plane.invulnTimer, 1.45);

    const prevHp = this.plane.hp;
    this.plane.hp = Math.min(this.plane.maxHp, this.plane.hp + 20);
    const healed = this.plane.hp - prevHp;
    if (healed > 0) this.lastHullChangeAt = this.elapsedSeconds;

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
            color: k === 0 ? 0xc084fc : 0xfef08a,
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
      this.bumpCombo(Math.min(12, Math.ceil(canceled / 2)));
    }

    const cancelPoints = this.awardPoints(canceled * SCORING.BULLET_CANCEL, true);
    const label =
      canceled > 0
        ? `FEVER EMP · +${cancelPoints.toLocaleString()}`
        : healed > 0
          ? `FEVER EMP · +${healed} HULL`
          : 'FEVER EMP BLAST';
    this.addCallout(this.plane.x, this.plane.y + 2.4, this.plane.z, label, '#C084FC', 1.32);
    this.emitHudSnapshot();
  }

  private buildNextGoalTip(
    outcome: ScoreBreakdown['outcome'],
    accuracyPct: number,
    goldMedals: number,
    sectorsCleared: number
  ): string {
    if (outcome === 'AIRCRAFT_DESTROYED') {
      return 'Hold Shift for Precision Focus and tap [C] Barrel Roll through dense red flak curtains.';
    }
    if (this.friendlyFireCount > 0) {
      return 'Watch for the crimson HOLD FIRE indicator — zero friendly fire prevents 1.5s weapons jams.';
    }
    if (this.maxCombo < 20) {
      return 'Chain volatile Fuel Depots and graze orbs during Dive Boost [W] to unlock the 3.0x Canyon Tempest tier.';
    }
    if (accuracyPct < 55) {
      return 'Burst-fire in Focus Mode [Shift] to raise sector accuracy above 60% for larger Accuracy Bonuses.';
    }
    if (this.gameMode === 'sortie' && goldMedals < sectorsCleared) {
      return 'Clear 2+ tanks, keep 6+ allies alive, and hit a 10+ combo per sector to sweep Gold Medals.';
    }
    if (this.gameMode === 'endless') {
      return `Push past Sector ${sectorsCleared + 1} to challenge the next Command Fortress Dreadnought.`;
    }
    return 'Deploy into Endless Survival to chase Elite Armor divisions and global leaderboard ranks.';
  }

  private finishCurrentSortie(
    outcome: 'MISSION_COMPLETE' | 'SQUADS_LOST' | 'AIRCRAFT_DESTROYED' | 'SORTIE_ABORTED'
  ): void {
    if (!this.running) return;
    this.stop();

    const liveFriendlies = this.soldiers.filter((s) => s.faction === 'friendly' && s.alive).length;
    const survivingFriendlies = Math.min(this.initialFriendlies, liveFriendlies + this.recycledSurvivingAllies);
    const combatScore = Math.max(0, Math.round(this.liveScore));
    const survivingBonus =
      outcome === 'SORTIE_ABORTED' || outcome === 'AIRCRAFT_DESTROYED'
        ? 0
        : Math.round(survivingFriendlies * SCORING.SURVIVING_FRIENDLY * this.baseMultiplier);
    // End-of-Run Combo Bank: 25 pts per max combo (halved if aircraft destroyed)
    const comboBankBonus = Math.round(
      this.maxCombo * 25 * (outcome === 'AIRCRAFT_DESTROYED' ? 0.5 : 1.0)
    );
    const finalScore = combatScore + survivingBonus + comboBankBonus;
    const grade = computeMissionGrade(
      finalScore,
      outcome,
      this.friendlyFireCount,
      this.bunkersDestroyed
    );

    const distanceMeters = Math.round(Math.max(0, -this.cameraZ) * 10);
    const sectorsCleared =
      this.gameMode === 'sortie'
        ? outcome === 'MISSION_COMPLETE'
          ? BATTLEFIELD_CONFIG.TOTAL_SECTORS
          : Math.min(BATTLEFIELD_CONFIG.TOTAL_SECTORS, Math.max(1, this.activeSectorNumber))
        : Math.max(1, this.activeSectorNumber);

    const starRating = evaluateStarRating({
      outcome,
      sectorsCleared,
      friendlyFireCount: this.friendlyFireCount,
      survivingFriendlies,
      initialFriendlies: this.initialFriendlies,
      finalScore,
      mode: this.gameMode,
      isDaily: this.isDailySortie,
    });

    const saved = saveHighScore(this.gameMode, finalScore);
    this.highScore = saved.highScore;

    let bestEndlessDistance = this.bestEndlessDistance;
    let bestEndlessSector = this.bestEndlessSector;
    if (this.gameMode === 'endless') {
      const rec = saveEndlessRecords(distanceMeters, sectorsCleared);
      bestEndlessDistance = rec.bestDistance;
      bestEndlessSector = rec.bestSector;
    }

    if (outcome === 'MISSION_COMPLETE') {
      this.sound.playMissionComplete();
    }

    const accuracyPct =
      this.bulletsFired > 0
        ? Math.min(100, Math.round((this.shotsHit / this.bulletsFired) * 100))
        : 100;
    const goldMedals = this.sectorMedals.filter((m) => m.medal === 'GOLD').length;
    const nextGoalTip = this.buildNextGoalTip(outcome, accuracyPct, goldMedals, sectorsCleared);

    this.callbacks.onGameOver({
      enemiesKilled: this.enemiesKilled,
      tanksDestroyed: this.tanksDestroyed,
      bunkersDestroyed: this.bunkersDestroyed,
      bossesDestroyed: this.bossesDestroyed,
      bombsDropped: this.bombsDropped,
      bombDirectHits: this.bombDirectHits,
      enemyByFriendly: this.enemyByFriendly,
      grazeCount: this.grazeCount,
      bulletsCanceled: this.bulletsCanceled,
      chainPops: this.chainPops,
      feverIgnitions: this.feverIgnitions,
      supplyDropsCollected: this.supplyDropsCollected,
      maxCombo: this.maxCombo,
      diveBoostGrazes: this.diveBoostGrazes,
      doubleBunkerBombHits: this.doubleBunkerBombHits,
      friendlyFireCount: this.friendlyFireCount,
      bulletsFired: this.bulletsFired,
      shotsHit: this.shotsHit,
      accuracyPct,
      accuracyBonus: this.accuracyBonusTotal,
      comboBankBonus,
      sectorMedals: [...this.sectorMedals],
      goldMedals,
      baseMultiplier: this.baseMultiplier,
      elapsedSeconds: this.elapsedSeconds,
      distanceMeters,
      bestEndlessDistance,
      bestEndlessSector,
      survivingFriendlies,
      initialFriendlies: this.initialFriendlies,
      combatScore,
      survivingBonus,
      finalScore,
      grade,
      starRating,
      deathCause: outcome === 'AIRCRAFT_DESTROYED' ? (this.lastDamageSource ?? 'Hostile Flak Barrage') : null,
      isDailySortie: this.isDailySortie,
      dailyDateKey: this.dailyDateKey,
      isNewHighScore: saved.isNew,
      highScore: saved.highScore,
      outcome,
      sectorsCleared,
      runId: this.runId,
      selectedUpgrades: [...this.selectedUpgrades],
      sortieSeed: this.sortieSeed,
      sortieToken: this.sortieToken,
      actionLog: [...this.actionLog],
      newlyCompletedDirectives: [],
      newlyUnlockedCosmetics: [],
      directiveSetCompletedThisRun: false,
      nextGoalTip,
    });
  }

  private isBossSector(sectorIndex: number): boolean {
    if (this.gameMode === 'sortie') {
      return sectorIndex === BATTLEFIELD_CONFIG.TOTAL_SECTORS;
    }
    return sectorIndex > 0 && sectorIndex % 4 === 0;
  }

  private spawnSector(sectorIndex: number): void {
    this.generatedUpToSector = sectorIndex;
    this.getOrCreateSectorStats(sectorIndex);
    const sectorSouthZ = -(sectorIndex - 1) * SECTOR_LEN_3D - 10;
    const sectorNorthZ = -sectorIndex * SECTOR_LEN_3D - 10;
    const plan = this.encounterDirector.planSector(sectorIndex, this.gameMode);
    const rng = new SeededRandom(this.sortieSeed ^ Math.imul(sectorIndex + 3, 0x27d4eb2d));

    if (sectorIndex === this.activeSectorNumber) {
      this.currentPatternTitle = plan.patternTitle;
    }

    // 1. Desert Pines & Faceted Sandstone Boulders
    this.spawnPropsInRange(sectorNorthZ, sectorSouthZ, 18);

    // 2. Seeded Squads with Tactical Roles (Enemy + Allied Escorts)
    for (const sq of plan.squads) {
      for (const m of sq.members) {
        if (this.soldiers.length >= MAX_SOLDIERS) break;
        const sx = THREE.MathUtils.clamp(sq.centerX + m.offsetX, -PLAY_LIMIT_X + 1.5, PLAY_LIMIT_X - 1.5);
        const sz = sq.centerZ + m.offsetZ;
        const hp =
          sq.faction === 'friendly'
            ? m.role === 'heavy'
              ? 3
              : 2
            : m.role === 'heavy'
              ? 2
              : 1;
        this.soldiers.push({
          x: sx,
          z: sz,
          vx: 0,
          vz: 0,
          faction: sq.faction,
          role: m.role,
          squadId: sq.squadId,
          squadState: sq.state,
          alive: true,
          hp,
          facing: sq.faction === 'friendly' ? 0 : Math.PI,
          stridePhase: rng.range(0, Math.PI * 2),
          shootCooldown: rng.range(0.35, 1.35),
        });
        if (sq.faction === 'friendly') {
          this.initialFriendlies++;
        }
      }
    }

    // 3. Seeded Role-Based Tanks (anti_air, armour_hunter, heavy)
    for (const tp of plan.tanks) {
      const maxHp = tp.elite ? 20 + Math.min(12, sectorIndex * 2) : tp.role === 'heavy' ? 14 : 10;
      const model = this.assets.buildTankModel(!this.isSoftwareGl, tp.elite);
      const gy = groundHeightAt(tp.x, tp.z);
      model.root.position.set(tp.x, gy, tp.z);
      const hullAngle = rng.range(-0.2, 0.2) + Math.PI;
      model.root.rotation.y = hullAngle;
      this.tankGroup.add(model.root);

      this.tanks.push({
        id: this.nextId++,
        sector: sectorIndex,
        role: tp.role,
        x: tp.x,
        z: tp.z,
        hullAngle,
        turretAngle: Math.PI,
        hp: maxHp,
        maxHp,
        elite: tp.elite,
        alive: true,
        shootCooldown: rng.range(1.1, 2.2),
        aaChargeTimer: 0,
        targetType: tp.role === 'armour_hunter' ? 'friendly' : 'aircraft',
        hitFlash: 0,
        muzzleFlash: 0,
        smokeTimer: 0,
        patrolDir: tp.patrolDir,
        patrolSpeed: tp.patrolSpeed,
        patternIndex: (sectorIndex + this.tanks.length) % 3,
        spiralAngle: rng.range(0, Math.PI * 2),
        model,
        wreck: null,
      });
    }

    // 4. Mandatory Primary Target: Command Fortress Boss OR Seeded Role-Based Bunkers
    if (plan.isBossSector) {
      const bx = 0;
      const bz = sectorSouthZ - SECTOR_LEN_3D + 22;
      const bossHp = this.gameMode === 'sortie' ? 88 : 80 + sectorIndex * 10;
      const model = this.assets.buildCommandFortressBossModel(!this.isSoftwareGl);
      const gy = groundHeightAt(bx, bz);
      model.root.position.set(bx, gy, bz);
      this.bossGroup.add(model.root);

      this.bosses.push({
        id: this.nextId++,
        sector: sectorIndex,
        name: plan.bossName ?? 'IRON CITADEL COMMAND FORTRESS',
        x: bx,
        z: bz,
        hp: bossHp,
        maxHp: bossHp,
        alive: true,
        hitFlash: 0,
        smokeTimer: 0,
        attackCooldown: 1.6,
        spiralPhase: 0,
        patternIdx: 0,
        patrolDir: 1,
        model,
      });
    }

    for (const bp of plan.bunkers) {
      const model = this.assets.buildBunkerModel(!this.isSoftwareGl);
      const gy = groundHeightAt(bp.x, bp.z);
      model.root.position.set(bp.x, gy, bp.z);
      this.bunkerGroup.add(model.root);

      this.bunkers.push({
        id: this.nextId++,
        sector: sectorIndex,
        role: bp.role,
        x: bp.x,
        z: bp.z,
        hp: bp.hp,
        maxHp: bp.hp,
        alive: true,
        hitFlash: 0,
        smokeTimer: 0,
        flakCooldown: rng.range(2.0, 3.2),
        flakPhase: rng.range(0, Math.PI * 2),
        model,
        wreck: null,
      });
    }

    // 5. Volatile Fuel Depot Clusters (Staggered Chain-Reaction Pops!)
    for (const cluster of plan.fuelClusters) {
      for (const d of cluster.depots) {
        const model = this.assets.buildFuelDepotModel(!this.isSoftwareGl);
        const gy = groundHeightAt(d.x, d.z);
        model.root.position.set(d.x, gy, d.z);
        this.depotGroup.add(model.root);

        this.fuelDepots.push({
          id: this.nextId++,
          sector: sectorIndex,
          x: d.x,
          z: d.z,
          hp: 3,
          alive: true,
          hitFlash: 0,
          model,
        });
      }
    }

    // 6. Seeded Parachuting Tactical Supply Drop Pod (8s weapon mutations)
    if (plan.supplyDropZ !== null) {
      const mutations: WeaponMutationKind[] = ['cluster_mk82', 'twin_laser', 'wingman_drone'];
      const mutation = mutations[(sectorIndex + this.sortieSeed) % mutations.length];
      const sx = rng.range(-PLAY_LIMIT_X * 0.6, PLAY_LIMIT_X * 0.6);
      this.spawnSupplyPod(sx, AIRCRAFT_BASE_ALTITUDE + 12, plan.supplyDropZ, mutation);
    }
  }

  private spawnSupplyPod(x: number, y: number, z: number, mutation: WeaponMutationKind): void {
    const model = this.assets.buildSupplyPodModel();
    model.root.position.set(x, y, z);
    this.supplyGroup.add(model.root);
    this.supplyPods.push({
      id: this.nextId++,
      x,
      y,
      z,
      mutation,
      alive: true,
      life: 0,
      model,
    });
  }

  private spawnPropsInRange(northZ: number, southZ: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const isPine = Math.random() < 0.54;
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

  // =========================================================================
  // GAME LOOP & SOFTWARE-WEBGL PACING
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
    const visualDt = Math.min(0.055, Math.max(0.001, rawDt));

    if (!this.paused) {
      // Adaptive quality auto-downgrade if sustained frame budget is missed (>2.2s under ~22fps)
      if (!this.isSoftwareGl && this.graphicsQuality !== 'performance' && !this.overdriveChoiceActive) {
        if (rawDt > 0.045 && rawDt < 0.25) {
          this.slowFrameAccum += rawDt;
          if (this.slowFrameAccum >= 2.2) {
            this.slowFrameAccum = 0;
            const nextTier: GraphicsQuality =
              this.graphicsQuality === 'high' ? 'balanced' : 'performance';
            this.qualityAutoDowngraded = true;
            this.applySettings({
              graphicsQuality: nextTier,
              reducedMotion: this.reducedMotion,
              reduceFlashes: this.reduceFlashes,
              showSubtitles: false,
              touchControlsMode: 'auto',
              touchScheme: 'one_thumb',
              touchHandedness: 'right',
              showPerfOverlay: false,
            });
            this.pushSubtitle(`Graphics stepped down to ${nextTier.toUpperCase()} for smooth FPS`, 3.0);
          }
        } else {
          this.slowFrameAccum = Math.max(0, this.slowFrameAccum - visualDt * 0.5);
        }
      }

      if (this.overdriveChoiceActive) {
        this.overdriveChoiceTimer -= visualDt;
        if (this.overdriveChoiceTimer <= 0) {
          this.chooseOverdrive('rapid');
        }
      }

      const simScale = this.overdriveChoiceActive ? 0.28 : 1.0;

      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - visualDt);
      } else {
        const res = this.fixedClock.advance(rawDt * simScale, (stepDt) => {
          if (this.running && !this.paused) {
            this.update(stepDt);
          }
        });
        this.perfTelemetry.simStepMs = Number(res.stepMs.toFixed(2));
        this.perfTelemetry.droppedSteps = res.droppedSteps;
      }
    }

    this.syncSceneVisuals(visualDt);
    if (this.composer && this.graphicsQuality !== 'performance') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.running) {
      this.scheduleNextTick();
    }
  }

  private getCurrentSectorObjective(): SectorObjectiveSnapshot {
    const sec = this.activeSectorNumber;
    const bossSec = this.isBossSector(sec);
    const st = this.getOrCreateSectorStats(sec);
    const friendliesAlive = this.soldiers.filter((s) => s.faction === 'friendly' && s.alive).length;

    let primaryLabel = 'Destroy Command Bunker';
    let primaryCurrent = 0;
    let primaryTarget = 1;
    let primaryDone = false;
    let bossName: string | null = null;
    let bossHp = 0;
    let bossMaxHp = 0;

    if (bossSec) {
      const boss = this.bosses.find((b) => b.sector === sec);
      bossName = boss ? boss.name : 'COMMAND FORTRESS';
      bossHp = boss && boss.alive ? Math.max(0, Math.round(boss.hp)) : 0;
      bossMaxHp = boss ? boss.maxHp : 100;
      primaryLabel = `Destroy ${bossName}`;
      primaryTarget = 1;
      primaryCurrent = boss && !boss.alive ? 1 : 0;
      primaryDone = primaryCurrent >= 1;
    } else {
      const secBunkers = this.bunkers.filter((b) => b.sector === sec);
      primaryTarget = Math.max(1, secBunkers.length);
      primaryCurrent = secBunkers.filter((b) => !b.alive).length;
      primaryDone = secBunkers.length > 0 && primaryCurrent >= secBunkers.length;
      primaryLabel =
        primaryTarget > 1
          ? `Destroy Command Bunkers (${primaryCurrent}/${primaryTarget})`
          : 'Destroy Command Bunker';
    }

    return {
      sector: sec,
      primaryLabel,
      primaryDone,
      primaryCurrent,
      primaryTarget,
      secondary1Label: `Destroy 2+ Tanks (${Math.min(2, st.tanksDestroyed)}/2)`,
      secondary1Done: st.tanksDestroyed >= 2,
      secondary2Label: `Keep 6+ Allies Alive (${friendliesAlive})`,
      secondary2Done: friendliesAlive >= 6,
      skillLabel: `10-Hit Combo (${Math.min(10, st.maxCombo)}/10)`,
      skillDone: st.maxCombo >= 10,
      gateHolding: this.gateHolding,
      isBossSector: bossSec,
      bossName,
      bossHp,
      bossMaxHp,
    };
  }

  private evaluateCompletedSector(sectorNum: number): void {
    const st = this.getOrCreateSectorStats(sectorNum);
    if (st.evaluated) return;
    st.evaluated = true;

    const friendliesAlive = this.soldiers.filter((s) => s.faction === 'friendly' && s.alive).length;
    const sec1 = st.tanksDestroyed >= 2;
    const sec2 = friendliesAlive >= 6;
    const skill = st.maxCombo >= 10;
    const optionals = (sec1 ? 1 : 0) + (sec2 ? 1 : 0) + (skill ? 1 : 0);

    const medal: SectorMedal = optionals >= 3 ? 'GOLD' : optionals === 2 ? 'SILVER' : 'BRONZE';
    const medalBase =
      medal === 'GOLD'
        ? SCORING.SECTOR_MEDAL_GOLD
        : medal === 'SILVER'
          ? SCORING.SECTOR_MEDAL_SILVER
          : SCORING.SECTOR_MEDAL_BRONZE;

    const accuracyPct =
      st.shotsFired > 0 ? Math.min(100, Math.round((st.shotsHit / st.shotsFired) * 100)) : 100;
    const accuracyBase = Math.round(accuracyPct * 2.5); // Up to +250 per sector for disciplined aim!

    const primaryAwarded = this.awardPoints(SCORING.SECTOR_PRIMARY_BONUS, false);
    const medalAwarded = this.awardPoints(medalBase, false);
    const accAwarded = this.awardPoints(accuracyBase, false);
    this.accuracyBonusTotal += accAwarded;

    this.sectorMedals.push({
      sector: sectorNum,
      medal,
      accuracyPct,
      accuracyBonus: accAwarded,
      medalBonus: medalAwarded + primaryAwarded,
    });
    this.logAction('sector', sectorNum);

    // Endless Milestone Rewards every 2 sectors!
    let milestoneNote = '';
    if (this.gameMode === 'endless' && sectorNum % 2 === 0) {
      this.plane.hp = Math.min(this.plane.maxHp, this.plane.hp + 25);
      this.lastHullChangeAt = this.elapsedSeconds;
      this.bombsReady = MAX_BOMBS_RACK;
      this.spawnSupplyPod(this.plane.x, this.plane.y + 10, this.plane.z - 22, 'wingman_drone');
      milestoneNote = ' · MILESTONE +25 HULL & FULL RACK';
    }

    this.sectorBanner = {
      title: `SECTOR ${sectorNum} CLEARED · ${medal} MEDAL`,
      subtitle: `ACC ${accuracyPct}% (+${accAwarded}) · OBJ +${(medalAwarded + primaryAwarded).toLocaleString()}${milestoneNote}`,
      medal,
    };
    this.sectorBannerTimer = 3.2;
    this.sound.playPickup();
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
    if (this.weaponsJamTimer > 0) {
      this.weaponsJamTimer = Math.max(0, this.weaponsJamTimer - dt);
    }
    if (this.friendlyWarnChirpCooldown > 0) {
      this.friendlyWarnChirpCooldown = Math.max(0, this.friendlyWarnChirpCooldown - dt);
    }
    if (this.sectorBannerTimer > 0) {
      this.sectorBannerTimer = Math.max(0, this.sectorBannerTimer - dt);
      if (this.sectorBannerTimer === 0) {
        this.sectorBanner = null;
      }
    }

    if (this.subtitleTimer > 0) {
      this.subtitleTimer = Math.max(0, this.subtitleTimer - dt);
      if (this.subtitleTimer === 0) {
        this.subtitleCue = null;
      }
    }

    // Generous 4.6s combo timer + 0.75s flashing Grace Tail before reset
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt / COMBO_GRACE_SECONDS);
      if (this.comboTimer === 0 && this.combo > 0) {
        this.comboGraceTailTimer = 0.75;
      }
    } else if (this.comboGraceTailTimer > 0) {
      this.comboGraceTailTimer = Math.max(0, this.comboGraceTailTimer - dt);
      if (this.comboGraceTailTimer === 0) {
        this.combo = 0;
        this.lastComboTierMult = 1.0;
      }
    }

    // Active Overdrive specialization timer
    if (this.activeOverdriveTimer > 0) {
      this.activeOverdriveTimer = Math.max(0, this.activeOverdriveTimer - dt);
      if (this.activeOverdriveTimer === 0) {
        this.activeOverdriveKind = null;
      }
    }

    // Akatsuki Fever countdown -> culminates in EMP Blast
    if (this.feverActive) {
      this.feverRemaining -= dt;
      this.flowCharge = Math.max(0, (this.feverRemaining / FEVER_DURATION_SECONDS) * 100);
      this.lastFlowChangeAt = this.elapsedSeconds;
      if (this.feverRemaining <= 0) {
        this.triggerFlowPulse(true);
      }
    }

    // 8-second Tactical Supply Drop mutation timer
    if (this.weaponMutation) {
      this.mutationTimer -= dt;
      if (this.mutationTimer <= 0) {
        this.weaponMutation = null;
        this.mutationTimer = 0;
        this.wingmanDrone.root.visible = false;
      }
    }

    if (this.empWaveProgress >= 0) {
      this.empWaveProgress += dt * 1.9;
      if (this.empWaveProgress >= 1) {
        this.empWaveProgress = -1;
        this.empWaveRing.visible = false;
      }
    }

    if (this.shieldTimer > 0) {
      this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    }
    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
    }

    // Bomb rack auto-rearm (boosted by Cluster Mk-82 mutation & Smart Fuse upgrade)
    const maxBombsRack = MAX_BOMBS_RACK + this.upgradeMods.extraBombSlots;
    const reloadSecs = BOMB_RELOAD_SECONDS * this.upgradeMods.bombReloadMult;
    this.bombDropCooldown = Math.max(0, this.bombDropCooldown - dt);
    this.bombBayPulse = Math.max(0, this.bombBayPulse - dt * 2.8);
    if (this.bombsReady < maxBombsRack) {
      const reloadRate = this.weaponMutation === 'cluster_mk82' ? 2.0 : 1.0;
      this.bombReloadTimer += dt * reloadRate;
      if (this.bombReloadTimer >= reloadSecs) {
        this.bombReloadTimer -= reloadSecs;
        this.bombsReady = Math.min(maxBombsRack, this.bombsReady + 1);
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

    // Check Mandatory Sector Primary Objective & Tactical Orbit Hold at Sector Gate
    const secObj = this.getCurrentSectorObjective();
    const sectorGateDistance = this.activeSectorNumber * SECTOR_LEN_3D - 6;
    const currentDist = Math.max(0, -this.cameraZ);

    if (!secObj.primaryDone && currentDist >= sectorGateDistance) {
      this.gateHolding = true;
      if (!this.gateHoldSubtitleSent) {
        this.gateHoldSubtitleSent = true;
        this.pushSubtitle(`HOLDING AT SECTOR GATE — ${secObj.primaryLabel.toUpperCase()}`, 2.6);
      }
    } else {
      this.gateHolding = false;
      this.gateHoldSubtitleSent = false;
      if (secObj.primaryDone && currentDist >= this.activeSectorNumber * SECTOR_LEN_3D) {
        const clearedSector = this.activeSectorNumber;
        this.evaluateCompletedSector(clearedSector);
        if (this.gameMode === 'sortie' && clearedSector >= BATTLEFIELD_CONFIG.TOTAL_SECTORS) {
          this.finishCurrentSortie('MISSION_COMPLETE');
          return;
        }
        this.activeSectorNumber++;
        this.currentPatternTitle = this.encounterDirector.planSector(
          this.activeSectorNumber,
          this.gameMode
        ).patternTitle;

        // Capped non-duplicate Upgrade Draft (Sectors 2 & 5 in Sortie; every 3rd in Endless)
        const shouldDraft =
          Boolean(this.callbacks.onUpgradeDraft) &&
          shouldOfferUpgradeDraft(clearedSector, this.gameMode);
        if (shouldDraft && this.callbacks.onUpgradeDraft) {
          const options = rollUpgradeDraftOptions(
            this.sortieSeed,
            clearedSector,
            this.selectedUpgrades
          );
          if (options.length > 0) {
            this.setPaused(true);
            this.emitHudSnapshot();
            this.callbacks.onUpgradeDraft(clearedSector, options);
            return;
          }
        }
      }
    }

    // 1. Dynamic Airspeed Scroll North (-Z) coupled to Dive Boost / Fever / Gate Hold
    const feverScrollBoost = this.feverActive ? 1.82 : 1.0;
    const holdFactor = this.gateHolding ? 0.0 : 1.0;
    const scrollDz = SCROLL_SPEED_3D * this.plane.speedMultiplier * feverScrollBoost * holdFactor * dt;
    this.cameraZ -= scrollDz;
    this.recycleCanyonChunks();

    // Check Holographic PB & Rival Lines fly-past dopamine popups
    if (!this.pbLinePassed && this.highScore > 600 && this.liveScore > this.highScore) {
      this.pbLinePassed = true;
      this.sound.playPickup();
      this.addCallout(this.plane.x, this.plane.y + 3.2, this.plane.z - 2, 'NEW PERSONAL BEST!', '#38BDF8', 1.35);
    }
    if (
      !this.rivalLinePassed &&
      this.rivalMarker &&
      this.rivalMarker.score > 400 &&
      this.liveScore > this.rivalMarker.score
    ) {
      this.rivalLinePassed = true;
      this.sound.playPickup();
      this.addCallout(
        this.plane.x,
        this.plane.y + 3.6,
        this.plane.z - 2,
        `PASSED ${this.rivalMarker.callsign}!`,
        '#FBBF24',
        1.35
      );
    }

    // Consistent Bounded Sector Streaming & Entity Pruning in BOTH Sortie & Endless modes!
    const maxStreamSector =
      this.gameMode === 'sortie'
        ? BATTLEFIELD_CONFIG.TOTAL_SECTORS
        : Math.max(this.activeSectorNumber, Math.floor(-this.cameraZ / SECTOR_LEN_3D) + 1) + 2;
    const neededSector = Math.min(
      maxStreamSector,
      Math.max(this.activeSectorNumber, Math.floor(-this.cameraZ / SECTOR_LEN_3D) + 1) + 1
    );
    if (this.generatedUpToSector < neededSector) {
      while (this.generatedUpToSector < neededSector) {
        this.spawnSector(this.generatedUpToSector + 1);
      }
      this.pruneOldEntities();
      this.syncStaticPropInstances();
    }

    // Rebuild 2D X/Z Spatial Hashes over active-range entities before AI & collision systems
    this.rebuildSpatialHashes();

    // 2. Update Aircraft, Wingman Drone, Soldiers, Tanks, Bunkers, Bosses & Chain Pops
    this.updateAircraft(dt, scrollDz);
    this.updateWingmanDrone(dt);
    this.updateSoldiers(dt);
    this.updateTanks(dt);
    this.updateBunkers(dt);
    this.updateBosses(dt);
    this.updatePendingChainPops(dt);

    // 3. Projectiles, Bombs, Pickups, Supply Pods & Visual Effects
    this.updateProjectiles(dt);
    if (!this.running) return;
    this.updateBombs(dt);
    this.updatePickups(dt);
    this.updateSupplyPods(dt);
    this.updateEffects(dt);

    // Record per-tick spatial & entity performance telemetry
    const sStats = this.soldierHash.getTickStats();
    const tStats = this.tankHash.getTickStats();
    const bStats = this.bunkerHash.getTickStats();
    this.perfTelemetry.spatialQueries = sStats.queries + tStats.queries + bStats.queries;
    this.perfTelemetry.spatialCandidates = sStats.candidates + tStats.candidates + bStats.candidates;
    this.perfTelemetry.activeProjectiles = this.projectiles.length;

    // 4. Sortie extraction line check (only once Sector 8 Boss is defeated!)
    if (
      this.gameMode === 'sortie' &&
      this.activeSectorNumber >= BATTLEFIELD_CONFIG.TOTAL_SECTORS &&
      secObj.primaryDone &&
      this.plane.z <= this.finishLineZ
    ) {
      this.evaluateCompletedSector(BATTLEFIELD_CONFIG.TOTAL_SECTORS);
      this.finishCurrentSortie('MISSION_COMPLETE');
      return;
    }

    // Note: In Endless Survival, aircraft destruction (damageAircraft) is the ONLY defeat condition!

    // 5. Sync throttled HUD snapshot (~20Hz)
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.05) {
      this.hudSyncTimer = 0;
      this.emitHudSnapshot();
    }
  }

  private applyCanyonChunk(mesh: THREE.Mesh, zCenter: number): void {
    const cached = this.terrainWorker.takeCached(zCenter);
    if (cached && applyGoTerrainChunkBuffer(mesh, zCenter, cached)) {
      return;
    }
    populateCanyonChunk(mesh, zCenter);
  }

  private recycleCanyonChunks(): void {
    for (let i = 0; i < this.canyonChunks.length; i++) {
      if (this.chunkCenters[i] - CHUNK_LENGTH / 2 > this.cameraZ + 55) {
        const minZ = Math.min(...this.chunkCenters);
        const nextZ = minZ - CHUNK_LENGTH;
        this.chunkCenters[i] = nextZ;
        this.applyCanyonChunk(this.canyonChunks[i], nextZ);
        this.terrainWorker.prefetch(nextZ - CHUNK_LENGTH);
      }
    }
  }

  private rebuildSpatialHashes(): void {
    const northBound = this.cameraZ - 82;
    const southBound = this.cameraZ + 32;

    this.soldierHash.clear();
    this.soldierHash.resetTickStats();
    this.tankHash.clear();
    this.tankHash.resetTickStats();
    this.bunkerHash.clear();
    this.bunkerHash.resetTickStats();
    this.depotHash.clear();
    this.depotHash.resetTickStats();

    let activeS = 0;
    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive || s.z < northBound || s.z > southBound) continue;
      this.soldierHash.insert(s, s.x, s.z, 1.2);
      activeS++;
    }

    let activeT = 0;
    for (let i = 0; i < this.tanks.length; i++) {
      const t = this.tanks[i];
      if (!t.alive || t.z < northBound || t.z > southBound) continue;
      this.tankHash.insert(t, t.x, t.z, t.elite ? 3.0 : 2.5);
      activeT++;
    }

    let activeB = 0;
    for (let i = 0; i < this.bunkers.length; i++) {
      const b = this.bunkers[i];
      if (!b.alive || b.z < northBound || b.z > southBound) continue;
      this.bunkerHash.insert(b, b.x, b.z, 4.2);
      activeB++;
    }

    for (let i = 0; i < this.fuelDepots.length; i++) {
      const d = this.fuelDepots[i];
      if (!d.alive || d.z < northBound || d.z > southBound) continue;
      this.depotHash.insert(d, d.x, d.z, 2.8);
    }

    this.perfTelemetry.activeSoldiers = activeS;
    this.perfTelemetry.activeTanks = activeT;
    this.perfTelemetry.activeBunkers = activeB;
  }

  private pruneOldEntities(): void {
    const cullZ = this.cameraZ + 52;
    // Prune off-screen soldiers consistently in BOTH modes while banking surviving allies safely!
    const keptSoldiers: Soldier3D[] = [];
    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive || s.z > cullZ) {
        if (s.alive && s.faction === 'friendly' && s.z > cullZ) {
          this.recycledSurvivingAllies++;
        }
      } else {
        keptSoldiers.push(s);
      }
    }
    this.soldiers = keptSoldiers;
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
      if (b.z > cullZ && !b.alive) {
        if (b.model) this.bunkerGroup.remove(b.model.root);
        if (b.wreck) this.bunkerGroup.remove(b.wreck);
      } else {
        keptBunkers.push(b);
      }
    }
    this.bunkers = keptBunkers;

    const keptDepots: FuelDepot3D[] = [];
    for (let i = 0; i < this.fuelDepots.length; i++) {
      const d = this.fuelDepots[i];
      if (d.z > cullZ || !d.alive) {
        if (d.model) this.depotGroup.remove(d.model.root);
      } else {
        keptDepots.push(d);
      }
    }
    this.fuelDepots = keptDepots;

    const keptPods: SupplyPod3D[] = [];
    for (let i = 0; i < this.supplyPods.length; i++) {
      const sp = this.supplyPods[i];
      if (sp.z > cullZ || !sp.alive) {
        if (sp.model) this.supplyGroup.remove(sp.model.root);
      } else {
        keptPods.push(sp);
      }
    }
    this.supplyPods = keptPods;
  }

  private updateAircraft(dt: number, scrollDz: number): void {
    const p = this.plane;
    p.z -= scrollDz;
    const minZ = this.cameraZ - 3.5;
    const maxZ = this.cameraZ + 16.5;

    this.focusActive = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speedScale = this.focusActive ? 0.48 : 1.0;
    const maxVx = 38 * speedScale;
    const maxVz = 26 * speedScale;

    let throttleInput = 0;

    if (p.controlMode === 'keyboard') {
      let ix = 0;
      let iz = 0;
      if (this.touchMoveActive) {
        ix = this.touchMoveX;
        iz = this.touchMoveZ;
      } else {
        if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) ix -= 1;
        if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) ix += 1;
        if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) iz -= 1;
        if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) iz += 1;
        if (ix !== 0 && iz !== 0) {
          ix *= 0.7071;
          iz *= 0.7071;
        }
      }
      throttleInput = -iz;

      const targetVx = ix * maxVx;
      const targetVz = iz * maxVz;
      p.vx = THREE.MathUtils.damp(p.vx, targetVx, 20, dt);
      p.vz = THREE.MathUtils.damp(p.vz, targetVz, 18, dt);
      p.x += p.vx * dt;
      p.z += p.vz * dt;
    } else {
      const targetZ = this.cameraZ + this.mouseTargetZOffset;
      const dx = this.mouseTargetX - p.x;
      const dz = targetZ - p.z;
      const desiredVx = THREE.MathUtils.clamp(
        dx * (this.focusActive ? 5.6 : 12.2),
        -maxVx * 1.15,
        maxVx * 1.15
      );
      const desiredVz = THREE.MathUtils.clamp(
        dz * (this.focusActive ? 5.0 : 10.0),
        -maxVz * 1.1,
        maxVz * 1.1
      );
      p.vx = THREE.MathUtils.damp(p.vx, desiredVx, 19, dt);
      p.vz = THREE.MathUtils.damp(p.vz, desiredVz, 18, dt);
      p.x += p.vx * dt;
      p.z += p.vz * dt;

      const relZNorm = (8.5 - this.mouseTargetZOffset) / 10;
      throttleInput = THREE.MathUtils.clamp(relZNorm, -1, 1);
    }

    p.x = THREE.MathUtils.clamp(p.x, -PLAY_LIMIT_X, PLAY_LIMIT_X);
    p.z = THREE.MathUtils.clamp(p.z, minZ, maxZ);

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

    const targetAlt =
      AIRCRAFT_BASE_ALTITUDE -
      (p.speedMultiplier - 1.0) * 4.8 +
      (this.evadeRollProgress >= 0 ? Math.sin(this.evadeRollProgress * Math.PI) * 1.4 : 0);
    p.y = THREE.MathUtils.damp(p.y, THREE.MathUtils.clamp(targetAlt, 9.2, 13.4), 7, dt);

    const targetPitch = THREE.MathUtils.clamp((1.0 - p.speedMultiplier) * 0.42 + p.vz * 0.005, -0.18, 0.16);
    p.pitchAngle = THREE.MathUtils.damp(p.pitchAngle, targetPitch, 10, dt);

    const targetBank = THREE.MathUtils.clamp(p.vx / (this.focusActive ? 54 : 35), -0.62, 0.62);
    p.bankAngle = THREE.MathUtils.damp(p.bankAngle, targetBank, 14, dt);
    p.aimAngle = p.bankAngle * (this.focusActive ? 0.3 : 0.62);

    // Wingtip cosmetic condensation ribbons
    if (
      (Math.abs(p.bankAngle) > 0.2 || p.throttleMode === 'BOOST' || this.feverActive || this.evadeRollProgress >= 0) &&
      Math.random() < (this.evadeRollProgress >= 0 || this.feverActive ? 0.95 : 0.62)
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
          color: this.feverActive
            ? 0xd8b4fe
            : this.evadeRollProgress >= 0
              ? 0xbae6fd
              : this.trailColorHex,
          kind: 'contrail',
        });
      });
    }

    // Twin J-35 afterburner supersonic embers
    const abSpawnChance =
      p.throttleMode === 'BOOST' || this.feverActive ? 0.92 : p.throttleMode === 'CRUISE' ? 0.42 : 0.12;
    if (Math.random() < abSpawnChance) {
      const cosAim = Math.cos(p.aimAngle);
      const sinAim = Math.sin(p.aimAngle);
      const cosBank = Math.cos(p.bankAngle);
      const sinBank = Math.sin(p.bankAngle);
      const exhaustZ = 4.65;
      const isBoost = p.throttleMode === 'BOOST' || this.feverActive;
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
          color: this.feverActive
            ? 0xc084fc
            : isBoost
              ? Math.random() < 0.42
                ? this.plumeBoostHex
                : this.plumeLightHex
              : this.plumeLightHex,
          kind: 'fire',
        });
      });
    }

    p.muzzleFlash = Math.max(0, p.muzzleFlash - dt * 18);
    p.recoil = Math.max(0, p.recoil - dt * 16);
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 5);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);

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

    // Ground aim point + pre-shot Allied safety check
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
      if (dx * dx + dz * dz < 4.4 * 4.4) {
        this.friendlyInSight = true;
        break;
      }
    }

    // 100% Local CCIP Parabolic Bomb Impact Point
    const forwardScroll = SCROLL_SPEED_3D * p.speedMultiplier;
    const bVx = p.vx * 0.42 + Math.sin(p.aimAngle) * 5.2;
    const bVy0 = -2.2 - Math.max(0, -p.pitchAngle) * 8;
    const bVz = -(forwardScroll * 2.15) + p.vz * 0.35 - 10.5;
    const dropHeight = Math.max(2, p.y - 0.65 - groundHeightAt(p.x, p.z - 16));
    const disc = bVy0 * bVy0 + 2 * BOMB_GRAVITY * dropHeight;
    const tImpact = (bVy0 + Math.sqrt(Math.max(0.01, disc))) / BOMB_GRAVITY;
    const ccipX = THREE.MathUtils.clamp(p.x + bVx * tImpact, -PLAY_LIMIT_X - 2, PLAY_LIMIT_X + 2);
    const ccipZ = p.z - 0.4 + bVz * tImpact;
    const ccipY = groundHeightAt(ccipX, ccipZ);
    this.ccipTargetWorld.set(ccipX, ccipY + 0.18, ccipZ);

    this.ccipLocked = false;
    this.ccipFriendlyDanger = false;
    const lockRadSq = (BOMB_BLAST_RADIUS + 2.4) * (BOMB_BLAST_RADIUS + 2.4);

    for (let i = 0; i < this.bosses.length; i++) {
      const bs = this.bosses[i];
      if (!bs.alive) continue;
      const dx = bs.x - ccipX;
      const dz = bs.z - ccipZ;
      if (dx * dx + dz * dz <= (BOMB_BLAST_RADIUS + 6.5) * (BOMB_BLAST_RADIUS + 6.5)) {
        this.ccipLocked = true;
        break;
      }
    }
    if (!this.ccipLocked) {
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

    // GAU-8 Cannon Heat Gauge (burst discipline without score penalties)
    const rapidActive = this.activeOverdriveKind === 'rapid' && this.activeOverdriveTimer > 0;
    const wantsFire = this.keys.has('Space') || this.mouseDown || this.touchFiring;
    const overdriveFactor = rapidActive ? 0.5 : this.overdriveTimer > 0 ? 0.68 : 1.0;

    if (this.cannonOverheated) {
      this.cannonOverheatTimer = Math.max(0, this.cannonOverheatTimer - dt);
      this.cannonHeat = Math.max(0, (this.cannonOverheatTimer / 1.2) * 100);
      if (this.cannonOverheatTimer === 0) {
        this.cannonOverheated = false;
        this.cannonHeat = 0;
      }
    } else if (!wantsFire || this.weaponsJamTimer > 0) {
      const coolSpeed = 28 * this.upgradeMods.heatCoolMult * (p.throttleMode === 'BOOST' ? 1.25 : 1.0);
      this.cannonHeat = Math.max(0, this.cannonHeat - coolSpeed * dt);
    }

    if (wantsFire && this.weaponsJamTimer <= 0 && !this.cannonOverheated && p.fireCooldown <= 0) {
      if (this.friendlyInSight && this.friendlyWarnChirpCooldown <= 0) {
        this.sound.playFriendlyWarning();
        this.friendlyWarnChirpCooldown = 0.35;
      }
      if (this.weaponMutation === 'twin_laser') {
        this.fireTwinLaserSalvo();
        p.fireCooldown = 0.095 * overdriveFactor;
      } else {
        this.fireGau8Round();
        p.fireCooldown = (this.focusActive ? 0.052 : 0.06) * overdriveFactor;
        if (!rapidActive) {
          this.cannonHeat = Math.min(100, this.cannonHeat + 1.55 * this.upgradeMods.heatBuildMult);
          if (this.cannonHeat >= 100) {
            this.cannonOverheated = true;
            this.cannonOverheatTimer = 1.2;
            this.sound.playFriendlyWarning();
            this.pushSubtitle('GAU-8 OVERHEATED — COOLING 1.2s', 1.4);
            this.addCallout(p.x, p.y + 2.1, p.z, 'CANNON OVERHEAT', '#F97316', 1.08);
          }
        }
      }
    }
  }

  private updateWingmanDrone(dt: number): void {
    const active = this.weaponMutation === 'wingman_drone';
    this.wingmanDrone.root.visible = active;
    if (!active) return;

    const p = this.plane;
    const orbitX = p.x + Math.cos(this.elapsedSeconds * 2.2) * 5.6;
    const orbitZ = p.z - 2.6 + Math.sin(this.elapsedSeconds * 2.2) * 1.8;
    const orbitY = p.y + 0.35;
    this.wingmanDrone.root.position.set(orbitX, orbitY, orbitZ);
    this.wingmanDrone.root.rotation.z = -Math.sin(this.elapsedSeconds * 2.2) * 0.25;
    this.wingmanDrone.thruster.scale.setScalar(0.85 + Math.sin(this.elapsedSeconds * 40) * 0.2);

    // Intercept nearby enemy danmaku orbs automatically!
    const kept: Projectile3D[] = [];
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      if (pr.kind === 'danmaku_orb') {
        const dx = pr.x - orbitX;
        const dz = pr.z - orbitZ;
        if (dx * dx + dz * dz < 4.5 * 4.5) {
          this.bulletsCanceled++;
          this.awardPoints(SCORING.BULLET_CANCEL, true);
          this.spawnSparks(pr.x, pr.y, pr.z);
          continue;
        }
      }
      kept.push(pr);
    }
    this.projectiles = kept;

    // Auto-strafe nearest visible enemy armor/bunker/boss
    this.wingmanFireCooldown -= dt;
    if (this.wingmanFireCooldown <= 0) {
      this.wingmanFireCooldown = 0.22;
      let tx = orbitX;
      let tz = orbitZ - 26;
      let found = false;

      const boss = this.bosses.find((b) => b.alive && b.z < orbitZ && b.z > this.cameraZ - 70);
      if (boss) {
        tx = boss.x;
        tz = boss.z;
        found = true;
      } else {
        const tank = this.tanks.find((t) => t.alive && t.z < orbitZ && t.z > this.cameraZ - 64);
        if (tank) {
          tx = tank.x;
          tz = tank.z;
          found = true;
        }
      }
      if (found) {
        const ty = groundHeightAt(tx, tz) + 1.2;
        const dx = tx - orbitX;
        const dy = ty - orbitY;
        const dz = tz - orbitZ;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        const speed = 110;
        this.projectiles.push({
          x: orbitX,
          y: orbitY,
          z: orbitZ - 1.2,
          vx: (dx / dist) * speed,
          vy: (dy / dist) * speed,
          vz: (dz / dist) * speed,
          kind: 'laser_bolt',
          damage: 2,
          life: 0,
          maxLife: (dist / speed) * 1.25,
        });
      }
    }
  }

  private fireTwinLaserSalvo(): void {
    const p = this.plane;
    const secStats = this.getOrCreateSectorStats(this.activeSectorNumber);
    ([-1.35, 1.35] as const).forEach((wingOff) => {
      const startX = p.x + wingOff * Math.cos(p.aimAngle) + Math.sin(p.aimAngle) * 3.8;
      const startY = p.y - 0.2;
      const startZ = p.z - Math.cos(p.aimAngle) * 3.8;
      const tx = this.aimPointWorld.x + wingOff * 0.45;
      const tz = this.aimPointWorld.z;
      const ty = groundHeightAt(tx, tz);
      const dx = tx - startX;
      const dy = ty - startY;
      const dz = tz - startZ;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      const speed = 128;

      this.projectiles.push({
        x: startX,
        y: startY,
        z: startZ,
        vx: (dx / dist) * speed,
        vy: (dy / dist) * speed,
        vz: (dz / dist) * speed,
        kind: 'laser_bolt',
        damage: 2.2,
        life: 0,
        maxLife: (dist / speed) * 1.3,
      });
      this.bulletsFired++;
      secStats.shotsFired++;
    });

    p.muzzleFlash = 1;
    p.recoil = 0.2;
    this.sound.playTwinLaser();
  }

  private fireGau8Round(): void {
    const p = this.plane;
    const secStats = this.getOrCreateSectorStats(this.activeSectorNumber);
    const startX = p.x + Math.sin(p.aimAngle) * 4.4;
    const startY = p.y - 0.25;
    const startZ = p.z - Math.cos(p.aimAngle) * 4.4;

    const spreadMag = (this.focusActive ? 0.24 : 0.96) * this.upgradeMods.spreadMult;
    const spreadX = (Math.random() - 0.5) * spreadMag;
    const spreadZ = (Math.random() - 0.5) * spreadMag;
    const tx = this.aimPointWorld.x + spreadX;
    const ty = groundHeightAt(tx, this.aimPointWorld.z + spreadZ);
    const tz = this.aimPointWorld.z + spreadZ;

    const dx = tx - startX;
    const dy = ty - startY;
    const dz = tz - startZ;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const speed = 102;

    this.projectiles.push({
      x: startX,
      y: startY,
      z: startZ,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      vz: (dz / dist) * speed,
      kind: 'gau8',
      damage: this.upgradeMods.cannonDamageMult * (this.overdriveTimer > 0 ? 1.25 : 1),
      life: 0,
      maxLife: (dist / speed) * 1.28,
    });

    this.bulletsFired++;
    secStats.shotsFired++;
    p.muzzleFlash = 1;
    p.recoil = 0.3;
    this.sound.playGau8Pulse(this.focusActive);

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
    const allyCooldownMult = 1 / this.upgradeMods.allyFireRateMult;

    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive) continue;
      if (s.z < northBound || s.z > southBound) continue;

      const isFriendly = s.faction === 'friendly';
      s.shootCooldown -= dt;

      // Local 2D Spatial Hash nearest-opponent lookup (replaces O(N^2) scan!)
      const candidates = this.soldierHash.queryRadius(s.x, s.z, 22, this.soldierQueryBuf);
      let best: Soldier3D | null = null;
      let bestDistSq = 22 * 22;
      for (let j = 0; j < candidates.length; j++) {
        const opp = candidates[j];
        if (!opp.alive || opp.faction === s.faction) continue;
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

        const ideal = isFriendly ? 9.5 : s.role === 'heavy' ? 11.5 : s.role === 'scout' ? 6.5 : 8.5;
        if (dist > ideal) {
          const baseSpd = isFriendly
            ? 2.8
            : s.role === 'scout'
              ? 3.6
              : s.role === 'heavy'
                ? 1.55
                : 2.35;
          // Flankers weave laterally toward center lanes to pressure predictable formations
          const flankBias = s.role === 'flanker' ? (s.x < 0 ? 1.4 : -1.4) : 0;
          s.vx = (dx / dist) * baseSpd + flankBias;
          s.vz = (dz / dist) * baseSpd;
          s.stridePhase += dt * (s.role === 'scout' ? 11 : 8.5);
        } else {
          s.vx *= 0.85;
          s.vz *= 0.85;
        }

        if (dist < 17.5 && s.shootCooldown <= 0 && this.projectiles.length < MAX_PROJECTILES) {
          const spread = (Math.random() - 0.5) * (s.role === 'heavy' ? 0.08 : 0.14);
          const angle = Math.atan2(dx, dz) + spread;
          const bSpd = s.role === 'heavy' ? 29 : 26;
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
          s.shootCooldown = isFriendly
            ? (0.85 + Math.random() * 0.65) * allyCooldownMult
            : s.role === 'heavy'
              ? 0.92 + Math.random() * 0.55
              : 1.15 + Math.random() * 0.85;
          this.sound.playSkirmishShot();
        }
      } else {
        if (isFriendly) {
          s.facing = 0;
          s.vx *= 0.9;
          s.vz = this.gateHolding ? -0.6 : -3.1;
          s.stridePhase += dt * 8;
        } else {
          s.facing = Math.PI;
          const flankDrift = s.role === 'flanker' ? (s.x < 0 ? 1.8 : -1.8) : 0;
          s.vx = s.role === 'flanker' ? flankDrift : s.vx * 0.9;
          s.vz = s.role === 'scout' ? 1.9 : s.role === 'heavy' ? 0.35 : 0.85;
          s.stridePhase += dt * (s.role === 'scout' ? 6.5 : 3.5);
        }
      }

      s.x = THREE.MathUtils.clamp(s.x + s.vx * dt, -PLAY_LIMIT_X + 1, PLAY_LIMIT_X - 1);
      s.z += s.vz * dt;
    }
  }

  private updateTanks(dt: number): void {
    const northBound = this.cameraZ - 76;
    const southBound = this.cameraZ + 26;
    const p = this.plane;

    for (let i = 0; i < this.tanks.length; i++) {
      const tank = this.tanks[i];
      // Active-range check BEFORE expensive terrain height or targeting work!
      if (tank.z < northBound || tank.z > southBound) continue;
      const gy = groundHeightAt(tank.x, tank.z);

      if (!tank.alive) {
        tank.smokeTimer -= dt;
        if (tank.smokeTimer <= 0 && this.particles.length < this.particleCap) {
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
        continue;
      }

      tank.hitFlash = Math.max(0, tank.hitFlash - dt * 8);
      tank.muzzleFlash = Math.max(0, tank.muzzleFlash - dt * 7);
      tank.shootCooldown -= dt;

      tank.x += tank.patrolDir * tank.patrolSpeed * dt;
      if (tank.x < -PLAY_LIMIT_X + 4) tank.patrolDir = 1;
      if (tank.x > PLAY_LIMIT_X - 4) tank.patrolDir = -1;

      if (tank.hp / tank.maxHp < 0.45) {
        tank.smokeTimer -= dt;
        if (tank.smokeTimer <= 0 && this.particles.length < this.particleCap) {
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

      const dxPlane = p.x - tank.x;
      const dzPlane = p.z - tank.z;
      const distPlaneSq = dxPlane * dxPlane + dzPlane * dzPlane;
      const canEngageAircraft =
        tank.z < p.z - 6 && tank.z > this.cameraZ - 58 && distPlaneSq < 56 * 56;

      // Local Spatial Hash friendly query (replaces scanning all soldiers!)
      const nearbySoldiers = this.soldierHash.queryRadius(tank.x, tank.z, 28, this.soldierQueryBuf);
      let nearestFriendly: Soldier3D | null = null;
      let bestDistSq = 28 * 28;
      for (let j = 0; j < nearbySoldiers.length; j++) {
        const s = nearbySoldiers[j];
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
        if (tank.role === 'armour_hunter' && nearestFriendly) {
          tank.targetType = 'friendly';
        } else if (tank.role === 'anti_air' && canEngageAircraft) {
          tank.targetType = 'aircraft';
        } else if (canEngageAircraft && (!nearestFriendly || tank.targetType === 'aircraft')) {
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
            const densityBoost = Math.min(3, Math.floor((this.activeSectorNumber - 1) / 3) + (tank.elite ? 1 : 0));

            if (tank.patternIndex === 0) {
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
                  colorHex: tank.elite ? 0xf59e0b : 0xff2e4c,
                });
              }
            } else if (tank.patternIndex === 1) {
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
            tank.shootCooldown = Math.max(1.15, 2.05 - densityBoost * 0.2) + Math.random() * 0.65;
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

    // Check if an active radar bunker is boosting nearby enemy AA cadence
    let radarBoost = false;
    for (let i = 0; i < this.bunkers.length; i++) {
      const bk = this.bunkers[i];
      if (bk.alive && bk.role === 'radar' && bk.z >= northBound && bk.z <= southBound) {
        radarBoost = true;
        break;
      }
    }

    for (let i = 0; i < this.bunkers.length; i++) {
      const b = this.bunkers[i];
      // Active-range check BEFORE terrain height lookup!
      if (b.z < northBound || b.z > southBound) continue;
      const gy = groundHeightAt(b.x, b.z);

      if (!b.alive) {
        b.smokeTimer -= dt;
        if (b.smokeTimer <= 0 && this.particles.length < this.particleCap) {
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
        continue;
      }

      b.hitFlash = Math.max(0, b.hitFlash - dt * 7);
      b.flakCooldown -= dt * (radarBoost ? 1.22 : 1.0);

      if (b.z < p.z - 8 && b.z > this.cameraZ - 58 && b.flakCooldown <= 0) {
        b.flakPhase += 0.38;
        const count = b.role === 'command' ? 10 : b.role === 'radar' ? 6 : 8;
        const speed = b.role === 'flak' ? 13.0 : 11.6;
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
            colorHex:
              b.role === 'radar'
                ? 0x38bdf8
                : k % 2 === 0
                  ? 0xf59e0b
                  : 0xfb923c,
          });
        }
        b.flakCooldown = (b.role === 'flak' ? 2.25 : 2.65) + Math.random() * 0.65;
        this.sound.playTankAntiAirShot();
      }
    }
  }

  private updateBosses(dt: number): void {
    const northBound = this.cameraZ - 76;
    const southBound = this.cameraZ + 22;
    const p = this.plane;

    for (let i = 0; i < this.bosses.length; i++) {
      const boss = this.bosses[i];
      if (!boss.alive) continue;
      if (boss.z < northBound || boss.z > southBound) continue;

      boss.hitFlash = Math.max(0, boss.hitFlash - dt * 6);
      // Heavy dreadnought slowly glides laterally across the canyon fortress line
      boss.x += boss.patrolDir * 2.4 * dt;
      if (boss.x > 11) boss.patrolDir = -1;
      if (boss.x < -11) boss.patrolDir = 1;

      const gy = groundHeightAt(boss.x, boss.z);
      if (boss.hp / boss.maxHp < 0.5) {
        boss.smokeTimer -= dt;
        if (boss.smokeTimer <= 0) {
          boss.smokeTimer = 0.14;
          this.particles.push({
            x: boss.x + (Math.random() - 0.5) * 6,
            y: gy + 3.8,
            z: boss.z + (Math.random() - 0.5) * 3,
            vx: 0.8,
            vy: 3.4,
            vz: 0.4,
            size: 1.0,
            endSize: 2.8,
            life: 0,
            maxLife: 1.1,
            color: 0x1e242b,
            kind: 'smoke',
          });
        }
      }

      boss.attackCooldown -= dt;
      if (boss.z < p.z - 10 && boss.z > this.cameraZ - 64 && boss.attackCooldown <= 0) {
        boss.spiralPhase += 0.46;
        const enraged = boss.hp < boss.maxHp * 0.45;
        const turrets = [-4.3, 4.3];

        if (boss.patternIdx === 0) {
          // Twin intersecting rotating flower rings from flanking flak turrets
          const count = enraged ? 12 : 10;
          turrets.forEach((txOff, tIdx) => {
            const phase = boss.spiralPhase * (tIdx === 0 ? 1 : -1);
            for (let k = 0; k < count; k++) {
              const ang = phase + (k / count) * Math.PI * 2;
              const spd = enraged ? 13.8 : 11.8;
              this.projectiles.push({
                x: boss.x + txOff,
                y: gy + 4.2,
                z: boss.z + 1.0,
                vx: Math.sin(ang) * spd,
                vy: 0,
                vz: Math.cos(ang) * spd,
                kind: 'danmaku_orb',
                life: 0,
                maxLife: 5.5,
                colorHex: tIdx === 0 ? 0xef4444 : 0xf59e0b,
              });
            }
          });
        } else {
          // Aimed 7-way crimson spear fan from central reactor + flanking arcs
          const baseAngle = Math.atan2(p.x - boss.x, p.z - boss.z);
          const half = enraged ? 4 : 3;
          for (let k = -half; k <= half; k++) {
            const ang = baseAngle + k * 0.16;
            const spd = 16.5 + (k === 0 ? 2.5 : 0);
            this.projectiles.push({
              x: boss.x,
              y: gy + 4.4,
              z: boss.z + 1.5,
              vx: Math.sin(ang) * spd,
              vy: 0,
              vz: Math.cos(ang) * spd,
              kind: 'danmaku_orb',
              life: 0,
              maxLife: 5.2,
              colorHex: k === 0 ? 0xfbbf24 : 0xf43f5e,
            });
          }
        }

        boss.patternIdx = (boss.patternIdx + 1) % 2;
        boss.attackCooldown = enraged ? 1.35 : 1.75;
        this.sound.playTankAntiAirShot();
      }
    }
  }

  private damageBoss(boss: Boss3D, dmg: number, byBomb: boolean): void {
    if (!boss.alive) return;
    boss.hp -= dmg;
    boss.hitFlash = 1;
    if (boss.hp <= 0) {
      this.destroyBoss(boss, byBomb);
    }
  }

  private destroyBoss(boss: Boss3D, byBomb: boolean): void {
    boss.alive = false;
    this.bossesDestroyed++;
    this.bumpCombo(10);
    this.addFlowCharge(45);
    const awarded = this.awardPoints(SCORING.BOSS_DESTROYED, true);
    this.logAction('boss', boss.sector);

    this.shakeMagnitude = Math.max(this.shakeMagnitude, this.reducedMotion ? 0.6 : 2.3);
    if (!this.reducedMotion) {
      this.hitStopTimer = Math.max(this.hitStopTimer, 0.055);
      this.fovPunch = -2.8;
    }
    if (!byBomb) this.sound.playBombDetonation(true);

    const gy = groundHeightAt(boss.x, boss.z);
    this.craters.push({ x: boss.x, z: boss.z, radius: 9.0 });
    this.addCallout(boss.x, gy + 6.5, boss.z, `+${awarded.toLocaleString()} BOSS DESTROYED!`, '#F59E0B', 1.45);

    // Clear all hostile projectiles on Boss kill (arcade catharsis!)
    this.projectiles = this.projectiles.filter((pr) => pr.kind !== 'danmaku_orb' && pr.kind !== 'tank_aa_shell');

    // Drop 4 distinct high-value pickups (Repair, Ordnance, Shield, Overdrive)
    const bossDrops: PickupKind[] = ['repair', 'ordnance', 'shield', 'overdrive'];
    [-3.2, -1.1, 1.1, 3.2].forEach((ox, idx) => {
      this.pickups.push({
        x: boss.x + ox,
        y: gy + 3.0,
        z: boss.z,
        kind: bossDrops[idx % bossDrops.length],
        life: 0,
        maxLife: 14,
      });
    });

    if (boss.model) {
      this.bossGroup.remove(boss.model.root);
      boss.model = null;
    }

    // Towering dreadnought fireball
    for (let i = 0; i < 65; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 18;
      const isSmoke = i > 34;
      this.particles.push({
        x: boss.x + (Math.random() - 0.5) * 6,
        y: gy + (isSmoke ? 2.5 : 1.5),
        z: boss.z + (Math.random() - 0.5) * 4,
        vx: Math.cos(a) * spd,
        vy: isSmoke ? 4 + Math.random() * 7 : 3 + Math.random() * 11,
        vz: Math.sin(a) * spd,
        size: isSmoke ? 1.6 : 1.2 + Math.random() * 0.9,
        endSize: isSmoke ? 4.8 : 0.4,
        life: 0,
        maxLife: isSmoke ? 1.5 : 0.75,
        color: isSmoke ? 0x1e242b : i % 3 === 0 ? 0xfef08a : i % 3 === 1 ? 0xf97316 : 0xdc2626,
        kind: isSmoke ? 'smoke' : 'fire',
      });
    }

    // If this was Sector 8 in Sortie mode, evaluate & finish after a crisp beat
    if (this.gameMode === 'sortie' && boss.sector >= BATTLEFIELD_CONFIG.TOTAL_SECTORS) {
      this.evaluateCompletedSector(BATTLEFIELD_CONFIG.TOTAL_SECTORS);
    }
  }

  private detonateFuelDepot(depot: FuelDepot3D, chainStep = 0): void {
    if (!depot.alive) return;
    depot.alive = false;
    if (depot.model) {
      this.depotGroup.remove(depot.model.root);
      depot.model = null;
    }
    this.executeChainPopExplosion(depot.x, depot.z, chainStep);
  }

  private executeChainPopExplosion(x: number, z: number, step: number): void {
    const gy = groundHeightAt(x, z);
    this.chainPops++;
    this.bumpCombo(3 + step);
    this.addFlowCharge(14);
    this.sound.playChainPop(step);
    this.logAction('chain', step + 1);

    const baseTable = [50, 100, 250, 500, 500];
    const basePts = baseTable[Math.min(step, baseTable.length - 1)];
    const awarded = this.awardPoints(basePts, true);
    const label = step === 0 ? `+${awarded} FUEL BLAST` : `CHAIN x${step + 1} · +${awarded}`;
    this.addCallout(x, gy + 3.6 + step * 0.4, z, label, step >= 2 ? '#FBBF24' : '#FB923C', 1.15 + step * 0.08);

    this.craters.push({ x, z, radius: 4.2 });
    this.shakeMagnitude = Math.max(this.shakeMagnitude, this.reducedMotion ? 0.35 : 1.1 + step * 0.22);

    // Expanding fiery orange ring
    const swGeo = new THREE.RingGeometry(0.75, 1.0, 28);
    swGeo.rotateX(-Math.PI / 2);
    const swMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const swMesh = new THREE.Mesh(swGeo, swMat);
    swMesh.position.set(x, gy + 0.3, z);
    this.shockwaveGroup.add(swMesh);
    this.bombShockwaves.push({ mesh: swMesh, progress: 0, maxRadius: 9.8 });

    // Damage nearby enemies, tanks, bunkers & schedule staggered 0.14s secondary Fuel Depot chains!
    const blastRadSq = 10.5 * 10.5;
    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive || s.faction !== 'enemy') continue;
      const dx = s.x - x;
      const dz = s.z - z;
      if (dx * dx + dz * dz <= blastRadSq) {
        s.alive = false;
        this.enemiesKilled++;
        this.awardPoints(SCORING.ENEMY_KILLED, true);
      }
    }

    for (let i = 0; i < this.tanks.length; i++) {
      const tk = this.tanks[i];
      if (!tk.alive) continue;
      const dx = tk.x - x;
      const dz = tk.z - z;
      if (dx * dx + dz * dz <= blastRadSq) {
        tk.hp -= 12;
        tk.hitFlash = 1;
        if (tk.hp <= 0) this.destroyTank(tk);
      }
    }

    for (let i = 0; i < this.bunkers.length; i++) {
      const bk = this.bunkers[i];
      if (!bk.alive) continue;
      const dx = bk.x - x;
      const dz = bk.z - z;
      if (dx * dx + dz * dz <= blastRadSq) {
        bk.hp -= 14;
        bk.hitFlash = 1;
        if (bk.hp <= 0) this.destroyBunker(bk, false);
      }
    }

    for (let i = 0; i < this.fuelDepots.length; i++) {
      const other = this.fuelDepots[i];
      if (!other.alive) continue;
      const dx = other.x - x;
      const dz = other.z - z;
      if (dx * dx + dz * dz <= 14.5 * 14.5) {
        this.pendingChains.push({
          x: other.x,
          z: other.z,
          delay: 0.14,
          step: step + 1,
          depotId: other.id,
        });
      }
    }

    // Fireball particles
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * 11;
      const isSmoke = i > 14;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 1.4,
        y: gy + 1.0,
        z: z + (Math.random() - 0.5) * 1.4,
        vx: Math.cos(a) * spd,
        vy: isSmoke ? 3.5 + Math.random() * 4 : 2.5 + Math.random() * 7,
        vz: Math.sin(a) * spd,
        size: isSmoke ? 0.9 : 0.8 + Math.random() * 0.5,
        endSize: isSmoke ? 2.8 : 0.3,
        life: 0,
        maxLife: isSmoke ? 0.95 : 0.48,
        color: isSmoke ? 0x20242a : i % 2 === 0 ? 0xfef08a : 0xf97316,
        kind: isSmoke ? 'smoke' : 'fire',
      });
    }
  }

  private updatePendingChainPops(dt: number): void {
    if (this.pendingChains.length === 0) return;
    const remaining: PendingChainPop[] = [];
    for (let i = 0; i < this.pendingChains.length; i++) {
      const ch = this.pendingChains[i];
      ch.delay -= dt;
      if (ch.delay <= 0) {
        if (ch.depotId !== undefined) {
          const depot = this.fuelDepots.find((d) => d.id === ch.depotId && d.alive);
          if (depot) {
            this.detonateFuelDepot(depot, ch.step);
          }
        } else {
          this.executeChainPopExplosion(ch.x, ch.z, ch.step);
        }
      } else {
        remaining.push(ch);
      }
    }
    this.pendingChains = remaining;
  }

  private updateSupplyPods(dt: number): void {
    const plane = this.plane;
    for (let i = 0; i < this.supplyPods.length; i++) {
      const pod = this.supplyPods[i];
      if (!pod.alive || !pod.model) continue;
      pod.life += dt;

      // Gently parachute down onto aircraft flight altitude
      pod.y = THREE.MathUtils.damp(pod.y, plane.y, 1.8, dt);
      pod.x += Math.sin(this.elapsedSeconds * 1.8 + pod.id) * 1.2 * dt;

      // Fever mode magnetizes Supply Pods across the canyon!
      const dx = plane.x - pod.x;
      const dz = plane.z - pod.z;
      const distSq = dx * dx + dz * dz;
      const pullRad = this.feverActive ? 42 : 12;
      if (distSq < pullRad * pullRad) {
        const dist = Math.sqrt(distSq) || 1;
        const spd = this.feverActive ? 34 : 16;
        pod.x += (dx / dist) * spd * dt;
        pod.z += (dz / dist) * spd * dt;
      }

      if (distSq < 3.6 * 3.6 && Math.abs(pod.y - plane.y) < 4.5) {
        this.collectSupplyPod(pod);
      }
    }
  }

  private collectSupplyPod(pod: SupplyPod3D): void {
    if (!pod.alive) return;
    pod.alive = false;
    if (pod.model) {
      this.supplyGroup.remove(pod.model.root);
      pod.model = null;
    }

    this.supplyDropsCollected++;
    this.weaponMutation = pod.mutation;
    this.mutationTimer = MUTATION_DURATION_SECONDS;
    if (pod.mutation === 'cluster_mk82') {
      this.bombsReady = MAX_BOMBS_RACK;
    }
    const pts = this.awardPoints(SCORING.SUPPLY_DROP_COLLECT, true);
    this.addFlowCharge(15);
    this.sound.playPickup();
    this.logAction('supply');

    const title =
      pod.mutation === 'cluster_mk82'
        ? 'CLUSTER MK-82 CARPET (8s)'
        : pod.mutation === 'twin_laser'
          ? 'TWIN LASER PODS (8s)'
          : 'ALLIED WINGMAN DRONE (8s)';
    this.addCallout(this.plane.x, this.plane.y + 2.6, this.plane.z, `${title} · +${pts}`, '#10B981', 1.28);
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
        this.detonateBomb(b.x, b.z, Boolean(b.isClusterMini));
      } else {
        kept.push(b);
      }
    }
    this.bombs = kept;
  }

  private detonateBomb(bx: number, bz: number, isClusterMini = false): void {
    const gy = groundHeightAt(bx, bz);
    const radius =
      (isClusterMini ? BOMB_BLAST_RADIUS * 0.8 : BOMB_BLAST_RADIUS) *
      this.upgradeMods.bombRadiusMult;
    this.craters.push({ x: bx, z: bz, radius: isClusterMini ? 3.2 : 4.8 });
    this.shakeMagnitude = Math.max(this.shakeMagnitude, this.reducedMotion ? 0.45 : isClusterMini ? 1.1 : 1.75);
    if (!this.reducedMotion && !isClusterMini) {
      this.fovPunch = -1.6;
    }

    const swGeo = new THREE.RingGeometry(0.75, 1.0, 32);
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
      maxRadius: radius * 1.45,
    });

    let bunkersDestroyedThisBomb = 0;
    let bunkersHit = 0;
    let tanksHit = 0;
    let bossesHit = 0;
    let enemiesHit = 0;
    let friendliesHit = 0;
    const radSq = radius * radius;

    // 0. Heavy strike against Command Fortress Boss
    for (let i = 0; i < this.bosses.length; i++) {
      const bs = this.bosses[i];
      if (!bs.alive) continue;
      const dx = bs.x - bx;
      const dz = bs.z - bz;
      if (dx * dx + dz * dz <= (radius + 6.5) * (radius + 6.5)) {
        bossesHit++;
        this.damageBoss(bs, isClusterMini ? 16 : 28, true);
      }
    }

    // 1. Fortified Command Bunkers (Spatial Hash query -> deduplicated single-hit!)
    const bunkerCandidates = this.bunkerHash.queryRadius(bx, bz, radius + 3.2, this.bunkerQueryBuf);
    for (let i = 0; i < bunkerCandidates.length; i++) {
      const bk = bunkerCandidates[i];
      if (!bk.alive) continue;
      const dx = bk.x - bx;
      const dz = bk.z - bz;
      if (dx * dx + dz * dz <= (radius + 2.8) * (radius + 2.8)) {
        bk.hp -= isClusterMini ? 16 : 26;
        bk.hitFlash = 1;
        bunkersHit++;
        if (bk.hp <= 0) {
          bunkersDestroyedThisBomb++;
          this.destroyBunker(bk, true);
        }
      }
    }
    if (bunkersDestroyedThisBomb >= 2) {
      this.doubleBunkerBombHits++;
    }

    // 2. Volatile Fuel Depots -> Chain-Reaction Pops (Spatial Hash query)
    const depotCandidates = this.depotHash.queryRadius(bx, bz, radius + 3.0, this.depotQueryBuf);
    for (let i = 0; i < depotCandidates.length; i++) {
      const dp = depotCandidates[i];
      if (!dp.alive) continue;
      const dx = dp.x - bx;
      const dz = dp.z - bz;
      if (dx * dx + dz * dz <= (radius + 2.5) * (radius + 2.5)) {
        this.detonateFuelDepot(dp, 0);
      }
    }

    // 3. Armored Tanks (Spatial Hash query)
    const tankCandidates = this.tankHash.queryRadius(bx, bz, radius + 2.4, this.tankQueryBuf);
    for (let i = 0; i < tankCandidates.length; i++) {
      const tk = tankCandidates[i];
      if (!tk.alive) continue;
      const dx = tk.x - bx;
      const dz = tk.z - bz;
      if (dx * dx + dz * dz <= (radius + 1.8) * (radius + 1.8)) {
        tk.hp -= isClusterMini ? 12 : 18;
        tk.hitFlash = 1;
        tanksHit++;
        if (tk.hp <= 0) {
          this.destroyTank(tk);
        }
      }
    }

    // 4. Infantry (Spatial Hash query)
    const soldierCandidates = this.soldierHash.queryRadius(bx, bz, radius + 1.0, this.soldierQueryBuf);
    for (let i = 0; i < soldierCandidates.length; i++) {
      const s = soldierCandidates[i];
      if (!s.alive) continue;
      const dx = s.x - bx;
      const dz = s.z - bz;
      if (dx * dx + dz * dz <= radSq) {
        s.alive = false;
        if (s.faction === 'enemy') {
          this.enemiesKilled++;
          this.awardPoints(SCORING.ENEMY_KILLED, true);
          enemiesHit++;
        } else {
          friendliesHit++;
        }
      }
    }

    // 5. Concussive blast clears nearby danmaku orbs
    const clearRadSq = (radius * 1.45) * (radius * 1.45);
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

    const isDirectHeavyStrike = bunkersHit > 0 || tanksHit > 0 || bossesHit > 0;
    if (isDirectHeavyStrike) {
      this.bombDirectHits++;
      this.bumpCombo(4 + enemiesHit);
      this.addFlowCharge(22);
      const pts = this.awardPoints(SCORING.BOMB_DIRECT_HIT, true);
      this.addCallout(
        bx,
        gy + 4.8,
        bz,
        bossesHit > 0
          ? `FORTRESS HIT · +${pts}`
          : bunkersHit > 0
            ? `DIRECT STRIKE · +${pts}`
            : `ARMOR SHATTER · +${pts}`,
        '#10B981',
        1.25
      );
    } else if (enemiesHit > 0) {
      this.bumpCombo(enemiesHit);
      this.addFlowCharge(Math.min(18, enemiesHit * 3));
      this.addCallout(bx, gy + 3.2, bz, `BLAST x${enemiesHit}`, '#F59E0B', 1.05);
    }

    if (friendliesHit > 0) {
      this.triggerFriendlyJam(bx, gy + 3.2, bz);
    }

    if (canceledOrbs > 0) {
      const cancelPts = this.awardPoints(canceledOrbs * SCORING.BULLET_CANCEL, true);
      this.addCallout(bx, gy + 3.8, bz - 2, `+${cancelPts} FLAK CLEAR`, '#38BDF8', 0.95);
    }

    this.sound.playBombDetonation(bunkersHit > 0 || bossesHit > 0);

    const partTotal = isClusterMini ? 22 : 40;
    for (let i = 0; i < partTotal; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 14;
      const isSmoke = i > partTotal * 0.5;
      const isDust = i > partTotal * 0.78;
      this.particles.push({
        x: bx + (Math.random() - 0.5) * 2.4,
        y: gy + (isSmoke ? 1.8 : 0.8),
        z: bz + (Math.random() - 0.5) * 2.4,
        vx: Math.cos(a) * spd * (isDust ? 1.25 : 0.85),
        vy: isDust
          ? 1.8 + Math.random() * 2.5
          : isSmoke
            ? 4.5 + Math.random() * 6.5
            : 3.5 + Math.random() * 9.5,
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
    this.bumpCombo(5);
    this.addFlowCharge(28);
    const pts = this.awardPoints(SCORING.BUNKER_DESTROYED, true);
    this.logAction('bunker', bunker.sector);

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
    this.addCallout(bunker.x, gy + 4.4, bunker.z, `+${pts} BUNKER BREACHED`, '#F59E0B', 1.32);

    const bunkerDrops: PickupKind[] =
      bunker.role === 'command'
        ? ['ordnance', 'shield']
        : bunker.role === 'radar'
          ? ['flow', 'overdrive']
          : ['repair', 'cache'];
    [-1.8, 1.8].forEach((ox, idx) => {
      this.pickups.push({
        x: bunker.x + ox,
        y: gy + 2.4,
        z: bunker.z,
        kind: bunkerDrops[idx % bunkerDrops.length],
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
    const secStats = this.getOrCreateSectorStats(this.activeSectorNumber);

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      const prevX = p.x;
      const prevZ = p.z;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.life += dt;

      let consumed = false;

      if (p.kind === 'gau8' || p.kind === 'laser_bolt') {
        const dmg = p.damage ?? 1;
        const groundY = groundHeightAt(p.x, p.z);

        // 0. Check Command Fortress Boss hits
        if (p.y <= groundY + 6.8) {
          for (let bsIdx = 0; bsIdx < this.bosses.length; bsIdx++) {
            const bs = this.bosses[bsIdx];
            if (!bs.alive) continue;
            if (Math.abs(p.x - bs.x) < 7.8 && Math.abs(p.z - bs.z) < 6.4) {
              consumed = true;
              this.shotsHit++;
              secStats.shotsHit++;
              this.spawnSparks(p.x, Math.max(p.y, groundY + 2.8), p.z);
              this.sound.playArmorHit();
              this.damageBoss(bs, dmg, false);
              break;
            }
          }
        }

        // 1. Check Fuel Depot hits (Spatial Hash broad-phase!)
        if (!consumed && p.y <= groundY + 3.0) {
          const depots = this.depotHash.querySegment(prevX, prevZ, p.x, p.z, 2.8, this.depotQueryBuf);
          for (let dIdx = 0; dIdx < depots.length; dIdx++) {
            const dp = depots[dIdx];
            if (!dp.alive) continue;
            if (Math.abs(p.x - dp.x) < 2.6 && Math.abs(p.z - dp.z) < 2.2) {
              dp.hp -= dmg;
              dp.hitFlash = 1;
              consumed = true;
              this.shotsHit++;
              secStats.shotsHit++;
              this.spawnSparks(p.x, Math.max(p.y, groundY + 1.2), p.z);
              if (dp.hp <= 0) {
                this.detonateFuelDepot(dp, 0);
              }
              break;
            }
          }
        }

        // 2. Check Fortified Command Bunkers (Spatial Hash broad-phase!)
        if (!consumed && p.y <= groundY + 4.2) {
          const bunkers = this.bunkerHash.querySegment(prevX, prevZ, p.x, p.z, 4.2, this.bunkerQueryBuf);
          for (let bIdx = 0; bIdx < bunkers.length; bIdx++) {
            const bk = bunkers[bIdx];
            if (!bk.alive) continue;
            if (Math.abs(p.x - bk.x) < 3.9 && Math.abs(p.z - bk.z) < 3.9) {
              bk.hp -= dmg;
              bk.hitFlash = 1;
              consumed = true;
              this.shotsHit++;
              secStats.shotsHit++;
              this.spawnSparks(p.x, Math.max(p.y, groundY + 1.8), p.z);
              this.sound.playArmorHit();
              if (bk.hp <= 0) {
                this.destroyBunker(bk, false);
              }
              break;
            }
          }
        }

        // 3. Check Armored Tanks (Spatial Hash broad-phase!)
        if (!consumed && p.y <= groundY + 3.2) {
          const tanks = this.tankHash.querySegment(prevX, prevZ, p.x, p.z, 3.0, this.tankQueryBuf);
          for (let t = 0; t < tanks.length; t++) {
            const tank = tanks[t];
            if (!tank.alive) continue;
            const hitPad = tank.elite ? 2.75 : 2.3;
            if (Math.abs(p.x - tank.x) < hitPad && Math.abs(p.z - tank.z) < hitPad + 0.3) {
              tank.hp -= dmg;
              tank.hitFlash = 1;
              consumed = true;
              this.shotsHit++;
              secStats.shotsHit++;
              this.spawnSparks(p.x, Math.max(p.y, groundY + 1.1), p.z);
              this.sound.playArmorHit();
              if (tank.hp <= 0) {
                this.destroyTank(tank);
              }
              break;
            }
          }
        }

        // 4. Check Soldiers (Spatial Hash broad-phase!)
        if (!consumed && p.y <= groundY + 1.8) {
          const soldiers = this.soldierHash.querySegment(prevX, prevZ, p.x, p.z, 1.8, this.soldierQueryBuf);
          for (let sIdx = 0; sIdx < soldiers.length; sIdx++) {
            const s = soldiers[sIdx];
            if (!s.alive) continue;
            const dx = p.x - s.x;
            const dz = p.z - s.z;
            if (dx * dx + dz * dz < 1.38 * 1.38) {
              s.hp -= dmg;
              consumed = p.kind !== 'laser_bolt'; // Twin Laser pierces infantry!
              if (s.hp <= 0) {
                s.alive = false;
                this.spawnSandBurst(s.x, groundY + 0.5, s.z, s.faction === 'friendly' ? 0x38bdf8 : 0xef4444);

                if (s.faction === 'enemy') {
                  this.enemiesKilled++;
                  this.shotsHit++;
                  secStats.shotsHit++;
                  this.bumpCombo(1);
                  this.addFlowCharge(2.8);
                  const pts = this.awardPoints(SCORING.ENEMY_KILLED, true);
                  const pan = THREE.MathUtils.clamp((s.x - this.plane.x) / 36, -0.65, 0.65);
                  this.sound.playKillChime(this.combo, pan);
                  this.addCallout(s.x, groundY + 1.8, s.z, `+${pts}`, '#FBBF24', 0.9);
                } else {
                  consumed = true;
                  this.triggerFriendlyJam(s.x, groundY + 1.6, s.z);
                }
              } else if (s.faction === 'enemy') {
                this.shotsHit++;
                secStats.shotsHit++;
                this.spawnSparks(s.x, groundY + 0.9, s.z);
              } else {
                consumed = true;
                this.triggerFriendlyJam(s.x, groundY + 1.6, s.z);
              }
              if (consumed) break;
            }
          }
        }

        if (!consumed && p.y <= groundY + 0.15) {
          this.spawnSandBurst(p.x, groundY + 0.25, p.z, 0xc7a972);
          consumed = true;
        }
      } else if (p.kind === 'friendly_rifle') {
        const enemies = this.soldierHash.querySegment(prevX, prevZ, p.x, p.z, 1.2, this.soldierQueryBuf);
        for (let sIdx = 0; sIdx < enemies.length; sIdx++) {
          const s = enemies[sIdx];
          if (!s.alive || s.faction !== 'enemy') continue;
          const dx = p.x - s.x;
          const dz = p.z - s.z;
          if (dx * dx + dz * dz < 0.85 * 0.85) {
            s.hp -= 1;
            consumed = true;
            if (s.hp <= 0) {
              s.alive = false;
              this.enemyByFriendly++;
              const pts = this.awardPoints(SCORING.ENEMY_BY_FRIENDLY, true);
              const gy = groundHeightAt(s.x, s.z);
              this.spawnSandBurst(s.x, gy + 0.5, s.z, 0x38bdf8);
              this.addCallout(s.x, gy + 1.8, s.z, `+${pts} ASSIST`, '#38BDF8', 0.92);
            }
            break;
          }
        }
      } else if (p.kind === 'enemy_rifle') {
        const friendlies = this.soldierHash.querySegment(prevX, prevZ, p.x, p.z, 1.2, this.soldierQueryBuf);
        for (let sIdx = 0; sIdx < friendlies.length; sIdx++) {
          const s = friendlies[sIdx];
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
          const friendlies = this.soldierHash.queryRadius(p.x, p.z, 2.0, this.soldierQueryBuf);
          for (let sIdx = 0; sIdx < friendlies.length; sIdx++) {
            const s = friendlies[sIdx];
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
        p.y = THREE.MathUtils.damp(p.y, this.plane.y, 11, dt);
        const plane = this.plane;
        const dx = p.x - plane.x;
        const dz = p.z - plane.z;
        const distSq = dx * dx + dz * dz;

        if (p.z > this.cameraZ + 28 || p.z < this.cameraZ - 90 || Math.abs(p.x) > PLAYABLE_HALF_WIDTH + 14) {
          consumed = true;
        } else if (Math.abs(p.y - plane.y) < 2.6) {
          if (plane.invulnTimer <= 0 && distSq < 0.96 * 0.96) {
            consumed = true;
            this.damageAircraft(15, p.x, p.y, p.z, 'Flak Bunker Barrage');
            if (!this.running) return;
          } else if (!p.grazed && distSq < 3.55 * 3.55) {
            p.grazed = true;
            this.triggerGraze(p.x, p.y, p.z);
          }
        }
      } else if (p.kind === 'tank_aa_shell') {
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
          this.damageAircraft(20, p.x, p.y, p.z, 'Anti-Air Tank Shell');
          if (!this.running) return;
        } else if (!p.grazed && Math.abs(dy) < 2.6 && horizSq < 3.55 * 3.55) {
          p.grazed = true;
          this.triggerGraze(p.x, p.y, p.z);
        } else if (p.life >= p.maxLife || p.y > plane.y + 4.5) {
          consumed = true;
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
    if (this.plane.throttleMode === 'BOOST') {
      this.diveBoostGrazes++;
    }
    this.bumpCombo(1);
    this.grazePulse = 1;
    this.addFlowCharge(9.5);
    const pts = this.awardPoints(SCORING.GRAZE_BONUS, true);

    const pan = THREE.MathUtils.clamp((gx - this.plane.x) / 14, -0.65, 0.65);
    this.sound.playGraze(this.combo, pan);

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
      const skimTag = this.plane.throttleMode === 'BOOST' ? ' SKIM' : '';
      this.addCallout(
        this.plane.x,
        this.plane.y + 1.9,
        this.plane.z - 1.2,
        `+${pts}${skimTag} GRAZE`,
        '#38BDF8',
        0.94
      );
    }
  }

  private updatePickups(dt: number): void {
    const plane = this.plane;
    const maxBombsRack = MAX_BOMBS_RACK + this.upgradeMods.extraBombSlots;
    const kept: PickupOrb3D[] = [];
    for (let i = 0; i < this.pickups.length; i++) {
      const orb = this.pickups[i];
      orb.life += dt;
      if (orb.life >= orb.maxLife || orb.z > this.cameraZ + 28) continue;

      orb.y = THREE.MathUtils.damp(orb.y, plane.y, 5.5, dt);

      const dx = plane.x - orb.x;
      const dz = plane.z - orb.z;
      const distSq = dx * dx + dz * dz;

      // Fever Mode magnetizes ALL pickups across the canyon; Magnetic Wingtips doubles base radius!
      const magnetRadius = this.feverActive ? 65 : 13 * this.upgradeMods.pickupMagnetMult;
      if (distSq < magnetRadius * magnetRadius) {
        const dist = Math.sqrt(distSq) || 1;
        const pullSpeed = this.feverActive ? 44 : 26;
        orb.x += (dx / dist) * pullSpeed * dt;
        orb.z += (dz / dist) * pullSpeed * dt;
      }

      if (distSq < 2.5 * 2.5 && Math.abs(orb.y - plane.y) < 3.8) {
        this.sound.playPickup();
        switch (orb.kind) {
          case 'repair': {
            const prevHp = plane.hp;
            plane.hp = Math.min(plane.maxHp, plane.hp + 25);
            const healed = plane.hp - prevHp;
            if (healed > 0) this.lastHullChangeAt = this.elapsedSeconds;
            this.addCallout(
              plane.x,
              plane.y + 2.2,
              plane.z,
              healed > 0 ? `+${healed} HULL REPAIR` : 'HULL FULL · +100',
              '#34D399',
              1.08
            );
            if (healed === 0) this.awardPoints(100, true);
            break;
          }
          case 'ordnance': {
            this.bombsReady = Math.min(maxBombsRack, this.bombsReady + 2);
            this.addCallout(plane.x, plane.y + 2.2, plane.z, '+2 MK-82 ORDNANCE', '#F59E0B', 1.08);
            break;
          }
          case 'flow': {
            this.addFlowCharge(35);
            this.addCallout(plane.x, plane.y + 2.2, plane.z, '+35% FLOW CHARGE', '#C084FC', 1.08);
            break;
          }
          case 'shield': {
            this.shieldTimer = Math.max(this.shieldTimer, 6.0);
            this.addCallout(plane.x, plane.y + 2.2, plane.z, 'AEGIS SHIELD (6s)', '#22D3EE', 1.15);
            break;
          }
          case 'overdrive': {
            this.overdriveTimer = Math.max(this.overdriveTimer, 5.0);
            this.addCallout(plane.x, plane.y + 2.2, plane.z, 'CANNON OVERDRIVE (5s)', '#F472B6', 1.15);
            break;
          }
          case 'cache':
          default: {
            this.bumpCombo(4);
            const pts = this.awardPoints(250, true);
            this.addCallout(plane.x, plane.y + 2.2, plane.z, `SCORE CACHE · +${pts}`, '#FDE047', 1.12);
            break;
          }
        }
        continue;
      }

      kept.push(orb);
    }
    this.pickups = kept;
  }

  private damageAircraft(
    amount: number,
    hx: number,
    hy: number,
    hz: number,
    sourceLabel = 'Hostile Flak Fire'
  ): void {
    const plane = this.plane;
    if (this.shieldTimer > 0) {
      // Aegis Energy Shield absorbs impact cleanly (Overdrive Shield stays up for full duration!)
      if (this.activeOverdriveKind !== 'shield') {
        this.shieldTimer = Math.max(0, this.shieldTimer - 2.2);
      }
      plane.invulnTimer = 0.55;
      this.spawnSparks(hx, hy, hz);
      this.sound.playArmorHit();
      this.addCallout(plane.x, plane.y + 2.2, plane.z, 'SHIELD ABSORBED!', '#22D3EE', 1.05);
      return;
    }
    this.lastDamageSource = sourceLabel;
    plane.hp = Math.max(0, plane.hp - amount);
    this.lastHullChangeAt = this.elapsedSeconds;
    plane.hitFlash = this.reduceFlashes ? 0.35 : 1;
    plane.invulnTimer = 0.85;
    // Taking hull damage does NOT break combo (only timer expiry or Friendly Fire breaks combo)
    this.friendlyFireFlash = Math.max(this.friendlyFireFlash, this.reduceFlashes ? 0.22 : 0.78);
    this.shakeMagnitude = Math.max(this.shakeMagnitude, this.reducedMotion ? 0.3 : 1.15);
    this.spawnSparks(hx, hy, hz);
    this.pushSubtitle(`HULL HIT (-${amount}) BY ${sourceLabel.toUpperCase()}`, 1.8);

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
    const secStats = this.getOrCreateSectorStats(tank.sector);
    secStats.tanksDestroyed++;
    this.bumpCombo(tank.elite ? 5 : 3);
    this.addFlowCharge(tank.elite ? 24 : 18);
    const pts = this.awardPoints(
      tank.elite ? SCORING.ELITE_TANK_DESTROYED : SCORING.TANK_DESTROYED,
      true
    );
    this.logAction('tank', tank.sector);

    this.shakeMagnitude = Math.max(this.shakeMagnitude, this.reducedMotion ? 0.35 : 1.3);
    this.sound.playExplosion('tank');

    const gy = groundHeightAt(tank.x, tank.z);
    this.craters.push({ x: tank.x, z: tank.z, radius: 3.2 });
    this.addCallout(
      tank.x,
      gy + 3.4,
      tank.z,
      tank.elite ? `+${pts} ELITE ARMOR!` : `+${pts} TANK`,
      '#F59E0B',
      tank.elite ? 1.32 : 1.2
    );

    const tankPickupKinds: PickupKind[] = ['repair', 'ordnance', 'flow', 'shield', 'overdrive', 'cache'];
    const tankPickupKind: PickupKind =
      this.plane.hp < this.plane.maxHp * 0.55
        ? 'repair'
        : tank.elite
          ? 'overdrive'
          : tankPickupKinds[tank.id % tankPickupKinds.length];
    this.pickups.push({
      x: tank.x,
      y: gy + 2.0,
      z: tank.z,
      kind: tankPickupKind,
      life: 0,
      maxLife: 11,
    });

    if (tank.model) {
      this.tankGroup.remove(tank.model.root);
      tank.model = null;
    }
    const wreck = this.assets.buildTankWreckModel();
    wreck.position.set(tank.x, gy, tank.z);
    wreck.rotation.y = tank.hullAngle;
    this.tankGroup.add(wreck);
    tank.wreck = wreck;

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
      maxLife: 1.08,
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
  // 3D SCENE SYNCHRONIZATION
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

    // 0. Smooth Akatsuki Twilight Violet Fever atmospheric blend
    const feverTarget = this.feverActive ? 1 : 0;
    this.feverBlend = THREE.MathUtils.damp(this.feverBlend, feverTarget, 4.5, dt);
    if (this.feverBlend > 0.002 || feverTarget === 1) {
      (this.scene.background as THREE.Color).copy(DAY_HAZE).lerp(FEVER_HAZE, this.feverBlend);
      (this.scene.fog as THREE.FogExp2).color.copy(this.scene.background as THREE.Color);
      this.keyLight.color.copy(DAY_KEY).lerp(FEVER_KEY, this.feverBlend);
      this.rimLight.color.copy(DAY_RIM).lerp(FEVER_RIM, this.feverBlend);
    }

    // 1. Camera Choreography
    this.camX = THREE.MathUtils.damp(this.camX, p.x * 0.24, 6.5, dt);
    this.fovPunch = THREE.MathUtils.damp(this.fovPunch, 0, 9, dt);
    const targetFov = 42 + (p.speedMultiplier - 1.0) * 9.5 + (this.feverActive ? 4.0 : 0) + this.fovPunch;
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

    this.keyLight.position.set(this.camX + 46, 52, this.cameraZ + 18);
    this.keyLightTarget.position.set(this.camX, 0, this.cameraZ - 12);
    this.dustMotes.position.set(
      this.camX + Math.sin(this.elapsedSeconds * 0.4) * 2.5,
      0,
      this.cameraZ - 12
    );

    // 2. Sync JF-35 Warthog Transform & Cosmetic Plumes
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

    for (let b = 0; b < this.warthog.wingBombs.length; b++) {
      this.warthog.wingBombs[b].visible = b < this.bombsReady;
    }
    for (let f = 0; f < this.warthog.turbineFans.length; f++) {
      this.warthog.turbineFans[f].rotation.y += dt * (20 + p.speedMultiplier * 10);
    }
    if (p.muzzleFlash > 0.05) {
      this.warthog.gatlingBarrels.rotation.z += dt * 38;
    }

    const thrustNorm = THREE.MathUtils.clamp(
      (p.speedMultiplier - 0.68) / 0.7 + (this.feverActive ? 0.35 : 0),
      0.24,
      1.75
    );
    const flicker =
      1 + Math.sin(this.elapsedSeconds * 62) * 0.08 + Math.cos(this.elapsedSeconds * 41) * 0.045;
    const outerLen = thrustNorm * 1.24 * flicker;
    const innerLen = thrustNorm * 1.14 * (2 - flicker * 0.95);
    const radialScale = 0.82 + thrustNorm * 0.28;
    for (let a = 0; a < this.warthog.afterburners.length; a++) {
      this.warthog.afterburners[a].scale.set(radialScale, radialScale, outerLen);
      this.warthog.afterburnerInner[a].scale.set(radialScale * 0.92, radialScale * 0.92, innerLen);
    }
    for (let d = 0; d < this.warthog.afterburnerDiamonds.length; d++) {
      const stage = d % 3;
      const diamond = this.warthog.afterburnerDiamonds[d];
      const wave = 1 + Math.sin(this.elapsedSeconds * 74 - stage * 1.85) * 0.14;
      const taper = (1 - stage * 0.22) * (0.68 + thrustNorm * 0.36) * wave;
      diamond.scale.set(taper, taper, taper * (0.85 + thrustNorm * 0.35));
      diamond.position.z = 4.82 + stage * (0.44 + thrustNorm * 0.32);
    }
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
      this.feverActive
        ? 0xc084fc
        : p.throttleMode === 'BOOST'
          ? this.plumeBoostHex
          : this.plumeLightHex
    );

    const targetBrakeAngle = p.throttleMode === 'BRAKE' ? 0.56 : 0;
    for (let af = 0; af < this.warthog.airbrakeFlaps.length; af++) {
      this.warthog.airbrakeFlaps[af].rotation.x = THREE.MathUtils.damp(
        this.warthog.airbrakeFlaps[af].rotation.x,
        targetBrakeAngle,
        12,
        dt
      );
    }
    (this.warthog.bombBayGlow.material as THREE.MeshBasicMaterial).opacity = this.bombBayPulse * 0.72;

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

    (this.warthog.hitOverlay.material as THREE.MeshBasicMaterial).opacity =
      p.hitFlash > 0.05 ? p.hitFlash * 0.45 : 0;

    const coreMat = this.warthog.coreMarker.material as THREE.MeshBasicMaterial;
    const grazeMat = this.warthog.grazeRing.material as THREE.MeshBasicMaterial;
    const corePulse = 1 + Math.sin(this.elapsedSeconds * 10) * 0.1;
    this.warthog.coreMarker.scale.setScalar((this.focusActive ? 1.25 : 0.85) * corePulse);
    coreMat.opacity = this.focusActive ? 0.95 : 0.35 + this.grazePulse * 0.5;
    coreMat.color.setHex(this.feverActive ? 0xd8b4fe : this.focusActive ? 0x38bdf8 : 0xfffbeb);

    this.warthog.grazeRing.rotation.z += dt * (this.focusActive || this.feverActive ? 2.2 : 0.6);
    grazeMat.opacity = Math.min(0.85, (this.focusActive || this.feverActive ? 0.48 : 0.13) + this.grazePulse * 0.6);
    grazeMat.color.setHex(this.feverActive ? 0xc084fc : 0x38bdf8);

    if (this.empWaveProgress >= 0) {
      const r = 2 + this.empWaveProgress * 58;
      this.empWaveRing.scale.set(r, 1, r);
      (this.empWaveRing.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0,
        (1 - this.empWaveProgress) * (this.reduceFlashes ? 0.45 : 0.88)
      );
    }

    // Physical glowing extraction/sector hold barrier across canyon when primary target is alive
    this.extractionBarrierMesh.visible = this.gateHolding;
    if (this.gateHolding) {
      const bz = this.cameraZ - 26;
      const by = groundHeightAt(0, bz) + 2.4;
      this.extractionBarrierMesh.position.set(0, by, bz);
      const pulse = this.reduceFlashes ? 0.42 : 0.35 + Math.sin(this.elapsedSeconds * 7) * 0.16;
      (this.extractionBarrierMesh.material as THREE.MeshBasicMaterial).opacity = pulse;
    }

    // 3. Gun-Sight & CCIP Visuals
    const linePos = this.aimLine.geometry.attributes.position as THREE.BufferAttribute;
    linePos.setXYZ(0, p.x + Math.sin(p.aimAngle) * 4.5, p.y - 0.3, p.z - Math.cos(p.aimAngle) * 4.5);
    linePos.setXYZ(1, this.aimPointWorld.x, this.aimPointWorld.y, this.aimPointWorld.z);
    linePos.needsUpdate = true;

    this.aimReticle.position.copy(this.aimPointWorld);
    if (this.weaponsJamTimer > 0 || this.friendlyInSight) {
      this.aimLineMat.color.setHex(0xef4444);
      this.aimLineMat.opacity = 0.78;
      this.aimReticleMat.color.setHex(0xef4444);
    } else if (this.weaponMutation === 'twin_laser') {
      this.aimLineMat.color.setHex(0x38bdf8);
      this.aimLineMat.opacity = 0.55;
      this.aimReticleMat.color.setHex(0x38bdf8);
    } else {
      this.aimLineMat.color.setHex(0x1e293b);
      this.aimLineMat.opacity = 0.36;
      this.aimReticleMat.color.setHex(0xf59e0b);
    }

    const hasBombs = this.bombsReady > 0 && this.weaponsJamTimer <= 0;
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

    // 4. Sync Active Tanks, Bunkers, Fuel Depots, Supply Pods & Bosses
    for (let i = 0; i < this.tanks.length; i++) {
      const t = this.tanks[i];
      if (!t.alive || !t.model) continue;
      const gy = groundHeightAt(t.x, t.z);
      t.model.root.position.set(t.x, gy, t.z);
      t.model.turret.rotation.y = t.turretAngle - t.hullAngle;

      const charging = t.aaChargeTimer > 0.05;
      t.model.laserLine.visible = charging;
      t.model.chargeGlow.visible = charging;
      if (charging) t.model.chargeGlow.scale.setScalar(0.6 + t.aaChargeTimer * 1.1);

      t.model.muzzleFlash.visible = t.muzzleFlash > 0.1;
      if (t.muzzleFlash > 0.1) t.model.muzzleFlash.scale.setScalar(0.7 + t.muzzleFlash * 0.8);

      (t.model.hitFlashMesh.material as THREE.MeshBasicMaterial).opacity =
        t.hitFlash > 0.08 ? t.hitFlash * 0.42 : 0;

      const ratio = Math.max(0.01, t.hp / t.maxHp);
      t.model.hpBarFill.scale.x = ratio;
      t.model.hpBarFill.position.x = -(1 - ratio) * 1.5;
      (t.model.hpBarFill.material as THREE.MeshBasicMaterial).color.setHex(
        t.elite ? 0xf59e0b : ratio > 0.5 ? 0xef4444 : 0xf59e0b
      );
    }

    for (let i = 0; i < this.bunkers.length; i++) {
      const b = this.bunkers[i];
      if (!b.alive || !b.model) continue;
      b.model.radarDish.rotation.y += dt * 1.65;
      b.model.beaconRing.rotation.z -= dt * 0.65;
      (b.model.hitFlashMesh.material as THREE.MeshBasicMaterial).opacity =
        b.hitFlash > 0.08 ? b.hitFlash * 0.48 : 0;

      const ratio = Math.max(0.01, b.hp / b.maxHp);
      b.model.hpBarFill.scale.x = ratio;
      b.model.hpBarFill.position.x = -(1 - ratio) * 2.25;
      (b.model.hpBarFill.material as THREE.MeshBasicMaterial).color.setHex(
        ratio > 0.5 ? 0xf59e0b : 0xef4444
      );
    }

    for (let i = 0; i < this.fuelDepots.length; i++) {
      const d = this.fuelDepots[i];
      if (!d.alive || !d.model) continue;
      d.hitFlash = Math.max(0, d.hitFlash - dt * 8);
      d.model.coreGlow.rotation.y += dt * 2.8;
      d.model.coreGlow.scale.setScalar(0.9 + Math.sin(this.elapsedSeconds * 7 + i) * 0.16);
      d.model.beaconRing.rotation.z += dt * 1.1;
      (d.model.hitFlashMesh.material as THREE.MeshBasicMaterial).opacity =
        d.hitFlash > 0.05 ? d.hitFlash * 0.5 : 0;
    }

    for (let i = 0; i < this.supplyPods.length; i++) {
      const sp = this.supplyPods[i];
      if (!sp.alive || !sp.model) continue;
      sp.model.root.position.set(sp.x, sp.y, sp.z);
      sp.model.crate.rotation.y += dt * 1.8;
      sp.model.beaconRing.rotation.z -= dt * 1.5;
      sp.model.parachute.rotation.z = Math.sin(this.elapsedSeconds * 2.5 + sp.id) * 0.14;
    }

    for (let i = 0; i < this.bosses.length; i++) {
      const bs = this.bosses[i];
      if (!bs.alive || !bs.model) continue;
      const gy = groundHeightAt(bs.x, bs.z);
      bs.model.root.position.set(bs.x, gy, bs.z);
      bs.model.reactorCore.rotation.y += dt * 2.4;
      bs.model.reactorCore.rotation.x += dt * 1.2;
      bs.model.radarDish.rotation.y += dt * 2.0;
      bs.model.shieldRing.rotation.z -= dt * 0.85;
      const aimToPlane = Math.atan2(p.x - bs.x, p.z - bs.z);
      bs.model.turretLeft.rotation.y = aimToPlane;
      bs.model.turretRight.rotation.y = aimToPlane;
      (bs.model.hitFlashMesh.material as THREE.MeshBasicMaterial).opacity =
        bs.hitFlash > 0.05 ? bs.hitFlash * 0.48 : 0;
      const ratio = Math.max(0.01, bs.hp / bs.maxHp);
      bs.model.hpBarFill.scale.x = ratio;
      bs.model.hpBarFill.position.x = -(1 - ratio) * 4.6;
    }

    // 5. Instanced Soldiers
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

    // 6. Craters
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

    // 7. Projectiles
    let gIdx = 0;
    let lIdx = 0;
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
      } else if (pr.kind === 'laser_bolt' && lIdx < MAX_PROJECTILES) {
        this.projLaserInst.setMatrixAt(lIdx++, _dummy.matrix);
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
    this.projLaserInst.count = lIdx;
    this.projFriendlyInst.count = frIdx;
    this.projEnemyInst.count = erIdx;
    this.projTankInst.count = tsIdx;
    this.projAAInst.count = aaIdx;
    this.projDanmakuCoreInst.count = dmIdx;
    this.projDanmakuHaloInst.count = dmIdx;
    this.projGau8Inst.instanceMatrix.needsUpdate = true;
    this.projLaserInst.instanceMatrix.needsUpdate = true;
    this.projFriendlyInst.instanceMatrix.needsUpdate = true;
    this.projEnemyInst.instanceMatrix.needsUpdate = true;
    this.projTankInst.instanceMatrix.needsUpdate = true;
    this.projAAInst.instanceMatrix.needsUpdate = true;
    this.projDanmakuCoreInst.instanceMatrix.needsUpdate = true;
    this.projDanmakuHaloInst.instanceMatrix.needsUpdate = true;
    if (this.projDanmakuHaloInst.instanceColor) this.projDanmakuHaloInst.instanceColor.needsUpdate = true;

    // 7b. Distinct Color-Coded Pickups
    let pkIdx = 0;
    for (let i = 0; i < this.pickups.length && pkIdx < MAX_PICKUPS; i++) {
      const pk = this.pickups[i];
      _dummy.position.set(pk.x, pk.y, pk.z);
      _dummy.rotation.set(this.elapsedSeconds * 2.2, this.elapsedSeconds * 3.1, 0);
      _dummy.scale.setScalar(1 + Math.sin(this.elapsedSeconds * 8 + i) * 0.12);
      _dummy.updateMatrix();
      this.pickupCoreInst.setMatrixAt(pkIdx, _dummy.matrix);
      this.pickupHaloInst.setMatrixAt(pkIdx, _dummy.matrix);
      const pkHex =
        pk.kind === 'repair'
          ? 0x34d399
          : pk.kind === 'ordnance'
            ? 0xf59e0b
            : pk.kind === 'flow'
              ? 0xc084fc
              : pk.kind === 'shield'
                ? 0x22d3ee
                : pk.kind === 'overdrive'
                  ? 0xf472b6
                  : 0xfde047;
      _color.setHex(pkHex);
      this.pickupCoreInst.setColorAt(pkIdx, _color);
      this.pickupHaloInst.setColorAt(pkIdx, _color);
      pkIdx++;
    }
    this.pickupCoreInst.count = pkIdx;
    this.pickupHaloInst.count = pkIdx;
    this.pickupCoreInst.instanceMatrix.needsUpdate = true;
    this.pickupHaloInst.instanceMatrix.needsUpdate = true;
    if (this.pickupCoreInst.instanceColor) this.pickupCoreInst.instanceColor.needsUpdate = true;
    if (this.pickupHaloInst.instanceColor) this.pickupHaloInst.instanceColor.needsUpdate = true;

    // 7c. Falling Bombs
    let bIdx = 0;
    for (let i = 0; i < this.bombs.length && bIdx < MAX_BOMBS_ACTIVE; i++) {
      const bm = this.bombs[i];
      _dummy.position.set(bm.x, bm.y, bm.z);
      _vec3.set(bm.vx, bm.vy, bm.vz).normalize();
      _vec3B.set(0, 0, -1);
      _quat.setFromUnitVectors(_vec3B, _vec3);
      _dummy.quaternion.copy(_quat);
      _dummy.scale.setScalar(bm.isClusterMini ? 0.78 : 1.15);
      _dummy.updateMatrix();
      this.bombInst.setMatrixAt(bIdx++, _dummy.matrix);
    }
    this.bombInst.count = bIdx;
    this.bombInst.instanceMatrix.needsUpdate = true;

    // 8. Particles (bounded by active graphics quality tier cap!)
    let pCount = 0;
    const maxParticlesNow = Math.min(MAX_PARTICLES, this.particleCap);
    for (let i = 0; i < this.particles.length && pCount < maxParticlesNow; i++) {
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

  private computeEdgeChevrons(rectW: number, rectH: number): EdgeChevron[] {
    const chevrons: EdgeChevron[] = [];
    const pushIfEdge = (
      id: string,
      wx: number,
      wy: number,
      wz: number,
      kind: EdgeChevron['kind'],
      label: string
    ) => {
      if (chevrons.length >= 4) return;
      const pos = this.projectToScreen(wx, wy, wz);
      if (!pos) return;
      const pad = 42;
      if (pos.x < pad) {
        chevrons.push({
          id,
          side: 'left',
          posPct: THREE.MathUtils.clamp((pos.y / Math.max(1, rectH)) * 100, 14, 86),
          kind,
          label,
        });
      } else if (pos.x > rectW - pad) {
        chevrons.push({
          id,
          side: 'right',
          posPct: THREE.MathUtils.clamp((pos.y / Math.max(1, rectH)) * 100, 14, 86),
          kind,
          label,
        });
      } else if (pos.y < 52) {
        chevrons.push({
          id,
          side: 'top',
          posPct: THREE.MathUtils.clamp((pos.x / Math.max(1, rectW)) * 100, 14, 86),
          kind,
          label,
        });
      }
    };

    // 1. Active Boss ahead
    for (let i = 0; i < this.bosses.length; i++) {
      const b = this.bosses[i];
      if (b.alive && b.z < this.cameraZ + 10 && b.z > this.cameraZ - 90) {
        pushIfEdge(`boss-${b.id}`, b.x, 4, b.z, 'boss', 'BOSS');
      }
    }
    // 2. Incoming Supply Drop Pod
    for (let i = 0; i < this.supplyPods.length; i++) {
      const sp = this.supplyPods[i];
      if (sp.alive && sp.z < this.cameraZ + 12 && sp.z > this.cameraZ - 75) {
        pushIfEdge(`pod-${sp.id}`, sp.x, sp.y, sp.z, 'supply_drop', 'SUPPLY');
      }
    }
    // 3. Tank charging AA Flak Lock
    for (let i = 0; i < this.tanks.length; i++) {
      const t = this.tanks[i];
      if (t.alive && t.aaChargeTimer > 0.15) {
        pushIfEdge(`flak-${t.id}`, t.x, 2, t.z, 'flak_lock', 'FLAK');
      }
    }

    return chevrons;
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
    const distanceMeters = Math.round(distance * 10);
    const currentSector =
      this.gameMode === 'sortie'
        ? Math.min(BATTLEFIELD_CONFIG.TOTAL_SECTORS, this.activeSectorNumber)
        : this.activeSectorNumber;
    const sectorProgress =
      this.gameMode === 'sortie'
        ? Math.min(1, distance / (totalLength + 18))
        : (distance % SECTOR_LEN_3D) / SECTOR_LEN_3D;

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

    const aircraftScreenPos = this.projectToScreen(this.plane.x, this.plane.y, this.plane.z);
    const ccipScreenPos =
      this.bombsReady > 0 || this.weaponsJamTimer > 0
        ? this.projectToScreen(this.ccipTargetWorld.x, this.ccipTargetWorld.y + 0.4, this.ccipTargetWorld.z)
        : null;

    let holdFireScreenPos: { x: number; y: number } | null = null;
    let holdFireReason: string | null = null;
    if (this.weaponsJamTimer > 0) {
      holdFireScreenPos = this.projectToScreen(this.aimPointWorld.x, this.aimPointWorld.y + 1.4, this.aimPointWorld.z);
      holdFireReason = `WEAPONS JAM · ${this.weaponsJamTimer.toFixed(1)}s`;
    } else if (this.friendlyInSight) {
      holdFireScreenPos = this.projectToScreen(this.aimPointWorld.x, this.aimPointWorld.y + 1.4, this.aimPointWorld.z);
      holdFireReason = 'HOLD FIRE · ALLIES';
    } else if (this.ccipFriendlyDanger && this.bombsReady > 0) {
      holdFireScreenPos = ccipScreenPos;
      holdFireReason = 'DANGER CLOSE · ALLIES';
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    const edgeChevrons = this.computeEdgeChevrons(rect.width || window.innerWidth, rect.height || window.innerHeight);
    const comboTier = getComboTier(this.combo);
    const liveScoreRounded = Math.max(0, Math.round(this.liveScore));

    const ghostPaceDelta =
      this.highScore > 200
        ? this.gameMode === 'sortie'
          ? Math.round(liveScoreRounded - this.highScore * Math.max(0.05, sectorProgress))
          : Math.round(
              liveScoreRounded -
                this.highScore * Math.min(1.5, distanceMeters / Math.max(120, this.bestEndlessDistance || 2400))
            )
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
      comboInGraceTail: this.comboGraceTailTimer > 0,
      comboMultiplier: comboTier.multiplier,
      comboTitle: comboTier.title,
      nextComboThreshold: comboTier.nextThreshold,
      comboProgressToNext: comboTier.progressToNext,
      cannonHeat: Math.round(this.cannonHeat),
      cannonOverheated: this.cannonOverheated,
      canyonSkimActive: this.plane.throttleMode === 'BOOST',
      baseMultiplier: this.baseMultiplier,
      flowCharge: Math.round(this.flowCharge),
      feverActive: this.feverActive,
      feverRemaining: this.feverRemaining,
      feverDuration: FEVER_DURATION_SECONDS,
      overdriveChoiceActive: this.overdriveChoiceActive,
      overdriveChoiceTimer: this.overdriveChoiceTimer,
      activeOverdriveKind: this.activeOverdriveKind,
      activeOverdriveTimer: this.activeOverdriveTimer,
      focusActive: this.focusActive,
      weaponsJamTimer: this.weaponsJamTimer,
      bombsReady: this.bombsReady,
      maxBombs: MAX_BOMBS_RACK + this.upgradeMods.extraBombSlots,
      bombReloadProgress:
        this.bombsReady >= MAX_BOMBS_RACK + this.upgradeMods.extraBombSlots
          ? 1
          : Math.min(1, this.bombReloadTimer / (BOMB_RELOAD_SECONDS * this.upgradeMods.bombReloadMult)),
      ccipLocked: this.ccipLocked,
      ccipFriendlyDanger: this.ccipFriendlyDanger,
      weaponMutation: this.weaponMutation,
      mutationTimer: this.mutationTimer,
      mutationDuration: MUTATION_DURATION_SECONDS,
      airspeedKnots: Math.round(285 * this.plane.speedMultiplier * (this.feverActive ? 1.45 : 1)),
      altitudeFt: Math.round(this.plane.y * 45),
      throttleMode: this.plane.throttleMode,
      evadeReady: this.evadeCooldown <= 0,
      evadeProgress:
        this.evadeCooldown <= 0
          ? 1
          : Math.max(
              0,
              1 - this.evadeCooldown / (EVADE_COOLDOWN_SECONDS * this.upgradeMods.evadeCooldownMult)
            ),
      liveScore: liveScoreRounded,
      highScore: Math.max(this.highScore, liveScoreRounded),
      ghostPaceDelta,
      currentSector,
      totalSectors: BATTLEFIELD_CONFIG.TOTAL_SECTORS,
      sectorProgress,
      distanceMeters,
      bestEndlessDistance: Math.max(this.bestEndlessDistance, distanceMeters),
      bestEndlessSector: Math.max(this.bestEndlessSector, currentSector),
      friendlyFireFlash: this.friendlyFireFlash,
      aircraftHp: this.plane.hp,
      aircraftMaxHp: this.plane.maxHp,
      hullChangedRecently: this.elapsedSeconds - this.lastHullChangeAt < 2.6 || this.plane.hp < 75,
      flowChangedRecently: this.elapsedSeconds - this.lastFlowChangeAt < 2.2 || this.feverActive || this.flowCharge >= 80,
      aircraftScreenPos,
      ccipScreenPos,
      holdFireScreenPos,
      holdFireReason,
      edgeChevrons,
      callouts: projectedCallouts,
      sectorObjective: this.getCurrentSectorObjective(),
      sectorBanner: this.sectorBanner,
      subtitleCue: this.subtitleCue,
      activeDirectives: this.activeDirectives,
      encounterPatternTitle: this.currentPatternTitle,
      shieldTimer: this.shieldTimer,
      overdriveTimer: this.overdriveTimer,
      selectedUpgrades: [...this.selectedUpgrades],
      perfTelemetry: { ...this.perfTelemetry },
      qualityAutoDowngraded: this.qualityAutoDowngraded,
      isDailySortie: this.isDailySortie,
      gameMode: this.gameMode,
    });
  }
}
