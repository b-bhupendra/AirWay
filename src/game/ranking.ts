import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  fetchGoLeaderboard,
  fetchGoStanding,
  submitSortieToGo,
  syncCallsignToGo,
} from './goClient';
import { sanitizeProgression } from './progression';
import { GameMode, PilotGrade, ProgressionState, ScoreBreakdown, ValidationStatus } from './types';

export type PilotRankTitle =
  | 'Flight Cadet'
  | 'Strike Pilot'
  | 'Viper Wingman'
  | 'Iron Ace'
  | 'Canyon Legend'
  | 'Supreme Wing Commander';

export interface LeaderboardEntry {
  uid: string;
  callsign: string;
  mode: GameMode;
  score: number;
  grade: PilotGrade;
  bunkersDestroyed: number;
  tanksDestroyed: number;
  enemiesKilled: number;
  grazeCount: number;
  maxCombo: number;
  sectorsCleared: number;
  updatedAtMs: number;
}

export interface PilotProfileData {
  uid: string;
  callsign: string;
  totalSorties: number;
  totalBunkersDestroyed: number;
  totalBombsDropped: number;
  bestScore: number;
  rankTitle: PilotRankTitle;
  rankLevel?: number;
  progression?: ProgressionState;
}

export interface GlobalStanding {
  rank: number;
  totalPlayers: number;
  topPercentile: number;
  isPersonalBest: boolean;
  submitted: boolean;
}

const CALLSIGN_STORAGE_KEY = 'timeout_warthog_callsign_v1';
const HISTOGRAM_BUCKET_SIZE = 1000;
const HISTOGRAM_MAX_BUCKET = 499000;

export function leaderboardCollectionName(mode: GameMode): 'leaderboard_sortie' | 'leaderboard_endless' {
  return mode === 'sortie' ? 'leaderboard_sortie' : 'leaderboard_endless';
}

export function sanitizeCallsign(raw: string, fallback = 'WARTHOG'): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  if (cleaned.length >= 2) return cleaned;
  return fallback;
}

export function deriveDefaultCallsign(user: User | null): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(CALLSIGN_STORAGE_KEY);
      if (saved && saved.trim().length >= 2) {
        return sanitizeCallsign(saved);
      }
    } catch {
      // Ignore storage issues
    }
  }
  if (user?.displayName) {
    const firstPart = user.displayName.split(' ')[0] || user.displayName;
    return sanitizeCallsign(firstPart.toUpperCase(), 'VIPER-1');
  }
  return 'VIPER-1';
}

export function saveLocalCallsign(callsign: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CALLSIGN_STORAGE_KEY, sanitizeCallsign(callsign));
  } catch {
    // Ignore storage issues
  }
}

export function computeMissionGrade(
  score: number,
  outcome: ScoreBreakdown['outcome'],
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

function toTimestampMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  return Date.now();
}

function scoreToBucketKey(score: number): string {
  const clamped = Math.max(0, Math.min(HISTOGRAM_MAX_BUCKET, Math.floor(score / HISTOGRAM_BUCKET_SIZE) * HISTOGRAM_BUCKET_SIZE));
  return String(clamped);
}

