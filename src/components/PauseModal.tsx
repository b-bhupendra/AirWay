'use client';

import {
  AlertTriangle,
  Gamepad2,
  Gauge,
  LogOut,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import type {
  GameSettings,
  GraphicsQuality,
  TouchControlsMode,
  TouchHandedness,
  TouchScheme,
} from '../game/types';

interface PauseModalProps {
  muted: boolean;
  settings: GameSettings;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onResume: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onReturnToMenu: () => void;
}

const MODAL_SPRING = { type: 'spring', stiffness: 420, damping: 30 } as const;
const BTN_SPRING = { type: 'spring', stiffness: 460, damping: 24 } as const;

export function PauseModal({
  muted,
  settings,
  onUpdateSettings,
  onResume,
  onRestart,
  onToggleMute,
  onReturnToMenu,
}: PauseModalProps) {
  const [confirmAction, setConfirmAction] = useState<'restart' | 'menu' | null>(null);
  const [tab, setTab] = useState<'actions' | 'settings' | 'controls'>('actions');

  const qualityOptions: Array<{ value: GraphicsQuality; label: string }> = [
    { value: 'performance', label: 'Perf' },
    { value: 'balanced', label: 'Balanced' },
    { value: 'high', label: 'High' },
  ];

  const touchOptions: Array<{ value: TouchControlsMode; label: string }> = [
    { value: 'auto', label: 'Auto' },
    { value: 'always', label: 'Always' },
    { value: 'off', label: 'Off' },
  ];

  const schemeOptions: Array<{ value: TouchScheme; label: string }> = [
    { value: 'one_thumb', label: '1-Thumb' },
    { value: 'two_thumb', label: '2-Thumb' },
  ];

  const handOptions: Array<{ value: TouchHandedness; label: string }> = [
    { value: 'right', label: 'Right' },
    { value: 'left', label: 'Left' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-30 bg-[#090D13]/82 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={MODAL_SPRING}
        className="w-full max-w-md bg-[#111722] border border-white/14 rounded-2xl p-6 flex flex-col gap-5 shadow-[0_24px_80px_rgba(0,0,0,0.72)] my-auto"
      >
        <div className="flex flex-col gap-1 border-b border-white/10 pb-3.5">
          <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-amber-400">
            A-35 Warthog · Tactical Hold
          </span>
          <h2 id="pause-title" className="font-display text-3xl font-bold tracking-wide text-white">
            Sortie Paused
          </h2>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#090D13] border border-white/10 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setTab('actions');
              setConfirmAction(null);
            }}
            className={`h-8 rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'actions' ? 'bg-amber-400 text-[#0B0F19]' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Play className="w-3.5 h-3.5" />
            <span>Mission</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('settings');
              setConfirmAction(null);
            }}
            className={`h-8 rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'settings' ? 'bg-amber-400 text-[#0B0F19]' : 'text-slate-300 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('controls');
              setConfirmAction(null);
            }}
            className={`h-8 rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'controls' ? 'bg-amber-400 text-[#0B0F19]' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            <span>Controls</span>
          </button>
        </div>

        {tab === 'actions' && (
          <div className="flex flex-col gap-2.5">
            {confirmAction ? (
              <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 p-4 flex flex-col gap-3">
                <div className="flex items-start gap-2.5 text-sm text-amber-100">
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-white">
                      {confirmAction === 'restart'
                        ? 'Restart this sortie from Sector 1?'
                        : 'End sortie and return to the Hangar?'}
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Current sector progress and active field upgrades will be reset.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    className="h-9 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmAction === 'restart' ? onRestart : onReturnToMenu}
                    className="h-9 rounded-lg bg-rose-500 hover:bg-rose-400 text-xs font-bold text-white cursor-pointer"
                  >
                    {confirmAction === 'restart' ? 'Confirm Restart' : 'Confirm Exit'}
                  </button>
                </div>
              </div>
            ) : (
              <>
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
                  onClick={() => setConfirmAction('restart')}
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
                  {muted ? (
                    <VolumeX className="w-4 h-4 text-slate-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-amber-400" />
                  )}
                  <span>{muted ? 'Sound: Muted' : 'Sound: Active'}</span>
                </motion.button>

                <motion.button
                  type="button"
                  onClick={() => setConfirmAction('menu')}
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  transition={BTN_SPRING}
                  className="h-10 px-5 inline-flex items-center justify-center gap-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] font-medium text-sm transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Return to 3D Hangar</span>
                </motion.button>
              </>
            )}
          </div>
        )}

        {tab === 'settings' && (
          <div className="flex flex-col gap-3.5 text-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-100">Graphics Quality</div>
                <div className="text-[11px] text-slate-400">Adjusts DPR, shadows & draw budget</div>
              </div>
              <div className="inline-flex rounded-lg bg-[#090D13] border border-white/10 p-0.5">
                {qualityOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onUpdateSettings({ graphicsQuality: opt.value })}
                    className={`px-2.5 h-7 rounded-md font-semibold cursor-pointer ${
                      settings.graphicsQuality === opt.value
                        ? 'bg-amber-400 text-[#0B0F19]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-100">Touch Controls</div>
                <div className="text-[11px] text-slate-400">On-screen flight stick & fire buttons</div>
              </div>
              <div className="inline-flex rounded-lg bg-[#090D13] border border-white/10 p-0.5">
                {touchOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onUpdateSettings({ touchControlsMode: opt.value })}
                    className={`px-2.5 h-7 rounded-md font-semibold cursor-pointer ${
                      settings.touchControlsMode === opt.value
                        ? 'bg-amber-400 text-[#0B0F19]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-100">Touch Style</div>
                <div className="text-[11px] text-slate-400">One-thumb drag + auto-fire or dual stick</div>
              </div>
              <div className="inline-flex rounded-lg bg-[#090D13] border border-white/10 p-0.5">
                {schemeOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onUpdateSettings({ touchScheme: opt.value })}
                    className={`px-2.5 h-7 rounded-md font-semibold cursor-pointer ${
                      settings.touchScheme === opt.value
                        ? 'bg-amber-400 text-[#0B0F19]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-100">Touch Handedness</div>
                <div className="text-[11px] text-slate-400">Swap flight stick &amp; combat cluster</div>
              </div>
              <div className="inline-flex rounded-lg bg-[#090D13] border border-white/10 p-0.5">
                {handOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onUpdateSettings({ touchHandedness: opt.value })}
                    className={`px-3 h-7 rounded-md font-semibold cursor-pointer ${
                      settings.touchHandedness === opt.value
                        ? 'bg-amber-400 text-[#0B0F19]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onUpdateSettings({ reducedMotion: !settings.reducedMotion })}
              className="flex items-center justify-between rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 px-3 py-2.5 cursor-pointer"
            >
              <div className="text-left">
                <div className="font-semibold text-slate-100">Reduced Camera Shake</div>
                <div className="text-[11px] text-slate-400">Softens explosions &amp; banking motion</div>
              </div>
              <span
                className={`font-mono text-[11px] font-bold ${
                  settings.reducedMotion ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {settings.reducedMotion ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateSettings({ reduceFlashes: !settings.reduceFlashes })}
              className="flex items-center justify-between rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 px-3 py-2.5 cursor-pointer"
            >
              <div className="text-left">
                <div className="font-semibold text-slate-100">Reduce Screen Flashes</div>
                <div className="text-[11px] text-slate-400">Dims hit, Fever &amp; EMP brightness spikes</div>
              </div>
              <span
                className={`font-mono text-[11px] font-bold ${
                  settings.reduceFlashes ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {settings.reduceFlashes ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateSettings({ showSubtitles: !settings.showSubtitles })}
              className="flex items-center justify-between rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 px-3 py-2.5 cursor-pointer"
            >
              <div className="text-left">
                <div className="font-semibold text-slate-100">Audio Callout Subtitles</div>
                <div className="text-[11px] text-slate-400">Show tactical warnings &amp; cues as captions</div>
              </div>
              <span
                className={`font-mono text-[11px] font-bold ${
                  settings.showSubtitles ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {settings.showSubtitles ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateSettings({ showPerfOverlay: !settings.showPerfOverlay })}
              className="flex items-center justify-between rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 px-3 py-2.5 cursor-pointer"
            >
              <div className="flex items-center gap-2 text-left">
                <Gauge className="w-4 h-4 text-slate-400 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-100">Developer Perf Overlay</div>
                  <div className="text-[11px] text-slate-400">Sim step ms & spatial hash stats</div>
                </div>
              </div>
              <span
                className={`font-mono text-[11px] font-bold ${
                  settings.showPerfOverlay ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {settings.showPerfOverlay ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>
        )}

        {tab === 'controls' && (
          <div className="flex flex-col gap-2 text-xs text-slate-300">
            <div className="rounded-xl bg-white/[0.03] border border-white/10 divide-y divide-white/[0.07] px-3.5">
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-400">Fly / Dive Skim (x1.5)</span>
                <span className="font-mono font-bold text-amber-300">WASD / Arrows / Mouse</span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-400">GAU-8 30mm Cannon</span>
                <span className="font-mono font-bold text-amber-300">Space / Left-Click</span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-400">Drop Mk-82 CCIP Bomb</span>
                <span className="font-mono font-bold text-amber-300">F / B / Right-Click</span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-400">Barrel Roll Evade</span>
                <span className="font-mono font-bold text-amber-300">C</span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-400">Precision Focus</span>
                <span className="font-mono font-bold text-amber-300">Hold Shift</span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-400">Akatsuki Fever / EMP</span>
                <span className="font-mono font-bold text-amber-300">E</span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-400">Pause / Resume</span>
                <span className="font-mono font-bold text-amber-300">Esc / P</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onResume}
              className="mt-1 h-10 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#0B0F19] font-bold text-sm cursor-pointer"
            >
              Back to Cockpit
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
