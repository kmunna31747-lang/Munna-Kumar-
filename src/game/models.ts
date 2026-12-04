import * as THREE from 'three';
import { CHARACTERS, MAPS, OUTFITS, WEAPONS } from './data';
import {
  createBuildingTexture,
  createContactShadowTexture,
  createCrateTexture,
  createGlooWallTexture,
  createTerrainTexture,
} from './textures';
import { CharacterId, EmoteId, MapId, OutfitId, WeaponId } from './types';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
  cx: number;
  cz: number;
  halfX: number;
  halfZ: number;
}

export interface WorldBuildResult {
  group: THREE.Group;
  colliders: ColliderBox[];
  coverPoints: THREE.Vector2[];
  raycastObstacles: THREE.Object3D[];
  groundHeightAt: (x: number, z: number) => number;
  disposables: Array<{ dispose: () => void }>;
}

export interface OperatorRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponMount: THREE.Group;
  muzzlePoint: THREE.Object3D;
  bodyHitMeshes: THREE.Mesh[];
  headHitMesh: THREE.Mesh;
  flashMaterials: THREE.MeshStandardMaterial[];
  baseColors: number[];
  weaponGroup: THREE.Group | null;
  hitFlashTimer: number;
  recoilOffset: number;
  emoteId: EmoteId | null;
  emoteTimer: number;
  emoteDuration: number;
  animTime: number;
}

let sharedContactShadowTex: THREE.CanvasTexture | null = null;

function getContactShadowTexture(): THREE.CanvasTexture {
  if (!sharedContactShadowTex) {
    sharedContactShadowTex = createContactShadowTexture();
  }
  return sharedContactShadowTex;
}

// Deterministic terrain heightfield per map (smooth playable hills + natural perimeter ridge/coast)
export function getTerrainHeightFunction(mapId: MapId): (x: number, z: number) => number {
  return (x: number, z: number) => {
    const r = Math.hypot(x, z);
    if (mapId === 'jaipur_dunes') {
      const centralFlat = THREE.MathUtils.smoothstep(r, 14, 42);
      const dunes =
        (Math.sin(x * 0.048) * Math.cos(z * 0.042) * 2.1 +
          Math.sin((x + z) * 0.025) * 1.4) *
        centralFlat;
      // Natural sandstone mesa cliffs outside playable area (r > 96)
      const rim = Math.max(0, (r - 92) * 0.42);
      const rimNoise = rim > 0 ? Math.sin(Math.atan2(z, x) * 9) * 2.2 : 0;
      return dunes + rim * rim * 0.06 + Math.max(0, rim * 0.6 + rimNoise * Math.min(1, rim / 4));
    }

    if (mapId === 'goa_coast') {
      // Island elevation that slopes naturally down into the Arabian Sea past r = 98
      const centralFlat = THREE.MathUtils.smoothstep(r, 12, 36);
      const hills =
        (Math.cos(x * 0.04) * Math.sin(z * 0.045) * 1.85 + Math.sin(x * 0.08 - z * 0.06) * 0.55) *
        centralFlat;
      const coastDrop = THREE.MathUtils.smoothstep(r, 82, 118) * -4.2;
      return 0.65 + hills + coastDrop;
    }

    // Ladakh Ridge: elevated mountain basin with steeper outer peaks
    const centralFlat = THREE.MathUtils.smoothstep(r, 16, 40);
    const ridges =
      (Math.sin(x * 0.055) * Math.sin(z * 0.05) * 2.6 + Math.cos((x - z) * 0.03) * 1.6) *
      centralFlat;
    const mountainWall = Math.max(0, r - 92);
    const crags =
      mountainWall > 0
        ? mountainWall * 0.55 + Math.abs(Math.sin(Math.atan2(z, x) * 11)) * Math.min(8, mountainWall * 0.35)
        : 0;
    return ridges + crags;
  };
}

