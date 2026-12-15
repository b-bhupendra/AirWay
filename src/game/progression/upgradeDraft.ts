import { SeededRandom } from '../simulation/SeededRandom';
import type { GameMode, RunUpgradeId, RunUpgradeOption } from '../types';

export const UPGRADE_CATALOG: readonly RunUpgradeOption[] = [
  {
    id: 'cannon_overclock',
    title: 'GAU-8 Overclock',
    category: 'CANNON',
    summary: '+25% 30mm damage, tighter spread & 20% slower cannon heat buildup.',
    maxStacks: 1,
    accentHex: '#F6B868',
  },
  {
    id: 'ccip_smart_fuse',
    title: 'Mk-82 Smart Fuse',
    category: 'ORDNANCE',
    summary: '+28% blast radius & 22% faster Mk-82 bomb rack reload.',
    maxStacks: 1,
    accentHex: '#F97316',
  },
  {
    id: 'akatsuki_capacitor',
    title: 'Akatsuki Capacitor',
    category: 'FEVER',
    summary: '+35% Flow charge gain from grazes, kills & fuel depot chains.',
    maxStacks: 1,
    accentHex: '#C084FC',
  },
  {
    id: 'composite_armor',
    title: 'Titanium Bathtub Plating',
    category: 'AIRFRAME',
    summary: '+30 Max Hull & immediate +40 Hull field repair.',
    maxStacks: 1,
    accentHex: '#34D399',
  },
  {
    id: 'escort_beacon',
    title: 'Allied Escort Beacon',
    category: 'SUPPORT',
    summary: 'Deploys +5 Allied Troopers & boosts friendly squad fire rate.',
    maxStacks: 1,
    accentHex: '#38BDF8',
  },
  {
    id: 'extra_pylon',
    title: 'Underwing Mk-82 Pylon',
    category: 'ORDNANCE',
    summary: '+1 Max Mk-82 bomb slot & instant full ordnance reload.',
    maxStacks: 1,
    accentHex: '#FBBF24',
  },
  {
    id: 'magnet_wingtips',
    title: 'Magnetic Pickup Array',
    category: 'UTILITY',
    summary: 'Doubles canyon pickup magnet pull radius & extends shield duration.',
    maxStacks: 1,
    accentHex: '#22D3EE',
  },
  {
    id: 'thruster_cycle',
    title: 'Vector Thruster Cycle',
    category: 'AIRFRAME',
    summary: '-25% Barrel Roll cooldown & faster heat cooling during Dive Boost.',
    maxStacks: 1,
    accentHex: '#F472B6',
  },
] as const;

export interface RunUpgradeModifiers {
  cannonDamageMult: number;
  spreadMult: number;
  heatBuildMult: number;
  heatCoolMult: number;
  bombRadiusMult: number;
  bombReloadMult: number;
  flowGainMult: number;
  extraMaxHp: number;
  extraBombSlots: number;
  pickupMagnetMult: number;
  evadeCooldownMult: number;
  allyFireRateMult: number;
}

export function shouldOfferUpgradeDraft(clearedSector: number, mode: GameMode): boolean {
  if (mode === 'sortie') {
    // Exactly 2 crisp build-defining picks per 8-sector sortie (Sectors 2 and 5)
    return clearedSector === 2 || clearedSector === 5;
  }
  return clearedSector > 0 && clearedSector % 3 === 0;
}

export function computeUpgradeModifiers(selectedIds: readonly RunUpgradeId[]): RunUpgradeModifiers {
  const has = (id: RunUpgradeId) => selectedIds.includes(id);
  return {
    cannonDamageMult: has('cannon_overclock') ? 1.25 : 1.0,
    spreadMult: has('cannon_overclock') ? 0.8 : 1.0,
    heatBuildMult: has('cannon_overclock') ? 0.8 : 1.0,
    heatCoolMult: has('thruster_cycle') ? 1.28 : 1.0,
    bombRadiusMult: has('ccip_smart_fuse') ? 1.28 : 1.0,
    bombReloadMult: has('ccip_smart_fuse') ? 0.78 : 1.0,
    flowGainMult: has('akatsuki_capacitor') ? 1.35 : 1.0,
    extraMaxHp: has('composite_armor') ? 30 : 0,
    extraBombSlots: has('extra_pylon') ? 1 : 0,
    pickupMagnetMult: has('magnet_wingtips') ? 2.0 : 1.0,
    evadeCooldownMult: has('thruster_cycle') ? 0.75 : 1.0,
    allyFireRateMult: has('escort_beacon') ? 1.3 : 1.0,
  };
}

/**
 * Generates 3 deterministic, non-duplicate upgrade choices for a cleared sector.
 */
export function rollUpgradeDraftOptions(
  sortieSeed: number,
  clearedSector: number,
  selectedIds: readonly RunUpgradeId[]
): RunUpgradeOption[] {
  const eligible = UPGRADE_CATALOG.filter((u) => !selectedIds.includes(u.id));
  const pool = eligible.length >= 3 ? [...eligible] : [...UPGRADE_CATALOG];
  const rng = new SeededRandom(sortieSeed ^ Math.imul(clearedSector + 17, 0x85ebca6b));

  const chosen: RunUpgradeOption[] = [];
  while (chosen.length < 3 && pool.length > 0) {
    const idx = Math.floor(rng.next() * pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }
  return chosen;
}
