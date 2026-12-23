import {
  ARENA_HALF_SIZE,
  BOMB_DETONATION_SECONDS,
  BOMB_SITES,
  BUY_PHASE_SECONDS,
  CHAFF_SMOKE_DURATION,
  DEFUSE_BASE_SECONDS,
  DEFUSE_EOD_SECONDS,
  ECONOMY,
  FLIGHT_CRUISE_ALT,
  FLIGHT_SKIM_ALT,
  loadCanyonStrikeMastery,
  NAPALM_POOL_DURATION,
  NEUTRAL_DEPOTS,
  PLANT_BASE_SECONDS,
  PLANT_SECURED_SECONDS,
  pointHitsMesa,
  resolveMesaCollision,
  ROUND_LIVE_SECONDS,
  ROUNDS_TO_WIN,
  SALVAGE_CRATE_DURATION,
  saveCanyonStrikeMastery,
  segmentBlockedByMesa,
  STRIKE_KITS,
  STRIKE_UTILITIES,
  STRIKE_WEAPONS,
  TEAM_SPAWNS,
  THERMAL_SMOKE_DURATION,
} from './arenaConfig';
import {
  BotPersonality,
  CanyonStrikeMastery,
  RadioCommandId,
  StrikeClutchBanner,
  StrikeDroppedPayload,
  StrikeGroundUnit,
  StrikeKillcamFrame,
  StrikeKillFeedItem,
  StrikeKitId,
  StrikeNapalmPool,
  StrikePilotState,
  StrikeProjectile,
  StrikeRadioFeedItem,
  StrikeRoundPhase,
  StrikeSalvageCrate,
  StrikeSiteId,
  StrikeSmokeCloud,
  StrikeTeam,
  StrikeUtilityId,
  StrikeWeaponId,
} from './types';

export interface PlayerControlInput {
  moveX: number; // -1..1
  moveZ: number; // -1..1 (negative = north/-Z)
  aimWorldX: number | null;
  aimWorldZ: number | null;
  useMouseAim: boolean;
  firing: boolean;
  afterburner: boolean;
  airbrake: boolean;
  focusSkim: boolean;
}

export interface StrikeSoundEvent {
  type:
    | 'gau8'
    | 'rail'
    | 'rocket'
    | 'missile'
    | 'crit'
    | 'hit'
    | 'kill'
    | 'graze'
    | 'roll'
    | 'chaff'
    | 'emp'
    | 'napalm'
    | 'depot_boom'
    | 'plant_start'
    | 'planted'
    | 'plant_tick'
    | 'defused'
    | 'detonate'
    | 'clutch'
    | 'buy'
    | 'callout';
  x?: number;
  z?: number;
  text?: string;
  color?: string;
  urgency?: number;
}

export interface StrikeWorldParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  maxLife: number;
  color: number;
}

const BOT_CALLSIGNS: Record<StrikeTeam, Array<{ callsign: string; personality: BotPersonality }>> = {
  attackers: [
    { callsign: '[BOT] Viper-2', personality: 'entry' },
    { callsign: '[BOT] Kestrel', personality: 'bomber' },
    { callsign: '[BOT] Harrier', personality: 'lurker' },
  ],
  defenders: [
    { callsign: '[BOT] Bastion', personality: 'anchor' },
    { callsign: '[BOT] Aegis-4', personality: 'entry' },
    { callsign: '[BOT] Mirage', personality: 'lurker' },
  ],
};

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function headingToDir(heading: number): { dx: number; dz: number } {
  return { dx: Math.sin(heading), dz: -Math.cos(heading) };
}

function dirToHeading(dx: number, dz: number): number {
  return Math.atan2(dx, -dz);
}

export class CanyonStrikeDirector {
  public roundNumber = 1;
  public attackersScore = 0;
  public defendersScore = 0;
  public attackersLossStreak = 0;
  public defendersLossStreak = 0;
  public phase: StrikeRoundPhase = 'BUY';
  public phaseTimer = BUY_PHASE_SECONDS;
  public plantedSite: StrikeSiteId | null = null;
  public bombTimer = 0;
  public localPlayerTeam: StrikeTeam = 'attackers';
  public controlledPilotId = 'p_att_0';
  public localCallsign = 'WARTHOG-1';

  public pilots: StrikePilotState[] = [];
  public groundUnits: StrikeGroundUnit[] = [];
  public projectiles: StrikeProjectile[] = [];
  public smokes: StrikeSmokeCloud[] = [];
  public napalms: StrikeNapalmPool[] = [];
  public salvageCrates: StrikeSalvageCrate[] = [];
  public droppedPayload: StrikeDroppedPayload | null = null;
  public depotIntact: Record<string, boolean> = {};
  public siteControl: Record<StrikeSiteId, StrikeTeam | 'contested' | 'neutral'> = {
    A: 'neutral',
    B: 'neutral',
  };

  public killFeed: StrikeKillFeedItem[] = [];
  public radioFeed: StrikeRadioFeedItem[] = [];
  public particles: StrikeWorldParticle[] = [];
  public soundQueue: StrikeSoundEvent[] = [];
  public roundEndBanner: { winner: StrikeTeam; reason: string; rewardCredits: number } | null = null;
  public clutchBanner: StrikeClutchBanner | null = null;
  public matchWinner: StrikeTeam | null = null;
  public mastery: CanyonStrikeMastery;

  // 4-second Killcam circular ring buffer (120 frames at 30Hz)
  private killcamBuffer: StrikeKillcamFrame[] = [];
  public killcamPlaybackIndex = 0;
  private killcamRecordAccum = 0;
  private killcamFocusPilotId = 'p_att_0';
  private killcamVictimPos = { x: 0, z: 0 };

  // 500ms lag-compensated hitbox history buffer
  private hitboxHistory: Array<{
    timeSec: number;
    positions: Map<string, { x: number; y: number; z: number }>;
  }> = [];

  private elapsedMatchSec = 0;
  private plantTickAccum = 0;
  private nextEventId = 1;
  private teamOrder: Record<StrikeTeam, RadioCommandId | null> = {
    attackers: null,
    defenders: null,
  };
  private clutchCandidate: { pilotId: string; team: StrikeTeam; againstCount: number } | null = null;
  public roundsToWin = ROUNDS_TO_WIN;
  private startingCreditsOverride: number | null = null;
  private pendingRoundWinner: { winner: StrikeTeam; reason: string; rewardCredits: number } | null = null;

  constructor(
    localCallsign = 'WARTHOG-1',
    playerTeam: StrikeTeam = 'attackers',
    matchOptions?: { roundsToWin?: number; startingCredits?: number }
  ) {
    this.localCallsign = localCallsign;
    this.localPlayerTeam = playerTeam;
    this.mastery = loadCanyonStrikeMastery();
    this.initMatch(localCallsign, playerTeam, matchOptions);
  }

  public initMatch(
    localCallsign: string,
    playerTeam: StrikeTeam,
    matchOptions?: { roundsToWin?: number; startingCredits?: number }
  ): void {
    this.roundsToWin =
      typeof matchOptions?.roundsToWin === 'number' && matchOptions.roundsToWin >= 1
        ? Math.floor(matchOptions.roundsToWin)
        : ROUNDS_TO_WIN;
    this.startingCreditsOverride =
      typeof matchOptions?.startingCredits === 'number'
        ? Math.max(ECONOMY.START_CREDITS, Math.min(ECONOMY.MAX_CREDITS, Math.round(matchOptions.startingCredits)))
        : null;
    this.localCallsign = localCallsign || 'WARTHOG-1';
    this.localPlayerTeam = playerTeam;
    this.roundNumber = 1;
    this.attackersScore = 0;
    this.defendersScore = 0;
    this.attackersLossStreak = 0;
    this.defendersLossStreak = 0;
    this.matchWinner = null;
    this.killFeed = [];
    this.radioFeed = [];
    this.pilots = [];

    const createTeam = (team: StrikeTeam) => {
      const spawns = TEAM_SPAWNS[team];
      const bots = BOT_CALLSIGNS[team];
      for (let i = 0; i < 3; i++) {
        const isLocal = team === playerTeam && i === 0;
        const id = `p_${team === 'attackers' ? 'att' : 'def'}_${i}`;
        const botMeta = bots[i];
        this.pilots.push({
          id,
          callsign: isLocal ? this.localCallsign : botMeta.callsign,
          team,
          isHuman: isLocal,
          isLocalPlayer: isLocal,
          personality: botMeta.personality,
          alive: true,
          x: spawns[i].x,
          y: FLIGHT_CRUISE_ALT,
          z: spawns[i].z,
          vx: 0,
          vz: 0,
          heading: spawns[i].heading,
          bankAngle: 0,
          pitchAngle: 0,
          hp: 100,
          maxHp: 100,
          shield: 0,
          maxShield: 50,
          credits:
            isLocal && this.startingCreditsOverride !== null
              ? this.startingCreditsOverride
              : ECONOMY.START_CREDITS,
          weapon: 'gau8_stock',
          hasEodKit: false,
          hasPayload: team === 'attackers' && i === 0,
          chaffCharges: 0,
          empCharges: 0,
          napalmCharges: 1, // Pistol round includes 1 light napalm/bomb charge
          cannonHeat: 0,
          cannonOverheated: false,
          overheatTimer: 0,
          fireCooldown: 0,
          inCanyonSkim: false,
          isAirbraking: false,
          isAfterburning: false,
          isFocused: false,
          radarHidden: false,
          revealedByManpads: false,
          rollProgress: -1,
          rollCooldown: 0,
          invulnTimer: 0,
          flowCharge: 0,
          flashedTimer: 0,
          lockTargetId: null,
          lockProgress: 0,
          plantProgress: 0,
          defuseProgress: 0,
          kills: 0,
          deaths: 0,
          assists: 0,
          plants: 0,
          defuses: 0,
          aiReactionTimer: 0.2,
          aiDesiredHeading: spawns[i].heading,
          aiTargetSite: i % 2 === 0 ? 'A' : 'B',
          aiFakePlantTimer: 0,
          aiSteerPhase: i * 1.7,
          aiUtilityCooldown: 1.5 + i * 0.8,
        });
        if (isLocal) {
          this.controlledPilotId = id;
        }
      }
    };

    createTeam('attackers');
    createTeam('defenders');
    this.startRound(1);
  }

