import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Code2,
  Crosshair,
  Map,
  Play,
  Settings,
  Smile,
  Trophy,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { EMOTES, GAME_MODES, getRankForRp, MAPS, WEAPONS } from '../game/data';
import { EmoteId, LobbyModalTab, PlayerProfile } from '../game/types';
import { BrandLogo } from './BrandLogo';

interface LobbyOverlayProps {
  profile: PlayerProfile;
  activeTab: LobbyModalTab;
  onOpenTab: (tab: LobbyModalTab) => void;
  onDeploy: () => void;
  onTriggerEmote: (emoteId: EmoteId) => void;
  onToggleMute: () => void;
}

export const LobbyOverlay: React.FC<LobbyOverlayProps> = ({
  profile,
  activeTab,
  onOpenTab,
  onDeploy,
  onTriggerEmote,
  onToggleMute,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const modeDef = GAME_MODES[profile.selectedMode];
  const mapDef = MAPS[profile.selectedMap];
  const rank = getRankForRp(profile.rp);
  const claimableCount = profile.missions.filter((m) => !m.claimed && m.current >= m.target).length;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Subtle top scrim for crisp contrast over sunlit sky */}
      <div
        className="fixed inset-x-0 top-0 h-36 pointer-events-none"
        style={{
          background: 'linear-gradient(180deg, rgba(11,14,20,0.72) 0%, rgba(11,14,20,0) 100%)',
        }}
      />

      {/* Top-Left: Bespoke Brand SVG Lockup + Active Deployment Summary */}
      <div className="fixed top-5 left-5 sm:top-6 sm:left-7 pointer-events-auto">
        <BrandLogo />
        <div className="mt-2.5 flex items-center gap-2 text-xs text-[#D6D0C4] font-medium">
          <span className="text-[#F4F2ED] font-semibold">{modeDef.name}</span>
          <span aria-hidden="true">·</span>
          <span>{mapDef.name}</span>
          <span aria-hidden="true">·</span>
          <span>{WEAPONS[profile.equippedPrimary].name}</span>
        </div>
      </div>

      {/* Top-Right: Compact Player Profile Readout + Settings & Audio */}
      <div className="fixed top-5 right-5 sm:top-6 sm:right-7 flex items-center gap-2.5 pointer-events-auto">
        <button
          type="button"
          onClick={() => onOpenTab('profile')}
          className="px-3.5 py-2 rounded-lg bg-[#0B0E14]/88 border border-white/15 hover:border-[#F58220]/70 transition-colors text-left"
        >
          <div className="flex items-center gap-2 text-xs">
            <span className="font-bold text-[#F4F2ED] whitespace-nowrap">{profile.callsign}</span>
            <span className="text-white/30">·</span>
            <span className="font-mono-num text-[#D6D0C4]">Lv.{profile.level}</span>
            {claimableCount > 0 && (
              <>
                <span className="text-white/30">·</span>
                <span className="font-semibold text-[#F59E0B]">{claimableCount} Reward</span>
              </>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[11px] font-mono-num">
            <span style={{ color: rank.accent }}>{rank.name} ({profile.rp} RP)</span>
            <span className="text-white/30">/</span>
            <span className="text-[#F59E0B]">{profile.gold} Gold</span>
          </div>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          className="w-10 h-10 rounded-lg bg-[#0B0E14]/88 border border-white/15 hover:border-white/35 text-[#F4F2ED] flex items-center justify-center transition-colors"
          aria-label={profile.settings.muted ? 'Unmute Audio' : 'Mute Audio'}
        >
          {profile.settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => onOpenTab('settings')}
          className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-colors ${
            activeTab === 'settings'
              ? 'bg-[#F58220] border-[#F58220] text-[#0B0E14]'
              : 'bg-[#0B0E14]/88 border-white/15 hover:border-white/35 text-[#F4F2ED]'
          }`}
          aria-label="Open Settings"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>

      {/* Unified Collapsible Bottom Control Dock (Zero Mid-Screen Side Clutter) */}
      <div
        className="fixed bottom-4 left-1/2 -translate-x-1/2 w-[min(960px,95vw)] flex flex-col items-center pointer-events-none transition-transform duration-200"
        style={{
          transform: dockCollapsed ? 'translate(-50%, calc(100% - 34px))' : 'translate(-50%, 0)',
        }}
      >
        {/* Collapse Toggle Handle + Quick Emote Row */}
        <div className="flex items-center gap-2 mb-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="px-3 py-1 rounded-md bg-[#0B0E14]/88 border border-white/15 text-[11px] font-medium text-[#D6D0C4] hover:text-white flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{dockCollapsed ? 'Show Controls' : 'Inspect 3D'}</span>
          </button>

          {!dockCollapsed && (
            <div className="hidden sm:flex items-center gap-1 px-2 py-1 rounded-md bg-[#0B0E14]/85 border border-white/12">
              <Smile className="w-3.5 h-3.5 text-[#F58220] mr-1" />
              {(Object.keys(EMOTES) as EmoteId[]).map((eid) => (
                <button
                  key={eid}
                  type="button"
                  onClick={() => onTriggerEmote(eid)}
                  className="px-2 py-0.5 rounded text-[11px] text-[#D6D0C4] hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  {EMOTES[eid].name.split(' ')[0]}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Main Horizontal Tactical Dock */}
        <div className="w-full px-3 py-2.5 rounded-xl bg-[#0B0E14]/92 border border-white/15 flex flex-wrap items-center justify-between gap-2 pointer-events-auto shadow-2xl">
          {/* Navigation Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <DockButton
              icon={<Map className="w-4 h-4" />}
              label="Modes & Maps"
              active={activeTab === 'mode_map'}
              onClick={() => onOpenTab(activeTab === 'mode_map' ? null : 'mode_map')}
            />
            <DockButton
              icon={<Crosshair className="w-4 h-4" />}
              label="Armory"
              active={activeTab === 'armory'}
              onClick={() => onOpenTab(activeTab === 'armory' ? null : 'armory')}
            />
            <DockButton
              icon={<User className="w-4 h-4" />}
              label="Operators"
              active={activeTab === 'operators'}
              onClick={() => onOpenTab(activeTab === 'operators' ? null : 'operators')}
            />
            <DockButton
              icon={<Trophy className="w-4 h-4" />}
              label={claimableCount > 0 ? `Profile (${claimableCount})` : 'Profile & Ranks'}
              active={activeTab === 'profile'}
              onClick={() => onOpenTab(activeTab === 'profile' ? null : 'profile')}
            />
            <DockButton
              icon={<Code2 className="w-4 h-4" />}
              label="Unity C# Docs"
              active={activeTab === 'unity_docs'}
              onClick={() => onOpenTab(activeTab === 'unity_docs' ? null : 'unity_docs')}
            />
          </div>

          {/* Dominant Primary DEPLOY CTA */}
          <button
            type="button"
            onClick={onDeploy}
            className="px-6 py-2.5 rounded-lg bg-[#F58220] hover:bg-[#ff9438] text-[#0B0E14] font-display font-extrabold tracking-wider text-lg flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>DEPLOY</span>
          </button>
        </div>

        {/* Single flat control-hint line */}
        {!dockCollapsed && (
          <div className="mt-1.5 text-[11px] text-[#D6D0C4]/85 font-medium tracking-wide text-center">
            Drag Viewport to Spin Operator · Enter to Deploy · WASD Move · Mouse Aim/Fire · G Gloo Wall · Esc Pause
          </div>
        )}
      </div>
    </div>
  );
};

interface DockButtonProps {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}

const DockButton: React.FC<DockButtonProps> = ({ icon, label, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
      active
        ? 'bg-[#1D2636] text-[#F58220] border border-[#F58220]/60'
        : 'bg-transparent text-[#D6D0C4] hover:bg-white/8 hover:text-white border border-transparent'
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);
