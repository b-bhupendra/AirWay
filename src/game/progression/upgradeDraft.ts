import { SeededRandom } from '../simulation/SeededRandom';
import type { RunUpgradeId, RunUpgradeOption } from '../types';

export const UPGRADE_CATALOG: readonly RunUpgradeOption[] = [
  {
    id: 'cannon_overclock',
    title: 'GAU-8 Overclock',
    category: 'CANNON',
    summary: '+22% 30mm rotary damage & tighter dispersion.',
    maxStacks: 3,
    accentHex: '#F6B868',
  },
  {
    id: 'ccip_smart_fuse',
    title: 'Mk-82 Smart Fuse',
    category: 'ORDNANCE',
    summary: '+24% blast radius & faster bomb rack reload.',
    maxStacks: 2,
    accentHex: '#F97316',
  },
  {
    id: 'akatsuki_capacitor',
    title: 'Akatsuki Capacitor',
    category: 'FEVER',
    summary: '+30% Flow charge gain from grazes & chain pops.',
    maxStacks: 2,
    accentHex: '#C084FC',
  },
  {
    id: 'composite_armor',
    title: 'Titanium Bathtub Plating',
    category: 'AIRFRAME',
    summary: '+25 Max Hull & immediate +30 Hull field repair.',
    maxStacks: 2,
    accentHex: '#34D399',
  },
  {
    id: 'escort_beacon',
    title: 'Allied Escort Beacon',
    category: 'SUPPORT',
    summary: 'Reinforces +4 Allied Troopers & boosts ally fire rate.',
    maxStacks: 2,
    accentHex: '#38BDF8',
  },
  {
    id: 'extra_pylon',
    title: 'Underwing Mk-82 Pylon',
    category: 'ORDNANCE',
    summary: '+1 Max Mk-82 bomb capacity & instant full rack refill.',
    maxStacks: 2,
    accentHex: '#FBBF24',
  },
  {
    id: 'magnet_wingtips',
    title: 'Magnetic Pickup Array',
    category: 'UTILITY',
    summary: 'Doubles canyon pickup magnet pull radius.',
    maxStacks: 2,
    accentHex: '#22D3EE',
  },
  {
    id: 'thruster_cycle',
    title: 'Vector Thruster Cycle',
    category: 'AIRFRAME',
    summary: '-25% Barrel Roll cooldown & longer invulnerability window.',
    maxStacks: 2,
    accentHex: '#F472B6',
  },
] as const;

export interface RunUpgradeModifiers {
  cannonDamageMult: number;
  spreadMult: number;
  bombRadiusMult: number;
  bombReloadMult: number;
  flowGainMult: number;
  extraMaxHp: number;
  extraBombSlots: number;
  pickupMagnetMult: number;
  evadeCooldownMult: number;
  allyFireRateMult: number;
}

export function computeUpgradeModifiers(selectedIds: readonly RunUpgradeId[]): RunUpgradeModifiers {
  const counts = new Map<RunUpgradeId, number>();
  for (const id of selectedIds) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const c = (id: RunUpgradeId) => counts.get(id) ?? 0;
  return {
    cannonDamageMult: 1 + c('cannon_overclock') * 0.22,
    spreadMult: Math.max(0.55, 1 - c('cannon_overclock') * 0.14),
    bombRadiusMult: 1 + c('ccip_smart_fuse') * 0.24,
    bombReloadMult: Math.max(0.62, 1 - c('ccip_smart_fuse') * 0.16),
    flowGainMult: 1 + c('akatsuki_capacitor') * 0.3,
    extraMaxHp: c('composite_armor') * 25,
    extraBombSlots: c('extra_pylon'),
    pickupMagnetMult: 1 + c('magnet_wingtips') * 0.85,
    evadeCooldownMult: Math.max(0.55, 1 - c('thruster_cycle') * 0.22),
    allyFireRateMult: 1 + c('escort_beacon') * 0.25,
  };
}

/**
 * Generates 3 deterministic, stack-respecting upgrade choices for a cleared sector.
 */
export function rollUpgradeDraftOptions(
  sortieSeed: number,
  clearedSector: number,
  selectedIds: readonly RunUpgradeId[]
): RunUpgradeOption[] {
  const counts = new Map<RunUpgradeId, number>();
  for (const id of selectedIds) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  const eligible = UPGRADE_CATALOG.filter((u) => (counts.get(u.id) ?? 0) < u.maxStacks);
  const pool = eligible.length >= 3 ? [...eligible] : [...UPGRADE_CATALOG];
  const rng = new SeededRandom(sortieSeed ^ Math.imul(clearedSector + 17, 0x85ebca6b));

  const chosen: RunUpgradeOption[] = [];
  while (chosen.length < 3 && pool.length > 0) {
    const idx = Math.floor(rng.next() * pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }
  return chosen;
}
