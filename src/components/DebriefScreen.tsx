'use client';

import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Lightbulb,
  LogIn,
  Medal,
  Palette,
  RotateCcw,
  Sparkles,
  Star,
  Trophy,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { GlobalStanding, PilotProfileData } from '../game/ranking';
import {
  ActiveDirective,
  GameMode,
  PilotGrade,
  ScoreBreakdown,
  SectorMedal,
  ValidationStatus,
} from '../game/types';

interface DebriefScreenProps {
  breakdown: ScoreBreakdown;
  mode: GameMode;
  currentUid: string | null;
  callsign: string;
  profile: PilotProfileData | null;
  activeDirectives: ActiveDirective[];
  baseMultiplier: number;
  standing: GlobalStanding | null;
  validationStatus?: ValidationStatus | null;
  submittingRank: boolean;
  rankError: string | null;
  signingIn: boolean;
  onScoreTick?: (step: number) => void;
  onGradeSlam?: () => void;
  onSignInAndSubmit: () => void;
  onRetrySubmit?: () => void;
  onPlayAgain: () => void;
  onReturnToMenu: (openLoadout?: boolean) => void;
}

function gradeAccent(grade: PilotGrade): string {
  switch (grade) {
    case 'S+':
      return 'text-amber-300 border-amber-400/70 bg-amber-500/15';
    case 'S':
      return 'text-emerald-300 border-emerald-400/70 bg-emerald-500/15';
    case 'A':
      return 'text-sky-300 border-sky-400/70 bg-sky-500/15';
    case 'B':
      return 'text-slate-200 border-slate-500/60 bg-slate-700/30';
    default:
      return 'text-slate-400 border-slate-700 bg-slate-800/50';
  }
}

function medalTone(medal: SectorMedal): string {
  if (medal === 'GOLD') return 'text-amber-300 border-amber-400/50 bg-amber-500/15';
  if (medal === 'SILVER') return 'text-slate-200 border-slate-400/50 bg-slate-500/15';
  return 'text-orange-300 border-orange-400/40 bg-orange-500/15';
}

