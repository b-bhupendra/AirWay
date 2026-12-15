import { Play, RotateCcw, Volume2, VolumeX, LogOut } from 'lucide-react';

interface PauseModalProps {
  muted: boolean;
  onResume: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onReturnToMenu: () => void;
}

export function PauseModal({
  muted,
  onResume,
  onRestart,
  onToggleMute,
  onReturnToMenu,
}: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 bg-[#0D1217]/84 flex items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <div className="w-full max-w-md bg-[#161D24] border border-slate-700/80 rounded-xl p-7 flex flex-col gap-6 shadow-2xl">
        <div className="flex flex-col gap-1.5 border-b border-slate-800 pb-4">
          <h2 id="pause-title" className="font-display text-3xl font-bold tracking-wide text-white">
            Sortie Paused
          </h2>
          <p className="text-sm text-slate-400">
            Sweep with Arrows, WASD, or mouse. Hold Space or Left-Click to fire your 30mm cannon.
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#14191F] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume Sortie</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restart Sortie</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-800/70 hover:bg-slate-700 text-slate-200 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
            <span>{muted ? 'Sound: Muted' : 'Sound: Active'}</span>
          </button>

          <button
            type="button"
            onClick={onReturnToMenu}
            className="h-10 px-5 inline-flex items-center justify-center gap-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <LogOut className="w-4 h-4" />
            <span>End Sortie & Return to Briefing</span>
          </button>
        </div>
      </div>
    </div>
  );
}
