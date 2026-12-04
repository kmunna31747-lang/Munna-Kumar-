import React, { useState } from 'react';
import { Check, Copy, Lock, Play, X } from 'lucide-react';
import {
  CHARACTERS,
  EMOTES,
  GAME_MODES,
  getNextRankForRp,
  getRankForRp,
  MAPS,
  OUTFITS,
  PRIMARY_WEAPON_IDS,
  RANK_TIERS,
  SECONDARY_WEAPON_IDS,
  WEAPONS,
} from '../game/data';
import { xpForNextLevel } from '../game/storage';
import {
  CharacterId,
  EmoteId,
  GameModeId,
  LobbyModalTab,
  MapId,
  OutfitId,
  PlayerProfile,
  WeaponId,
} from '../game/types';
import { UNITY_BLUEPRINT_SECTIONS } from '../game/unityBlueprint';

interface LobbyModalsProps {
  activeTab: LobbyModalTab;
  profile: PlayerProfile;
  onClose: () => void;
  onUpdateProfile: (updater: (prev: PlayerProfile) => PlayerProfile) => void;
  onTriggerEmote: (emoteId: EmoteId) => void;
  onDeploy: () => void;
}

export const LobbyModals: React.FC<LobbyModalsProps> = ({
  activeTab,
  profile,
  onClose,
  onUpdateProfile,
  onTriggerEmote,
  onDeploy,
}) => {
  const [operatorSubTab, setOperatorSubTab] = useState<'characters' | 'outfits' | 'emotes'>('characters');
  const [docSectionId, setDocSectionId] = useState(UNITY_BLUEPRINT_SECTIONS[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [callsignDraft, setCallsignDraft] = useState(profile.callsign);

  if (!activeTab) return null;

  const handleSaveCallsign = () => {
    const cleaned = callsignDraft.trim().slice(0, 16) || 'COMMANDER_IN';
    setCallsignDraft(cleaned);
    onUpdateProfile((prev) => ({ ...prev, callsign: cleaned }));
  };

  const handleUnlockOrEquipOutfit = (outfitId: OutfitId) => {
    const def = OUTFITS[outfitId];
    const unlocked = profile.unlockedOutfits.includes(outfitId);
    if (unlocked) {
      onUpdateProfile((prev) => ({ ...prev, equippedOutfit: outfitId }));
      return;
    }
    const meetsRank = !def.minRankRp || profile.rp >= def.minRankRp;
    if (profile.gold >= def.costGold && meetsRank) {
      onUpdateProfile((prev) => ({
        ...prev,
        gold: prev.gold - def.costGold,
        unlockedOutfits: [...prev.unlockedOutfits, outfitId],
        equippedOutfit: outfitId,
      }));
    }
  };

  const handleClaimMission = (missionId: string) => {
    onUpdateProfile((prev) => {
      const m = prev.missions.find((x) => x.id === missionId);
      if (!m || m.claimed || m.current < m.target) return prev;
      let nextXp = prev.xp + m.rewardXp;
      let nextLevel = prev.level;
      while (nextXp >= xpForNextLevel(nextLevel)) {
        nextXp -= xpForNextLevel(nextLevel);
        nextLevel += 1;
      }
      return {
        ...prev,
        gold: prev.gold + m.rewardGold,
        xp: nextXp,
        level: nextLevel,
        missions: prev.missions.map((x) => (x.id === missionId ? { ...x, claimed: true } : x)),
      };
    });
  };

  const handleCopyCode = (id: string, code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  };

  const modalTitleMap: Record<Exclude<LobbyModalTab, null>, string> = {
    mode_map: 'Game Modes & Combat Maps',
    armory: 'Tactical Armory & Loadout',
    operators: 'Operators, Outfits & Emotes',
    profile: 'Player Profile, Ranks & Rewards',
    settings: 'Controls, Graphics & Audio Settings',
    unity_docs: 'Unity C# Architecture & Android Blueprint',
  };

  const currentRank = getRankForRp(profile.rp);
  const nextRank = getNextRankForRp(profile.rp);
  const activeDoc =
    UNITY_BLUEPRINT_SECTIONS.find((s) => s.id === docSectionId) || UNITY_BLUEPRINT_SECTIONS[0];

  return (
    <div
      className="fixed inset-0 z-20 bg-[#06080D]/68 flex items-center justify-center p-4 pb-24"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[78vh] rounded-xl bg-[#0E131D]/96 border border-white/15 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-wide text-[#F4F2ED]">
              {modalTitleMap[activeTab]}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono-num text-xs text-[#F59E0B] font-semibold">
              {profile.gold} Gold
            </span>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-white/6 hover:bg-white/14 text-[#D6D0C4] flex items-center justify-center transition-colors"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto mb-scroll flex-1">
          {/* 1. MODE & MAP */}
          {activeTab === 'mode_map' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-[#D6D0C4] mb-3">Select Game Mode</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {(Object.keys(GAME_MODES) as GameModeId[]).map((mid) => {
                    const m = GAME_MODES[mid];
                    const selected = profile.selectedMode === mid;
                    return (
                      <button
                        key={mid}
                        type="button"
                        onClick={() => onUpdateProfile((p) => ({ ...p, selectedMode: mid }))}
                        className={`p-4 rounded-lg border text-left transition-colors ${
                          selected
                            ? 'bg-[#1A2232] border-[#F58220]'
                            : 'bg-[#121824] border-white/10 hover:border-white/25'
                        }`}
                      >
                        <div className="font-display text-xl font-bold text-[#F4F2ED]">{m.name}</div>
                        <div className="mt-1 text-[11px] text-[#F58220] font-medium">{m.subtitle}</div>
                        <p className="mt-2 text-xs text-[#9CA3AF] leading-relaxed">{m.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[#D6D0C4] mb-3">
                  Select 3D Combat Arena (Live World Preview)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {(Object.keys(MAPS) as MapId[]).map((mapId) => {
                    const mp = MAPS[mapId];
                    const selected = profile.selectedMap === mapId;
                    return (
                      <button
                        key={mapId}
                        type="button"
                        onClick={() => onUpdateProfile((p) => ({ ...p, selectedMap: mapId }))}
                        className={`p-4 rounded-lg border text-left transition-colors ${
                          selected
                            ? 'bg-[#1A2232] border-[#F58220]'
                            : 'bg-[#121824] border-white/10 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-xl font-bold text-[#F4F2ED]">
                            {mp.name}
                          </span>
                          <span
                            className="w-4 h-4 rounded-sm border border-white/20 shrink-0"
                            style={{ backgroundColor: mp.groundBaseHex }}
                          />
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#D6D0C4]">
                          {mp.region} · {mp.terrainType}
                        </div>
                        <p className="mt-2 text-xs text-[#9CA3AF] leading-relaxed">
                          {mp.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between border-t border-white/10">
                <p className="text-xs text-[#9CA3AF]">
                  Matches run locally with autonomous AI combatants — zero server wait times.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onDeploy();
                  }}
                  className="px-5 py-2 rounded-lg bg-[#F58220] hover:bg-[#ff9438] text-[#0B0E14] font-bold text-xs flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Deploy Now</span>
                </button>
              </div>
            </div>
          )}

          {/* 2. ARMORY */}
          {activeTab === 'armory' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-[#D6D0C4] mb-3">
                  Primary Weapon (Slot 1 — Live 3D Equipped)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {PRIMARY_WEAPON_IDS.map((wid) => (
                    <WeaponCard
                      key={wid}
                      weaponId={wid}
                      equipped={profile.equippedPrimary === wid}
                      onEquip={() => onUpdateProfile((p) => ({ ...p, equippedPrimary: wid }))}
                    />
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[#D6D0C4] mb-3">
                  Secondary Weapon (Slot 2)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {SECONDARY_WEAPON_IDS.map((wid) => (
                    <WeaponCard
                      key={`sec_${wid}`}
                      weaponId={wid}
                      equipped={profile.equippedSecondary === wid}
                      onEquip={() => onUpdateProfile((p) => ({ ...p, equippedSecondary: wid }))}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 3. OPERATORS, OUTFITS & EMOTES */}
          {activeTab === 'operators' && (
            <div className="space-y-5">
              <div className="flex items-center gap-1 p-1 bg-[#0B0E14] rounded-lg w-fit border border-white/10">
                {(['characters', 'outfits', 'emotes'] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setOperatorSubTab(sub)}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors ${
                      operatorSubTab === sub
                        ? 'bg-[#F58220] text-[#0B0E14]'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>

              {operatorSubTab === 'characters' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(Object.keys(CHARACTERS) as CharacterId[]).map((cid) => {
                    const ch = CHARACTERS[cid];
                    const eq = profile.equippedCharacter === cid;
                    return (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => onUpdateProfile((p) => ({ ...p, equippedCharacter: cid }))}
                        className={`p-4 rounded-lg border text-left transition-colors ${
                          eq
                            ? 'bg-[#1A2232] border-[#F58220]'
                            : 'bg-[#121824] border-white/10 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-display text-xl font-bold text-[#F4F2ED]">
                            {ch.name}
                          </span>
                          <span className="text-[11px] font-mono-num text-[#F58220]">
                            {ch.skillType} {ch.cooldown > 0 ? `· ${ch.cooldown}s CD` : ''}
                          </span>
                        </div>
                        <div className="text-xs text-[#D6D0C4] mt-0.5">
                          {ch.role} · {ch.origin}
                        </div>
                        <div className="mt-2.5 text-xs font-semibold text-[#F4F2ED]">
                          Ability: {ch.skillName}
                        </div>
                        <p className="mt-1 text-xs text-[#9CA3AF] leading-relaxed">
                          {ch.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {operatorSubTab === 'outfits' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(Object.keys(OUTFITS) as OutfitId[]).map((oid) => {
                    const out = OUTFITS[oid];
                    const unlocked = profile.unlockedOutfits.includes(oid);
                    const equipped = profile.equippedOutfit === oid;
                    const meetsRank = !out.minRankRp || profile.rp >= out.minRankRp;
                    const canAfford = profile.gold >= out.costGold && meetsRank;

                    return (
                      <div
                        key={oid}
                        className={`p-4 rounded-lg border flex flex-col justify-between ${
                          equipped
                            ? 'bg-[#1A2232] border-[#F58220]'
                            : 'bg-[#121824] border-white/10'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-xl font-bold text-[#F4F2ED]">
                              {out.name}
                            </span>
                            <div className="flex items-center gap-1">
                              <span
                                className="w-3.5 h-3.5 rounded-sm border border-white/20"
                                style={{ backgroundColor: `#${out.jacketColor.toString(16).padStart(6, '0')}` }}
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-sm border border-white/20"
                                style={{ backgroundColor: `#${out.accentColor.toString(16).padStart(6, '0')}` }}
                              />
                            </div>
                          </div>
                          <div className="text-[11px] text-[#9CA3AF] mt-0.5">
                            {out.tier} Tier
                            {out.minRankRp ? ` · Requires ${out.minRankRp} RP` : ''}
                          </div>
                          <p className="mt-2 text-xs text-[#D6D0C4] leading-relaxed">
                            {out.description}
                          </p>
                        </div>

                        <div className="mt-4">
                          <button
                            type="button"
                            onClick={() => handleUnlockOrEquipOutfit(oid)}
                            disabled={!unlocked && !canAfford}
                            className={`w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                              equipped
                                ? 'bg-[#F58220] text-[#0B0E14]'
                                : unlocked
                                  ? 'bg-[#1F293B] hover:bg-[#2A374E] text-[#F4F2ED]'
                                  : canAfford
                                    ? 'bg-amber-500 hover:bg-amber-400 text-[#0B0E14]'
                                    : 'bg-white/5 text-white/35 cursor-not-allowed'
                            }`}
                          >
                            {equipped ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Equipped</span>
                              </>
                            ) : unlocked ? (
                              <span>Equip Outfit</span>
                            ) : (
                              <>
                                <Lock className="w-3.5 h-3.5" />
                                <span>Unlock ({out.costGold} Gold)</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {operatorSubTab === 'emotes' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(Object.keys(EMOTES) as EmoteId[]).map((eid) => {
                    const em = EMOTES[eid];
                    const eq = profile.equippedEmote === eid;
                    return (
                      <div
                        key={eid}
                        className={`p-4 rounded-lg border flex flex-col justify-between ${
                          eq ? 'bg-[#1A2232] border-[#F58220]' : 'bg-[#121824] border-white/10'
                        }`}
                      >
                        <div>
                          <div className="font-display text-xl font-bold text-[#F4F2ED]">
                            {em.name}
                          </div>
                          <p className="mt-1 text-xs text-[#9CA3AF]">{em.description}</p>
                        </div>
                        <div className="mt-4 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onTriggerEmote(eid);
                              onClose();
                            }}
                            className="flex-1 py-1.5 px-3 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-medium text-[#F4F2ED]"
                          >
                            Preview 3D
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateProfile((p) => ({ ...p, equippedEmote: eid }))}
                            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold ${
                              eq
                                ? 'bg-[#F58220] text-[#0B0E14]'
                                : 'bg-[#1F293B] hover:bg-[#2A374E] text-[#F4F2ED]'
                            }`}
                          >
                            {eq ? 'Equipped (B)' : 'Equip'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 4. PROFILE, RANKS & REWARDS */}
          {activeTab === 'profile' && (
            <div className="space-y-6">
              {/* Identity & Level Progress */}
              <div className="p-4 rounded-lg bg-[#121824] border border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex-1">
                  <label className="block text-[11px] text-[#9CA3AF] mb-1">
                    Operator Callsign ({profile.uid})
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={callsignDraft}
                      onChange={(e) => setCallsignDraft(e.target.value)}
                      maxLength={16}
                      className="px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-white/15 text-sm font-semibold text-[#F4F2ED] focus:outline-none focus:border-[#F58220]"
                    />
                    <button
                      type="button"
                      onClick={handleSaveCallsign}
                      className="px-3.5 py-1.5 rounded-lg bg-[#F58220] text-[#0B0E14] text-xs font-bold"
                    >
                      Save
                    </button>
                  </div>
                </div>

                <div className="md:w-64">
                  <div className="flex justify-between text-xs mb-1 font-mono-num">
                    <span className="text-[#F4F2ED] font-semibold">Level {profile.level}</span>
                    <span className="text-[#9CA3AF]">
                      {profile.xp} / {xpForNextLevel(profile.level)} XP
                    </span>
                  </div>
                  <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#F58220]"
                      style={{
                        width: `${Math.min(100, (profile.xp / xpForNextLevel(profile.level)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Career Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <StatBox label="Matches Played" value={profile.matchesPlayed} />
                <StatBox label="BOOYAH Wins" value={profile.wins} accent="#F59E0B" />
                <StatBox label="Total Eliminations" value={profile.totalKills} />
                <StatBox label="Precision Headshots" value={profile.totalHeadshots} accent="#38BDF8" />
              </div>

              {/* Rank Ladder */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-[#D6D0C4]">
                    Competitive Rank Ladder
                  </h3>
                  <span className="font-mono-num text-xs" style={{ color: currentRank.accent }}>
                    Current: {currentRank.name} ({profile.rp} RP)
                    {nextRank ? ` · ${nextRank.minRp - profile.rp} RP to ${nextRank.name}` : ' · Max Tier'}
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {RANK_TIERS.map((tier) => {
                    const reached = profile.rp >= tier.minRp;
                    const isCurrent = currentRank.id === tier.id;
                    return (
                      <div
                        key={tier.id}
                        className={`p-2.5 rounded-lg border text-center ${
                          isCurrent
                            ? 'bg-[#1A2232] border-[#F58220]'
                            : reached
                              ? 'bg-[#121824] border-white/15'
                              : 'bg-[#0B0E14] border-white/8 opacity-55'
                        }`}
                      >
                        <div className="font-display font-bold text-sm" style={{ color: tier.accent }}>
                          {tier.name}
                        </div>
                        <div className="font-mono-num text-[10px] text-[#9CA3AF] mt-0.5">
                          {tier.minRp}+ RP
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Daily Combat Missions */}
              <div>
                <h3 className="text-sm font-semibold text-[#D6D0C4] mb-2">
                  Combat Missions & Gold Rewards
                </h3>
                <div className="space-y-2">
                  {profile.missions.map((m) => {
                    const ready = !m.claimed && m.current >= m.target;
                    return (
                      <div
                        key={m.id}
                        className="p-3 rounded-lg bg-[#121824] border border-white/10 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-xs font-semibold text-[#F4F2ED]">{m.title}</div>
                          <div className="mt-0.5 text-[11px] font-mono-num text-[#9CA3AF]">
                            Progress: {m.current}/{m.target} · Reward: +{m.rewardGold} Gold / +{m.rewardXp} XP
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!ready}
                          onClick={() => handleClaimMission(m.id)}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                            m.claimed
                              ? 'bg-white/5 text-emerald-400 cursor-default'
                              : ready
                                ? 'bg-[#F58220] hover:bg-[#ff9438] text-[#0B0E14]'
                                : 'bg-white/5 text-white/35 cursor-not-allowed'
                          }`}
                        >
                          {m.claimed ? 'Claimed' : ready ? 'Claim Reward' : 'In Progress'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 5. SETTINGS */}
          {activeTab === 'settings' && (
            <div className="space-y-4 max-w-xl">
              <div className="p-4 rounded-lg bg-[#121824] border border-white/10">
                <div className="flex justify-between text-xs font-semibold text-[#F4F2ED] mb-2">
                  <span>Aim Sensitivity</span>
                  <span className="font-mono-num text-[#F58220]">
                    {profile.settings.sensitivity.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.35}
                  max={2.0}
                  step={0.05}
                  value={profile.settings.sensitivity}
                  onChange={(e) =>
                    onUpdateProfile((p) => ({
                      ...p,
                      settings: { ...p.settings, sensitivity: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-[#F58220]"
                />
              </div>

              <ToggleRow
                label="Android Mobile Touch HUD"
                description="Show virtual thumbstick, touch look pad, and ergonomic mobile combat buttons."
                checked={profile.settings.mobileControls}
                onChange={(val) =>
                  onUpdateProfile((p) => ({
                    ...p,
                    settings: { ...p.settings, mobileControls: val },
                  }))
                }
              />

              <ToggleRow
                label="Auto-Pickup Loot"
                description="Automatically collect Medkits, Gloo Wall canisters, EP packs, and ammo on approach."
                checked={profile.settings.autoPickup}
                onChange={(val) =>
                  onUpdateProfile((p) => ({
                    ...p,
                    settings: { ...p.settings, autoPickup: val },
                  }))
                }
              />

              <ToggleRow
                label="Floating Damage Numbers"
                description="Display hit and headshot damage indicators above targets."
                checked={profile.settings.showDamageNumbers}
                onChange={(val) =>
                  onUpdateProfile((p) => ({
                    ...p,
                    settings: { ...p.settings, showDamageNumbers: val },
                  }))
                }
              />

              <div className="p-4 rounded-lg bg-[#121824] border border-white/10 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-[#F4F2ED]">Graphics Quality</div>
                  <div className="text-[11px] text-[#9CA3AF]">
                    Adjust pixel ratio and shadow rendering for smoother FPS on mobile devices.
                  </div>
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#0B0E14] rounded-lg border border-white/10">
                  {(['low', 'medium', 'high'] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() =>
                        onUpdateProfile((p) => ({
                          ...p,
                          settings: { ...p.settings, graphicsQuality: tier },
                        }))
                      }
                      className={`px-2.5 py-1 rounded text-xs font-semibold capitalize ${
                        profile.settings.graphicsQuality === tier
                          ? 'bg-[#F58220] text-[#0B0E14]'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {tier}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 6. UNITY C# ARCHITECTURE & ANDROID BLUEPRINT */}
          {activeTab === 'unity_docs' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {UNITY_BLUEPRINT_SECTIONS.map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setDocSectionId(sec.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      activeDoc.id === sec.id
                        ? 'bg-[#1A2232] border-[#F58220] text-[#F58220]'
                        : 'bg-[#121824] border-white/10 text-[#D6D0C4] hover:text-white'
                    }`}
                  >
                    {sec.title}
                  </button>
                ))}
              </div>

              <div className="rounded-lg bg-[#090C12] border border-white/12 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#F4F2ED]">{activeDoc.title}</div>
                    <div className="text-[11px] text-[#9CA3AF]">{activeDoc.subtitle}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(activeDoc.id, activeDoc.code)}
                    className="px-3 py-1.5 rounded-md bg-white/8 hover:bg-white/15 text-xs font-medium text-[#F4F2ED] flex items-center gap-1.5 shrink-0"
                  >
                    {copiedId === activeDoc.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 text-[12px] leading-relaxed font-mono text-[#D6D0C4] overflow-x-auto">
                  <code>{activeDoc.code}</code>
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const WeaponCard: React.FC<{
  weaponId: WeaponId;
  equipped: boolean;
  onEquip: () => void;
}> = ({ weaponId, equipped, onEquip }) => {
  const w = WEAPONS[weaponId];
  const dmgPct = Math.min(100, (w.damage * (w.pellets > 1 ? 4.5 : 1) / 135) * 100);
  const rofPct = Math.min(100, (w.fireRate / 14) * 100);
  const rngPct = Math.min(100, (w.range / 240) * 100);

  return (
    <button
      type="button"
      onClick={onEquip}
      className={`p-4 rounded-lg border text-left transition-colors ${
        equipped
          ? 'bg-[#1A2232] border-[#F58220]'
          : 'bg-[#121824] border-white/10 hover:border-white/25'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-xl font-bold text-[#F4F2ED]">{w.name}</span>
        <span className="text-[11px] font-mono-num text-[#F58220]">
          {equipped ? 'EQUIPPED' : w.category}
        </span>
      </div>
      <p className="mt-1 text-xs text-[#9CA3AF]">{w.description}</p>
      <div className="mt-3 space-y-1.5 text-[11px]">
        <StatBar label="Damage" pct={dmgPct} value={`${w.damage}${w.pellets > 1 ? `x${w.pellets}` : ''}`} />
        <StatBar label="Fire Rate" pct={rofPct} value={`${w.fireRate.toFixed(1)}/s`} />
        <StatBar label="Range" pct={rngPct} value={`${w.range}m`} />
      </div>
    </button>
  );
};

const StatBar: React.FC<{ label: string; pct: number; value: string }> = ({ label, pct, value }) => (
  <div className="flex items-center gap-2">
    <span className="w-16 text-[#9CA3AF]">{label}</span>
    <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
      <div className="h-full bg-[#F58220]" style={{ width: `${pct}%` }} />
    </div>
    <span className="w-12 text-right font-mono-num text-[#F4F2ED]">{value}</span>
  </div>
);

const StatBox: React.FC<{ label: string; value: number; accent?: string }> = ({
  label,
  value,
  accent,
}) => (
  <div className="p-3 rounded-lg bg-[#121824] border border-white/10">
    <div className="text-[11px] text-[#9CA3AF]">{label}</div>
    <div
      className="mt-1 font-mono-num text-2xl font-bold"
      style={{ color: accent || '#F4F2ED' }}
    >
      {value}
    </div>
  </div>
);

const ToggleRow: React.FC<{
  label: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}> = ({ label, description, checked, onChange }) => (
  <div className="p-4 rounded-lg bg-[#121824] border border-white/10 flex items-center justify-between gap-4">
    <div>
      <div className="text-xs font-semibold text-[#F4F2ED]">{label}</div>
      <div className="text-[11px] text-[#9CA3AF] mt-0.5">{description}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${
        checked ? 'bg-[#F58220]' : 'bg-white/15'
      }`}
    >
      <span
        className="block w-4 h-4 rounded-full bg-white transition-transform"
        style={{
          transform: checked ? 'translateX(24px)' : 'translateX(4px)',
        }}
      />
    </button>
  </div>
);
