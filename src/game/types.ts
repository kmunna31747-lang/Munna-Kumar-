export type GameModeId = 'battle_royale' | 'clash_squad' | 'training';

export type MapId = 'jaipur_dunes' | 'goa_coast' | 'ladakh_ridge';

export type WeaponId =
  | 'ak47_bharat'
  | 'mp40_cobra'
  | 'm1887_shakti'
  | 'awm_himalayan'
  | 'deagle_vayu';

export type CharacterId = 'arjun' | 'kavya' | 'vikram' | 'meera';

export type OutfitId =
  | 'saffron_vanguard'
  | 'desert_maratha'
  | 'royal_bengal'
  | 'himalayan_ghost'
  | 'chakra_legend';

export type EmoteId = 'namaste' | 'booyah' | 'tactical_flex' | 'bhangra_spin';

export type AppScreen = 'lobby' | 'playing' | 'paused' | 'match_over';

export type LobbyModalTab =
  | null
  | 'mode_map'
  | 'armory'
  | 'operators'
  | 'profile'
  | 'settings'
  | 'unity_docs';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  category: 'Assault Rifle' | 'SMG' | 'Shotgun' | 'Sniper' | 'Sidearm';
  slot: 'primary' | 'secondary';
  damage: number;
  headshotMult: number;
  fireRate: number; // shots per second
  magSize: number;
  reserveAmmo: number;
  reloadTime: number; // seconds
  spread: number; // radians
  adsSpread: number;
  range: number;
  pellets: number;
  scopeFov: number;
  isSniperScope: boolean;
  recoilKick: number;
  colorPrimary: number;
  colorAccent: number;
  description: string;
}

export interface CharacterDef {
  id: CharacterId;
  name: string;
  role: string;
  origin: string;
  skillName: string;
  skillType: 'Passive' | 'Active';
  cooldown: number; // seconds, 0 for passive
  description: string;
  skinTone: number;
  hairColor: number;
}

export interface OutfitDef {
  id: OutfitId;
  name: string;
  tier: 'Standard' | 'Tactical' | 'Elite' | 'Legendary';
  costGold: number;
  minRankRp?: number;
  vestColor: number;
  jacketColor: number;
  pantsColor: number;
  helmetColor: number;
  accentColor: number;
  visorColor: number;
  description: string;
}

export interface EmoteDef {
  id: EmoteId;
  name: string;
  duration: number;
  description: string;
}

export interface MapDef {
  id: MapId;
  name: string;
  region: string;
  terrainType: string;
  description: string;
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  groundBaseHex: string;
  groundAccentHex: string;
  waterLevel: number;
  hasWater: boolean;
  architecturePrimary: number;
  architectureSecondary: number;
  foliageType: 'palm' | 'acacia' | 'pine';
  foliageColor: number;
  playRadius: number;
}

export interface GameModeDef {
  id: GameModeId;
  name: string;
  shortLabel: string;
  subtitle: string;
  combatants: number;
  description: string;
  roundsToWin?: number;
}

export interface RankTier {
  id: string;
  name: string;
  minRp: number;
  color: string;
  accent: string;
}

export interface MissionProgress {
  id: string;
  title: string;
  target: number;
  current: number;
  rewardGold: number;
  rewardXp: number;
  claimed: boolean;
  statKey: 'kills' | 'glooWalls' | 'damage' | 'wins' | 'headshots';
}

export interface GameSettings {
  sensitivity: number; // 0.3 to 2.0
  mobileControls: boolean;
  muted: boolean;
  autoPickup: boolean;
  showDamageNumbers: boolean;
  graphicsQuality: 'low' | 'medium' | 'high';
}

export interface PlayerProfile {
  callsign: string;
  uid: string;
  level: number;
  xp: number;
  gold: number;
  rp: number;
  matchesPlayed: number;
  wins: number;
  totalKills: number;
  totalHeadshots: number;
  totalDamage: number;
  totalGlooWalls: number;
  bestPlacement: number;
  selectedMode: GameModeId;
  selectedMap: MapId;
  equippedCharacter: CharacterId;
  equippedOutfit: OutfitId;
  equippedPrimary: WeaponId;
  equippedSecondary: WeaponId;
  equippedEmote: EmoteId;
  unlockedOutfits: OutfitId[];
  missions: MissionProgress[];
  settings: GameSettings;
}

export interface KillFeedItem {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  isHeadshot: boolean;
  isPlayerInvolved: boolean;
  timestamp: number;
}

export interface DamagePopup {
  id: number;
  x: number; // screen %
  y: number; // screen %
  amount: number;
  isHeadshot: boolean;
  createdAt: number;
}

export interface HudWeaponSlot {
  weaponId: WeaponId;
  name: string;
  ammoInMag: number;
  magSize: number;
  reserveAmmo: number;
}

export interface HudState {
  hp: number;
  maxHp: number;
  ep: number;
  maxEp: number;
  aliveCount: number;
  totalCombatants: number;
  kills: number;
  damageDealt: number;
  headshots: number;
  glooWallsUsed: number;
  activeSlot: 0 | 1;
  weapons: [HudWeaponSlot, HudWeaponSlot];
  isReloading: boolean;
  reloadProgress: number;
  glooWalls: number;
  medkits: number;
  grenades: number;
  isHealing: boolean;
  healProgress: number;
  isScoped: boolean;
  isSniperScope: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  crosshairSpread: number;
  hitmarkerType: 'none' | 'body' | 'head' | 'kill';
  skillCooldown: number;
  skillMaxCooldown: number;
  skillActiveTimer: number;
  skillName: string;
  skillType: 'Passive' | 'Active';
  zonePhase: number;
  zoneTimer: number;
  zoneShrinking: boolean;
  outsideZone: boolean;
  compassDeg: number;
  damageIndicatorAngle: number | null; // radians relative to player forward
  damageIndicatorAlpha: number;
  pickupPrompt: string | null;
  pointerLocked: boolean;
  // Clash Squad specific
  mode: GameModeId;
  csRound: number;
  csBlueScore: number;
  csRedScore: number;
  csBannerText: string | null;
  activeEmoteName: string | null;
}

export interface MinimapEntity {
  x: number;
  z: number;
  type: 'player' | 'ally' | 'enemy' | 'gloo' | 'loot' | 'cover';
  yaw?: number;
}

export interface MinimapSnapshot {
  worldRadius: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  zoneX: number;
  zoneZ: number;
  zoneRadius: number;
  nextZoneX: number;
  nextZoneZ: number;
  nextZoneRadius: number;
  entities: MinimapEntity[];
  radarPulseActive: boolean;
}

export interface MatchResult {
  victory: boolean;
  mode: GameModeId;
  mapName: string;
  placement: number;
  totalCombatants: number;
  kills: number;
  headshots: number;
  damage: number;
  glooWallsUsed: number;
  survivalSeconds: number;
  xpEarned: number;
  goldEarned: number;
  rpDelta: number;
  csScoreText?: string;
}

export interface TouchControlState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (forward positive)
  firing: boolean;
}
