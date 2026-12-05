import * as THREE from 'three';
import { ENEMY_CLASSES, FIRE_RING, ZOMBIE_AI } from '../config.js';
import { createZombieMeshParts } from './characterMeshes.js';
import { mergeZombieParts } from './zombieMerge.js';
import { disposeObject3D } from '../utils/dispose.js';

// Tüm zombi varyant ve sınıf tanımları (3 ana taktik sınıf + vadi varyantları)
export const ZOMBIE_VARIANTS = [
  {
    id: 'crawler',
    classType: 'crawler',
    skin: 0x65a30d,
    shirt: 0x4d7c0f,
    pants: 0x365314,
    eye: 0xfef08a,
    speed: ENEMY_CLASSES.crawler.speed,
    scale: ENEMY_CLASSES.crawler.scale,
    hp: ENEMY_CLASSES.crawler.hp,
    accessory: 'hunch',
  },
  {
    id: 'howler',
    classType: 'howler',
    skin: 0x7dd3fc,
    shirt: 0x7e22ce,
    pants: 0x1e293b,
    eye: 0xf43f5e,
    speed: ENEMY_CLASSES.howler.speed,
    scale: ENEMY_CLASSES.howler.scale,
    hp: ENEMY_CLASSES.howler.hp,
    accessory: 'howler_throat',
  },
  {
    id: 'behemoth',
    classType: 'behemoth',
    skin: 0x991b1b,
    shirt: 0x450a0a,
    pants: 0x1f2937,
    eye: 0xfacc15,
    speed: ENEMY_CLASSES.behemoth.speed,
    scale: ENEMY_CLASSES.behemoth.scale,
    hp: ENEMY_CLASSES.behemoth.hp,
    accessory: 'behemoth_armor',
  },
  {
    id: 'casual',
    skin: 0x3ec858,
    shirt: 0x0ea5e9,
    pants: 0x475569,
    eye: 0xfacc15,
    speed: 4.5,
    scale: 1.0,
    hp: 1,
    accessory: 'hair',
  },
  {
    id: 'worker',
    skin: 0x49c964,
    shirt: 0xf97316,
    pants: 0x374151,
    eye: 0xffffff,
    speed: 4.2,
    scale: 1.04,
    hp: 1,
    accessory: 'hardhat',
  },
  {
    id: 'office',
    skin: 0x8be04e,
    shirt: 0xe2e8f0,
    pants: 0x334155,
    eye: 0xffffff,
    speed: 4.4,
    scale: 1.0,
    hp: 1,
    accessory: 'glasses_tie',
  },
  {
    id: 'runner',
    skin: 0x2ec4a0,
    shirt: 0xef4444,
    pants: 0x1e293b,
    eye: 0xfde047,
    speed: 6.4,
    scale: 0.94,
    hp: 1,
    accessory: 'cap',
  },
  {
    id: 'bruiser',
    skin: 0x52a866,
    shirt: 0xe11d48,
    pants: 0xf1f5f9,
    eye: 0xff6b6b,
    speed: 3.9,
    scale: 1.28,
    hp: 2,
    accessory: 'helmet',
  },
  {
    id: 'zombie_dog',
    classType: 'zombie_dog',
    skin: 0x4d7c3f,
    shirt: 0x2f3e28,
    pants: 0x1f2937,
    eye: 0xfacc15,
    speed: ENEMY_CLASSES.zombie_dog.speed,
    scale: ENEMY_CLASSES.zombie_dog.scale,
    hp: ENEMY_CLASSES.zombie_dog.hp,
    accessory: 'zombie_dog',
  },
  {
    id: 'pyro',
    classType: 'pyro',
    skin: 0x7c2d12,
    shirt: 0x9a3412,
    pants: 0x1c1917,
    eye: 0xfef08a,
    speed: ENEMY_CLASSES.pyro.speed,
    scale: ENEMY_CLASSES.pyro.scale,
    hp: ENEMY_CLASSES.pyro.hp,
    accessory: 'pyro_flame',
  },
  {
    // Sıçrayan: araca/oyuncuya atlar, kaputa yapışır; direksiyonu sert kırarak silkelenir
    id: 'leaper',
    classType: 'leaper',
    skin: 0x8a8f9e,
    shirt: 0x1f2328,
    pants: 0x26292e,
    eye: 0x5ef2ff,
    speed: 5.6,
    scale: 0.98,
    hp: 1,
    accessory: 'leaper',
  },
  {
    // Zırhlı: çevik kuvvet kalkanı önden darbeyi karşılar; yandan/arkadan, nitroyla ya da çok hızlı vur
    id: 'riot',
    classType: 'riot',
    skin: 0x7a8a6a,
    shirt: 0x1f2a3a,
    pants: 0x111827,
    eye: 0xfacc15,
    speed: 3.7,
    scale: 1.12,
    hp: 2,
    accessory: 'riot',
  },
];

export const STAND_PIVOT_Y = 0.9;
export const LYING_PIVOT_Y = 0.28;

function buildZombieMeshParts(variant) {
  // Oyun içi zombiler: aynı eklemle hareket eden parçalar tek çizim çağrısında birleştirilir
  return mergeZombieParts(createZombieMeshParts(variant, STAND_PIVOT_Y));
}

/**
 * Ortak Temel Düşman Sınıfı (BaseZombie)
 *
 * Crawler, Howler, Behemoth ve standart vadi zombileri bu temel sınıftan türetilir.
 * Paylaşılan algılama (LoS + ses), ateş çemberi engeli, sersemleme/sendeleme,
 * şişe dikkat dağıtma ve dönüş hızı mantığını yönetir; alt sınıflar davranış ve pozu özelleştirir.
 */
