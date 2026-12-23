'use client';

import { ArrowRight, Check, Play, RotateCcw, Shield } from 'lucide-react';
import {
  getUnifiedPhaseMeta,
  UNIFIED_BREACH_BUNKER_TARGET,
  UNIFIED_PHASE_ORDER,
  UNIFIED_PHASES,
  UnifiedBestRecord,
  UnifiedOpState,
  UnifiedPhaseId,
} from '../game/unifiedOp';

interface UnifiedPhaseRibbonProps {
  op: UnifiedOpState;
  phaseObjectiveText?: string;
}

export function UnifiedPhaseRibbon({ op, phaseObjectiveText }: UnifiedPhaseRibbonProps) {
  const activeIdx = UNIFIED_PHASE_ORDER.indexOf(op.phase);
  const meta = getUnifiedPhaseMeta(op.phase);
  const isTopCenterSafe = op.phase === 'breach' || op.phase === 'strike';

  return (
    <div
      className={`pointer-events-none fixed z-40 select-none font-mono text-white ${
        isTopCenterSafe ? 'top-2 left-1/2 -translate-x-1/2' : 'bottom-14 left-3'
      }`}
    >
      <div
        className="flex flex-col gap-1 px-2.5 py-1.5 rounded-sm border border-white/20 shadow-lg"
        style={{ backgroundColor: 'rgba(6, 10, 18, 0.86)' }}
      >
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[9px] font-bold tracking-[0.18em] text-[#F59E0B] uppercase">
            <Shield className="w-3 h-3" />
            OP OBSIDIAN
          </span>
          <div className="flex items-center gap-1">
            {UNIFIED_PHASES.map((p, i) => {
              const done = i < activeIdx;
              const current = i === activeIdx;
              return (
                <div key={p.id} className="flex items-center gap-1">
                  <span
                    className="px-1.5 py-[1px] text-[9px] font-bold tracking-wider border rounded-sm"
                    style={{
                      borderColor: done
                        ? '#10B981'
                        : current
                          ? p.accentHex
                          : 'rgba(255,255,255,0.16)',
                      backgroundColor: done
                        ? 'rgba(16,185,129,0.22)'
                        : current
                          ? 'rgba(255,255,255,0.12)'
                          : 'transparent',
                      color: done ? '#6EE7B7' : current ? p.accentHex : '#94A3B8',
                    }}
                  >
                    {done ? (
                      <span className="inline-flex items-center gap-0.5">
                        <Check className="w-2.5 h-2.5" />
                        {p.roman}
                      </span>
                    ) : (
                      `${p.roman} ${p.code}`
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          {op.warChestCredits > 0 && (
            <span className="text-[10px] font-bold text-emerald-300 tabular-nums pl-1 border-l border-white/15">
              ${op.warChestCredits.toLocaleString()}
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 text-[10px] text-slate-200">
          <span className="truncate">
            <strong style={{ color: meta.accentHex }}>{meta.title}:</strong>{' '}
            {phaseObjectiveText ??
              (op.phase === 'breach'
                ? `Destroy ${UNIFIED_BREACH_BUNKER_TARGET} Bunkers or clear Sector 1`
                : meta.objective)}
          </span>
          <span className="font-bold text-amber-300 tabular-nums shrink-0">
            OP {op.totalScore.toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  );
}

interface UnifiedTransitionCardProps {
  op: UnifiedOpState;
  onDeployNow: () => void;
  onAbort: () => void;
}

export function UnifiedTransitionCard({
  op,
  onDeployNow,
  onAbort,
}: UnifiedTransitionCardProps) {
  const tr = op.transition;
  if (!tr) return null;
  const fromMeta = getUnifiedPhaseMeta(tr.fromPhase);
  const toMeta = getUnifiedPhaseMeta(tr.toPhase);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 font-mono text-white select-none"
      style={{ backgroundColor: 'rgba(4, 8, 15, 0.92)' }}
    >
      <div
        className="w-full max-w-xl border rounded-sm p-6 shadow-2xl"
        style={{
          backgroundColor: 'rgba(10, 15, 25, 0.98)',
          borderColor: toMeta.accentHex,
        }}
      >
        <div className="flex items-center justify-between border-b border-white/12 pb-3">
          <div>
            <div className="text-[10px] font-bold tracking-[0.22em] text-[#F59E0B] uppercase">
              TS/SCI // Theater Insertion
            </div>
            <h2 className="text-2xl font-bold tracking-wider mt-0.5 text-white">
              {tr.headline}
            </h2>
          </div>
          <span
            className="px-2.5 py-1 text-[10px] font-bold tracking-widest border uppercase rounded-sm"
            style={{ borderColor: toMeta.accentHex, color: toMeta.accentHex }}
          >
            PHASE {toMeta.roman}
          </span>
        </div>

        {/* Phase flow strip */}
        <div className="flex items-center justify-center gap-2 my-4">
          {UNIFIED_PHASES.map((p, idx) => {
            const isFrom = p.id === tr.fromPhase;
            const isTo = p.id === tr.toPhase;
            const isDone =
              UNIFIED_PHASE_ORDER.indexOf(p.id) < UNIFIED_PHASE_ORDER.indexOf(tr.toPhase);
            return (
              <div key={p.id} className="flex items-center gap-2">
                <div
                  className="px-2.5 py-1 rounded-sm border text-[10px] font-bold tracking-wider"
                  style={{
                    borderColor: isTo
                      ? p.accentHex
                      : isDone || isFrom
                        ? '#10B981'
                        : 'rgba(255,255,255,0.14)',
                    backgroundColor: isTo
                      ? 'rgba(255,255,255,0.1)'
                      : isDone
                        ? 'rgba(16,185,129,0.16)'
                        : 'transparent',
                    color: isTo ? p.accentHex : isDone ? '#6EE7B7' : '#64748B',
                  }}
                >
                  {p.roman}. {p.code}
                </div>
                {idx < UNIFIED_PHASES.length - 1 && (
                  <ArrowRight className="w-3 h-3 text-slate-600" />
                )}
              </div>
            );
          })}
        </div>

        {/* AWACS Dispatch */}
        <div
          className="px-4 py-3 border border-sky-400/40 rounded-sm mb-4"
          style={{ backgroundColor: 'rgba(12, 24, 38, 0.85)' }}
        >
          <div className="text-[9px] font-bold tracking-[0.2em] text-sky-400 uppercase mb-1">
            AWACS CRUX
          </div>
          <div className="text-sm text-white leading-snug">
            &laquo; {tr.dispatch} &raquo;
          </div>
        </div>

        {/* Carryover rewards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-5">
          <div
            className="p-3 border border-white/10 rounded-sm"
            style={{ backgroundColor: 'rgba(6, 10, 18, 0.88)' }}
          >
            <div className="text-[9px] tracking-[0.18em] text-slate-400 uppercase">
              Cleared: {fromMeta.title}
            </div>
            <div className="text-lg font-bold text-amber-300 tabular-nums mt-0.5">
              OP SCORE {op.totalScore.toLocaleString()}
            </div>
          </div>
          <div
            className="p-3 border border-emerald-400/35 rounded-sm"
            style={{ backgroundColor: 'rgba(6, 22, 18, 0.72)' }}
          >
            <div className="text-[9px] tracking-[0.18em] text-emerald-300 uppercase mb-1">
              Carryover Rewards
            </div>
            <ul className="space-y-0.5 text-[11px] font-bold text-emerald-100">
              {tr.rewardLines.map((line) => (
                <li key={line}>+ {line}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            onClick={onDeployNow}
            className="flex-1 h-11 rounded-sm font-bold tracking-wider uppercase text-xs text-[#0B0F19] flex items-center justify-center gap-2 cursor-pointer hover:brightness-110"
            style={{ backgroundColor: toMeta.accentHex }}
          >
            <Play className="w-4 h-4 fill-current" />
            <span>
              Deploy {toMeta.title} ({Math.max(0, Math.ceil(tr.countdownSec))}s)
            </span>
          </button>
          <button
            type="button"
            onClick={onAbort}
            className="h-11 px-4 rounded-sm border border-white/20 text-slate-300 hover:text-white text-[11px] font-bold tracking-wider uppercase cursor-pointer"
          >
            Abort to Hangar
          </button>
        </div>
      </div>
    </div>
  );
}

interface UnifiedAarModalProps {
  op: UnifiedOpState;
  best: UnifiedBestRecord;
  onReplay: () => void;
  onReturnHangar: () => void;
}

export function UnifiedAarModal({
  op,
  best,
  onReplay,
  onReturnHangar,
}: UnifiedAarModalProps) {
  const rankColor =
    op.rank === 'S'
      ? '#F59E0B'
      : op.rank === 'A'
        ? '#42F5C5'
        : op.rank === 'B'
          ? '#60A5FA'
          : '#94A3B8';

  const resultByPhase = new Map<UnifiedPhaseId, (typeof op.phaseResults)[number]>();
  for (const r of op.phaseResults) resultByPhase.set(r.phase, r);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 font-mono text-white select-none"
      style={{ backgroundColor: 'rgba(4, 8, 15, 0.88)' }}
    >
      <div
        className="w-full max-w-lg border rounded-sm p-6 shadow-2xl"
        style={{
          backgroundColor: 'rgba(10, 15, 25, 0.98)',
          borderColor: op.victory ? 'rgba(52, 211, 153, 0.65)' : 'rgba(248, 113, 113, 0.65)',
        }}
      >
        <div className="flex items-start justify-between border-b border-white/12 pb-3">
          <div>
            <div className="text-[10px] font-bold tracking-[0.22em] text-[#F59E0B] uppercase">
              Declassified AAR // Operation Obsidian
            </div>
            <h2
              className={`text-2xl font-bold tracking-wider mt-0.5 ${
                op.victory ? 'text-emerald-300' : 'text-red-400'
              }`}
            >
              {op.victory ? 'OPERATION COMPLETE' : 'OPERATION FAILED'}
            </h2>
            {op.isNewBest && (
              <div className="text-[10px] font-bold tracking-widest text-amber-300 mt-0.5">
                NEW PERSONAL BEST
              </div>
            )}
          </div>
          <div
            className="w-14 h-14 border-2 rounded-sm flex flex-col items-center justify-center shrink-0"
            style={{ borderColor: rankColor, backgroundColor: 'rgba(6,10,18,0.9)' }}
          >
            <span className="text-[8px] text-slate-400 tracking-widest leading-none">RANK</span>
            <span className="text-3xl font-bold leading-none mt-0.5" style={{ color: rankColor }}>
              {op.rank}
            </span>
          </div>
        </div>

        {/* 4-Phase Breakdown */}
        <div className="space-y-1.5 my-4">
          {UNIFIED_PHASES.map((p) => {
            const res = resultByPhase.get(p.id);
            return (
              <div
                key={p.id}
                className="flex items-center justify-between px-3 py-2 border border-white/10 rounded-sm text-xs"
                style={{ backgroundColor: 'rgba(6, 10, 18, 0.88)' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="text-[10px] font-bold px-1.5 py-0.5 border rounded-sm"
                    style={{
                      borderColor: res ? (res.won ? '#10B981' : '#EF4444') : '#334155',
                      color: res ? (res.won ? '#6EE7B7' : '#FCA5A5') : '#64748B',
                    }}
                  >
                    {p.roman}
                  </span>
                  <div className="truncate">
                    <div className="font-bold text-white leading-tight">{p.title}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {res ? res.summary : 'Not reached'}
                    </div>
                  </div>
                </div>
                <span className="font-bold tabular-nums text-amber-300 shrink-0 pl-2">
                  {res ? `+${res.scoreEarned.toLocaleString()}` : '—'}
                </span>
              </div>
            );
          })}
        </div>

        {/* Totals */}
        <div className="grid grid-cols-3 gap-2 mb-5">
          <div
            className="p-2.5 border border-white/10 rounded-sm text-center"
            style={{ backgroundColor: 'rgba(6,10,18,0.9)' }}
          >
            <div className="text-[9px] text-slate-400 tracking-wider">TOTAL SCORE</div>
            <div className="text-lg font-bold text-white tabular-nums">
              {op.totalScore.toLocaleString()}
            </div>
          </div>
          <div
            className="p-2.5 border border-white/10 rounded-sm text-center"
            style={{ backgroundColor: 'rgba(6,10,18,0.9)' }}
          >
            <div className="text-[9px] text-slate-400 tracking-wider">BEST SCORE</div>
            <div className="text-lg font-bold text-amber-300 tabular-nums">
              {best.bestScore.toLocaleString()}
            </div>
          </div>
          <div
            className="p-2.5 border border-white/10 rounded-sm text-center"
            style={{ backgroundColor: 'rgba(6,10,18,0.9)' }}
          >
            <div className="text-[9px] text-slate-400 tracking-wider">OPS WON</div>
            <div className="text-lg font-bold text-[#42F5C5] tabular-nums">
              {best.opsCompleted}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onReplay}
            className="h-10 w-full rounded-sm bg-[#F59E0B] hover:bg-[#FBBF24] text-[#0B0F19] font-bold tracking-wider uppercase text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Re-Deploy Operation Obsidian</span>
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
  );
}
