'use client';

import { LogOut, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { motion } from 'motion/react';

interface PauseModalProps {
  muted: boolean;
  onResume: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onReturnToMenu: () => void;
}

const MODAL_SPRING = { type: 'spring', stiffness: 420, damping: 30 } as const;
const BTN_SPRING = { type: 'spring', stiffness: 460, damping: 24 } as const;

export function PauseModal({
  muted,
  onResume,
  onRestart,
  onToggleMute,
  onReturnToMenu,
}: PauseModalProps) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-30 bg-[#090D13]/78 backdrop-blur-md flex items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={MODAL_SPRING}
        className="w-full max-w-md bg-[#111722]/92 backdrop-blur-xl border border-white/12 rounded-2xl p-7 flex flex-col gap-6 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        <div className="flex flex-col gap-1.5 border-b border-white/10 pb-4">
          <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-amber-400">
            Tactical Hold
          </span>
          <h2 id="pause-title" className="font-display text-3xl font-bold tracking-wide text-white">
            Sortie Paused
          </h2>
          <p className="text-sm text-slate-400">
            Sweep with Arrows, WASD, or mouse. Hold Space or Left-Click to fire your 30mm cannon.
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <motion.button
            type="button"
            onClick={onResume}
            whileHover={{ scale: 1.02, y: -1 }}
            whileTap={{ scale: 0.97 }}
            transition={BTN_SPRING}
            className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-110 text-[#0E141C] font-semibold text-sm shadow-[0_6px_22px_rgba(245,158,11,0.3)] cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume Sortie</span>
          </motion.button>

          <motion.button
            type="button"
            onClick={onRestart}
            whileHover={{ scale: 1.015 }}
            whileTap={{ scale: 0.98 }}
            transition={BTN_SPRING}
            className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-slate-100 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restart Sortie</span>
          </motion.button>

          <motion.button
            type="button"
            onClick={onToggleMute}
            whileHover={{ scale: 1.015 }}
            whileTap={{ scale: 0.98 }}
            transition={BTN_SPRING}
            className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 text-slate-200 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
            <span>{muted ? 'Sound: Muted' : 'Sound: Active'}</span>
          </motion.button>

          <motion.button
            type="button"
            onClick={onReturnToMenu}
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.98 }}
            transition={BTN_SPRING}
            className="h-10 px-5 inline-flex items-center justify-center gap-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] font-medium text-sm transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <LogOut className="w-4 h-4" />
            <span>End Sortie & Return to Briefing</span>
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}
