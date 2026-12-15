'use client';

import { Bomb, Pause, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { HudSnapshot } from '../game/types';

interface TacticalHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onTriggerEmp: () => void;
  onDropBomb: () => void;
}

const TACTILE_SPRING = { type: 'spring', stiffness: 460, damping: 26 } as const;

export function TacticalHud({
  hud,
  muted,
  onToggleMute,
  onPause,
  onTriggerEmp,
  onDropBomb,
}: TacticalHudProps) {
  const sectorLabel =
    hud.gameMode === 'sortie'
      ? `Sector ${hud.currentSector} / ${hud.totalSectors}`
      : `Sector ${hud.currentSector}`;
  const empReady = hud.flowCharge >= 100;
  const hasBombs = hud.bombsReady > 0;
  const hullPct = Math.round((hud.aircraftHp / Math.max(1, hud.aircraftMaxHp)) * 100);
  const hullCritical = hullPct <= 25;

  return (
    <header className="relative z-20 w-full bg-[#0B1017]/88 backdrop-blur-md border-b border-white/10 text-slate-100 select-none shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
      <div className="w-full px-4 lg:px-6 py-2 flex items-center justify-between gap-3">
        {/* Left: Core Mission Targets & Combat Forces */}
        <div className="flex items-center gap-2.5 lg:gap-3.5 min-w-0 overflow-x-auto">
          <div
            className="flex items-baseline gap-1.5 shrink-0 px-2 py-1 rounded-md bg-white/[0.03] border border-white/[0.06]"
            title="Fortified Command Bunkers remaining"
          >
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Bunkers
            </span>
            <span className="font-mono tabular-nums text-sm lg:text-base font-bold text-amber-400">
              {hud.bunkersRemaining}
            </span>
          </div>

          <div className="flex items-baseline gap-1.5 shrink-0 px-2 py-1 rounded-md bg-white/[0.03] border border-white/[0.06]">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Tanks
            </span>
            <span className="font-mono tabular-nums text-sm lg:text-base font-bold text-orange-400">
              {hud.tanksRemaining}
            </span>
          </div>

          <div className="flex items-baseline gap-1.5 shrink-0 px-2 py-1 rounded-md bg-white/[0.03] border border-white/[0.06]">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Allies
            </span>
            <span className="font-mono tabular-nums text-sm lg:text-base font-bold text-sky-400">
              {hud.friendliesAlive}
            </span>
          </div>

          <div className="hidden md:flex items-baseline gap-1.5 shrink-0 px-2 py-1 rounded-md bg-white/[0.03] border border-white/[0.06]">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Graze
            </span>
            <span className="font-mono tabular-nums text-sm font-bold text-cyan-300">
              {hud.grazeCount}
            </span>
          </div>

          <AnimatePresence>
            {hud.combo > 1 && (
              <motion.div
                key="combo-chain"
                initial={{ opacity: 0, scale: 0.82, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={TACTILE_SPRING}
                className="hidden lg:flex flex-col justify-center shrink-0 min-w-[64px] px-2.5 py-0.5 rounded-md bg-amber-500/12 border border-amber-400/35 shadow-[0_0_16px_rgba(245,158,11,0.18)]"
              >
                <div className="flex items-baseline justify-between gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-200/80">
                    Chain
                  </span>
                  <motion.span
                    key={hud.combo}
                    initial={{ scale: 1.25 }}
                    animate={{ scale: 1 }}
                    transition={TACTILE_SPRING}
                    className="font-mono tabular-nums text-sm font-bold text-amber-300"
                  >
                    x{hud.combo}
                  </motion.span>
                </div>
                <div className="w-full h-1 bg-slate-900/90 rounded-full overflow-hidden mt-0.5">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-yellow-300 transition-[width] duration-75"
                    style={{ width: `${Math.round(hud.comboTimer * 100)}%` }}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Live Aerodynamic Airspeed & Throttle */}
          <div className="hidden xl:flex items-center gap-2 shrink-0 font-mono tabular-nums text-xs px-2.5 py-1 rounded-md bg-white/[0.03] border border-white/[0.06]">
            <span
              className={
                hud.throttleMode === 'BOOST'
                  ? 'text-emerald-400 font-bold drop-shadow-[0_0_8px_rgba(52,211,153,0.45)]'
                  : hud.throttleMode === 'BRAKE'
                    ? 'text-sky-300 font-bold'
                    : 'text-slate-200 font-semibold'
              }
            >
              {hud.airspeedKnots} KTS
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-400">{hud.altitudeFt} FT</span>
          </div>
        </div>

        {/* Right: Mk-82 Bomb Bay, Flow EMP, Hull Integrity, Sector, Score & Controls */}
        <div className="flex items-center gap-2.5 lg:gap-3.5 shrink-0">
          {/* Interactive Mk-82 Bomb Rack Trigger with individual bomb pips */}
          <motion.button
            type="button"
            disabled={!hasBombs}
            onClick={onDropBomb}
            whileHover={hasBombs ? { scale: 1.03, y: -1 } : undefined}
            whileTap={hasBombs ? { scale: 0.95 } : undefined}
            transition={TACTILE_SPRING}
            title="Drop Mk-82 Bomb onto CCIP reticle (F / B / Right-Click)"
            className={`relative h-8 px-2.5 inline-flex items-center gap-2 rounded-md border font-mono text-xs font-bold transition-colors whitespace-nowrap overflow-hidden focus-visible:outline-2 focus-visible:outline-white ${
              hasBombs
                ? hud.ccipLocked
                  ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300 text-[#0B1017] cursor-pointer shadow-[0_0_18px_rgba(16,185,129,0.45)]'
                  : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/55 text-amber-300 cursor-pointer shadow-[0_0_12px_rgba(245,158,11,0.14)]'
                : 'bg-slate-800/70 border-slate-700 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Bomb className="w-3.5 h-3.5 shrink-0" />
            <span>{hud.ccipLocked && hasBombs ? 'LOCK [F]' : 'MK-82 [F]'}</span>
            <span className="flex items-center gap-1" aria-label={`${hud.bombsReady} of ${hud.maxBombs} bombs ready`}>
              {Array.from({ length: hud.maxBombs }).map((_, idx) => {
                const loaded = idx < hud.bombsReady;
                return (
                  <span
                    key={idx}
                    className={`w-1.5 h-3 rounded-xs transition-all ${
                      loaded
                        ? hud.ccipLocked
                          ? 'bg-[#0B1017]'
                          : 'bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.7)]'
                        : 'bg-white/15'
                    }`}
                  />
                );
              })}
            </span>
            {hud.bombsReady < hud.maxBombs && (
              <span
                className="absolute bottom-0 left-0 h-0.5 bg-amber-400/80 transition-[width] duration-100"
                style={{ width: `${Math.round(hud.bombReloadProgress * 100)}%` }}
              />
            )}
          </motion.button>

          {/* Flow EMP Charge Bar / Trigger Button */}
          {empReady ? (
            <motion.button
              type="button"
              onClick={onTriggerEmp}
              initial={{ scale: 0.9 }}
              animate={{ scale: [1, 1.04, 1] }}
              transition={{ repeat: Infinity, duration: 1.5, ease: 'easeInOut' }}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              title="Trigger Flow EMP Pulse (E)"
              className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md bg-sky-400 hover:bg-sky-300 text-[#0B1017] font-mono text-xs font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap shadow-[0_0_20px_rgba(56,189,248,0.5)] focus-visible:outline-2 focus-visible:outline-white"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>EMP [E]</span>
            </motion.button>
          ) : (
            <div
              className="hidden sm:flex items-center gap-1.5 shrink-0 px-2 py-1 rounded-md bg-white/[0.03] border border-white/[0.06]"
              title="Graze orbs and bomb targets to charge Flow EMP"
            >
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Flow
              </span>
              <div className="w-14 h-2 bg-slate-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-[width] duration-150"
                  style={{ width: `${hud.flowCharge}%` }}
                />
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold text-sky-300 w-7 text-right">
                {hud.flowCharge}%
              </span>
            </div>
          )}

          {/* A-10 Titanium Hull Integrity */}
          <div
            className={`flex items-center gap-1.5 shrink-0 px-2 py-1 rounded-md border transition-colors ${
              hullCritical
                ? 'bg-red-500/15 border-red-500/50 animate-pulse'
                : 'bg-white/[0.03] border-white/[0.06]'
            }`}
          >
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Hull
            </span>
            <div className="w-14 sm:w-16 h-2 bg-slate-900 rounded-full overflow-hidden">
              <div
                className={`h-full transition-[width] duration-150 ${
                  hud.aircraftHp > 60
                    ? 'bg-gradient-to-r from-emerald-500 to-emerald-400'
                    : hud.aircraftHp > 25
                      ? 'bg-gradient-to-r from-amber-500 to-amber-400'
                      : 'bg-gradient-to-r from-red-600 to-rose-400'
                }`}
                style={{ width: `${hullPct}%` }}
              />
            </div>
            <span
              className={`font-mono tabular-nums text-xs font-bold whitespace-nowrap ${
                hud.aircraftHp > 60
                  ? 'text-emerald-400'
                  : hud.aircraftHp > 25
                    ? 'text-amber-400'
                    : 'text-red-400'
              }`}
            >
              {hud.aircraftHp}%
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-2">
            <span className="font-mono text-xs text-slate-400 whitespace-nowrap">{sectorLabel}</span>
            <div className="w-14 h-1.5 bg-slate-900 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-amber-300 transition-[width] duration-150"
                style={{ width: `${Math.round(hud.sectorProgress * 100)}%` }}
              />
            </div>
          </div>

          <div className="flex items-baseline gap-1.5 pl-1">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Score
            </span>
            <span
              className={`font-mono tabular-nums text-base lg:text-lg font-bold ${
                hud.liveScore < 0
                  ? 'text-red-400'
                  : 'text-amber-400 drop-shadow-[0_0_10px_rgba(245,158,11,0.28)]'
              }`}
            >
              {hud.liveScore.toLocaleString()}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <motion.button
              type="button"
              onClick={onToggleMute}
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              transition={TACTILE_SPRING}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              title={muted ? 'Unmute sound' : 'Mute sound'}
              className="h-8 w-8 flex items-center justify-center rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-amber-300" />}
            </motion.button>
            <motion.button
              type="button"
              onClick={onPause}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              transition={TACTILE_SPRING}
              aria-label="Pause game"
              title="Pause (Esc)"
              className="h-8 px-2.5 flex items-center gap-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-slate-100 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Pause className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Pause</span>
            </motion.button>
          </div>
        </div>
      </div>

      {/* Subtle bottom progress hairline on smaller screens */}
      <div className="lg:hidden w-full h-1 bg-slate-900">
        <div
          className="h-full bg-amber-500 transition-[width] duration-150"
          style={{ width: `${Math.round(hud.sectorProgress * 100)}%` }}
        />
      </div>
    </header>
  );
}
