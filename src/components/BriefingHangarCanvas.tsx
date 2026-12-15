'use client';

import { Html, OrbitControls, Sparkles } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, type ReactNode, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { Shared3DAssets } from '../game/models3d';
import { applyCosmeticLoadoutToAssets } from '../game/progression';
import {
  CHUNK_LENGTH,
  createCanyonChunkGeometry,
  createDesertTerrainTextures,
  populateCanyonChunk,
} from '../game/terrain3d';
import type { EquippedCosmetics } from '../game/types';

export type HangarCameraPreset = 'cruise' | 'cockpit' | 'ordnance' | 'exhaust';
export type HangarHotspotId = 'nose' | 'bay' | 'nozzles' | null;

interface BriefingHangarCanvasProps {
  cameraPreset: HangarCameraPreset;
  activeHotspot: HangarHotspotId;
  equippedCosmetics: EquippedCosmetics;
  afterburnerBoost: boolean;
  showHotspots: boolean;
  reducedMotionOverride?: boolean;
  onSelectHotspot: (id: HangarHotspotId) => void;
  onToggleAfterburner: () => void;
}

const CAMERA_PRESETS: Record<
  HangarCameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  cruise: { pos: [7.8, 3.0, 9.4], target: [0, -0.5, -0.2] },
  cockpit: { pos: [-4.0, 1.85, -6.2], target: [0, 0.1, -2.4] },
  ordnance: { pos: [5.2, -1.1, 2.4], target: [0, -0.5, -0.2] },
  exhaust: { pos: [4.6, 1.9, 8.6], target: [0, 0.1, 3.6] },
};

const HOTSPOT_META: Record<
  Exclude<HangarHotspotId, null>,
  {
    pos: [number, number, number];
    tag: string;
    title: string;
    detail: string;
  }
> = {
  nose: {
    pos: [0, 0.45, -4.4],
    tag: 'GAU-8',
    title: '30mm Rotary & Focus Optics',
    detail: 'Zero bullet score tax. Hold Shift for tight Focus grouping and Sector Accuracy bonuses.',
  },
  bay: {
    pos: [0, -0.55, -0.4],
    tag: 'MK-82',
    title: 'Internal CCIP Bomb Bay',
    detail: '3x 500-lb bombs with live parabolic CCIP sight. Supply Drops mutate into 5-bomblet clusters.',
  },
  nozzles: {
    pos: [0, 0.45, 4.6],
    tag: 'MACH',
    title: 'Twin Vectoring Afterburners',
    detail: 'Dive Boost [W] triggers x1.5 Canyon Skim multiplier. Fill Flow to ignite Akatsuki Fever.',
  },
};

const _targetCamPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

class CanvasErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function EnvironmentRig() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const rt = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = rt.texture;
    pmrem.dispose();
    return () => {
      if (scene.environment === rt.texture) {
        scene.environment = null;
      }
      rt.dispose();
    };
  }, [gl, scene]);

  return null;
}

interface HangarSceneProps {
  cameraPreset: HangarCameraPreset;
  activeHotspot: HangarHotspotId;
  equippedCosmetics: EquippedCosmetics;
  afterburnerBoost: boolean;
  showHotspots: boolean;
  reducedMotion: boolean;
  onSelectHotspot: (id: HangarHotspotId) => void;
  onToggleAfterburner: () => void;
}

interface HangarResources {
  assets: Shared3DAssets;
  warthog: ReturnType<Shared3DAssets['buildWarthogModel']>;
  terrainTextures: ReturnType<typeof createDesertTerrainTextures>;
  chunkGeoA: THREE.PlaneGeometry;
  chunkGeoB: THREE.PlaneGeometry;
  terrainMat: THREE.MeshStandardMaterial;
}

