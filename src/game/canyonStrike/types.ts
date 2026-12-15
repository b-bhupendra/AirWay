export type StrikeTeam = 'attackers' | 'defenders';

export type StrikeSiteId = 'A' | 'B';

export type StrikeRoundPhase =
  | 'BUY'
  | 'LIVE'
  | 'PLANTED'
  | 'KILLCAM'
  | 'ROUND_END'
  | 'MATCH_END';

export type StrikeWeaponId =
  | 'gau8_stock'
  | 'ap_rounds'
  | 'rocket_pod'
  | 'aim9x_rack'
  | 'twin_rail';

export type StrikeUtilityId = 'chaff_smoke' | 'solar_emp' | 'napalm_mk82';

export type StrikeKitId = 'reactive_plating' | 'eod_decryptor';

export type BotPersonality = 'entry' | 'bomber' | 'anchor' | 'lurker';

export type RadioCommandId = 'push_a' | 'push_b' | 'hold' | 'drop_payload';

export interface StrikeWeaponSpec {
  id: StrikeWeaponId;
  name: string;
  tier: 'STOCK' | 'ECO' | 'RIFLE' | 'SNIPER';
  cost: number;
  damage: number;
  fireInterval: number;
  projectileSpeed: number;
  spreadRad: number;
  heatPerShot: number;
  lockTimeSec?: number;
  pellets?: number;
  summary: string;
  accentHex: string;
}

export interface StrikeUtilitySpec {
  id: StrikeUtilityId;
  name: string;
  hotkey: string;
  cost: number;
  maxCharges: number;
  summary: string;
  accentHex: string;
}

export interface StrikeKitSpec {
  id: StrikeKitId;
  name: string;
  cost: number;
  summary: string;
  accentHex: string;
}

export interface MesaPillar {
  id: string;
  x: number;
  z: number;
  radiusX: number;
  radiusZ: number;
  height: number;
  rotation: number;
}

export interface BombSiteDef {
  id: StrikeSiteId;
  name: string;
  x: number;
  z: number;
  radius: number;
  accentHex: string;
}

export interface NeutralDepotDef {
  id: string;
  label: string;
  x: number;
  z: number;
}

export interface StrikePilotState {
  id: string;
  callsign: string;
  team: StrikeTeam;
  isHuman: boolean;
  isLocalPlayer: boolean;
  personality: BotPersonality;
  alive: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number; // radians, 0 = -Z (north), +PI/2 = +X (east)
  bankAngle: number;
  pitchAngle: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  credits: number;
  weapon: StrikeWeaponId;
  hasEodKit: boolean;
  hasPayload: boolean;
  chaffCharges: number;
  empCharges: number;
  napalmCharges: number;
  cannonHeat: number;
  cannonOverheated: boolean;
  overheatTimer: number;
  fireCooldown: number;
  inCanyonSkim: boolean;
  isAirbraking: boolean;
  isAfterburning: boolean;
  isFocused: boolean;
  radarHidden: boolean;
  revealedByManpads: boolean;
  rollProgress: number;
  rollCooldown: number;
  invulnTimer: number;
  flowCharge: number;
  flashedTimer: number;
  lockTargetId: string | null;
  lockProgress: number; // 0..1 for AIM-9X
  plantProgress: number; // 0..1
  defuseProgress: number; // 0..1
  kills: number;
  deaths: number;
  assists: number;
  plants: number;
  defuses: number;
  // Humanized AI internal state
  aiReactionTimer: number;
  aiDesiredHeading: number;
  aiTargetSite: StrikeSiteId;
  aiFakePlantTimer: number;
  aiSteerPhase: number;
  aiUtilityCooldown: number;
}

export interface StrikeGroundUnit {
  id: string;
  team: StrikeTeam;
  kind: 'tank' | 'infantry';
  targetSite: StrikeSiteId;
  x: number;
  z: number;
  heading: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  fireCooldown: number;
}

export interface StrikeSmokeCloud {
  id: string;
  x: number;
  z: number;
  radius: number;
  remaining: number;
  maxDuration: number;
  kind: 'chaff' | 'thermal_depot';
}

export interface StrikeNapalmPool {
  id: string;
  ownerId: string;
  team: StrikeTeam;
  x: number;
  z: number;
  radius: number;
  remaining: number;
  maxDuration: number;
}

export interface StrikeSalvageCrate {
  id: string;
  x: number;
  z: number;
  weapon: StrikeWeaponId;
  remaining: number;
}

export interface StrikeDroppedPayload {
  x: number;
  z: number;
}

export interface StrikeProjectile {
  id: string;
  ownerId: string;
  team: StrikeTeam;
  kind: 'gau8' | 'ap' | 'rocket' | 'aim9x' | 'rail' | 'ground_aa' | 'napalm_bomb';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  life: number;
  maxLife: number;
  homingTargetId?: string | null;
  grazedBy: Set<string>;
}

