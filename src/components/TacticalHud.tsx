import { Bomb, Pause, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface TacticalHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onTriggerEmp: () => void;
  onDropBomb: () => void;
}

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

  return (
    <header className="relative z-20 w-full bg-[#14191F] border-b border-slate-800 text-slate-100 select-none">
      <div className="w-full px-4 lg:px-6 py-2 flex items-center justify-between gap-3">
        {/* Left: Core Mission Targets & Combat Forces */}
        <div className="flex items-center gap-3 lg:gap-4 min-w-0 overflow-x-auto">
          <div className="flex items-baseline gap-1.5 shrink-0" title="Fortified Command Bunkers remaining">
            <span className="text-xs font-medium text-slate-400">Bunkers</span>
            <span className="font-mono tabular-nums text-sm lg:text-base font-bold text-amber-400">
              {hud.bunkersRemaining}
            </span>
          </div>

          <span className="text-slate-700 hidden sm:inline" aria-hidden="true">·</span>

          <div className="flex items-baseline gap-1.5 shrink-0">
            <span className="text-xs font-medium text-slate-400">Tanks</span>
            <span className="font-mono tabular-nums text-sm lg:text-base font-bold text-orange-400">
              {hud.tanksRemaining}
            </span>
          </div>

          <span className="text-slate-700 hidden sm:inline" aria-hidden="true">·</span>

          <div className="flex items-baseline gap-1.5 shrink-0">
            <span className="text-xs font-medium text-slate-400">Allies</span>
            <span className="font-mono tabular-nums text-sm lg:text-base font-bold text-sky-400">
              {hud.friendliesAlive}
            </span>
          </div>

          <span className="text-slate-700 hidden md:inline" aria-hidden="true">·</span>

          <div className="hidden md:flex items-baseline gap-1.5 shrink-0">
            <span className="text-xs font-medium text-slate-400">Graze</span>
            <span className="font-mono tabular-nums text-sm font-bold text-cyan-300">
              {hud.grazeCount}
            </span>
          </div>

          {hud.combo > 1 && (
            <>
              <span className="text-slate-700 hidden lg:inline" aria-hidden="true">·</span>
              <div className="hidden lg:flex flex-col justify-center shrink-0 min-w-[48px]">
                <div className="flex items-baseline gap-1">
                  <span className="text-[11px] font-medium text-slate-400">Chain</span>
                  <span className="font-mono tabular-nums text-sm font-bold text-amber-300">
                    x{hud.combo}
                  </span>
                </div>
                <div className="w-full h-1 bg-slate-800 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-[width] duration-75"
                    style={{ width: `${Math.round(hud.comboTimer * 100)}%` }}
                  />
                </div>
              </div>
            </>
          )}

          {/* Live Aerodynamic Airspeed & Throttle */}
          <span className="text-slate-700 hidden xl:inline" aria-hidden="true">·</span>
          <div className="hidden xl:flex items-baseline gap-1.5 shrink-0 font-mono tabular-nums text-xs">
            <span
              className={
                hud.throttleMode === 'BOOST'
                  ? 'text-emerald-400 font-bold'
                  : hud.throttleMode === 'BRAKE'
                    ? 'text-sky-300 font-bold'
                    : 'text-slate-300 font-semibold'
              }
            >
              {hud.airspeedKnots} KTS
            </span>
            <span className="text-slate-500">{hud.altitudeFt} FT</span>
          </div>
        </div>

        {/* Right: Mk-82 Bomb Bay, Flow EMP, Hull Integrity, Sector, Score & Controls */}
        <div className="flex items-center gap-3 lg:gap-4 shrink-0">
          {/* Interactive Mk-82 Bomb Rack Trigger */}
          <button
            type="button"
            disabled={!hasBombs}
            onClick={onDropBomb}
            title="Drop Mk-82 Bomb onto CCIP reticle (F / B / Right-Click)"
            className={`h-8 px-2.5 inline-flex items-center gap-2 rounded-md border font-mono text-xs font-bold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white ${
              hasBombs
                ? hud.ccipLocked
                  ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300 text-[#0F1419] cursor-pointer'
                  : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/60 text-amber-300 cursor-pointer'
                : 'bg-slate-800/70 border-slate-700 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Bomb className="w-3.5 h-3.5 shrink-0" />
            <span>{hud.ccipLocked && hasBombs ? 'LOCK [F]' : 'MK-82 [F]'}</span>
            <span className="tabular-nums">
              {hud.bombsReady}/{hud.maxBombs}
            </span>
          </button>

          {/* Flow EMP Charge Bar / Trigger Button */}
          {empReady ? (
            <button
              type="button"
              onClick={onTriggerEmp}
              title="Trigger Flow EMP Pulse (E)"
              className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md bg-sky-400 hover:bg-sky-300 text-[#0F1419] font-mono text-xs font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>EMP [E]</span>
            </button>
          ) : (
            <div
              className="hidden sm:flex items-center gap-1.5 shrink-0"
              title="Graze orbs and bomb targets to charge Flow EMP"
            >
              <span className="text-xs font-medium text-slate-400">Flow</span>
              <div className="w-14 h-2 bg-slate-800 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-[width] duration-150"
                  style={{ width: `${hud.flowCharge}%` }}
                />
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold text-sky-300 w-7 text-right">
                {hud.flowCharge}%
              </span>
            </div>
          )}

          {/* A-10 Titanium Hull Integrity */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-xs font-medium text-slate-400">Hull</span>
            <div className="w-14 sm:w-16 h-2 bg-slate-800 rounded-sm overflow-hidden">
              <div
                className={`h-full transition-[width] duration-150 ${
                  hud.aircraftHp > 60
                    ? 'bg-emerald-500'
                    : hud.aircraftHp > 20
                      ? 'bg-amber-500'
                      : 'bg-red-500'
                }`}
                style={{ width: `${Math.round((hud.aircraftHp / Math.max(1, hud.aircraftMaxHp)) * 100)}%` }}
              />
            </div>
            <span
              className={`font-mono tabular-nums text-xs font-bold whitespace-nowrap ${
                hud.aircraftHp > 60
                  ? 'text-emerald-400'
                  : hud.aircraftHp > 20
                    ? 'text-amber-400'
                    : 'text-red-400'
              }`}
            >
              {hud.aircraftHp}%
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-2">
            <span className="font-mono text-xs text-slate-400 whitespace-nowrap">{sectorLabel}</span>
            <div className="w-14 h-1.5 bg-slate-800 rounded-sm overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-[width] duration-150"
                style={{ width: `${Math.round(hud.sectorProgress * 100)}%` }}
              />
            </div>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="text-xs font-medium text-slate-400">Score</span>
            <span
              className={`font-mono tabular-nums text-base lg:text-lg font-bold ${
                hud.liveScore < 0 ? 'text-red-400' : 'text-amber-400'
              }`}
            >
              {hud.liveScore.toLocaleString()}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              title={muted ? 'Unmute sound' : 'Mute sound'}
              className="h-8 w-8 flex items-center justify-center rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onPause}
              aria-label="Pause game"
              title="Pause (Esc)"
              className="h-8 px-2.5 flex items-center gap-1.5 rounded-md bg-slate-800/80 hover:bg-slate-700 text-xs font-semibold text-slate-100 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Pause className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Pause</span>
            </button>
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
