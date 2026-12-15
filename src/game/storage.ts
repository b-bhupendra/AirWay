import { DailyState, GameMode, GameSettings, StarRating } from './types';

const STORAGE_KEY = 'timeout_warthog_records_v1';
const SETTINGS_KEY = 'timeout_warthog_settings_v1';
const DAILY_KEY = 'timeout_warthog_daily_v1';

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  graphicsQuality: 'balanced',
  reducedMotion: false,
  reduceFlashes: false,
  showSubtitles: true,
  touchControlsMode: 'auto',
  touchScheme: 'one_thumb',
  touchHandedness: 'right',
  showPerfOverlay: false,
};

export function loadGameSettings(): GameSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_GAME_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!raw) {
      return {
        ...DEFAULT_GAME_SETTINGS,
        reducedMotion: prefersReduced,
        reduceFlashes: prefersReduced,
      };
    }
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      graphicsQuality:
        parsed.graphicsQuality === 'performance' ||
        parsed.graphicsQuality === 'balanced' ||
        parsed.graphicsQuality === 'high'
          ? parsed.graphicsQuality
          : 'balanced',
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : prefersReduced,
      reduceFlashes:
        typeof parsed.reduceFlashes === 'boolean' ? parsed.reduceFlashes : prefersReduced,
      showSubtitles:
        typeof parsed.showSubtitles === 'boolean' ? parsed.showSubtitles : true,
      touchControlsMode:
        parsed.touchControlsMode === 'auto' ||
        parsed.touchControlsMode === 'always' ||
        parsed.touchControlsMode === 'off'
          ? parsed.touchControlsMode
          : 'auto',
      touchScheme: parsed.touchScheme === 'two_thumb' ? 'two_thumb' : 'one_thumb',
      touchHandedness: parsed.touchHandedness === 'left' ? 'left' : 'right',
      showPerfOverlay:
        typeof parsed.showPerfOverlay === 'boolean' ? parsed.showPerfOverlay : false,
    };
  } catch {
    return { ...DEFAULT_GAME_SETTINGS };
  }
}

export function saveGameSettings(settings: GameSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage issues
  }
}

/**
 * Computes the current IST (UTC+5:30) date key (YYYY-MM-DD) for 00:00 IST daily rollover.
 */