  public startRound(roundNum: number): void {
    this.roundNumber = roundNum;
    this.phase = 'BUY';
    this.phaseTimer = BUY_PHASE_SECONDS;
    this.plantedSite = null;
    this.bombTimer = 0;
    this.roundEndBanner = null;
    this.clutchBanner = null;
    this.pendingRoundWinner = null;
    this.clutchCandidate = null;
    this.projectiles = [];
    this.smokes = [];
    this.napalms = [];
    this.salvageCrates = [];
    this.droppedPayload = null;
    this.particles = [];
    this.killcamBuffer = [];
    this.killcamPlaybackIndex = 0;
    this.teamOrder = { attackers: null, defenders: null };

    // Reset neutral mid-basin fuel depots
    this.depotIntact = {};
    for (const d of NEUTRAL_DEPOTS) {
      this.depotIntact[d.id] = true;
    }

    // Assign payload to human attacker (or first attacker)
    const attackers = this.pilots.filter((p) => p.team === 'attackers');
    const carrier = attackers.find((p) => p.isLocalPlayer) ?? attackers[0];

    for (const team of ['attackers', 'defenders'] as const) {
      const spawns = TEAM_SPAWNS[team];
      const members = this.pilots.filter((p) => p.team === team);
      members.forEach((p, idx) => {
        const survivedLast = roundNum > 1 && p.alive;
        p.alive = true;
        p.x = spawns[idx].x;
        p.y = FLIGHT_CRUISE_ALT;
        p.z = spawns[idx].z;
        p.vx = 0;
        p.vz = 0;
        p.heading = spawns[idx].heading;
        p.bankAngle = 0;
        p.pitchAngle = 0;
        p.hp = p.maxHp;
        if (!survivedLast) {
          p.weapon = 'gau8_stock';
          p.shield = 0;
          p.hasEodKit = false;
          p.chaffCharges = 0;
          p.empCharges = 0;
          p.napalmCharges = roundNum === 1 ? 1 : 0;
        }
        p.hasPayload = p.id === carrier?.id;
        p.cannonHeat = 0;
        p.cannonOverheated = false;
        p.overheatTimer = 0;
        p.fireCooldown = 0;
        p.inCanyonSkim = false;
        p.isAirbraking = false;
        p.isAfterburning = false;
        p.isFocused = false;
        p.radarHidden = false;
        p.revealedByManpads = false;
        p.rollProgress = -1;
        p.rollCooldown = 0;
        p.invulnTimer = 0;
        p.flashedTimer = 0;
        p.lockTargetId = null;
        p.lockProgress = 0;
        p.plantProgress = 0;
        p.defuseProgress = 0;
        p.aiTargetSite = idx === 1 ? 'B' : 'A';
        p.aiFakePlantTimer = 0;
        p.aiUtilityCooldown = 2.0 + idx * 0.9;
        if (p.isLocalPlayer) {
          this.controlledPilotId = p.id;
        }
      });
    }

    // Spawn controllable Ground Convoy & Infantry Squads pushing A and B
    this.spawnGroundSquads();

    // Let AI pilots run smart CS buy decisions (eco vs force vs full buy)
    this.runAiBuyPhase();

    this.pushRadio(
      'AWACS',
      this.localPlayerTeam,
      roundNum === 1
        ? 'PISTOL ROUND ($800) · Press [B] to Buy or Ready Up!'
        : `ROUND ${roundNum} BUY PHASE (12s) · Press [B] for Loadout`
    );
  }

  private spawnGroundSquads(): void {
    this.groundUnits = [];
    const spawnTeamGround = (team: StrikeTeam) => {
      const zBase = team === 'attackers' ? 76 : -76;
      const heading = team === 'attackers' ? 0 : Math.PI;
      (['A', 'B'] as const).forEach((siteId) => {
        const laneX = siteId === 'A' ? -56 : 56;
        // 1 Armored Tank per lane
        this.groundUnits.push({
          id: `g_${team}_tank_${siteId}`,
          team,
          kind: 'tank',
          targetSite: siteId,
          x: laneX,
          z: zBase,
          heading,
          hp: 90,
          maxHp: 90,
          alive: true,
          fireCooldown: 1.0,
        });
        // 3 Infantry per lane (secure perimeter -> cuts plant time 3.5s -> 1.5s + MANPADS!)
        for (let i = 0; i < 3; i++) {
          this.groundUnits.push({
            id: `g_${team}_inf_${siteId}_${i}`,
            team,
            kind: 'infantry',
            targetSite: siteId,
            x: laneX + (i - 1) * 6,
            z: zBase + (team === 'attackers' ? 5 : -5),
            heading,
            hp: 26,
            maxHp: 26,
            alive: true,
            fireCooldown: 0.6 + i * 0.2,
          });
        }
      });
    };
    spawnTeamGround('attackers');
    spawnTeamGround('defenders');
  }

  private runAiBuyPhase(): void {
    const pickSite: StrikeSiteId = this.roundNumber % 2 === 1 ? 'A' : 'B';
    for (const p of this.pilots) {
      if (p.isHuman) continue;
      if (p.team === 'attackers') {
        p.aiTargetSite = p.personality === 'lurker' ? (pickSite === 'A' ? 'B' : 'A') : pickSite;
      } else {
        p.aiTargetSite = p.personality === 'anchor' ? 'A' : p.personality === 'lurker' ? 'B' : pickSite;
      }

      // Smart CS economy: save if below $2000 on non-pistol rounds unless final match point
      const isMatchPoint =
        this.attackersScore === this.roundsToWin - 1 || this.defendersScore === this.roundsToWin - 1;
      const shouldSave = this.roundNumber > 1 && p.credits < 2200 && !isMatchPoint;
      if (shouldSave) {
        if (p.credits >= 650 && p.weapon === 'gau8_stock') {
          this.buyWeapon(p.id, 'ap_rounds');
        }
        continue;
      }

      if (p.shield < 40 && p.credits >= STRIKE_KITS.reactive_plating.cost) {
        this.buyKit(p.id, 'reactive_plating');
      }
      if (p.team === 'defenders' && !p.hasEodKit && p.credits >= STRIKE_KITS.eod_decryptor.cost) {
        this.buyKit(p.id, 'eod_decryptor');
      }
      if (p.weapon === 'gau8_stock') {
        if (p.personality === 'lurker' && p.credits >= STRIKE_WEAPONS.twin_rail.cost) {
          this.buyWeapon(p.id, 'twin_rail');
        } else if (p.credits >= STRIKE_WEAPONS.aim9x_rack.cost) {
          this.buyWeapon(p.id, 'aim9x_rack');
        } else if (p.credits >= STRIKE_WEAPONS.rocket_pod.cost && p.personality === 'entry') {
          this.buyWeapon(p.id, 'rocket_pod');
        } else if (p.credits >= STRIKE_WEAPONS.ap_rounds.cost) {
          this.buyWeapon(p.id, 'ap_rounds');
        }
      }
      if (p.chaffCharges < 1 && p.credits >= STRIKE_UTILITIES.chaff_smoke.cost) {
        this.buyUtility(p.id, 'chaff_smoke');
      }
      if (p.empCharges < 1 && p.credits >= STRIKE_UTILITIES.solar_emp.cost) {
        this.buyUtility(p.id, 'solar_emp');
      }
      if (p.napalmCharges < 1 && p.credits >= STRIKE_UTILITIES.napalm_mk82.cost) {
        this.buyUtility(p.id, 'napalm_mk82');
      }
    }
  }

  public getControlledPilot(): StrikePilotState {
    return (
      this.pilots.find((p) => p.id === this.controlledPilotId) ??
      this.pilots.find((p) => p.isLocalPlayer) ??
      this.pilots[0]
    );
  }

  public getTakeoverCandidate(): StrikePilotState | null {
    const controlled = this.getControlledPilot();
    if (controlled.alive) return null;
    return (
      this.pilots.find(
        (p) => p.team === this.localPlayerTeam && p.alive && !p.isHuman && p.id !== controlled.id
      ) ?? null
    );
  }

  public assumeWingmanControl(): boolean {
    const candidate = this.getTakeoverCandidate();
    if (!candidate) return false;
    this.controlledPilotId = candidate.id;
    this.pushRadio(
      this.localCallsign,
      this.localPlayerTeam,
      `Assumed cockpit control of ${candidate.callsign}!`
    );
    this.soundQueue.push({
      type: 'callout',
      x: candidate.x,
      z: candidate.z,
      text: `CONTROL ASSUMED · ${candidate.callsign}`,
      color: '#38BDF8',
    });
    return true;
  }

  public readyBuyPhase(): void {
    if (this.phase === 'BUY') {
      this.phase = 'LIVE';
      this.phaseTimer = ROUND_LIVE_SECONDS;
      this.pushRadio('AWACS', this.localPlayerTeam, 'WEAPONS HOT · ENGAGE SITES A & B!');
    }
  }

