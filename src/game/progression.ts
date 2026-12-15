import type { Shared3DAssets } from './models3d';
import type {
  ActiveDirective,
  CosmeticCoatingId,
  CosmeticPlumeId,
  CosmeticTrailId,
  EquippedCosmetics,
  ProgressionState,
  ScoreBreakdown,
} from './types';

export interface CosmeticItem<T extends string> {
  id: T;
  name: string;
  tagline: string;
  unlockRequirement: string;
  swatchHex: string;
  accentHex: string;
}

export const COATING_CATALOG: readonly CosmeticItem<CosmeticCoatingId>[] = [
  {
    id: 'have_glass',
    name: 'Have Glass V',
    tagline: 'Radar-absorbent matte titanium slate',
    unlockRequirement: 'Standard Issue',
    swatchHex: '#434D5A',
    accentHex: '#8E9AAF',
  },
  {
    id: 'midnight_obsidian',
    name: 'Midnight Obsidian',
    tagline: 'Deep carbon-stealth stealth night skin',
    unlockRequirement: 'Complete 1 Directive Set or Strike Pilot',
    swatchHex: '#171C28',
    accentHex: '#A855F7',
  },
  {
    id: 'desert_digital',
    name: 'Desert Digital',
    tagline: 'Arid Sedona canyon tactical camouflage',
    unlockRequirement: 'Complete 2 Directive Sets or Viper Wingman',
    swatchHex: '#B68B56',
    accentHex: '#E8CC92',
  },
  {
    id: 'prototype_chrome',
    name: 'Prototype Chrome',
    tagline: 'Mirror-finished experimental mirror-RAM',
    unlockRequirement: 'Complete 3 Directive Sets or Iron Ace',
    swatchHex: '#CBD5E1',
    accentHex: '#F6B868',
  },
] as const;

export const PLUME_CATALOG: readonly CosmeticItem<CosmeticPlumeId>[] = [
  {
    id: 'fuji_amber',
    name: 'Fuji Amber-Blue',
    tagline: 'Sunrise gold & sapphire Mach shock diamonds',
    unlockRequirement: 'Standard Issue',
    swatchHex: '#FF8A30',
    accentHex: '#60A5FA',
  },
  {
    id: 'violet_plasma',
    name: 'Violet Plasma',
    tagline: 'Akatsuki twilight-violet ionized exhaust',
    unlockRequirement: 'Ignite Akatsuki Fever or 1 Directive Set',
    swatchHex: '#A855F7',
    accentHex: '#F472B6',
  },
  {
    id: 'emerald_jade',
    name: 'Emerald Jade',
    tagline: 'High-energy emerald vectoring thrusters',
    unlockRequirement: 'Defeat Command Boss or 2 Directive Sets',
    swatchHex: '#10B981',
    accentHex: '#6EE7B7',
  },
] as const;

export const TRAIL_CATALOG: readonly CosmeticItem<CosmeticTrailId>[] = [
  {
    id: 'sunrise_pearl',
    name: 'Sunrise Pearl',
    tagline: 'Warm apricot-ivory wingtip vortex ribbons',
    unlockRequirement: 'Standard Issue',
    swatchHex: '#FFF3E0',
    accentHex: '#F6B868',
  },
  {
    id: 'sakura_gold',
    name: 'Sakura Gold',
    tagline: 'Blossom-rose & gold vapor streaks',
    unlockRequirement: 'Hit 20+ Combo or 1 Directive Set',
    swatchHex: '#F9A8D4',
    accentHex: '#FDE047',
  },
  {
    id: 'cobalt_vapor',
    name: 'Cobalt Vapor',
    tagline: 'Electric sapphire supersonic slipstreams',
    unlockRequirement: 'Reach Endless Sector 4 or 2 Directive Sets',
    swatchHex: '#38BDF8',
    accentHex: '#818CF8',
  },
] as const;

interface DirectiveTemplate {
  id: string;
  title: string;
  description: string;
  metric: ActiveDirective['metric'];
  target: number;
}