export function getDailyDateKey(nowMs = Date.now()): string {
  const istMs = nowMs + 330 * 60 * 1000;
  const d = new Date(istMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getIsoWeekKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function deriveDailySeed(dateKey: string): number {
  let h = 2166136261 >>> 0;
  const input = `warthog-daily:${dateKey}`;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return Math.max(1000, h % 999_999_000);
}

export function loadDailyState(nowMs = Date.now()): DailyState {
  const today = getDailyDateKey(nowMs);
  const seed = deriveDailySeed(today);
  const weekKey = getIsoWeekKey(today);
  const base: DailyState = {
    dateKey: today,
    seed,
    attemptsUsed: 0,
    maxAttempts: 3,
    bestScore: 0,
    streakDays: 0,
    lastPlayedDate: null,
    forgivenWeekKey: weekKey,
    forgivenUsed: false,
  };
  if (typeof window === 'undefined') return base;
  try {
    const raw = window.localStorage.getItem(DAILY_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<DailyState>;
    const sameDay = parsed.dateKey === today;
    const sameWeek = parsed.forgivenWeekKey === weekKey;
    return {
      dateKey: today,
      seed,
      attemptsUsed: sameDay
        ? Math.max(0, Math.min(3, Math.round(Number(parsed.attemptsUsed ?? 0))))
        : 0,
      maxAttempts: 3,
      bestScore: sameDay ? Math.max(0, Math.round(Number(parsed.bestScore ?? 0))) : 0,
      streakDays: Math.max(0, Math.round(Number(parsed.streakDays ?? 0))),
      lastPlayedDate: typeof parsed.lastPlayedDate === 'string' ? parsed.lastPlayedDate : null,
      forgivenWeekKey: weekKey,
      forgivenUsed: sameWeek ? Boolean(parsed.forgivenUsed) : false,
    };
  } catch {
    return base;
  }
}

/**
 * Records a completed Daily Sortie attempt.
 * Forgiving 7-day streak rule: pauses rather than resetting on missed days, with 1 forgiven day/week.
 */
export function recordDailyAttempt(score: number, nowMs = Date.now()): DailyState {
  const cur = loadDailyState(nowMs);
  const today = cur.dateKey;
  let nextStreak = cur.streakDays;
  let nextForgivenUsed = cur.forgivenUsed;

  if (cur.lastPlayedDate !== today) {
    if (!cur.lastPlayedDate) {
      nextStreak = 1;
    } else {
      const [py, pm, pd] = cur.lastPlayedDate.split('-').map(Number);
      const [ty, tm, td] = today.split('-').map(Number);
      const prevUtc = Date.UTC(py, (pm || 1) - 1, pd || 1);
      const currUtc = Date.UTC(ty, (tm || 1) - 1, td || 1);
      const dayGap = Math.round((currUtc - prevUtc) / 86400000);
      if (dayGap <= 1) {
        nextStreak = cur.streakDays + 1;
      } else if (dayGap === 2 && !cur.forgivenUsed) {
        // Forgiven gap day preserves momentum!
        nextStreak = cur.streakDays + 1;
        nextForgivenUsed = true;
      } else {
        // Pause, never reset to zero!
        nextStreak = Math.max(1, cur.streakDays);
      }
    }
  }

  const next: DailyState = {
    ...cur,
    attemptsUsed: Math.min(cur.maxAttempts, cur.attemptsUsed + 1),
    bestScore: Math.max(cur.bestScore, Math.max(0, Math.round(score))),
    streakDays: nextStreak,
    lastPlayedDate: today,
    forgivenUsed: nextForgivenUsed,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DAILY_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
  }
  return next;
}

export function getSortieAceTarget(mode: GameMode, isDaily = false): number {
  if (isDaily) return 12500;
  return mode === 'sortie' ? 12000 : 15000;
}

export function evaluateStarRating(params: {
  mode: GameMode;
  isDaily: boolean;
  outcome: 'MISSION_COMPLETE' | 'SQUADS_LOST' | 'AIRCRAFT_DESTROYED' | 'SORTIE_ABORTED';
  sectorsCleared: number;
  friendlyFireCount: number;
  survivingFriendlies: number;
  initialFriendlies: number;
  finalScore: number;
}): StarRating {
  const aceTarget = getSortieAceTarget(params.mode, params.isDaily);
  const completed =
    params.mode === 'sortie'
      ? params.outcome === 'MISSION_COMPLETE'
      : params.sectorsCleared >= 3;
  const allyThreshold = Math.max(4, Math.ceil(Math.max(8, params.initialFriendlies) * 0.5));
  const cleanAllies =
    completed && params.friendlyFireCount === 0 && params.survivingFriendlies >= allyThreshold;
  const aceHit = completed && params.finalScore >= aceTarget;

  let stars: 0 | 1 | 2 | 3 = 0;
  if (completed) {
    stars = 1;
    if (cleanAllies && aceHit) stars = 3;
    else if (cleanAllies || aceHit) stars = 2;
  }

  return { stars, aceTarget, completed, cleanAllies, aceHit };
}

interface StoredRecords {
  sortieHighScore: number;
  endlessHighScore: number;
  endlessBestDistance: number;
  endlessBestSector: number;
  muted: boolean;
}

const DEFAULT_RECORDS: StoredRecords = {
  sortieHighScore: 0,
  endlessHighScore: 0,
  endlessBestDistance: 0,
  endlessBestSector: 0,
  muted: false,
};

function readRecords(): StoredRecords {
  if (typeof window === 'undefined') return { ...DEFAULT_RECORDS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_RECORDS };
    const parsed = JSON.parse(raw) as Partial<StoredRecords>;
    return {
      sortieHighScore: typeof parsed.sortieHighScore === 'number' ? parsed.sortieHighScore : 0,
      endlessHighScore: typeof parsed.endlessHighScore === 'number' ? parsed.endlessHighScore : 0,
      endlessBestDistance:
        typeof parsed.endlessBestDistance === 'number' ? parsed.endlessBestDistance : 0,
      endlessBestSector:
        typeof parsed.endlessBestSector === 'number' ? parsed.endlessBestSector : 0,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
    };
  } catch {
    return { ...DEFAULT_RECORDS };
  }
}

function writeRecords(records: StoredRecords): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export function getHighScore(mode: GameMode): number {
  const records = readRecords();
  return mode === 'sortie' ? records.sortieHighScore : records.endlessHighScore;
}

export function getEndlessRecords(): { bestDistance: number; bestSector: number } {
  const records = readRecords();
  return {
    bestDistance: records.endlessBestDistance,
    bestSector: records.endlessBestSector,
  };
}

export function saveEndlessRecords(distanceMeters: number, sector: number): {
  bestDistance: number;
  bestSector: number;
  isNewRecord: boolean;
} {
  const records = readRecords();
  let changed = false;
  if (distanceMeters > records.endlessBestDistance) {
    records.endlessBestDistance = Math.round(distanceMeters);
    changed = true;
  }
  if (sector > records.endlessBestSector) {
    records.endlessBestSector = Math.round(sector);
    changed = true;
  }
  if (changed) writeRecords(records);
  return {
    bestDistance: records.endlessBestDistance,
    bestSector: records.endlessBestSector,
    isNewRecord: changed,
  };
}

export function saveHighScore(mode: GameMode, score: number): { highScore: number; isNew: boolean } {
  const records = readRecords();
  const prev = mode === 'sortie' ? records.sortieHighScore : records.endlessHighScore;
  if (score > prev) {
    if (mode === 'sortie') {
      records.sortieHighScore = score;
    } else {
      records.endlessHighScore = score;
    }
    writeRecords(records);
    return { highScore: score, isNew: true };
  }
  return { highScore: prev, isNew: false };
}

export function getMutedPreference(): boolean {
  return readRecords().muted;
}

export function saveMutedPreference(muted: boolean): void {
  const records = readRecords();
  records.muted = muted;
  writeRecords(records);
}
