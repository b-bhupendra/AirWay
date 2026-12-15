import { ArrowLeft, Award, LogIn, RotateCcw, Trophy } from 'lucide-react';
import { GlobalStanding, PilotProfileData } from '../game/ranking';
import { GameMode, PilotGrade, SCORING, ScoreBreakdown } from '../game/types';

interface DebriefScreenProps {
  breakdown: ScoreBreakdown;
  mode: GameMode;
  currentUid: string | null;
  callsign: string;
  profile: PilotProfileData | null;
  standing: GlobalStanding | null;
  submittingRank: boolean;
  rankError: string | null;
  signingIn: boolean;
  onSignInAndSubmit: () => void;
  onPlayAgain: () => void;
  onReturnToMenu: () => void;
}

function gradeAccent(grade: PilotGrade): string {
  switch (grade) {
    case 'S+':
      return 'text-amber-300 border-amber-400/60 bg-amber-500/15';
    case 'S':
      return 'text-emerald-300 border-emerald-400/60 bg-emerald-500/15';
    case 'A':
      return 'text-sky-300 border-sky-400/60 bg-sky-500/15';
    case 'B':
      return 'text-slate-200 border-slate-500/60 bg-slate-700/30';
    default:
      return 'text-slate-400 border-slate-700 bg-slate-800/50';
  }
}

