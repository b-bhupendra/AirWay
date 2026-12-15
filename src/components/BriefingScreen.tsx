'use client';

import {
  Crosshair,
  Keyboard,
  LogIn,
  LogOut,
  Mouse,
  Pause,
  Play,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useRef, useState } from 'react';
import { LeaderboardEntry, PilotProfileData } from '../game/ranking';
import { GameMode, SCORING } from '../game/types';
import { LeaderboardPanel } from './LeaderboardPanel';

const HERO_IMAGE_URL = '/assets/images/warthog_briefing_hero_1797329921314.jpg';
const STEALTH_JET_VIDEO_URL = '/assets/aistudio/m2-res_1920p_0e4e24fb.mp4';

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
  const [videoPaused, setVideoPaused] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const togglePreviewVideo = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play();
      setVideoPaused(false);
    } else {
      vid.pause();
      setVideoPaused(true);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-y-auto bg-[#131726] text-slate-100 flex flex-col">
      {/* Mount Fuji Sunrise-to-Sunset Atmospheric Backdrop with measured contrast scrim */}
      <div className="fixed inset-0 z-0 bg-gradient-to-br from-[#2B2028] via-[#171B2B] to-[#101422]">
        <img
          src={HERO_IMAGE_URL}
          alt="Sunlit desert canyon horizon glowing in Mount Fuji sunrise-to-sunset tones"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center opacity-35"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#111524]/95 via-[#181B2B]/80 to-[#241B26]/86"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#111524] via-transparent to-[#2D1F28]/60"
          aria-hidden="true"
        />
      </div>

      {/* Clean Single-Line Top Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-6 lg:px-10 py-4 flex items-center justify-between gap-4">
        <div className="font-display text-2xl font-bold tracking-wide text-slate-100 whitespace-nowrap shrink-0">
          TimeOut: Warthog
        </div>

        <div className="flex items-center gap-3 sm:gap-5">
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-300">
            <span>{profile?.rankTitle ?? 'Precision Bombing'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#F6B868] font-semibold">
              Best {highScore.toLocaleString()}
            </span>
          </div>

          {currentUid ? (
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              className="h-9 px-3 inline-flex items-center gap-2 rounded-md border border-slate-700/80 bg-[#181E30]/85 hover:bg-slate-800 text-xs font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="font-mono text-[#F6B868]">{callsign}</span>
              <LogOut className="w-3.5 h-3.5 text-slate-400" />
            </button>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={onSignIn}
              className="h-9 px-3.5 inline-flex items-center gap-2 rounded-md border border-[#F6B868]/45 bg-[#F6B868]/12 hover:bg-[#F6B868]/22 text-xs font-semibold text-[#F6B868] transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{signingIn ? 'Signing in...' : 'Pilot Sign In'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            className="h-9 px-3 inline-flex items-center gap-2 rounded-md border border-slate-700/80 bg-[#181E30]/85 hover:bg-slate-800 text-xs font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#F6B868]"
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-[#F6B868]" />}
            <span className="hidden sm:inline">{muted ? 'Sound Off' : 'Sound On'}</span>
          </button>
        </div>
      </header>

      {/* Main 2-Column Briefing + Global Rankings Layout */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-6 lg:px-10 py-4 lg:py-7 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center">
        {/* Left Column: Stealth Jet Showcase, Mission Objective, Mode Selector & Launch CTA */}
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-7 flex flex-col gap-5"
        >
          <div className="flex flex-col gap-2.5">
            <p className="text-xs font-semibold tracking-wider text-[#F6B868]">
              JF-35 Akatsuki · 5th-Gen Stealth Bombing & Scroll-Hell Sortie
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[0.98] text-white text-balance">
              Glide the dawn. Level the bunkers.
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              Command a sculpted J-35 × F-35 stealth hybrid across a golden-hour canyon. Lock your
              live CCIP bomb sight onto fortified bunkers, weave armored curtains with dive-boost
              and 360° barrel rolls, and climb the global pilot rankings.
            </p>
          </div>

          {/* Framed 5th-Gen Stealth Jet Reference Video Showcase */}
          <div className="relative w-full max-w-xl overflow-hidden rounded-xl border border-[#F6B868]/25 bg-[#0D111D] shadow-xl shadow-black/40">
            <div className="relative aspect-video max-h-[215px] w-full overflow-hidden bg-[#0B0F1A]">
              <video
                ref={videoRef}
                src={STEALTH_JET_VIDEO_URL}
                autoPlay
                loop
                muted
                playsInline
                aria-label="JF-35 Akatsuki 5th-generation stealth jet airframe inspiration preview"
                className="w-full h-full object-cover object-center"
              />
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0D111D]/90 via-[#0D111D]/35 to-transparent"
                aria-hidden="true"
              />
              <div className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                  <span className="font-display tracking-wide text-[#F6B868]">JF-35 Akatsuki</span>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="text-slate-300">Twin-Nozzle Stealth Hybrid · Fuji Dawn Finish</span>
                </div>
                <button
                  type="button"
                  onClick={togglePreviewVideo}
                  aria-label={videoPaused ? 'Play aircraft preview video' : 'Pause aircraft preview video'}
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-white/15 bg-[#131827]/80 hover:bg-[#1E263D] text-slate-200 transition-colors cursor-pointer"
                >
                  {videoPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          {/* Interactive Sortie Mode Segmented Control */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-400">Mission Division</span>
            <div className="inline-flex w-fit p-1 rounded-lg bg-[#0D121F]/90 backdrop-blur-sm border border-white/10">
              {(['sortie', 'endless'] as const).map((m) => {
                const active = mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onModeChange(m)}
                    className={`relative px-4 py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#F6B868] ${
                      active ? 'text-[#131726]' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="briefing-mode-pill"
                        transition={{ type: 'spring', stiffness: 450, damping: 32 }}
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
            <p className="text-xs text-slate-400">
              {mode === 'sortie'
                ? 'Destroy fortified bunkers & armor across 8 sunlit sectors to earn top global sortie grades.'
                : 'Endless escalating bunker complexes & tank waves competing for the highest endurance score.'}
            </p>
          </div>

          {/* Primary Action & Masterful Flight Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 pt-0.5">
            <motion.button
              type="button"
              onClick={onLaunch}
              whileHover={{ scale: 1.03, y: -2 }}
              whileTap={{ scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 460, damping: 24 }}
              className="h-12 px-8 inline-flex items-center justify-center gap-2.5 rounded-lg bg-gradient-to-r from-[#F6B868] via-[#F2A66B] to-[#E88274] hover:brightness-110 text-[#131726] font-display text-2xl font-bold tracking-wide cursor-pointer whitespace-nowrap shadow-[0_10px_30px_rgba(232,130,116,0.34)] focus-visible:outline-2 focus-visible:outline-white"
            >
              <Play className="w-5 h-5 fill-current" />
              <span>Launch Sortie</span>
            </motion.button>

            <div className="flex flex-col gap-1.5 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-[#F6B868] shrink-0" />
                <span>WASD/Arrows: Dive & Airbrake · Space: Cannon · F/B: Mk-82 Bomb · C: Roll · Shift: Focus</span>
              </div>
              <div className="flex items-center gap-2">
                <Mouse className="w-4 h-4 text-[#E88274] shrink-0" />
                <span>Or Mouse to fly · Left-Click: Cannon · Right-Click: Drop Mk-82 · E: Flow EMP</span>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Right Column: Tabbed Global Rankings & Mission Scoring */}
        <motion.aside
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-5 bg-[#121726]/86 backdrop-blur-md border border-white/10 rounded-2xl p-5 sm:p-6 flex flex-col gap-5 shadow-[0_20px_60px_rgba(0,0,0,0.45)]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3.5">
            <div className="inline-flex p-0.5 rounded-lg bg-[#0B0F1A]/90 border border-white/10">
              <button
                type="button"
                onClick={() => setRightTab('rankings')}
                className={`relative px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  rightTab === 'rankings' ? 'text-[#131726]' : 'text-slate-300 hover:text-white'
                }`}
              >
                {rightTab === 'rankings' && (
                  <motion.span
                    layoutId="briefing-tab-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-md bg-gradient-to-r from-[#F6B868] to-[#E88A72]"
                  />
                )}
                <Trophy className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">Global Rankings</span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab('briefing')}
                className={`relative px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  rightTab === 'briefing' ? 'text-[#131726]' : 'text-slate-300 hover:text-white'
                }`}
              >
                {rightTab === 'briefing' && (
                  <motion.span
                    layoutId="briefing-tab-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-md bg-gradient-to-r from-[#F6B868] to-[#E88A72]"
                  />
                )}
                <Crosshair className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">Scoring & Targets</span>
              </button>
            </div>

            <span className="font-mono tabular-nums text-xs text-slate-400">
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
              <dl className="divide-y divide-slate-800/80 text-sm">
                {SCORING_ROWS.map((row) => (
                  <div key={row.label} className="py-2 flex items-center justify-between gap-4">
                    <dt className="text-slate-300">{row.label}</dt>
                    <dd className={`font-mono tabular-nums font-bold ${row.tone}`}>{row.value}</dd>
                  </div>
                ))}
              </dl>

              <div className="pt-2 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-[#F6B868]">Command Bunkers</span>
                  <span className="text-slate-400">Drop Mk-82 bombs when the CCIP sight locks emerald (+150).</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-[#E88274]">Armored Tanks</span>
                  <span className="text-slate-400">Fire orb curtains & drop Repair + Mk-82 refill orbs.</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-sky-400">Allied Squads</span>
                  <span className="text-slate-400">Keep blue rings clear of blast zones (+500 survival).</span>
                </div>
              </div>
            </div>
          )}
        </motion.aside>
      </main>
    </div>
  );
}