export class BaseZombie {
  constructor({ variant, x, z, isHordePack = false, phase = 0, yaw = Math.PI }) {
    this.variant = variant;
    this.type = variant.id;
    this.classType = variant.classType || variant.id;
    this.parts = buildZombieMeshParts(variant);
    this.mesh = this.parts.group;
    this.isHordePack = isHordePack;

    this.pos = new THREE.Vector3(x, 0, z);
    this.homeX = x;
    this.homeZ = z;
    this.yaw = yaw;
    this.phase = phase;

    this.radius = 0.48 * this.getDisplayScale();
    this.hp = this.getMaxHp();
    this.maxHp = this.hp;

    // Durumlar: idle | chase | search | howl | investigate | wait_fire | stagger | stunned | ko | dead
    this.state = 'idle';

    // İz kaybetme & arama: oyuncuyu son algıladığı nokta
    this.lastKnownX = x;
    this.lastKnownZ = z;
    this.loseTimer = 0; // Algı kesileli kaç sn oldu (chase içinde)
    this.searchTimer = 0; // Son görülen noktada kalan bakınma süresi
    this.searchArrived = false;
    this.vel = new THREE.Vector3();
    this.airY = 0;
    this.landed = false;
    this.koFallDir = -1;
    this.koRestTimer = 0;
    this.timer = 0;
    this.respawnCooldown = 0;
    this.attackCooldown = 0;
    this.hitGrace = 0;
    this.hitFlashTimer = 0;
    this.tauntTimer = 0;
    this.alertTimer = 0;
    this.investigatePos = new THREE.Vector3();
    this.investigateTimer = 0;
    this.investigateHoldTimer = 0;
    this.waitFireTimer = 0;
    this.fireIgnoreTimer = 0;
    this.canSeeTarget = false;
  }

  _classConfig() {
    return ENEMY_CLASSES[this.classType] || null;
  }

  getDisplayScale() {
    const cfg = this._classConfig();
    return cfg ? cfg.scale : this.variant.scale;
  }

  getMaxHp() {
    const cfg = this._classConfig();
    return cfg ? cfg.hp : this.variant.hp;
  }

  getSpeed(zoneSpeedMult = 1.0) {
    const cfg = this._classConfig();
    const base = cfg ? cfg.speed : this.variant.speed;
    return base * zoneSpeedMult;
  }

  getTurnRate() {
    const cfg = this._classConfig();
    return cfg ? cfg.turnRate : 12.0;
  }

  getVisionRange(defaultRange) {
    const cfg = this._classConfig();
    if (cfg && defaultRange === ZOMBIE_AI.VISION_RANGE) {
      return cfg.visionRange;
    }
    return defaultRange;
  }

  getAttackDamage() {
    const cfg = this._classConfig();
    if (cfg) return cfg.damage;
    return this.variant.id === 'bruiser' ? 18 : 12;
  }

  getAttackCooldown(defaultCd = 1.35) {
    const cfg = this._classConfig();
    return cfg ? cfg.attackCooldown : defaultCd;
  }

  getKnockbackResistance() {
    const cfg = this._classConfig();
    return cfg ? cfg.knockbackResist : 1.0;
  }

  syncScale() {
    if (this.state === 'ko' || this.state === 'dead') return;
    const s = this.getDisplayScale();
    const bs = this.parts && this.parts.buildScale ? this.parts.buildScale : { x: 1, y: 1, z: 1 };
    this.mesh.scale.set(s * bs.x, s * bs.y, s * bs.z);
    this.radius = (this.isQuadruped ? 0.44 : 0.48) * s;
  }

  /**
   * Hedef açıya sınıfın dönüş hızına (rad/sn) göre yumuşak veya ağır dönüş uygular.
   */
  rotateToward(targetYaw, dt) {
    let diff = targetYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxStep = this.getTurnRate() * dt;
    if (Math.abs(diff) <= maxStep) {
      this.yaw = targetYaw;
    } else {
      this.yaw += Math.sign(diff) * maxStep;
    }
  }

  tickCooldowns(dt) {
    if (this.attackCooldown > 0) this.attackCooldown -= dt;
    if (this.hitGrace > 0) this.hitGrace -= dt;
    if (this.tauntTimer > 0) this.tauntTimer = Math.max(0, this.tauntTimer - dt);
    if (this.alertTimer > 0) this.alertTimer = Math.max(0, this.alertTimer - dt);
    if (this.investigateHoldTimer > 0) this.investigateHoldTimer = Math.max(0, this.investigateHoldTimer - dt);
    if (this.fireIgnoreTimer > 0) this.fireIgnoreTimer = Math.max(0, this.fireIgnoreTimer - dt);
    this.updateHitFlash(dt);
  }

