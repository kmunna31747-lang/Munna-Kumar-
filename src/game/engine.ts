import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundFX } from './audio';
import {
  BOT_CALLSIGNS,
  CHARACTERS,
  EMOTES,
  MAPS,
  OUTFITS,
  PRIMARY_WEAPON_IDS,
  WEAPONS,
} from './data';
import {
  ColliderBox,
  createGlooWallMesh,
  createLootPickupMesh,
  createMapWorld,
  createOperatorRig,
  LootKind,
  OperatorRig,
  swapOperatorWeapon,
  updateOperatorAnim,
  WorldBuildResult,
} from './models';
import {
  CharacterId,
  DamagePopup,
  EmoteId,
  GameModeId,
  HudState,
  KillFeedItem,
  MapId,
  MatchResult,
  MinimapEntity,
  MinimapSnapshot,
  OutfitId,
  PlayerProfile,
  TouchControlState,
  WeaponId,
} from './types';

interface GlooWallEntity {
  id: number;
  group: THREE.Group;
  panelMat: THREE.MeshStandardMaterial;
  hitMesh: THREE.Mesh;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  yaw: number;
  collider: ColliderBox;
  spawnAnim: number;
}

interface LootEntity {
  id: number;
  kind: LootKind;
  mesh: THREE.Group;
  x: number;
  z: number;
  collected: boolean;
}

interface TracerEntity {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

interface ParticleEntity {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface GrenadeEntity {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  ownerName: string;
  ownerTeam: number;
}

interface Combatant {
  id: string;
  name: string;
  isPlayer: boolean;
  team: number; // 0 = player team, 1+ = enemy teams (in BR each bot has unique team id)
  rig: OperatorRig;
  characterId: CharacterId;
  outfitId: OutfitId;
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  ep: number;
  maxEp: number;
  alive: boolean;
  isGrounded: boolean;
  isCrouching: boolean;
  fireCooldown: number;
  glooWalls: number;
  medkits: number;
  kills: number;
  // AI fields
  aiState: 'patrol' | 'zone_run' | 'engage' | 'strafe';
  aiTargetPos: THREE.Vector2;
  aiThinkTimer: number;
  aiStrafeDir: number;
  aiBurstTimer: number;
  aiGlooCooldown: number;
  lastFiredTime: number;
  respawnTimer: number; // for training mode
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudState) => void;
  onMinimapUpdate: (snap: MinimapSnapshot) => void;
  onKillFeed: (item: KillFeedItem) => void;
  onDamagePopup: (popup: DamagePopup) => void;
  onMatchEnd: (result: MatchResult) => void;
  onPauseRequest: () => void;
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _lookAtPt = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class MBFireEngine {
  private container: HTMLDivElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private envTexture: THREE.Texture;
  private isSoftwareGl: boolean;

  private world: WorldBuildResult | null = null;
  private currentMapId: MapId = 'jaipur_dunes';
  private profile: PlayerProfile;

  // Engine mode
  private phase: 'lobby' | 'playing' | 'paused' | 'match_over' = 'lobby';
  private matchMode: GameModeId = 'battle_royale';

  // Lobby showcase state
  private lobbyHero: OperatorRig | null = null;
  private lobbyOrbitAngle = 0.25;
  private lobbyDragActive = false;
  private lobbyLastX = 0;

  // Active match state
  private combatants: Combatant[] = [];
  private player: Combatant | null = null;
  private glooWalls: GlooWallEntity[] = [];
  private loots: LootEntity[] = [];
  private tracers: TracerEntity[] = [];
  private particles: ParticleEntity[] = [];
  private grenades: GrenadeEntity[] = [];
  private safeZoneMesh: THREE.Mesh | null = null;
  private muzzleLight: THREE.PointLight;

  // Player weapons & combat state
  private weaponSlots: Array<{ weaponId: WeaponId; ammoInMag: number; reserveAmmo: number }> = [];
  private activeSlot: 0 | 1 = 0;
  private isReloading = false;
  private reloadTimer = 0;
  private reloadDuration = 1.6;
  private isHealing = false;
  private healTimer = 0;
  private readonly healDuration = 2.4;
  private grenadeCount = 2;
  private isScoped = false;
  private skillCooldown = 0;
  private skillActiveTimer = 0;
  private matchElapsed = 0;
  private damageDealt = 0;
  private headshots = 0;
  private glooWallsUsed = 0;
  private hitmarkerType: 'none' | 'body' | 'head' | 'kill' = 'none';
  private hitmarkerTimer = 0;
  private damageIndicatorAngle: number | null = null;
  private damageIndicatorAlpha = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private footstepTimer = 0;
  private pickupPrompt: string | null = null;

  // Safe zone state
  private zonePhase = 1;
  private zoneTimer = 28;
  private zoneShrinking = false;
  private zoneCenter = new THREE.Vector2(0, 0);
  private zoneRadius = 92;
  private nextZoneCenter = new THREE.Vector2(0, 0);
  private nextZoneRadius = 56;
  private zoneStartRadius = 92;
  private zoneShrinkDuration = 22;
  private zoneShrinkElapsed = 0;
  private zoneDamageTick = 0;

  // Clash Squad round state
  private csRound = 1;
  private csBlueScore = 0;
  private csRedScore = 0;
  private csRoundResetTimer = 0;
  private csBannerText: string | null = null;

  // Input state
  private keysHeld: Record<string, boolean> = {};
  private mouseDownLeft = false;
  private pointerLocked = false;
  private dragAimActive = false;
  private dragLastX = 0;
  private dragLastY = 0;
  private touchState: TouchControlState = { moveX: 0, moveY: 0, firing: false };

  // Loop & throttling
  private frameId = 0;
  private destroyed = false;
  private lastPerfTime = 0;
  private hudSyncAccum = 0;
  private minimapSyncAccum = 0;
  private nextEntityId = 1;
  private raycaster = new THREE.Raycaster();
  private sharedParticleGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);

  constructor(container: HTMLDivElement, initialProfile: PlayerProfile, callbacks: EngineCallbacks) {
    this.container = container;
    this.profile = initialProfile;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Mandatory studio environment map for crisp metallic reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.15, 360);

    // 3-Point Warm/Cool Outdoor Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0x9ec5e8, 0x8a5b36, 0.78);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe4b8, 2.3);
    this.sunLight.position.set(42, 68, 34);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 180;
    const d = 58;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x7ab8ff, 0.52);
    this.rimLight.position.set(-40, 28, -45);
    this.scene.add(this.rimLight);

    this.muzzleLight = new THREE.PointLight(0xffaa33, 0, 12, 2);
    this.scene.add(this.muzzleLight);

