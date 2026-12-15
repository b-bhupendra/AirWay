import { SeededRandom } from '../simulation/SeededRandom';
import type {
  BunkerRole,
  EncounterPatternKind,
  GameMode,
  SoldierRole,
  SquadState,
  TankRole,
} from '../types';

export interface SquadSpawnPlan {
  squadId: number;
  faction: 'friendly' | 'enemy';
  centerX: number;
  centerZ: number;
  state: SquadState;
  members: Array<{
    offsetX: number;
    offsetZ: number;
    role: SoldierRole;
  }>;
}

export interface TankSpawnPlan {
  x: number;
  z: number;
  role: TankRole;
  elite: boolean;
  patrolDir: number;
  patrolSpeed: number;
}

export interface BunkerSpawnPlan {
  x: number;
  z: number;
  role: BunkerRole;
  hp: number;
}

export interface FuelDepotClusterPlan {
  depots: Array<{ x: number; z: number }>;
}

export interface SectorEncounterPlan {
  sectorIndex: number;
  pattern: EncounterPatternKind;
  patternTitle: string;
  threatBudget: number;
  threatSpent: number;
  layoutHash: string;
  isBossSector: boolean;
  bossName: string | null;
  squads: SquadSpawnPlan[];
  tanks: TankSpawnPlan[];
  bunkers: BunkerSpawnPlan[];
  fuelClusters: FuelDepotClusterPlan[];
  supplyDropZ: number | null;
}

const PATTERN_TITLES: Record<EncounterPatternKind, string> = {
  infantry_advance: 'Infantry Advance',
  armour_column: 'Armour Column',
  flak_corridor: 'Flak Corridor',
  crossfire: 'Canyon Crossfire',
  elite_assault: 'Elite Assault',
  command_encounter: 'Command Stronghold',
  sector_boss: 'Command Fortress Boss',
};

const PATTERN_POOL: readonly EncounterPatternKind[] = [
  'infantry_advance',
  'armour_column',
  'flak_corridor',
  'crossfire',
  'command_encounter',
  'elite_assault',
];

const THREAT_COST = {
  rifle: 1,
  scout: 1,
  flanker: 2,
  heavy: 3,
  armour_hunter: 5,
  anti_air: 6,
  heavy_tank: 7,
  radar_bunker: 6,
  flak_bunker: 8,
  command_bunker: 12,
} as const;

/**
 * Data-Driven Seeded Encounter Director with Explicit Threat Budget
 * Spends a per-sector threat budget on enemy roles rather than inflating raw counts,
 * enforces no consecutive duplicate patterns, and produces a deterministic layoutHash.
 */
export class EncounterDirector {
  private readonly baseSeed: number;
  private readonly playLimitX: number;
  private readonly sectorLength: number;
  private nextSquadId = 1;
  private lastPattern: EncounterPatternKind | null = null;

  constructor(baseSeed: number, playLimitX: number, sectorLength: number) {
    this.baseSeed = baseSeed;
    this.playLimitX = playLimitX;
    this.sectorLength = sectorLength;
  }

  public isBossSector(sectorIndex: number, mode: GameMode): boolean {
    if (mode === 'sortie') return sectorIndex === 8;
    return sectorIndex > 0 && sectorIndex % 4 === 0;
  }