  updateHitFlash(dt) {
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      this.parts.skinMat.emissive.setHex(0xff3b30);
      this.parts.skinMat.emissiveIntensity = 0.75;
      this.parts.shirtMat.emissive.setHex(0xff6b35);
      this.parts.shirtMat.emissiveIntensity = 0.55;
      this._hitFlashing = true;
    } else if (this._hitFlashing) {
      this.parts.skinMat.emissive.setHex(0x000000);
      this.parts.skinMat.emissiveIntensity = 0;
      this.parts.shirtMat.emissive.setHex(0x000000);
      this.parts.shirtMat.emissiveIntensity = 0;
      this._hitFlashing = false;
    }
  }

  dispose() {
    if (this.mesh) {
      if (this.mesh.parent) this.mesh.parent.remove(this.mesh);
      disposeObject3D(this.mesh);
    }
  }

  /**
   * Oyuncuyu algıladığında (görme veya ses duyma) tetiklenen sanal kanca.
   */
  onPerceivedTarget(_context) {
    this.state = 'chase';
    this.waitFireTimer = 0;
    this.loseTimer = 0;
    this.searchArrived = false;
  }

  /** Oyuncuyu kaybetti: son bilinen noktaya gidip bakınacak. */
  _startSearch() {
    this.state = 'search';
    this.loseTimer = 0;
    this.searchTimer = ZOMBIE_AI.SEARCH_TIME;
    this.searchArrived = false;
  }

  /** Arama bitti: bulunduğu yerde avareliğe dön (haritanın öbür ucuna geri yürümesin). */
  _giveUpSearch() {
    this.state = 'idle';
    this.searchArrived = false;
    this.homeX = this.pos.x;
    this.homeZ = this.pos.z;
  }

  /**
   * Doğrudan şişe darbesi aldığında tepki & sersemleme uygular.
   */
  onBottleHit(stunDuration, dirX, dirZ, damage) {
    if (this.state === 'dead' || this.state === 'ko') return false;
    if (this.maxHp > 1) {
      this.hp = Math.max(0, this.hp - damage);
    }
    this.hitFlashTimer = 0.36;
    this.tauntTimer = 0;
    this.alertTimer = 0;
    this.investigateTimer = 0;
    this.investigateHoldTimer = 0;
    this.waitFireTimer = 0;

    if (this.maxHp > 1 && this.hp <= 0) {
      this.state = 'ko';
      this.landed = false;
      this.koRestTimer = 0.55;
      this.timer = 0.28;
      this.airY = 0.16;
      this.koFallDir = 1;
      this.vel.set(dirX * 6.5, 4.2, dirZ * 6.5);
      this.yaw = Math.atan2(dirX, dirZ);
      return true;
    }

    this.state = 'stunned';
    this.timer = Math.max(0.4, stunDuration);
    this.airY = 0;
    const len = Math.hypot(dirX, dirZ) || 1;
    const kb = 5.2 * this.getKnockbackResistance();
    this.vel.set((dirX / len) * kb, 0, (dirZ / len) * kb);
    this.yaw = Math.atan2(dirX / len, dirZ / len);
    return true;
  }

  onStunInterrupted() {}

  /**
   * Temel durum makinesi güncellemesi (idle, chase, investigate, wait_fire).
   */
  updateActiveBehavior(dt, context) {
    const {
      targetPos,
      dx,
      dz,
      dist,
      canSee,
      hearsPlayer,
      taunted,
      alerted,
      targetSilent,
      targetFireZone,
      ignorePlayer,
      fireZones,
      zoneSpeedMult,
      visionRange,
      moveWithFireAvoidance,
      findContainingFireZone,
    } = context;

    // 0. Oyuncuyu algılıyorsa son bilinen konumunu güncelle (arama durumu için)
    const perceiving = !ignorePlayer && (canSee || hearsPlayer || taunted || alerted);
    if (perceiving) {
      this.lastKnownX = targetPos.x;
      this.lastKnownZ = targetPos.z;
    }

    // 1. Durum geçişleri
    if (this.state === 'search') {
      // Arama: yeniden algılarsa takibe dön; bakınma süresi bitince vazgeç
      if (!ignorePlayer && (taunted || alerted || ((canSee || hearsPlayer) && !targetFireZone))) {
        this.onPerceivedTarget(context);
      } else if (ignorePlayer || (this.searchArrived && this.searchTimer <= 0)) {
        this._giveUpSearch();
      }
    } else if (this.state === 'investigate') {
      this.investigateTimer -= dt;
      if (!ignorePlayer && (taunted || alerted || (canSee && this.investigateHoldTimer <= 0 && !targetFireZone))) {
        this.investigateTimer = 0;
        this.onPerceivedTarget(context);
      } else if (this.investigateTimer <= 0) {
        this.state = 'idle';
      }
    } else if (this.state === 'wait_fire') {
      this.waitFireTimer += dt;
      if (!targetFireZone && (canSee || hearsPlayer || taunted || alerted)) {
        this.fireIgnoreTimer = 0;
        this.onPerceivedTarget(context);
      } else if (targetSilent && !canSee && !taunted && !alerted) {
        this.state = 'idle';
        this.waitFireTimer = 0;
      } else if (this.waitFireTimer >= FIRE_RING.WAIT_TIMEOUT && !taunted && !alerted) {
        this.state = 'idle';
        this.waitFireTimer = 0;
        this.fireIgnoreTimer = 5.0;
      }
    } else if (this.state === 'chase') {
      if (ignorePlayer) {
        this.state = 'idle';
        this.loseTimer = 0;
      } else if (!perceiving) {
        // İz kaybettirme: oyuncu görünmüyor & duyulmuyor (ör. siper arkasında sessiz).
        // Hemen bırakmaz: LOSE_TRACK_TIME boyunca son bilinen yöne gider, sonra orayı arar.
        this.loseTimer += dt;
        if (this.loseTimer >= ZOMBIE_AI.LOSE_TRACK_TIME) this._startSearch();
      } else {
        this.loseTimer = 0;
      }
    } else {
      // IDLE
      const fireProtected = !!targetFireZone && this.fireIgnoreTimer > 0 && !taunted && !alerted;
      if (!targetFireZone) this.fireIgnoreTimer = 0;
      if (!ignorePlayer && !fireProtected && (canSee || hearsPlayer || taunted || alerted)) {
        this.onPerceivedTarget(context);
      }
    }

    // 2. Hareket yürütme
    if (this.state === 'chase') {
      if (targetFireZone) {
        const rx = this.pos.x - targetFireZone.x;
        const rz = this.pos.z - targetFireZone.z;
        const rLen = Math.hypot(rx, rz) || 1;
        const nx = rx / rLen;
        const nz = rz / rLen;
        const waitR = targetFireZone.radius + this.radius + FIRE_RING.BORDER_MARGIN + FIRE_RING.WAIT_DISTANCE;
        const waitX = targetFireZone.x + nx * waitR;
        const waitZ = targetFireZone.z + nz * waitR;
        const distToWait = Math.hypot(waitX - this.pos.x, waitZ - this.pos.z);

        if (distToWait <= 0.55 && rLen >= targetFireZone.radius + this.radius + FIRE_RING.BORDER_MARGIN - 0.1) {
          this.state = 'wait_fire';
          this.waitFireTimer = 0;
          this.rotateToward(Math.atan2(-dx, -dz), dt);
        } else {
          const spd = this.getSpeed(zoneSpeedMult);
          moveWithFireAvoidance(this, waitX, waitZ, spd, dt, fireZones);
        }
      } else {
        const spd = this.getSpeed(zoneSpeedMult) * (this.isHordePack ? 1.12 : 1.0);
        // Algı kesildiyse oyuncunun gerçek yerine değil, son bilinen konuma git (hile yok)
        const goalX = this.loseTimer > 0 ? this.lastKnownX : targetPos.x;
        const goalZ = this.loseTimer > 0 ? this.lastKnownZ : targetPos.z;
        if (Math.hypot(goalX - this.pos.x, goalZ - this.pos.z) > 0.35) {
          moveWithFireAvoidance(this, goalX, goalZ, spd, dt, fireZones);
        }
      }
    } else if (this.state === 'search') {
      if (!this.searchArrived) {
        const sdist = Math.hypot(this.lastKnownX - this.pos.x, this.lastKnownZ - this.pos.z);
        if (sdist > ZOMBIE_AI.INVESTIGATE_ARRIVE_RADIUS) {
          const spd = this.getSpeed(zoneSpeedMult) * ZOMBIE_AI.INVESTIGATE_SPEED_MULT;
          const bx = this.pos.x;
          const bz = this.pos.z;
          moveWithFireAvoidance(this, this.lastKnownX, this.lastKnownZ, spd, dt, fireZones);
          // Ateş çemberi / engel yüzünden hiç ilerleyemiyorsa vardı say
          if (Math.hypot(this.pos.x - bx, this.pos.z - bz) < 1e-4) this.searchArrived = true;
        } else {
          this.searchArrived = true;
        }
      } else {
        // Vardı: etrafa bakın
        this.searchTimer -= dt;
        this.yaw += Math.sin(this.searchTimer * 2.6) * 1.6 * dt;
      }
    } else if (this.state === 'wait_fire') {
      this.rotateToward(Math.atan2(-dx, -dz), dt);
    } else if (this.state === 'investigate') {
      let goalX = this.investigatePos.x;
      let goalZ = this.investigatePos.z;
      const soundInFire = findContainingFireZone(goalX, goalZ, fireZones, this.radius + FIRE_RING.BORDER_MARGIN);
      if (soundInFire) {
        const rx = this.pos.x - soundInFire.x;
        const rz = this.pos.z - soundInFire.z;
        const rLen = Math.hypot(rx, rz) || 1;
        const safeDist = soundInFire.radius + this.radius + FIRE_RING.BORDER_MARGIN + 0.5;
        goalX = soundInFire.x + (rx / rLen) * safeDist;
        goalZ = soundInFire.z + (rz / rLen) * safeDist;
      }
      const idist = Math.hypot(goalX - this.pos.x, goalZ - this.pos.z);
      if (idist > ZOMBIE_AI.INVESTIGATE_ARRIVE_RADIUS) {
        const spd = this.getSpeed(zoneSpeedMult) * ZOMBIE_AI.INVESTIGATE_SPEED_MULT;
        moveWithFireAvoidance(this, goalX, goalZ, spd, dt, fireZones);
      } else {
        this.yaw += Math.sin(this.investigateTimer * 3.2) * 1.4 * dt;
      }
    } else {
      // IDLE / DEVRİYE
      this.phase += dt * 0.95;
      const wx = this.homeX + Math.sin(this.phase * 0.55) * ZOMBIE_AI.PATROL_RADIUS;
      const wz = this.homeZ + Math.cos(this.phase * 0.48) * ZOMBIE_AI.PATROL_RADIUS;
      const homeInFire = findContainingFireZone(wx, wz, fireZones, this.radius + FIRE_RING.BORDER_MARGIN + 0.5);
      if (!homeInFire) {
        const wdx = wx - this.pos.x;
        const wdz = wz - this.pos.z;
        const wd = Math.hypot(wdx, wdz);
        if (wd > 0.25) {
          moveWithFireAvoidance(this, wx, wz, ZOMBIE_AI.PATROL_SPEED, dt, fireZones);
        }
      }
    }
  }

  updatePose(dt, freezeAI) {
    const isFast = this.state === 'chase' || this.state === 'investigate' || this.state === 'search';
    this.parts.pivot.position.y = STAND_PIVOT_Y;
    this.parts.pivot.rotation.set(0, 0, this.state === 'wait_fire' ? 0 : Math.sin(this.phase * 4.5) * 0.08);
    this.parts.armL.rotation.set(this.state === 'wait_fire' ? Math.PI * 0.55 : Math.PI * 0.44, 0, 0);
    this.parts.armR.rotation.set(this.state === 'wait_fire' ? Math.PI * 0.55 : Math.PI * 0.44, 0, 0);
    this.parts.head.rotation.x = 0;

    if (!freezeAI) {
      this.phase += dt * (isFast ? 2.4 : 0.9);
    }
    const stride = freezeAI || this.state === 'wait_fire' ? 0 : Math.sin(this.phase * 4.5) * (isFast ? 0.65 : 0.25);
    this.parts.legL.rotation.x = stride;
    this.parts.legR.rotation.x = -stride;
    this.parts.head.rotation.z = freezeAI ? 0 : Math.sin(this.phase * 3.1) * 0.16;
  }
}

