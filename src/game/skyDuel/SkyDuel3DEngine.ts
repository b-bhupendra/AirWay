import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from '../audio';
import { Shared3DAssets, WarthogModel } from '../models3d';
import { GameSettings } from '../types';
import {
  loadSkyDuelBestSplashes,
  saveSkyDuelBestSplashes,
  SkyDuelCameraMode,
  SkyDuelEncounter,
  SkyDuelHudSnapshot,
  SkyDuelRadioBanner,
  SkyDuelSplashBanner,
  SkyDuelStatusStamp,
  SkyDuelTargetHud,
  SkyDuelTargetKind,
} from './types';

interface JetActor {
  id: string;
  callsign: string;
  isPlayer: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  forward: THREE.Vector3;
  up: THREE.Vector3;
  right: THREE.Vector3;
  speed: number;
  pitchRate: number;
  rollRate: number;
  yawRate: number;
  gLoad: number;
  afterburner: boolean;
  gearDown: boolean;
  gearAnim: number;
  fireCooldown: number;
  missileCooldown: number;
  hitFlash: number;
  aiStateTimer: number;
  aiManeuverBias: number;
  aiAggression: number;
  aiMissileCooldown: number;
  model: WarthogModel;
  pylonMissiles: THREE.Mesh[];
  gearGroup: THREE.Group;
  gearStruts: THREE.Group[];
  vaporConeLeft: THREE.Mesh;
  vaporConeRight: THREE.Mesh;
  wingStripe?: THREE.Mesh;
  contrailAccum: number;
}

interface FortressSubsystem {
  id: string;
  label: string;
  kind: Exclude<SkyDuelTargetKind, 'bandit'>;
  localOffset: THREE.Vector3;
  worldPos: THREE.Vector3;
  hp: number;
  maxHp: number;
  alive: boolean;
  fireCooldown: number;
  smokeAccum: number;
  mesh: THREE.Mesh;
}

interface AirborneFortress {
  active: boolean;
  dying: boolean;
  deathTimer: number;
  deathStage: number;
  name: string;
  root: THREE.Group;
  position: THREE.Vector3;
  heading: number; // yaw radians
  pitch: number;
  roll: number;
  speed: number;
  subsystems: FortressSubsystem[];
  engineGlows: THREE.Mesh[];
  swbmTimer: number;
  swbmCountdown: number | null;
  swbmCountdownLastSec: number;
  swbmBlastSphere: THREE.Mesh;
  swbmBlastTimer: number;
  swbmBlastOrigin: THREE.Vector3;
}

interface MissileEntity {
  id: number;
  ownerIsPlayer: boolean;
  targetId: string | null;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  speed: number;
  life: number;
  maxLife: number;
  turnRate: number;
  smokeAccum: number;
  mesh: THREE.Group;
}

interface TracerEntity {
  ownerIsPlayer: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface ParticleBead {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  grow: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

interface DebrisShard {
  active: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotVel: THREE.Vector3;
  rotation: THREE.Euler;
  scale: number;
  life: number;
  maxLife: number;
  smokeAccum: number;
}

interface FlareEntity {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  smokeAccum: number;
}

export interface SkyDuelCampaignBonus {
  bonusMissiles?: number;
  bonusFlares?: number;
  bonusHp?: number;
  bonusScore?: number;
}

export interface SkyDuelEngineCallbacks {
  onHudUpdate: (snap: SkyDuelHudSnapshot) => void;
  onPauseToggle?: () => void;
  onFortressEngaged?: () => void;
}

const MAX_PARTICLES = 780;
const MAX_TRACERS = 180;
const MAX_DEBRIS = 70;
const MAX_FLARES = 28;
const ARENA_SOFT_RADIUS = 1350;
const OCEAN_Y = 0;
const FLOOR_ALTITUDE = 42;
const CEILING_ALTITUDE = 600;
const BASE_CRUISE_SPEED = 88;
const AFTERBURNER_SPEED = 138;
const GEAR_AIRBRAKE_SPEED = 52;
const TRACER_SPEED = 370;
const LOCK_CONE_COS = Math.cos(THREE.MathUtils.degToRad(36));
const LOCK_RANGE = 760;
const LOCK_TIME_SEC = 0.72;

// Zero-GC scratch objects
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _projVec = new THREE.Vector3();

const BANDIT_CALLSIGNS = [
  'VIPER-1',
  'KESTREL',
  'RED-HAWK',
  'JACKAL',
  'NOMAD-2',
  'SPECTRE',
  'CRIMSON',
  'SABER-4',
];

function detectSoftwareGl(): boolean {
  if (typeof document === 'undefined') return false;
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

export class SkyDuel3DEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: SkyDuelEngineCallbacks;
  private readonly sound: SoundEngine;
  private readonly isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private assets: Shared3DAssets;
  private disposables: Array<{ dispose: () => void }> = [];

  private player!: JetActor;
  private bandits: JetActor[] = [];
  private fortress!: AirborneFortress;
  private missiles: MissileEntity[] = [];
  private tracers: TracerEntity[] = [];
  private flares: FlareEntity[] = [];
  private particles: ParticleBead[] = [];
  private debris: DebrisShard[] = [];
  private particleCursor = 0;

  private particleInstanced!: THREE.InstancedMesh;
  private tracerInstanced!: THREE.InstancedMesh;
  private debrisInstanced!: THREE.InstancedMesh;
  private flareInstanced!: THREE.InstancedMesh;
  private oceanMesh!: THREE.Mesh;
  private skyMat!: THREE.MeshBasicMaterial;
  private sunSprite!: THREE.Sprite;
  private sunHalo!: THREE.Sprite;
  private fog!: THREE.FogExp2;
  private sunDir = new THREE.Vector3(0.46, 0.54, -0.7).normalize();
  private cloudGroup = new THREE.Group();

  // State
  private encounter: SkyDuelEncounter = 'dogfight';
  private wave = 1;
  private splashes = 0;
  private bestSplashes = loadSkyDuelBestSplashes();
  private score = 0;
  private gameOver = false;
  private victory = false;
  private paused = false;
  private destroyed = false;
  private cameraMode: SkyDuelCameraMode = 'cinematic';
  private missileStock = 6;
  private maxMissiles = 6;
  private missileReloadTimer = 0;
  private flaresStock = 4;
  private maxFlares = 4;
  private campaignBonus: SkyDuelCampaignBonus | null = null;
  private flareCooldown = 0;
  private cannonHeat = 0;
  private cannonOverheated = false;
  private primaryTargetId: string | null = null;
  private lockProgress = 0;
  private lockBeepAccum = 0;
  private nextId = 1;
  private splashBanner: SkyDuelSplashBanner | null = null;
  private splashBannerTimer = 0;
  private radioBanner: SkyDuelRadioBanner | null = null;
  private radioBannerTimer = 0;
  private statusStamp: SkyDuelStatusStamp | null = null;
  private statusStampTimer = 0;
  private waveRespawnTimer = 0;
  private shakeIntensity = 0;
  private hitStopTimer = 0;
  private reducedMotion = false;
  private animTime = 0;
  private hudEmitAccum = 0;
  private frameId = 0;
  private lastFrameMs = 0;
  private camPos = new THREE.Vector3(0, 210, 40);
  private camLook = new THREE.Vector3(0, 200, -40);
  private announcedAllSwbm = false;

  // Input state
  private keys = new Set<string>();
  private pointerDown = false;
  private mouseSteerActive = false;
  private mouseNdcX = 0;
  private mouseNdcY = 0;

  // Bound listeners
  private readonly onResizeBound: () => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;

  constructor(
    container: HTMLElement,
    callbacks: SkyDuelEngineCallbacks,
    sound: SoundEngine,
    encounter: SkyDuelEncounter = 'dogfight',
    settings?: GameSettings,
    campaignBonus?: SkyDuelCampaignBonus
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.sound = sound;
    this.encounter = encounter;
    this.campaignBonus = campaignBonus ?? null;
    this.isSoftwareGl = detectSoftwareGl();

    if (settings) {
      this.reducedMotion = settings.reducedMotion;
    }

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = false;
    container.appendChild(this.renderer.domElement);

    const maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy?.() || 1);
    this.assets = new Shared3DAssets(this.isSoftwareGl, maxAniso);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9fb8d4);
    this.fog = new THREE.FogExp2(0xc4d0dc, 0.00048);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.track(envTex);
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(54, width / height, 0.8, 4200);
    this.camera.position.copy(this.camPos);

    this.setupLighting();
    this.buildSkyAndSun();
    this.buildOceanAndArchipelago();
    this.buildCloudDeck();
    this.buildPools();
    this.buildFortress();

    this.initMatch(encounter);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.onResizeBound = () => this.handleResize();
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerDownBound = (e) => this.handlePointerDown(e);
    this.onPointerUpBound = (e) => this.handlePointerUp(e);
    this.onContextMenuBound = (e) => e.preventDefault();

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMoveBound);
    dom.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    dom.addEventListener('contextmenu', this.onContextMenuBound);

