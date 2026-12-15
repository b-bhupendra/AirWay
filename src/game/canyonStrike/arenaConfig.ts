import {
  BombSiteDef,
  CanyonStrikeMastery,
  MesaPillar,
  NeutralDepotDef,
  StrikeKitId,
  StrikeKitSpec,
  StrikeUtilityId,
  StrikeUtilitySpec,
  StrikeWeaponId,
  StrikeWeaponSpec,
} from './types';

export const ARENA_HALF_SIZE = 120; // 240 x 240 world units
export const FLIGHT_CRUISE_ALT = 11.5;
export const FLIGHT_SKIM_ALT = 6.6;
export const ROUNDS_TO_WIN = 7; // MR6 -> First to 7
export const BUY_PHASE_SECONDS = 12;
export const ROUND_LIVE_SECONDS = 90;
export const BOMB_DETONATION_SECONDS = 35;
export const PLANT_BASE_SECONDS = 3.5;
export const PLANT_SECURED_SECONDS = 1.5;
export const DEFUSE_BASE_SECONDS = 5.0;
export const DEFUSE_EOD_SECONDS = 2.5;
export const THERMAL_SMOKE_DURATION = 12.0;
export const CHAFF_SMOKE_DURATION = 10.0;
export const NAPALM_POOL_DURATION = 7.0;
export const SALVAGE_CRATE_DURATION = 15.0;

export const ECONOMY = {
  START_CREDITS: 800,
  MAX_CREDITS: 16000,
  KILL_REWARD: 300,
  GROUND_ASSIST_REWARD: 150,
  PLANT_REWARD: 300,
  DEFUSE_REWARD: 300,
  ROUND_WIN_REWARD: 3250,
  LOSS_BONUS_BASE: 1400,
  LOSS_BONUS_STEP: 500,
  LOSS_BONUS_MAX: 2900,
} as const;

export const BOMB_SITES: Record<'A' | 'B', BombSiteDef> = {
  A: {
    id: 'A',
    name: 'Site A · Radar Spire',
    x: -64,
    z: -26,
    radius: 15.5,
    accentHex: '#38BDF8',
  },
  B: {
    id: 'B',
    name: 'Site B · Fuel Silo',
    x: 64,
    z: -20,
    radius: 15.5,
    accentHex: '#F59E0B',
  },
};

export const NEUTRAL_DEPOTS: NeutralDepotDef[] = [
  { id: 'depot_mid_north', label: 'Mid Bridge Depot', x: 0, z: -8 },
  { id: 'depot_mid_south', label: 'Crossroad Silo', x: -6, z: 26 },
];

// 7 tall flat-topped sandstone mesas rising above flight altitude (blocking tracers & radar locks)
export const MESA_PILLARS: MesaPillar[] = [
  { id: 'mesa_mid_core', x: 0, z: -48, radiusX: 16, radiusZ: 11, height: 26, rotation: 0.12 },
  { id: 'mesa_a_guard', x: -34, z: -18, radiusX: 11, radiusZ: 14, height: 24, rotation: -0.2 },
  { id: 'mesa_b_guard', x: 34, z: -14, radiusX: 11, radiusZ: 13, height: 25, rotation: 0.25 },
  { id: 'mesa_west_flank', x: -88, z: 18, radiusX: 12, radiusZ: 15, height: 23, rotation: 0.1 },
  { id: 'mesa_east_flank', x: 88, z: 22, radiusX: 12, radiusZ: 15, height: 23, rotation: -0.15 },
  { id: 'mesa_south_left', x: -32, z: 46, radiusX: 13, radiusZ: 9, height: 22, rotation: 0.08 },
  { id: 'mesa_south_right', x: 34, z: 48, radiusX: 13, radiusZ: 9, height: 22, rotation: -0.1 },
];

export const TEAM_SPAWNS: Record<'attackers' | 'defenders', Array<{ x: number; z: number; heading: number }>> = {
  attackers: [
    { x: -24, z: 92, heading: 0 },
    { x: 0, z: 96, heading: 0 },
    { x: 24, z: 92, heading: 0 },
  ],
  defenders: [
    { x: -24, z: -92, heading: Math.PI },
    { x: 0, z: -96, heading: Math.PI },
    { x: 24, z: -92, heading: Math.PI },
  ],
};