// Composite 5-8 part weapon generator
export function createWeaponModel(weaponId: WeaponId): THREE.Group {
  const def = WEAPONS[weaponId];
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: def.colorPrimary,
    roughness: 0.42,
    metalness: 0.72,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: def.colorAccent,
    roughness: 0.55,
    metalness: 0.25,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x16191f,
    roughness: 0.28,
    metalness: 0.88,
  });

  if (weaponId === 'deagle_vayu') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.08, 0.34), bodyMat);
    slide.position.set(0, 0.04, 0.06);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 8), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, 0.25);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.15, 0.085), accentMat);
    grip.position.set(0, -0.05, -0.04);
    grip.rotation.x = 0.24;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.26), accentMat);
    rail.position.set(0, 0.085, 0.08);
    group.add(slide, barrel, grip, rail);
  } else if (weaponId === 'm1887_shakti') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.32), accentMat);
    stock.position.set(0, -0.02, -0.24);
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.26), bodyMat);
    receiver.position.set(0, 0.02, 0.02);
    const barrelTop = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.58, 8), darkMetal);
    barrelTop.rotation.x = Math.PI / 2;
    barrelTop.position.set(0, 0.055, 0.42);
    const barrelBot = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 8), darkMetal);
    barrelBot.rotation.x = Math.PI / 2;
    barrelBot.position.set(0, 0.015, 0.39);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.065, 0.22), accentMat);
    pump.position.set(0, 0.0, 0.32);
    group.add(stock, receiver, barrelTop, barrelBot, pump);
  } else if (weaponId === 'awm_himalayan') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.13, 0.36), bodyMat);
    stock.position.set(0, -0.01, -0.26);
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.46), bodyMat);
    chassis.position.set(0, 0.02, 0.1);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.68, 8), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, 0.62);
    const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, 0.09), accentMat);
    muzzleBrake.position.set(0, 0.045, 0.96);
    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.34, 10), darkMetal);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.135, 0.1);
    const scopeLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 0.02, 10),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, metalness: 0.85, emissive: 0x0c4a6e }),
    );
    scopeLens.rotation.x = Math.PI / 2;
    scopeLens.position.set(0, 0.135, 0.27);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.1), darkMetal);
    mag.position.set(0, -0.09, 0.08);
    group.add(stock, chassis, barrel, muzzleBrake, scopeTube, scopeLens, mag);
  } else if (weaponId === 'mp40_cobra') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.4), bodyMat);
    receiver.position.set(0, 0.03, 0.06);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.28, 8), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.035, 0.38);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.26, 0.055), accentMat);
    mag.position.set(0, -0.14, 0.18);
    mag.rotation.x = 0.08;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.13, 0.07), darkMetal);
    grip.position.set(0, -0.07, -0.08);
    grip.rotation.x = 0.22;
    const stockRail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.24), darkMetal);
    stockRail.position.set(0, 0.01, -0.22);
    group.add(receiver, barrel, mag, grip, stockRail);
  } else {
    // AK-47 Bharat
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.12, 0.3), accentMat);
    stock.position.set(0, -0.015, -0.26);
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.105, 0.34), bodyMat);
    receiver.position.set(0, 0.025, 0.04);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.085, 0.26), accentMat);
    handguard.position.set(0, 0.025, 0.33);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.36, 8), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, 0.6);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.23, 0.08), darkMetal);
    mag.position.set(0, -0.12, 0.14);
    mag.rotation.x = -0.24;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.12, 0.065), accentMat);
    grip.position.set(0, -0.075, -0.06);
    grip.rotation.x = 0.22;
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.04, 0.08), darkMetal);
    sight.position.set(0, 0.095, 0.04);
    group.add(stock, receiver, handguard, barrel, mag, grip, sight);
  }

  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
    }
  });
  return group;
}

