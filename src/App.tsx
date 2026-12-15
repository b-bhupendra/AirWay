'use client';

import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BriefingScreen } from './components/BriefingScreen';
import { DebriefScreen } from './components/DebriefScreen';
import { PauseModal } from './components/PauseModal';
import { TacticalHud } from './components/TacticalHud';
import { auth, googleProvider } from './firebase';
import { SoundEngine } from './game/audio';
import { Warthog3DEngine } from './game/engine3d';
import {
  computeGlobalStanding,
  deriveDefaultCallsign,
  fetchGlobalLeaderboard,
  fetchPilotProfile,
  GlobalStanding,
  LeaderboardEntry,
  PilotProfileData,
  submitSortieScore,
  updatePilotCallsignEverywhere,
} from './game/ranking';
import { getHighScore, getMutedPreference, saveMutedPreference } from './game/storage';
import { BATTLEFIELD_CONFIG, GameMode, GameState, HudSnapshot, ScoreBreakdown } from './game/types';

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
  flowCharge: 0,
  focusActive: false,
  bombsReady: 3,
  maxBombs: 3,
  bombReloadProgress: 1,
  ccipLocked: false,
  airspeedKnots: 285,
  altitudeFt: 520,
  throttleMode: 'CRUISE',
  evadeReady: true,
  evadeProgress: 1,
  liveScore: 0,
  highScore: 0,
  currentSector: 1,
  totalSectors: BATTLEFIELD_CONFIG.TOTAL_SECTORS,
  sectorProgress: 0,
  friendlyFireFlash: 0,
  aircraftHp: 100,
  aircraftMaxHp: 100,
  holdFireScreenPos: null,
  callouts: [],
  gameMode: 'sortie',
};

