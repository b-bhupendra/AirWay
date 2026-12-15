'use client';

import React from 'react';
import {
  Award,
  Crosshair,
  Flame,
  Pause,
  Radio,
  RotateCcw,
  Shield,
  ShoppingCart,
  Skull,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  ARENA_HALF_SIZE,
  BOMB_SITES,
  MESA_PILLARS,
  NEUTRAL_DEPOTS,
  STRIKE_WEAPONS,
} from '../game/canyonStrike/arenaConfig';
import { CanyonStrikeHudSnapshot, RadioCommandId } from '../game/canyonStrike/types';

interface CanyonStrikeHudProps {
  hud: CanyonStrikeHudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onOpenBuyMenu: () => void;
  onAssumeWingman: () => void;
  onSendRadio: (cmd: RadioCommandId) => void;
  onDeployChaff: () => void;
  onDeployEmp: () => void;
  onDeployNapalm: () => void;
  onTriggerRoll: () => void;
  onRematch: () => void;
  onReturnHangar: () => void;
}

function worldToMap(val: number): number {
  return ((val + ARENA_HALF_SIZE) / (ARENA_HALF_SIZE * 2)) * 160;
}

export const CanyonStrikeHud: React.FC<CanyonStrikeHudProps> = ({
  hud,
  muted,
  onToggleMute,
  onTogglePause,
  onOpenBuyMenu,
  onAssumeWingman,
  onSendRadio,
  onDeployChaff,
  onDeployEmp,
  onDeployNapalm,
  onTriggerRoll,
  onRematch,
  onReturnHangar,
}) => {
  const { player } = hud;
  const attackers = hud.pilots.filter((p) => p.team === 'attackers');
  const defenders = hud.pilots.filter((p) => p.team === 'defenders');
  const isPlanted = hud.phase === 'PLANTED' && hud.plantedSite !== null;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden font-sans text-slate-100">
      {/* Solar EMP Flashbang Scramble Overlay */}
      {player.flashedTimer > 0.02 && (
        <div
          className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center transition-opacity"
          style={{
            background:
              'radial-gradient(circle, rgba(254,240,138,0.88) 0%, rgba(250,204,21,0.55) 60%, rgba(15,23,42,0.5) 100%)',
            opacity: Math.min(0.85, player.flashedTimer / 1.4),
          }}
        >
          <div className="px-4 py-1.5 rounded bg-slate-950/75 border border-yellow-300/60 font-mono text-xs font-black tracking-widest text-yellow-200 uppercase">
            SOLAR EMP · OPTICS SCRAMBLED
          </div>
        </div>
      )}

      {/* Floating 3D-Projected Tactical Callouts */}
      <div className="fixed inset-0 pointer-events-none z-20">
        {hud.callouts.map((c) => (
          <div
            key={c.id}
            className="absolute -translate-x-1/2 -translate-y-1/2 font-mono text-xs font-black tracking-wider uppercase whitespace-nowrap drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
            style={{
              left: `${c.screenX}px`,
              top: `${c.screenY}px`,
              color: c.color,
              opacity: c.opacity,
              transform: `translate(-50%, -50%) scale(${c.scale})`,
            }}
          >
            {c.text}
          </div>
        ))}
      </div>

      {/* TOP-CENTER CS ROUND SCOREBOARD */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-2.5 px-4 py-1.5 rounded-xl bg-slate-950/82 border border-slate-700/80 backdrop-blur-md shadow-xl">
          {/* Attackers Wing */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1">
              {attackers.map((p) => (
                <span
                  key={p.id}
                  title={p.callsign}
                  className={`w-2.5 h-2.5 rounded-sm border ${
                    p.alive
                      ? 'bg-amber-400 border-amber-200 shadow-[0_0_6px_rgba(245,158,11,0.8)]'
                      : 'bg-slate-800 border-slate-700 opacity-45'
                  }`}
                />
              ))}
            </div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 hidden sm:inline">
              ATK
            </span>
            <span className="font-mono text-xl font-black text-amber-400 min-w-[24px] text-center">
              {hud.attackersScore}
            </span>
          </div>

          {/* Center Phase / Clock */}
          <div
            className={`px-3 py-0.5 rounded-lg border text-center min-w-[122px] ${
              isPlanted
                ? 'bg-emerald-950/85 border-emerald-400/75 animate-pulse'
                : hud.phase === 'BUY'
                ? 'bg-amber-950/75 border-amber-500/60'
                : 'bg-slate-900/90 border-slate-700/80'
            }`}
          >
            <div className="text-[9px] font-bold uppercase tracking-widest text-slate-300 leading-none">
              {isPlanted
                ? `SITE ${hud.plantedSite} ARMED`
                : hud.phase === 'BUY'
                ? `BUY PHASE · R${hud.roundNumber}`
                : hud.phase === 'KILLCAM'
                ? 'FINAL KILLCAM'
                : `ROUND ${hud.roundNumber} · FT${hud.roundsToWin}`}
            </div>
            <div
              className={`font-mono text-base font-black leading-tight ${
                isPlanted
                  ? 'text-emerald-300'
                  : hud.phase === 'BUY'
                  ? 'text-amber-300'
                  : 'text-white'
              }`}
            >
              {isPlanted
                ? `${Math.max(0, hud.bombTimer).toFixed(1)}s`
                : `${Math.max(0, Math.ceil(hud.phaseTimer))}s`}
            </div>
          </div>

          {/* Defenders Wing */}
          <div className="flex items-center gap-2">
            <span className="font-mono text-xl font-black text-sky-400 min-w-[24px] text-center">
              {hud.defendersScore}
            </span>
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300 hidden sm:inline">
              DEF
            </span>
            <div className="flex items-center gap-1">
              {defenders.map((p) => (
                <span
                  key={p.id}
                  title={p.callsign}
                  className={`w-2.5 h-2.5 rounded-sm border ${
                    p.alive
                      ? 'bg-sky-400 border-sky-200 shadow-[0_0_6px_rgba(56,189,248,0.8)]'
                      : 'bg-slate-800 border-slate-700 opacity-45'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Squad Room + Quick Action Pill */}
        <div className="flex items-center gap-2 pointer-events-auto">
          {hud.roomCode && (
            <span className="px-2.5 py-0.5 rounded-md bg-slate-950/80 border border-slate-700/80 text-[10px] font-mono text-sky-300 flex items-center gap-1.5">
              <Users className="w-3 h-3" /> ROOM {hud.roomCode} · {hud.roomHumansCount}H +{' '}
              {Math.max(0, 6 - hud.roomHumansCount)} BOT
            </span>
          )}
          {hud.buyMenuAvailable && (
            <button
              type="button"
              onClick={onOpenBuyMenu}
              className="px-3 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] uppercase tracking-wider flex items-center gap-1.5 shadow-lg cursor-pointer"
            >
              <ShoppingCart className="w-3.5 h-3.5" /> Buy Menu [B] · $
              {player.credits.toLocaleString()}
            </button>
          )}
        </div>
      </div>

      {/* TOP-LEFT 240x240 SVG TACTICAL RADAR MINIMAP */}
      <div className="absolute top-3 left-3 flex flex-col gap-1.5">
        <div className="rounded-xl bg-slate-950/82 border border-slate-700/80 p-2 backdrop-blur-md shadow-xl">
          <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-widest text-slate-400 mb-1 px-0.5">
            <span>Basin Radar</span>
            <span className={player.radarHidden ? 'text-emerald-300 font-bold' : 'text-slate-400'}>
              {player.radarHidden ? 'SKIM STEALTH' : 'ACTIVE'}
            </span>
          </div>
          <svg
            width="160"
            height="160"
            viewBox="0 0 160 160"
            className="rounded-lg bg-slate-900/95 border border-slate-800 block"
          >
            {/* Subtle tactical grid */}
            <line x1="80" y1="0" x2="80" y2="160" stroke="rgba(148,163,184,0.12)" strokeWidth="1" />
            <line x1="0" y1="80" x2="160" y2="80" stroke="rgba(148,163,184,0.12)" strokeWidth="1" />

            {/* 7 Mesas */}
            {MESA_PILLARS.map((m) => (
              <ellipse
                key={m.id}
                cx={worldToMap(m.x)}
                cy={worldToMap(m.z)}
                rx={(m.radiusX / (ARENA_HALF_SIZE * 2)) * 160}
                ry={(m.radiusZ / (ARENA_HALF_SIZE * 2)) * 160}
                fill="#573926"
                stroke="#9a6440"
                strokeWidth="0.8"
                opacity="0.85"
              />
            ))}

            {/* Sites A & B */}
            {(['A', 'B'] as const).map((sid) => {
              const s = BOMB_SITES[sid];
              const cx = worldToMap(s.x);
              const cy = worldToMap(s.z);
              const r = (s.radius / (ARENA_HALF_SIZE * 2)) * 160;
              const ctrl = hud.siteControl[sid];
              const stroke =
                hud.plantedSite === sid
                  ? '#10B981'
                  : ctrl === 'attackers'
                  ? '#F59E0B'
                  : ctrl === 'defenders'
                  ? '#38BDF8'
                  : s.accentHex;
              return (
                <g key={sid}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill={stroke}
                    fillOpacity={hud.plantedSite === sid ? 0.3 : 0.14}
                    stroke={stroke}
                    strokeWidth={hud.plantedSite === sid ? 1.8 : 1.1}
                  />
                  <text
                    x={cx}
                    y={cy + 3}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="900"
                    fill={stroke}
                  >
                    {sid}
                  </text>
                </g>
              );
            })}

            {/* Intact Neutral Fuel Depots */}
            {NEUTRAL_DEPOTS.map((d) =>
              hud.depotIntact[d.id] ? (
                <rect
                  key={d.id}
                  x={worldToMap(d.x) - 2.5}
                  y={worldToMap(d.z) - 2.5}
                  width="5"
                  height="5"
                  fill="#fb923c"
                  opacity="0.85"
                />
              ) : null
            )}

            {/* Thermal Smoke Clouds */}
            {hud.smokes.map((sm, idx) => (
              <circle
                key={idx}
                cx={worldToMap(sm.x)}
                cy={worldToMap(sm.z)}
                r={(sm.radius / (ARENA_HALF_SIZE * 2)) * 160}
                fill="#cbd5e1"
                fillOpacity="0.34"
              />
            ))}

            {/* Napalm Pools */}
            {hud.napalms.map((np, idx) => (
              <circle
                key={idx}
                cx={worldToMap(np.x)}
                cy={worldToMap(np.z)}
                r={(np.radius / (ARENA_HALF_SIZE * 2)) * 160}
                fill="#f97316"
                fillOpacity="0.4"
              />
            ))}

            {/* Dropped Payload */}
            {hud.droppedPayload && (
              <circle
                cx={worldToMap(hud.droppedPayload.x)}
                cy={worldToMap(hud.droppedPayload.z)}
                r="3.2"
                fill="#34d399"
              />
            )}

            {/* Ground Squad Dots */}
            {hud.groundUnits.map((u) => (
              <circle
                key={u.id}
                cx={worldToMap(u.x)}
                cy={worldToMap(u.z)}
                r={u.kind === 'tank' ? 2.1 : 1.2}
                fill={u.team === 'attackers' ? '#fbbf24' : '#38bdf8'}
                opacity="0.72"
              />
            ))}

            {/* Aircraft Blips (Enemies hidden in Canyon Skim unless revealed by MANPADS!) */}
            {hud.pilots.map((p) => {
              if (!p.alive) return null;
              const isAlly = p.team === hud.localPlayerTeam;
              const isSelf = p.id === hud.controlledPilotId;
              if (!isAlly && p.radarHidden && !p.revealedByManpads) return null;

              const mx = worldToMap(p.x);
              const my = worldToMap(p.z);
              const deg = (p.heading * 180) / Math.PI;
              const fill = isSelf
                ? '#ffffff'
                : p.team === 'attackers'
                ? '#f59e0b'
                : '#38bdf8';
              return (
                <g key={p.id} transform={`translate(${mx}, ${my}) rotate(${deg})`}>
                  <polygon
                    points="0,-4.5 3.2,3.4 0,1.6 -3.2,3.4"
                    fill={fill}
                    stroke={p.hasPayload ? '#34d399' : '#020617'}
                    strokeWidth={p.hasPayload ? 1.2 : 0.7}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* TOP-RIGHT CONTROLS, KILL FEED & RADIO QUICK-CHAT */}
      <div className="absolute top-3 right-3 flex flex-col items-end gap-2 max-w-[270px]">
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleMute}
            className="p-2 rounded-lg bg-slate-950/80 border border-slate-700/80 text-slate-300 hover:text-white transition cursor-pointer"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            className="p-2 rounded-lg bg-slate-950/80 border border-slate-700/80 text-slate-300 hover:text-white transition cursor-pointer"
            aria-label="Pause match"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        {/* Kill Feed */}
        {hud.killFeed.length > 0 && (
          <div className="w-full space-y-1">
            {hud.killFeed.map((kf) => (
              <div
                key={kf.id}
                className="px-2.5 py-1 rounded-md bg-slate-950/78 border border-slate-800 text-[11px] flex items-center justify-end gap-1.5 backdrop-blur-sm"
              >
                <span
                  className={`font-bold truncate max-w-[85px] ${
                    kf.killerTeam === 'attackers' ? 'text-amber-300' : 'text-sky-300'
                  }`}
                >
                  {kf.killerCallsign}
                </span>
                <span className="text-[10px] font-mono text-slate-400 px-1 rounded bg-slate-900">
                  {kf.weaponLabel}
                </span>
                {kf.isCrit && (
                  <span className="text-[9px] font-black text-amber-300 bg-amber-500/20 px-1 rounded">
                    2.2×
                  </span>
                )}
                <Skull className="w-3 h-3 text-rose-400 shrink-0" />
                <span
                  className={`font-bold truncate max-w-[85px] ${
                    kf.victimTeam === 'attackers' ? 'text-amber-300' : 'text-sky-300'
                  }`}
                >
                  {kf.victimCallsign}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Radio Quick-Chat Controls */}
        <div className="w-full rounded-xl bg-slate-950/76 border border-slate-800/90 p-2 backdrop-blur-sm pointer-events-auto">
          <div className="flex items-center gap-1 text-[9px] font-mono uppercase tracking-widest text-slate-400 mb-1.5">
            <Radio className="w-3 h-3 text-emerald-400" /> Wing Radio
          </div>
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                { id: 'push_a', label: '[1] Push A' },
                { id: 'push_b', label: '[2] Push B' },
                { id: 'hold', label: '[3] Hold' },
                { id: 'drop_payload', label: '[4] Drop Bomb' },
              ] as Array<{ id: RadioCommandId; label: string }>
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => onSendRadio(btn.id)}
                className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700/70 text-[10px] font-mono text-slate-200 transition cursor-pointer text-left"
              >
                {btn.label}
              </button>
            ))}
          </div>
          {hud.radioFeed.length > 0 && (
            <div className="mt-1.5 space-y-0.5 border-t border-slate-800 pt-1.5">
              {hud.radioFeed.slice(0, 3).map((r) => (
                <div key={r.id} className="text-[10px] leading-tight truncate">
                  <span
                    className={`font-bold ${
                      r.team === 'attackers' ? 'text-amber-300' : 'text-sky-300'
                    }`}
                  >
                    {r.sender}:
                  </span>{' '}
                  <span className="text-slate-300">{r.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* CENTER TACTICAL PROMPTS (PLANT / DEFUSE / AIM-9X LOCK / TAKEOVER) */}
      <div className="absolute bottom-28 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 w-full max-w-md px-4">
        {/* Assume Wingman Control Banner when dead */}
        {!player.alive && hud.canAssumeBotCallsign && (
          <button
            type="button"
            onClick={onAssumeWingman}
            className="pointer-events-auto px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-2xl border-2 border-amber-200 flex items-center gap-2 cursor-pointer animate-bounce"
          >
            <Sparkles className="w-4 h-4" /> Press [E] — Assume Control of{' '}
            {hud.canAssumeBotCallsign}
          </button>
        )}

        {/* AIM-9X Lock Bar */}
        {player.lockTargetCallsign && player.weapon === 'aim9x_rack' && (
          <div className="w-64 px-3 py-1.5 rounded-lg bg-slate-950/85 border border-emerald-400/60 backdrop-blur-md">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase">
              <span className="text-emerald-300 font-bold">
                AIM-9X LOCK · {player.lockTargetCallsign}
              </span>
              <span className="text-white font-black">
                {player.lockProgress >= 0.99 ? 'LOCKED!' : `${Math.round(player.lockProgress * 100)}%`}
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-75 ${
                  player.lockProgress >= 0.99 ? 'bg-rose-500' : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.min(100, player.lockProgress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Plant / Defuse Context Prompt & Progress */}
        {(player.canPlantSite || player.plantProgress > 0) && (
          <div className="w-80 px-4 py-2 rounded-xl bg-slate-950/88 border border-emerald-400/70 backdrop-blur-md shadow-xl">
            <div className="flex items-center justify-between text-[11px] font-mono font-bold uppercase text-emerald-300">
              <span>
                {player.plantProgress > 0
                  ? `ARMING BEACON · SITE ${player.canPlantSite ?? ''}`
                  : `HOLD [SHIFT] IN SITE ${player.canPlantSite} TO PLANT`}
              </span>
              <span>{player.plantTimeSec.toFixed(1)}s</span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-75"
                style={{ width: `${Math.min(100, player.plantProgress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {(player.canDefuse || player.defuseProgress > 0) && (
          <div className="w-80 px-4 py-2 rounded-xl bg-slate-950/88 border border-sky-400/70 backdrop-blur-md shadow-xl">
            <div className="flex items-center justify-between text-[11px] font-mono font-bold uppercase text-sky-300">
              <span>
                {player.defuseProgress > 0
                  ? 'EMP TETHER DEFUSING BEACON...'
                  : 'HOLD [SHIFT] IN RING TO DEFUSE'}
              </span>
              <span>
                {player.defuseTimeSec.toFixed(1)}s{player.hasEodKit ? ' (EOD)' : ''}
              </span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-75"
                style={{ width: `${Math.min(100, player.defuseProgress * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM-CENTER COMBAT & UTILITY DECK */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-3xl">
        <div className="rounded-xl bg-slate-950/84 border border-slate-700/80 backdrop-blur-md px-4 py-2.5 shadow-2xl flex flex-wrap items-center justify-between gap-3">
          {/* Hull + RAM Reactive Plating */}
          <div className="flex items-center gap-3 min-w-[175px]">
            <div className="flex-1 space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-slate-300 font-bold truncate max-w-[110px]">
                  {player.callsign}
                </span>
                <span className="text-emerald-300 font-black">
                  ${player.credits.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      player.hp > 40 ? 'bg-emerald-400' : 'bg-rose-500'
                    }`}
                    style={{ width: `${Math.max(0, (player.hp / player.maxHp) * 100)}%` }}
                  />
                </div>
                <span className="font-mono text-xs font-black text-white w-8 text-right">
                  {player.hp}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Shield className="w-3 h-3 text-cyan-400 shrink-0" />
                <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 transition-all"
                    style={{ width: `${Math.max(0, (player.shield / player.maxShield) * 100)}%` }}
                  />
                </div>
                <span className="font-mono text-[10px] font-bold text-cyan-300 w-8 text-right">
                  {player.shield}
                </span>
              </div>
            </div>
          </div>

          {/* Active Weapon & Barrel Heat */}
          <div className="flex-1 min-w-[170px] max-w-[230px]">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="font-bold text-white flex items-center gap-1.5 truncate">
                <Crosshair className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                {player.weaponName}
              </span>
              <span
                className={
                  player.cannonOverheated ? 'text-rose-400 font-black' : 'text-slate-400'
                }
              >
                {player.cannonOverheated ? 'OVERHEAT' : `${Math.round(player.cannonHeat)}%`}
              </span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  player.cannonOverheated
                    ? 'bg-rose-500'
                    : player.cannonHeat > 70
                    ? 'bg-amber-400'
                    : 'bg-sky-400'
                }`}
                style={{ width: `${Math.min(100, player.cannonHeat)}%` }}
              />
            </div>
            <div className="mt-1 flex items-center gap-2 text-[9px] font-mono uppercase text-slate-400">
              {player.inCanyonSkim && (
                <span className="text-emerald-300 font-bold">LOW-ALT SKIM</span>
              )}
              {player.isAfterburning && (
                <span className="text-orange-300 font-bold">AFTERBURNER</span>
              )}
              {player.hasPayload && <span className="text-emerald-300 font-bold">PAYLOAD</span>}
              {player.hasEodKit && (
                <span className="text-emerald-300 font-bold flex items-center gap-0.5">
                  <Wrench className="w-2.5 h-2.5" /> EOD
                </span>
              )}
              {!player.inCanyonSkim && !player.isAfterburning && (
                <span>[SHIFT] SKIM · [V] BOOST · [C] ROLL</span>
              )}
            </div>
          </div>

          {/* Utility Hotkey Buttons */}
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={onDeployChaff}
              disabled={player.chaffCharges <= 0}
              className={`px-2.5 py-1.5 rounded-lg border text-center transition ${
                player.chaffCharges > 0
                  ? 'border-slate-600 bg-slate-800/90 hover:border-slate-400 cursor-pointer'
                  : 'border-slate-800 bg-slate-900/50 opacity-40 cursor-not-allowed'
              }`}
              title="Deploy Chaff / IR Cloud (Q)"
            >
              <div className="flex items-center justify-center gap-1 text-[10px] font-mono font-bold text-slate-200">
                <Wind className="w-3.5 h-3.5 text-slate-300" /> Q
              </div>
              <div className="text-[9px] font-mono text-slate-400">×{player.chaffCharges}</div>
            </button>

            <button
              type="button"
              onClick={onDeployEmp}
              disabled={player.empCharges <= 0}
              className={`px-2.5 py-1.5 rounded-lg border text-center transition ${
                player.empCharges > 0
                  ? 'border-yellow-500/50 bg-yellow-950/35 hover:border-yellow-300 cursor-pointer'
                  : 'border-slate-800 bg-slate-900/50 opacity-40 cursor-not-allowed'
              }`}
              title="Launch Solar EMP Flash (R)"
            >
              <div className="flex items-center justify-center gap-1 text-[10px] font-mono font-bold text-yellow-200">
                <Zap className="w-3.5 h-3.5 text-yellow-300" /> R
              </div>
              <div className="text-[9px] font-mono text-yellow-300/80">×{player.empCharges}</div>
            </button>

            <button
              type="button"
              onClick={onDeployNapalm}
              disabled={player.napalmCharges <= 0}
              className={`px-2.5 py-1.5 rounded-lg border text-center transition ${
                player.napalmCharges > 0
                  ? 'border-orange-500/50 bg-orange-950/35 hover:border-orange-300 cursor-pointer'
                  : 'border-slate-800 bg-slate-900/50 opacity-40 cursor-not-allowed'
              }`}
              title="Drop Napalm Mk-82 (F or Right-Click)"
            >
              <div className="flex items-center justify-center gap-1 text-[10px] font-mono font-bold text-orange-200">
                <Flame className="w-3.5 h-3.5 text-orange-400" /> F
              </div>
              <div className="text-[9px] font-mono text-orange-300/80">×{player.napalmCharges}</div>
            </button>

            <button
              type="button"
              onClick={onTriggerRoll}
              disabled={!player.rollReady}
              className={`px-2.5 py-1.5 rounded-lg border text-center transition ${
                player.rollReady
                  ? 'border-sky-500/60 bg-sky-950/40 hover:border-sky-300 cursor-pointer'
                  : 'border-slate-800 bg-slate-900/50 opacity-45 cursor-not-allowed'
              }`}
              title="Barrel Roll Evade (C) — Grazing bullets shaves cooldown!"
            >
              <div className="flex items-center justify-center gap-1 text-[10px] font-mono font-bold text-sky-200">
                <RotateCcw className="w-3.5 h-3.5 text-sky-300" /> C
              </div>
              <div className="text-[9px] font-mono text-sky-300/80">
                {player.rollReady ? 'RDY' : 'CD'}
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* SLOW-MOTION FINAL KILLCAM CINEMA OVERLAY */}
      {hud.killcamActive && (
        <div className="fixed inset-x-0 top-20 flex justify-center pointer-events-none z-30">
          <div className="px-5 py-2 rounded-full bg-slate-950/88 border border-amber-400/70 shadow-2xl flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
            <span className="font-mono text-xs font-black uppercase tracking-[0.22em] text-amber-300">
              FINAL KILLCAM · 0.45× SLOW-MO REPLAY
            </span>
          </div>
        </div>
      )}

      {/* 1vX ACE CLUTCH DRAMATIC BANNER */}
      {hud.clutchBanner && hud.phase === 'ROUND_END' && (
        <div className="fixed inset-x-0 top-24 flex justify-center pointer-events-none z-30">
          <div className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-600/90 via-yellow-500/90 to-amber-600/90 text-slate-950 shadow-2xl border-2 border-yellow-200 flex items-center gap-3">
            <Trophy className="w-5 h-5" />
            <div className="text-center">
              <div className="font-mono text-[10px] font-black uppercase tracking-[0.25em]">
                {hud.clutchBanner.ratioLabel}
              </div>
              <div className="text-base font-black uppercase tracking-wider leading-tight">
                {hud.clutchBanner.pilotCallsign}
              </div>
            </div>
            <Trophy className="w-5 h-5" />
          </div>
        </div>
      )}

      {/* ROUND END BANNER */}
      {hud.roundEndBanner && hud.phase === 'ROUND_END' && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none z-25">
          <div className="px-8 py-5 rounded-2xl bg-slate-950/86 border border-slate-700/85 backdrop-blur-md text-center shadow-2xl">
            <div
              className={`text-xs font-mono font-bold uppercase tracking-[0.25em] ${
                hud.roundEndBanner.winner === 'attackers' ? 'text-amber-400' : 'text-sky-400'
              }`}
            >
              Round {hud.roundNumber} Complete
            </div>
            <h3 className="text-2xl font-black uppercase tracking-wider text-white mt-1">
              {hud.roundEndBanner.winner === 'attackers'
                ? 'Strike Wing Wins'
                : 'Interceptor Wing Wins'}
            </h3>
            <p className="text-sm text-slate-300 mt-1">{hud.roundEndBanner.reason}</p>
            <div className="mt-2.5 inline-block px-3 py-1 rounded bg-emerald-950/75 border border-emerald-500/40 font-mono text-xs font-bold text-emerald-300">
              +${hud.roundEndBanner.rewardCredits.toLocaleString()} Credits Awarded
            </div>
          </div>
        </div>
      )}

      {/* MATCH END DEBRIEF MODAL */}
      {hud.phase === 'MATCH_END' && hud.matchWinner && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/78 backdrop-blur-md p-4 pointer-events-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-slate-900/95 border border-slate-700/80 shadow-2xl overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-800 bg-slate-950/80 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-mono uppercase tracking-[0.25em] text-slate-400">
                  Canyon Strike · Match Debrief
                </div>
                <h2
                  className={`text-3xl font-black uppercase tracking-tight mt-0.5 ${
                    hud.matchWinner === hud.localPlayerTeam ? 'text-emerald-300' : 'text-rose-400'
                  }`}
                >
                  {hud.matchWinner === hud.localPlayerTeam ? 'Mission Victory' : 'Wing Defeated'}
                </h2>
              </div>
              <div className="flex items-center gap-4 font-mono text-2xl font-black">
                <span className="text-amber-400">{hud.attackersScore}</span>
                <span className="text-slate-600">:</span>
                <span className="text-sky-400">{hud.defendersScore}</span>
              </div>
            </div>

            {/* 6-Pilot Scoreboard */}
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              {(['attackers', 'defenders'] as const).map((team) => (
                <div
                  key={team}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden"
                >
                  <div
                    className={`px-3 py-1.5 text-[11px] font-black uppercase tracking-wider ${
                      team === 'attackers'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-sky-500/15 text-sky-300'
                    }`}
                  >
                    {team === 'attackers' ? 'Strike Wing (Attackers)' : 'Interceptor Wing (Defenders)'}
                  </div>
                  <div className="divide-y divide-slate-800/80">
                    {hud.pilots
                      .filter((p) => p.team === team)
                      .sort((a, b) => b.kills - a.kills)
                      .map((p) => (
                        <div
                          key={p.id}
                          className="px-3 py-2 flex items-center justify-between text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-white">{p.callsign}</span>
                            <span className="ml-2 text-[10px] font-mono text-slate-400">
                              {STRIKE_WEAPONS[p.weapon].name}
                            </span>
                          </div>
                          <div className="font-mono font-bold text-slate-200 shrink-0">
                            {p.kills}K / {p.deaths}D
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Weapon Mastery & Kill-Mark Stencils */}
            <div className="px-5 pb-4">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-amber-300 mb-2">
                  <Award className="w-4 h-4" /> Persistent Fuselage Kill-Mark Stencils
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-300">
                  <span>Rail Snipes: {hud.mastery.railSnipes}</span>
                  <span>·</span>
                  <span>Airbrake Crits: {hud.mastery.airbrakeOneBursts}</span>
                  <span>·</span>
                  <span>Ninja Defuses: {hud.mastery.ninjaDefuses}</span>
                  <span>·</span>
                  <span>1vX Clutches: {hud.mastery.clutchesWon}</span>
                </div>
                {hud.mastery.unlockedStencils.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {hud.mastery.unlockedStencils.map((st) => (
                      <span
                        key={st}
                        className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/45 text-[10px] font-bold text-amber-200 uppercase"
                      >
                        ★ {st}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Debrief Actions */}
            <div className="px-6 py-4 border-t border-slate-800 bg-slate-950/80 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={onReturnHangar}
                className="px-4 py-2 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-bold uppercase tracking-wider text-slate-200 transition cursor-pointer"
              >
                Return to 3D Hangar
              </button>
              <button
                type="button"
                onClick={onRematch}
                className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black uppercase tracking-wider shadow-lg transition cursor-pointer"
              >
                Play Canyon Strike Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
