'use client';

import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { FileText, RotateCcw, Trophy } from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BriefingScreen, HangarDrawerTab, HangarMode } from './components/BriefingScreen';
import { CanyonStrikeBuyModal } from './components/CanyonStrikeBuyModal';
import { CanyonStrikeHud } from './components/CanyonStrikeHud';
import { DebriefScreen } from './components/DebriefScreen';
import { PauseModal } from './components/PauseModal';
import { SkyDuelHud } from './components/SkyDuelHud';
import { TacticalHud } from './components/TacticalHud';
import { TouchControlsOverlay } from './components/TouchControlsOverlay';
import {
  UnifiedAarModal,
  UnifiedPhaseRibbon,
  UnifiedTransitionCard,
} from './components/UnifiedOpHud';
import { UpgradeDraftModal } from './components/UpgradeDraftModal';
import { auth, googleProvider } from './firebase';
import { SoundEngine } from './game/audio';
import { loadCanyonStrikeMastery } from './game/canyonStrike/arenaConfig';
import { CanyonStrike3DEngine } from './game/canyonStrike/CanyonStrike3DEngine';
import {
  CanyonStrikeHudSnapshot,
  CanyonStrikeMastery,
  RadioCommandId,
  StrikeTeam,
} from './game/canyonStrike/types';
import { SkyDuel3DEngine } from './game/skyDuel/SkyDuel3DEngine';
import {
  loadSkyDuelBestSplashes,
  SkyDuelEncounter,
  SkyDuelHudSnapshot,
} from './game/skyDuel/types';
import {
  computeUnifiedRank,
  computeWarChestCredits,
  createInitialUnifiedOpState,
  loadUnifiedBest,
  saveUnifiedBest,
  UNIFIED_BREACH_BUNKER_TARGET,
  UNIFIED_STRIKE_ROUNDS_TO_WIN,
  UnifiedBestRecord,
  UnifiedOpState,
} from './game/unifiedOp';
import { Warthog3DEngine } from './game/engine3d';
import { startVerifiedSortieSession } from './game/goClient';
import {
  applySortieToProgression,
  loadLocalProgression,
  mergeProgressionStates,
  saveLocalProgression,
} from './game/progression';
import {
  computeGlobalStanding,
  deriveDefaultCallsign,
  fetchGlobalLeaderboard,
  fetchPilotProfile,
  GlobalStanding,
  LeaderboardEntry,
  PilotProfileData,
  savePilotProgressionToCloud,
  submitSortieScore,
  updatePilotCallsignEverywhere,
} from './game/ranking';
import {
  getHighScore,
  getMutedPreference,
  loadDailyState,
  loadGameSettings,
  recordDailyAttempt,
  saveGameSettings,
  saveMutedPreference,
} from './game/storage';
import {
  BATTLEFIELD_CONFIG,
  CosmeticCoatingId,
  CosmeticPlumeId,
  CosmeticTrailId,
  DailyState,
  GameMode,
  GameSettings,
  GameState,
  HudSnapshot,
  OverdriveChoiceKind,
  ProgressionState,
  RunUpgradeId,
  RunUpgradeOption,
  ScoreBreakdown,
  ValidationStatus,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  enemiesRemaining: 0,
  tanksRemaining: 0,
  bunkersRemaining: 0,
  bunkersDestroyed: 0,
  friendliesAlive: 0,
  friendlyFireCount: 0,
  bulletsFired: 0,
  elapsedSeconds: 0,
  enemiesKilled: 0,
  tanksDestroyed: 0,
  enemyByFriendly: 0,
  grazeCount: 0,
  combo: 0,
  comboTimer: 0,
  comboInGraceTail: false,
  comboMultiplier: 1.0,
  comboTitle: '',
  nextComboThreshold: 5,
  comboProgressToNext: 0,
  cannonHeat: 0,
  cannonOverheated: false,
  canyonSkimActive: false,
  baseMultiplier: 1.0,
  flowCharge: 0,
  feverActive: false,
  feverRemaining: 0,
  feverDuration: 6.0,
  overdriveChoiceActive: false,
  overdriveChoiceTimer: 0,
  activeOverdriveKind: null,
  activeOverdriveTimer: 0,
  focusActive: false,
  weaponsJamTimer: 0,
  bombsReady: 3,
  maxBombs: 3,
  bombReloadProgress: 1,
  ccipLocked: false,
  ccipFriendlyDanger: false,
  weaponMutation: null,
  mutationTimer: 0,
  mutationDuration: 8.0,
  airspeedKnots: 285,
  altitudeFt: 520,
  throttleMode: 'CRUISE',
  evadeReady: true,
  evadeProgress: 1,
  liveScore: 0,
  highScore: 0,
  ghostPaceDelta: null,
  currentSector: 1,
  totalSectors: BATTLEFIELD_CONFIG.TOTAL_SECTORS,
  sectorProgress: 0,
  distanceMeters: 0,
  bestEndlessDistance: 0,
  bestEndlessSector: 0,
  friendlyFireFlash: 0,
  aircraftHp: 100,
  aircraftMaxHp: 100,
  hullChangedRecently: false,
  flowChangedRecently: false,
  aircraftScreenPos: null,
  ccipScreenPos: null,
  holdFireScreenPos: null,
  holdFireReason: null,
  edgeChevrons: [],
  callouts: [],
  sectorObjective: {
    sector: 1,
    primaryLabel: 'Destroy Command Bunker',
    primaryDone: false,
    primaryCurrent: 0,
    primaryTarget: 1,
    secondary1Label: 'Destroy 2+ Tanks (0/2)',
    secondary1Done: false,
    secondary2Label: 'Keep 6+ Allies Alive (0)',
    secondary2Done: false,
    skillLabel: '10-Hit Combo (0/10)',
    skillDone: false,
    gateHolding: false,
    isBossSector: false,
    bossName: null,
    bossHp: 0,
    bossMaxHp: 0,
  },
  sectorBanner: null,
  subtitleCue: null,
  activeDirectives: [],
  gameMode: 'sortie',
  encounterPatternTitle: '',
  shieldTimer: 0,
  overdriveTimer: 0,
  selectedUpgrades: [],
  perfTelemetry: null,
  qualityAutoDowngraded: false,
  isDailySortie: false,
};