    this.lastFrameMs = performance.now();
    this.emitHud();
    this.scheduleNextFrame();
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xbcd9ff, 0x5c6858, 1.05);
    this.scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xfff4df, 2.35);
    sunLight.position.copy(this.sunDir).multiplyScalar(900);
    this.scene.add(sunLight);

    const rim = new THREE.DirectionalLight(0x7cc4ff, 0.78);
    rim.position.set(-450, 260, 500);
    this.scene.add(rim);
  }

  private buildSkyAndSun(): void {
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 4;
    skyCanvas.height = 512;
    const ctx = skyCanvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0.0, '#142c57');
      grad.addColorStop(0.24, '#2a538f');
      grad.addColorStop(0.45, '#6893c4');
      grad.addColorStop(0.56, '#d9cfc0');
      grad.addColorStop(0.68, '#b9c9d8');
      grad.addColorStop(1.0, '#1c405b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 4, 512);
    }
    const skyTex = this.track(new THREE.CanvasTexture(skyCanvas));
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyGeo = this.track(new THREE.SphereGeometry(3200, 24, 16));
    this.skyMat = this.track(
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    const sky = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(sky);

    const sunCanvas = document.createElement('canvas');
    sunCanvas.width = 256;
    sunCanvas.height = 256;
    const sctx = sunCanvas.getContext('2d');
    if (sctx) {
      const g = sctx.createRadialGradient(128, 128, 2, 128, 128, 124);
      g.addColorStop(0.0, 'rgba(255,255,250,1)');
      g.addColorStop(0.14, 'rgba(255,244,210,0.95)');
      g.addColorStop(0.38, 'rgba(255,214,148,0.38)');
      g.addColorStop(1.0, 'rgba(255,190,120,0)');
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, 256, 256);
    }
    const sunTex = this.track(new THREE.CanvasTexture(sunCanvas));
    sunTex.colorSpace = THREE.SRGBColorSpace;

    this.sunSprite = new THREE.Sprite(
      this.track(
        new THREE.SpriteMaterial({
          map: sunTex,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          fog: false,
        })
      )
    );
    this.sunSprite.scale.set(580, 580, 1);
    this.sunSprite.position.copy(this.sunDir).multiplyScalar(2100);
    this.scene.add(this.sunSprite);

    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 256;
    haloCanvas.height = 64;
    const hctx = haloCanvas.getContext('2d');
    if (hctx) {
      const hg = hctx.createRadialGradient(128, 32, 2, 128, 32, 120);
      hg.addColorStop(0, 'rgba(255,248,225,0.42)');
      hg.addColorStop(0.45, 'rgba(130,196,255,0.16)');
      hg.addColorStop(1, 'rgba(120,180,255,0)');
      hctx.fillStyle = hg;
      hctx.fillRect(0, 0, 256, 64);
    }
    const haloTex = this.track(new THREE.CanvasTexture(haloCanvas));
    haloTex.colorSpace = THREE.SRGBColorSpace;
    this.sunHalo = new THREE.Sprite(
      this.track(
        new THREE.SpriteMaterial({
          map: haloTex,
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          fog: false,
        })
      )
    );
    this.sunHalo.scale.set(1200, 240, 1);
    this.sunHalo.position.copy(this.sunDir).multiplyScalar(2090);
    this.scene.add(this.sunHalo);
  }

  private buildOceanAndArchipelago(): void {
    const ocCanvas = document.createElement('canvas');
    ocCanvas.width = 256;
    ocCanvas.height = 256;
    const ctx = ocCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#1b4f6e';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 950; i++) {
        const x = Math.random() * 256;
        const y = Math.random() * 256;
        const w = 6 + Math.random() * 18;
        ctx.fillStyle =
          i % 3 === 0 ? 'rgba(145, 208, 225, 0.14)' : 'rgba(14, 52, 78, 0.22)';
        ctx.fillRect(x, y, w, 2);
      }
    }
    const ocTex = this.track(new THREE.CanvasTexture(ocCanvas));
    ocTex.colorSpace = THREE.SRGBColorSpace;
    ocTex.wrapS = THREE.RepeatWrapping;
    ocTex.wrapT = THREE.RepeatWrapping;
    ocTex.repeat.set(30, 30);
    ocTex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy?.() || 1);

    const oceanGeo = this.track(new THREE.PlaneGeometry(5800, 5800));
    const oceanMat = this.track(
      new THREE.MeshStandardMaterial({
        map: ocTex,
        color: 0x246584,
        metalness: 0.42,
        roughness: 0.24,
      })
    );
    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanMesh.rotation.x = -Math.PI / 2;
    this.oceanMesh.position.y = OCEAN_Y;
    this.scene.add(this.oceanMesh);

    const sandMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xc2b28b, roughness: 0.92 })
    );
    const landMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x456046, roughness: 0.9 })
    );
    const runwayMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x3f434a,
        roughness: 0.85,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const hangarMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x7d8288, roughness: 0.6, metalness: 0.25 })
    );
    const lineMat = this.track(new THREE.MeshBasicMaterial({ color: 0xf1f5f9 }));

    const islands = [
      { x: -160, z: -240, rx: 145, rz: 95, h: 12, rot: 0.2 },
      { x: 185, z: -120, rx: 110, rz: 70, h: 14, rot: -0.35 },
      { x: -90, z: 165, rx: 160, rz: 120, h: 11, rot: 0.1 },
      { x: 260, z: 210, rx: 85, rz: 62, h: 10, rot: -0.2 },
      { x: -460, z: -60, rx: 105, rz: 68, h: 16, rot: 0.4 },
      { x: 460, z: -420, rx: 145, rz: 86, h: 15, rot: -0.15 },
    ];
    const beachGeo = this.track(new THREE.CylinderGeometry(0.95, 1.08, 3.2, 16));
    const hillGeo = this.track(new THREE.CylinderGeometry(0.68, 0.92, 1, 14));

    for (const isl of islands) {
      const grp = new THREE.Group();
      grp.position.set(isl.x, 0, isl.z);
      grp.rotation.y = isl.rot;
      const beach = new THREE.Mesh(beachGeo, sandMat);
      beach.scale.set(isl.rx, 1, isl.rz);
      beach.position.y = 0.8;
      grp.add(beach);
      const hill = new THREE.Mesh(hillGeo, landMat);
      hill.scale.set(isl.rx * 0.88, isl.h, isl.rz * 0.86);
      hill.position.y = isl.h * 0.5 + 1.2;
      grp.add(hill);
      this.scene.add(grp);
    }

    const baseGrp = new THREE.Group();
    baseGrp.position.set(-180, 0, -245);
    baseGrp.rotation.y = 0.18;
    const apron = new THREE.Mesh(this.track(new THREE.BoxGeometry(190, 2.2, 96)), runwayMat);
    apron.position.y = 11.4;
    baseGrp.add(apron);
    const stripe = new THREE.Mesh(this.track(new THREE.PlaneGeometry(176, 1.8)), lineMat);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(0, 12.6, -12);
    baseGrp.add(stripe);
    const hangarGeo = this.track(new THREE.BoxGeometry(16, 7.5, 12));
    for (let i = 0; i < 4; i++) {
      const h = new THREE.Mesh(hangarGeo, hangarMat);
      h.position.set(-62 + i * 24, 15.8, 22);
      baseGrp.add(h);
    }
    this.scene.add(baseGrp);
  }

  private buildCloudDeck(): void {
    this.scene.add(this.cloudGroup);
    const puffGeo = this.track(new THREE.DodecahedronGeometry(1, 1));
    const puffMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf4f0ea,
        roughness: 0.96,
        metalness: 0.0,
        transparent: true,
        opacity: 0.8,
      })
    );
    const totalPuffs = 135;
    const clouds = new THREE.InstancedMesh(puffGeo, puffMat, totalPuffs);
    clouds.frustumCulled = false;

    let idx = 0;
    for (let c = 0; c < 27; c++) {
      const angle = (c / 27) * Math.PI * 2 + Math.random() * 0.3;
      const dist = 160 + Math.random() * 1050;
      const cx = Math.cos(angle) * dist;
      const cz = Math.sin(angle) * dist;
      const cy = 62 + Math.random() * 98;
      const clusterScale = 24 + Math.random() * 34;

      for (let p = 0; p < 5 && idx < totalPuffs; p++) {
        const ox = (Math.random() - 0.5) * clusterScale * 2.1;
        const oz = (Math.random() - 0.5) * clusterScale * 1.4;
        const oy = (Math.random() - 0.5) * clusterScale * 0.4;
        const r = clusterScale * (0.48 + Math.random() * 0.48);
        _dummy.position.set(cx + ox, cy + oy, cz + oz);
        _dummy.rotation.set(0, Math.random() * Math.PI, 0);
        _dummy.scale.set(r * 1.35, r * 0.58, r * 1.1);
        _dummy.updateMatrix();
        clouds.setMatrixAt(idx, _dummy.matrix);
        const shade = 0.92 + Math.random() * 0.08;
        _color.setRGB(shade, shade * 0.98, shade * 0.94);
        clouds.setColorAt(idx, _color);
        idx++;
      }
    }
    clouds.count = idx;
    clouds.instanceMatrix.needsUpdate = true;
    if (clouds.instanceColor) clouds.instanceColor.needsUpdate = true;
    this.cloudGroup.add(clouds);
  }

  /**
   * Sculpted colossal Blended-Wing Airborne Fortress ("OBSIDIAN-7") inspired by Ace Combat X's Gleipnir!
   */
  private buildFortress(): void {
    const root = new THREE.Group();
    root.visible = false;

    const hullMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x3f464d,
        metalness: 0.48,
        roughness: 0.52,
      })
    );
    const darkArmorMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x262b30,
        metalness: 0.6,
        roughness: 0.36,
      })
    );
    const windowMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0xfde68a })
    );

    // Swept flying-wing planform using ExtrudeGeometry (nose pointing -Z)
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, -56); // sharp nose
    wingShape.lineTo(26, -30);
    wingShape.lineTo(138, 22); // wide starboard wingtip
    wingShape.lineTo(126, 48);
    wingShape.lineTo(54, 34);
    wingShape.lineTo(26, 48);
    wingShape.lineTo(0, 42);
    wingShape.lineTo(-26, 48);
    wingShape.lineTo(-54, 34);
    wingShape.lineTo(-126, 48);
    wingShape.lineTo(-138, 22); // wide port wingtip
    wingShape.lineTo(-26, -30);
    wingShape.closePath();

    const wingGeo = this.track(
      new THREE.ExtrudeGeometry(wingShape, {
        depth: 11,
        bevelEnabled: true,
        bevelThickness: 3.5,
        bevelSize: 3.2,
        bevelSegments: 2,
      })
    );
    wingGeo.rotateX(Math.PI / 2);
    wingGeo.translate(0, 5.5, 0);
    const wingMesh = new THREE.Mesh(wingGeo, hullMat);
    root.add(wingMesh);

    // Sculpted Forward Armored Bridge Bulge
    const spineGeo = this.track(new THREE.BoxGeometry(34, 15, 76));
    const spine = new THREE.Mesh(spineGeo, darkArmorMat);
    spine.position.set(0, 9.5, -10);
    root.add(spine);

    const canopyGeo = this.track(new THREE.CylinderGeometry(7.5, 16, 42, 6));
    canopyGeo.rotateX(Math.PI / 2);
    const canopy = new THREE.Mesh(canopyGeo, hullMat);
    canopy.position.set(0, 12.2, -32);
    root.add(canopy);

    // Glowing cockpit bridge viewports
    for (const wx of [-5, 0, 5]) {
      const slit = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.6, 1.3, 1.0)), windowMat);
      slit.position.set(wx, 12.5, -51.5);
      root.add(slit);
    }

    // Twin canted V-tails
    const tailGeo = this.track(new THREE.BoxGeometry(2.4, 28, 24));
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(tailGeo, darkArmorMat);
      tail.position.set(side * 24, 19, 32);
      tail.rotation.z = -side * 0.42;
      root.add(tail);
    }

    // Ventral glowing lift fans & rear thrust exhausts
    const engineGlows: THREE.Mesh[] = [];
    const exhaustMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 })
    );
    const exhaustGeo = this.track(new THREE.CylinderGeometry(4.2, 5.2, 6, 12));
    exhaustGeo.rotateX(Math.PI / 2);
    for (const ex of [-44, -28, -12, 12, 28, 44]) {
      const glow = new THREE.Mesh(exhaustGeo, exhaustMat.clone());
      glow.position.set(ex, 1.5, 44);
      root.add(glow);
      engineGlows.push(glow);
    }

    // Subsystems: 4 SWBM missile launch ports, 4 SAM turrets, 2 main ENG bays
    const subConfigs: Array<{
      id: string;
      label: string;
      kind: Exclude<SkyDuelTargetKind, 'bandit'>;
      x: number;
      y: number;
      z: number;
      hp: number;
    }> = [
      { id: 'f_swbm_l1', label: 'SWBM-L1', kind: 'SWBM', x: -102, y: 11, z: 24, hp: 90 },
      { id: 'f_swbm_l2', label: 'SWBM-L2', kind: 'SWBM', x: -78, y: 11, z: 12, hp: 90 },
      { id: 'f_swbm_r1', label: 'SWBM-R1', kind: 'SWBM', x: 78, y: 11, z: 12, hp: 90 },
      { id: 'f_swbm_r2', label: 'SWBM-R2', kind: 'SWBM', x: 102, y: 11, z: 24, hp: 90 },
      { id: 'f_sam_l1', label: 'SAM-1', kind: 'SAM', x: -50, y: 13, z: -2, hp: 65 },
      { id: 'f_sam_r1', label: 'SAM-2', kind: 'SAM', x: 50, y: 13, z: -2, hp: 65 },
      { id: 'f_sam_c1', label: 'SAM-3', kind: 'SAM', x: -20, y: 18, z: -22, hp: 65 },
      { id: 'f_sam_c2', label: 'SAM-4', kind: 'SAM', x: 20, y: 18, z: -22, hp: 65 },
      { id: 'f_eng_l', label: 'ENG-L', kind: 'ENG', x: -30, y: 6, z: 38, hp: 110 },
      { id: 'f_eng_r', label: 'ENG-R', kind: 'ENG', x: 30, y: 6, z: 38, hp: 110 },
    ];

    const subGeo = this.track(new THREE.BoxGeometry(10, 6.5, 11));
    const subsystems: FortressSubsystem[] = subConfigs.map((cfg) => {
      const hex = cfg.kind === 'SWBM' ? 0xef4444 : cfg.kind === 'ENG' ? 0xf59e0b : 0x38bdf8;
      const mat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          emissive: hex,
          emissiveIntensity: 0.72,
          roughness: 0.35,
        })
      );
      const mesh = new THREE.Mesh(subGeo, mat);
      mesh.position.set(cfg.x, cfg.y, cfg.z);
      root.add(mesh);
      return {
        id: cfg.id,
        label: cfg.label,
        kind: cfg.kind,
        localOffset: new THREE.Vector3(cfg.x, cfg.y, cfg.z),
        worldPos: new THREE.Vector3(),
        hp: cfg.hp,
        maxHp: cfg.hp,
        alive: true,
        fireCooldown: 4 + Math.random() * 5,
        smokeAccum: 0,
        mesh,
      };
    });

    // Expanding SWBM Shockwave Blast Sphere
    const blastSphere = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(1, 24, 16)),
      this.track(
        new THREE.MeshBasicMaterial({
          color: 0xffc86b,
          transparent: true,
          opacity: 0.38,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );
    blastSphere.visible = false;
    this.scene.add(blastSphere);
    this.scene.add(root);

    this.fortress = {
      active: false,
      dying: false,
      deathTimer: 0,
      deathStage: 0,
      name: 'OBSIDIAN-7',
      root,
      position: new THREE.Vector3(0, 290, -240),
      heading: 0,
      pitch: 0,
      roll: 0,
      speed: 24,
      subsystems,
      engineGlows,
      swbmTimer: 11,
      swbmCountdown: null,
      swbmCountdownLastSec: -1,
      swbmBlastSphere: blastSphere,
      swbmBlastTimer: 0,
      swbmBlastOrigin: new THREE.Vector3(),
    };
  }

  private buildPools(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 1,
        grow: 0,
        life: 0,
        maxLife: 1,
        color: new THREE.Color(0xffffff),
      });
    }
    const pGeo = this.track(new THREE.IcosahedronGeometry(1, 0));
    const pMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    this.particleInstanced = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleInstanced.count = 0;
    this.particleInstanced.frustumCulled = false;
    this.scene.add(this.particleInstanced);

    const tGeo = this.track(new THREE.BoxGeometry(0.45, 0.45, 7.8));
    const tMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        blending: THREE.AdditiveBlending,
      })
    );
    this.tracerInstanced = new THREE.InstancedMesh(tGeo, tMat, MAX_TRACERS);
    this.tracerInstanced.count = 0;
    this.tracerInstanced.frustumCulled = false;
    this.scene.add(this.tracerInstanced);

    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debris.push({
        active: false,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        rotation: new THREE.Euler(),
        scale: 1,
        life: 0,
        maxLife: 1,
        smokeAccum: 0,
      });
    }
    const dGeo = this.track(new THREE.BoxGeometry(2.8, 0.4, 1.6));
    const dMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.78, metalness: 0.4 })
    );
    this.debrisInstanced = new THREE.InstancedMesh(dGeo, dMat, MAX_DEBRIS);
    this.debrisInstanced.count = 0;
    this.debrisInstanced.frustumCulled = false;
    this.scene.add(this.debrisInstanced);

    const fGeo = this.track(new THREE.SphereGeometry(0.95, 8, 8));
    const fMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xfff3c4,
        blending: THREE.AdditiveBlending,
      })
    );
    this.flareInstanced = new THREE.InstancedMesh(fGeo, fMat, MAX_FLARES);
    this.flareInstanced.count = 0;
    this.flareInstanced.frustumCulled = false;
    this.scene.add(this.flareInstanced);
  }

  private createJetActor(id: string, callsign: string, isPlayer: boolean): JetActor {
    const model = this.assets.buildWarthogModel(false);
    model.root.scale.setScalar(isPlayer ? 1.55 : 1.5);
    model.groundShadow.visible = false;
    model.coreMarker.visible = false;
    model.grazeRing.visible = false;

    const gearGroup = new THREE.Group();
    const strutMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.65, roughness: 0.3 })
    );
    const tireMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.92 })
    );
    const gearStruts: THREE.Group[] = [];
    const gearOffsets = [
      { x: 0, y: -0.55, z: -2.2, tireR: 0.34 },
      { x: -1.35, y: -0.52, z: 0.95, tireR: 0.42 },
      { x: 1.35, y: -0.52, z: 0.95, tireR: 0.42 },
    ];
    for (const off of gearOffsets) {
      const pivot = new THREE.Group();
      pivot.position.set(off.x, off.y, off.z);
      const strut = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.08, 0.09, 1.35, 8)),
        strutMat
      );
      strut.position.y = -0.68;
      pivot.add(strut);
      const tire = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(off.tireR, off.tireR, 0.24, 10)),
        tireMat
      );
      tire.rotation.z = Math.PI / 2;
      tire.position.y = -1.32;
      pivot.add(tire);
      pivot.rotation.x = Math.PI / 2;
      pivot.visible = false;
      gearGroup.add(pivot);
      gearStruts.push(pivot);
    }
    model.root.add(gearGroup);

    const pylonMissiles: THREE.Mesh[] = [];
    const mBodyMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.35, roughness: 0.35 })
    );
    const mGeo = this.track(new THREE.CylinderGeometry(0.11, 0.13, 2.35, 8));
    mGeo.rotateX(Math.PI / 2);
    for (const rx of [-3.95, -3.1, -2.15, 2.15, 3.1, 3.95]) {
      const m = new THREE.Mesh(mGeo, mBodyMat);
      m.position.set(rx, -0.45, 0.45);
      model.root.add(m);
      pylonMissiles.push(m);
    }

    const vaporMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const vaporGeo = this.track(new THREE.ConeGeometry(1.85, 5.2, 12, 1, true));
    vaporGeo.rotateX(Math.PI / 2);
    const vaporConeLeft = new THREE.Mesh(vaporGeo, vaporMat.clone());
    vaporConeLeft.position.set(-2.35, 0.42, 0.9);
    model.root.add(vaporConeLeft);
    const vaporConeRight = new THREE.Mesh(vaporGeo, vaporMat.clone());
    vaporConeRight.position.set(2.35, 0.42, 0.9);
    model.root.add(vaporConeRight);

    let wingStripe: THREE.Mesh | undefined;
    if (!isPlayer) {
      wingStripe = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(8.2, 0.24, 0.72)),
        this.track(new THREE.MeshBasicMaterial({ color: 0xef4444 }))
      );
      wingStripe.position.set(0, 0.32, 0.85);
      model.root.add(wingStripe);
    }

    this.scene.add(model.root);

    return {
      id,
      callsign,
      isPlayer,
      alive: true,
      hp: isPlayer ? 100 : 80,
      maxHp: isPlayer ? 100 : 80,
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      forward: new THREE.Vector3(0, 0, -1),
      up: new THREE.Vector3(0, 1, 0),
      right: new THREE.Vector3(1, 0, 0),
      speed: BASE_CRUISE_SPEED,
      pitchRate: 0,
      rollRate: 0,
      yawRate: 0,
      gLoad: 1.0,
      afterburner: false,
      gearDown: false,
      gearAnim: 0,
      fireCooldown: 0,
      missileCooldown: 0,
      hitFlash: 0,
      aiStateTimer: 2,
      aiManeuverBias: Math.random() < 0.5 ? -1 : 1,
      aiAggression: 0.6 + Math.random() * 0.4,
      aiMissileCooldown: 6 + Math.random() * 5,
      model,
      pylonMissiles,
      gearGroup,
      gearStruts,
      vaporConeLeft,
      vaporConeRight,
      wingStripe,
      contrailAccum: 0,
    };
  }

  private clearBandits(): void {
    for (const b of this.bandits) {
      this.scene.remove(b.model.root);
    }
    this.bandits = [];
  }

  private clearMissiles(): void {
    for (const m of this.missiles) {
      this.scene.remove(m.mesh);
    }
    this.missiles = [];
  }

  public initMatch(encounter: SkyDuelEncounter = this.encounter): void {
    this.encounter = encounter;
    if (this.player) {
      this.scene.remove(this.player.model.root);
    }
    this.clearBandits();
    this.clearMissiles();
    this.tracers = [];
    this.flares = [];
    for (const p of this.particles) p.active = false;
    for (const d of this.debris) d.active = false;

    this.wave = 1;
    this.splashes = 0;
    this.score = 0;
    this.gameOver = false;
    this.victory = false;
    this.paused = false;
    const b = this.campaignBonus;
    this.maxMissiles = 6 + (b?.bonusMissiles ?? 0);
    this.maxFlares = 4 + (b?.bonusFlares ?? 0);
    this.missileStock = this.maxMissiles;
    this.missileReloadTimer = 0;
    this.flaresStock = this.maxFlares;
    this.flareCooldown = 0;
    this.cannonHeat = 0;
    this.cannonOverheated = false;
    this.primaryTargetId = null;
    this.lockProgress = 0;
    this.splashBanner = null;
    this.splashBannerTimer = 0;
    this.radioBanner = null;
    this.radioBannerTimer = 0;
    this.statusStamp = null;
    this.statusStampTimer = 0;
    this.waveRespawnTimer = 0;
    this.announcedAllSwbm = false;
    if (b?.bonusScore) {
      this.score = b.bonusScore;
    }

    this.player = this.createJetActor('player', 'WARTHOG-1', true);
    if (b?.bonusHp && b.bonusHp > 0) {
      this.player.maxHp += b.bonusHp;
      this.player.hp = this.player.maxHp;
    }
    this.player.position.set(0, 265, 220);
    this.player.quaternion.identity();
    this.syncActorBasis(this.player);

    this.camPos.set(0, 276, 254);
    this.camLook.copy(this.player.position).addScaledVector(this.player.forward, 55);
    this.camera.position.copy(this.camPos);

    if (encounter === 'fortress') {
      this.activateFortress();
      this.spawnWave(1, 2);
      this.pushRadio(
        'AWACS CRUX',
        'ally',
        'Airborne Fortress OBSIDIAN-7 spotted! Destroy SWBM launch ports & engines!',
        4.2
      );
    } else {
      this.fortress.active = false;
      this.fortress.root.visible = false;
      this.fortress.swbmBlastSphere.visible = false;
      this.spawnWave(1);
    }
    this.emitHud();
  }

  private activateFortress(): void {
    const f = this.fortress;
    f.active = true;
    f.dying = false;
    f.deathTimer = 0;
    f.deathStage = 0;
    f.position.set(0, 290, -180);
    f.heading = 0;
    f.pitch = 0;
    f.roll = 0;
    f.swbmTimer = 10.5;
    f.swbmCountdown = null;
    f.swbmCountdownLastSec = -1;
    f.swbmBlastTimer = 0;
    f.swbmBlastSphere.visible = false;
    f.root.visible = true;
    for (const s of f.subsystems) {
      s.alive = true;
      s.hp = s.maxHp;
      s.mesh.visible = true;
      s.fireCooldown = 4 + Math.random() * 5;
      s.smokeAccum = 0;
    }
    for (const eg of f.engineGlows) {
      eg.visible = true;
    }
    this.updateFortressWorldSubsystems();
  }

  private spawnWave(waveNum: number, forcedCount?: number): void {
    const count = forcedCount ?? Math.min(3, 1 + Math.floor((waveNum + 1) / 2));
    for (let i = 0; i < count; i++) {
      const id = `bandit_${this.nextId++}`;
      const callsign = BANDIT_CALLSIGNS[(waveNum * 2 + i) % BANDIT_CALLSIGNS.length];
      const jet = this.createJetActor(id, callsign, false);
      const angle = (i - (count - 1) * 0.5) * 0.65 + (Math.random() - 0.5) * 0.25;
      const dist = 310 + i * 75;
      jet.position.set(
        this.player.position.x + Math.sin(angle) * dist,
        THREE.MathUtils.clamp(245 + (i - 0.5) * 45, 160, 360),
        this.player.position.z - Math.cos(angle) * dist
      );
      _v1.subVectors(this.player.position, jet.position).normalize();
      jet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), _v1);
      jet.hp = 72 + waveNum * 10;
      jet.maxHp = jet.hp;
      jet.speed = 82 + Math.min(24, waveNum * 3);
      jet.aiMissileCooldown = 7 + i * 3 + Math.random() * 4;
      this.syncActorBasis(jet);
      this.bandits.push(jet);
    }
  }

  private pushRadio(
    speaker: string,
    faction: 'ally' | 'enemy',
    text: string,
    duration = 3.6
  ): void {
    this.radioBanner = { speaker, faction, text };
    this.radioBannerTimer = duration;
  }

  private pushStamp(topLabel: string, mainLabel: string, tone: 'danger' | 'warn' | 'ok'): void {
    this.statusStamp = { id: this.nextId++, topLabel, mainLabel, tone };
    this.statusStampTimer = 1.45;
  }

  // =========================================================================
  // PUBLIC CONTROLS
  // =========================================================================

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.keys.clear();
      this.pointerDown = false;
    } else {
      this.lastFrameMs = performance.now();
    }
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  public applySettings(settings: GameSettings): void {
    this.reducedMotion = settings.reducedMotion;
    const cap =
      settings.graphicsQuality === 'performance'
        ? 1
        : settings.graphicsQuality === 'balanced'
        ? 1.5
        : 2;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, cap));
  }

  public toggleGear(): void {
    if (this.gameOver || this.paused) return;
    this.player.gearDown = !this.player.gearDown;
    this.sound.playChaffPop(0);
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'cinematic' ? 'chase' : 'cinematic';
    this.emitHud();
  }

  public deployFlares(): void {
    if (this.gameOver || this.paused) return;
    if (this.flaresStock <= 0 || this.flareCooldown > 0) return;
    this.flaresStock--;
    this.flareCooldown = 2.6;
    this.sound.playChaffPop(0);

    for (let i = 0; i < 5; i++) {
      this.flares.push({
        position: this.player.position
          .clone()
          .addScaledVector(this.player.forward, -4.5)
          .addScaledVector(this.player.up, -1.2),
        velocity: this.player.forward
          .clone()
          .multiplyScalar(this.player.speed * 0.25)
          .addScaledVector(this.player.right, (i - 2) * 14)
          .addScaledVector(this.player.up, -16 - Math.random() * 8),
        life: 0,
        maxLife: 2.2,
        smokeAccum: 0,
      });
    }

    for (const m of this.missiles) {
      if (!m.ownerIsPlayer && m.targetId === this.player.id) {
        m.targetId = null;
      }
    }
  }

  public fireMissile(): void {
    if (this.gameOver || this.paused || !this.player.alive) return;
    if (this.missileStock <= 0 || this.player.missileCooldown > 0) return;

    this.missileStock--;
    this.player.missileCooldown = 0.65;
    this.sound.playBombDrop();

    const pylonIdx = this.missileStock % 6;
    const xOff = (pylonIdx - 2.5) * 1.4;
    const spawnPos = this.player.position
      .clone()
      .addScaledVector(this.player.right, xOff)
      .addScaledVector(this.player.up, -1.0)
      .addScaledVector(this.player.forward, 2.2);

    const lockedTarget = this.lockProgress >= 0.96 ? this.primaryTargetId : null;
    this.spawnMissile(spawnPos, this.player.forward, true, lockedTarget);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMoveBound);
    dom.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    dom.removeEventListener('contextmenu', this.onContextMenuBound);

    for (const d of this.disposables) {
      try {
        d.dispose();
      } catch {
        // ignore dispose errors
      }
    }
    this.assets.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }

  // =========================================================================
  // INPUT
  // =========================================================================

  private handleResize(): void {
    if (this.destroyed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;
    if (code === 'Escape' || code === 'KeyP') {
      e.preventDefault();
      this.callbacks.onPauseToggle?.();
      return;
    }
    if (code === 'Tab') {
      e.preventDefault();
      this.toggleCameraMode();
      return;
    }
    if (this.paused || this.gameOver) return;
    this.sound.unlock();
    this.keys.add(code);

    if (code === 'KeyG') {
      this.toggleGear();
    } else if (code === 'KeyF') {
      this.fireMissile();
    } else if (code === 'KeyQ' || code === 'KeyC') {
      this.deployFlares();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handlePointerMove(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.mouseNdcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouseNdcY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    this.mouseSteerActive = true;
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.paused || this.gameOver) return;
    this.sound.unlock();
    if (e.button === 0) {
      this.pointerDown = true;
    } else if (e.button === 2) {
      this.fireMissile();
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.button === 0) this.pointerDown = false;
  }

  // =========================================================================
  // MAIN LOOP
  // =========================================================================

  private scheduleNextFrame(): void {
    if (this.destroyed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        this.frameId = window.setTimeout(() => this.tick(), 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.destroyed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.destroyed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;

    if (!this.paused) {
      this.animTime += dt;
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      } else {
        this.stepSimulation(dt);
      }
      this.updateCamera(dt);
      this.syncVisuals(dt);

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.045) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  private syncActorBasis(jet: JetActor): void {
    jet.forward.set(0, 0, -1).applyQuaternion(jet.quaternion).normalize();
    jet.up.set(0, 1, 0).applyQuaternion(jet.quaternion).normalize();
    jet.right.set(1, 0, 0).applyQuaternion(jet.quaternion).normalize();
  }

  private stepSimulation(dt: number): void {
    if (this.splashBannerTimer > 0) {
      this.splashBannerTimer -= dt;
      if (this.splashBannerTimer <= 0) this.splashBanner = null;
    }
    if (this.radioBannerTimer > 0) {
      this.radioBannerTimer -= dt;
      if (this.radioBannerTimer <= 0) this.radioBanner = null;
    }
    if (this.statusStampTimer > 0) {
      this.statusStampTimer -= dt;
      if (this.statusStampTimer <= 0) this.statusStamp = null;
    }

    if (this.missileStock < this.maxMissiles) {
      this.missileReloadTimer += dt;
      if (this.missileReloadTimer >= 3.8) {
        this.missileReloadTimer = 0;
        this.missileStock++;
      }
    } else {
      this.missileReloadTimer = 0;
    }
    if (this.flareCooldown > 0) {
      this.flareCooldown = Math.max(0, this.flareCooldown - dt);
    }

    if (this.cannonHeat > 0) {
      this.cannonHeat = Math.max(0, this.cannonHeat - (this.cannonOverheated ? 32 : 24) * dt);
      if (this.cannonOverheated && this.cannonHeat <= 22) this.cannonOverheated = false;
    }

    if (!this.gameOver && this.player.alive) {
      this.updatePlayer(dt);
    }
    if (this.fortress.active) {
      this.updateFortress(dt);
    }
    this.updateBandits(dt);
    this.updateTargetingAndLock(dt);
    this.updateMissiles(dt);
    this.updateTracers(dt);
    this.updateFlares(dt);
    this.updateParticles(dt);
    this.updateDebris(dt);

    // Wave escalation inside Dogfight encounter (Wave 2 summons OBSIDIAN-7 Airborne Fortress!)
    if (this.encounter === 'dogfight' && !this.gameOver) {
      const aliveCount = this.bandits.filter((b) => b.alive).length;
      if (aliveCount === 0 && !this.fortress.active) {
        this.waveRespawnTimer += dt;
        if (this.waveRespawnTimer >= 1.8) {
          this.waveRespawnTimer = 0;
          this.wave++;
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 20);
          this.flaresStock = Math.min(this.maxFlares, this.flaresStock + 2);
          this.missileStock = Math.min(this.maxMissiles, this.missileStock + 2);
          this.clearBandits();
          if (this.wave === 2) {
            this.activateFortress();
            this.spawnWave(this.wave, 1);
            this.pushRadio(
              'AWACS CRUX',
              'ally',
              'WARNING! Airborne Fortress OBSIDIAN-7 entering airspace!',
              4.2
            );
            this.callbacks.onFortressEngaged?.();
          } else {
            this.spawnWave(this.wave);
          }
        }
      }
    }
  }

  private updateFortressWorldSubsystems(): void {
    const f = this.fortress;
    f.root.position.copy(f.position);
    f.root.rotation.order = 'YXZ';
    f.root.rotation.y = f.heading;
    f.root.rotation.x = f.pitch;
    f.root.rotation.z = f.roll;
    f.root.updateMatrixWorld(true);
    for (const s of f.subsystems) {
      s.worldPos.copy(s.localOffset).applyMatrix4(f.root.matrixWorld);
    }
  }

  private updateFortress(dt: number): void {
    const f = this.fortress;

    // Dramatic Ace Combat X death spiral finale!
    if (f.dying) {
      f.deathTimer += dt;
      f.pitch = THREE.MathUtils.damp(f.pitch, -0.34, 0.9, dt);
      f.roll = THREE.MathUtils.damp(f.roll, 0.36, 0.7, dt);
      f.position.y -= 18 * dt;
      f.position.x += Math.sin(f.heading) * -28 * dt;
      f.position.z += Math.cos(f.heading) * -28 * dt;
      this.updateFortressWorldSubsystems();

      // Cascading heavy black smoke plumes & explosions across the wings
      if (Math.random() < 0.7) {
        const s = f.subsystems[Math.floor(Math.random() * f.subsystems.length)];
        this.spawnParticle(
          s.worldPos.x,
          s.worldPos.y,
          s.worldPos.z,
          (Math.random() - 0.5) * 12,
          10,
          (Math.random() - 0.5) * 12,
          8,
          16,
          2.2,
          0x1e1e1e
        );
      }
      if (f.deathTimer > 1.2 && f.deathStage === 0) {
        f.deathStage = 1;
        this.spawnExplosion(f.position, 45);
        this.sound.playExplosion('tank');
        this.pushRadio('FORTRESS CREW', 'enemy', 'Engine 6 is on fire!', 3.2);
      } else if (f.deathTimer > 4.0 && f.deathStage === 1) {
        f.deathStage = 2;
        this.spawnExplosion(f.position, 55);
        this.sound.playExplosion('tank');
        this.pushRadio('FORTRESS CREW', 'enemy', "Power is falling! We can't maintain altitude!", 3.6);
      } else if (f.deathTimer > 7.2 || f.position.y < 36) {
        f.active = false;
        f.root.visible = false;
        this.spawnExplosion(f.position, 70);
        this.sound.playClutchFanfare();
        this.victory = true;
        this.gameOver = true;
        this.score += 12000;
        this.emitHud();
      }
      return;
    }

    // Gentle grand sweeping cruise circle high over the archipelago
    f.heading += dt * 0.045;
    f.position.x -= Math.sin(f.heading) * f.speed * dt;
    f.position.z -= Math.cos(f.heading) * f.speed * dt;
    this.updateFortressWorldSubsystems();

    // Update SWBM shockwave blast sphere if active
    if (f.swbmBlastTimer > 0) {
      f.swbmBlastTimer = Math.max(0, f.swbmBlastTimer - dt);
      const t = 1 - f.swbmBlastTimer / 2.2;
      const radius = 18 + t * 340;
      f.swbmBlastSphere.visible = true;
      f.swbmBlastSphere.position.copy(f.swbmBlastOrigin);
      f.swbmBlastSphere.scale.setScalar(radius);
      (f.swbmBlastSphere.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.48);
      if (f.swbmBlastTimer <= 0) f.swbmBlastSphere.visible = false;
    }

    // Subsystem fire, black damage smoke & SWBM launch cycle
    let swbmAlive = 0;
    for (const s of f.subsystems) {
      if (!s.alive) {
        s.smokeAccum += dt;
        if (s.smokeAccum >= 0.065) {
          s.smokeAccum = 0;
          this.spawnParticle(
            s.worldPos.x,
            s.worldPos.y,
            s.worldPos.z,
            (Math.random() - 0.5) * 6,
            6 + Math.random() * 6,
            (Math.random() - 0.5) * 6,
            5.5,
            12,
            2.1,
            Math.random() < 0.22 ? 0xff7a1a : 0x222222
          );
        }
        continue;
      }

      if (s.kind === 'SWBM') swbmAlive++;

      if (s.kind === 'SAM' && this.player.alive) {
        s.fireCooldown -= dt;
        const d = s.worldPos.distanceTo(this.player.position);
        if (s.fireCooldown <= 0 && d < 660) {
          s.fireCooldown = 8.5 + Math.random() * 5.0;
          _v1.subVectors(this.player.position, s.worldPos).normalize();
          this.spawnMissile(s.worldPos.clone(), _v1, false, this.player.id);
          this.pushRadio('AWACS CRUX', 'ally', 'Airborne fortress missile launched!', 2.4);
        }
      }
    }

    // SWBM 10-second Shockwave Missile countdown!
    if (swbmAlive > 0 && !this.gameOver) {
      if (f.swbmCountdown === null) {
        f.swbmTimer -= dt;
        if (f.swbmTimer <= 0) {
          f.swbmCountdown = 10.0;
          f.swbmCountdownLastSec = 10;
          this.pushRadio('AWACS CRUX', 'ally', 'Estimated time to impact 10 seconds!', 3.2);
          this.sound.playPlantTick(0.4);
        }
      } else {
        f.swbmCountdown -= dt;
        const curSec = Math.ceil(f.swbmCountdown);
        if (curSec <= 5 && curSec >= 1 && curSec < f.swbmCountdownLastSec) {
          f.swbmCountdownLastSec = curSec;
          this.pushRadio('AWACS CRUX', 'ally', `${curSec}... impact imminent!`, 1.4);
          this.sound.playPlantTick(0.95);
        }
        if (f.swbmCountdown <= 0) {
          f.swbmCountdown = null;
          f.swbmTimer = 22.0;
          f.swbmBlastOrigin.copy(f.position);
          f.swbmBlastOrigin.y -= 18;
          f.swbmBlastTimer = 2.2;
          this.spawnExplosion(f.swbmBlastOrigin, 55);
          this.sound.playBombDetonation(true);
          this.addShake(1.6);
          if (this.player.position.distanceTo(f.swbmBlastOrigin) < 235) {
            this.applyJetDamage(this.player, 24, 'SWBM_BLAST');
          }
        }
      }
    } else {
      f.swbmCountdown = null;
      if (!this.announcedAllSwbm) {
        this.announcedAllSwbm = true;
        this.pushRadio(
          'FORTRESS CREW',
          'enemy',
          'All SWBM launching ports have been destroyed!',
          3.8
        );
      }
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    p.missileCooldown = Math.max(0, p.missileCooldown - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 5);

    let pitchIn = 0;
    let rollIn = 0;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) pitchIn -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) pitchIn += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rollIn += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rollIn -= 1;

    if (pitchIn === 0 && rollIn === 0 && this.mouseSteerActive) {
      const deadX = Math.abs(this.mouseNdcX) < 0.08 ? 0 : this.mouseNdcX;
      const deadY = Math.abs(this.mouseNdcY) < 0.08 ? 0 : this.mouseNdcY;
      rollIn = -deadX * 1.15;
      pitchIn = deadY * 0.9;
    }

    const yawIn = rollIn * 0.28;
    p.afterburner =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyV')) &&
      !p.gearDown;
    const braking = this.keys.has('ControlLeft') || p.gearDown;
    const targetSpeed = p.gearDown
      ? GEAR_AIRBRAKE_SPEED
      : p.afterburner
      ? AFTERBURNER_SPEED
      : braking
      ? 62
      : BASE_CRUISE_SPEED;

    p.speed = THREE.MathUtils.damp(p.speed, targetSpeed, p.gearDown ? 3.5 : 2.6, dt);

    const agility = p.gearDown ? 1.28 : p.afterburner ? 0.88 : 1.08;
    p.pitchRate = THREE.MathUtils.damp(p.pitchRate, pitchIn * 1.82 * agility, 7.5, dt);
    p.rollRate = THREE.MathUtils.damp(p.rollRate, rollIn * 2.75 * agility, 8.5, dt);
    p.yawRate = THREE.MathUtils.damp(p.yawRate, yawIn * 0.65, 6.0, dt);

    _q1.setFromAxisAngle(new THREE.Vector3(1, 0, 0), p.pitchRate * dt);
    _q2.setFromAxisAngle(new THREE.Vector3(0, 0, 1), p.rollRate * dt);
    p.quaternion.multiply(_q2).multiply(_q1);
    _q1.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yawRate * dt);
    p.quaternion.multiply(_q1).normalize();
    this.syncActorBasis(p);

    p.position.addScaledVector(p.forward, p.speed * dt);
    const horizDist = Math.hypot(p.position.x, p.position.z);
    if (horizDist > ARENA_SOFT_RADIUS) {
      _v1.set(-p.position.x, 0, -p.position.z).normalize();
      _q1.setFromUnitVectors(p.forward, _v1);
      p.quaternion.slerp(_q1, dt * 1.4);
      this.syncActorBasis(p);
    }
    if (p.position.y < FLOOR_ALTITUDE) {
      p.position.y = FLOOR_ALTITUDE;
      if (p.forward.y < 0) {
        _v1.copy(p.forward).setY(0.18).normalize();
        _q1.setFromUnitVectors(p.forward, _v1);
        p.quaternion.slerp(_q1, dt * 6);
        this.syncActorBasis(p);
      }
    } else if (p.position.y > CEILING_ALTITUDE) {
      p.position.y = CEILING_ALTITUDE;
      if (p.forward.y > 0) {
        _v1.copy(p.forward).setY(-0.18).normalize();
        _q1.setFromUnitVectors(p.forward, _v1);
        p.quaternion.slerp(_q1, dt * 6);
        this.syncActorBasis(p);
      }
    }

    const turnIntensity = Math.abs(p.pitchRate) * 2.5 + Math.abs(p.rollRate) * 1.1;
    p.gLoad = THREE.MathUtils.damp(p.gLoad, 1.0 + turnIntensity * (p.speed / 85), 6.0, dt);
    p.gearAnim = THREE.MathUtils.damp(p.gearAnim, p.gearDown ? 1 : 0, 7.5, dt);

    this.emitContrails(p, dt);

    if ((this.pointerDown || this.keys.has('Space')) && !this.cannonOverheated && p.fireCooldown <= 0) {
      p.fireCooldown = 0.068;
      this.cannonHeat = Math.min(100, this.cannonHeat + 4.0);
      if (this.cannonHeat >= 100) this.cannonOverheated = true;

      this.sound.playGau8Pulse(false, false);
      const muzzle = p.position.clone().addScaledVector(p.forward, 5.2).addScaledVector(p.up, -0.5);
      const dir = p.forward.clone();
      dir.x += (Math.random() - 0.5) * 0.014;
      dir.y += (Math.random() - 0.5) * 0.014;
      dir.z += (Math.random() - 0.5) * 0.014;
      dir.normalize();
      this.tracers.push({
        ownerIsPlayer: true,
        position: muzzle,
        velocity: dir.multiplyScalar(TRACER_SPEED),
        life: 0,
        maxLife: 1.45,
      });
    }
  }

  private updateBandits(dt: number): void {
    for (const b of this.bandits) {
      if (!b.alive) continue;
      b.fireCooldown = Math.max(0, b.fireCooldown - dt);
      b.aiMissileCooldown = Math.max(0, b.aiMissileCooldown - dt);
      b.hitFlash = Math.max(0, b.hitFlash - dt * 5);
      b.aiStateTimer -= dt;
      if (b.aiStateTimer <= 0) {
        b.aiStateTimer = 2.4 + Math.random() * 2.8;
        b.aiManeuverBias = Math.random() < 0.5 ? -1 : 1;
      }

      _v1.subVectors(this.player.position, b.position);
      const dist = _v1.length();
      if (dist < 105) {
        _v2.copy(this.player.right).multiplyScalar(b.aiManeuverBias * 140);
        _v2.y += 65;
        _v1.add(_v2);
      } else if (dist > 480) {
        _v1.addScaledVector(this.player.forward, 45);
      } else {
        _v1.x += Math.sin(this.animTime * 1.1 + b.aiAggression * 5) * 45;
        _v1.y += Math.cos(this.animTime * 0.9 + b.aiAggression * 3) * 32;
      }
      _v1.normalize();

      _q1.setFromUnitVectors(b.forward, _v1);
      _q2.copy(b.quaternion).premultiply(_q1);
      b.quaternion.slerp(_q2, Math.min(1, dt * (1.25 + b.aiAggression * 0.6)));
      this.syncActorBasis(b);

      b.gLoad = 2.6 + b.aiAggression * 1.8;
      b.afterburner = dist > 260;
      const desiredSpd = dist > 320 ? 112 : dist < 130 ? 74 : 88;
      b.speed = THREE.MathUtils.damp(b.speed, desiredSpd, 2.2, dt);
      b.position.addScaledVector(b.forward, b.speed * dt);
      b.position.y = THREE.MathUtils.clamp(b.position.y, FLOOR_ALTITUDE + 16, CEILING_ALTITUDE - 20);

      this.emitContrails(b, dt);

      _v3.subVectors(this.player.position, b.position).normalize();
      const align = b.forward.dot(_v3);
      if (this.player.alive && align > 0.9 && dist < 440 && b.fireCooldown <= 0) {
        b.fireCooldown = 0.24 + Math.random() * 0.14;
        const muzzle = b.position.clone().addScaledVector(b.forward, 5.2);
        const dir = _v3.clone();
        dir.x += (Math.random() - 0.5) * 0.045;
        dir.y += (Math.random() - 0.5) * 0.045;
        dir.z += (Math.random() - 0.5) * 0.045;
        dir.normalize();
        this.tracers.push({
          ownerIsPlayer: false,
          position: muzzle,
          velocity: dir.multiplyScalar(TRACER_SPEED * 0.85),
          life: 0,
          maxLife: 1.5,
        });
      }

      if (
        this.player.alive &&
        align > 0.82 &&
        dist > 165 &&
        dist < 560 &&
        b.aiMissileCooldown <= 0
      ) {
        b.aiMissileCooldown = 8.5 + Math.random() * 4.5;
        this.spawnMissile(
          b.position.clone().addScaledVector(b.up, -1.2),
          b.forward,
          false,
          this.player.id
        );
      }
    }
  }

  private updateTargetingAndLock(dt: number): void {
    let bestId: string | null = null;
    let bestPos: THREE.Vector3 | null = null;
    let bestScore = -999;

    // Candidate bandits
    for (const b of this.bandits) {
      if (!b.alive) continue;
      _v1.subVectors(b.position, this.player.position);
      const dist = _v1.length();
      if (dist > 1400) continue;
      _v1.divideScalar(Math.max(1, dist));
      const score = this.player.forward.dot(_v1) * 2.1 - dist / 1200;
      if (score > bestScore) {
        bestScore = score;
        bestId = b.id;
        bestPos = b.position;
      }
    }

    // Candidate Airborne Fortress subsystems (SWBM / SAM / ENG)
    if (this.fortress.active && !this.fortress.dying) {
      for (const s of this.fortress.subsystems) {
        if (!s.alive) continue;
        _v1.subVectors(s.worldPos, this.player.position);
        const dist = _v1.length();
        if (dist > 1400) continue;
        _v1.divideScalar(Math.max(1, dist));
        const bonus = s.kind === 'SWBM' ? 0.14 : 0;
        const score = this.player.forward.dot(_v1) * 2.1 + bonus - dist / 1200;
        if (score > bestScore) {
          bestScore = score;
          bestId = s.id;
          bestPos = s.worldPos;
        }
      }
    }

    if (!bestId || !bestPos) {
      this.primaryTargetId = null;
      this.lockProgress = 0;
      return;
    }

    if (this.primaryTargetId !== bestId) {
      this.primaryTargetId = bestId;
      this.lockProgress = 0;
    }

    _v1.subVectors(bestPos, this.player.position);
    const dist = _v1.length();
    _v1.divideScalar(Math.max(1, dist));
    const inCone = dist <= LOCK_RANGE && this.player.forward.dot(_v1) >= LOCK_CONE_COS;

    if (inCone && this.missileStock > 0) {
      this.lockProgress = Math.min(1, this.lockProgress + dt / LOCK_TIME_SEC);
      this.lockBeepAccum += dt;
      const interval = this.lockProgress >= 0.96 ? 0.14 : 0.34;
      if (this.lockBeepAccum >= interval) {
        this.lockBeepAccum = 0;
        this.sound.playPlantTick(this.lockProgress >= 0.96 ? 0.95 : 0.35);
      }
    } else {
      this.lockProgress = Math.max(0, this.lockProgress - dt * 1.4);
    }
  }

  private resolveTargetPosition(targetId: string | null): {
    pos: THREE.Vector3;
    bandit?: JetActor;
    subsystem?: FortressSubsystem;
  } | null {
    if (!targetId) return null;
    if (targetId === this.player.id) {
      return this.player.alive ? { pos: this.player.position, bandit: this.player } : null;
    }
    const bandit = this.bandits.find((b) => b.id === targetId && b.alive);
    if (bandit) return { pos: bandit.position, bandit };
    if (this.fortress.active && !this.fortress.dying) {
      const sub = this.fortress.subsystems.find((s) => s.id === targetId && s.alive);
      if (sub) return { pos: sub.worldPos, subsystem: sub };
    }
    return null;
  }

  private spawnMissile(
    pos: THREE.Vector3,
    dir: THREE.Vector3,
    ownerIsPlayer: boolean,
    targetId: string | null
  ): void {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.22, 0.24, 4.2, 8)),
      this.track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }))
    );
    body.rotation.x = Math.PI / 2;
    grp.add(body);
    const flame = new THREE.Mesh(
      this.track(new THREE.ConeGeometry(0.36, 2.2, 8)),
      this.track(
        new THREE.MeshBasicMaterial({
          color: 0xffaa33,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    flame.rotation.x = -Math.PI / 2;
    flame.position.z = 3.0;
    grp.add(flame);
    grp.position.copy(pos);
    this.scene.add(grp);

    const speed = ownerIsPlayer ? 225 : 158;
    this.missiles.push({
      id: this.nextId++,
      ownerIsPlayer,
      targetId,
      position: pos.clone(),
      velocity: dir.clone().normalize().multiplyScalar(speed),
      speed,
      life: 0,
      maxLife: 6.0,
      turnRate: ownerIsPlayer ? 4.2 : 1.75,
      smokeAccum: 0,
      mesh: grp,
    });
  }

  private updateMissiles(dt: number): void {
    const keep: MissileEntity[] = [];
    for (const m of this.missiles) {
      m.life += dt;
      if (m.life >= m.maxLife) {
        if (m.ownerIsPlayer) this.pushStamp('SYS', 'MISS', 'warn');
        this.scene.remove(m.mesh);
        continue;
      }

      if (m.targetId) {
        const res = this.resolveTargetPosition(m.targetId);
        if (res) {
          _v1.subVectors(res.pos, m.position);
          const d = _v1.length();
          const hitRadius = res.subsystem ? 24 : 17;
          if (d < hitRadius) {
            this.spawnExplosion(m.position, m.ownerIsPlayer ? 32 : 18);
            if (res.bandit) {
              this.applyJetDamage(res.bandit, m.ownerIsPlayer ? 68 : 24, 'MISSILE');
            } else if (res.subsystem) {
              this.applySubsystemDamage(res.subsystem, 68);
            }
            this.scene.remove(m.mesh);
            continue;
          }
          _v1.divideScalar(Math.max(0.01, d));
          _v2.copy(m.velocity).normalize();
          _v2.lerp(_v1, Math.min(1, dt * m.turnRate)).normalize();
          m.velocity.copy(_v2).multiplyScalar(m.speed);
        } else {
          m.targetId = null;
        }
      }

      m.position.addScaledVector(m.velocity, dt);
      m.mesh.position.copy(m.position);
      _v3.copy(m.position).add(m.velocity);
      m.mesh.lookAt(_v3);

      // Thick curving white rocket smoke trail ribbon!
      m.smokeAccum += dt;
      if (m.smokeAccum >= 0.016) {
        m.smokeAccum = 0;
        this.spawnParticle(
          m.position.x,
          m.position.y,
          m.position.z,
          (Math.random() - 0.5) * 3,
          (Math.random() - 0.5) * 3,
          (Math.random() - 0.5) * 3,
          1.35,
          3.4,
          1.55,
          0xf1f5f9
        );
        this.spawnParticle(
          m.position.x,
          m.position.y,
          m.position.z,
          0,
          0,
          0,
          0.95,
          -0.6,
          0.16,
          0xff9d33
        );
      }
      keep.push(m);
    }
    this.missiles = keep;
  }

  private updateTracers(dt: number): void {
    const keep: TracerEntity[] = [];
    for (const tr of this.tracers) {
      tr.life += dt;
      if (tr.life >= tr.maxLife) continue;
      tr.position.addScaledVector(tr.velocity, dt);

      if (tr.ownerIsPlayer) {
        let hit = false;
        for (const b of this.bandits) {
          if (!b.alive) continue;
          if (b.position.distanceToSquared(tr.position) < 16 * 16) {
            this.spawnExplosion(tr.position, 8);
            this.applyJetDamage(b, 14, '30MM');
            this.sound.playCritCrack(0);
            hit = true;
            break;
          }
        }
        if (!hit && this.fortress.active && !this.fortress.dying) {
          for (const s of this.fortress.subsystems) {
            if (!s.alive) continue;
            if (s.worldPos.distanceToSquared(tr.position) < 18 * 18) {
              this.spawnExplosion(tr.position, 8);
              this.applySubsystemDamage(s, 14);
              this.sound.playCritCrack(0);
              hit = true;
              break;
            }
          }
        }
        if (hit) continue;
      } else if (this.player.alive) {
        if (this.player.position.distanceToSquared(tr.position) < 10.5 * 10.5) {
          this.spawnExplosion(tr.position, 6);
          this.applyJetDamage(this.player, 6, 'ENEMY_FIRE');
          continue;
        }
      }
      keep.push(tr);
    }
    this.tracers = keep;
  }

  private updateFlares(dt: number): void {
    const keep: FlareEntity[] = [];
    for (const f of this.flares) {
      f.life += dt;
      if (f.life >= f.maxLife) continue;
      f.velocity.y -= 11 * dt;
      f.velocity.multiplyScalar(Math.pow(0.82, dt));
      f.position.addScaledVector(f.velocity, dt);
      f.smokeAccum += dt;
      if (f.smokeAccum >= 0.04) {
        f.smokeAccum = 0;
        this.spawnParticle(
          f.position.x,
          f.position.y,
          f.position.z,
          0,
          1.2,
          0,
          1.1,
          2.8,
          0.9,
          0xe2e8f0
        );
      }
      keep.push(f);
    }
    this.flares = keep;
  }

  private applySubsystemDamage(sub: FortressSubsystem, dmg: number): void {
    if (!sub.alive) return;
    sub.hp -= dmg;
    if (sub.hp > 0) return;

    sub.hp = 0;
    sub.alive = false;
    sub.mesh.visible = false;
    this.splashes++;
    this.score += sub.kind === 'SWBM' ? 2000 : sub.kind === 'ENG' ? 2500 : 1200;
    this.bestSplashes = saveSkyDuelBestSplashes(this.splashes);

    this.spawnExplosion(sub.worldPos, 48);
    this.sound.playExplosion('tank');
    this.addShake(1.1);
    if (!this.reducedMotion) this.hitStopTimer = 0.045;
    this.pushStamp('SYS', 'DESTROYED', 'danger');

    if (sub.kind === 'ENG') {
      this.pushRadio('FORTRESS CREW', 'enemy', "Dammit! Smoke's pouring into the bridge!", 3.6);
    }

    const remaining = this.fortress.subsystems.filter((s) => s.alive).length;
    if (remaining === 0 && !this.fortress.dying) {
      this.fortress.dying = true;
      this.fortress.deathTimer = 0;
      this.pushRadio(
        'AWACS CRUX',
        'ally',
        'All fortress systems destroyed! OBSIDIAN-7 going down!',
        4.0
      );
      this.splashBanner = {
        id: this.nextId++,
        label: 'OBSIDIAN-7 DOWN',
        subtitle: 'AIRBORNE FORTRESS NEUTRALIZED',
        wave: this.wave,
      };
      this.splashBannerTimer = 3.8;
    } else {
      this.splashBanner = {
        id: this.nextId++,
        label: `${sub.label} DESTROYED`,
        subtitle: `${remaining} SUBSYSTEMS REMAINING`,
        wave: this.wave,
      };
      this.splashBannerTimer = 1.9;
    }
    this.emitHud();
  }

  private applyJetDamage(target: JetActor, dmg: number, weapon: string): void {
    if (!target.alive) return;
    target.hp -= dmg;
    target.hitFlash = 1.0;

    if (target.isPlayer) {
      this.sound.playPlayerHit();
      this.addShake(0.65);
      if (target.hp <= 0) {
        target.hp = 0;
        target.alive = false;
        this.spawnExplosion(target.position, 55);
        this.spawnDebrisBreakup(target.position, target.forward, target.speed);
        this.gameOver = true;
        this.victory = false;
        this.bestSplashes = saveSkyDuelBestSplashes(this.splashes);
        this.emitHud();
      }
      return;
    }

    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      this.splashes++;
      this.score += weapon === 'MISSILE' ? 1200 : 1500;
      this.bestSplashes = saveSkyDuelBestSplashes(this.splashes);
      this.scene.remove(target.model.root);

      this.spawnExplosion(target.position, 62);
      this.spawnDebrisBreakup(target.position, target.forward, target.speed);
      this.sound.playExplosion('tank');
      this.sound.playClutchFanfare();
      this.addShake(1.3);
      if (!this.reducedMotion) this.hitStopTimer = 0.055;
      this.pushStamp('TGT', 'DESTROYED', 'danger');

      this.splashBanner = {
        id: this.nextId++,
        label: `SPLASH ${this.splashes}`,
        subtitle: `${target.callsign} DOWN · ${weapon === 'MISSILE' ? 'FOX-2 KILL' : '30MM GUNS KILL'}`,
        wave: this.wave,
      };
      this.splashBannerTimer = 2.6;
      this.emitHud();
    }
  }

  private spawnExplosion(pos: THREE.Vector3, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.5) * Math.PI;
      const spd = 8 + Math.random() * 52;
      const isFire = i % 3 !== 0;
      this.spawnParticle(
        pos.x,
        pos.y,
        pos.z,
        Math.cos(a) * Math.cos(e) * spd,
        Math.sin(e) * spd,
        Math.sin(a) * Math.cos(e) * spd,
        isFire ? 3.2 + Math.random() * 3.8 : 4.2 + Math.random() * 4.5,
        isFire ? 4.5 : 8.5,
        isFire ? 0.55 + Math.random() * 0.45 : 1.6 + Math.random() * 1.1,
        isFire ? (Math.random() < 0.4 ? 0xfff5c0 : 0xff7a1a) : 0x262626
      );
    }
  }

  private spawnDebrisBreakup(pos: THREE.Vector3, forward: THREE.Vector3, speed: number): void {
    let spawned = 0;
    for (const d of this.debris) {
      if (d.active) continue;
      d.active = true;
      d.position.copy(pos);
      d.velocity
        .copy(forward)
        .multiplyScalar(speed * (0.25 + Math.random() * 0.45))
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 38,
            (Math.random() - 0.2) * 28,
            (Math.random() - 0.5) * 38
          )
        );
      d.rotVel.set(
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 8
      );
      d.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      d.scale = 0.8 + Math.random() * 1.9;
      d.life = 0;
      d.maxLife = 4.2 + Math.random() * 2.5;
      d.smokeAccum = 0;
      if (++spawned >= 16) break;
    }
  }

  private emitContrails(jet: JetActor, dt: number): void {
    jet.contrailAccum += dt;
    if (jet.contrailAccum < 0.022) return;
    jet.contrailAccum = 0;

    const intensity = Math.min(1, Math.max(0.28, (jet.gLoad - 1.2) * 0.45));
    const span = jet.isPlayer ? 5.65 : 5.4;
    for (const side of [-1, 1]) {
      _v4
        .copy(jet.position)
        .addScaledVector(jet.right, side * span)
        .addScaledVector(jet.forward, -1.6);
      this.spawnParticle(
        _v4.x,
        _v4.y,
        _v4.z,
        0,
        0,
        0,
        0.55 + intensity * 0.35,
        1.1,
        0.82,
        0xf8fafc
      );
    }
    if (jet.afterburner) {
      _v4.copy(jet.position).addScaledVector(jet.forward, -6.5);
      this.spawnParticle(_v4.x, _v4.y, _v4.z, 0, 0, 0, 0.9, 1.8, 0.42, 0xe8d5ff);
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    grow: number,
    maxLife: number,
    hex: number
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    p.grow = grow;
    p.life = 0;
    p.maxLife = maxLife;
    p.color.setHex(hex);
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.size += p.grow * dt;
    }
  }

  private updateDebris(dt: number): void {
    for (const d of this.debris) {
      if (!d.active) continue;
      d.life += dt;
      if (d.life >= d.maxLife || d.position.y < OCEAN_Y + 1) {
        d.active = false;
        continue;
      }
      d.velocity.y -= 28 * dt;
      d.position.addScaledVector(d.velocity, dt);
      d.rotation.x += d.rotVel.x * dt;
      d.rotation.y += d.rotVel.y * dt;
      d.rotation.z += d.rotVel.z * dt;
      d.smokeAccum += dt;
      if (d.smokeAccum >= 0.05) {
        d.smokeAccum = 0;
        this.spawnParticle(
          d.position.x,
          d.position.y,
          d.position.z,
          0,
          2,
          0,
          1.8,
          3.8,
          1.4,
          0x262626
        );
      }
    }
  }

  private addShake(val: number): void {
    if (this.reducedMotion) return;
    this.shakeIntensity = Math.min(2.4, this.shakeIntensity + val);
  }

  // =========================================================================
  // CAMERA & VISUAL SYNC
  // =========================================================================

  private updateCamera(dt: number): void {
    // Dramatic sweeping death-spiral orbit when OBSIDIAN-7 goes down!
    if (this.fortress.active && this.fortress.dying) {
      const ang = this.animTime * 0.42;
      const desiredPos = _v2.set(
        this.fortress.position.x + Math.cos(ang) * 230,
        this.fortress.position.y + 72,
        this.fortress.position.z + Math.sin(ang) * 230
      );
      this.camPos.lerp(desiredPos, 1 - Math.exp(-3.2 * dt));
      this.camLook.lerp(this.fortress.position, 1 - Math.exp(-5.0 * dt));
      this.camera.up.lerp(_worldUp, 1 - Math.exp(-3.5 * dt)).normalize();
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    const p = this.player;
    const tgtRes = this.resolveTargetPosition(this.primaryTargetId);

    if (this.cameraMode === 'cinematic' && tgtRes && p.alive) {
      _v1.subVectors(tgtRes.pos, p.position).normalize();
      const desiredPos = _v2
        .copy(p.position)
        .addScaledVector(_v1, -30)
        .addScaledVector(p.up, 7.6)
        .addScaledVector(p.right, Math.sin(this.animTime * 0.45) * 4.2);
      desiredPos.y = Math.max(FLOOR_ALTITUDE - 12, desiredPos.y);

      const desiredLook = _v3
        .copy(p.position)
        .addScaledVector(p.forward, 16)
        .lerp(_v4.copy(tgtRes.pos), 0.36);

      this.camPos.lerp(desiredPos, 1 - Math.exp(-5.2 * dt));
      this.camLook.lerp(desiredLook, 1 - Math.exp(-6.8 * dt));
      this.camera.up.lerp(_worldUp, 1 - Math.exp(-3.5 * dt)).normalize();
    } else {
      const dist = p.afterburner ? 31 : 25;
      const desiredPos = _v2
        .copy(p.position)
        .addScaledVector(p.forward, -dist)
        .addScaledVector(p.up, 6.4);
      const desiredLook = _v3.copy(p.position).addScaledVector(p.forward, 62);
      this.camPos.lerp(desiredPos, 1 - Math.exp(-8.0 * dt));
      this.camLook.lerp(desiredLook, 1 - Math.exp(-9.5 * dt));
      this.camera.up.lerp(p.up, 1 - Math.exp(-5.5 * dt)).normalize();
    }

    let sx = 0;
    let sy = 0;
    if (this.shakeIntensity > 0.01) {
      sx = (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      sy = (Math.random() - 0.5) * this.shakeIntensity * 1.1;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 3.8);
    }

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);

    const targetFov = p.afterburner ? 63 : p.gearDown ? 50 : 54;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private syncVisuals(dt: number): void {
    const syncJet = (j: JetActor) => {
      if (!j.alive) {
        j.model.root.visible = false;
        return;
      }
      j.model.root.visible = true;
      j.model.root.position.copy(j.position);
      j.model.root.quaternion.copy(j.quaternion);

      const abScale = j.afterburner ? 2.15 + Math.sin(this.animTime * 48) * 0.18 : 1.05;
      for (const ab of j.model.afterburners) {
        ab.scale.set(1.05, abScale, 1.05);
      }
      for (const abIn of j.model.afterburnerInner) {
        abIn.scale.set(1, j.afterburner ? 1.85 : 0.9, 1);
      }
      j.model.muzzleFlash.visible = j.fireCooldown > 0.032;

      const gearVisible = j.gearAnim > 0.04;
      for (const st of j.gearStruts) {
        st.visible = gearVisible;
        st.rotation.x = (1 - j.gearAnim) * (Math.PI / 2);
      }

      if (j.isPlayer) {
        for (let i = 0; i < j.pylonMissiles.length; i++) {
          j.pylonMissiles[i].visible = i < this.missileStock;
        }
      }

      const vaporAlpha = Math.max(0, Math.min(0.42, (j.gLoad - 2.3) * 0.18));
      (j.vaporConeLeft.material as THREE.MeshBasicMaterial).opacity = vaporAlpha;
      (j.vaporConeRight.material as THREE.MeshBasicMaterial).opacity = vaporAlpha;
    };

    syncJet(this.player);
    for (const b of this.bandits) syncJet(b);

    const ocMap = (this.oceanMesh.material as THREE.MeshStandardMaterial).map;
    if (ocMap) {
      ocMap.offset.x += dt * 0.015;
      ocMap.offset.y += dt * 0.008;
    }

    let pCount = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(0, 0, 0);
      const t = p.life / p.maxLife;
      const sc = Math.max(0.08, p.size * (1 - t * 0.72));
      _dummy.scale.setScalar(sc);
      _dummy.updateMatrix();
      this.particleInstanced.setMatrixAt(pCount, _dummy.matrix);
      this.particleInstanced.setColorAt(pCount, p.color);
      pCount++;
    }
    this.particleInstanced.count = pCount;
    this.particleInstanced.instanceMatrix.needsUpdate = true;
    if (this.particleInstanced.instanceColor) {
      this.particleInstanced.instanceColor.needsUpdate = true;
    }

    let tCount = 0;
    for (const tr of this.tracers) {
      if (tCount >= MAX_TRACERS) break;
      _dummy.position.copy(tr.position);
      _v1.copy(tr.position).add(tr.velocity);
      _dummy.lookAt(_v1);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this.tracerInstanced.setMatrixAt(tCount, _dummy.matrix);
      _color.setHex(tr.ownerIsPlayer ? 0xffe484 : 0xff6b57);
      this.tracerInstanced.setColorAt(tCount, _color);
      tCount++;
    }
    this.tracerInstanced.count = tCount;
    this.tracerInstanced.instanceMatrix.needsUpdate = true;
    if (this.tracerInstanced.instanceColor) {
      this.tracerInstanced.instanceColor.needsUpdate = true;
    }

    let dCount = 0;
    for (const d of this.debris) {
      if (!d.active) continue;
      _dummy.position.copy(d.position);
      _dummy.rotation.copy(d.rotation);
      _dummy.scale.setScalar(d.scale);
      _dummy.updateMatrix();
      this.debrisInstanced.setMatrixAt(dCount++, _dummy.matrix);
    }
    this.debrisInstanced.count = dCount;
    this.debrisInstanced.instanceMatrix.needsUpdate = true;

    let fCount = 0;
    for (const f of this.flares) {
      if (fCount >= MAX_FLARES) break;
      _dummy.position.copy(f.position);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(Math.max(0.2, 1.2 - f.life * 0.45));
      _dummy.updateMatrix();
      this.flareInstanced.setMatrixAt(fCount++, _dummy.matrix);
    }
    this.flareInstanced.count = fCount;
    this.flareInstanced.instanceMatrix.needsUpdate = true;
  }

  private emitHud(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const margin = 46;

    const rawRad = Math.atan2(this.player.forward.x, -this.player.forward.z);
    const headingDeg = ((THREE.MathUtils.radToDeg(rawRad) % 360) + 360) % 360;

    let closestDist = 9999;
    const targets: SkyDuelTargetHud[] = [];

    const pushTarget = (
      id: string,
      callsign: string,
      kind: SkyDuelTargetKind,
      worldPos: THREE.Vector3,
      forward: THREE.Vector3 | null,
      speed: number,
      hp: number,
      maxHp: number
    ) => {
      const dist = Math.round(worldPos.distanceTo(this.player.position));
      if (dist < closestDist) closestDist = dist;

      _projVec.copy(worldPos).project(this.camera);
      const behind = _projVec.z > 1;
      const sx = (_projVec.x * 0.5 + 0.5) * w;
      const sy = (-_projVec.y * 0.5 + 0.5) * h;

      let leadX = sx;
      let leadY = sy;
      if (forward && speed > 0) {
        const tLead = Math.min(1.0, dist / TRACER_SPEED);
        _v2.copy(worldPos).addScaledVector(forward, speed * tLead).project(this.camera);
        leadX = (_v2.x * 0.5 + 0.5) * w;
        leadY = (-_v2.y * 0.5 + 0.5) * h;
      }

      const offscreen = behind || sx < 18 || sx > w - 18 || sy < 18 || sy > h - 18;
      let arrowX = sx;
      let arrowY = sy;
      let arrowAngleDeg = 0;

      if (offscreen) {
        let dx = sx - w * 0.5;
        let dy = sy - h * 0.5;
        if (behind) {
          dx = -dx;
          dy = -dy;
        }
        const ang = Math.atan2(dy, dx);
        const rx = w * 0.5 - margin;
        const ry = h * 0.5 - margin;
        const scale = Math.min(
          Math.abs(Math.cos(ang)) > 1e-4 ? rx / Math.abs(Math.cos(ang)) : 9999,
          Math.abs(Math.sin(ang)) > 1e-4 ? ry / Math.abs(Math.sin(ang)) : 9999
        );
        arrowX = w * 0.5 + Math.cos(ang) * Math.min(scale, rx);
        arrowY = h * 0.5 + Math.sin(ang) * Math.min(scale, ry);
        arrowAngleDeg = THREE.MathUtils.radToDeg(ang) + 90;
      }

      const isPrimary = id === this.primaryTargetId;
      targets.push({
        id,
        callsign,
        kind,
        screenX: sx,
        screenY: sy,
        leadX,
        leadY,
        offscreen,
        arrowX,
        arrowY,
        arrowAngleDeg,
        distanceM: dist,
        hp: Math.ceil(hp),
        maxHp: Math.ceil(maxHp),
        lockState:
          !isPrimary || this.lockProgress <= 0.04
            ? 'none'
            : this.lockProgress >= 0.96
            ? 'locked'
            : 'acquiring',
        lockProgress: isPrimary ? this.lockProgress : 0,
        isPrimary,
      });
    };

    for (const b of this.bandits) {
      if (!b.alive) continue;
      pushTarget(b.id, b.callsign, 'bandit', b.position, b.forward, b.speed, b.hp, b.maxHp);
    }

    if (this.fortress.active && !this.fortress.dying) {
      for (const s of this.fortress.subsystems) {
        if (!s.alive) continue;
        pushTarget(s.id, s.label, s.kind, s.worldPos, null, 0, s.hp, s.maxHp);
      }
    }

    const incomingMissile = this.missiles.some(
      (m) => !m.ownerIsPlayer && m.targetId === this.player.id
    );
    const totalSub = this.fortress.subsystems.length;
    const aliveSub = this.fortress.subsystems.filter((s) => s.alive).length;
    const swbmAlive = this.fortress.subsystems.filter((s) => s.alive && s.kind === 'SWBM').length;

    this.callbacks.onHudUpdate({
      running: !this.paused && !this.gameOver,
      gameOver: this.gameOver,
      victory: this.victory,
      encounter: this.encounter,
      wave: this.wave,
      splashes: this.splashes,
      bestSplashes: this.bestSplashes,
      score: this.score,
      headingDeg,
      speedKnots: Math.round(this.player.speed * 5.2),
      altitudeFt: Math.round((this.player.position.y - OCEAN_Y) * 28),
      gLoad: Number(this.player.gLoad.toFixed(1)),
      hp: Math.ceil(this.player.hp),
      maxHp: Math.ceil(this.player.maxHp),
      missiles: this.missileStock,
      maxMissiles: this.maxMissiles,
      missileReloadPct: this.missileStock < this.maxMissiles ? this.missileReloadTimer / 3.8 : 1,
      flares: this.flaresStock,
      maxFlares: this.maxFlares,
      flareCooldownPct: Math.max(0, 1 - this.flareCooldown / 2.6),
      afterburner: this.player.afterburner,
      gearDown: this.player.gearDown,
      cannonHeat: this.cannonHeat,
      cannonOverheated: this.cannonOverheated,
      threatActive: incomingMissile || closestDist < 310,
      threatDistanceM: closestDist === 9999 ? 0 : closestDist,
      cameraMode: this.cameraMode,
      incomingMissile,
      banditsAlive: this.bandits.filter((b) => b.alive).length,
      fortressActive: this.fortress.active,
      fortressName: this.fortress.name,
      fortressSubsystemsAlive: aliveSub,
      fortressSubsystemsTotal: totalSub,
      fortressSwbmAlive: swbmAlive,
      fortressHpPct: totalSub > 0 ? Math.round((aliveSub / totalSub) * 100) : 0,
      fortressDying: this.fortress.dying,
      swbmCountdown: this.fortress.swbmCountdown,
      swbmBlastActive: this.fortress.swbmBlastTimer > 0,
      targets,
      splashBanner: this.splashBanner,
      radioBanner: this.radioBanner,
      statusStamp: this.statusStamp,
    });
  }
}