// Composite 12-part articulated Operator model grounded at y = 0
export function createOperatorRig(
  characterId: CharacterId,
  outfitId: OutfitId,
  weaponId: WeaponId,
  teamIndicatorColor?: number,
): OperatorRig {
  const charDef = CHARACTERS[characterId];
  const outfit = OUTFITS[outfitId];

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const flashMaterials: THREE.MeshStandardMaterial[] = [];
  const baseColors: number[] = [];
  const trackMat = (mat: THREE.MeshStandardMaterial) => {
    flashMaterials.push(mat);
    baseColors.push(mat.color.getHex());
    return mat;
  };

  const jacketMat = trackMat(
    new THREE.MeshStandardMaterial({ color: outfit.jacketColor, roughness: 0.72, metalness: 0.08 }),
  );
  const vestMat = trackMat(
    new THREE.MeshStandardMaterial({ color: outfit.vestColor, roughness: 0.45, metalness: 0.45 }),
  );
  const pantsMat = trackMat(
    new THREE.MeshStandardMaterial({ color: outfit.pantsColor, roughness: 0.82, metalness: 0.05 }),
  );
  const helmetMat = trackMat(
    new THREE.MeshStandardMaterial({ color: outfit.helmetColor, roughness: 0.34, metalness: 0.62 }),
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: outfit.accentColor, roughness: 0.3, metalness: 0.72 }),
  );
  const visorMat = new THREE.MeshStandardMaterial({
    color: outfit.visorColor,
    roughness: 0.14,
    metalness: 0.88,
    emissive: outfit.visorColor,
    emissiveIntensity: 0.28,
  });
  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({ color: charDef.skinTone, roughness: 0.68, metalness: 0.04 }),
  );
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.6, metalness: 0.2 });

  const bodyHitMeshes: THREE.Mesh[] = [];

  // Legs (hip at y = 0.88)
  const makeLeg = (xOff: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOff, 0.88, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.42, 0.21), pantsMat);
    thigh.position.y = -0.21;
    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.07), vestMat);
    kneePad.position.set(0, -0.42, 0.1);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.18), pantsMat);
    shin.position.y = -0.58;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.27), bootMat);
    boot.position.set(0, -0.81, 0.04);
    legGroup.add(thigh, kneePad, shin, boot);
    bodyHitMeshes.push(thigh, shin);
    return legGroup;
  };

  const leftLeg = makeLeg(-0.14);
  const rightLeg = makeLeg(0.14);
  bodyPivot.add(leftLeg, rightLeg);

  // Torso (waist at y = 0.88)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.88, 0);
  bodyPivot.add(torsoGroup);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.27), bootMat);
  belt.position.y = 0.05;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.54, 0.27), jacketMat);
  chest.position.y = 0.34;
  const armorPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.31), vestMat);
  armorPlate.position.set(0, 0.36, 0.01);
  const chestTrim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.065, 0.33), accentMat);
  chestTrim.position.set(0, 0.44, 0.01);

  // Tactical Backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.18), vestMat);
  pack.position.set(0, 0.37, -0.21);
  const packAccent = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.19), accentMat);
  packAccent.position.set(0, 0.47, -0.22);

  torsoGroup.add(belt, chest, armorPlate, chestTrim, pack, packAccent);
  bodyHitMeshes.push(chest, armorPlate);

  // Head (neck at y = 0.64 inside torsoGroup -> world y ~ 1.52..1.84)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.65, 0);
  torsoGroup.add(headGroup);

  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.28, 0.27), skinMat);
  headMesh.position.y = 0.14;
  const helmetCrown = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.17, 0.31), helmetMat);
  helmetCrown.position.set(0, 0.23, -0.01);
  const helmetTrim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.32), accentMat);
  helmetTrim.position.set(0, 0.16, 0);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.085, 0.07), visorMat);
  visor.position.set(0, 0.16, 0.13);
  headGroup.add(headMesh, helmetCrown, helmetTrim, visor);

  // Dedicated slightly forgiving headshot sphere/box proxy for crisp gunplay feel
  const headHitMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 8, 8),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  headHitMesh.position.y = 0.16;
  headGroup.add(headHitMesh);

  // Arms
  const makeArm = (xOff: number) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(xOff, 0.56, 0);
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.15, 0.22), accentMat);
    pauldron.position.y = -0.03;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.3, 0.16), jacketMat);
    upper.position.y = -0.18;
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.27, 0.14), vestMat);
    forearm.position.set(0, -0.43, 0.04);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), skinMat);
    hand.position.set(0, -0.58, 0.07);
    armGroup.add(pauldron, upper, forearm, hand);
    bodyHitMeshes.push(upper, forearm);
    return armGroup;
  };

  const leftArm = makeArm(-0.32);
  const rightArm = makeArm(0.32);
  torsoGroup.add(leftArm, rightArm);

  // Weapon mount attached to rightArm
  const weaponMount = new THREE.Group();
  weaponMount.position.set(-0.04, -0.56, 0.16);
  rightArm.add(weaponMount);

  const weaponGroup = createWeaponModel(weaponId);
  weaponMount.add(weaponGroup);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.04, 0.78);
  weaponMount.add(muzzlePoint);

  // Optional floating team marker chevron for Clash Squad allies/enemies
  if (teamIndicatorColor !== undefined) {
    const marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14, 0),
      new THREE.MeshBasicMaterial({ color: teamIndicatorColor }),
    );
    marker.position.y = 0.62;
    headGroup.add(marker);
  }

  // Soft contact shadow directly under feet (offset y = 0.03 to prevent Z-fighting)
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj !== contactShadow && obj !== headHitMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return {
    root,
    bodyPivot,
    torsoGroup,
    headGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    weaponMount,
    muzzlePoint,
    bodyHitMeshes,
    headHitMesh,
    flashMaterials,
    baseColors,
    weaponGroup,
    hitFlashTimer: 0,
    recoilOffset: 0,
    emoteId: null,
    emoteTimer: 0,
    emoteDuration: 2.4,
    animTime: Math.random() * 10,
  };
}

export function swapOperatorWeapon(rig: OperatorRig, weaponId: WeaponId): void {
  if (rig.weaponGroup) {
    rig.weaponMount.remove(rig.weaponGroup);
    rig.weaponGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material.dispose();
      }
    });
  }
  const next = createWeaponModel(weaponId);
  rig.weaponGroup = next;
  rig.weaponMount.add(next);
}