export const STRIKE_WEAPONS: Record<StrikeWeaponId, StrikeWeaponSpec> = {
  gau8_stock: {
    id: 'gau8_stock',
    name: 'GAU-8 30mm Stock',
    tier: 'STOCK',
    cost: 0,
    damage: 13,
    fireInterval: 0.11,
    projectileSpeed: 135,
    spreadRad: 0.065,
    heatPerShot: 4.5,
    summary: 'Reliable rotary cannon. Tap Airbrake + Focus for crisp one-bursts.',
    accentHex: '#94A3B8',
  },
  ap_rounds: {
    id: 'ap_rounds',
    name: 'High-Velocity AP',
    tier: 'ECO',
    cost: 650,
    damage: 18,
    fireInterval: 0.1,
    projectileSpeed: 158,
    spreadRad: 0.045,
    heatPerShot: 5.0,
    summary: 'Depleted uranium belt — shreds Reactive Armor & ground tanks.',
    accentHex: '#38BDF8',
  },
  rocket_pod: {
    id: 'rocket_pod',
    name: 'Hydra Rocket Pod',
    tier: 'ECO',
    cost: 1100,
    damage: 14,
    fireInterval: 0.44,
    projectileSpeed: 112,
    spreadRad: 0.14,
    heatPerShot: 14,
    pellets: 4,
    summary: '4-rocket shotgun burst. Punishes close-range mesa ambushes.',
    accentHex: '#FB923C',
  },
  aim9x_rack: {
    id: 'aim9x_rack',
    name: 'AIM-9X Sidewinder',
    tier: 'RIFLE',
    cost: 2750,
    damage: 58,
    fireInterval: 0.9,
    projectileSpeed: 122,
    spreadRad: 0.01,
    heatPerShot: 18,
    lockTimeSec: 1.2,
    summary: '1.2s nose-cone radar lock missile. Dodgeable only via Barrel Roll or Chaff.',
    accentHex: '#34D399',
  },
  twin_rail: {
    id: 'twin_rail',
    name: 'Twin Rail-Cannon',
    tier: 'SNIPER',
    cost: 4750,
    damage: 86,
    fireInterval: 1.05,
    projectileSpeed: 235,
    spreadRad: 0.004,
    heatPerShot: 34,
    summary: 'Hyper-velocity sniper slug. 1-shot kill on 2.2x Deflection Crit!',
    accentHex: '#C084FC',
  },
};

export const STRIKE_UTILITIES: Record<StrikeUtilityId, StrikeUtilitySpec> = {
  chaff_smoke: {
    id: 'chaff_smoke',
    name: 'Chaff / IR Cloud',
    hotkey: 'Q',
    cost: 300,
    maxCharges: 2,
    summary: '10s thermal smoke cloud. Breaks AIM-9X locks & hides site crosses.',
    accentHex: '#94A3B8',
  },
  solar_emp: {
    id: 'solar_emp',
    name: 'Solar EMP Flash',
    hotkey: 'R',
    cost: 250,
    maxCharges: 2,
    summary: '2s HUD scramble to jets facing the blast. Turn away or roll to dodge.',
    accentHex: '#FDE047',
  },
  napalm_mk82: {
    id: 'napalm_mk82',
    name: 'Napalm Mk-82',
    hotkey: 'F',
    cost: 400,
    maxCharges: 2,
    summary: '7s incendiary zone denying low-skim planters & ground squads.',
    accentHex: '#F97316',
  },
};

export const STRIKE_KITS: Record<StrikeKitId, StrikeKitSpec> = {
  reactive_plating: {
    id: 'reactive_plating',
    name: 'RAM Reactive Plating',
    cost: 650,
    summary: '+50 ablative shield integrity absorbing incoming 30mm & shrapnel.',
    accentHex: '#22D3EE',
  },
  eod_decryptor: {
    id: 'eod_decryptor',
    name: 'EOD Decryptor Pod',
    cost: 400,
    summary: 'Defenders only: halves beacon Defuse time from 5.0s down to 2.5s.',
    accentHex: '#10B981',
  },
};