const DIRECTIVE_POOL: readonly DirectiveTemplate[] = [
  {
    id: 'dir_dive_graze',
    title: 'Canyon Daredevil',
    description: 'Graze 12 orbs during Dive Boost',
    metric: 'dive_graze',
    target: 12,
  },
  {
    id: 'dir_chain_pops',
    title: 'Domino Ignition',
    description: 'Trigger 4 Fuel Depot chain pops',
    metric: 'chain_pops',
    target: 4,
  },
  {
    id: 'dir_extract_allies',
    title: 'Guardian Escort',
    description: 'Finish with 10+ surviving allies',
    metric: 'extract_allies',
    target: 10,
  },
  {
    id: 'dir_fever_ignite',
    title: 'Akatsuki Overdrive',
    description: 'Ignite Akatsuki Fever twice',
    metric: 'fever_ignitions',
    target: 2,
  },
  {
    id: 'dir_combo_20',
    title: 'Canyon Tempest',
    description: 'Reach a 20-hit Combo chain',
    metric: 'max_combo_20',
    target: 20,
  },
  {
    id: 'dir_gold_medals',
    title: 'Flawless Breacher',
    description: 'Earn 3 Gold Sector Medals',
    metric: 'gold_medals',
    target: 3,
  },
  {
    id: 'dir_tanks_6',
    title: 'Armor Breaker',
    description: 'Destroy 8 Armored Tanks',
    metric: 'tanks_destroyed',
    target: 8,
  },
  {
    id: 'dir_supply_2',
    title: 'Field Mutation',
    description: 'Collect 2 Tactical Supply Drops',
    metric: 'supply_drops',
    target: 2,
  },
  {
    id: 'dir_direct_bombs',
    title: 'Surgical CCIP',
    description: 'Land 6 direct Mk-82 strikes',
    metric: 'direct_bombs',
    target: 6,
  },
  {
    id: 'dir_double_bunker',
    title: 'Double Impact',
    description: 'Hit 2 heavy targets with 1 Mk-82',
    metric: 'double_bunker_bomb',
    target: 1,
  },
  {
    id: 'dir_boss_kill',
    title: 'Fortress Slayer',
    description: 'Destroy a Command Fortress Boss',
    metric: 'boss_kills',
    target: 1,
  },
  {
    id: 'dir_endless_4',
    title: 'Deep Canyon Endurance',
    description: 'Reach Sector 4 in Endless Survival',
    metric: 'endless_sector_4',
    target: 4,
  },
];

const PROGRESSION_STORAGE_KEY = 'timeout_warthog_progression_v2';

export function pickThreeDirectives(setIndex: number): ActiveDirective[] {
  const start = (setIndex * 3) % DIRECTIVE_POOL.length;
  const result: ActiveDirective[] = [];
  for (let i = 0; i < 3; i++) {
    const tpl = DIRECTIVE_POOL[(start + i) % DIRECTIVE_POOL.length];
    result.push({
      id: tpl.id,
      title: tpl.title,
      description: tpl.description,
      metric: tpl.metric,
      progress: 0,
      target: tpl.target,
      completed: false,
    });
  }
  return result;
}

export const DEFAULT_EQUIPPED_COSMETICS: EquippedCosmetics = {
  coating: 'have_glass',
  plume: 'fuji_amber',
  trail: 'sunrise_pearl',
};

export function createDefaultProgression(): ProgressionState {
  return {
    directiveSetsCompleted: 0,
    baseMultiplier: 1.0,
    activeDirectives: pickThreeDirectives(0),
    unlockedCoatings: ['have_glass'],
    unlockedPlumes: ['fuji_amber'],
    unlockedTrails: ['sunrise_pearl'],
    equippedCosmetics: { ...DEFAULT_EQUIPPED_COSMETICS },
    bestEndlessSector: 0,
    bestEndlessDistance: 0,
  };
}

const VALID_COATINGS = new Set<CosmeticCoatingId>(COATING_CATALOG.map((c) => c.id));
const VALID_PLUMES = new Set<CosmeticPlumeId>(PLUME_CATALOG.map((p) => p.id));
const VALID_TRAILS = new Set<CosmeticTrailId>(TRAIL_CATALOG.map((t) => t.id));

