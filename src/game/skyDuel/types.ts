export type SkyDuelCameraMode = 'cinematic' | 'chase';
export type SkyDuelEncounter = 'dogfight' | 'fortress';
export type SkyDuelTargetKind = 'bandit' | 'SWBM' | 'SAM' | 'ENG';

export interface SkyDuelTargetHud {
  id: string;
  callsign: string;
  kind: SkyDuelTargetKind;
  screenX: number;
  screenY: number;
  leadX: number;
  leadY: number;
  offscreen: boolean;
  arrowX: number;
  arrowY: number;
  arrowAngleDeg: number;
  distanceM: number;
  hp: number;
  maxHp: number;
  lockState: 'none' | 'acquiring' | 'locked';
  lockProgress: number; // 0..1
  isPrimary: boolean;
}

export interface SkyDuelSplashBanner {
  id: number;
  label: string; // e.g. "SPLASH 1", "SWBM DESTROYED"
  subtitle: string;
  wave: number;
}

export interface SkyDuelRadioBanner {
  speaker: string;
  faction: 'ally' | 'enemy';
  text: string;
}

export interface SkyDuelStatusStamp {
  id: number;
  topLabel: string; // e.g. "SYS"
  mainLabel: string; // "DESTROYED" | "MISS" | "LOCK"
  tone: 'danger' | 'warn' | 'ok';
}

export interface SkyDuelHudSnapshot {
  running: boolean;
  gameOver: boolean;
  victory: boolean;
  encounter: SkyDuelEncounter;
  wave: number;
  splashes: number;
  bestSplashes: number;
  score: number;
  headingDeg: number; // 0..359
  speedKnots: number;
  altitudeFt: number;
  gLoad: number;
  hp: number;
  maxHp: number;
  missiles: number;
  maxMissiles: number;
  missileReloadPct: number;
  flares: number;
  maxFlares: number;
  flareCooldownPct: number;
  afterburner: boolean;
  gearDown: boolean;
  cannonHeat: number;
  cannonOverheated: boolean;
  threatActive: boolean;
  threatDistanceM: number;
  cameraMode: SkyDuelCameraMode;
  incomingMissile: boolean;
  banditsAlive: number;
  // Airborne Fortress Boss state
  fortressActive: boolean;
  fortressName: string;
  fortressSubsystemsAlive: number;
  fortressSubsystemsTotal: number;
  fortressSwbmAlive: number;
  fortressHpPct: number;
  fortressDying: boolean;
  swbmCountdown: number | null; // seconds to shockwave impact
  swbmBlastActive: boolean;
  targets: SkyDuelTargetHud[];
  splashBanner: SkyDuelSplashBanner | null;
  radioBanner: SkyDuelRadioBanner | null;
  statusStamp: SkyDuelStatusStamp | null;
}

export function loadSkyDuelBestSplashes(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem('timeout_warthog_sky_duel_best_v1');
    const n = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function saveSkyDuelBestSplashes(splashes: number): number {
  const prev = loadSkyDuelBestSplashes();
  const next = Math.max(prev, splashes);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem('timeout_warthog_sky_duel_best_v1', String(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}
