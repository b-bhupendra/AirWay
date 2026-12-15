import type { GlobalStanding, LeaderboardEntry, PilotProfileData, PilotRankTitle } from './ranking';
import type { GameMode, PilotGrade, ScoreBreakdown, ValidationStatus } from './types';

export interface GoEvaluationResult {
  callsign: string;
  mode: GameMode;
  combatScore: number;
  survivingBonus: number;
  finalScore: number;
  grade: PilotGrade;
  rankTitle: PilotRankTitle;
  rankLevel?: number;
  verified: boolean;
  tokenVerified?: boolean;
  validationStatus?: ValidationStatus;
  submissionId?: string;
}

export interface GoSubmitResult {
  evaluation: GoEvaluationResult;
  standing: GlobalStanding;
  profile: PilotProfileData;
}

export interface VerifiedSortieSession {
  sortieSeed: number;
  sortieToken: string;
}

// Circuit-breaker cache prevents repeated timeout stalls when running Next.js standalone without Go.
const PROBE_TTL_MS = 30_000;
let lastProbeAt = 0;
let goReachable = false;
let probePromise: Promise<boolean> | null = null;

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 800
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' });
  } finally {
    clearTimeout(timer);
  }
}

export async function isGoEngineAvailable(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const now = Date.now();
  if (now - lastProbeAt < PROBE_TTL_MS) {
    return goReachable;
  }
  if (probePromise) return probePromise;

  probePromise = (async () => {
    try {
      const res = await fetchWithTimeout('/api/go/health', { method: 'GET' }, 450);
      if (res.ok) {
        const data = (await res.json()) as { service?: string };
        goReachable =
          data?.service === 'airway-go-backend' ||
          data?.service === 'airway-embedded-backend';
      } else {
        goReachable = false;
      }
    } catch {
      goReachable = false;
    } finally {
      lastProbeAt = Date.now();
      probePromise = null;
    }
    return goReachable;
  })();

  return probePromise;
}