export default function App() {
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [gameMode, setGameMode] = useState<GameMode>('sortie');
  const [muted, setMuted] = useState<boolean>(() => getMutedPreference());
  const [highScore, setHighScore] = useState<number>(() => getHighScore('sortie'));
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [debrief, setDebrief] = useState<ScoreBreakdown | null>(null);
  const [contextLost, setContextLost] = useState(false);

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
  const [submittingRank, setSubmittingRank] = useState(false);
  const [rankError, setRankError] = useState<string | null>(null);

  const webglMountRef = useRef<HTMLDivElement | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const engineRef = useRef<Warthog3DEngine | null>(null);
  const userRef = useRef<User | null>(null);
  const callsignRef = useRef<string>(callsign);
  const modeRef = useRef<GameMode>(gameMode);
  const leaderboardRef = useRef<LeaderboardEntry[]>([]);

  userRef.current = user;
  callsignRef.current = callsign;
  modeRef.current = gameMode;
  leaderboardRef.current = leaderboard;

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

  // Listen to Firebase Auth state changes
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

  // Load global leaderboard whenever auth initializes or mode changes
  useEffect(() => {
    setHighScore(getHighScore(gameMode));
    if (authReady) {
      void refreshLeaderboard(gameMode);
    }
  }, [gameMode, authReady, refreshLeaderboard]);

  const syncPostGameStanding = useCallback(
    async (breakdown: ScoreBreakdown, mode: GameMode, activeUser: User | null) => {
      setSubmittingRank(true);
      setRankError(null);
      try {
        if (activeUser) {
          const { standing: nextStanding, profile: nextProfile } = await submitSortieScore(
            activeUser,
            callsignRef.current,
            mode,
            breakdown
          );
          setStanding(nextStanding);
          setProfile(nextProfile);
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

  // Mount Three.js WebGL engine once into an isolated ref container
  const ensureEngine = useCallback(() => {
    if (!webglMountRef.current || !soundRef.current) return null;
    if (!engineRef.current) {
      engineRef.current = new Warthog3DEngine(webglMountRef.current, soundRef.current, {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onGameOver: (breakdown) => {
          setDebrief(breakdown);
          setHighScore(breakdown.highScore);
          setStanding(null);
          setGameState('GAME_OVER');
          void syncPostGameStanding(breakdown, modeRef.current, userRef.current);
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
      await syncPostGameStanding(debrief, gameMode, signedUser);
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
      saveMutedPreference(next);
      return next;
    });
  }, []);

  const handleLaunchSortie = useCallback(() => {
    soundRef.current?.unlock();
    setDebrief(null);
    setStanding(null);
    setRankError(null);
    setGameState('PLAYING');

    requestAnimationFrame(() => {
      const engine = ensureEngine();
      if (engine) {
        engine.resize();
        engine.start(gameMode);
      }
    });
  }, [ensureEngine, gameMode]);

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

  const handleRestart = useCallback(() => {
    soundRef.current?.unlock();
    setDebrief(null);
    setStanding(null);
    setRankError(null);
    setGameState('PLAYING');
    requestAnimationFrame(() => {
      const engine = ensureEngine();
      if (engine) {
        engine.resize();
        engine.start(gameMode);
      }
    });
  }, [ensureEngine, gameMode]);

  const handleReturnToMenu = useCallback(() => {
    engineRef.current?.stop();
    setDebrief(null);
    setStanding(null);
    setHighScore(getHighScore(gameMode));
    setGameState('TITLE_MENU');
    void refreshLeaderboard(gameMode);
  }, [gameMode, refreshLeaderboard]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (gameState === 'PLAYING') {
          e.preventDefault();
          handlePause();
        } else if (gameState === 'PAUSED') {
          e.preventDefault();
          handleResume();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, handlePause, handleResume]);

  const isArenaVisible = gameState !== 'TITLE_MENU';

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen w-full bg-[#14191F] text-slate-100 overflow-hidden">
      {gameState === 'TITLE_MENU' && (
        <BriefingScreen
          mode={gameMode}
          highScore={highScore}
          muted={muted}
          currentUid={user?.uid ?? null}
          callsign={callsign}
          profile={profile}
          leaderboard={leaderboard}
          leaderboardLoading={leaderboardLoading}
          leaderboardError={leaderboardError}
          signingIn={signingIn}
          onModeChange={setGameMode}
          onToggleMute={handleToggleMute}
          onLaunch={handleLaunchSortie}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          onRefreshLeaderboard={() => void refreshLeaderboard(gameMode)}
          onSaveCallsign={handleSaveCallsign}
        />
      )}

      {/* Full-bleed 2.5D Three.js Battlefield Viewport */}
      <div className={isArenaVisible ? 'h-screen w-screen flex flex-col overflow-hidden' : 'hidden'}>
        <TacticalHud
          hud={hud}
          muted={muted}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onTriggerEmp={() => engineRef.current?.triggerFlowPulse()}
          onDropBomb={() => engineRef.current?.dropBomb()}
        />

        <div className="relative flex-1 w-full bg-[#D9B97D] overflow-hidden">
          {/* Isolated WebGL canvas mount — sibling overlays never mutate this container */}
          <div
            ref={webglMountRef}
            className="absolute inset-0 w-full h-full"
            aria-label="TimeOut: Warthog 2.5D Three.js desert canyon bombing battlefield"
          />

          {/* Projected 3D-to-screen floating combat callouts & HOLD FIRE sight alert */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden select-none z-10">
            {hud.holdFireScreenPos && gameState === 'PLAYING' && (
              <div
                className="absolute -translate-x-1/2 -translate-y-full px-2 py-0.5 rounded bg-red-950/85 border border-red-500/70 font-mono text-[11px] font-bold tracking-widest text-red-300 shadow-[0_2px_10px_rgba(220,38,38,0.45)]"
                style={{
                  left: `${hud.holdFireScreenPos.x}px`,
                  top: `${hud.holdFireScreenPos.y - 10}px`,
                }}
              >
                HOLD FIRE
              </div>
            )}

            {hud.callouts.map((c) => (
              <div
                key={c.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 font-mono font-bold tabular-nums whitespace-nowrap drop-shadow-[0_2px_4px_rgba(0,0,0,0.94)]"
                style={{
                  left: `${c.screenX}px`,
                  top: `${c.screenY}px`,
                  color: c.color,
                  opacity: c.opacity,
                  fontSize: `${Math.round(13 * c.scale)}px`,
                }}
              >
                {c.text}
              </div>
            ))}
          </div>

          {/* Boost & Precision Focus peripheral flight vignettes */}
          {gameState === 'PLAYING' && hud.throttleMode === 'BOOST' && (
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

          {/* Damage / Friendly Fire radial edge flash */}
          {hud.friendlyFireFlash > 0.03 && (
            <div
              className="pointer-events-none absolute inset-0 z-10"
              style={{
                background: `radial-gradient(circle at center, rgba(220,38,38,0) 48%, rgba(220,38,38,${(
                  hud.friendlyFireFlash * 0.42
                ).toFixed(3)}) 100%)`,
              }}
            />
          )}

          {/* Subtle bottom-left live control hint (fades out after first 9s) */}
          <AnimatePresence>
            {gameState === 'PLAYING' && hud.elapsedSeconds < 9 && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.25 }}
                className="pointer-events-none absolute bottom-4 left-4 z-10 bg-[#0B1017]/85 backdrop-blur-md border border-white/15 rounded-lg px-3.5 py-2 text-xs text-slate-200 shadow-lg"
              >
                Fly / Dive / Brake: <span className="font-mono text-amber-300">WASD</span> or Mouse · Cannon:{' '}
                <span className="font-mono text-amber-300">Space</span> / Left-Click · Mk-82:{' '}
                <span className="font-mono text-amber-300">F</span> / Right-Click · Roll:{' '}
                <span className="font-mono text-amber-300">C</span> · Focus:{' '}
                <span className="font-mono text-amber-300">Shift</span> · EMP:{' '}
                <span className="font-mono text-sky-300">E</span>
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
            onResume={handleResume}
            onRestart={handleRestart}
            onToggleMute={handleToggleMute}
            onReturnToMenu={handleReturnToMenu}
          />
        )}

        {gameState === 'GAME_OVER' && debrief && (
          <DebriefScreen
            key="debrief-screen"
            breakdown={debrief}
            mode={gameMode}
            currentUid={user?.uid ?? null}
            callsign={callsign}
            profile={profile}
            standing={standing}
            submittingRank={submittingRank}
            rankError={rankError}
            signingIn={signingIn}
            onSignInAndSubmit={() => void handleSignInAndSubmit()}
            onPlayAgain={handleRestart}
            onReturnToMenu={handleReturnToMenu}
          />
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}