export function sanitizeProgression(raw: Partial<ProgressionState> | null | undefined): ProgressionState {
  const def = createDefaultProgression();
  if (!raw || typeof raw !== 'object') return def;

  const sets =
    typeof raw.directiveSetsCompleted === 'number' && Number.isFinite(raw.directiveSetsCompleted)
      ? Math.max(0, Math.min(20, Math.round(raw.directiveSetsCompleted)))
      : 0;
  const baseMultiplier = Math.min(3.0, Math.max(1.0, Number((1.0 + sets * 0.1).toFixed(1))));

  const unlockedCoatings = Array.from(
    new Set<CosmeticCoatingId>([
      'have_glass',
      ...(Array.isArray(raw.unlockedCoatings)
        ? raw.unlockedCoatings.filter((c): c is CosmeticCoatingId => VALID_COATINGS.has(c))
        : []),
    ])
  );
  const unlockedPlumes = Array.from(
    new Set<CosmeticPlumeId>([
      'fuji_amber',
      ...(Array.isArray(raw.unlockedPlumes)
        ? raw.unlockedPlumes.filter((p): p is CosmeticPlumeId => VALID_PLUMES.has(p))
        : []),
    ])
  );
  const unlockedTrails = Array.from(
    new Set<CosmeticTrailId>([
      'sunrise_pearl',
      ...(Array.isArray(raw.unlockedTrails)
        ? raw.unlockedTrails.filter((t): t is CosmeticTrailId => VALID_TRAILS.has(t))
        : []),
    ])
  );

  const rawEq = raw.equippedCosmetics;
  const coating: CosmeticCoatingId =
    rawEq?.coating && unlockedCoatings.includes(rawEq.coating) ? rawEq.coating : 'have_glass';
  const plume: CosmeticPlumeId =
    rawEq?.plume && unlockedPlumes.includes(rawEq.plume) ? rawEq.plume : 'fuji_amber';
  const trail: CosmeticTrailId =
    rawEq?.trail && unlockedTrails.includes(rawEq.trail) ? rawEq.trail : 'sunrise_pearl';

  let activeDirectives = def.activeDirectives;
  if (Array.isArray(raw.activeDirectives) && raw.activeDirectives.length === 3) {
    activeDirectives = raw.activeDirectives.map((d, idx) => {
      const tpl = DIRECTIVE_POOL.find((t) => t.id === d?.id) ?? DIRECTIVE_POOL[idx];
      const prog =
        typeof d?.progress === 'number' && Number.isFinite(d.progress)
          ? Math.max(0, Math.min(tpl.target, Math.round(d.progress)))
          : 0;
      return {
        id: tpl.id,
        title: tpl.title,
        description: tpl.description,
        metric: tpl.metric,
        progress: prog,
        target: tpl.target,
        completed: Boolean(d?.completed) || prog >= tpl.target,
      };
    });
  } else if (sets > 0) {
    activeDirectives = pickThreeDirectives(sets);
  }

  return {
    directiveSetsCompleted: sets,
    baseMultiplier,
    activeDirectives,
    unlockedCoatings,
    unlockedPlumes,
    unlockedTrails,
    equippedCosmetics: { coating, plume, trail },
    bestEndlessSector:
      typeof raw.bestEndlessSector === 'number' && Number.isFinite(raw.bestEndlessSector)
        ? Math.max(0, Math.round(raw.bestEndlessSector))
        : 0,
    bestEndlessDistance:
      typeof raw.bestEndlessDistance === 'number' && Number.isFinite(raw.bestEndlessDistance)
        ? Math.max(0, Math.round(raw.bestEndlessDistance))
        : 0,
  };
}

export function loadLocalProgression(): ProgressionState {
  if (typeof window === 'undefined') return createDefaultProgression();
  try {
    const raw = window.localStorage.getItem(PROGRESSION_STORAGE_KEY);
    if (!raw) return createDefaultProgression();
    return sanitizeProgression(JSON.parse(raw) as Partial<ProgressionState>);
  } catch {
    return createDefaultProgression();
  }
}