  public buyWeapon(pilotId: string, weaponId: StrikeWeaponId): boolean {
    if (this.phase !== 'BUY') return false;
    const p = this.pilots.find((x) => x.id === pilotId);
    if (!p || !p.alive) return false;
    const spec = STRIKE_WEAPONS[weaponId];
    if (!spec || p.weapon === weaponId || p.credits < spec.cost) return false;
    p.credits -= spec.cost;
    p.weapon = weaponId;
    if (p.id === this.controlledPilotId) {
      this.soundQueue.push({ type: 'buy' });
    }
    return true;
  }

  public buyUtility(pilotId: string, utilId: StrikeUtilityId): boolean {
    if (this.phase !== 'BUY') return false;
    const p = this.pilots.find((x) => x.id === pilotId);
    if (!p || !p.alive) return false;
    const spec = STRIKE_UTILITIES[utilId];
    if (!spec || p.credits < spec.cost) return false;
    if (utilId === 'chaff_smoke') {
      if (p.chaffCharges >= spec.maxCharges) return false;
      p.chaffCharges++;
    } else if (utilId === 'solar_emp') {
      if (p.empCharges >= spec.maxCharges) return false;
      p.empCharges++;
    } else {
      if (p.napalmCharges >= spec.maxCharges) return false;
      p.napalmCharges++;
    }
    p.credits -= spec.cost;
    if (p.id === this.controlledPilotId) {
      this.soundQueue.push({ type: 'buy' });
    }
    return true;
  }

  public buyKit(pilotId: string, kitId: StrikeKitId): boolean {
    if (this.phase !== 'BUY') return false;
    const p = this.pilots.find((x) => x.id === pilotId);
    if (!p || !p.alive) return false;
    const spec = STRIKE_KITS[kitId];
    if (!spec || p.credits < spec.cost) return false;
    if (kitId === 'reactive_plating') {
      if (p.shield >= p.maxShield) return false;
      p.shield = p.maxShield;
    } else if (kitId === 'eod_decryptor') {
      if (p.team !== 'defenders' || p.hasEodKit) return false;
      p.hasEodKit = true;
    }
    p.credits -= spec.cost;
    if (p.id === this.controlledPilotId) {
      this.soundQueue.push({ type: 'buy' });
    }
    return true;
  }

  public dropPayload(pilotId: string): boolean {
    const p = this.pilots.find((x) => x.id === pilotId);
    if (!p || !p.alive || !p.hasPayload || this.plantedSite) return false;
    p.hasPayload = false;
    const dir = headingToDir(p.heading);
    this.droppedPayload = {
      x: Math.max(-ARENA_HALF_SIZE + 12, Math.min(ARENA_HALF_SIZE - 12, p.x + dir.dx * 10)),
      z: Math.max(-ARENA_HALF_SIZE + 12, Math.min(ARENA_HALF_SIZE - 12, p.z + dir.dz * 10)),
    };
    this.pushRadio(p.callsign, p.team, 'Payload dropped — wingman pick it up!');
    return true;
  }

  public sendRadioCommand(cmd: RadioCommandId): void {
    const p = this.getControlledPilot();
    this.teamOrder[p.team] = cmd;
    const labels: Record<RadioCommandId, string> = {
      push_a: 'Push Site A (Radar Spire)!',
      push_b: 'Push Site B (Fuel Silo)!',
      hold: 'Hold positions and anchor cover!',
      drop_payload: 'Drop the Thermobaric Payload!',
    };
    this.pushRadio(p.callsign, p.team, labels[cmd]);

    if (cmd === 'drop_payload') {
      const carrier = this.pilots.find((x) => x.team === p.team && x.hasPayload && x.alive);
      if (carrier && !carrier.isHuman) {
        this.dropPayload(carrier.id);
      }
    } else if (cmd === 'push_a' || cmd === 'push_b') {
      const targetSite: StrikeSiteId = cmd === 'push_a' ? 'A' : 'B';
      for (const ally of this.pilots) {
        if (ally.team === p.team && !ally.isHuman) {
          ally.aiTargetSite = targetSite;
        }
      }
    }
  }

  public triggerBarrelRoll(pilotId: string): void {
    const p = this.pilots.find((x) => x.id === pilotId);
    if (!p || !p.alive || p.rollCooldown > 0 || p.rollProgress >= 0) return;
    p.rollProgress = 0;
    p.rollCooldown = 3.8;
    p.invulnTimer = Math.max(p.invulnTimer, 0.56);
    // Barrel roll breaks enemy AIM-9X radar locks!
    for (const other of this.pilots) {
      if (other.lockTargetId === p.id) {
        other.lockTargetId = null;
        other.lockProgress = 0;
      }
    }
    this.soundQueue.push({ type: 'roll', x: p.x, z: p.z });
  }

  public deployChaffSmoke(pilotId: string): boolean {
    if (this.phase !== 'LIVE' && this.phase !== 'PLANTED') return false;
    const p = this.pilots.find((x) => x.id === pilotId);
    if (!p || !p.alive || p.chaffCharges <= 0) return false;
    p.chaffCharges--;
    this.smokes.push({
      id: `smk_${this.nextEventId++}`,
      x: p.x,
      z: p.z,
      radius: 15.5,
      remaining: CHAFF_SMOKE_DURATION,
      maxDuration: CHAFF_SMOKE_DURATION,
      kind: 'chaff',
    });
    // Breaks active radar locks on this pilot
    for (const other of this.pilots) {
      if (other.lockTargetId === p.id) {
        other.lockTargetId = null;
        other.lockProgress = 0;
      }
    }
    this.soundQueue.push({
      type: 'chaff',
      x: p.x,
      z: p.z,
      text: 'CHAFF CLOUD',
      color: '#CBD5E1',
    });
    return true;
  }