export function pointHitsMesa(x: number, z: number, margin = 0): MesaPillar | null {
  for (let i = 0; i < MESA_PILLARS.length; i++) {
    const m = MESA_PILLARS[i];
    const cos = Math.cos(-m.rotation);
    const sin = Math.sin(-m.rotation);
    const dx = x - m.x;
    const dz = z - m.z;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const rx = m.radiusX + margin;
    const rz = m.radiusZ + margin;
    if ((lx * lx) / (rx * rx) + (lz * lz) / (rz * rz) <= 1) {
      return m;
    }
  }
  return null;
}

export function segmentBlockedByMesa(x1: number, z1: number, x2: number, z2: number): boolean {
  const steps = 10;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = x1 + (x2 - x1) * t;
    const pz = z1 + (z2 - z1) * t;
    if (pointHitsMesa(px, pz, 0.5)) {
      return true;
    }
  }
  return false;
}

export function resolveMesaCollision(x: number, z: number, radius = 3.2): { x: number; z: number; hit: boolean } {
  let outX = Math.max(-ARENA_HALF_SIZE + 6, Math.min(ARENA_HALF_SIZE - 6, x));
  let outZ = Math.max(-ARENA_HALF_SIZE + 6, Math.min(ARENA_HALF_SIZE - 6, z));
  let hit = false;

  for (let i = 0; i < MESA_PILLARS.length; i++) {
    const m = MESA_PILLARS[i];
    const cos = Math.cos(-m.rotation);
    const sin = Math.sin(-m.rotation);
    const dx = outX - m.x;
    const dz = outZ - m.z;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const rx = m.radiusX + radius;
    const rz = m.radiusZ + radius;
    const normSq = (lx * lx) / (rx * rx) + (lz * lz) / (rz * rz);
    if (normSq < 1 && normSq > 1e-6) {
      const scale = 1 / Math.sqrt(normSq);
      const nlx = lx * scale;
      const nlz = lz * scale;
      const rCos = Math.cos(m.rotation);
      const rSin = Math.sin(m.rotation);
      outX = m.x + nlx * rCos - nlz * rSin;
      outZ = m.z + nlx * rSin + nlz * rCos;
      hit = true;
    }
  }
  return { x: outX, z: outZ, hit };
}

const MASTERY_STORAGE_KEY = 'timeout_warthog_canyon_strike_mastery_v1';

export const DEFAULT_MASTERY: CanyonStrikeMastery = {
  matchesPlayed: 0,
  matchesWon: 0,
  roundsWon: 0,
  totalKills: 0,
  railSnipes: 0,
  airbrakeOneBursts: 0,
  ninjaDefuses: 0,
  clutchesWon: 0,
  unlockedStencils: [],
};

export function loadCanyonStrikeMastery(): CanyonStrikeMastery {
  if (typeof window === 'undefined') return { ...DEFAULT_MASTERY };
  try {
    const raw = window.localStorage.getItem(MASTERY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MASTERY };
    const parsed = JSON.parse(raw) as Partial<CanyonStrikeMastery>;
    return {
      ...DEFAULT_MASTERY,
      ...parsed,
      unlockedStencils: Array.isArray(parsed.unlockedStencils) ? parsed.unlockedStencils : [],
    };
  } catch {
    return { ...DEFAULT_MASTERY };
  }
}

export function saveCanyonStrikeMastery(next: CanyonStrikeMastery): CanyonStrikeMastery {
  const stencils = new Set(next.unlockedStencils);
  if (next.railSnipes >= 3) stencils.add('Rail Sniper Ace');
  if (next.airbrakeOneBursts >= 5) stencils.add('Snap-Turn Marksman');
  if (next.ninjaDefuses >= 1) stencils.add('Ghost Defuser');
  if (next.clutchesWon >= 1) stencils.add('1vX Clutch Star');
  if (next.matchesWon >= 1) stencils.add('Canyon Strike Victor');

  const updated: CanyonStrikeMastery = {
    ...next,
    unlockedStencils: Array.from(stencils),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MASTERY_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore storage errors
    }
  }
  return updated;
}