export function saveLocalProgression(state: ProgressionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage issues
  }
}

export function mergeProgressionStates(
  local: ProgressionState,
  cloud: Partial<ProgressionState> | null | undefined
): ProgressionState {
  if (!cloud) return local;
  const cleanCloud = sanitizeProgression(cloud);
  const sets = Math.max(local.directiveSetsCompleted, cleanCloud.directiveSetsCompleted);
  const useCloudDirs = cleanCloud.directiveSetsCompleted >= local.directiveSetsCompleted;
  const unlockedCoatings = Array.from(
    new Set<CosmeticCoatingId>([...local.unlockedCoatings, ...cleanCloud.unlockedCoatings])
  );
  const unlockedPlumes = Array.from(
    new Set<CosmeticPlumeId>([...local.unlockedPlumes, ...cleanCloud.unlockedPlumes])
  );
  const unlockedTrails = Array.from(
    new Set<CosmeticTrailId>([...local.unlockedTrails, ...cleanCloud.unlockedTrails])
  );

  return sanitizeProgression({
    directiveSetsCompleted: sets,
    baseMultiplier: Math.min(3.0, Number((1.0 + sets * 0.1).toFixed(1))),
    activeDirectives: useCloudDirs ? cleanCloud.activeDirectives : local.activeDirectives,
    unlockedCoatings,
    unlockedPlumes,
    unlockedTrails,
    equippedCosmetics: local.equippedCosmetics,
    bestEndlessSector: Math.max(local.bestEndlessSector, cleanCloud.bestEndlessSector),
    bestEndlessDistance: Math.max(local.bestEndlessDistance, cleanCloud.bestEndlessDistance),
  });
}

/**
 * Evaluates a completed sortie against the pilot's 3 active Tactical Directives,
 * permanently increments the Base Score Multiplier when a 3-slot set completes,
 * and unlocks eligible RAM coatings, plumes, and wingtip trails.
 */