export function updateOperatorAnim(
  rig: OperatorRig,
  dt: number,
  params: {
    speed: number;
    isCrouching: boolean;
    isGrounded: boolean;
    aimPitch: number;
    isAlive: boolean;
    isLobby?: boolean;
  },
): void {
  rig.animTime += dt;

  // Hit flash decay
  if (rig.hitFlashTimer > 0) {
    rig.hitFlashTimer = Math.max(0, rig.hitFlashTimer - dt);
    const active = rig.hitFlashTimer > 0;
    for (let i = 0; i < rig.flashMaterials.length; i++) {
      rig.flashMaterials[i].emissive.setHex(active ? 0xff4520 : 0x000000);
      rig.flashMaterials[i].emissiveIntensity = active ? 0.85 : 0;
    }
  }

  // Death collapse pose
  if (!params.isAlive) {
    rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, -Math.PI / 2, 8, dt);
    rig.bodyPivot.position.y = THREE.MathUtils.damp(rig.bodyPivot.position.y, 0.22, 8, dt);
    return;
  }

  rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, 0, 12, dt);
  rig.recoilOffset = THREE.MathUtils.damp(rig.recoilOffset, 0, 14, dt);

  // Active Emote playback
  if (rig.emoteId && rig.emoteTimer > 0) {
    rig.emoteTimer = Math.max(0, rig.emoteTimer - dt);
    const t = rig.emoteDuration - rig.emoteTimer;
    if (rig.emoteId === 'namaste') {
      rig.bodyPivot.position.y = 0;
      rig.torsoGroup.rotation.x = Math.sin(Math.min(1, t * 2.2) * Math.PI) * 0.28;
      rig.leftArm.rotation.set(-1.1, 0, -0.58);
      rig.rightArm.rotation.set(-1.1, 0, 0.58);
      rig.leftLeg.rotation.x = 0;
      rig.rightLeg.rotation.x = 0;
    } else if (rig.emoteId === 'booyah') {
      const bounce = Math.abs(Math.sin(t * 7.5));
      rig.bodyPivot.position.y = bounce * 0.34;
      rig.leftArm.rotation.set(-2.55 + Math.sin(t * 12) * 0.22, 0, -0.35);
      rig.rightArm.rotation.set(-2.55 - Math.sin(t * 12) * 0.22, 0, 0.35);
      rig.leftLeg.rotation.x = bounce * 0.35;
      rig.rightLeg.rotation.x = -bounce * 0.35;
    } else if (rig.emoteId === 'tactical_flex') {
      rig.bodyPivot.position.y = 0;
      rig.torsoGroup.rotation.y = Math.sin(t * 4) * 0.25;
      rig.leftArm.rotation.set(-1.35, 0.4, -0.75);
      rig.rightArm.rotation.set(-1.35, -0.4, 0.75);
    } else if (rig.emoteId === 'bhangra_spin') {
      const hop = Math.abs(Math.sin(t * 9.5));
      rig.bodyPivot.position.y = hop * 0.24;
      rig.bodyPivot.rotation.y = (t / rig.emoteDuration) * Math.PI * 2;
      rig.leftArm.rotation.set(-2.1 + Math.sin(t * 14) * 0.35, 0, -0.6);
      rig.rightArm.rotation.set(-2.1 - Math.sin(t * 14) * 0.35, 0, 0.6);
      rig.leftLeg.rotation.x = Math.sin(t * 10) * 0.45;
      rig.rightLeg.rotation.x = -Math.sin(t * 10) * 0.45;
    }

    if (rig.emoteTimer <= 0) {
      rig.emoteId = null;
      rig.bodyPivot.rotation.y = 0;
      rig.torsoGroup.rotation.set(0, 0, 0);
    }
    return;
  }

  // Standard locomotion & aiming animation
  const crouchDrop = params.isCrouching ? -0.32 : 0;
  const moveFactor = Math.min(1, params.speed / 6.5);
  const strideFreq = 10.5;
  const swing = Math.sin(rig.animTime * strideFreq) * 0.65 * moveFactor;
  const bob = Math.abs(Math.cos(rig.animTime * strideFreq)) * 0.07 * moveFactor;
  const breathe = Math.sin(rig.animTime * 2.2) * 0.015;

  rig.bodyPivot.position.y = THREE.MathUtils.damp(
    rig.bodyPivot.position.y,
    crouchDrop + (params.isGrounded ? bob : 0.08),
    14,
    dt,
  );
  rig.bodyPivot.rotation.y = THREE.MathUtils.damp(rig.bodyPivot.rotation.y, 0, 12, dt);
  rig.torsoGroup.rotation.y = THREE.MathUtils.damp(rig.torsoGroup.rotation.y, 0, 12, dt);
  rig.torsoGroup.rotation.x = THREE.MathUtils.damp(
    rig.torsoGroup.rotation.x,
    params.isCrouching ? 0.2 : moveFactor * 0.08,
    12,
    dt,
  );

  rig.leftLeg.rotation.x = params.isGrounded ? swing : 0.35;
  rig.rightLeg.rotation.x = params.isGrounded ? -swing : -0.25;

  // Arms holding weapon cleanly
  if (params.isLobby) {
    rig.rightArm.rotation.set(-0.92 + breathe, -0.15, 0.08);
    rig.leftArm.rotation.set(-0.88 - breathe, 0.45, -0.2);
    rig.headGroup.rotation.y = Math.sin(rig.animTime * 0.7) * 0.14;
    rig.headGroup.rotation.x = 0;
  } else {
    const pitchClamped = THREE.MathUtils.clamp(params.aimPitch, -0.65, 0.65);
    rig.rightArm.rotation.set(-1.38 + pitchClamped - rig.recoilOffset, -0.05, 0.05);
    rig.leftArm.rotation.set(-1.26 + pitchClamped - rig.recoilOffset * 0.7, 0.48, -0.22);
    rig.headGroup.rotation.x = pitchClamped * 0.55;
    rig.headGroup.rotation.y = 0;
  }
}

