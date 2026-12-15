'use client';

import { Bomb, Crosshair, RefreshCw, Sparkles } from 'lucide-react';
import { useRef, useState } from 'react';
import type { HudSnapshot, TouchHandedness } from '../game/types';

interface TouchControlsOverlayProps {
  hud: HudSnapshot;
  handedness: TouchHandedness;
  onMoveVector: (vx: number, vz: number, active: boolean) => void;
  onFireChange: (firing: boolean) => void;
  onDropBomb: () => void;
  onTriggerRoll: () => void;
  onTriggerEmp: () => void;
}

const PAD_RADIUS = 52;

export function TouchControlsOverlay({
  hud,
  handedness,
  onMoveVector,
  onFireChange,
  onDropBomb,
  onTriggerRoll,
  onTriggerEmp,
}: TouchControlsOverlayProps) {
  const stickPointerIdRef = useRef<number | null>(null);
  const stickOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const firePointerIdRef = useRef<number | null>(null);

  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);
  const [firing, setFiring] = useState(false);

  const updateStickFromPoint = (clientX: number, clientY: number) => {
    const dx = clientX - stickOriginRef.current.x;
    const dy = clientY - stickOriginRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(PAD_RADIUS, dist);
    const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
    const ox = Math.cos(angle) * clamped;
    const oy = Math.sin(angle) * clamped;
    setKnobOffset({ x: ox, y: oy });

    const deadzone = 0.12;
    const nx = ox / PAD_RADIUS;
    const ny = oy / PAD_RADIUS;
    const mag = Math.hypot(nx, ny);
    if (mag < deadzone) {
      onMoveVector(0, 0, true);
    } else {
      onMoveVector(nx, ny, true);
    }
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickPointerIdRef.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    stickOriginRef.current = {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
    setStickActive(true);
    updateStickFromPoint(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateStickFromPoint(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    stickPointerIdRef.current = null;
    setStickActive(false);
    setKnobOffset({ x: 0, y: 0 });
    onMoveVector(0, 0, false);
  };

  const handleFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    firePointerIdRef.current = e.pointerId;
    setFiring(true);
    onFireChange(true);
  };

  const handleFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    firePointerIdRef.current = null;
    setFiring(false);
    onFireChange(false);
  };

  const empReady = hud.feverActive || hud.flowCharge >= 100;
  const isLeftHanded = handedness === 'left';

  const stickBlock = (
    <div
      onPointerDown={handleStickDown}
      onPointerMove={handleStickMove}
      onPointerUp={handleStickUp}
      onPointerCancel={handleStickUp}
      style={{ touchAction: 'none' }}
      aria-label="Virtual flight stick"
      className={`pointer-events-auto relative w-32 h-32 rounded-full border-2 flex items-center justify-center select-none transition-colors ${
        stickActive
          ? 'bg-[#0B1017]/65 border-amber-400/80'
          : 'bg-[#0B1017]/45 border-white/25'
      }`}
    >
      <div className="w-12 h-12 rounded-full border border-white/15 pointer-events-none" />
      <div
        className={`absolute w-12 h-12 rounded-full border-2 shadow-lg pointer-events-none ${
          stickActive
            ? 'bg-amber-400/90 border-white'
            : 'bg-white/30 border-white/60'
        }`}
        style={{
          transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
        }}
      />
      <span className="pointer-events-none absolute -top-5 font-mono text-[9px] uppercase tracking-widest text-white/65">
        FLIGHT
      </span>
    </div>
  );

  const actionsBlock = (
    <div
      style={{ touchAction: 'none' }}
      className="pointer-events-auto flex flex-col items-end gap-2.5 select-none"
    >
      {/* Top tactical row: Roll + EMP */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onTriggerRoll();
          }}
          disabled={!hud.evadeReady}
          aria-label="Barrel Roll"
          className={`w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center font-mono text-[10px] font-bold transition-colors ${
            hud.evadeReady
              ? 'bg-[#0B1017]/75 border-sky-400/80 text-sky-200 active:scale-95'
              : 'bg-[#0B1017]/40 border-white/15 text-slate-500'
          }`}
        >
          <RefreshCw className="w-4 h-4 mb-0.5" />
          <span>ROLL</span>
        </button>

        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onTriggerEmp();
          }}
          disabled={!empReady}
          aria-label="Akatsuki EMP Pulse"
          className={`w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center font-mono text-[10px] font-bold transition-colors ${
            empReady
              ? 'bg-purple-600/85 border-purple-200 text-white shadow-[0_0_18px_rgba(192,132,252,0.75)] active:scale-95'
              : 'bg-[#0B1017]/45 border-white/15 text-slate-500'
          }`}
        >
          <Sparkles className="w-4 h-4 mb-0.5" />
          <span>EMP</span>
        </button>
      </div>

      {/* Bottom primary combat row: Mk-82 Bomb + 30mm Cannon */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onDropBomb();
          }}
          disabled={hud.bombsReady <= 0 || hud.weaponsJamTimer > 0}
          aria-label="Drop Mk-82 Bomb"
          className={`w-16 h-16 rounded-full border-2 flex flex-col items-center justify-center font-mono text-[10px] font-bold transition-colors ${
            hud.bombsReady > 0 && hud.weaponsJamTimer <= 0
              ? hud.ccipLocked
                ? 'bg-emerald-500/90 border-white text-[#0B0F19] shadow-[0_0_16px_rgba(16,185,129,0.7)] active:scale-95'
                : 'bg-[#0B1017]/80 border-amber-400/85 text-amber-300 active:scale-95'
              : 'bg-[#0B1017]/45 border-white/15 text-slate-500'
          }`}
        >
          <Bomb className="w-4 h-4 mb-0.5" />
          <span>MK82 ({hud.bombsReady})</span>
        </button>

        <button
          type="button"
          onPointerDown={handleFireDown}
          onPointerUp={handleFireUp}
          onPointerCancel={handleFireUp}
          aria-label="Hold to fire 30mm cannon"
          className={`w-20 h-20 rounded-full border-2 flex flex-col items-center justify-center font-mono text-xs font-bold transition-colors ${
            hud.weaponsJamTimer > 0
              ? 'bg-rose-950/85 border-rose-400 text-rose-200'
              : firing
                ? 'bg-amber-400 border-white text-[#0B0F19] scale-95 shadow-[0_0_24px_rgba(245,158,11,0.8)]'
                : 'bg-amber-500/80 border-amber-200 text-[#0B0F19]'
          }`}
        >
          <Crosshair className="w-5 h-5 mb-0.5" />
          <span>{hud.weaponsJamTimer > 0 ? 'JAM' : 'FIRE'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      style={{ touchAction: 'none' }}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 pb-5 sm:px-6 sm:pb-6 flex items-end justify-between"
    >
      {isLeftHanded ? (
        <>
          {actionsBlock}
          {stickBlock}
        </>
      ) : (
        <>
          {stickBlock}
          {actionsBlock}
        </>
      )}
    </div>
  );
}
