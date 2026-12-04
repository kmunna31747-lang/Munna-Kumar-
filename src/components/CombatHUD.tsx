import React, { useEffect, useRef } from 'react';
import {
  Crosshair,
  Flame,
  Heart,
  Pause,
  Shield,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DamagePopup,
  HudState,
  KillFeedItem,
  MatchResult,
  MinimapSnapshot,
} from '../game/types';

interface CombatHUDProps {
  hud: HudState;
  minimap: MinimapSnapshot | null;
  killFeed: KillFeedItem[];
  damagePopups: DamagePopup[];
  muted: boolean;
  mobileControls: boolean;
  onToggleMute: () => void;
  onToggleMobileControls: () => void;
  onPause: () => void;
  onSwitchWeapon: (slot: 0 | 1) => void;
  onAction: (
    action: 'jump' | 'crouch' | 'reload' | 'gloo' | 'medkit' | 'scope' | 'skill' | 'grenade' | 'switch' | 'emote',
  ) => void;
}

const COMPASS_MARKS: Array<{ deg: number; label: string }> = [
  { deg: 0, label: 'N' },
  { deg: 45, label: 'NE' },
  { deg: 90, label: 'E' },
  { deg: 135, label: 'SE' },
  { deg: 180, label: 'S' },
  { deg: 225, label: 'SW' },
  { deg: 270, label: 'W' },
  { deg: 315, label: 'NW' },
];

