'use client';

import {
  Camera,
  Crosshair,
  Flame,
  Pause,
  PlaneLanding,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SkyDuelEncounter, SkyDuelHudSnapshot, SkyDuelTargetHud } from '../game/skyDuel/types';

interface SkyDuelHudProps {
  hud: SkyDuelHudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onToggleGear: () => void;
  onToggleCamera: () => void;
  onFireMissile: () => void;
  onDeployFlares: () => void;
  onRestart: (encounter: SkyDuelEncounter) => void;
  onReturnHangar: () => void;
}

const COMPASS_LABELS: Array<{ deg: number; label: string }> = [
  { deg: 0, label: 'N' },
  { deg: 45, label: 'NE' },
  { deg: 90, label: 'E' },
  { deg: 135, label: 'SE' },
  { deg: 180, label: 'S' },
  { deg: 225, label: 'SW' },
  { deg: 270, label: 'W' },
  { deg: 315, label: 'NW' },
];

function wrapAngleDelta(deg: number, centerDeg: number): number {
  let d = deg - centerDeg;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

function getTargetLabel(t: SkyDuelTargetHud): string {
  if (t.kind === 'bandit') return 'TGT';
  return t.kind;
}

function getTargetColor(t: SkyDuelTargetHud): {
  border: string;
  text: string;
  fill: string;
} {
  if (t.lockState === 'locked') {
    return { border: '#FF3B30', text: '#FF6B63', fill: 'rgba(255,59,48,0.16)' };
  }
  if (t.lockState === 'acquiring') {
    return { border: '#FFB020', text: '#FFD074', fill: 'rgba(255,176,32,0.12)' };
  }
  if (t.kind === 'SWBM') {
    return { border: '#FF5C5C', text: '#FF9A9A', fill: 'rgba(255,92,92,0.1)' };
  }
  if (t.kind === 'SAM') {
    return { border: '#FF9500', text: '#FFC970', fill: 'rgba(255,149,0,0.08)' };
  }
  if (t.kind === 'ENG') {
    return { border: '#38BDF8', text: '#7DD3FC', fill: 'rgba(56,189,248,0.08)' };
  }
  return { border: '#34E8C6', text: '#67F5DC', fill: 'rgba(52,232,198,0.08)' };
}

export function SkyDuelHud({
  hud,
  muted,
  onToggleMute,
  onTogglePause,
  onToggleGear,
  onToggleCamera,
  onFireMissile,
  onDeployFlares,
  onRestart,
  onReturnHangar,
}: SkyDuelHudProps) {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const headingStr = String(Math.round(((hud.headingDeg % 360) + 360) % 360)).padStart(3, '0');
  const speedStr = String(Math.round(hud.speedKnots)).padStart(3, '0');
  const altStr = String(Math.round(hud.altitudeFt)).padStart(4, '0');

  const threatColor = hud.incomingMissile
    ? '#FF2D20'
    : hud.threatActive
      ? '#EF4444'
      : '#2563EB';
  const threatBg = hud.incomingMissile
    ? 'rgba(127, 29, 29, 0.72)'
    : hud.threatActive
      ? 'rgba(153, 27, 27, 0.45)'
      : 'rgba(23, 37, 84, 0.55)';

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden select-none font-mono text-white">
      {/* Subtle amber/red edge flash during SWBM shockwave or incoming missile */}
      {(hud.swbmBlastActive || hud.incomingMissile) && !hud.gameOver && (
        <div
          className="absolute inset-0"
          style={{
            boxShadow: hud.swbmBlastActive
              ? 'inset 0 0 110px rgba(255, 160, 40, 0.52)'
              : 'inset 0 0 85px rgba(239, 68, 68, 0.45)',
          }}
        />
      )}

      {/* Projected Target Boxes + Lead Pips + Offscreen Red Directional Arrows */}
      <div className="absolute inset-0">
        {hud.targets.map((t) => {
          const palette = getTargetColor(t);
          if (t.offscreen) {
            return (
              <div
                key={t.id}
                className="absolute"
                style={{
                  left: `${t.arrowX * 100}%`,
                  top: `${t.arrowY * 100}%`,
                  transform: `translate(-50%, -50%) rotate(${t.arrowAngleDeg}deg)`,
                }}
              >
                <div
                  className="w-0 h-0"
                  style={{
                    borderTop: '7px solid transparent',
                    borderBottom: '7px solid transparent',
                    borderLeft:
                      t.kind === 'bandit' || t.kind === 'SWBM'
                        ? '13px solid #FF3B30'
                        : '11px solid #F59E0B',
                    filter: 'drop-shadow(0 0 4px rgba(255,59,48,0.65))',
                  }}
                />
              </div>
            );
          }

          const hpRatio = Math.max(0, Math.min(1, t.hp / Math.max(1, t.maxHp)));
          const boxSize = t.kind === 'bandit' ? 40 : 34;

          return (
            <div key={t.id}>
              {/* Cannon lead pip for bandits */}
              {t.kind === 'bandit' && t.distanceM < 900 && (
                <div
                  className="absolute w-3.5 h-3.5 rounded-full border"
                  style={{
                    left: `${t.leadX * 100}%`,
                    top: `${t.leadY * 100}%`,
                    transform: 'translate(-50%, -50%)',
                    borderColor: t.lockState === 'locked' ? '#FF5A52' : '#42F5C5',
                    backgroundColor: 'rgba(0,0,0,0.2)',
                  }}
                >
                  <div
                    className="w-1 h-1 rounded-full absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                    style={{
                      backgroundColor: t.lockState === 'locked' ? '#FF5A52' : '#42F5C5',
                    }}
                  />
                </div>
              )}

              {/* Target Box */}
              <div
                className="absolute"
                style={{
                  left: `${t.screenX * 100}%`,
                  top: `${t.screenY * 100}%`,
                  transform: 'translate(-50%, -50%)',
                }}
              >
                {/* Outer lock diamond when acquiring/locked */}
                {t.lockState !== 'none' && (
                  <div
                    className="absolute left-1/2 top-1/2"
                    style={{
                      width: boxSize + 10,
                      height: boxSize + 10,
                      border: `2px solid ${palette.border}`,
                      transform: 'translate(-50%, -50%) rotate(45deg)',
                      backgroundColor: t.lockState === 'locked' ? palette.fill : 'transparent',
                    }}
                  />
                )}
                {/* Primary square target bracket */}
                <div
                  className="relative"
                  style={{
                    width: boxSize,
                    height: boxSize,
                    border: `1.5px solid ${palette.border}`,
                    backgroundColor: palette.fill,
                  }}
                >
                  <span
                    className="absolute -top-4 left-0 text-[9px] font-bold tracking-wider whitespace-nowrap"
                    style={{
                      color: palette.text,
                      textShadow: '0 1px 2px rgba(0,0,0,0.9)',
                    }}
                  >
                    {getTargetLabel(t)}
                    {t.kind === 'bandit' ? ` ${t.callsign}` : ''}
                  </span>
                  {/* Mini HP bar along bottom edge */}
                  {hpRatio < 0.99 && (
                    <div className="absolute -bottom-1.5 left-0 right-0 h-[2px] bg-black/70">
                      <div
                        className="h-full"
                        style={{
                          width: `${hpRatio * 100}%`,
                          backgroundColor: palette.border,
                        }}
                      />
                    </div>
                  )}
                  <span
                    className="absolute -bottom-4 left-1/2 -translate-x-1/2 text-[9px] font-bold tabular-nums whitespace-nowrap"
                    style={{
                      color: palette.text,
                      textShadow: '0 1px 2px rgba(0,0,0,0.9)',
                    }}
                  >
                    {Math.round(t.distanceM)}m
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Green Circular Center Gun/Lock Reticle (Ace Combat X style) */}
      {!hud.gameOver && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <svg width="78" height="78" viewBox="0 0 78 78" className="opacity-90">
            <circle
              cx="39"
              cy="39"
              r="24"
              fill="none"
              stroke={hud.incomingMissile ? '#FF3B30' : '#3CE8B2'}
              strokeWidth="1.5"
              strokeDasharray="10 6"
            />
            <circle
              cx="39"
              cy="39"
              r="14"
              fill="none"
              stroke="#3CE8B2"
              strokeWidth="1"
              opacity="0.7"
            />
            <line x1="39" y1="7" x2="39" y2="17" stroke="#3CE8B2" strokeWidth="1.5" />
            <line x1="39" y1="61" x2="39" y2="71" stroke="#3CE8B2" strokeWidth="1.5" />
            <line x1="7" y1="39" x2="17" y2="39" stroke="#3CE8B2" strokeWidth="1.5" />
            <line x1="61" y1="39" x2="71" y2="39" stroke="#3CE8B2" strokeWidth="1.5" />
            <circle cx="39" cy="39" r="1.8" fill="#5EFCE8" />
          </svg>
        </div>
      )}

      {/* TOP-LEFT: Classified Mission Stamp & Score */}
      <div className="absolute top-3 left-3 flex flex-col gap-1.5">
        <div
          className="px-2.5 py-1.5 border border-white/20 rounded-sm"
          style={{ backgroundColor: 'rgba(8, 13, 22, 0.78)' }}
        >
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-bold tracking-[0.18em] text-[#F59E0B] uppercase">
              TS/SCI // BLACK-BOX
            </span>
            <span className="text-[9px] text-slate-400">
              {hud.encounter === 'fortress' ? 'CASE-02' : 'CASE-01'}
            </span>
          </div>
          <div className="flex items-baseline gap-3 mt-0.5">
            <span className="text-xs font-bold tracking-wider text-white">
              {hud.fortressActive ? hud.fortressName : `WAVE ${hud.wave}`}
            </span>
            <span className="text-[11px] font-bold text-[#42F5C5] tabular-nums">
              SPL {hud.splashes}
            </span>
            <span className="text-[11px] text-amber-300 tabular-nums">
              {hud.score.toLocaleString()}
            </span>
          </div>
        </div>

        {/* SWBM Countdown Alert */}
        {hud.swbmCountdown !== null && !hud.fortressDying && (
          <div
            className="px-2.5 py-1 border border-red-500/80 rounded-sm flex items-center gap-2"
            style={{ backgroundColor: 'rgba(127, 29, 29, 0.85)' }}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="text-[11px] font-bold tracking-wider text-amber-200 tabular-nums">
              SWBM IMPACT {String(Math.ceil(hud.swbmCountdown)).padStart(2, '0')}s
            </span>
          </div>
        )}
      </div>

      {/* TOP-CENTER: GTA-Style Compass Bar + Dynamic Blue/Red Threat Bar */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 w-[min(460px,58vw)] flex flex-col items-center gap-1.5">
        <div
          className="relative w-full h-7 overflow-hidden border border-white/20 rounded-sm"
          style={{ backgroundColor: threatBg }}
        >
          {/* Threat color rail */}
          <div
            className="absolute top-0 left-0 right-0 h-[4px]"
            style={{ backgroundColor: threatColor }}
          />
          {/* Heading ticks & cardinal markers */}
          {COMPASS_LABELS.map((c) => {
            const delta = wrapAngleDelta(c.deg, hud.headingDeg);
            if (Math.abs(delta) > 95) return null;
            const pct = 50 + (delta / 95) * 50;
            return (
              <div
                key={c.label}
                className="absolute bottom-0.5 flex flex-col items-center"
                style={{ left: `${pct}%`, transform: 'translateX(-50%)' }}
              >
                <span className="text-[10px] font-bold tracking-wider text-white/95 leading-none">
                  {c.label}
                </span>
                <div className="w-[1px] h-1.5 bg-white/60 mt-0.5" />
              </div>
            );
          })}
          {/* Center caret + heading readout */}
          <div className="absolute top-[4px] left-1/2 -translate-x-1/2 flex flex-col items-center">
            <div
              className="w-0 h-0"
              style={{
                borderLeft: '4px solid transparent',
                borderRight: '4px solid transparent',
                borderTop: '5px solid #FFFFFF',
              }}
            />
          </div>
          <span
            className="absolute right-2 bottom-1 text-[9px] font-bold text-white/80 tabular-nums"
          >
            {headingStr}°
          </span>
        </div>

        {/* Airborne Fortress Subsystem Health Bar */}
        {hud.fortressActive && !hud.fortressDying && (
          <div
            className="w-full px-2.5 py-1 border border-red-400/45 rounded-sm"
            style={{ backgroundColor: 'rgba(12, 16, 26, 0.82)' }}
          >
            <div className="flex items-center justify-between text-[10px] font-bold tracking-wider mb-0.5">
              <span className="text-red-300">{hud.fortressName}</span>
              <span className="text-slate-200 tabular-nums">
                SYS {hud.fortressSubsystemsAlive}/{hud.fortressSubsystemsTotal} · SWBM{' '}
                {hud.fortressSwbmAlive}
              </span>
            </div>
            <div className="w-full h-1.5 bg-black/70 overflow-hidden">
              <div
                className="h-full transition-[width] duration-150"
                style={{
                  width: `${Math.max(0, Math.min(100, hud.fortressHpPct * 100))}%`,
                  background: 'linear-gradient(90deg, #DC2626 0%, #F59E0B 100%)',
                }}
              />
            </div>
          </div>
        )}

        {/* Ace Combat Radio Transmission Banner */}
        {hud.radioBanner && (
          <div
            className="w-full px-3 py-1.5 border rounded-sm text-center"
            style={{
              backgroundColor: 'rgba(6, 10, 18, 0.84)',
              borderColor:
                hud.radioBanner.faction === 'ally'
                  ? 'rgba(56, 189, 248, 0.55)'
                  : 'rgba(248, 113, 113, 0.55)',
            }}
          >
            <div
              className="text-[10px] font-bold uppercase tracking-[0.16em]"
              style={{
                color: hud.radioBanner.faction === 'ally' ? '#60A5FA' : '#F87171',
              }}
            >
              {hud.radioBanner.speaker}
            </div>
            <div className="text-[12px] font-semibold tracking-wide text-white mt-0.5 leading-snug">
              &laquo; {hud.radioBanner.text} &raquo;
            </div>
          </div>
        )}
      </div>

      {/* TOP-RIGHT: Utility Buttons (Mute / Pause / Hangar) */}
      <div className="pointer-events-auto absolute top-3 right-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleMute}
          title={muted ? 'Unmute audio' : 'Mute audio'}
          className="h-8 w-8 flex items-center justify-center rounded-sm border border-white/20 text-slate-200 hover:text-white cursor-pointer"
          style={{ backgroundColor: 'rgba(8, 13, 22, 0.78)' }}
        >
          {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={onTogglePause}
          title="Pause (Esc / P)"
          className="h-8 px-2.5 flex items-center gap-1.5 rounded-sm border border-white/20 text-[10px] font-bold tracking-wider uppercase text-slate-200 hover:text-white cursor-pointer"
          style={{ backgroundColor: 'rgba(8, 13, 22, 0.78)' }}
        >
          <Pause className="w-3.5 h-3.5" />
          <span>Pause</span>
        </button>
      </div>

      {/* MID-LEFT: Boxed Cyan SPEED Gauge + G-Load */}
      <div className="absolute left-4 top-1/2 -translate-y-1/2 flex flex-col gap-1.5">
        <div
          className="px-3 py-1.5 border border-[#42F5C5]/75 rounded-sm min-w-[82px]"
          style={{ backgroundColor: 'rgba(6, 18, 22, 0.68)' }}
        >
          <div className="text-[9px] font-bold tracking-[0.2em] text-[#67F5DC]">SPEED</div>
          <div className="text-xl font-bold leading-tight text-[#A5FFF0] tabular-nums">
            {speedStr}
          </div>
        </div>
        <div
          className="px-2.5 py-1 border border-white/15 rounded-sm flex items-center justify-between text-[10px]"
          style={{ backgroundColor: 'rgba(6, 14, 22, 0.64)' }}
        >
          <span className="text-slate-400">G-LOAD</span>
          <span className="font-bold text-amber-300 tabular-nums">
            {hud.gLoad.toFixed(1)}G
          </span>
        </div>
      </div>

      {/* MID-RIGHT: Boxed Cyan ALT Gauge + Bandits */}
      <div className="absolute right-4 top-1/2 -translate-y-1/2 flex flex-col gap-1.5 items-end">
        <div
          className="px-3 py-1.5 border border-[#42F5C5]/75 rounded-sm min-w-[88px] text-right"
          style={{ backgroundColor: 'rgba(6, 18, 22, 0.68)' }}
        >
          <div className="text-[9px] font-bold tracking-[0.2em] text-[#67F5DC]">ALT</div>
          <div className="text-xl font-bold leading-tight text-[#A5FFF0] tabular-nums">
            {altStr}
          </div>
        </div>
        <div
          className="px-2.5 py-1 border border-white/15 rounded-sm flex items-center gap-2 text-[10px]"
          style={{ backgroundColor: 'rgba(6, 14, 22, 0.64)' }}
        >
          <span className="text-slate-400">TGT</span>
          <span className="font-bold text-red-400 tabular-nums">{hud.banditsAlive}</span>
        </div>
      </div>

      {/* CENTER STATUS STAMP FLASH ("SYS / DESTROYED", "MISS") */}
      {hud.statusStamp && !hud.gameOver && (
        <div
          key={hud.statusStamp.id}
          className="absolute left-1/2 top-[34%] -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
        >
          <span
            className="px-2 py-0.5 text-[10px] font-bold tracking-[0.24em] border rounded-sm"
            style={{
              backgroundColor: 'rgba(10, 12, 18, 0.86)',
              borderColor:
                hud.statusStamp.tone === 'danger'
                  ? '#FF3B30'
                  : hud.statusStamp.tone === 'warn'
                    ? '#F59E0B'
                    : '#34D399',
              color:
                hud.statusStamp.tone === 'danger'
                  ? '#FF6B63'
                  : hud.statusStamp.tone === 'warn'
                    ? '#FCD34D'
                    : '#6EE7B7',
            }}
          >
            {hud.statusStamp.topLabel}
          </span>
          <div
            className="mt-1 px-4 py-1 text-xl font-bold tracking-[0.22em] border-2 rounded-sm"
            style={{
              backgroundColor: 'rgba(10, 12, 18, 0.82)',
              borderColor:
                hud.statusStamp.tone === 'danger'
                  ? '#FF3B30'
                  : hud.statusStamp.tone === 'warn'
                    ? '#F59E0B'
                    : '#34D399',
              color:
                hud.statusStamp.tone === 'danger'
                  ? '#FF5A52'
                  : hud.statusStamp.tone === 'warn'
                    ? '#FBBF24'
                    : '#6EE7B7',
            }}
          >
            {hud.statusStamp.mainLabel}
          </div>
        </div>
      )}

      {/* SPLASH BANNER */}
      {hud.splashBanner && !hud.gameOver && (
        <div
          key={hud.splashBanner.id}
          className="absolute left-1/2 top-[22%] -translate-x-1/2 px-5 py-2 border border-amber-400/70 rounded-sm text-center"
          style={{ backgroundColor: 'rgba(15, 20, 30, 0.88)' }}
        >
          <div className="text-lg font-bold tracking-[0.2em] text-amber-300">
            {hud.splashBanner.label}
          </div>
          <div className="text-[10px] tracking-[0.16em] text-slate-300 uppercase">
            {hud.splashBanner.subtitle}
          </div>
        </div>
      )}

      {/* BOTTOM DOCK: Aircraft Integrity, Weapons & Quick Controls */}
      {!hud.gameOver && (
        <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-2 max-w-[96vw]">
          {/* Hull + Cannon Heat */}
          <div
            className="px-3 py-1.5 border border-white/20 rounded-sm flex items-center gap-3"
            style={{ backgroundColor: 'rgba(8, 13, 22, 0.82)' }}
          >
            <div className="w-24">
              <div className="flex justify-between text-[9px] font-bold mb-0.5">
                <span className="text-slate-300">HULL</span>
                <span className={hpPct < 35 ? 'text-red-400' : 'text-emerald-300'}>
                  {Math.round(hpPct)}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-white/10">
                <div
                  className="h-full transition-[width] duration-150"
                  style={{
                    width: `${hpPct}%`,
                    backgroundColor: hpPct < 35 ? '#EF4444' : '#10B981',
                  }}
                />
              </div>
            </div>
            <div className="w-20">
              <div className="flex justify-between text-[9px] font-bold mb-0.5">
                <span className="text-slate-300">30MM</span>
                <span className={hud.cannonOverheated ? 'text-red-400' : 'text-amber-300'}>
                  {hud.cannonOverheated ? 'HOT' : `${Math.round(hud.cannonHeat * 100)}%`}
                </span>
              </div>
              <div className="w-full h-1.5 bg-white/10">
                <div
                  className="h-full transition-[width] duration-100"
                  style={{
                    width: `${Math.min(100, hud.cannonHeat * 100)}%`,
                    backgroundColor: hud.cannonOverheated ? '#EF4444' : '#F59E0B',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Interactive Weapon / Stunt Controls */}
          <div
            className="px-1.5 py-1 border border-white/20 rounded-sm flex items-center gap-1"
            style={{ backgroundColor: 'rgba(8, 13, 22, 0.82)' }}
          >
            <button
              type="button"
              onClick={onFireMissile}
              className="h-7 px-2 rounded-sm border border-red-400/40 text-[10px] font-bold flex items-center gap-1 text-red-200 hover:bg-red-500/20 cursor-pointer"
            >
              <Crosshair className="w-3 h-3" />
              <span>
                [F] MSL {hud.missiles}/{hud.maxMissiles}
              </span>
            </button>
            <button
              type="button"
              onClick={onDeployFlares}
              className="h-7 px-2 rounded-sm border border-amber-400/40 text-[10px] font-bold flex items-center gap-1 text-amber-200 hover:bg-amber-500/20 cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              <span>
                [Q] FLR {hud.flares}/{hud.maxFlares}
              </span>
            </button>
            <button
              type="button"
              onClick={onToggleGear}
              className={`h-7 px-2 rounded-sm border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                hud.gearDown
                  ? 'border-sky-400 bg-sky-500/25 text-sky-200'
                  : 'border-white/20 text-slate-300 hover:text-white'
              }`}
            >
              <PlaneLanding className="w-3 h-3" />
              <span>[G] GEAR</span>
            </button>
            <button
              type="button"
              onClick={onToggleCamera}
              className="h-7 px-2 rounded-sm border border-white/20 text-[10px] font-bold flex items-center gap-1 text-slate-200 hover:text-white cursor-pointer"
            >
              <Camera className="w-3 h-3" />
              <span>[TAB] {hud.cameraMode === 'cinematic' ? 'CIN' : 'CHS'}</span>
            </button>
            <div
              className={`h-7 px-2 rounded-sm border text-[10px] font-bold flex items-center gap-1 ${
                hud.afterburner
                  ? 'border-orange-400/80 text-orange-300 bg-orange-500/20'
                  : 'border-white/10 text-slate-400'
              }`}
            >
              <Flame className="w-3 h-3" />
              <span>[SHIFT] AB</span>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER / VICTORY CLASSIFIED AAR OVERLAY */}
      {hud.gameOver && (
        <div
          className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(5, 9, 16, 0.78)' }}
        >
          <div
            className="w-full max-w-md border rounded-sm p-6 shadow-2xl"
            style={{
              backgroundColor: 'rgba(11, 16, 27, 0.96)',
              borderColor: hud.victory ? 'rgba(52, 211, 153, 0.6)' : 'rgba(248, 113, 113, 0.6)',
            }}
          >
            <div className="flex items-center justify-between border-b border-white/12 pb-3">
              <div>
                <div className="text-[10px] font-bold tracking-[0.22em] text-[#F59E0B] uppercase">
                  Declassified AAR // {hud.encounter === 'fortress' ? 'OP OBSIDIAN' : 'OP COASTLINE'}
                </div>
                <h2
                  className={`text-2xl font-bold tracking-wider mt-0.5 ${
                    hud.victory ? 'text-emerald-300' : 'text-red-400'
                  }`}
                >
                  {hud.victory
                    ? hud.encounter === 'fortress'
                      ? 'OBSIDIAN-7 DOWN'
                      : 'AIRSPACE SECURED'
                    : 'AIRCRAFT LOST'}
                </h2>
              </div>
              <span
                className="px-2 py-0.5 text-[9px] font-bold tracking-widest border uppercase"
                style={{
                  borderColor: hud.victory ? '#34D399' : '#F87171',
                  color: hud.victory ? '#6EE7B7' : '#FCA5A5',
                }}
              >
                {hud.victory ? 'VERIFIED' : 'MIA'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 my-5">
              <div
                className="p-2.5 border border-white/10 rounded-sm text-center"
                style={{ backgroundColor: 'rgba(6, 10, 18, 0.9)' }}
              >
                <div className="text-[9px] text-slate-400 tracking-wider">SPLASHES</div>
                <div className="text-xl font-bold text-[#42F5C5] tabular-nums">{hud.splashes}</div>
              </div>
              <div
                className="p-2.5 border border-white/10 rounded-sm text-center"
                style={{ backgroundColor: 'rgba(6, 10, 18, 0.9)' }}
              >
                <div className="text-[9px] text-slate-400 tracking-wider">BEST SPL</div>
                <div className="text-xl font-bold text-amber-300 tabular-nums">
                  {hud.bestSplashes}
                </div>
              </div>
              <div
                className="p-2.5 border border-white/10 rounded-sm text-center"
                style={{ backgroundColor: 'rgba(6, 10, 18, 0.9)' }}
              >
                <div className="text-[9px] text-slate-400 tracking-wider">SCORE</div>
                <div className="text-xl font-bold text-white tabular-nums">
                  {hud.score.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => onRestart(hud.encounter)}
                className="h-10 w-full rounded-sm bg-[#F59E0B] hover:bg-[#FBBF24] text-[#0B0F19] font-bold tracking-wider uppercase text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Re-Fly {hud.encounter === 'fortress' ? 'Fortress Boss' : 'Dogfight'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onRestart(hud.encounter === 'fortress' ? 'dogfight' : 'fortress')
                }
                className="h-9 w-full rounded-sm border border-[#42F5C5]/50 hover:bg-[#42F5C5]/10 text-[#67F5DC] font-bold tracking-wider uppercase text-[11px] cursor-pointer"
              >
                Switch to {hud.encounter === 'fortress' ? 'Coastal Dogfight' : 'Fortress Boss (OBSIDIAN-7)'}
              </button>
              <button
                type="button"
                onClick={onReturnHangar}
                className="h-9 w-full rounded-sm border border-white/15 hover:bg-white/5 text-slate-300 font-bold tracking-wider uppercase text-[11px] cursor-pointer"
              >
                Return to Hangar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
