'use client';

import { Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect } from 'react';
import type { RunUpgradeId, RunUpgradeOption } from '../game/types';

interface UpgradeDraftModalProps {
  sectorCleared: number;
  options: RunUpgradeOption[];
  selectedUpgrades: RunUpgradeId[];
  onSelect: (id: RunUpgradeId) => void;
}

export function UpgradeDraftModal({
  sectorCleared,
  options,
  selectedUpgrades,
  onSelect,
}: UpgradeDraftModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '1' && options[0]) {
        e.preventDefault();
        onSelect(options[0].id);
      } else if (e.key === '2' && options[1]) {
        e.preventDefault();
        onSelect(options[1].id);
      } else if (e.key === '3' && options[2]) {
        e.preventDefault();
        onSelect(options[2].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSelect, options]);

  const stackCounts = new Map<RunUpgradeId, number>();
  for (const id of selectedUpgrades) {
    stackCounts.set(id, (stackCounts.get(id) ?? 0) + 1);
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-30 bg-[#090D13]/82 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-draft-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
        className="w-full max-w-3xl rounded-2xl bg-[#101622] border border-white/14 p-5 sm:p-7 flex flex-col gap-5 shadow-[0_24px_80px_rgba(0,0,0,0.75)] my-auto"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-white/10 pb-4">
          <div className="flex flex-col gap-1">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-widest text-amber-400">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Sector {sectorCleared} Cleared · Field Re-Arm
            </span>
            <h2
              id="upgrade-draft-title"
              className="font-display text-3xl sm:text-4xl font-bold text-white leading-none"
            >
              Select Airframe Module
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-400">
            Press <strong className="text-amber-300">1 / 2 / 3</strong> or click a module
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {options.map((opt, idx) => {
            const currentStacks = stackCounts.get(opt.id) ?? 0;
            const nextStacks = currentStacks + 1;
            return (
              <motion.button
                key={opt.id}
                type="button"
                onClick={() => onSelect(opt.id)}
                whileHover={{ y: -3, scale: 1.015 }}
                whileTap={{ scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 460, damping: 26 }}
                className="group relative rounded-xl bg-[#151D2C] hover:bg-[#1B263B] border border-white/12 hover:border-amber-400/75 p-4 text-left flex flex-col justify-between gap-4 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <div
                  className="absolute inset-x-0 top-0 h-1 rounded-t-xl"
                  style={{ backgroundColor: opt.accentHex }}
                />

                <div className="flex flex-col gap-2.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border"
                      style={{
                        color: opt.accentHex,
                        borderColor: `${opt.accentHex}55`,
                        backgroundColor: `${opt.accentHex}18`,
                      }}
                    >
                      {opt.category}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-slate-400">
                      [{idx + 1}]
                    </span>
                  </div>

                  <h3 className="font-display text-2xl font-bold text-white leading-tight group-hover:text-amber-300 transition-colors">
                    {opt.title}
                  </h3>

                  <p className="text-xs leading-relaxed text-slate-300">{opt.summary}</p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-white/8 text-[11px] font-mono">
                  <span className="text-slate-400">
                    Rank {nextStacks}/{opt.maxStacks}
                  </span>
                  <span className="font-bold text-amber-300 group-hover:translate-x-0.5 transition-transform">
                    INSTALL &rarr;
                  </span>
                </div>
              </motion.button>
            );
          })}
        </div>
      </motion.div>
    </motion.div>
  );
}