export function applySortieToProgression(
  prev: ProgressionState,
  breakdown: ScoreBreakdown,
  mode: 'sortie' | 'endless',
  bestCareerScore: number
): {
  next: ProgressionState;
  newlyCompletedDirectives: string[];
  newlyUnlockedCosmetics: string[];
  setCompleted: boolean;
} {
  const newlyCompletedDirectives: string[] = [];
  const nextDirectives = prev.activeDirectives.map((dir) => {
    if (dir.completed) return dir;
    let delta = 0;
    let singleRunPeak = false;
    switch (dir.metric) {
      case 'dive_graze':
        delta = breakdown.diveBoostGrazes;
        break;
      case 'double_bunker_bomb':
        delta = breakdown.doubleBunkerBombHits;
        break;
      case 'extract_allies':
        singleRunPeak = true;
        delta = breakdown.outcome === 'MISSION_COMPLETE' ? breakdown.survivingFriendlies : 0;
        break;
      case 'chain_pops':
        delta = breakdown.chainPops;
        break;
      case 'fever_ignitions':
        delta = breakdown.feverIgnitions;
        break;
      case 'max_combo_20':
        singleRunPeak = true;
        delta = breakdown.maxCombo;
        break;
      case 'gold_medals':
        delta = breakdown.goldMedals;
        break;
      case 'tanks_destroyed':
        delta = breakdown.tanksDestroyed;
        break;
      case 'supply_drops':
        delta = breakdown.supplyDropsCollected;
        break;
      case 'boss_kills':
        delta = breakdown.bossesDestroyed;
        break;
      case 'direct_bombs':
        delta = breakdown.bombDirectHits;
        break;
      case 'endless_sector_4':
        singleRunPeak = true;
        delta = mode === 'endless' ? breakdown.sectorsCleared : 0;
        break;
    }

    const nextProgress = singleRunPeak
      ? Math.max(dir.progress, Math.min(dir.target, delta))
      : Math.min(dir.target, dir.progress + delta);
    const completed = nextProgress >= dir.target;
    if (completed && !dir.completed) {
      newlyCompletedDirectives.push(dir.title);
    }
    return {
      ...dir,
      progress: nextProgress,
      completed,
    };
  });

  let sets = prev.directiveSetsCompleted;
  let finalDirectives = nextDirectives;
  let setCompleted = false;

  if (nextDirectives.every((d) => d.completed)) {
    sets = Math.min(20, sets + 1);
    finalDirectives = pickThreeDirectives(sets);
    setCompleted = true;
  }

  const unlockedCoatings = new Set<CosmeticCoatingId>(prev.unlockedCoatings);
  const unlockedPlumes = new Set<CosmeticPlumeId>(prev.unlockedPlumes);
  const unlockedTrails = new Set<CosmeticTrailId>(prev.unlockedTrails);
  const newlyUnlockedCosmetics: string[] = [];

  const grantCoating = (id: CosmeticCoatingId, label: string) => {
    if (!unlockedCoatings.has(id)) {
      unlockedCoatings.add(id);
      newlyUnlockedCosmetics.push(`${label} Coating`);
    }
  };
  const grantPlume = (id: CosmeticPlumeId, label: string) => {
    if (!unlockedPlumes.has(id)) {
      unlockedPlumes.add(id);
      newlyUnlockedCosmetics.push(`${label} Plume`);
    }
  };
  const grantTrail = (id: CosmeticTrailId, label: string) => {
    if (!unlockedTrails.has(id)) {
      unlockedTrails.add(id);
      newlyUnlockedCosmetics.push(`${label} Trail`);
    }
  };

  if (sets >= 1 || bestCareerScore >= 2500) grantCoating('midnight_obsidian', 'Midnight Obsidian');
  if (sets >= 2 || bestCareerScore >= 6000) grantCoating('desert_digital', 'Desert Digital');
  if (sets >= 3 || bestCareerScore >= 9500) grantCoating('prototype_chrome', 'Prototype Chrome');

  if (sets >= 1 || breakdown.feverIgnitions >= 1) grantPlume('violet_plasma', 'Violet Plasma');
  if (sets >= 2 || breakdown.bossesDestroyed >= 1) grantPlume('emerald_jade', 'Emerald Jade');

  if (sets >= 1 || breakdown.maxCombo >= 20) grantTrail('sakura_gold', 'Sakura Gold');
  if (sets >= 2 || (mode === 'endless' && breakdown.sectorsCleared >= 4)) {
    grantTrail('cobalt_vapor', 'Cobalt Vapor');
  }

  const bestEndlessSector =
    mode === 'endless'
      ? Math.max(prev.bestEndlessSector, breakdown.sectorsCleared)
      : prev.bestEndlessSector;
  const bestEndlessDistance =
    mode === 'endless'
      ? Math.max(prev.bestEndlessDistance, breakdown.distanceMeters)
      : prev.bestEndlessDistance;

  const next = sanitizeProgression({
    directiveSetsCompleted: sets,
    baseMultiplier: Math.min(3.0, Number((1.0 + sets * 0.1).toFixed(1))),
    activeDirectives: finalDirectives,
    unlockedCoatings: Array.from(unlockedCoatings),
    unlockedPlumes: Array.from(unlockedPlumes),
    unlockedTrails: Array.from(unlockedTrails),
    equippedCosmetics: prev.equippedCosmetics,
    bestEndlessSector,
    bestEndlessDistance,
  });

  saveLocalProgression(next);
  return { next, newlyCompletedDirectives, newlyUnlockedCosmetics, setCompleted };
}

/**
 * Applies the pilot's equipped RAM Coating, Afterburner Plume, and Wingtip Ribbon color
 * directly onto live Shared3DAssets PBR materials (used by both the 3D Hangar and 3D Combat Engine).
 */
