import * as THREE from 'three';
import { SoundEngine } from '../audio';
import { FuelDepot3DModel, Shared3DAssets, Tank3DModel, WarthogModel } from '../models3d';
import { createSandstoneRockTextures } from '../textures3d';
import { GameSettings } from '../types';
import {
  ARENA_HALF_SIZE,
  BOMB_SITES,
  DEFUSE_BASE_SECONDS,
  DEFUSE_EOD_SECONDS,
  FLIGHT_CRUISE_ALT,
  MESA_PILLARS,
  NEUTRAL_DEPOTS,
  PLANT_BASE_SECONDS,
  PLANT_SECURED_SECONDS,
  ROUNDS_TO_WIN,
  STRIKE_WEAPONS,
} from './arenaConfig';
import { CanyonStrikeDirector, PlayerControlInput } from './CanyonStrikeDirector';
import {
  CanyonStrikeHudSnapshot,
  RadioCommandId,
  StrikeCallout,
  StrikeKitId,
  StrikeSiteId,
  StrikeTeam,
  StrikeUtilityId,
  StrikeWeaponId,
} from './types';

interface ActiveCallout {
  id: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  text: string;
  color: string;
  age: number;
  maxAge: number;
}

interface PilotVisual {
  id: string;
  jet: WarthogModel;
  teamRing: THREE.Mesh;
  localRing: THREE.Mesh;
  payloadBeacon: THREE.Mesh;
  shieldShell: THREE.Mesh;
}

export interface CanyonStrikeEngineCallbacks {
  onHudUpdate: (snapshot: CanyonStrikeHudSnapshot) => void;
  onBuyToggle?: () => void;
  onPauseToggle?: () => void;
  onRadioSent?: (cmd: RadioCommandId) => void;
}

