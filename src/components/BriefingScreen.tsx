'use client';

import {
  Bomb,
  Camera,
  Crosshair,
  Eye,
  EyeOff,
  Flame,
  Keyboard,
  LogIn,
  LogOut,
  Mouse,
  Play,
  Radar,
  Shield,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { isGoEngineAvailable } from '../game/goClient';
import { LeaderboardEntry, PilotProfileData } from '../game/ranking';
import { GameMode, SCORING } from '../game/types';
import type { HangarCameraPreset, HangarInspectSystem } from './BriefingHangarCanvas';
import { LeaderboardPanel } from './LeaderboardPanel';

const BriefingHangarCanvas = dynamic(
  () => import('./BriefingHangarCanvas').then((mod) => mod.BriefingHangarCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full bg-gradient-to-br from-[#2B2028] via-[#171B2B] to-[#0B0F1A] flex items-center justify-center">
        <span className="font-mono text-xs tracking-widest uppercase text-[#F6B868]/80">
          Initializing JF-35 Hangar Telemetry...
        </span>
      </div>
    ),
  }
);

interface BriefingScreenProps {
  mode: GameMode;
  highScore: number;
  muted: boolean;
  currentUid: string | null;
  callsign: string;
  profile: PilotProfileData | null;
  leaderboard: LeaderboardEntry[];
  leaderboardLoading: boolean;
  leaderboardError: string | null;
  signingIn: boolean;
  onModeChange: (mode: GameMode) => void;
  onToggleMute: () => void;
  onLaunch: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onRefreshLeaderboard: () => void;
  onSaveCallsign: (next: string) => Promise<void>;
}

const SCORING_ROWS = [
  { label: 'Fortified Bunker Destroyed', value: `+${SCORING.BUNKER_DESTROYED}`, tone: 'text-amber-300' },
  { label: 'Direct Mk-82 Bomb Strike', value: `+${SCORING.BOMB_DIRECT_HIT}`, tone: 'text-emerald-400' },
  { label: 'Armored Tank Destroyed', value: `+${SCORING.TANK_DESTROYED}`, tone: 'text-amber-400' },
  { label: 'Bullet Graze / EMP Cancel', value: `+${SCORING.GRAZE_BONUS} / +${SCORING.BULLET_CANCEL}`, tone: 'text-cyan-300' },
  { label: 'Enemy Infantry / Allied Assist', value: `+${SCORING.ENEMY_KILLED} / +${SCORING.ENEMY_BY_FRIENDLY}`, tone: 'text-sky-300' },
  { label: 'Surviving Friendlies (End Bonus)', value: `+${SCORING.SURVIVING_FRIENDLY}`, tone: 'text-emerald-400' },
  { label: 'Friendly Fire Penalty', value: `${SCORING.FRIENDLY_FIRE}`, tone: 'text-rose-400' },
] as const;

const CAMERA_OPTIONS: { id: HangarCameraPreset; label: string }[] = [
  { id: 'cruise', label: 'Dawn Cruise' },
  { id: 'cockpit', label: 'Canopy & Nose' },
  { id: 'tactical', label: 'Top Tactical' },
];

const SYSTEM_OPTIONS: { id: HangarInspectSystem; label: string; spec: string }[] = [
  { id: 'airframe', label: 'Airframe', spec: 'J-35 × F-35 RAM Faceted Hull · Twin Mach Nozzles' },
  { id: 'ordnance', label: 'Mk-82 Bay', spec: '3× Internal 500-lb CCIP Bombs · GAU-8 30mm Rotary' },
  { id: 'defense', label: 'Graze Shield', spec: 'Holographic Graze Zone · Flow EMP Pulse Array' },
];

const TACTILE_SPRING = { type: 'spring', stiffness: 450, damping: 28 } as const;

export function BriefingScreen({
  mode,
  highScore,
  muted,
  currentUid,
  callsign,
  profile,
  leaderboard,
  leaderboardLoading,
  leaderboardError,
  signingIn,
  onModeChange,
  onToggleMute,
  onLaunch,
  onSignIn,
  onSignOut,
  onRefreshLeaderboard,
  onSaveCallsign,
}: BriefingScreenProps) {
  const [rightTab, setRightTab] = useState<'rankings' | 'briefing'>('rankings');
  const [cameraPreset, setCameraPreset] = useState<HangarCameraPreset>('cruise');
  const [inspectSystem, setInspectSystem] = useState<HangarInspectSystem>('airframe');
  const [afterburnerBoost, setAfterburnerBoost] = useState(false);
  const [pureHangarView, setPureHangarView] = useState(false);
  const [goOnline, setGoOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    void isGoEngineAvailable().then((ok) => {
      if (active) setGoOnline(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  const activeSpec =
    SYSTEM_OPTIONS.find((item) => item.id === inspectSystem)?.spec ?? SYSTEM_OPTIONS[0].spec;

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#0B0F1A] text-slate-100 flex flex-col">
      {/* Full-Bleed Interactive React Three Fiber Dawn Canyon Showcase */}
      <div className="fixed inset-0 z-0">
        <BriefingHangarCanvas
          cameraPreset={cameraPreset}
          inspectSystem={inspectSystem}
          afterburnerBoost={afterburnerBoost}
          onToggleAfterburner={() => setAfterburnerBoost((prev) => !prev)}
        />
      </div>

      {/* Measured Atmospheric Scrims (pointer-events-none so 3D canvas stays draggable) */}
      <div
        className="pointer-events-none fixed inset-0 z-[1] bg-gradient-to-r from-[#090D16]/82 via-[#090D16]/22 to-[#090D16]/65"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none fixed inset-0 z-[1] bg-gradient-to-t from-[#090D16]/88 via-transparent to-[#090D16]/60"
        aria-hidden="true"
      />

      {/* Top Tactical Command Bar */}
      <header className="relative z-10 pointer-events-none w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 pt-4 pb-2 flex flex-wrap items-center justify-between gap-3">
        <div className="pointer-events-auto flex items-center gap-3">
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#0B0F19]/80 backdrop-blur-md border border-white/12">
            <Radar className="w-4 h-4 text-[#F6B868]" aria-hidden="true" />
            <span className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white whitespace-nowrap">
              TimeOut: Warthog
            </span>
          </div>

          <div
            className="hidden sm:inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B0F19]/75 backdrop-blur-md border border-white/10 text-[11px] font-mono"
            title="Authoritative Go Telemetry & Terrain Server status"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                goOnline === true
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                  : goOnline === false
                    ? 'bg-amber-400'
                    : 'bg-slate-500 animate-pulse'
              }`}
              aria-hidden="true"
            />
            <span className="text-slate-200">
              {goOnline === true
                ? 'GO ENGINE ONLINE'
                : goOnline === false
                  ? 'LOCAL ENGINE'
                  : 'PROBING ENGINE'}
            </span>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 sm:gap-3">
          <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B0F19]/75 backdrop-blur-md border border-white/10 text-xs text-slate-200">
            <span>{profile?.rankTitle ?? 'Flight Cadet'}</span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums text-[#F6B868] font-semibold">
              Best {highScore.toLocaleString()}
            </span>
          </div>

          <motion.button
            type="button"
            onClick={() => setPureHangarView((prev) => !prev)}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            transition={TACTILE_SPRING}
            aria-pressed={pureHangarView}
            title="Toggle unobstructed 3D aircraft inspection mode"
            className="h-10 px-3 inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#0B0F19]/82 hover:bg-[#141C2E] backdrop-blur-md text-xs font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#F6B868]"
          >
            {pureHangarView ? (
              <Eye className="w-4 h-4 text-[#F6B868]" aria-hidden="true" />
            ) : (
              <EyeOff className="w-4 h-4 text-slate-400" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {pureHangarView ? 'Show Briefing' : 'Inspect 3D'}
            </span>
          </motion.button>

          {currentUid ? (
            <motion.button
              type="button"
              onClick={onSignOut}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              transition={TACTILE_SPRING}
              title="Sign out"
              className="h-10 px-3 inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#0B0F19]/82 hover:bg-[#141C2E] backdrop-blur-md text-xs font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#F6B868]"
            >
              <span className="font-mono text-[#F6B868]">{callsign}</span>
              <LogOut className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            </motion.button>
          ) : (
            <motion.button
              type="button"
              disabled={signingIn}
              onClick={onSignIn}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              transition={TACTILE_SPRING}
              className="h-10 px-3.5 inline-flex items-center gap-2 rounded-lg border border-[#F6B868]/45 bg-[#F6B868]/15 hover:bg-[#F6B868]/25 backdrop-blur-md text-xs font-semibold text-[#F6B868] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{signingIn ? 'Signing in...' : 'Pilot Sign In'}</span>
            </motion.button>
          )}

          <motion.button
            type="button"
            onClick={onToggleMute}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.95 }}
            transition={TACTILE_SPRING}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="h-10 px-3 inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#0B0F19]/82 hover:bg-[#141C2E] backdrop-blur-md text-xs font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#F6B868]"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-slate-400" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#F6B868]" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{muted ? 'Sound Off' : 'Sound On'}</span>
          </motion.button>
        </div>
      </header>

      {/* Main Interactive FUI Overlay (pointer-events-none in center so 3D canvas can be orbited) */}
      <main className="relative z-10 pointer-events-none flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-4 lg:py-6 flex flex-col justify-between gap-6">
        <AnimatePresence mode="wait">
          {pureHangarView ? (
            <motion.div
              key="pure-hangar-bar"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.22 }}
              className="mt-auto pointer-events-auto flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0B0F19]/82 backdrop-blur-xl border border-white/12 p-4 shadow-2xl"
            >
              <div className="flex flex-wrap items-center gap-2">
                {CAMERA_OPTIONS.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => setCameraPreset(cam.id)}
                    className={`h-10 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F6B868] ${
                      cameraPreset === cam.id
                        ? 'bg-[#F6B868] text-[#0B0F19]'
                        : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{cam.label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setAfterburnerBoost((prev) => !prev)}
                  className={`h-10 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F6B868] ${
                    afterburnerBoost
                      ? 'bg-emerald-400 text-[#0B0F19]'
                      : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{afterburnerBoost ? 'Afterburner: MAX' : 'Test Afterburner'}</span>
                </button>
              </div>

              <motion.button
                type="button"
                onClick={onLaunch}
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.96 }}
                transition={TACTILE_SPRING}
                className="h-11 px-7 inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#F6B868] via-[#F2A66B] to-[#E88274] text-[#0B0F19] font-display text-2xl font-bold tracking-wide cursor-pointer shadow-[0_10px_28px_rgba(232,130,116,0.35)] focus-visible:outline-2 focus-visible:outline-white"
              >
                <Play className="w-5 h-5 fill-current" aria-hidden="true" />
                <span>Launch Sortie</span>
              </motion.button>
            </motion.div>
          ) : (
            <motion.div
              key="full-briefing-grid"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="my-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-end lg:items-center"
            >
              {/* Left Column: Compact Hero Cockpit Card + Interactive Hangar Deck */}
              <motion.section
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-auto lg:col-span-7 flex flex-col gap-4 max-w-2xl"
              >
                {/* Hero Headline over open 3D dawn canyon */}
                <div className="flex flex-col gap-2">
                  <div className="inline-flex w-fit items-center gap-2 px-2.5 py-1 rounded-md bg-[#0B0F19]/75 backdrop-blur-md border border-[#F6B868]/30">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F6B868]" aria-hidden="true" />
                    <span className="font-mono text-[11px] font-semibold tracking-wider uppercase text-[#F6B868]">
                      JF-35 Akatsuki · Stealth Bombing & Scroll-Hell
                    </span>
                  </div>
                  <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[0.95] text-white text-balance drop-shadow-[0_4px_18px_rgba(0,0,0,0.65)]">
                    Glide the dawn. Level the bunkers.
                  </h1>
                  <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl drop-shadow-[0_2px_10px_rgba(0,0,0,0.7)]">
                    Drag the live 3D airframe to inspect stealth geometry or fire the twin
                    afterburners. Lock your parabolic CCIP sight onto fortified bunkers, weave tank
                    curtains, and dominate the global rankings.
                  </p>
                </div>

                {/* Interactive 3D Hangar Camera & System Inspection Deck */}
                <div className="relative rounded-xl bg-[#0B0F19]/80 backdrop-blur-xl border border-white/12 p-4 flex flex-col gap-3 shadow-[0_18px_50px_rgba(0,0,0,0.48)]">
                  {/* FUI Corner Brackets */}
                  <span className="pointer-events-none absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-[#F6B868]/60 rounded-tl-xl" aria-hidden="true" />
                  <span className="pointer-events-none absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-[#F6B868]/60 rounded-br-xl" aria-hidden="true" />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-slate-300">
                      3D Hangar Deck · Drag Jet to Orbit · Scroll to Zoom
                    </span>
                    <button
                      type="button"
                      onClick={() => setAfterburnerBoost((prev) => !prev)}
                      aria-pressed={afterburnerBoost}
                      className={`h-8 px-2.5 rounded-md border text-[11px] font-mono font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F6B868] ${
                        afterburnerBoost
                          ? 'bg-emerald-400/20 border-emerald-400/60 text-emerald-300'
                          : 'bg-white/[0.05] border-white/12 text-slate-200 hover:bg-white/[0.1]'
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{afterburnerBoost ? 'AFTERBURNER: MAX' : 'IGNITE THRUST'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {/* Camera Presets */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CAMERA_OPTIONS.map((cam) => {
                        const active = cameraPreset === cam.id;
                        return (
                          <button
                            key={cam.id}
                            type="button"
                            onClick={() => setCameraPreset(cam.id)}
                            className={`h-9 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F6B868] ${
                              active
                                ? 'bg-[#F6B868] text-[#0B0F19] font-semibold'
                                : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
                            }`}
                          >
                            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{cam.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* System Inspection Presets */}
                    <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                      {SYSTEM_OPTIONS.map((sys) => {
                        const active = inspectSystem === sys.id;
                        return (
                          <button
                            key={sys.id}
                            type="button"
                            onClick={() => setInspectSystem(sys.id)}
                            className={`h-9 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                              active
                                ? 'bg-sky-400 text-[#0B0F19] font-semibold'
                                : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
                            }`}
                          >
                            {sys.id === 'ordnance' ? (
                              <Bomb className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : sys.id === 'defense' ? (
                              <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{sys.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <p className="font-mono text-[11px] text-slate-300 border-t border-white/10 pt-2">
                    {activeSpec}
                  </p>
                </div>

                {/* Mission Division Selector & Launch CTA */}
                <div className="flex flex-col gap-3 rounded-xl bg-[#0B0F19]/80 backdrop-blur-xl border border-white/12 p-4 shadow-[0_18px_50px_rgba(0,0,0,0.48)]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex p-1 rounded-lg bg-[#070A12] border border-white/10">
                      {(['sortie', 'endless'] as const).map((m) => {
                        const active = mode === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => onModeChange(m)}
                            className={`relative h-10 px-4 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#F6B868] ${
                              active ? 'text-[#0B0F19]' : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="briefing-mode-pill"
                                transition={TACTILE_SPRING}
                                className="absolute inset-0 rounded-md bg-gradient-to-r from-[#F6B868] to-[#E88A72] shadow-[0_2px_12px_rgba(246,184,104,0.35)]"
                              />
                            )}
                            <span className="relative z-10">
                              {m === 'sortie' ? '8-Sector Bombing Sortie' : 'Endless Escalation'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <motion.button
                      type="button"
                      onClick={onLaunch}
                      whileHover={{ scale: 1.03, y: -1 }}
                      whileTap={{ scale: 0.96 }}
                      transition={TACTILE_SPRING}
                      className="h-12 px-7 inline-flex items-center justify-center gap-2.5 rounded-lg bg-gradient-to-r from-[#F6B868] via-[#F2A66B] to-[#E88274] hover:brightness-110 text-[#0B0F19] font-display text-2xl font-bold tracking-wide cursor-pointer whitespace-nowrap shadow-[0_10px_28px_rgba(232,130,116,0.38)] focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <Play className="w-5 h-5 fill-current" aria-hidden="true" />
                      <span>Launch Sortie</span>
                    </motion.button>
                  </div>

                  <div className="flex flex-col gap-1 text-xs text-slate-300 border-t border-white/10 pt-2.5">
                    <div className="flex items-center gap-2">
                      <Keyboard className="w-4 h-4 text-[#F6B868] shrink-0" aria-hidden="true" />
                      <span>
                        WASD/Arrows: Dive & Airbrake · Space: Cannon · F/B: Mk-82 Bomb · C: Roll ·
                        Shift: Focus
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Mouse className="w-4 h-4 text-[#E88274] shrink-0" aria-hidden="true" />
                      <span>
                        Or Mouse to fly · Left-Click: Cannon · Right-Click: Drop Mk-82 · E: Flow EMP
                      </span>
                    </div>
                  </div>
                </div>
              </motion.section>

              {/* Right Column: FUI Global Rankings & Scoring Intel Dock */}
              <motion.aside
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-auto lg:col-span-5 relative bg-[#0B0F19]/82 backdrop-blur-xl border border-white/12 rounded-2xl p-5 sm:p-6 flex flex-col gap-5 shadow-[0_24px_70px_rgba(0,0,0,0.58)]"
              >
                <span className="pointer-events-none absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 border-[#F6B868]/60 rounded-tr-2xl" aria-hidden="true" />
                <span className="pointer-events-none absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 border-[#F6B868]/60 rounded-bl-2xl" aria-hidden="true" />

                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3.5">
                  <div className="inline-flex p-0.5 rounded-lg bg-[#070A12] border border-white/10">
                    <button
                      type="button"
                      onClick={() => setRightTab('rankings')}
                      className={`relative h-9 px-3 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#F6B868] ${
                        rightTab === 'rankings' ? 'text-[#0B0F19]' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {rightTab === 'rankings' && (
                        <motion.span
                          layoutId="briefing-tab-pill"
                          transition={TACTILE_SPRING}
                          className="absolute inset-0 rounded-md bg-gradient-to-r from-[#F6B868] to-[#E88A72]"
                        />
                      )}
                      <Trophy className="w-3.5 h-3.5 relative z-10" aria-hidden="true" />
                      <span className="relative z-10">Global Rankings</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightTab('briefing')}
                      className={`relative h-9 px-3 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#F6B868] ${
                        rightTab === 'briefing' ? 'text-[#0B0F19]' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {rightTab === 'briefing' && (
                        <motion.span
                          layoutId="briefing-tab-pill"
                          transition={TACTILE_SPRING}
                          className="absolute inset-0 rounded-md bg-gradient-to-r from-[#F6B868] to-[#E88A72]"
                        />
                      )}
                      <Crosshair className="w-3.5 h-3.5 relative z-10" aria-hidden="true" />
                      <span className="relative z-10">Scoring & Targets</span>
                    </button>
                  </div>

                  <span className="font-mono tabular-nums text-xs text-slate-300">
                    Best: {highScore.toLocaleString()}
                  </span>
                </div>

                {rightTab === 'rankings' ? (
                  <LeaderboardPanel
                    mode={mode}
                    entries={leaderboard}
                    loading={leaderboardLoading}
                    error={leaderboardError}
                    currentUid={currentUid}
                    callsign={callsign}
                    profile={profile}
                    signingIn={signingIn}
                    onRefresh={onRefreshLeaderboard}
                    onSignIn={onSignIn}
                    onSaveCallsign={onSaveCallsign}
                  />
                ) : (
                  <div className="flex flex-col gap-5">
                    <dl className="divide-y divide-white/[0.07] text-sm">
                      {SCORING_ROWS.map((row) => (
                        <div key={row.label} className="py-2 flex items-center justify-between gap-4">
                          <dt className="text-slate-200">{row.label}</dt>
                          <dd className={`font-mono tabular-nums font-bold ${row.tone}`}>{row.value}</dd>
                        </div>
                      ))}
                    </dl>

                    <div className="pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="flex flex-col gap-1">
                        <span className="font-semibold text-[#F6B868]">Command Bunkers</span>
                        <span className="text-slate-300">
                          Drop Mk-82 bombs when the CCIP sight locks emerald (+150).
                        </span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="font-semibold text-[#E88274]">Armored Tanks</span>
                        <span className="text-slate-300">
                          Fire orb curtains & drop Repair + Mk-82 refill orbs.
                        </span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="font-semibold text-sky-400">Allied Squads</span>
                        <span className="text-slate-300">
                          Keep blue rings clear of blast zones (+500 survival).
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