/**
 * 1. Crawler (Kambur ve Yavaş Zombi)
 * Düşük hızlı, kambur duruşlu temel sürü düşmanı; fark ettiğinde doğrudan oyuncuya yürür.
 */
export class CrawlerZombie extends BaseZombie {
  updatePose(dt, freezeAI) {
    const isFast = this.state === 'chase' || this.state === 'investigate' || this.state === 'search';
    this.parts.pivot.position.y = 0.72;
    // Belirgin kambur duruş (-0.36 radyan öne eğik)
    this.parts.pivot.rotation.set(-0.36, 0, Math.sin(this.phase * 5.2) * 0.1);
    this.parts.head.rotation.x = 0.34;
    this.parts.armL.rotation.set(Math.PI * 0.58, 0, 0);
    this.parts.armR.rotation.set(Math.PI * 0.58, 0, 0);

    if (!freezeAI) {
      this.phase += dt * (isFast ? 2.8 : 1.1);
    }
    const stride = freezeAI || this.state === 'wait_fire' ? 0 : Math.sin(this.phase * 5.2) * (isFast ? 0.55 : 0.24);
    this.parts.legL.rotation.x = stride;
    this.parts.legR.rotation.x = -stride;
    this.parts.head.rotation.z = freezeAI ? 0 : Math.sin(this.phase * 3.4) * 0.14;
  }
}