export class CanyonStrike3DEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: CanyonStrikeEngineCallbacks;
  private readonly sound = new SoundEngine();
  public readonly director: CanyonStrikeDirector;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private assets: Shared3DAssets;
  private disposables: Array<{ dispose: () => void }> = [];

  // Lighting for dynamic plant / tension shift
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private fog!: THREE.Fog;
  private readonly normalSkyColor = new THREE.Color(0xdcb48d);
  private readonly plantedSkyColor = new THREE.Color(0x523468);
  private readonly tempColor = new THREE.Color();

  // Dynamic arena landmarks
  private siteRadarDish: THREE.Group | null = null;
  private siteStatusRings: Record<StrikeSiteId, THREE.Mesh> = {} as Record<StrikeSiteId, THREE.Mesh>;
  private plantedBeaconGroup!: THREE.Group;
  private plantedBeaconBeam!: THREE.Mesh;
  private plantedBeaconHalo!: THREE.Mesh;
  private depotModels = new Map<string, FuelDepot3DModel>();
  private depotCraters = new Map<string, THREE.Mesh>();

  // Dynamic actors & pools
  private pilotVisuals = new Map<string, PilotVisual>();
  private lockReticle!: THREE.Group;
  private tankPool: Tank3DModel[] = [];
  private infantryInstanced!: THREE.InstancedMesh;
  private projInstanced!: THREE.InstancedMesh;
  private railInstanced!: THREE.InstancedMesh;
  private particleInstanced!: THREE.InstancedMesh;
  private smokeGroup = new THREE.Group();
  private smokeMeshes: THREE.Mesh[] = [];
  private napalmGroup = new THREE.Group();
  private napalmMeshes: THREE.Mesh[] = [];
  private salvageGroup = new THREE.Group();
  private salvageMeshes: THREE.Mesh[] = [];
  private droppedPayloadMesh!: THREE.Mesh;

  // Reusable math objects
  private readonly dummy = new THREE.Object3D();
  private readonly instColor = new THREE.Color();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(0, 0);
  private readonly aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLIGHT_CRUISE_ALT);
  private readonly aimHit = new THREE.Vector3();
  private readonly camTarget = new THREE.Vector3(0, 0, 0);
  private readonly camPos = new THREE.Vector3(0, 44, 128);
  private readonly projVec = new THREE.Vector3();

  // Input state
  private keys = new Set<string>();
  private pointerDown = false;
  private hasPointerMoved = false;
  private touchMove = { x: 0, z: 0 };
  private touchFiring = false;
  private touchSkim = false;
  private touchAfterburn = false;

  // Loop & FX state
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private hudEmitAccum = 0;
  private paused = false;
  private destroyed = false;
  private hitStopTimer = 0;
  private shakeIntensity = 0;
  private reducedMotion = false;
  private reduceFlashes = false;
  private animTime = 0;
  private callouts: ActiveCallout[] = [];
  private nextCalloutId = 1;
  private roomCode: string | null = null;
  private roomHumansCount = 1;

  // Bound DOM listeners
  private readonly onResizeBound: () => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;

  constructor(
    container: HTMLElement,
    callbacks: CanyonStrikeEngineCallbacks,
    callsign = 'WARTHOG-1',
    team: StrikeTeam = 'attackers',
    settings?: GameSettings,
    matchOptions?: { roundsToWin?: number; startingCredits?: number }
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.director = new CanyonStrikeDirector(callsign, team, matchOptions);

    if (settings) {
      this.reducedMotion = settings.reducedMotion;
      this.reduceFlashes = settings.reduceFlashes;
    }

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = false;
    container.appendChild(this.renderer.domElement);

    const maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy?.() || 1);
    this.assets = new Shared3DAssets(false, maxAniso);

    this.scene = new THREE.Scene();
    this.scene.background = this.normalSkyColor.clone();
    this.fog = new THREE.Fog(0xdcb48d, 85, 225);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 420);
    this.camera.position.copy(this.camPos);

    this.setupLighting();
    this.buildArenaEnvironment();
    this.buildDynamicPools();
    this.buildPilotVisuals();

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
    this.emitHudSnapshot();
    this.rafId = requestAnimationFrame((now) => this.tick(now));
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0xffe6cc, 0x7a4c32, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.55);
    this.sunLight.position.set(68, 110, 52);
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.45);
    rimLight.position.set(-70, 50, -80);
    this.scene.add(rimLight);
  }

  private buildArenaEnvironment(): void {
    const rockTex = createSandstoneRockTextures(2);
    this.track(rockTex.map);
    this.track(rockTex.bumpMap);
    if (rockTex.roughnessMap) this.track(rockTex.roughnessMap);

    // 1. Desert Basin Floor (240x240 playable + rim apron)
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 512;
    floorCanvas.height = 512;
    const fctx = floorCanvas.getContext('2d');
    if (fctx) {
      const grad = fctx.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, '#c89566');
      grad.addColorStop(0.5, '#ba8455');
      grad.addColorStop(1, '#ae7749');
      fctx.fillStyle = grad;
      fctx.fillRect(0, 0, 512, 512);

      // Subtle tactical grid & dune ripples
      fctx.strokeStyle = 'rgba(92, 53, 28, 0.16)';
      fctx.lineWidth = 1;
      for (let i = 0; i <= 512; i += 32) {
        fctx.beginPath();
        fctx.moveTo(i, 0);
        fctx.lineTo(i, 512);
        fctx.stroke();
        fctx.beginPath();
        fctx.moveTo(0, i);
        fctx.lineTo(512, i);
        fctx.stroke();
      }
      // Subtle sandy noise specks
      for (let i = 0; i < 1600; i++) {
        fctx.fillStyle = i % 2 === 0 ? 'rgba(255,232,198,0.09)' : 'rgba(78,42,22,0.09)';
        fctx.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 4, 2);
      }
    }
    const floorTex = this.track(new THREE.CanvasTexture(floorCanvas));
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(4, 4);

    const floorGeo = this.track(new THREE.PlaneGeometry(290, 290));
    const floorMat = this.track(
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.94,
        metalness: 0.04,
      })
    );
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    this.scene.add(floor);

    // Subtle playable boundary line (240x240)
    const borderGeo = this.track(new THREE.EdgesGeometry(new THREE.BoxGeometry(ARENA_HALF_SIZE * 2, 0.2, ARENA_HALF_SIZE * 2)));
    const borderMat = this.track(new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.35 }));
    const borderLine = new THREE.LineSegments(borderGeo, borderMat);
    borderLine.position.y = 0.25;
    this.scene.add(borderLine);

    // 2. Sculpted Perimeter Canyon Rim Cliffs around ±128
    const rimMat = this.track(
      new THREE.MeshStandardMaterial({
        map: rockTex.map,
        bumpMap: rockTex.bumpMap,
        bumpScale: 0.45,
        color: 0xa4633e,
        roughness: 0.92,
      })
    );
    const rimConfigs = [
      { x: 0, z: -134, w: 286, h: 30, d: 22 },
      { x: 0, z: 134, w: 286, h: 30, d: 22 },
      { x: -134, z: 0, w: 22, h: 30, d: 286 },
      { x: 134, z: 0, w: 22, h: 30, d: 286 },
    ];
    for (const r of rimConfigs) {
      const mesh = new THREE.Mesh(this.track(new THREE.BoxGeometry(r.w, r.h, r.d)), rimMat);
      mesh.position.set(r.x, r.h * 0.45, r.z);
      this.scene.add(mesh);
    }

    // 3. 7 Tall Flat-Topped Sandstone Mesa Pillars (LOS & tracer blockers)
    const mesaSideMat = this.track(
      new THREE.MeshStandardMaterial({
        map: rockTex.map,
        bumpMap: rockTex.bumpMap,
        bumpScale: 0.65,
        color: 0xb66f46,
        roughness: 0.9,
      })
    );
    const mesaCapMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xcf8c5c,
        roughness: 0.95,
      })
    );
    const mesaShadowMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x3b1f12,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );

    for (const m of MESA_PILLARS) {
      const group = new THREE.Group();
      group.position.set(m.x, 0, m.z);
      group.rotation.y = m.rotation;

      // Ground shadow skirt
      const skirt = new THREE.Mesh(this.track(new THREE.CircleGeometry(1, 20)), mesaShadowMat);
      skirt.rotation.x = -Math.PI / 2;
      skirt.position.y = 0.08;
      skirt.scale.set(m.radiusX * 1.18, m.radiusZ * 1.18, 1);
      group.add(skirt);

      // Lower sloped sandstone base
      const baseGeo = this.track(new THREE.CylinderGeometry(0.86, 1.05, m.height * 0.52, 12));
      const baseMesh = new THREE.Mesh(baseGeo, mesaSideMat);
      baseMesh.position.y = m.height * 0.26;
      baseMesh.scale.set(m.radiusX, 1, m.radiusZ);
      group.add(baseMesh);

      // Upper vertical mesa cliff
      const upperGeo = this.track(new THREE.CylinderGeometry(0.76, 0.88, m.height * 0.48, 12));
      const upperMesh = new THREE.Mesh(upperGeo, mesaSideMat);
      upperMesh.position.y = m.height * 0.76;
      upperMesh.scale.set(m.radiusX, 1, m.radiusZ);
      group.add(upperMesh);

      // Flat mesa cap plateau
      const capGeo = this.track(new THREE.CylinderGeometry(0.74, 0.78, 1.1, 12));
      const capMesh = new THREE.Mesh(capGeo, mesaCapMat);
      capMesh.position.y = m.height;
      capMesh.scale.set(m.radiusX, 1, m.radiusZ);
      group.add(capMesh);

      this.scene.add(group);
    }

    // 4. Site A (Radar Spire) & Site B (Fuel Silo)
    this.buildBombSiteA();
    this.buildBombSiteB();

    // 5. Planted Emerald Beacon Sky-Pillar
    this.plantedBeaconGroup = new THREE.Group();
    this.plantedBeaconGroup.visible = false;

    const beamGeo = this.track(new THREE.CylinderGeometry(1.1, 2.2, 72, 16, 1, true));
    const beamMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.plantedBeaconBeam = new THREE.Mesh(beamGeo, beamMat);
    this.plantedBeaconBeam.position.y = 36;
    this.plantedBeaconGroup.add(this.plantedBeaconBeam);

    const haloGeo = this.track(new THREE.RingGeometry(4.5, 6.4, 32));
    const haloMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.plantedBeaconHalo = new THREE.Mesh(haloGeo, haloMat);
    this.plantedBeaconHalo.rotation.x = -Math.PI / 2;
    this.plantedBeaconHalo.position.y = 1.2;
    this.plantedBeaconGroup.add(this.plantedBeaconHalo);

    this.scene.add(this.plantedBeaconGroup);

    // 6. Two Neutral Mid-Basin Fuel Depots (bombable for 12s Thermal Smoke Plume!)
    const craterMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x1f140e,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    for (const d of NEUTRAL_DEPOTS) {
      const model = this.assets.buildFuelDepotModel(false);
      model.root.position.set(d.x, 0, d.z);
      model.root.scale.setScalar(1.35);
      this.scene.add(model.root);
      this.depotModels.set(d.id, model);

      const crater = new THREE.Mesh(this.track(new THREE.CircleGeometry(5.2, 18)), craterMat);
      crater.rotation.x = -Math.PI / 2;
      crater.position.set(d.x, 0.14, d.z);
      crater.visible = false;
      this.scene.add(crater);
      this.depotCraters.set(d.id, crater);
    }

    // 7. Spawn Zone Markers (South Attackers / North Defenders)
    const makeSpawnPad = (z: number, hex: number) => {
      const pad = new THREE.Mesh(
        this.track(new THREE.RingGeometry(18, 19.6, 36)),
        this.track(
          new THREE.MeshBasicMaterial({
            color: hex,
            transparent: true,
            opacity: 0.25,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        )
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(0, 0.12, z);
      this.scene.add(pad);
    };
    makeSpawnPad(94, 0xf59e0b);
    makeSpawnPad(-94, 0x38bdf8);
  }

  private buildBombSiteA(): void {
    const site = BOMB_SITES.A;
    const group = new THREE.Group();
    group.position.set(site.x, 0, site.z);

    // Concrete helipad foundation
    const pad = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(8.2, 8.8, 0.7, 8)),
      this.track(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 }))
    );
    pad.position.y = 0.35;
    group.add(pad);

    // Radar Spire Tower
    const tower = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(1.1, 2.5, 11.5, 6)),
      this.track(new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5, roughness: 0.45 }))
    );
    tower.position.y = 6.1;
    group.add(tower);

    // Rotating Radar Dish Assembly
    const dishGroup = new THREE.Group();
    dishGroup.position.y = 12.6;
    const dish = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(5.6, 1.4, 0.55)),
      this.track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.4, roughness: 0.35 }))
    );
    dishGroup.add(dish);
    const tip = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.55, 8, 8)),
      this.track(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }))
    );
    tip.position.y = 1.1;
    dishGroup.add(tip);
    group.add(dishGroup);
    this.siteRadarDish = dishGroup;

    // Outer CCIP Capture Ring (radius 15.5)
    const ring = new THREE.Mesh(
      this.track(new THREE.RingGeometry(site.radius - 0.75, site.radius, 48)),
      this.track(
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.68,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      )
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.18;
    group.add(ring);

    // Perimeter Control Fill Disc
    const statusMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const statusRing = new THREE.Mesh(this.track(new THREE.CircleGeometry(site.radius - 0.8, 40)), statusMat);
    statusRing.rotation.x = -Math.PI / 2;
    statusRing.position.y = 0.14;
    group.add(statusRing);
    this.siteStatusRings.A = statusRing;

    this.scene.add(group);
  }

  private buildBombSiteB(): void {
    const site = BOMB_SITES.B;
    const group = new THREE.Group();
    group.position.set(site.x, 0, site.z);

    // Industrial Pad
    const pad = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(15, 0.7, 13)),
      this.track(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88 }))
    );
    pad.position.y = 0.35;
    group.add(pad);

    // Twin Fuel Silos
    const siloMat = this.track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.3, roughness: 0.45 }));
    const stripeMat = this.track(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 }));
    for (const offsetX of [-3.4, 3.4]) {
      const silo = new THREE.Mesh(this.track(new THREE.CylinderGeometry(2.5, 2.5, 9.2, 16)), siloMat);
      silo.position.set(offsetX, 5.0, 0);
      group.add(silo);
      const band = new THREE.Mesh(this.track(new THREE.CylinderGeometry(2.58, 2.58, 1.3, 16)), stripeMat);
      band.position.set(offsetX, 7.6, 0);
      group.add(band);
    }

    // Outer CCIP Capture Ring (radius 15.5)
    const ring = new THREE.Mesh(
      this.track(new THREE.RingGeometry(site.radius - 0.75, site.radius, 48)),
      this.track(
        new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.68,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      )
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.18;
    group.add(ring);

    const statusMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const statusRing = new THREE.Mesh(this.track(new THREE.CircleGeometry(site.radius - 0.8, 40)), statusMat);
    statusRing.rotation.x = -Math.PI / 2;
    statusRing.position.y = 0.14;
    group.add(statusRing);
    this.siteStatusRings.B = statusRing;

    this.scene.add(group);
  }

  private buildDynamicPools(): void {
    // 1. Ground Tanks Pool (4 tanks max per round)
    for (let i = 0; i < 6; i++) {
      const tank = this.assets.buildTankModel(false, false);
      tank.root.visible = false;
      tank.root.scale.setScalar(1.25);
      this.scene.add(tank.root);
      this.tankPool.push(tank);
    }

    // 2. Ground Infantry InstancedMesh (up to 32 soldiers)
    const infGeo = this.track(new THREE.CylinderGeometry(0.42, 0.52, 1.7, 6));
    const infMat = this.track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }));
    this.infantryInstanced = new THREE.InstancedMesh(infGeo, infMat, 32);
    this.infantryInstanced.count = 0;
    this.infantryInstanced.frustumCulled = false;
    this.scene.add(this.infantryInstanced);

    // 3. Standard Projectiles InstancedMesh (tracers, AP, rockets, missiles, ground AA)
    const projGeo = this.track(new THREE.BoxGeometry(0.32, 0.32, 2.8));
    const projMat = this.track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.projInstanced = new THREE.InstancedMesh(projGeo, projMat, 240);
    this.projInstanced.count = 0;
    this.projInstanced.frustumCulled = false;
    this.scene.add(this.projInstanced);

    // 4. Twin Rail-Cannon Hyper-Velocity Slugs
    const railGeo = this.track(new THREE.BoxGeometry(0.46, 0.46, 9.5));
    const railMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xe879f9,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.95,
      })
    );
    this.railInstanced = new THREE.InstancedMesh(railGeo, railMat, 48);
    this.railInstanced.count = 0;
    this.railInstanced.frustumCulled = false;
    this.scene.add(this.railInstanced);

    // 5. Impact / Explosion Spark Particles
    const partGeo = this.track(new THREE.BoxGeometry(0.75, 0.75, 0.75));
    const partMat = this.track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.particleInstanced = new THREE.InstancedMesh(partGeo, partMat, 260);
    this.particleInstanced.count = 0;
    this.particleInstanced.frustumCulled = false;
    this.scene.add(this.particleInstanced);

    // 6. Smoke Clouds Pool
    this.scene.add(this.smokeGroup);
    const smokeGeo = this.track(new THREE.DodecahedronGeometry(1, 1));
    for (let i = 0; i < 12; i++) {
      const mat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0xcbd5e1,
          transparent: true,
          opacity: 0.62,
          roughness: 1,
          depthWrite: false,
        })
      );
      const mesh = new THREE.Mesh(smokeGeo, mat);
      mesh.visible = false;
      this.smokeGroup.add(mesh);
      this.smokeMeshes.push(mesh);
    }

    // 7. Napalm Pools
    this.scene.add(this.napalmGroup);
    const napalmGeo = this.track(new THREE.CircleGeometry(1, 24));
    for (let i = 0; i < 10; i++) {
      const mat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xf97316,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const mesh = new THREE.Mesh(napalmGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.napalmGroup.add(mesh);
      this.napalmMeshes.push(mesh);
    }

    // 8. Salvage Weapon Crates Pool
    this.scene.add(this.salvageGroup);
    const crateGeo = this.track(new THREE.OctahedronGeometry(1.75, 0));
    for (let i = 0; i < 8; i++) {
      const mat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0xc084fc,
          emissive: 0x7e22ce,
          emissiveIntensity: 0.9,
          metalness: 0.4,
          roughness: 0.25,
        })
      );
      const mesh = new THREE.Mesh(crateGeo, mat);
      mesh.visible = false;
      this.salvageGroup.add(mesh);
      this.salvageMeshes.push(mesh);
    }

    // 9. Dropped Thermobaric Payload Canister
    this.droppedPayloadMesh = new THREE.Mesh(
      this.track(new THREE.OctahedronGeometry(2.0, 0)),
      this.track(
        new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x059669,
          emissiveIntensity: 1.2,
          roughness: 0.2,
        })
      )
    );
    this.droppedPayloadMesh.visible = false;
    this.scene.add(this.droppedPayloadMesh);

    // 10. AIM-9X Radar Lock Reticle
    this.lockReticle = new THREE.Group();
    const reticleRing = new THREE.Mesh(
      this.track(new THREE.RingGeometry(3.4, 4.1, 4)),
      this.track(
        new THREE.MeshBasicMaterial({
          color: 0x34d399,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      )
    );
    reticleRing.rotation.x = -Math.PI / 2;
    this.lockReticle.add(reticleRing);
    this.lockReticle.visible = false;
    this.scene.add(this.lockReticle);
  }

  private buildPilotVisuals(): void {
    const ringGeo = this.track(new THREE.RingGeometry(2.8, 3.45, 28));
    const localRingGeo = this.track(new THREE.RingGeometry(3.75, 4.2, 32));
    const payloadGeo = this.track(new THREE.OctahedronGeometry(0.85, 0));
    const shieldGeo = this.track(new THREE.SphereGeometry(3.0, 14, 10));

    for (const p of this.director.pilots) {
      const jet = this.assets.buildWarthogModel(false);
      jet.root.scale.setScalar(1.12);

      const teamHex = p.team === 'attackers' ? 0xf59e0b : 0x38bdf8;
      const teamRing = new THREE.Mesh(
        ringGeo,
        this.track(
          new THREE.MeshBasicMaterial({
            color: teamHex,
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        )
      );
      teamRing.rotation.x = -Math.PI / 2;
      teamRing.position.y = -0.35;
      jet.root.add(teamRing);

      const localRing = new THREE.Mesh(
        localRingGeo,
        this.track(
          new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.85,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        )
      );
      localRing.rotation.x = -Math.PI / 2;
      localRing.position.y = -0.3;
      jet.root.add(localRing);

      const payloadBeacon = new THREE.Mesh(
        payloadGeo,
        this.track(
          new THREE.MeshBasicMaterial({
            color: 0x34d399,
          })
        )
      );
      payloadBeacon.position.set(0, 2.7, 0);
      payloadBeacon.visible = p.hasPayload;
      jet.root.add(payloadBeacon);

      const shieldShell = new THREE.Mesh(
        shieldGeo,
        this.track(
          new THREE.MeshBasicMaterial({
            color: 0x22d3ee,
            transparent: true,
            opacity: 0.14,
            wireframe: true,
            depthWrite: false,
          })
        )
      );
      shieldShell.visible = false;
      jet.root.add(shieldShell);

      this.scene.add(jet.root);
      this.pilotVisuals.set(p.id, {
        id: p.id,
        jet,
        teamRing,
        localRing,
        payloadBeacon,
        shieldShell,
      });
    }
  }

  // =========================================================================
  // PUBLIC API FOR REACT SHELL
  // =========================================================================

  public startNewMatch(
    callsign: string,
    team: StrikeTeam,
    matchOptions?: { roundsToWin?: number; startingCredits?: number }
  ): void {
    this.sound.unlock();
    this.director.initMatch(callsign, team, matchOptions);
    this.callouts = [];
    this.hitStopTimer = 0;
    this.shakeIntensity = 0;
    this.paused = false;
    this.emitHudSnapshot();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.keys.clear();
      this.pointerDown = false;
    }
  }

  public applySettings(settings: GameSettings): void {
    this.reducedMotion = settings.reducedMotion;
    this.reduceFlashes = settings.reduceFlashes;
    const cap =
      settings.graphicsQuality === 'performance'
        ? 1
        : settings.graphicsQuality === 'balanced'
        ? 1.5
        : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  public setRoomInfo(roomCode: string | null, humansCount: number): void {
    this.roomCode = roomCode;
    this.roomHumansCount = Math.max(1, humansCount);
    this.emitHudSnapshot();
  }

  public buyWeapon(weaponId: StrikeWeaponId): boolean {
    this.sound.unlock();
    const ok = this.director.buyWeapon(this.director.controlledPilotId, weaponId);
    if (ok) this.emitHudSnapshot();
    return ok;
  }

  public buyUtility(utilId: StrikeUtilityId): boolean {
    this.sound.unlock();
    const ok = this.director.buyUtility(this.director.controlledPilotId, utilId);
    if (ok) this.emitHudSnapshot();
    return ok;
  }

  public buyKit(kitId: StrikeKitId): boolean {
    this.sound.unlock();
    const ok = this.director.buyKit(this.director.controlledPilotId, kitId);
    if (ok) this.emitHudSnapshot();
    return ok;
  }

  public dropPayload(): boolean {
    const ok = this.director.dropPayload(this.director.controlledPilotId);
    if (ok) this.emitHudSnapshot();
    return ok;
  }

  public readyBuyPhase(): void {
    this.sound.unlock();
    this.director.readyBuyPhase();
    this.emitHudSnapshot();
  }

  public assumeWingmanControl(): boolean {
    const ok = this.director.assumeWingmanControl();
    if (ok) {
      this.sound.playPickup();
      this.emitHudSnapshot();
    }
    return ok;
  }

  public sendRadioCommand(cmd: RadioCommandId): void {
    this.director.sendRadioCommand(cmd);
    this.callbacks.onRadioSent?.(cmd);
    this.emitHudSnapshot();
  }

  public pushExternalRadio(sender: string, team: StrikeTeam, text: string): void {
    this.director.radioFeed = [
      {
        id: Math.floor(Math.random() * 1e9),
        sender,
        team,
        text,
        timestamp: this.animTime,
      },
      ...this.director.radioFeed,
    ].slice(0, 4);
    this.emitHudSnapshot();
  }

  public deployChaff(): void {
    this.director.deployChaffSmoke(this.director.controlledPilotId);
  }

  public deployEmp(): void {
    this.director.deploySolarEmp(this.director.controlledPilotId);
  }

  public deployNapalm(): void {
    this.director.deployNapalmMk82(this.director.controlledPilotId);
  }

  public triggerRoll(): void {
    this.director.triggerBarrelRoll(this.director.controlledPilotId);
  }

  // Mobile / Touch Controls hooks
  public setTouchMoveVector(x: number, z: number): void {
    this.touchMove.x = x;
    this.touchMove.z = z;
  }

  public setTouchFiring(firing: boolean): void {
    this.touchFiring = firing;
  }

  public setTouchSkim(skim: boolean): void {
    this.touchSkim = skim;
  }

  public setTouchAfterburn(afterburn: boolean): void {
    this.touchAfterburn = afterburn;
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);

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
  // INPUT HANDLERS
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
    if (code === 'KeyB') {
      e.preventDefault();
      this.callbacks.onBuyToggle?.();
      return;
    }
    if (this.paused) return;

    this.sound.unlock();
    this.keys.add(code);

    if (code === 'KeyC') {
      this.triggerRoll();
    } else if (code === 'KeyQ') {
      this.deployChaff();
    } else if (code === 'KeyR') {
      this.deployEmp();
    } else if (code === 'KeyF') {
      this.deployNapalm();
    } else if (code === 'KeyE') {
      this.assumeWingmanControl();
    } else if (code === 'KeyG') {
      this.dropPayload();
    } else if (code === 'Digit1') {
      this.sendRadioCommand('push_a');
    } else if (code === 'Digit2') {
      this.sendRadioCommand('push_b');
    } else if (code === 'Digit3') {
      this.sendRadioCommand('hold');
    } else if (code === 'Digit4') {
      this.sendRadioCommand('drop_payload');
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handlePointerMove(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.hasPointerMoved = true;
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.paused) return;
    this.sound.unlock();
    this.handlePointerMove(e);
    if (e.button === 0) {
      this.pointerDown = true;
    } else if (e.button === 2) {
      this.deployNapalm();
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.button === 0) {
      this.pointerDown = false;
    }
  }

  private collectPlayerInput(): PlayerControlInput {
    let moveX = this.touchMove.x;
    let moveZ = this.touchMove.z;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    let aimWorldX: number | null = null;
    let aimWorldZ: number | null = null;
    if (this.hasPointerMoved) {
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      if (this.raycaster.ray.intersectPlane(this.aimPlane, this.aimHit)) {
        aimWorldX = this.aimHit.x;
        aimWorldZ = this.aimHit.z;
      }
    }

    const skimHeld =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('ControlLeft') ||
      this.keys.has('KeyX') ||
      this.touchSkim;
    const afterburnHeld = this.keys.has('KeyV') || this.keys.has('AltLeft') || this.touchAfterburn;

    return {
      moveX,
      moveZ,
      aimWorldX,
      aimWorldZ,
      useMouseAim: this.hasPointerMoved,
      firing: this.pointerDown || this.keys.has('Space') || this.touchFiring,
      afterburner: afterburnHeld && !skimHeld,
      airbrake: skimHeld,
      focusSkim: skimHeld,
    };
  }

  // =========================================================================
  // MAIN 60FPS LOOP
  // =========================================================================

  private tick(nowMs: number): void {
    if (this.destroyed) return;
    this.rafId = requestAnimationFrame((t) => this.tick(t));

    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    if (!this.paused) {
      this.animTime += rawDt;

      // Micro hit-stop for 2.2x Deflection Crits
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      } else {
        const input = this.collectPlayerInput();
        this.director.step(rawDt, input);
        this.processSoundAndCalloutEvents();
      }

      this.updateCallouts(rawDt);
      this.updateSceneVisuals(rawDt);
      this.updateCamera(rawDt);

      this.hudEmitAccum += rawDt;
      if (this.hudEmitAccum >= 0.05) {
        this.hudEmitAccum = 0;
        this.emitHudSnapshot();
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  private processSoundAndCalloutEvents(): void {
    const ctrl = this.director.getControlledPilot();
    while (this.director.soundQueue.length > 0) {
      const ev = this.director.soundQueue.shift();
      if (!ev) break;

      const pan =
        typeof ev.x === 'number' ? Math.max(-0.85, Math.min(0.85, (ev.x - ctrl.x) / 65)) : 0;
      const dist =
        typeof ev.x === 'number' && typeof ev.z === 'number'
          ? Math.hypot(ev.x - ctrl.x, ev.z - ctrl.z)
          : 0;
      const isNear = dist < 115;

      switch (ev.type) {
        case 'gau8':
          if (isNear) this.sound.playGau8Pulse(ctrl.isFocused, false);
          break;
        case 'rail':
          this.sound.playRailCannon(pan);
          this.addShake(0.45);
          break;
        case 'rocket':
          if (isNear) this.sound.playTankAntiAirShot();
          break;
        case 'missile':
          this.sound.playBombDrop();
          break;
        case 'crit':
          this.sound.playCritCrack(pan);
          if (!this.reducedMotion) this.hitStopTimer = 0.042;
          this.addShake(0.55);
          break;
        case 'hit':
          if (isNear) this.sound.playArmorHit();
          break;
        case 'kill':
          this.sound.playExplosion('tank');
          this.addShake(0.95);
          break;
        case 'graze':
          this.sound.playGraze(4, pan);
          break;
        case 'roll':
          this.sound.playBarrelRoll();
          break;
        case 'chaff':
          this.sound.playChaffPop(pan);
          break;
        case 'emp':
          this.sound.playSolarEmp();
          this.addShake(0.6);
          break;
        case 'napalm':
          this.sound.playBombDetonation(false);
          this.addShake(0.65);
          break;
        case 'depot_boom':
          this.sound.playBombDetonation(true);
          this.addShake(1.2);
          break;
        case 'plant_start':
          this.sound.playPickup();
          break;
        case 'planted':
          this.sound.playFeverIgnite();
          this.addShake(0.7);
          break;
        case 'plant_tick':
          this.sound.playPlantTick(ev.urgency ?? 0.3);
          break;
        case 'defused':
          this.sound.playMissionComplete();
          break;
        case 'detonate':
          this.sound.playBombDetonation(true);
          this.addShake(1.8);
          break;
        case 'clutch':
          this.sound.playClutchFanfare();
          break;
        case 'buy':
          this.sound.playPickup();
          break;
        case 'callout':
          if (ev.text && typeof ev.x === 'number' && typeof ev.z === 'number') {
            this.callouts.push({
              id: this.nextCalloutId++,
              worldX: ev.x,
              worldY: FLIGHT_CRUISE_ALT + 3.2,
              worldZ: ev.z,
              text: ev.text,
              color: ev.color ?? '#38BDF8',
              age: 0,
              maxAge: 1.25,
            });
            if (this.callouts.length > 10) this.callouts.shift();
          }
          break;
      }
    }
  }

  private addShake(amount: number): void {
    if (this.reducedMotion) return;
    this.shakeIntensity = Math.min(2.0, this.shakeIntensity + amount);
  }

  private updateCallouts(dt: number): void {
    this.callouts = this.callouts.filter((c) => {
      c.age += dt;
      c.worldY += 2.2 * dt;
      return c.age < c.maxAge;
    });
  }

  private updateSceneVisuals(dt: number): void {
    // 1. Dynamic sky/fog tension shift when bomb is planted
    const targetSky = this.director.plantedSite ? this.plantedSkyColor : this.normalSkyColor;
    this.tempColor.copy(this.fog.color).lerp(targetSky, Math.min(1, dt * 2.5));
    this.fog.color.copy(this.tempColor);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.tempColor);
    }

    // 2. Site A spinning radar + site perimeter control colors
    if (this.siteRadarDish) {
      this.siteRadarDish.rotation.y += dt * 1.4;
    }
    for (const siteId of ['A', 'B'] as StrikeSiteId[]) {
      const mesh = this.siteStatusRings[siteId];
      if (!mesh) continue;
      const mat = mesh.material as THREE.MeshBasicMaterial;
      const ctrl = this.director.siteControl[siteId];
      if (ctrl === 'attackers') {
        mat.color.setHex(0xf59e0b);
        mat.opacity = 0.24;
      } else if (ctrl === 'defenders') {
        mat.color.setHex(0x38bdf8);
        mat.opacity = 0.24;
      } else if (ctrl === 'contested') {
        mat.color.setHex(0xfde047);
        mat.opacity = 0.22 + Math.sin(this.animTime * 8) * 0.08;
      } else {
        mat.color.setHex(siteId === 'A' ? 0x38bdf8 : 0xf59e0b);
        mat.opacity = 0.1;
      }
    }

    // 3. Planted Emerald Beacon Sky-Pillar
    if (this.director.plantedSite) {
      const site = BOMB_SITES[this.director.plantedSite];
      this.plantedBeaconGroup.visible = true;
      this.plantedBeaconGroup.position.set(site.x, 0, site.z);
      const urgency = 1 - Math.max(0, Math.min(1, this.director.bombTimer / 35));
      const pulse = 0.8 + Math.sin(this.animTime * (5 + urgency * 18)) * 0.28;
      this.plantedBeaconBeam.scale.set(pulse, 1, pulse);
      this.plantedBeaconHalo.rotation.z += dt * (2 + urgency * 6);
      const haloScale = 1 + Math.sin(this.animTime * (4 + urgency * 14)) * 0.18;
      this.plantedBeaconHalo.scale.setScalar(haloScale);
    } else {
      this.plantedBeaconGroup.visible = false;
    }

    // 4. Neutral Depots intact vs crater
    for (const d of NEUTRAL_DEPOTS) {
      const intact = this.director.depotIntact[d.id] ?? true;
      const model = this.depotModels.get(d.id);
      const crater = this.depotCraters.get(d.id);
      if (model) model.root.visible = intact;
      if (crater) crater.visible = !intact;
    }

    // 5. Pilots (live state or Killcam playback frame!)
    const kcFrame = this.director.getCurrentKillcamFrame();
    const controlled = this.director.getControlledPilot();

    for (const p of this.director.pilots) {
      const vis = this.pilotVisuals.get(p.id);
      if (!vis) continue;

      const kcPilot = kcFrame?.pilots.find((kp) => kp.id === p.id);
      const alive = kcPilot ? kcPilot.alive : p.alive;
      vis.jet.root.visible = alive;
      if (!alive) continue;

      const x = kcPilot ? kcPilot.x : p.x;
      const y = kcPilot ? kcPilot.y : p.y;
      const z = kcPilot ? kcPilot.z : p.z;
      const heading = kcPilot ? kcPilot.heading : p.heading;
      const bankAngle = kcPilot ? kcPilot.bankAngle : p.bankAngle;

      vis.jet.root.position.set(x, y, z);
      vis.jet.root.rotation.order = 'YXZ';
      vis.jet.root.rotation.y = -heading;
      vis.jet.root.rotation.x = p.pitchAngle;
      const rollSpin = p.rollProgress > 0 ? p.rollProgress * Math.PI * 2 : 0;
      vis.jet.root.rotation.z = -bankAngle + rollSpin;

      // Ground shadow projected on y=0.15
      vis.jet.groundShadow.position.y = -y + 0.15;

      // Afterburner & gatling barrel animation
      const abScale = p.isAfterburning ? 1.75 : p.isAirbraking ? 0.45 : 1.0;
      for (const ab of vis.jet.afterburners) {
        ab.scale.set(1, abScale, 1);
      }
      vis.jet.gatlingBarrels.rotation.z += dt * (p.fireCooldown > 0 ? 32 : 3);
      vis.jet.muzzleFlash.visible = p.fireCooldown > 0.05 && p.weapon !== 'aim9x_rack';

      // Team ring dimming in Canyon Skim stealth
      const teamRingMat = vis.teamRing.material as THREE.MeshBasicMaterial;
      teamRingMat.opacity = p.radarHidden ? 0.3 : 0.78;
      vis.localRing.visible = p.id === this.director.controlledPilotId && !kcFrame;
      vis.payloadBeacon.visible = p.hasPayload;
      if (p.hasPayload) {
        vis.payloadBeacon.rotation.y += dt * 3;
      }
      vis.shieldShell.visible = p.shield > 0;
    }

    // 6. AIM-9X Lock Reticle around locked enemy
    if (!kcFrame && controlled.alive && controlled.lockTargetId) {
      const target = this.director.pilots.find((p) => p.id === controlled.lockTargetId && p.alive);
      if (target) {
        this.lockReticle.visible = true;
        this.lockReticle.position.set(target.x, target.y, target.z);
        this.lockReticle.rotation.y += dt * (3 + controlled.lockProgress * 6);
        const s = 1.45 - controlled.lockProgress * 0.55;
        this.lockReticle.scale.setScalar(s);
        const rMesh = this.lockReticle.children[0] as THREE.Mesh;
        (rMesh.material as THREE.MeshBasicMaterial).color.setHex(
          controlled.lockProgress >= 0.99 ? 0xef4444 : 0x34d399
        );
      } else {
        this.lockReticle.visible = false;
      }
    } else {
      this.lockReticle.visible = false;
    }

    // 7. Ground Tanks & Infantry
    let tankIdx = 0;
    let infIdx = 0;
    for (const u of this.director.groundUnits) {
      if (!u.alive) continue;
      if (u.kind === 'tank' && tankIdx < this.tankPool.length) {
        const tm = this.tankPool[tankIdx++];
        tm.root.visible = true;
        tm.root.position.set(u.x, 0, u.z);
        tm.root.rotation.y = -u.heading;
        const hpRatio = Math.max(0.05, u.hp / u.maxHp);
        tm.hpBarFill.scale.x = hpRatio;
      } else if (u.kind === 'infantry' && infIdx < 32) {
        this.dummy.position.set(u.x, 0.9, u.z);
        this.dummy.rotation.set(0, -u.heading, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.infantryInstanced.setMatrixAt(infIdx, this.dummy.matrix);
        this.instColor.setHex(u.team === 'attackers' ? 0xf59e0b : 0x38bdf8);
        this.infantryInstanced.setColorAt(infIdx, this.instColor);
        infIdx++;
      }
    }
    for (let i = tankIdx; i < this.tankPool.length; i++) {
      this.tankPool[i].root.visible = false;
    }
    this.infantryInstanced.count = infIdx;
    this.infantryInstanced.instanceMatrix.needsUpdate = true;
    if (this.infantryInstanced.instanceColor) this.infantryInstanced.instanceColor.needsUpdate = true;

    // 8. Projectiles & Rail-Cannon Slugs
    let pIdx = 0;
    let rIdx = 0;
    for (const pr of this.director.projectiles) {
      const h = Math.atan2(pr.vx, -pr.vz);
      this.dummy.position.set(pr.x, pr.y, pr.z);
      this.dummy.rotation.set(0, -h, 0);
      if (pr.kind === 'rail' && rIdx < 48) {
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.railInstanced.setMatrixAt(rIdx++, this.dummy.matrix);
      } else if (pIdx < 240) {
        const sc = pr.kind === 'aim9x' || pr.kind === 'napalm_bomb' ? 1.7 : pr.kind === 'rocket' ? 1.35 : 1.0;
        this.dummy.scale.set(sc, sc, sc);
        this.dummy.updateMatrix();
        this.projInstanced.setMatrixAt(pIdx, this.dummy.matrix);
        const hex =
          pr.kind === 'aim9x'
            ? 0x34d399
            : pr.kind === 'ap'
            ? 0x38bdf8
            : pr.kind === 'rocket' || pr.kind === 'napalm_bomb'
            ? 0xf97316
            : pr.team === 'attackers'
            ? 0xfde047
            : 0x7dd3fc;
        this.instColor.setHex(hex);
        this.projInstanced.setColorAt(pIdx, this.instColor);
        pIdx++;
      }
    }
    this.projInstanced.count = pIdx;
    this.projInstanced.instanceMatrix.needsUpdate = true;
    if (this.projInstanced.instanceColor) this.projInstanced.instanceColor.needsUpdate = true;

    this.railInstanced.count = rIdx;
    this.railInstanced.instanceMatrix.needsUpdate = true;

    // 9. Smoke Clouds
    for (let i = 0; i < this.smokeMeshes.length; i++) {
      const mesh = this.smokeMeshes[i];
      const sm = this.director.smokes[i];
      if (!sm) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const fade = Math.min(1, sm.remaining / 2.2);
      mesh.position.set(sm.x, FLIGHT_CRUISE_ALT * 0.72, sm.z);
      mesh.scale.set(sm.radius * 0.92, sm.radius * 0.52, sm.radius * 0.92);
      mesh.rotation.y += dt * 0.35;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(sm.kind === 'thermal_depot' ? 0x64748b : 0xdbeafe);
      mat.opacity = (sm.kind === 'thermal_depot' ? 0.68 : 0.56) * fade;
    }

    // 10. Napalm Incendiary Pools
    for (let i = 0; i < this.napalmMeshes.length; i++) {
      const mesh = this.napalmMeshes[i];
      const np = this.director.napalms[i];
      if (!np) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const pulse = 0.94 + Math.sin(this.animTime * 11 + i) * 0.08;
      mesh.position.set(np.x, 0.24, np.z);
      mesh.scale.setScalar(np.radius * pulse);
      (mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(0.62, (np.remaining / 2) * 0.62);
    }

    // 11. Salvageable Blackbox Weapon Crates
    for (let i = 0; i < this.salvageMeshes.length; i++) {
      const mesh = this.salvageMeshes[i];
      const sc = this.director.salvageCrates[i];
      if (!sc) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(sc.x, FLIGHT_CRUISE_ALT - 1.5 + Math.sin(this.animTime * 4 + i) * 0.7, sc.z);
      mesh.rotation.y += dt * 2.2;
      mesh.rotation.x += dt * 1.1;
    }

    // 12. Dropped Thermobaric Payload Canister
    if (this.director.droppedPayload) {
      this.droppedPayloadMesh.visible = true;
      this.droppedPayloadMesh.position.set(
        this.director.droppedPayload.x,
        FLIGHT_CRUISE_ALT - 1.0 + Math.sin(this.animTime * 5) * 0.6,
        this.director.droppedPayload.z
      );
      this.droppedPayloadMesh.rotation.y += dt * 3;
    } else {
      this.droppedPayloadMesh.visible = false;
    }

    // 13. Spark Particles
    let ptIdx = 0;
    for (const pt of this.director.particles) {
      if (ptIdx >= 260) break;
      const scale = pt.size * (1 - pt.life / pt.maxLife);
      this.dummy.position.set(pt.x, pt.y, pt.z);
      this.dummy.rotation.set(pt.life * 6, pt.life * 4, 0);
      this.dummy.scale.setScalar(Math.max(0.05, scale));
      this.dummy.updateMatrix();
      this.particleInstanced.setMatrixAt(ptIdx, this.dummy.matrix);
      this.instColor.setHex(pt.color);
      this.particleInstanced.setColorAt(ptIdx, this.instColor);
      ptIdx++;
    }
    this.particleInstanced.count = ptIdx;
    this.particleInstanced.instanceMatrix.needsUpdate = true;
    if (this.particleInstanced.instanceColor) this.particleInstanced.instanceColor.needsUpdate = true;
  }

  private updateCamera(dt: number): void {
    const kcFrame = this.director.getCurrentKillcamFrame();
    if (kcFrame) {
      // Dramatic Dawn Cruise low-angle orbiting camera during 4s Slow-Mo Final Killcam
      const focus = kcFrame.pilots.find((p) => p.id === kcFrame.focusPilotId) ?? kcFrame.pilots[0];
      const fx = focus ? (focus.x + kcFrame.victimX) * 0.5 : 0;
      const fz = focus ? (focus.z + kcFrame.victimZ) * 0.5 : 0;
      const orbitAngle = this.animTime * 0.8;
      const desiredPos = new THREE.Vector3(
        fx + Math.sin(orbitAngle) * 26,
        19.5,
        fz + Math.cos(orbitAngle) * 26
      );
      this.camPos.lerp(desiredPos, Math.min(1, dt * 6));
      this.camTarget.lerp(new THREE.Vector3(fx, FLIGHT_CRUISE_ALT - 1, fz), Math.min(1, dt * 7));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camTarget);
      return;
    }

    const ctrl = this.director.getControlledPilot();
    const leadX = Math.sin(ctrl.heading) * 6.5;
    const leadZ = -Math.cos(ctrl.heading) * 6.5;
    const targetX = ctrl.x + leadX;
    const targetZ = ctrl.z + leadZ;

    // Exact y=44, z=+36 angled overhead tactical camera centered on player jet
    const desiredCamX = targetX;
    const desiredCamY = ctrl.inCanyonSkim ? 40.5 : 44.0;
    const desiredCamZ = targetZ + 36.0;

    this.camPos.lerp(new THREE.Vector3(desiredCamX, desiredCamY, desiredCamZ), Math.min(1, dt * 6.5));
    this.camTarget.lerp(new THREE.Vector3(targetX, 6.0, targetZ - 2.0), Math.min(1, dt * 8.0));

    let sx = 0;
    let sy = 0;
    if (this.shakeIntensity > 0.01) {
      sx = (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      sy = (Math.random() - 0.5) * this.shakeIntensity * 1.1;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 3.8);
    }

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camTarget);
  }

  private emitHudSnapshot(): void {
    const ctrl = this.director.getControlledPilot();
    const takeover = this.director.getTakeoverCandidate();
    const spec = STRIKE_WEAPONS[ctrl.weapon];
    const lockTarget = ctrl.lockTargetId
      ? this.director.pilots.find((p) => p.id === ctrl.lockTargetId && p.alive)
      : null;

    // Determine plant / defuse eligibility for HUD guidance
    let canPlantSite: StrikeSiteId | null = null;
    let plantTimeSec = PLANT_BASE_SECONDS;
    if (ctrl.alive && ctrl.team === 'attackers' && ctrl.hasPayload && !this.director.plantedSite && this.director.phase === 'LIVE') {
      for (const sid of ['A', 'B'] as StrikeSiteId[]) {
        const s = BOMB_SITES[sid];
        if (Math.hypot(ctrl.x - s.x, ctrl.z - s.z) <= s.radius) {
          canPlantSite = sid;
          plantTimeSec = this.director.siteControl[sid] === 'attackers' ? PLANT_SECURED_SECONDS : PLANT_BASE_SECONDS;
          break;
        }
      }
    }

    let canDefuse = false;
    const defuseTimeSec = ctrl.hasEodKit ? DEFUSE_EOD_SECONDS : DEFUSE_BASE_SECONDS;
    if (ctrl.alive && ctrl.team === 'defenders' && this.director.plantedSite && this.director.phase === 'PLANTED') {
      const s = BOMB_SITES[this.director.plantedSite];
      if (Math.hypot(ctrl.x - s.x, ctrl.z - s.z) <= s.radius) {
        canDefuse = true;
      }
    }

    // Project floating 3D callouts to screen space
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const projectedCallouts: StrikeCallout[] = [];
    for (const c of this.callouts) {
      this.projVec.set(c.worldX, c.worldY, c.worldZ).project(this.camera);
      if (this.projVec.z > 1) continue;
      const sx = (this.projVec.x * 0.5 + 0.5) * width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * height;
      const t = c.age / c.maxAge;
      projectedCallouts.push({
        id: c.id,
        screenX: sx,
        screenY: sy,
        text: c.text,
        color: c.color,
        opacity: Math.max(0, 1 - t * t),
        scale: 0.92 + Math.min(0.24, t * 0.5),
      });
    }

    const snapshot: CanyonStrikeHudSnapshot = {
      roundNumber: this.director.roundNumber,
      roundsToWin: this.director.roundsToWin,
      attackersScore: this.director.attackersScore,
      defendersScore: this.director.defendersScore,
      phase: this.director.phase,
      phaseTimer: this.director.phaseTimer,
      plantedSite: this.director.plantedSite,
      bombTimer: this.director.bombTimer,
      siteControl: { ...this.director.siteControl },
      depotIntact: { ...this.director.depotIntact },
      controlledPilotId: this.director.controlledPilotId,
      localPlayerTeam: this.director.localPlayerTeam,
      localPlayerAlive: ctrl.alive,
      canAssumeBotId: takeover?.id ?? null,
      canAssumeBotCallsign: takeover?.callsign ?? null,
      buyMenuAvailable: this.director.phase === 'BUY',
      player: {
        callsign: ctrl.callsign,
        team: ctrl.team,
        alive: ctrl.alive,
        hp: Math.ceil(ctrl.hp),
        maxHp: ctrl.maxHp,
        shield: Math.ceil(ctrl.shield),
        maxShield: ctrl.maxShield,
        credits: ctrl.credits,
        weapon: ctrl.weapon,
        weaponName: spec.name,
        hasEodKit: ctrl.hasEodKit,
        hasPayload: ctrl.hasPayload,
        chaffCharges: ctrl.chaffCharges,
        empCharges: ctrl.empCharges,
        napalmCharges: ctrl.napalmCharges,
        cannonHeat: ctrl.cannonHeat,
        cannonOverheated: ctrl.cannonOverheated,
        inCanyonSkim: ctrl.inCanyonSkim,
        isAirbraking: ctrl.isAirbraking,
        isAfterburning: ctrl.isAfterburning,
        isFocused: ctrl.isFocused,
        radarHidden: ctrl.radarHidden,
        rollReady: ctrl.rollCooldown <= 0,
        rollProgress: ctrl.rollProgress,
        flowCharge: ctrl.flowCharge,
        flashedTimer: this.reduceFlashes ? Math.min(0.5, ctrl.flashedTimer) : ctrl.flashedTimer,
        lockTargetId: ctrl.lockTargetId,
        lockTargetCallsign: lockTarget?.callsign ?? null,
        lockProgress: ctrl.lockProgress,
        plantProgress: ctrl.plantProgress,
        defuseProgress: ctrl.defuseProgress,
        canPlantSite,
        canDefuse,
        plantTimeSec,
        defuseTimeSec,
        kills: ctrl.kills,
        deaths: ctrl.deaths,
      },
      pilots: this.director.pilots.map((p) => ({
        id: p.id,
        callsign: p.callsign,
        team: p.team,
        isHuman: p.isHuman,
        alive: p.alive,
        x: p.x,
        z: p.z,
        heading: p.heading,
        hp: Math.ceil(p.hp),
        maxHp: p.maxHp,
        shield: Math.ceil(p.shield),
        hasPayload: p.hasPayload,
        radarHidden: p.radarHidden,
        revealedByManpads: p.revealedByManpads,
        weapon: p.weapon,
        kills: p.kills,
        deaths: p.deaths,
        credits: p.credits,
      })),
      groundUnits: this.director.groundUnits
        .filter((u) => u.alive)
        .map((u) => ({
          id: u.id,
          team: u.team,
          kind: u.kind,
          x: u.x,
          z: u.z,
        })),
      smokes: this.director.smokes.map((s) => ({
        x: s.x,
        z: s.z,
        radius: s.radius,
        kind: s.kind,
      })),
      napalms: this.director.napalms.map((n) => ({
        x: n.x,
        z: n.z,
        radius: n.radius,
      })),
      salvageCrates: this.director.salvageCrates.map((c) => ({
        id: c.id,
        x: c.x,
        z: c.z,
        weapon: c.weapon,
      })),
      droppedPayload: this.director.droppedPayload ? { ...this.director.droppedPayload } : null,
      killFeed: [...this.director.killFeed],
      radioFeed: [...this.director.radioFeed],
      callouts: projectedCallouts,
      roundEndBanner: this.director.roundEndBanner,
      clutchBanner: this.director.clutchBanner,
      killcamActive: this.director.phase === 'KILLCAM',
      matchWinner: this.director.matchWinner,
      roomCode: this.roomCode,
      roomHumansCount: this.roomHumansCount,
      mastery: { ...this.director.mastery },
    };

    this.callbacks.onHudUpdate(snapshot);
  }
}