export const CombatHUD: React.FC<CombatHUDProps> = ({
  hud,
  minimap,
  killFeed,
  damagePopups,
  muted,
  mobileControls,
  onToggleMute,
  onToggleMobileControls,
  onPause,
  onSwitchWeapon,
  onAction,
}) => {
  const radarCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Draw crisp 2D tactical radar minimap
  useEffect(() => {
    const canvas = radarCanvasRef.current;
    if (!canvas || !minimap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    const half = size / 2;
    const scale = (half - 8) / minimap.worldRadius;

    ctx.clearRect(0, 0, size, size);
    // Dark tactical terrain circle
    ctx.fillStyle = 'rgba(11, 14, 20, 0.86)';
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.fill();

    // Subtle concentric range rings
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 1;
    [0.33, 0.66].forEach((r) => {
      ctx.beginPath();
      ctx.arc(half, half, (half - 6) * r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Next safe zone circle (white dashed)
    if (hud.mode !== 'training') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(
        half + minimap.nextZoneX * scale,
        half + minimap.nextZoneZ * scale,
        Math.max(4, minimap.nextZoneRadius * scale),
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.restore();

      // Active shrinking blue zone
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(
        half + minimap.zoneX * scale,
        half + minimap.zoneZ * scale,
        Math.max(4, minimap.zoneRadius * scale),
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }

    // Kavya radar pulse ring
    if (minimap.radarPulseActive) {
      ctx.strokeStyle = 'rgba(245, 130, 32, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(half + minimap.playerX * scale, half + minimap.playerZ * scale, 34, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Entities (Gloo Walls, Allies, Enemies)
    for (const ent of minimap.entities) {
      const ex = half + ent.x * scale;
      const ez = half + ent.z * scale;
      if (ent.type === 'gloo') {
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(ex - 2.5, ez - 2.5, 5, 5);
      } else if (ent.type === 'ally') {
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(ex, ez, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.type === 'enemy') {
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(ex, ez, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player arrow & FOV cone
    const px = half + minimap.playerX * scale;
    const pz = half + minimap.playerZ * scale;
    const heading = Math.atan2(Math.sin(minimap.playerYaw), Math.cos(minimap.playerYaw));
    ctx.save();
    ctx.translate(px, pz);
    // In canvas, +X right, +Y down (+Z world)
    const canvasAngle = Math.atan2(Math.cos(heading), Math.sin(heading));
    ctx.rotate(canvasAngle);
    ctx.fillStyle = 'rgba(245, 130, 32, 0.24)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 18, -0.45, 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#F58220';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -4);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Outer border ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.stroke();
  }, [minimap, hud.mode]);

  const activeWeapon = hud.weapons[hud.activeSlot];
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const epPct = Math.max(0, Math.min(100, (hud.ep / hud.maxEp) * 100));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Sniper Optical Scope Overlay */}
      {hud.isSniperScope && (
        <div className="fixed inset-0 flex items-center justify-center">
          <div
            className="w-full h-full"
            style={{
              background:
                'radial-gradient(circle at center, transparent 27%, rgba(5, 8, 12, 0.96) 36%)',
            }}
          />
          <div className="absolute inset-x-0 top-1/2 h-[1px] bg-white/40" />
          <div className="absolute inset-y-0 left-1/2 w-[1px] bg-white/40" />
          <div className="absolute w-2 h-2 rounded-full bg-[#EF4444]" />
        </div>
      )}

      {/* Outside Safe Zone Edge Vignette */}
      {hud.outsideZone && (
        <div
          className="fixed inset-0"
          style={{
            boxShadow: 'inset 0 0 90px rgba(56, 189, 248, 0.55)',
          }}
        />
      )}

      {/* Directional Damage Indicator Arc */}
      {hud.damageIndicatorAlpha > 0.02 && hud.damageIndicatorAngle !== null && (
        <div
          className="fixed left-1/2 top-1/2 w-56 h-56 -ml-28 -mt-28"
          style={{
            opacity: hud.damageIndicatorAlpha,
            transform: `rotate(${(-hud.damageIndicatorAngle * 180) / Math.PI}deg)`,
          }}
        >
          <div className="w-24 h-2.5 mx-auto rounded-full bg-[#EF4444]" />
        </div>
      )}

      {/* Dynamic Center Crosshair + Hitmarker */}
      {!hud.isSniperScope && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="relative w-12 h-12 flex items-center justify-center">
            <div className="w-1 h-1 rounded-full bg-white" />
            <div
              className="absolute w-[2px] h-2.5 bg-white/90"
              style={{ transform: `translateY(-${hud.crosshairSpread}px)` }}
            />
            <div
              className="absolute w-[2px] h-2.5 bg-white/90"
              style={{ transform: `translateY(${hud.crosshairSpread}px)` }}
            />
            <div
              className="absolute h-[2px] w-2.5 bg-white/90"
              style={{ transform: `translateX(-${hud.crosshairSpread}px)` }}
            />
            <div
              className="absolute h-[2px] w-2.5 bg-white/90"
              style={{ transform: `translateX(${hud.crosshairSpread}px)` }}
            />

            {hud.hitmarkerType !== 'none' && (
              <svg
                width="28"
                height="28"
                viewBox="0 0 28 28"
                className="absolute"
                aria-hidden="true"
              >
                <g
                  stroke={
                    hud.hitmarkerType === 'kill'
                      ? '#EF4444'
                      : hud.hitmarkerType === 'head'
                        ? '#F59E0B'
                        : '#FFFFFF'
                  }
                  strokeWidth={hud.hitmarkerType === 'body' ? '2' : '2.6'}
                  strokeLinecap="round"
                >
                  <line x1="4" y1="4" x2="10" y2="10" />
                  <line x1="24" y1="4" x2="18" y2="10" />
                  <line x1="4" y1="24" x2="10" y2="18" />
                  <line x1="24" y1="24" x2="18" y2="18" />
                </g>
              </svg>
            )}
          </div>
        </div>
      )}

      {/* Floating 3D-Projected Damage Popups */}
      {damagePopups.map((dp) => (
        <div
          key={dp.id}
          className={`fixed font-display font-extrabold tracking-tight pointer-events-none ${
            dp.isHeadshot ? 'text-2xl text-[#F59E0B]' : 'text-lg text-white'
          }`}
          style={{
            left: `${dp.x}%`,
            top: `${dp.y}%`,
            transform: 'translate(-50%, -100%)',
            textShadow: '0 2px 6px rgba(0,0,0,0.85)',
          }}
        >
          {dp.isHeadshot ? `HEADSHOT ${dp.amount}` : dp.amount}
        </div>
      ))}

      {/* Top-Left: Radar Minimap & Zone Status */}
      <div className="fixed top-4 left-4 flex flex-col items-start gap-1.5">
        <canvas ref={radarCanvasRef} width={128} height={128} className="block" />
        {hud.mode !== 'training' && (
          <div className="px-2.5 py-1 rounded bg-[#0B0E14]/88 border border-white/12 text-[11px] font-mono-num flex items-center gap-2">
            <span className={hud.outsideZone ? 'text-[#38BDF8] font-bold' : 'text-[#D6D0C4]'}>
              {hud.outsideZone
                ? 'OUTSIDE SAFE ZONE'
                : hud.zoneShrinking
                  ? `ZONE ${hud.zonePhase} SHRINKING`
                  : `ZONE ${hud.zonePhase} IN ${hud.zoneTimer}s`}
            </span>
          </div>
        )}
      </div>

      {/* Top-Center: Compass + Match Counters */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        <div className="px-4 py-1.5 rounded-lg bg-[#0B0E14]/88 border border-white/12 flex items-center gap-4 text-xs">
          {hud.mode === 'clash_squad' ? (
            <>
              <div className="font-mono-num font-bold text-[#38BDF8]">BLUE {hud.csBlueScore}</div>
              <span className="text-white/35">·</span>
              <div className="font-display font-bold tracking-wider text-[#F4F2ED] text-sm">
                ROUND {hud.csRound}
              </div>
              <span className="text-white/35">·</span>
              <div className="font-mono-num font-bold text-[#EF4444]">RED {hud.csRedScore}</div>
            </>
          ) : (
            <>
              <div className="flex items-baseline gap-1.5">
                <span className="text-[#9CA3AF] text-[11px]">ALIVE</span>
                <span className="font-mono-num font-bold text-sm text-[#F4F2ED]">{hud.aliveCount}</span>
              </div>
              <span className="text-white/25">/</span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-[#9CA3AF] text-[11px]">KILLS</span>
                <span className="font-mono-num font-bold text-sm text-[#F58220]">{hud.kills}</span>
              </div>
              <span className="text-white/25">/</span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-[#9CA3AF] text-[11px]">HDG</span>
                <span className="font-mono-num font-semibold text-[#D6D0C4]">
                  {Math.round(hud.compassDeg)}°{' '}
                  {
                    COMPASS_MARKS.reduce((best, curr) => {
                      const diff = Math.abs(((curr.deg - hud.compassDeg + 540) % 360) - 180);
                      const bestDiff = Math.abs(((best.deg - hud.compassDeg + 540) % 360) - 180);
                      return diff < bestDiff ? curr : best;
                    }).label
                  }
                </span>
              </div>
            </>
          )}
        </div>

        {/* Clash Squad Round Banner or Pointer Lock Hint */}
        {hud.csBannerText && (
          <div className="px-4 py-1.5 rounded bg-[#F58220] text-[#0B0E14] font-display font-extrabold tracking-wider text-base">
            {hud.csBannerText}
          </div>
        )}
        {!mobileControls && !hud.pointerLocked && !hud.csBannerText && (
          <div className="px-3 py-1 rounded bg-[#0B0E14]/82 border border-white/12 text-[11px] text-[#D6D0C4]">
            Click viewport to lock aim (or drag to look) · Esc to Pause
          </div>
        )}
      </div>

      {/* Top-Right: Utility Controls + Clean Unboxed Kill Feed */}
      <div className="fixed top-4 right-4 flex flex-col items-end gap-2">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleMobileControls}
            className={`h-9 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              mobileControls
                ? 'bg-[#F58220] border-[#F58220] text-[#0B0E14]'
                : 'bg-[#0B0E14]/88 border-white/15 text-[#F4F2ED] hover:border-white/35'
            }`}
            title="Toggle Android Touch Controls"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Touch HUD</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="w-9 h-9 rounded-lg bg-[#0B0E14]/88 border border-white/15 text-[#F4F2ED] hover:border-white/35 flex items-center justify-center"
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            className="w-9 h-9 rounded-lg bg-[#0B0E14]/88 border border-white/15 text-[#F4F2ED] hover:border-white/35 flex items-center justify-center"
            aria-label="Pause Match"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        {/* Kill Feed */}
        <div className="flex flex-col items-end gap-1 mt-1">
          {killFeed.slice(0, 4).map((kf) => (
            <div
              key={kf.id}
              className={`px-2.5 py-1 rounded text-[11px] font-medium bg-[#0B0E14]/82 border ${
                kf.isPlayerInvolved ? 'border-[#F58220]/60 text-[#F4F2ED]' : 'border-white/10 text-[#D6D0C4]'
              }`}
            >
              <span className="font-semibold text-[#F4F2ED]">{kf.killer}</span>
              <span className="mx-1.5 text-[#9CA3AF]">
                [{kf.weapon}
                {kf.isHeadshot ? ' · HS' : ''}]
              </span>
              <span className="text-[#EF4444]">{kf.victim}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Reload / Heal / Pickup Channel Indicator */}
      {(hud.isReloading || hud.isHealing || hud.pickupPrompt || hud.activeEmoteName) && (
        <div className="fixed left-1/2 bottom-36 -translate-x-1/2 flex flex-col items-center gap-1.5">
          {hud.isReloading && (
            <div className="w-44 px-3 py-1.5 rounded bg-[#0B0E14]/90 border border-white/15">
              <div className="flex justify-between text-[11px] font-medium text-[#F4F2ED] mb-1">
                <span>Reloading</span>
                <span className="font-mono-num">{Math.round(hud.reloadProgress * 100)}%</span>
              </div>
              <div className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#F58220]"
                  style={{ width: `${hud.reloadProgress * 100}%` }}
                />
              </div>
            </div>
          )}
          {hud.isHealing && (
            <div className="w-44 px-3 py-1.5 rounded bg-[#0B0E14]/90 border border-emerald-400/50">
              <div className="flex justify-between text-[11px] font-medium text-emerald-300 mb-1">
                <span>Applying Medkit</span>
                <span className="font-mono-num">{Math.round(hud.healProgress * 100)}%</span>
              </div>
              <div className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-400"
                  style={{ width: `${hud.healProgress * 100}%` }}
                />
              </div>
            </div>
          )}
          {hud.pickupPrompt && (
            <div className="px-3 py-1 rounded bg-[#0B0E14]/90 border border-[#F58220]/60 text-xs text-[#F4F2ED]">
              {hud.pickupPrompt}
            </div>
          )}
          {hud.activeEmoteName && (
            <div className="px-3 py-1 rounded bg-[#0B0E14]/88 border border-white/20 text-xs text-[#F59E0B] font-semibold">
              Emote: {hud.activeEmoteName}
            </div>
          )}
        </div>
      )}

      {/* Bottom-Center Tactical Combat Cluster (HP/EP + Weapons + Utilities) */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 max-w-[94vw]">
        {/* Health & EP Bars */}
        <div className="w-72 sm:w-80 px-3 py-2 rounded-lg bg-[#0B0E14]/88 border border-white/12">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="text-amber-400 font-mono-num">EP {hud.ep}/{hud.maxEp}</span>
            <span className="font-mono-num font-bold text-[#F4F2ED]">
              HP {hud.hp}/{hud.maxHp}
            </span>
          </div>
          <div className="w-full h-1.5 bg-white/10 rounded-sm overflow-hidden mb-1">
            <div className="h-full bg-amber-400 transition-all duration-100" style={{ width: `${epPct}%` }} />
          </div>
          <div className="w-full h-2.5 bg-white/12 rounded-sm overflow-hidden">
            <div
              className={`h-full transition-all duration-100 ${
                hpPct < 30 ? 'bg-[#EF4444]' : 'bg-[#F4F2ED]'
              }`}
              style={{ width: `${hpPct}%` }}
            />
          </div>
        </div>

        {/* Weapon & Utility Strip (clickable for both desktop & touch) */}
        <div className="flex items-center gap-2 pointer-events-auto">
          {hud.weapons.map((slot, idx) => {
            const isActive = hud.activeSlot === idx;
            return (
              <button
                key={slot.weaponId + idx}
                type="button"
                onClick={() => onSwitchWeapon(idx as 0 | 1)}
                className={`px-3 py-1.5 rounded-lg border text-left transition-colors ${
                  isActive
                    ? 'bg-[#171E2A]/95 border-[#F58220] text-[#F4F2ED]'
                    : 'bg-[#0B0E14]/85 border-white/12 text-[#9CA3AF] hover:border-white/30'
                }`}
              >
                <div className="text-[10px] font-mono-num text-[#9CA3AF]">
                  [{idx + 1}] {slot.name}
                </div>
                <div className="font-mono-num font-bold text-sm text-[#F4F2ED]">
                  {slot.ammoInMag}
                  <span className="text-xs text-[#9CA3AF] font-normal">/{slot.reserveAmmo}</span>
                </div>
              </button>
            );
          })}

          {!mobileControls && (
            <>
              <button
                type="button"
                onClick={() => onAction('gloo')}
                className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14]/88 border border-[#38BDF8]/45 text-[#38BDF8] hover:bg-[#102234] flex items-center gap-1.5"
                title="Deploy Gloo Wall (G)"
              >
                <Shield className="w-4 h-4" />
                <div className="text-left leading-tight">
                  <div className="text-[9px] text-white/60">[G] GLOO</div>
                  <div className="font-mono-num text-xs font-bold">{hud.glooWalls}</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onAction('medkit')}
                className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14]/88 border border-emerald-400/45 text-emerald-400 hover:bg-[#0e261b] flex items-center gap-1.5"
                title="Use Medkit (H)"
              >
                <Heart className="w-4 h-4" />
                <div className="text-left leading-tight">
                  <div className="text-[9px] text-white/60">[H] MED</div>
                  <div className="font-mono-num text-xs font-bold">{hud.medkits}</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onAction('grenade')}
                className="hidden sm:flex px-2.5 py-1.5 rounded-lg bg-[#0B0E14]/88 border border-orange-400/40 text-orange-300 hover:bg-[#26170e] items-center gap-1.5"
                title="Throw Frag Grenade (Q)"
              >
                <Flame className="w-4 h-4" />
                <div className="text-left leading-tight">
                  <div className="text-[9px] text-white/60">[Q] FRAG</div>
                  <div className="font-mono-num text-xs font-bold">{hud.grenades}</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onAction('skill')}
                disabled={hud.skillType === 'Passive' || hud.skillCooldown > 0}
                className={`hidden md:flex px-2.5 py-1.5 rounded-lg border items-center gap-1.5 ${
                  hud.skillType === 'Passive'
                    ? 'bg-[#0B0E14]/75 border-white/12 text-[#D6D0C4]'
                    : hud.skillCooldown > 0
                      ? 'bg-[#0B0E14]/75 border-white/12 text-white/40'
                      : 'bg-[#F58220]/90 border-[#F58220] text-[#0B0E14]'
                }`}
                title="Character Ability (E)"
              >
                <Sparkles className="w-4 h-4" />
                <div className="text-left leading-tight">
                  <div className="text-[9px] opacity-80">
                    {hud.skillType === 'Active' ? '[E] SKILL' : 'PASSIVE'}
                  </div>
                  <div className="text-[11px] font-bold whitespace-nowrap">
                    {hud.skillCooldown > 0 ? `${hud.skillCooldown}s` : hud.skillName}
                  </div>
                </div>
              </button>
            </>
          )}
        </div>

        {/* Single flat control hint for desktop */}
        {!mobileControls && (
          <div className="hidden lg:block text-[11px] text-[#D6D0C4]/80 font-medium tracking-wide">
            WASD Move · LMB Fire · RMB Scope · G Gloo Wall · H Medkit · Q Grenade · E Skill · B Emote · R Reload · Esc Pause
          </div>
        )}
      </div>
    </div>
  );
};

interface MatchModalProps {
  mode: 'paused' | 'match_over';
  result: MatchResult | null;
  onResume: () => void;
  onRestart: () => void;
  onReturnLobby: () => void;
}

export const MatchOverlayModal: React.FC<MatchModalProps> = ({
  mode,
  result,
  onResume,
  onRestart,
  onReturnLobby,
}) => {
  return (
    <div className="fixed inset-0 z-30 bg-[#070A0F]/82 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl bg-[#111620] border border-white/15 p-6 shadow-2xl">
        {mode === 'paused' ? (
          <>
            <h2 className="font-display text-3xl font-extrabold tracking-wide text-[#F4F2ED]">
              MATCH PAUSED
            </h2>
            <p className="mt-1 text-sm text-[#9CA3AF]">
              Combat simulation halted. Resume anytime or return to the tactical lobby.
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onResume}
                className="w-full py-2.5 px-4 rounded-lg bg-[#F58220] hover:bg-[#ff9438] text-[#0B0E14] font-bold text-sm transition-colors"
              >
                Resume Match
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="w-full py-2.5 px-4 rounded-lg bg-[#1C2433] hover:bg-[#242F42] text-[#F4F2ED] font-semibold text-sm border border-white/10 transition-colors"
              >
                Restart Match
              </button>
              <button
                type="button"
                onClick={onReturnLobby}
                className="w-full py-2.5 px-4 rounded-lg bg-transparent hover:bg-white/5 text-[#D6D0C4] font-medium text-sm border border-white/15 transition-colors"
              >
                Return to Lobby
              </button>
            </div>
          </>
        ) : (
          result && (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-widest text-[#9CA3AF]">
                    {result.mapName} · {result.mode.replace('_', ' ')}
                  </div>
                  <h2
                    className={`font-display text-4xl font-extrabold tracking-wide mt-0.5 ${
                      result.victory ? 'text-[#F59E0B]' : 'text-[#EF4444]'
                    }`}
                  >
                    {result.victory ? 'BOOYAH!' : 'ELIMINATED'}
                  </h2>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[#9CA3AF]">PLACEMENT</div>
                  <div className="font-mono-num text-2xl font-bold text-[#F4F2ED]">
                    {result.csScoreText ? result.csScoreText : `#${result.placement}/${result.totalCombatants}`}
                  </div>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-lg bg-[#0B0E14] border border-white/10">
                  <div className="text-[11px] text-[#9CA3AF]">Eliminations</div>
                  <div className="font-mono-num text-xl font-bold text-[#F4F2ED]">{result.kills}</div>
                </div>
                <div className="p-3 rounded-lg bg-[#0B0E14] border border-white/10">
                  <div className="text-[11px] text-[#9CA3AF]">Damage Dealt</div>
                  <div className="font-mono-num text-xl font-bold text-[#F4F2ED]">{result.damage}</div>
                </div>
                <div className="p-3 rounded-lg bg-[#0B0E14] border border-white/10">
                  <div className="text-[11px] text-[#9CA3AF]">Headshots</div>
                  <div className="font-mono-num text-xl font-bold text-[#F59E0B]">{result.headshots}</div>
                </div>
                <div className="p-3 rounded-lg bg-[#0B0E14] border border-white/10">
                  <div className="text-[11px] text-[#9CA3AF]">Gloo Walls Deployed</div>
                  <div className="font-mono-num text-xl font-bold text-[#38BDF8]">{result.glooWallsUsed}</div>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-white/10 flex items-center justify-between text-xs font-mono-num">
                <span className="text-emerald-400">+{result.xpEarned} XP</span>
                <span className="text-[#F59E0B]">+{result.goldEarned} Gold</span>
                <span className={result.rpDelta >= 0 ? 'text-[#38BDF8]' : 'text-[#EF4444]'}>
                  {result.rpDelta >= 0 ? `+${result.rpDelta}` : result.rpDelta} RP
                </span>
              </div>

              <div className="mt-6 flex items-center gap-3">
                <button
                  type="button"
                  onClick={onRestart}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-[#F58220] hover:bg-[#ff9438] text-[#0B0E14] font-bold text-sm transition-colors"
                >
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={onReturnLobby}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-[#1C2433] hover:bg-[#242F42] text-[#F4F2ED] font-semibold text-sm border border-white/12 transition-colors"
                >
                  Back to Lobby
                </button>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
};
