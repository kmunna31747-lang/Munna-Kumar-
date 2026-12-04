import { createDefaultMissions } from './data';
import { MatchResult, PlayerProfile } from './types';

const STORAGE_KEY = 'mb_fire_india_profile_v1';

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

function generateUid(): string {
  const num = Math.floor(10000000 + Math.random() * 89999999);
  return `MBI-${num}`;
}

export function createDefaultProfile(): PlayerProfile {
  return {
    callsign: 'COMMANDER_IN',
    uid: generateUid(),
    level: 1,
    xp: 0,
    gold: 200,
    rp: 100,
    matchesPlayed: 0,
    wins: 0,
    totalKills: 0,
    totalHeadshots: 0,
    totalDamage: 0,
    totalGlooWalls: 0,
    bestPlacement: 16,
    selectedMode: 'battle_royale',
    selectedMap: 'jaipur_dunes',
    equippedCharacter: 'arjun',
    equippedOutfit: 'saffron_vanguard',
    equippedPrimary: 'ak47_bharat',
    equippedSecondary: 'deagle_vayu',
    equippedEmote: 'booyah',
    unlockedOutfits: ['saffron_vanguard', 'desert_maratha'],
    missions: createDefaultMissions(),
    settings: {
      sensitivity: 1.0,
      mobileControls: detectTouchDevice(),
      muted: false,
      autoPickup: true,
      showDamageNumbers: true,
      graphicsQuality: 'high',
    },
  };
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const defaults = createDefaultProfile();
    return {
      ...defaults,
      ...parsed,
      settings: {
        ...defaults.settings,
        ...(parsed.settings || {}),
      },
      missions:
        Array.isArray(parsed.missions) && parsed.missions.length > 0
          ? parsed.missions
          : defaults.missions,
      unlockedOutfits:
        Array.isArray(parsed.unlockedOutfits) && parsed.unlockedOutfits.length > 0
          ? parsed.unlockedOutfits
          : defaults.unlockedOutfits,
    };
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function xpForNextLevel(level: number): number {
  return 250 + (level - 1) * 140;
}

export function applyMatchResultToProfile(
  profile: PlayerProfile,
  result: MatchResult,
): PlayerProfile {
  let xp = profile.xp + result.xpEarned;
  let level = profile.level;
  while (xp >= xpForNextLevel(level)) {
    xp -= xpForNextLevel(level);
    level += 1;
  }

  const nextRp = Math.max(0, profile.rp + result.rpDelta);
  const nextBest =
    result.mode === 'battle_royale'
      ? Math.min(profile.bestPlacement, result.placement)
      : profile.bestPlacement;

  const updatedMissions = profile.missions.map((m) => {
    if (m.claimed) return m;
    let delta = 0;
    if (m.statKey === 'kills') delta = result.kills;
    if (m.statKey === 'glooWalls') delta = result.glooWallsUsed;
    if (m.statKey === 'damage') delta = Math.round(result.damage);
    if (m.statKey === 'headshots') delta = result.headshots;
    if (m.statKey === 'wins') delta = result.victory ? 1 : 0;
    return {
      ...m,
      current: Math.min(m.target, m.current + delta),
    };
  });

  const updated: PlayerProfile = {
    ...profile,
    level,
    xp,
    gold: profile.gold + result.goldEarned,
    rp: nextRp,
    matchesPlayed: profile.matchesPlayed + 1,
    wins: profile.wins + (result.victory ? 1 : 0),
    totalKills: profile.totalKills + result.kills,
    totalHeadshots: profile.totalHeadshots + result.headshots,
    totalDamage: profile.totalDamage + Math.round(result.damage),
    totalGlooWalls: profile.totalGlooWalls + result.glooWallsUsed,
    bestPlacement: nextBest,
    missions: updatedMissions,
  };

  saveProfile(updated);
  return updated;
}
