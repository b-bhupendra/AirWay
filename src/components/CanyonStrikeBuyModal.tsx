'use client';

import React from 'react';
import {
  Check,
  Crosshair,
  Flame,
  Package,
  Shield,
  Sparkles,
  Wind,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { STRIKE_KITS, STRIKE_UTILITIES, STRIKE_WEAPONS } from '../game/canyonStrike/arenaConfig';
import {
  CanyonStrikeHudSnapshot,
  StrikeKitId,
  StrikeUtilityId,
  StrikeWeaponId,
} from '../game/canyonStrike/types';

interface CanyonStrikeBuyModalProps {
  hud: CanyonStrikeHudSnapshot;
  onBuyWeapon: (id: StrikeWeaponId) => void;
  onBuyUtility: (id: StrikeUtilityId) => void;
  onBuyKit: (id: StrikeKitId) => void;
  onDropPayload: () => void;
  onReady: () => void;
  onClose: () => void;
}

const WEAPON_ORDER: StrikeWeaponId[] = [
  'gau8_stock',
  'ap_rounds',
  'rocket_pod',
  'aim9x_rack',
  'twin_rail',
];

const UTILITY_ORDER: StrikeUtilityId[] = ['chaff_smoke', 'solar_emp', 'napalm_mk82'];

export const CanyonStrikeBuyModal: React.FC<CanyonStrikeBuyModalProps> = ({
  hud,
  onBuyWeapon,
  onBuyUtility,
  onBuyKit,
  onDropPayload,
  onReady,
  onClose,
}) => {
  const { player } = hud;
  const isAttacker = player.team === 'attackers';

  const getUtilCount = (id: StrikeUtilityId) => {
    if (id === 'chaff_smoke') return player.chaffCharges;
    if (id === 'solar_emp') return player.empCharges;
    return player.napalmCharges;
  };

  const getUtilIcon = (id: StrikeUtilityId) => {
    if (id === 'chaff_smoke') return <Wind className="w-4 h-4 text-slate-300" />;
    if (id === 'solar_emp') return <Zap className="w-4 h-4 text-yellow-300" />;
    return <Flame className="w-4 h-4 text-orange-400" />;
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/68 backdrop-blur-md p-4">
      <div className="w-full max-w-4xl rounded-xl border border-slate-700/80 bg-slate-900/95 shadow-2xl overflow-hidden text-slate-100">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800 bg-slate-950/75">
          <div className="flex items-center gap-3">
            <span
              className={`px-2.5 py-1 rounded text-[11px] font-bold uppercase tracking-widest ${
                isAttacker
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
              }`}
            >
              {isAttacker ? 'Strike Wing · Attack' : 'Interceptor Wing · Defend'}
            </span>
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-white">
                Ordnance Requisition · Round {hud.roundNumber}
              </h2>
              <p className="text-[11px] text-slate-400">
                Buy window closes in{' '}
                <span className="font-mono font-bold text-amber-300">
                  {Math.max(0, hud.phaseTimer).toFixed(1)}s
                </span>{' '}
                · Press [B] to toggle
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="px-3.5 py-1.5 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-right">
              <div className="text-[10px] uppercase tracking-widest text-emerald-300/80 font-semibold">
                Available Credits
              </div>
              <div className="font-mono text-lg font-black text-emerald-300 leading-tight">
                ${player.credits.toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg border border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white hover:border-slate-500 transition"
              aria-label="Close buy menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-5 max-h-[72vh] overflow-y-auto">
          {/* Left 7 cols: Primary Airframe Weapons */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-widest text-slate-400 font-bold">
              <span className="flex items-center gap-1.5">
                <Crosshair className="w-3.5 h-3.5 text-amber-400" /> Primary Ordnance Systems
              </span>
              <span>Surviving gear carries over</span>
            </div>

            <div className="space-y-2">
              {WEAPON_ORDER.map((wid) => {
                const spec = STRIKE_WEAPONS[wid];
                const owned = player.weapon === wid;
                const canAfford = player.credits >= spec.cost;
                return (
                  <button
                    key={wid}
                    type="button"
                    disabled={owned || !canAfford}
                    onClick={() => onBuyWeapon(wid)}
                    className={`w-full text-left rounded-lg border p-3 transition flex items-start justify-between gap-3 ${
                      owned
                        ? 'border-emerald-500/60 bg-emerald-950/35 cursor-default'
                        : canAfford
                        ? 'border-slate-700/80 bg-slate-800/60 hover:border-amber-400/70 hover:bg-slate-800 cursor-pointer'
                        : 'border-slate-800 bg-slate-900/50 opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: spec.accentHex }}
                        />
                        <span className="font-bold text-sm text-white">{spec.name}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950/80 text-slate-300 border border-slate-700/60">
                          {spec.tier}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1 leading-snug">{spec.summary}</p>
                    </div>
                    <div className="text-right shrink-0">
                      {owned ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300 uppercase">
                          <Check className="w-3.5 h-3.5" /> Equipped
                        </span>
                      ) : (
                        <span
                          className={`font-mono text-sm font-black ${
                            canAfford ? 'text-emerald-300' : 'text-rose-400'
                          }`}
                        >
                          {spec.cost === 0 ? 'FREE' : `$${spec.cost.toLocaleString()}`}
                        </span>
                      )}
                      <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                        DMG {spec.damage}
                        {spec.pellets ? `×${spec.pellets}` : ''}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 5 cols: Tactical Utility Pods & Kits */}
          <div className="lg:col-span-5 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-slate-400 font-bold">
                <Sparkles className="w-3.5 h-3.5 text-sky-400" /> Tactical Utility Pods
              </div>
              {UTILITY_ORDER.map((uid) => {
                const spec = STRIKE_UTILITIES[uid];
                const count = getUtilCount(uid);
                const maxed = count >= spec.maxCharges;
                const canAfford = player.credits >= spec.cost;
                return (
                  <button
                    key={uid}
                    type="button"
                    disabled={maxed || !canAfford}
                    onClick={() => onBuyUtility(uid)}
                    className={`w-full text-left rounded-lg border p-2.5 transition flex items-start justify-between gap-2.5 ${
                      maxed
                        ? 'border-emerald-600/40 bg-emerald-950/20 cursor-default'
                        : canAfford
                        ? 'border-slate-700/80 bg-slate-800/60 hover:border-sky-400/70 hover:bg-slate-800 cursor-pointer'
                        : 'border-slate-800 bg-slate-900/50 opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="mt-0.5 p-1.5 rounded bg-slate-950/80 border border-slate-700/70">
                        {getUtilIcon(uid)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-xs text-white">{spec.name}</span>
                          <span className="text-[10px] font-mono px-1 rounded bg-slate-950 text-sky-300 border border-slate-700">
                            {spec.hotkey}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                          {spec.summary}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-xs font-black text-emerald-300">
                        ${spec.cost}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                        {count}/{spec.maxCharges}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-slate-400 font-bold">
                <Shield className="w-3.5 h-3.5 text-cyan-400" /> Airframe &amp; EOD Gear
              </div>

              {/* RAM Reactive Plating */}
              {(() => {
                const spec = STRIKE_KITS.reactive_plating;
                const maxed = player.shield >= player.maxShield;
                const canAfford = player.credits >= spec.cost;
                return (
                  <button
                    type="button"
                    disabled={maxed || !canAfford}
                    onClick={() => onBuyKit('reactive_plating')}
                    className={`w-full text-left rounded-lg border p-2.5 transition flex items-start justify-between gap-2.5 ${
                      maxed
                        ? 'border-cyan-500/50 bg-cyan-950/25 cursor-default'
                        : canAfford
                        ? 'border-slate-700/80 bg-slate-800/60 hover:border-cyan-400/70 cursor-pointer'
                        : 'border-slate-800 bg-slate-900/50 opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="mt-0.5 p-1.5 rounded bg-slate-950/80 border border-slate-700/70">
                        <Shield className="w-4 h-4 text-cyan-300" />
                      </div>
                      <div>
                        <div className="font-bold text-xs text-white">{spec.name}</div>
                        <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                          {spec.summary}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-xs font-black text-emerald-300">
                        {maxed ? 'FULL' : `$${spec.cost}`}
                      </div>
                      <div className="font-mono text-[10px] text-cyan-300 mt-0.5">
                        {player.shield}/{player.maxShield}
                      </div>
                    </div>
                  </button>
                );
              })()}

              {/* EOD Decryptor Pod (Defenders only) */}
              {!isAttacker &&
                (() => {
                  const spec = STRIKE_KITS.eod_decryptor;
                  const owned = player.hasEodKit;
                  const canAfford = player.credits >= spec.cost;
                  return (
                    <button
                      type="button"
                      disabled={owned || !canAfford}
                      onClick={() => onBuyKit('eod_decryptor')}
                      className={`w-full text-left rounded-lg border p-2.5 transition flex items-start justify-between gap-2.5 ${
                        owned
                          ? 'border-emerald-500/50 bg-emerald-950/30 cursor-default'
                          : canAfford
                          ? 'border-slate-700/80 bg-slate-800/60 hover:border-emerald-400/70 cursor-pointer'
                          : 'border-slate-800 bg-slate-900/50 opacity-50 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="mt-0.5 p-1.5 rounded bg-slate-950/80 border border-slate-700/70">
                          <Wrench className="w-4 h-4 text-emerald-300" />
                        </div>
                        <div>
                          <div className="font-bold text-xs text-white">{spec.name}</div>
                          <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                            {spec.summary}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-xs font-black text-emerald-300">
                          {owned ? 'OWNED' : `$${spec.cost}`}
                        </div>
                      </div>
                    </button>
                  );
                })()}

              {/* Drop Payload Transfer (Attackers carrying payload) */}
              {isAttacker && player.hasPayload && (
                <button
                  type="button"
                  onClick={onDropPayload}
                  className="w-full rounded-lg border border-emerald-500/40 bg-emerald-950/35 hover:bg-emerald-900/50 px-3 py-2 text-xs font-bold text-emerald-200 flex items-center justify-center gap-2 transition"
                >
                  <Package className="w-3.5 h-3.5" /> Drop Thermobaric Payload for Wingman [G]
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-slate-800 bg-slate-950/80">
          <div className="text-[11px] text-slate-400">
            <span className="text-slate-200 font-semibold">Tip:</span> Hold{' '}
            <span className="font-mono text-amber-300">[SHIFT]</span> for Airbrake Focus + Low-Alt
            Canyon Skim stealth. Shoot rear nozzles for{' '}
            <span className="text-amber-300 font-semibold">2.2× Deflection Crits</span>.
          </div>
          <button
            type="button"
            onClick={onReady}
            className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg transition cursor-pointer"
          >
            Ready — Scramble Now
          </button>
        </div>
      </div>
    </div>
  );
};