async function updateScoreHistogram(
  mode: GameMode,
  newScore: number,
  prevScore: number | null
): Promise<void> {
  const histRef = doc(db, 'scoreHistograms', mode);
  const nextKey = scoreToBucketKey(newScore);
  const prevKey = prevScore !== null ? scoreToBucketKey(prevScore) : null;

  try {
    const snap = await getDoc(histRef);
    const buckets: Record<string, number> = {};
    let totalEntries = 0;

    if (snap.exists()) {
      const data = snap.data();
      totalEntries = Math.max(0, Math.round(Number(data.totalEntries ?? 0)));
      const rawBuckets = data.buckets;
      if (rawBuckets && typeof rawBuckets === 'object') {
        for (const [k, v] of Object.entries(rawBuckets as Record<string, unknown>)) {
          const n = Math.max(0, Math.round(Number(v ?? 0)));
          if (n > 0) buckets[k] = n;
        }
      }
    }

    if (prevKey === null) {
      totalEntries = Math.max(1, totalEntries + 1);
      buckets[nextKey] = (buckets[nextKey] ?? 0) + 1;
    } else if (prevKey !== nextKey) {
      if ((buckets[prevKey] ?? 0) > 1) {
        buckets[prevKey] = buckets[prevKey] - 1;
      } else {
        delete buckets[prevKey];
      }
      buckets[nextKey] = (buckets[nextKey] ?? 0) + 1;
      totalEntries = Math.max(1, totalEntries);
    } else {
      // Same bucket — no write needed if histogram already tracks entries
      if (totalEntries > 0 && (buckets[nextKey] ?? 0) > 0) {
        return;
      }
      totalEntries = Math.max(1, totalEntries);
      buckets[nextKey] = Math.max(1, buckets[nextKey] ?? 1);
    }

    await setDoc(histRef, {
      mode,
      bucketSize: HISTOGRAM_BUCKET_SIZE,
      totalEntries: Math.min(10_000_000, totalEntries),
      buckets,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal: histogram updates are best-effort O(1) accelerators
  }
}

async function computeHistogramStanding(
  mode: GameMode,
  score: number,
  isAuthenticated: boolean
): Promise<GlobalStanding | null> {
  try {
    const snap = await getDoc(doc(db, 'scoreHistograms', mode));
    if (!snap.exists()) return null;
    const data = snap.data();
    const totalEntries = Math.max(0, Math.round(Number(data.totalEntries ?? 0)));
    const rawBuckets = data.buckets;
    if (totalEntries < 1 || !rawBuckets || typeof rawBuckets !== 'object') {
      return null;
    }

    const myBucketNum = Number(scoreToBucketKey(score));
    let strictlyHigher = 0;
    for (const [k, v] of Object.entries(rawBuckets as Record<string, unknown>)) {
      const bVal = Number(k);
      const count = Math.max(0, Math.round(Number(v ?? 0)));
      if (Number.isFinite(bVal) && bVal > myBucketNum) {
        strictlyHigher += count;
      }
    }

    const totalPlayers = Math.max(1, isAuthenticated ? totalEntries : totalEntries + 1);
    const rank = Math.min(totalPlayers, strictlyHigher + 1);
    const topPercentile = Math.max(
      1,
      Math.min(100, Math.round((rank / Math.max(rank, totalPlayers)) * 100))
    );
    return {
      rank,
      totalPlayers,
      topPercentile,
      isPersonalBest: false,
      submitted: isAuthenticated,
    };
  } catch {
    return null;
  }
}

export async function fetchGlobalLeaderboard(
  mode: GameMode,
  topN = 50
): Promise<LeaderboardEntry[]> {
  const colName = leaderboardCollectionName(mode);
  try {
    const q = query(
      collection(db, colName),
      orderBy('score', 'desc'),
      limit(Math.min(50, topN))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid ?? d.id),
        callsign: String(data.callsign ?? 'PILOT'),
        mode: (data.mode === 'endless' ? 'endless' : 'sortie') as GameMode,
        score: Number(data.score ?? 0),
        grade: (data.grade ?? 'C') as PilotGrade,
        bunkersDestroyed: Number(data.bunkersDestroyed ?? 0),
        tanksDestroyed: Number(data.tanksDestroyed ?? 0),
        enemiesKilled: Number(data.enemiesKilled ?? 0),
        grazeCount: Number(data.grazeCount ?? 0),
        maxCombo: Number(data.maxCombo ?? 0),
        sectorsCleared: Number(data.sectorsCleared ?? 0),
        updatedAtMs: toTimestampMs(data.updatedAt),
      };
    });
  } catch (error) {
    const goRows = await fetchGoLeaderboard(mode, topN);
    if (goRows) return goRows;
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

export async function fetchPilotProfile(user: User): Promise<PilotProfileData | null> {
  const path = `pilotProfiles/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'pilotProfiles', user.uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    const rankTitle = (d.rankTitle ?? 'Flight Cadet') as PilotRankTitle;
    const rankLevel =
      typeof d.rankLevel === 'number' && Number.isFinite(d.rankLevel)
        ? Math.max(1, Math.min(6, Math.round(d.rankLevel)))
        : computePilotRankLevel(rankTitle);
    return {
      uid: String(d.uid),
      callsign: String(d.callsign),
      totalSorties: Number(d.totalSorties ?? 0),
      totalBunkersDestroyed: Number(d.totalBunkersDestroyed ?? 0),
      totalBombsDropped: Number(d.totalBombsDropped ?? 0),
      bestScore: Number(d.bestScore ?? 0),
      rankTitle,
      rankLevel,
      progression: d.progression
        ? sanitizeProgression(d.progression as Partial<ProgressionState>)
        : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePilotProgressionToCloud(
  user: User,
  rawCallsign: string,
  progression: ProgressionState
): Promise<void> {
  const callsign = sanitizeCallsign(rawCallsign, deriveDefaultCallsign(user));
  const cleanProgression = sanitizeProgression(progression);
  const profileRef = doc(db, 'pilotProfiles', user.uid);
  try {
    const snap = await getDoc(profileRef);
    if (snap.exists()) {
      await updateDoc(profileRef, {
        progression: cleanProgression,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(profileRef, {
        uid: user.uid,
        callsign,
        totalSorties: 0,
        totalBunkersDestroyed: 0,
        totalBombsDropped: 0,
        bestScore: 0,
        rankTitle: 'Flight Cadet',
        rankLevel: 1,
        progression: cleanProgression,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal: localStorage always holds the immediate progression copy
  }
}

export async function updatePilotCallsignEverywhere(
  user: User,
  rawCallsign: string
): Promise<string> {
  const callsign = sanitizeCallsign(rawCallsign);
  saveLocalCallsign(callsign);

  // Update profile if it exists, otherwise initialize one
  const profileRef = doc(db, 'pilotProfiles', user.uid);
  try {
    const pSnap = await getDoc(profileRef);
    if (pSnap.exists()) {
      await updateDoc(profileRef, {
        callsign,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(profileRef, {
        uid: user.uid,
        callsign,
        totalSorties: 0,
        totalBunkersDestroyed: 0,
        totalBombsDropped: 0,
        bestScore: 0,
        rankTitle: 'Flight Cadet',
        rankLevel: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `pilotProfiles/${user.uid}`);
  }

  // Sync updated callsign onto any existing leaderboard entries owned by this pilot
  for (const mode of ['sortie', 'endless'] as const) {
    const colName = leaderboardCollectionName(mode);
    const lbRef = doc(db, colName, user.uid);
    try {
      const snap = await getDoc(lbRef);
      if (snap.exists()) {
        await updateDoc(lbRef, {
          callsign,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${colName}/${user.uid}`);
    }
  }

  // Mirror callsign update to the backend engine with verified Firebase ID token
  try {
    const idToken = await user.getIdToken();
    void syncCallsignToGo(idToken, callsign);
  } catch {
    // Non-fatal: Firestore remains the canonical source of truth
  }

  return callsign;
}

