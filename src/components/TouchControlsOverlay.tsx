'use client';

import { Bomb, Crosshair, RefreshCw, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { HudSnapshot, TouchHandedness, TouchScheme } from '../game/types';

interface TouchControlsOverlayProps {
  hud: HudSnapshot;
  scheme: TouchScheme;
  handedness: TouchHandedness;
  onMoveVector: (vx: number, vz: number, active: boolean) => void;
  onFireChange: (firing: boolean) => void;
  onDropBomb: () => void;
  onTriggerRoll: () => void;
  onTriggerEmp: () => void;
}

const PAD_RADIUS = 52;
const ONE_THUMB_DRAG_RADIUS = 72;

export function TouchControlsOverlay({
  hud,
  scheme,
  handedness,
  onMoveVector,
  onFireChange,
  onDropBomb,
  onTriggerRoll,
  onTriggerEmp,
}: TouchControlsOverlayProps) {
  const stickPointerIdRef = useRef<number | null>(null);
  const stickOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStartTimeRef = useRef<number>(0);
  const swipeRolledRef = useRef<boolean>(false);
  const firePointerIdRef = useRef<number | null>(null);

  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);
  const [firing, setFiring] = useState(false);

  // Release touch fire cleanly if scheme changes or overlay unmounts
  useEffect(() => {
    return () => {
      onMoveVector(0, 0, false);
      onFireChange(false);
    };
  }, [onFireChange, onMoveVector, scheme]);

  const updateStickFromPoint = (clientX: number, clientY: number, radius: number) => {
    const dx = clientX - stickOriginRef.current.x;
    const dy = clientY - stickOriginRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(radius, dist);
    const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
    const ox = Math.cos(angle) * clamped;
    const oy = Math.sin(angle) * clamped;
    setKnobOffset({ x: ox, y: oy });

    const deadzone = 0.1;
    const nx = ox / radius;
    const ny = oy / radius;
    const mag = Math.hypot(nx, ny);
    if (mag < deadzone) {
      onMoveVector(0, 0, true);
    } else {
      onMoveVector(nx, ny, true);
    }
  };

  // --- One-Thumb Full-Screen Drag + Auto-Fire + Swipe-Up Roll ---
  const handleOneThumbDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    stickPointerIdRef.current = e.pointerId;
    stickOriginRef.current = { x: e.clientX, y: e.clientY };
    dragStartTimeRef.current = performance.now();
    swipeRolledRef.current = false;
    setStickActive(true);
    setFiring(true);
    onFireChange(true);
    onMoveVector(0, 0, true);
  };

  const handleOneThumbMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    const dy = e.clientY - stickOriginRef.current.y;
    const elapsed = performance.now() - dragStartTimeRef.current;
    // Quick upward flick (>= 58px within 240ms) triggers Barrel Roll!
    if (!swipeRolledRef.current && elapsed < 240 && dy <= -58 && hud.evadeReady) {
      swipeRolledRef.current = true;
      onTriggerRoll();
    }
    updateStickFromPoint(e.clientX, e.clientY, ONE_THUMB_DRAG_RADIUS);
  };

  const handleOneThumbUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    stickPointerIdRef.current = null;
    setStickActive(false);
    setFiring(false);
    setKnobOffset({ x: 0, y: 0 });
    onMoveVector(0, 0, false);
    onFireChange(false);
  };

  // --- Two-Thumb Virtual Stick & Fire Handlers ---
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
    updateStickFromPoint(e.clientX, e.clientY, PAD_RADIUS);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateStickFromPoint(e.clientX, e.clientY, PAD_RADIUS);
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
  const salvoFree = hud.activeOverdriveKind === 'salvo' && hud.activeOverdriveTimer > 0;
  const canDropBomb = (salvoFree || hud.bombsReady > 0) && hud.weaponsJamTimer <= 0;
  const isLeftHanded = handedness === 'left';

  if (scheme === 'one_thumb') {
    return (
      <>
        {/* Full-screen one-thumb steering & auto-fire drag canvas */}
        <div
          onPointerDown={handleOneThumbDown}
          onPointerMove={handleOneThumbMove}
          onPointerUp={handleOneThumbUp}
          onPointerCancel={handleOneThumbUp}
          style={{ touchAction: 'none' }}
          aria-label="Drag anywhere to fly and auto-fire; swipe up to barrel roll"
          className="fixed inset-x-0 top-20 bottom-0 z-[15] select-none"
        />

        {/* Compact thumb action buttons on chosen side */}
        <div
          style={{ touchAction: 'none' }}
          className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 pb-5 sm:px-6 sm:pb-6 flex items-end ${
            isLeftHanded ? 'justify-start' : 'justify-end'
          }`}
        >
          <div className="pointer-events-auto flex flex-col items-end gap-2.5 select-none">
            <span className="font-mono text-[9px] uppercase tracking-widest px-2 py-0.5 rounded bg-[#0B1017]/80 border border-white/15 text-amber-300">
              {stickActive ? 'AUTO-FIRE ACTIVE' : 'DRAG TO FLY · SWIPE UP ROLL'}
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onTriggerRoll();
                }}
                disabled={!hud.evadeReady}
                aria-label="Barrel Roll"
                className={`w-13 h-13 rounded-full border-2 flex flex-col items-center justify-center font-mono text-[9px] font-bold transition-colors ${
                  hud.evadeReady
                    ? 'bg-[#0B1017]/80 border-sky-400/80 text-sky-200 active:scale-95'
                    : 'bg-[#0B1017]/40 border-white/15 text-slate-500'
                }`}
              >
                <RefreshCw className="w-4 h-4 mb-0.5" />
                <span>ROLL</span>
              </button>

              {empReady && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onTriggerEmp();
                  }}
                  aria-label="Akatsuki EMP Pulse"
                  className="w-14 h-14 rounded-full border-2 bg-purple-600/90 border-purple-200 text-white shadow-[0_0_18px_rgba(192,132,252,0.75)] flex flex-col items-center justify-center font-mono text-[10px] font-bold active:scale-95"
                >
                  <Sparkles className="w-4 h-4 mb-0.5" />
                  <span>EMP</span>
                </button>
              )}

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onDropBomb();
                }}
                disabled={!canDropBomb}
                aria-label="Drop Mk-82 Bomb"
                className={`w-18 h-18 rounded-full border-2 flex flex-col items-center justify-center font-mono text-[10px] font-bold transition-colors ${
                  canDropBomb
                    ? hud.ccipLocked || salvoFree
                      ? 'bg-emerald-500/92 border-white text-[#0B0F19] shadow-[0_0_18px_rgba(16,185,129,0.75)] active:scale-95'
                      : 'bg-amber-500/85 border-amber-200 text-[#0B0F19] active:scale-95'
                    : 'bg-[#0B1017]/45 border-white/15 text-slate-500'
                }`}
              >
                <Bomb className="w-5 h-5 mb-0.5" />
                <span>{salvoFree ? 'SALVO ∞' : `MK82 (${hud.bombsReady})`}</span>
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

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
          disabled={!canDropBomb}
          aria-label="Drop Mk-82 Bomb"
          className={`w-16 h-16 rounded-full border-2 flex flex-col items-center justify-center font-mono text-[10px] font-bold transition-colors ${
            canDropBomb
              ? hud.ccipLocked || salvoFree
                ? 'bg-emerald-500/90 border-white text-[#0B0F19] shadow-[0_0_16px_rgba(16,185,129,0.7)] active:scale-95'
                : 'bg-[#0B1017]/80 border-amber-400/85 text-amber-300 active:scale-95'
              : 'bg-[#0B1017]/45 border-white/15 text-slate-500'
          }`}
        >
          <Bomb className="w-4 h-4 mb-0.5" />
          <span>{salvoFree ? 'SALVO ∞' : `MK82 (${hud.bombsReady})`}</span>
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
              : hud.cannonOverheated
                ? 'bg-orange-950/85 border-orange-400 text-orange-200'
                : firing
                  ? 'bg-amber-400 border-white text-[#0B0F19] scale-95 shadow-[0_0_24px_rgba(245,158,11,0.8)]'
                  : 'bg-amber-500/80 border-amber-200 text-[#0B0F19]'
          }`}
        >
          <Crosshair className="w-5 h-5 mb-0.5" />
          <span>{hud.weaponsJamTimer > 0 ? 'JAM' : hud.cannonOverheated ? 'COOL' : 'FIRE'}</span>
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