// Composite Gloo Wall shield mesh (curved multi-rib tactical composite barrier)
export function createGlooWallMesh(maxAniso: number): {
  group: THREE.Group;
  panelMat: THREE.MeshStandardMaterial;
  hitMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  const glooTex = createGlooWallTexture(maxAniso);

  const panelMat = new THREE.MeshStandardMaterial({
    map: glooTex,
    roughness: 0.25,
    metalness: 0.45,
    emissive: new THREE.Color(0x0ea5e9),
    emissiveIntensity: 0.22,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.8,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xf58220,
    roughness: 0.35,
    metalness: 0.6,
  });

  // 3-panel angled curved shield wall (width ~ 3.6m, height ~ 2.35m)
  const centerPanel = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.35, 0.26), panelMat);
  centerPanel.position.set(0, 1.175, 0);

  const leftWing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.2, 0.24), panelMat);
  leftWing.position.set(-1.32, 1.1, 0.26);
  leftWing.rotation.y = 0.42;

  const rightWing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.2, 0.24), panelMat);
  rightWing.position.set(1.32, 1.1, 0.26);
  rightWing.rotation.y = -0.42;

  // Heavy tactical base anchors + upper crest bar
  const baseBar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 0.45), frameMat);
  baseBar.position.set(0, 0.12, 0.08);
  const topCrest = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 0.32), accentMat);
  topCrest.position.set(0, 2.36, 0);

  // Invisible unified raycast hit slab
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(3.75, 2.45, 0.65),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitMesh.position.set(0, 1.22, 0.1);

  group.add(centerPanel, leftWing, rightWing, baseBar, topCrest, hitMesh);
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o !== hitMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return { group, panelMat, hitMesh };
}

export type LootKind = 'medkit' | 'gloo' | 'ammo' | 'ep_pack';

export function createLootPickupMesh(kind: LootKind): THREE.Group {
  const group = new THREE.Group();

  const colorMap: Record<LootKind, number> = {
    medkit: 0x22c55e,
    gloo: 0x38bdf8,
    ammo: 0xf59e0b,
    ep_pack: 0xe879f9,
  };
  const glowColor = colorMap[kind];

  // Ground beacon ring
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.62, 24),
    new THREE.MeshBasicMaterial({
      color: glowColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);

  const itemPivot = new THREE.Group();
  itemPivot.position.y = 0.55;
  itemPivot.name = 'spinPivot';
  group.add(itemPivot);

  if (kind === 'medkit') {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.38, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4, metalness: 0.1 }),
    );
    const crossV = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.24, 0.44),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x15803d, emissiveIntensity: 0.3 }),
    );
    const crossH = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.11, 0.44),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x15803d, emissiveIntensity: 0.3 }),
    );
    itemPivot.add(box, crossV, crossH);
  } else if (kind === 'gloo') {
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.19, 0.56, 10),
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        roughness: 0.25,
        metalness: 0.65,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
      }),
    );
    const capTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.1, 10),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 }),
    );
    capTop.position.y = 0.28;
    const capBot = capTop.clone();
    capBot.position.y = -0.28;
    itemPivot.add(core, capTop, capBot);
  } else if (kind === 'ammo') {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.32, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x4b5320, roughness: 0.65, metalness: 0.25 }),
    );
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.08, 0.38),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.5 }),
    );
    itemPivot.add(box, stripe);
  } else {
    const flask = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshStandardMaterial({
        color: 0xd946ef,
        roughness: 0.2,
        metalness: 0.7,
        emissive: 0xa21caf,
        emissiveIntensity: 0.45,
      }),
    );
    itemPivot.add(flask);
  }

  return group;
}