/**
 * 2. Howler (Uluyan / Çağırıcı Zombi)
 * Doğrudan saldırmak yerine alarm görevi görür: oyuncuyu gördüğünde/duyduğunda ulur
 * ve belirli yarıçaptaki diğer zombileri oyuncunun konumuna çeker.
 */
export class HowlerZombie extends BaseZombie {
  constructor(opts) {
    super(opts);
    this.howlCooldown = 0;
    this.howlWindupTimer = 0;
    this.howlActiveTimer = 0;
  }

  tickCooldowns(dt) {
    super.tickCooldowns(dt);
    if (this.howlCooldown > 0) this.howlCooldown = Math.max(0, this.howlCooldown - dt);
  }

  onStunInterrupted() {
    this.howlWindupTimer = 0;
    this.howlActiveTimer = 0;
  }

  onPerceivedTarget(context) {
    if (this.howlCooldown <= 0 && !context.ignorePlayer) {
      this.state = 'howl';
      this.howlWindupTimer = Math.max(0.15, ENEMY_CLASSES.howler.howlWindup);
      this.howlActiveTimer = 0;
      this.waitFireTimer = 0;
    } else {
      super.onPerceivedTarget(context);
    }
  }

  updateActiveBehavior(dt, context) {
    const {
      dx,
      dz,
      dist,
      canSee,
      hearsPlayer,
      taunted,
      targetFireZone,
      ignorePlayer,
      fireZones,
      zoneSpeedMult,
      moveWithFireAvoidance,
    } = context;

    if (this.state === 'howl') {
      if (ignorePlayer) {
        this.state = 'idle';
        this.howlWindupTimer = 0;
        return;
      }
      this.rotateToward(Math.atan2(-dx, -dz), dt);
      if (this.howlWindupTimer > 0) {
        this.howlWindupTimer -= dt;
        if (this.howlWindupTimer <= 0) {
          this.howlWindupTimer = 0;
          this.howlActiveTimer = 0.9;
          this.howlCooldown = ENEMY_CLASSES.howler.howlCooldown;
          if (context.onHowl) {
            context.onHowl(this, ENEMY_CLASSES.howler.howlRadius);
          }
        }
      } else {
        this.howlActiveTimer -= dt;
        if (this.howlActiveTimer <= 0) {
          this.state = 'chase';
        }
      }
      return;
    }

    // Chase veya Wait durumundayken uluma beklemesi dolduysa ve oyuncuyu algılıyorsa yeniden ulu
    if (
      (this.state === 'chase' || this.state === 'wait_fire') &&
      this.howlCooldown <= 0 &&
      !ignorePlayer &&
      (canSee || hearsPlayer || taunted)
    ) {
      this.state = 'howl';
      this.howlWindupTimer = Math.max(0.15, ENEMY_CLASSES.howler.howlWindup);
      this.howlActiveTimer = 0;
      return;
    }

    const wasChase = this.state === 'chase';
    const prevX = this.pos.x;
    const prevZ = this.pos.z;

    super.updateActiveBehavior(dt, context);

    // Alarmcı rolü: Doğrudan yakın dövüşe girmek yerine tercih edilen mesafede gözetle
    if (wasChase && this.state === 'chase' && !targetFireZone && !taunted) {
      const keepDist = ENEMY_CLASSES.howler.preferredDistance;
      if (dist <= keepDist) {
        this.pos.x = prevX;
        this.pos.z = prevZ;
        this.rotateToward(Math.atan2(-dx, -dz), dt);
      }
    }
  }