  public deploySolarEmp(pilotId: string): boolean {
    if (this.phase !== 'LIVE' && this.phase !== 'PLANTED') return false;
    const p = this.pilots.find((x) => x.id === pilotId);
    if (!p || !p.alive || p.empCharges <= 0) return false;
    p.empCharges--;
    const dir = headingToDir(p.heading);
    const fx = p.x + dir.dx * 22;
    const fz = p.z + dir.dz * 22;

    // Flash pilots within 44 units who are FACING the blast and NOT barrel-rolling or behind mesa!
    for (const target of this.pilots) {
      if (!target.alive || target.id === p.id) continue;
      if (target.rollProgress >= 0) continue;
      const dx = fx - target.x;
      const dz = fz - target.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 44) continue;
      if (segmentBlockedByMesa(target.x, target.z, fx, fz)) continue;
      const tDir = headingToDir(target.heading);
      const facingDot = (dx / Math.max(0.01, dist)) * tDir.dx + (dz / Math.max(0.01, dist)) * tDir.dz;
      if (facingDot > 0.35) {
        target.flashedTimer = Math.max(target.flashedTimer, target.team === p.team ? 0.8 : 2.1);
        target.lockTargetId = null;
        target.lockProgress = 0;
      }
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      this.particles.push({
        x: fx,
        y: FLIGHT_CRUISE_ALT,
        z: fz,
        vx: Math.cos(a) * 14,
        vy: 1,
        vz: Math.sin(a) * 14,
        size: 0.75,
        life: 0,
        maxLife: 0.42,
        color: 0xfef08a,
      });
    }
    this.soundQueue.push({
      type: 'emp',
      x: fx,
      z: fz,
      text: 'SOLAR EMP FLASH!',
      color: '#FDE047',
    });
    return true;
  }

  public deployNapalmMk82(pilotId: string): boolean {
    if (this.phase !== 'LIVE' && this.phase !== 'PLANTED') return false;
    const p = this.pilots.find((x) => x.id === pilotId);
    if (!p || !p.alive || p.napalmCharges <= 0) return false;
    p.napalmCharges--;
    const dir = headingToDir(p.heading);
    this.projectiles.push({
      id: `nap_${this.nextEventId++}`,
      ownerId: p.id,
      team: p.team,
      kind: 'napalm_bomb',
      x: p.x,
      y: p.y - 0.6,
      z: p.z,
      vx: p.vx * 0.6 + dir.dx * 24,
      vy: -6,
      vz: p.vz * 0.6 + dir.dz * 24,
      damage: 45,
      life: 0,
      maxLife: 1.2,
      grazedBy: new Set(),
    });
    this.soundQueue.push({ type: 'napalm', x: p.x, z: p.z });
    return true;
  }

  public step(dt: number, localInput: PlayerControlInput): void {
    this.elapsedMatchSec += dt;

    if (this.phase === 'MATCH_END') {
      return;
    }

    if (this.phase === 'KILLCAM') {
      this.phaseTimer -= dt;
      // Advance killcam playback at 0.35x slow-motion!
      if (this.killcamBuffer.length > 0) {
        this.killcamPlaybackIndex = Math.min(
          this.killcamBuffer.length - 1,
          this.killcamPlaybackIndex + dt * 30 * 0.38
        );
      }
      if (this.phaseTimer <= 0) {
        this.finishRoundAfterKillcam();
      }
      return;
    }

    if (this.phase === 'ROUND_END') {
      this.phaseTimer -= dt;
      this.updateParticles(dt);
      if (this.phaseTimer <= 0) {
        if (this.attackersScore >= this.roundsToWin || this.defendersScore >= this.roundsToWin) {
          this.finishMatch();
        } else {
          this.startRound(this.roundNumber + 1);
        }
      }
      return;
    }

    if (this.phase === 'BUY') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.readyBuyPhase();
      }
      return;
    }

    // LIVE or PLANTED combat tick
    if (this.phase === 'LIVE') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.endRound('defenders', 'Round Clock Expired — Sites Held', false);
        return;
      }
    } else if (this.phase === 'PLANTED') {
      this.bombTimer -= dt;
      const urgency = 1 - Math.max(0, this.bombTimer) / BOMB_DETONATION_SECONDS;
      const tickInterval = Math.max(0.18, 1.0 - urgency * 0.78);
      this.plantTickAccum += dt;
      if (this.plantTickAccum >= tickInterval) {
        this.plantTickAccum = 0;
        this.soundQueue.push({ type: 'plant_tick', urgency });
      }
      if (this.bombTimer <= 0) {
        this.soundQueue.push({ type: 'detonate' });
        this.endRound('attackers', `Site ${this.plantedSite} Thermobaric Detonation!`, false);
        return;
      }
    }

    // Update Smokes, Napalm pools, Salvage crates
    this.updateAreaEffects(dt);

    // Update Ground Squads & Perimeter Control
    this.updateGroundUnits(dt);

    // Update all 6 Pilots (Local controlled + 5 AI)
    for (const p of this.pilots) {
      if (!p.alive) continue;
      if (p.id === this.controlledPilotId) {
        this.updateControlledPilot(p, dt, localInput);
      } else {
        this.updateBotPilot(p, dt);
      }
    }

    // Check Salvage Crates & Dropped Payload pickups
    this.updatePickupsAndPayload();

    // Update Projectiles, Mesa Cover Occlusion, 2.2x Deflection Crits & Graze Economy
    this.updateProjectiles(dt);

    // Update Particles
    this.updateParticles(dt);

    // Track 1vX Clutch State & Team Wipe Round End
    this.evaluateClutchAndElimination();

    // Record 30Hz Killcam & 500ms Hitbox History Ring Buffer
    this.recordHistorySnapshots(dt);
  }

  private updateControlledPilot(p: StrikePilotState, dt: number, inp: PlayerControlInput): void {
    this.tickPilotTimers(p, dt);

    p.isAirbraking = inp.airbrake;
    p.isAfterburning = inp.afterburner && !inp.airbrake;
    p.isFocused = inp.focusSkim;
    p.inCanyonSkim = inp.focusSkim || (inp.airbrake && Math.hypot(inp.moveX, inp.moveZ) < 0.2);

    const targetAlt = p.inCanyonSkim ? FLIGHT_SKIM_ALT : FLIGHT_CRUISE_ALT;
    p.y += (targetAlt - p.y) * Math.min(1, dt * 8);

    // Heading aim: mouse pointer aims nose smoothly, or movement vector steers nose
    if (inp.useMouseAim && inp.aimWorldX !== null && inp.aimWorldZ !== null) {
      const dx = inp.aimWorldX - p.x;
      const dz = inp.aimWorldZ - p.z;
      if (dx * dx + dz * dz > 2) {
        const desired = dirToHeading(dx, dz);
        const turnRate = p.isAirbraking ? 11.5 : 7.8;
        const diff = wrapAngle(desired - p.heading);
        p.heading = wrapAngle(p.heading + Math.sign(diff) * Math.min(Math.abs(diff), turnRate * dt));
      }
    } else if (Math.abs(inp.moveX) > 0.1 || Math.abs(inp.moveZ) > 0.1) {
      const desired = dirToHeading(inp.moveX, inp.moveZ);
      const turnRate = p.isAirbraking ? 11.0 : 7.2;
      const diff = wrapAngle(desired - p.heading);
      p.heading = wrapAngle(p.heading + Math.sign(diff) * Math.min(Math.abs(diff), turnRate * dt));
    }

    // 2.5D Vector Momentum Physics (Airbrake snaps drift cleanly!)
    const maxSpeed = p.isAfterburning ? 46 : p.isAirbraking ? 17 : p.inCanyonSkim ? 26 : 33;
    const accel = p.isAirbraking ? 9.5 : 4.8;
    const targetVx = inp.moveX * maxSpeed;
    const targetVz = inp.moveZ * maxSpeed;
    p.vx += (targetVx - p.vx) * Math.min(1, dt * accel);
    p.vz += (targetVz - p.vz) * Math.min(1, dt * accel);

    const nextPos = resolveMesaCollision(p.x + p.vx * dt, p.z + p.vz * dt, 3.2);
    p.x = nextPos.x;
    p.z = nextPos.z;
    if (nextPos.hit) {
      p.vx *= 0.45;
      p.vz *= 0.45;
    }

    const dir = headingToDir(p.heading);
    const rightCross = p.vx * -dir.dz + p.vz * dir.dx;
    p.bankAngle += (Math.max(-0.7, Math.min(0.7, -rightCross * 0.022)) - p.bankAngle) * Math.min(1, dt * 8);

    // Low-Altitude Canyon Skim hides radar blip from enemy minimap (unless MANPADS reveals!)
    p.radarHidden = p.inCanyonSkim && !p.revealedByManpads;

    // AIM-9X Radar Lock-on Logic (1.2s lock in nose cone, blocked by Mesa & Chaff Smoke)
    this.updateWeaponLockAndFire(p, dt, inp.firing);

    // Plant / Defuse Site Interaction
    this.updatePlantDefuseForPilot(p, dt);
  }

  private updateBotPilot(p: StrikePilotState, dt: number): void {
    this.tickPilotTimers(p, dt);

    // Find nearest visible enemy jet
    let nearestEnemy: StrikePilotState | null = null;
    let nearestDist = Infinity;
    for (const other of this.pilots) {
      if (!other.alive || other.team === p.team) continue;
      const d = Math.hypot(other.x - p.x, other.z - p.z);
      if (other.radarHidden && d > 42) continue;
      if (d < nearestDist) {
        nearestDist = d;
        nearestEnemy = other;
      }
    }

    // Decide tactical goal waypoint
    let goalX = 0;
    let goalZ = 0;
    let wantSkim = false;
    let wantAirbrake = false;
    let wantFire = false;

    const targetSite = this.plantedSite ?? p.aiTargetSite;
    const site = BOMB_SITES[targetSite];

    if (p.team === 'attackers') {
      if (this.plantedSite) {
        // Guard the planted beacon in an orbit
        p.aiSteerPhase += dt * 0.85;
        goalX = site.x + Math.cos(p.aiSteerPhase) * 24;
        goalZ = site.z + Math.sin(p.aiSteerPhase) * 24;
      } else if (this.droppedPayload && !this.pilots.some((x) => x.hasPayload && x.alive)) {
        // Retrieve dropped payload
        goalX = this.droppedPayload.x;
        goalZ = this.droppedPayload.z;
      } else if (p.hasPayload) {
        // Carrier pushes toward site to plant!
        goalX = site.x;
        goalZ = site.z;
        const distToSite = Math.hypot(site.x - p.x, site.z - p.z);
        if (distToSite < site.radius - 2) {
          wantSkim = true;
          wantAirbrake = true;
        }
      } else {
        // Escort carrier or flank
        p.aiSteerPhase += dt * 0.7;
        const offset = p.personality === 'lurker' ? 28 : 16;
        goalX = site.x + Math.cos(p.aiSteerPhase) * offset;
        goalZ = site.z + Math.sin(p.aiSteerPhase) * offset;
        if (p.personality === 'lurker') wantSkim = true;
      }
    } else {
      // Defenders
      if (this.plantedSite) {
        const distToSite = Math.hypot(site.x - p.x, site.z - p.z);
        const anotherDefusing = this.pilots.some(
          (x) => x.team === 'defenders' && x.id !== p.id && x.alive && x.defuseProgress > 0.05
        );
        if (!anotherDefusing && (!nearestEnemy || nearestDist > 34 || p.hasEodKit)) {
          goalX = site.x;
          goalZ = site.z;
          if (distToSite < site.radius - 1) {
            wantSkim = true;
            wantAirbrake = true;
          }
        } else if (nearestEnemy) {
          goalX = nearestEnemy.x;
          goalZ = nearestEnemy.z;
        }
      } else {
        // Anchor assigned site or intercept nearby attacker
        if (nearestEnemy && nearestDist < 58) {
          p.aiSteerPhase += dt * 1.1;
          goalX = nearestEnemy.x + Math.cos(p.aiSteerPhase) * 18;
          goalZ = nearestEnemy.z + Math.sin(p.aiSteerPhase) * 18;
        } else {
          p.aiSteerPhase += dt * 0.65;
          goalX = site.x + Math.cos(p.aiSteerPhase) * 20;
          goalZ = site.z + Math.sin(p.aiSteerPhase) * 20;
        }
      }
    }

    // Humanized PID reaction lag (180–260ms) so bots overshoot Airbrake snap-turns like real players!
    p.aiReactionTimer -= dt;
    if (p.aiReactionTimer <= 0) {
      p.aiReactionTimer = 0.18 + Math.random() * 0.08;
      if (
        nearestEnemy &&
        nearestDist < 74 &&
        !segmentBlockedByMesa(p.x, p.z, nearestEnemy.x, nearestEnemy.z) &&
        !this.isSegmentInSmoke(p.x, p.z, nearestEnemy.x, nearestEnemy.z) &&
        p.flashedTimer <= 0
      ) {
        // Deliberate lead variance based on personality
        const leadTime = Math.min(0.45, nearestDist / 135) * (0.78 + Math.random() * 0.36);
        const aimX = nearestEnemy.x + nearestEnemy.vx * leadTime;
        const aimZ = nearestEnemy.z + nearestEnemy.vz * leadTime;
        p.aiDesiredHeading = dirToHeading(aimX - p.x, aimZ - p.z);
      } else {
        p.aiDesiredHeading = dirToHeading(goalX - p.x, goalZ - p.z);
      }
    }

    // Steer heading smoothly with angular speed cap
    const diff = wrapAngle(p.aiDesiredHeading - p.heading);
    const botTurnRate = wantAirbrake ? 6.5 : 4.8;
    p.heading = wrapAngle(p.heading + Math.sign(diff) * Math.min(Math.abs(diff), botTurnRate * dt));

    // Move toward waypoint while avoiding mesa pillars
    const toGoalX = goalX - p.x;
    const toGoalZ = goalZ - p.z;
    const gDist = Math.hypot(toGoalX, toGoalZ) || 1;
    const moveSpeed = wantAirbrake ? 14 : wantSkim ? 24 : 30;
    let desVx = (toGoalX / gDist) * moveSpeed;
    let desVz = (toGoalZ / gDist) * moveSpeed;

    // Simple mesa obstacle repulsion
    const lookAheadX = p.x + (toGoalX / gDist) * 14;
    const lookAheadZ = p.z + (toGoalZ / gDist) * 14;
    if (pointHitsMesa(lookAheadX, lookAheadZ, 3.0)) {
      desVx = -(toGoalZ / gDist) * moveSpeed;
      desVz = (toGoalX / gDist) * moveSpeed;
    }

    p.vx += (desVx - p.vx) * Math.min(1, dt * 4.2);
    p.vz += (desVz - p.vz) * Math.min(1, dt * 4.2);

    const nextPos = resolveMesaCollision(p.x + p.vx * dt, p.z + p.vz * dt, 3.2);
    p.x = nextPos.x;
    p.z = nextPos.z;
    p.inCanyonSkim = wantSkim;
    p.isAirbraking = wantAirbrake;
    p.isFocused = wantAirbrake;
    p.y += ((wantSkim ? FLIGHT_SKIM_ALT : FLIGHT_CRUISE_ALT) - p.y) * Math.min(1, dt * 7);
    p.radarHidden = p.inCanyonSkim && !p.revealedByManpads;

    const dir = headingToDir(p.heading);
    const rightCross = p.vx * -dir.dz + p.vz * dir.dx;
    p.bankAngle += (Math.max(-0.65, Math.min(0.65, -rightCross * 0.02)) - p.bankAngle) * Math.min(1, dt * 7);

    // Bot utility usage (Chaff under lock / EMP on push / Napalm on site)
    p.aiUtilityCooldown -= dt;
    if (p.aiUtilityCooldown <= 0 && p.flashedTimer <= 0) {
      const beingLocked = this.pilots.some((o) => o.lockTargetId === p.id && o.lockProgress > 0.55);
      if (beingLocked && p.chaffCharges > 0) {
        this.deployChaffSmoke(p.id);
        p.aiUtilityCooldown = 5.0;
      } else if (beingLocked && p.rollCooldown <= 0) {
        this.triggerBarrelRoll(p.id);
        p.aiUtilityCooldown = 4.2;
      } else if (nearestEnemy && nearestDist < 36 && p.empCharges > 0) {
        this.deploySolarEmp(p.id);
        p.aiUtilityCooldown = 6.0;
      } else if (this.plantedSite && Math.hypot(site.x - p.x, site.z - p.z) < 28 && p.napalmCharges > 0) {
        this.deployNapalmMk82(p.id);
        p.aiUtilityCooldown = 7.0;
      }
    }

    // Bot firing decision
    if (
      nearestEnemy &&
      nearestDist < 72 &&
      p.flashedTimer <= 0 &&
      !segmentBlockedByMesa(p.x, p.z, nearestEnemy.x, nearestEnemy.z) &&
      !this.isSegmentInSmoke(p.x, p.z, nearestEnemy.x, nearestEnemy.z)
    ) {
      const aimAngle = dirToHeading(nearestEnemy.x - p.x, nearestEnemy.z - p.z);
      if (Math.abs(wrapAngle(aimAngle - p.heading)) < 0.24) {
        wantFire = true;
      }
    }

    this.updateWeaponLockAndFire(p, dt, wantFire);
    this.updatePlantDefuseForPilot(p, dt);
  }

  private tickPilotTimers(p: StrikePilotState, dt: number): void {
    if (p.fireCooldown > 0) p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    if (p.rollCooldown > 0) p.rollCooldown = Math.max(0, p.rollCooldown - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.flashedTimer > 0) p.flashedTimer = Math.max(0, p.flashedTimer - dt);
    if (p.rollProgress >= 0) {
      p.rollProgress += dt / 0.46;
      if (p.rollProgress >= 1) p.rollProgress = -1;
    }
    if (p.cannonOverheated) {
      p.overheatTimer = Math.max(0, p.overheatTimer - dt);
      p.cannonHeat = (p.overheatTimer / 1.2) * 100;
      if (p.overheatTimer === 0) {
        p.cannonOverheated = false;
        p.cannonHeat = 0;
      }
    }
  }

  private updateWeaponLockAndFire(p: StrikePilotState, dt: number, wantsFire: boolean): void {
    const spec = STRIKE_WEAPONS[p.weapon];
    if (!wantsFire && !p.cannonOverheated) {
      p.cannonHeat = Math.max(0, p.cannonHeat - 30 * dt);
    }

    // AIM-9X Radar Lock tracking
    if (p.weapon === 'aim9x_rack' && p.flashedTimer <= 0) {
      let bestTarget: StrikePilotState | null = null;
      let bestAngle = 0.42;
      const dir = headingToDir(p.heading);
      for (const enemy of this.pilots) {
        if (!enemy.alive || enemy.team === p.team || enemy.rollProgress >= 0) continue;
        const dx = enemy.x - p.x;
        const dz = enemy.z - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 95 || dist < 6) continue;
        if (segmentBlockedByMesa(p.x, p.z, enemy.x, enemy.z)) continue;
        if (this.isSegmentInSmoke(p.x, p.z, enemy.x, enemy.z)) continue;
        const dot = (dx / dist) * dir.dx + (dz / dist) * dir.dz;
        const ang = Math.acos(Math.max(-1, Math.min(1, dot)));
        if (ang < bestAngle) {
          bestAngle = ang;
          bestTarget = enemy;
        }
      }

      if (bestTarget) {
        if (p.lockTargetId !== bestTarget.id) {
          p.lockTargetId = bestTarget.id;
          p.lockProgress = 0;
        }
        p.lockProgress = Math.min(1, p.lockProgress + dt / (spec.lockTimeSec ?? 1.2));
      } else {
        p.lockTargetId = null;
        p.lockProgress = Math.max(0, p.lockProgress - dt * 1.5);
      }
    } else {
      p.lockTargetId = null;
      p.lockProgress = 0;
    }

    if (!wantsFire || p.cannonOverheated || p.fireCooldown > 0) return;

    // For AIM-9X, require lock >= 1.0 to fire homing missile; otherwise fire backup 30mm cannon!
    const dir = headingToDir(p.heading);
    if (p.weapon === 'aim9x_rack' && p.lockTargetId && p.lockProgress >= 1.0) {
      this.projectiles.push({
        id: `m_${this.nextEventId++}`,
        ownerId: p.id,
        team: p.team,
        kind: 'aim9x',
        x: p.x + dir.dx * 3.8,
        y: p.y,
        z: p.z + dir.dz * 3.8,
        vx: dir.dx * spec.projectileSpeed,
        vy: 0,
        vz: dir.dz * spec.projectileSpeed,
        damage: spec.damage,
        life: 0,
        maxLife: 2.4,
        homingTargetId: p.lockTargetId,
        grazedBy: new Set(),
      });
      p.lockProgress = 0;
      p.fireCooldown = spec.fireInterval;
      this.soundQueue.push({ type: 'missile', x: p.x, z: p.z });
      return;
    }

    const activeSpec = p.weapon === 'aim9x_rack' ? STRIKE_WEAPONS.gau8_stock : spec;
    const bloomMult = p.isAfterburning
      ? 1.75
      : p.isAirbraking && p.isFocused
        ? 0.25
        : p.isAirbraking || p.isFocused
          ? 0.55
          : 1.0;
    const heatBloom = 1 + (p.cannonHeat / 100) * 0.65;
    const pellets = activeSpec.pellets ?? 1;

    for (let i = 0; i < pellets; i++) {
      const jitter = (Math.random() - 0.5) * activeSpec.spreadRad * bloomMult * heatBloom;
      const shotHeading = p.heading + jitter;
      const sDir = headingToDir(shotHeading);
      const kind: StrikeProjectile['kind'] =
        activeSpec.id === 'twin_rail'
          ? 'rail'
          : activeSpec.id === 'rocket_pod'
            ? 'rocket'
            : activeSpec.id === 'ap_rounds'
              ? 'ap'
              : 'gau8';
      this.projectiles.push({
        id: `pr_${this.nextEventId++}`,
        ownerId: p.id,
        team: p.team,
        kind,
        x: p.x + sDir.dx * 4.0,
        y: p.y,
        z: p.z + sDir.dz * 4.0,
        vx: sDir.dx * activeSpec.projectileSpeed,
        vy: 0,
        vz: sDir.dz * activeSpec.projectileSpeed,
        damage: activeSpec.damage,
        life: 0,
        maxLife: kind === 'rail' ? 1.15 : 1.35,
        grazedBy: new Set(),
      });
    }

    p.fireCooldown = activeSpec.fireInterval;
    p.cannonHeat = Math.min(100, p.cannonHeat + activeSpec.heatPerShot);
    if (p.cannonHeat >= 100) {
      p.cannonOverheated = true;
      p.overheatTimer = 1.2;
    }

    if (activeSpec.id === 'twin_rail') {
      this.soundQueue.push({ type: 'rail', x: p.x, z: p.z });
    } else if (activeSpec.id === 'rocket_pod') {
      this.soundQueue.push({ type: 'rocket', x: p.x, z: p.z });
    } else if (p.id === this.controlledPilotId) {
      this.soundQueue.push({ type: 'gau8', x: p.x, z: p.z });
    }
  }

  private updatePlantDefuseForPilot(p: StrikePilotState, dt: number): void {
    // Attackers planting
    if (p.team === 'attackers' && p.hasPayload && !this.plantedSite && this.phase === 'LIVE') {
      let inSite: StrikeSiteId | null = null;
      for (const id of ['A', 'B'] as const) {
        const s = BOMB_SITES[id];
        if (Math.hypot(p.x - s.x, p.z - s.z) <= s.radius) {
          inSite = id;
          break;
        }
      }
      if (inSite && p.inCanyonSkim && p.isAirbraking) {
        const plantTime =
          this.siteControl[inSite] === 'attackers' ? PLANT_SECURED_SECONDS : PLANT_BASE_SECONDS;
        if (p.plantProgress === 0) {
          this.soundQueue.push({ type: 'plant_start', x: p.x, z: p.z });
          this.pushRadio('AWACS', 'defenders', `ALERT: Beacon lock detected on Site ${inSite}!`);
        }
        p.plantProgress = Math.min(1, p.plantProgress + dt / plantTime);
        if (p.plantProgress >= 1) {
          p.hasPayload = false;
          p.plantProgress = 0;
          p.plants++;
          p.credits = Math.min(ECONOMY.MAX_CREDITS, p.credits + ECONOMY.PLANT_REWARD);
          this.plantedSite = inSite;
          this.phase = 'PLANTED';
          this.bombTimer = BOMB_DETONATION_SECONDS;
          this.plantTickAccum = 0;
          this.soundQueue.push({
            type: 'planted',
            x: BOMB_SITES[inSite].x,
            z: BOMB_SITES[inSite].z,
            text: `SITE ${inSite} BEACON PLANTED · 35s!`,
            color: '#34D399',
          });
          this.pushRadio(
            p.callsign,
            'attackers',
            `Laser Beacon planted at Site ${inSite}! Defend for 35 seconds!`
          );
        }
      } else {
        p.plantProgress = Math.max(0, p.plantProgress - dt * 1.6);
      }
    } else {
      p.plantProgress = 0;
    }

    // Defenders defusing
    if (p.team === 'defenders' && this.plantedSite && this.phase === 'PLANTED') {
      const s = BOMB_SITES[this.plantedSite];
      const dist = Math.hypot(p.x - s.x, p.z - s.z);
      if (dist <= s.radius && (p.inCanyonSkim || p.isAirbraking || !p.isHuman)) {
        const defuseTime = p.hasEodKit ? DEFUSE_EOD_SECONDS : DEFUSE_BASE_SECONDS;
        p.defuseProgress = Math.min(1, p.defuseProgress + dt / defuseTime);
        if (p.defuseProgress >= 1) {
          p.defuseProgress = 0;
          p.defuses++;
          p.credits = Math.min(ECONOMY.MAX_CREDITS, p.credits + ECONOMY.DEFUSE_REWARD);
          // Ninja Defuse check: defused while at least 1 attacker is still alive!
          const attackersAlive = this.pilots.filter((x) => x.team === 'attackers' && x.alive).length;
          if (p.id === this.controlledPilotId && attackersAlive > 0) {
            this.mastery = saveCanyonStrikeMastery({
              ...this.mastery,
              ninjaDefuses: this.mastery.ninjaDefuses + 1,
            });
          }
          this.soundQueue.push({
            type: 'defused',
            x: s.x,
            z: s.z,
            text: attackersAlive > 0 ? 'NINJA DEFUSE!' : 'BEACON DEFUSED!',
            color: '#38BDF8',
          });
          this.endRound(
            'defenders',
            attackersAlive > 0
              ? `Ninja Defuse by ${p.callsign} on Site ${this.plantedSite}!`
              : `Beacon Defused by ${p.callsign}!`,
            false
          );
        }
      } else {
        p.defuseProgress = Math.max(0, p.defuseProgress - dt * 1.4);
      }
    } else {
      p.defuseProgress = 0;
    }
  }

  private updateGroundUnits(dt: number): void {
    // Reset MANPADS reveals
    for (const p of this.pilots) {
      p.revealedByManpads = false;
    }

    for (const u of this.groundUnits) {
      if (!u.alive) continue;
      const site = BOMB_SITES[u.targetSite];
      const dx = site.x - u.x;
      const dz = site.z - u.z;
      const dist = Math.hypot(dx, dz);
      const speed = u.kind === 'tank' ? 5.2 : 4.1;
      if (dist > 8) {
        u.heading = dirToHeading(dx, dz);
        const next = resolveMesaCollision(u.x + (dx / dist) * speed * dt, u.z + (dz / dist) * speed * dt, 2.0);
        u.x = next.x;
        u.z = next.z;
      }

      // Napalm pool burns ground units!
      for (const nap of this.napalms) {
        if (Math.hypot(u.x - nap.x, u.z - nap.z) < nap.radius) {
          u.hp -= 18 * dt;
          if (u.hp <= 0) {
            u.alive = false;
            const owner = this.pilots.find((p) => p.id === nap.ownerId);
            if (owner && owner.team !== u.team && u.kind === 'tank') {
              owner.credits = Math.min(ECONOMY.MAX_CREDITS, owner.credits + ECONOMY.GROUND_ASSIST_REWARD);
            }
          }
        }
      }
      if (!u.alive) continue;

      // Ground skirmish combat at close range
      u.fireCooldown -= dt;
      if (u.fireCooldown <= 0) {
        const enemyGround = this.groundUnits.find(
          (e) => e.alive && e.team !== u.team && Math.hypot(e.x - u.x, e.z - u.z) < 28
        );
        if (enemyGround) {
          enemyGround.hp -= u.kind === 'tank' ? 14 : 5;
          if (enemyGround.hp <= 0) enemyGround.alive = false;
          u.fireCooldown = u.kind === 'tank' ? 1.5 : 0.9;
        }
      }
    }

    // Evaluate Perimeter Control & Ground MANPADS Laser Reveal on Sites A & B
    for (const siteId of ['A', 'B'] as const) {
      const s = BOMB_SITES[siteId];
      let att = 0;
      let def = 0;
      for (const u of this.groundUnits) {
        if (!u.alive) continue;
        if (Math.hypot(u.x - s.x, u.z - s.z) <= s.radius + 5) {
          const weight = u.kind === 'tank' ? 2 : 1;
          if (u.team === 'attackers') att += weight;
          else def += weight;
        }
      }
      if (att > 0 && def === 0) this.siteControl[siteId] = 'attackers';
      else if (def > 0 && att === 0) this.siteControl[siteId] = 'defenders';
      else if (att > 0 && def > 0) this.siteControl[siteId] = 'contested';
      else this.siteControl[siteId] = 'neutral';

      // Friendly soldiers holding a site activate MANPADS lasers revealing enemy jets within 42 units!
      const ownerTeam = this.siteControl[siteId];
      if (ownerTeam === 'attackers' || ownerTeam === 'defenders') {
        for (const p of this.pilots) {
          if (p.alive && p.team !== ownerTeam && Math.hypot(p.x - s.x, p.z - s.z) <= 44) {
            p.revealedByManpads = true;
            p.radarHidden = false;
          }
        }
      }
    }
  }

  private updateAreaEffects(dt: number): void {
    this.smokes = this.smokes.filter((s) => {
      s.remaining -= dt;
      return s.remaining > 0;
    });

    this.napalms = this.napalms.filter((n) => {
      n.remaining -= dt;
      // Burn low-altitude Canyon Skim pilots flying directly through Napalm!
      for (const p of this.pilots) {
        if (!p.alive || !p.inCanyonSkim || p.invulnTimer > 0) continue;
        if (Math.hypot(p.x - n.x, p.z - n.z) <= n.radius) {
          this.applyDamageToPilot(p, 22 * dt, n.ownerId, 'Napalm Mk-82', false);
        }
      }
      return n.remaining > 0;
    });

    this.salvageCrates = this.salvageCrates.filter((c) => {
      c.remaining -= dt;
      return c.remaining > 0;
    });
  }

  private updatePickupsAndPayload(): void {
    // Dropped Payload transfer/pickup
    if (this.droppedPayload && !this.plantedSite) {
      for (const p of this.pilots) {
        if (!p.alive || p.team !== 'attackers') continue;
        if (Math.hypot(p.x - this.droppedPayload.x, p.z - this.droppedPayload.z) <= 8.5) {
          p.hasPayload = true;
          this.droppedPayload = null;
          this.pushRadio(p.callsign, 'attackers', 'Recovered the Thermobaric Payload!');
          break;
        }
      }
    }

    // Salvage Blackbox Weapon Crates (e.g. save an enemy's $4,750 Twin Rail-Cannon!)
    this.salvageCrates = this.salvageCrates.filter((crate) => {
      for (const p of this.pilots) {
        if (!p.alive) continue;
        const curCost = STRIKE_WEAPONS[p.weapon].cost;
        const crateCost = STRIKE_WEAPONS[crate.weapon].cost;
        if (crateCost <= curCost) continue;
        if (Math.hypot(p.x - crate.x, p.z - crate.z) <= 8.5) {
          p.weapon = crate.weapon;
          this.soundQueue.push({
            type: 'buy',
            x: p.x,
            z: p.z,
            text: `SALVAGED ${STRIKE_WEAPONS[crate.weapon].name.toUpperCase()}!`,
            color: '#C084FC',
          });
          return false;
        }
      }
      return true;
    });
  }

  private updateProjectiles(dt: number): void {
    const kept: StrikeProjectile[] = [];
    for (const pr of this.projectiles) {
      pr.life += dt;
      if (pr.life >= pr.maxLife) continue;

      // AIM-9X Homing steering (broken by Barrel Roll or Chaff Smoke)
      if (pr.kind === 'aim9x' && pr.homingTargetId) {
        const target = this.pilots.find((p) => p.id === pr.homingTargetId && p.alive);
        if (
          target &&
          target.rollProgress < 0 &&
          !this.isPointInSmoke(target.x, target.z)
        ) {
          const dx = target.x - pr.x;
          const dz = target.z - pr.z;
          const dist = Math.hypot(dx, dz) || 1;
          const speed = Math.hypot(pr.vx, pr.vz) || 122;
          pr.vx += ((dx / dist) * speed - pr.vx) * Math.min(1, dt * 6.5);
          pr.vz += ((dz / dist) * speed - pr.vz) * Math.min(1, dt * 6.5);
        } else {
          pr.homingTargetId = null;
        }
      }

      if (pr.kind === 'napalm_bomb') {
        pr.vy -= 22 * dt;
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.z += pr.vz * dt;

      // Napalm Bomb ground impact
      if (pr.kind === 'napalm_bomb') {
        if (pr.y <= 0.5 || pr.life >= pr.maxLife - 0.05) {
          this.detonateNapalmBomb(pr);
          continue;
        }
        kept.push(pr);
        continue;
      }

      // Arena bounds & tall Sandstone Mesa Cover blocking!
      if (Math.abs(pr.x) > ARENA_HALF_SIZE || Math.abs(pr.z) > ARENA_HALF_SIZE) continue;
      if (pointHitsMesa(pr.x, pr.z, 0.2)) {
        this.spawnImpactSparks(pr.x, pr.y, pr.z, 0xfbbf24, 3);
        continue;
      }

      // Neutral Mid-Basin Fuel Depot destruction -> 12-second Thermal Smoke Plume!
      let hitDepot = false;
      for (const depot of NEUTRAL_DEPOTS) {
        if (!this.depotIntact[depot.id]) continue;
        if (Math.hypot(pr.x - depot.x, pr.z - depot.z) < 6.5) {
          this.triggerDepotThermalSmoke(depot.id, depot.x, depot.z, depot.label);
          hitDepot = true;
          break;
        }
      }
      if (hitDepot) continue;

      // Ground unit hits
      let hitGround = false;
      for (const u of this.groundUnits) {
        if (!u.alive || u.team === pr.team) continue;
        const rad = u.kind === 'tank' ? 4.2 : 2.5;
        if (Math.hypot(pr.x - u.x, pr.z - u.z) <= rad) {
          u.hp -= pr.damage * (pr.kind === 'ap' ? 1.5 : 1.0);
          this.spawnImpactSparks(u.x, 1.5, u.z, 0xf97316, 4);
          if (u.hp <= 0) {
            u.alive = false;
            const shooter = this.pilots.find((p) => p.id === pr.ownerId);
            if (shooter && u.kind === 'tank') {
              shooter.credits = Math.min(ECONOMY.MAX_CREDITS, shooter.credits + ECONOMY.GROUND_ASSIST_REWARD);
              this.soundQueue.push({
                type: 'callout',
                x: u.x,
                z: u.z,
                text: `TANK DESTROYED · +$${ECONOMY.GROUND_ASSIST_REWARD}`,
                color: '#F59E0B',
              });
            }
          }
          hitGround = true;
          break;
        }
      }
      if (hitGround) continue;

      // Pilot hits + 2.2x Deflection Lead-Shot / Rear-Nozzle Crits + Adrenaline Graze!
      let hitPilot = false;
      for (const target of this.pilots) {
        if (!target.alive || target.team === pr.team) continue;
        const dist = Math.hypot(pr.x - target.x, pr.z - target.z);

        // Hitbox check
        if (dist <= 3.1 && target.invulnTimer <= 0) {
          const pSpeed = Math.hypot(pr.vx, pr.vz) || 1;
          const pDirX = pr.vx / pSpeed;
          const pDirZ = pr.vz / pSpeed;
          const tDir = headingToDir(target.heading);
          const alignment = Math.abs(pDirX * tDir.dx + pDirZ * tDir.dz);
          const rearStrike = pDirX * tDir.dx + pDirZ * tDir.dz > 0.78;
          // Perpendicular Deflection Shot OR Direct Rear Nozzle Strike = 2.2x Critical!
          const isCrit = alignment < 0.36 || rearStrike;
          const dmg = pr.damage * (isCrit ? 2.2 : 1.0);
          const weaponLabel =
            pr.kind === 'rail'
              ? 'Twin Rail-Cannon'
              : pr.kind === 'aim9x'
                ? 'AIM-9X Sidewinder'
                : pr.kind === 'rocket'
                  ? 'Hydra Rockets'
                  : pr.kind === 'ap'
                    ? 'AP 30mm'
                    : 'GAU-8 30mm';
          this.applyDamageToPilot(target, dmg, pr.ownerId, weaponLabel, isCrit);
          hitPilot = true;
          break;
        }

        // Adrenaline Graze Economy (near-miss charges Flow & shaves Roll cooldown!)
        if (dist <= 6.2 && !pr.grazedBy.has(target.id)) {
          pr.grazedBy.add(target.id);
          target.flowCharge = Math.min(100, target.flowCharge + 14);
          target.rollCooldown = Math.max(0, target.rollCooldown - 0.65);
          if (target.id === this.controlledPilotId) {
            this.soundQueue.push({
              type: 'graze',
              x: target.x,
              z: target.z,
              text: 'ADRENALINE GRAZE · -0.6s ROLL',
              color: '#38BDF8',
            });
          }
        }
      }
      if (!hitPilot) {
        kept.push(pr);
      }
    }
    this.projectiles = kept;
  }

  private detonateNapalmBomb(pr: StrikeProjectile): void {
    this.napalms.push({
      id: `pool_${this.nextEventId++}`,
      ownerId: pr.ownerId,
      team: pr.team,
      x: pr.x,
      z: pr.z,
      radius: 12.0,
      remaining: NAPALM_POOL_DURATION,
      maxDuration: NAPALM_POOL_DURATION,
    });
    this.spawnImpactSparks(pr.x, 1.2, pr.z, 0xf97316, 14);

    // Check if bomb hit a neutral Mid-Basin Fuel Depot for a 12s Thermal Smoke Plume!
    for (const depot of NEUTRAL_DEPOTS) {
      if (this.depotIntact[depot.id] && Math.hypot(pr.x - depot.x, pr.z - depot.z) < 15) {
        this.triggerDepotThermalSmoke(depot.id, depot.x, depot.z, depot.label);
      }
    }
  }

  private triggerDepotThermalSmoke(depotId: string, x: number, z: number, label: string): void {
    this.depotIntact[depotId] = false;
    this.smokes.push({
      id: `thrm_${this.nextEventId++}`,
      x,
      z,
      radius: 23,
      remaining: THERMAL_SMOKE_DURATION,
      maxDuration: THERMAL_SMOKE_DURATION,
      kind: 'thermal_depot',
    });
    this.spawnImpactSparks(x, 2.5, z, 0xf97316, 18);
    this.soundQueue.push({
      type: 'depot_boom',
      x,
      z,
      text: `${label.toUpperCase()} · 12s THERMAL SMOKE!`,
      color: '#F59E0B',
    });
  }

  private applyDamageToPilot(
    target: StrikePilotState,
    amount: number,
    attackerId: string,
    weaponLabel: string,
    isCrit: boolean
  ): void {
    if (!target.alive) return;
    let remaining = amount;
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, remaining * (weaponLabel === 'AP 30mm' ? 0.5 : 0.72));
      target.shield = Math.max(0, target.shield - absorbed);
      remaining -= absorbed;
    }
    target.hp = Math.max(0, target.hp - remaining);
    this.spawnImpactSparks(target.x, target.y, target.z, isCrit ? 0xfef08a : 0xef4444, isCrit ? 10 : 5);

    if (isCrit) {
      this.soundQueue.push({
        type: 'crit',
        x: target.x,
        z: target.z,
        text: `DEFLECTION CRIT 2.2x · -${Math.round(amount)}`,
        color: '#FDE047',
      });
    } else if (attackerId === this.controlledPilotId || target.id === this.controlledPilotId) {
      this.soundQueue.push({ type: 'hit', x: target.x, z: target.z });
    }

    if (target.hp <= 0) {
      target.alive = false;
      target.deaths++;
      const killer = this.pilots.find((p) => p.id === attackerId);
      if (killer && killer.id !== target.id) {
        killer.kills++;
        killer.credits = Math.min(ECONOMY.MAX_CREDITS, killer.credits + ECONOMY.KILL_REWARD);

        // Track Weapon Mastery Stencils for local player!
        if (killer.id === this.controlledPilotId) {
          const patch: Partial<CanyonStrikeMastery> = {
            totalKills: this.mastery.totalKills + 1,
          };
          if (weaponLabel === 'Twin Rail-Cannon') {
            patch.railSnipes = this.mastery.railSnipes + 1;
          }
          if (killer.isAirbraking && isCrit) {
            patch.airbrakeOneBursts = this.mastery.airbrakeOneBursts + 1;
          }
          this.mastery = saveCanyonStrikeMastery({ ...this.mastery, ...patch });
        }
      }

      // Drop Payload if carrier died
      if (target.hasPayload) {
        target.hasPayload = false;
        this.droppedPayload = { x: target.x, z: target.z };
        this.pushRadio('AWACS', 'attackers', 'Thermobaric Payload dropped! Recover it!');
      }

      // Drop Salvageable Blackbox Weapon Crate for purchased weapons!
      if (target.weapon !== 'gau8_stock') {
        this.salvageCrates.push({
          id: `crate_${this.nextEventId++}`,
          x: target.x,
          z: target.z,
          weapon: target.weapon,
          remaining: SALVAGE_CRATE_DURATION,
        });
      }

      this.killFeed = [
        {
          id: this.nextEventId++,
          killerCallsign: killer ? killer.callsign : 'Canyon Hazard',
          killerTeam: killer ? killer.team : target.team,
          victimCallsign: target.callsign,
          victimTeam: target.team,
          weaponLabel,
          isCrit,
          timestamp: this.elapsedMatchSec,
        },
        ...this.killFeed,
      ].slice(0, 5);

      this.killcamFocusPilotId = killer?.id ?? this.controlledPilotId;
      this.killcamVictimPos = { x: target.x, z: target.z };
      this.spawnImpactSparks(target.x, target.y, target.z, 0xf97316, 18);
      this.soundQueue.push({ type: 'kill', x: target.x, z: target.z });
    }
  }

  private evaluateClutchAndElimination(): void {
    const attAlive = this.pilots.filter((p) => p.team === 'attackers' && p.alive);
    const defAlive = this.pilots.filter((p) => p.team === 'defenders' && p.alive);

    // Detect 1v2 or 1v3 clutch setup!
    if (!this.clutchCandidate) {
      if (attAlive.length === 1 && defAlive.length >= 2) {
        this.clutchCandidate = { pilotId: attAlive[0].id, team: 'attackers', againstCount: defAlive.length };
      } else if (defAlive.length === 1 && attAlive.length >= 2) {
        this.clutchCandidate = { pilotId: defAlive[0].id, team: 'defenders', againstCount: attAlive.length };
      }
    }

    if (attAlive.length === 0 && !this.plantedSite) {
      this.endRound('defenders', 'Strike Wing Eliminated', true);
    } else if (defAlive.length === 0) {
      this.endRound('attackers', 'Interceptor Wing Eliminated', true);
    }
  }

  private endRound(winner: StrikeTeam, reason: string, allowKillcam: boolean): void {
    if (this.phase === 'ROUND_END' || this.phase === 'KILLCAM' || this.phase === 'MATCH_END') return;

    if (winner === 'attackers') {
      this.attackersScore++;
      this.attackersLossStreak = 0;
      this.defendersLossStreak = Math.min(4, this.defendersLossStreak + 1);
    } else {
      this.defendersScore++;
      this.defendersLossStreak = 0;
      this.attackersLossStreak = Math.min(4, this.attackersLossStreak + 1);
    }

    // Credit distribution (Win $3,250; escalating Loss Bonus $1,400 -> $2,900)
    const loser: StrikeTeam = winner === 'attackers' ? 'defenders' : 'attackers';
    const lossStreak = loser === 'attackers' ? this.attackersLossStreak : this.defendersLossStreak;
    const lossReward = Math.min(
      ECONOMY.LOSS_BONUS_MAX,
      ECONOMY.LOSS_BONUS_BASE + Math.max(0, lossStreak - 1) * ECONOMY.LOSS_BONUS_STEP
    );

    for (const p of this.pilots) {
      const bonus = p.team === winner ? ECONOMY.ROUND_WIN_REWARD : lossReward;
      p.credits = Math.min(ECONOMY.MAX_CREDITS, p.credits + bonus);
    }

    if (winner === this.localPlayerTeam) {
      this.mastery = saveCanyonStrikeMastery({
        ...this.mastery,
        roundsWon: this.mastery.roundsWon + 1,
      });
    }

    // Check 1vX Clutch victory!
    if (this.clutchCandidate && this.clutchCandidate.team === winner) {
      const hero = this.pilots.find((p) => p.id === this.clutchCandidate?.pilotId && p.alive);
      if (hero) {
        const isAce = this.clutchCandidate.againstCount >= 3;
        this.clutchBanner = {
          pilotCallsign: hero.callsign,
          team: hero.team,
          ratioLabel: isAce ? '1v3 ACE CLUTCH' : `1v${this.clutchCandidate.againstCount} CLUTCH`,
          isAce,
        };
        this.soundQueue.push({ type: 'clutch' });
        if (hero.id === this.controlledPilotId) {
          this.mastery = saveCanyonStrikeMastery({
            ...this.mastery,
            clutchesWon: this.mastery.clutchesWon + 1,
          });
        }
      }
    }

    const localReward = winner === this.localPlayerTeam ? ECONOMY.ROUND_WIN_REWARD : lossReward;
    this.pendingRoundWinner = { winner, reason, rewardCredits: localReward };

    // Trigger 3.8s Slow-Motion Final Killcam Replay when decisive kill occurred!
    if (allowKillcam && this.killcamBuffer.length >= 18) {
      this.phase = 'KILLCAM';
      this.phaseTimer = 3.8;
      this.killcamPlaybackIndex = Math.max(0, this.killcamBuffer.length - 48);
    } else {
      this.finishRoundAfterKillcam();
    }
  }

  private finishRoundAfterKillcam(): void {
    this.phase = 'ROUND_END';
    this.phaseTimer = 3.0;
    this.roundEndBanner = this.pendingRoundWinner;
  }

  private finishMatch(): void {
    this.phase = 'MATCH_END';
    this.matchWinner = this.attackersScore >= this.roundsToWin ? 'attackers' : 'defenders';
    this.mastery = saveCanyonStrikeMastery({
      ...this.mastery,
      matchesPlayed: this.mastery.matchesPlayed + 1,
      matchesWon: this.mastery.matchesWon + (this.matchWinner === this.localPlayerTeam ? 1 : 0),
    });
  }

  private recordHistorySnapshots(dt: number): void {
    // 500ms Lag-Compensated Hitbox History Ring Buffer
    const posMap = new Map<string, { x: number; y: number; z: number }>();
    for (const p of this.pilots) {
      if (p.alive) posMap.set(p.id, { x: p.x, y: p.y, z: p.z });
    }
    this.hitboxHistory.push({ timeSec: this.elapsedMatchSec, positions: posMap });
    while (this.hitboxHistory.length > 0 && this.elapsedMatchSec - this.hitboxHistory[0].timeSec > 0.55) {
      this.hitboxHistory.shift();
    }

    // 30Hz 4-second Killcam Replay Buffer
    this.killcamRecordAccum += dt;
    if (this.killcamRecordAccum >= 1 / 30) {
      this.killcamRecordAccum = 0;
      this.killcamBuffer.push({
        pilots: this.pilots.map((p) => ({
          id: p.id,
          team: p.team,
          alive: p.alive,
          x: p.x,
          y: p.y,
          z: p.z,
          heading: p.heading,
          bankAngle: p.bankAngle,
        })),
        focusPilotId: this.killcamFocusPilotId,
        victimX: this.killcamVictimPos.x,
        victimZ: this.killcamVictimPos.z,
      });
      if (this.killcamBuffer.length > 120) {
        this.killcamBuffer.shift();
      }
    }
  }

  public getCurrentKillcamFrame(): StrikeKillcamFrame | null {
    if (this.phase !== 'KILLCAM' || this.killcamBuffer.length === 0) return null;
    const idx = Math.min(this.killcamBuffer.length - 1, Math.floor(this.killcamPlaybackIndex));
    return this.killcamBuffer[idx] ?? null;
  }

  private isPointInSmoke(x: number, z: number): boolean {
    for (const s of this.smokes) {
      if (Math.hypot(x - s.x, z - s.z) <= s.radius) return true;
    }
    return false;
  }

  private isSegmentInSmoke(x1: number, z1: number, x2: number, z2: number): boolean {
    if (this.smokes.length === 0) return false;
    for (let i = 1; i <= 5; i++) {
      const t = i / 6;
      if (this.isPointInSmoke(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t)) return true;
    }
    return false;
  }

  private spawnImpactSparks(x: number, y: number, z: number, color: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 12;
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(a) * spd,
        vy: 1.5 + Math.random() * 6,
        vz: Math.sin(a) * spd,
        size: 0.4 + Math.random() * 0.45,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
        color,
      });
    }
  }

  private updateParticles(dt: number): void {
    this.particles = this.particles.filter((pt) => {
      pt.life += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      pt.vy -= 9 * dt;
      return pt.life < pt.maxLife;
    });
    if (this.particles.length > 260) {
      this.particles = this.particles.slice(-260);
    }
  }

  private pushRadio(sender: string, team: StrikeTeam, text: string): void {
    this.radioFeed = [
      {
        id: this.nextEventId++,
        sender,
        team,
        text,
        timestamp: this.elapsedMatchSec,
      },
      ...this.radioFeed,
    ].slice(0, 4);
  }
}
