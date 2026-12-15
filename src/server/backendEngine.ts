import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { GlobalStanding, LeaderboardEntry, PilotProfileData, PilotRankTitle } from '../game/ranking';
import {
  SCORING,
  type ActionLogEvent,
  type GameMode,
  type PilotGrade,
  type ValidationStatus,
} from '../game/types';

export const PLAYABLE_HALF_WIDTH = 31.0;
export const TERRAIN_HALF_WIDTH = 86.0;
export const CHUNK_LENGTH = 160.0;
export const CHUNK_SEG_X = 76;
export const CHUNK_SEG_Z = 62;
export const CHUNK_VERTEX_COUNT = (CHUNK_SEG_X + 1) * (CHUNK_SEG_Z + 1); // 4,851
export const CHUNK_BYTE_LENGTH = CHUNK_VERTEX_COUNT * 4 * 4;
const BOMB_GRAVITY = 26.5;
const MIN_SCORE = 0;
const MAX_SCORE = 5000000;
const SORTIE_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_IDEMPOTENT_RUNS = 5000;
const MAX_AUDIT_ENTRIES = 200;

const ALLOWED_UPGRADE_IDS = new Set([
  'cannon_overclock',
  'ccip_smart_fuse',
  'akatsuki_capacitor',
  'composite_armor',
  'escort_beacon',
  'extra_pylon',
  'magnet_wingtips',
  'thruster_cycle',
]);

// Ephemeral process-scoped fallback secret when SORTIE_SIGNING_SECRET is not provided in env.
const EPHEMERAL_SIGNING_SECRET = randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SORTIE_SIGNING_SECRET?.trim() || EPHEMERAL_SIGNING_SECRET;
}

export interface SortieSessionToken {
  mode: GameMode;
  sortieSeed: number;
  sortieToken: string;
  issuedAtMs: number;
}

export interface SortieEvaluationInput {
  callsign?: string;
  mode?: string;
  outcome?: string;
  enemiesKilled?: number;
  tanksDestroyed?: number;
  bunkersDestroyed?: number;
  bossesDestroyed?: number;
  bombsDropped?: number;
  bombDirectHits?: number;
  enemyByFriendly?: number;
  grazeCount?: number;
  bulletsCanceled?: number;
  chainPops?: number;
  feverIgnitions?: number;
  supplyDropsCollected?: number;
  accuracyBonus?: number;
  comboBankBonus?: number;
  goldMedals?: number;
  baseMultiplier?: number;
  maxCombo?: number;
  friendlyFireCount?: number;
  bulletsFired?: number;
  elapsedSeconds?: number;
  survivingFriendlies?: number;
  sectorsCleared?: number;
  combatScore?: number;
  finalScore?: number;
  isDailySortie?: boolean;
  sortieSeed?: number;
  sortieToken?: string | null;
  runId?: string;
  selectedUpgrades?: string[];
  actionLog?: ActionLogEvent[];
}

export interface SortieEvaluationResult {
  callsign: string;
  mode: GameMode;
  combatScore: number;
  survivingBonus: number;
  finalScore: number;
  grade: PilotGrade;
  rankTitle: PilotRankTitle;
  rankLevel: number;
  verified: boolean;
  tokenVerified: boolean;
  validationStatus: ValidationStatus;
  submissionId: string;
}

export interface SortieTelemetryEntry {
  callsign: string;
  mode: GameMode;
  score: number;
  grade: string;
  enemiesKilled: number;
  tanksDestroyed: number;
  bunkersDestroyed: number;
  elapsedSeconds: number;
  recordedAt: string;
}

function clampInt(val: unknown, min: number, max: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : 0;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function clampFloat(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  if (val < min) return min;
  if (val > max) return max;
  return val;
}

export function sanitizeCallsign(raw: unknown, fallback = 'VIPER-1'): string {
  const str = typeof raw === 'string' ? raw : '';
  const cleaned = str
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  return cleaned.length >= 2 ? cleaned : fallback;
}

export function sanitizeUid(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 128) return null;
  if (!/^[a-zA-Z0-9_:-]+$/.test(trimmed)) return null;
  return trimmed;
}