  updatePose(dt, freezeAI) {
    if (this.state === 'howl') {
      this.parts.pivot.position.y = STAND_PIVOT_Y;
      this.parts.pivot.rotation.set(0.24, 0, Math.sin(this.phase * 18) * 0.05);
      this.parts.head.rotation.x = 0.56;
      this.parts.head.rotation.z = 0;
      this.parts.armL.rotation.set(Math.PI * 0.18, 0, -0.85);
      this.parts.armR.rotation.set(Math.PI * 0.18, 0, 0.85);
      this.parts.legL.rotation.x = 0;
      this.parts.legR.rotation.x = 0;
      if (this.parts.throatMat) {
        this.parts.throatMat.emissiveIntensity = this.howlWindupTimer > 0 ? 1.8 : 2.9;
      }
      if (!freezeAI) this.phase += dt * 3.0;
      return;
    }
    if (this.parts.throatMat) {
      this.parts.throatMat.emissiveIntensity = this.howlCooldown <= 0 ? 1.2 : 0.35;
    }
    super.updatePose(dt, freezeAI);
  }
}

/**
 * 3. Behemoth (Ağır Mutant Zombi)
 * Çok ağır/yavaş hareket eder, dönüşleri yavaştır, canı (HP) ve yakın mesafe hasarı oldukça yüksektir.
 */
export class BehemothZombie extends BaseZombie {
  updateActiveBehavior(dt, context) {
    const prevPosX = this.pos.x;
    const prevPosZ = this.pos.z;
    super.updateActiveBehavior(dt, context);

    // Behemoth ağır dönüşe sahip olduğu için yalnızca yönünü koruyarak ağır adımlarla ilerler
    if (this.state === 'chase' && !context.targetFireZone) {
      const movedDist = Math.hypot(this.pos.x - prevPosX, this.pos.z - prevPosZ);
      if (movedDist > 0.001) {
        const fwdX = -Math.sin(this.yaw);
        const fwdZ = -Math.cos(this.yaw);
        // Yavaşça baktığı yöne doğru ağırlık bindir (yanından/arkasından kaçınmaya imkân verir)
        this.pos.x = prevPosX + fwdX * movedDist;
        this.pos.z = prevPosZ + fwdZ * movedDist;
      }
    }
  }

  updatePose(dt, freezeAI) {
    const isFast = this.state === 'chase' || this.state === 'investigate' || this.state === 'search';
    this.parts.pivot.position.y = STAND_PIVOT_Y;
    this.parts.pivot.rotation.set(
      isFast ? -0.08 : 0,
      0,
      this.state === 'wait_fire' ? 0 : Math.sin(this.phase * 2.5) * 0.11
    );
    this.parts.armL.rotation.set(this.state === 'wait_fire' ? Math.PI * 0.55 : Math.PI * 0.38, 0, -0.18);
    this.parts.armR.rotation.set(this.state === 'wait_fire' ? Math.PI * 0.55 : Math.PI * 0.38, 0, 0.18);
    this.parts.head.rotation.x = 0;

    if (!freezeAI) {
      this.phase += dt * (isFast ? 1.55 : 0.75);
    }
    const stride = freezeAI || this.state === 'wait_fire' ? 0 : Math.sin(this.phase * 2.5) * (isFast ? 0.52 : 0.2);
    this.parts.legL.rotation.x = stride;
    this.parts.legR.rotation.x = -stride;
    this.parts.head.rotation.z = freezeAI ? 0 : Math.sin(this.phase * 1.9) * 0.1;
  }
}

/**
 * 4. ZombieDog (Enfekte Köpek — Seviye 2+)
 * Dört ayaklı, alçak siluetli, çok hızlı koşan saldırgan mutant köpek.
 */
export class ZombieDog extends BaseZombie {
  constructor(opts) {
    super(opts);
    this.isQuadruped = true;
    this.radius = 0.44 * this.getDisplayScale();
  }

  updatePose(dt, freezeAI) {
    const isFast = this.state === 'chase' || this.state === 'investigate' || this.state === 'search';
    if (!freezeAI) {
      this.phase += dt * (isFast ? 4.4 : 1.6);
    }
    const gallop = freezeAI || this.state === 'wait_fire' ? 0 : Math.sin(this.phase * 4.2);
    const amp = isFast ? 0.78 : 0.3;
    const bounce = freezeAI || this.state === 'wait_fire' ? 0 : Math.abs(gallop) * (isFast ? 0.1 : 0.03);

    this.parts.pivot.position.y = 0.46 + bounce;
    this.parts.pivot.rotation.set(isFast ? gallop * 0.12 : 0, 0, gallop * 0.05);
    // Ön ayaklar (armL/armR) ve arka ayaklar (legL/legR) dörtnala salınır
    this.parts.armL.rotation.set(gallop * amp, 0, 0);
    this.parts.armR.rotation.set(gallop * amp * 0.85 + 0.18, 0, 0);
    this.parts.legL.rotation.set(-gallop * amp, 0, 0);
    this.parts.legR.rotation.set(-gallop * amp * 0.85 - 0.18, 0, 0);
    this.parts.head.rotation.set(isFast ? -0.14 : 0, 0, freezeAI ? 0 : Math.sin(this.phase * 3.5) * 0.1);
  }
}

/**
 * 5. PyroZombie (Alev Püskürten Zombi — Seviye 3)
 * Menzile girdiğinde turuncu parlayıp araca veya oyuncuya alev püskürterek aracı yakar!
 */
