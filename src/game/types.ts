export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'UPGRADE_SELECTION' | 'GAME_OVER';

export type GameMode = 'sortie' | 'endless';

export type Faction = 'friendly' | 'enemy';

export type PilotGrade = 'S+' | 'S' | 'A' | 'B' | 'C';

export type ThrottleMode = 'BOOST' | 'CRUISE' | 'BRAKE';

export type SectorMedal = 'GOLD' | 'SILVER' | 'BRONZE' | 'NONE';

export type WeaponMutationKind = 'cluster_mk82' | 'twin_laser' | 'wingman_drone';

export type PickupKind = 'repair' | 'ordnance' | 'flow' | 'shield' | 'overdrive' | 'cache';

export type EncounterPatternKind =
  | 'infantry_advance'
  | 'armour_column'
  | 'flak_corridor'
  | 'crossfire'
  | 'elite_assault'
  | 'command_encounter'
  | 'sector_boss';

export type SquadState = 'ADVANCE' | 'HOLD' | 'ENGAGE' | 'FLANK' | 'SUPPRESSED';

export type SoldierRole = 'rifle' | 'heavy' | 'scout' | 'flanker';

export type TankRole = 'anti_air' | 'armour_hunter' | 'heavy';

export type BunkerRole = 'flak' | 'command' | 'radar';

export type RunUpgradeId =
  | 'cannon_overclock'
  | 'ccip_smart_fuse'
  | 'akatsuki_capacitor'
  | 'composite_armor'
  | 'escort_beacon'
  | 'extra_pylon'
  | 'magnet_wingtips'
  | 'thruster_cycle';

export interface RunUpgradeOption {
  id: RunUpgradeId;
  title: string;
  category: 'CANNON' | 'ORDNANCE' | 'FEVER' | 'AIRFRAME' | 'SUPPORT' | 'UTILITY';
  summary: string;
  maxStacks: number;
  accentHex: string;
}

export type GraphicsQuality = 'performance' | 'balanced' | 'high';

export type TouchControlsMode = 'auto' | 'always' | 'off';

export type TouchScheme = 'one_thumb' | 'two_thumb';

export type TouchHandedness = 'right' | 'left';

export type OverdriveChoiceKind = 'rapid' | 'salvo' | 'shield';

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  reducedMotion: boolean;
  reduceFlashes: boolean;
  showSubtitles: boolean;
  touchControlsMode: TouchControlsMode;
  touchScheme: TouchScheme;
  touchHandedness: TouchHandedness;
  showPerfOverlay: boolean;
}

export interface DailyState {
  dateKey: string;
  seed: number;
  attemptsUsed: number;
  maxAttempts: number;
  bestScore: number;
  streakDays: number;
  lastPlayedDate: string | null;
  forgivenWeekKey: string | null;
  forgivenUsed: boolean;
}

export interface StarRating {
  stars: 0 | 1 | 2 | 3;
  aceTarget: number;
  completed: boolean;
  cleanAllies: boolean;
  aceHit: boolean;
}

export interface PerfTelemetry {
  simStepMs: number;
  droppedSteps: number;
  activeSoldiers: number;
  activeTanks: number;
  activeBunkers: number;
  activeProjectiles: number;
  spatialQueries: number;
  spatialCandidates: number;
}

export type ValidationStatus = 'accepted' | 'clamped' | 'unverified';

export type CosmeticCoatingId =
  | 'have_glass'
  | 'midnight_obsidian'
  | 'desert_digital'
  | 'prototype_chrome';

export type CosmeticPlumeId = 'fuji_amber' | 'violet_plasma' | 'emerald_jade';

export type CosmeticTrailId = 'sunrise_pearl' | 'sakura_gold' | 'cobalt_vapor';

export interface EquippedCosmetics {
  coating: CosmeticCoatingId;
  plume: CosmeticPlumeId;
  trail: CosmeticTrailId;
}

export interface ActiveDirective {
  id: string;
  title: string;
  description: string;
  metric:
    | 'dive_graze'
    | 'double_bunker_bomb'
    | 'extract_allies'
    | 'chain_pops'
    | 'fever_ignitions'
    | 'max_combo_20'
    | 'gold_medals'
    | 'tanks_destroyed'
    | 'supply_drops'
    | 'boss_kills'
    | 'direct_bombs'
    | 'endless_sector_4';
  progress: number;
  target: number;
  completed: boolean;
}

export interface ProgressionState {
  directiveSetsCompleted: number;
  baseMultiplier: number;
  activeDirectives: ActiveDirective[];
  unlockedCoatings: CosmeticCoatingId[];
  unlockedPlumes: CosmeticPlumeId[];
  unlockedTrails: CosmeticTrailId[];
  equippedCosmetics: EquippedCosmetics;
  bestEndlessSector: number;
  bestEndlessDistance: number;
}