export function DebriefScreen({
  breakdown,
  mode,
  currentUid,
  callsign,
  profile,
  activeDirectives,
  baseMultiplier,
  standing,
  validationStatus = null,
  submittingRank,
  rankError,
  signingIn,
  onScoreTick,
  onGradeSlam,
  onSignInAndSubmit,
  onRetrySubmit,
  onPlayAgain,
  onReturnToMenu,
}: DebriefScreenProps) {
  const [displayScore, setDisplayScore] = useState(0);
  const [rollupDone, setRollupDone] = useState(false);
  const skippedRef = useRef(false);

  // 0.8s skippable animated score roll-up with ascending pentatonic ticks
  useEffect(() => {
    skippedRef.current = false;
    setRollupDone(false);
    const target = Math.max(0, breakdown.finalScore);
    if (target === 0) {
      setDisplayScore(0);
      setRollupDone(true);
      onGradeSlam?.();
      return;
    }

    const durationMs = 800;
    const start = performance.now();
    let lastStep = -1;
    let rafId = 0;

    const frame = (now: number) => {
      if (skippedRef.current) return;
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayScore(Math.round(target * eased));

      const step = Math.floor(t * 7);
      if (step > lastStep && step < 7) {
        lastStep = step;
        onScoreTick?.(step);
      }

      if (t >= 1) {
        setDisplayScore(target);
        setRollupDone(true);
        onGradeSlam?.();
      } else {
        rafId = requestAnimationFrame(frame);
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [breakdown.finalScore, onGradeSlam, onScoreTick]);

  const skipRollup = () => {
    if (rollupDone) return;
    skippedRef.current = true;
    setDisplayScore(Math.max(0, breakdown.finalScore));
    setRollupDone(true);
    onGradeSlam?.();
  };

  const heading =
    breakdown.outcome === 'MISSION_COMPLETE'
      ? 'Sortie Complete'
      : breakdown.outcome === 'AIRCRAFT_DESTROYED'
        ? 'Warthog Shot Down'
        : 'Sortie Ended';

  const subtitle =
    breakdown.outcome === 'MISSION_COMPLETE'
      ? `Command Fortress defeated — cleared all ${breakdown.sectorsCleared} sectors.`
      : mode === 'endless'
        ? `Survived to Sector ${breakdown.sectorsCleared} · ${breakdown.distanceMeters.toLocaleString()}m flown.`
        : `Reached Sector ${breakdown.sectorsCleared} of 8.`;

  const statsGrid = [
    {
      label: 'Peak Combo & Bank',
      value: `${breakdown.maxCombo} Hits (+${(breakdown.comboBankBonus ?? 0).toLocaleString()})`,
      tone: 'text-amber-300',
    },
    { label: 'Accuracy', value: `${breakdown.accuracyPct}% (+${breakdown.accuracyBonus})`, tone: 'text-emerald-400' },
    { label: 'Bunkers & Bosses', value: `${breakdown.bunkersDestroyed} · ${breakdown.bossesDestroyed}`, tone: 'text-amber-400' },
    { label: 'Tanks & Chain Pops', value: `${breakdown.tanksDestroyed} · ${breakdown.chainPops}`, tone: 'text-orange-400' },
    { label: 'Fever & Supply Drops', value: `${breakdown.feverIgnitions} · ${breakdown.supplyDropsCollected}`, tone: 'text-purple-300' },
    { label: 'Surviving Allies', value: `${breakdown.survivingFriendlies} (+${breakdown.survivingBonus})`, tone: 'text-sky-300' },
  ];

  const stars = breakdown.starRating;
  const ctaLabel =
    stars && stars.stars < 3 ? 'Retry for ★★★' : breakdown.isDailySortie ? 'Fly Daily Again' : 'Fly Again';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={skipRollup}
      className="fixed inset-0 z-30 bg-[#090D13]/88 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="debrief-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28 }}
        onClick={(e) => {
          if (!rollupDone) {
            e.stopPropagation();
            skipRollup();
          }
        }}
        className="w-full max-w-2xl bg-[#101622] border border-white/12 rounded-2xl p-6 flex flex-col gap-4 shadow-[0_24px_80px_rgba(0,0,0,0.72)] my-auto"
      >
        {/* Header: Grade Stamp Slam + Animated Roll-Up Score */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-4">
            <motion.div
              initial={{ scale: 2.0, rotate: -14, opacity: 0 }}
              animate={
                rollupDone
                  ? { scale: 1, rotate: 0, opacity: 1 }
                  : { scale: 1.35, rotate: -8, opacity: 0.35 }
              }
              transition={{ type: 'spring', stiffness: 460, damping: 18 }}
              className={`h-16 w-16 shrink-0 rounded-xl border flex flex-col items-center justify-center shadow-lg ${gradeAccent(
                breakdown.grade
              )}`}
            >
              <span className="text-[10px] font-semibold tracking-wider uppercase opacity-80">
                Grade
              </span>
              <span className="font-display text-3xl font-bold leading-none">
                {breakdown.grade}
              </span>
            </motion.div>

            <div className="flex flex-col gap-0.5">
              <span className="font-mono text-[11px] font-semibold tracking-wider uppercase text-amber-400">
                After-Action Debrief · Base x{baseMultiplier.toFixed(1)}
              </span>
              <h2
                id="debrief-title"
                className="font-display text-3xl sm:text-4xl font-bold text-white leading-none"
              >
                {heading}
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 pt-0.5">{subtitle}</p>
            </div>
          </div>

          <div className="flex flex-col sm:items-end shrink-0">
            <span className="text-xs font-medium text-slate-400">
              {rollupDone ? 'Final Score' : 'Tallying (click to skip)'}
            </span>
            <span className="font-mono tabular-nums text-3xl sm:text-4xl font-bold text-amber-400">
              {displayScore.toLocaleString()}
            </span>
            <div className="flex items-center gap-1.5 text-xs pt-0.5">
              {breakdown.isNewHighScore ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                  <Trophy className="w-3.5 h-3.5" />
                  New Personal Best
                </span>
              ) : (
                <span className="font-mono tabular-nums text-slate-400">
                  Best: {breakdown.highScore.toLocaleString()}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 3-Star Sortie Mastery Bar & Explicit Death Cause */}
        {(stars || breakdown.deathCause) && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-white/[0.03] border border-white/10 px-3.5 py-2.5">
            {stars && (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="flex items-center gap-1" aria-label={`${stars.stars} of 3 stars`}>
                  {[1, 2, 3].map((idx) => (
                    <Star
                      key={idx}
                      className={`w-4 h-4 ${
                        idx <= stars.stars
                          ? 'text-amber-400 fill-amber-400'
                          : 'text-slate-600'
                      }`}
                    />
                  ))}
                </div>
                <span className={stars.completed ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                  ★ Clear
                </span>
                <span className={stars.cleanAllies ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                  ★★ Clean Allies
                </span>
                <span className={stars.aceHit ? 'text-amber-300 font-semibold' : 'text-slate-400'}>
                  ★★★ Ace {stars.aceTarget.toLocaleString()}
                </span>
              </div>
            )}
            {breakdown.deathCause && (
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-rose-300 bg-rose-950/75 border border-rose-500/40 px-2.5 py-1 rounded-md">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Downed by: {breakdown.deathCause}
              </span>
            )}
          </div>
        )}

        {/* Newly Unlocked Cosmetics / Directive Set Celebration Banner */}
        {(breakdown.newlyUnlockedCosmetics.length > 0 || breakdown.directiveSetCompletedThisRun) && (
          <div className="rounded-xl border border-amber-400/50 bg-amber-500/12 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-amber-300 shrink-0" />
              <div className="text-xs">
                <div className="font-bold text-amber-200">
                  {breakdown.directiveSetCompletedThisRun
                    ? `Directive Set Complete! Base Multiplier raised to x${baseMultiplier.toFixed(1)}`
                    : 'New Hangar Cosmetic Unlocked!'}
                </div>
                {breakdown.newlyUnlockedCosmetics.length > 0 && (
                  <div className="text-slate-200">
                    Unlocked: {breakdown.newlyUnlockedCosmetics.join(', ')}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onReturnToMenu(true)}
              className="h-8 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#0B0F19] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Equip in Hangar</span>
            </button>
          </div>
        )}

        {/* Global Pilot Standing (1-Read Histogram Powered) */}
        <div className="rounded-xl border border-slate-800 bg-[#0B1018] px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {submittingRank ? (
            <span className="text-xs font-mono text-slate-300">
              Verifying sortie & computing global standing...
            </span>
          ) : rankError ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <span className="text-xs text-rose-400">{rankError}</span>
              {onRetrySubmit && (
                <button
                  type="button"
                  onClick={onRetrySubmit}
                  className="h-7 px-3 rounded-md bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-xs font-semibold text-white cursor-pointer"
                >
                  Retry Submit
                </button>
              )}
            </div>
          ) : currentUid && standing ? (
            <div className="flex items-center justify-between gap-3 w-full">
              <div className="flex items-center gap-3">
                <Award className="w-5 h-5 text-amber-400 shrink-0" />
                <div className="flex flex-col">
                  <span className="text-sm font-bold text-white font-mono">
                    Global Rank #{standing.rank} of {standing.totalPlayers}{' '}
                    <span className="text-emerald-400">· Top {standing.topPercentile}%</span>
                  </span>
                  <span className="text-xs text-slate-400">
                    {callsign} · {profile?.rankTitle ?? 'Flight Cadet'}
                    {breakdown.selectedUpgrades && breakdown.selectedUpgrades.length > 0
                      ? ` · ${breakdown.selectedUpgrades.length} Field Modules`
                      : ''}
                  </span>
                </div>
              </div>
              {validationStatus && (
                <span
                  className={`font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded border shrink-0 ${
                    validationStatus === 'accepted'
                      ? 'text-emerald-300 border-emerald-400/50 bg-emerald-500/12'
                      : validationStatus === 'clamped'
                        ? 'text-amber-300 border-amber-400/50 bg-amber-500/12'
                        : 'text-slate-300 border-white/15 bg-white/[0.05]'
                  }`}
                >
                  {validationStatus === 'accepted'
                    ? 'Verified'
                    : validationStatus === 'clamped'
                      ? 'Adjusted'
                      : 'Recorded'}
                </span>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-col">
                <span className="text-xs font-semibold text-slate-200">
                  {standing
                    ? `Estimated Standing: #${standing.rank} of ${standing.totalPlayers} (Top ${standing.topPercentile}%)`
                    : 'Sign in to post scores & sync cosmetics across devices'}
                </span>
                <span className="text-[11px] text-slate-400">
                  Google sign-in syncs your global rank, directives, and hangar coatings.
                </span>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={onSignInAndSubmit}
                className="h-8 px-3 shrink-0 inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-[#0B0F19] text-xs font-bold cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{signingIn ? 'Signing in...' : 'Post Global Rank'}</span>
              </button>
            </>
          )}
        </div>

        {/* Combat Summary Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {statsGrid.map((st) => (
            <div
              key={st.label}
              className="rounded-lg bg-white/[0.03] border border-white/[0.07] px-3 py-2"
            >
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                {st.label}
              </div>
              <div className={`font-mono text-sm font-bold mt-0.5 ${st.tone}`}>{st.value}</div>
            </div>
          ))}
        </div>

        {/* Sector Medals Row */}
        {breakdown.sectorMedals.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400 mr-1">
              Sector Medals
            </span>
            {breakdown.sectorMedals.map((m) => (
              <span
                key={m.sector}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[11px] font-bold ${medalTone(
                  m.medal
                )}`}
              >
                <Medal className="w-3 h-3" />
                S{m.sector} {m.medal}
              </span>
            ))}
          </div>
        )}

        {/* Rolling Tactical Directives Progress */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {activeDirectives.map((dir) => {
            const pct = Math.min(100, Math.round((dir.progress / Math.max(1, dir.target)) * 100));
            return (
              <div
                key={dir.id}
                className="rounded-lg bg-white/[0.03] border border-white/10 px-3 py-2"
              >
                <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-200">
                  <span className="truncate">{dir.title}</span>
                  {dir.completed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <span className="font-mono text-amber-300 shrink-0">
                      {dir.progress}/{dir.target}
                    </span>
                  )}
                </div>
                <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-1.5">
                  <div
                    className={`h-full ${dir.completed ? 'bg-emerald-400' : 'bg-amber-400'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Actionable Next Goal / What Went Wrong Tip */}
        <div className="rounded-lg bg-sky-950/35 border border-sky-400/30 px-3.5 py-2 flex items-start gap-2.5 text-xs text-sky-100">
          <Lightbulb className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <span>
            <strong className="text-amber-300">Next Goal:</strong> {breakdown.nextGoalTip}
          </span>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1 border-t border-white/10">
          <button
            type="button"
            onClick={() => onReturnToMenu(false)}
            className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>3D Hangar & Loadout</span>
          </button>

          <motion.button
            type="button"
            onClick={onPlayAgain}
            whileHover={{ scale: 1.03, y: -1 }}
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 460, damping: 24 }}
            className="h-11 px-8 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F6B868] via-[#F2A66B] to-[#E88274] hover:brightness-110 text-[#0B0F19] font-display text-xl font-bold tracking-wide shadow-[0_6px_22px_rgba(246,184,104,0.34)] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{ctaLabel}</span>
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}