export class PyroZombie extends BaseZombie {
  constructor(opts) {
    super(opts);
    this.flameCooldown = 1.6;
    this.flameWindupTimer = 0;
    this.flameActiveTimer = 0;
  }

  tickCooldowns(dt) {
    super.tickCooldowns(dt);
    if (this.flameCooldown > 0) this.flameCooldown = Math.max(0, this.flameCooldown - dt);
  }

  onStunInterrupted() {
    this.flameWindupTimer = 0;
    this.flameActiveTimer = 0;
  }

  updateActiveBehavior(dt, context) {
    const {
      targetPos,
      dx,
      dz,
      dist,
      canSee,
      hearsPlayer,
      taunted,
      alerted,
      ignorePlayer,
      targetInVehicle,
    } = context;

    if (this.state === 'flame') {
      if (ignorePlayer) {
        this.state = 'idle';
        this.flameWindupTimer = 0;
        this.flameActiveTimer = 0;
        return;
      }
      this.rotateToward(Math.atan2(-dx, -dz), dt);
      if (this.flameWindupTimer > 0) {
        this.flameWindupTimer -= dt;
        if (this.flameWindupTimer <= 0) {
          this.flameWindupTimer = 0;
          this.flameActiveTimer = 0.72;
          this.flameCooldown = ENEMY_CLASSES.pyro.flameCooldown;
          if (context.onPyroFlame) {
            context.onPyroFlame(this, targetPos, !!targetInVehicle);
          }
        }
      } else {
        this.flameActiveTimer -= dt;
        if (this.flameActiveTimer <= 0) {
          this.state = 'chase';
        }
      }
      return;
    }

    const flameRange = ENEMY_CLASSES.pyro.flameRange || 13.5;
    if (
      (this.state === 'chase' || this.state === 'wait_fire') &&
      this.flameCooldown <= 0 &&
      !ignorePlayer &&
      dist <= flameRange &&
      (canSee || hearsPlayer || taunted || alerted)
    ) {
      this.state = 'flame';
      this.flameWindupTimer = Math.max(0.25, ENEMY_CLASSES.pyro.flameWindup || 0.7);
      this.flameActiveTimer = 0;
      return;
    }

    super.updateActiveBehavior(dt, context);
  }

  updatePose(dt, freezeAI) {
    if (this.state === 'flame') {
      this.parts.pivot.position.y = STAND_PIVOT_Y;
      const spitting = this.flameWindupTimer <= 0;
      this.parts.pivot.rotation.set(spitting ? 0.14 : -0.18, 0, Math.sin(this.phase * 16) * 0.05);
      this.parts.head.rotation.x = spitting ? 0.18 : -0.25;
      this.parts.head.rotation.z = 0;
      this.parts.armL.rotation.set(Math.PI * 0.56, 0, -0.35);
      this.parts.armR.rotation.set(Math.PI * 0.56, 0, 0.35);
      this.parts.legL.rotation.x = 0;
      this.parts.legR.rotation.x = 0;
      if (this.parts.throatMat) {
        this.parts.throatMat.emissiveIntensity = spitting ? 3.6 : 2.1;
      }
      if (this.hitFlashTimer <= 0) {
        this.parts.skinMat.emissive.setHex(spitting ? 0xff5500 : 0xd97706);
        this.parts.skinMat.emissiveIntensity = spitting ? 0.65 : 0.35;
      }
      if (!freezeAI) this.phase += dt * 3.5;
      return;
    }
    if (this.parts.throatMat) {
      this.parts.throatMat.emissiveIntensity = this.flameCooldown <= 0 ? 1.5 : 0.45;
    }
    super.updatePose(dt, freezeAI);
  }
}

/**
 * Verilen düşman tipi kimliğine göre uygun kalıtım sınıfı örneği üretir.
 */
/**
 * 6. LeaperZombie (Sıçrayan)
 * Takip ederken 5-12 m mesafede çömelir (0.5 sn uyarı), sonra hedefin gideceği noktaya balistik sıçrar.
 * Araçtaysan kaputa/tavana yapışır (zombie.js 'latched' durumu); yayaysan üstüne atılır.
 */
export class LeaperZombie extends BaseZombie {
  constructor(opts) {
    super(opts);
    this.isLeaper = true;
    this.leapCd = 1.2 + Math.random() * 2.2;
    this.crouchT = 0;
    this.leapG = 24;
  }

  tickCooldowns(dt) {
    super.tickCooldowns(dt);
    if (this.leapCd > 0) this.leapCd -= dt;
  }

  onStunInterrupted() {
    if (this.state === 'crouch' || this.state === 'leap') this.leapCd = 2.5;
  }

  updateActiveBehavior(dt, ctx) {
    if (this.state === 'crouch') {
      this.crouchT -= dt;
      this.rotateToward(Math.atan2(-ctx.dx, -ctx.dz), dt * 2);
      if (this.crouchT <= 0) this._startLeap(ctx);
      return;
    }
    if (this.state === 'leap') {
      this._updateLeap(dt, ctx);
      return;
    }
    super.updateActiveBehavior(dt, ctx);
    if (
      this.state === 'chase' &&
      this.leapCd <= 0 &&
      !ctx.ignorePlayer &&
      !ctx.targetFireZone &&
      ctx.canSee &&
      ctx.dist > 4.5 &&
      ctx.dist < 12.5 &&
      (ctx.latchedCount || 0) < 2
    ) {
      this.state = 'crouch';
      this.crouchT = 0.5;
      if (ctx.callbacks && ctx.callbacks.onLeaperCrouch) ctx.callbacks.onLeaperCrouch(this);
    }
  }