function AkatsukiHangarScene({
  cameraPreset,
  activeHotspot,
  equippedCosmetics,
  afterburnerBoost,
  showHotspots,
  reducedMotion,
  onSelectHotspot,
  onToggleAfterburner,
}: HangarSceneProps) {
  const { gl, camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const aircraftGroupRef = useRef<THREE.Group | null>(null);
  const terrainGroupRef = useRef<THREE.Group | null>(null);
  const chunkARef = useRef<THREE.Mesh | null>(null);
  const chunkBRef = useRef<THREE.Mesh | null>(null);
  const chunkZRef = useRef<{ a: number; b: number }>({ a: -18, b: -18 - CHUNK_LENGTH });
  const [hoveredJet, setHoveredJet] = useState(false);
  const [resources, setResources] = useState<HangarResources | null>(null);
  const plumeColorsRef = useRef<{ light: number; boost: number }>({
    light: 0xff9b3d,
    boost: 0xffc978,
  });

  useEffect(() => {
    const maxAniso = gl.capabilities.getMaxAnisotropy();
    const assets = new Shared3DAssets(false, maxAniso);
    const warthog = assets.buildWarthogModel(true);
    const terrainTextures = createDesertTerrainTextures(maxAniso);
    const chunkGeoA = createCanyonChunkGeometry();
    const chunkGeoB = createCanyonChunkGeometry();
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: terrainTextures.map,
      bumpMap: terrainTextures.bumpMap,
      bumpScale: 0.24,
      roughnessMap: terrainTextures.roughnessMap,
      roughness: 0.9,
      metalness: 0.04,
    });

    const tmpA = new THREE.Mesh(chunkGeoA, terrainMat);
    populateCanyonChunk(tmpA, chunkZRef.current.a);
    chunkGeoA.computeVertexNormals();

    const tmpB = new THREE.Mesh(chunkGeoB, terrainMat);
    populateCanyonChunk(tmpB, chunkZRef.current.b);
    chunkGeoB.computeVertexNormals();

    warthog.hitOverlay.visible = false;
    warthog.coreMarker.visible = false;
    warthog.grazeRing.visible = false;
    warthog.muzzleFlash.visible = false;
    warthog.muzzleLight.intensity = 0;

    setResources({
      assets,
      warthog,
      terrainTextures,
      chunkGeoA,
      chunkGeoB,
      terrainMat,
    });

    return () => {
      setResources(null);
      assets.dispose();
      terrainTextures.map.dispose();
      terrainTextures.bumpMap.dispose();
      terrainTextures.roughnessMap.dispose();
      chunkGeoA.dispose();
      chunkGeoB.dispose();
      terrainMat.dispose();
    };
  }, [gl]);

  // Live 3D cosmetic material/plume swap in Hangar!
  useEffect(() => {
    if (!resources) return;
    const visual = applyCosmeticLoadoutToAssets(resources.assets, equippedCosmetics);
    plumeColorsRef.current = {
      light: visual.plumeLightHex,
      boost: visual.plumeBoostHex,
    };
  }, [equippedCosmetics, resources]);

  useEffect(() => {
    document.body.style.cursor = hoveredJet ? 'pointer' : 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hoveredJet]);

  const presetSnapRef = useRef<{ active: boolean; preset: HangarCameraPreset }>({
    active: false,
    preset: cameraPreset,
  });

  useEffect(() => {
    presetSnapRef.current = { active: true, preset: cameraPreset };
    if (reducedMotion) {
      const cfg = CAMERA_PRESETS[cameraPreset];
      camera.position.set(...cfg.pos);
      if (controlsRef.current) {
        controlsRef.current.target.set(...cfg.target);
        controlsRef.current.update();
      }
      presetSnapRef.current.active = false;
    }
  }, [cameraPreset, camera, reducedMotion]);

  // Highlight belly ordnance bay when 'bay' hotspot is selected
  useEffect(() => {
    if (!resources) return;
    const { warthog } = resources;
    const inspectBay = activeHotspot === 'bay';
    warthog.bombBayGlow.visible = inspectBay;
    if (inspectBay) {
      (warthog.bombBayGlow.material as THREE.MeshBasicMaterial).opacity = 0.62;
    }
    for (const bomb of warthog.wingBombs) {
      bomb.visible = true;
      bomb.scale.setScalar(inspectBay ? 1.2 : 1.0);
    }
  }, [activeHotspot, resources]);

  const scrollZRef = useRef(0);
  const thrustRef = useRef(0.75);

  useFrame((state, rawDelta) => {
    const dt = Math.min(0.05, rawDelta);
    const t = state.clock.elapsedTime;

    if (presetSnapRef.current.active && controlsRef.current) {
      const cfg = CAMERA_PRESETS[presetSnapRef.current.preset];
      _targetCamPos.set(...cfg.pos);
      _targetLook.set(...cfg.target);
      camera.position.lerp(_targetCamPos, 1 - Math.exp(-5.2 * dt));
      controlsRef.current.target.lerp(_targetLook, 1 - Math.exp(-6.0 * dt));
      controlsRef.current.update();
      if (camera.position.distanceTo(_targetCamPos) < 0.06) {
        presetSnapRef.current.active = false;
      }
    }

    if (!resources) return;
    const { warthog } = resources;

    const boosted = afterburnerBoost || activeHotspot === 'nozzles';
    const targetThrust = boosted ? 1.58 : hoveredJet ? 1.08 : 0.74;
    thrustRef.current = THREE.MathUtils.damp(thrustRef.current, targetThrust, 6, dt);
    const thrust = thrustRef.current;
    const pulse = reducedMotion ? 1.0 : 0.88 + Math.sin(t * 28) * 0.12;

    for (const ab of warthog.afterburners) {
      ab.scale.set(1 + (thrust - 0.7) * 0.22, 1 + (thrust - 0.7) * 0.22, thrust * pulse);
    }
    for (const inner of warthog.afterburnerInner) {
      inner.scale.set(1, 1, (0.85 + thrust * 0.45) * pulse);
    }
    for (let i = 0; i < warthog.afterburnerDiamonds.length; i++) {
      const d = warthog.afterburnerDiamonds[i];
      const wave = reducedMotion ? 1 : 0.82 + Math.sin(t * 36 + i * 1.4) * 0.18;
      d.scale.setScalar(wave * (0.8 + thrust * 0.28));
    }
    for (const halo of warthog.afterburnerHalo) {
      halo.scale.setScalar((0.85 + thrust * 0.45) * pulse);
    }
    warthog.afterburnerLight.intensity = 2.2 + thrust * 2.8;
    warthog.afterburnerLight.color.setHex(
      boosted ? plumeColorsRef.current.boost : plumeColorsRef.current.light
    );

    if (!reducedMotion) {
      for (const fan of warthog.turbineFans) {
        fan.rotation.y += dt * (18 + thrust * 14);
      }

      if (aircraftGroupRef.current) {
        const hoverY = Math.sin(t * 1.35) * 0.14;
        const bankZ = Math.sin(t * 0.75) * 0.075 + (boosted ? 0.035 * Math.sin(t * 2.2) : 0);
        const pitchX = Math.cos(t * 1.1) * 0.022 - (boosted ? 0.03 : 0);
        aircraftGroupRef.current.position.y = hoverY;
        aircraftGroupRef.current.rotation.z = bankZ;
        aircraftGroupRef.current.rotation.x = pitchX;
      }

      const flySpeed = boosted ? 34 : 18;
      scrollZRef.current += flySpeed * dt;
      if (terrainGroupRef.current) {
        terrainGroupRef.current.position.z = scrollZRef.current;
      }
      if (chunkARef.current && chunkZRef.current.a + scrollZRef.current > CHUNK_LENGTH * 0.95) {
        chunkZRef.current.a = chunkZRef.current.b - CHUNK_LENGTH;
        populateCanyonChunk(chunkARef.current, chunkZRef.current.a);
        chunkARef.current.geometry.computeVertexNormals();
      }
      if (chunkBRef.current && chunkZRef.current.b + scrollZRef.current > CHUNK_LENGTH * 0.95) {
        chunkZRef.current.b = chunkZRef.current.a - CHUNK_LENGTH;
        populateCanyonChunk(chunkBRef.current, chunkZRef.current.b);
        chunkBRef.current.geometry.computeVertexNormals();
      }
    }
  });

  const hotspotEntries = Object.entries(HOTSPOT_META) as Array<
    [Exclude<HangarHotspotId, null>, (typeof HOTSPOT_META)['nose']]
  >;

  return (
    <>
      <color attach="background" args={['#191727']} />
      <fogExp2 attach="fog" args={['#d9a087', 0.0085]} />
      <EnvironmentRig />

      <hemisphereLight args={['#c7d4ff', '#9c6244', 1.15]} />
      <directionalLight
        position={[32, 38, 18]}
        intensity={2.75}
        color="#ffdca0"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={4}
        shadow-camera-far={120}
        shadow-camera-left={-28}
        shadow-camera-right={28}
        shadow-camera-top={28}
        shadow-camera-bottom={-28}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-28, 16, -24]} intensity={1.15} color="#f28c80" />

      {resources && (
        <group
          ref={aircraftGroupRef}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHoveredJet(true);
          }}
          onPointerOut={() => setHoveredJet(false)}
          onClick={(e) => {
            e.stopPropagation();
            onToggleAfterburner();
          }}
        >
          <primitive object={resources.warthog.root} dispose={null} scale={1.15} />

          {/* 3 Interactive Diegetic 3D Spatial Hotspots pinned to the airframe */}
          {showHotspots &&
            hotspotEntries.map(([id, meta]) => {
              const isOpen = activeHotspot === id;
              return (
                <Html key={id} position={meta.pos} center distanceFactor={13} zIndexRange={[10, 0]}>
                  <div className="relative flex flex-col items-center select-none">
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onSelectHotspot(isOpen ? null : id);
                      }}
                      className={`h-7 px-2.5 rounded-full border font-mono text-[10px] font-bold tracking-wider uppercase transition-all cursor-pointer whitespace-nowrap shadow-lg ${
                        isOpen
                          ? 'bg-[#F6B868] border-white text-[#0B0F19] scale-105'
                          : 'bg-[#0B0F19]/88 border-[#F6B868]/60 text-[#F6B868] hover:bg-[#F6B868] hover:text-[#0B0F19]'
                      }`}
                    >
                      {meta.tag}
                    </button>
                    {isOpen && (
                      <div
                        onClick={(ev) => ev.stopPropagation()}
                        className="mt-2 w-56 rounded-xl bg-[#0B0F19]/94 border border-[#F6B868]/45 p-3 text-left shadow-2xl"
                      >
                        <div className="font-display text-sm font-bold text-white leading-tight">
                          {meta.title}
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-300">
                          {meta.detail}
                        </p>
                      </div>
                    )}
                  </div>
                </Html>
              );
            })}
        </group>
      )}

      {!reducedMotion && (
        <Sparkles
          count={afterburnerBoost ? 110 : 70}
          scale={[38, 12, 42]}
          position={[0, -2, -6]}
          size={afterburnerBoost ? 2.4 : 1.7}
          speed={afterburnerBoost ? 1.8 : 0.65}
          opacity={0.58}
          color="#fde68a"
        />
      )}

      {resources && (
        <group ref={terrainGroupRef} position={[0, -10.5, 0]}>
          <mesh
            ref={chunkARef}
            position={[0, 0, chunkZRef.current.a]}
            geometry={resources.chunkGeoA}
            material={resources.terrainMat}
            receiveShadow
          />
          <mesh
            ref={chunkBRef}
            position={[0, 0, chunkZRef.current.b]}
            geometry={resources.chunkGeoB}
            material={resources.terrainMat}
            receiveShadow
          />
        </group>
      )}

      <OrbitControls
        ref={controlsRef}
        makeDefault
        target={CAMERA_PRESETS.cruise.target}
        enablePan={false}
        enableDamping
        dampingFactor={0.055}
        minDistance={5.8}
        maxDistance={19}
        minPolarAngle={0.2}
        maxPolarAngle={Math.PI * 0.54}
        onStart={() => {
          presetSnapRef.current.active = false;
        }}
      />
    </>
  );
}