export function sanitizeRunId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 6 || trimmed.length > 96) return null;
  if (!/^[a-zA-Z0-9_:-]+$/.test(trimmed)) return null;
  return trimmed;
}

function sanitizeSelectedUpgrades(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const valid: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && ALLOWED_UPGRADE_IDS.has(item)) {
      valid.push(item);
      if (valid.length >= 16) break;
    }
  }
  return valid;
}

export function normalizeMode(raw: unknown): GameMode {
  return typeof raw === 'string' && raw.trim().toLowerCase() === 'endless' ? 'endless' : 'sortie';
}

function normalizeOutcome(raw: unknown): string {
  const allowed = new Set([
    'MISSION_COMPLETE',
    'SQUADS_LOST',
    'AIRCRAFT_DESTROYED',
    'SORTIE_ABORTED',
  ]);
  const s = typeof raw === 'string' ? raw.trim() : '';
  return allowed.has(s) ? s : 'SORTIE_ABORTED';
}

export function issueSortieSession(modeRaw: unknown): SortieSessionToken {
  const mode = normalizeMode(modeRaw);
  const sortieSeed = randomInt(1000, 999_999_999);
  const issuedAtMs = Date.now();
  const payload = `${mode}:${sortieSeed}:${issuedAtMs}`;
  const sig = createHmac('sha256', getSigningSecret()).update(payload).digest('hex');
  return {
    mode,
    sortieSeed,
    sortieToken: `${issuedAtMs}.${sig}`,
    issuedAtMs,
  };
}