export interface StrikeKillFeedItem {
  id: number;
  killerCallsign: string;
  killerTeam: StrikeTeam;
  victimCallsign: string;
  victimTeam: StrikeTeam;
  weaponLabel: string;
  isCrit: boolean;
  timestamp: number;
}

export interface StrikeRadioFeedItem {
  id: number;
  sender: string;
  team: StrikeTeam;
  text: string;
  timestamp: number;
}

export interface StrikeCallout {
  id: number;
  screenX: number;
  screenY: number;
  text: string;
  color: string;
  opacity: number;
  scale: number;
}

export interface StrikeKillcamFrame {
  pilots: Array<{
    id: string;
    team: StrikeTeam;
    alive: boolean;
    x: number;
    y: number;
    z: number;
    heading: number;
    bankAngle: number;
  }>;
  focusPilotId: string;
  victimX: number;
  victimZ: number;
}

export interface StrikeClutchBanner {
  pilotCallsign: string;
  team: StrikeTeam;
  ratioLabel: string; // e.g., "1v2 CLUTCH" or "1v3 ACE CLUTCH"
  isAce: boolean;
}

export interface CanyonStrikeMastery {
  matchesPlayed: number;
  matchesWon: number;
  roundsWon: number;
  totalKills: number;
  railSnipes: number;
  airbrakeOneBursts: number;
  ninjaDefuses: number;
  clutchesWon: number;
  unlockedStencils: string[];
}

export interface CanyonStrikeHudSnapshot {
  roundNumber: number;
  roundsToWin: number;
  attackersScore: number;
  defendersScore: number;
  phase: StrikeRoundPhase;
  phaseTimer: number;
  plantedSite: StrikeSiteId | null;
  bombTimer: number;
  siteControl: Record<StrikeSiteId, StrikeTeam | 'contested' | 'neutral'>;
  depotIntact: Record<string, boolean>;
  controlledPilotId: string;
  localPlayerTeam: StrikeTeam;
  localPlayerAlive: boolean;
  canAssumeBotId: string | null;
  canAssumeBotCallsign: string | null;
  buyMenuAvailable: boolean;
  player: {
    callsign: string;
    team: StrikeTeam;
    alive: boolean;
    hp: number;
    maxHp: number;
    shield: number;
    maxShield: number;
    credits: number;
    weapon: StrikeWeaponId;
    weaponName: string;
    hasEodKit: boolean;
    hasPayload: boolean;
    chaffCharges: number;
    empCharges: number;
    napalmCharges: number;
    cannonHeat: number;
    cannonOverheated: boolean;
    inCanyonSkim: boolean;
    isAirbraking: boolean;
    isAfterburning: boolean;
    isFocused: boolean;
    radarHidden: boolean;
    rollReady: boolean;
    rollProgress: number;
    flowCharge: number;
    flashedTimer: number;
    lockTargetId: string | null;
    lockTargetCallsign: string | null;
    lockProgress: number;
    plantProgress: number;
    defuseProgress: number;
    canPlantSite: StrikeSiteId | null;
    canDefuse: boolean;
    plantTimeSec: number;
    defuseTimeSec: number;
    kills: number;
    deaths: number;
  };
  pilots: Array<{
    id: string;
    callsign: string;
    team: StrikeTeam;
    isHuman: boolean;
    alive: boolean;
    x: number;
    z: number;
    heading: number;
    hp: number;
    maxHp: number;
    shield: number;
    hasPayload: boolean;
    radarHidden: boolean;
    revealedByManpads: boolean;
    weapon: StrikeWeaponId;
    kills: number;
    deaths: number;
    credits: number;
  }>;
  groundUnits: Array<{
    id: string;
    team: StrikeTeam;
    kind: 'tank' | 'infantry';
    x: number;
    z: number;
  }>;
  smokes: Array<{ x: number; z: number; radius: number; kind: 'chaff' | 'thermal_depot' }>;
  napalms: Array<{ x: number; z: number; radius: number }>;
  salvageCrates: Array<{ id: string; x: number; z: number; weapon: StrikeWeaponId }>;
  droppedPayload: StrikeDroppedPayload | null;
  killFeed: StrikeKillFeedItem[];
  radioFeed: StrikeRadioFeedItem[];
  callouts: StrikeCallout[];
  roundEndBanner: {
    winner: StrikeTeam;
    reason: string;
    rewardCredits: number;
  } | null;
  clutchBanner: StrikeClutchBanner | null;
  killcamActive: boolean;
  matchWinner: StrikeTeam | null;
  roomCode: string | null;
  roomHumansCount: number;
  mastery: CanyonStrikeMastery;
}