export function applyCosmeticLoadoutToAssets(
  assets: Shared3DAssets,
  equipped: EquippedCosmetics
): { trailHex: number; plumeLightHex: number; plumeBoostHex: number } {
  // 1. RAM Camo Coating
  switch (equipped.coating) {
    case 'midnight_obsidian':
      assets.matAirframe.color.setHex(0x4a5266);
      assets.matAirframe.metalness = 0.76;
      assets.matAirframe.roughness = 0.28;
      assets.matAirframe.clearcoat = 0.62;
      assets.matFacetedRam.color.setHex(0x1f2536);
      assets.matFacetedRamLight.color.setHex(0x524b75);
      assets.matAirframeDark.color.setHex(0x141824);
      assets.matVerticalFin.color.setHex(0x7c86a1);
      break;
    case 'desert_digital':
      assets.matAirframe.color.setHex(0xdfd0b4);
      assets.matAirframe.metalness = 0.34;
      assets.matAirframe.roughness = 0.56;
      assets.matAirframe.clearcoat = 0.18;
      assets.matFacetedRam.color.setHex(0xa88252);
      assets.matFacetedRamLight.color.setHex(0xdcc397);
      assets.matAirframeDark.color.setHex(0x6d5235);
      assets.matVerticalFin.color.setHex(0xe5d3b2);
      break;
    case 'prototype_chrome':
      assets.matAirframe.color.setHex(0xf1f5f9);
      assets.matAirframe.metalness = 0.94;
      assets.matAirframe.roughness = 0.14;
      assets.matAirframe.clearcoat = 0.92;
      assets.matFacetedRam.color.setHex(0xcbd5e1);
      assets.matFacetedRamLight.color.setHex(0xf8fafc);
      assets.matAirframeDark.color.setHex(0x64748b);
      assets.matVerticalFin.color.setHex(0xffffff);
      break;
    case 'have_glass':
    default:
      assets.matAirframe.color.setHex(0xffffff);
      assets.matAirframe.metalness = 0.66;
      assets.matAirframe.roughness = 0.38;
      assets.matAirframe.clearcoat = 0.36;
      assets.matFacetedRam.color.setHex(0x434d5a);
      assets.matFacetedRamLight.color.setHex(0x6b7787);
      assets.matAirframeDark.color.setHex(0x323942);
      assets.matVerticalFin.color.setHex(0xffffff);
      break;
  }

  // 2. Afterburner Plume Color
  let plumeLightHex = 0xff9b3d;
  let plumeBoostHex = 0xffc978;
  switch (equipped.plume) {
    case 'violet_plasma':
      assets.matAfterburnerOuter.color.setHex(0xa855f7);
      assets.matAfterburnerInner.color.setHex(0xf472b6);
      assets.matShockDiamond.color.setHex(0xfdf4ff);
      assets.matAfterburnerHalo.color.setHex(0xc084fc);
      assets.matExhaustRing.color.setHex(0xd946ef);
      assets.matExhaustGlow.color.setHex(0xf0abfc);
      plumeLightHex = 0xa855f7;
      plumeBoostHex = 0xf472b6;
      break;
    case 'emerald_jade':
      assets.matAfterburnerOuter.color.setHex(0x10b981);
      assets.matAfterburnerInner.color.setHex(0x6ee7b7);
      assets.matShockDiamond.color.setHex(0xecfdf5);
      assets.matAfterburnerHalo.color.setHex(0x34d399);
      assets.matExhaustRing.color.setHex(0x34d399);
      assets.matExhaustGlow.color.setHex(0xa7f3d0);
      plumeLightHex = 0x10b981;
      plumeBoostHex = 0x6ee7b7;
      break;
    case 'fuji_amber':
    default:
      assets.matAfterburnerOuter.color.setHex(0xff8a30);
      assets.matAfterburnerInner.color.setHex(0x60a5fa);
      assets.matShockDiamond.color.setHex(0xe0f2fe);
      assets.matAfterburnerHalo.color.setHex(0xff9436);
      assets.matExhaustRing.color.setHex(0xffa73b);
      assets.matExhaustGlow.color.setHex(0xffd175);
      plumeLightHex = 0xff9b3d;
      plumeBoostHex = 0xffc978;
      break;
  }

  // 3. Wingtip Ribbon Trail Color
  const trailHex =
    equipped.trail === 'sakura_gold'
      ? 0xf9a8d4
      : equipped.trail === 'cobalt_vapor'
        ? 0x38bdf8
        : 0xfff3e0;

  return { trailHex, plumeLightHex, plumeBoostHex };
}