export async function computeGlobalStanding(
  mode: GameMode,
  score: number,
  isAuthenticated: boolean,
  fallbackTopEntries: LeaderboardEntry[] = []
): Promise<GlobalStanding> {
  const colName = leaderboardCollectionName(mode);
  const roundedScore = Math.max(0, Math.round(score));

  // Fast-path: 1-read O(1) Global Standing via 1,000-pt bucketed scoreHistogram
  const histStanding = await computeHistogramStanding(mode, roundedScore, isAuthenticated);
  if (histStanding) {
    return histStanding;
  }

  if (isAuthenticated) {
    try {
      const colRef = collection(db, colName);
      const [higherSnap, totalSnap] = await Promise.all([
        getCountFromServer(query(colRef, where('score', '>', roundedScore))),
        getCountFromServer(colRef),
      ]);
      const higherCount = higherSnap.data().count;
      const totalPlayers = Math.max(1, totalSnap.data().count);
      const rank = higherCount + 1;
      const topPercentile = Math.max(
        1,
        Math.min(100, Math.round((rank / Math.max(rank, totalPlayers)) * 100))
      );
      return {
        rank,
        totalPlayers,
        topPercentile,
        isPersonalBest: false,
        submitted: true,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  }

  // Unauthenticated estimate fallback: embedded/Go engine or cached Top 50
  const goStanding = await fetchGoStanding(mode, roundedScore);
  if (goStanding && goStanding.totalPlayers > 1) {
    return goStanding;
  }

  const entries =
    fallbackTopEntries.length > 0 ? fallbackTopEntries : await fetchGlobalLeaderboard(mode, 50);
  const higherCount = entries.filter((e) => e.score > roundedScore).length;
  const totalPlayers = Math.max(1, entries.length + 1);
  const rank = higherCount + 1;
  const topPercentile = Math.max(1, Math.min(100, Math.round((rank / totalPlayers) * 100)));
  return {
    rank,
    totalPlayers,
    topPercentile,
    isPersonalBest: false,
    submitted: false,
  };
}

export async function submitSortieScore(
  user: User,
  rawCallsign: string,
  mode: GameMode,
  breakdown: ScoreBreakdown,
  progression?: ProgressionState
): Promise<{
  standing: GlobalStanding;
  profile: PilotProfileData;
  validationStatus: ValidationStatus;
}> {
  const callsign = sanitizeCallsign(rawCallsign, deriveDefaultCallsign(user));
  saveLocalCallsign(callsign);

  const colName = leaderboardCollectionName(mode);
  const lbRef = doc(db, colName, user.uid);

  // Authoritatively verify score & plausibility via backend engine with verified Firebase ID token
  let idToken = '';
  try {
    idToken = await user.getIdToken();
  } catch {
    idToken = '';
  }
  const goResult = idToken
    ? await submitSortieToGo(idToken, callsign, mode, breakdown)
    : null;
  const verifiedScore = goResult ? goResult.evaluation.finalScore : breakdown.finalScore;
  const verifiedGrade = goResult ? goResult.evaluation.grade : breakdown.grade;
  const validationStatus: ValidationStatus =
    goResult?.evaluation.validationStatus ?? (goResult?.evaluation.verified ? 'accepted' : 'unverified');
  const roundedScore = Math.max(0, Math.min(5000000, Math.round(verifiedScore)));

  let isPersonalBest = true;
  let prevLeaderboardScore: number | null = null;

  // 1. Upsert leaderboard personal best for this mode
  try {
    const existing = await getDoc(lbRef);
    if (!existing.exists()) {
      await setDoc(lbRef, {
        uid: user.uid,
        callsign,
        mode,
        score: roundedScore,
        grade: verifiedGrade,
        bunkersDestroyed: Math.max(0, Math.round(breakdown.bunkersDestroyed)),
        tanksDestroyed: Math.max(0, Math.round(breakdown.tanksDestroyed)),
        enemiesKilled: Math.max(0, Math.round(breakdown.enemiesKilled)),
        grazeCount: Math.max(0, Math.round(breakdown.grazeCount)),
        maxCombo: Math.max(0, Math.round(breakdown.maxCombo)),
        sectorsCleared: Math.max(0, Math.round(breakdown.sectorsCleared)),
        isPublic: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const prevScore = Number(existing.data().score ?? 0);
      prevLeaderboardScore = prevScore;
      if (roundedScore >= prevScore) {
        await updateDoc(lbRef, {
          callsign,
          score: roundedScore,
          grade: verifiedGrade,
          bunkersDestroyed: Math.max(0, Math.round(breakdown.bunkersDestroyed)),
          tanksDestroyed: Math.max(0, Math.round(breakdown.tanksDestroyed)),
          enemiesKilled: Math.max(0, Math.round(breakdown.enemiesKilled)),
          grazeCount: Math.max(0, Math.round(breakdown.grazeCount)),
          maxCombo: Math.max(0, Math.round(breakdown.maxCombo)),
          sectorsCleared: Math.max(0, Math.round(breakdown.sectorsCleared)),
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        isPersonalBest = false;
        if (existing.data().callsign !== callsign) {
          await updateDoc(lbRef, {
            callsign,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${colName}/${user.uid}`);
  }

  // 1b. Update 1-read scoreHistogram bucket when pilot achieves a new entry or PB
  if (isPersonalBest) {
    await updateScoreHistogram(mode, roundedScore, prevLeaderboardScore);
  }

  // 2. Upsert private career profile + synced directives & cosmetic unlocks
  const profileRef = doc(db, 'pilotProfiles', user.uid);
  const cleanProgression = progression ? sanitizeProgression(progression) : undefined;
  let updatedProfile: PilotProfileData;
  try {
    const pSnap = await getDoc(profileRef);
    if (!pSnap.exists()) {
      const rankTitle = computePilotRankTitle(roundedScore, breakdown.bunkersDestroyed);
      const rankLevel = computePilotRankLevel(rankTitle);
      updatedProfile = {
        uid: user.uid,
        callsign,
        totalSorties: 1,
        totalBunkersDestroyed: Math.max(0, Math.round(breakdown.bunkersDestroyed)),
        totalBombsDropped: Math.max(0, Math.round(breakdown.bombsDropped)),
        bestScore: roundedScore,
        rankTitle,
        rankLevel,
        ...(cleanProgression ? { progression: cleanProgression } : {}),
      };
      await setDoc(profileRef, {
        ...updatedProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const prev = pSnap.data();
      const nextSorties = Number(prev.totalSorties ?? 0) + 1;
      const nextBunkers =
        Number(prev.totalBunkersDestroyed ?? 0) + Math.max(0, Math.round(breakdown.bunkersDestroyed));
      const nextBombs =
        Number(prev.totalBombsDropped ?? 0) + Math.max(0, Math.round(breakdown.bombsDropped));
      const nextBest = Math.max(Number(prev.bestScore ?? 0), roundedScore);
      const rankTitle = computePilotRankTitle(nextBest, nextBunkers);
      const rankLevel = computePilotRankLevel(rankTitle);
      const persistedProg =
        cleanProgression ??
        (prev.progression
          ? sanitizeProgression(prev.progression as Partial<ProgressionState>)
          : undefined);
      updatedProfile = {
        uid: user.uid,
        callsign,
        totalSorties: nextSorties,
        totalBunkersDestroyed: nextBunkers,
        totalBombsDropped: nextBombs,
        bestScore: nextBest,
        rankTitle,
        rankLevel,
        ...(persistedProg ? { progression: persistedProg } : {}),
      };
      await updateDoc(profileRef, {
        callsign,
        totalSorties: nextSorties,
        totalBunkersDestroyed: nextBunkers,
        totalBombsDropped: nextBombs,
        bestScore: nextBest,
        rankTitle,
        rankLevel,
        ...(persistedProg ? { progression: persistedProg } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `pilotProfiles/${user.uid}`);
  }

  // 3. Query global standing via 1-read histogram (with aggregation fallback)
  const standing = await computeGlobalStanding(mode, roundedScore, true);
  standing.isPersonalBest = isPersonalBest;
  return { standing, profile: updatedProfile, validationStatus };
}
