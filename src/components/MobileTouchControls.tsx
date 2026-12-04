import React, { useRef, useState } from 'react';
import { Crosshair, Flame, Heart, Shield, Sparkles, RotateCw, ArrowUp } from 'lucide-react';
import { HudState, TouchControlState } from '../game/types';

interface MobileTouchControlsProps {
  hud: HudState;
  onTouchState: (next: Partial<TouchControlState>) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onAction: (
    action: 'jump' | 'crouch' | 'reload' | 'gloo' | 'medkit' | 'scope' | 'skill' | 'grenade' | 'switch' | 'emote',
  ) => void;
}

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = ({
  hud,
  onTouchState,
  onLookDelta,
  onAction,
}) => {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const joyTouchId = useRef<number | null>(null);
  const joyCenter = useRef({ x: 0, y: 0 });
  const lookTouchId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });

  const MAX_JOY_R = 46;

  const handleJoyStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyTouchId.current !== null) return;
    const t = e.changedTouches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    joyTouchId.current = t.identifier;
    joyCenter.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateJoyFromPoint(t.clientX, t.clientY);
  };

  const handleJoyMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyTouchId.current) {
        updateJoyFromPoint(t.clientX, t.clientY);
        break;
      }
    }
  };

  const handleJoyEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId.current) {
        joyTouchId.current = null;
        setKnobOffset({ x: 0, y: 0 });
        onTouchState({ moveX: 0, moveY: 0 });
        break;
      }
    }
  };

  const updateJoyFromPoint = (cx: number, cy: number) => {
    let dx = cx - joyCenter.current.x;
    let dy = cy - joyCenter.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_JOY_R) {
      dx = (dx / dist) * MAX_JOY_R;
      dy = (dy / dist) * MAX_JOY_R;
    }
    setKnobOffset({ x: dx, y: dy });
    onTouchState({
      moveX: dx / MAX_JOY_R,
      moveY: -dy / MAX_JOY_R,
    });
  };

  // Right-half drag zone for touch aiming
  const handleLookStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (lookTouchId.current !== null) return;
    const t = e.changedTouches[0];
    lookTouchId.current = t.identifier;
    lookLast.current = { x: t.clientX, y: t.clientY };
  };

  const handleLookMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (lookTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId.current) {
        const dx = t.clientX - lookLast.current.x;
        const dy = t.clientY - lookLast.current.y;
        lookLast.current = { x: t.clientX, y: t.clientY };
        onLookDelta(dx, -dy);
        break;
      }
    }
  };

  const handleLookEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouchId.current) {
        lookTouchId.current = null;
        break;
      }
    }
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Right-half look pad behind buttons */}
      <div
        className="absolute top-16 right-0 bottom-0 w-1/2 pointer-events-auto"
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
      />

      {/* Left Virtual Movement Joystick */}
      <div
        className="absolute left-6 bottom-12 w-32 h-32 rounded-full border border-white/25 bg-[#0B0E14]/55 flex items-center justify-center pointer-events-auto"
        onTouchStart={handleJoyStart}
        onTouchMove={handleJoyMove}
        onTouchEnd={handleJoyEnd}
        onTouchCancel={handleJoyEnd}
      >
        <div
          className="w-14 h-14 rounded-full bg-[#F58220]/85 border-2 border-white/80 shadow-lg"
          style={{
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
          }}
        />
      </div>

      {/* Left Secondary Gloo Wall & Medkit Quick Stack */}
      <div className="absolute left-6 bottom-48 flex flex-col gap-3 pointer-events-auto">
        <button
          type="button"
          onTouchStart={(e) => {
            e.stopPropagation();
            onAction('gloo');
          }}
          onClick={() => onAction('gloo')}
          className="w-14 h-14 rounded-xl bg-[#0B0E14]/85 border border-[#38BDF8]/70 text-[#38BDF8] flex flex-col items-center justify-center active:scale-95 transition-transform"
          aria-label="Deploy Gloo Wall"
        >
          <Shield className="w-5 h-5" />
          <span className="font-mono-num text-[11px] font-bold mt-0.5">{hud.glooWalls}</span>
        </button>

        <button
          type="button"
          onTouchStart={(e) => {
            e.stopPropagation();
            onAction('medkit');
          }}
          onClick={() => onAction('medkit')}
          className="w-14 h-14 rounded-xl bg-[#0B0E14]/85 border border-emerald-400/70 text-emerald-400 flex flex-col items-center justify-center active:scale-95 transition-transform"
          aria-label="Use Medkit"
        >
          <Heart className="w-5 h-5" />
          <span className="font-mono-num text-[11px] font-bold mt-0.5">{hud.medkits}</span>
        </button>
      </div>

      {/* Right Ergonomic Tactical Action Arc */}
      <div className="absolute right-6 bottom-10 w-56 h-56 pointer-events-none">
        {/* Main Fire Button */}
        <button
          type="button"
          onTouchStart={(e) => {
            e.stopPropagation();
            onTouchState({ firing: true });
          }}
          onTouchEnd={(e) => {
            e.stopPropagation();
            onTouchState({ firing: false });
          }}
          onTouchCancel={() => onTouchState({ firing: false })}
          onMouseDown={() => onTouchState({ firing: true })}
          onMouseUp={() => onTouchState({ firing: false })}
          onMouseLeave={() => onTouchState({ firing: false })}
          className="pointer-events-auto absolute right-2 bottom-2 w-20 h-20 rounded-full bg-[#E65117]/90 border-2 border-[#FFD2A6] text-white font-display font-bold tracking-wider text-sm flex flex-col items-center justify-center active:scale-95 transition-transform"
          aria-label="Fire Weapon"
        >
          <Flame className="w-7 h-7" />
          <span>FIRE</span>
        </button>

        {/* Scope Button */}
        <button
          type="button"
          onClick={() => onAction('scope')}
          className={`pointer-events-auto absolute right-2 bottom-28 w-14 h-14 rounded-full border flex flex-col items-center justify-center active:scale-95 transition-transform ${
            hud.isScoped
              ? 'bg-[#F58220] border-white text-[#0B0E14]'
              : 'bg-[#0B0E14]/85 border-white/30 text-white'
          }`}
          aria-label="Toggle Scope"
        >
          <Crosshair className="w-5 h-5" />
          <span className="text-[10px] font-semibold">ADS</span>
        </button>

        {/* Jump Button */}
        <button
          type="button"
          onClick={() => onAction('jump')}
          className="pointer-events-auto absolute right-20 bottom-24 w-13 h-13 rounded-full bg-[#0B0E14]/85 border border-white/30 text-white flex flex-col items-center justify-center active:scale-95 transition-transform"
          aria-label="Jump"
        >
          <ArrowUp className="w-5 h-5" />
          <span className="text-[9px] font-semibold">JUMP</span>
        </button>

        {/* Crouch Button */}
        <button
          type="button"
          onClick={() => onAction('crouch')}
          className={`pointer-events-auto absolute right-28 bottom-8 w-12 h-12 rounded-full border text-[10px] font-bold flex items-center justify-center active:scale-95 transition-transform ${
            hud.isCrouching
              ? 'bg-[#F58220] border-white text-[#0B0E14]'
              : 'bg-[#0B0E14]/85 border-white/30 text-white'
          }`}
          aria-label="Toggle Crouch"
        >
          CRCH
        </button>

        {/* Reload Button */}
        <button
          type="button"
          onClick={() => onAction('reload')}
          className="pointer-events-auto absolute right-36 bottom-24 w-12 h-12 rounded-full bg-[#0B0E14]/85 border border-white/30 text-white flex items-center justify-center active:scale-95 transition-transform"
          aria-label="Reload Weapon"
        >
          <RotateCw className="w-5 h-5" />
        </button>

        {/* Character Active Skill */}
        {hud.skillType === 'Active' && (
          <button
            type="button"
            onClick={() => onAction('skill')}
            disabled={hud.skillCooldown > 0}
            className={`pointer-events-auto absolute right-16 bottom-42 w-13 h-13 rounded-full border flex flex-col items-center justify-center active:scale-95 transition-transform ${
              hud.skillCooldown > 0
                ? 'bg-[#0B0E14]/70 border-white/15 text-white/40'
                : 'bg-[#F58220]/90 border-white text-[#0B0E14]'
            }`}
            aria-label="Activate Character Skill"
          >
            <Sparkles className="w-4 h-4" />
            <span className="font-mono-num text-[10px] font-bold">
              {hud.skillCooldown > 0 ? `${hud.skillCooldown}s` : 'SKILL'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
