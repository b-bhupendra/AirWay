'use client';

import {
  CheckCircle2,
  Circle,
  Flame,
  Pause,
  Shield,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { HudSnapshot, OverdriveChoiceKind } from '../game/types';

interface TacticalHudProps {
  hud: HudSnapshot;
  muted: boolean;
  showPerfOverlay?: boolean;
  showSubtitles?: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onTriggerEmp: () => void;
  onDropBomb: () => void;
  onChooseOverdrive?: (kind: OverdriveChoiceKind) => void;
}

function mutationLabel(kind: HudSnapshot['weaponMutation']): string {
  if (kind === 'cluster_mk82') return 'CLUSTER MK-82';
  if (kind === 'twin_laser') return 'TWIN LASER PODS';
  if (kind === 'wingman_drone') return 'WINGMAN DRONE';
  return '';
}

export function TacticalHud({
  hud,
  muted,
  showPerfOverlay = false,
  showSubtitles = false,
  onToggleMute,
  onPause,
  onTriggerEmp,
  onDropBomb,
  onChooseOverdrive,
}: TacticalHudProps) {
  const hullPct = Math.max(0, Math.min(1, hud.aircraftHp / Math.max(1, hud.aircraftMaxHp)));
  const flowPct = Math.max(0, Math.min(1, hud.flowCharge / 100));
  const obj = hud.sectorObjective;

  // Curved diegetic SVG arc math around aircraft
  const arcRadius = 46;
  const arcSpanLen = Math.PI * arcRadius * 0.58; // ~105 deg arc on each wing flank
  const hullOffset = arcSpanLen * (1 - hullPct);
  const flowOffset = arcSpanLen * (1 - flowPct);

  const hullArcOpacity = hud.hullChangedRecently || hullPct < 0.85 ? 0.96 : 0.18;
  const flowArcOpacity = hud.flowChangedRecently || hud.feverActive ? 0.96 : 0.18;

  const sectorHeading =
    hud.gameMode === 'sortie'
      ? `SECTOR ${hud.currentSector}/${hud.totalSectors}`
      : `ENDLESS S${hud.currentSector} · ${hud.distanceMeters.toLocaleString()}m`;

  return (
    <>
      {/* Minimal Corner-Anchored Top HUD (Zero backdrop-blur over WebGL!) */}
      <header className="pointer-events-none fixed top-0 inset-x-0 z-20 px-2.5 sm:px-4 pt-2.5 sm:pt-3 flex items-start justify-between gap-2 sm:gap-3 select-none">
        {/* Top-Left: Score, Live Combo Multiplier, Canyon Skim & Active Buffs */}
        <div className="pointer-events-auto flex flex-col gap-1.5 min-w-[145px] sm:min-w-[190px]">
          <div className="rounded-xl bg-[#0B1017]/88 border border-white/12 px-3 sm:px-3.5 py-2 shadow-lg">
            <div className="flex items-baseline justify-between gap-2 sm:gap-3">
              <span className="font-mono text-[10px] uppercase tracking-widest text-slate-400">
                {hud.isDailySortie ? 'Daily Score' : 'Score'}
              </span>
              {hud.ghostPaceDelta !== null ? (
                <span
                  className={`font-mono text-[10px] font-bold ${
                    hud.ghostPaceDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {hud.ghostPaceDelta >= 0 ? '+' : ''}
                  {hud.ghostPaceDelta.toLocaleString()} PB
                </span>
              ) : (
                <span className="font-mono text-[10px] text-slate-400">
                  Base x{hud.baseMultiplier.toFixed(1)}
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-1.5 sm:gap-2">
              <span className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-amber-400 leading-none">
                {hud.liveScore.toLocaleString()}
              </span>
              {hud.comboMultiplier > 1 && (
                <span className="font-mono text-xs font-bold text-emerald-300">
                  x{hud.comboMultiplier.toFixed(1)}
                </span>
              )}
              {hud.canyonSkimActive && (
                <span className="hidden sm:inline font-mono text-[11px] font-bold text-cyan-300">
                  SKIM x1.5
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-1.5 sm:gap-2 text-[10px] font-mono text-slate-400">
              <span>Allies {hud.friendliesAlive}</span>
              <span>·</span>
              <span>Tanks {hud.tanksRemaining}</span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">{hud.airspeedKnots} KTS</span>
              {hud.selectedUpgrades.length > 0 && (
                <>
                  <span>·</span>
                  <span className="text-amber-300">MOD {hud.selectedUpgrades.length}</span>
                </>
              )}
            </div>
            {/* Compact GAU-8 Barrel Heat Gauge */}
            <div className="mt-1.5 flex items-center gap-2">
              <span
                className={`font-mono text-[9px] uppercase tracking-wider shrink-0 ${
                  hud.cannonOverheated
                    ? 'text-rose-400 font-bold animate-pulse'
                    : hud.cannonHeat >= 75
                      ? 'text-orange-300'
                      : 'text-slate-400'
                }`}
              >
                {hud.cannonOverheated ? 'OVERHEAT' : 'GAU-8'}
              </span>
              <div className="flex-1 h-1.5 bg-slate-900 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hud.cannonOverheated
                      ? 'bg-rose-500'
                      : hud.cannonHeat >= 75
                        ? 'bg-orange-400'
                        : 'bg-amber-400/85'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, hud.cannonHeat))}%` }}
                />
              </div>
            </div>
          </div>

          {/* Active Aegis Shield / Overdrive Pickups & Overdrive Specialization */}
          {(hud.shieldTimer > 0 || hud.overdriveTimer > 0 || (hud.activeOverdriveKind && hud.activeOverdriveTimer > 0)) && (
            <div className="flex flex-wrap gap-1.5">
              {hud.activeOverdriveKind && hud.activeOverdriveTimer > 0 && (
                <div className="rounded-lg bg-fuchsia-950/92 border border-fuchsia-400/70 px-2.5 py-1 inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-fuchsia-200 shadow">
                  <Sparkles className="w-3 h-3 text-fuchsia-300" />
                  <span>
                    {hud.activeOverdriveKind === 'rapid'
                      ? 'RAPID 2X'
                      : hud.activeOverdriveKind === 'salvo'
                        ? 'SALVO ∞'
                        : 'AEGIS MAX'}{' '}
                    {hud.activeOverdriveTimer.toFixed(1)}s
                  </span>
                </div>
              )}
              {hud.shieldTimer > 0 && hud.activeOverdriveKind !== 'shield' && (
                <div className="rounded-lg bg-cyan-950/92 border border-cyan-400/65 px-2.5 py-1 inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-cyan-200 shadow">
                  <Shield className="w-3 h-3 text-cyan-300" />
                  <span>AEGIS {hud.shieldTimer.toFixed(1)}s</span>
                </div>
              )}
              {hud.overdriveTimer > 0 && hud.activeOverdriveKind !== 'rapid' && (
                <div className="rounded-lg bg-rose-950/92 border border-rose-400/65 px-2.5 py-1 inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-rose-200 shadow">
                  <Zap className="w-3 h-3 text-rose-300" />
                  <span>OVERDRIVE {hud.overdriveTimer.toFixed(1)}s</span>
                </div>
              )}
            </div>
          )}

          {/* Active 8s Weapon Mutation Bar */}
          <AnimatePresence>
            {hud.weaponMutation && (
              <motion.div
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                className="rounded-lg bg-[#0B1017]/92 border border-emerald-400/55 px-3 py-1.5 shadow-lg"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono font-bold text-emerald-300">
                  <span>{mutationLabel(hud.weaponMutation)}</span>
                  <span>{hud.mutationTimer.toFixed(1)}s</span>
                </div>
                <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-1">
                  <div
                    className="h-full bg-emerald-400 transition-[width] duration-75"
                    style={{
                      width: `${Math.round((hud.mutationTimer / Math.max(0.1, hud.mutationDuration)) * 100)}%`,
                    }}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Akatsuki Fever Overdrive Banner */}
          <AnimatePresence>
            {hud.feverActive && (
              <motion.button
                type="button"
                onClick={onTriggerEmp}
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                className="rounded-lg bg-purple-950/92 border border-purple-400/75 px-3 py-1.5 text-left cursor-pointer shadow-lg"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono font-bold text-purple-200">
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-purple-300" />
                    AKATSUKI FEVER
                  </span>
                  <span>{hud.feverRemaining.toFixed(1)}s [E]</span>
                </div>
                <div className="w-full h-1 bg-purple-950 rounded-full overflow-hidden mt-1">
                  <div
                    className="h-full bg-gradient-to-r from-fuchsia-400 to-purple-300"
                    style={{
                      width: `${Math.round((hud.feverRemaining / Math.max(0.1, hud.feverDuration)) * 100)}%`,
                    }}
                  />
                </div>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* Top-Center: Compact Sector Progress, Encounter Pattern, Mandatory Primary Objective & Boss HP */}
        <div className="flex flex-col items-center gap-1.5 max-w-md w-full min-w-0">
          <div className="rounded-xl bg-[#0B1017]/88 border border-white/12 px-3 sm:px-4 py-2 w-full shadow-lg">
            <div className="flex items-center justify-between gap-2 sm:gap-3 text-[10px] sm:text-[11px] font-mono">
              <span className="font-bold text-amber-300 truncate">
                {sectorHeading}
                {hud.encounterPatternTitle ? (
                  <span className="hidden md:inline text-slate-400 font-normal">
                    {' '}
                    · {hud.encounterPatternTitle}
                  </span>
                ) : null}
              </span>
              <span
                className={`truncate ${
                  obj.primaryDone
                    ? 'text-emerald-400 font-bold'
                    : obj.gateHolding
                      ? 'text-rose-400 font-bold animate-pulse'
                      : 'text-slate-200 font-semibold'
                }`}
              >
                {obj.gateHolding ? 'ORBIT HOLD · ' : ''}
                {obj.primaryLabel}
              </span>
            </div>

            {/* Boss HP Bar OR Sector Progress Bar */}
            {obj.isBossSector && obj.bossMaxHp > 0 && !obj.primaryDone ? (
              <div className="mt-1.5">
                <div className="w-full h-2.5 bg-slate-900 rounded-full overflow-hidden border border-rose-500/40">
                  <div
                    className="h-full bg-gradient-to-r from-rose-600 via-orange-500 to-amber-400 transition-[width] duration-100"
                    style={{ width: `${Math.round((obj.bossHp / obj.bossMaxHp) * 100)}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="mt-1.5 w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-150 ${
                    obj.primaryDone ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                  style={{ width: `${Math.round(hud.sectorProgress * 100)}%` }}
                />
              </div>
            )}

            {/* Compact Optional Secondary & Skill Pips */}
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
              <span className={`inline-flex items-center gap-1 ${obj.secondary1Done ? 'text-emerald-400' : ''}`}>
                {obj.secondary1Done ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3" />}
                {obj.secondary1Label}
              </span>
              <span className={`inline-flex items-center gap-1 ${obj.secondary2Done ? 'text-emerald-400' : ''}`}>
                {obj.secondary2Done ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3" />}
                {obj.secondary2Label}
              </span>
              <span className={`inline-flex items-center gap-1 ${obj.skillDone ? 'text-amber-300' : ''}`}>
                {obj.skillDone ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3" />}
                {obj.skillLabel}
              </span>
            </div>
          </div>

          {/* Non-Blocking Sector Clear & Medal Banner */}
          <AnimatePresence>
            {hud.sectorBanner && (
              <motion.div
                initial={{ opacity: 0, y: -10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8 }}
                className="rounded-xl bg-[#0B1017]/94 border border-amber-400/60 px-4 py-2 text-center shadow-xl"
              >
                <div className="font-display text-lg font-bold tracking-wide text-amber-300 leading-tight">
                  {hud.sectorBanner.title}
                </div>
                <div className="font-mono text-[11px] text-slate-200">
                  {hud.sectorBanner.subtitle}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Top-Right: Quick Bomb Button, Mute & Pause */}
        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={
              (hud.bombsReady <= 0 &&
                !(hud.activeOverdriveKind === 'salvo' && hud.activeOverdriveTimer > 0)) ||
              hud.weaponsJamTimer > 0
            }
            onClick={onDropBomb}
            title="Drop Mk-82 Bomb (F / Right-Click)"
            className={`h-9 px-3 rounded-lg border font-mono text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              hud.weaponsJamTimer > 0
                ? 'bg-rose-950/90 border-rose-500/60 text-rose-300 cursor-not-allowed'
                : hud.activeOverdriveKind === 'salvo' && hud.activeOverdriveTimer > 0
                  ? 'bg-emerald-500 border-emerald-200 text-[#0B1017]'
                  : hud.bombsReady > 0
                    ? hud.ccipLocked
                      ? 'bg-emerald-500 border-emerald-300 text-[#0B1017]'
                      : 'bg-[#0B1017]/88 border-amber-400/50 text-amber-300 hover:bg-amber-500/20'
                    : 'bg-[#0B1017]/75 border-white/10 text-slate-500 cursor-not-allowed'
            }`}
          >
            {hud.weaponsJamTimer > 0
              ? `JAM ${hud.weaponsJamTimer.toFixed(1)}s`
              : hud.activeOverdriveKind === 'salvo' && hud.activeOverdriveTimer > 0
                ? 'SALVO ∞'
                : `MK-82 (${hud.bombsReady}/${hud.maxBombs})`}
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="h-9 w-9 flex items-center justify-center rounded-lg bg-[#0B1017]/88 hover:bg-[#151E30] border border-white/12 text-slate-200 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-amber-300" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            aria-label="Pause game"
            className="h-9 px-3 flex items-center gap-1.5 rounded-lg bg-[#0B1017]/88 hover:bg-[#151E30] border border-white/12 text-xs font-semibold text-slate-100 cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pause</span>
          </button>
        </div>
      </header>

      {/* Diegetic World-Projected HUD Layer (Anchored directly to Aircraft & CCIP) */}
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none">
        {/* 1. Curved Flanking Hull & Flow Arcs + Near-Jet Combo Gauge */}
        {hud.aircraftScreenPos && (
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${hud.aircraftScreenPos.x}px`,
              top: `${hud.aircraftScreenPos.y}px`,
            }}
          >
            <svg width="116" height="116" viewBox="0 0 116 116" className="overflow-visible">
              {/* Left Arc: Titanium Hull Integrity */}
              <g style={{ opacity: hullArcOpacity, transition: 'opacity 300ms ease' }}>
                <circle
                  cx="58"
                  cy="58"
                  r={arcRadius}
                  fill="none"
                  stroke="rgba(15,23,42,0.7)"
                  strokeWidth="4.5"
                  strokeDasharray={`${arcSpanLen} 999`}
                  strokeLinecap="round"
                  transform="rotate(128 58 58)"
                />
                <circle
                  cx="58"
                  cy="58"
                  r={arcRadius}
                  fill="none"
                  stroke={hullPct > 0.55 ? '#10B981' : hullPct > 0.25 ? '#F59E0B' : '#EF4444'}
                  strokeWidth="4.5"
                  strokeDasharray={`${arcSpanLen} 999`}
                  strokeDashoffset={hullOffset}
                  strokeLinecap="round"
                  transform="rotate(128 58 58)"
                />
              </g>

              {/* Right Arc: Flow / Akatsuki Fever Gauge */}
              <g style={{ opacity: flowArcOpacity, transition: 'opacity 300ms ease' }}>
                <circle
                  cx="58"
                  cy="58"
                  r={arcRadius}
                  fill="none"
                  stroke="rgba(15,23,42,0.7)"
                  strokeWidth="4.5"
                  strokeDasharray={`${arcSpanLen} 999`}
                  strokeLinecap="round"
                  transform="rotate(-52 58 58)"
                />
                <circle
                  cx="58"
                  cy="58"
                  r={arcRadius}
                  fill="none"
                  stroke={hud.feverActive ? '#C084FC' : '#38BDF8'}
                  strokeWidth="4.5"
                  strokeDasharray={`${arcSpanLen} 999`}
                  strokeDashoffset={flowOffset}
                  strokeLinecap="round"
                  transform="rotate(-52 58 58)"
                />
              </g>
            </svg>

            {/* Near-Jet Combo Multiplier + Next Threshold Gauge */}
            {hud.combo >= 2 && (
              <div className="absolute left-1/2 -translate-x-1/2 top-[102px] flex flex-col items-center">
                <div className="flex items-baseline gap-1.5 font-mono text-xs font-bold whitespace-nowrap drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                  <span className="text-amber-300">{hud.combo} HIT</span>
                  {hud.comboMultiplier > 1 && (
                    <span className="text-emerald-300">· {hud.comboMultiplier.toFixed(1)}x</span>
                  )}
                </div>
                <div className="w-20 h-1 bg-slate-950/90 rounded-full overflow-hidden mt-0.5">
                  <div
                    className={`h-full transition-[width] duration-75 ${
                      hud.comboInGraceTail ? 'bg-rose-400 animate-pulse' : 'bg-amber-400'
                    }`}
                    style={{
                      width: `${hud.comboInGraceTail ? 100 : Math.round(hud.comboTimer * 100)}%`,
                    }}
                  />
                </div>
                {hud.nextComboThreshold && (
                  <span className="font-mono text-[9px] text-slate-300/90 drop-shadow mt-0.5">
                    {hud.comboInGraceTail ? 'KEEP CHAINING!' : `Next x${hud.nextComboThreshold}`}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* 2. Diegetic Mk-82 Bomb Pips & Weapons Jam Ring around CCIP Reticle */}
        {hud.ccipScreenPos && (
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
            style={{
              left: `${hud.ccipScreenPos.x}px`,
              top: `${hud.ccipScreenPos.y}px`,
            }}
          >
            {hud.weaponsJamTimer > 0 ? (
              <div className="px-2 py-0.5 rounded bg-rose-950/92 border border-rose-500 font-mono text-[10px] font-bold text-rose-200 tracking-wider">
                JAM {hud.weaponsJamTimer.toFixed(1)}s
              </div>
            ) : (
              <div className="mt-10 flex items-center gap-1">
                {Array.from({ length: hud.maxBombs }).map((_, idx) => {
                  const loaded = idx < hud.bombsReady;
                  return (
                    <span
                      key={idx}
                      className={`w-2.5 h-1 rounded-full ${
                        loaded
                          ? hud.ccipLocked
                            ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                            : 'bg-amber-300'
                          : 'bg-white/20'
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 3. Pre-Shot Friendly Fire / Weapons Jam Reticle Alert */}
        {hud.holdFireScreenPos && hud.holdFireReason && (
          <div
            className="absolute -translate-x-1/2 -translate-y-full px-2.5 py-0.5 rounded bg-rose-950/92 border border-rose-500/80 font-mono text-[11px] font-bold tracking-wider text-rose-200 shadow-lg whitespace-nowrap"
            style={{
              left: `${hud.holdFireScreenPos.x}px`,
              top: `${hud.holdFireScreenPos.y - 12}px`,
            }}
          >
            {hud.holdFireReason}
          </div>
        )}

        {/* 4. Off-Screen Edge Chevrons (Boss, Supply Drop, Flak Lock) */}
        {hud.edgeChevrons.map((ch) => {
          const style: React.CSSProperties =
            ch.side === 'left'
              ? { left: '12px', top: `${ch.posPct}%`, transform: 'translateY(-50%)' }
              : ch.side === 'right'
                ? { right: '12px', top: `${ch.posPct}%`, transform: 'translateY(-50%)' }
                : { top: '94px', left: `${ch.posPct}%`, transform: 'translateX(-50%)' };
          const tone =
            ch.kind === 'boss'
              ? 'bg-rose-950/92 border-rose-400 text-rose-200'
              : ch.kind === 'supply_drop'
                ? 'bg-emerald-950/92 border-emerald-400 text-emerald-200'
                : 'bg-amber-950/92 border-amber-400 text-amber-200';
          return (
            <div
              key={ch.id}
              style={style}
              className={`absolute px-2 py-1 rounded border font-mono text-[10px] font-bold tracking-wider flex items-center gap-1 shadow-lg ${tone}`}
            >
              {ch.kind === 'boss' ? (
                <ShieldAlert className="w-3 h-3" />
              ) : (
                <Flame className="w-3 h-3" />
              )}
              <span>{ch.label}</span>
            </div>
          );
        })}

        {/* 5. Floating World-Space Multiplied Score Callouts */}
        {hud.callouts.map((c) => (
          <div
            key={c.id}
            className="absolute -translate-x-1/2 -translate-y-1/2 font-mono font-bold tabular-nums whitespace-nowrap drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]"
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

        {/* 6. Opt-In Developer Performance Telemetry Overlay (Off by default) */}
        {showPerfOverlay && hud.perfTelemetry && (
          <div className="fixed bottom-3 right-3 z-20 rounded-lg bg-[#0B1017]/90 border border-white/14 px-3 py-2 font-mono text-[10px] text-slate-300 shadow-lg leading-relaxed">
            <div className="text-amber-300 font-bold">
              SIM {hud.perfTelemetry.simStepMs.toFixed(2)}ms · DROP {hud.perfTelemetry.droppedSteps}
            </div>
            <div>
              INF {hud.perfTelemetry.activeSoldiers} · TNK {hud.perfTelemetry.activeTanks} · BNK{' '}
              {hud.perfTelemetry.activeBunkers} · PRJ {hud.perfTelemetry.activeProjectiles}
            </div>
            <div className="text-slate-400">
              HASH Q:{hud.perfTelemetry.spatialQueries} / C:{hud.perfTelemetry.spatialCandidates}
            </div>
          </div>
        )}

        {/* 7. Optional Audio Callout Subtitle Bar (Accessibility) */}
        <AnimatePresence>
          {showSubtitles && hud.subtitleCue && (
            <motion.div
              key={hud.subtitleCue}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              className="fixed bottom-20 sm:bottom-6 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-lg bg-[#090D14]/92 border border-white/18 font-mono text-xs font-semibold text-amber-200 tracking-wide shadow-xl whitespace-nowrap max-w-[92vw] truncate"
            >
              {hud.subtitleCue}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 8. In-Flight 3-Way Overdrive Specialization Choice (1.25s slow-mo) */}
      <AnimatePresence>
        {hud.overdriveChoiceActive && onChooseOverdrive && (
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            className="fixed top-24 left-1/2 -translate-x-1/2 z-30 w-[92vw] max-w-lg rounded-2xl bg-[#0D1320]/95 border border-purple-400/75 p-3.5 shadow-[0_18px_50px_rgba(147,51,234,0.45)]"
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-purple-300 inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Overdrive Ready — Choose Specialization
              </span>
              <span className="font-mono text-[11px] text-amber-300 font-bold">
                {Math.max(0, hud.overdriveChoiceTimer).toFixed(1)}s
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onChooseOverdrive('rapid')}
                className="rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/70 px-2.5 py-2 text-left cursor-pointer transition-colors"
              >
                <div className="font-mono text-xs font-bold text-amber-300">[1] RAPID</div>
                <div className="text-[10px] text-slate-200 leading-tight mt-0.5">
                  2x cannon fire &amp; zero heat (8s)
                </div>
              </button>
              <button
                type="button"
                onClick={() => onChooseOverdrive('salvo')}
                className="rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/70 px-2.5 py-2 text-left cursor-pointer transition-colors"
              >
                <div className="font-mono text-xs font-bold text-emerald-300">[2] SALVO</div>
                <div className="text-[10px] text-slate-200 leading-tight mt-0.5">
                  Unlimited instant Mk-82s (8s)
                </div>
              </button>
              <button
                type="button"
                onClick={() => onChooseOverdrive('shield')}
                className="rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/70 px-2.5 py-2 text-left cursor-pointer transition-colors"
              >
                <div className="font-mono text-xs font-bold text-cyan-300">[3] SHIELD</div>
                <div className="text-[10px] text-slate-200 leading-tight mt-0.5">
                  Flak-immune Aegis barrier (10s)
                </div>
              </button>
            </div>
            <div className="mt-2.5 w-full h-1 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-purple-400 to-amber-300 transition-[width] duration-75"
                style={{ width: `${Math.min(100, Math.max(0, (hud.overdriveChoiceTimer / 1.25) * 100))}%` }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
