export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type GameMode = 'sortie' | 'endless';

export type Faction = 'friendly' | 'enemy';

export type PilotGrade = 'S+' | 'S' | 'A' | 'B' | 'C';

export type ThrottleMode = 'BOOST' | 'CRUISE' | 'BRAKE';

export const SCORING = {
  ENEMY_KILLED: 5,
  TANK_DESTROYED: 50,
  BUNKER_DESTROYED: 150,
  BOMB_DIRECT_HIT: 40,
  ENEMY_BY_FRIENDLY: 10,
  GRAZE_BONUS: 15,
  BULLET_CANCEL: 25,
  FRIENDLY_FIRE: -500,
  BULLET_FIRED: -1,
  TIME_PER_SECOND: -10,
  SURVIVING_FRIENDLY: 500,
} as const;

export const BATTLEFIELD_CONFIG = {
  TOTAL_SECTORS: 8,
  SECTOR_LENGTH: 1150,
  SCROLL_SPEED: 112,
  WORLD_WIDTH: 1280,
} as const;

export interface ScoreBreakdown {
  enemiesKilled: number;
  tanksDestroyed: number;
  bunkersDestroyed: number;
  bombsDropped: number;
  bombDirectHits: number;
  enemyByFriendly: number;
  grazeCount: number;
  bulletsCanceled: number;
  maxCombo: number;
  friendlyFireCount: number;
  bulletsFired: number;
  elapsedSeconds: number;
  survivingFriendlies: number;
  initialFriendlies: number;
  combatScore: number;
  survivingBonus: number;
  finalScore: number;
  grade: PilotGrade;
  isNewHighScore: boolean;
  highScore: number;
  outcome: 'MISSION_COMPLETE' | 'SQUADS_LOST' | 'AIRCRAFT_DESTROYED' | 'SORTIE_ABORTED';
  sectorsCleared: number;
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
  flowCharge: number;
  focusActive: boolean;
  bombsReady: number;
  maxBombs: number;
  bombReloadProgress: number;
  ccipLocked: boolean;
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
  friendlyFireFlash: number;
  aircraftHp: number;
  aircraftMaxHp: number;
  holdFireScreenPos: { x: number; y: number } | null;
  callouts: ProjectedCallout[];
  gameMode: GameMode;
}