// Build complete 3D map world with heightfield terrain, Indian landmarks, instanced trees & rocks
export function createMapWorld(
  mapId: MapId,
  renderer: THREE.WebGLRenderer,
): WorldBuildResult {
  const mapDef = MAPS[mapId];
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const coverPoints: THREE.Vector2[] = [];
  const raycastObstacles: THREE.Object3D[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const groundHeightAt = getTerrainHeightFunction(mapId);

  // 1. Wide heightfield terrain extending well beyond playRadius (natural horizon fade)
  const terrainSize = 360;
  const terrainSegs = 96;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    posAttr.setY(i, groundHeightAt(vx, vz));
  }
  terrainGeo.computeVertexNormals();
  const terrainTex = createTerrainTexture(mapId, maxAniso);
  const terrainMat = new THREE.MeshStandardMaterial({
    map: terrainTex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  raycastObstacles.push(terrainMesh);
  disposables.push(terrainGeo, terrainTex, terrainMat);

  // Coastal water plane for Goa Coast
  if (mapDef.hasWater) {
    const waterGeo = new THREE.PlaneGeometry(520, 520);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x16809e,
      roughness: 0.18,
      metalness: 0.35,
      transparent: true,
      opacity: 0.9,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = mapDef.waterLevel;
    group.add(waterMesh);
    disposables.push(waterGeo, waterMat);
  }

  // Shared architectural materials
  const wallTex = createBuildingTexture(mapId, maxAniso);
  const crateTex = createCrateTexture(maxAniso);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.78, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: mapDef.architectureSecondary,
    roughness: 0.52,
    metalness: 0.32,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: mapId === 'jaipur_dunes' ? 0x995232 : mapId === 'goa_coast' ? 0x9b3c2c : 0x3b4552,
    roughness: 0.72,
    metalness: 0.18,
  });
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.8, metalness: 0.06 });
  const containerRedMat = new THREE.MeshStandardMaterial({ color: 0xa63429, roughness: 0.48, metalness: 0.55 });
  const containerBlueMat = new THREE.MeshStandardMaterial({ color: 0x25577a, roughness: 0.48, metalness: 0.55 });
  const sandbagMat = new THREE.MeshStandardMaterial({ color: 0x9c8866, roughness: 0.92, metalness: 0.02 });
  disposables.push(wallTex, crateTex, wallMat, trimMat, roofMat, crateMat, containerRedMat, containerBlueMat, sandbagMat);

  const registerBox = (cx: number, cz: number, w: number, h: number, d: number, yBase: number) => {
    colliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      topY: yBase + h,
      cx,
      cz,
      halfX: w / 2,
      halfZ: d / 2,
    });
    coverPoints.push(
      new THREE.Vector2(cx + w / 2 + 1.4, cz),
      new THREE.Vector2(cx - w / 2 - 1.4, cz),
      new THREE.Vector2(cx, cz + d / 2 + 1.4),
      new THREE.Vector2(cx, cz - d / 2 - 1.4),
    );
  };

  // 2. Central Helipad / Tactical Outpost Plinth (also serves as the Lobby Showcase stage!)
  const padY = groundHeightAt(0, 0);
  const padGeo = new THREE.CylinderGeometry(5.8, 6.4, 0.36, 8);
  const padMat = new THREE.MeshStandardMaterial({ color: 0x2a313b, roughness: 0.6, metalness: 0.4 });
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.set(0, padY + 0.14, 0);
  padMesh.receiveShadow = true;
  const padRing = new THREE.Mesh(
    new THREE.RingGeometry(4.2, 4.6, 8),
    new THREE.MeshBasicMaterial({ color: 0xf58220, side: THREE.DoubleSide }),
  );
  padRing.rotation.x = -Math.PI / 2;
  padRing.position.set(0, padY + 0.34, 0);
  group.add(padMesh, padRing);
  disposables.push(padGeo, padMat);

  // 3. Multi-part Indian Outpost Structures (Fort Pavilions, Watchtowers, Bunkers, Containers)
  const addPavilionBuilding = (x: number, z: number, w: number, h: number, d: number) => {
    const y = groundHeightAt(x, z);
    const bGroup = new THREE.Group();
    bGroup.position.set(x, y, z);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.45, d + 0.5), trimMat);
    plinth.position.y = 0.225;
    plinth.receiveShadow = true;

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.65, 0.42, d + 0.65), trimMat);
    cornice.position.y = h + 0.18;
    cornice.castShadow = true;

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.55, d - 0.2), roofMat);
    roof.position.y = h + 0.62;
    roof.castShadow = true;

    // Corner battlements / chhatri pillars
    const pillarGeo = new THREE.BoxGeometry(0.65, 1.1, 0.65);
    const px = w / 2 - 0.35;
    const pz = d / 2 - 0.35;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = new THREE.Mesh(pillarGeo, trimMat);
        p.position.set(sx * px, h + 0.9, sz * pz);
        p.castShadow = true;
        bGroup.add(p);
      }
    }

    bGroup.add(body, plinth, cornice, roof);
    group.add(bGroup);
    raycastObstacles.push(body, roof);
    registerBox(x, z, w, h + 1.2, d, y);
  };

  const addWatchtower = (x: number, z: number) => {
    const y = groundHeightAt(x, z);
    const tGroup = new THREE.Group();
    tGroup.position.set(x, y, z);

    const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 7.2, 4.2), wallMat);
    base.position.y = 3.6;
    base.castShadow = true;
    base.receiveShadow = true;

    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.45, 5.4), trimMat);
    deck.position.y = 7.35;
    deck.castShadow = true;

    const canopy = new THREE.Mesh(new THREE.ConeGeometry(3.8, 2.2, 4), roofMat);
    canopy.rotation.y = Math.PI / 4;
    canopy.position.y = 10.6;
    canopy.castShadow = true;

    const postGeo = new THREE.BoxGeometry(0.32, 2.4, 0.32);
    for (const sx of [-2.1, 2.1]) {
      for (const sz of [-2.1, 2.1]) {
        const post = new THREE.Mesh(postGeo, trimMat);
        post.position.set(sx, 8.7, sz);
        tGroup.add(post);
      }
    }

    tGroup.add(base, deck, canopy);
    group.add(tGroup);
    raycastObstacles.push(base, deck);
    registerBox(x, z, 4.4, 8.5, 4.4, y);
  };

  const addShippingContainer = (x: number, z: number, rotated: boolean, red: boolean) => {
    const y = groundHeightAt(x, z);
    const w = rotated ? 2.7 : 6.4;
    const d = rotated ? 6.4 : 2.7;
    const cGroup = new THREE.Group();
    cGroup.position.set(x, y, z);
    const mat = red ? containerRedMat : containerBlueMat;
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, 2.75, d), mat);
    box.position.y = 1.375;
    box.castShadow = true;
    box.receiveShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.16, d + 0.12), trimMat);
    trim.position.y = 2.72;
    cGroup.add(box, trim);
    group.add(cGroup);
    raycastObstacles.push(box);
    registerBox(x, z, w, 2.8, d, y);
  };

  const addCrateCluster = (x: number, z: number) => {
    const y = groundHeightAt(x, z);
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.7, 1.7), crateMat);
    c1.position.set(x, y + 0.85, z);
    c1.castShadow = true;
    c1.receiveShadow = true;
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), crateMat);
    c2.position.set(x + 1.55, y + 0.7, z + 0.25);
    c2.castShadow = true;
    c2.receiveShadow = true;
    const c3 = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.25, 1.25), crateMat);
    c3.position.set(x + 0.5, y + 2.25, z + 0.05);
    c3.castShadow = true;
    group.add(c1, c2, c3);
    raycastObstacles.push(c1, c2, c3);
    registerBox(x + 0.6, z + 0.1, 3.2, 2.4, 2.0, y);
  };

  const addSandbagBarricade = (x: number, z: number, rotated: boolean) => {
    const y = groundHeightAt(x, z);
    const w = rotated ? 0.95 : 4.2;
    const d = rotated ? 4.2 : 0.95;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 1.25, d), sandbagMat);
    wall.position.set(x, y + 0.625, z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.25, d * 0.92), trimMat);
    cap.position.set(x, y + 1.32, z);
    group.add(wall, cap);
    raycastObstacles.push(wall);
    registerBox(x, z, w, 1.4, d, y);
  };

  // Layout distinct compounds around the map (clear sightlines around center pad for Lobby!)
  const buildings: Array<[number, number, number, number, number]> = [
    [-26, -24, 9.5, 4.6, 7.5],
    [28, -22, 8.5, 4.8, 8.5],
    [-28, 26, 10.0, 4.4, 7.0],
    [26, 28, 9.0, 5.0, 7.8],
    [0, -48, 12.0, 5.2, 7.5],
    [0, 50, 11.0, 4.8, 7.2],
    [-54, 0, 8.5, 4.6, 10.5],
    [54, -4, 9.0, 4.8, 9.5],
  ];
  for (const [bx, bz, bw, bh, bd] of buildings) {
    addPavilionBuilding(bx, bz, bw, bh, bd);
  }

  // Watchtowers on strategic flanks
  addWatchtower(-42, -44);
  addWatchtower(44, -42);
  addWatchtower(-44, 44);
  addWatchtower(44, 46);

  // Mid-ring shipping containers & tactical cover
  addShippingContainer(-15, -6, true, true);
  addShippingContainer(16, 8, true, false);
  addShippingContainer(-8, 18, false, false);
  addShippingContainer(10, -18, false, true);
  addShippingContainer(-38, 10, false, true);
  addShippingContainer(38, -12, false, false);
  addShippingContainer(18, -42, true, false);
  addShippingContainer(-20, 42, true, true);

  // Crate clusters & low cover barricades
  const crateSpots: Array<[number, number]> = [
    [-12, -28],
    [14, 24],
    [-24, 8],
    [25, -8],
    [-6, -34],
    [8, 34],
    [-36, -24],
    [36, 22],
    [-16, 32],
    [22, -32],
  ];
  for (const [cx, cz] of crateSpots) {
    addCrateCluster(cx, cz);
  }

  const barricadeSpots: Array<[number, number, boolean]> = [
    [0, -13, false],
    [0, 14, false],
    [-13, 2, true],
    [13, -3, true],
    [-32, -10, true],
    [32, 12, true],
    [-12, -42, false],
    [14, 42, false],
  ];
  for (const [sx, sz, rot] of barricadeSpots) {
    addSandbagBarricade(sx, sz, rot);
  }

  // 4. InstancedMesh Foliage (Trees) & Boulders with per-instance scale & tint variation
  const treePositions: Array<{ x: number; z: number; s: number; rot: number }> = [];
  let seed = mapId === 'jaipur_dunes' ? 1337 : mapId === 'goa_coast' ? 4242 : 7788;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 85; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 20 + rand() * 72;
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    // Skip if overlapping any collider box
    const blocked = colliders.some(
      (c) => tx > c.minX - 2.6 && tx < c.maxX + 2.6 && tz > c.minZ - 2.6 && tz < c.maxZ + 2.6,
    );
    if (!blocked) {
      treePositions.push({ x: tx, z: tz, s: 0.85 + rand() * 0.35, rot: rand() * Math.PI * 2 });
    }
  }

  const treeCount = treePositions.length;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 4.4, 7);
  trunkGeo.translate(0, 2.2, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.92, metalness: 0.02 });
  const canopyGeo =
    mapDef.foliageType === 'pine'
      ? new THREE.ConeGeometry(2.1, 4.8, 7)
      : mapDef.foliageType === 'palm'
        ? new THREE.CylinderGeometry(2.6, 0.4, 1.3, 7)
        : new THREE.DodecahedronGeometry(2.15, 0);
  canopyGeo.translate(0, mapDef.foliageType === 'pine' ? 5.2 : 4.7, 0);
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.02,
  });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
  trunkInst.castShadow = true;
  canopyInst.castShadow = true;
  canopyInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const baseFoliageColor = new THREE.Color(mapDef.foliageColor);
  const tintColor = new THREE.Color();

  treePositions.forEach((tp, idx) => {
    const ty = groundHeightAt(tp.x, tp.z);
    dummy.position.set(tp.x, ty - 0.15, tp.z);
    dummy.rotation.set(0, tp.rot, 0);
    dummy.scale.set(tp.s, tp.s, tp.s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    canopyInst.setMatrixAt(idx, dummy.matrix);

    tintColor.copy(baseFoliageColor).offsetHSL((rand() - 0.5) * 0.04, 0, (rand() - 0.5) * 0.08);
    canopyInst.setColorAt(idx, tintColor);

    // Small trunk collider
    colliders.push({
      minX: tp.x - 0.55,
      maxX: tp.x + 0.55,
      minZ: tp.z - 0.55,
      maxZ: tp.z + 0.55,
      topY: ty + 4.0,
      cx: tp.x,
      cz: tp.z,
      halfX: 0.55,
      halfZ: 0.55,
    });
  });

  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  canopyInst.computeBoundingSphere();
  group.add(trunkInst, canopyInst);
  disposables.push(trunkGeo, trunkMat, canopyGeo, canopyMat);

  // Instanced Boulders / Rock Outcrops
  const rockCount = 55;
  const rockGeo = new THREE.DodecahedronGeometry(1.5, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.05 });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  const rockBase = new THREE.Color(
    mapId === 'jaipur_dunes' ? 0xa36843 : mapId === 'goa_coast' ? 0x707778 : 0x5c6670,
  );
  let rIdx = 0;
  for (let i = 0; i < 120 && rIdx < rockCount; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 22 + rand() * 76;
    const rx = Math.cos(angle) * dist;
    const rz = Math.sin(angle) * dist;
    const blocked = colliders.some(
      (c) => rx > c.minX - 2.2 && rx < c.maxX + 2.2 && rz > c.minZ - 2.2 && rz < c.maxZ + 2.2,
    );
    if (blocked) continue;
    const ry = groundHeightAt(rx, rz);
    const sx = 0.8 + rand() * 1.1;
    const sy = 0.6 + rand() * 0.9;
    const sz = 0.8 + rand() * 1.1;
    dummy.position.set(rx, ry + sy * 0.65, rz);
    dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(rIdx, dummy.matrix);
    tintColor.copy(rockBase).offsetHSL(0, 0, (rand() - 0.5) * 0.12);
    rockInst.setColorAt(rIdx, tintColor);
    if (sx > 1.15) {
      registerBox(rx, rz, sx * 2.1, sy * 2.0, sz * 2.1, ry);
    }
    rIdx++;
  }
  rockInst.count = rIdx;
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);
  disposables.push(rockGeo, rockMat);

  return {
    group,
    colliders,
    coverPoints,
    raycastObstacles,
    groundHeightAt,
    disposables,
  };
}