/**
 * Rebalanced Arcade Scoring Economy (Critiques 1 & 2 Unified)
 * - Zero punitive bullet tax (0 per shot; rewarded via End-of-Sector Accuracy Bonus)
 * - Zero continuous time tax (0 per second; encourages bold exploration & boss duels)
 * - Zero -500 friendly fire score wipe (replaced by Combo reset + 1.5s Weapons Jam)
 * - Balanced surviving ally bonus (+150 each) so combat skill leads the board
 */
export const SCORING = {
  ENEMY_KILLED: 15,
  TANK_DESTROYED: 80,
  ELITE_TANK_DESTROYED: 160,
  BUNKER_DESTROYED: 200,
  BOSS_DESTROYED: 750,
  BOMB_DIRECT_HIT: 60,
  ENEMY_BY_FRIENDLY: 15,
  GRAZE_BONUS: 20,
  BULLET_CANCEL: 25,
  FUEL_DEPOT_POP: 50,
  SUPPLY_DROP_COLLECT: 100,
  SECTOR_PRIMARY_BONUS: 250,
  SECTOR_MEDAL_GOLD: 300,
  SECTOR_MEDAL_SILVER: 150,
  SECTOR_MEDAL_BRONZE: 75,
  FRIENDLY_FIRE: 0,
  BULLET_FIRED: 0,
  TIME_PER_SECOND: 0,
  SURVIVING_FRIENDLY: 150,
} as const;

export interface ComboTier {
  threshold: number;
  multiplier: number;
  title: string;
}

export const COMBO_TIERS: readonly ComboTier[] = [
  { threshold: 0, multiplier: 1.0, title: '' },
  { threshold: 5, multiplier: 1.5, title: 'WINGMAN STREAK' },
  { threshold: 10, multiplier: 2.0, title: 'SKY STREAK' },
  { threshold: 20, multiplier: 3.0, title: 'CANYON TEMPEST' },
  { threshold: 35, multiplier: 4.0, title: 'IRON MAELSTROM' },
  { threshold: 50, multiplier: 5.0, title: 'AKATSUKI GODLIKE' },
] as const;

export function getComboTier(combo: number): {
  multiplier: number;
  title: string;
  nextThreshold: number | null;
  progressToNext: number;
} {
  let current = COMBO_TIERS[0];
  let next: ComboTier | null = COMBO_TIERS[1];
  for (let i = COMBO_TIERS.length - 1; i >= 0; i--) {
    if (combo >= COMBO_TIERS[i].threshold) {
      current = COMBO_TIERS[i];
      next = i + 1 < COMBO_TIERS.length ? COMBO_TIERS[i + 1] : null;
      break;
    }
  }
  const progressToNext = next
    ? Math.min(1, Math.max(0, (combo - current.threshold) / Math.max(1, next.threshold - current.threshold)))
    : 1;
  return {
    multiplier: current.multiplier,
    title: current.title,
    nextThreshold: next ? next.threshold : null,
    progressToNext,
  };
}

export const BATTLEFIELD_CONFIG = {
  TOTAL_SECTORS: 8,
  SECTOR_LENGTH: 1150,
  SCROLL_SPEED: 112,
  WORLD_WIDTH: 1280,
} as const;

export interface SectorObjectiveSnapshot {
  sector: number;
  primaryLabel: string;
  primaryDone: boolean;
  primaryCurrent: number;
  primaryTarget: number;
  secondary1Label: string;
  secondary1Done: boolean;
  secondary2Label: string;
  secondary2Done: boolean;
  skillLabel: string;
  skillDone: boolean;
  gateHolding: boolean;
  isBossSector: boolean;
  bossName: string | null;
  bossHp: number;
  bossMaxHp: number;
}

export interface SectorMedalRecord {
  sector: number;
  medal: SectorMedal;
  accuracyPct: number;
  accuracyBonus: number;
  medalBonus: number;
}

export interface EdgeChevron {
  id: string;
  side: 'left' | 'right' | 'top';
  posPct: number;
  kind: 'ally_distress' | 'flak_lock' | 'supply_drop' | 'boss';
  label: string;
}

export interface ActionLogEvent {
  t: number; // elapsed seconds (rounded to 0.1s)
  e: 'bunker' | 'tank' | 'boss' | 'chain' | 'fever' | 'sector' | 'jam' | 'supply';
  v?: number;
}