export default function App() {
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [gameMode, setGameMode] = useState<GameMode>('sortie');
  const [muted, setMuted] = useState<boolean>(() => getMutedPreference());
  const [settings, setSettings] = useState<GameSettings>(() => loadGameSettings());
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [highScore, setHighScore] = useState<number>(() => getHighScore('sortie'));
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [upgradeDraft, setUpgradeDraft] = useState<{
    sectorCleared: number;
    options: RunUpgradeOption[];
  } | null>(null);
  const [debrief, setDebrief] = useState<ScoreBreakdown | null>(null);
  const [showFullDebrief, setShowFullDebrief] = useState(false);
  const [hangarInitialDrawer, setHangarInitialDrawer] = useState<HangarDrawerTab>(null);
  const [contextLost, setContextLost] = useState(false);

  // Meta-Progression, 3-Slot Directives, Cosmetics & Daily Sortie State
  const [progression, setProgression] = useState<ProgressionState>(() => loadLocalProgression());
  const [dailyState, setDailyState] = useState<DailyState>(() => loadDailyState());

  // Firebase Auth & Global Leaderboard State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [callsign, setCallsign] = useState<string>(() => deriveDefaultCallsign(null));
  const [profile, setProfile] = useState<PilotProfileData | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [standing, setStanding] = useState<GlobalStanding | null>(null);
  const [validationStatus, setValidationStatus] = useState<ValidationStatus | null>(null);
  const [submittingRank, setSubmittingRank] = useState(false);
  const [rankError, setRankError] = useState<string | null>(null);

  // Canyon Strike 3v3 Tactical Mode State
  const [hangarMode, setHangarMode] = useState<HangarMode>('unified');
  const [strikeActive, setStrikeActive] = useState(false);
  const [strikePaused, setStrikePaused] = useState(false);
  const [strikeTeam, setStrikeTeam] = useState<StrikeTeam>('attackers');
  const [strikeRoomCode, setStrikeRoomCode] = useState('');
  const [strikeHud, setStrikeHud] = useState<CanyonStrikeHudSnapshot | null>(null);
  const [strikeBuyOpen, setStrikeBuyOpen] = useState(false);
  const [strikeMastery, setStrikeMastery] = useState<CanyonStrikeMastery>(() =>
    loadCanyonStrikeMastery()
  );

  // Sky Duel 3D + Airborne Fortress Boss Mode State
  const [skyActive, setSkyActive] = useState(false);
  const [skyPaused, setSkyPaused] = useState(false);
  const [skyEncounter, setSkyEncounter] = useState<SkyDuelEncounter>('dogfight');
  const [skyHud, setSkyHud] = useState<SkyDuelHudSnapshot | null>(null);
  const [skyBestSplashes, setSkyBestSplashes] = useState<number>(() => loadSkyDuelBestSplashes());

  // Unified Operation Obsidian (4-Phase Combined Campaign) State
  const [unifiedOp, setUnifiedOp] = useState<UnifiedOpState | null>(null);
  const [unifiedBest, setUnifiedBest] = useState<UnifiedBestRecord>(() => loadUnifiedBest());
  const unifiedOpRef = useRef<UnifiedOpState | null>(null);
  const unifiedPhaseLockRef = useRef<string | null>(null);
  unifiedOpRef.current = unifiedOp;

  const webglMountRef = useRef<HTMLDivElement | null>(null);
  const strikeMountRef = useRef<HTMLDivElement | null>(null);
  const strikeEngineRef = useRef<CanyonStrike3DEngine | null>(null);
  const skyMountRef = useRef<HTMLDivElement | null>(null);
  const skyEngineRef = useRef<SkyDuel3DEngine | null>(null);
  const strikeEventSourceRef = useRef<EventSource | null>(null);
  const strikeClientIdRef = useRef<string>(
    `pilot_${Math.random().toString(36).slice(2, 10)}`
  );
  const soundRef = useRef<SoundEngine | null>(null);
  const engineRef = useRef<Warthog3DEngine | null>(null);
  const userRef = useRef<User | null>(null);
  const callsignRef = useRef<string>(callsign);
  const modeRef = useRef<GameMode>(gameMode);
  const leaderboardRef = useRef<LeaderboardEntry[]>([]);
  const progressionRef = useRef<ProgressionState>(progression);
  const profileRef = useRef<PilotProfileData | null>(profile);
  const settingsRef = useRef<GameSettings>(settings);

  userRef.current = user;
  callsignRef.current = callsign;
  modeRef.current = gameMode;
  leaderboardRef.current = leaderboard;
  progressionRef.current = progression;
  profileRef.current = profile;
  settingsRef.current = settings;

  if (!soundRef.current) {
    soundRef.current = new SoundEngine(muted);
  }

  const refreshLeaderboard = useCallback(async (targetMode: GameMode) => {
    setLeaderboardLoading(true);
    setLeaderboardError(null);
    try {
      const rows = await fetchGlobalLeaderboard(targetMode, 50);
      setLeaderboard(rows);
    } catch {
      setLeaderboardError('Unable to reach global rankings right now.');
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  // Listen to Firebase Auth state changes & merge cloud progression/cosmetics
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        const derived = deriveDefaultCallsign(nextUser);
        setCallsign(derived);
        try {
          const loadedProfile = await fetchPilotProfile(nextUser);
          if (loadedProfile) {
            setProfile(loadedProfile);
            setCallsign(loadedProfile.callsign);
            if (loadedProfile.progression) {
              const merged = mergeProgressionStates(
                progressionRef.current,
                loadedProfile.progression
              );
              setProgression(merged);
              saveLocalProgression(merged);
            }
          }
        } catch {
          // Non-fatal on first profile fetch
        }
      } else {
        setProfile(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    setHighScore(getHighScore(gameMode));
    if (authReady) {
      void refreshLeaderboard(gameMode);
    }
  }, [gameMode, authReady, refreshLeaderboard]);

  // Detect coarse pointer / touch capability for auto touch controls
  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)');
    const compute = () =>
      setIsTouchDevice(mq.matches || navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
    compute();
    mq.addEventListener('change', compute);
    return () => mq.removeEventListener('change', compute);
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveGameSettings(next);
      engineRef.current?.applySettings(next);
      strikeEngineRef.current?.applySettings(next);
      skyEngineRef.current?.applySettings(next);
      return next;
    });
  }, []);

  const persistProgression = useCallback((next: ProgressionState) => {
    setProgression(next);
    saveLocalProgression(next);
    engineRef.current?.setCosmeticLoadout(next.equippedCosmetics);
    if (userRef.current) {
      void savePilotProgressionToCloud(userRef.current, callsignRef.current, next);
    }
  }, []);

  const handleEquipCoating = useCallback(
    (id: CosmeticCoatingId) => {
      const cur = progressionRef.current;
      if (!cur.unlockedCoatings.includes(id)) return;
      persistProgression({
        ...cur,
        equippedCosmetics: { ...cur.equippedCosmetics, coating: id },
      });
    },
    [persistProgression]
  );

  const handleEquipPlume = useCallback(
    (id: CosmeticPlumeId) => {
      const cur = progressionRef.current;
      if (!cur.unlockedPlumes.includes(id)) return;
      persistProgression({
        ...cur,
        equippedCosmetics: { ...cur.equippedCosmetics, plume: id },
      });
    },
    [persistProgression]
  );

  const handleEquipTrail = useCallback(
    (id: CosmeticTrailId) => {
      const cur = progressionRef.current;
      if (!cur.unlockedTrails.includes(id)) return;
      persistProgression({
        ...cur,
        equippedCosmetics: { ...cur.equippedCosmetics, trail: id },
      });
    },
    [persistProgression]
  );

  const computeNextRival = useCallback(
    (targetMode: GameMode) => {
      const pb = getHighScore(targetMode);
      const rows = leaderboardRef.current;
      if (!rows.length) return null;
      const above = rows
        .filter((r) => r.score > pb && r.uid !== userRef.current?.uid)
        .sort((a, b) => a.score - b.score);
      if (above.length > 0) {
        return { callsign: above[0].callsign, score: above[0].score };
      }
      const top = rows[0];
      return top && top.uid !== userRef.current?.uid
        ? { callsign: top.callsign, score: top.score }
        : null;
    },
    []
  );

  const syncPostGameStanding = useCallback(
    async (
      breakdown: ScoreBreakdown,
      mode: GameMode,
      activeUser: User | null,
      updatedProgression: ProgressionState
    ) => {
      setSubmittingRank(true);
      setRankError(null);
      setValidationStatus(null);
      try {
        if (activeUser) {
          const {
            standing: nextStanding,
            profile: nextProfile,
            validationStatus: nextStatus,
          } = await submitSortieScore(
            activeUser,
            callsignRef.current,
            mode,
            breakdown,
            updatedProgression
          );
          setStanding(nextStanding);
          setProfile(nextProfile);
          setValidationStatus(nextStatus);
          void refreshLeaderboard(mode);
        } else {
          const estimate = await computeGlobalStanding(
            mode,
            breakdown.finalScore,
            false,
            leaderboardRef.current
          );
          setStanding(estimate);
        }
      } catch {
        setRankError('Could not update global ranking right now.');
      } finally {
        setSubmittingRank(false);
      }
    },
    [refreshLeaderboard]
  );

  const finalizeUnifiedOp = useCallback((nextOp: UnifiedOpState) => {
    const rank = computeUnifiedRank(nextOp);
    const { record, isNewBest } = saveUnifiedBest(nextOp.totalScore, rank, nextOp.victory);
    setUnifiedBest(record);
    setUnifiedOp({
      ...nextOp,
      rank,
      isNewBest,
      transition: null,
      gameOver: true,
    });
  }, []);

  const ensureEngine = useCallback(() => {
    if (!webglMountRef.current || !soundRef.current) return null;
    if (!engineRef.current) {
      engineRef.current = new Warthog3DEngine(webglMountRef.current, soundRef.current, {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
          // Unified Operation Phase I (Canyon Breach) -> Phase II (Site Alpha Blitz)
          const op = unifiedOpRef.current;
          if (
            op?.active &&
            op.phase === 'breach' &&
            !op.transition &&
            !op.gameOver &&
            unifiedPhaseLockRef.current !== 'breach' &&
            (snapshot.bunkersDestroyed >= UNIFIED_BREACH_BUNKER_TARGET ||
              snapshot.currentSector >= 2)
          ) {
            unifiedPhaseLockRef.current = 'breach';
            engineRef.current?.stop();
            const credits = computeWarChestCredits(
              snapshot.bunkersDestroyed,
              snapshot.tanksDestroyed,
              snapshot.enemiesKilled,
              snapshot.friendliesAlive
            );
            const scoreEarned = Math.max(0, Math.round(snapshot.liveScore));
            setUnifiedOp({
              ...op,
              phase: 'strike',
              totalScore: op.totalScore + scoreEarned,
              warChestCredits: credits,
              bunkersDestroyed: snapshot.bunkersDestroyed,
              tanksDestroyed: snapshot.tanksDestroyed,
              phaseResults: [
                ...op.phaseResults,
                {
                  phase: 'breach',
                  title: 'Canyon Breach',
                  scoreEarned,
                  won: true,
                  summary: `${snapshot.bunkersDestroyed} bunkers · ${snapshot.tanksDestroyed} tanks · ${snapshot.friendliesAlive} allies safe`,
                },
              ],
              transition: {
                fromPhase: 'breach',
                toPhase: 'strike',
                headline: 'CORRIDOR BREACHED',
                dispatch:
                  'War Chest transferred to Strike Wing. Arm up, seize Sites A & B, and secure launch clearance!',
                rewardLines: [
                  `$${credits.toLocaleString()} War Chest Credits`,
                  `+${scoreEarned.toLocaleString()} Op Score banked`,
                ],
                countdownSec: 4.5,
              },
            });
          }
        },
        onUpgradeDraft: (sectorCleared, options) => {
          const op = unifiedOpRef.current;
          if (op?.active && op.phase === 'breach') {
            return;
          }
          setUpgradeDraft({ sectorCleared, options });
          setGameState('UPGRADE_SELECTION');
        },
        onGameOver: (rawBreakdown) => {
          // If inside Unified Operation Phase I, conclude or advance cleanly instead of standalone debrief
          const op = unifiedOpRef.current;
          if (op?.active && op.phase === 'breach' && !op.gameOver) {
            if (unifiedPhaseLockRef.current === 'breach') return;
            unifiedPhaseLockRef.current = 'breach';
            const scoreEarned = Math.max(0, Math.round(rawBreakdown.finalScore));
            if (rawBreakdown.outcome === 'MISSION_COMPLETE') {
              const credits = computeWarChestCredits(
                rawBreakdown.bunkersDestroyed,
                rawBreakdown.tanksDestroyed,
                rawBreakdown.enemiesKilled,
                rawBreakdown.survivingFriendlies
              );
              setUnifiedOp({
                ...op,
                phase: 'strike',
                totalScore: op.totalScore + scoreEarned,
                warChestCredits: credits,
                bunkersDestroyed: rawBreakdown.bunkersDestroyed,
                tanksDestroyed: rawBreakdown.tanksDestroyed,
                phaseResults: [
                  ...op.phaseResults,
                  {
                    phase: 'breach',
                    title: 'Canyon Breach',
                    scoreEarned,
                    won: true,
                    summary: `${rawBreakdown.bunkersDestroyed} bunkers · ${rawBreakdown.tanksDestroyed} tanks cleared`,
                  },
                ],
                transition: {
                  fromPhase: 'breach',
                  toPhase: 'strike',
                  headline: 'CORRIDOR BREACHED',
                  dispatch: 'War Chest transferred to Strike Wing. Take Sites A & B!',
                  rewardLines: [`$${credits.toLocaleString()} War Chest Credits`],
                  countdownSec: 4.0,
                },
              });
            } else {
              finalizeUnifiedOp({
                ...op,
                totalScore: op.totalScore + scoreEarned,
                victory: false,
                phaseResults: [
                  ...op.phaseResults,
                  {
                    phase: 'breach',
                    title: 'Canyon Breach',
                    scoreEarned,
                    won: false,
                    summary: rawBreakdown.deathCause ?? 'Aircraft lost in canyon corridor',
                  },
                ],
              });
            }
            return;
          }

          const bestCareerScore = Math.max(
            profileRef.current?.bestScore ?? 0,
            rawBreakdown.highScore,
            rawBreakdown.finalScore
          );
          const progResult = applySortieToProgression(
            progressionRef.current,
            rawBreakdown,
            modeRef.current,
            bestCareerScore
          );
          const enriched: ScoreBreakdown = {
            ...rawBreakdown,
            newlyCompletedDirectives: progResult.newlyCompletedDirectives,
            newlyUnlockedCosmetics: progResult.newlyUnlockedCosmetics,
            directiveSetCompletedThisRun: progResult.setCompleted,
          };
          setProgression(progResult.next);
          saveLocalProgression(progResult.next);
          if (enriched.isDailySortie) {
            setDailyState(recordDailyAttempt(enriched.finalScore));
          }
          setUpgradeDraft(null);
          setDebrief(enriched);
          setHighScore(enriched.highScore);
          setStanding(null);
          // Instant 0-Second Re-Launch fast path on defeat; full celebratory Debrief on Victory!
          setShowFullDebrief(enriched.outcome === 'MISSION_COMPLETE');
          setGameState('GAME_OVER');
          void syncPostGameStanding(
            enriched,
            modeRef.current,
            userRef.current,
            progResult.next
          );
        },
        onContextLost: (lost) => {
          setContextLost(lost);
        },
      });
    }
    return engineRef.current;
  }, [syncPostGameStanding]);

  useEffect(() => {
    return () => {
      engineRef.current?.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleSignIn = useCallback(async (): Promise<User | null> => {
    setSigningIn(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      return result.user;
    } catch {
      return null;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const handleSignInAndSubmit = useCallback(async () => {
    const signedUser = await handleSignIn();
    if (signedUser && debrief) {
      await syncPostGameStanding(debrief, gameMode, signedUser, progressionRef.current);
    }
  }, [debrief, gameMode, handleSignIn, syncPostGameStanding]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
      setProfile(null);
    } catch {
      // Ignore sign-out errors
    }
  }, []);

  const handleSaveCallsign = useCallback(
    async (nextCallsign: string) => {
      if (!user) return;
      const saved = await updatePilotCallsignEverywhere(user, nextCallsign);
      setCallsign(saved);
      setProfile((prev) => (prev ? { ...prev, callsign: saved } : prev));
      void refreshLeaderboard(gameMode);
    },
    [gameMode, refreshLeaderboard, user]
  );

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundRef.current?.setMuted(next);
      strikeEngineRef.current?.setMuted(next);
      skyEngineRef.current?.setMuted(next);
      saveMutedPreference(next);
      return next;
    });
  }, []);

  const handleHangarModeChange = useCallback((next: HangarMode) => {
    setHangarMode(next);
    if (next === 'sortie' || next === 'endless') {
      setGameMode(next);
    }
  }, []);

  const disconnectStrikeRoom = useCallback((code: string) => {
    if (strikeEventSourceRef.current) {
      strikeEventSourceRef.current.close();
      strikeEventSourceRef.current = null;
    }
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (clean.length >= 4) {
      void fetch('/api/strike/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'leave',
          roomCode: clean,
          clientId: strikeClientIdRef.current,
        }),
      }).catch(() => {});
    }
  }, []);

  const handleExitCanyonStrike = useCallback(() => {
    disconnectStrikeRoom(strikeRoomCode);
    strikeEngineRef.current?.destroy();
    strikeEngineRef.current = null;
    setStrikeActive(false);
    setStrikePaused(false);
    setStrikeBuyOpen(false);
    setStrikeHud(null);
    setStrikeMastery(loadCanyonStrikeMastery());
    setGameState('TITLE_MENU');
  }, [disconnectStrikeRoom, strikeRoomCode]);

  const handleExitSkyDuel = useCallback(() => {
    skyEngineRef.current?.destroy();
    skyEngineRef.current = null;
    setSkyActive(false);
    setSkyPaused(false);
    setSkyHud(null);
    setSkyBestSplashes(loadSkyDuelBestSplashes());
    setGameState('TITLE_MENU');
  }, []);

  const handleAbortUnifiedOp = useCallback(() => {
    unifiedPhaseLockRef.current = null;
    engineRef.current?.stop();
    disconnectStrikeRoom(strikeRoomCode);
    strikeEngineRef.current?.destroy();
    strikeEngineRef.current = null;
    skyEngineRef.current?.destroy();
    skyEngineRef.current = null;
    setStrikeActive(false);
    setStrikePaused(false);
    setStrikeBuyOpen(false);
    setStrikeHud(null);
    setSkyActive(false);
    setSkyPaused(false);
    setSkyHud(null);
    setUnifiedOp(null);
    setGameState('TITLE_MENU');
  }, [disconnectStrikeRoom, strikeRoomCode]);

  const handleDeployUnifiedNextPhase = useCallback(() => {
    const op = unifiedOpRef.current;
    if (!op?.transition) return;
    const target = op.transition.toPhase;
    setUnifiedOp({ ...op, transition: null });
    if (target === 'strike') {
      setStrikePaused(false);
      setStrikeBuyOpen(false);
      setStrikeActive(true);
    } else if (target === 'intercept') {
      setStrikeActive(false);
      setStrikePaused(false);
      setStrikeBuyOpen(false);
      setStrikeHud(null);
      setSkyEncounter('dogfight');
      setSkyPaused(false);
      setSkyActive(true);
    }
  }, []);

  // Auto-countdown for Unified Op Theater Transition Card
  useEffect(() => {
    if (!unifiedOp?.transition) return;
    const id = window.setInterval(() => {
      const cur = unifiedOpRef.current;
      if (!cur?.transition) return;
      const nextSec = cur.transition.countdownSec - 0.25;
      if (nextSec <= 0) {
        handleDeployUnifiedNextPhase();
      } else {
        setUnifiedOp({
          ...cur,
          transition: { ...cur.transition, countdownSec: nextSec },
        });
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [unifiedOp?.transition?.toPhase, handleDeployUnifiedNextPhase]);

  // Mount & manage Sky Duel 3D + Airborne Fortress Boss Engine
  useEffect(() => {
    if (!skyActive || !skyMountRef.current) return;
    if (!soundRef.current) {
      soundRef.current = new SoundEngine(muted);
    }

    const opAtMount = unifiedOpRef.current;
    const isUnified = Boolean(opAtMount?.active && !opAtMount.gameOver);
    const campaignBonus = isUnified
      ? {
          bonusMissiles: opAtMount?.bonusMissiles ?? 0,
          bonusFlares: opAtMount?.bonusFlares ?? 0,
          bonusHp: opAtMount?.bonusHp ?? 0,
          bonusScore: opAtMount?.totalScore ?? 0,
        }
      : undefined;

    const engine = new SkyDuel3DEngine(
      skyMountRef.current,
      {
        onHudUpdate: (snap) => {
          setSkyHud(snap);
          const op = unifiedOpRef.current;
          if (op?.active && !op.gameOver && snap.gameOver && unifiedPhaseLockRef.current !== 'fortress') {
            unifiedPhaseLockRef.current = 'fortress';
            const skyScoreEarned = Math.max(0, snap.score - op.totalScore);
            finalizeUnifiedOp({
              ...op,
              totalScore: Math.max(op.totalScore, snap.score),
              totalSplashes: snap.splashes,
              victory: snap.victory,
              phaseResults: [
                ...op.phaseResults,
                ...(op.phaseResults.some((r) => r.phase === 'intercept')
                  ? []
                  : [
                      {
                        phase: 'intercept' as const,
                        title: 'Coastal Intercept',
                        scoreEarned: Math.round(skyScoreEarned * 0.35),
                        won: snap.fortressActive || snap.victory || snap.wave >= 2,
                        summary: `${snap.splashes} total splashes`,
                      },
                    ]),
                {
                  phase: 'fortress',
                  title: 'OBSIDIAN-7',
                  scoreEarned: Math.round(skyScoreEarned * 0.65),
                  won: snap.victory,
                  summary: snap.victory
                    ? 'Airborne Fortress neutralized'
                    : 'Shot down over archipelago',
                },
              ],
            });
          }
        },
        onFortressEngaged: () => {
          const op = unifiedOpRef.current;
          if (op?.active && op.phase === 'intercept' && !op.gameOver) {
            setUnifiedOp({
              ...op,
              phase: 'fortress',
              phaseResults: [
                ...op.phaseResults,
                {
                  phase: 'intercept',
                  title: 'Coastal Intercept',
                  scoreEarned: 2200,
                  won: true,
                  summary: 'Escort wave cleared — OBSIDIAN-7 engaged',
                },
              ],
            });
          }
        },
        onPauseToggle: () => {
          setSkyPaused((prev) => {
            const next = !prev;
            skyEngineRef.current?.setPaused(next);
            return next;
          });
        },
      },
      soundRef.current,
      isUnified ? 'dogfight' : skyEncounter,
      settingsRef.current,
      campaignBonus
    );
    skyEngineRef.current = engine;

    return () => {
      engine.destroy();
      if (skyEngineRef.current === engine) {
        skyEngineRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skyActive]);

  const handleStrikeRadioBroadcast = useCallback(
    (cmd: RadioCommandId) => {
      const clean = strikeRoomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      if (clean.length < 4) return;
      void fetch('/api/strike/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'radio',
          roomCode: clean,
          clientId: strikeClientIdRef.current,
          radioCommand: cmd,
        }),
      }).catch(() => {});
    },
    [strikeRoomCode]
  );

  // Mount & manage Canyon Strike 3v3 3D Engine + optional real-time SSE Squad Room
  useEffect(() => {
    if (!strikeActive || !strikeMountRef.current) return;

    const opAtStrikeMount = unifiedOpRef.current;
    const isUnifiedStrike = Boolean(opAtStrikeMount?.active && opAtStrikeMount.phase === 'strike');

    const engine = new CanyonStrike3DEngine(
      strikeMountRef.current,
      {
        onHudUpdate: (snap) => {
          setStrikeHud(snap);
          if (snap.phase !== 'BUY') {
            setStrikeBuyOpen(false);
          }
          // Unified Operation Phase II (Site Alpha Blitz) -> Phase III (Coastal Intercept)
          const op = unifiedOpRef.current;
          if (
            op?.active &&
            op.phase === 'strike' &&
            !op.transition &&
            !op.gameOver &&
            snap.phase === 'MATCH_END' &&
            unifiedPhaseLockRef.current !== 'strike'
          ) {
            unifiedPhaseLockRef.current = 'strike';
            const won = snap.matchWinner === snap.localPlayerTeam;
            const scoreEarned = won ? 3500 : 1500;
            const bonusMissiles = won ? 2 : 1;
            const bonusFlares = won ? 2 : 1;
            const bonusHp = won ? 30 : 0;
            setUnifiedOp({
              ...op,
              phase: 'intercept',
              strikeWon: won,
              totalScore: op.totalScore + scoreEarned,
              bonusMissiles,
              bonusFlares,
              bonusHp,
              phaseResults: [
                ...op.phaseResults,
                {
                  phase: 'strike',
                  title: 'Site Alpha Blitz',
                  scoreEarned,
                  won,
                  summary: won
                    ? `Blitz Victory (${snap.attackersScore}-${snap.defendersScore})`
                    : `Basin Contested (${snap.attackersScore}-${snap.defendersScore})`,
                },
              ],
              transition: {
                fromPhase: 'strike',
                toPhase: 'intercept',
                headline: won ? 'SITES SECURED' : 'SCRAMBLE INTERCEPT',
                dispatch: won
                  ? 'Basin cleared! Rearm complete — launch Coastal Intercept and clear bandit escorts!'
                  : 'Enemy wing retreating toward coast! Scramble immediately and cut them off!',
                rewardLines: won
                  ? ['+2 Bonus Homing Missiles', '+2 Bonus Decoy Flares', '+30 Reinforced Hull HP']
                  : ['+1 Bonus Homing Missile', '+1 Bonus Decoy Flare'],
                countdownSec: 4.5,
              },
            });
          }
        },
        onBuyToggle: () => {
          setStrikeBuyOpen((prev) => {
            if (strikeEngineRef.current?.director.phase !== 'BUY') return false;
            return !prev;
          });
        },
        onPauseToggle: () => {
          setStrikeBuyOpen(false);
          setStrikePaused((prev) => {
            const next = !prev;
            strikeEngineRef.current?.setPaused(next);
            return next;
          });
        },
        onRadioSent: (cmd) => {
          handleStrikeRadioBroadcast(cmd);
        },
      },
      callsignRef.current,
      strikeTeam,
      settingsRef.current,
      isUnifiedStrike
        ? {
            roundsToWin: UNIFIED_STRIKE_ROUNDS_TO_WIN,
            startingCredits: opAtStrikeMount?.warChestCredits,
          }
        : undefined
    );
    engine.setMuted(muted);
    strikeEngineRef.current = engine;

    const cleanCode = strikeRoomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (cleanCode.length >= 4) {
      let lastSeenEventId = 0;

      void fetch('/api/strike/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'join',
          roomCode: cleanCode,
          clientId: strikeClientIdRef.current,
          callsign: callsignRef.current,
          preferredTeam: strikeTeam,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.room && strikeEngineRef.current) {
            const members = Array.isArray(data.room.members) ? data.room.members : [];
            strikeEngineRef.current.setRoomInfo(cleanCode, Math.max(1, members.length));
          }
        })
        .catch(() => {});

      const es = new EventSource(`/api/strike/stream?room=${encodeURIComponent(cleanCode)}`);
      strikeEventSourceRef.current = es;
      es.onmessage = (ev) => {
        try {
          const snap = JSON.parse(ev.data) as {
            roomCode?: string;
            members?: Array<{ clientId: string; callsign: string; team: StrikeTeam }>;
            events?: Array<{
              id: number;
              type: string;
              sender: string;
              team: StrikeTeam;
              message: string;
            }>;
          };
          if (Array.isArray(snap.members)) {
            strikeEngineRef.current?.setRoomInfo(cleanCode, Math.max(1, snap.members.length));
          }
          if (Array.isArray(snap.events)) {
            for (const item of snap.events) {
              if (item.id <= lastSeenEventId) continue;
              lastSeenEventId = item.id;
              if (
                item.sender !== callsignRef.current &&
                (item.team === 'attackers' || item.team === 'defenders')
              ) {
                strikeEngineRef.current?.pushExternalRadio(item.sender, item.team, item.message);
              }
            }
          }
        } catch {
          // ignore malformed SSE payloads
        }
      };
    }

    return () => {
      disconnectStrikeRoom(cleanCode);
      engine.destroy();
      if (strikeEngineRef.current === engine) {
        strikeEngineRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strikeActive]);

  const prepareAndLaunch = useCallback(
    (
      isInstantRelaunch: boolean,
      dailyOpts?: { isDaily: true; dailyDateKey: string; forcedSeed: number },
      forcedMode?: GameMode
    ) => {
      soundRef.current?.unlock();
      const targetMode: GameMode = forcedMode ?? (dailyOpts ? 'sortie' : gameMode);
      if (targetMode !== gameMode) {
        setGameMode(targetMode);
      }
      setUpgradeDraft(null);
      setDebrief(null);
      setShowFullDebrief(false);
      setStanding(null);
      setValidationStatus(null);
      setRankError(null);
      setHangarInitialDrawer(null);
      setGameState('PLAYING');

      const localFallbackSeed = dailyOpts?.forcedSeed ?? Math.floor(Date.now() % 1000000) + 1;
      const rival = computeNextRival(targetMode);

      const startEngineNow = (seed: number, token: string | null) => {
        const engine = ensureEngine();
        if (!engine) return;
        engine.applySettings(settingsRef.current);
        engine.setCosmeticLoadout(progressionRef.current.equippedCosmetics);
        engine.setProgressionContext({
          baseMultiplier: progressionRef.current.baseMultiplier,
          activeDirectives: progressionRef.current.activeDirectives,
          rivalMarker: rival,
        });
        engine.setSortieSession(seed, token);
        engine.resize();
        if (isInstantRelaunch) {
          engine.instantRelaunch();
        } else {
          engine.start(targetMode, dailyOpts);
        }
      };

      // Launch immediately on next frame (0ms delay), then attach server token asynchronously if available
      requestAnimationFrame(() => {
        startEngineNow(localFallbackSeed, null);
        void startVerifiedSortieSession(targetMode).then((session) => {
          if (session && engineRef.current) {
            engineRef.current.setSortieSession(
              dailyOpts ? dailyOpts.forcedSeed : session.sortieSeed,
              session.sortieToken
            );
          }
        });
      });
    },
    [computeNextRival, ensureEngine, gameMode]
  );

  const handleLaunchUnifiedOp = useCallback(() => {
    soundRef.current?.unlock();
    unifiedPhaseLockRef.current = null;
    setStrikeActive(false);
    setStrikePaused(false);
    setStrikeBuyOpen(false);
    setStrikeHud(null);
    setSkyActive(false);
    setSkyPaused(false);
    setSkyHud(null);
    setUnifiedOp(createInitialUnifiedOpState());
    prepareAndLaunch(false, undefined, 'sortie');
  }, [prepareAndLaunch]);

  const handleLaunchSortie = useCallback(() => {
    if (hangarMode === 'unified') {
      handleLaunchUnifiedOp();
      return;
    }
    if (hangarMode === 'canyon_strike') {
      setUnifiedOp(null);
      soundRef.current?.unlock();
      setStrikePaused(false);
      setStrikeBuyOpen(false);
      setStrikeActive(true);
      return;
    }
    if (hangarMode === 'sky_duel') {
      setUnifiedOp(null);
      soundRef.current?.unlock();
      setSkyPaused(false);
      setSkyActive(true);
      return;
    }
    setUnifiedOp(null);
    prepareAndLaunch(false);
  }, [hangarMode, handleLaunchUnifiedOp, prepareAndLaunch]);
  const handleLaunchDaily = useCallback(() => {
    const freshDaily = loadDailyState();
    setDailyState(freshDaily);
    if (freshDaily.attemptsUsed >= freshDaily.maxAttempts) return;
    prepareAndLaunch(false, {
      isDaily: true,
      dailyDateKey: freshDaily.dateKey,
      forcedSeed: freshDaily.seed,
    });
  }, [prepareAndLaunch]);
  const handleInstantRelaunch = useCallback(() => prepareAndLaunch(true), [prepareAndLaunch]);

  const handleChooseOverdrive = useCallback((kind: OverdriveChoiceKind) => {
    engineRef.current?.chooseOverdrive(kind);
  }, []);

  const handleSelectUpgrade = useCallback((id: RunUpgradeId) => {
    engineRef.current?.applySelectedUpgrade(id);
    setUpgradeDraft(null);
    setGameState('PLAYING');
  }, []);

  const handleRetryRankSubmit = useCallback(() => {
    if (!debrief) return;
    void syncPostGameStanding(debrief, gameMode, userRef.current, progressionRef.current);
  }, [debrief, gameMode, syncPostGameStanding]);

  const handlePause = useCallback(() => {
    if (gameState !== 'PLAYING') return;
    engineRef.current?.setPaused(true);
    setGameState('PAUSED');
  }, [gameState]);

  const handleResume = useCallback(() => {
    if (gameState !== 'PAUSED') return;
    engineRef.current?.setPaused(false);
    setGameState('PLAYING');
  }, [gameState]);

  const handleReturnToMenu = useCallback(
    (openLoadout = false) => {
      unifiedPhaseLockRef.current = null;
      setUnifiedOp(null);
      engineRef.current?.stop();
      setUpgradeDraft(null);
      setDebrief(null);
      setShowFullDebrief(false);
      setStanding(null);
      setValidationStatus(null);
      setHighScore(getHighScore(gameMode));
      setHangarInitialDrawer(openLoadout ? 'loadout' : null);
      setGameState('TITLE_MENU');
      void refreshLeaderboard(gameMode);
    },
    [gameMode, refreshLeaderboard]
  );

  // Auto-pause cleanly when the browser tab loses focus during active flight
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden && gameState === 'PLAYING') {
        handlePause();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [gameState, handlePause]);

  // Global keyboard shortcuts: Pause (Esc/P), Overdrive Choice (1/2/3), & Instant Spacebar Re-Launch!
  useEffect(() => {
    if (strikeActive || skyActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (gameState === 'PLAYING') {
          e.preventDefault();
          handlePause();
        } else if (gameState === 'PAUSED') {
          e.preventDefault();
          handleResume();
        }
      } else if (gameState === 'PLAYING' && hud.overdriveChoiceActive) {
        if (e.code === 'Digit1') {
          e.preventDefault();
          handleChooseOverdrive('rapid');
        } else if (e.code === 'Digit2') {
          e.preventDefault();
          handleChooseOverdrive('salvo');
        } else if (e.code === 'Digit3') {
          e.preventDefault();
          handleChooseOverdrive('shield');
        }
      } else if (e.code === 'Space' && gameState === 'GAME_OVER' && !showFullDebrief) {
        e.preventDefault();
        handleInstantRelaunch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    gameState,
    handleChooseOverdrive,
    handleInstantRelaunch,
    handlePause,
    handleResume,
    hud.overdriveChoiceActive,
    showFullDebrief,
    strikeActive,
    skyActive,
  ]);

  const showTouchControls =
    !strikeActive &&
    !skyActive &&
    gameState === 'PLAYING' &&
    (settings.touchControlsMode === 'always' ||
      (settings.touchControlsMode === 'auto' && isTouchDevice));

  const isArenaVisible = !strikeActive && !skyActive && gameState !== 'TITLE_MENU';

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen w-full bg-[#14191F] text-slate-100 overflow-hidden">
        {!strikeActive && !skyActive && gameState === 'TITLE_MENU' && (
          <BriefingScreen
            mode={gameMode}
            activeHangarMode={hangarMode}
            strikeTeam={strikeTeam}
            strikeRoomCode={strikeRoomCode}
            strikeMastery={strikeMastery}
            skyEncounter={skyEncounter}
            skyBestSplashes={skyBestSplashes}
            unifiedBest={unifiedBest}
            highScore={highScore}
            muted={muted}
            settings={settings}
            currentUid={user?.uid ?? null}
            callsign={callsign}
            profile={profile}
            progression={progression}
            dailyState={dailyState}
            initialDrawer={hangarInitialDrawer}
            leaderboard={leaderboard}
            leaderboardLoading={leaderboardLoading}
            leaderboardError={leaderboardError}
            signingIn={signingIn}
            onHangarModeChange={handleHangarModeChange}
            onStrikeTeamChange={setStrikeTeam}
            onStrikeRoomCodeChange={setStrikeRoomCode}
            onSkyEncounterChange={setSkyEncounter}
            onToggleMute={handleToggleMute}
            onUpdateSettings={handleUpdateSettings}
            onLaunch={handleLaunchSortie}
            onLaunchDaily={handleLaunchDaily}
            onEquipCoating={handleEquipCoating}
            onEquipPlume={handleEquipPlume}
            onEquipTrail={handleEquipTrail}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
            onRefreshLeaderboard={() => void refreshLeaderboard(gameMode)}
            onSaveCallsign={handleSaveCallsign}
          />
        )}

        {/* Canyon Strike 3v3 Round-Based Tactical CAS Viewport */}
        {strikeActive && (
          <div className="relative h-screen w-screen overflow-hidden bg-[#D9B97D]">
            <div
              ref={strikeMountRef}
              className="absolute inset-0 w-full h-full"
              aria-label="Canyon Strike 3v3 Desert Basin 3D tactical arena"
            />
            {strikeHud && (
              <CanyonStrikeHud
                hud={strikeHud}
                muted={muted}
                onToggleMute={handleToggleMute}
                onTogglePause={() => {
                  setStrikeBuyOpen(false);
                  setStrikePaused((prev) => {
                    const next = !prev;
                    strikeEngineRef.current?.setPaused(next);
                    return next;
                  });
                }}
                onOpenBuyMenu={() => {
                  if (strikeHud.buyMenuAvailable) setStrikeBuyOpen(true);
                }}
                onAssumeWingman={() => strikeEngineRef.current?.assumeWingmanControl()}
                onSendRadio={(cmd) => strikeEngineRef.current?.sendRadioCommand(cmd)}
                onDeployChaff={() => strikeEngineRef.current?.deployChaff()}
                onDeployEmp={() => strikeEngineRef.current?.deployEmp()}
                onDeployNapalm={() => strikeEngineRef.current?.deployNapalm()}
                onTriggerRoll={() => strikeEngineRef.current?.triggerRoll()}
                onRematch={() => {
                  setStrikePaused(false);
                  setStrikeBuyOpen(false);
                  strikeEngineRef.current?.startNewMatch(callsignRef.current, strikeTeam);
                }}
                onReturnHangar={handleExitCanyonStrike}
              />
            )}
            {strikeBuyOpen && strikeHud && strikeHud.buyMenuAvailable && (
              <CanyonStrikeBuyModal
                hud={strikeHud}
                onBuyWeapon={(id) => strikeEngineRef.current?.buyWeapon(id)}
                onBuyUtility={(id) => strikeEngineRef.current?.buyUtility(id)}
                onBuyKit={(id) => strikeEngineRef.current?.buyKit(id)}
                onDropPayload={() => strikeEngineRef.current?.dropPayload()}
                onReady={() => {
                  strikeEngineRef.current?.readyBuyPhase();
                  setStrikeBuyOpen(false);
                }}
                onClose={() => setStrikeBuyOpen(false)}
              />
            )}
            <AnimatePresence>
              {strikePaused && (
                <PauseModal
                  key="strike-pause-modal"
                  muted={muted}
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings}
                  onResume={() => {
                    setStrikePaused(false);
                    strikeEngineRef.current?.setPaused(false);
                  }}
                  onRestart={() => {
                    setStrikePaused(false);
                    setStrikeBuyOpen(false);
                    strikeEngineRef.current?.startNewMatch(callsignRef.current, strikeTeam);
                  }}
                  onToggleMute={handleToggleMute}
                  onReturnToMenu={handleExitCanyonStrike}
                />
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Sky Duel 3D + Airborne Fortress Boss Viewport */}
        {skyActive && (
          <div className="relative h-screen w-screen overflow-hidden bg-[#1E3A5F]">
            <div
              ref={skyMountRef}
              className="absolute inset-0 w-full h-full"
              aria-label="Sky Duel 3D coastal dogfight and airborne fortress arena"
            />
            {skyHud && !(unifiedOp?.active && unifiedOp.gameOver) && (
              <SkyDuelHud
                hud={skyHud}
                muted={muted}
                onToggleMute={handleToggleMute}
                onTogglePause={() => {
                  setSkyPaused((prev) => {
                    const next = !prev;
                    skyEngineRef.current?.setPaused(next);
                    return next;
                  });
                }}
                onToggleGear={() => skyEngineRef.current?.toggleGear()}
                onToggleCamera={() => skyEngineRef.current?.toggleCameraMode()}
                onFireMissile={() => skyEngineRef.current?.fireMissile()}
                onDeployFlares={() => skyEngineRef.current?.deployFlares()}
                onRestart={(enc) => {
                  if (unifiedOp?.active) {
                    handleLaunchUnifiedOp();
                    return;
                  }
                  setSkyEncounter(enc);
                  setSkyPaused(false);
                  skyEngineRef.current?.initMatch(enc);
                }}
                onReturnHangar={unifiedOp?.active ? handleAbortUnifiedOp : handleExitSkyDuel}
              />
            )}
            <AnimatePresence>
              {skyPaused && (
                <PauseModal
                  key="sky-pause-modal"
                  muted={muted}
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings}
                  onResume={() => {
                    setSkyPaused(false);
                    skyEngineRef.current?.setPaused(false);
                  }}
                  onRestart={() => {
                    if (unifiedOp?.active) {
                      handleLaunchUnifiedOp();
                      return;
                    }
                    setSkyPaused(false);
                    skyEngineRef.current?.initMatch(skyEncounter);
                  }}
                  onToggleMute={handleToggleMute}
                  onReturnToMenu={unifiedOp?.active ? handleAbortUnifiedOp : handleExitSkyDuel}
                />
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Operation Obsidian Unified Campaign Overlays */}
        {unifiedOp?.active && !unifiedOp.transition && !unifiedOp.gameOver && (
          <UnifiedPhaseRibbon
            op={unifiedOp}
            phaseObjectiveText={
              unifiedOp.phase === 'breach'
                ? `Bunkers ${hud.bunkersDestroyed}/${UNIFIED_BREACH_BUNKER_TARGET} or reach Sector 2`
                : unifiedOp.phase === 'strike'
                  ? `First-to-${UNIFIED_STRIKE_ROUNDS_TO_WIN} Blitz (${strikeHud?.attackersScore ?? 0}-${strikeHud?.defendersScore ?? 0})`
                  : unifiedOp.phase === 'intercept'
                    ? `Splash escort wave (${skyHud?.banditsAlive ?? 0} left)`
                    : `Neutralize OBSIDIAN-7 (${skyHud?.fortressSubsystemsAlive ?? 0} sys left)`
            }
          />
        )}
        {unifiedOp?.active && unifiedOp.transition && (
          <UnifiedTransitionCard
            op={unifiedOp}
            onDeployNow={handleDeployUnifiedNextPhase}
            onAbort={handleAbortUnifiedOp}
          />
        )}
        {unifiedOp?.active && unifiedOp.gameOver && (
          <UnifiedAarModal
            op={unifiedOp}
            best={unifiedBest}
            onReplay={handleLaunchUnifiedOp}
            onReturnHangar={handleAbortUnifiedOp}
          />
        )}

        {/* Full-bleed 2.5D Three.js Battlefield Viewport */}
        <div className={isArenaVisible ? 'relative h-screen w-screen overflow-hidden' : 'hidden'}>
          <div className="relative w-full h-full bg-[#D9B97D] overflow-hidden">
            {/* Isolated WebGL canvas mount */}
            <div
              ref={webglMountRef}
              className="absolute inset-0 w-full h-full"
              aria-label="TimeOut: Warthog 2.5D Three.js desert canyon bombing battlefield"
            />

            {/* Diegetic & Minimal Corner Tactical HUD */}
            {gameState === 'PLAYING' && (
              <TacticalHud
                hud={hud}
                muted={muted}
                showPerfOverlay={settings.showPerfOverlay}
                showSubtitles={settings.showSubtitles}
                onToggleMute={handleToggleMute}
                onPause={handlePause}
                onTriggerEmp={() => engineRef.current?.triggerFlowPulse()}
                onDropBomb={() => engineRef.current?.dropBomb()}
                onChooseOverdrive={handleChooseOverdrive}
              />
            )}

            {/* First-Class Multitouch Flight & Combat Overlay */}
            {showTouchControls && (
              <TouchControlsOverlay
                hud={hud}
                scheme={settings.touchScheme}
                handedness={settings.touchHandedness}
                onMoveVector={(vx, vz, active) =>
                  engineRef.current?.setTouchMoveVector(vx, vz, active)
                }
                onFireChange={(firing) => engineRef.current?.setTouchFiring(firing)}
                onDropBomb={() => engineRef.current?.dropBomb()}
                onTriggerRoll={() => engineRef.current?.triggerBarrelRoll()}
                onTriggerEmp={() => engineRef.current?.triggerFlowPulse()}
              />
            )}

            {/* Peripheral flight vignettes (honors reduceFlashes accessibility toggle) */}
            {gameState === 'PLAYING' && hud.feverActive && !settings.reduceFlashes && (
              <div
                className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-300"
                style={{
                  background:
                    'radial-gradient(ellipse at center, rgba(168,85,247,0) 52%, rgba(168,85,247,0.22) 100%)',
                }}
              />
            )}
            {gameState === 'PLAYING' && !hud.feverActive && hud.throttleMode === 'BOOST' && !settings.reduceFlashes && (
              <div
                className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-200"
                style={{
                  background:
                    'radial-gradient(ellipse at center, rgba(16,185,129,0) 58%, rgba(16,185,129,0.14) 100%)',
                }}
              />
            )}
            {gameState === 'PLAYING' && hud.focusActive && (
              <div
                className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-150"
                style={{
                  background:
                    'radial-gradient(circle at center, rgba(56,189,248,0) 52%, rgba(56,189,248,0.18) 100%)',
                }}
              />
            )}
            {hud.friendlyFireFlash > 0.03 && (
              <div
                className="pointer-events-none absolute inset-0 z-10"
                style={{
                  background: `radial-gradient(circle at center, rgba(220,38,38,0) 48%, rgba(220,38,38,${(
                    hud.friendlyFireFlash * (settings.reduceFlashes ? 0.16 : 0.42)
                  ).toFixed(3)}) 100%)`,
                }}
              />
            )}

            {/* Subtle bottom-left live control hint (fades out after 8s; hidden when touch controls active) */}
            <AnimatePresence>
              {gameState === 'PLAYING' && !showTouchControls && hud.elapsedSeconds < 8 && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.25 }}
                  className="pointer-events-none absolute bottom-4 left-4 z-10 bg-[#0B1017]/90 border border-white/12 rounded-lg px-3.5 py-2 text-xs text-slate-200 shadow-lg"
                >
                  Fly / Dive Skim x1.5: <span className="font-mono text-amber-300">WASD</span> · Cannon:{' '}
                  <span className="font-mono text-amber-300">Space</span> · Mk-82:{' '}
                  <span className="font-mono text-amber-300">F</span> · Roll:{' '}
                  <span className="font-mono text-amber-300">C</span> · Focus:{' '}
                  <span className="font-mono text-amber-300">Shift</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* WebGL Context Lost Recovery Notice */}
            {contextLost && (
              <div className="absolute inset-0 z-20 bg-[#14191F]/95 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="font-display text-2xl font-bold text-amber-400">
                  Graphics Context Interrupted
                </p>
                <p className="text-sm text-slate-300 max-w-md">
                  WebGL rendering paused while restoring the graphics context.
                </p>
              </div>
            )}
          </div>
        </div>

        <AnimatePresence>
          {gameState === 'PAUSED' && (
            <PauseModal
              key="pause-modal"
              muted={muted}
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onResume={handleResume}
              onRestart={handleInstantRelaunch}
              onToggleMute={handleToggleMute}
              onReturnToMenu={() => handleReturnToMenu(false)}
            />
          )}

          {gameState === 'UPGRADE_SELECTION' && upgradeDraft && (
            <UpgradeDraftModal
              key="upgrade-draft-modal"
              sectorCleared={upgradeDraft.sectorCleared}
              options={upgradeDraft.options}
              selectedUpgrades={hud.selectedUpgrades}
              onSelect={handleSelectUpgrade}
            />
          )}

          {/* 0-Second Instant Re-Launch Fast Overlay (appears within 0.4s of aircraft loss) */}
          {gameState === 'GAME_OVER' && debrief && !showFullDebrief && (
            <motion.div
              key="instant-relaunch"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.28, delay: 0.12 }}
              className="fixed inset-0 z-30 bg-[#090D13]/78 flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Instant Re-Launch"
            >
              <div className="w-full max-w-md rounded-2xl bg-[#101622] border border-white/15 p-6 flex flex-col items-center text-center gap-4 shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
                <span className="font-mono text-[11px] uppercase tracking-widest text-rose-400 font-bold">
                  Warthog Down · Sector {debrief.sectorsCleared}
                  {debrief.deathCause ? ` · ${debrief.deathCause}` : ''}
                </span>
                <div className="flex flex-col items-center">
                  <span className="font-mono tabular-nums text-4xl font-bold text-amber-400">
                    {debrief.finalScore.toLocaleString()}
                  </span>
                  {debrief.isNewHighScore && (
                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                      <Trophy className="w-3.5 h-3.5" />
                      New Personal Best
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-300 leading-relaxed max-w-sm">
                  {debrief.nextGoalTip}
                </p>

                <motion.button
                  type="button"
                  onClick={handleInstantRelaunch}
                  animate={{ scale: [1, 1.03, 1] }}
                  transition={{ repeat: Infinity, duration: 1.6, ease: 'easeInOut' }}
                  whileTap={{ scale: 0.96 }}
                  className="w-full h-13 px-6 rounded-xl bg-gradient-to-r from-[#F6B868] via-[#F2A66B] to-[#E88274] hover:brightness-110 text-[#0B0F19] font-display text-2xl font-bold tracking-wide inline-flex items-center justify-center gap-2.5 shadow-[0_10px_28px_rgba(246,184,104,0.38)] cursor-pointer"
                >
                  <RotateCcw className="w-5 h-5" />
                  <span>INSTANT RE-LAUNCH — SPACEBAR</span>
                </motion.button>

                <button
                  type="button"
                  onClick={() => setShowFullDebrief(true)}
                  className="w-full h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-slate-400" />
                  <span>View Full Debrief & Directives</span>
                </button>
              </div>
            </motion.div>
          )}

          {gameState === 'GAME_OVER' && debrief && showFullDebrief && (
            <DebriefScreen
              key="debrief-screen"
              breakdown={debrief}
              mode={gameMode}
              currentUid={user?.uid ?? null}
              callsign={callsign}
              profile={profile}
              activeDirectives={progression.activeDirectives}
              baseMultiplier={progression.baseMultiplier}
              standing={standing}
              validationStatus={validationStatus}
              submittingRank={submittingRank}
              rankError={rankError}
              signingIn={signingIn}
              onScoreTick={(step) => soundRef.current?.playDebriefTick(step)}
              onGradeSlam={() => soundRef.current?.playGradeSlam()}
              onSignInAndSubmit={() => void handleSignInAndSubmit()}
              onRetrySubmit={handleRetryRankSubmit}
              onPlayAgain={handleInstantRelaunch}
              onReturnToMenu={handleReturnToMenu}
            />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