export async function startVerifiedSortieSession(
  mode: GameMode
): Promise<VerifiedSortieSession | null> {
  if (!(await isGoEngineAvailable())) return null;
  try {
    const res = await fetchWithTimeout(
      '/api/go/sortie/start',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      },
      600
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { sortieSeed?: number; sortieToken?: string };
    if (typeof data.sortieSeed === 'number' && typeof data.sortieToken === 'string') {
      return {
        sortieSeed: data.sortieSeed,
        sortieToken: data.sortieToken,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function buildEvaluationPayload(callsign: string, mode: GameMode, breakdown: ScoreBreakdown) {
  return {
    callsign,
    mode,
    outcome: breakdown.outcome,
    enemiesKilled: Math.max(0, Math.round(breakdown.enemiesKilled)),
    tanksDestroyed: Math.max(0, Math.round(breakdown.tanksDestroyed)),
    bunkersDestroyed: Math.max(0, Math.round(breakdown.bunkersDestroyed)),
    bossesDestroyed: Math.max(0, Math.round(breakdown.bossesDestroyed ?? 0)),
    bombsDropped: Math.max(0, Math.round(breakdown.bombsDropped)),
    bombDirectHits: Math.max(0, Math.round(breakdown.bombDirectHits)),
    enemyByFriendly: Math.max(0, Math.round(breakdown.enemyByFriendly)),
    grazeCount: Math.max(0, Math.round(breakdown.grazeCount)),
    bulletsCanceled: Math.max(0, Math.round(breakdown.bulletsCanceled)),
    chainPops: Math.max(0, Math.round(breakdown.chainPops ?? 0)),
    feverIgnitions: Math.max(0, Math.round(breakdown.feverIgnitions ?? 0)),
    supplyDropsCollected: Math.max(0, Math.round(breakdown.supplyDropsCollected ?? 0)),
    accuracyBonus: Math.max(0, Math.round(breakdown.accuracyBonus ?? 0)),
    comboBankBonus: Math.max(0, Math.round(breakdown.comboBankBonus ?? 0)),
    goldMedals: Math.max(0, Math.round(breakdown.goldMedals ?? 0)),
    baseMultiplier: Number((breakdown.baseMultiplier ?? 1.0).toFixed(1)),
    maxCombo: Math.max(0, Math.round(breakdown.maxCombo)),
    friendlyFireCount: Math.max(0, Math.round(breakdown.friendlyFireCount)),
    bulletsFired: Math.max(0, Math.round(breakdown.bulletsFired)),
    elapsedSeconds: Math.max(0, Math.round(breakdown.elapsedSeconds)),
    survivingFriendlies: Math.max(0, Math.round(breakdown.survivingFriendlies)),
    sectorsCleared: Math.max(0, Math.round(breakdown.sectorsCleared)),
    combatScore: Math.max(0, Math.round(breakdown.combatScore)),
    finalScore: Math.max(0, Math.round(breakdown.finalScore)),
    isDailySortie: Boolean(breakdown.isDailySortie),
    sortieSeed: Math.max(0, Math.round(breakdown.sortieSeed ?? 0)),
    sortieToken: breakdown.sortieToken ?? null,
    runId: breakdown.runId,
    selectedUpgrades: Array.isArray(breakdown.selectedUpgrades)
      ? breakdown.selectedUpgrades.slice(0, 16)
      : [],
    actionLog: Array.isArray(breakdown.actionLog) ? breakdown.actionLog.slice(0, 120) : [],
  };
}

export async function evaluateSortieWithGo(
  callsign: string,
  mode: GameMode,
  breakdown: ScoreBreakdown
): Promise<GoEvaluationResult | null> {
  if (!(await isGoEngineAvailable())) return null;
  try {
    const res = await fetchWithTimeout('/api/go/sortie/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildEvaluationPayload(callsign, mode, breakdown)),
    });
    if (!res.ok) return null;
    return (await res.json()) as GoEvaluationResult;
  } catch {
    goReachable = false;
    lastProbeAt = Date.now();
    return null;
  }
}

export async function submitSortieToGo(
  idToken: string,
  callsign: string,
  mode: GameMode,
  breakdown: ScoreBreakdown
): Promise<GoSubmitResult | null> {
  if (!idToken || !(await isGoEngineAvailable())) return null;
  try {
    const res = await fetchWithTimeout(
      '/api/go/leaderboard/submit',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(buildEvaluationPayload(callsign, mode, breakdown)),
      },
      2500
    );
    if (!res.ok) return null;
    return (await res.json()) as GoSubmitResult;
  } catch {
    goReachable = false;
    lastProbeAt = Date.now();
    return null;
  }
}

export async function fetchGoLeaderboard(
  mode: GameMode,
  topN = 50
): Promise<LeaderboardEntry[] | null> {
  if (!(await isGoEngineAvailable())) return null;
  try {
    const res = await fetchWithTimeout(
      `/api/go/leaderboard?mode=${encodeURIComponent(mode)}&limit=${Math.min(100, Math.max(1, topN))}`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { entries?: LeaderboardEntry[] };
    return Array.isArray(data.entries) ? data.entries : null;
  } catch {
    goReachable = false;
    lastProbeAt = Date.now();
    return null;
  }
}

export async function fetchGoStanding(
  mode: GameMode,
  score: number
): Promise<GlobalStanding | null> {
  if (!(await isGoEngineAvailable())) return null;
  try {
    const res = await fetchWithTimeout('/api/go/leaderboard/standing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, score: Math.round(score) }),
    });
    if (!res.ok) return null;
    return (await res.json()) as GlobalStanding;
  } catch {
    goReachable = false;
    lastProbeAt = Date.now();
    return null;
  }
}

export async function syncCallsignToGo(idToken: string, callsign: string): Promise<boolean> {
  if (!idToken || !(await isGoEngineAvailable())) return false;
  try {
    const res = await fetchWithTimeout(
      '/api/go/pilot/callsign',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ callsign }),
      },
      2500
    );
    return res.ok;
  } catch {
    goReachable = false;
    lastProbeAt = Date.now();
    return false;
  }
}

export async function fetchGoTerrainChunk(zCenter: number): Promise<Float32Array | null> {
  if (!(await isGoEngineAvailable())) return null;
  try {
    const res = await fetchWithTimeout(
      `/api/go/terrain/chunk?zCenter=${encodeURIComponent(zCenter.toFixed(2))}`,
      { method: 'GET' },
      600
    );
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength % 16 !== 0) return null;
    return new Float32Array(buf);
  } catch {
    goReachable = false;
    lastProbeAt = Date.now();
    return null;
  }
}