  public planSector(sectorIndex: number, mode: GameMode): SectorEncounterPlan {
    const rng = new SeededRandom(this.baseSeed ^ Math.imul(sectorIndex, 0x9e3779b1));
    const sectorSouthZ = -(sectorIndex - 1) * this.sectorLength - 10;
    const bossSector = this.isBossSector(sectorIndex, mode);

    let pattern: EncounterPatternKind;
    if (bossSector) {
      pattern = 'sector_boss';
    } else if (sectorIndex === 1) {
      pattern = 'infantry_advance';
    } else {
      const candidates = PATTERN_POOL.filter(
        (p) => p !== this.lastPattern && (sectorIndex >= 3 || p !== 'elite_assault')
      );
      pattern = candidates[Math.floor(rng.next() * candidates.length)] ?? 'armour_column';
    }
    this.lastPattern = pattern;

    // Threat budget scales smoothly with sector index; composition upgrades instead of pure count spam
    const threatBudget = Math.min(130, 34 + sectorIndex * 9 + (mode === 'endless' ? 6 : 0));
    let remainingBudget = threatBudget;

    const squads: SquadSpawnPlan[] = [];
    const tanks: TankSpawnPlan[] = [];
    const bunkers: BunkerSpawnPlan[] = [];
    const fuelClusters: FuelDepotClusterPlan[] = [];

    // 1. Fortified Bunkers (Primary Command Bunker first, then Flak / Radar within budget)
    const desiredBunkers = bossSector
      ? 2
      : pattern === 'flak_corridor'
        ? 3
        : Math.min(3, 1 + Math.floor((sectorIndex + 1) / 3));

    for (let b = 0; b < desiredBunkers; b++) {
      const role: BunkerRole =
        b === 0 && !bossSector ? 'command' : b === 2 ? 'radar' : 'flak';
      const cost =
        role === 'command'
          ? THREAT_COST.command_bunker
          : role === 'radar'
            ? THREAT_COST.radar_bunker
            : THREAT_COST.flak_bunker;
      if (b > 0 && remainingBudget < cost + 12) break;
      remainingBudget = Math.max(0, remainingBudget - cost);

      const bx =
        b === 0
          ? rng.range(-9, 9)
          : b % 2 === 1
            ? rng.range(-this.playLimitX + 6, -8)
            : rng.range(8, this.playLimitX - 6);
      const bz =
        b === 0
          ? sectorSouthZ - this.sectorLength * 0.72
          : sectorSouthZ - this.sectorLength * (0.34 + b * 0.18);
      const baseHp = role === 'command' ? 30 + sectorIndex * 3 : 22 + sectorIndex * 2;
      bunkers.push({ x: bx, z: bz, role, hp: baseHp });
    }

    // 2. Tanks with Role Variety purchased from remaining threat budget
    const maxTanks =
      pattern === 'armour_column' ? 6 : pattern === 'elite_assault' ? 5 : 4;
    for (let t = 0; t < maxTanks; t++) {
      const isElite =
        pattern === 'elite_assault' ||
        (mode === 'endless' && sectorIndex >= 3 && t === 0) ||
        (sectorIndex >= 5 && t === 0);
      const role: TankRole = isElite
        ? 'heavy'
        : t % 2 === 0
          ? 'anti_air'
          : 'armour_hunter';
      const cost =
        role === 'heavy'
          ? THREAT_COST.heavy_tank
          : role === 'anti_air'
            ? THREAT_COST.anti_air
            : THREAT_COST.armour_hunter;
      if (t >= 2 && remainingBudget < cost + 8) break;
      remainingBudget = Math.max(0, remainingBudget - cost);

      const tx =
        pattern === 'armour_column'
          ? rng.range(-9, 9) + (t % 2 === 0 ? -5 : 5)
          : -this.playLimitX +
            6 +
            ((t + 0.5) / maxTanks) * (this.playLimitX * 2 - 12) +
            rng.range(-3, 3);
      const tz = sectorSouthZ - 16 - ((t + 0.5) / maxTanks) * (this.sectorLength - 24);

      tanks.push({
        x: Math.max(-this.playLimitX + 4, Math.min(this.playLimitX - 4, tx)),
        z: tz,
        role,
        elite: isElite,
        patrolDir: t % 2 === 0 ? 1 : -1,
        patrolSpeed: role === 'heavy' ? 1.45 : role === 'anti_air' ? 2.1 : 2.55,
      });
    }

    // 3. Enemy Infantry Squads spending the rest of the threat budget (capped at 36)
    const squadCount = pattern === 'infantry_advance' || pattern === 'crossfire' ? 3 : 2;
    const minEnemies = 12;
    const maxEnemies = Math.min(36, Math.max(minEnemies, remainingBudget + 10));
    const perSquad = Math.max(4, Math.floor(maxEnemies / squadCount));

    for (let s = 0; s < squadCount; s++) {
      let cx: number;
      if (pattern === 'crossfire') {
        cx = s % 2 === 0 ? -this.playLimitX + 7 : this.playLimitX - 7;
      } else {
        const laneSpan = this.playLimitX * 2 - 14;
        cx = -this.playLimitX + 7 + ((s + 0.5) / squadCount) * laneSpan + rng.range(-3.5, 3.5);
      }
      const cz = sectorSouthZ - 14 - rng.range(0, this.sectorLength - 26);
      const state: SquadState =
        pattern === 'crossfire' ? 'FLANK' : pattern === 'command_encounter' ? 'HOLD' : 'ADVANCE';

      const members: SquadSpawnPlan['members'] = [];
      for (let i = 0; i < perSquad; i++) {
        const angle = (i / perSquad) * Math.PI * 2 + rng.range(-0.25, 0.25);
        const rad = 1.6 + Math.sqrt((i + 1) / perSquad) * 4.4;
        let role: SoldierRole = 'rifle';
        if (i === 0 && sectorIndex >= 2 && remainingBudget >= THREAT_COST.heavy) {
          role = 'heavy';
          remainingBudget -= THREAT_COST.heavy;
        } else if (
          (pattern === 'crossfire' || sectorIndex >= 4) &&
          i < 3 &&
          remainingBudget >= THREAT_COST.flanker
        ) {
          role = 'flanker';
          remainingBudget -= THREAT_COST.flanker;
        } else if (i % 4 === 1) {
          role = 'scout';
          remainingBudget = Math.max(0, remainingBudget - THREAT_COST.scout);
        } else {
          remainingBudget = Math.max(0, remainingBudget - THREAT_COST.rifle);
        }
        members.push({
          offsetX: Math.cos(angle) * rad,
          offsetZ: Math.sin(angle) * rad * 0.72,
          role,
        });
      }

      squads.push({
        squadId: this.nextSquadId++,
        faction: 'enemy',
        centerX: Math.max(-this.playLimitX + 3, Math.min(this.playLimitX - 3, cx)),
        centerZ: cz,
        state,
        members,
      });
    }

    // 4. Allied Escort Squads
    const allySquadCount = 2;
    const allyPerSquad = sectorIndex <= 2 ? 5 : 4;
    for (let a = 0; a < allySquadCount; a++) {
      const fx = a === 0 ? rng.range(-15, -6) : rng.range(6, 15);
      const fz = sectorSouthZ - 6 - rng.range(0, 14);
      const members: SquadSpawnPlan['members'] = [];
      for (let i = 0; i < allyPerSquad; i++) {
        const col = (i % 3) - 1;
        const row = Math.floor(i / 3);
        members.push({
          offsetX: col * 2.1 + rng.range(-0.4, 0.4),
          offsetZ: row * 2.2 + rng.range(-0.4, 0.4),
          role: i === 0 ? 'heavy' : 'rifle',
        });
      }
      squads.push({
        squadId: this.nextSquadId++,
        faction: 'friendly',
        centerX: fx,
        centerZ: fz,
        state: 'ADVANCE',
        members,
      });
    }

    // 5. Volatile Fuel Depot Clusters
    const clusterCount = pattern === 'flak_corridor' || pattern === 'command_encounter' ? 2 : 1;
    for (let fc = 0; fc < clusterCount; fc++) {
      const anchorX = fc === 0 ? rng.range(-12, 12) : rng.range(-16, 16);
      const anchorZ = sectorSouthZ - 20 - fc * 24 - rng.range(0, 12);
      const chainLen = rng.int(3, 4);
      const depots: Array<{ x: number; z: number }> = [];
      for (let d = 0; d < chainLen; d++) {
        depots.push({
          x: Math.max(-this.playLimitX + 4, Math.min(this.playLimitX - 4, anchorX + (d - 1) * 4.2)),
          z: anchorZ - d * 2.8,
        });
      }
      fuelClusters.push({ depots });
    }

    // 6. Tactical Supply Drop timing
    const supplyDropZ =
      sectorIndex >= 1 ? sectorSouthZ - this.sectorLength * rng.range(0.42, 0.62) : null;

    const bossName = bossSector
      ? mode === 'endless'
        ? `DREADNOUGHT MK-${Math.max(1, Math.floor(sectorIndex / 4))}`
        : 'IRON CITADEL COMMAND FORTRESS'
      : null;

    const threatSpent = Math.max(0, threatBudget - remainingBudget);
    const layoutHash = `s${sectorIndex}_${pattern}_${bunkers.length}b_${tanks.length}t_${(
      (this.baseSeed ^ Math.imul(sectorIndex, 2654435761)) >>> 0
    ).toString(16)}`;

    return {
      sectorIndex,
      pattern,
      patternTitle: PATTERN_TITLES[pattern],
      threatBudget,
      threatSpent,
      layoutHash,
      isBossSector: bossSector,
      bossName,
      squads,
      tanks,
      bunkers,
      fuelClusters,
      supplyDropZ,
    };
  }
}