export function verifySortieToken(
  mode: GameMode,
  seed: number,
  token: string | null | undefined
): boolean {
  if (typeof token !== 'string' || !token.includes('.') || !Number.isFinite(seed) || seed <= 0) {
    return false;
  }
  const [rawTs, providedSig] = token.split('.');
  const issuedAtMs = Number.parseInt(rawTs, 10);
  if (!Number.isFinite(issuedAtMs) || !providedSig || providedSig.length !== 64) {
    return false;
  }
  const ageMs = Date.now() - issuedAtMs;
  if (ageMs < -60_000 || ageMs > SORTIE_TOKEN_TTL_MS) {
    return false;
  }
  const expectedSig = createHmac('sha256', getSigningSecret())
    .update(`${mode}:${Math.trunc(seed)}:${issuedAtMs}`)
    .digest('hex');
  try {
    const a = Buffer.from(providedSig, 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function isPlausibleActionLog(log: unknown, elapsedSeconds: number): boolean {
  if (!Array.isArray(log) || log.length === 0) return true;
  if (log.length > 200) return false;
  let prevT = -1;
  for (const item of log) {
    if (!item || typeof item !== 'object') return false;
    const t = Number((item as { t?: unknown }).t);
    if (!Number.isFinite(t) || t < prevT - 0.2 || t > elapsedSeconds + 12) {
      return false;
    }
    prevT = t;
  }
  return true;
}

export function computeMissionGrade(
  score: number,
  outcome: string,
  friendlyFireCount: number,
  bunkersDestroyed: number
): PilotGrade {
  if (outcome === 'AIRCRAFT_DESTROYED' && score < 5000) return 'C';
  if (score >= 16500 && friendlyFireCount === 0 && bunkersDestroyed >= 6) return 'S+';
  if (score >= 12000 && friendlyFireCount <= 1) return 'S';
  if (score >= 8000) return 'A';
  if (score >= 4000) return 'B';
  return 'C';
}

export function computePilotRankTitle(bestScore: number, totalBunkers: number): PilotRankTitle {
  if (bestScore >= 18000 || totalBunkers >= 50) return 'Supreme Wing Commander';
  if (bestScore >= 13500 || totalBunkers >= 30) return 'Canyon Legend';
  if (bestScore >= 9500 || totalBunkers >= 16) return 'Iron Ace';
  if (bestScore >= 6000 || totalBunkers >= 8) return 'Viper Wingman';
  if (bestScore >= 2500 || totalBunkers >= 3) return 'Strike Pilot';
  return 'Flight Cadet';
}

export function computePilotRankLevel(rankTitle: PilotRankTitle): number {
  switch (rankTitle) {
    case 'Supreme Wing Commander':
      return 6;
    case 'Canyon Legend':
      return 5;
    case 'Iron Ace':
      return 4;
    case 'Viper Wingman':
      return 3;
    case 'Strike Pilot':
      return 2;
    case 'Flight Cadet':
    default:
      return 1;
  }
}

export function evaluateSortie(req: SortieEvaluationInput): SortieEvaluationResult {
  const mode = normalizeMode(req.mode);
  const outcome = normalizeOutcome(req.outcome);
  const callsign = sanitizeCallsign(req.callsign, 'VIPER-1');

  const enemies = clampInt(req.enemiesKilled, 0, 50000);
  const tanks = clampInt(req.tanksDestroyed, 0, 5000);
  const bunkers = clampInt(req.bunkersDestroyed, 0, 2000);
  const bosses = clampInt(req.bossesDestroyed, 0, 100);
  const bombDirectHits = clampInt(req.bombDirectHits, 0, 5000);
  const enemyByFriendly = clampInt(req.enemyByFriendly, 0, 50000);
  const graze = clampInt(req.grazeCount, 0, 100000);
  const bulletsCanceled = clampInt(req.bulletsCanceled, 0, 200000);
  const chainPops = clampInt(req.chainPops, 0, 5000);
  const supplyDrops = clampInt(req.supplyDropsCollected, 0, 500);
  const accuracyBonus = clampInt(req.accuracyBonus, 0, 50000);
  const sectorsCleared = clampInt(req.sectorsCleared, 0, 1000);
  const maxCombo = clampInt(req.maxCombo, 0, 50000);
  const friendlyFire = clampInt(req.friendlyFireCount, 0, 1000);
  const bulletsFired = clampInt(req.bulletsFired, 0, 200000);
  const bombsDropped = clampInt(req.bombsDropped, 0, 5000);
  const elapsed = clampInt(req.elapsedSeconds, 0, 86400);
  const surviving = clampInt(req.survivingFriendlies, 0, 200);
  const baseMultiplier = clampFloat(req.baseMultiplier, 1.0, 3.0, 1.0);
  const sortieSeed = clampInt(req.sortieSeed, 0, 2_000_000_000);
  const maxComboBankAllowed = Math.round(
    maxCombo * 25 * (outcome === 'AIRCRAFT_DESTROYED' ? 0.5 : 1.0)
  );
  const verifiedComboBank = clampInt(req.comboBankBonus, 0, maxComboBankAllowed);

  // Unmultiplied base action score (allows elite tank value + staggered chain pop ceiling)
  const rawBaseCombat =
    enemies * SCORING.ENEMY_KILLED +
    tanks * SCORING.ELITE_TANK_DESTROYED +
    bunkers * SCORING.BUNKER_DESTROYED +
    bosses * SCORING.BOSS_DESTROYED +
    bombDirectHits * SCORING.BOMB_DIRECT_HIT +
    enemyByFriendly * SCORING.ENEMY_BY_FRIENDLY +
    graze * SCORING.GRAZE_BONUS +
    bulletsCanceled * SCORING.BULLET_CANCEL +
    chainPops * 500 +
    supplyDrops * SCORING.SUPPLY_DROP_COLLECT +
    sectorsCleared * (SCORING.SECTOR_PRIMARY_BONUS + SCORING.SECTOR_MEDAL_GOLD) +
    accuracyBonus;

  const comboCeiling =
    maxCombo >= 50
      ? 5.0
      : maxCombo >= 35
        ? 4.0
        : maxCombo >= 20
          ? 3.0
          : maxCombo >= 10
            ? 2.0
            : maxCombo >= 5
              ? 1.5
              : 1.0;

  // Generous ceiling covering Tiered Combo (up to 5x) * Canyon Skim (1.5x) * Account Multiplier (up to 3x)
  const plausibleCombatMax = Math.min(
    MAX_SCORE,
    Math.ceil(rawBaseCombat * comboCeiling * 1.5 * baseMultiplier) + 2000
  );

  const survivingBonus =
    outcome === 'SORTIE_ABORTED' || outcome === 'AIRCRAFT_DESTROYED'
      ? 0
      : Math.round(surviving * SCORING.SURVIVING_FRIENDLY * baseMultiplier);
  const hasClaimedCombat = typeof req.combatScore === 'number' && Number.isFinite(req.combatScore);
  const hasClaimedFinal = typeof req.finalScore === 'number' && Number.isFinite(req.finalScore);
  const claimedCombat = hasClaimedCombat
    ? Math.max(0, Math.round(req.combatScore!))
    : hasClaimedFinal
      ? Math.max(0, Math.round(req.finalScore! - survivingBonus - verifiedComboBank))
      : rawBaseCombat;

  const logPlausible = isPlausibleActionLog(req.actionLog, elapsed);
  const minElapsedPlausible = Math.max(0, (sectorsCleared - 1) * 4);
  const durationPlausible = elapsed >= minElapsedPlausible;
  const killsPlausible =
    enemies <= bulletsFired * 3 + bombsDropped * 18 + enemyByFriendly + chainPops * 8 + 15;
  const tokenVerified = verifySortieToken(mode, sortieSeed, req.sortieToken);
  const upgrades = sanitizeSelectedUpgrades(req.selectedUpgrades);
  const upgradeSlack = upgrades.length * 450;
  const adjustedMax = Math.min(MAX_SCORE, plausibleCombatMax + upgradeSlack);
  const withinBounds = claimedCombat <= adjustedMax;

  const isPlausible = withinBounds && logPlausible && durationPlausible && killsPlausible;
  const verifiedCombatScore = clampInt(
    isPlausible ? claimedCombat : Math.min(claimedCombat, adjustedMax),
    MIN_SCORE,
    MAX_SCORE
  );
  const finalScore = clampInt(
    verifiedCombatScore + survivingBonus + verifiedComboBank,
    MIN_SCORE,
    MAX_SCORE
  );
  const grade = computeMissionGrade(finalScore, outcome, friendlyFire, bunkers);
  const rankTitle = computePilotRankTitle(finalScore, bunkers);
  const rankLevel = computePilotRankLevel(rankTitle);

  const validationStatus: ValidationStatus = !isPlausible
    ? 'clamped'
    : tokenVerified
      ? 'accepted'
      : 'unverified';
  const submissionId =
    sanitizeRunId(req.runId) ?? `sub_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;

  return {
    callsign,
    mode,
    combatScore: verifiedCombatScore,
    survivingBonus,
    finalScore,
    grade,
    rankTitle,
    rankLevel,
    verified: validationStatus === 'accepted',
    tokenVerified,
    validationStatus,
    submissionId,
  };
}

export function groundHeightAt(x: number, z: number): number {
  const dune1 = Math.sin(x * 0.095 + z * 0.042) * 0.54;
  const dune2 = Math.cos(x * 0.045 - z * 0.085) * 0.38;
  const micro = Math.sin(x * 0.23 + z * 0.19) * 0.16;
  const floorHeight = 0.65 + dune1 + dune2 + micro;

  const absX = Math.abs(x);
  const canyonEdge =
    PLAYABLE_HALF_WIDTH +
    2.5 +
    Math.sin(z * 0.028) * 3.2 +
    Math.cos(z * 0.065 + (x > 0 ? 1.7 : 0)) * 1.9;

  if (absX <= canyonEdge) {
    return Math.max(0, floorHeight);
  }

  const wallDist = absX - canyonEdge;
  const wallFactor = Math.min(1, wallDist / 26);
  const smoothRise = wallFactor * wallFactor * (3 - 2 * wallFactor);
  const terrace = Math.floor(smoothRise * 4.5) * 0.24 + smoothRise * 0.76;
  const ridgeNoise =
    Math.sin(z * 0.07 + x * 0.11) * 2.2 + Math.cos(z * 0.15 - x * 0.08) * 1.15;

  return Math.max(0, floorHeight + terrace * 22.0 + ridgeNoise * wallFactor);
}

type RGB = [number, number, number];
const COLOR_SAND: RGB = [0.9098039, 0.8, 0.57254905];
const COLOR_DUNE: RGB = [0.80784315, 0.61960787, 0.372549];
const COLOR_CLIFF_BASE: RGB = [0.7529412, 0.49411765, 0.2901961];
const COLOR_CLIFF_MID: RGB = [0.62352943, 0.36862746, 0.2039216];
const COLOR_CLIFF_HIGH: RGB = [0.48235294, 0.2627451, 0.14901961];
const COLOR_CLIFF_CAP: RGB = [0.8352941, 0.60784316, 0.38431373];

function lerpRGB(a: RGB, b: RGB, tRaw: number): RGB {
  const t = Math.min(1, Math.max(0, tRaw));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function buildCanyonChunkBinary(zCenter: number): ArrayBuffer {
  const out = new Float32Array(CHUNK_VERTEX_COUNT * 4);
  const halfW = TERRAIN_HALF_WIDTH;
  const halfL = CHUNK_LENGTH * 0.5;
  const segW = (TERRAIN_HALF_WIDTH * 2) / CHUNK_SEG_X;
  const segL = CHUNK_LENGTH / CHUNK_SEG_Z;

  let idx = 0;
  for (let iz = 0; iz <= CHUNK_SEG_Z; iz++) {
    const wz = -halfL + iz * segL + zCenter;
    for (let ix = 0; ix <= CHUNK_SEG_X; ix++) {
      const lx = -halfW + ix * segW;
      const h = groundHeightAt(lx, wz);

      let c: RGB;
      if (h < 1.65) {
        c = lerpRGB(COLOR_DUNE, COLOR_SAND, (h - 0.1) / 1.55);
      } else if (h < 7.5) {
        c = lerpRGB(COLOR_SAND, COLOR_CLIFF_BASE, Math.pow((h - 1.65) / 5.85, 0.72));
      } else if (h < 16.5) {
        const strata = Math.sin(h * 1.55) * 0.16;
        c = lerpRGB(COLOR_CLIFF_BASE, COLOR_CLIFF_MID, (h - 7.5) / 9.0 + strata);
        if (Math.sin(h * 2.4) > 0.55) {
          c = lerpRGB(c, COLOR_CLIFF_HIGH, 0.25);
        }
      } else {
        c = lerpRGB(COLOR_CLIFF_HIGH, COLOR_CLIFF_CAP, (h - 16.5) / 6.5);
      }

      out[idx++] = h;
      out[idx++] = c[0];
      out[idx++] = c[1];
      out[idx++] = c[2];
    }
  }
  return out.buffer;
}

export function solveCCIPBallistics(req: {
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vz?: number;
  aimAngle?: number;
  pitchAngle?: number;
  speedMultiplier?: number;
  scrollSpeed?: number;
}) {
  const x = typeof req.x === 'number' && Number.isFinite(req.x) ? req.x : 0;
  const y = typeof req.y === 'number' && Number.isFinite(req.y) ? req.y : 11.5;
  const z = typeof req.z === 'number' && Number.isFinite(req.z) ? req.z : 0;
  const vx = typeof req.vx === 'number' && Number.isFinite(req.vx) ? req.vx : 0;
  const vz = typeof req.vz === 'number' && Number.isFinite(req.vz) ? req.vz : 0;
  const aimAngle = typeof req.aimAngle === 'number' && Number.isFinite(req.aimAngle) ? req.aimAngle : 0;
  const pitchAngle =
    typeof req.pitchAngle === 'number' && Number.isFinite(req.pitchAngle) ? req.pitchAngle : 0;
  const speedMult =
    typeof req.speedMultiplier === 'number' &&
    Number.isFinite(req.speedMultiplier) &&
    req.speedMultiplier >= 0.4 &&
    req.speedMultiplier <= 2.5
      ? req.speedMultiplier
      : 1.0;
  const scrollSpeed =
    typeof req.scrollSpeed === 'number' &&
    Number.isFinite(req.scrollSpeed) &&
    req.scrollSpeed > 0 &&
    req.scrollSpeed <= 120
      ? req.scrollSpeed
      : 14.2;

  const forwardScroll = scrollSpeed * speedMult;
  const bVx = vx * 0.42 + Math.sin(aimAngle) * 5.2;
  const bVy0 = -2.2 - Math.max(0, -pitchAngle) * 8.0;
  const bVz = -(forwardScroll * 2.15) + vz * 0.35 - 10.5;
  const dropHeight = Math.max(2.0, y - 0.65 - groundHeightAt(x, z - 16.0));
  const disc = Math.max(0.01, bVy0 * bVy0 + 2.0 * BOMB_GRAVITY * dropHeight);
  const tImpact = (bVy0 + Math.sqrt(disc)) / BOMB_GRAVITY;

  const ccipX = Math.max(-(PLAYABLE_HALF_WIDTH - 1), Math.min(PLAYABLE_HALF_WIDTH - 1, x + bVx * tImpact));
  const ccipZ = z - 0.4 + bVz * tImpact;
  const ccipY = groundHeightAt(ccipX, ccipZ);

  const trajectoryArc = Array.from({ length: 15 }, (_, i) => {
    const ti = tImpact * (i / 14);
    return {
      x: x + bVx * ti,
      y: Math.max(ccipY + 0.2, y - 0.65 + bVy0 * ti - 0.5 * BOMB_GRAVITY * ti * ti),
      z: z - 0.4 + bVz * ti,
    };
  });

  return {
    impact: { x: ccipX, y: ccipY + 0.18, z: ccipZ },
    timeToImpact: tImpact,
    trajectoryArc,
  };
}

export function generateSectorBlueprint(sectorRaw: number, modeRaw: unknown, seedRaw: number) {
  const sector = clampInt(sectorRaw, 1, 999);
  const mode = normalizeMode(modeRaw);
  const seed = Number.isFinite(seedRaw) && seedRaw !== 0 ? Math.trunc(seedRaw) : sector * 7919 + 1337;

  let state = (seed >>> 0) || 0x9e3779b9;
  const nextUnit = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };

  const sectorSpan = 145;
  const zStart = -sector * sectorSpan;
  const bunkerCount = 2 + Math.min(3, Math.floor(sector / 2)) + (mode === 'endless' ? 1 : 0);
  const tankCount = 3 + Math.min(4, Math.floor(sector / 2)) + (mode === 'endless' ? 1 : 0);

  const bunkers = Array.from({ length: bunkerCount }, () => {
    const bx = (nextUnit() * 2 - 1) * (PLAYABLE_HALF_WIDTH - 6);
    const bz = zStart - nextUnit() * sectorSpan;
    return { x: bx, y: groundHeightAt(bx, bz), z: bz };
  });

  const tanks = Array.from({ length: tankCount }, () => {
    const tx = (nextUnit() * 2 - 1) * (PLAYABLE_HALF_WIDTH - 5);
    const tz = zStart - nextUnit() * sectorSpan;
    return { x: tx, y: groundHeightAt(tx, tz), z: tz };
  });

  return {
    sector,
    mode,
    seed,
    bunkers,
    tanks,
    infantryCount: 14 + Math.min(24, sector * 3),
  };
}

class EmbeddedBackendEngine {
  readonly startedAt = Date.now();
  private totalSorties = 0;
  private highestScore = 0;
  private totalEnemies = 0;
  private totalTanks = 0;
  private totalBunkers = 0;
  private recentSorties: SortieTelemetryEntry[] = [];

  private boards: Record<GameMode, LeaderboardEntry[]> = {
    sortie: [],
    endless: [],
  };
  private profiles = new Map<string, PilotProfileData>();
  private submittedRuns = new Map<
    string,
    { evaluation: SortieEvaluationResult; standing: GlobalStanding; profile: PilotProfileData }
  >();
  private auditLog: Array<{
    recordedAt: string;
    uid: string;
    mode: GameMode;
    claimedFinal: number;
    verifiedFinal: number;
    status: ValidationStatus;
  }> = [];

  private recordAuditEntry(entry: {
    uid: string;
    mode: GameMode;
    claimedFinal: number;
    verifiedFinal: number;
    status: ValidationStatus;
  }): void {
    this.auditLog.push({
      recordedAt: new Date().toISOString(),
      ...entry,
    });
    if (this.auditLog.length > MAX_AUDIT_ENTRIES) {
      this.auditLog.shift();
    }
  }

  private sortBoard(mode: GameMode): void {
    this.boards[mode].sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;
      if (a.updatedAtMs !== b.updatedAtMs) return a.updatedAtMs - b.updatedAtMs;
      return a.uid.localeCompare(b.uid);
    });
  }

  recordTelemetry(raw: Partial<SortieTelemetryEntry>): SortieTelemetryEntry {
    const entry: SortieTelemetryEntry = {
      callsign: sanitizeCallsign(raw.callsign, 'VIPER-1'),
      mode: normalizeMode(raw.mode),
      score: clampInt(raw.score, 0, MAX_SCORE),
      grade: typeof raw.grade === 'string' && raw.grade.length <= 2 ? raw.grade : 'C',
      enemiesKilled: clampInt(raw.enemiesKilled, 0, 50000),
      tanksDestroyed: clampInt(raw.tanksDestroyed, 0, 5000),
      bunkersDestroyed: clampInt(raw.bunkersDestroyed, 0, 2000),
      elapsedSeconds: clampInt(raw.elapsedSeconds, 0, 86400),
      recordedAt: raw.recordedAt || new Date().toISOString(),
    };

    this.totalSorties++;
    if (entry.score > this.highestScore) this.highestScore = entry.score;
    this.totalEnemies += entry.enemiesKilled;
    this.totalTanks += entry.tanksDestroyed;
    this.totalBunkers += entry.bunkersDestroyed;
    this.recentSorties = [entry, ...this.recentSorties].slice(0, 20);
    return entry;
  }

  getStats() {
    return {
      totalSorties: this.totalSorties,
      highestScore: this.highestScore,
      totalEnemiesKilled: this.totalEnemies,
      totalTanksDestroyed: this.totalTanks,
      totalBunkersDestroyed: this.totalBunkers,
      recentSorties: [...this.recentSorties],
    };
  }

  getTopLeaderboard(modeRaw: unknown, limitRaw: number): { mode: GameMode; entries: LeaderboardEntry[] } {
    const mode = normalizeMode(modeRaw);
    const limit = clampInt(limitRaw, 1, 100);
    return {
      mode,
      entries: this.boards[mode].slice(0, limit),
    };
  }

  computeStanding(modeRaw: unknown, scoreRaw: number, submitted: boolean, isPB = false): GlobalStanding {
    const mode = normalizeMode(modeRaw);
    const score = clampInt(scoreRaw, MIN_SCORE, MAX_SCORE);
    const board = this.boards[mode];

    // Binary search strictly higher scores in O(log N)
    let lo = 0;
    let hi = board.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (board[mid].score > score) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }

    const totalPlayers = Math.max(1, submitted ? board.length : board.length + 1);
    const rank = lo + 1;
    const topPercentile = clampInt(Math.round((rank / Math.max(rank, totalPlayers)) * 100), 1, 100);
    return {
      rank,
      totalPlayers,
      topPercentile,
      isPersonalBest: isPB,
      submitted,
    };
  }

  submitLeaderboard(raw: SortieEvaluationInput & { uid?: string }) {
    const uid = sanitizeUid(raw.uid);
    if (!uid) {
      return { error: 'valid pilot uid is required' as const };
    }

    const runId = sanitizeRunId(raw.runId);
    const idempotencyKey = runId ? `${uid}:${runId}` : null;
    if (idempotencyKey) {
      const cached = this.submittedRuns.get(idempotencyKey);
      if (cached) {
        return cached;
      }
    }

    const evaluation = evaluateSortie(raw);
    if (evaluation.validationStatus === 'clamped') {
      this.recordAuditEntry({
        uid,
        mode: evaluation.mode,
        claimedFinal: clampInt(raw.finalScore, 0, MAX_SCORE),
        verifiedFinal: evaluation.finalScore,
        status: evaluation.validationStatus,
      });
    }
    const nowMs = Date.now();
    const board = this.boards[evaluation.mode];
    const existingIdx = board.findIndex((e) => e.uid === uid);

    const entry: LeaderboardEntry = {
      uid,
      callsign: evaluation.callsign,
      mode: evaluation.mode,
      score: evaluation.finalScore,
      grade: evaluation.grade,
      bunkersDestroyed: clampInt(raw.bunkersDestroyed, 0, 2000),
      tanksDestroyed: clampInt(raw.tanksDestroyed, 0, 5000),
      enemiesKilled: clampInt(raw.enemiesKilled, 0, 50000),
      grazeCount: clampInt(raw.grazeCount, 0, 100000),
      maxCombo: clampInt(raw.maxCombo, 0, 50000),
      sectorsCleared: clampInt(raw.sectorsCleared, 0, 1000),
      updatedAtMs: nowMs,
    };

    let isPersonalBest = true;
    if (existingIdx >= 0) {
      if (entry.score >= board[existingIdx].score) {
        board[existingIdx] = entry;
        this.sortBoard(evaluation.mode);
      } else {
        isPersonalBest = false;
        if (board[existingIdx].callsign !== evaluation.callsign) {
          board[existingIdx] = {
            ...board[existingIdx],
            callsign: evaluation.callsign,
            updatedAtMs: nowMs,
          };
        }
      }
    } else {
      board.push(entry);
      this.sortBoard(evaluation.mode);
    }

    const prev = this.profiles.get(uid);
    const nextBunkers = (prev?.totalBunkersDestroyed ?? 0) + entry.bunkersDestroyed;
    const nextBombs = (prev?.totalBombsDropped ?? 0) + clampInt(raw.bombsDropped, 0, 5000);
    const nextBest = prev ? Math.max(prev.bestScore, evaluation.finalScore) : evaluation.finalScore;
    const profile: PilotProfileData = {
      uid,
      callsign: evaluation.callsign,
      totalSorties: (prev?.totalSorties ?? 0) + 1,
      totalBunkersDestroyed: nextBunkers,
      totalBombsDropped: nextBombs,
      bestScore: nextBest,
      rankTitle: computePilotRankTitle(nextBest, nextBunkers),
    };
    this.profiles.set(uid, profile);

    this.recordTelemetry({
      callsign: evaluation.callsign,
      mode: evaluation.mode,
      score: Math.max(0, evaluation.finalScore),
      grade: evaluation.grade,
      enemiesKilled: entry.enemiesKilled,
      tanksDestroyed: entry.tanksDestroyed,
      bunkersDestroyed: entry.bunkersDestroyed,
      elapsedSeconds: clampInt(raw.elapsedSeconds, 0, 86400),
    });

    const standing = this.computeStanding(evaluation.mode, evaluation.finalScore, true, isPersonalBest);
    const result = { evaluation, standing, profile };
    if (idempotencyKey) {
      if (this.submittedRuns.size >= MAX_IDEMPOTENT_RUNS) {
        const oldestKey = this.submittedRuns.keys().next().value;
        if (oldestKey) this.submittedRuns.delete(oldestKey);
      }
      this.submittedRuns.set(idempotencyKey, result);
    }
    return result;
  }

  getProfile(uidRaw: unknown): PilotProfileData | null {
    const uid = sanitizeUid(uidRaw);
    if (!uid) return null;
    return this.profiles.get(uid) ?? null;
  }

  updateCallsign(uidRaw: unknown, callsignRaw: unknown) {
    const uid = sanitizeUid(uidRaw);
    if (!uid) {
      return { error: 'valid pilot uid is required' as const };
    }
    const callsign = sanitizeCallsign(callsignRaw, 'WARTHOG');
    const prev = this.profiles.get(uid);
    const profile: PilotProfileData = prev
      ? { ...prev, callsign }
      : {
          uid,
          callsign,
          totalSorties: 0,
          totalBunkersDestroyed: 0,
          totalBombsDropped: 0,
          bestScore: 0,
          rankTitle: 'Flight Cadet',
        };
    this.profiles.set(uid, profile);

    const nowMs = Date.now();
    for (const mode of ['sortie', 'endless'] as const) {
      const idx = this.boards[mode].findIndex((e) => e.uid === uid);
      if (idx >= 0) {
        this.boards[mode][idx] = { ...this.boards[mode][idx], callsign, updatedAtMs: nowMs };
      }
    }
    return { profile };
  }
}

const globalKey = '__airwayEmbeddedBackend__';
const globalHolder = globalThis as unknown as Record<string, EmbeddedBackendEngine | undefined>;

export function getBackendEngine(): EmbeddedBackendEngine {
  if (!globalHolder[globalKey]) {
    globalHolder[globalKey] = new EmbeddedBackendEngine();
  }
  return globalHolder[globalKey]!;
}
