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
import { GameMode, PilotGrade, ScoreBreakdown } from './types';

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
}

export interface GlobalStanding {
  rank: number;
  totalPlayers: number;
  topPercentile: number;
  isPersonalBest: boolean;
  submitted: boolean;
}

const CALLSIGN_STORAGE_KEY = 'timeout_warthog_callsign_v1';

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

function toTimestampMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  return Date.now();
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
    return {
      uid: String(d.uid),
      callsign: String(d.callsign),
      totalSorties: Number(d.totalSorties ?? 0),
      totalBunkersDestroyed: Number(d.totalBunkersDestroyed ?? 0),
      totalBombsDropped: Number(d.totalBombsDropped ?? 0),
      bestScore: Number(d.bestScore ?? 0),
      rankTitle: (d.rankTitle ?? 'Flight Cadet') as PilotRankTitle,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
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

  // Mirror callsign update to the Go ranking engine when available
  void syncCallsignToGo(user.uid, callsign);

  return callsign;
}

export async function computeGlobalStanding(
  mode: GameMode,
  score: number,
  isAuthenticated: boolean,
  fallbackTopEntries: LeaderboardEntry[] = []
): Promise<GlobalStanding> {
  const colName = leaderboardCollectionName(mode);
  const roundedScore = Math.round(score);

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

  // Unauthenticated estimate: prefer Go O(log N) binary-search engine when online, fallback to cached Top 50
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
  breakdown: ScoreBreakdown
): Promise<{ standing: GlobalStanding; profile: PilotProfileData }> {
  const callsign = sanitizeCallsign(rawCallsign, deriveDefaultCallsign(user));
  saveLocalCallsign(callsign);

  const colName = leaderboardCollectionName(mode);
  const lbRef = doc(db, colName, user.uid);

  // Authoritatively verify score & mirror sortie to Go high-performance engine when available
  const goResult = await submitSortieToGo(user.uid, callsign, mode, breakdown);
  const verifiedScore = goResult ? goResult.evaluation.finalScore : breakdown.finalScore;
  const verifiedGrade = goResult ? goResult.evaluation.grade : breakdown.grade;
  const roundedScore = Math.max(-50000, Math.min(5000000, Math.round(verifiedScore)));

  let isPersonalBest = true;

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
      const prevScore = Number(existing.data().score ?? -50000);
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

  // 2. Upsert private career profile
  const profileRef = doc(db, 'pilotProfiles', user.uid);
  let updatedProfile: PilotProfileData;
  try {
    const pSnap = await getDoc(profileRef);
    if (!pSnap.exists()) {
      const rankTitle = computePilotRankTitle(roundedScore, breakdown.bunkersDestroyed);
      updatedProfile = {
        uid: user.uid,
        callsign,
        totalSorties: 1,
        totalBunkersDestroyed: Math.max(0, Math.round(breakdown.bunkersDestroyed)),
        totalBombsDropped: Math.max(0, Math.round(breakdown.bombsDropped)),
        bestScore: roundedScore,
        rankTitle,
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
      const nextBest = Math.max(Number(prev.bestScore ?? -50000), roundedScore);
      const rankTitle = computePilotRankTitle(nextBest, nextBunkers);
      updatedProfile = {
        uid: user.uid,
        callsign,
        totalSorties: nextSorties,
        totalBunkersDestroyed: nextBunkers,
        totalBombsDropped: nextBombs,
        bestScore: nextBest,
        rankTitle,
      };
      await updateDoc(profileRef, {
        callsign,
        totalSorties: nextSorties,
        totalBunkersDestroyed: nextBunkers,
        totalBombsDropped: nextBombs,
        bestScore: nextBest,
        rankTitle,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `pilotProfiles/${user.uid}`);
  }

  // 3. Query exact global standing against all pilots in this mode
  const standing = await computeGlobalStanding(mode, roundedScore, true);
  standing.isPersonalBest = isPersonalBest;
  return { standing, profile: updatedProfile };
}