  _startLeap(ctx) {
    const T = 0.78;
    let tx = ctx.targetPos.x;
    let tz = ctx.targetPos.z;
    const veh = ctx.vehicle;
    if (ctx.targetInVehicle && veh && veh.velocity) {
      // Aracın gideceği yeri hedefle
      tx += veh.velocity.x * T * 0.9;
      tz += veh.velocity.z * T * 0.9;
    }
    const dx = tx - this.pos.x;
    const dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const k = d > 15 ? 15 / d : 1;
    this.vel.set((dx * k) / T, (this.leapG * T) / 2, (dz * k) / T);
    this.airY = 0.02;
    this.yaw = Math.atan2(-dx, -dz);
    this.state = 'leap';
    if (ctx.callbacks && ctx.callbacks.onLeaperJump) ctx.callbacks.onLeaperJump(this);
  }

  _updateLeap(dt, ctx) {
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.vel.y -= this.leapG * dt;
    this.airY += this.vel.y * dt;
    const veh = ctx.vehicle;
    if (ctx.targetInVehicle && veh && this.vel.y < 2 && this.airY < 2.6 && ctx.testVehicleHit) {
      const hit = ctx.testVehicleHit(this.pos.x, this.pos.z, this.radius, veh.position, veh.yaw, 0.45, veh.halfW || 1.18, veh.halfL || 2.68);
      if (hit && (ctx.latchedCount || 0) < 2) {
        this.state = 'latched';
        this.latchSlot = ctx.latchedCount || 0;
        if (ctx.callbacks && ctx.callbacks.onLeaperLatch) ctx.callbacks.onLeaperLatch(this);
        return;
      }
    }
    if (this.airY <= 0) {
      this.airY = 0;
      const pd = Math.hypot(ctx.targetPos.x - this.pos.x, ctx.targetPos.z - this.pos.z);
      if (!ctx.targetInVehicle && pd < 1.7 && ctx.callbacks && ctx.callbacks.onLeaperPounce) {
        ctx.callbacks.onLeaperPounce(this);
      }
      // Iska ya da isabet: kısa sendeleme, sonra yeniden takip
      this.state = 'stagger';
      this.timer = 0.6;
      this.vel.set(this.vel.x * 0.15, 0, this.vel.z * 0.15);
      this.leapCd = 3.4 + Math.random() * 1.6;
    }
  }

  updatePose(dt, freezeAI) {
    if (this.state === 'crouch') {
      // Yay gibi gerilmiş çömelme + titreme (oyuncuya uyarı)
      const tr = Math.sin(performance.now() * 0.06) * 0.04;
      this.parts.pivot.position.y = STAND_PIVOT_Y - 0.32;
      this.parts.pivot.rotation.set(0.55, 0, tr);
      this.parts.armL.rotation.set(-0.4, 0, -0.3);
      this.parts.armR.rotation.set(-0.4, 0, 0.3);
      this.parts.legL.rotation.x = -0.9;
      this.parts.legR.rotation.x = -0.9;
      this.parts.head.rotation.x = -0.5;
      return;
    }
    if (this.state === 'leap') {
      // Havada: kollar ileri uzanmış, bacaklar geride
      this.parts.pivot.position.y = STAND_PIVOT_Y;
      this.parts.pivot.rotation.set(-0.6, 0, 0);
      this.parts.armL.rotation.set(Math.PI * 0.85, 0, -0.2);
      this.parts.armR.rotation.set(Math.PI * 0.85, 0, 0.2);
      this.parts.legL.rotation.x = 0.7;
      this.parts.legR.rotation.x = 0.4;
      this.parts.head.rotation.x = 0.3;
      return;
    }
    super.updatePose(dt, freezeAI);
    // Sinsi, alçak koşu duruşu
    if (this.state === 'chase') {
      this.parts.pivot.rotation.x = 0.32;
      this.parts.head.rotation.x = -0.28;
    }
  }
}

/**
 * 7. ArmoredZombie (Zırhlı / Çevik Kuvvet)
 * Kalkanı önde taşır: önden gelen araç darbesi aracı sektirir. Yandan/arkadan, nitroyla veya
 * çok yüksek hızla vurulmalı. Yaya oyuncuya yavaş ama sert vurur.
 */
export class ArmoredZombie extends BaseZombie {
  constructor(opts) {
    super(opts);
    this.isArmored = true;
  }

  getAttackDamage() {
    return 16;
  }

  getKnockbackResistance() {
    return 0.45;
  }

  updatePose(dt, freezeAI) {
    super.updatePose(dt, freezeAI);
    // Kalkanı önde tutan ağır yürüyüş: sol kol kalkanın arkasında sabit
    this.parts.armL.rotation.set(Math.PI * 0.3, 0, 0.35);
    this.parts.pivot.rotation.x = -0.04;
  }
}

export function createEnemyInstance(typeId, opts) {
  const variant = ZOMBIE_VARIANTS.find((v) => v.id === typeId) || ZOMBIE_VARIANTS[0];
  const fullOpts = { ...opts, variant };
  if (variant.classType === 'crawler') return new CrawlerZombie(fullOpts);
  if (variant.classType === 'howler') return new HowlerZombie(fullOpts);
  if (variant.classType === 'behemoth') return new BehemothZombie(fullOpts);
  if (variant.classType === 'zombie_dog') return new ZombieDog(fullOpts);
  if (variant.classType === 'pyro') return new PyroZombie(fullOpts);
  if (variant.classType === 'leaper') return new LeaperZombie(fullOpts);
  if (variant.classType === 'riot') return new ArmoredZombie(fullOpts);
  return new BaseZombie(fullOpts);
}