export function BriefingHangarCanvas({
  cameraPreset,
  activeHotspot,
  equippedCosmetics,
  afterburnerBoost,
  showHotspots,
  reducedMotionOverride = false,
  onSelectHotspot,
  onToggleAfterburner,
}: BriefingHangarCanvasProps) {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const reducedMotion = reducedMotionOverride || prefersReducedMotion;

  const fallbackBackdrop = (
    <div className="absolute inset-0 bg-gradient-to-br from-[#2B2028] via-[#171B2B] to-[#0B0F1A]">
      <img
        src="/assets/images/warthog_briefing_hero_1797329921314.jpg"
        alt="Sunlit desert canyon horizon glowing in Mount Fuji dawn tones"
        className="w-full h-full object-cover object-center opacity-45"
      />
    </div>
  );

  return (
    <div className="relative w-full h-full">
      <CanvasErrorBoundary fallback={fallbackBackdrop}>
        <Canvas
          shadows="percentage"
          dpr={[1, 2]}
          camera={{ position: CAMERA_PRESETS.cruise.pos, fov: 40, near: 0.5, far: 300 }}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          onCreated={(state) => {
            state.gl.toneMapping = THREE.ACESFilmicToneMapping;
            state.gl.toneMappingExposure = 1.12;
            state.gl.domElement.setAttribute('role', 'img');
            state.gl.domElement.setAttribute(
              'aria-label',
              'Interactive 3D A-35 Warthog Akatsuki stealth strike aircraft over a golden-hour desert canyon. Drag to rotate, click hotspots to inspect, or click aircraft to ignite afterburners.'
            );
            state.gl.domElement.style.touchAction = 'none';
          }}
        >
          <AkatsukiHangarScene
            cameraPreset={cameraPreset}
            activeHotspot={activeHotspot}
            equippedCosmetics={equippedCosmetics}
            afterburnerBoost={afterburnerBoost}
            showHotspots={showHotspots}
            reducedMotion={reducedMotion}
            onSelectHotspot={onSelectHotspot}
            onToggleAfterburner={onToggleAfterburner}
          />
        </Canvas>
      </CanvasErrorBoundary>
    </div>
  );
}