    // Build initial world + lobby hero
    this.loadMap(initialProfile.selectedMap);
    this.rebuildLobbyHero();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    soundFX.setMuted(initialProfile.settings.muted);
    this.lastPerfTime = performance.now();
    this.tick();
  }

  public updateProfile(next: PlayerProfile): void {
    const mapChanged = next.selectedMap !== this.currentMapId;
    const heroChanged =
      next.equippedCharacter !== this.profile.equippedCharacter ||
      next.equippedOutfit !== this.profile.equippedOutfit ||
      next.equippedPrimary !== this.profile.equippedPrimary;

    this.profile = next;
    soundFX.setMuted(next.settings.muted);

    if (!this.isSoftwareGl) {
      const q = next.settings.graphicsQuality;
      this.renderer.setPixelRatio(
        q === 'low' ? 1 : q === 'medium' ? Math.min(window.devicePixelRatio, 1.5) : Math.min(window.devicePixelRatio, 2),
      );
      this.renderer.shadowMap.enabled = q !== 'low';
      this.sunLight.castShadow = q !== 'low';
    }

    if (this.phase === 'lobby') {
      if (mapChanged) {
        this.loadMap(next.selectedMap);
        this.rebuildLobbyHero();
      } else if (heroChanged) {
        this.rebuildLobbyHero();
      }
    }
  }

  public triggerLobbyEmote(emoteId: EmoteId): void {
    if (this.phase !== 'lobby' || !this.lobbyHero) return;
    soundFX.unlock();
    soundFX.playPickup();
    this.lobbyHero.emoteId = emoteId;
    this.lobbyHero.emoteDuration = EMOTES[emoteId].duration;
    this.lobbyHero.emoteTimer = EMOTES[emoteId].duration;
  }

  public setTouchState(next: Partial<TouchControlState>): void {
    if (next.moveX !== undefined) this.touchState.moveX = next.moveX;
    if (next.moveY !== undefined) this.touchState.moveY = next.moveY;
    if (next.firing !== undefined) this.touchState.firing = next.firing;
  }

  public addTouchLookDelta(dx: number, dy: number): void {
    if (this.phase !== 'playing' || !this.player || !this.player.alive) return;
    const sens = 0.0042 * this.profile.settings.sensitivity * (this.isScoped ? 0.45 : 1);
    this.player.yaw -= dx * sens;
    this.player.pitch = THREE.MathUtils.clamp(this.player.pitch + dy * sens, -0.78, 0.72);
  }

  public triggerMobileAction(
    action: 'jump' | 'crouch' | 'reload' | 'gloo' | 'medkit' | 'scope' | 'skill' | 'grenade' | 'switch' | 'emote',
  ): void {
    if (this.phase !== 'playing' || !this.player || !this.player.alive) return;
    soundFX.unlock();
    if (action === 'jump') this.doPlayerJump();
    if (action === 'crouch') this.player.isCrouching = !this.player.isCrouching;
    if (action === 'reload') this.startReload();
    if (action === 'gloo') this.deployGlooForCombatant(this.player);
    if (action === 'medkit') this.startMedkit();
    if (action === 'scope') this.isScoped = !this.isScoped;
    if (action === 'skill') this.triggerCharacterSkill();
    if (action === 'grenade') this.throwGrenade();
    if (action === 'switch') this.switchWeaponSlot(this.activeSlot === 0 ? 1 : 0);
    if (action === 'emote') this.triggerMatchEmote();
  }

  public selectWeaponSlot(slot: 0 | 1): void {
    if (this.phase !== 'playing' || !this.player || !this.player.alive) return;
    this.switchWeaponSlot(slot);
  }

  public startMatch(): void {
    soundFX.unlock();
    this.clearMatchEntities();
    if (this.lobbyHero) {
      this.scene.remove(this.lobbyHero.root);
      this.lobbyHero = null;
    }

    if (this.currentMapId !== this.profile.selectedMap) {
      this.loadMap(this.profile.selectedMap);
    }

    this.matchMode = this.profile.selectedMode;
    this.phase = 'playing';
    this.matchElapsed = 0;
    this.damageDealt = 0;
    this.headshots = 0;
    this.glooWallsUsed = 0;
    this.isScoped = false;
    this.isReloading = false;
    this.isHealing = false;
    this.skillCooldown = 0;
    this.skillActiveTimer = 0;
    this.hitmarkerType = 'none';
    this.hitmarkerTimer = 0;
    this.damageIndicatorAlpha = 0;
    this.csRound = 1;
    this.csBlueScore = 0;
    this.csRedScore = 0;
    this.csBannerText = this.matchMode === 'clash_squad' ? 'ROUND 1 — FIGHT!' : null;
    this.csRoundResetTimer = this.matchMode === 'clash_squad' ? 1.8 : 0;

    this.setupSafeZone();
    this.spawnMatchCombatants();
    this.spawnMapLoot();

    // Request pointer lock on desktop if mobile controls are off
    if (!this.profile.settings.mobileControls) {
      this.requestPointerLockSafe();
    }
    this.pushHudState();
  }

  public pauseMatch(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.mouseDownLeft = false;
    this.touchState.firing = false;
    this.keysHeld = {};
    this.exitPointerLockSafe();
  }

  public resumeMatch(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    if (!this.profile.settings.mobileControls) {
      this.requestPointerLockSafe();
    }
  }

  public returnToLobby(): void {
    this.clearMatchEntities();
    this.exitPointerLockSafe();
    this.phase = 'lobby';
    this.keysHeld = {};
    this.mouseDownLeft = false;
    this.touchState = { moveX: 0, moveY: 0, firing: false };
    this.isScoped = false;
    if (this.currentMapId !== this.profile.selectedMap) {
      this.loadMap(this.profile.selectedMap);
    }
    this.rebuildLobbyHero();
  }

  private loadMap(mapId: MapId): void {
    if (this.world) {
      this.scene.remove(this.world.group);
      this.world.disposables.forEach((d) => d.dispose());
      this.world = null;
    }

    this.currentMapId = mapId;
    const def = MAPS[mapId];
    this.scene.background = new THREE.Color(def.skyColor);
    this.scene.fog = new THREE.FogExp2(def.fogColor, def.fogDensity);
    this.sunLight.color.setHex(def.sunColor);
    this.sunLight.intensity = def.sunIntensity;
    this.hemiLight.color.setHex(def.hemiSky);
    this.hemiLight.groundColor.setHex(def.hemiGround);

    this.world = createMapWorld(mapId, this.renderer);
    this.scene.add(this.world.group);
  }

  private rebuildLobbyHero(): void {
    if (this.lobbyHero) {
      this.scene.remove(this.lobbyHero.root);
      this.lobbyHero = null;
    }
    const rig = createOperatorRig(
      this.profile.equippedCharacter,
      this.profile.equippedOutfit,
      this.profile.equippedPrimary,
    );
    const py = this.world ? this.world.groundHeightAt(0, 0) + 0.32 : 0.32;
    rig.root.position.set(0, py, 0);
    rig.root.rotation.y = 0.2;
    this.scene.add(rig.root);
    this.lobbyHero = rig;
  }

  private clearMatchEntities(): void {
    for (const c of this.combatants) {
      this.scene.remove(c.rig.root);
    }
    this.combatants = [];
    this.player = null;

    for (const g of this.glooWalls) {
      this.scene.remove(g.group);
    }
    this.glooWalls = [];

    for (const l of this.loots) {
      this.scene.remove(l.mesh);
    }
    this.loots = [];

    for (const t of this.tracers) {
      this.scene.remove(t.line);
      t.line.geometry.dispose();
    }
    this.tracers = [];

    for (const p of this.particles) {
      this.scene.remove(p.mesh);
    }
    this.particles = [];

    for (const gr of this.grenades) {
      this.scene.remove(gr.mesh);
    }
    this.grenades = [];

    if (this.safeZoneMesh) {
      this.scene.remove(this.safeZoneMesh);
      this.safeZoneMesh.geometry.dispose();
      (this.safeZoneMesh.material as THREE.Material).dispose();
      this.safeZoneMesh = null;
    }
  }

  private setupSafeZone(): void {
    const startR = this.matchMode === 'clash_squad' ? 46 : 92;
    this.zonePhase = 1;
    this.zoneCenter.set(0, 0);
    this.zoneRadius = startR;
    this.zoneStartRadius = startR;
    this.nextZoneCenter.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
    this.nextZoneRadius = this.matchMode === 'clash_squad' ? 24 : 56;
    this.zoneTimer = this.matchMode === 'clash_squad' ? 20 : 28;
    this.zoneShrinking = false;
    this.zoneShrinkElapsed = 0;

    if (this.matchMode !== 'training') {
      const cylGeo = new THREE.CylinderGeometry(1, 1, 56, 48, 1, true);
      const cylMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.safeZoneMesh = new THREE.Mesh(cylGeo, cylMat);
      this.safeZoneMesh.position.set(this.zoneCenter.x, 22, this.zoneCenter.y);
      this.safeZoneMesh.scale.set(this.zoneRadius, 1, this.zoneRadius);
      this.scene.add(this.safeZoneMesh);
    }
  }

  private findSafeSpawnPoint(minDist: number, maxDist: number, angleMin = 0, angleMax = Math.PI * 2): THREE.Vector2 {
    const colliders = this.world?.colliders || [];
    for (let attempt = 0; attempt < 40; attempt++) {
      const a = angleMin + Math.random() * (angleMax - angleMin);
      const r = minDist + Math.random() * (maxDist - minDist);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const blocked = colliders.some(
        (c) => x > c.minX - 1.2 && x < c.maxX + 1.2 && z > c.minZ - 1.2 && z < c.maxZ + 1.2,
      );
      if (!blocked) return new THREE.Vector2(x, z);
    }
    return new THREE.Vector2(0, 8);
  }

  private spawnMatchCombatants(): void {
    const groundY = (x: number, z: number) => (this.world ? this.world.groundHeightAt(x, z) : 0);

    // Prepare player weapons
    const p1Def = WEAPONS[this.profile.equippedPrimary];
    const p2Def = WEAPONS[this.profile.equippedSecondary];
    this.weaponSlots = [
      { weaponId: p1Def.id, ammoInMag: p1Def.magSize, reserveAmmo: p1Def.reserveAmmo },
      { weaponId: p2Def.id, ammoInMag: p2Def.magSize, reserveAmmo: p2Def.reserveAmmo },
    ];
    this.activeSlot = 0;
    this.grenadeCount = this.matchMode === 'training' ? 9 : 2;

    // Player spawn position
    let pPos: THREE.Vector2;
    if (this.matchMode === 'clash_squad') {
      pPos = new THREE.Vector2(0, 30);
    } else if (this.matchMode === 'training') {
      pPos = new THREE.Vector2(0, 10);
    } else {
      pPos = this.findSafeSpawnPoint(18, 70);
    }

    const pRig = createOperatorRig(
      this.profile.equippedCharacter,
      this.profile.equippedOutfit,
      this.profile.equippedPrimary,
    );
    const py = groundY(pPos.x, pPos.y);
    pRig.root.position.set(pPos.x, py, pPos.y);
    this.scene.add(pRig.root);

    const playerCombatant: Combatant = {
      id: 'player',
      name: this.profile.callsign,
      isPlayer: true,
      team: 0,
      rig: pRig,
      characterId: this.profile.equippedCharacter,
      outfitId: this.profile.equippedOutfit,
      weaponId: this.profile.equippedPrimary,
      x: pPos.x,
      y: py,
      z: pPos.y,
      vy: 0,
      yaw: this.matchMode === 'clash_squad' ? Math.PI : Math.atan2(-pPos.x, -pPos.y),
      pitch: 0.05,
      hp: 200,
      maxHp: 200,
      ep: this.matchMode === 'clash_squad' ? 100 : 40,
      maxEp: 100,
      alive: true,
      isGrounded: true,
      isCrouching: false,
      fireCooldown: 0,
      glooWalls: this.matchMode === 'training' ? 99 : this.matchMode === 'clash_squad' ? 4 : 3,
      medkits: this.matchMode === 'training' ? 9 : 2,
      kills: 0,
      aiState: 'patrol',
      aiTargetPos: new THREE.Vector2(),
      aiThinkTimer: 0,
      aiStrafeDir: 1,
      aiBurstTimer: 0,
      aiGlooCooldown: 0,
      lastFiredTime: -10,
      respawnTimer: 0,
    };
    this.player = playerCombatant;
    this.combatants.push(playerCombatant);

    // Spawn AI bots
    const charIds = Object.keys(CHARACTERS) as CharacterId[];
    const outfitIds = Object.keys(OUTFITS) as OutfitId[];
    const namesPool = [...BOT_CALLSIGNS].sort(() => Math.random() - 0.5);

    const spawnBot = (idx: number, team: number, pos: THREE.Vector2, markerColor?: number) => {
      const charId = charIds[idx % charIds.length];
      const outfitId = outfitIds[(idx + 1) % outfitIds.length];
      const weaponId = PRIMARY_WEAPON_IDS[idx % PRIMARY_WEAPON_IDS.length];
      const rig = createOperatorRig(charId, outfitId, weaponId, markerColor);
      const by = groundY(pos.x, pos.y);
      rig.root.position.set(pos.x, by, pos.y);
      this.scene.add(rig.root);

      const bot: Combatant = {
        id: `bot_${idx}`,
        name: namesPool[idx % namesPool.length],
        isPlayer: false,
        team,
        rig,
        characterId: charId,
        outfitId,
        weaponId,
        x: pos.x,
        y: by,
        z: pos.y,
        vy: 0,
        yaw: Math.random() * Math.PI * 2,
        pitch: 0,
        hp: this.matchMode === 'training' ? 150 : 180,
        maxHp: this.matchMode === 'training' ? 150 : 180,
        ep: 20,
        maxEp: 100,
        alive: true,
        isGrounded: true,
        isCrouching: false,
        fireCooldown: 0.4 + Math.random() * 0.6,
        glooWalls: this.matchMode === 'training' ? 1 : 2,
        medkits: 1,
        kills: 0,
        aiState: 'patrol',
        aiTargetPos: this.findSafeSpawnPoint(10, 45),
        aiThinkTimer: Math.random() * 0.4,
        aiStrafeDir: Math.random() > 0.5 ? 1 : -1,
        aiBurstTimer: 0,
        aiGlooCooldown: 0,
        lastFiredTime: -10,
        respawnTimer: 0,
      };
      this.combatants.push(bot);
    };

    if (this.matchMode === 'clash_squad') {
      // 3 Blue AI squadmates near player + 4 Red AI enemies on opposite side
      const allyOffsets = [
        new THREE.Vector2(-5, 29),
        new THREE.Vector2(5, 29),
        new THREE.Vector2(0, 34),
      ];
      allyOffsets.forEach((pos, idx) => spawnBot(idx, 0, pos, 0x38bdf8));

      const enemyOffsets = [
        new THREE.Vector2(-6, -30),
        new THREE.Vector2(6, -30),
        new THREE.Vector2(-2, -34),
        new THREE.Vector2(3, -34),
      ];
      enemyOffsets.forEach((pos, idx) => spawnBot(idx + 3, 1, pos, 0xef4444));
    } else if (this.matchMode === 'training') {
      for (let i = 0; i < 5; i++) {
        const angle = -Math.PI * 0.8 + (i / 4) * Math.PI * 0.6;
        const pos = new THREE.Vector2(Math.cos(angle) * 26, Math.sin(angle) * 26 - 8);
        spawnBot(i, i + 1, pos, 0xf59e0b);
      }
    } else {
      // Battle Royale Solo: 15 autonomous AI bots
      for (let i = 0; i < 15; i++) {
        const pos = this.findSafeSpawnPoint(20, 82);
        // Ensure bots don't spawn directly on top of player
        if (Math.hypot(pos.x - pPos.x, pos.y - pPos.y) < 18) {
          pos.set(-pPos.x * 0.8, -pPos.y * 0.8);
        }
        spawnBot(i, i + 1, pos);
      }
    }
  }

  private spawnMapLoot(): void {
    const count = this.matchMode === 'battle_royale' ? 26 : this.matchMode === 'clash_squad' ? 10 : 8;
    const kinds: LootKind[] = ['medkit', 'gloo', 'ammo', 'ep_pack'];
    for (let i = 0; i < count; i++) {
      const pos = this.findSafeSpawnPoint(10, this.matchMode === 'clash_squad' ? 34 : 78);
      this.spawnLootAt(kinds[i % kinds.length], pos.x, pos.y);
    }
  }

  private spawnLootAt(kind: LootKind, x: number, z: number): void {
    const mesh = createLootPickupMesh(kind);
    const y = this.world ? this.world.groundHeightAt(x, z) : 0;
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.loots.push({
      id: this.nextEntityId++,
      kind,
      mesh,
      x,
      z,
      collected: false,
    });
  }

  // ---- Main Render & Simulation Tick ----

  private tick = (): void => {
    if (this.destroyed) return;
    const now = performance.now();
    const rawDt = (now - this.lastPerfTime) / 1000;
    this.lastPerfTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.phase === 'lobby') {
      this.updateLobby(dt);
    } else if (this.phase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        this.updatePlaying(dt);
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateLobby(dt: number): void {
    if (!this.lobbyDragActive) {
      this.lobbyOrbitAngle += dt * 0.16;
    }
    const padY = this.world ? this.world.groundHeightAt(0, 0) + 0.32 : 0.32;
    if (this.lobbyHero) {
      this.lobbyHero.root.position.y = padY;
      updateOperatorAnim(this.lobbyHero, dt, {
        speed: 0,
        isCrouching: false,
        isGrounded: true,
        aimPitch: 0,
        isAlive: true,
        isLobby: true,
      });
    }

    const radius = 4.65;
    const desiredX = Math.sin(this.lobbyOrbitAngle) * radius;
    const desiredZ = Math.cos(this.lobbyOrbitAngle) * radius;
    const desiredY = padY + 1.85 + Math.sin(this.lobbyOrbitAngle * 0.5) * 0.12;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredX, 6, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredY, 6, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredZ, 6, dt);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 48, 8, dt);
    this.camera.updateProjectionMatrix();
    _lookAtPt.set(0, padY + 1.12, 0);
    this.camera.lookAt(_lookAtPt);
  }

  private updatePlaying(dt: number): void {
    this.matchElapsed += dt;

    // Fade transient effects
    if (this.muzzleLight.intensity > 0) {
      this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 42);
    }
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
      if (this.hitmarkerTimer <= 0) this.hitmarkerType = 'none';
    }
    if (this.damageIndicatorAlpha > 0) {
      this.damageIndicatorAlpha = Math.max(0, this.damageIndicatorAlpha - dt * 1.4);
    }
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);
    }
    if (this.skillCooldown > 0) {
      this.skillCooldown = Math.max(0, this.skillCooldown - dt);
    }
    if (this.skillActiveTimer > 0) {
      this.skillActiveTimer = Math.max(0, this.skillActiveTimer - dt);
    }

    // Clash Squad banner countdown
    if (this.csRoundResetTimer > 0) {
      this.csRoundResetTimer = Math.max(0, this.csRoundResetTimer - dt);
      if (this.csRoundResetTimer <= 0) {
        this.csBannerText = null;
      }
    }

    this.updateSafeZone(dt);
    this.updatePlayer(dt);
    this.updateBots(dt);
    this.updateGlooWalls(dt);
    this.updateLoot(dt);
    this.updateGrenades(dt);
    this.updateTracersAndParticles(dt);
    this.updateCombatCamera(dt);

    // Throttled HUD & Minimap sync
    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.06) {
      this.hudSyncAccum = 0;
      this.pushHudState();
    }
    this.minimapSyncAccum += dt;
    if (this.minimapSyncAccum >= 0.1) {
      this.minimapSyncAccum = 0;
      this.pushMinimapState();
    }
  }

  private updateSafeZone(dt: number): void {
    if (this.matchMode === 'training') return;

    if (!this.zoneShrinking) {
      this.zoneTimer -= dt;
      if (this.zoneTimer <= 0) {
        this.zoneShrinking = true;
        this.zoneShrinkElapsed = 0;
        this.zoneStartRadius = this.zoneRadius;
        this.zoneShrinkDuration = this.matchMode === 'clash_squad' ? 16 : 20;
      }
    } else {
      this.zoneShrinkElapsed += dt;
      const t = Math.min(1, this.zoneShrinkElapsed / this.zoneShrinkDuration);
      this.zoneRadius = THREE.MathUtils.lerp(this.zoneStartRadius, this.nextZoneRadius, t);
      this.zoneCenter.lerp(this.nextZoneCenter, dt * 0.2);

      if (t >= 1) {
        this.zoneShrinking = false;
        this.zonePhase = Math.min(4, this.zonePhase + 1);
        this.zoneTimer = this.matchMode === 'clash_squad' ? 12 : 20;
        this.nextZoneRadius = Math.max(8, this.zoneRadius * 0.52);
        this.nextZoneCenter.set(
          this.zoneCenter.x + (Math.random() - 0.5) * this.zoneRadius * 0.35,
          this.zoneCenter.y + (Math.random() - 0.5) * this.zoneRadius * 0.35,
        );
      }
    }

    if (this.safeZoneMesh) {
      this.safeZoneMesh.position.set(this.zoneCenter.x, 22, this.zoneCenter.y);
      this.safeZoneMesh.scale.set(this.zoneRadius, 1, this.zoneRadius);
    }

    // Apply outside-zone damage every 1 second
    this.zoneDamageTick += dt;
    if (this.zoneDamageTick >= 1.0) {
      this.zoneDamageTick = 0;
      const dmg = 3 + this.zonePhase * 2.5;
      for (const c of this.combatants) {
        if (!c.alive) continue;
        const dist = Math.hypot(c.x - this.zoneCenter.x, c.z - this.zoneCenter.y);
        if (dist > this.zoneRadius) {
          this.applyDamage(c, dmg, false, 'Safe Zone', 'Zone Storm', null);
        }
      }
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    if (!p) return;

    if (!p.alive) {
      updateOperatorAnim(p.rig, dt, {
        speed: 0,
        isCrouching: false,
        isGrounded: true,
        aimPitch: 0,
        isAlive: false,
      });
      return;
    }

    // EP passive conversion to HP (authentic Free Fire / Indian BR mechanic!)
    if (p.ep > 0 && p.hp < p.maxHp) {
      const convert = Math.min(p.ep, 4 * dt, p.maxHp - p.hp);
      p.ep -= convert;
      p.hp += convert;
    }

    // Reload progress
    if (this.isReloading) {
      this.reloadTimer += dt;
      if (this.reloadTimer >= this.reloadDuration) {
        this.completeReload();
      }
    }

    // Medkit healing channel
    if (this.isHealing) {
      this.healTimer += dt;
      if (this.healTimer >= this.healDuration) {
        this.isHealing = false;
        this.healTimer = 0;
        p.hp = Math.min(p.maxHp, p.hp + 80);
        p.medkits = Math.max(0, p.medkits - 1);
        soundFX.playHealComplete();
      }
    }

    // Combine WASD + Mobile Virtual Joystick
    let moveForward = (this.keysHeld['KeyW'] || this.keysHeld['ArrowUp'] ? 1 : 0) -
      (this.keysHeld['KeyS'] || this.keysHeld['ArrowDown'] ? 1 : 0) +
      this.touchState.moveY;
    let moveRight = (this.keysHeld['KeyD'] || this.keysHeld['ArrowRight'] ? 1 : 0) -
      (this.keysHeld['KeyA'] || this.keysHeld['ArrowLeft'] ? 1 : 0) +
      this.touchState.moveX;

    const inputLen = Math.hypot(moveForward, moveRight);
    if (inputLen > 1) {
      moveForward /= inputLen;
      moveRight /= inputLen;
    }

    // Cancel emote if moving
    if (inputLen > 0.2 && p.rig.emoteId) {
      p.rig.emoteId = null;
      p.rig.emoteTimer = 0;
    }

    const arjunBonus = p.characterId === 'arjun' ? 1.12 : 1.0;
    const wantsSprint =
      (this.keysHeld['ShiftLeft'] || this.keysHeld['ShiftRight'] || this.touchState.moveY > 0.75) &&
      moveForward > 0.25 &&
      !p.isCrouching &&
      !this.isScoped &&
      !this.isHealing;

    let speed = 5.8 * arjunBonus;
    if (this.isHealing) speed = 2.4;
    else if (p.isCrouching) speed = 3.2;
    else if (this.isScoped) speed = 3.5;
    else if (wantsSprint) speed = 8.8 * arjunBonus;

    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);
    // Forward direction is (sin(yaw), cos(yaw)) in world XZ so character +Z faces aim
    const dx = (sinY * moveForward - cosY * moveRight) * speed * dt;
    const dz = (cosY * moveForward + sinY * moveRight) * speed * dt;

    this.moveCombatantWithCollision(p, dx, dz, dt);

    // Footstep synth
    const actualSpeed = inputLen * speed;
    if (actualSpeed > 1.5 && p.isGrounded) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        soundFX.playFootstep();
        this.footstepTimer = wantsSprint ? 0.3 : 0.44;
      }
    }

    // Firing
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    const wantsFire = this.mouseDownLeft || this.touchState.firing;
    if (wantsFire && p.fireCooldown <= 0 && !this.isReloading && !this.isHealing) {
      this.firePlayerWeapon();
    }

    p.rig.root.position.set(p.x, p.y, p.z);
    p.rig.root.rotation.y = p.yaw;
    updateOperatorAnim(p.rig, dt, {
      speed: actualSpeed,
      isCrouching: p.isCrouching,
      isGrounded: p.isGrounded,
      aimPitch: p.pitch,
      isAlive: p.alive,
    });

    // Keep directional shadow frustum centered near player for razor-sharp shadows
    if (!this.isSoftwareGl) {
      this.sunLight.position.set(p.x + 36, 62, p.z + 28);
      this.sunLight.target.position.set(p.x, p.y, p.z);
      this.sunLight.target.updateMatrixWorld();
    }
  }

  private moveCombatantWithCollision(c: Combatant, dx: number, dz: number, dt: number): void {
    const radius = 0.45;
    const playLimit = MAPS[this.currentMapId].playRadius - 2;

    let nx = c.x + dx;
    let nz = c.z + dz;

    // Resolve against world colliders and active Gloo Walls
    const checkList = this.world ? this.world.colliders : [];
    const resolveBox = (box: ColliderBox) => {
      if (c.y > box.topY - 0.15) return;
      const closestX = THREE.MathUtils.clamp(nx, box.minX, box.maxX);
      const closestZ = THREE.MathUtils.clamp(nz, box.minZ, box.maxZ);
      const distX = nx - closestX;
      const distZ = nz - closestZ;
      const distSq = distX * distX + distZ * distZ;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          nx += (distX / dist) * push;
          nz += (distZ / dist) * push;
        } else {
          // Inside box fallback: push along shallowest axis
          const penX = box.halfX - Math.abs(nx - box.cx);
          const penZ = box.halfZ - Math.abs(nz - box.cz);
          if (penX < penZ) nx = nx > box.cx ? box.maxX + radius : box.minX - radius;
          else nz = nz > box.cz ? box.maxZ + radius : box.minZ - radius;
        }
      }
    };

    for (let i = 0; i < checkList.length; i++) resolveBox(checkList[i]);
    for (let i = 0; i < this.glooWalls.length; i++) resolveBox(this.glooWalls[i].collider);

    // Clamp to natural outdoor perimeter radius
    const distFromOrigin = Math.hypot(nx, nz);
    if (distFromOrigin > playLimit) {
      const s = playLimit / distFromOrigin;
      nx *= s;
      nz *= s;
    }

    c.x = nx;
    c.z = nz;

    // Gravity & terrain height grounding
    const groundY = this.world ? this.world.groundHeightAt(c.x, c.z) : 0;
    c.vy -= 24 * dt;
    c.y += c.vy * dt;
    if (c.y <= groundY) {
      c.y = groundY;
      c.vy = 0;
      c.isGrounded = true;
    } else {
      c.isGrounded = false;
    }
  }

  private updateCombatCamera(dt: number): void {
    const p = this.player;
    if (!p) return;

    const activeWeapon = WEAPONS[this.weaponSlots[this.activeSlot].weaponId];
    const targetFov = this.isScoped
      ? activeWeapon.scopeFov
      : (this.keysHeld['ShiftLeft'] || this.touchState.moveY > 0.75) && !p.isCrouching
        ? 68
        : 60;

    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
    this.camera.updateProjectionMatrix();

    // Hide player body when zoomed into sniper optical scope for clean view
    p.rig.root.visible = !(this.isScoped && activeWeapon.isSniperScope);

    const eyeHeight = p.isCrouching ? 1.15 : 1.62;
    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);
    const rightX = -cosY;
    const rightZ = sinY;

    const shoulderOffset = this.isScoped ? (activeWeapon.isSniperScope ? 0 : 0.42) : 0.68;
    const camDist = this.isScoped ? (activeWeapon.isSniperScope ? 0.15 : 1.75) : 3.7;
    const camVert = this.isScoped ? 0.12 : 0.48;

    _camTarget.set(p.x + rightX * shoulderOffset, p.y + eyeHeight, p.z + rightZ * shoulderOffset);

    const pitchCos = Math.cos(p.pitch);
    const pitchSin = Math.sin(p.pitch);

    _camDesired.set(
      _camTarget.x - sinY * pitchCos * camDist,
      _camTarget.y + camVert - pitchSin * camDist * 0.75,
      _camTarget.z - cosY * pitchCos * camDist,
    );

    // Prevent camera from clipping below terrain
    const camGround = (this.world ? this.world.groundHeightAt(_camDesired.x, _camDesired.z) : 0) + 0.45;
    if (_camDesired.y < camGround) _camDesired.y = camGround;

    // Decaying camera shake
    if (this.shakeIntensity > 0.001) {
      _camDesired.x += (Math.random() - 0.5) * this.shakeIntensity;
      _camDesired.y += (Math.random() - 0.5) * this.shakeIntensity;
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesired.x, 18, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesired.y, 18, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesired.z, 18, dt);

    // Look ahead along aim ray
    _lookAtPt.set(
      _camTarget.x + sinY * pitchCos * 45,
      _camTarget.y + pitchSin * 45,
      _camTarget.z + cosY * pitchCos * 45,
    );
    this.camera.lookAt(_lookAtPt);
  }

  // ---- Combat & Ballistics ----

  private firePlayerWeapon(): void {
    const p = this.player;
    if (!p) return;
    const slot = this.weaponSlots[this.activeSlot];
    const def = WEAPONS[slot.weaponId];

    if (slot.ammoInMag <= 0) {
      this.startReload();
      return;
    }

    if (this.matchMode !== 'training') {
      slot.ammoInMag -= 1;
    }
    p.fireCooldown = 1 / def.fireRate;
    p.lastFiredTime = this.matchElapsed;
    p.rig.recoilOffset = Math.min(0.4, p.rig.recoilOffset + def.recoilKick * 3.5);
    p.pitch = THREE.MathUtils.clamp(p.pitch + def.recoilKick * (this.isScoped ? 0.55 : 0.9), -0.78, 0.72);
    this.shakeIntensity = Math.min(0.28, this.shakeIntensity + def.recoilKick * 2.2);

    soundFX.playGunshot(def.id, 1.0);

    // Muzzle flash light
    p.rig.muzzlePoint.getWorldPosition(_v1);
    this.muzzleLight.position.copy(_v1);
    this.muzzleLight.intensity = 4.5;

    // Raycast from camera center for crisp crosshair accuracy
    const spread = this.isScoped ? def.adsSpread : def.spread;
    for (let pel = 0; pel < def.pellets; pel++) {
      this.camera.getWorldPosition(_rayOrigin);
      this.camera.getWorldDirection(_rayDir);
      _rayDir.x += (Math.random() - 0.5) * spread * 2;
      _rayDir.y += (Math.random() - 0.5) * spread * 2;
      _rayDir.z += (Math.random() - 0.5) * spread * 2;
      _rayDir.normalize();

      this.performBallisticRay(p, _rayOrigin, _rayDir, _v1, def);
    }

    if (slot.ammoInMag === 0 && slot.reserveAmmo > 0) {
      this.startReload();
    }
  }

  private performBallisticRay(
    shooter: Combatant,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    muzzleWorld: THREE.Vector3,
    weapon: (typeof WEAPONS)[WeaponId],
  ): void {
    this.raycaster.set(origin, dir);
    this.raycaster.near = 0.6;
    this.raycaster.far = weapon.range;

    let closestDist = weapon.range;
    let hitPoint = _v2.copy(origin).addScaledVector(dir, weapon.range);
    let hitKind: 'none' | 'world' | 'gloo' | 'combatant' = 'none';
    let hitGloo: GlooWallEntity | null = null;
    let hitCombatant: Combatant | null = null;
    let isHeadshot = false;

    // 1. Check static world cover/terrain
    if (this.world && this.world.raycastObstacles.length > 0) {
      const worldHits = this.raycaster.intersectObjects(this.world.raycastObstacles, false);
      if (worldHits.length > 0 && worldHits[0].distance < closestDist) {
        closestDist = worldHits[0].distance;
        hitPoint.copy(worldHits[0].point);
        hitKind = 'world';
      }
    }

    // 2. Check Gloo Walls
    if (this.glooWalls.length > 0) {
      const glooMeshes = this.glooWalls.map((g) => g.hitMesh);
      const glooHits = this.raycaster.intersectObjects(glooMeshes, false);
      if (glooHits.length > 0 && glooHits[0].distance < closestDist) {
        closestDist = glooHits[0].distance;
        hitPoint.copy(glooHits[0].point);
        hitKind = 'gloo';
        hitGloo = this.glooWalls.find((g) => g.hitMesh === glooHits[0].object) || null;
      }
    }

    // 3. Check enemy combatants (headshot sphere + body meshes)
    for (const target of this.combatants) {
      if (!target.alive || target.id === shooter.id || target.team === shooter.team) continue;

      const headHits = this.raycaster.intersectObject(target.rig.headHitMesh, false);
      if (headHits.length > 0 && headHits[0].distance < closestDist) {
        closestDist = headHits[0].distance;
        hitPoint.copy(headHits[0].point);
        hitKind = 'combatant';
        hitCombatant = target;
        isHeadshot = true;
      }

      const bodyHits = this.raycaster.intersectObjects(target.rig.bodyHitMeshes, false);
      if (bodyHits.length > 0 && bodyHits[0].distance < closestDist) {
        closestDist = bodyHits[0].distance;
        hitPoint.copy(bodyHits[0].point);
        hitKind = 'combatant';
        hitCombatant = target;
        isHeadshot = false;
      }
    }

    // Spawn bullet tracer line
    this.spawnTracer(muzzleWorld, hitPoint, shooter.isPlayer ? 0xffd166 : 0xff7b54);

    if (hitKind === 'world') {
      this.spawnParticles(hitPoint, 4, 0xd4b483, 3.5);
    } else if (hitKind === 'gloo' && hitGloo) {
      this.spawnParticles(hitPoint, 6, 0x38bdf8, 4.5);
      this.damageGlooWall(hitGloo, weapon.damage * 1.15);
    } else if (hitKind === 'combatant' && hitCombatant) {
      let dmg = weapon.damage;
      if (isHeadshot) {
        const meeraBonus = shooter.characterId === 'meera' ? 1.18 : 1.0;
        dmg = Math.round(dmg * weapon.headshotMult * meeraBonus);
      }
      this.spawnParticles(hitPoint, isHeadshot ? 10 : 6, isHeadshot ? 0xf59e0b : 0xef4444, 5.2);
      this.applyDamage(hitCombatant, dmg, isHeadshot, shooter.name, weapon.name, shooter);
    }
  }

  private applyDamage(
    target: Combatant,
    amount: number,
    isHeadshot: boolean,
    attackerName: string,
    weaponName: string,
    attacker: Combatant | null,
  ): void {
    if (!target.alive) return;

    target.hp = Math.max(0, target.hp - amount);
    target.rig.hitFlashTimer = 0.11;
    const killed = target.hp <= 0;

    if (attacker && attacker.isPlayer) {
      this.damageDealt += amount;
      if (isHeadshot) this.headshots += 1;
      this.hitmarkerType = killed ? 'kill' : isHeadshot ? 'head' : 'body';
      this.hitmarkerTimer = killed ? 0.32 : 0.18;
      soundFX.playHitmarker(isHeadshot, killed);

      if (killed && isHeadshot) {
        this.hitstopTimer = 0.045; // Crisp 45ms impact freeze on headshot elimination
      }

      if (this.profile.settings.showDamageNumbers) {
        _projVec.set(target.x, target.y + (isHeadshot ? 2.0 : 1.35), target.z);
        _projVec.project(this.camera);
        if (_projVec.z < 1) {
          this.callbacks.onDamagePopup({
            id: this.nextEntityId++,
            x: ((_projVec.x + 1) / 2) * 100,
            y: ((-_projVec.y + 1) / 2) * 100,
            amount: Math.round(amount),
            isHeadshot,
            createdAt: performance.now(),
          });
        }
      }
    }

    // Directional hit indicator if player is hit
    if (target.isPlayer && attacker) {
      const worldAngle = Math.atan2(attacker.x - target.x, attacker.z - target.z);
      this.damageIndicatorAngle = worldAngle - target.yaw;
      this.damageIndicatorAlpha = 1.0;
      this.shakeIntensity = Math.min(0.24, this.shakeIntensity + 0.08);
    }

    if (killed) {
      target.alive = false;
      if (attacker) {
        attacker.kills += 1;
        if (attacker.characterId === 'arjun') {
          attacker.ep = Math.min(attacker.maxEp, attacker.ep + 20);
        }
      }

      this.callbacks.onKillFeed({
        id: this.nextEntityId++,
        killer: attackerName,
        victim: target.name,
        weapon: weaponName,
        isHeadshot,
        isPlayerInvolved: Boolean(target.isPlayer || attacker?.isPlayer),
        timestamp: performance.now(),
      });

      // Drop loot when a bot dies in BR
      if (!target.isPlayer && this.matchMode === 'battle_royale') {
        this.spawnLootAt(Math.random() > 0.5 ? 'gloo' : 'medkit', target.x, target.z);
      }

      if (this.matchMode === 'training' && !target.isPlayer) {
        target.respawnTimer = 3.2;
      }

      this.checkMatchConditions();
    }
  }

  private checkMatchConditions(): void {
    if (this.phase !== 'playing') return;

    if (this.matchMode === 'training') {
      if (this.player && !this.player.alive) {
        // Auto-revive player in Training Grounds
        this.player.alive = true;
        this.player.hp = 200;
        this.player.ep = 100;
        soundFX.playHealComplete();
      }
      return;
    }

    if (this.matchMode === 'clash_squad') {
      const blueAlive = this.combatants.filter((c) => c.team === 0 && c.alive).length;
      const redAlive = this.combatants.filter((c) => c.team === 1 && c.alive).length;
      if (blueAlive === 0 || redAlive === 0) {
        const blueWonRound = redAlive === 0;
        if (blueWonRound) this.csBlueScore += 1;
        else this.csRedScore += 1;

        if (this.csBlueScore >= 3 || this.csRedScore >= 3) {
          this.finishMatch(this.csBlueScore >= 3);
        } else {
          this.csRound += 1;
          this.csBannerText = blueWonRound
            ? `ROUND WON! (${this.csBlueScore} - ${this.csRedScore}) · STARTING ROUND ${this.csRound}`
            : `ROUND LOST (${this.csBlueScore} - ${this.csRedScore}) · STARTING ROUND ${this.csRound}`;
          this.csRoundResetTimer = 2.4;
          soundFX.playBooyahFanfare(blueWonRound);
          this.resetClashSquadRound();
        }
      }
      return;
    }

    // Battle Royale Solo
    const aliveList = this.combatants.filter((c) => c.alive);
    if (this.player && !this.player.alive) {
      this.finishMatch(false, aliveList.length + 1);
    } else if (aliveList.length === 1 && aliveList[0].isPlayer) {
      this.finishMatch(true, 1);
    }
  }

  private resetClashSquadRound(): void {
    // Clear Gloo Walls & reset positions/health
    for (const g of this.glooWalls) this.scene.remove(g.group);
    this.glooWalls = [];
    this.setupSafeZone();

    const groundY = (x: number, z: number) => (this.world ? this.world.groundHeightAt(x, z) : 0);
    const bluePos = [
      new THREE.Vector2(0, 30),
      new THREE.Vector2(-5, 29),
      new THREE.Vector2(5, 29),
      new THREE.Vector2(0, 34),
    ];
    const redPos = [
      new THREE.Vector2(-6, -30),
      new THREE.Vector2(6, -30),
      new THREE.Vector2(-2, -34),
      new THREE.Vector2(3, -34),
    ];

    let bi = 0;
    let ri = 0;
    for (const c of this.combatants) {
      c.alive = true;
      c.hp = c.maxHp;
      c.ep = c.isPlayer ? 100 : 30;
      c.glooWalls = c.isPlayer ? 4 : 2;
      c.medkits = c.isPlayer ? 2 : 1;
      const pos = c.team === 0 ? bluePos[bi++ % bluePos.length] : redPos[ri++ % redPos.length];
      c.x = pos.x;
      c.z = pos.y;
      c.y = groundY(c.x, c.z);
      c.yaw = c.team === 0 ? Math.PI : 0;
      c.rig.root.position.set(c.x, c.y, c.z);
    }

    this.weaponSlots.forEach((s) => {
      const d = WEAPONS[s.weaponId];
      s.ammoInMag = d.magSize;
      s.reserveAmmo = d.reserveAmmo;
    });
    this.isReloading = false;
    this.isHealing = false;
    this.isScoped = false;
  }

  private finishMatch(victory: boolean, placementOverride?: number): void {
    this.phase = 'match_over';
    this.mouseDownLeft = false;
    this.touchState.firing = false;
    this.keysHeld = {};
    this.exitPointerLockSafe();
    soundFX.playBooyahFanfare(victory);

    const p = this.player;
    const kills = p ? p.kills : 0;
    const totalCombatants = this.combatants.length;
    const placement = placementOverride ?? (victory ? 1 : 2);

    const xpEarned = Math.round(
      (victory ? 180 : 60) + kills * 35 + this.headshots * 20 + this.damageDealt * 0.12,
    );
    const goldEarned = Math.round((victory ? 160 : 45) + kills * 28 + this.headshots * 15);
    const rpDelta =
      this.matchMode === 'training'
        ? 0
        : victory
          ? 42 + kills * 6
          : placement <= 4
            ? 18 + kills * 5
            : Math.max(-18, -12 + kills * 5);

    this.callbacks.onMatchEnd({
      victory,
      mode: this.matchMode,
      mapName: MAPS[this.currentMapId].name,
      placement,
      totalCombatants,
      kills,
      headshots: this.headshots,
      damage: Math.round(this.damageDealt),
      glooWallsUsed: this.glooWallsUsed,
      survivalSeconds: Math.round(this.matchElapsed),
      xpEarned,
      goldEarned,
      rpDelta,
      csScoreText:
        this.matchMode === 'clash_squad' ? `${this.csBlueScore} - ${this.csRedScore}` : undefined,
    });
  }

  // ---- Gloo Wall, Grenades, Skills, Reload, Medkit ----

  private deployGlooForCombatant(c: Combatant): boolean {
    if (c.glooWalls <= 0) return false;
    const dist = 3.5;
    const gx = c.x + Math.sin(c.yaw) * dist;
    const gz = c.z + Math.cos(c.yaw) * dist;
    const gy = this.world ? this.world.groundHeightAt(gx, gz) : 0;

    const built = createGlooWallMesh(this.renderer.capabilities.getMaxAnisotropy());
    built.group.position.set(gx, gy, gz);
    built.group.rotation.y = c.yaw;
    built.group.scale.set(1, 0.08, 1);
    this.scene.add(built.group);

    const durabilityMult = c.characterId === 'vikram' ? 1.4 : 1.0;
    const maxHp = Math.round(320 * durabilityMult);

    // Oriented conservative bounding box for collision
    const absCos = Math.abs(Math.cos(c.yaw));
    const absSin = Math.abs(Math.sin(c.yaw));
    const halfX = Math.max(0.55, 1.75 * absCos + 0.35 * absSin);
    const halfZ = Math.max(0.55, 1.75 * absSin + 0.35 * absCos);

    this.glooWalls.push({
      id: this.nextEntityId++,
      group: built.group,
      panelMat: built.panelMat,
      hitMesh: built.hitMesh,
      hp: maxHp,
      maxHp,
      x: gx,
      z: gz,
      yaw: c.yaw,
      collider: {
        minX: gx - halfX,
        maxX: gx + halfX,
        minZ: gz - halfZ,
        maxZ: gz + halfZ,
        topY: gy + 2.45,
        cx: gx,
        cz: gz,
        halfX,
        halfZ,
      },
      spawnAnim: 0,
    });

    if (this.matchMode !== 'training' || !c.isPlayer) {
      c.glooWalls -= 1;
    }
    if (c.isPlayer) {
      this.glooWallsUsed += 1;
      soundFX.playGlooDeploy();
    }
    return true;
  }

  private damageGlooWall(wall: GlooWallEntity, dmg: number): void {
    wall.hp -= dmg;
    const ratio = Math.max(0, wall.hp / wall.maxHp);
    if (ratio < 0.45) {
      wall.panelMat.emissive.setHex(0xf97316);
      wall.panelMat.emissiveIntensity = 0.65;
    } else if (ratio < 0.75) {
      wall.panelMat.emissive.setHex(0x38bdf8);
      wall.panelMat.emissiveIntensity = 0.45;
    }
    if (wall.hp <= 0) {
      this.scene.remove(wall.group);
      this.glooWalls = this.glooWalls.filter((g) => g.id !== wall.id);
      _v3.set(wall.x, wall.collider.topY - 1.0, wall.z);
      this.spawnParticles(_v3, 18, 0x38bdf8, 7.5);
      soundFX.playGlooShatter();
    }
  }

  private updateGlooWalls(dt: number): void {
    for (const g of this.glooWalls) {
      if (g.spawnAnim < 1) {
        g.spawnAnim = Math.min(1, g.spawnAnim + dt * 7.5);
        const eased = 1 - Math.pow(1 - g.spawnAnim, 3);
        g.group.scale.set(1, Math.max(0.08, eased), 1);
      }
    }
  }

  private throwGrenade(): void {
    const p = this.player;
    if (!p || !p.alive || this.grenadeCount <= 0) return;
    if (this.matchMode !== 'training') this.grenadeCount -= 1;

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 10),
      new THREE.MeshStandardMaterial({
        color: 0x3f6212,
        roughness: 0.45,
        metalness: 0.5,
        emissive: 0xef4444,
        emissiveIntensity: 0.4,
      }),
    );
    const startPos = new THREE.Vector3(p.x, p.y + 1.55, p.z);
    mesh.position.copy(startPos);
    this.scene.add(mesh);

    const speed = 21;
    const vel = new THREE.Vector3(
      Math.sin(p.yaw) * Math.cos(p.pitch) * speed,
      Math.sin(p.pitch) * speed + 6.5,
      Math.cos(p.yaw) * Math.cos(p.pitch) * speed,
    );

    this.grenades.push({
      mesh,
      pos: startPos,
      vel,
      fuse: 2.1,
      ownerName: p.name,
      ownerTeam: p.team,
    });
    soundFX.playPickup();
  }

  private updateGrenades(dt: number): void {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vel.y -= 18 * dt;
      g.pos.addScaledVector(g.vel, dt);
      const gy = (this.world ? this.world.groundHeightAt(g.pos.x, g.pos.z) : 0) + 0.16;
      if (g.pos.y < gy) {
        g.pos.y = gy;
        g.vel.y *= -0.35;
        g.vel.x *= 0.65;
        g.vel.z *= 0.65;
      }
      g.mesh.position.copy(g.pos);

      if (g.fuse <= 0) {
        // Explode!
        soundFX.playExplosion();
        this.spawnParticles(g.pos, 24, 0xf97316, 10);
        this.shakeIntensity = Math.min(0.45, this.shakeIntensity + 0.25);

        for (const c of this.combatants) {
          if (!c.alive) continue;
          const dist = Math.hypot(c.x - g.pos.x, c.z - g.pos.z);
          if (dist < 9.5) {
            const dmg = Math.round((1 - dist / 9.5) * 145);
            if (dmg > 5) {
              this.applyDamage(
                c,
                dmg,
                false,
                g.ownerName,
                'Frag Grenade',
                g.ownerTeam === 0 ? this.player : null,
              );
            }
          }
        }

        // Also damage nearby Gloo Walls
        for (const w of [...this.glooWalls]) {
          const dist = Math.hypot(w.x - g.pos.x, w.z - g.pos.z);
          if (dist < 8.5) {
            this.damageGlooWall(w, 240);
          }
        }

        this.scene.remove(g.mesh);
        g.mesh.geometry.dispose();
        (g.mesh.material as THREE.Material).dispose();
        this.grenades.splice(i, 1);
      }
    }
  }

  private triggerCharacterSkill(): void {
    const p = this.player;
    if (!p || !p.alive) return;
    const charDef = CHARACTERS[p.characterId];
    if (charDef.skillType !== 'Active' || this.skillCooldown > 0) return;

    this.skillCooldown = charDef.cooldown;
    if (p.characterId === 'kavya') {
      this.skillActiveTimer = 5.0;
      p.hp = Math.min(p.maxHp, p.hp + 40);
      soundFX.playHealComplete();
    } else if (p.characterId === 'vikram') {
      this.skillActiveTimer = 4.0;
      p.glooWalls += 2;
      soundFX.playGlooDeploy();
    }
  }

  private triggerMatchEmote(): void {
    const p = this.player;
    if (!p || !p.alive) return;
    const emote = EMOTES[this.profile.equippedEmote];
    p.rig.emoteId = emote.id;
    p.rig.emoteDuration = emote.duration;
    p.rig.emoteTimer = emote.duration;
    soundFX.playPickup();
  }

  private doPlayerJump(): void {
    if (!this.player || !this.player.alive || !this.player.isGrounded) return;
    this.player.isCrouching = false;
    this.player.vy = 8.4;
    this.player.isGrounded = false;
  }

  private switchWeaponSlot(slotIdx: 0 | 1): void {
    if (!this.player || this.activeSlot === slotIdx) return;
    this.activeSlot = slotIdx;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.isScoped = false;
    const nextWeaponId = this.weaponSlots[slotIdx].weaponId;
    this.player.weaponId = nextWeaponId;
    swapOperatorWeapon(this.player.rig, nextWeaponId);
    soundFX.playPickup();
  }

  private startReload(): void {
    if (this.isReloading || !this.player) return;
    const slot = this.weaponSlots[this.activeSlot];
    const def = WEAPONS[slot.weaponId];
    if (slot.ammoInMag >= def.magSize || slot.reserveAmmo <= 0) return;
    this.isReloading = true;
    this.reloadTimer = 0;
    const meeraMult = this.player.characterId === 'meera' ? 0.78 : 1.0;
    this.reloadDuration = def.reloadTime * meeraMult;
    soundFX.playReload();
  }

  private completeReload(): void {
    const slot = this.weaponSlots[this.activeSlot];
    const def = WEAPONS[slot.weaponId];
    const needed = def.magSize - slot.ammoInMag;
    const load = Math.min(needed, slot.reserveAmmo);
    slot.ammoInMag += load;
    slot.reserveAmmo -= load;
    this.isReloading = false;
    this.reloadTimer = 0;
  }

  private startMedkit(): void {
    const p = this.player;
    if (!p || !p.alive || this.isHealing || p.medkits <= 0 || p.hp >= p.maxHp) return;
    this.isHealing = true;
    this.healTimer = 0;
    this.isScoped = false;
    soundFX.playPickup();
  }

  // ---- Autonomous AI Bot State Machine ----

  private updateBots(dt: number): void {
    for (const bot of this.combatants) {
      if (bot.isPlayer) continue;

      if (!bot.alive) {
        updateOperatorAnim(bot.rig, dt, {
          speed: 0,
          isCrouching: false,
          isGrounded: true,
          aimPitch: 0,
          isAlive: false,
        });
        if (this.matchMode === 'training' && bot.respawnTimer > 0) {
          bot.respawnTimer -= dt;
          if (bot.respawnTimer <= 0) {
            bot.alive = true;
            bot.hp = bot.maxHp;
            const pos = this.findSafeSpawnPoint(18, 42);
            bot.x = pos.x;
            bot.z = pos.y;
            bot.y = this.world ? this.world.groundHeightAt(bot.x, bot.z) : 0;
          }
        }
        continue;
      }

      bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);
      bot.aiGlooCooldown = Math.max(0, bot.aiGlooCooldown - dt);
      bot.aiThinkTimer -= dt;

      // Find nearest living hostile
      let nearestEnemy: Combatant | null = null;
      let nearestDist = 999;
      for (const other of this.combatants) {
        if (!other.alive || other.team === bot.team) continue;
        const d = Math.hypot(other.x - bot.x, other.z - bot.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearestEnemy = other;
        }
      }

      const distToZoneCenter = Math.hypot(bot.x - this.zoneCenter.x, bot.z - this.zoneCenter.y);
      const outsideSafe = this.matchMode !== 'training' && distToZoneCenter > this.zoneRadius - 5;

      // Deploy defensive Gloo Wall when injured under fire
      if (bot.hp < 85 && bot.glooWalls > 0 && bot.aiGlooCooldown <= 0 && nearestEnemy && nearestDist < 42) {
        bot.yaw = Math.atan2(nearestEnemy.x - bot.x, nearestEnemy.z - bot.z);
        this.deployGlooForCombatant(bot);
        bot.aiGlooCooldown = 9;
      }

      let moveSpeed = 0;
      let moveX = 0;
      let moveZ = 0;

      if (outsideSafe) {
        bot.aiState = 'zone_run';
        const angle = Math.atan2(this.zoneCenter.x - bot.x, this.zoneCenter.y - bot.z);
        bot.yaw = this.dampAngle(bot.yaw, angle, 7, dt);
        moveSpeed = 6.2;
        moveX = Math.sin(bot.yaw) * moveSpeed * dt;
        moveZ = Math.cos(bot.yaw) * moveSpeed * dt;
      } else if (nearestEnemy && nearestDist < (this.matchMode === 'clash_squad' ? 68 : 54)) {
        bot.aiState = 'engage';
        const targetYaw = Math.atan2(nearestEnemy.x - bot.x, nearestEnemy.z - bot.z);
        bot.yaw = this.dampAngle(bot.yaw, targetYaw, 9, dt);

        if (bot.aiThinkTimer <= 0) {
          bot.aiStrafeDir = Math.random() > 0.5 ? 1 : -1;
          bot.aiThinkTimer = 0.9 + Math.random() * 1.1;
        }

        // Approach or tactical strafe
        const strafeRightX = -Math.cos(bot.yaw) * bot.aiStrafeDir;
        const strafeRightZ = Math.sin(bot.yaw) * bot.aiStrafeDir;
        if (nearestDist > 26) {
          moveSpeed = 5.0;
          moveX = (Math.sin(bot.yaw) * 0.75 + strafeRightX * 0.4) * moveSpeed * dt;
          moveZ = (Math.cos(bot.yaw) * 0.75 + strafeRightZ * 0.4) * moveSpeed * dt;
        } else {
          moveSpeed = 3.6;
          moveX = strafeRightX * moveSpeed * dt;
          moveZ = strafeRightZ * moveSpeed * dt;
        }

        // Fire burst if weapon ready (Training bots fire sparingly so player can practice)
        const allowFire = this.matchMode !== 'training' || nearestDist < 24;
        if (allowFire && bot.fireCooldown <= 0) {
          this.fireBotWeapon(bot, nearestEnemy, nearestDist);
        }
      } else {
        bot.aiState = 'patrol';
        const distWaypoint = Math.hypot(bot.aiTargetPos.x - bot.x, bot.aiTargetPos.y - bot.z);
        if (distWaypoint < 4 || bot.aiThinkTimer <= 0) {
          bot.aiTargetPos = this.findSafeSpawnPoint(
            6,
            Math.max(12, Math.min(this.zoneRadius - 8, 65)),
          );
          bot.aiThinkTimer = 3.5 + Math.random() * 2.5;
        }
        const angle = Math.atan2(bot.aiTargetPos.x - bot.x, bot.aiTargetPos.y - bot.z);
        bot.yaw = this.dampAngle(bot.yaw, angle, 5, dt);
        moveSpeed = 4.6;
        moveX = Math.sin(bot.yaw) * moveSpeed * dt;
        moveZ = Math.cos(bot.yaw) * moveSpeed * dt;
      }

      this.moveCombatantWithCollision(bot, moveX, moveZ, dt);
      bot.rig.root.position.set(bot.x, bot.y, bot.z);
      bot.rig.root.rotation.y = bot.yaw;
      updateOperatorAnim(bot.rig, dt, {
        speed: moveSpeed,
        isCrouching: false,
        isGrounded: bot.isGrounded,
        aimPitch: 0,
        isAlive: true,
      });
    }
  }

  private fireBotWeapon(bot: Combatant, target: Combatant, dist: number): void {
    const def = WEAPONS[bot.weaponId];
    bot.fireCooldown = Math.max(0.28, (1 / def.fireRate) * (this.matchMode === 'training' ? 4.2 : 2.1));
    bot.lastFiredTime = this.matchElapsed;
    bot.rig.recoilOffset = 0.16;

    if (this.player) {
      const distToPlayer = Math.hypot(bot.x - this.player.x, bot.z - this.player.z);
      if (distToPlayer < 65) {
        soundFX.playGunshot(def.id, Math.max(0.08, 1 - distToPlayer / 70) * 0.55);
      }
    }

    bot.rig.muzzlePoint.getWorldPosition(_v1);
    _rayOrigin.set(bot.x, bot.y + 1.45, bot.z);
    const botSpread = this.matchMode === 'training' ? 0.13 : 0.068;
    _rayDir
      .set(
        target.x - bot.x + (Math.random() - 0.5) * dist * botSpread,
        target.y + 1.25 - (bot.y + 1.45) + (Math.random() - 0.5) * dist * botSpread * 0.7,
        target.z - bot.z + (Math.random() - 0.5) * dist * botSpread,
      )
      .normalize();

    // Scale down bot damage slightly vs player so gunfights feel tactical and fair
    const scaledWeapon = {
      ...def,
      damage: target.isPlayer ? Math.round(def.damage * 0.42) : Math.round(def.damage * 0.65),
      pellets: 1,
    };
    this.performBallisticRay(bot, _rayOrigin, _rayDir, _v1, scaledWeapon);
  }

  // ---- Loot & VFX ----

  private updateLoot(dt: number): void {
    const p = this.player;
    this.pickupPrompt = null;

    for (const l of this.loots) {
      if (l.collected) continue;
      const pivot = l.mesh.getObjectByName('spinPivot');
      if (pivot) {
        pivot.rotation.y += dt * 1.8;
        pivot.position.y = 0.55 + Math.sin(this.matchElapsed * 3 + l.id) * 0.08;
      }

      if (p && p.alive) {
        const d = Math.hypot(p.x - l.x, p.z - l.z);
        if (d < 2.2) {
          if (this.profile.settings.autoPickup || this.keysHeld['KeyF']) {
            l.collected = true;
            this.scene.remove(l.mesh);
            soundFX.playPickup();
            if (l.kind === 'medkit') p.medkits += 1;
            if (l.kind === 'gloo') p.glooWalls += 2;
            if (l.kind === 'ep_pack') p.ep = Math.min(p.maxEp, p.ep + 55);
            if (l.kind === 'ammo') {
              this.weaponSlots[0].reserveAmmo += WEAPONS[this.weaponSlots[0].weaponId].magSize;
              this.weaponSlots[1].reserveAmmo += WEAPONS[this.weaponSlots[1].weaponId].magSize;
            }
          } else {
            this.pickupPrompt = `Press F to pick up ${l.kind.toUpperCase()}`;
          }
        }
      }
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([start.clone(), end.clone()]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.075, maxLife: 0.075 });
  }

  private spawnParticles(origin: THREE.Vector3, count: number, colorHex: number, speed: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 90) break;
      const mesh = new THREE.Mesh(this.sharedParticleGeo, mat);
      mesh.position.copy(origin);
      const scale = 0.6 + Math.random() * 0.9;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * speed * 2,
        vy: Math.random() * speed * 1.1 + 1.5,
        vz: (Math.random() - 0.5) * speed * 2,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.55,
        gravity: 16,
      });
    }
  }

  private updateTracersAndParticles(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      (t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.life / t.maxLife);
      if (t.life <= 0) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.vy -= pt.gravity * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.rotation.x += dt * 7;
      pt.mesh.rotation.y += dt * 5;
      const s = Math.max(0.01, pt.life / pt.maxLife);
      pt.mesh.scale.setScalar(s);
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
      }
    }
  }

  private dampAngle(current: number, target: number, lambda: number, dt: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * (1 - Math.exp(-lambda * dt));
  }

  // ---- HUD & Minimap State Pushers ----

  private pushHudState(): void {
    const p = this.player;
    if (!p) return;
    const s0 = this.weaponSlots[0];
    const s1 = this.weaponSlots[1];
    const activeDef = WEAPONS[this.weaponSlots[this.activeSlot].weaponId];
    const charDef = CHARACTERS[p.characterId];
    const aliveCount = this.combatants.filter((c) => c.alive).length;
    const outsideZone =
      this.matchMode !== 'training' &&
      Math.hypot(p.x - this.zoneCenter.x, p.z - this.zoneCenter.y) > this.zoneRadius;

    const compassDeg = (((-p.yaw * 180) / Math.PI) % 360 + 360) % 360;

    this.callbacks.onHudUpdate({
      hp: Math.ceil(p.hp),
      maxHp: p.maxHp,
      ep: Math.floor(p.ep),
      maxEp: p.maxEp,
      aliveCount,
      totalCombatants: this.combatants.length,
      kills: p.kills,
      damageDealt: Math.round(this.damageDealt),
      headshots: this.headshots,
      glooWallsUsed: this.glooWallsUsed,
      activeSlot: this.activeSlot,
      weapons: [
        {
          weaponId: s0.weaponId,
          name: WEAPONS[s0.weaponId].name,
          ammoInMag: s0.ammoInMag,
          magSize: WEAPONS[s0.weaponId].magSize,
          reserveAmmo: s0.reserveAmmo,
        },
        {
          weaponId: s1.weaponId,
          name: WEAPONS[s1.weaponId].name,
          ammoInMag: s1.ammoInMag,
          magSize: WEAPONS[s1.weaponId].magSize,
          reserveAmmo: s1.reserveAmmo,
        },
      ],
      isReloading: this.isReloading,
      reloadProgress: this.isReloading ? Math.min(1, this.reloadTimer / this.reloadDuration) : 0,
      glooWalls: p.glooWalls,
      medkits: p.medkits,
      grenades: this.grenadeCount,
      isHealing: this.isHealing,
      healProgress: this.isHealing ? Math.min(1, this.healTimer / this.healDuration) : 0,
      isScoped: this.isScoped,
      isSniperScope: this.isScoped && activeDef.isSniperScope,
      isCrouching: p.isCrouching,
      isSprinting: Boolean(this.keysHeld['ShiftLeft'] || this.touchState.moveY > 0.75),
      crosshairSpread: this.isScoped ? 4 : 10 + p.rig.recoilOffset * 40,
      hitmarkerType: this.hitmarkerType,
      skillCooldown: Math.ceil(this.skillCooldown),
      skillMaxCooldown: charDef.cooldown,
      skillActiveTimer: this.skillActiveTimer,
      skillName: charDef.skillName,
      skillType: charDef.skillType,
      zonePhase: this.zonePhase,
      zoneTimer: Math.max(0, Math.ceil(this.zoneTimer)),
      zoneShrinking: this.zoneShrinking,
      outsideZone,
      compassDeg,
      damageIndicatorAngle: this.damageIndicatorAngle,
      damageIndicatorAlpha: this.damageIndicatorAlpha,
      pickupPrompt: this.pickupPrompt,
      pointerLocked: this.pointerLocked,
      mode: this.matchMode,
      csRound: this.csRound,
      csBlueScore: this.csBlueScore,
      csRedScore: this.csRedScore,
      csBannerText: this.csBannerText,
      activeEmoteName: p.rig.emoteId ? EMOTES[p.rig.emoteId].name : null,
    });
  }

  private pushMinimapState(): void {
    const p = this.player;
    if (!p) return;
    const radarPulse = p.characterId === 'kavya' && this.skillActiveTimer > 0;
    const entities: MinimapEntity[] = [];

    for (const c of this.combatants) {
      if (!c.alive || c.isPlayer) continue;
      if (c.team === p.team) {
        entities.push({ x: c.x, z: c.z, type: 'ally' });
      } else {
        const dist = Math.hypot(c.x - p.x, c.z - p.z);
        const recentlyFired = this.matchElapsed - c.lastFiredTime < 3.5;
        if (radarPulse || recentlyFired || dist < 24 || this.matchMode === 'training') {
          entities.push({ x: c.x, z: c.z, type: 'enemy' });
        }
      }
    }
    for (const g of this.glooWalls) {
      entities.push({ x: g.x, z: g.z, type: 'gloo' });
    }

    this.callbacks.onMinimapUpdate({
      worldRadius: MAPS[this.currentMapId].playRadius,
      playerX: p.x,
      playerZ: p.z,
      playerYaw: p.yaw,
      zoneX: this.zoneCenter.x,
      zoneZ: this.zoneCenter.y,
      zoneRadius: this.zoneRadius,
      nextZoneX: this.nextZoneCenter.x,
      nextZoneZ: this.nextZoneCenter.y,
      nextZoneRadius: this.nextZoneRadius,
      entities,
      radarPulseActive: radarPulse,
    });
  }

  // ---- Input & DOM Listeners ----

  private requestPointerLockSafe(): void {
    try {
      const el = this.renderer.domElement;
      if (el.requestPointerLock) {
        const maybePromise = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {});
        }
      }
    } catch {
      // Sandboxed iframes may block pointer lock; drag-aim fallback handles smoothly
    }
  }

  private exitPointerLockSafe(): void {
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    } catch {
      // Ignore
    }
  }

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (
      document.activeElement &&
      (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')
    ) {
      return;
    }

    if (e.code === 'Escape' && this.phase === 'playing') {
      e.preventDefault();
      this.pauseMatch();
      this.callbacks.onPauseRequest();
      return;
    }

    if (this.phase !== 'playing') return;

    const alreadyHeld = Boolean(this.keysHeld[e.code]);
    this.keysHeld[e.code] = true;

    if (!alreadyHeld) {
      if (e.code === 'Space') {
        e.preventDefault();
        this.doPlayerJump();
      } else if (e.code === 'KeyC') {
        if (this.player) this.player.isCrouching = !this.player.isCrouching;
      } else if (e.code === 'KeyR') {
        this.startReload();
      } else if (e.code === 'KeyG') {
        if (this.player && this.player.alive) this.deployGlooForCombatant(this.player);
      } else if (e.code === 'KeyH') {
        this.startMedkit();
      } else if (e.code === 'KeyE') {
        this.triggerCharacterSkill();
      } else if (e.code === 'KeyQ') {
        this.throwGrenade();
      } else if (e.code === 'KeyB') {
        this.triggerMatchEmote();
      } else if (e.code === 'Digit1') {
        this.switchWeaponSlot(0);
      } else if (e.code === 'Digit2') {
        this.switchWeaponSlot(1);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld[e.code] = false;
  };

  private onWindowBlur = (): void => {
    this.keysHeld = {};
    this.mouseDownLeft = false;
    this.dragAimActive = false;
    this.lobbyDragActive = false;
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
  };

  private onMouseDown = (e: MouseEvent): void => {
    soundFX.unlock();
    if (this.phase === 'lobby') {
      if (e.button === 0) {
        this.lobbyDragActive = true;
        this.lobbyLastX = e.clientX;
      }
      return;
    }
    if (this.phase !== 'playing' || this.profile.settings.mobileControls) return;

    if (e.button === 0) {
      if (!this.pointerLocked) {
        this.requestPointerLockSafe();
        this.dragAimActive = true;
        this.dragLastX = e.clientX;
        this.dragLastY = e.clientY;
      }
      this.mouseDownLeft = true;
    } else if (e.button === 2) {
      this.isScoped = !this.isScoped;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.lobbyDragActive = false;
      this.mouseDownLeft = false;
      this.dragAimActive = false;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase === 'lobby') {
      if (this.lobbyDragActive) {
        const dx = e.clientX - this.lobbyLastX;
        this.lobbyLastX = e.clientX;
        this.lobbyOrbitAngle -= dx * 0.008;
      }
      return;
    }
    if (this.phase !== 'playing' || !this.player || !this.player.alive) return;

    const sens = 0.0024 * this.profile.settings.sensitivity * (this.isScoped ? 0.45 : 1);
    if (this.pointerLocked) {
      this.player.yaw -= e.movementX * sens;
      this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - e.movementY * sens, -0.78, 0.72);
    } else if (this.dragAimActive) {
      const dx = e.clientX - this.dragLastX;
      const dy = e.clientY - this.dragLastY;
      this.dragLastX = e.clientX;
      this.dragLastY = e.clientY;
      this.player.yaw -= dx * sens * 1.4;
      this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - dy * sens * 1.4, -0.78, 0.72);
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') e.preventDefault();
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    dom.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);
  }

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    dom.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);

    this.clearMatchEntities();
    if (this.world) {
      this.scene.remove(this.world.group);
      this.world.disposables.forEach((d) => d.dispose());
    }
    this.envTexture.dispose();
    this.sharedParticleGeo.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