export function DebriefScreen({
  breakdown,
  mode,
  currentUid,
  callsign,
  profile,
  standing,
  submittingRank,
  rankError,
  signingIn,
  onSignInAndSubmit,
  onPlayAgain,
  onReturnToMenu,
}: DebriefScreenProps) {
  const heading =
    breakdown.outcome === 'MISSION_COMPLETE'
      ? 'Sortie Complete'
      : breakdown.outcome === 'AIRCRAFT_DESTROYED'
        ? 'Warthog Shot Down'
        : breakdown.outcome === 'SQUADS_LOST'
          ? 'Allied Squads Overrun'
          : 'Sortie Ended';

  const subtitle =
    breakdown.outcome === 'MISSION_COMPLETE'
      ? `Cleared all ${breakdown.sectorsCleared} sectors and reached the desert extraction line.`
      : breakdown.outcome === 'AIRCRAFT_DESTROYED'
        ? `Enemy flak overwhelmed your A-10 in Sector ${breakdown.sectorsCleared}.`
        : `Held the line through Sector ${breakdown.sectorsCleared} in ${
            mode === 'endless' ? 'Endless Escalation' : '8-Sector Bombing Sortie'
          }.`;

  const timePenalty = Math.floor(breakdown.elapsedSeconds) * SCORING.TIME_PER_SECOND;
  const rows = [
    {
      label: 'Fortified Bunkers Destroyed',
      detail: `${breakdown.bunkersDestroyed} × +${SCORING.BUNKER_DESTROYED}`,
      total: breakdown.bunkersDestroyed * SCORING.BUNKER_DESTROYED,
    },
    {
      label: 'Direct Mk-82 Bomb Strikes',
      detail: `${breakdown.bombDirectHits} / ${breakdown.bombsDropped} bombs × +${SCORING.BOMB_DIRECT_HIT}`,
      total: breakdown.bombDirectHits * SCORING.BOMB_DIRECT_HIT,
    },
    {
      label: 'Armored Tanks Destroyed',
      detail: `${breakdown.tanksDestroyed} × +${SCORING.TANK_DESTROYED}`,
      total: breakdown.tanksDestroyed * SCORING.TANK_DESTROYED,
    },
    {
      label: 'Enemy Infantry Killed',
      detail: `${breakdown.enemiesKilled} × +${SCORING.ENEMY_KILLED}`,
      total: breakdown.enemiesKilled * SCORING.ENEMY_KILLED,
    },
    {
      label: 'Bullets Grazed & EMP Cancels',
      detail: `${breakdown.grazeCount} graze · ${breakdown.bulletsCanceled} cancel · Peak x${breakdown.maxCombo}`,
      total:
        breakdown.grazeCount * SCORING.GRAZE_BONUS +
        breakdown.bulletsCanceled * SCORING.BULLET_CANCEL,
    },
    {
      label: 'Allied Assists & Surviving Bonus',
      detail: `${breakdown.enemyByFriendly} assists · ${breakdown.survivingFriendlies}/${breakdown.initialFriendlies} allies`,
      total: breakdown.enemyByFriendly * SCORING.ENEMY_BY_FRIENDLY + breakdown.survivingBonus,
    },
    {
      label: 'Friendly Fire Penalty',
      detail: `${breakdown.friendlyFireCount} × ${SCORING.FRIENDLY_FIRE}`,
      total: breakdown.friendlyFireCount * SCORING.FRIENDLY_FIRE,
    },
    {
      label: 'Ordnance & Mission Time',
      detail: `${breakdown.bulletsFired} rds · ${breakdown.elapsedSeconds.toFixed(1)}s`,
      total: breakdown.bulletsFired * SCORING.BULLET_FIRED + timePenalty,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-30 bg-[#0D1217]/92 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="debrief-title"
    >
      <div className="w-full max-w-2xl bg-[#161D24] border border-slate-700/80 rounded-xl p-6 sm:p-7 flex flex-col gap-5 shadow-2xl my-auto">
        {/* Header with Mission Grade & Score */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-4">
            <div
              className={`h-16 w-16 shrink-0 rounded-xl border flex flex-col items-center justify-center ${gradeAccent(
                breakdown.grade
              )}`}
            >
              <span className="text-[10px] font-semibold tracking-wider uppercase opacity-80">
                Grade
              </span>
              <span className="font-display text-3xl font-bold leading-none">
                {breakdown.grade}
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold tracking-wider text-amber-400">
                After-Action Debrief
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
            <span className="text-xs font-medium text-slate-400">Final Score</span>
            <span
              className={`font-mono tabular-nums text-3xl sm:text-4xl font-bold ${
                breakdown.finalScore < 0 ? 'text-red-400' : 'text-amber-400'
              }`}
            >
              {breakdown.finalScore.toLocaleString()}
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

        {/* Global Pilot Standing Banner */}
        <div className="rounded-lg border border-slate-800 bg-[#10161C] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {submittingRank ? (
            <span className="text-xs font-mono text-slate-300">
              Syncing global pilot standing...
            </span>
          ) : rankError ? (
            <span className="text-xs text-red-400">{rankError}</span>
          ) : currentUid && standing ? (
            <>
              <div className="flex items-center gap-3">
                <Award className="w-5 h-5 text-amber-400 shrink-0" />
                <div className="flex flex-col">
                  <span className="text-sm font-bold text-white font-mono">
                    Global Rank #{standing.rank} of {standing.totalPlayers}{' '}
                    <span className="text-emerald-400">· Top {standing.topPercentile}%</span>
                  </span>
                  <span className="text-xs text-slate-400">
                    {callsign} · {profile?.rankTitle ?? 'Flight Cadet'}
                    {standing.isPersonalBest ? ' · Recorded on Global Board' : ' · Personal Best Kept'}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col">
                <span className="text-xs font-semibold text-slate-200">
                  {standing
                    ? `Estimated Standing: #${standing.rank} of ${standing.totalPlayers} (Top ${standing.topPercentile}%)`
                    : 'Compare your sortie against pilots worldwide'}
                </span>
                <span className="text-[11px] text-slate-400">
                  Sign in with Google to officially post this score & unlock Pilot Ranks.
                </span>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={onSignInAndSubmit}
                className="h-9 px-3.5 shrink-0 inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-[#14191F] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{signingIn ? 'Signing in...' : 'Post Global Rank'}</span>
              </button>
            </>
          )}
        </div>

        {/* Itemized Score Ledger */}
        <div className="divide-y divide-slate-800/80 text-sm">
          {rows.map((row) => {
            const sign = row.total > 0 ? '+' : '';
            const valColor =
              row.total > 0
                ? 'text-emerald-400'
                : row.total < 0
                  ? row.label.includes('Friendly Fire')
                    ? 'text-red-400'
                    : 'text-slate-300'
                  : 'text-slate-500';
            return (
              <div key={row.label} className="py-2 flex items-center justify-between gap-4">
                <div className="flex flex-col sm:flex-row sm:items-baseline gap-0.5 sm:gap-3">
                  <span className="text-slate-200 font-medium">{row.label}</span>
                  <span className="font-mono tabular-nums text-xs text-slate-500">{row.detail}</span>
                </div>
                <span className={`font-mono tabular-nums font-bold ${valColor}`}>
                  {sign}
                  {row.total.toLocaleString()}
                </span>
              </div>
            );
          })}
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onReturnToMenu}
            className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Briefing & Rankings</span>
          </button>

          <button
            type="button"
            onClick={onPlayAgain}
            className="h-11 px-7 inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-[#14191F] font-display text-xl font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Fly Again</span>
          </button>
        </div>
      </div>
    </div>
  );
}