export interface ScoreBreakdown {
  enemiesKilled: number;
  tanksDestroyed: number;
  bunkersDestroyed: number;
  bossesDestroyed: number;
  bombsDropped: number;
  bombDirectHits: number;
  enemyByFriendly: number;
  grazeCount: number;
  bulletsCanceled: number;
  chainPops: number;
  feverIgnitions: number;
  supplyDropsCollected: number;
  maxCombo: number;
  diveBoostGrazes: number;
  doubleBunkerBombHits: number;
  friendlyFireCount: number;
  bulletsFired: number;
  shotsHit: number;
  accuracyPct: number;
  accuracyBonus: number;
  sectorMedals: SectorMedalRecord[];
  goldMedals: number;
  baseMultiplier: number;
  elapsedSeconds: number;
  distanceMeters: number;
  bestEndlessDistance: number;
  bestEndlessSector: number;
  survivingFriendlies: number;
  initialFriendlies: number;
  combatScore: number;
  survivingBonus: number;
  comboBankBonus: number;
  finalScore: number;
  grade: PilotGrade;
  starRating: StarRating;
  isNewHighScore: boolean;
  highScore: number;
  outcome: 'MISSION_COMPLETE' | 'SQUADS_LOST' | 'AIRCRAFT_DESTROYED' | 'SORTIE_ABORTED';
  deathCause: string | null;
  sectorsCleared: number;
  isDailySortie: boolean;
  dailyDateKey: string | null;
  runId: string;
  selectedUpgrades: RunUpgradeId[];
  sortieSeed: number;
  sortieToken: string | null;
  actionLog: ActionLogEvent[];
  newlyCompletedDirectives: string[];
  newlyUnlockedCosmetics: string[];
  directiveSetCompletedThisRun: boolean;
  nextGoalTip: string;
}

export interface ProjectedCallout {
  id: number;
  screenX: number;
  screenY: number;
  text: string;
  color: string;
  opacity: number;
  scale: number;
}

export interface HudSnapshot {
  enemiesRemaining: number;
  tanksRemaining: number;
  bunkersRemaining: number;
  bunkersDestroyed: number;
  friendliesAlive: number;
  friendlyFireCount: number;
  bulletsFired: number;
  elapsedSeconds: number;
  enemiesKilled: number;
  tanksDestroyed: number;
  enemyByFriendly: number;
  grazeCount: number;
  combo: number;
  comboTimer: number;
  comboMultiplier: number;
  comboTitle: string;
  nextComboThreshold: number | null;
  comboProgressToNext: number;
  canyonSkimActive: boolean;
  baseMultiplier: number;
  flowCharge: number;
  feverActive: boolean;
  feverRemaining: number;
  feverDuration: number;
  focusActive: boolean;
  weaponsJamTimer: number;
  bombsReady: number;
  maxBombs: number;
  bombReloadProgress: number;
  ccipLocked: boolean;
  ccipFriendlyDanger: boolean;
  weaponMutation: WeaponMutationKind | null;
  mutationTimer: number;
  mutationDuration: number;
  airspeedKnots: number;
  altitudeFt: number;
  throttleMode: ThrottleMode;
  evadeReady: boolean;
  evadeProgress: number;
  liveScore: number;
  highScore: number;
  currentSector: number;
  totalSectors: number;
  sectorProgress: number;
  distanceMeters: number;
  bestEndlessDistance: number;
  bestEndlessSector: number;
  friendlyFireFlash: number;
  aircraftHp: number;
  aircraftMaxHp: number;
  hullChangedRecently: boolean;
  flowChangedRecently: boolean;
  aircraftScreenPos: { x: number; y: number } | null;
  ccipScreenPos: { x: number; y: number } | null;
  holdFireScreenPos: { x: number; y: number } | null;
  holdFireReason: string | null;
  edgeChevrons: EdgeChevron[];
  callouts: ProjectedCallout[];
  sectorObjective: SectorObjectiveSnapshot;
  sectorBanner: { title: string; subtitle: string; medal?: SectorMedal } | null;
  activeDirectives: ActiveDirective[];
  encounterPatternTitle: string;
  cannonHeat: number;
  cannonOverheated: boolean;
  comboInGraceTail: boolean;
  overdriveChoiceActive: boolean;
  overdriveChoiceTimer: number;
  activeOverdriveKind: OverdriveChoiceKind | null;
  activeOverdriveTimer: number;
  ghostPaceDelta: number | null;
  subtitleCue: string | null;
  qualityAutoDowngraded: boolean;
  isDailySortie: boolean;
  shieldTimer: number;
  overdriveTimer: number;
  selectedUpgrades: RunUpgradeId[];
  perfTelemetry: PerfTelemetry | null;
  gameMode: GameMode;
}
