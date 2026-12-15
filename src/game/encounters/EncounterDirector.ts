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

const PATTERN_ROTATION: readonly EncounterPatternKind[] = [
  'infantry_advance',
  'armour_column',
  'flak_corridor',
  'crossfire',
  'command_encounter',
  'armour_column',
  'elite_assault',
  'sector_boss',
];

/**
 * Data-Driven Seeded Encounter Director
 * Chooses deterministic encounter patterns, squad formations, and distinct enemy roles
 * without creating any Three.js meshes or depending on React.
 */
export class EncounterDirector {
  private readonly baseSeed: number;
  private readonly playLimitX: number;
  private readonly sectorLength: number;
  private nextSquadId = 1;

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

    const pattern: EncounterPatternKind = bossSector
      ? 'sector_boss'
      : mode === 'sortie'
        ? PATTERN_ROTATION[(sectorIndex - 1) % PATTERN_ROTATION.length]
        : PATTERN_ROTATION[(sectorIndex - 1) % (PATTERN_ROTATION.length - 1)];

    const squads: SquadSpawnPlan[] = [];
    const tanks: TankSpawnPlan[] = [];
    const bunkers: BunkerSpawnPlan[] = [];
    const fuelClusters: FuelDepotClusterPlan[] = [];

    // 1. Enemy Squads with Formation & Distinct Roles (rifle, heavy, scout, flanker)
    const squadCount = pattern === 'infantry_advance' || pattern === 'crossfire' ? 3 : 2;
    const totalEnemies = Math.min(38, 16 + sectorIndex * 2 + (pattern === 'infantry_advance' ? 6 : 0));
    const perSquad = Math.max(5, Math.floor(totalEnemies / squadCount));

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
        if (i === 0 && sectorIndex >= 2) {
          role = 'heavy';
        } else if (pattern === 'crossfire' && i < 3) {
          role = 'flanker';
        } else if (i % 4 === 1) {
          role = 'scout';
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

    // 2. Allied Escort Squads (bounded, clear lanes)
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

    // 3. Tanks with Role Variety (anti_air, armour_hunter, heavy)
    const tankCount =
      pattern === 'armour_column'
        ? Math.min(6, 3 + Math.floor(sectorIndex / 2))
        : pattern === 'elite_assault'
          ? 4
          : Math.min(5, 2 + Math.floor(sectorIndex / 3));

    for (let t = 0; t < tankCount; t++) {
      const tx =
        pattern === 'armour_column'
          ? rng.range(-9, 9) + (t % 2 === 0 ? -5 : 5)
          : -this.playLimitX + 6 + ((t + 0.5) / tankCount) * (this.playLimitX * 2 - 12) + rng.range(-3, 3);
      const tz = sectorSouthZ - 16 - ((t + 0.5) / tankCount) * (this.sectorLength - 24);
      const isElite =
        pattern === 'elite_assault' ||
        (mode === 'endless' && sectorIndex >= 3 && t === 0) ||
        (sectorIndex >= 5 && t === 0);
      const role: TankRole = isElite
        ? 'heavy'
        : t % 2 === 0
          ? 'anti_air'
          : 'armour_hunter';

      tanks.push({
        x: Math.max(-this.playLimitX + 4, Math.min(this.playLimitX - 4, tx)),
        z: tz,
        role,
        elite: isElite,
        patrolDir: t % 2 === 0 ? 1 : -1,
        patrolSpeed: role === 'heavy' ? 1.45 : role === 'anti_air' ? 2.1 : 2.55,
      });
    }

    // 4. Fortified Bunkers with Distinct Roles (command, flak, radar)
    const bunkerCount = bossSector
      ? 2
      : pattern === 'flak_corridor'
        ? 3
        : Math.min(3, 1 + Math.floor((sectorIndex + 1) / 3));

    for (let b = 0; b < bunkerCount; b++) {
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
      const role: BunkerRole =
        b === 0 && !bossSector ? 'command' : b === 2 ? 'radar' : 'flak';
      const baseHp = role === 'command' ? 30 + sectorIndex * 3 : 22 + sectorIndex * 2;
      bunkers.push({ x: bx, z: bz, role, hp: baseHp });
    }

    // 5. Volatile Fuel Depot Clusters (staggered chain-pop puzzles)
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

    return {
      sectorIndex,
      pattern,
      patternTitle: PATTERN_TITLES[pattern],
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
