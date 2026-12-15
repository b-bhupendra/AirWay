import { GameMode, GameSettings } from './types';

const STORAGE_KEY = 'timeout_warthog_records_v1';
const SETTINGS_KEY = 'timeout_warthog_settings_v1';

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  graphicsQuality: 'balanced',
  reducedMotion: false,
  touchControlsMode: 'auto',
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
      return { ...DEFAULT_GAME_SETTINGS, reducedMotion: prefersReduced };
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
      touchControlsMode:
        parsed.touchControlsMode === 'auto' ||
        parsed.touchControlsMode === 'always' ||
        parsed.touchControlsMode === 'off'
          ? parsed.touchControlsMode
          : 'auto',
      touchHandedness: parsed.touchHandedness === 'left' ? 'left' : 'right',
      showPerfOverlay: typeof parsed.showPerfOverlay === 'boolean' ? parsed.showPerfOverlay : false,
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
