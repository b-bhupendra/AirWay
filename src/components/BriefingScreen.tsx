'use client';

import {
  BookOpen,
  Calendar,
  Check,
  Flame,
  Gauge,
  Lock,
  LogIn,
  LogOut,
  Palette,
  Play,
  Radar,
  RotateCcw,
  SlidersHorizontal,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { COATING_CATALOG, PLUME_CATALOG, TRAIL_CATALOG } from '../game/progression';
import { LeaderboardEntry, PilotProfileData } from '../game/ranking';
import { getSortieAceTarget } from '../game/storage';
import {
  COMBO_TIERS,
  CosmeticCoatingId,
  CosmeticPlumeId,
  CosmeticTrailId,
  DailyState,
  GameMode,
  GameSettings,
  GraphicsQuality,
  ProgressionState,
  SCORING,
  TouchControlsMode,
  TouchHandedness,
  TouchScheme,
} from '../game/types';
import { CanyonStrikeMastery, StrikeTeam } from '../game/canyonStrike/types';
import { SkyDuelEncounter } from '../game/skyDuel/types';
import { UnifiedBestRecord } from '../game/unifiedOp';
import type { HangarCameraPreset, HangarHotspotId } from './BriefingHangarCanvas';
import { LeaderboardPanel } from './LeaderboardPanel';

const BriefingHangarCanvas = dynamic(
  () => import('./BriefingHangarCanvas').then((mod) => mod.BriefingHangarCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full bg-gradient-to-br from-[#2B2028] via-[#171B2B] to-[#0B0F1A] flex items-center justify-center">
        <span className="font-mono text-xs tracking-widest uppercase text-[#F6B868]/80">
          Preparing A-35 Warthog Hangar...
        </span>
      </div>
    ),
  }
);

export type HangarDrawerTab = 'loadout' | 'rankings' | 'intel' | 'settings' | null;
export type HangarMode = GameMode | 'canyon_strike' | 'sky_duel' | 'unified';

interface BriefingScreenProps {
  mode: GameMode;
  activeHangarMode: HangarMode;
  strikeTeam: StrikeTeam;
  strikeRoomCode: string;
  strikeMastery: CanyonStrikeMastery;
  skyEncounter: SkyDuelEncounter;
  skyBestSplashes: number;
  unifiedBest: UnifiedBestRecord;
  highScore: number;
  muted: boolean;
  settings: GameSettings;
  currentUid: string | null;
  callsign: string;
  profile: PilotProfileData | null;
  progression: ProgressionState;
  dailyState: DailyState;
  initialDrawer?: HangarDrawerTab;
  leaderboard: LeaderboardEntry[];
  leaderboardLoading: boolean;
  leaderboardError: string | null;
  signingIn: boolean;
  onHangarModeChange: (mode: HangarMode) => void;
  onStrikeTeamChange: (team: StrikeTeam) => void;
  onStrikeRoomCodeChange: (code: string) => void;
  onSkyEncounterChange: (encounter: SkyDuelEncounter) => void;
  onToggleMute: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onLaunch: () => void;
  onLaunchDaily: () => void;
  onEquipCoating: (id: CosmeticCoatingId) => void;
  onEquipPlume: (id: CosmeticPlumeId) => void;
  onEquipTrail: (id: CosmeticTrailId) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onRefreshLeaderboard: () => void;
  onSaveCallsign: (next: string) => Promise<void>;
}

const TACTILE_SPRING = { type: 'spring', stiffness: 450, damping: 28 } as const;

export function BriefingScreen({
  mode,
  activeHangarMode,
  strikeTeam,
  strikeRoomCode,
  strikeMastery,
  skyEncounter,
  skyBestSplashes,
  unifiedBest,
  highScore,
  muted,
  settings,
  currentUid,
  callsign,
  profile,
  progression,
  dailyState,
  initialDrawer = null,
  leaderboard,
  leaderboardLoading,
  leaderboardError,
  signingIn,
  onHangarModeChange,
  onStrikeTeamChange,
  onStrikeRoomCodeChange,
  onSkyEncounterChange,
  onToggleMute,
  onUpdateSettings,
  onLaunch,
  onLaunchDaily,
  onEquipCoating,
  onEquipPlume,
  onEquipTrail,
  onSignIn,
  onSignOut,
  onRefreshLeaderboard,
  onSaveCallsign,
}: BriefingScreenProps) {
  const [drawer, setDrawer] = useState<HangarDrawerTab>(initialDrawer);
  const [activeHotspot, setActiveHotspot] = useState<HangarHotspotId>(null);
  const [cameraPreset, setCameraPreset] = useState<HangarCameraPreset>('cruise');
  const [afterburnerBoost, setAfterburnerBoost] = useState(false);

  const handleSelectHotspot = (id: HangarHotspotId) => {
    setActiveHotspot(id);
    if (id === 'nose') setCameraPreset('cockpit');
    else if (id === 'bay') setCameraPreset('ordnance');
    else if (id === 'nozzles') setCameraPreset('exhaust');
    else setCameraPreset('cruise');
  };

  const toggleDrawer = (target: Exclude<HangarDrawerTab, null>) => {
    setDrawer((prev) => (prev === target ? null : target));
  };

  const rankLabel = profile?.rankTitle ?? 'Flight Cadet';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0B0F1A] text-slate-100 flex flex-col justify-between">
      {/* Full-Bleed Unobstructed 3D Hangar Canvas */}
      <div className="fixed inset-0 z-0">
        <BriefingHangarCanvas
          cameraPreset={cameraPreset}
          activeHotspot={activeHotspot}
          equippedCosmetics={progression.equippedCosmetics}
          afterburnerBoost={afterburnerBoost}
          showHotspots={drawer === null}
          reducedMotionOverride={settings.reducedMotion}
          onSelectHotspot={handleSelectHotspot}
          onToggleAfterburner={() => setAfterburnerBoost((prev) => !prev)}
        />
      </div>

      {/* Subtle Top/Bottom Vignette Scrims (center stays crystal clear for 3D airframe) */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-28 z-[1] bg-gradient-to-b from-[#090D16]/80 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 h-60 z-[1] bg-gradient-to-t from-[#090D16]/92 via-[#090D16]/55 to-transparent"
        aria-hidden="true"
      />

      {/* Minimal Top Bar — Zero telemetry dots, zero pill clutter */}
      <header className="relative z-20 pointer-events-none w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 pt-4 flex items-center justify-between gap-3">
        <div className="pointer-events-auto flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <Radar className="w-5 h-5 text-[#F6B868]" aria-hidden="true" />
            <span className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white whitespace-nowrap drop-shadow">
              TimeOut: Warthog
            </span>
          </div>
          <span className="hidden md:inline text-xs font-mono text-slate-300/90">
            {rankLabel} · Best {highScore.toLocaleString()} · Base{' '}
            <strong className="text-[#F6B868]">x{progression.baseMultiplier.toFixed(1)}</strong>
          </span>
        </div>

        <nav className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => toggleDrawer('loadout')}
            className={`h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              drawer === 'loadout'
                ? 'bg-[#F6B868] border-[#F6B868] text-[#0B0F19]'
                : 'bg-[#0B0F19]/82 border-white/12 text-slate-100 hover:bg-[#151E30]'
            }`}
          >
            <Palette className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Loadout</span>
          </button>

          <button
            type="button"
            onClick={() => toggleDrawer('rankings')}
            className={`h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              drawer === 'rankings'
                ? 'bg-[#F6B868] border-[#F6B868] text-[#0B0F19]'
                : 'bg-[#0B0F19]/82 border-white/12 text-slate-100 hover:bg-[#151E30]'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Rankings</span>
          </button>

          <button
            type="button"
            onClick={() => toggleDrawer('intel')}
            className={`h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              drawer === 'intel'
                ? 'bg-[#F6B868] border-[#F6B868] text-[#0B0F19]'
                : 'bg-[#0B0F19]/82 border-white/12 text-slate-100 hover:bg-[#151E30]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Intel</span>
          </button>

          <button
            type="button"
            onClick={() => toggleDrawer('settings')}
            aria-label="Flight settings"
            className={`h-9 w-9 inline-flex items-center justify-center rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              drawer === 'settings'
                ? 'bg-[#F6B868] border-[#F6B868] text-[#0B0F19]'
                : 'bg-[#0B0F19]/82 border-white/12 text-slate-100 hover:bg-[#151E30]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          </button>

          {currentUid ? (
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#0B0F19]/82 hover:bg-[#151E30] text-xs font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="font-mono text-[#F6B868]">{callsign}</span>
              <LogOut className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={onSignIn}
              className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#F6B868]/45 bg-[#F6B868]/15 hover:bg-[#F6B868]/25 text-xs font-semibold text-[#F6B868] transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{signingIn ? 'Signing in...' : 'Sign In'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-white/12 bg-[#0B0F19]/82 hover:bg-[#151E30] text-slate-200 transition-colors cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-slate-400" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#F6B868]" aria-hidden="true" />
            )}
          </button>
        </nav>
      </header>

      {/* Bottom Hangar Command Deck — Leaves center 3D JF-35 completely unobstructed */}
      <footer className="relative z-10 pointer-events-none w-full max-w-5xl mx-auto px-4 sm:px-6 pb-5 flex flex-col gap-3">
        {/* Subtle 3D orbit controls helper row */}
        <div className="pointer-events-auto flex items-center justify-between text-[11px] font-mono text-slate-300/85">
          <div className="flex items-center gap-2">
            <span>Drag jet to orbit · Click pins to inspect</span>
            {cameraPreset !== 'cruise' && (
              <button
                type="button"
                onClick={() => handleSelectHotspot(null)}
                className="inline-flex items-center gap-1 text-[#F6B868] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset view
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setAfterburnerBoost((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] transition-colors cursor-pointer ${
              afterburnerBoost
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                : 'bg-[#0B0F19]/75 border-white/12 text-slate-200 hover:bg-[#151E30]'
            }`}
          >
            <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{afterburnerBoost ? 'Afterburner MAX' : 'Test Afterburner'}</span>
          </button>
        </div>

        {/* 3-Slot Rolling Tactical Directives Strip directly above Launch CTA */}
        <div className="pointer-events-auto grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {progression.activeDirectives.map((dir) => {
            const pct = Math.min(100, Math.round((dir.progress / Math.max(1, dir.target)) * 100));
            return (
              <div
                key={dir.id}
                className={`rounded-xl border px-3.5 py-2.5 bg-[#0B0F19]/86 transition-colors ${
                  dir.completed ? 'border-emerald-400/50' : 'border-white/12'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white truncate">{dir.title}</span>
                  <span
                    className={`font-mono text-[11px] font-bold shrink-0 ${
                      dir.completed ? 'text-emerald-400' : 'text-[#F6B868]'
                    }`}
                  >
                    {dir.completed ? 'DONE' : `${dir.progress}/${dir.target}`}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 truncate mt-0.5">{dir.description}</p>
                <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-2">
                  <div
                    className={`h-full transition-[width] duration-300 ${
                      dir.completed ? 'bg-emerald-400' : 'bg-[#F6B868]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Launch Strip: Mode Toggle + Dominant Sunrise-Amber Launch Sortie CTA */}
        <div className="pointer-events-auto rounded-2xl bg-[#0B0F19]/90 border border-white/12 px-4 py-3 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 shadow-2xl">
          <div className="flex flex-col gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex flex-wrap p-1 rounded-lg bg-[#060911] border border-white/10 gap-0.5">
                {(['unified', 'sortie', 'endless', 'canyon_strike', 'sky_duel'] as const).map((m) => {
                  const active = activeHangarMode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onHangarModeChange(m)}
                      className={`relative h-9 px-3 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        active ? 'text-[#0B0F19]' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="hangar-mode-pill"
                          transition={TACTILE_SPRING}
                          className="absolute inset-0 rounded-md bg-gradient-to-r from-[#F6B868] to-[#E88A72]"
                        />
                      )}
                      <span className="relative z-10">
                        {m === 'unified'
                          ? 'Unified Op'
                          : m === 'sortie'
                            ? '8-Sector Sortie'
                            : m === 'endless'
                              ? 'Endless'
                              : m === 'canyon_strike'
                                ? 'Canyon Strike 3v3'
                                : 'Sky Duel 3D'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeHangarMode === 'canyon_strike' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex p-0.5 rounded-lg bg-[#060911] border border-white/10 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => onStrikeTeamChange('attackers')}
                      className={`px-2.5 h-8 rounded-md transition cursor-pointer ${
                        strikeTeam === 'attackers'
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Attackers
                    </button>
                    <button
                      type="button"
                      onClick={() => onStrikeTeamChange('defenders')}
                      className={`px-2.5 h-8 rounded-md transition cursor-pointer ${
                        strikeTeam === 'defenders'
                          ? 'bg-sky-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Defenders
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={6}
                    value={strikeRoomCode}
                    onChange={(e) =>
                      onStrikeRoomCodeChange(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                    }
                    placeholder="Room 4-6 (opt)"
                    aria-label="Optional squad room code"
                    className="h-9 w-36 px-2.5 rounded-lg bg-[#060911] border border-white/12 text-xs font-mono uppercase text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#F6B868]"
                  />
                </div>
              )}

              {activeHangarMode === 'sky_duel' && (
                <div className="inline-flex p-0.5 rounded-lg bg-[#060911] border border-white/10 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => onSkyEncounterChange('dogfight')}
                    className={`px-2.5 h-8 rounded-md transition cursor-pointer ${
                      skyEncounter === 'dogfight'
                        ? 'bg-[#42F5C5] text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Dogfight
                  </button>
                  <button
                    type="button"
                    onClick={() => onSkyEncounterChange('fortress')}
                    className={`px-2.5 h-8 rounded-md transition cursor-pointer ${
                      skyEncounter === 'fortress'
                        ? 'bg-red-500 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Fortress Boss
                  </button>
                </div>
              )}
            </div>

            <div className="text-xs text-slate-300 leading-snug">
              {activeHangarMode === 'unified' ? (
                <span>
                  <strong className="text-[#F6B868]">OP OBSIDIAN:</strong> I Breach → II Strike 3v3 → III Dogfight → IV Fortress Boss ·{' '}
                  <strong className="font-mono text-[#42F5C5]">
                    {unifiedBest.bestRank ? `Rank ${unifiedBest.bestRank} · ` : ''}
                    Best {unifiedBest.bestScore.toLocaleString()}
                  </strong>
                  {unifiedBest.opsCompleted > 0 && (
                    <span className="text-emerald-300 font-mono"> · {unifiedBest.opsCompleted} Won</span>
                  )}
                </span>
              ) : activeHangarMode === 'sortie' ? (
                <span>
                  Breach Command Bunkers &amp; Sector 8 Fortress ·{' '}
                  <strong className="font-mono text-[#F6B868] inline-flex items-center gap-0.5">
                    <Star className="w-3 h-3 fill-current" />
                    Ace {getSortieAceTarget('sortie', false).toLocaleString()}
                  </strong>
                </span>
              ) : activeHangarMode === 'endless' ? (
                <span>
                  Escalate through Dreadnought waves · Best:{' '}
                  <strong className="font-mono text-[#F6B868]">
                    {progression.bestEndlessDistance.toLocaleString()}m (S{progression.bestEndlessSector})
                  </strong>
                </span>
              ) : activeHangarMode === 'canyon_strike' ? (
                <span>
                  First-to-7 Tactical 3v3 CAS · Plant/Defuse Sites A &amp; B · CS Buy Economy ·{' '}
                  <strong className="font-mono text-emerald-300">
                    {strikeMastery.matchesWon}W · {strikeMastery.totalKills} Kills
                  </strong>
                </span>
              ) : (
                <span>
                  TS/SCI Aerial Ops · {skyEncounter === 'fortress' ? 'OBSIDIAN-7 SWBM Fortress Assault' : 'High-G Coastal Dogfight & Wave 2 Fortress'} · Best:{' '}
                  <strong className="font-mono text-[#42F5C5]">
                    {skyBestSplashes} Splashes
                  </strong>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeHangarMode !== 'canyon_strike' &&
              activeHangarMode !== 'sky_duel' &&
              activeHangarMode !== 'unified' && (
              <button
                type="button"
                disabled={dailyState.attemptsUsed >= dailyState.maxAttempts}
                onClick={onLaunchDaily}
                title={`Daily Seeded Sortie (${dailyState.dateKey}) · ${Math.max(
                  0,
                  dailyState.maxAttempts - dailyState.attemptsUsed
                )} tries left · 7-day forgiving streak`}
                className={`h-12 px-3.5 rounded-xl border text-left flex flex-col justify-center transition-colors whitespace-nowrap ${
                  dailyState.attemptsUsed >= dailyState.maxAttempts
                    ? 'bg-white/[0.03] border-white/10 text-slate-500 cursor-not-allowed'
                    : 'bg-[#121A2B]/90 hover:bg-[#1A253D] border-sky-400/50 text-sky-200 cursor-pointer'
                }`}
              >
                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  <Calendar className="w-3 h-3" />
                  Daily Sortie
                  {dailyState.streakDays > 0 && (
                    <span className="text-amber-300 ml-1">· {dailyState.streakDays}d</span>
                  )}
                </span>
                <span className="font-mono text-[10px] text-slate-300">
                  {dailyState.attemptsUsed >= dailyState.maxAttempts
                    ? `Best ${dailyState.bestScore.toLocaleString()} · Done`
                    : `${dailyState.maxAttempts - dailyState.attemptsUsed}/${dailyState.maxAttempts} tries · Seed #${dailyState.seed % 10000}`}
                </span>
              </button>
            )}

            <motion.button
              type="button"
              onClick={onLaunch}
              whileHover={{ scale: 1.03, y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={TACTILE_SPRING}
              className="h-12 px-7 inline-flex items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-[#F6B868] via-[#F2A66B] to-[#E88274] hover:brightness-110 text-[#0B0F19] font-display text-2xl font-bold tracking-wide cursor-pointer whitespace-nowrap shadow-[0_10px_28px_rgba(246,184,104,0.36)] focus-visible:outline-2 focus-visible:outline-white"
            >
              <Play className="w-5 h-5 fill-current" aria-hidden="true" />
              <span>
                {activeHangarMode === 'unified'
                  ? 'Launch Unified Op'
                  : activeHangarMode === 'canyon_strike'
                    ? 'Launch 3v3 Strike'
                    : activeHangarMode === 'sky_duel'
                      ? 'Launch Sky Duel'
                      : 'Launch Sortie'}
              </span>
            </motion.button>
          </div>
        </div>
      </footer>

      {/* Slide-Out Drawers: Loadout & Cosmetics | Global Rankings | Tactical Intel */}
      <AnimatePresence>
        {drawer && (
          <motion.aside
            key={drawer}
            initial={{ x: '100%', opacity: 0.5 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.5 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="fixed top-0 right-0 bottom-0 z-30 w-full max-w-md bg-[#0B0F19]/96 border-l border-white/12 shadow-[0_0_60px_rgba(0,0,0,0.72)] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="flex flex-col">
                <span className="font-mono text-[10px] uppercase tracking-widest text-[#F6B868]">
                  A-35 Warthog Akatsuki Hangar
                </span>
                <h2 className="font-display text-2xl font-bold text-white leading-tight">
                  {drawer === 'loadout'
                    ? 'Cosmetics & Airframe Loadout'
                    : drawer === 'rankings'
                      ? 'Global Pilot Rankings'
                      : drawer === 'settings'
                        ? 'Flight & Graphics Settings'
                        : 'Tactical Intel & Scoring'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                aria-label="Close drawer"
                className="h-9 w-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-6">
              {drawer === 'loadout' && (
                <>
                  <div className="rounded-xl bg-white/[0.04] border border-white/10 px-4 py-3 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Account Base Multiplier
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Complete all 3 Directives to raise permanently (+0.1x up to 3.0x)
                      </div>
                    </div>
                    <span className="font-mono text-xl font-bold text-[#F6B868]">
                      x{progression.baseMultiplier.toFixed(1)}
                    </span>
                  </div>

                  {/* RAM Coatings */}
                  <section className="flex flex-col gap-2.5">
                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                      Stealth RAM Coating (Live 3D Preview)
                    </h3>
                    <div className="grid grid-cols-1 gap-2">
                      {COATING_CATALOG.map((item) => {
                        const unlocked = progression.unlockedCoatings.includes(item.id);
                        const equipped = progression.equippedCosmetics.coating === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={!unlocked}
                            onClick={() => unlocked && onEquipCoating(item.id)}
                            className={`p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                              equipped
                                ? 'bg-[#F6B868]/14 border-[#F6B868] cursor-pointer'
                                : unlocked
                                  ? 'bg-white/[0.03] border-white/10 hover:bg-white/[0.08] cursor-pointer'
                                  : 'bg-white/[0.02] border-white/[0.05] opacity-60 cursor-not-allowed'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className="w-8 h-8 rounded-lg border border-white/25 shrink-0"
                                style={{
                                  background: `linear-gradient(135deg, ${item.swatchHex}, ${item.accentHex})`,
                                }}
                              />
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-white truncate">
                                  {item.name}
                                </div>
                                <div className="text-[11px] text-slate-400 truncate">
                                  {unlocked ? item.tagline : item.unlockRequirement}
                                </div>
                              </div>
                            </div>
                            {equipped ? (
                              <Check className="w-4 h-4 text-[#F6B868] shrink-0" />
                            ) : !unlocked ? (
                              <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Afterburner Plumes */}
                  <section className="flex flex-col gap-2.5">
                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                      Afterburner Plume Spectrum
                    </h3>
                    <div className="grid grid-cols-1 gap-2">
                      {PLUME_CATALOG.map((item) => {
                        const unlocked = progression.unlockedPlumes.includes(item.id);
                        const equipped = progression.equippedCosmetics.plume === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={!unlocked}
                            onClick={() => unlocked && onEquipPlume(item.id)}
                            className={`p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                              equipped
                                ? 'bg-[#F6B868]/14 border-[#F6B868] cursor-pointer'
                                : unlocked
                                  ? 'bg-white/[0.03] border-white/10 hover:bg-white/[0.08] cursor-pointer'
                                  : 'bg-white/[0.02] border-white/[0.05] opacity-60 cursor-not-allowed'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className="w-8 h-8 rounded-lg border border-white/25 shrink-0"
                                style={{
                                  background: `linear-gradient(135deg, ${item.swatchHex}, ${item.accentHex})`,
                                }}
                              />
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-white truncate">
                                  {item.name}
                                </div>
                                <div className="text-[11px] text-slate-400 truncate">
                                  {unlocked ? item.tagline : item.unlockRequirement}
                                </div>
                              </div>
                            </div>
                            {equipped ? (
                              <Check className="w-4 h-4 text-[#F6B868] shrink-0" />
                            ) : !unlocked ? (
                              <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Wingtip Trails */}
                  <section className="flex flex-col gap-2.5">
                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                      Wingtip Condensation Trail
                    </h3>
                    <div className="grid grid-cols-1 gap-2">
                      {TRAIL_CATALOG.map((item) => {
                        const unlocked = progression.unlockedTrails.includes(item.id);
                        const equipped = progression.equippedCosmetics.trail === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={!unlocked}
                            onClick={() => unlocked && onEquipTrail(item.id)}
                            className={`p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                              equipped
                                ? 'bg-[#F6B868]/14 border-[#F6B868] cursor-pointer'
                                : unlocked
                                  ? 'bg-white/[0.03] border-white/10 hover:bg-white/[0.08] cursor-pointer'
                                  : 'bg-white/[0.02] border-white/[0.05] opacity-60 cursor-not-allowed'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className="w-8 h-8 rounded-lg border border-white/25 shrink-0"
                                style={{
                                  background: `linear-gradient(135deg, ${item.swatchHex}, ${item.accentHex})`,
                                }}
                              />
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-white truncate">
                                  {item.name}
                                </div>
                                <div className="text-[11px] text-slate-400 truncate">
                                  {unlocked ? item.tagline : item.unlockRequirement}
                                </div>
                              </div>
                            </div>
                            {equipped ? (
                              <Check className="w-4 h-4 text-[#F6B868] shrink-0" />
                            ) : !unlocked ? (
                              <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                  {/* Canyon Strike 3v3 Fuselage Kill-Mark Stencils */}
                  <section className="flex flex-col gap-2.5">
                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-amber-300">
                      Canyon Strike 3v3 · Kill-Mark Stencils
                    </h3>
                    <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-300">
                        <div>Matches Won: {strikeMastery.matchesWon}</div>
                        <div>Total Kills: {strikeMastery.totalKills}</div>
                        <div>Rail Snipes: {strikeMastery.railSnipes}/3</div>
                        <div>Airbrake Crits: {strikeMastery.airbrakeOneBursts}/5</div>
                        <div>Ninja Defuses: {strikeMastery.ninjaDefuses}/1</div>
                        <div>1vX Clutches: {strikeMastery.clutchesWon}/1</div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/10">
                        {[
                          'Rail Sniper Ace',
                          'Snap-Turn Marksman',
                          'Ghost Defuser',
                          '1vX Clutch Star',
                          'Canyon Strike Victor',
                        ].map((stencil) => {
                          const unlocked = strikeMastery.unlockedStencils.includes(stencil);
                          return (
                            <span
                              key={stencil}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                                unlocked
                                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                                  : 'bg-white/[0.02] border-white/10 text-slate-500'
                              }`}
                            >
                              {unlocked ? '★ ' : '· '}
                              {stencil}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </section>
                </>
              )}

              {drawer === 'rankings' && (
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
              )}

              {drawer === 'intel' && (
                <div className="flex flex-col gap-5 text-xs">
                  <section className="flex flex-col gap-2">
                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-[#F6B868]">
                      Real Combo Multiplier Tiers
                    </h3>
                    <div className="divide-y divide-white/[0.07] rounded-xl bg-white/[0.03] border border-white/10 px-3">
                      {COMBO_TIERS.filter((t) => t.threshold > 0).map((t) => (
                        <div key={t.threshold} className="py-2 flex items-center justify-between">
                          <span className="text-slate-200 font-medium">
                            {t.threshold}+ Hits · {t.title}
                          </span>
                          <span className="font-mono font-bold text-[#F6B868]">
                            {t.multiplier.toFixed(1)}x
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="flex flex-col gap-2">
                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-[#F6B868]">
                      Base Target Values (Multiplied Live)
                    </h3>
                    <dl className="divide-y divide-white/[0.07] rounded-xl bg-white/[0.03] border border-white/10 px-3">
                      <div className="py-2 flex justify-between">
                        <dt className="text-slate-300">Command Fortress Boss</dt>
                        <dd className="font-mono font-bold text-amber-300">
                          +{SCORING.BOSS_DESTROYED}
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between">
                        <dt className="text-slate-300">Command Bunker / Direct Mk-82</dt>
                        <dd className="font-mono font-bold text-emerald-400">
                          +{SCORING.BUNKER_DESTROYED} / +{SCORING.BOMB_DIRECT_HIT}
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between">
                        <dt className="text-slate-300">Armored Tank / Elite Tank</dt>
                        <dd className="font-mono font-bold text-amber-400">
                          +{SCORING.TANK_DESTROYED} / +{SCORING.ELITE_TANK_DESTROYED}
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between">
                        <dt className="text-slate-300">Fuel Depot Chain Pop</dt>
                        <dd className="font-mono font-bold text-orange-400">+50 → +500</dd>
                      </div>
                      <div className="py-2 flex justify-between">
                        <dt className="text-slate-300">Graze / Dive Skim Bonus</dt>
                        <dd className="font-mono font-bold text-cyan-300">
                          +{SCORING.GRAZE_BONUS} · x1.5 Skim
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between">
                        <dt className="text-slate-300">Friendly Fire</dt>
                        <dd className="font-mono font-bold text-rose-400">
                          Combo Reset + 1.5s Jam (No Score Tax)
                        </dd>
                      </div>
                    </dl>
                  </section>

                  <section className="flex flex-col gap-2 text-slate-300 leading-relaxed">
                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-[#F6B868]">
                      Flight Controls & Combat Loop
                    </h3>
                    <p>
                      <strong className="text-white">WASD / Arrows or Mouse:</strong> Fly, Dive
                      Boost (W for x1.5 Skim), Airbrake (S).
                    </p>
                    <p>
                      <strong className="text-white">Space / Left-Click:</strong> GAU-8 30mm Cannon
                      (0 bullet tax; rewarded via Sector Accuracy Bonus).
                    </p>
                    <p>
                      <strong className="text-white">F / B / Right-Click:</strong> Drop Mk-82 Bomb
                      onto live CCIP sight.
                    </p>
                    <p>
                      <strong className="text-white">C / Shift / E:</strong> Barrel Roll · Precision
                      Focus · Fever EMP Detonation.
                    </p>
                  </section>
                  <section className="flex flex-col gap-2 text-slate-300 leading-relaxed">
                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-[#F6B868]">
                      Canyon Strike 3v3 Tactical Rules
                    </h3>
                    <p>
                      <strong className="text-white">Sites A &amp; B Plant/Defuse:</strong> Hold{' '}
                      <span className="font-mono text-amber-300">Shift</span> inside a site ring to
                      arm (3.5s, or 1.5s if friendly infantry secured the perimeter) or defuse
                      (5.0s, or 2.5s with EOD Decryptor).
                    </p>
                    <p>
                      <strong className="text-white">CS Buy Menu &amp; Utility:</strong> Press{' '}
                      <span className="font-mono text-amber-300">B</span> during the 12s buy phase.
                      Use <span className="font-mono text-amber-300">Q</span> Chaff Cloud,{' '}
                      <span className="font-mono text-amber-300">R</span> Solar EMP Flash,{' '}
                      <span className="font-mono text-amber-300">F</span> Napalm Mk-82, and{' '}
                      <span className="font-mono text-amber-300">E</span> to assume control of an
                      alive AI wingman if downed.
                    </p>
                  </section>
                </div>
              )}

              {drawer === 'settings' && (
                <div className="flex flex-col gap-4 text-xs">
                  <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-white">Graphics Quality</div>
                        <div className="text-[11px] text-slate-400">
                          Scales DPR, shadows, and canyon visual detail
                        </div>
                      </div>
                      <div className="inline-flex rounded-lg bg-[#060911] border border-white/10 p-0.5">
                        {(
                          [
                            ['performance', 'Perf'],
                            ['balanced', 'Balanced'],
                            ['high', 'High'],
                          ] as Array<[GraphicsQuality, string]>
                        ).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => onUpdateSettings({ graphicsQuality: value })}
                            className={`px-2.5 h-7 rounded-md font-semibold cursor-pointer ${
                              settings.graphicsQuality === value
                                ? 'bg-[#F6B868] text-[#0B0F19]'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
                      <div>
                        <div className="font-semibold text-white">Touch Controls</div>
                        <div className="text-[11px] text-slate-400">
                          Multitouch virtual stick & fire buttons
                        </div>
                      </div>
                      <div className="inline-flex rounded-lg bg-[#060911] border border-white/10 p-0.5">
                        {(
                          [
                            ['auto', 'Auto'],
                            ['always', 'Always'],
                            ['off', 'Off'],
                          ] as Array<[TouchControlsMode, string]>
                        ).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => onUpdateSettings({ touchControlsMode: value })}
                            className={`px-2.5 h-7 rounded-md font-semibold cursor-pointer ${
                              settings.touchControlsMode === value
                                ? 'bg-[#F6B868] text-[#0B0F19]'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
                      <div>
                        <div className="font-semibold text-white">Touch Control Style</div>
                        <div className="text-[11px] text-slate-400">
                          One-Thumb drag + auto-fire or dual virtual stick
                        </div>
                      </div>
                      <div className="inline-flex rounded-lg bg-[#060911] border border-white/10 p-0.5">
                        {(
                          [
                            ['one_thumb', '1-Thumb'],
                            ['two_thumb', '2-Thumb'],
                          ] as Array<[TouchScheme, string]>
                        ).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => onUpdateSettings({ touchScheme: value })}
                            className={`px-2.5 h-7 rounded-md font-semibold cursor-pointer ${
                              settings.touchScheme === value
                                ? 'bg-[#F6B868] text-[#0B0F19]'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
                      <div>
                        <div className="font-semibold text-white">Touch Handedness</div>
                        <div className="text-[11px] text-slate-400">
                          Choose flight stick &amp; action button side
                        </div>
                      </div>
                      <div className="inline-flex rounded-lg bg-[#060911] border border-white/10 p-0.5">
                        {(
                          [
                            ['right', 'Right'],
                            ['left', 'Left'],
                          ] as Array<[TouchHandedness, string]>
                        ).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => onUpdateSettings({ touchHandedness: value })}
                            className={`px-3 h-7 rounded-md font-semibold cursor-pointer ${
                              settings.touchHandedness === value
                                ? 'bg-[#F6B868] text-[#0B0F19]'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ reducedMotion: !settings.reducedMotion })}
                    className="flex items-center justify-between rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 px-4 py-3 cursor-pointer"
                  >
                    <div className="text-left">
                      <div className="font-semibold text-white">Reduced Motion &amp; Shake</div>
                      <div className="text-[11px] text-slate-400">
                        Softens camera shake and hangar hover motion
                      </div>
                    </div>
                    <span
                      className={`font-mono font-bold ${
                        settings.reducedMotion ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {settings.reducedMotion ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ reduceFlashes: !settings.reduceFlashes })}
                    className="flex items-center justify-between rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 px-4 py-3 cursor-pointer"
                  >
                    <div className="text-left">
                      <div className="font-semibold text-white">Reduce Screen Flashes</div>
                      <div className="text-[11px] text-slate-400">
                        Dims impact, Fever, and EMP brightness spikes
                      </div>
                    </div>
                    <span
                      className={`font-mono font-bold ${
                        settings.reduceFlashes ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {settings.reduceFlashes ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ showSubtitles: !settings.showSubtitles })}
                    className="flex items-center justify-between rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 px-4 py-3 cursor-pointer"
                  >
                    <div className="text-left">
                      <div className="font-semibold text-white">Audio Callout Subtitles</div>
                      <div className="text-[11px] text-slate-400">
                        Displays tactical warnings &amp; Overdrive cues as captions
                      </div>
                    </div>
                    <span
                      className={`font-mono font-bold ${
                        settings.showSubtitles ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {settings.showSubtitles ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ showPerfOverlay: !settings.showPerfOverlay })
                    }
                    className="flex items-center justify-between rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 px-4 py-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 text-left">
                      <Gauge className="w-4 h-4 text-slate-400 shrink-0" />
                      <div>
                        <div className="font-semibold text-white">Developer Perf Overlay</div>
                        <div className="text-[11px] text-slate-400">
                          Show simulation step time & spatial hash counters
                        </div>
                      </div>
                    </div>
                    <span
                      className={`font-mono font-bold ${
                        settings.showPerfOverlay ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {settings.showPerfOverlay ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
