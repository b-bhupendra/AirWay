export type UnifiedPhaseId = 'breach' | 'strike' | 'intercept' | 'fortress';
export type UnifiedRank = 'S' | 'A' | 'B' | 'C';

export interface UnifiedPhaseMeta {
  id: UnifiedPhaseId;
  roman: 'I' | 'II' | 'III' | 'IV';
  code: string;
  title: string;
  theater: string;
  objective: string;
  dispatch: string;
  accentHex: string;
}

export const UNIFIED_PHASES: readonly UnifiedPhaseMeta[] = [
  {
    id: 'breach',
    roman: 'I',
    code: 'BREACH',
    title: 'Canyon Breach',
    theater: 'Sector 1–2 Corridor',
    objective: 'Clear Sector 1 (or destroy 2 Bunkers) to fund Strike Wing.',
    dispatch: 'Break through the desert canyon defenses. Every bunker & tank feeds your Strike War Chest.',
    accentHex: '#F59E0B',
  },
  {
    id: 'strike',
    roman: 'II',
    code: 'STRIKE',
    title: 'Site Alpha Blitz',
    theater: 'Desert Basin 3v3',
    objective: 'First-to-2 tactical rounds. Arm/Defuse Sites A & B with your War Chest.',
    dispatch: 'War Chest transferred. Arm your wingmen, seize Sites A & B, and secure launch clearance.',
    accentHex: '#38BDF8',
  },
  {
    id: 'intercept',
    roman: 'III',
    code: 'INTERCEPT',
    title: 'Coastal Intercept',
    theater: 'Sunlit Archipelago',
    objective: 'Splash the enemy escort wave in full 3D high-G dogfighting.',
    dispatch: 'Strike Wing cleared the basin. Bandit interceptors inbound — weapons free!',
    accentHex: '#42F5C5',
  },
  {
    id: 'fortress',
    roman: 'IV',
    code: 'OBSIDIAN',
    title: 'OBSIDIAN-7',
    theater: 'High-Altitude Deck',
    objective: 'Neutralize SWBM, SAM & ENG ports before shockwave impact.',
    dispatch: 'WARNING: Airborne Fortress OBSIDIAN-7 detected! Break its SWBM ports and bring it down!',
    accentHex: '#FF453A',
  },
] as const;

export const UNIFIED_PHASE_ORDER: readonly UnifiedPhaseId[] = [
  'breach',
  'strike',
  'intercept',
  'fortress',
];

export interface UnifiedPhaseResult {
  phase: UnifiedPhaseId;
  title: string;
  scoreEarned: number;
  won: boolean;
  summary: string;
}

export interface UnifiedTransitionState {
  fromPhase: UnifiedPhaseId;
  toPhase: UnifiedPhaseId;
  headline: string;
  dispatch: string;
  rewardLines: string[];
  countdownSec: number;
}

export interface UnifiedBestRecord {
  bestScore: number;
  bestRank: UnifiedRank | null;
  opsCompleted: number;
}

export interface UnifiedOpState {
  active: boolean;
  phase: UnifiedPhaseId;
  transition: UnifiedTransitionState | null;
  totalScore: number;
  warChestCredits: number;
  strikeWon: boolean;
  bonusMissiles: number;
  bonusFlares: number;
  bonusHp: number;
  bunkersDestroyed: number;
  tanksDestroyed: number;
  totalSplashes: number;
  phaseResults: UnifiedPhaseResult[];
  gameOver: boolean;
  victory: boolean;
  rank: UnifiedRank;
  isNewBest: boolean;
}

export const UNIFIED_BREACH_BUNKER_TARGET = 2;
export const UNIFIED_STRIKE_ROUNDS_TO_WIN = 2;

export function createInitialUnifiedOpState(): UnifiedOpState {
  return {
    active: true,
    phase: 'breach',
    transition: null,
    totalScore: 0,
    warChestCredits: 2200,
    strikeWon: false,
    bonusMissiles: 0,
    bonusFlares: 0,
    bonusHp: 0,
    bunkersDestroyed: 0,
    tanksDestroyed: 0,
    totalSplashes: 0,
    phaseResults: [],
    gameOver: false,
    victory: false,
    rank: 'C',
    isNewBest: false,
  };
}

export function getUnifiedPhaseMeta(id: UnifiedPhaseId): UnifiedPhaseMeta {
  return UNIFIED_PHASES.find((p) => p.id === id) ?? UNIFIED_PHASES[0];
}

export function computeWarChestCredits(
  bunkers: number,
  tanks: number,
  enemies: number,
  friendliesAlive: number
): number {
  const raw = 2000 + bunkers * 650 + tanks * 220 + enemies * 40 + friendliesAlive * 180;
  return Math.max(2000, Math.min(8200, Math.round(raw / 50) * 50));
}

export function computeUnifiedRank(state: Pick<UnifiedOpState, 'victory' | 'totalScore' | 'strikeWon' | 'totalSplashes'>): UnifiedRank {
  if (!state.victory) {
    if (state.totalScore >= 16000) return 'B';
    return 'C';
  }
  const bonus = (state.strikeWon ? 4000 : 0) + state.totalSplashes * 900;
  const rating = state.totalScore + bonus;
  if (rating >= 26000) return 'S';
  if (rating >= 18500) return 'A';
  if (rating >= 12000) return 'B';
  return 'C';
}

const STORAGE_KEY = 'timeout_warthog_unified_op_best_v1';
const RANK_ORDER: Record<UnifiedRank, number> = { S: 4, A: 3, B: 2, C: 1 };

export function loadUnifiedBest(): UnifiedBestRecord {
  if (typeof window === 'undefined') {
    return { bestScore: 0, bestRank: null, opsCompleted: 0 };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { bestScore: 0, bestRank: null, opsCompleted: 0 };
    const parsed = JSON.parse(raw) as Partial<UnifiedBestRecord>;
    return {
      bestScore: typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore) ? parsed.bestScore : 0,
      bestRank:
        parsed.bestRank === 'S' ||
        parsed.bestRank === 'A' ||
        parsed.bestRank === 'B' ||
        parsed.bestRank === 'C'
          ? parsed.bestRank
          : null,
      opsCompleted:
        typeof parsed.opsCompleted === 'number' && Number.isFinite(parsed.opsCompleted)
          ? parsed.opsCompleted
          : 0,
    };
  } catch {
    return { bestScore: 0, bestRank: null, opsCompleted: 0 };
  }
}

export function saveUnifiedBest(
  score: number,
  rank: UnifiedRank,
  completed: boolean
): { record: UnifiedBestRecord; isNewBest: boolean } {
  const prev = loadUnifiedBest();
  const isNewBest = score > prev.bestScore;
  const bestRank =
    !prev.bestRank || (completed && RANK_ORDER[rank] > RANK_ORDER[prev.bestRank])
      ? completed
        ? rank
        : prev.bestRank
      : prev.bestRank;
  const next: UnifiedBestRecord = {
    bestScore: Math.max(prev.bestScore, Math.round(score)),
    bestRank,
    opsCompleted: prev.opsCompleted + (completed ? 1 : 0),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return { record: next, isNewBest };
}
